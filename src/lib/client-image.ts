/**
 * Подготовка фото в браузере перед загрузкой: ужимаем и перекодируем в JPEG.
 * Фото с телефона и картинки из нейросетей весят 3–10 МБ, а `/api/upload` принимает до 2 МБ
 * и только PNG / JPEG / WebP / SVG — без этого загрузка отклонялась.
 */
export const IMAGE_DECODE_ERROR = "Не получилось открыть этот файл. Подойдёт фото в JPG, PNG или WebP";

export async function resizeImageFile(file: File, maxPx: number, name = "photo.jpg"): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // Не картинка или формат, который браузер не умеет (HEIC в Chrome).
    throw new Error(IMAGE_DECODE_ERROR);
  }
  const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Не удалось обработать фото");
  // В JPEG нет прозрачности: без подложки прозрачный PNG стал бы чёрным.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Не удалось обработать фото"))), "image/jpeg", 0.85),
  );
  return new File([blob], name, { type: "image/jpeg" });
}
