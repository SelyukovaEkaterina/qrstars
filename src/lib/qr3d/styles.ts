/**
 * Стили 3D-кода. `state(t, badge)` — кадр зацикленной анимации, t ∈ [0, 1).
 * Модули всегда тёмные на светлой плите — иначе камеры не читают. `id` не переименовывать, новые — в конец.
 */
import type { Qr3dBadge } from "./badges";

export type Rgb = number[];
type Light = { dir: number[]; cos: number; col: Rgb };
type Strip = { dir: number[]; up: number[]; w: number; h: number; col: Rgb };
/** type: 0 глянец, 1 металл, 2 мыльный пузырь, 3 матовый. */
type Ball = { c: number[]; r: number; col: Rgb; type: number };
export type Qr3dState = {
  yaw: number; pitch: number; roll: number; pos: number[];
  backdrop: [Rgb, Rgb, number];
  plate: { col: Rgb; rough: number; metal?: number; emis?: number };
  module: { rough: number; round: number; metal?: number; trans?: number; /** Форма модуля: коробка, круглый столбик, кубик с шипом. */ shape?: "box" | "pin" | "brick"; windows?: boolean };
  cell: (x: number, y: number, d: number) => { h: number; w: number; col: Rgb; /** Подскок над плитой. */ z?: number };
  finder: { col: Rgb; inner: Rgb; h: number; rough: number; lift: number; metal?: number; trans?: number };
  badge: { z: number; rotY: number; rotX: number; s: number; rough: number; metal?: number; col?: Rgb };
  tube?: { r: number; k: number; hue: number; off: number; z: number; cols: Rgb[] };
  lights: Light[]; strips: Strip[]; env: [Rgb, Rgb]; exposure: number; bloom?: number; spheres: Ball[];
};
export type Qr3dStyleId = "studio" | "neon" | "gold" | "glass" | "candy" | "lava" | "brick" | "city" | "paper" | "chrome";
export type Qr3dStyle = { id: Qr3dStyleId; label: string; hint: string; state: (t: number, badge: Qr3dBadge) => Qr3dState };

const TAU = Math.PI * 2;
export const hex = (h: string): Rgb => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const mix = (a: Rgb, b: Rgb, k: number): Rgb => a.map((v, i) => v + (b[i] - v) * k);
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (v: number) => { const x = clamp(v); return x * x * x * (x * (x * 6 - 15) + 10); };
const ramp = (cols: Rgb[], v: number): Rgb => { const x = clamp(v) * (cols.length - 1); const i = Math.min(cols.length - 2, Math.floor(x)); return mix(cols[i], cols[i + 1], x - i); };
const nrm = (v: number[]) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const sway = (t: number, y = 0.24, x = 0.14) => ({ yaw: y * Math.sin(TAU * t), pitch: x * Math.cos(TAU * t) - 0.04, roll: 0.025 * Math.sin(TAU * t + 1), pos: [0, 0.35 * Math.sin(TAU * t * 2), 0] });
const cone = (dir: number[], deg: number, col: Rgb, k: number): Light => ({ dir: nrm(dir), cos: Math.cos((deg * Math.PI) / 180), col: col.map((c) => c * k) });
const strip = (dir: number[], up: number[], w: number, h: number, k: number, col: Rgb = [1, 1, 1]): Strip => { const d = nrm(dir); const dot = up[0] * d[0] + up[1] * d[1] + up[2] * d[2]; return { dir: d, up: nrm(up.map((u, i) => u - d[i] * dot)), w, h, col: col.map((c) => c * k) }; };
const warm = [1, 0.93, 0.84], cool = [0.82, 0.91, 1], white = [1, 1, 1];
/** Ограничиваем яркость: оранжевые и голубые модули камера принимает за светлые. */
const darkInk = (c: Rgb): Rgb => { const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return l > 0.075 ? c.map((v) => (v * 0.075) / l) : c; };
/** Постоянное «случайное» число модуля: одинаковое во всех кадрах. */
const rand = (x: number, y: number) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
type BallSpec = [x: number, y: number, z: number, r: number, col: Rgb, type: number, phase: number];
const float = (t: number, list: BallSpec[]): Ball[] => list.map(([x, y, z, r, col, type, ph]) => ({ c: [x + 0.5 * Math.cos(TAU * (t + ph)), y + 1.1 * Math.sin(TAU * (t + ph)), z], r, col, type }));

