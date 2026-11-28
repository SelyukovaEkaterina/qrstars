export type SetupUtmHint = "reviews" | "menu" | "generator" | "card" | "form" | null;

const REVIEWS_CAMPAIGNS = new Set([
  "reviews_search",
  "reviews_landing",
  "horeca",
  "yandex",
  "2gis",
]);

const MENU_CAMPAIGNS = new Set(["menu_search"]);

export interface SetupUtmContext {
  hint: SetupUtmHint;
  hideRedirect: boolean;
}

export function parseSetupUtmContext(
  utmCampaign: string | null,
  utmContent: string | null
): SetupUtmContext {
  const campaign = (utmCampaign ?? "").trim().toLowerCase();
  const content = (utmContent ?? "").trim().toLowerCase();

  if (
    campaign.includes("menu") ||
    MENU_CAMPAIGNS.has(campaign) ||
    MENU_CAMPAIGNS.has(content)
  ) {
    return { hint: "menu", hideRedirect: campaign.includes("menu") };
  }

  if (
    campaign.includes("reviews") ||
    REVIEWS_CAMPAIGNS.has(campaign) ||
    REVIEWS_CAMPAIGNS.has(content)
  ) {
    return { hint: "reviews", hideRedirect: campaign.includes("reviews") };
  }

  if (/(master|vizitk|business_card|card)/.test(campaign) || /(master|vizitk|business_card)/.test(content)) {
    return { hint: "card", hideRedirect: false };
  }

  // Лендинги и статьи про анкеты: utm_campaign=forms_landing, anketa_blog…
  if (/(form|anket|opros|survey)/.test(campaign) || /(anket|opros|survey)/.test(content)) {
    return { hint: "form", hideRedirect: false };
  }

  if (campaign === "generator_search" || campaign.includes("generator")) {
    return { hint: "generator", hideRedirect: false };
  }

  return { hint: null, hideRedirect: false };
}

export type SetupIntentId = "reviews" | "landing" | "redirect" | "menu" | "card" | "form" | "event";

export function parseSetupIntentParam(raw: string | null | undefined): SetupIntentId | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (
    value === "reviews" ||
    value === "landing" ||
    value === "redirect" ||
    value === "menu" ||
    value === "card" ||
    value === "form" ||
    value === "event"
  ) {
    return value;
  }
  // Синонимы из рекламных ссылок
  if (value === "business_card" || value === "vizitka") return "card";
  if (value === "anketa" || value === "survey" || value === "opros") return "form";
  if (value === "meropriyatie" || value === "konferenciya" || value === "party") return "event";
  return null;
}

/**
 * Auto-select only from explicit `intent` query (landing CTA).
 * UTM still ranks cards via parseSetupUtmContext, but does not skip the picker.
 */
export function resolveAutoSelectedIntent(
  utmCampaign: string | null,
  utmContent: string | null,
  intentParam?: string | null
): SetupIntentId | null {
  void utmCampaign;
  void utmContent;
  return parseSetupIntentParam(intentParam);
}

export function orderSetupIntents(
  intents: SetupIntentId[],
  hint: SetupUtmHint
): SetupIntentId[] {
  const preferred: SetupIntentId[] =
    hint === "menu"
      ? ["menu", "reviews", "landing", "card", "form", "event", "redirect"]
      : hint === "reviews"
        ? ["reviews", "landing", "menu", "card", "form", "event", "redirect"]
        : hint === "generator"
          ? ["redirect", "landing", "card", "form", "event", "reviews", "menu"]
          : hint === "card"
            ? ["card", "reviews", "redirect", "form", "landing", "event", "menu"]
            : hint === "form"
              ? ["form", "event", "reviews", "card", "landing", "redirect", "menu"]
              : intents;
  return preferred.filter((id) => intents.includes(id));
}
