import prisma from "@/lib/prisma";
import { analyticsCohortUserWhere } from "@/lib/analytics-exclusion";
import {
  STICKER_DELIVERY,
  STICKER_DESIGNS,
  STICKER_ITEMS,
  STICKER_REASONS,
  STICKER_SURVEY_EVENT,
  labelOf,
  median,
} from "@/lib/sticker-fakedoor";

/** Отчёт fake door наклеек (H-016) для `/admin/stickers` и `GET /api/admin/stickers`. */

export const STICKER_REPORT_MAX_DAYS = 180;

export interface StickerReportRow {
  label: string;
  users: number;
}

export interface StickerPriceRow {
  label: string;
  answers: number;
  /** Медиана «нормально заплатить» за набор, ₽. */
  medianPrice: number;
  /** Медиана за штуку, ₽. */
  medianPerUnit: number;
  /** Медиана «уже дорого» за набор, ₽ (null — никто не указал). */
  medianTooExpensive: number | null;
}

export interface StickerResponse {
  at: string;
  email: string;
  place: string;
  item: string;
  design: string;
  qty: number;
  price: number;
  tooExpensive: number | null;
  delivery: string;
  reasons: string;
  city: string;
  comment: string;
  notify: boolean;
}

export interface StickerFakeDoorReport {
  days: number;
  funnel: { key: string; label: string; users: number }[];
  places: StickerReportRow[];
  items: StickerReportRow[];
  designs: StickerReportRow[];
  quantities: StickerReportRow[];
  delivery: StickerReportRow[];
  reasons: StickerReportRow[];
  prices: StickerPriceRow[];
  notifyCount: number;
  responses: StickerResponse[];
}

const EVENTS = [
  "dash.print_sheet_opened",
  "dash.stickers_opened",
  "dash.stickers_ordered",
  STICKER_SURVEY_EVENT,
];

const PLACE_LABELS: Record<string, string> = {
  qr_card: "Карточка QR",
  print_sheet: "Конструктор таблички",
};

function str(props: Record<string, unknown>, key: string): string {
  const v = props[key];
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
}

function num(props: Record<string, unknown>, key: string): number | null {
  const v = props[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function rows(map: Map<string, Set<string>>, label: (key: string) => string): StickerReportRow[] {
  return [...map.entries()]
    .map(([key, set]) => ({ label: label(key), users: set.size }))
    .sort((a, b) => b.users - a.users);
}

function add(map: Map<string, Set<string>>, key: string, userId: string) {
  const set = map.get(key) ?? new Set<string>();
  set.add(userId);
  map.set(key, set);
}

export async function getStickerFakeDoorReport(days: number): Promise<StickerFakeDoorReport> {
  const since = new Date(Date.now() - days * 86_400_000);
  const events = await prisma.userEvent.findMany({
    where: {
      event: { in: EVENTS },
      createdAt: { gte: since },
      user: analyticsCohortUserWhere(),
    },
    select: { userId: true, event: true, props: true, createdAt: true, user: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
  });

  const printOpened = new Set<string>();
  const opened = new Set<string>();
  const ordered = new Set<string>();
  const answered = new Set<string>();
  const places = new Map<string, Set<string>>();
  const items = new Map<string, Set<string>>();
  const designs = new Map<string, Set<string>>();
  const quantities = new Map<string, Set<string>>();
  const delivery = new Map<string, Set<string>>();
  const reasons = new Map<string, Set<string>>();
  /** Последний ответ человека: повторные ответы одного аккаунта не раздувают цены. */
  const latestByUser = new Map<string, StickerResponse>();

  for (const ev of events) {
    const props = (ev.props && typeof ev.props === "object" ? ev.props : {}) as Record<string, unknown>;
    if (props.qa === true) continue;
    if (ev.event === "dash.print_sheet_opened") {
      printOpened.add(ev.userId);
    } else if (ev.event === "dash.stickers_opened") {
      opened.add(ev.userId);
      add(places, str(props, "place") || "?", ev.userId);
    } else if (ev.event === "dash.stickers_ordered") {
      ordered.add(ev.userId);
      add(items, str(props, "item"), ev.userId);
      add(designs, str(props, "design"), ev.userId);
      add(quantities, str(props, "qty"), ev.userId);
    } else if (ev.event === STICKER_SURVEY_EVENT) {
      answered.add(ev.userId);
      if (latestByUser.has(ev.userId)) continue; // события идут от новых к старым
      latestByUser.set(ev.userId, {
        at: ev.createdAt.toISOString(),
        email: ev.user.email,
        place: str(props, "place"),
        item: str(props, "item"),
        design: str(props, "design"),
        qty: num(props, "qty") ?? 0,
        price: num(props, "price") ?? 0,
        tooExpensive: num(props, "tooExpensive"),
        delivery: str(props, "delivery"),
        reasons: str(props, "reasons"),
        city: str(props, "city"),
        comment: str(props, "comment"),
        notify: props.notify === true,
      });
    }
  }

  const responses = [...latestByUser.values()];
  for (const r of responses) {
    if (r.delivery) add(delivery, r.delivery, r.email);
    for (const reason of r.reasons.split(",").filter(Boolean)) add(reasons, reason, r.email);
  }

  const byGroup = new Map<string, StickerResponse[]>();
  for (const r of responses) {
    const key = `${r.item}\u0000${r.qty}`;
    byGroup.set(key, [...(byGroup.get(key) ?? []), r]);
  }
  const prices: StickerPriceRow[] = [...byGroup.entries()]
    .map(([key, list]) => {
      const [item, qty] = key.split("\u0000");
      return {
        label: `${labelOf(STICKER_ITEMS, item)} × ${qty}`,
        answers: list.length,
        medianPrice: median(list.map((r) => r.price)) ?? 0,
        medianPerUnit: median(list.map((r) => Math.round(r.price / Math.max(1, r.qty)))) ?? 0,
        medianTooExpensive: median(list.map((r) => r.tooExpensive).filter((v): v is number => v !== null)),
      };
    })
    .sort((a, b) => b.answers - a.answers);

  return {
    days,
    funnel: [
      { key: "print", label: "Открыли конструктор таблички", users: printOpened.size },
      { key: "opened", label: "Открыли «Заказать наклейки»", users: opened.size },
      { key: "ordered", label: "Нажали «Оформить заказ»", users: ordered.size },
      { key: "answered", label: "Ответили на опрос", users: answered.size },
    ],
    places: rows(places, (k) => PLACE_LABELS[k] ?? k),
    items: rows(items, (k) => labelOf(STICKER_ITEMS, k)),
    designs: rows(designs, (k) => labelOf(STICKER_DESIGNS, k)),
    quantities: rows(quantities, (k) => `${k} шт.`),
    delivery: rows(delivery, (k) => labelOf(STICKER_DELIVERY, k)),
    reasons: rows(reasons, (k) => labelOf(STICKER_REASONS, k)),
    prices,
    notifyCount: responses.filter((r) => r.notify).length,
    responses,
  };
}

export function parseReportDays(value: string | null | undefined): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) return 30;
  return Math.min(n, STICKER_REPORT_MAX_DAYS);
}
