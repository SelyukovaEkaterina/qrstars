/**
 * Ссылка на карточку организации в 2GIS: `2gis.ru/{город}/firm/{id}` или короткая `go.2gis.com/…`.
 * «Поделиться» в 2GIS сейчас даёт `2gis.ru/{город}/geo/{id}?inv_by=…` — для организации 2GIS сам
 * отвечает редиректом на `/firm/{id}`, для здания остаётся на `/geo/`. По id здание от организации
 * в общем случае не отличить, поэтому из `/geo/` берём только проверенные префиксы (`GEO_FIRM_ID_RE`).
 * Без зависимостей — используется и в мастере (клиент), и в API.
 */

import { toSafeHttpUrl } from "./platform-url-input";

export const TWO_GIS_URL_REQUIRED_ERROR =
  "Укажите ссылку на карточку в 2GIS — по ней гости с оценкой 4–5★ перейдут оставить отзыв";

export const TWO_GIS_URL_INVALID_ERROR =
  "Нужна ссылка на карточку организации в 2GIS: откройте её и нажмите «Поделиться». Ссылка на поиск или здание не подойдёт";

/** Вставили не ссылку: название организации, адрес, телефон. */
export const TWO_GIS_URL_NOT_A_LINK_ERROR =
  "Это не ссылка. Откройте организацию в 2GIS, нажмите «Поделиться» → «Скопировать ссылку» и вставьте её сюда — она начинается с https://2gis.ru/ или https://go.2gis.com/";

/** Ссылка на другой сайт (не 2GIS и не Яндекс.Карты). */
export const TWO_GIS_URL_OTHER_SITE_ERROR =
  "Это ссылка не на 2GIS. Нужна ссылка на карточку организации: https://2gis.ru/…/firm/… или https://go.2gis.com/…";

const TWO_GIS_HOST_RE = /(^|\.)2gis\.(ru|com|kz|kg|uz)$/i;
/**
 * Id из `/geo/{id}`, которые точно организации (проверено 2026-11-22 редиректом 2gis.ru на `/firm/`):
 * `70000001…` — филиал, `2111…` — организация (как в account.2gis.com/orgs/{id}).
 * Здания (`70030076…`, `4504235…`) остаются на `/geo/` и сюда не попадают.
 */
const GEO_FIRM_ID_RE = /^(70000001|2111)\d{9,}$/;
const YANDEX_MAPS_HOST_RE = /(^|\.)yandex\.(ru|com|by|kz|uz)$/i;

/**
 * «Поделиться» в приложении 2GIS копирует текст вместе со ссылкой
 * («Кафе Ромашка, Ленина 1\nhttps://go.2gis.com/abc12»). Достаём из текста саму ссылку.
 */
