/**
 * «Страница из блоков» микросайта: `CustomPage.type = "BLOCKS"`, блоки — JSON в `CustomPage.content`.
 *
 * Без миграции БД: тот же раздел микросайта, что HTML-страница, тот же порядок, QR на раздел и кэш.
 * Всё, что приходит от клиента, проходит `parsePageBlocks`: обрезка длин, только http(s)-ссылки,
 * у голосования — id формы, которую создал сервер. Гостю блоки рендерит `BlocksPageView`
 * (React, без `dangerouslySetInnerHTML`), поэтому HTML в тексте не исполнится.
 *
 * Модуль без Prisma — общий для API, редактора и страницы гостя.
 */
import { toSafeHttpUrl } from "./platform-url-input";

export const BLOCKS_PAGE_TYPE = "BLOCKS" as const;

/** Типы блоков хранятся в БД — не переименовывать, новые — в конец. */
export const PAGE_BLOCK_TYPES = ["text", "schedule", "people", "faq", "buttons", "place", "poll", "form", "photos"] as const;
export type PageBlockType = (typeof PAGE_BLOCK_TYPES)[number];

export const PAGE_BLOCK_LIMITS = {
  blocks: 30,
  title: 120,
  text: 5000,
  days: 7,
  scheduleItems: 60,
  people: 40,
  faq: 40,
  buttons: 10,
  pollOptions: 12,
  photos: 12,
  short: 200,
  long: 1000,
} as const;

export interface ScheduleItem {
  /** «10:00» или пусто. */
  start: string;
  end: string;
  title: string;
  speaker: string;
  note: string;
}

export interface ScheduleDay {
  /** «День 1», «Зал А» — пусто, если день один. */
  label: string;
  /** YYYY-MM-DD: по нему гостю подсвечивается «Сейчас идёт». */
  date: string;
  items: ScheduleItem[];
}

