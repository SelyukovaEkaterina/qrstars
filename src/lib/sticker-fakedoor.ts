/**
 * Fake door «Заказать готовые наклейки» (гипотеза H-016).
 * Печати и доставки нет: человек выбирает набор, жмёт «Оформить», мы честно
 * говорим, что ещё не печатаем, и спрашиваем цену, доставку и почему не печатает сам.
 * Ответы — в UserEvent (`dash.stickers_*`), отчёт — `/admin/stickers`.
 * Модуль без серверных зависимостей: им пользуются и форма, и сервер.
 * id вариантов хранятся в событиях — не переименовывать, новые в конец.
 */

export const STICKER_ITEMS = [
  { id: "sticker", label: "Наклейка", hint: "На стол, стойку, витрину. Влагостойкая, с ламинацией" },
  { id: "tent", label: "Домик на стол", hint: "Пластиковая табличка-домик, QR с двух сторон" },
  { id: "acrylic", label: "Акриловая табличка", hint: "Прозрачный акрил на подставке" },
] as const;

export const STICKER_DESIGNS = [
  {
    id: "custom",
    label: "С моим QR и логотипом",
    hint: "Печатаем этот QR-код в вашем оформлении",
  },
  {
    id: "blank",
    label: "Готовый набор с QR QrStars",
    hint: "Каждую наклейку привязываете к любому QR в кабинете",
  },
] as const;

export const STICKER_QUANTITIES = [5, 10, 20, 50, 100] as const;

export const STICKER_DELIVERY = [
  { id: "ozon_pvz", label: "ПВЗ Ozon" },
  { id: "wb_pvz", label: "ПВЗ Wildberries" },
  { id: "cdek", label: "СДЭК" },
  { id: "yandex", label: "Яндекс Доставка" },
  { id: "post", label: "Почта России" },
  { id: "courier", label: "Курьер до двери" },
] as const;

export const STICKER_REASONS = [
  { id: "no_printer", label: "Нет принтера" },
  { id: "ugly", label: "Дома выходит некрасиво" },
  { id: "durable", label: "Нужна влагостойкая, бумага быстро портится" },
  { id: "no_time", label: "Нет времени разбираться с печатью" },
  { id: "print_shop", label: "Типография далеко или дорого малым тиражом" },
  { id: "already_print", label: "Печатаю сам, просто интересно" },
] as const;

export type StickerItemId = (typeof STICKER_ITEMS)[number]["id"];
export type StickerDesignId = (typeof STICKER_DESIGNS)[number]["id"];
export type StickerDeliveryId = (typeof STICKER_DELIVERY)[number]["id"];
export type StickerReasonId = (typeof STICKER_REASONS)[number]["id"];

/** Откуда открыли форму. */
export const STICKER_PLACES = ["qr_card", "print_sheet"] as const;
export type StickerPlace = (typeof STICKER_PLACES)[number];

export const STICKER_PRICE_MAX = 1_000_000;
export const STICKER_TEXT_MAX = { city: 80, comment: 500 } as const;

export const STICKER_SURVEY_EVENT = "dash.stickers_survey";

const itemIds = new Set<string>(STICKER_ITEMS.map((i) => i.id));
const designIds = new Set<string>(STICKER_DESIGNS.map((i) => i.id));
const deliveryIds = new Set<string>(STICKER_DELIVERY.map((i) => i.id));
const reasonIds = new Set<string>(STICKER_REASONS.map((i) => i.id));
const quantities = new Set<number>(STICKER_QUANTITIES);

export function labelOf(
  list: readonly { id: string; label: string }[],
  id: string | null | undefined
): string {
  return list.find((i) => i.id === id)?.label ?? id ?? "—";
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** «1 490» или «1 490 ₽» из того, что ввёл человек; пусто/мусор → null. */
export function parseRubInput(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && value > 0 && value <= STICKER_PRICE_MAX ? value : null;
  }
  if (typeof value !== "string") return null;
  const digits = value.replace(/[\s ₽р.руб]/gi, "").replace(/,\d{1,2}$/, "");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return n > 0 && n <= STICKER_PRICE_MAX ? n : null;
}

export interface StickerSurveyAnswer {
  place: StickerPlace;
  item: StickerItemId;
  design: StickerDesignId;
  qty: number;
  /** Сколько нормально заплатить за весь набор с доставкой, ₽. */
  price: number;
  /** С какой цены уже дорого, ₽ (необязательно). */
  tooExpensive: number | null;
  delivery: StickerDeliveryId | null;
  /** Причины через запятую — props в UserEvent плоские. */
  reasons: string;
  city: string;
  comment: string;
  notify: boolean;
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

/** Проверка ответа опроса на сервере: без цены и с чужими id — отказ. */
export function parseStickerSurvey(
  props: Record<string, unknown> | null | undefined
): { ok: true; value: StickerSurveyAnswer } | { ok: false; error: string } {
  const p = props ?? {};
  const place = typeof p.place === "string" && (STICKER_PLACES as readonly string[]).includes(p.place)
    ? (p.place as StickerPlace)
    : null;
  if (!place) return { ok: false, error: "Некорректное место" };
  if (typeof p.item !== "string" || !itemIds.has(p.item)) return { ok: false, error: "Некорректный вариант" };
  if (typeof p.design !== "string" || !designIds.has(p.design)) return { ok: false, error: "Некорректный дизайн" };
  const qty = Number(p.qty);
  if (!quantities.has(qty)) return { ok: false, error: "Некорректное количество" };

  const price = parseRubInput(p.price);
  if (price === null) return { ok: false, error: "Укажите цену числом" };

  const tooExpensive = p.tooExpensive === null || p.tooExpensive === undefined || p.tooExpensive === ""
    ? null
    : parseRubInput(p.tooExpensive);
  if (p.tooExpensive && tooExpensive === null) return { ok: false, error: "Укажите цену числом" };

  const delivery = typeof p.delivery === "string" && deliveryIds.has(p.delivery)
    ? (p.delivery as StickerDeliveryId)
    : null;

  const reasons = (typeof p.reasons === "string" ? p.reasons.split(",") : [])
    .map((r) => r.trim())
    .filter((r, i, arr) => reasonIds.has(r) && arr.indexOf(r) === i)
    .join(",");

  return {
    ok: true,
    value: {
      place,
      item: p.item as StickerItemId,
      design: p.design as StickerDesignId,
      qty,
      price,
      tooExpensive,
      delivery,
      reasons,
      city: cleanText(p.city, STICKER_TEXT_MAX.city),
      comment: cleanText(p.comment, STICKER_TEXT_MAX.comment),
      notify: p.notify === true,
    },
  };
}
