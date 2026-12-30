"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ExternalLink, MapPin } from "lucide-react";
import CardGallery from "@/components/scan/CardGallery";
import FormView, { type FormViewData } from "@/components/scan/FormView";
import {
  accentTextStyle,
  headingColor,
  mutedColor,
  panelStyle,
  primaryButtonStyle,
  rowSurfaceStyle,
  scanRootStyle,
  submutedColor,
} from "@/lib/brand-theme-ui";
import { useBrandThemeScan, type BrandThemeScanProps } from "@/components/scan/brand-theme-props";
import {
  blockHasContent,
  currentScheduleIndex,
  formatScheduleDate,
  parsePageBlocks,
  scheduleDayHasContent,
  type PageBlock,
  type ScheduleDay,
} from "@/lib/page-blocks";
import type { PdConsent } from "@/lib/pd-consent";

interface BlocksPageViewProps extends BrandThemeScanProps {
  title: string;
  content: string;
  /** Все формы проекта: блоки «Форма» и «Голосование» берут отсюда поля. */
  forms?: FormViewData[];
  qrCodeId?: string;
  isDemo?: boolean;
  embedded?: boolean;
  isBg?: boolean;
  pdConsent?: PdConsent;
}

/** Страница микросайта из блоков (`CustomPage.type = "BLOCKS"`). Текст — только React-узлы, без HTML. */
export default function BlocksPageView({
  title,
  content,
  forms = [],
  qrCodeId,
  isDemo,
  embedded,
  isBg,
  pdConsent,
  brandColor,
  pageAppearance,
}: BlocksPageViewProps) {
  const { theme } = useBrandThemeScan({ brandColor, pageAppearance });
  const doc = useMemo(() => parsePageBlocks(content), [content]);
  const blocks = doc.blocks.filter(blockHasContent);
  const formsMap = useMemo(() => new Map(forms.map((f) => [f.id, f])), [forms]);
  const bg = !!isBg;

  return (
    <div
      className={embedded ? "flex-1 p-4 relative z-10 min-h-[inherit]" : "flex-1 px-4 pt-6 pb-10 max-w-2xl mx-auto relative z-10 min-h-[inherit]"}
      style={scanRootStyle(theme, { isBg, embedded })}
    >
      <h1 className={`font-bold mb-4 px-1 ${embedded ? "text-lg" : "text-2xl"}`} style={{ color: headingColor(bg) }}>
        {title}
      </h1>
      <div className="space-y-4">
        {blocks.map((b) => (
          <section key={b.id} className="backdrop-blur-md rounded-2xl shadow-sm p-5 border" style={panelStyle(bg)}>
            {b.title && b.type !== "poll" && (
              <h2 className="text-lg font-semibold mb-3" style={{ color: headingColor(bg) }}>
                {b.title}
              </h2>
            )}
            <BlockBody block={b} bg={bg} formsMap={formsMap} qrCodeId={qrCodeId} isDemo={isDemo} pdConsent={pdConsent} brandColor={brandColor} pageAppearance={pageAppearance} />
          </section>
        ))}
        {blocks.length === 0 && (
          <p className="text-sm px-1" style={{ color: mutedColor(bg) }}>
            Страница пока пустая.
          </p>
        )}
      </div>
    </div>
  );
}

