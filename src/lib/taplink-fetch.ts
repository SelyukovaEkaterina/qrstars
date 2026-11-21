/**
 * Загрузка публичной страницы Taplink для импорта в визитку (сервер).
 * Ходим только на taplink.cc по нормализованному имени страницы — произвольные адреса не открываем (SSRF).
 */
import { uploadObject } from "@/lib/s3";
import {
  extractTaplinkData,
  taplinkPageUrl,
  type TaplinkPageData,
} from "@/lib/taplink-import";

const FETCH_TIMEOUT_MS = 8_000;
const PAGE_MAX_BYTES = 2_000_000;
const IMAGE_MAX_BYTES = 3_000_000;
const UA = "Mozilla/5.0 (compatible; QrStarsImport/1.0; +https://qrstars.ru)";

async function fetchLimited(url: string, maxBytes: number): Promise<{ body: Buffer; contentType: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "*/*" },
      signal: controller.signal,
      redirect: "follow",
    });
    if (!res.ok || !res.body) return null;
    // После редиректов остаёмся на Taplink — иначе не читаем.
    const host = new URL(res.url).hostname;
    if (!/(^|\.)taplink\.(cc|ru|at|st|me)$/i.test(host)) return null;
    const chunks: Buffer[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
    return { body: Buffer.concat(chunks), contentType: res.headers.get("content-type") ?? "" };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type TaplinkFetchResult =
  | { ok: true; data: TaplinkPageData; html: string }
  | { ok: false; error: string };

export async function fetchTaplinkPage(slug: string): Promise<TaplinkFetchResult> {
  const page = await fetchLimited(taplinkPageUrl(slug), PAGE_MAX_BYTES);
  if (!page) {
    return { ok: false, error: "Не удалось открыть страницу Taplink. Проверьте ссылку и попробуйте ещё раз." };
  }
  const html = page.body.toString("utf-8");
  const data = extractTaplinkData(html);
  if (!data) {
    return { ok: false, error: "Страница Taplink не найдена или пустая." };
  }
  return { ok: true, data, html };
}

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Копирует картинку с CDN Taplink к нам в хранилище. Чужие CDN в визитке не держим. */
export async function copyTaplinkImage(url: string, userId: string): Promise<string | null> {
  const img = await fetchLimited(url, IMAGE_MAX_BYTES);
  if (!img) return null;
  const type = img.contentType.split(";")[0].trim().toLowerCase();
  const ext = IMAGE_TYPES[type];
  if (!ext) return null;
  const key = `imports/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  try {
    return await uploadObject(key, img.body, type);
  } catch {
    return null;
  }
}