export function extractPastedUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!/\s/.test(trimmed)) return trimmed;
  const withScheme = trimmed.match(/https?:\/\/[^\s<>"']+/i);
  const bare = withScheme ?? trimmed.match(/(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"']+/i);
  return bare ? bare[0].replace(/[.,;:!?)\]]+$/, "") : trimmed;
}

function parseUrl(raw: string): URL | null {
  const trimmed = extractPastedUrl(raw);
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

/** В поле 2GIS вставили ссылку Яндекс.Карт — мастер переключает площадку. */
export function isYandexMapsLink(raw: string | null | undefined): boolean {
  const url = raw ? parseUrl(raw) : null;
  return !!url && YANDEX_MAPS_HOST_RE.test(url.hostname) && /(^|\/)maps(\/|$)/i.test(url.pathname);
}

/** Канонический вид ссылки или null, если это не карточка организации. */
export function normalizeTwoGisUrl(raw: string | null | undefined): string | null {
  const url = raw ? parseUrl(raw) : null;
  if (!url || !TWO_GIS_HOST_RE.test(url.hostname)) return null;
  const host = url.hostname.toLowerCase();

  // Короткая ссылка из «Поделиться» — ведёт на карточку редиректом.
  if (host.startsWith("go.")) {
    const path = url.pathname.replace(/\/+$/, "");
    return path ? `https://${host}${path}` : null;
  }

  const segments = url.pathname.split("/").filter(Boolean);
  const lower = segments.map((s) => s.toLowerCase());

  // Личный кабинет 2GIS: account.2gis.com/orgs/{org}/branches/{id} — id филиала = id карточки.
  if (host.startsWith("account.")) {
    const branchIndex = lower.indexOf("branches");
    const branchId = branchIndex >= 0 ? segments[branchIndex + 1] : undefined;
    return branchId && /^\d+$/.test(branchId) ? `https://2gis.ru/firm/${branchId}` : null;
  }

  // `firm/{id}` — карточка; `reviews/{id}` — страница отзывов карточки (отзывы есть только у организаций);
  // `geo/{id}` — то, что копирует «Поделиться», если id — организация.
  let index = lower.indexOf("firm");
  if (index < 0) index = lower.indexOf("reviews");
  let firmId = index >= 0 ? segments[index + 1] : undefined;
  if (!firmId) {
    index = lower.indexOf("geo");
    const geoId = index >= 0 ? segments[index + 1] : undefined;
    firmId = geoId && GEO_FIRM_ID_RE.test(geoId) ? geoId : undefined;
  }
  if (!firmId || !/^\d+$/.test(firmId)) return null;
  const city = index > 0 && /^[a-z_-]+$/i.test(segments[0]) ? `/${segments[0]}` : "";
  return `https://${host}${city}/firm/${firmId}`;
}

/** Ссылка на 2GIS, но не на карточку (поиск, здание, неизвестный формат) — пускаем с предупреждением. */
export const TWO_GIS_URL_NOT_CARD_WARNING =
  "Похоже, это ссылка не на карточку организации, а на поиск или здание. Гости с оценкой 4–5★ попадут на эту страницу, а не в форму отзыва. Проверьте: откройте ссылку и убедитесь, что видна ваша организация.";

export function twoGisOtherSiteWarning(host: string): string {
  return `Это ссылка не на 2GIS, а на ${host}. Гости с оценкой 4–5★ попадут туда. Если так и задумано — сохраните.`;
}

export type TwoGisInputCheck =
  | { ok: true; url: string; warning?: undefined; reason?: undefined }
  | { ok: true; url: string; warning: string; reason: "two_gis_not_card" | "other_site" }
  | { ok: false; error: string };

/**
 * Мягкая проверка поля 2GIS (с 2026-11-23). Жёстко отклоняем только то, что ссылкой не является
 * (название, телефон) или не http(s) — это защита от `javascript:`. Любую другую ссылку пускаем:
 * карточка нормализуется до `/firm/{id}`, остальное сохраняется как есть с предупреждением —
 * 2GIS меняет формат ссылок, и строгая проверка отсекала правильные (см. `/geo/{id}`).
 * Ссылку Яндекс.Карт мастер перехватывает раньше (`isYandexMapsLink`) и переключает площадку.
 */
export function checkTwoGisInput(raw: string | null | undefined): TwoGisInputCheck {
  if (!raw?.trim()) return { ok: false, error: TWO_GIS_URL_REQUIRED_ERROR };
  const card = normalizeTwoGisUrl(raw);
  if (card) return { ok: true, url: card };
  const url = parseUrl(raw);
  const safe = url ? toSafeHttpUrl(url.href) : null;
  if (!url || !safe) return { ok: false, error: TWO_GIS_URL_NOT_A_LINK_ERROR };
  if (TWO_GIS_HOST_RE.test(url.hostname)) {
    return { ok: true, url: safe, warning: TWO_GIS_URL_NOT_CARD_WARNING, reason: "two_gis_not_card" };
  }
  const host = url.hostname.replace(/^www\./i, "");
  return { ok: true, url: safe, warning: twoGisOtherSiteWarning(host), reason: "other_site" };
}

export function twoGisUrlError(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return TWO_GIS_URL_REQUIRED_ERROR;
  if (normalizeTwoGisUrl(raw)) return null;
  const url = parseUrl(raw);
  if (!url) return TWO_GIS_URL_NOT_A_LINK_ERROR;
  return TWO_GIS_HOST_RE.test(url.hostname) ? TWO_GIS_URL_INVALID_ERROR : TWO_GIS_URL_OTHER_SITE_ERROR;
}

/** Метки из рекламы/статей про 2ГИС — в мастере сразу предлагаем 2ГИС. */
export function utmPointsToTwoGis(...values: (string | null | undefined)[]): boolean {
  return values.some((v) => !!v && /2gis|2гис/i.test(v));
}
