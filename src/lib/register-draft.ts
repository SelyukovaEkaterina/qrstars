import { classifyQuickInput } from "./quick-input";
import { parseSetupIntentParam, parseSetupUtmContext } from "./setup-utm-intent";

/**
 * «Сначала QR, потом регистрация»: на `/register` человек вставляет ссылку, видит свой код
 * и регистрируется, чтобы его сохранить. Черновик лежит в браузере (переживает уход в VK / Яндекс),
 * мастер `/dashboard/start` забирает его и создаёт настоящий QR.
 */
export type RegisterDraft = {
  kind: "link" | "reviews";
  url: string;
  /** Название заведения — только для отзывов со ссылкой 2GIS (у Яндекса берём с карточки). */
  name?: string;
  /** Стиль, выбранный на предпросмотре (id встроенного пресета). */
  stylePresetId?: string;
};

const STORAGE_KEY = "qrstars_register_draft_v1";
const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_URL = 2000;

export function serializeRegisterDraft(draft: RegisterDraft, now = Date.now()): string {
  return JSON.stringify({ ...draft, ts: now });
}

export function parseRegisterDraft(raw: string | null | undefined, now = Date.now()): RegisterDraft | null {
  if (!raw) return null;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const { kind, url, name, stylePresetId, ts } = data;
  if (typeof ts !== "number" || now - ts > TTL_MS || ts - now > TTL_MS) return null;
  if (kind !== "link" && kind !== "reviews") return null;
  if (typeof url !== "string" || url.length > MAX_URL || classifyQuickInput(url).kind !== "link") return null;
  return {
    kind,
    url,
    ...(typeof name === "string" && name.trim() ? { name: name.trim().slice(0, 100) } : {}),
    ...(typeof stylePresetId === "string" && /^[a-z0-9-]{1,40}$/.test(stylePresetId) ? { stylePresetId } : {}),
  };
}

/** Запас на случай закрытого localStorage: после регистрации по email страница не перезагружается. */
let memoryDraft: string | null = null;

export function saveRegisterDraft(draft: RegisterDraft): void {
  memoryDraft = serializeRegisterDraft(draft);
  try {
    localStorage.setItem(STORAGE_KEY, memoryDraft);
  } catch {
    /* приватный режим */
  }
}

export function clearRegisterDraft(): void {
  memoryDraft = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* приватный режим */
  }
}

/** Забрать черновик — один раз, чтобы обновление страницы не создало второй QR. */
export function takeRegisterDraft(): RegisterDraft | null {
  let raw = memoryDraft;
  try {
    raw = localStorage.getItem(STORAGE_KEY) ?? memoryDraft;
  } catch {
    /* приватный режим */
  }
  clearRegisterDraft();
  return parseRegisterDraft(raw);
}

/**
 * Показывать ли на `/register` шаг «вставьте ссылку»: только там, где QR делается из одной ссылки.
 * Меню, визитка, анкета, микросайт, приглашение в команду, перенос с Taplink, дизайн из генератора
 * и покупка тарифа — сразу форма, как раньше.
 */
export function registerQuickMode(params: { get(name: string): string | null }): "link" | "reviews" | null {
  if (["establishmentInvite", "taplink", "qr_style", "plan"].some((key) => params.get(key))) return null;
  const rawIntent = params.get("intent")?.trim();
  if (rawIntent) {
    const intent = parseSetupIntentParam(rawIntent);
    if (intent === "redirect") return "link";
    return intent === "reviews" ? "reviews" : null;
  }
  const { hint } = parseSetupUtmContext(params.get("utm_campaign"), params.get("utm_content"));
  if (hint === "reviews") return "reviews";
  return hint === null || hint === "generator" ? "link" : null;
}