export const QR3D_STYLES: Qr3dStyle[] = [
  {
    id: "studio", label: "Студия", hint: "Значок подпрыгивает, по коду идёт волна",
    state(t, badge) {
      const brand = hex(badge.color), light = hex(badge.scene?.[0] ?? badge.color), deep = hex(badge.scene?.[1] ?? badge.color);
      // волна и глазки — тёмный тон площадки: светлый голубой камера может не прочитать
      const ink = darkInk(mix(deep, brand, badge.id === "play" ? 0.6 : 0.15));
      // прыжок значка с оборотом, приземление в 0.5 → волна по модулям
      const a = clamp((t - 0.12) / 0.38), up = Math.sin(Math.PI * a), land = t - 0.5;
      const sq = land > 0 ? Math.exp(-land * 16) * Math.sin(land * 60) * 0.5 : 0;
      return {
        ...sway(t), backdrop: [light, deep, 0.6], plate: { col: hex("#fbf7f4"), rough: 0.32 },
        module: { rough: 0.16, round: 0.2 },
        cell: (x, y, d) => { const f = land * 46 - d; const w = land > 0 ? 1.7 * Math.exp(-f * f / 7) * Math.exp(-land * 3.2) : 0; return { h: 0.6 + w, w: 0.495, col: ramp([hex("#17151c"), hex("#17151c"), ink], w * 1.2) }; },
        finder: { col: hex("#17151c"), inner: ink, h: 0.7, rough: 0.14, lift: 0.3 },
        badge: { z: 1.15 + 7.5 * up + sq * 0.4, rotY: TAU * smooth(a), rotX: 0, s: 1, rough: 0.13 },
        lights: [cone([-0.7, 0.8, 0.6], 17, warm, 17), cone([0.9, 0.1, 0.7], 24, [1, 0.75, 0.72], 2.6)],
        strips: [strip([-0.9, 0.35, 0.55], [0, 1, 0], 0.16, 0.9, 6), strip([0.35, 0.95, 0.5], [1, 0, 0], 0.12, 1.1, 6)],
        env: [[0.55, 0.45, 0.45], [0.16, 0.1, 0.1]], exposure: 0.92,
        spheres: float(t, [[-19.5, 13, -5, 2.6, light, 0, 0], [20, -15, -4, 3.4, brand, 0, 0.35], [18.5, 18.5, -9, 1.6, hex("#ffffff"), 0, 0.6], [-20, -17, -7, 1.7, hex("#ffffff"), 0, 0.8]]),
      };
    },
  },
  {
    id: "neon", label: "Неон", hint: "Светящаяся рамка, тёмная сцена",
    state(t) {
      const p = Math.max(0, Math.sin(TAU * t * 2)) ** 4;
      return {
        ...sway(t, 0.24, 0.14), backdrop: [hex("#2a2738"), hex("#15131f"), 0.5], plate: { col: hex("#eef0ff"), rough: 0.35, emis: 0.62 },
        module: { rough: 0.12, round: 0.12 },
        cell: (x, y, d) => ({ h: 0.55 + 0.8 * Math.max(0, Math.sin(TAU * (t * 2 - d / 22))) ** 5, w: 0.495, col: [0.012, 0.01, 0.028] }),
        finder: { col: [0.012, 0.01, 0.028], inner: hex("#4b08b8"), h: 0.65, rough: 0.1, lift: 0.4 },
        badge: { z: 1.4 + 0.8 * p, rotY: 0.4 * Math.sin(TAU * t), rotX: 0, s: 0.95 + 0.07 * p, rough: 0.1 },
        tube: { r: 0.36, k: 7.5, hue: t, off: 1.5, z: -1.2, cols: [[1, 0.03, 0.42], [0.36, 0.06, 1], [0.0, 0.62, 1]] },
        lights: [cone([-0.7, 0.85, 0.5], 24, cool, 6)],
        strips: [strip([-0.8, 0.5, 0.6], [0, 1, 0], 0.1, 1, 3, [1, 0.3, 0.8]), strip([0.7, 0.6, 0.55], [1, 0, 0], 0.1, 1, 3, [0.3, 0.7, 1])],
        env: [[0.09, 0.08, 0.16], [0.05, 0.03, 0.09]], exposure: 0.95, bloom: 0.55,
        spheres: float(t, [[-21, 16.5, -3, 2, [0.9, 0.9, 0.95], 1, 0], [21.5, -16, -3, 2.6, [0.9, 0.9, 0.95], 1, 0.4]]),
      };
    },
  },
  {
    id: "gold", label: "Золото", hint: "Чёрный лак на золоте",
    state(t, badge) {
      const g = [1.0, 0.7, 0.29], sw = Math.sin(TAU * t);
      return {
        ...sway(t, 0.25, 0.14), backdrop: [hex("#26221f"), hex("#070607"), 0.65], plate: { col: [1.0, 0.72, 0.33], rough: 0.36, metal: 1, emis: 0.1 },
        module: { rough: 0.1, round: 0.14 },
        cell: (x, y) => ({ h: 0.55 + 0.7 * Math.max(0, Math.sin(TAU * (t - (x - y) / 52))) ** 6, w: 0.495, col: [0.006, 0.006, 0.008] }),
        finder: { col: [0.006, 0.006, 0.008], inner: [0.006, 0.006, 0.008], h: 0.65, rough: 0.09, lift: 0.3 },
        badge: { z: 3.4 + 0.4 * Math.sin(TAU * t * 2), rotY: TAU * smooth((t - 0.2) / 0.6), rotX: 0, s: 0.95, rough: 0.12, ...(badge.tile ? {} : { col: g, metal: 1 }) },
        lights: [cone([-0.75, 0.9, 0.5], 24, warm, 8), cone([0.95, 0.15, 0.45], 22, warm, 4), cone([0.1, -0.95, 0.45], 20, warm, 3)],
        strips: [strip([-0.7 + 0.5 * sw, 0.45, 0.65], [0.3, 1, 0], 0.09, 1.2, 8, warm), strip([0.5, 0.85, 0.55], [1, 0, 0], 0.1, 1, 7, warm)],
        env: [[0.62, 0.56, 0.5], [0.3, 0.26, 0.22]], exposure: 0.95, bloom: 0.16,
        spheres: float(t, [[-20, 14.5, -3, 2.5, g, 1, 0], [20.5, -15, -3, 3.1, g, 1, 0.4], [20, 17, -6, 1.3, g, 1, 0.7], [-19.5, -17.5, -5, 1.6, [0.01, 0.01, 0.012], 0, 0.2]]),
      };
    },
  },
  {
    id: "glass", label: "Стекло", hint: "Прозрачные модули и цветные тени",
    state(t) {
      const cols = ["#0a4fd6", "#0636c9", "#3a12c9", "#0a63c4"].map(hex);
      return {
        ...sway(t, 0.25, 0.15), backdrop: [hex("#d9ecff"), hex("#7fb2f0"), 0.5], plate: { col: hex("#ffffff"), rough: 0.35 },
        module: { rough: 0.02, round: 0.24, trans: 1 },
        cell: (x, y) => ({ h: 0.8 + 0.7 * (0.5 + 0.5 * Math.sin(TAU * (t + (x + y) / 40))) ** 2, w: 0.498, col: ramp([...cols, cols[0]], (((x - y) / 58 + 0.5 + t) % 1 + 1) % 1).map((c) => c * 0.8 + 0.012) }),
        finder: { col: hex("#0a3ac0").map((c) => c * 0.8 + 0.012), inner: hex("#0a3ac0").map((c) => c * 0.8 + 0.012), h: 1.1, rough: 0.02, lift: 0.3, trans: 1 },
        badge: { z: 1.6 + 0.5 * Math.sin(TAU * t * 2), rotY: 0.45 * Math.sin(TAU * t), rotX: 0, s: 0.95, rough: 0.08 },
        lights: [cone([-0.65, 0.8, 0.75], 13, white, 27), cone([0.9, 0.1, 0.6], 26, cool, 2.6)],
        strips: [strip([-0.75, 0.6, 0.6], [0, 1, 0], 0.2, 0.6, 7), strip([0.7, 0.7, 0.5], [1, 0, 0], 0.12, 0.9, 7)],
        env: [[0.75, 0.85, 1], [0.35, 0.42, 0.55]], exposure: 0.82,
        spheres: float(t, [[-19.5, 15, 1, 3, white, 2, 0], [20, -14.5, 2, 3.6, white, 2, 0.35], [20, 16.5, -3, 1.7, white, 2, 0.6], [-20, -16.5, -5, 2, hex("#1a55e0"), 0, 0.8]]),
      };
    },
  },
  {
    id: "candy", label: "Конфета", hint: "Глянцевые кубики и волна цвета",
    state(t) {
      const cols = ["#4a12c4", "#8a0fb0", "#c2107a", "#5a10c0"].map(hex); const beat = Math.max(0, Math.sin(TAU * t * 2)) ** 3;
      return {
        ...sway(t, 0.24, 0.14), backdrop: [hex("#ffb3d9"), hex("#b48cff"), 0.7], plate: { col: hex("#fff6fb"), rough: 0.4 },
        module: { rough: 0.2, round: 0.3 },
        cell: (x, y, d) => ({ h: 0.65 + 0.8 * (0.5 + 0.5 * Math.sin(TAU * (t - d / 15))) ** 2, w: 0.5, col: ramp([...cols, cols[0]], (((x + y) / 58 + 0.5 + t) % 1 + 1) % 1) }),
        finder: { col: hex("#4a12c4"), inner: hex("#d1106e"), h: 0.8, rough: 0.16, lift: 0.4 },
        badge: { z: 1.9 + 0.7 * beat, rotY: 0.35 * Math.sin(TAU * t), rotX: 0, s: 0.92 + 0.1 * beat, rough: 0.1 },
        lights: [cone([-0.6, 0.8, 0.8], 24, warm, 9), cone([0.9, -0.1, 0.6], 26, [0.8, 0.7, 1], 2.4)],
        strips: [strip([-0.85, 0.5, 0.6], [0, 1, 0], 0.22, 0.6, 5), strip([0.6, 0.8, 0.5], [1, 0, 0], 0.14, 0.8, 5)],
        env: [[0.8, 0.72, 0.85], [0.45, 0.3, 0.5]], exposure: 0.84,
        spheres: float(t, [[-20, 15, -4, 3.2, hex("#8f5bff"), 0, 0], [20.5, -13, -3, 2.6, hex("#ff5fa8"), 0, 0.3], [19.5, 16.5, 1, 2.1, white, 2, 0.55], [-19.5, -16.5, 1, 2.8, white, 2, 0.8], [-9, -21.5, -6, 1.5, hex("#ffd24d"), 0, 0.5]]),
      };
    },
  },
  {
    id: "lava", label: "Лава", hint: "Чёрный обсидиан на раскалённой плите",
    state(t) {
      const rock = [0.011, 0.008, 0.008], beat = Math.max(0, Math.sin(TAU * t * 2)) ** 3;
      return {
        ...sway(t), backdrop: [hex("#4a1408"), hex("#0c0303"), 0.6], plate: { col: [1, 0.36, 0.03], rough: 0.5, emis: 0.62 },
        module: { rough: 0.17, round: 0.1 },
        cell: (x, y) => ({ h: 0.5 + 0.55 * rand(x, y) + 0.55 * (0.5 + 0.5 * Math.sin(TAU * (t + rand(y, x)))) ** 3, w: 0.492, col: rock }),
        finder: { col: rock, inner: [0.09, 0.004, 0.002], h: 0.75, rough: 0.15, lift: 0.35 },
        badge: { z: 1.6 + 0.6 * beat, rotY: 0.35 * Math.sin(TAU * t), rotX: 0, s: 0.95 + 0.05 * beat, rough: 0.12 },
        lights: [cone([-0.7, 0.85, 0.5], 22, [1, 0.93, 0.86], 10), cone([0.9, 0.1, 0.5], 24, [0.9, 0.9, 1], 3)],
        strips: [strip([-0.8, 0.5, 0.6], [0, 1, 0], 0.1, 1, 5, [1, 0.9, 0.8]), strip([0.6, 0.75, 0.5], [1, 0, 0], 0.1, 1, 3, [1, 0.4, 0.15])],
        env: [[0.24, 0.2, 0.2], [0.12, 0.06, 0.05]], exposure: 0.92, bloom: 0.42,
        spheres: float(t, [[-20.5, 15, -3, 2.5, rock, 0, 0], [21, -15, -3, 3.1, rock, 0, 0.4], [19.5, 17.5, -5, 1.4, [1, 0.25, 0.03], 0, 0.7], [-19.5, -17.5, -5, 1.7, [1, 0.25, 0.03], 0, 0.2]]),
      };
    },
  },
  {
    id: "brick", label: "Кубики", hint: "Детали конструктора подпрыгивают волной",
    state(t) {
      const cols = ["#b3121d", "#0b3fae", "#0a6b34", "#5b1590"].map((c) => darkInk(hex(c)));
      return {
        ...sway(t), backdrop: [hex("#ffd75e"), hex("#ff9d2e"), 0.6], plate: { col: hex("#fffdf6"), rough: 0.3 },
        module: { rough: 0.2, round: 0.07, shape: "brick" },
        // ряд за рядом: кубик подскакивает и встаёт на место
        cell: (x, y) => { const f = ((t * 1.35 - (x - y + 30) / 60) * 7.5); return { h: 0.95, z: f > 0 && f < 1 ? 1.5 * Math.sin(Math.PI * f) : 0, w: 0.48, col: cols[Math.floor(rand(x, y) * 4) % 4] }; },
        finder: { col: cols[1], inner: cols[0], h: 0.85, rough: 0.18, lift: 0.3 },
        badge: { z: 1.7 + 1.8 * Math.max(0, Math.sin(TAU * (t - 0.12))) ** 2, rotY: 0.3 * Math.sin(TAU * t), rotX: 0, s: 0.95, rough: 0.14 },
        lights: [cone([-0.65, 0.8, 0.7], 18, warm, 15), cone([0.9, 0, 0.6], 26, cool, 2.4)],
        strips: [strip([-0.85, 0.5, 0.6], [0, 1, 0], 0.18, 0.7, 5), strip([0.6, 0.8, 0.5], [1, 0, 0], 0.14, 0.8, 5)],
        env: [[0.7, 0.66, 0.55], [0.4, 0.28, 0.14]], exposure: 0.86,
        spheres: float(t, [[-20, 14.5, -4, 2.9, hex("#e5252f"), 0, 0], [20.5, -14, -4, 3.1, hex("#1f6bea"), 0, 0.35], [19.5, 17, -6, 1.8, hex("#1fa457"), 0, 0.6], [-20, -16.5, -5, 1.9, white, 0, 0.8]]),
      };
    },
  },
  {
    id: "city", label: "Город", hint: "Ночные башни со светящимися окнами",
    state(t) {
      const roof = [0.012, 0.016, 0.035];
      return {
        ...sway(t, 0.27, 0.16), backdrop: [hex("#2b3f86"), hex("#0a1026"), 0.55], plate: { col: hex("#dfe8ff"), rough: 0.3, emis: 0.34 },
        module: { rough: 0.25, round: 0.03, windows: true },
        cell: (x, y) => ({ h: 0.6 + 0.7 * rand(x, y) + 0.7 * (0.5 + 0.5 * Math.sin(TAU * (t + rand(y, x)))) ** 2, w: 0.47, col: roof }),
        finder: { col: roof, inner: hex("#16307c"), h: 0.9, rough: 0.2, lift: 0.5 },
        badge: { z: 2.5 + 0.6 * Math.sin(TAU * t * 2), rotY: 0.5 * Math.sin(TAU * t), rotX: 0, s: 0.95, rough: 0.12 },
        lights: [cone([-0.7, 0.8, 0.6], 18, cool, 9), cone([0.9, 0.2, 0.5], 24, [1, 0.62, 0.35], 2.6)],
        strips: [strip([-0.8, 0.5, 0.6], [0, 1, 0], 0.1, 1, 4, cool), strip([0.7, 0.6, 0.5], [1, 0, 0], 0.1, 1, 3, [1, 0.7, 0.45])],
        env: [[0.17, 0.22, 0.42], [0.08, 0.09, 0.2]], exposure: 0.95, bloom: 0.3,
        spheres: float(t, [[-20, 16, -4, 3, hex("#fff1cf"), 3, 0], [20.5, -16, -4, 2, hex("#3a56c0"), 0, 0.4], [20.5, 14, -7, 1.2, hex("#8fa6f5"), 0, 0.7]]),
      };
    },
  },
  {
    id: "paper", label: "Бумага", hint: "Матовая аппликация, мягкие тени",
    state(t) {
      const cols = ["#123c4a", "#1b3a5c", "#3d2350", "#123c4a"].map(hex);
      return {
        ...sway(t, 0.2, 0.12), backdrop: [hex("#ffd9c7"), hex("#f2a48c"), 0.95], plate: { col: hex("#fffaf2"), rough: 0.95 },
        module: { rough: 0.95, round: 0.05 },
        cell: (x, y, d) => ({ h: 0.35 + 0.9 * (0.5 + 0.5 * Math.sin(TAU * (t + d / 20))) ** 2, w: 0.5, col: ramp(cols, d / 21) }),
        finder: { col: cols[0], inner: hex("#a3281f"), h: 0.6, rough: 0.95, lift: 0.45 },
        badge: { z: 1.5 + 0.35 * Math.sin(TAU * t * 2), rotY: 0.3 * Math.sin(TAU * t), rotX: 0, s: 0.95, rough: 0.6 },
        lights: [cone([-0.6, 0.75, 0.8], 12, warm, 34), cone([0.9, 0.1, 0.6], 28, [1, 0.85, 0.8], 2)],
        strips: [], env: [[0.72, 0.68, 0.68], [0.42, 0.32, 0.3]], exposure: 0.84,
        spheres: float(t, [[-20, 14, -5, 3, hex("#ef6a4c"), 3, 0], [20.5, -14.5, -5, 3.4, hex("#2f8f8a"), 3, 0.35], [19.5, 17, -7, 1.8, hex("#ffc65c"), 3, 0.6], [-19.5, -17, -6, 1.9, hex("#fff6ea"), 3, 0.8]]),
      };
    },
  },
  {
    id: "chrome", label: "Хром", hint: "Чёрные капли на зеркальном металле",
    state(t) {
      const drop = [0.007, 0.008, 0.012], sw = Math.sin(TAU * t);
      return {
        ...sway(t, 0.25, 0.14), backdrop: [hex("#e3e8f0"), hex("#8792a6"), 0.5], plate: { col: [0.9, 0.92, 0.96], rough: 0.34, metal: 1, emis: 0.16 },
        module: { rough: 0.05, round: 0.4, shape: "pin" },
        cell: (x, y, d) => ({ h: 0.8 + 0.75 * Math.max(0, Math.sin(TAU * (t * 2 - d / 17))) ** 3, w: 0.5, col: drop }),
        finder: { col: drop, inner: drop, h: 0.85, rough: 0.05, lift: 0.3 },
        badge: { z: 2.6 + 0.4 * Math.sin(TAU * t * 2), rotY: TAU * smooth((t - 0.2) / 0.6), rotX: 0, s: 0.95, rough: 0.08 },
        lights: [cone([-0.75, 0.9, 0.5], 24, white, 3.6), cone([0.95, 0.15, 0.45], 22, cool, 4), cone([0.1, -0.95, 0.45], 20, white, 3)],
        strips: [strip([-0.7 + 0.5 * sw, 0.45, 0.65], [0.3, 1, 0], 0.09, 1.2, 4.5), strip([0.5, 0.85, 0.55], [1, 0, 0], 0.1, 1, 6, cool)],
        env: [[0.72, 0.76, 0.84], [0.36, 0.38, 0.44]], exposure: 0.9, bloom: 0.04,
        spheres: float(t, [[-20, 14.5, -3, 2.6, [0.92, 0.94, 0.97], 1, 0], [20.5, -15, -3, 3.2, [0.92, 0.94, 0.97], 1, 0.4], [20, 17, -6, 1.4, drop, 0, 0.7], [-19.5, -17.5, -5, 1.7, drop, 0, 0.2]]),
      };
    },
  },
];
export const qr3dStyle = (id: string): Qr3dStyle => QR3D_STYLES.find((s) => s.id === id) ?? QR3D_STYLES[0];
