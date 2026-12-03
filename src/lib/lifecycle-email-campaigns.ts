import { calendarDaysSinceMsk } from "@/lib/lifecycle-email-msk";
import type { LifecycleUserState } from "@/lib/lifecycle-email-state";
import { isActiveUser90d, isRecentlyActive } from "@/lib/lifecycle-email-state";
import { PRO_INTRO_OFFER, PRO_REDIRECT_OFFER } from "@/lib/plans";

export type LifecycleCampaignKey =
  | "welcome"
  | "no_establishment_d1"
  | "no_establishment_d3"
  | "no_qr_d1"
  | "no_qr_d4"
  | "no_scans_d2"
  | "no_scans_d5"
  | "no_reviews_d3"
  | "connect_telegram_d2"
  | "feedback_d7"
  | "feedback_d90"
  | "feedback_d365"
  | "pro_hint_d14"
  | typeof PRO_INTRO_OFFER.campaignKey
  | typeof PRO_INTRO_OFFER.reminderCampaignKey
  | typeof PRO_REDIRECT_OFFER.campaignKey;

export interface LifecycleCampaign {
  key: LifecycleCampaignKey;
  /** Если true — не включать в ежедневный cron (отправляется вручную при событии). */
  immediateOnly?: boolean;
  isEligible: (state: LifecycleUserState, now?: Date) => boolean;
}

function daysSinceRegistration(state: LifecycleUserState, now?: Date): number {
  return calendarDaysSinceMsk(state.createdAt, now);
}

/** Письма, которые выдают персональный код PRO (код один на человека). */
export const PRO_OFFER_ISSUING_KEYS: readonly string[] = [
  PRO_INTRO_OFFER.campaignKey,
  PRO_REDIRECT_OFFER.campaignKey,
];

export function isProIntroOfferCampaign(key: string): boolean {
  return (
    PRO_OFFER_ISSUING_KEYS.includes(key) || key === PRO_INTRO_OFFER.reminderCampaignKey
  );
}

/** Сколько новых писем кампании можно отправить за день МСК; напоминания не ограничены. */
export function proOfferDailyCap(key: string): number | null {
  if (key === PRO_INTRO_OFFER.campaignKey) return PRO_INTRO_OFFER.maxPerDay;
  if (key === PRO_REDIRECT_OFFER.campaignKey) return PRO_REDIRECT_OFFER.maxPerDay;
  return null;
}

export function proIntroOfferDailyCapReached(key: string, sentToday: number): boolean {
  const cap = proOfferDailyCap(key);
  return cap !== null && sentToday >= cap;
}

function hasReceivedProOffer(state: LifecycleUserState): boolean {
  return PRO_OFFER_ISSUING_KEYS.some((key) => state.sentCampaignKeys.has(key));
}

/**
 * Свой редирект с экраном QrStars набрал PRO_REDIRECT_OFFER.minScans сканов: в PRO экран исчезает.
 * Без ожидания 14 дней и без отсечки по дате первого скана — старые активные коды тоже получают письмо.
 */
export function isProRedirectOfferEligible(state: LifecycleUserState): boolean {
  if (state.plan !== "FREE") return false;
  if (hasReceivedProOffer(state)) return false;
  const qr = state.topRedirectQr;
  if (!qr) return false;
  return qr.scansCount >= PRO_REDIRECT_OFFER.minScans;
}

/** Скидка включается от первого скана, без верхней границы по дате регистрации. */
export function isProIntroOfferEligible(state: LifecycleUserState, now = new Date()): boolean {
  if (state.plan !== "FREE") return false;
  if (hasReceivedProOffer(state)) return false;
  // Редирект с 10+ сканами получает своё письмо с тем же кодом — не два письма со скидкой.
  if (isProRedirectOfferEligible(state)) return false;
  if (state.ownedQrCount < 1) return false;
  if (state.totalScans < PRO_INTRO_OFFER.minScans) return false;
  if (!state.firstScanAt || !state.proOfferCampaignStartedAt) return false;
  if (state.firstScanAt.getTime() < state.proOfferCampaignStartedAt.getTime()) return false;
  return calendarDaysSinceMsk(state.firstScanAt, now) >= PRO_INTRO_OFFER.minDaysSinceFirstScan;
}

export function isProIntroOfferReminderDue(state: LifecycleUserState, now = new Date()): boolean {
  if (state.plan !== "FREE") return false;
  if (!hasReceivedProOffer(state)) return false;
  const offer = state.proIntroOffer;
  if (!offer || offer.usedAt) return false;
  const msLeft = offer.expiresAt.getTime() - now.getTime();
  if (msLeft <= 0) return false;
  return msLeft <= PRO_INTRO_OFFER.reminderLeadDays * 24 * 60 * 60 * 1000;
}

/**
 * Вернулся ли человек в кабинет хотя бы на следующий день (МСК) после первого QR.
 * Второе письмо «нет сканов» шлём только таким: три письма за пять дней тому,
 * кто зашёл один раз, раздражают (жалоба в поддержку 2026-11-20).
 */
export function returnedAfterFirstQr(state: LifecycleUserState): boolean {
  if (!state.firstOwnedQrAt || !state.lastDashboardActivityAt) return false;
  return calendarDaysSinceMsk(state.firstOwnedQrAt, state.lastDashboardActivityAt) >= 1;
}

