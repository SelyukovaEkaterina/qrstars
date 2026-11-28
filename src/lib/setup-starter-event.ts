/**
 * Стартовый микросайт мероприятия из мастера (`intent=event`).
 *
 * Принцип как у стартового меню, только строже: гость видит **только то, что ввёл владелец**.
 * Программа и люди — страницы из блоков (`page-blocks.ts`): расписание с «Сейчас идёт», карточки людей.
 * Выдуманных программ и спикеров нет — пустое поле значит «раздел не создаём».
 * (QR-меню печатали с демо-блюдами — с программой конференции так нельзя.)
 *
 * Чистые функции без Prisma: сборку в БД делает `POST /api/setup/quick-start`.
 */
import type { SiteTemplateId } from "./site-templates";
import { newBlockId, parsePeopleText, parseScheduleText, serializePageBlocks } from "./page-blocks";

/** id хранится в событиях мастера — не переименовывать, новые — в конец. */
export const EVENT_TEMPLATE_IDS = ["conference", "party"] as const;
export type EventTemplateId = (typeof EVENT_TEMPLATE_IDS)[number];

export interface EventTemplate {
  id: EventTemplateId;
  name: string;
  description: string;
  emoji: string;
  aboutLabel: string;
  aboutIcon: string;
  programLabel: string;
  peopleLabel: string;
  peopleIcon: string;
  /** Подсказки полей мастера. */
  programPlaceholder: string;
  peoplePlaceholder: string;
  siteTemplate: SiteTemplateId;
  brandColor: string;
  pageAppearance: "light" | "dark";
  /** Демо на `/q/…` — как увидит гость. */
  demoCode: string;
}

export const EVENT_TEMPLATES: EventTemplate[] = [
  {
    id: "conference",
    name: "Конференция, лекция, мастер-класс",
    description: "Программа по времени, спикеры, регистрация",
    emoji: "🎤",
    aboutLabel: "О мероприятии",
    aboutIcon: "ℹ️",
    programLabel: "Программа",
    peopleLabel: "Спикеры",
    peopleIcon: "🎤",
    programPlaceholder: "10:00 — Регистрация и кофе\n10:30 — Открытие\n11:00 — Доклад: как привлечь гостей",
    peoplePlaceholder: "Анна Смирнова — маркетолог, «Как вести соцсети кафе»\nИгорь Петров — шеф-повар",
    siteTemplate: "classic",
    brandColor: "#4f46e5",
    pageAppearance: "light",
    demoCode: "demo-event",
  },
  {
    id: "party",
    name: "Вечеринка, концерт, праздник",
    description: "Лайнап, тайминг вечера, регистрация гостей",
    emoji: "🎉",
    aboutLabel: "О вечеринке",
    aboutIcon: "🎉",
    programLabel: "Тайминг",
    peopleLabel: "Артисты",
    peopleIcon: "🎶",
    programPlaceholder: "19:00 — Сбор гостей, welcome-drink\n20:00 — Live-сет\n22:00 — DJ",
    peoplePlaceholder: "DJ Nova — house\nГруппа «Северный ветер» — живой звук",
    siteTemplate: "bold",
    brandColor: "#db2777",
    pageAppearance: "dark",
    demoCode: "demo-party",
  },
];

export function isEventTemplateId(value: unknown): value is EventTemplateId {
  return typeof value === "string" && (EVENT_TEMPLATE_IDS as readonly string[]).includes(value);
}

export function getEventTemplate(id: unknown): EventTemplate {
  return EVENT_TEMPLATES.find((t) => t.id === id) ?? EVENT_TEMPLATES[0];
}

export const EVENT_LIMITS = {
  date: 80,
  place: 200,
  about: 2000,
  program: 3000,
  people: 3000,
  lines: 40,
} as const;