export interface PersonItem {
  name: string;
  role: string;
  about: string;
  photoUrl: string;
  link: string;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface ButtonItem {
  label: string;
  url: string;
}

export interface PhotoItem {
  url: string;
  caption: string;
}

interface BlockBase {
  id: string;
  title: string;
}

export type PageBlock =
  | (BlockBase & { type: "text"; text: string })
  | (BlockBase & { type: "schedule"; days: ScheduleDay[] })
  | (BlockBase & { type: "people"; items: PersonItem[] })
  | (BlockBase & { type: "faq"; items: FaqItem[] })
  | (BlockBase & { type: "buttons"; items: ButtonItem[] })
  | (BlockBase & { type: "place"; address: string; mapUrl: string; note: string })
  | (BlockBase & {
      type: "poll";
      question: string;
      options: string[];
      multiple: boolean;
      /** Показывать гостю итоги после голоса. */
      showResults: boolean;
      /** Форма-хранилище голосов (создаёт сервер). Пусто — ещё не сохранено. */
      formId: string;
    })
  | (BlockBase & { type: "form"; formId: string })
  | (BlockBase & { type: "photos"; items: PhotoItem[] });

export interface PageBlocksDoc {
  v: 1;
  blocks: PageBlock[];
}

export const PAGE_BLOCK_META: Record<PageBlockType, { label: string; emoji: string; hint: string }> = {
  text: { label: "Текст", emoji: "📝", hint: "Абзацы текста" },
  schedule: { label: "Расписание", emoji: "🗓️", hint: "Программа по времени, дни и залы" },
  people: { label: "Люди", emoji: "🎤", hint: "Спикеры, мастера, команда" },
  faq: { label: "Вопросы и ответы", emoji: "❓", hint: "Раскрывающиеся ответы" },
  buttons: { label: "Кнопки", emoji: "🔗", hint: "Ссылки: билеты, чат, соцсети" },
  place: { label: "Место", emoji: "📍", hint: "Адрес и кнопка «Открыть в картах»" },
  poll: { label: "Голосование", emoji: "🗳️", hint: "Вопрос и варианты, итоги гостям" },
  form: { label: "Форма", emoji: "📋", hint: "Анкета или регистрация проекта" },
  photos: { label: "Фото", emoji: "🖼️", hint: "Афиша, интерьер, фото с встреч" },
};

// ── Разбор и нормализация ───────────────────────────────────────────────────

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "";

const oneLine = (v: unknown, max: number) => str(v, max).replace(/\s*\n\s*/g, " ");

const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function normalizeTime(v: unknown): string {
  const m = (typeof v === "string" ? v.trim() : "").match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

function normalizeDate(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  return Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? "" : s;
}

/** Фото — только наши загрузки (`/storage/…`) или http(s). */
function safeImageUrl(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (/^\/storage\/[\w./%-]+$/.test(s) && !s.includes("..")) return s;
  return toSafeHttpUrl(s) ?? "";
}

const safeUrl = (v: unknown) => toSafeHttpUrl(v) ?? "";

const ID_RE = /^[A-Za-z0-9_-]{4,40}$/;

export function newBlockId(): string {
  return `b${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function normalizeBlock(raw: unknown): PageBlock | null {
  const o = obj(raw);
  const type = o.type as PageBlockType;
  if (!(PAGE_BLOCK_TYPES as readonly string[]).includes(type)) return null;
  const id = typeof o.id === "string" && ID_RE.test(o.id) ? o.id : newBlockId();
  const title = oneLine(o.title, PAGE_BLOCK_LIMITS.title);
  const L = PAGE_BLOCK_LIMITS;
  switch (type) {
    case "text": {
      const text = str(o.text, L.text);
      return { id, type, title, text };
    }
    case "schedule": {
      const days = arr(o.days, L.days).map((d) => {
        const day = obj(d);
        return {
          label: oneLine(day.label, 60),
          date: normalizeDate(day.date),
          items: arr(day.items, L.scheduleItems)
            .map((it) => {
              const i = obj(it);
              return {
                start: normalizeTime(i.start),
                end: normalizeTime(i.end),
                title: oneLine(i.title, L.short),
                speaker: oneLine(i.speaker, L.short),
                note: str(i.note, L.long),
              };
            })
            .filter((i) => i.title || i.speaker || i.note),
        };
      });
      return { id, type, title, days: days.length ? days : [{ label: "", date: "", items: [] }] };
    }
    case "people": {
      const items = arr(o.items, L.people)
        .map((it) => {
          const i = obj(it);
          return {
            name: oneLine(i.name, 100),
            role: oneLine(i.role, L.short),
            about: str(i.about, L.long),
            photoUrl: safeImageUrl(i.photoUrl),
            link: safeUrl(i.link),
          };
        })
        .filter((i) => i.name);
      return { id, type, title, items };
    }
    case "faq": {
      const items = arr(o.items, L.faq)
        .map((it) => {
          const i = obj(it);
          return { q: oneLine(i.q, L.short), a: str(i.a, L.long) };
        })
        .filter((i) => i.q);
      return { id, type, title, items };
    }
    case "buttons": {
      const items = arr(o.items, L.buttons)
        .map((it) => {
          const i = obj(it);
          return { label: oneLine(i.label, 60), url: safeUrl(i.url) };
        })
        .filter((i) => i.label && i.url);
      return { id, type, title, items };
    }
    case "place":
      return {
        id,
        type,
        title,
        address: oneLine(o.address, L.short),
        mapUrl: safeUrl(o.mapUrl),
        note: str(o.note, L.long),
      };
    case "poll": {
      const seen = new Set<string>();
      const options = arr(o.options, L.pollOptions)
        .map((v) => oneLine(v, 100))
        .filter((v) => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
      return {
        id,
        type,
        title,
        question: oneLine(o.question, L.short),
        options,
        multiple: o.multiple === true,
        showResults: o.showResults !== false,
        formId: typeof o.formId === "string" && ID_RE.test(o.formId) ? o.formId : "",
      };
    }
    case "form":
      return { id, type, title, formId: typeof o.formId === "string" && ID_RE.test(o.formId) ? o.formId : "" };
    case "photos": {
      const items = arr(o.items, L.photos)
        .map((it) => {
          const i = obj(it);
          return { url: safeImageUrl(i.url), caption: oneLine(i.caption, L.short) };
        })
        .filter((i) => i.url);
      return { id, type, title, items };
    }
  }
}

/** Документ страницы из JSON-строки или объекта. Мусор → пустая страница. */
export function parsePageBlocks(raw: unknown): PageBlocksDoc {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
  }
  const blocks = arr(obj(value).blocks, PAGE_BLOCK_LIMITS.blocks)
    .map(normalizeBlock)
    .filter((b): b is PageBlock => b !== null);
  return { v: 1, blocks };
}

export function serializePageBlocks(doc: PageBlocksDoc): string {
  return JSON.stringify({ v: 1, blocks: doc.blocks });
}

/**
 * Показывать ли день гостю. Владельцы пишут событие прямо в название дня («Клуб в 16:00») и ставят
 * дату, не добавляя пунктов: такой день тоже показываем. Не считаем только пустую заготовку «День 2».
 */
export function scheduleDayHasContent(d: ScheduleDay): boolean {
  return d.items.length > 0 || !!d.date || (!!d.label && !/^День \d+$/.test(d.label));
}

const MONTHS_RU = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS_RU = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];

/** «2027-01-03» → «3 января, воскресенье» (без часового пояса: одинаково на сервере и в браузере). */
export function formatScheduleDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (!date || Number.isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MONTHS_RU[d.getUTCMonth()]}, ${WEEKDAYS_RU[d.getUTCDay()]}`;
}

/** Есть ли что показать гостю (пустые блоки не рисуются). */
export function blockHasContent(b: PageBlock): boolean {
  switch (b.type) {
    case "text":
      return !!b.text;
    case "schedule":
      return b.days.some(scheduleDayHasContent);
    case "people":
    case "faq":
    case "buttons":
    case "photos":
      return b.items.length > 0;
    case "place":
      return !!(b.address || b.mapUrl);
    case "poll":
      return !!b.question && b.options.length >= 2 && !!b.formId;
    case "form":
      return !!b.formId;
  }
}

export function pageBlocksHaveContent(content: string | null | undefined): boolean {
  return parsePageBlocks(content ?? "").blocks.some(blockHasContent);
}

/** Ошибка, которую стоит показать владельцу до сохранения. */
export function pageBlocksProblem(doc: PageBlocksDoc): string | null {
  for (const b of doc.blocks) {
    if (b.type === "poll" && (!b.question || b.options.length < 2)) {
      return "В голосовании нужны вопрос и хотя бы два варианта";
    }
  }
  return null;
}

// ── Вставка расписания списком ─────────────────────────────────────────────

/** «10:00 — Открытие», «10.00-11.30 Доклад — Анна Смирнова», «Обед» → пункты расписания. */
const SCHEDULE_LINE = /^(\d{1,2}[:.]\d{2})(?:\s*[–—-]\s*(\d{1,2}[:.]\d{2}))?\s*(?:[–—:-]\s*)?(.+)$/;

export function parseScheduleText(text: string): ScheduleItem[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim().replace(/^[-•*·]\s+/, ""))
    .filter(Boolean)
    .slice(0, PAGE_BLOCK_LIMITS.scheduleItems)
    .map((line) => {
      const m = line.match(SCHEDULE_LINE);
      const rest = (m ? m[3] : line).trim();
      // «Доклад: отзывы — Анна Смирнова» — после последнего тире с пробелами идёт спикер.
      const sp = rest.match(/^(.+)\s+[—–]\s+([^—–]{2,80})$/);
      return {
        start: m ? normalizeTime(m[1]) : "",
        end: m && m[2] ? normalizeTime(m[2]) : "",
        title: oneLine(sp ? sp[1] : rest, PAGE_BLOCK_LIMITS.short),
        speaker: sp ? oneLine(sp[2], PAGE_BLOCK_LIMITS.short) : "",
        note: "",
      };
    });
}

/** «Имя — о ком» по строке → люди. */
export function parsePeopleText(text: string): PersonItem[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim().replace(/^[-•*·]\s+/, ""))
    .filter(Boolean)
    .slice(0, PAGE_BLOCK_LIMITS.people)
    .map((line) => {
      const m = line.match(/^(.+?)\s+[—–-]\s+(.+)$/);
      return {
        name: oneLine(m ? m[1] : line, 100),
        role: m ? oneLine(m[2], PAGE_BLOCK_LIMITS.short) : "",
        about: "",
        photoUrl: "",
        link: "",
      };
    });
}

