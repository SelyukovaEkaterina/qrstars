export type PlanId = "FREE" | "PRO" | "NETWORK";

/** `halfyear` — legacy PRO (продавался 2026-11-06…2026-11-21), `monthly` — legacy «Сети». */
export type BillingPeriod = "monthly" | "halfyear" | "yearly";

export interface PlanPricing {
  monthlyRub: number;
  yearlyRub: number;
  yearlyNote: string;
  /** Тариф продаётся только на год: помесячной оплаты нет. */
  yearlyOnly?: boolean;
}

export function billingPeriodLabel(billing: string | null | undefined): string {
  if (billing === "yearly") return "1 год";
  if (billing === "halfyear") return "6 месяцев";
  return "1 месяц";
}

/** «/ год», «/ полгода», «/ мес» — подпись к цене. */
export function billingPeriodShort(billing: string | null | undefined): string {
  if (billing === "yearly") return "год";
  if (billing === "halfyear") return "полгода";
  return "мес";
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  pricing: PlanPricing;
  establishmentLimit: number | null;
  establishmentLimitNote: string;
  features: string[];
  highlighted?: boolean;
}

export const PLAN_PRICING = {
  /**
   * PRO с 2026-11-21 снова только год за 990 ₽ (тест H-013). 2026-11-06…2026-11-21 было
   * 990 ₽ за полгода или 1 490 ₽ за год — оплаты из поиска упали с 6 до 1 за сопоставимый период.
   * monthlyRub — эквивалент года для MRR и подписей.
   */
  PRO: {
    monthlyRub: 83,
    yearlyRub: 990,
    yearlyNote: "≈83 ₽/мес",
  },
  /** «Сеть» с 2026-10-14: 5 заведений за 2 900 ₽/год, только годовая оплата. monthlyRub — эквивалент для MRR. */
  NETWORK: {
    monthlyRub: 242,
    yearlyRub: 2900,
    yearlyNote: "≈242 ₽/мес · до 5 проектов",
    yearlyOnly: true,
    includedEstablishments: 5,
  },
} as const;

/** Цена старых полугодовых подписок PRO (продление legacy, новые не оформляются). */
const PRO_LEGACY_HALFYEAR_RUB = 990;

/**
 * Персональная цена PRO на первый год: 750 ₽ вместо 990 ₽ (с 2026-11-21; раньше 990 вместо 1 490).
 * Письмо уходит один раз, когда с первого скана своего QR прошло minDaysSinceFirstScan
 * и сканов уже minScans. Код живёт validDays с момента отправки, напоминание за reminderLeadDays.
 * Действует только на годовую оплату, со следующего года списание по PLAN_PRICING.PRO.yearlyRub.
 */
export const PRO_INTRO_OFFER = {
  yearlyRub: 750,
  discountPercent: Math.round((1 - 750 / PLAN_PRICING.PRO.yearlyRub) * 100),
  validDays: 7,
  reminderLeadDays: 2,
  minScans: 3,
  minDaysSinceFirstScan: 14,
  /** Новых писем pro_offer_d14 за календарный день МСК (напоминания не ограничены). Остальные ждут следующий запуск. */
  maxPerDay: 5,
  campaignKey: "pro_offer_d14",
  reminderCampaignKey: "pro_offer_reminder",
  codePrefix: "YEAR750",
} as const;

/**
 * Персональная цена PRO по сканам редиректа (гипотеза H-022, с 2026-12-03): свой активный QR `REDIRECT`
 * с экраном QrStars (не `redirectGrandfathered`) набрал minScans сканов — письмо с тем же кодом
 * PRO_INTRO_OFFER (750 ₽ за первый год, 7 дней, напоминание). Человек получает только одно из писем
 * со скидкой: это или `pro_offer_d14`. maxPerDay — новых писем этой кампании за день МСК.
 */
export const PRO_REDIRECT_OFFER = {
  minScans: 10,
  maxPerDay: 30,
  campaignKey: "pro_offer_redirect",
} as const;

