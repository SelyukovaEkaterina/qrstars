/** Настройки движения 3D-кода поверх стиля. id уходят в очередь рендера и цели Метрики — не переименовывать. */
import type { Qr3dBadge } from "./badges";
import type { Qr3dState, Qr3dStyle } from "./styles";

export const QR3D_CAMERAS = [
  { id: "sway", label: "Покачивание", hint: "Код плавно ходит по кругу" },
  { id: "swing", label: "Влево-вправо", hint: "Поворот из стороны в сторону" },
  { id: "nod", label: "Кивок", hint: "Наклон вперёд и назад" },
  { id: "zoom", label: "Наезд", hint: "Код приближается и отъезжает" },
  { id: "spin", label: "Полный оборот", hint: "Код делает оборот и замирает лицом к зрителю" },
  { id: "still", label: "Без движения", hint: "Код стоит ровно, легче всего сканировать" },
] as const;
export const QR3D_AMPS = [
  { id: "soft", label: "Мягко", k: 0.55 },
  { id: "normal", label: "Обычно", k: 1 },
  { id: "strong", label: "Сильно", k: 1.45 },
] as const;
/** `k` — во сколько раз меняется число кадров цикла: частота кадров остаётся прежней, движение не дёргается. */
export const QR3D_SPEEDS = [
  { id: "slow", label: "Медленно", k: 5 / 3 },
  { id: "normal", label: "Обычно", k: 1 },
  { id: "fast", label: "Быстро", k: 2 / 3 },
] as const;
export const QR3D_BADGE_MOVES = [
  { id: "style", label: "Как в стиле" },
  { id: "spin", label: "Крутится" },
  { id: "jump", label: "Подпрыгивает" },
  { id: "pulse", label: "Пульсирует" },
  { id: "still", label: "Стоит" },
] as const;
export const QR3D_WAVES = [{ id: "on", label: "Движутся" }, { id: "off", label: "Стоят" }] as const;

export type Qr3dMotion = {
  camera: (typeof QR3D_CAMERAS)[number]["id"];
  amp: (typeof QR3D_AMPS)[number]["id"];
  speed: (typeof QR3D_SPEEDS)[number]["id"];
  badgeMove: (typeof QR3D_BADGE_MOVES)[number]["id"];
  wave: (typeof QR3D_WAVES)[number]["id"];
};
export const QR3D_MOTION_DEFAULT: Qr3dMotion = { camera: "sway", amp: "normal", speed: "normal", badgeMove: "style", wave: "on" };
/** Списки для интерфейса и проверки на сервере: порядок — порядок показа. */
export const QR3D_MOTION_FIELDS = [
  { key: "camera", label: "Камера", options: QR3D_CAMERAS },
  { key: "amp", label: "Размах", options: QR3D_AMPS },
  { key: "speed", label: "Скорость", options: QR3D_SPEEDS },
  { key: "badgeMove", label: "Значок", options: QR3D_BADGE_MOVES },
  { key: "wave", label: "Модули кода", options: QR3D_WAVES },
] as const satisfies readonly { key: keyof Qr3dMotion; label: string; options: readonly { id: string; label: string }[] }[];

/** Пустое поле — значение по умолчанию (старая вкладка), незнакомое — `null`. */
export function parseQr3dMotion(v: Record<string, unknown>): Qr3dMotion | null {
  const out: Record<string, string> = { ...QR3D_MOTION_DEFAULT };
  for (const f of QR3D_MOTION_FIELDS) {
    if (v[f.key] === undefined) continue;
    const hit = f.options.find((o) => o.id === v[f.key]);
    if (!hit) return null;
    out[f.key] = hit.id;
  }
  return out as Qr3dMotion;
}
export const qr3dSpeed = (id?: string) => QR3D_SPEEDS.find((s) => s.id === id)?.k ?? 1;

const TAU = Math.PI * 2;
const ease = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * x * (x * (x * 6 - 15) + 10); };

/** Кадр стиля с настройками движения. `deep` — фон отодвинут: при обороте край плиты иначе проходит сквозь него. */
export function qr3dFrame(style: Qr3dStyle, badge: Qr3dBadge, t: number, m: Qr3dMotion = QR3D_MOTION_DEFAULT): Qr3dState & { deep: boolean } {
  const s = style.state(t, badge), rest = m.wave === "off" || m.badgeMove !== "style" ? style.state(0, badge) : s;
  const k = QR3D_AMPS.find((a) => a.id === m.amp)?.k ?? 1, sin = Math.sin(TAU * t);
  let { yaw, pitch, roll, pos } = s;
  switch (m.camera) {
    case "sway": yaw *= k; pitch *= k; roll *= k; break;
    case "swing": yaw = 0.31 * k * sin; pitch = -0.05; roll = 0; break;
    case "nod": yaw = 0; pitch = 0.24 * k * sin; roll = 0; break;
    case "zoom": yaw = 0.05 * sin; pitch = -0.03; roll = 0; pos = [0, 0, 8 * k * (0.5 - 0.5 * Math.cos(TAU * t))]; break;
    // 60% цикла код смотрит на зрителя, чтобы его успели отсканировать
    case "spin": yaw = TAU * ease((t - 0.3) / 0.4) + 0.12 * k * sin; pitch = -0.04; roll = 0; break;
    case "still": yaw = pitch = roll = 0; pos = [0, 0, 0]; break;
  }
  const b = { ...s.badge }, r = rest.badge;
  if (m.badgeMove !== "style") Object.assign(b, { z: r.z, rotY: 0, rotX: 0, s: r.s });
  if (m.badgeMove === "spin") { const a = Math.min(1, Math.max(0, (t - 0.15) / 0.7)); b.rotY = TAU * ease(a); b.z += 4.6 * Math.sin(Math.PI * ease(a)); }
  if (m.badgeMove === "jump") b.z += 3.6 * Math.abs(Math.sin(TAU * t));
  if (m.badgeMove === "pulse") b.s *= 1 + 0.1 * Math.max(0, Math.sin(TAU * t * 2)) ** 2;
  return { ...s, yaw, pitch, roll, pos, badge: b, cell: m.wave === "off" ? rest.cell : s.cell, deep: m.camera === "spin" };
}