/** Пункт, который идёт сейчас (только в день `date`, по местному времени устройства). */
export function currentScheduleIndex(day: ScheduleDay, now: Date): number {
  if (!day.date) return -1;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (today !== day.date) return -1;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const toMin = (t: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN);
  let found = -1;
  day.items.forEach((it, i) => {
    const start = toMin(it.start);
    if (Number.isNaN(start) || start > minutes) return;
    const next = day.items.slice(i + 1).find((n) => n.start);
    const end = it.end ? toMin(it.end) : next ? toMin(next.start) : start + 60;
    if (minutes < end) found = i;
  });
  return found;
}

// ── Пустые блоки и шаблоны страниц ──────────────────────────────────────────

export function emptyBlock(type: PageBlockType): PageBlock {
  const id = newBlockId();
  switch (type) {
    case "text":
      return { id, type, title: "", text: "" };
    case "schedule":
      return { id, type, title: "Программа", days: [{ label: "", date: "", items: [] }] };
    case "people":
      return { id, type, title: "Спикеры", items: [] };
    case "faq":
      return { id, type, title: "Вопросы и ответы", items: [] };
    case "buttons":
      return { id, type, title: "", items: [] };
    case "place":
      return { id, type, title: "Как добраться", address: "", mapUrl: "", note: "" };
    case "poll":
      return { id, type, title: "", question: "", options: ["", ""], multiple: false, showResults: true, formId: "" };
    case "form":
      return { id, type, title: "", formId: "" };
    case "photos":
      return { id, type, title: "", items: [] };
  }
}