function Paragraphs({ text, bg }: { text: string; bg: boolean }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed" style={{ color: mutedColor(bg) }}>
      {text.split(/\n{2,}|\n/).filter(Boolean).map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

function BlockBody({
  block: b,
  bg,
  formsMap,
  qrCodeId,
  isDemo,
  pdConsent,
  brandColor,
  pageAppearance,
}: {
  block: PageBlock;
  bg: boolean;
  formsMap: Map<string, FormViewData>;
  qrCodeId?: string;
  isDemo?: boolean;
  pdConsent?: PdConsent;
} & BrandThemeScanProps) {
  switch (b.type) {
    case "text":
      return <Paragraphs text={b.text} bg={bg} />;
    case "schedule":
      return <Schedule days={b.days} bg={bg} />;
    case "people":
      return (
        <ul className="space-y-3">
          {b.items.map((p, i) => (
            <li key={i} className="flex gap-3 items-start">
              {p.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photoUrl} alt="" className="w-14 h-14 rounded-full object-cover shrink-0" loading="lazy" />
              ) : (
                <div
                  className="w-14 h-14 rounded-full shrink-0 flex items-center justify-center text-lg font-semibold"
                  style={{ backgroundColor: "var(--brand-info-bg)", color: "var(--brand-info-text)" }}
                  aria-hidden
                >
                  {p.name.trim().charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-semibold" style={{ color: headingColor(bg) }}>
                  {p.link ? (
                    <a href={p.link} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      {p.name}
                    </a>
                  ) : (
                    p.name
                  )}
                </div>
                {p.role && (
                  <div className="text-sm" style={accentTextStyle()}>
                    {p.role}
                  </div>
                )}
                {p.about && (
                  <p className="text-sm mt-1 leading-relaxed" style={{ color: mutedColor(bg) }}>
                    {p.about}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      );
    case "faq":
      return (
        <div className="divide-y" style={{ borderColor: "var(--brand-border)" }}>
          {b.items.map((f, i) => (
            <details key={i} className="group py-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-1 font-medium [&::-webkit-details-marker]:hidden" style={{ color: headingColor(bg) }}>
                {f.q}
                <ChevronDown className="w-4 h-4 shrink-0 transition group-open:rotate-180" />
              </summary>
              {f.a && (
                <div className="pt-1 pb-2">
                  <Paragraphs text={f.a} bg={bg} />
                </div>
              )}
            </details>
          ))}
        </div>
      );
    case "buttons":
      return (
        <div className="flex flex-col gap-2">
          {b.items.map((btn, i) => (
            <a
              key={i}
              href={btn.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold text-sm"
              style={primaryButtonStyle(bg)}
            >
              {btn.label}
              <ExternalLink className="w-4 h-4 opacity-70" />
            </a>
          ))}
        </div>
      );
    case "place": {
      const href = b.mapUrl || `https://yandex.ru/maps/?text=${encodeURIComponent(b.address)}`;
      return (
        <div className="space-y-3">
          {b.address && (
            <p className="flex items-start gap-2 text-sm" style={{ color: headingColor(bg) }}>
              <MapPin className="w-4 h-4 mt-0.5 shrink-0" style={accentTextStyle()} />
              {b.address}
            </p>
          )}
          {b.note && <Paragraphs text={b.note} bg={bg} />}
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-semibold text-sm"
            style={primaryButtonStyle(bg)}
          >
            Открыть в картах
          </a>
        </div>
      );
    }
    case "poll": {
      const form = formsMap.get(b.formId);
      return <Poll block={b} fieldId={form?.fields[0]?.id ?? null} bg={bg} qrCodeId={qrCodeId} isDemo={isDemo} />;
    }
    case "form": {
      const form = formsMap.get(b.formId);
      if (!form || !form.enabled) return null;
      return (
        <div className="-mx-4 -mb-4">
          <FormView form={form} qrCodeId={qrCodeId} isDemo={isDemo} embedded isBg={bg} pdConsent={pdConsent} brandColor={brandColor} pageAppearance={pageAppearance} />
        </div>
      );
    }
    case "photos": {
      // Одно фото — целиком (афиша, расписание картинкой), несколько — сеткой с просмотром.
      if (b.items.length === 1) {
        const p = b.items[0];
        return (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={p.caption || b.title} className="w-full rounded-xl" loading="lazy" />
            {p.caption && (
              <figcaption className="mt-2 text-sm" style={{ color: mutedColor(bg) }}>
                {p.caption}
              </figcaption>
            )}
          </figure>
        );
      }
      return <CardGallery items={b.items} columns={b.items.length === 2 || b.items.length === 4 ? 2 : 3} alt={b.title || "Фото"} />;
    }
  }
}

function Schedule({ days, bg }: { days: ScheduleDay[]; bg: boolean }) {
  const filled = days.filter(scheduleDayHasContent);
  const [active, setActive] = useState(0);
  // «Сейчас идёт» считаем только на клиенте: на сервере другое время и часовой пояс.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (!now) return;
    const today = filled.findIndex((d) => currentScheduleIndex(d, now) >= 0);
    if (today >= 0) setActive(today);
    // Только при первом определении времени — потом гость листает дни сам.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now === null]);
  const day = filled[Math.min(active, filled.length - 1)];
  if (!day) return null;
  const current = now ? currentScheduleIndex(day, now) : -1;

  // Пунктов нет ни в одном дне — это список встреч: показываем все сразу, без вкладок.
  if (filled.every((d) => d.items.length === 0)) {
    return (
      <ul className="space-y-1.5">
        {filled.map((d, i) => (
          <li key={i} className="rounded-xl px-3 py-2.5" style={rowSurfaceStyle(bg)}>
            {d.label && (
              <div className="font-medium text-sm" style={{ color: headingColor(bg) }}>
                {d.label}
              </div>
            )}
            {d.date && (
              <div className="text-sm" style={d.label ? { color: mutedColor(bg) } : { color: headingColor(bg) }}>
                {formatScheduleDate(d.date)}
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div>
      {filled.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto mb-3 -mx-1 px-1" role="tablist">
          {filled.map((d, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium border"
              style={
                i === active
                  ? { backgroundColor: "var(--brand-600)", color: "#fff", borderColor: "var(--brand-600)" }
                  : { color: headingColor(bg), borderColor: "var(--brand-border)" }
              }
            >
              {d.label || `День ${i + 1}`}
            </button>
          ))}
        </div>
      )}
      {day.items.length === 0 && (
        <p className="text-sm px-1" style={{ color: mutedColor(bg) }}>
          {formatScheduleDate(day.date) || day.label}
        </p>
      )}
      <ol className="space-y-1.5">
        {day.items.map((it, i) => {
          const isNow = i === current;
          return (
            <li
              key={i}
              className="flex gap-3 rounded-xl px-3 py-2.5 border"
              style={
                isNow
                  ? { borderColor: "var(--brand-500)", backgroundColor: "var(--brand-info-bg)" }
                  : { ...rowSurfaceStyle(bg), borderColor: "transparent" }
              }
            >
              <div className="w-[3.25rem] shrink-0 text-sm font-semibold tabular-nums" style={isNow ? accentTextStyle() : { color: headingColor(bg) }}>
                {it.start}
                {it.end && (
                  <div className="text-xs font-normal" style={{ color: submutedColor(bg) }}>
                    {it.end}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                {isNow && (
                  <div className="text-[11px] font-bold uppercase tracking-wide mb-0.5" style={accentTextStyle()}>
                    Сейчас идёт
                  </div>
                )}
                <div className="font-medium text-sm" style={{ color: isNow ? "var(--brand-info-text)" : headingColor(bg) }}>
                  {it.title}
                </div>
                {it.speaker && (
                  <div className="text-sm" style={{ color: isNow ? "var(--brand-info-text)" : mutedColor(bg) }}>
                    {it.speaker}
                  </div>
                )}
                {it.note && (
                  <p className="text-xs mt-1 leading-relaxed" style={{ color: isNow ? "var(--brand-info-text)" : submutedColor(bg) }}>
                    {it.note}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type PollBlock = Extract<PageBlock, { type: "poll" }>;
type PollResults = { options: { label: string; votes: number }[]; total: number };

const votedKey = (formId: string) => `qrstars_poll_${formId}`;

function Poll({
  block,
  fieldId,
  bg,
  qrCodeId,
  isDemo,
}: {
  block: PollBlock;
  fieldId: string | null;
  bg: boolean;
  qrCodeId?: string;
  isDemo?: boolean;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [voted, setVoted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState<PollResults | null>(null);

  const loadResults = async () => {
    if (!block.showResults || isDemo) return;
    try {
      const res = await fetch(`/api/page-polls/${block.formId}`, { cache: "no-store" });
      if (res.ok) setResults(await res.json());
    } catch {
      /* итоги не обязательны */
    }
  };

  useEffect(() => {
    try {
      if (window.localStorage.getItem(votedKey(block.formId))) {
        setVoted(true);
        void loadResults();
      }
    } catch {
      /* приватный режим */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.formId]);

  const toggle = (opt: string) => {
    setPicked((prev) =>
      block.multiple ? (prev.includes(opt) ? prev.filter((o) => o !== opt) : [...prev, opt]) : [opt],
    );
  };

  const submit = async () => {
    if (!picked.length) {
      setError("Выберите вариант");
      return;
    }
    setError("");
    if (isDemo) {
      setVoted(true);
      // Демо: итоги условные, ничего не сохраняем.
      setResults({
        options: block.options.map((label, i) => ({ label, votes: picked.includes(label) ? 7 + i : 3 + ((i * 5) % 9) })),
        total: 0,
      });
      return;
    }
    if (!fieldId) {
      setError("Голосование пока не работает — обновите страницу");
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/forms/${block.formId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ values: { [fieldId]: block.multiple ? picked : picked[0] }, qrCodeId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(res.status === 429 ? "Слишком много голосов с этого устройства — попробуйте позже" : data.error || "Не получилось отправить голос");
        return;
      }
      try {
        window.localStorage.setItem(votedKey(block.formId), "1");
      } catch {
        /* приватный режим */
      }
      setVoted(true);
      await loadResults();
    } catch {
      setError("Нет связи — попробуйте ещё раз");
    } finally {
      setSending(false);
    }
  };

  const totalShown = results ? results.total || results.options.reduce((s, o) => s + o.votes, 0) : 0;

  return (
    <div>
      {block.title && (
        <div className="text-xs font-semibold uppercase tracking-wide mb-1" style={accentTextStyle()}>
          {block.title}
        </div>
      )}
      <h2 className="text-lg font-semibold mb-3" style={{ color: headingColor(bg) }}>
        {block.question}
      </h2>
      {voted ? (
        results ? (
          <div className="space-y-2.5">
            {results.options.map((o) => {
              const pct = totalShown ? Math.round((o.votes / totalShown) * 100) : 0;
              return (
                <div key={o.label}>
                  <div className="flex justify-between gap-3 text-sm mb-1" style={{ color: headingColor(bg) }}>
                    <span className="min-w-0">{o.label}</span>
                    <span className="shrink-0 tabular-nums font-semibold">{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "var(--brand-100)" }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: "var(--brand-600)" }} />
                  </div>
                </div>
              );
            })}
            <p className="text-xs pt-1" style={{ color: submutedColor(bg) }}>
              {isDemo ? "Демо: итоги условные, голос не сохранён." : `Голосов: ${totalShown}. Спасибо, ваш голос учтён!`}
            </p>
          </div>
        ) : (
          <p className="text-sm" style={{ color: mutedColor(bg) }}>
            Спасибо, ваш голос учтён!
          </p>
        )
      ) : (
        <div className="space-y-2">
          {block.options.map((opt) => {
            const on = picked.includes(opt);
            return (
              <button
                key={opt}
                type="button"
                onClick={() => toggle(opt)}
                aria-pressed={on}
                className="w-full flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-colors"
                style={
                  on
                    ? { borderColor: "var(--brand-600)", backgroundColor: "var(--brand-info-bg)", color: "var(--brand-info-text)" }
                    : { borderColor: "var(--brand-border)", color: headingColor(bg) }
                }
              >
                <span
                  className={`w-4 h-4 shrink-0 border-2 ${block.multiple ? "rounded" : "rounded-full"}`}
                  style={{ borderColor: on ? "var(--brand-600)" : "var(--brand-border)", backgroundColor: on ? "var(--brand-600)" : "transparent" }}
                  aria-hidden
                />
                {opt}
              </button>
            );
          })}
          {block.multiple && (
            <p className="text-xs" style={{ color: submutedColor(bg) }}>
              Можно выбрать несколько
            </p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="w-full rounded-xl px-4 py-3 font-semibold text-sm disabled:opacity-60"
            style={primaryButtonStyle(bg)}
          >
            {sending ? "Отправляем…" : "Голосовать"}
          </button>
        </div>
      )}
    </div>
  );
}