/** Переехавшим с Taplink (импорт в мастере визитки): первый год PRO за 900 ₽, код на тех же условиях. */
export const PRO_TAPLINK_OFFER = {
  yearlyRub: 900,
  campaignKey: "taplink_import",
  codePrefix: "TAPLINK900",
} as const;

/** Старая помесячная схема «Сети» (600 ₽/мес + 150 ₽ за точку сверх 2): только для уже оформленных месячных подписок. */
const NETWORK_LEGACY_MONTHLY = {
  monthlyRub: 600,
  extraEstablishmentMonthlyRub: 150,
  includedEstablishments: 2,
} as const;

/** Куда писать, если тарифа не хватает. */
export const CUSTOM_PLAN_HINT =
  "Если этого не хватает — напишите нам в техподдержку в личном кабинете, подберём индивидуальный выгодный тариф.";

/** Заявок из форм в месяц (МСК) на FREE. Сверх лимита заявки сохраняются, но в кабинете скрыты до PRO. */
export const FORM_FREE_MONTHLY_SUBMISSIONS = 50;

export const PLANS: Record<PlanId, PlanDefinition> = {
  FREE: {
    id: "FREE",
    name: "FREE",
    tagline: "Ядро продукта — навсегда бесплатно",
    pricing: { monthlyRub: 0, yearlyRub: 0, yearlyNote: "" },
    establishmentLimit: 1,
    establishmentLimitNote: "1 проект",
    features: [
      "Маршрутизация 1–5★: низкие → жалоба, высокие → публичная площадка",
      "Жалобы и заявки — в Telegram, MAX или на email",
      "4–5★ → Яндекс.Карты (стандарт)",
      "Режимы QR: отзывы, меню, визитка, Wi‑Fi, анкета, редирект, файл",
      `Формы и анкеты: до ${FORM_FREE_MONTHLY_SUBMISSIONS} заявок в месяц`,
      "QR-кодов в проекте — без лимита",
      "Базовая аналитика: сканирования + средний рейтинг",
      "Вотермарка «Сделано в QrStars»",
    ],
  },
  PRO: {
    id: "PRO",
    name: "PRO",
    tagline: "Прямой переход без экрана и усиление отзывов",
    pricing: PLAN_PRICING.PRO,
    establishmentLimit: 1,
    establishmentLimitNote: "1 проект",
    highlighted: true,
    features: [
      "Прямой переход по QR-ссылке — без экрана QrStars",
      "Микросайт + сайт для компьютера: 4 шаблона, собирается сам",
      "Умная ротация площадок для 5★ (Яндекс / 2GIS / Авито)",
      "White Label — ваш логотип вместо вотермарки",
      "Промокод гостю на экране благодарности, интеграция чаевых",
      "Фото блюд в QR-меню",
      "Свой адрес визитки вида имя.qrstars.ru и шаблоны сайта-визитки",
      "Приложение на телефоне: клиенты ставят ваш сайт или визитку значком на экран, цены и контакты открываются без интернета",
      "До 12 фото работ на визитке (на FREE — 3)",
      "Расширенная аналитика: конверсия, разрезы по дням и устройствам, заходы по прямой ссылке",
      "Своя Яндекс Метрика на микросайте и визитке",
      "3D QR-ролики (MP4) для YouTube, VK, RUTUBE и Telegram без лимита",
      "Анимированные QR-коды (GIF) для экранов, сторис и сайта",
      "3D-печать динамического QR: STL таблички или брелока, ссылку можно менять после печати",
      "Формы и анкеты без лимита заявок, сводка по ответам и выгрузка в CSV",
      "QR-кодов в проекте — без лимита",
      "Приоритетная поддержка",
    ],
  },
  NETWORK: {
    id: "NETWORK",
    name: "Сеть",
    tagline: "До 5 проектов на одном тарифе",
    pricing: PLAN_PRICING.NETWORK,
    establishmentLimit: PLAN_PRICING.NETWORK.includedEstablishments,
    establishmentLimitNote: `${PLAN_PRICING.NETWORK.includedEstablishments} проектов`,
    features: [
      "Всё из PRO для каждого проекта",
      `До ${PLAN_PRICING.NETWORK.includedEstablishments} проектов в одном кабинете`,
      "Сводный дашборд сети: рейтинг и динамика по проектам",
      "Роли доступа: управляющий видит свой проект",
      "White Label на уровне бренда сети",
      "Выгрузка отчётов (CSV)",
      "QR-кодов в проекте — без лимита",
    ],
  },
};

