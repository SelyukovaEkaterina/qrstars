import { setupProOfferForIntent } from "@/lib/setup-pro-offer";

export interface PlanHighlights {
  title: string;
  benefits: { title: string; text: string }[];
}

/** Режим самого сканируемого QR → сценарий мастера, для которого уже написаны выгоды PRO. */
const MODE_INTENT: Record<string, string> = {
  REDIRECT: "redirect",
  REVIEW: "reviews",
  BUSINESS_CARD: "card",
  MENU: "menu",
  FORM: "form",
};

const VIDEO_BENEFIT = {
  title: "3D и анимированные QR",
  text: "Ролики MP4 и GIF со своим кодом для сторис, экранов и видео.",
};

/**
 * Четыре выгоды PRO для карточки на «Тариф и оплата»: три под главный QR человека
 * (те же, что на финале мастера) и 3D-ролики. Полный список — `PLANS.PRO.features`.
 */
export function proHighlightsForMode(mode: string | null | undefined): PlanHighlights {
  const offer = setupProOfferForIntent(MODE_INTENT[mode ?? ""] ?? "file")!;
  return { title: offer.title, benefits: [...offer.benefits, VIDEO_BENEFIT] };
}

/** Новичку кабинет не рекламирует соседние сервисы: первые 30 дней показываем только своё. */
export const NEW_ACCOUNT_DAYS = 30;

export function isNewAccount(createdAt: Date, now = Date.now()): boolean {
  return now - createdAt.getTime() < NEW_ACCOUNT_DAYS * 24 * 60 * 60 * 1000;
}
