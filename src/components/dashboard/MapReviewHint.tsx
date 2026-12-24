"use client";

import { Star } from "lucide-react";
import { MAP_PLATFORM_LABEL, type MapReviewPlatform } from "@/lib/map-review-link";

/** Вставили ссылку на карточку 2GIS / Яндекс Карт — предлагаем сбор отзывов вместо голой ссылки. */
export default function MapReviewHint({
  platform,
  onReviews,
  onLink,
  disabled,
}: {
  platform: MapReviewPlatform;
  onReviews: () => void;
  /** Нет — подсказка внутри формы, где «просто ссылка» создаётся основной кнопкой. */
  onLink?: () => void;
  disabled?: boolean;
}) {
  return (
    <div role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="flex items-start gap-2 text-sm font-semibold text-slate-900">
        <Star className="mt-0.5 h-4 w-4 shrink-0 fill-amber-400 text-amber-500" />
        Это карточка в {MAP_PLATFORM_LABEL[platform]}. Сделать QR для отзывов?
      </p>
      <p className="mt-1 text-sm leading-relaxed text-slate-700">
        Гость поставит оценку: 4–5★ перейдут на карты, а жалобы 1–3★ придут вам. По простой ссылке
        недовольный гость сразу попадёт на карты. Тоже бесплатно.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={disabled}
          onClick={onReviews}
          className="inline-flex h-11 items-center justify-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
        >
          QR для отзывов
        </button>
        {onLink && (
          <button
            type="button"
            disabled={disabled}
            onClick={onLink}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:border-slate-400 disabled:opacity-60"
          >
            Нет, просто ссылка
          </button>
        )}
      </div>
    </div>
  );
}
