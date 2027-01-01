"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, Crown, Star } from "lucide-react";
import { PLAN_PRICING, formatRub } from "@/lib/plans";
import { trackEvent } from "@/lib/track-event";
import { cn } from "@/lib/utils";
import {
  isSetupProOfferMuted,
  isSetupProOfferSeen,
  SETUP_PRO_DECLINED_KEY,
  type SetupProOffer as SetupProOfferContent,
  type SetupProOfferVariant,
} from "@/lib/setup-pro-offer";

function readMuted(): boolean {
  try {
    return isSetupProOfferMuted(window.localStorage.getItem(SETUP_PRO_DECLINED_KEY));
  } catch {
    return false;
  }
}

/**
 * Финал мастера: «сейчас» и «с PRO» глазами гостя, цена и равноправная кнопка «Продолжить бесплатно».
 * Монтируется только на клиенте (после создания QR), поэтому localStorage читаем при инициализации.
 */
export default function SetupProOffer({
  offer,
  targetLabel,
  force = false,
  onDecline,
}: {
  offer: SetupProOfferContent;
  /** Домен прямой ссылки — чтобы в макете был адрес самого человека. */
  targetLabel?: string | null;
  /** Человек сам выбрал PRO на сайте — показываем, даже если раньше отказывался. */
  force?: boolean;
  onDecline: () => void;
}) {
  const [muted] = useState(() => !force && readMuted());
  const [declined, setDeclined] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const { variant } = offer;

  const viewedRef = useRef(false);
  const markViewed = useCallback(() => {
    if (viewedRef.current) return;
    viewedRef.current = true;
    trackEvent("dash.paywall_viewed", { feature: `setup-${variant}` });
  }, [variant]);

  // Показ считаем, когда карточка действительно попала на экран, а не просто отрисовалась ниже.
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries.some((entry) =>
          isSetupProOfferSeen(entry.intersectionRect.height, entry.boundingClientRect.height, window.innerHeight)
        );
        if (!seen) return;
        observer.disconnect();
        markViewed();
      },
      { threshold: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3] }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [markViewed]);

  if (muted) return null;

  if (declined) {
    return (
      <p
        role="status"
        className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
      >
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <span>Остаёмся на бесплатном, QR уже работает. PRO, если понадобится, есть в разделе «Тариф и оплата».</span>
      </p>
    );
  }

  const decline = () => {
    markViewed();
    try {
      window.localStorage.setItem(SETUP_PRO_DECLINED_KEY, String(Date.now()));
    } catch {
      /* приватный режим — предложим ещё раз при следующем QR */
    }
    setDeclined(true);
    onDecline();
  };

  return (
    <section
      ref={rootRef}
      data-upsell={`setup-${variant}`}
      aria-labelledby="setup-pro-title"
      className="overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-lg shadow-indigo-100"
    >
      <div className="bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 px-5 pb-6 pt-5 text-white sm:px-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
          <Crown className="h-3.5 w-3.5" />
          PRO, по желанию
        </span>
        <h2 id="setup-pro-title" className="mt-3 text-xl font-bold leading-tight sm:text-2xl">
          {offer.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-indigo-100">{offer.text}</p>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5">
          <Phone label="Сейчас" caption={offer.freeCaption}>
            <Screen variant={variant} pro={false} targetLabel={targetLabel} />
          </Phone>
          <Phone label="С PRO" caption={offer.proCaption} pro>
            <Screen variant={variant} pro targetLabel={targetLabel} />
          </Phone>
        </div>
      </div>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        <ul className="space-y-3">
          {offer.benefits.map((benefit) => (
            <li key={benefit.title} className="flex gap-3">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
                <Check className="h-3.5 w-3.5" />
              </span>
              <span className="text-sm leading-snug">
                <span className="block font-semibold text-gray-900">{benefit.title}</span>
                <span className="text-gray-600">{benefit.text}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="border-t border-gray-100 pt-4">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-bold tabular-nums text-gray-900">
              {formatRub(PLAN_PRICING.PRO.yearlyRub)}
            </span>
            <span className="text-sm text-gray-600">в год, {PLAN_PRICING.PRO.yearlyNote}</span>
          </p>
          <p className="mt-0.5 text-xs text-gray-500">Разовая оплата за год. Автопродление — только если включите сами.</p>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link
              href="/dashboard/subscription"
              onClick={markViewed}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-center text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              {offer.cta}
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
            <button
              type="button"
              onClick={decline}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border-2 border-gray-300 px-4 text-sm font-semibold text-gray-800 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-500 focus-visible:ring-offset-2"
            >
              Продолжить бесплатно
            </button>
          </div>
          <p className="mt-3 text-center text-xs text-gray-500">Ваш QR уже работает и без PRO.</p>
        </div>
      </div>
    </section>
  );
}

function Phone({
  label,
  caption,
  pro = false,
  children,
}: {
  label: string;
  caption: string;
  pro?: boolean;
  children: ReactNode;
}) {
  return (
    <figure className="min-w-0 text-center">
      <p className={cn("mb-2 text-xs font-semibold", pro ? "text-white" : "text-indigo-200")}>{label}</p>
      <div
        aria-hidden="true"
        className={cn(
          "mx-auto h-52 w-full max-w-36 overflow-hidden rounded-[1.35rem] border-4 bg-white text-left",
          pro ? "border-white shadow-xl shadow-indigo-950/30" : "border-indigo-300/60"
        )}
      >
        {children}
      </div>
      <figcaption className={cn("mt-2 text-xs leading-snug", pro ? "font-semibold text-white" : "text-indigo-100")}>
        {caption}
      </figcaption>
    </figure>
  );
}

function Line({ className }: { className?: string }) {
  return <span className={cn("block h-1.5 rounded-full bg-slate-200", className)} />;
}

function AddressBar({ children }: { children: ReactNode }) {
  return (
    <div className="border-b border-slate-100 bg-slate-50 px-2 py-1.5">
      <p className="truncate rounded-full bg-white px-2 py-0.5 text-center text-[9px] font-medium text-slate-600 ring-1 ring-slate-200">
        {children}
      </p>
    </div>
  );
}

function MadeInQrStars() {
  return (
    <p className="mt-auto rounded bg-amber-50 py-1 text-center text-[8px] font-medium text-amber-800">
      Сделано в QrStars
    </p>
  );
}

/** Схематичный экран гостя: что он видит на FREE и на PRO. */
function Screen({
  variant,
  pro,
  targetLabel,
}: {
  variant: SetupProOfferVariant;
  pro: boolean;
  targetLabel?: string | null;
}) {
  switch (variant) {
    case "redirect":
      return pro ? (
        <div className="flex h-full flex-col">
          <AddressBar>{targetLabel || "ваш-сайт.ru"}</AddressBar>
          <div className="flex-1 space-y-2 p-2.5">
            <span className="block h-14 rounded-lg bg-gradient-to-br from-indigo-400 to-violet-400" />
            <Line className="w-4/5 bg-slate-300" />
            <Line />
            <Line className="w-2/3" />
            <span className="block h-5 rounded-md bg-indigo-600" />
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2.5 bg-indigo-50 px-2.5 text-center">
          <img src="/logo.svg" alt="" className="h-5 w-auto" />
          <p className="w-full text-[10px] font-semibold leading-tight text-slate-900">
            Переходим на
            <span className="block truncate text-indigo-600">{targetLabel || "ваш сайт"}</span>
          </p>
          <span className="block h-1 w-full overflow-hidden rounded-full bg-indigo-200">
            <span className="block h-full w-2/3 rounded-full bg-indigo-600" />
          </span>
          <p className="text-[9px] text-slate-500">подождите…</p>
        </div>
      );

    case "reviews":
      return (
        <div className="flex h-full flex-col gap-1.5 p-2.5">
          <div className="flex justify-center gap-0.5 pb-1 pt-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} className="h-4 w-4 fill-amber-400 text-amber-400" />
            ))}
          </div>
          <p className="pb-1 text-center text-[10px] font-semibold text-slate-900">Где оставить отзыв?</p>
          {(pro ? ["Яндекс Карты", "2ГИС", "Авито"] : ["Яндекс Карты"]).map((name) => (
            <span key={name} className="rounded-md bg-indigo-600 py-1.5 text-center text-[9px] font-semibold text-white">
              {name}
            </span>
          ))}
          {!pro && <MadeInQrStars />}
        </div>
      );

    case "card":
      return (
        <div className="flex h-full flex-col">
          <AddressBar>{pro ? "имя.qrstars.ru" : "app.qrstars.ru/q/…"}</AddressBar>
          <div className="flex flex-1 flex-col items-center gap-1.5 p-2.5">
            <span className="h-9 w-9 rounded-full bg-gradient-to-br from-indigo-400 to-violet-400" />
            <Line className="w-2/3 bg-slate-300" />
            <span className="w-full rounded-md bg-emerald-600 py-1 text-center text-[9px] font-semibold text-white">
              Позвонить
            </span>
            <div className="grid w-full grid-cols-3 gap-1">
              {Array.from({ length: pro ? 9 : 3 }, (_, i) => (
                <span key={i} className={cn("h-5 rounded", i % 2 ? "bg-indigo-200" : "bg-violet-200")} />
              ))}
            </div>
            {!pro && (
              <div className="mt-auto w-full">
                <MadeInQrStars />
              </div>
            )}
          </div>
        </div>
      );

    case "menu":
      return (
        <div className="flex h-full flex-col gap-2 p-2.5">
          <p className="pt-1 text-[10px] font-bold text-slate-900">Меню</p>
          {["bg-orange-300", "bg-lime-300", "bg-rose-300"].map((color) => (
            <div key={color} className="flex items-center gap-1.5">
              {pro && <span className={cn("h-8 w-8 shrink-0 rounded-lg", color)} />}
              <span className="min-w-0 flex-1 space-y-1">
                <Line className="w-4/5 bg-slate-300" />
                <Line className="w-1/2" />
              </span>
              <span className="text-[9px] font-semibold text-slate-700">₽</span>
            </div>
          ))}
          {!pro && <MadeInQrStars />}
        </div>
      );

    case "form":
      return pro ? (
        <div className="flex h-full flex-col gap-2 p-2.5">
          <p className="pt-1 text-[10px] font-bold text-slate-900">Сводка</p>
          <div className="flex h-20 items-end gap-1.5 border-b border-slate-200">
            {["h-1/3", "h-1/2", "h-2/3", "h-full", "h-4/5"].map((height) => (
              <span key={height} className={cn("flex-1 rounded-t bg-indigo-500", height)} />
            ))}
          </div>
          <Line className="w-4/5" />
          <Line className="w-3/5" />
          <span className="mt-auto rounded-md bg-emerald-600 py-1.5 text-center text-[9px] font-semibold text-white">
            Скачать CSV
          </span>
        </div>
      ) : (
        <div className="flex h-full flex-col gap-2 p-2.5">
          <p className="pt-1 text-[10px] font-bold text-slate-900">Ответы</p>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className="space-y-1 rounded-md border border-slate-200 p-1.5">
              <Line className="w-3/4 bg-slate-300" />
              <Line className="w-1/2" />
            </span>
          ))}
        </div>
      );

    case "microsite":
      return pro ? (
        <div className="flex h-full flex-col">
          <span className="block h-12 bg-gradient-to-br from-indigo-400 to-violet-400" />
          <div className="grid flex-1 grid-cols-2 content-start gap-1 p-1.5">
            {["Файлы", "Wi‑Fi", "Меню", "Отзывы", "Контакты", "О нас"].map((name) => (
              <span
                key={name}
                className="truncate rounded-lg border border-slate-200 bg-white py-2.5 text-center text-[8px] font-semibold text-slate-700"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2.5 p-3">
          <span className="h-14 w-11 rounded-md border-2 border-slate-300 bg-slate-50" />
          <Line className="w-4/5 bg-slate-300" />
          <span className="w-full rounded-md bg-indigo-600 py-1.5 text-center text-[9px] font-semibold text-white">
            Открыть
          </span>
        </div>
      );
  }
}
