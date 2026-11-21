/**
 * Импорт страницы Taplink в QR-визитку: разбор ссылки и перевод блоков в поля визитки.
 * Без сети и `@/`-алиасов — модуль используют сервер, клиент и юнит-тесты.
 *
 * Страница Taplink отдаёт содержимое в HTML готовым JSON: `window.account` (имя, подпись, ник)
 * и `window.data` (блоки `avatar`, `text`, `link`, `messenger`, `socialnetworks`, `collapse`,
 * `media`, `map`, `pricing`, …). Картинки, HTML-вставки, формы и товары не переносим.
 */
import {
  CUSTOM_SOCIAL_LABEL_MAX,
  CUSTOM_SOCIAL_TYPE,
  MAX_CARD_GALLERY,
  MAX_CARD_SERVICES,
  phoneDigits,
  safeHttpUrl,
  type CardGalleryItem,
  type CardService,
  type CardSocialLink,
} from "./business-card";

/** Первый сегмент пути, который не является страницей пользователя. */
const RESERVED_SLUGS = new Set([
  "en", "ru", "es", "de", "fr", "it", "pt", "uk", "kz", "profile", "prices", "pricing",
  "s", "p", "api", "payments", "c", "f", "b", "help", "blog", "sitemap.xml", "robots.txt",
]);

const TAPLINK_HOST_RE = /^(www\.)?taplink\.(cc|ru|at|me)$/i;
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

export const TAPLINK_URL_ERROR =
  "Вставьте ссылку на страницу Taplink, например taplink.cc/salon_name";
export const TAPLINK_CUSTOM_DOMAIN_ERROR =
  "Похоже, у страницы свой домен. Вставьте адрес вида taplink.cc/имя — он есть в настройках Taplink.";

export type TaplinkSlugResult = { ok: true; slug: string } | { ok: false; error: string };

/** Ссылка (или ник) → имя страницы на taplink.cc. Чужие домены не открываем. */
export function parseTaplinkInput(raw: string | null | undefined): TaplinkSlugResult {
  let value = (raw ?? "").trim();
  if (!value) return { ok: false, error: TAPLINK_URL_ERROR };
  // Из вставленного текста берём саму ссылку.
  const inText = value.match(/(?:https?:\/\/)?(?:www\.)?taplink\.(?:cc|ru|at|me)\/[^\s<>"']+/i);
  if (inText) value = inText[0];
  value = value.replace(/[.,;:!?)\]]+$/, "");

  if (!/[/.]/.test(value)) {
    const slug = value.replace(/^@/, "");
    return SLUG_RE.test(slug) && !RESERVED_SLUGS.has(slug.toLowerCase())
      ? { ok: true, slug }
      : { ok: false, error: TAPLINK_URL_ERROR };
  }

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return { ok: false, error: TAPLINK_URL_ERROR };
  }
  if (!TAPLINK_HOST_RE.test(url.hostname)) {
    return { ok: false, error: url.hostname.includes(".") ? TAPLINK_CUSTOM_DOMAIN_ERROR : TAPLINK_URL_ERROR };
  }
  const first = url.pathname.split("/").filter(Boolean)[0] ?? "";
  let slug = "";
  try {
    slug = decodeURIComponent(first);
  } catch {
    slug = "";
  }
  if (!SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug.toLowerCase())) {
    return { ok: false, error: TAPLINK_URL_ERROR };
  }
  return { ok: true, slug };
}

export function taplinkPageUrl(slug: string): string {
  return `https://taplink.cc/${encodeURIComponent(slug)}`;
}

// ─── Разбор HTML ────────────────────────────────────────────────────────────

type Json = Record<string, unknown>;

export interface TaplinkPageData {
  blocks: Array<{ type: string; options: unknown }>;
  account: Json | null;
  ogImage: string | null;
  ogTitle: string | null;
}