export const PAID_PLAN_IDS: PlanId[] = ["PRO", "NETWORK"];

export function hasPaidFeatures(plan: string | null | undefined): boolean {
  return plan === "PRO" || plan === "NETWORK";
}

export function isNetworkPlan(plan: string | null | undefined): boolean {
  return plan === "NETWORK";
}

/** Максимум заведений: FREE/PRO — 1; Сеть — 5. Больше — индивидуальный тариф через поддержку. */
export function getEstablishmentLimit(plan: string | null | undefined): number | null {
  if (plan === "NETWORK") return PLAN_PRICING.NETWORK.includedEstablishments;
  return 1;
}

export function canAddEstablishment(
  plan: string | null | undefined,
  currentCount: number
): boolean {
  const limit = getEstablishmentLimit(plan);
  if (limit === null) return true;
  return currentCount < limit;
}

/** Стоимость старой месячной подписки «Сети» по числу заведений (legacy). */
function calcLegacyNetworkMonthlyPrice(establishmentCount: number): number {
  const { monthlyRub, extraEstablishmentMonthlyRub, includedEstablishments } =
    NETWORK_LEGACY_MONTHLY;
  const extra = Math.max(0, establishmentCount - includedEstablishments);
  return monthlyRub + extra * extraEstablishmentMonthlyRub;
}

export function calcSubscriptionAmount(
  plan: "PRO" | "NETWORK",
  billing: BillingPeriod,
  establishmentCount: number
): number {
  if (plan === "PRO") {
    return billing === "halfyear" ? PRO_LEGACY_HALFYEAR_RUB : PLAN_PRICING.PRO.yearlyRub;
  }
  if (billing === "yearly") return PLAN_PRICING.NETWORK.yearlyRub;
  return calcLegacyNetworkMonthlyPrice(Math.max(establishmentCount, 2));
}

export function formatPlanLabel(plan: string | null | undefined): string {
  if (plan === "PRO") return "PRO";
  if (plan === "NETWORK") return "Сеть";
  return "FREE";
}

export function formatRub(amount: number): string {
  return `${amount.toLocaleString("ru-RU")} ₽`;
}

export function getUpgradeHint(
  plan: string | null | undefined,
  currentCount: number
): { requiredPlan: "PRO" | "NETWORK"; message: string } | null {
  if (canAddEstablishment(plan, currentCount)) return null;
  if (!hasPaidFeatures(plan)) {
    return {
      requiredPlan: currentCount >= 1 ? "NETWORK" : "PRO",
      message:
        currentCount >= 1
          ? "На FREE доступен 1 проект. Для второго подключите тариф «Сеть»."
          : "Достигнут лимит проектов на FREE.",
    };
  }
  if (plan === "PRO") {
    return {
      requiredPlan: "NETWORK",
      message:
        "На PRO доступен 1 проект. Для нескольких проектов подключите тариф «Сеть» — до 5 проектов.",
    };
  }
  return {
    requiredPlan: "NETWORK",
    message: `На тарифе «Сеть» доступно ${PLAN_PRICING.NETWORK.includedEstablishments} проектов. ${CUSTOM_PLAN_HINT}`,
  };
}

export function estimateSubscriptionMonthlyRevenue(
  plan: string,
  establishmentCount: number,
  billing?: string | null
): number {
  if (plan === "PRO") {
    return billing === "halfyear"
      ? Math.round(PRO_LEGACY_HALFYEAR_RUB / 6)
      : PLAN_PRICING.PRO.monthlyRub;
  }
  if (plan === "NETWORK") return PLAN_PRICING.NETWORK.monthlyRub;
  return 0;
}
