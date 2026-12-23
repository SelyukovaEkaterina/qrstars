/**
 * Свой логотип в центре 3D-кода: картинка на плашке или сама фигура из прозрачного PNG/SVG.
 * Картинка обрабатывается в браузере и никуда не отправляется.
 */
import { BADGE_SDF_HALF, BADGE_SDF_SIZE, type Qr3dBadge } from "./badges";

/** `tile` — картинка на объёмной плашке, `shape` — объёмной становится сама фигура. */
export type Qr3dLogoMode = "tile" | "shape";
export type Qr3dLogo = {
  badge: Qr3dBadge;
  /** RGBA 256×256, растянута на прямоугольник `half`. */
  tex: Uint8Array<ArrayBuffer>;
  half: [number, number];
  sdf: Float32Array<ArrayBuffer>;
  key: string;
};
export type Qr3dLogoSource = { px: Uint8ClampedArray; aspect: number; transparent: boolean; light: boolean; color: string; name: string };
export const LOGO_TEX = 256;
export const QR3D_LOGO_MAX_BYTES = 10 * 1024 * 1024;
let seq = 0;

const toHex = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
const blend = (c: number[], to: number, k: number) => c.map((v) => v + (to - v) * k);

/** Свойства картинки 256×256: прозрачность, светлота, главный цвет (по насыщенным пикселям). */
export function describeLogo(px: Uint8ClampedArray, aspect: number, name = ""): Qr3dLogoSource {
  let clear = 0, n = 0, lum = 0, w = 0; const sum = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) { clear++; continue; }
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]], max = Math.max(r, g, b), k = max ? (((max - Math.min(r, g, b)) / max) * max) / 255 : 0;
    n++; lum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (k > 0.15) { sum[0] += r * k; sum[1] += g * k; sum[2] += b * k; w += k; }
  }
  // серый логотип: фон сцены спокойный, сине-серый
  const color = w > n * 0.02 ? toHex(sum.map((v) => v / w)) : "#5b6785";
  return { px, aspect, transparent: clear > (px.length / 4) * 0.08, light: n > 0 && lum / n > 0.72, color, name };
}
/** Белую фигуру на белой плите не видно — ей по умолчанию нужна тёмная плашка. */
export const defaultLogoMode = (s: Qr3dLogoSource): Qr3dLogoMode => (s.transparent && !s.light ? "shape" : "tile");

/** Прямоугольник заданных пропорций: площадь как у встроенных значков, иначе код потеряет слишком много модулей. */
function fit(aspect: number, area: number, maxW: number, maxH: number): [number, number] {
  let h = Math.sqrt(area / aspect), w = h * aspect;
  const k = Math.min(1, maxW / w, maxH / h); w *= k; h *= k;
  return [w, h];
}

export function buildQr3dLogo(src: Qr3dLogoSource, mode: Qr3dLogoMode): Qr3dLogo {
  const tex = new Uint8Array(src.px) as Uint8Array<ArrayBuffer>, rgb = [1, 3, 5].map((i) => parseInt(src.color.slice(i, i + 2), 16));
  const base = { id: "custom" as const, label: "Свой логотип", scene: [toHex(blend(rgb, 255, 0.3)), toHex(blend(rgb, 0, 0.55))] as [string, string] };
  const key = `custom-${++seq}`;
  if (mode === "shape" && src.transparent) {
    const half = fit(src.aspect, 13, 4.2, 3.7), sdf = new Float32Array(BADGE_SDF_SIZE ** 2 * 2).fill(99);
    sdf.set(alphaSdf(tex, half));
    bleed(tex);
    return { badge: { ...base, color: src.color, clear: [half[0] + 0.6, half[1] + 0.6] }, tex, half, sdf, key };
  }
  // плашка повторяет пропорции картинки; у очень длинных и узких остаются поля
  const [w, h] = fit(Math.min(2.4, Math.max(0.6, src.aspect)), 12.6, 4.9, 4.3), pad = src.transparent ? 0.82 : 1;
  const k = Math.min(w / src.aspect, h) * pad, half: [number, number] = [k * src.aspect, k];
  const color = src.transparent ? (src.light ? "#1b1a24" : "#fbfbfd") : edgeColor(tex);
  return { badge: { ...base, color, tile: [w, h, Math.min(1.2, Math.min(w, h) * 0.38)], clear: [w + 0.85, h + 0.85] }, tex, half, sdf: new Float32Array(BADGE_SDF_SIZE ** 2 * 2).fill(99), key };
}

/** Цвет торцов плашки — средний цвет края картинки. */
function edgeColor(px: Uint8Array): string {
  const S = LOGO_TEX, c = [0, 0, 0]; let n = 0;
  for (let i = 0; i < S; i++) for (const p of [i, (S - 1) * S + i, i * S, i * S + S - 1]) { for (let k = 0; k < 3; k++) c[k] += px[p * 4 + k]; n++; }
  return toHex(c.map((v) => v / n));
}

