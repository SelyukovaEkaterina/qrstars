"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ClipboardPaste, ImagePlus, Plus, Trash2, X } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { resizeImageFile } from "@/lib/client-image";
import {
  PAGE_BLOCK_LIMITS,
  PAGE_BLOCK_META,
  PAGE_BLOCK_TYPES,
  emptyBlock,
  pageBlocksProblem,
  parsePageBlocks,
  parsePeopleText,
  parseScheduleText,
  scheduleDayHasContent,
  serializePageBlocks,
  type PageBlock,
  type PageBlockType,
  type PersonItem,
  type PhotoItem,
  type ScheduleDay,
  type ScheduleItem,
} from "@/lib/page-blocks";

export interface BlocksPageData {
  id?: string;
  menuItemLabel: string;
  title: string;
  content: string;
  type: "BLOCKS";
  icon?: string | null;
}

export interface BlocksPageFormOption {
  id: string;
  title: string;
}

interface BlocksPageEditorProps {
  initialData: { id?: string; menuItemLabel: string; title: string; content: string; icon?: string | null };
  /** Обычные формы проекта для блока «Форма». */
  forms?: BlocksPageFormOption[];
  onSave: (data: BlocksPageData) => Promise<void> | void;
  /** Каждое изменение — для живого превью. */
  onChange?: (data: BlocksPageData) => void;
  saving?: boolean;
}

const textareaClass =
  "w-full px-3 py-2 border border-gray-300 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500";
const smallInput =
  "w-full min-w-0 px-2.5 py-1.5 border border-gray-300 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500";

/** Короткая сводка в заголовке свёрнутого блока — чтобы не открывать каждый. */
function blockSummary(b: PageBlock): string {
  switch (b.type) {
    case "text":
      return b.text ? b.text.slice(0, 60) : "пусто";
    case "schedule": {
      const n = b.days.reduce((s, d) => s + d.items.length, 0);
      return n ? `${n} пункт${n % 10 === 1 && n % 100 !== 11 ? "" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "а" : "ов"}${b.days.length > 1 ? ` · ${b.days.length} дн.` : ""}` : b.days.some(scheduleDayHasContent) ? "только даты, без пунктов" : "пусто";
    }
    case "people":
    case "faq":
    case "buttons":
    case "photos":
      return b.items.length ? `${b.items.length} шт.` : "пусто";
    case "place":
      return b.address || "адрес не указан";
    case "poll":
      return b.question || "вопрос не задан";
    case "form":
      return b.formId ? "форма выбрана" : "форма не выбрана";
  }
}

