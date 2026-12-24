"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Link2, Pencil, Star } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { classifyQuickInput } from "@/lib/quick-input";
import { detectMapReviewLink, MAP_PLATFORM_LABEL } from "@/lib/map-review-link";
import { clearRegisterDraft, saveRegisterDraft } from "@/lib/register-draft";
import { qrPreviewDataUrl } from "@/lib/qr-preview";
import { qrStylePresetTemplateId } from "@/lib/qr-code-templates";
import { scanUrlForCode } from "@/lib/utils";
import { trackMetrikaGoal } from "@/lib/track-event";

/** Стили, читаемость которых проверена jsQR; `classic` — то, что мастер ставит по умолчанию. */
const STYLES: { id: string; name: string }[] = [
  { id: "classic", name: "Обычный" },
  { id: "art-liquid", name: "Жидкий" },
  { id: "art-heart", name: "Сердце" },
  { id: "art-print", name: "Печать" },
  { id: "art-dots", name: "Точки" },
];

/**
 * Остальные сценарии: с главной и из блога приходят без `intent`, и без этих кнопок казалось бы,
 * что здесь делают только QR на ссылку. `file` — мастер откроет общий выбор с вкладками «Файл» и «Wi‑Fi».
 */
const OTHER_SCENARIOS: { intent: string; label: string }[] = [
  { intent: "redirect", label: "Ссылка" },
  { intent: "reviews", label: "Отзывы" },
  { intent: "menu", label: "Меню" },
  { intent: "card", label: "Визитка" },
  { intent: "form", label: "Анкета" },
  { intent: "landing", label: "Микросайт" },
  { intent: "event", label: "Мероприятие" },
  { intent: "file", label: "Файл или Wi‑Fi" },
];

function scenarioHref(query: string, intent: string): string {
  const params = new URLSearchParams(query);
  params.set("intent", intent);
  params.delete("preset");
  return `/register?${params.toString()}`;
}

/** Длиннее — код на предпросмотре слишком плотный, камера может не прочитать. */
const MAX_PREVIEW_URL = 120;

