import type { QrLayout } from "./render";

/** `ok` — уверенно читается, `print` — может хуже читаться мелко/на печати, `screen` — плохо читается. */
export type QrScanLevel = "ok" | "print" | "screen";

/** Сигнатура `jsQR` из пакета `jsqr` — передаётся снаружи, чтобы движок был без зависимостей. */
export type JsQrDecoder = (data: Uint8ClampedArray, width: number, height: number) => unknown;

export const SCAN_LEVEL_TEXT: Record<Exclude<QrScanLevel, "ok">, string> = {
  screen:
    "QR-код может плохо сканироваться: добавьте контраста, уменьшите логотип или уберите фото. Проверьте камерой телефона перед печатью.",
  print: "Код может хуже читаться при печати мелко или на старых телефонах. Проверьте его камерой перед тиражом.",
};

/**
 * Реальная проверка декодером: код вырезается из готовой картинки, уменьшается
 * и размывается, как при печати мелким размером и съёмке камерой.
 */
export function checkScanLevel(source: HTMLCanvasElement, L: QrLayout, jsQR: JsQrDecoder): QrScanLevel {
  const k = source.width / L.canvasW;
  const box = L.scanBox;
  const tmp = document.createElement("canvas");
  const tctx = tmp.getContext("2d", { willReadFrequently: true });
  if (!tctx) return "ok";

  // `size` — ширина самого кода: с силуэтом или ромбом в кадр попадает больше, чем код.
  const codeShare = L.qrSize / Math.max(box.w, box.h);
  const decodeAt = (size: number, blurPx: number) => {
    const w = Math.max(1, Math.round((size / codeShare) * (box.w / Math.max(box.w, box.h))));
    const h = Math.max(1, Math.round((size / codeShare) * (box.h / Math.max(box.w, box.h))));
    tmp.width = w;
    tmp.height = h;
    tctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : "none";
    // Прозрачный фон камера видит на белом листе.
    tctx.fillStyle = "#ffffff";
    tctx.fillRect(0, 0, w, h);
    // Из готовой картинки в координаты кода. Ромб поворачиваем обратно: камеры телефонов
    // читают код под любым углом, а jsQR на 45° ошибается — проверяем саму сетку модулей.
    tctx.save();
    tctx.scale(w / box.w, h / box.h);
    tctx.translate(-box.x, -box.y);
    if (L.rotated) {
      tctx.translate(L.innerW / 2, L.innerH / 2);
      tctx.rotate(-Math.PI / 4);
      tctx.translate(-L.canvasW / 2, -L.canvasH / 2);
    }
    tctx.drawImage(source, 0, 0, source.width / k, source.height / k);
    tctx.restore();
    tctx.filter = "none";
    return jsQR(tctx.getImageData(0, 0, w, h).data, w, h) !== null;
  };
  const anyOk = (sizes: number[], blur: number) => sizes.some((s) => decodeAt(s, blur));

  if (!anyOk([600, 500, 400, 300], 0)) return "screen";
  if (!anyOk([300, 240, 180], 0.5) || !anyOk([240, 180, 140], 1)) return "print";
  return "ok";
}

/** `jsQR` с результатом: нужен текст кода, а не только факт чтения. */
export type JsQrReader = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { inversionAttempts?: "dontInvert" | "onlyInvert" | "attemptBoth" | "invertFirst" },
) => { data: string } | null;

/**
 * Текст QR-кода с картинки (скриншот из банка, фото таблички). Пробуем несколько масштабов:
 * на большом скриншоте код мелкий, на крупном фото jsQR спотыкается о шум.
 * `null` — код не найден.
 */
export function decodeQrFromImage(
  img: CanvasImageSource & { width: number; height: number },
  jsQR: JsQrReader,
): string | null {
  const srcW = "naturalWidth" in img && img.naturalWidth ? img.naturalWidth : img.width;
  const srcH = "naturalHeight" in img && img.naturalHeight ? img.naturalHeight : img.height;
  if (!srcW || !srcH) return null;
  const tmp = document.createElement("canvas");
  const ctx = tmp.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const longSide = Math.max(srcW, srcH);
  const sizes = [1600, 1000, 700, 450].filter((s, i) => i === 0 || s < longSide);
  for (const size of sizes) {
    const k = Math.min(1, size / longSide);
    const w = Math.max(1, Math.round(srcW * k));
    const h = Math.max(1, Math.round(srcH * k));
    tmp.width = w;
    tmp.height = h;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const res = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" });
    if (res?.data) return res.data;
  }
  return null;
}

/**
 * Настойчивый поиск кода на фото: сначала картинка целиком, потом перекрывающиеся фрагменты
 * в полном разрешении (маленький код на большом фото) и поднятый контраст (блики, тень).
 * Между попытками отдаёт управление браузеру — страница не зависает.
 */
export async function findQrInImage(
  img: CanvasImageSource & { width: number; height: number },
  jsQR: JsQrReader,
): Promise<string | null> {
  const whole = decodeQrFromImage(img, jsQR);
  if (whole) return whole;
  const srcW = "naturalWidth" in img && img.naturalWidth ? img.naturalWidth : img.width;
  const srcH = "naturalHeight" in img && img.naturalHeight ? img.naturalHeight : img.height;
  if (!srcW || !srcH) return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const attempt = (sx: number, sy: number, sw: number, sh: number, outSide: number, filter: string) => {
    const k = outSide / Math.max(sw, sh);
    const w = Math.max(1, Math.round(sw * k));
    const h = Math.max(1, Math.round(sh * k));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.filter = filter;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    ctx.filter = "none";
    return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "attemptBoth" })?.data || null;
  };
  const pause = () => new Promise<void>((r) => setTimeout(r, 0));

  // Мелкие картинки увеличиваем: при 1–2 px на модуль сетка не находится.
  const long = Math.max(srcW, srcH);
  for (const [side, filter] of [
    [long < 500 ? long * 3 : 1000, "none"],
    [1000, "grayscale(1) contrast(1.8)"],
    [600, "blur(1px) contrast(1.6)"],
  ] as const) {
    await pause();
    const found = attempt(0, 0, srcW, srcH, side, filter);
    if (found) return found;
  }
  if (long < 700) return null;
  for (const parts of [2, 3]) {
    // Фрагменты перекрываются наполовину, чтобы код не разрезало границей.
    const w = srcW / parts;
    const h = srcH / parts;
    for (let y = 0; y <= (parts - 1) * 2; y++) {
      for (let x = 0; x <= (parts - 1) * 2; x++) {
        await pause();
        const found = attempt((x * w) / 2, (y * h) / 2, w, h, Math.min(1000, Math.max(w, h)), "none");
        if (found) return found;
      }
    }
  }
  return null;
}