export default function BlocksPageEditor({ initialData, forms = [], onSave, onChange, saving }: BlocksPageEditorProps) {
  const [name, setName] = useState(initialData.menuItemLabel || initialData.title || "");
  const [icon, setIcon] = useState(initialData.icon ?? "");
  const [blocks, setBlocks] = useState<PageBlock[]>(() => parsePageBlocks(initialData.content).blocks);
  const [openId, setOpenId] = useState<string | null>(() => blocks[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  const data = useMemo<BlocksPageData>(
    () => ({
      id: initialData.id,
      menuItemLabel: name.trim() || "Страница",
      title: name.trim() || "Страница",
      content: serializePageBlocks({ v: 1, blocks }),
      type: "BLOCKS",
      icon: icon || null,
    }),
    [initialData.id, name, icon, blocks],
  );

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    onChangeRef.current?.(data);
  }, [data]);

  const update = (id: string, patch: (b: PageBlock) => PageBlock) =>
    setBlocks((prev) => prev.map((b) => (b.id === id ? patch(b) : b)));

  const move = (idx: number, dir: -1 | 1) =>
    setBlocks((prev) => {
      const next = [...prev];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });

  const addBlock = (type: PageBlockType) => {
    const b = emptyBlock(type);
    setBlocks((prev) => [...prev, b]);
    setOpenId(b.id);
    setAdding(false);
  };

  const save = async () => {
    if (!name.trim()) {
      setError("Укажите название страницы");
      return;
    }
    const problem = pageBlocksProblem(parsePageBlocks(data.content));
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    await onSave(data);
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2 items-end">
        <div className="w-16 shrink-0">
          <Input label="Иконка" value={icon} maxLength={4} onChange={(e) => setIcon(e.target.value)} placeholder="🗓️" className="text-center" />
        </div>
        <div className="flex-1">
          <Input
            label="Название страницы"
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            placeholder="Например: Программа"
          />
        </div>
      </div>

      <div className="space-y-2">
        {blocks.map((b, idx) => {
          const open = openId === b.id;
          const meta = PAGE_BLOCK_META[b.type];
          return (
            <div key={b.id} className={`rounded-xl border ${open ? "border-indigo-300 ring-1 ring-indigo-100" : "border-gray-200"} bg-white`}>
              <div className="flex items-center gap-2 px-3 py-2">
                <button type="button" onClick={() => setOpenId(open ? null : b.id)} className="flex flex-1 min-w-0 items-center gap-2 text-left">
                  <span className="text-lg leading-none" aria-hidden>{meta.emoji}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-900 truncate">{b.title || meta.label}</span>
                    <span className="block text-xs text-gray-500 truncate">{blockSummary(b)}</span>
                  </span>
                  <ChevronDown className={`ml-auto w-4 h-4 shrink-0 text-gray-400 transition ${open ? "rotate-180" : ""}`} />
                </button>
                <IconBtn label="Выше" disabled={idx === 0} onClick={() => move(idx, -1)}><ArrowUp className="w-4 h-4" /></IconBtn>
                <IconBtn label="Ниже" disabled={idx === blocks.length - 1} onClick={() => move(idx, 1)}><ArrowDown className="w-4 h-4" /></IconBtn>
                <IconBtn
                  label="Удалить блок"
                  onClick={() => {
                    if (b.type === "poll" && b.formId && !window.confirm("Удалить голосование? Итоги перестанут показываться.")) return;
                    setBlocks((prev) => prev.filter((x) => x.id !== b.id));
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                </IconBtn>
              </div>
              {open && (
                <div className="border-t border-gray-100 px-3 py-3 space-y-3">
                  {b.type !== "poll" && b.type !== "form" && (
                    <Input
                      label="Заголовок блока (необязательно)"
                      value={b.title}
                      maxLength={PAGE_BLOCK_LIMITS.title}
                      onChange={(e) => update(b.id, (x) => ({ ...x, title: e.target.value }))}
                    />
                  )}
                  <BlockEditor block={b} forms={forms} onChange={(next) => update(b.id, () => next)} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {adding ? (
        <div className="rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-900">Какой блок добавить?</span>
            <IconBtn label="Закрыть" onClick={() => setAdding(false)}><X className="w-4 h-4" /></IconBtn>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PAGE_BLOCK_TYPES.filter((t) => t !== "form" || forms.length > 0).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => addBlock(t)}
                className="rounded-lg border border-gray-200 bg-white p-2.5 text-left hover:border-indigo-300 hover:bg-indigo-50"
              >
                <div className="text-lg leading-none mb-1" aria-hidden>{PAGE_BLOCK_META[t].emoji}</div>
                <div className="text-sm font-medium text-gray-900">{PAGE_BLOCK_META[t].label}</div>
                <div className="text-[11px] text-gray-500 leading-snug">{PAGE_BLOCK_META[t].hint}</div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        blocks.length < PAGE_BLOCK_LIMITS.blocks && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 py-2.5 text-sm font-medium text-gray-600 hover:border-indigo-300 hover:text-indigo-700"
          >
            <Plus className="w-4 h-4" /> Добавить блок
          </button>
        )
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button onClick={save} disabled={saving} className="w-full">
        {saving ? "Сохраняем…" : "Сохранить страницу"}
      </Button>
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-sm font-medium text-gray-700">{label}</span>
      {children}
    </label>
  );
}

function PasteList({ placeholder, onAdd }: { placeholder: string; onAdd: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800">
        <ClipboardPaste className="w-3.5 h-3.5" /> Вставить списком
      </button>
    );
  }
  return (
    <div className="rounded-lg bg-gray-50 p-2.5 space-y-2">
      <textarea className={textareaClass} rows={4} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} />
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => {
            onAdd(text);
            setText("");
            setOpen(false);
          }}
          disabled={!text.trim()}
        >
          Добавить
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
          Отмена
        </Button>
      </div>
    </div>
  );
}

function RowShell({ onRemove, children }: { onRemove: () => void; children: ReactNode }) {
  return (
    <div className="flex gap-2 items-start rounded-lg border border-gray-100 bg-gray-50/60 p-2">
      <div className="flex-1 min-w-0 space-y-1.5">{children}</div>
      <IconBtn label="Удалить" onClick={onRemove}><X className="w-4 h-4" /></IconBtn>
    </div>
  );
}

function BlockEditor({
  block: b,
  forms,
  onChange,
}: {
  block: PageBlock;
  forms: BlocksPageFormOption[];
  onChange: (b: PageBlock) => void;
}) {
  switch (b.type) {
    case "text":
      return (
        <textarea
          className={textareaClass}
          rows={5}
          maxLength={PAGE_BLOCK_LIMITS.text}
          value={b.text}
          placeholder="Текст. Пустая строка — новый абзац."
          onChange={(e) => onChange({ ...b, text: e.target.value })}
        />
      );
    case "schedule":
      return <ScheduleEditor block={b} onChange={onChange} />;
    case "people":
      return <PeopleEditor block={b} onChange={onChange} />;
    case "photos":
      return <PhotosEditor block={b} onChange={onChange} />;
    case "faq":
      return (
        <div className="space-y-2">
          {b.items.map((f, i) => (
            <RowShell key={i} onRemove={() => onChange({ ...b, items: b.items.filter((_, j) => j !== i) })}>
              <input className={smallInput} value={f.q} placeholder="Вопрос" onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) })} />
              <textarea className={textareaClass} rows={2} value={f.a} placeholder="Ответ" onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) })} />
            </RowShell>
          ))}
          {b.items.length < PAGE_BLOCK_LIMITS.faq && (
            <Button size="sm" variant="outline" onClick={() => onChange({ ...b, items: [...b.items, { q: "", a: "" }] })}>
              <Plus className="w-4 h-4 mr-1" /> Вопрос
            </Button>
          )}
        </div>
      );
    case "buttons":
      return (
        <div className="space-y-2">
          {b.items.map((btn, i) => (
            <RowShell key={i} onRemove={() => onChange({ ...b, items: b.items.filter((_, j) => j !== i) })}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <input className={smallInput} value={btn.label} placeholder="Текст кнопки: Купить билет" onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                <input className={smallInput} value={btn.url} inputMode="url" placeholder="https://…" onChange={(e) => onChange({ ...b, items: b.items.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
              </div>
            </RowShell>
          ))}
          {b.items.length < PAGE_BLOCK_LIMITS.buttons && (
            <Button size="sm" variant="outline" onClick={() => onChange({ ...b, items: [...b.items, { label: "", url: "" }] })}>
              <Plus className="w-4 h-4 mr-1" /> Кнопка
            </Button>
          )}
        </div>
      );
    case "place":
      return (
        <div className="space-y-2">
          <Input label="Адрес" value={b.address} onChange={(e) => onChange({ ...b, address: e.target.value })} placeholder="Казань, ул. Баумана, 1, 3 этаж" />
          <Input label="Ссылка на карты (необязательно)" inputMode="url" value={b.mapUrl} onChange={(e) => onChange({ ...b, mapUrl: e.target.value })} placeholder="Без ссылки откроем поиск адреса в Яндекс Картах" />
          <Field label="Как пройти (необязательно)">
            <textarea className={textareaClass} rows={2} value={b.note} onChange={(e) => onChange({ ...b, note: e.target.value })} placeholder="Вход со двора, домофон 12" />
          </Field>
        </div>
      );
    case "poll":
      return <PollEditor block={b} onChange={onChange} />;
    case "form":
      return (
        <Field label="Какую форму показать">
          <select className={smallInput} value={b.formId} onChange={(e) => onChange({ ...b, formId: e.target.value })}>
            <option value="">— выберите форму —</option>
            {forms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.title}
              </option>
            ))}
          </select>
          <span className="block text-xs text-gray-500">Вопросы формы меняются в разделе «Формы».</span>
        </Field>
      );
  }
}