/** JSON-объект сразу после `marker` (`window.data =`): идём по скобкам с учётом строк. */
function readJsonObjectAfter(html: string, marker: string): Json | null {
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const start = html.indexOf("{", at + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(html.slice(start, i + 1));
          return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Json) : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function metaContent(html: string, property: string): string | null {
  const re = new RegExp(`<meta[^>]+property=["']${property}["'][^>]*content=["']([^"']*)["']`, "i");
  const m = html.match(re);
  return m ? decodeEntities(m[1]) : null;
}

export function extractTaplinkData(html: string): TaplinkPageData | null {
  const data = readJsonObjectAfter(html, "window.data =");
  if (!data || !Array.isArray(data.fields)) return null;
  const blocks: TaplinkPageData["blocks"] = [];
  for (const field of data.fields as unknown[]) {
    const items = (field as Json | null)?.items;
    if (!Array.isArray(items)) continue;
    for (const item of items as Json[]) {
      if (item && typeof item.block_type_name === "string") {
        blocks.push({ type: item.block_type_name, options: item.options });
      }
    }
  }
  return {
    blocks,
    account: readJsonObjectAfter(html, "window.account ="),
    ogImage: metaContent(html, "og:image"),
    ogTitle: metaContent(html, "og:title"),
  };
}

// ─── Блоки → визитка ────────────────────────────────────────────────────────

export interface TaplinkCardDraft {
  fullName: string;
  title: string | null;
  about: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  workHours: string | null;
  whatsapp: string | null;
  telegram: string | null;
  maxUrl: string | null;
  services: CardService[];
  socialLinks: CardSocialLink[];
  /** Фото с CDN Taplink — сервер копирует к нам и подставляет `avatarUrl`. */
  avatarSourceUrl: string | null;
  /** Фото из блоков «галерея» и «баннер» на CDN Taplink — сервер копирует к нам в `gallery`. */
  gallerySources: CardGalleryItem[];
}

export interface TaplinkImportReport {
  /** Что перенесли — для подсказки человеку («Перенесли: имя, 3 ссылки, 5 услуг»). */
  imported: string[];
  /** Блоки, которые не переносятся: тип → сколько. */
  skipped: Record<string, number>;
}

const ABOUT_MAX = 2000;
const TITLE_MAX = 120;
const SOCIAL_LINKS_MAX = 20;

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

/** HTML Taplink → обычный текст: переносы сохраняем, теги и невидимые символы убираем. */
export function cleanTaplinkText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return decodeEntities(
    raw
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function oneLine(raw: unknown, max: number): string {
  return cleanTaplinkText(raw).replace(/\s+/g, " ").trim().slice(0, max);
}

const SOCIAL_BY_CODE: Record<string, string> = {
  ig: "instagram",
  instagram: "instagram",
  vk: "vk",
  tk: "tiktok",
  tiktok: "tiktok",
  yt: "youtube",
  youtube: "youtube",
  fb: "facebook",
  facebook: "facebook",
  tw: "twitter",
  x: "twitter",
  li: "linkedin",
  linkedin: "linkedin",
  gh: "github",
  tg: "telegram",
  telegram: "telegram",
};

function socialTypeForUrl(url: string): string | null {
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return "";
    }
  })();
  if (/(^|\.)vk\.(com|ru)$/.test(host)) return "vk";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return "youtube";
  return null;
}

function telegramUsernameFromUrl(url: string): string | null {
  const m = url.match(/^https?:\/\/(?:www\.)?t(?:elegram)?\.me\/([A-Za-z][A-Za-z0-9_]{3,31})\/?$/i);
  return m ? m[1] : null;
}

function whatsappDigitsFromUrl(url: string): string | null {
  const m =
    url.match(/^https?:\/\/(?:www\.)?wa\.me\/\+?(\d{10,15})/i) ??
    url.match(/[?&]phone=\+?(\d{10,15})/i);
  return m && /whatsapp|wa\.me/i.test(url) ? m[1] : null;
}

function isMaxUrl(url: string): boolean {
  return /^https?:\/\/(?:www\.)?max\.ru\//i.test(url);
}

function priceText(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) return `${raw.toLocaleString("ru-RU").replace(/[\u00A0\u202F]/g, " ")} ₽`;
  const text = oneLine(raw, 40);
  return /^\d[\d\s]*$/.test(text) ? `${text} ₽` : text;
}

/** Часы работы из подписи на карте: «Ежедневно с 10:00 до 22:00», «пн–пт 9–18». */
/** Картинка блока Taplink: `filename` вида `f/e/a/9/62942227.jpg?0` лежит на `taplink.st/p/`. */
export function taplinkPictureUrl(filename: unknown): string | null {
  if (typeof filename !== "string") return null;
  const m = /^((?:[0-9a-f]\/){4}\d+\.(?:jpe?g|png|webp))(?:\?\d+)?$/i.exec(filename.trim());
  return m ? `https://taplink.st/p/${m[1]}` : null;
}

function looksLikeHours(text: string): boolean {
  return /(\d{1,2}[:.\-]\d{2}|\d{1,2}\s*[-–—]\s*\d{1,2})/.test(text) &&
    /(ежедн|пн|вт|ср|чт|пт|сб|вс|будн|выходн|круглосуточ|с\s*\d|до\s*\d|работа)/i.test(text);
}

