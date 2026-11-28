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