export interface EventStarterInput {
  template: EventTemplateId;
  /** Свободный текст: «15 марта, 19:00» — дата нужна гостю как есть, без парсинга. */
  date: string;
  place: string;
  about: string;
  program: string;
  people: string;
}

export type EventInputResult = { ok: true; value: EventStarterInput } | { ok: false; error: string };

const str = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "");

export function parseEventStarterInput(body: Record<string, unknown>): EventInputResult {
  const template = isEventTemplateId(body.eventTemplate) ? body.eventTemplate : "conference";
  const date = str(body.eventDate).replace(/\s+/g, " ");
  const place = str(body.eventPlace).replace(/\s+/g, " ");
  const about = str(body.eventAbout);
  const program = str(body.eventProgram);
  const people = str(body.eventPeople);
  if (!date) return { ok: false, error: "Укажите дату и время мероприятия" };
  if (date.length > EVENT_LIMITS.date) return { ok: false, error: `Дата и время — до ${EVENT_LIMITS.date} символов` };
  if (place.length > EVENT_LIMITS.place) return { ok: false, error: `Место — до ${EVENT_LIMITS.place} символов` };
  if (about.length > EVENT_LIMITS.about) return { ok: false, error: `Описание — до ${EVENT_LIMITS.about} символов` };
  if (program.length > EVENT_LIMITS.program) return { ok: false, error: `Программа — до ${EVENT_LIMITS.program} символов` };
  if (people.length > EVENT_LIMITS.people) return { ok: false, error: `Список — до ${EVENT_LIMITS.people} символов` };
  return { ok: true, value: { template, date, place, about, program, people } };
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function aboutHtml(input: Pick<EventStarterInput, "date" | "place" | "about">): string {
  const facts = [`<p><strong>Когда:</strong> ${escapeHtml(input.date)}</p>`];
  if (input.place) facts.push(`<p><strong>Где:</strong> ${escapeHtml(input.place)}</p>`);
  const about = input.about
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
  return facts.join("") + about;
}

export interface EventStarterPage {
  key: "about" | "program" | "people";
  /** «О мероприятии» — HTML (на сайте для ПК это блок «О нас»), программа и люди — блоки. */
  type: "HTML" | "BLOCKS";
  menuItemLabel: string;
  title: string;
  content: string;
  icon: string;
}

export interface EventStarter {
  template: EventTemplate;
  /** Подзаголовок первого экрана (≤120): «15 марта, 19:00 · Лофт «Кислород»». */
  subtitle: string;
  pages: EventStarterPage[];
}

export function buildEventStarter(input: EventStarterInput): EventStarter {
  const template = getEventTemplate(input.template);
  const placeShort = input.place.split(",")[0].trim();
  let subtitle = placeShort ? `${input.date} · ${placeShort}` : input.date;
  if (subtitle.length > 120) subtitle = input.date.slice(0, 120);

  const pages: EventStarterPage[] = [
    {
      key: "about",
      type: "HTML",
      menuItemLabel: template.aboutLabel,
      title: template.aboutLabel,
      content: aboutHtml(input),
      icon: template.aboutIcon,
    },
  ];
  const schedule = parseScheduleText(input.program);
  if (schedule.length) {
    pages.push({
      key: "program",
      type: "BLOCKS",
      menuItemLabel: template.programLabel,
      title: template.programLabel,
      content: serializePageBlocks({
        v: 1,
        blocks: [{ id: newBlockId(), type: "schedule", title: "", days: [{ label: "", date: "", items: schedule }] }],
      }),
      icon: "🗓️",
    });
  }
  const people = parsePeopleText(input.people);
  if (people.length) {
    pages.push({
      key: "people",
      type: "BLOCKS",
      menuItemLabel: template.peopleLabel,
      title: template.peopleLabel,
      content: serializePageBlocks({ v: 1, blocks: [{ id: newBlockId(), type: "people", title: "", items: people }] }),
      icon: template.peopleIcon,
    });
  }
  return { template, subtitle, pages };
}
