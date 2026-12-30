"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { CardGalleryItem } from "@/lib/business-card";

/**
 * Фото работ визитки: сетка миниатюр, по тапу — просмотр на весь экран
 * (стрелки, свайп, Esc). Общий для мобильной визитки и сайта для компьютера.
 */
export default function CardGallery({
  items,
  columns = 3,
  radius = 12,
  alt,
}: {
  items: CardGalleryItem[];
  columns?: number;
  radius?: number;
  /** Подпись по умолчанию для `alt`: имя мастера. */
  alt: string;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const touchX = useRef<number | null>(null);
  const count = items.length;

  const go = useCallback(
    (delta: number) => setOpen((i) => (i === null ? i : (i + delta + count) % count)),
    [count],
  );

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, go]);

  if (!count) return null;
  const current = open === null ? null : items[open];

  return (
    <>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(columns, count)}, minmax(0, 1fr))` }}>
        {items.map((item, i) => (
          <button
            key={`${item.url}-${i}`}
            type="button"
            onClick={() => setOpen(i)}
            className="group relative block aspect-square overflow-hidden bg-black/5"
            style={{ borderRadius: radius }}
            aria-label={item.caption ? `Открыть фото: ${item.caption}` : "Открыть фото"}
          >
            <img
              src={item.url}
              alt={item.caption || alt}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </button>
        ))}
      </div>

      {/* Портал: внутри карточки с backdrop-filter `fixed` считался бы от карточки, а не от экрана. */}
      {current && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex flex-col bg-black/95 text-white"
          onClick={() => setOpen(null)}
          onTouchStart={(e) => {
            touchX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const start = touchX.current;
            const end = e.changedTouches[0]?.clientX;
            touchX.current = null;
            if (start === null || end === undefined || Math.abs(end - start) < 40) return;
            go(end < start ? 1 : -1);
          }}
        >
          <div className="flex items-center justify-between px-4 py-3 text-sm text-white/70">
            <span>
              {(open ?? 0) + 1} / {count}
            </span>
            <button type="button" aria-label="Закрыть" className="rounded-full p-2 hover:bg-white/10" onClick={() => setOpen(null)}>
              <X className="h-6 w-6" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2">
            <img
              src={current.url}
              alt={current.caption || alt}
              className="max-h-full max-w-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
            {count > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Предыдущее фото"
                  className="absolute left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20 sm:block"
                  onClick={(e) => {
                    e.stopPropagation();
                    go(-1);
                  }}
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  aria-label="Следующее фото"
                  className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20 sm:block"
                  onClick={(e) => {
                    e.stopPropagation();
                    go(1);
                  }}
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
          <p className="min-h-12 px-6 py-4 text-center text-sm text-white/85">{current.caption ?? ""}</p>
        </div>,
        document.body,
      )}
    </>
  );
}
