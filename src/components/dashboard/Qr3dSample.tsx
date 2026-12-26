"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Crown } from "lucide-react";
import { trackMetrikaGoal } from "@/lib/track-event";
import { cn } from "@/lib/utils";

/** Готовые ролики из `public/video/3d-qr` (копии витрины лендинга). */
const SAMPLES = [
  { id: "studio", name: "Студия" },
  { id: "neon", name: "Неон" },
  { id: "gold", name: "Золото" },
  { id: "glass", name: "Стекло" },
] as const;

type SampleId = (typeof SAMPLES)[number]["id"];

/** Ролик крутится, только пока виден; при «уменьшить движение» остаётся постер. */
export function Qr3dSampleVideo({ id, className }: { id: SampleId; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => {});
      else video.pause();
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, [id]);

  return (
    <video
      key={id}
      ref={ref}
      src={`/video/3d-qr/${id}.mp4`}
      poster={`/video/3d-qr/${id}.webp`}
      width={640}
      height={640}
      loop
      muted
      playsInline
      preload="none"
      aria-label="Пример 3D QR-ролика"
      className={cn("aspect-square object-cover", className)}
    />
  );
}

/** Витрина на странице тарифов: большой ролик и переключатель стилей. */
export function Qr3dShowcase() {
  const [active, setActive] = useState<SampleId>("studio");
  return (
    <div>
      <div className="relative">
        <Qr3dSampleVideo id={active} className="w-full rounded-2xl bg-slate-100" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2.5 py-1 text-xs font-semibold text-white">
          <Crown className="h-3 w-3" /> 3D QR на PRO
        </span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {SAMPLES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={active === s.id}
            aria-label={`Стиль «${s.name}»`}
            onClick={() => setActive(s.id)}
            className={cn(
              "overflow-hidden rounded-xl border-2",
              active === s.id ? "border-indigo-500" : "border-transparent hover:border-indigo-200"
            )}
          >
            <img src={`/video/3d-qr/${s.id}.webp`} alt="" width={160} height={160} className="aspect-square w-full object-cover" />
          </button>
        ))}
      </div>
      <Link
        href="/dashboard/3d-qr"
        onClick={() => trackMetrikaGoal("qr3d_teaser_click", { place: "subscription" })}
        className="mt-2 inline-flex min-h-10 items-center text-sm font-medium text-indigo-600 hover:underline"
      >
        Посмотреть со своим QR →
      </Link>
    </div>
  );
}

/** Строка в редакторе и шаблонах оформления: только для FREE, на PRO не показывается. */
export function Qr3dTeaser({ place, code, className }: { place: "editor" | "templates"; code?: string; className?: string }) {
  const [free, setFree] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/subscription")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setFree(!d.hasPaidFeatures);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!free) return null;

  return (
    <a
      href={`/dashboard/3d-qr${code ? `?code=${encodeURIComponent(code)}` : ""}`}
      // Из редактора — в новой вкладке, чтобы не потерять несохранённый стиль.
      target={place === "editor" ? "_blank" : undefined}
      rel={place === "editor" ? "noopener" : undefined}
      onClick={() => trackMetrikaGoal("qr3d_teaser_click", { place })}
      className={cn(
        "flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-left hover:border-indigo-400 sm:gap-4",
        className
      )}
    >
      <Qr3dSampleVideo id="neon" className="h-20 w-20 shrink-0 rounded-xl sm:h-24 sm:w-24" />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-indigo-950">
          Ваш QR в 3D-ролике
          <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] text-white">PRO</span>
        </span>
        <span className="mt-1 block text-sm text-indigo-900/80">Живое видео MP4 для сторис, YouTube и экранов.</span>
        <span className="mt-1 block text-sm font-medium text-indigo-700">Посмотреть со своим QR →</span>
      </span>
    </a>
  );
}