export const LIFECYCLE_CAMPAIGNS: LifecycleCampaign[] = [
  {
    key: "welcome",
    immediateOnly: true,
    isEligible: () => true,
  },
  {
    key: "no_establishment_d1",
    isEligible: (state, now) => state.needsSetup && daysSinceRegistration(state, now) >= 1,
  },
  {
    key: "no_establishment_d3",
    isEligible: (state, now) => state.needsSetup && daysSinceRegistration(state, now) >= 3,
  },
  {
    key: "no_qr_d1",
    isEligible: (state, now) => {
      if (state.ownedQrCount > 0) return false;
      if (state.accessibleEstablishmentCount === 0) return false;
      if (!state.firstOwnedEstablishmentAt) return false;
      return calendarDaysSinceMsk(state.firstOwnedEstablishmentAt, now) >= 1;
    },
  },
  {
    key: "no_qr_d4",
    isEligible: (state, now) => {
      if (state.ownedQrCount > 0) return false;
      if (state.accessibleEstablishmentCount === 0) return false;
      if (!state.firstOwnedEstablishmentAt) return false;
      return calendarDaysSinceMsk(state.firstOwnedEstablishmentAt, now) >= 4;
    },
  },
  {
    key: "no_scans_d2",
    isEligible: (state, now) => {
      if (state.totalScans > 0) return false;
      if (state.ownedQrCount === 0) return false;
      if (!state.firstOwnedQrAt) return false;
      return calendarDaysSinceMsk(state.firstOwnedQrAt, now) >= 2;
    },
  },
  {
    key: "no_scans_d5",
    isEligible: (state, now) => {
      if (state.totalScans > 0) return false;
      if (state.ownedQrCount === 0) return false;
      if (!state.firstOwnedQrAt) return false;
      if (!returnedAfterFirstQr(state)) return false;
      return calendarDaysSinceMsk(state.firstOwnedQrAt, now) >= 5;
    },
  },
  {
    key: "no_reviews_d3",
    isEligible: (state, now) => {
      if (state.totalScans === 0) return false;
      if (state.reviewCount > 0) return false;
      if (!state.firstScanAt) return false;
      return calendarDaysSinceMsk(state.firstScanAt, now) >= 3;
    },
  },
  {
    key: "connect_telegram_d2",
    isEligible: (state, now) => {
      if (state.hasTelegram) return false;
      if (state.totalScans === 0) return false;
      if (!state.firstScanAt) return false;
      return calendarDaysSinceMsk(state.firstScanAt, now) >= 2;
    },
  },
  {
    key: "feedback_d7",
    isEligible: (state, now) => {
      if (state.submittedFeedbackKinds.has("d7")) return false;
      return daysSinceRegistration(state, now) >= 7;
    },
  },
  {
    key: "feedback_d90",
    isEligible: (state, now) => {
      if (state.submittedFeedbackKinds.has("d90")) return false;
      if (daysSinceRegistration(state, now) < 90) return false;
      return isActiveUser90d(state);
    },
  },
  {
    key: "feedback_d365",
    isEligible: (state, now) => {
      if (state.submittedFeedbackKinds.has("d365")) return false;
      if (daysSinceRegistration(state, now) < 365) return false;
      return isRecentlyActive(state);
    },
  },
  {
    key: "pro_hint_d14",
    isEligible: (state, now) => {
      if (state.plan !== "FREE") return false;
      if (hasReceivedProOffer(state)) return false;
      if (isProIntroOfferEligible(state, now)) return false;
      if (isProRedirectOfferEligible(state)) return false;
      if (state.totalScans < 3) return false;
      if (state.reviewCount < 1) return false;
      return daysSinceRegistration(state, now) >= 14;
    },
  },
  {
    key: PRO_INTRO_OFFER.campaignKey,
    isEligible: (state, now) => isProIntroOfferEligible(state, now),
  },
  {
    key: PRO_REDIRECT_OFFER.campaignKey,
    isEligible: (state) => isProRedirectOfferEligible(state),
  },
  {
    key: PRO_INTRO_OFFER.reminderCampaignKey,
    isEligible: (state, now) => isProIntroOfferReminderDue(state, now),
  },
];

export const CRON_CAMPAIGN_KEYS = LIFECYCLE_CAMPAIGNS.filter((c) => !c.immediateOnly).map(
  (c) => c.key
);

export function getCampaignByKey(key: string): LifecycleCampaign | undefined {
  return LIFECYCLE_CAMPAIGNS.find((c) => c.key === key);
}

export function isUserEligibleForLifecycle(state: LifecycleUserState): boolean {
  if (state.role === "ADMIN") return false;
  if (!state.marketingEmailsEnabled) return false;
  return true;
}

export function getEligibleCampaigns(
  state: LifecycleUserState,
  options?: { cronOnly?: boolean; now?: Date }
): LifecycleCampaign[] {
  if (!isUserEligibleForLifecycle(state)) return [];
  return LIFECYCLE_CAMPAIGNS.filter((campaign) => {
    if (options?.cronOnly && campaign.immediateOnly) return false;
    if (state.sentCampaignKeys.has(campaign.key)) return false;
    return campaign.isEligible(state, options?.now);
  });
}
