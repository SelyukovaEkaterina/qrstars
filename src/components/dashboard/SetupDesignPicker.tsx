"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Palette } from "lucide-react";
import { qrPreviewDataUrl } from "@/lib/qr-preview";
import { qrStylePresetTemplateId } from "@/lib/qr-code-templates";

/**
 * Финал мастера «QR на ссылку»: вместо серой кнопки «Оформить дизайн» — живые миниатюры
 * арт-стилей с кодом самого пользователя. Клик открывает редактор сразу с выбранным стилем.
 * Стили — из общего списка арт-пресетов (их читаемость проверена jsQR для генератора).
 */
const PICKS: { id: string; name: string }[] = [
  { id: "art-liquid", name: "Жидкий" },
  { id: "art-heart", name: "Сердце" },
  { id: "art-print", name: "Печать" },
  { id: "art-dots", name: "Точки" },
];

export default function SetupDesignPicker({
  scanUrl,
  onPick,
}: {
  scanUrl: string;
  /** presetId — выбранный стиль; null — просто открыть редактор. */
  onPick: (presetId: string | null) => void;
}) {
  const [images, setImages] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const pick of PICKS) {
        try {
          const url = await qrPreviewDataUrl(scanUrl, {
            qrStyleTemplateId: qrStylePresetTemplateId(pick.id),
            size: 200,
          });
          if (cancelled) return;
          setImages((prev) => ({ ...prev, [pick.id]: url }));
        } catch {
          /* миниатюра не нарисовалась — остаётся заглушка */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scanUrl]);

  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-fuchsia-50 p-5 shadow-sm sm:p-6"
      aria-labelledby="setup-design-title"
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-fuchsia-500 text-white shadow-md shadow-indigo-200">
          <Palette className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id="setup-design-title" className="text-base font-bold text-slate-900 sm:text-lg">
            Сделайте QR-код красивым
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Цвета, форма, логотип в центре — бесплатно. Код останется читаемым.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {PICKS.map((pick) => (
          <button
            key={pick.id}
            type="button"
            onClick={() => onPick(pick.id)}
            className="group flex flex-col items-center gap-1.5 rounded-xl border border-white bg-white p-1.5 shadow-sm ring-1 ring-slate-200/70 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:p-2"
            aria-label={`Стиль «${pick.name}»`}
          >
            {images[pick.id] ? (
              <img src={images[pick.id]} alt="" className="aspect-square w-full rounded-lg" />
            ) : (
              <span className="aspect-square w-full animate-pulse rounded-lg bg-slate-100" />
            )}
            <span className="text-[11px] font-medium text-slate-600 group-hover:text-indigo-700 sm:text-xs">
              {pick.name}
            </span>
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => onPick(null)}
        className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 px-5 text-base font-semibold text-white shadow-md shadow-indigo-200 transition hover:from-indigo-700 hover:to-fuchsia-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
      >
        Все стили и свой логотип
        <ArrowRight className="h-4 w-4" />
      </button>
    </section>
  );
}
