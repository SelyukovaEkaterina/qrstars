"use client";

/**
 * Fake door «Заказать готовые наклейки» (гипотеза H-016, `src/lib/sticker-fakedoor.ts`).
 * Шаги: выбор набора → честное «мы ещё не печатаем» + опрос → спасибо.
 * Ничего не продаёт и не собирает адрес: только цена, способ доставки, город.
 */

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Check, Loader2, Package, Sparkles, X } from "lucide-react";
import { trackEvent } from "@/lib/track-event";
import {
  STICKER_DELIVERY,
  STICKER_DESIGNS,
  STICKER_ITEMS,
  STICKER_QUANTITIES,
  STICKER_REASONS,
  STICKER_SURVEY_EVENT,
  STICKER_TEXT_MAX,
  labelOf,
  parseRubInput,
  type StickerDeliveryId,
  type StickerDesignId,
  type StickerItemId,
  type StickerPlace,
} from "@/lib/sticker-fakedoor";

const STORAGE_KEY = "qrstars_stickers_v1";

interface StickerOrderDialogProps {
  place: StickerPlace;
  mode?: string;
  onClose: () => void;
}

type Step = "order" | "survey" | "done";

function itemsWord(item: StickerItemId, qty: number): string {
  const forms: Record<StickerItemId, [string, string, string]> = {
    sticker: ["наклейку", "наклейки", "наклеек"],
    tent: ["домик", "домика", "домиков"],
    acrylic: ["табличку", "таблички", "табличек"],
  };
  const [one, few, many] = forms[item];
  const n10 = qty % 10;
  const n100 = qty % 100;
  if (n10 === 1 && n100 !== 11) return `${qty} ${one}`;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return `${qty} ${few}`;
  return `${qty} ${many}`;
}

