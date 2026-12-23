import { MAX_CARD_GALLERY, FREE_CARD_GALLERY } from "@/lib/business-card";
import { FORM_FREE_MONTHLY_SUBMISSIONS } from "@/lib/plans";
import { REDIRECT_INTERSTITIAL_SECONDS } from "@/lib/redirect-interstitial";

/**
 * Предложение PRO на финале мастера (гипотеза H-025). Для каждого сценария — то, чем PRO
 * отличается именно для гостя этого QR. Обещать только то, что тариф действительно меняет.
 * id вариантов пишутся в события (`data-upsell="setup-{id}"`) — не переименовывать.
 */
export type SetupProOfferVariant = "redirect" | "reviews" | "card" | "menu" | "form" | "microsite";

export interface SetupProOffer {
  variant: SetupProOfferVariant;
  title: string;
  text: string;
  freeCaption: string;
  proCaption: string;
  benefits: { title: string; text: string }[];
  cta: string;
}

const OFFERS: Record<SetupProOfferVariant, SetupProOffer> = {
  redirect: {
    variant: "redirect",
    title: "Пусть гость сразу попадает к вам",
    text: `Сейчас после сканирования он ${REDIRECT_INTERSTITIAL_SECONDS} секунды видит экран QrStars. С PRO ссылка открывается без него.`,
    freeCaption: `${REDIRECT_INTERSTITIAL_SECONDS} сек. на экране QrStars`,
    proCaption: "Сразу ваша страница",
    benefits: [
      { title: "Переход без ожидания", text: "Включится сразу, перепечатывать QR не нужно." },
      { title: "Видно, откуда сканируют", text: "Города, устройства и часы, а не только общее число." },
      { title: "Микросайт тоже входит", text: "Контакты, цены, файлы и отзывы на одной странице." },
    ],
    cta: "Убрать экран QrStars",
  },
  reviews: {
    variant: "reviews",
    title: "Собирайте отзывы сразу на нескольких картах",
    text: "Сейчас довольные гости уходят на одну площадку. С PRO они распределяются между Яндексом, 2ГИС и Авито.",
    freeCaption: "Одна площадка",
    proCaption: "Все ваши площадки",
    benefits: [
      { title: "Отзывы на каждой карте", text: "Площадки чередуются сами или гость выбирает удобную." },
      { title: "Свой сценарий для каждой оценки", text: "Свои тексты и действия на 1, 2, 3, 4 и 5 звёзд." },
      { title: "Без подписи QrStars", text: "Гость видит только ваш бренд." },
    ],
    cta: "Подключить все площадки",
  },
  card: {
    variant: "card",
    title: "Визитка, которая выглядит как ваш сайт",
    text: "Свой короткий адрес, больше фото работ и никакой рекламы QrStars внизу.",
    freeCaption: `${FREE_CARD_GALLERY} фото и плашка QrStars`,
    proCaption: `Свой адрес и до ${MAX_CARD_GALLERY} фото`,
    benefits: [
      { title: "Адрес вида имя.qrstars.ru", text: "Легко продиктовать по телефону и поставить в профиль." },
      { title: `До ${MAX_CARD_GALLERY} фото работ`, text: `На бесплатном тарифе клиент видит ${FREE_CARD_GALLERY}.` },
      { title: "4 шаблона сайта для компьютера", text: "Визитка раскроется в полноценную страницу мастера." },
    ],
    cta: "Улучшить визитку",
  },
  menu: {
    variant: "menu",
    title: "Меню с фото, от которого хочется заказать",
    text: "С PRO у каждого блюда может быть фотография, а внизу меню нет подписи QrStars.",
    freeCaption: "Только текст и цены",
    proCaption: "Фото у каждого блюда",
    benefits: [
      { title: "Фото блюд", text: "Гость видит, что закажет, и реже переспрашивает." },
      { title: "Меню, отзывы и Wi‑Fi в одном QR", text: "Микросайт заведения вместо трёх табличек." },
      { title: "Без подписи QrStars", text: "На экране только ваше заведение." },
    ],
    cta: "Добавить фото блюд",
  },
  form: {
    variant: "form",
    title: "Все ответы и готовая сводка",
    text: `Бесплатно открыты ${FORM_FREE_MONTHLY_SUBMISSIONS} ответов в месяц. С PRO лимита нет, а итоги считаются сами.`,
    freeCaption: `До ${FORM_FREE_MONTHLY_SUBMISSIONS} ответов в месяц`,
    proCaption: "Без лимита и со сводкой",
    benefits: [
      { title: "Ответы без лимита", text: "Не нужно следить, сколько осталось до конца месяца." },
      { title: "Сводка по вопросам", text: "Средняя оценка, NPS и доли вариантов." },
      { title: "Выгрузка в Excel", text: "Все ответы одним файлом CSV." },
    ],
    cta: "Снять лимит ответов",
  },
  microsite: {
    variant: "microsite",
    title: "Один QR вместо нескольких",
    text: "Этот QR открывает что-то одно. С PRO он может вести на мини-сайт, где собрано всё нужное гостю.",
    freeCaption: "Один раздел",
    proCaption: "Всё на одной странице",
    benefits: [
      { title: "Мини-сайт за пару минут", text: "Файлы, Wi‑Fi, контакты, меню и отзывы в одном месте." },
      { title: "Ваш логотип и цвета", text: "Без подписи QrStars, со светлой или тёмной темой." },
      { title: "Тот же QR", text: "Переключите его в кабинете, перепечатывать не нужно." },
    ],
    cta: "Собрать мини-сайт",
  },
};

const INTENT_VARIANT: Record<string, SetupProOfferVariant> = {
  redirect: "redirect",
  reviews: "reviews",
  card: "card",
  menu: "menu",
  form: "form",
  file: "microsite",
  wifi: "microsite",
};

/** `landing` и `event` создаются только на PRO — им предлагать нечего (null). */
export function setupProOfferForIntent(intent: string): SetupProOffer | null {
  const variant = INTENT_VARIANT[intent];
  return variant ? OFFERS[variant] : null;
}

/** Отказался — не показываем предложение при создании следующих QR ещё 30 дней. */
export const SETUP_PRO_DECLINED_KEY = "qrstars_setup_pro_declined_v1";
export const SETUP_PRO_DECLINE_DAYS = 30;

export function isSetupProOfferMuted(storedAt: string | null, now = Date.now()): boolean {
  const at = Number(storedAt);
  if (!storedAt || !Number.isFinite(at)) return false;
  return now - at < SETUP_PRO_DECLINE_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Карточку увидели: на экране 30% её высоты или она заняла 40% экрана. Второе — для крупного
 * системного шрифта: карточка вырастает до 2–3 тысяч px, и 30% на телефон не помещаются.
 */
export function isSetupProOfferSeen(visiblePx: number, cardPx: number, screenPx: number): boolean {
  if (visiblePx <= 0 || cardPx <= 0) return false;
  return visiblePx >= cardPx * 0.3 || (screenPx > 0 && visiblePx >= screenPx * 0.4);
}
