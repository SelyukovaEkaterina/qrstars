import { isYandexMapsShortUrl, normalizeYandexMapsUrl } from "./yandex-maps-url";
import { normalizeTwoGisUrl } from "./two-gis-url";

export type MapReviewPlatform = "2gis" | "yandex";

/**
 * Ссылка на карточку организации в 2GIS или Яндекс Картах. Почти половина прямых ссылок
 * новых пользователей (26 из 58 за 15–24.12.2026) вела на карты ради отзывов — жалобы при этом
 * не перехватывались. По такой ссылке предлагаем «QR для отзывов».
 * Поиск, маршрут, здание, главная карт — не карточка, подсказки нет.
 */
export function detectMapReviewLink(raw: string | null | undefined): MapReviewPlatform | null {
  if (!raw?.trim()) return null;
  if (normalizeTwoGisUrl(raw)) return "2gis";
  if (normalizeYandexMapsUrl(raw) || isYandexMapsShortUrl(raw)) return "yandex";
  return null;
}

export const MAP_PLATFORM_LABEL: Record<MapReviewPlatform, string> = {
  "2gis": "2GIS",
  yandex: "Яндекс Картах",
};