export default function StickerOrderDialog({ place, mode, onClose }: StickerOrderDialogProps) {
  const { data: session } = useSession();
  const email = session?.user?.email ?? "";

  const [step, setStep] = useState<Step>(() => {
    if (typeof window === "undefined") return "order";
    try {
      return window.localStorage.getItem(STORAGE_KEY) ? "done" : "order";
    } catch {
      return "order";
    }
  });
  const [item, setItem] = useState<StickerItemId>("sticker");
  const [design, setDesign] = useState<StickerDesignId>("custom");
  const [qty, setQty] = useState<number>(10);

  const [price, setPrice] = useState("");
  const [tooExpensive, setTooExpensive] = useState("");
  const [delivery, setDelivery] = useState<StickerDeliveryId | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [city, setCity] = useState("");
  const [comment, setComment] = useState("");
  const [notify, setNotify] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const priceRef = useRef<HTMLInputElement>(null);
  const alreadyAnswered = useRef(step === "done");

  useEffect(() => {
    trackEvent("dash.stickers_opened", { place, mode: mode ?? null, answered: alreadyAnswered.current });
  }, [place, mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const order = () => {
    trackEvent("dash.stickers_ordered", { place, item, design, qty });
    setStep("survey");
  };

  const submit = async () => {
    const priceRub = parseRubInput(price);
    if (priceRub === null) {
      setError("Напишите сумму числом, например 700");
      priceRef.current?.focus();
      return;
    }
    if (tooExpensive.trim() && parseRubInput(tooExpensive) === null) {
      setError("«Уже дорого» — тоже числом, или оставьте пустым");
      return;
    }
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: STICKER_SURVEY_EVENT,
          props: {
            place,
            item,
            design,
            qty,
            price: priceRub,
            tooExpensive: tooExpensive.trim() ? parseRubInput(tooExpensive) : null,
            delivery,
            reasons: reasons.join(","),
            city,
            comment,
            notify,
          },
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "Не получилось отправить, попробуйте ещё раз");
        return;
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ at: Date.now(), notify }));
      } catch {
        /* приватный режим */
      }
      setStep("done");
    } catch {
      setError("Нет связи. Попробуйте ещё раз");
    } finally {
      setSending(false);
    }
  };

  const toggleReason = (id: string) =>
    setReasons((prev) => (prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]));

  const chip = (active: boolean) =>
    `rounded-xl border px-3 py-2 text-sm font-medium transition ${
      active
        ? "border-indigo-500 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-500"
        : "border-gray-200 bg-white text-gray-700 hover:border-indigo-300"
    }`;
  const title = "mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Заказать готовые наклейки"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white sm:max-w-lg sm:rounded-3xl">
        <header className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Package className="h-5 w-5 shrink-0 text-indigo-600" />
            <h2 className="truncate text-base font-bold text-gray-900 sm:text-lg">
              {step === "order" ? "Готовые наклейки с доставкой" : step === "survey" ? "Честно признаемся" : "Спасибо!"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100"
            aria-label="Закрыть"
          >
            <X size={20} />
          </button>
        </header>

        {step === "order" && (
          <>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <p className="text-sm text-gray-600">
                Напечатаем ваш QR на прочном материале и привезём в пункт выдачи. Не нужно искать принтер и типографию.
              </p>
              <section>
                <h3 className={title}>Что напечатать</h3>
                <div className="grid gap-2">
                  {STICKER_ITEMS.map((i) => (
                    <button key={i.id} type="button" onClick={() => setItem(i.id)} className={`${chip(item === i.id)} text-left`}>
                      <span className="block">{i.label}</span>
                      <span className="block text-xs font-normal text-gray-500">{i.hint}</span>
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <h3 className={title}>Оформление</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {STICKER_DESIGNS.map((d) => (
                    <button key={d.id} type="button" onClick={() => setDesign(d.id)} className={`${chip(design === d.id)} text-left`}>
                      <span className="block">{d.label}</span>
                      <span className="block text-xs font-normal text-gray-500">{d.hint}</span>
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <h3 className={title}>Сколько штук</h3>
                <div className="flex flex-wrap gap-2">
                  {STICKER_QUANTITIES.map((q) => (
                    <button key={q} type="button" onClick={() => setQty(q)} className={chip(qty === q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </section>
            </div>
            <footer className="border-t border-gray-100 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={order}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white transition hover:bg-indigo-700"
              >
                Оформить заказ · {itemsWord(item, qty)}
              </button>
            </footer>
          </>
        )}

        {step === "survey" && (
          <>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">Мы пока не печатаем наклейки 🙈</p>
                <p className="mt-1">
                  Проверяем, нужно ли это нашим клиентам, и ничего с вас не спишем. Ответьте на пару вопросов:
                  по ответам решим, запускать ли печать и по какой цене.
                </p>
              </div>
              <p className="text-sm text-gray-600">
                Вы выбрали: <b>{labelOf(STICKER_ITEMS, item).toLowerCase()}</b>, {labelOf(STICKER_DESIGNS, design).toLowerCase()},{" "}
                {qty} шт.
              </p>
              <section>
                <label htmlFor="sticker-price" className="mb-1 block text-sm font-semibold text-gray-900">
                  Сколько нормально заплатить за {itemsWord(item, qty)} с доставкой?
                </label>
                <div className="relative">
                  <input
                    id="sticker-price"
                    ref={priceRef}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="Например, 700"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="h-11 w-full rounded-xl border border-gray-200 px-3 pr-10 text-base focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:text-sm"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">₽</span>
                </div>
              </section>
              <section>
                <label htmlFor="sticker-expensive" className="mb-1 block text-sm font-semibold text-gray-900">
                  С какой суммы это уже дорого? <span className="font-normal text-gray-400">необязательно</span>
                </label>
                <div className="relative">
                  <input
                    id="sticker-expensive"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="Например, 1500"
                    value={tooExpensive}
                    onChange={(e) => setTooExpensive(e.target.value)}
                    className="h-11 w-full rounded-xl border border-gray-200 px-3 pr-10 text-base focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:text-sm"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">₽</span>
                </div>
              </section>
              <section>
                <h3 className="mb-2 text-sm font-semibold text-gray-900">Где удобнее забрать?</h3>
                <div className="flex flex-wrap gap-2">
                  {STICKER_DELIVERY.map((d) => (
                    <button key={d.id} type="button" onClick={() => setDelivery(d.id)} className={chip(delivery === d.id)}>
                      {d.label}
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <h3 className="mb-2 text-sm font-semibold text-gray-900">
                  Почему не печатаете сами? <span className="font-normal text-gray-400">можно несколько</span>
                </h3>
                <div className="flex flex-wrap gap-2">
                  {STICKER_REASONS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => toggleReason(r.id)}
                      aria-pressed={reasons.includes(r.id)}
                      className={chip(reasons.includes(r.id))}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </section>
              <section className="grid gap-3">
                <div>
                  <label htmlFor="sticker-city" className="mb-1 block text-sm font-semibold text-gray-900">
                    Ваш город <span className="font-normal text-gray-400">необязательно</span>
                  </label>
                  <input
                    id="sticker-city"
                    value={city}
                    maxLength={STICKER_TEXT_MAX.city}
                    onChange={(e) => setCity(e.target.value)}
                    className="h-11 w-full rounded-xl border border-gray-200 px-3 text-base focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sticker-comment" className="mb-1 block text-sm font-semibold text-gray-900">
                    Что ещё важно? <span className="font-normal text-gray-400">размер, материал, сроки</span>
                  </label>
                  <textarea
                    id="sticker-comment"
                    rows={2}
                    value={comment}
                    maxLength={STICKER_TEXT_MAX.comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:text-sm"
                  />
                </div>
              </section>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-gray-50 px-3 py-3">
                <input
                  type="checkbox"
                  checked={notify}
                  onChange={(e) => setNotify(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-sm text-gray-800">
                  Напишите мне, когда запустите печать
                  {email && <span className="block text-xs text-gray-500">на {email}</span>}
                </span>
              </label>
            </div>
            <footer className="border-t border-gray-100 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
              <button
                type="button"
                onClick={() => void submit()}
                disabled={sending}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Отправить ответ
              </button>
            </footer>
          </>
        )}

        {step === "done" && (
          <div className="px-5 py-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Sparkles className="h-7 w-7" />
            </div>
            <p className="text-base font-semibold text-gray-900">Ответ записали, спасибо!</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-gray-600">
              По ответам решим, запускать ли печать. А пока табличку и стикеры можно скачать готовым PDF и распечатать
              в любой копировальной точке.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 h-11 rounded-xl border border-gray-200 px-6 text-sm font-semibold text-gray-700 hover:border-indigo-300"
            >
              Закрыть
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