/** Заливает прозрачное ближайшим цветом фигуры: иначе по кромке идёт тёмная кайма. */
function bleed(px: Uint8Array) {
  const S = LOGO_TEX, done = new Uint8Array(S * S);
  let front: number[] = [];
  for (let i = 0; i < S * S; i++) if (px[i * 4 + 3] > 200) { done[i] = 1; front.push(i); }
  while (front.length) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % S, y = (i / S) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < S - 1 ? i + 1 : -1, y > 0 ? i - S : -1, y < S - 1 ? i + S : -1]) {
        if (j < 0 || done[j]) continue;
        done[j] = 1; px[j * 4] = px[i * 4]; px[j * 4 + 1] = px[i * 4 + 1]; px[j * 4 + 2] = px[i * 4 + 2]; next.push(j);
      }
    }
    front = next;
  }
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
}

/** Квадрат расстояния до ближайшей отмеченной клетки по одной строке (Felzenszwalb — Huttenlocher). */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
    v[++k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; d[q] = (q - v[j]) ** 2 + f[v[j]]; }
}
function edt(mark: (i: number) => boolean, n: number): Float64Array {
  const g = new Float64Array(n * n), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < n * n; i++) g[i] = mark(i) ? 0 : 1e10;
  for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) f[y] = g[y * n + x]; edt1(f, n, d, v, z); for (let y = 0; y < n; y++) g[y * n + x] = d[y]; }
  for (let y = 0; y < n; y++) { f.set(g.subarray(y * n, y * n + n)); edt1(f, n, d, v, z); g.set(d, y * n); }
  return g;
}

/** Расстояние до контура фигуры из прозрачности картинки: слой SDF в координатах значка, y вверх. */
export function alphaSdf(px: Uint8Array, half: [number, number]): Float32Array {
  const M = 384, S = LOGO_TEX, H = BADGE_SDF_HALF, cell = (2 * H) / M, inside = new Uint8Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const u = (((i + 0.5) * cell - H) / half[0] * 0.5 + 0.5) * S - 0.5, v = (0.5 - ((j + 0.5) * cell - H) / half[1] * 0.5) * S - 0.5;
    const x = Math.floor(u), y = Math.floor(v), at = (a: number, b: number) => (a < 0 || b < 0 || a >= S || b >= S ? 0 : px[(b * S + a) * 4 + 3]);
    const fx = u - x, fy = v - y;
    inside[j * M + i] = (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy > 127 ? 1 : 0;
  }
  const out = edt((i) => inside[i] === 1, M), inn = edt((i) => inside[i] === 0, M), d = new Float32Array(M * M);
  for (let i = 0; i < d.length; i++) d[i] = (inside[i] ? 0.5 - Math.sqrt(inn[i]) : Math.sqrt(out[i]) - 0.5) * cell;
  // усреднение убирает ступеньки растра с боковых граней
  const N = BADGE_SDF_SIZE, res = new Float32Array(N * N), R = 2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const cx = Math.min(M - 1 - R, Math.max(R, Math.round((i / (N - 1)) * M - 0.5))), cy = Math.min(M - 1 - R, Math.max(R, Math.round((j / (N - 1)) * M - 0.5)));
    let s = 0; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) s += d[(cy + y) * M + cx + x];
    res[j * N + i] = s / (2 * R + 1) ** 2;
  }
  return res;
}

/** Файл → картинка 256×256 без прозрачных полей. Ошибки — текстом для человека. */
export async function readQr3dLogo(file: File): Promise<Qr3dLogoSource> {
  if (file.size > QR3D_LOGO_MAX_BYTES) throw new Error("Файл больше 10 МБ. Уменьшите картинку.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await img.decode().catch(() => { throw new Error("Не удалось открыть картинку. Подойдут PNG, JPG, WebP и SVG."); });
    const w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512, k = (/svg/.test(file.type) ? 1024 : Math.min(1024, Math.max(w0, h0))) / Math.max(w0, h0);
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k)), c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true })!; x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, w, h);
    const a = x.getImageData(0, 0, w, h).data; let l = w, t = h, r = -1, b = -1;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (a[(j * w + i) * 4 + 3] > 24) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, j); b = Math.max(b, j); }
    if (r < 0) throw new Error("Картинка полностью прозрачная. Выберите другую.");
    const cw = r - l + 1, ch = b - t + 1, o = document.createElement("canvas"); o.width = o.height = LOGO_TEX;
    const y = o.getContext("2d", { willReadFrequently: true })!; y.imageSmoothingQuality = "high"; y.drawImage(c, l, t, cw, ch, 0, 0, LOGO_TEX, LOGO_TEX);
    return describeLogo(y.getImageData(0, 0, LOGO_TEX, LOGO_TEX).data, cw / ch, file.name);
  } finally { URL.revokeObjectURL(url); }
}
