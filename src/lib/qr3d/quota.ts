/**
 * Бесплатно — один 3D-ролик в день (МСК) на браузер, на PRO/«Сети» — без лимита.
 * Рендер идёт на устройстве клиента, сервер его не видит, поэтому счётчик локальный: это витрина тарифа, а не защита.
 * Рендер на нашем сервере ограничен отдельно, по IP (`qr3d-jobs.ts`).
 */
export const QR3D_FREE_PER_DAY = 1;
const KEY = "qrstars_qr3d_day_v1";

export const mskDay = (now = Date.now()) => new Date(now + 3 * 3600_000).toISOString().slice(0, 10);
type Store = Pick<Storage, "getItem" | "setItem">;
const store = (): Store | null => { try { return window.localStorage; } catch { return null; } };

export function qr3dUsedToday(s: Store | null = store(), now = Date.now()): number {
  try {
    const v = JSON.parse(s?.getItem(KEY) ?? "null") as { day?: string; n?: number } | null;
    return v?.day === mskDay(now) && typeof v.n === "number" ? v.n : 0;
  } catch { return 0; }
}
export const qr3dFreeLeft = (s?: Store | null, now?: number) => Math.max(0, QR3D_FREE_PER_DAY - qr3dUsedToday(s, now));
export function markQr3dUsed(s: Store | null = store(), now = Date.now()): void {
  try { s?.setItem(KEY, JSON.stringify({ day: mskDay(now), n: qr3dUsedToday(s, now) + 1 })); } catch { /* приватный режим */ }
}