export interface PageTemplate {
  /** Хранится в событиях — не переименовывать, новые — в конец. */
  id: "program" | "speakers" | "poll" | "faq" | "blank";
  name: string;
  emoji: string;
  description: string;
  menuItemLabel: string;
  icon: string;
  blocks: PageBlockType[];
}

export const PAGE_TEMPLATES: PageTemplate[] = [
  { id: "program", name: "Программа", emoji: "🗓️", description: "Расписание по времени, место", menuItemLabel: "Программа", icon: "🗓️", blocks: ["schedule", "place"] },
  { id: "speakers", name: "Спикеры и команда", emoji: "🎤", description: "Фото, роль, пара слов", menuItemLabel: "Спикеры", icon: "🎤", blocks: ["people"] },
  { id: "poll", name: "Голосование", emoji: "🗳️", description: "Вопрос, варианты, итоги", menuItemLabel: "Голосование", icon: "🗳️", blocks: ["poll"] },
  { id: "faq", name: "Вопросы и ответы", emoji: "❓", description: "Частые вопросы гостей", menuItemLabel: "Вопросы и ответы", icon: "❓", blocks: ["faq"] },
  { id: "blank", name: "Пустая страница", emoji: "🧩", description: "Соберите из любых блоков", menuItemLabel: "Новая страница", icon: "🧩", blocks: ["text"] },
];

export function pageTemplateDoc(id: PageTemplate["id"]): PageBlocksDoc {
  const t = PAGE_TEMPLATES.find((p) => p.id === id) ?? PAGE_TEMPLATES[PAGE_TEMPLATES.length - 1];
  return { v: 1, blocks: t.blocks.map(emptyBlock) };
}
