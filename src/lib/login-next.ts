/**
 * Возврат на нужную страницу кабинета после входа.
 *
 * Без сессии `/dashboard/…` отправляет на `/login?next=…` (src/middleware.ts). Раньше адрес терялся:
 * кнопка «Подключить PRO» из письма после входа открывала главную кабинета, а не тарифы.
 * Для входа через VK и Яндекс адрес переживает уход на чужой домен в короткой cookie.
 */
export const LOGIN_NEXT_PARAM = "next";
export const LOGIN_NEXT_COOKIE = "qrstars_login_next";
const LOGIN_NEXT_MAX_AGE_SEC = 15 * 60;
const MAX_LENGTH = 500;

/** Только свой кабинет: никаких внешних адресов, `//host`, `..` и обратных слешей. */
export function safeLoginNext(raw: string | null | undefined): string | null {
  if (!raw || raw.length > MAX_LENGTH) return null;
  if (!/^\/dashboard(?:[/?]|$)/.test(raw)) return null;
  if (/[\\\u0000-\u0020\u007f]/.test(raw)) return null;
  try {
    const url = new URL(raw, "https://app.invalid");
    if (url.origin !== "https://app.invalid" || !/^\/dashboard(?:\/|$)/.test(url.pathname)) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** Значение cookie может прийти закодированным или уже раскодированным. */
export function readLoginNextCookie(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return safeLoginNext(decodeURIComponent(raw)) ?? safeLoginNext(raw);
  } catch {
    return safeLoginNext(raw);
  }
}

/** Адрес входа для запроса без сессии; главная кабинета открывается и так. */
export function loginPathFor(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  params.delete("_rsc");
  const query = params.toString();
  const next = safeLoginNext(`${pathname}${query ? `?${query}` : ""}`);
  if (!next || next === "/dashboard") return "/login";
  return `/login?${new URLSearchParams({ [LOGIN_NEXT_PARAM]: next }).toString()}`;
}

export function hasSessionCookie(names: string[]): boolean {
  // Длинный JWT NextAuth режет на части: `…session-token.0`, `.1`.
  return names.some((name) => /^(?:__Secure-)?next-auth\.session-token(?:\.\d+)?$/.test(name));
}

/**
 * Браузер: запомнить `next` на время OAuth. На `/register` и при обычном входе cookie стирается,
 * чтобы старый адрес не увёл нового пользователя мимо мастера.
 */
export function rememberLoginNext(pathname: string, search: string): void {
  if (typeof document === "undefined") return;
  const next =
    pathname === "/login" ? safeLoginNext(new URLSearchParams(search).get(LOGIN_NEXT_PARAM)) : null;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    `${LOGIN_NEXT_COOKIE}=${next ? encodeURIComponent(next) : ""}` +
    `; Path=/; Max-Age=${next ? LOGIN_NEXT_MAX_AGE_SEC : 0}; SameSite=Lax${secure}`;
}
