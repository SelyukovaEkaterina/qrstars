/**
 * Объёмные значки в центре 3D-кода. Контуры свои, упрощённые (не файлы логотипов площадок).
 * Координаты рисунка — в модулях, y вверх. `id` уходят в очередь рендера и цели Метрики — не переименовывать.
 */
/** `custom` — свой логотип (`logo.ts`), в списке встроенных его нет. */
export type Qr3dBadgeId = "custom" | "none" | "play" | "vk" | "rutube" | "telegram" | "star" | "heart";
type Pt = [number, number];
type Shape = { polys?: Pt[][]; strokes?: { pts: Pt[]; w: number }[]; round?: number };

export type Qr3dBadge = {
  id: Qr3dBadgeId;
  label: string;
  /** Полуширина, полувысота, радиус угла плашки; без плашки объёмной становится сама фигура. */
  tile?: [number, number, number];
  color: string;
  glyphColor?: string;
  accentColor?: string;
  /** Акцент сцены «Студия»: светлый и тёмный тон фона. */
  scene?: [string, string];
  glyph?: Shape;
  accent?: Shape;
  /** Полуразмер зоны без модулей. */
  clear: [number, number];
};

const arc = (cx: number, cy: number, r: number, from: number, to: number, n = 16): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
const star: Pt[] = Array.from({ length: 10 }, (_, i) => {
  const a = Math.PI / 2 + (i * Math.PI) / 5;
  const r = i % 2 ? 1.75 : 3.55;
  return [r * Math.cos(a), r * Math.sin(a)];
});
const heart: Pt[] = Array.from({ length: 64 }, (_, i) => {
  const a = (i / 64) * 2 * Math.PI;
  return [0.2 * 16 * Math.sin(a) ** 3, 0.2 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) + 0.3];
});

export const QR3D_BADGES: Qr3dBadge[] = [
  { id: "play", label: "YouTube", tile: [4.3, 3.05, 1.15], color: "#f2001e", scene: ["#ff3b3b", "#a3001c"], glyph: { polys: [[[-0.85, 1.2], [1.35, 0], [-0.85, -1.2]]], round: 0.22 }, clear: [5, 4] },
  {
    id: "vk", label: "VK", tile: [3.55, 3.55, 1.5], color: "#0a6cff", scene: ["#3f94ff", "#0a3fb8"], clear: [4.4, 4.4],
    // «V» с плавным ходом вниз и «K», сросшиеся в одну линию
    glyph: { strokes: [{ pts: [[-2.35, 1.2], [-2.1, 0.35], [-1.65, -0.5], [-1, -1.05], [-0.1, -1.25], [0.12, -1.25]], w: 0.36 }, { pts: [[0.12, 1.2], [0.12, -1.25]], w: 0.38 }, { pts: [[2.05, 1.2], [1.65, 0.6], [1.05, 0.15], [0.3, 0.02]], w: 0.36 }, { pts: [[0.3, 0.02], [1.15, -0.2], [1.8, -0.7], [2.2, -1.25]], w: 0.36 }] },
  },
  {
    id: "rutube", label: "RUTUBE", tile: [3.55, 3.55, 1.5], color: "#14103f", accentColor: "#ff1744", scene: ["#3a3591", "#0d0a33"], clear: [4.4, 4.4],
    glyph: { strokes: [{ pts: [[-1.75, -1.55], [-1.75, 1.2], [0.35, 1.2], ...arc(0.35, 0.42, 0.78, 90, -90), [-1.7, -0.36]], w: 0.4 }, { pts: [[0.1, -0.36], [1.15, -1.55]], w: 0.42 }] },
    accent: { polys: [arc(1.95, 1.75, 0.62, 0, 337.5, 15)] },
  },
  {
    id: "telegram", label: "Telegram", tile: [3.65, 3.65, 3.65], color: "#1c9be6", scene: ["#4fbdf7", "#0f6db5"], clear: [4.4, 4.4],
    glyph: { polys: [[[-2.35, 0.02], [2.15, 1.75], [1.4, -1.9], [0.12, -0.95], [1.45, 0.95], [-0.72, -0.42]], [[-0.72, -0.62], [-0.05, -1.05], [-0.62, -1.62]]], round: 0.08 },
  },
  { id: "star", label: "Звезда", color: "#ffb300", scene: ["#ffb52e", "#c25a00"], glyph: { polys: [star], round: 0.4 }, clear: [4, 4] },
  { id: "heart", label: "Сердце", color: "#ff1f6b", scene: ["#ff6fa3", "#b8124f"], glyph: { polys: [heart], round: 0.1 }, clear: [4, 4] },
  { id: "none", label: "Без значка", color: "#4f46e5", scene: ["#7a74ff", "#2d23a8"], clear: [0, 0] },
];
export const qr3dBadge = (id: string): Qr3dBadge => QR3D_BADGES.find((b) => b.id === id) ?? QR3D_BADGES[0];

export const BADGE_SDF_SIZE = 128;
export const BADGE_SDF_HALF = 4.6;
const SIZE = BADGE_SDF_SIZE, HALF = BADGE_SDF_HALF;
function segDist(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const h = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - a[0] - dx * h, py - a[1] - dy * h);
}
/** Расстояние со знаком до фигуры (внутри < 0). */
export function shapeDistance(s: Shape | undefined, x: number, y: number): number {
  let best = 99;
  for (const poly of s?.polys ?? []) {
    let d = 99, inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      d = Math.min(d, segDist(x, y, a, b));
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    best = Math.min(best, (inside ? -d : d) - (s?.round ?? 0));
  }
  for (const st of s?.strokes ?? []) for (let i = 1; i < st.pts.length; i++) best = Math.min(best, segDist(x, y, st.pts[i - 1], st.pts[i]) - st.w);
  return best;
}
export function badgeSdf(badge: Qr3dBadge): Float32Array<ArrayBuffer> {
  const out = new Float32Array(SIZE * SIZE * 2);
  [badge.glyph, badge.accent].forEach((shape, layer) => {
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++)
      out[layer * SIZE * SIZE + j * SIZE + i] = shapeDistance(shape, (i / (SIZE - 1)) * 2 * HALF - HALF, (j / (SIZE - 1)) * 2 * HALF - HALF);
  });
  return out;
}