function withScheme(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/**
 * Первый шаг `/register`: ссылка → свой QR на экране → регистрация, чтобы сохранить.
 * До 2026-12-24 на форме регистрации заканчивались 47 визитов из 127: люди приходили за QR
 * и видели только вход. Ссылка остаётся в браузере, на сервер до регистрации не уходит.
 */
export default function RegisterQuickQr({
  mode,
  query,
  onReadyChange,
  onSkip,
}: {
  mode: "link" | "reviews";
  /** Параметры адреса: переход к другому сценарию сохраняет метки. */
  query: string;
  /** Код показан — можно открывать форму регистрации под ним. */
  onReadyChange: (ready: boolean) => void;
  onSkip: () => void;
}) {
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [notMapUrl, setNotMapUrl] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [kind, setKind] = useState<"link" | "reviews">(mode);
  const [name, setName] = useState("");
  const [styleId, setStyleId] = useState("classic");
  const [images, setImages] = useState<Record<string, string>>({});
  const cardRef = useRef<HTMLDivElement>(null);

  const platform = detectMapReviewLink(url);
  const longLink = !!url && kind === "link" && withScheme(url).length > MAX_PREVIEW_URL;
  const previewPayload = !url
    ? null
    : kind === "reviews"
      ? scanUrlForCode(platform === "2gis" ? "demo-2gis" : "demo-review")
      : longLink
        ? scanUrlForCode("demo-redirect")
        : withScheme(url);

  useEffect(() => {
    trackMetrikaGoal("register_quick_view", { mode });
  }, [mode]);

  useEffect(() => {
    if (!previewPayload) return;
    let cancelled = false;
    (async () => {
      for (const style of STYLES) {
        try {
          const image = await qrPreviewDataUrl(previewPayload, {
            qrStyleTemplateId: qrStylePresetTemplateId(style.id),
            size: 440,
          });
          if (cancelled) return;
          setImages((prev) => ({ ...prev, [style.id]: image }));
        } catch {
          /* стиль не нарисовался — остаётся заглушка */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [previewPayload]);

  useEffect(() => {
    if (!url) return;
    saveRegisterDraft({
      kind,
      url,
      name: kind === "reviews" && platform === "2gis" ? name : undefined,
      stylePresetId: styleId,
    });
  }, [url, kind, name, styleId, platform]);

  const showQr = (nextUrl: string, nextKind: "link" | "reviews") => {
    setError("");
    setNotMapUrl(null);
    setImages({});
    setUrl(nextUrl);
    setKind(nextKind);
    onReadyChange(true);
    trackMetrikaGoal("register_quick_qr", { mode, kind: nextKind });
    window.setTimeout(() => cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const fail = (reason: string, message: string) => {
    setError(message);
    // Сам ввод не отправляем: там бывают телефоны и пароли.
    trackMetrikaGoal("register_quick_error", { mode, reason });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setNotMapUrl(null);
    if (!input.trim()) {
      fail("empty", mode === "reviews" ? "Вставьте ссылку на вашу организацию" : "Вставьте ссылку, например example.com или t.me/ваш_канал");
      return;
    }
    const parsed = classifyQuickInput(input);
    if (parsed.kind === "file" || parsed.kind === "wifi") {
      fail(
        parsed.kind,
        parsed.kind === "file"
          ? "Это файл на вашем устройстве, а не ссылка. Зарегистрируйтесь — и загрузите его, QR будет готов сразу."
          : "QR для Wi‑Fi делается отдельно. Зарегистрируйтесь — и выберите вкладку «Wi‑Fi».",
      );
      return;
    }
    if (parsed.kind !== "link") {
      fail(parsed.kind, "Это не похоже на ссылку. Нужен адрес вида example.com или https://…");
      return;
    }
    const isMap = detectMapReviewLink(parsed.url) !== null;
    if (mode === "reviews" && !isMap) {
      setNotMapUrl(parsed.url);
      fail(
        "not_map",
        "Это ссылка не на карточку организации. Откройте свою организацию в 2GIS или Яндекс Картах, нажмите «Поделиться» и скопируйте ссылку.",
      );
      return;
    }
    showQr(parsed.url, mode === "reviews" ? "reviews" : "link");
  };

  if (!url) {
    return (
      <section aria-labelledby="register-quick-title" className="space-y-4">
        <div className="rounded-2xl border-2 border-emerald-300 bg-white p-5 shadow-lg shadow-emerald-100/70">
          <h1 id="register-quick-title" className="text-xl font-bold leading-snug text-slate-900">
            {mode === "reviews" ? "Сделайте QR для отзывов" : "Вставьте ссылку — получите QR-код"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {mode === "reviews"
              ? "Вставьте ссылку на свою организацию в 2GIS или Яндекс Картах. Код увидите сразу, до регистрации."
              : "Сайт, соцсеть, видео, документ в облаке. Код увидите сразу, до регистрации."}
          </p>
          <form onSubmit={submit} noValidate className="mt-4 space-y-2">
            <label htmlFor="register-quick-url" className="sr-only">
              Ссылка
            </label>
            <input
              id="register-quick-url"
              type="text"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setError("");
                setNotMapUrl(null);
              }}
              placeholder={mode === "reviews" ? "https://2gis.ru/…/firm/…" : "https://example.com"}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "register-quick-error" : undefined}
              className={`ym-hide-content h-12 w-full rounded-xl border bg-white px-4 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 ${
                error ? "border-red-400" : "border-slate-300"
              }`}
            />
            {error && (
              <p id="register-quick-error" role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            {notMapUrl && (
              <button
                type="button"
                onClick={() => showQr(notMapUrl, "link")}
                className="text-sm font-medium text-indigo-600 hover:text-indigo-800"
              >
                Сделать обычный QR на эту ссылку
              </button>
            )}
            <Button type="submit" size="lg" className="h-12 w-full text-base">
              Показать мой QR
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </form>
        </div>
        <nav aria-label="Другие сценарии">
          <p className="text-center text-sm text-slate-600">Нужно другое? Выберите, что откроет QR:</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {OTHER_SCENARIOS.filter((s) => s.intent !== (mode === "link" ? "redirect" : "reviews")).map((s) => (
              <Link
                key={s.intent}
                href={scenarioHref(query, s.intent)}
                onClick={() => {
                  setError("");
                  setNotMapUrl(null);
                  trackMetrikaGoal("register_quick_skip", { mode, to: s.intent });
                }}
                className="inline-flex h-10 items-center rounded-full border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
              >
                {s.label}
              </Link>
            ))}
          </div>
        </nav>
        <button
          type="button"
          onClick={() => {
            trackMetrikaGoal("register_quick_skip", { mode });
            onSkip();
          }}
          className="flex h-11 w-full items-center justify-center rounded-lg border border-gray-300 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Зарегистрироваться без ссылки
        </button>
      </section>
    );
  }

  return (
    <section ref={cardRef} aria-labelledby="register-quick-ready" className="scroll-mt-4 space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-lg shadow-slate-200/60">
        <h1 id="register-quick-ready" className="text-center text-xl font-bold text-slate-900">
          Ваш QR-код готов
        </h1>

        <div className="mx-auto mt-3 aspect-square w-full max-w-[220px]">
          {images[styleId] ? (
            <img src={images[styleId]} alt="Предпросмотр QR-кода" className="h-full w-full" />
          ) : (
            <div className="h-full w-full animate-pulse rounded-xl bg-slate-100" />
          )}
        </div>

        <div className="mt-3 grid grid-cols-5 gap-1.5" role="group" aria-label="Стиль кода">
          {STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              aria-pressed={styleId === style.id}
              onClick={() => setStyleId(style.id)}
              className={`min-w-0 rounded-lg p-1 ring-1 transition ${
                styleId === style.id ? "bg-indigo-50 ring-2 ring-indigo-500" : "ring-slate-200 hover:ring-indigo-300"
              }`}
            >
              {images[style.id] ? (
                <img src={images[style.id]} alt="" className="aspect-square w-full rounded" />
              ) : (
                <span className="block aspect-square w-full animate-pulse rounded bg-slate-100" />
              )}
              <span className="mt-0.5 block truncate text-[11px] text-slate-600">{style.name}</span>
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <Link2 className="h-4 w-4 shrink-0 text-slate-400" />
          <span className="ym-hide-content min-w-0 flex-1 truncate">{url}</span>
          <button
            type="button"
            onClick={() => {
              clearRegisterDraft();
              setUrl(null);
              onReadyChange(false);
            }}
            className="inline-flex shrink-0 items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800"
          >
            <Pencil className="h-3.5 w-3.5" />
            Изменить
          </button>
        </div>

        {platform && (
          <fieldset className="mt-3 space-y-2">
            <legend className="mb-1.5 text-sm font-semibold text-slate-900">
              Это карточка в {MAP_PLATFORM_LABEL[platform]}. Что сделать?
            </legend>
            {(
              [
                {
                  id: "reviews",
                  title: "QR для отзывов",
                  text: "Гость ставит оценку: 4–5★ уходят на карты, жалобы 1–3★ приходят вам",
                },
                { id: "link", title: "Просто ссылка", text: "Гость сразу попадает на карточку" },
              ] as const
            ).map((option) => (
              <label
                key={option.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${
                  kind === option.id ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-slate-200"
                }`}
              >
                <input
                  type="radio"
                  name="registerQuickKind"
                  className="mt-1"
                  checked={kind === option.id}
                  onChange={() => {
                    setKind(option.id);
                    setImages({});
                    trackMetrikaGoal("register_quick_kind", { mode, kind: option.id });
                  }}
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-sm font-semibold text-slate-900">
                    {option.title}
                    {option.id === "reviews" && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />}
                  </span>
                  <span className="block text-xs leading-snug text-slate-600">{option.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {kind === "reviews" && platform === "2gis" && (
          <div className="mt-3">
            <Input
              id="register-quick-name"
              label="Название заведения — его увидят гости"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
              placeholder="Кофейня «Ромашка»"
            />
          </div>
        )}

        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          {kind === "reviews"
            ? "На предпросмотре — пример: наведите камеру и посмотрите, что увидит гость."
            : longLink
              ? "На предпросмотре — пример: ваша ссылка длинная, а в готовом коде будет короткая."
              : "Это предпросмотр, он уже открывает вашу ссылку."}{" "}
          Код для печати получите после регистрации.
        </p>
      </div>

      <div className="rounded-2xl bg-indigo-50 p-4">
        <h2 className="text-base font-bold text-slate-900">Зарегистрируйтесь, чтобы забрать код</h2>
        <ul className="mt-2 space-y-1 text-sm text-slate-700">
          {[
            "скачать PNG и SVG для печати",
            kind === "reviews" ? "получать жалобы гостей на почту или в Telegram" : "менять ссылку, не перепечатывая код",
            "видеть, сколько раз его отсканировали",
          ].map((text) => (
            <li key={text} className="flex items-start gap-2">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              {text}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