type ScheduleBlock = Extract<PageBlock, { type: "schedule" }>;

function ScheduleEditor({ block: b, onChange }: { block: ScheduleBlock; onChange: (b: PageBlock) => void }) {
  const [dayIdx, setDayIdx] = useState(0);
  const day = b.days[Math.min(dayIdx, b.days.length - 1)];
  const di = b.days.indexOf(day);
  const setDay = (patch: Partial<ScheduleDay>) => onChange({ ...b, days: b.days.map((d, j) => (j === di ? { ...d, ...patch } : d)) });
  const setItem = (i: number, patch: Partial<ScheduleItem>) => setDay({ items: day.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const blankItem: ScheduleItem = { start: "", end: "", title: "", speaker: "", note: "" };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {b.days.map((d, j) => (
          <button
            key={j}
            type="button"
            onClick={() => setDayIdx(j)}
            className={`rounded-full px-3 py-1 text-xs font-medium border ${j === di ? "bg-indigo-600 text-white border-indigo-600" : "border-gray-300 text-gray-700"}`}
          >
            {d.label || (b.days.length > 1 ? `День ${j + 1}` : "Один день")}
          </button>
        ))}
        {b.days.length < PAGE_BLOCK_LIMITS.days && (
          <button
            type="button"
            onClick={() => {
              onChange({ ...b, days: [...b.days, { label: `День ${b.days.length + 1}`, date: "", items: [] }] });
              setDayIdx(b.days.length);
            }}
            className="rounded-full px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
          >
            + день или зал
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-1.5 items-end">
        {b.days.length > 1 && (
          <input className={smallInput} value={day.label} placeholder="Название: День 1, Зал А" onChange={(e) => setDay({ label: e.target.value })} />
        )}
        <label className="text-xs text-gray-500 flex items-center gap-1.5">
          Дата
          <input type="date" className={smallInput} value={day.date} onChange={(e) => setDay({ date: e.target.value })} />
        </label>
        {b.days.length > 1 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              onChange({ ...b, days: b.days.filter((_, j) => j !== di) });
              setDayIdx(0);
            }}
          >
            Удалить день
          </Button>
        )}
      </div>
      <p className="text-[11px] text-gray-500 -mt-1">С датой в этот день гости увидят, какой пункт идёт сейчас.</p>

      {day.items.length === 0 && (
        <p className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 text-xs text-amber-900">
          {scheduleDayHasContent(day)
            ? "Пунктов пока нет: гости увидят только название и дату. Чтобы показать время и что будет, нажмите «Пункт»."
            : "Гости не увидят этот день, пока вы не добавите дату или хотя бы один пункт."}
        </p>
      )}

      <div className="space-y-1.5">
        {day.items.map((it, i) => (
          <RowShell key={i} onRemove={() => setDay({ items: day.items.filter((_, j) => j !== i) })}>
            <div className="grid grid-cols-[4.5rem_4.5rem_1fr] gap-1.5">
              <input className={smallInput} value={it.start} placeholder="10:00" inputMode="numeric" onChange={(e) => setItem(i, { start: e.target.value })} />
              <input className={smallInput} value={it.end} placeholder="до" inputMode="numeric" onChange={(e) => setItem(i, { end: e.target.value })} />
              <input className={smallInput} value={it.title} placeholder="Что происходит" onChange={(e) => setItem(i, { title: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input className={smallInput} value={it.speaker} placeholder="Кто ведёт (необязательно)" onChange={(e) => setItem(i, { speaker: e.target.value })} />
              <input className={smallInput} value={it.note} placeholder="Пара слов (необязательно)" onChange={(e) => setItem(i, { note: e.target.value })} />
            </div>
          </RowShell>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {day.items.length < PAGE_BLOCK_LIMITS.scheduleItems && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              // Следующий пункт — с окончания или через час после предыдущего.
              const last = day.items[day.items.length - 1];
              let start = "";
              if (last?.end) start = last.end;
              else if (last?.start) {
                const h = (Number(last.start.slice(0, 2)) + 1) % 24;
                start = `${String(h).padStart(2, "0")}:${last.start.slice(3, 5) || "00"}`;
              }
              setDay({ items: [...day.items, { ...blankItem, start }] });
            }}
          >
            <Plus className="w-4 h-4 mr-1" /> Пункт
          </Button>
        )}
        <PasteList
          placeholder={"10:00 — Регистрация\n10:30 — Открытие\n11:00 — Доклад про отзывы — Анна Смирнова"}
          onAdd={(text) => setDay({ items: [...day.items, ...parseScheduleText(text)].slice(0, PAGE_BLOCK_LIMITS.scheduleItems) })}
        />
      </div>
    </div>
  );
}

type PeopleBlock = Extract<PageBlock, { type: "people" }>;

/** Ужимает фото в браузере и загружает в хранилище, возвращает адрес. */
async function uploadPagePhoto(file: File, maxPx: number): Promise<string> {
  const fd = new FormData();
  fd.append("file", await resizeImageFile(file, maxPx));
  fd.append("title", "Фото для страницы");
  const res = await fetch("/api/file-assets/upload", { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Не удалось загрузить фото");
  return data.fileAsset.fileUrl;
}

function PeopleEditor({ block: b, onChange }: { block: PeopleBlock; onChange: (b: PageBlock) => void }) {
  const [uploading, setUploading] = useState<number | null>(null);
  const [error, setError] = useState("");
  // Пока фото грузится, владелец печатает дальше: берём свежий блок, а не тот, что был при выборе файла.
  const latest = useRef(b);
  latest.current = b;
  const setItem = (i: number, patch: Partial<PersonItem>) => onChange({ ...latest.current, items: latest.current.items.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const blank: PersonItem = { name: "", role: "", about: "", photoUrl: "", link: "" };

  const upload = async (i: number, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Выберите фото (JPG, PNG, HEIC)");
      return;
    }
    setError("");
    setUploading(i);
    try {
      setItem(i, { photoUrl: await uploadPagePhoto(file, 512) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить фото");
    } finally {
      setUploading(null);
    }
  };

  return (
    <div className="space-y-2">
      {b.items.map((p, i) => (
        <RowShell key={i} onRemove={() => onChange({ ...b, items: b.items.filter((_, j) => j !== i) })}>
          <div className="flex gap-2">
            <label className="w-12 h-12 shrink-0 rounded-full bg-gray-100 border border-gray-200 overflow-hidden flex items-center justify-center cursor-pointer text-gray-400 hover:text-indigo-600" title="Фото">
              {p.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photoUrl} alt="" className="w-full h-full object-cover" />
              ) : uploading === i ? (
                <span className="text-[10px]">…</span>
              ) : (
                <ImagePlus className="w-4 h-4" />
              )}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { void upload(i, e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input className={smallInput} value={p.name} placeholder="Имя" onChange={(e) => setItem(i, { name: e.target.value })} />
              <input className={smallInput} value={p.role} placeholder="Роль или тема" onChange={(e) => setItem(i, { role: e.target.value })} />
            </div>
          </div>
          <textarea className={textareaClass} rows={2} value={p.about} placeholder="Пара слов о человеке (необязательно)" onChange={(e) => setItem(i, { about: e.target.value })} />
          <input className={smallInput} value={p.link} inputMode="url" placeholder="Ссылка: Telegram, сайт (необязательно)" onChange={(e) => setItem(i, { link: e.target.value })} />
          {p.photoUrl && (
            <button type="button" className="text-xs text-gray-500 hover:text-red-600" onClick={() => setItem(i, { photoUrl: "" })}>
              Убрать фото
            </button>
          )}
        </RowShell>
      ))}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {b.items.length < PAGE_BLOCK_LIMITS.people && (
          <Button size="sm" variant="outline" onClick={() => onChange({ ...b, items: [...b.items, blank] })}>
            <Plus className="w-4 h-4 mr-1" /> Человек
          </Button>
        )}
        <PasteList
          placeholder={"Анна Смирнова — маркетолог\nИгорь Петров — шеф-повар"}
          onAdd={(text) => onChange({ ...b, items: [...b.items, ...parsePeopleText(text)].slice(0, PAGE_BLOCK_LIMITS.people) })}
        />
      </div>
    </div>
  );
}

type PhotosBlock = Extract<PageBlock, { type: "photos" }>;

function PhotosEditor({ block: b, onChange }: { block: PhotosBlock; onChange: (b: PageBlock) => void }) {
  const [left, setLeft] = useState(0);
  const [error, setError] = useState("");
  const latest = useRef(b);
  latest.current = b;
  const setItems = (fn: (items: PhotoItem[]) => PhotoItem[]) => {
    const next = { ...latest.current, items: fn(latest.current.items) };
    latest.current = next;
    onChange(next);
  };
  const room = PAGE_BLOCK_LIMITS.photos - b.items.length;

  const upload = async (files: File[]) => {
    if (!files.length) return;
    const batch = files.slice(0, room);
    const failed: string[] = [];
    setError("");
    setLeft(batch.length);
    for (const file of batch) {
      try {
        const url = await uploadPagePhoto(file, 1600);
        setItems((items) => [...items, { url, caption: "" }]);
      } catch (e) {
        failed.push(`${file.name}: ${e instanceof Error ? e.message : "не удалось загрузить"}`);
      }
      setLeft((n) => n - 1);
    }
    if (files.length > batch.length) failed.push(`В блоке не больше ${PAGE_BLOCK_LIMITS.photos} фото, лишние не добавлены`);
    setLeft(0);
    setError(failed.join(". "));
  };

  return (
    <div className="space-y-2">
      {b.items.map((p, i) => (
        <RowShell key={`${p.url}-${i}`} onRemove={() => setItems((items) => items.filter((_, j) => j !== i))}>
          <div className="flex gap-2 items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="" className="w-16 h-16 shrink-0 rounded-lg object-cover" />
            <input
              className={smallInput}
              value={p.caption}
              maxLength={PAGE_BLOCK_LIMITS.short}
              placeholder="Подпись (необязательно)"
              onChange={(e) => setItems((items) => items.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))}
            />
            <IconBtn label="Выше" disabled={i === 0} onClick={() => setItems((items) => items.map((x, j) => (j === i - 1 ? items[i] : j === i ? items[i - 1] : x)))}>
              <ArrowUp className="w-4 h-4" />
            </IconBtn>
          </div>
        </RowShell>
      ))}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {room > 0 && (
        <label className={`flex items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 py-3 text-sm font-medium text-gray-600 ${left ? "opacity-60" : "cursor-pointer hover:border-indigo-300 hover:text-indigo-700"}`}>
          <ImagePlus className="w-4 h-4" />
          {left ? `Загружаем… осталось ${left}` : "Загрузить фото"}
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            disabled={left > 0}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void upload(files);
            }}
          />
        </label>
      )}
      <p className="text-[11px] text-gray-500">Одно фото показываем целиком, несколько — сеткой с просмотром на весь экран.</p>
    </div>
  );
}

type PollBlock = Extract<PageBlock, { type: "poll" }>;

function PollEditor({ block: b, onChange }: { block: PollBlock; onChange: (b: PageBlock) => void }) {
  const [results, setResults] = useState<{ options: { label: string; votes: number }[]; total: number } | null>(null);

  useEffect(() => {
    if (!b.formId) return;
    let alive = true;
    fetch(`/api/page-polls/${b.formId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setResults(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [b.formId]);

  return (
    <div className="space-y-2.5">
      <Input label="Вопрос" value={b.question} maxLength={PAGE_BLOCK_LIMITS.short} onChange={(e) => onChange({ ...b, question: e.target.value })} placeholder="Какую тему разберём на следующей встрече?" />
      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-gray-700">Варианты</span>
        {b.options.map((o, i) => (
          <div key={i} className="flex gap-1.5">
            <input className={smallInput} value={o} placeholder={`Вариант ${i + 1}`} maxLength={100} onChange={(e) => onChange({ ...b, options: b.options.map((x, j) => (j === i ? e.target.value : x)) })} />
            <IconBtn label="Удалить вариант" disabled={b.options.length <= 2} onClick={() => onChange({ ...b, options: b.options.filter((_, j) => j !== i) })}>
              <X className="w-4 h-4" />
            </IconBtn>
          </div>
        ))}
        {b.options.length < PAGE_BLOCK_LIMITS.pollOptions && (
          <button type="button" onClick={() => onChange({ ...b, options: [...b.options, ""] })} className="text-xs font-medium text-indigo-600 hover:text-indigo-800">
            + вариант
          </button>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" className="accent-indigo-600" checked={b.multiple} onChange={(e) => onChange({ ...b, multiple: e.target.checked })} />
        Можно выбрать несколько
      </label>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input type="checkbox" className="accent-indigo-600" checked={b.showResults} onChange={(e) => onChange({ ...b, showResults: e.target.checked })} />
        Показывать итоги гостю после голоса
      </label>
      {results ? (
        <div className="rounded-lg bg-gray-50 p-2.5 text-sm">
          <div className="font-medium text-gray-900 mb-1">Итоги: {results.total} голос(ов)</div>
          {results.total > 0 && (
            <p className="text-[11px] text-gray-500 mb-1">Голоса привязаны к тексту варианта: переименуете вариант — его голоса перестанут считаться.</p>
          )}
          {results.options.map((o) => (
            <div key={o.label} className="flex justify-between gap-3 text-gray-700">
              <span className="truncate">{o.label}</span>
              <span className="tabular-nums">{o.votes}</span>
            </div>
          ))}
        </div>
      ) : (
        !b.formId && <p className="text-xs text-gray-500">Голосование заработает после сохранения страницы.</p>
      )}
    </div>
  );
}