export function taplinkToCardDraft(page: TaplinkPageData): {
  draft: TaplinkCardDraft;
  report: TaplinkImportReport;
} {
  const account = page.account ?? {};
  const avatar = (account.avatar ?? {}) as Json;
  const draft: TaplinkCardDraft = {
    fullName: "",
    title: null,
    about: null,
    phone: null,
    email: null,
    address: null,
    workHours: null,
    whatsapp: null,
    telegram: null,
    maxUrl: null,
    services: [],
    socialLinks: [],
    avatarSourceUrl: null,
    gallerySources: [],
  };
  const skipped: Record<string, number> = {};
  const aboutParts: string[] = [];
  const seenUrls = new Set<string>();
  let headingName = "";

  const addLink = (url: string | null, label: string, typeHint?: string) => {
    const safe = url ? safeHttpUrl(url) : null;
    if (!safe || seenUrls.has(safe) || draft.socialLinks.length >= SOCIAL_LINKS_MAX) return;
    // Мессенджеры — в крупные кнопки, если они ещё свободны.
    const tg = telegramUsernameFromUrl(safe);
    if (tg && !draft.telegram && typeHint !== "telegram") {
      draft.telegram = `@${tg}`;
      seenUrls.add(safe);
      return;
    }
    const wa = whatsappDigitsFromUrl(safe);
    if (wa && !draft.whatsapp) {
      draft.whatsapp = `+${wa}`;
      seenUrls.add(safe);
      return;
    }
    if (isMaxUrl(safe) && !draft.maxUrl) {
      draft.maxUrl = safe;
      seenUrls.add(safe);
      return;
    }
    seenUrls.add(safe);
    const type = typeHint ?? socialTypeForUrl(safe);
    if (type && type !== CUSTOM_SOCIAL_TYPE) {
      draft.socialLinks.push({ type, url: safe });
    } else {
      const text = oneLine(label, CUSTOM_SOCIAL_LABEL_MAX) || "Ссылка";
      draft.socialLinks.push({ type: CUSTOM_SOCIAL_TYPE, url: safe, label: text });
    }
  };

  const handleSpecialHref = (href: string): boolean => {
    if (/^tel:/i.test(href)) {
      if (!draft.phone) draft.phone = href.replace(/^tel:/i, "").trim();
      return true;
    }
    if (/^mailto:/i.test(href)) {
      if (!draft.email) draft.email = href.replace(/^mailto:/i, "").split("?")[0].trim().slice(0, 200);
      return true;
    }
    return false;
  };

  for (const block of page.blocks) {
    const o = (block.options && typeof block.options === "object" ? block.options : {}) as Json;
    switch (block.type) {
      case "avatar":
      case "break":
        break;
      case "text": {
        const text = cleanTaplinkText(o.text);
        if (!text) break;
        // Строка-ссылка — это ссылка, а не описание.
        if (/^https?:\/\/\S+$/i.test(text)) {
          addLink(text, text);
          break;
        }
        const isHeading = /^h[1-3]$/.test(String(o.text_size ?? "")) && text.length <= 60;
        if (isHeading && !headingName && !text.includes("\n")) headingName = text;
        else aboutParts.push(text);
        break;
      }
      case "link": {
        const value = typeof o.value === "string" ? o.value.trim() : "";
        const label = oneLine(o.title, CUSTOM_SOCIAL_LABEL_MAX);
        if (handleSpecialHref(value)) break;
        addLink(value, label);
        break;
      }
      case "messenger":
      case "socialnetworks": {
        const items = Array.isArray(o.items) ? (o.items as Json[]) : [];
        for (const item of items) {
          const code = String(item.n ?? item.i ?? "").toLowerCase();
          const value = typeof item.v === "string" ? item.v.trim() : "";
          const href = String(((item.link ?? {}) as Json).b ?? "");
          const label = oneLine(item.t, CUSTOM_SOCIAL_LABEL_MAX);
          if (block.type === "messenger") {
            if (code === "telegram" || code === "tg") {
              if (!draft.telegram && value) {
                draft.telegram = /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(value.replace(/^@/, ""))
                  ? `@${value.replace(/^@/, "")}`
                  : value;
                continue;
              }
            } else if (code === "whatsapp" || code === "wh") {
              const digits = phoneDigits(value) || whatsappDigitsFromUrl(href) || "";
              if (!draft.whatsapp && digits.length >= 10) {
                draft.whatsapp = `+${digits}`;
                continue;
              }
            } else if (code === "phone" || code === "call" || code === "tel" || /^tel:/i.test(href)) {
              if (!draft.phone && (value || href)) draft.phone = value || href.replace(/^tel:/i, "");
              continue;
            } else if (code === "email" || code === "mail" || /^mailto:/i.test(href)) {
              if (!draft.email) draft.email = (value || href.replace(/^mailto:/i, "")).slice(0, 200);
              continue;
            } else if (code === "max" || isMaxUrl(href)) {
              if (!draft.maxUrl && safeHttpUrl(href)) {
                draft.maxUrl = safeHttpUrl(href);
                continue;
              }
            }
            if (handleSpecialHref(href)) continue;
            addLink(href, label || code);
          } else {
            const type = SOCIAL_BY_CODE[code];
            addLink(href, label || code, type);
          }
        }
        break;
      }
      case "collapse":
      case "media": {
        const fields = Array.isArray(o.fields) ? (o.fields as Json[]) : [];
        for (const f of fields) {
          const title = oneLine(f.title, 200);
          const text = cleanTaplinkText(f.text);
          const part = [title, text].filter(Boolean).join(block.type === "media" ? " — " : "\n");
          if (part) aboutParts.push(part);
        }
        break;
      }
      case "map": {
        const markers = Array.isArray(o.markers) ? (o.markers as Json[]) : [];
        const first = markers[0];
        if (first) {
          const title = oneLine(first.title, 300);
          const text = oneLine(first.text, 300);
          if (title && !draft.address) draft.address = title;
          if (text) {
            if (!draft.workHours && looksLikeHours(text)) draft.workHours = text.slice(0, 300);
            else aboutParts.push(text);
          }
        }
        break;
      }
      case "pricing": {
        const fields = Array.isArray(o.fields) ? (o.fields as Json[]) : [];
        for (const f of fields) {
          const name = oneLine(f.title, 120);
          if (!name || draft.services.length >= MAX_CARD_SERVICES) continue;
          draft.services.push({ name, price: priceText(f.price) });
        }
        break;
      }
      case "pictures":
      case "banner": {
        const list = block.type === "pictures" ? (Array.isArray(o.list) ? (o.list as Json[]) : []) : [o];
        let added = 0;
        for (const item of list) {
          const url = taplinkPictureUrl(((item.p ?? {}) as Json).filename);
          if (!url || draft.gallerySources.length >= MAX_CARD_GALLERY) continue;
          if (draft.gallerySources.some((g) => g.url === url)) continue;
          const caption = oneLine(item.t, 120) || oneLine(item.s, 120);
          draft.gallerySources.push(caption ? { url, caption } : { url });
          added += 1;
        }
        if (!added && list.length) skipped[block.type] = (skipped[block.type] ?? 0) + 1;
        break;
      }
      default:
        skipped[block.type] = (skipped[block.type] ?? 0) + 1;
    }
  }

  const accountTitle = oneLine(avatar.title, TITLE_MAX);
  const ogName = (page.ogTitle ?? "").replace(/\s+at Taplink$/i, "").trim();
  const nickname = typeof account.nickname === "string" ? account.nickname : "";
  draft.fullName = (accountTitle || headingName || ogName || nickname).slice(0, TITLE_MAX);
  if (headingName && headingName !== draft.fullName) aboutParts.unshift(headingName);

  const bio = cleanTaplinkText(avatar.bio);
  if (bio) {
    // Короткая подпись — профессия, длинная — в «О себе».
    if (bio.length <= 80 && !bio.includes("\n")) draft.title = bio;
    else aboutParts.unshift(bio);
  }
  if (aboutParts.length) draft.about = aboutParts.join("\n\n").slice(0, ABOUT_MAX).trim();

  const og = page.ogImage ? safeHttpUrl(page.ogImage) : null;
  if (og && /(^|\.)taplink\.(st|cc|ru)$/i.test(new URL(og).hostname) && avatar.path) {
    draft.avatarSourceUrl = og;
  }

  const imported: string[] = [];
  if (draft.fullName) imported.push("имя");
  if (draft.title) imported.push("подпись");
  if (draft.avatarSourceUrl) imported.push("фото");
  if (draft.about) imported.push("описание");
  if (draft.phone) imported.push("телефон");
  const messengers = [draft.whatsapp && "WhatsApp", draft.telegram && "Telegram", draft.maxUrl && "MAX"].filter(Boolean);
  if (messengers.length) imported.push(messengers.join(", "));
  if (draft.socialLinks.length) imported.push(`ссылок: ${draft.socialLinks.length}`);
  if (draft.services.length) imported.push(`услуг: ${draft.services.length}`);
  if (draft.address) imported.push("адрес");
  if (draft.workHours) imported.push("часы работы");
  if (draft.gallerySources.length) imported.push(`фото работ: ${draft.gallerySources.length}`);

  return { draft, report: { imported, skipped } };
}

/** Названия блоков, которые не переносятся, — для подсказки «перенесите вручную». */
export const TAPLINK_SKIPPED_LABELS: Record<string, string> = {
  pictures: "галерея фото",
  banner: "баннеры",
  html: "HTML-вставки",
  form: "формы",
  plans: "тарифы и товары",
  "digitals-product": "товары",
  video: "видео",
  music: "музыка",
  timer: "таймер",
  zero: "свободные блоки",
};
