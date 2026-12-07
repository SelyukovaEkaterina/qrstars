/**
 * «Приложение на телефоне» (PWA) для микросайта и визитки на коротком адресе `{slug}.qrstars.ru` (PRO / «Сеть»).
 * Чистые функции без Prisma: пути, манифест, события. Серверная загрузка проекта — `site-app-server.ts`.
 *
 * Приложение живёт только на поддомене: у каждого поддомена свой origin, значит своя иконка,
 * свой service worker и кэш, и всё это не пересекается с кабинетом на app.qrstars.ru.
 */

export const SITE_APP_MANIFEST_PATH = "/manifest.webmanifest";
export const SITE_APP_SW_PATH = "/sw.js";
/** Файл service worker в `public/`; на поддомене его отдаёт `/sw.js` (перезапись в middleware). */
export const SITE_APP_SW_FILE = "/site-app-sw.js";
export const SITE_APP_ICON_SIZES = [180, 192, 512] as const;
export type SiteAppIconSize = (typeof SITE_APP_ICON_SIZES)[number];

/** Служебный slug демо-приложения: `demo.qrstars.ru` → `/q/demo-landing`. В БД такого адреса быть не может (зарезервирован). */
export const SITE_APP_DEMO_SLUG = "demo";

export function siteAppIconPath(size: SiteAppIconSize): string {
  return `/app-icon-${size}.png`;
}

export function isSiteAppIconSize(value: number): value is SiteAppIconSize {
  return (SITE_APP_ICON_SIZES as readonly number[]).includes(value);
}

/**
 * Внутренний путь для служебных файлов приложения на поддомене или null.
 * `/manifest.webmanifest` → `/a/{slug}/manifest.webmanifest`, `/app-icon-192.png` → `/a/{slug}/app-icon/192`,
 * `/sw.js` → `/site-app-sw.js`.
 */
export function siteAppRewritePath(pathname: string, slug: string): string | null {
  if (pathname === SITE_APP_MANIFEST_PATH) return `/a/${slug}/manifest.webmanifest`;
  if (pathname === SITE_APP_SW_PATH) return SITE_APP_SW_FILE;
  const prefix = "/app-icon-";
  if (pathname.startsWith(prefix) && pathname.endsWith(".png")) {
    const size = Number(pathname.slice(prefix.length, -".png".length));
    if (Number.isInteger(size) && isSiteAppIconSize(size)) return `/a/${slug}/app-icon/${size}`;
  }
  return null;
}

/** Подпись под значком: до 12 символов, без кавычек. «Кофейня «Бобр»» → «Кофейня Бобр». */
export function siteAppShortName(name: string): string {
  const clean = name.replace(/[«»"„“”']/g, "").replace(/\s+/g, " ").trim() || "Сайт";
  if (clean.length <= 12) return clean;
  // Название в кавычках обычно и есть имя: «Кофейня «Бобрёнок у моря»» → «Бобрёнок у моря» не влезет — берём слова.
  const quoted = /«([^»]+)»/.exec(name)?.[1]?.trim();
  if (quoted && quoted.length <= 12) return quoted;
  const words = clean.split(" ");
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > 12) break;
    out = next;
  }
  return out || clean.slice(0, 12);
}

export interface SiteAppManifestInput {
  name: string;
  description?: string | null;
  brandColor: string;
  appearance: "light" | "dark";
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function buildSiteAppManifest(input: SiteAppManifestInput) {
  const name = input.name.trim().slice(0, 60) || "Сайт";
  const theme = HEX_COLOR_RE.test(input.brandColor) ? input.brandColor : "#4f46e5";
  const background = input.appearance === "dark" ? "#0f172a" : "#ffffff";
  return {
    id: "/",
    name,
    short_name: siteAppShortName(name),
    ...(input.description?.trim() ? { description: input.description.trim().slice(0, 200) } : {}),
    lang: "ru",
    start_url: "/",
    scope: "/",
    display: "standalone" as const,
    orientation: "portrait" as const,
    background_color: background,
    theme_color: theme,
    icons: [
      { src: siteAppIconPath(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: siteAppIconPath(512), sizes: "512x512", type: "image/png", purpose: "any" },
      // Картинка значка занимает центр (безопасная зона маски), поэтому годится и как maskable.
      { src: siteAppIconPath(512), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/**
 * События приложения от гостя (`POST /api/site-app-event`), id хранятся в колонках `SiteVisitStat` — не переименовывать.
 * prompt_shown — показали предложение установить, installed — установили (Android: `appinstalled`,
 * iOS: первый запуск со значка), launch — запуск со значка (раз на сессию).
 */
export const SITE_APP_EVENTS = ["prompt_shown", "installed", "launch"] as const;
export type SiteAppEvent = (typeof SITE_APP_EVENTS)[number];

export function isSiteAppEvent(value: unknown): value is SiteAppEvent {
  return typeof value === "string" && (SITE_APP_EVENTS as readonly string[]).includes(value);
}

/** Колонка `SiteVisitStat` для события. */
export const SITE_APP_EVENT_COLUMN = {
  prompt_shown: "appPromptShown",
  installed: "appInstalls",
  launch: "appLaunches",
} as const satisfies Record<SiteAppEvent, string>;

/** Предложение установить — со второго захода (кроме демо), после «Не сейчас» — не раньше чем через 30 дней. */
export const SITE_APP_PROMPT_MIN_VISITS = 2;
export const SITE_APP_PROMPT_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

export function shouldOfferSiteAppInstall(opts: {
  visits: number;
  dismissedAt: number | null;
  now: number;
  standalone: boolean;
  demo?: boolean;
}): boolean {
  if (opts.standalone) return false;
  if (opts.dismissedAt && opts.now - opts.dismissedAt < SITE_APP_PROMPT_SNOOZE_MS) return false;
  return opts.demo ? true : opts.visits >= SITE_APP_PROMPT_MIN_VISITS;
}

/** iOS Safari (включая Chrome на iOS 16.4+) умеет «На экран „Домой“»; встроенные браузеры мессенджеров — нет. */
export function canAddToHomeScreenIos(ua: string): boolean {
  const ios = /iPhone|iPad|iPod/i.test(ua);
  if (!ios) return false;
  if (/Telegram|Instagram|FBAN|FBAV|VKClient|YaBrowser|YandexSearch|OKApp|MAX\//i.test(ua)) return false;
  return /Safari\//i.test(ua);
}
