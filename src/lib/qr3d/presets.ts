import { qr3dSpeed } from "./motion";

/** Форматы и качество ролика. Общие для лендинга, кабинета и воркера; id уходят в очередь — не переименовывать. */
export const QR3D_FORMATS = [
  { id: "square", label: "Квадрат 1:1", hint: "Вставка в ролик, лента, сайт", w: 1, h: 1 },
  { id: "vertical", label: "Вертикаль 9:16", hint: "Shorts, клипы, сторис", w: 9, h: 16 },
] as const;
export type Qr3dFormatId = (typeof QR3D_FORMATS)[number]["id"];

export const QR3D_QUALITIES = [
  { id: "fast", label: "720p · быстро", base: 720, frames: 72, fps: 24, spp: 64, passes: 4, bitrate: 6_000_000 },
  { id: "hd", label: "1080p · максимум", base: 1080, frames: 120, fps: 30, spp: 96, passes: 6, bitrate: 14_000_000 },
] as const;
export type Qr3dQualityId = (typeof QR3D_QUALITIES)[number]["id"];

/** Повторы цикла в файле: кадры не пересчитываются. */
export const QR3D_LOOPS = [1, 2, 4] as const;
/** Длиннее код для видео получается слишком мелким. */
export const QR3D_TEXT_MAX = 200;

export function qr3dSize(format: string, quality: string, speed?: string) {
  const f = QR3D_FORMATS.find((x) => x.id === format) ?? QR3D_FORMATS[0], q = QR3D_QUALITIES.find((x) => x.id === quality) ?? QR3D_QUALITIES[0];
  return { ...q, frames: Math.round(q.frames * qr3dSpeed(speed)), width: q.base, height: Math.round((q.base * f.h) / f.w) };
}

/** Коррекция H держит значок в центре; для длинных ссылок — Q, чтобы модули не мельчали. */
export const qr3dEcc = (text: string): "H" | "Q" => (new TextEncoder().encode(text).length <= 84 ? "H" : "Q");

/** Нормализация ввода: голый домен дополняем до https, управляющие символы убираем. */
export function normalizeQr3dText(raw: string): string {
  const t = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return /^[\p{L}\d-]+(\.[\p{L}\d-]+)*\.\p{L}{2,}(?=[/?#:]|$)/u.test(t) ? `https://${t}` : t;
}
