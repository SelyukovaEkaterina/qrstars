import { PLANS, PLAN_PRICING, formatRub } from "@/lib/plans";
import { renderEmailLayout, featureBlock, bulletList } from "@/lib/email-layout";
import { createSignedFeedbackToken, getBaseUrl } from "@/lib/signed-user-token";
import { projectQrPath, UNASSIGNED_PROJECT_ID } from "@/lib/project-routes";
import { formatMskDayMonth } from "@/lib/lifecycle-email-msk";
import type { LifecycleUserState } from "@/lib/lifecycle-email-state";
import { REDIRECT_INTERSTITIAL_SECONDS } from "@/lib/redirect-interstitial";
import { escapeHtml } from "@/lib/report-formatting";
import { pluralize } from "@/lib/utils";

function greeting(state: LifecycleUserState): string {
  return state.name ? `${state.name}, здравствуйте!` : "Здравствуйте!";
}

export function renderWelcomeEmail(state: LifecycleUserState): string {
  const base = getBaseUrl();
  const freeFeatures = PLANS.FREE.features.slice(0, 5);
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Сбор отзывов, микролендинг и QR-меню — бесплатно навсегда",
    title: "Добро пожаловать в QrStars!",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        <strong>QrStars</strong> помогает узнавать о недовольстве гостей до публикации публичного отзыва и предлагать довольным гостям оставить отзыв.
      </p>
      ${featureBlock("⭐ Сбор отзывов 1–5★", "При низких оценках сообщение получает владелец, а при высоких гость переходит на Яндекс Карты или 2ГИС. Сценарий можно настроить под ваш бизнес.")}
      ${featureBlock("📱 QR-страница заведения", "Меню, Wi‑Fi, визитка и формы обратной связи — всё на одной странице, открываемой по QR-коду.")}
      ${featureBlock("🎨 Оформление QR-кода", "Выберите дизайн, добавьте фирменные цвета или логотип и скачайте готовый файл для печати.")}
      <p style="margin:20px 0 8px;font-weight:600;color:#111827;">На бесплатном тарифе FREE вам уже доступны:</p>
      ${bulletList(freeFeatures)}
    `,
    cta: { label: "Создать первый QR-код", href: `${base}/dashboard/start` },
  });
}

export function renderNoEstablishmentD1Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  return renderEmailLayout({
    userId: state.userId,
    preheader: "3 минуты — и первый QR-код готов",
    title: "3 минуты до первого QR-кода — начнём?",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Вы зарегистрировались в QrStars, но ещё не добавили своё заведение. Мастер быстрого старта поможет всё настроить буквально за пару минут:
      </p>
      ${bulletList([
        "Указать название заведения и ссылку на Яндекс Карты",
        "Создать первый QR-код для сбора отзывов или микролендинга",
        "Скачать готовый PNG-файл для печати",
      ])}
    `,
    cta: { label: "Запустить мастер настройки", href: `${base}/dashboard/start` },
  });
}

export function renderNoEstablishmentD3Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Узнавайте о недовольстве гостей до публикации отзыва",
    title: "Получайте обратную связь до публикации отзыва",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Не каждый недовольный клиент обращается к сотрудникам сразу. QrStars помогает узнать о проблеме на месте: если гость ставит оценку 1–3★, его сообщение приходит вам.
      </p>
      <p style="font-size:16px;color:#374151;">
        Добавьте заведение, настройте первый сценарий и скачайте QR-код. На тарифе FREE количество QR-кодов не ограничено.
      </p>
    `,
    cta: { label: "Настроить QrStars", href: `${base}/dashboard/start` },
  });
}

export function renderNoQrD1Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Создайте первый QR-код, чтобы гости могли его сканировать",
    title: "Заведение готово — создайте первый QR-код",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Заведение успешно создано — осталось добавить первый QR-код. Выберите подходящий режим работы:
      </p>
      ${featureBlock("⭐ Сбор отзывов", "Фильтрация оценок 1–5★ — классическое решение QrStars для кафе, ресторанов и салонов красоты.")}
      ${featureBlock("📱 Микролендинг", "Меню, Wi‑Fi, визитка и контакты — всё на одной удобной странице.")}
      ${featureBlock("🔗 Редирект", "Прямая ссылка на любой ваш ресурс — для акций, соцсетей или онлайн-записи.")}
    `,
    cta: { label: "Создать первый QR-код", href: `${base}/dashboard/projects` },
  });
}

export function renderNoQrD4Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Отзывы, меню или микролендинг — что выбрать?",
    title: "Какой QR-код вам нужен: отзывы, меню или микролендинг?",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Не уверены, с чего начать? Вот три самых популярных сценария использования:
      </p>
      ${bulletList([
        "<strong>Кафе или ресторан</strong> — QR-код «Сбор отзывов» на каждый стол",
        "<strong>Салон красоты или клиника</strong> — микролендинг со списком услуг и онлайн-записью",
        "<strong>Любой бизнес</strong> — QR-код с контактами, полезной информацией или ссылкой на нужный ресурс",
      ])}
      <p style="font-size:16px;color:#374151;">Вы можете создать несколько разных QR-кодов — ограничений по их количеству нет даже на бесплатном тарифе FREE.</p>
    `,
    cta: { label: "Выбрать тип QR-кода", href: `${base}/dashboard/start` },
  });
}

type NoScansProfile = "review" | "menu" | "card" | "form" | "wifi" | "link" | "site";

/**
 * Советы «нет сканов» зависят от режима QR: раньше всем слали советы для кафе
 * («на столах», «в туалетных комнатах»), и мастер с визиткой отписался со скандалом.
 */
export function resolveNoScansProfile(mode: string | null | undefined): NoScansProfile {
  switch (mode) {
    case "MENU":
      return "menu";
    case "BUSINESS_CARD":
      return "card";
    case "FORM":
      return "form";
    case "WIFI":
      return "wifi";
    case "REDIRECT":
    case "FILE":
      return "link";
    case "LANDING":
    case "CUSTOM_SECTION":
    case "TIPS":
      return "site";
    default:
      return "review";
  }
}

interface NoScansCopy {
  subject: string;
  preheader: string;
  intro: string;
  bullets: string[];
}

const NO_SCANS_D2: Record<NoScansProfile, NoScansCopy> = {
  review: {
    subject: "Куда поставить QR-код для отзывов",
    preheader: "Готовая табличка для печати — в карточке QR-кода",
    intro: "QR-код для отзывов готов. Теперь его нужно показать клиентам — лучше в момент, когда они довольны:",
    bullets: [
      "Распечатайте готовую табличку из карточки QR-кода: формат, цвет и подпись уже подобраны",
      "Поставьте её туда, где клиент ждёт: стойка, касса, зона ожидания",
      "Попросите сотрудников предлагать отсканировать код после оплаты",
    ],
  },
  menu: {
    subject: "Как гостям найти ваше QR-меню",
    preheader: "Табличка на стол и ссылка для соцсетей",
    intro: "QR-меню готово. Чтобы гости им пользовались, код должен быть перед глазами:",
    bullets: [
      "Распечатайте табличку или домик из карточки QR-кода и поставьте на каждый стол",
      "Повесьте код у входа или на витрине — меню можно посмотреть ещё до того, как зайти",
      "Добавьте ссылку на меню в соцсети и карточку на Яндекс Картах",
    ],
  },
  card: {
    subject: "Как отправить свою визитку клиентам",
    preheader: "Ссылку можно переслать в мессенджер — без печати",
    intro: "Визитка готова. Её не обязательно печатать — проще всего отправить ссылку:",
    bullets: [
      "Пришлите ссылку клиентам в WhatsApp или Telegram после заказа — контакт сохранится в один клик",
      "Добавьте ссылку в профиль на Авито, Профи или в соцсетях",
      "Распечатайте стикер с QR-кодом из карточки QR — на чек, квитанцию или рабочий инструмент",
    ],
  },
  form: {
    subject: "Как собрать первые ответы на анкету",
    preheader: "Ссылку можно отправить в чат, QR — распечатать",
    intro: "Анкета готова. Вот самые быстрые способы получить первые ответы:",
    bullets: [
      "Отправьте ссылку в чат с клиентами или в рассылку",
      "Опубликуйте её в соцсетях с короткой просьбой ответить",
      "Распечатайте табличку с QR-кодом для места, где люди ждут или стоят в очереди",
    ],
  },
  wifi: {
    subject: "Куда повесить QR-код для Wi‑Fi",
    preheader: "Табличка на стол или стойку — и пароль больше не спрашивают",
    intro: "QR-код для Wi‑Fi готов. Повесьте его там, где обычно спрашивают пароль:",
    bullets: [
      "Распечатайте табличку из карточки QR-кода — она уже подписана «Wi‑Fi»",
      "Поставьте её на столы, стойку или у входа",
      "Сотрудникам больше не нужно диктовать пароль",
    ],
  },
  link: {
    subject: "Где разместить ваш QR-код",
    preheader: "Табличка, стикер или картинка для соцсетей",
    intro: "QR-код готов. Ссылку внутри можно менять в любой момент — напечатанный код продолжит работать. Где его разместить:",
    bullets: [
      "Распечатайте табличку или стикеры из карточки QR-кода",
      "Добавьте код на упаковку, листовку или ценник",
      "Покажите код на экране или в соцсетях — его можно отсканировать и с экрана",
    ],
  },
  site: {
    subject: "Как привести первых посетителей на страницу",
    preheader: "QR на печати и ссылка в профилях",
    intro: "Страница готова. Вот как привести на неё первых посетителей:",
    bullets: [
      "Распечатайте табличку из карточки QR-кода для стойки, входа или витрины",
      "Поставьте ссылку на страницу в профили соцсетей и в карточку на картах",
      "Отправьте ссылку постоянным клиентам в мессенджер",
    ],
  },
};

const NO_SCANS_D5: Record<NoScansProfile, NoScansCopy> = {
  review: {
    subject: "Почему QR-код для отзывов могут не сканировать",
    preheader: "Три проверки, которые занимают пару минут",
    intro: "Сканирований пока нет. Обычно помогает одно из трёх:",
    bullets: [
      "<strong>Код на виду?</strong> Он должен быть там, где клиент ждёт, а не за стойкой",
      "<strong>Понятно, зачем сканировать?</strong> Подпись «Оцените нас — это 10 секунд» работает лучше голого кода",
      "<strong>Сотрудники напоминают?</strong> Одна фраза после оплаты даёт больше сканов, чем любая табличка",
    ],
  },
  menu: {
    subject: "QR-меню пока не открывали — что проверить",
    preheader: "Код на столе, понятная подпись, ссылка в соцсетях",
    intro: "Меню пока не открывали. Что обычно помогает:",
    bullets: [
      "<strong>Код на каждом столе</strong>, а не один у кассы",
      "<strong>Подпись «Меню здесь»</strong> рядом с кодом — гости не гадают, что внутри",
      "<strong>Настоящие блюда</strong> вместо примеров — гость уходит, если видит пустое меню",
    ],
  },
  card: {
    subject: "Визитку пока не открывали — пара идей",
    preheader: "Где клиенты увидят вашу визитку",
    intro: "Визитку пока не открывали. Вот где её обычно видят клиенты:",
    bullets: [
      "<strong>В переписке</strong> — отправьте ссылку после первого звонка вместо номера",
      "<strong>В объявлениях</strong> — на Авито и Профи ссылку можно вставить в описание",
      "<strong>На бумажной визитке или магните</strong> — QR-код ведёт на визитку с кнопками звонка и мессенджеров",
    ],
  },
  form: {
    subject: "На анкету пока не ответили — что проверить",
    preheader: "Короткая анкета и понятная просьба",
    intro: "Ответов пока нет. Что обычно помогает:",
    bullets: [
      "<strong>Короче анкета</strong> — 3–5 вопросов заполняют чаще, чем 15",
      "<strong>Понятная причина</strong> — «чтобы записать вас без звонка» или «чтобы стать лучше»",
      "<strong>Ссылка, а не только QR</strong> — отправьте её в чат или в соцсети",
    ],
  },
  wifi: {
    subject: "QR-код для Wi‑Fi пока не сканировали",
    preheader: "Код должен быть там, где спрашивают пароль",
    intro: "Сканирований пока нет. Проверьте:",
    bullets: [
      "<strong>Код на виду</strong> — на столах или у входа, а не только у кассы",
      "<strong>Подпись «Wi‑Fi» крупно</strong> — гость должен понять, что это пароль",
      "<strong>Код не слишком маленький</strong> — от 3 см для стола, больше — для стены",
    ],
  },
  link: {
    subject: "QR-код пока не сканировали — что проверить",
    preheader: "Размер, подпись и место",
    intro: "Сканирований пока нет. Обычно помогает одно из трёх:",
    bullets: [
      "<strong>Понятная подпись</strong> — что человек получит, если отсканирует",
      "<strong>Размер</strong> — от 2–3 см для стола, крупнее для стены и витрины",
      "<strong>Место</strong> — там, где у человека есть минута: очередь, ожидание, упаковка",
    ],
  },
  site: {
    subject: "Страницу пока не открывали — что проверить",
    preheader: "Где люди увидят ссылку на вашу страницу",
    intro: "Заходов пока нет. Что обычно помогает:",
    bullets: [
      "<strong>Ссылка в профилях</strong> — соцсети, мессенджеры, карточка на картах",
      "<strong>QR на печати</strong> с подписью, что внутри: меню, запись, контакты",
      "<strong>Заполненные разделы</strong> — пустую страницу закрывают",
    ],
  },
};

function noScansQrLinks(state: LifecycleUserState): { scanUrl: string | null; qrUrl: string } {
  const base = getBaseUrl();
  const qr = state.topQr;
  if (!qr) return { scanUrl: null, qrUrl: `${base}/dashboard` };
  return {
    scanUrl: `${base}/q/${qr.code}`,
    qrUrl: `${base}${projectQrPath(qr.establishmentId ?? UNASSIGNED_PROJECT_ID, qr.id)}`,
  };
}

function renderNoScansEmail(state: LifecycleUserState, copy: NoScansCopy, profile: NoScansProfile): string {
  const { scanUrl, qrUrl } = noScansQrLinks(state);
  // Визитку, анкету и страницу проще отправить ссылкой — её и показываем.
  const shareable = profile === "card" || profile === "form" || profile === "site";
  const linkBlock =
    scanUrl && shareable
      ? `<p style="font-size:15px;color:#374151;">Ваша ссылка: <a href="${scanUrl}" style="color:#4f46e5;">${scanUrl.replace(/^https?:\/\//, "")}</a></p>`
      : "";
  return renderEmailLayout({
    userId: state.userId,
    preheader: copy.preheader,
    title: copy.subject,
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">${copy.intro}</p>
      ${bulletList(copy.bullets)}
      ${linkBlock}
    `,
    cta: shareable
      ? { label: "Открыть QR-код", href: qrUrl }
      : { label: "Распечатать табличку", href: `${qrUrl}${state.topQr ? "?print=1" : ""}` },
  });
}

export function renderNoScansD2Email(state: LifecycleUserState): string {
  const profile = resolveNoScansProfile(state.topQrMode);
  return renderNoScansEmail(state, NO_SCANS_D2[profile], profile);
}

export function renderNoScansD5Email(state: LifecycleUserState): string {
  const profile = resolveNoScansProfile(state.topQrMode);
  return renderNoScansEmail(state, NO_SCANS_D5[profile], profile);
}

export function renderNoReviewsD3Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Настройте сценарии распределения отзывов за 2 минуты",
    title: "Ваш QR-код уже сканируют — настройте сбор отзывов",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Гости уже начали сканировать ваш QR-код — отличный старт! Теперь проверьте сценарии распределения отзывов в разделе «Моя страница»:
      </p>
      ${bulletList([
        "При оценке 1–3★ — жалоба отправляется вам на email, а если подключить бота — в Telegram или MAX",
        "При оценке 4–5★ — гость направляется на Яндекс Карты или 2ГИС",
        "Вы можете настроить собственные тексты до и после отправки отзыва",
      ])}
      <p style="font-size:16px;color:#374151;">Обязательно укажите ссылку на Яндекс Карты в настройках заведения, иначе гостей с высокими оценками будет некуда направлять.</p>
    `,
    cta: { label: "Настроить сценарии отзывов", href: `${base}/dashboard/projects` },
  });
}

export function renderConnectTelegramD2Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Получайте жалобы гостей прямо в мессенджер",
    title: "Подключите Telegram для уведомлений о жалобах",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Ваш QR-код уже работает! Сейчас жалобы приходят на email — это надёжно, но не всегда оперативно.
        Подключите Telegram или MAX в настройках — это бесплатно, — чтобы сразу узнавать о недовольстве гостей и реагировать, пока они ещё в заведении.
      </p>
      ${featureBlock("Тариф PRO", "Умная ротация площадок для оценок 4–5★, свой сценарий для каждой оценки, микросайт и ваш бренд без вотермарки. Попробуйте, когда будете готовы.")}
    `,
    cta: { label: "Подключить Telegram-бота", href: `${base}/dashboard/settings` },
  });
}

export function renderFeedbackD7Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  const token = createSignedFeedbackToken(state.userId, "d7");
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Всего 30 секунд, чтобы помочь нам стать лучше",
    title: "Как вам QrStars?",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Вы пользуетесь QrStars уже неделю — спасибо, что выбрали нас! Пожалуйста, поделитесь своими впечатлениями: это займёт всего 30 секунд и очень поможет нам сделать сервис лучше.
      </p>
      <p style="font-size:16px;color:#374151;">Оцените по шкале от 0 до 10: насколько вероятно, что вы порекомендуете QrStars своим коллегам или знакомым?</p>
    `,
    cta: { label: "Пройти опрос", href: `${base}/feedback?token=${token}` },
  });
}

/** Одноразовое письмо legacy-юзерам при выливке lifecycle. */
export function renderFeedbackLaunchEmail(state: LifecycleUserState): string {
  const base = getBaseUrl();
  const token = createSignedFeedbackToken(state.userId, "d7");
  return renderEmailLayout({
    userId: state.userId,
    preheader: "2 минуты — и мы сделаем QrStars удобнее для вас",
    title: "Помогите нам стать лучше",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Мы развиваем QrStars и хотим услышать ваше мнение — что уже работает, а что мешает в ежедневной работе.
      </p>
      <p style="font-size:16px;color:#374151;">
        Короткий опрос займёт 1–2 минуты: оценка 0–10 и пара строк текста по желанию. Это напрямую влияет на то, что мы улучшим в ближайших обновлениях.
      </p>
    `,
    cta: { label: "Пройти опрос", href: `${base}/feedback?token=${token}` },
  });
}

export function renderFeedbackD90Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  const token = createSignedFeedbackToken(state.userId, "d90");
  return renderEmailLayout({
    userId: state.userId,
    preheader: "3 месяца с QrStars — как сервис работает у вас?",
    title: "QrStars через 3 месяца — ваш опыт",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Вы с QrStars уже около трёх месяцев — видим, что сервис работает в вашем заведении. Нам важно понять, помогает ли он перехватывать негатив и чего не хватает в ежедневной работе.
      </p>
      ${bulletList([
        "Помогает ли QrStars узнавать о проблемах до публикации на картах?",
        "Что улучшить в первую очередь?",
        "Короткий опрос — 1–2 минуты",
      ])}
    `,
    cta: { label: "Поделиться опытом", href: `${base}/feedback?token=${token}` },
  });
}

export function renderFeedbackD365Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  const token = createSignedFeedbackToken(state.userId, "d365");
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Год вместе — расскажите, как QrStars повлиял на отзывы",
    title: "Год с QrStars — спасибо, что остаётесь!",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Прошёл год с момента регистрации — спасибо, что остаётесь с QrStars! Мы хотим услышать, как изменилась работа с отзывами и что сделать лучше в следующем году.
      </p>
      <p style="font-size:16px;color:#374151;">
        Если готовы — можем оформить ваш опыт как кейс (только с вашего согласия).
      </p>
    `,
    cta: { label: "Ответить на опрос", href: `${base}/feedback?token=${token}` },
  });
}

export function renderProHintD14Email(state: LifecycleUserState): string {
  const base = getBaseUrl();
  return renderEmailLayout({
    userId: state.userId,
    preheader: "Умная ротация площадок, микросайт и ваш бренд без вотермарки",
    title: "Больше отзывов и ваш бренд с тарифом PRO",
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Мы видим, что QrStars уже активно работает в вашем заведении — у вас есть первые сканирования и отзывы. Перейдя на тариф PRO, вы получите:
      </p>
      ${bulletList([
        "Микросайт: меню, Wi‑Fi, визитка и отзывы в одном QR",
        "Умную ротацию площадок для высоких оценок (Яндекс Карты, 2ГИС, Авито)",
        "Собственный бренд (White Label) — ваш логотип на странице вместо вотермарки QrStars",
        "Расширенную аналитику сканирований и возможность дарить промокоды за отзывы",
      ])}
      <p style="font-size:16px;color:#374151;">Стоимость тарифа PRO — ${formatRub(PLAN_PRICING.PRO.yearlyRub)} в год. Подключите его, если вам нужны эти возможности.</p>
    `,
    cta: { label: "Подключить тариф PRO", href: `${base}/dashboard/subscription` },
  });
}

export type ProOfferQrProfile = "review" | "redirect" | "content";

export function resolveProOfferQrProfile(mode: string | null | undefined): ProOfferQrProfile {
  if (!mode || mode === "REVIEW") return "review";
  if (mode === "REDIRECT") return "redirect";
  return "content";
}

function proOfferOrNull(state: LifecycleUserState) {
  return state.proIntroOffer;
}

function proOfferPromoCard(params: {
  code: string;
  price: string;
  list: string;
  monthlyEq: string;
  until: string;
}): string {
  return `<div style="margin:20px 0;padding:18px 20px;background:#eef2ff;border:1px solid #c7d2fe;border-radius:14px;">
    <p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#4338ca;text-transform:uppercase;letter-spacing:0.04em;">Персональное предложение · первый год со скидкой</p>
    <p style="margin:0 0 10px;font-size:20px;font-weight:700;color:#111827;">
      ${params.price} за первый год
      <span style="font-size:15px;font-weight:400;color:#6b7280;text-decoration:line-through;margin-left:6px;">${params.list}</span>
      <span style="font-size:14px;font-weight:500;color:#4f46e5;margin-left:6px;">(≈${params.monthlyEq}/мес)</span>
    </p>
    <p style="margin:0;font-size:14px;color:#374151;">
      Промокод <span style="display:inline-block;padding:2px 8px;background:#ffffff;border:1px solid #a5b4fc;border-radius:6px;font-family:monospace;font-weight:700;color:#312e81;">${params.code}</span> действует до <strong>${params.until}</strong>. На странице тарифов скидка подставится сама.
    </p>
  </div>`;
}

function proOfferTermsFooter(code: string, price: string, list: string): string {
  return `<p style="margin:18px 0 0;font-size:13px;color:#6b7280;">
    Прозрачные условия: первый год по коду <strong>${code}</strong> стоит ${price}. Со следующего года действует обычная цена (${list} в год). Это разовая оплата: автопродление включается, только если вы сами отметите его при оплате.
  </p>`;
}

export function renderProOfferD14Email(state: LifecycleUserState): string {
  const offer = proOfferOrNull(state);
  const base = getBaseUrl();
  const amountRub = offer ? offer.amountRub : PLAN_PRICING.PRO.yearlyRub;
  const price = formatRub(amountRub);
  const list = offer ? formatRub(offer.listAmountRub) : formatRub(PLAN_PRICING.PRO.yearlyRub);
  const monthlyEq = formatRub(Math.round(amountRub / 12));
  const until = offer ? formatMskDayMonth(offer.expiresAt) : "";
  const code = offer?.code ?? "";
  const profile = resolveProOfferQrProfile(state.topQrMode);
  const card = proOfferPromoCard({ code, price, list, monthlyEq, until });
  const terms = proOfferTermsFooter(code, price, list);

  if (profile === "redirect") {
    return renderEmailLayout({
      userId: state.userId,
      preheader: `Мгновенный переход по QR без экрана QrStars и аналитика по дням, городам и устройствам. Код ${code} до ${until}`,
      title: `Прямой переход по QR без паузы: PRO за ${price} вместо ${list}`,
      bodyHtml: `
        <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
        <p style="font-size:16px;color:#374151;">
          Ваш динамический QR-код активно сканируют. На бесплатном тарифе вы уже можете менять адрес ссылки в любой момент без перепечатки тиража. Если нужно убрать промежуточный экран при сканировании и видеть детальную статистику переходов, подключите тариф <strong>PRO</strong>.
        </p>
        ${card}
        <p style="margin:22px 0 10px;font-size:16px;font-weight:700;color:#111827;">Что изменится для вашего QR-кода:</p>
        ${featureBlock(
          "🚀 Мгновенный переход без промежуточного экрана QrStars",
          "На бесплатном тарифе перед открытием вашей ссылки гость 3 секунды видит экран «Переходим на сайт… Этот QR-код создан в QrStars». В PRO редирект срабатывает сразу: человек сканирует код камерой и без задержки попадает на ваш сайт, соцсеть или форму записи."
        )}
        ${featureBlock(
          "📊 Детальная статистика: дни, часы пик, города и устройства",
          "Вместо одного общего счётчика сканов вы видите динамику по дням, распределение по часам, географию переходов и платформу (iOS / Android). Удобно оценивать, как работают печатные материалы, упаковка, витрины или офлайн-реклама."
        )}
        ${featureBlock(
          "📱 Микросайт на том же QR-коде, если одной ссылки станет мало",
          "Если со временем захочется вести гостя не на одну страницу, а дать выбор (сайт, Telegram, WhatsApp, прайс, Wi‑Fi или сбор отзывов), вы в один клик переключите этот же QR на микросайт. Напечатанный код менять не придётся."
        )}
        ${featureBlock(
          "🎨 Чистый бренд (White Label) на любых страницах",
          "Если вы добавите QR с файлом, визиткой, меню или отзывами, страницы будут открываться в ваших фирменных цветах и с вашим логотипом без плашки «Сделано в QrStars»."
        )}
        ${terms}
      `,
      cta: { label: `Подключить PRO за ${price}`, href: `${base}/dashboard/subscription` },
    });
  }

  if (profile === "content") {
    return renderEmailLayout({
      userId: state.userId,
      preheader: `Микросайт со всеми разделами в одном QR, оформление без плашки QrStars и анкеты без лимита. Код ${code} до ${until}`,
      title: `Все разделы в одном QR и ваш бренд: PRO за ${price} вместо ${list}`,
      bodyHtml: `
        <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
        <p style="font-size:16px;color:#374151;">
          Гости уже пользуются вашим QR-кодом. На бесплатном тарифе каждый код открывает один конкретный раздел со стандартной подписью сервиса. Тариф <strong>PRO</strong> позволяет собрать все разделы на одной брендированной странице.
        </p>
        ${card}
        <p style="margin:22px 0 10px;font-size:16px;font-weight:700;color:#111827;">Что даст переход на PRO:</p>
        ${featureBlock(
          "📱 Микросайт заведения: один QR вместо нескольких табличек",
          "Объедините меню, цифровую визитку, подключение к Wi‑Fi, чаевые, файлы и отзывы на одной странице. Гость сканирует один код и сам выбирает нужную плитку, а вы включаете и меняете разделы в кабинете без перепечатки QR."
        )}
        ${featureBlock(
          "🎨 Оформление под ваш бренд без вотермарки QrStars",
          "Ваша обложка, логотип и фирменные цвета без подписи «Сделано в QrStars» внизу экрана. Для гостей это выглядит как собственное веб-приложение вашего бизнеса."
        )}
        ${featureBlock(
          "📝 Анкеты и заявки без лимита",
          "Формы и анкеты принимают ответы без ограничения в 50 в месяц, ответы выгружаются в Excel, а по каждой анкете видна сводка: средняя оценка, NPS, популярные варианты. Для кафе и ресторанов — синхронизация меню и заказов с iiko."
        )}
        ${featureBlock(
          "📊 Подробная аналитика и умный сбор отзывов 5★",
          "Смотрите статистику сканирований по дням, часам, регионам и устройствам. А если решите собирать отзывы, PRO сам распределит оценки 4–5★ между Яндекс Картами, 2ГИС и Авито."
        )}
        ${terms}
      `,
      cta: { label: `Подключить PRO за ${price}`, href: `${base}/dashboard/subscription` },
    });
  }

  return renderEmailLayout({
    userId: state.userId,
    preheader: `Ротация площадок для 5★, микросайт в одном QR и ваш бренд. Код ${code} до ${until}`,
    title: `Год PRO за ${price} вместо ${list}`,
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Ваш QR-код уже работает в заведении и собирает сканирования. На бесплатном тарифе закрыта базовая задача: оценки фильтруются, а жалобы приходят вам. Если хочется больше отзывов на картах и больше пользы от каждого сканирования, пригодится тариф <strong>PRO</strong>.
      </p>
      ${card}
      <p style="margin:22px 0 10px;font-size:16px;font-weight:700;color:#111827;">Что изменится в ежедневной работе:</p>
      ${featureBlock(
        "📊 Аналитика, которая показывает, где теряются отзывы",
        "Конверсия из скана в отзыв, динамика по дням и часам, устройства и города — видно, какой стол, табличка или смена работает лучше, и где гости уходят, не оценив."
      )}
      ${featureBlock(
        "🗺️ Прокачка рейтинга сразу на всех площадках",
        "На бесплатном тарифе оценки 4–5★ ведут в одно место. В PRO работает умная ротация между Яндекс Картами, 2ГИС и Авито, а для каждой оценки от 1 до 5★ можно настроить свой сценарий и текст."
      )}
      ${featureBlock(
        "📱 Микросайт заведения в одном QR-коде",
        "Вместо отдельных табличек под меню, Wi‑Fi, визитку, чаевые и отзывы гость сканирует один код и сам выбирает нужный раздел. Меняйте позиции меню и ссылки в кабинете без перепечатки QR."
      )}
      ${featureBlock(
        "🎨 Ваш бренд без чужих логотипов и подарки за 5★",
        "Страница открывается в ваших фирменных цветах, с обложкой и логотипом заведения без подписи «Сделано в QrStars». Чтобы гости охотнее доходили до публикации отзыва, можно включить выдачу промокода на скидку или подарок."
      )}
      ${featureBlock(
        "📊 Понятная аналитика по сканам и конверсии",
        "Вы видите, сколько гостей доходят от сканирования до оценки, в какие дни и часы таблички работают активнее и с каких устройств заходят посетители."
      )}
      ${terms}
    `,
    cta: { label: `Подключить PRO за ${price}`, href: `${base}/dashboard/subscription` },
  });
}

/** Куда ведёт редирект, коротко для письма: `t.me/канал`, `site.ru/…`. */
export function shortRedirectTarget(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    const short = path && path.length <= 24 ? `${host}${path}` : path ? `${host}/…` : host;
    return short.length > 40 ? `${short.slice(0, 39)}…` : short;
  } catch {
    return null;
  }
}

function redirectOfferQrName(state: LifecycleUserState): string {
  const qr = state.topRedirectQr;
  const target = shortRedirectTarget(qr?.redirectUrl);
  if (target) return `QR-код на ${target}`;
  if (qr?.label) return `QR-код «${qr.label}»`;
  return "Ваш QR-код";
}

function scansPhrase(n: number): string {
  return `${n} ${pluralize(n, "раз", "раза", "раз")}`;
}

/** pro_offer_redirect: свой редирект набрал 10+ сканов, каждый гость видел экран QrStars. */
export function renderProOfferRedirectEmail(state: LifecycleUserState): string {
  const offer = proOfferOrNull(state);
  const base = getBaseUrl();
  const amountRub = offer ? offer.amountRub : PLAN_PRICING.PRO.yearlyRub;
  const price = formatRub(amountRub);
  const list = offer ? formatRub(offer.listAmountRub) : formatRub(PLAN_PRICING.PRO.yearlyRub);
  const monthlyEq = formatRub(Math.round(amountRub / 12));
  const until = offer ? formatMskDayMonth(offer.expiresAt) : "";
  const code = offer?.code ?? "";
  const qr = state.topRedirectQr;
  const scans = qr?.scansCount ?? 0;
  const qrName = escapeHtml(redirectOfferQrName(state));
  const sec = `${REDIRECT_INTERSTITIAL_SECONDS} ${pluralize(REDIRECT_INTERSTITIAL_SECONDS, "секунду", "секунды", "секунд")}`;
  const card = proOfferPromoCard({ code, price, list, monthlyEq, until });
  const terms = proOfferTermsFooter(code, price, list);
  const qrUrl = qr
    ? `${base}${projectQrPath(qr.establishmentId ?? UNASSIGNED_PROJECT_ID, qr.id)}`
    : `${base}/dashboard`;

  return renderEmailLayout({
    userId: state.userId,
    preheader: `${scansPhrase(scans)} гости ждали ${sec} на экране QrStars. В PRO переход сразу — ${price} за первый год, код до ${until}`,
    title: `Ваш QR отсканировали ${scansPhrase(scans)}`,
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        ${qrName} работает: его отсканировали уже <strong>${scansPhrase(scans)}</strong>. Значит, код где-то висит и люди им пользуются.
      </p>
      <p style="font-size:16px;color:#374151;">
        Но на бесплатном тарифе каждый из них сначала <strong>${sec} видит экран «Этот QR-код создан в QrStars»</strong> и только потом попадает на вашу ссылку. Первое, что видит ваш клиент, — чужой логотип и обратный отсчёт.
      </p>
      <p style="font-size:16px;color:#374151;">
        В PRO экрана нет: человек сканирует код и сразу оказывается у вас. Напечатанный QR перепечатывать не нужно, он начнёт работать по-новому сразу после оплаты.
      </p>
      ${card}
      <p style="margin:22px 0 10px;font-size:16px;font-weight:700;color:#111827;">Что ещё даст PRO этому коду:</p>
      ${bulletList([
        "<strong>Статистика переходов:</strong> сканы по дням и часам, города, iOS / Android — видно, какой носитель работает.",
        "<strong>Ссылку можно менять:</strong> как и сейчас, адрес меняется в кабинете без перепечатки.",
        "<strong>Микросайт на том же QR:</strong> если одной ссылки станет мало, код можно переключить на страницу с кнопками, прайсом и контактами.",
      ])}
      <p style="margin:16px 0 0;font-size:14px;color:#6b7280;">
        Посмотреть код и его статистику: <a href="${qrUrl}" style="color:#4f46e5;">открыть в кабинете</a>.
      </p>
      ${terms}
    `,
    cta: { label: `Убрать экран QrStars за ${price}`, href: `${base}/dashboard/subscription` },
  });
}

export function renderProOfferReminderEmail(state: LifecycleUserState): string {
  const offer = proOfferOrNull(state);
  const base = getBaseUrl();
  const amountRub = offer ? offer.amountRub : PLAN_PRICING.PRO.yearlyRub;
  const price = formatRub(amountRub);
  const list = offer ? formatRub(offer.listAmountRub) : formatRub(PLAN_PRICING.PRO.yearlyRub);
  const monthlyEq = formatRub(Math.round(amountRub / 12));
  const until = offer ? formatMskDayMonth(offer.expiresAt) : "";
  const code = offer?.code ?? "";
  const profile = state.sentCampaignKeys.has("pro_offer_redirect")
    ? "redirect"
    : resolveProOfferQrProfile(state.topQrMode);
  const card = proOfferPromoCard({ code, price, list, monthlyEq, until });

  const bulletsByProfile: Record<ProOfferQrProfile, string[]> = {
    review: [
      "<strong>Свой сценарий для каждой оценки:</strong> отдельные тексты и действия для 1–5★ — от вопроса «что улучшить?» до промокода за 5★.",
      "<strong>Отзывы там, где их не хватает:</strong> умная ротация оценок 4–5★ распределяет поток гостей между Яндекс Картами, 2ГИС и Авито.",
      "<strong>Один QR вместо стопки тейбл-тентов:</strong> микросайт объединяет меню, Wi‑Fi, визитку, чаевые и отзывы на одной странице.",
      "<strong>Чистый бренд и аналитика:</strong> оформление под ваш стиль без плашки QrStars, промокоды за 5★ и статистика конверсии по дням и часам.",
    ],
    redirect: [
      "<strong>Прямой переход без задержки:</strong> убирается 3-секундный промежуточный экран QrStars перед открытием вашей ссылки.",
      "<strong>Подробная аналитика переходов:</strong> статистика сканирований по дням, часам пик, городам и устройствам (iOS / Android) для оценки эффективности носителей.",
      "<strong>Микросайт на том же QR:</strong> возможность в любой момент переключить код с одной ссылки на страницу с кнопками соцсетей, визиткой, меню или файлом без перепечатки.",
      "<strong>White Label без чужих логотипов:</strong> все страницы открываются в фирменных цветах вашего бизнеса без плашки QrStars.",
    ],
    content: [
      "<strong>Микросайт в одном QR-коде:</strong> объедините меню, визитку, Wi‑Fi, файлы, чаевые и отзывы на одной странице с фирменной обложкой.",
      "<strong>Чистый бренд (White Label):</strong> ваш логотип и цвета без подписи «Сделано в QrStars» внизу экрана.",
      "<strong>Анкеты без лимита:</strong> ответы форм без ограничения в 50 в месяц, выгрузка в Excel и сводка по каждой анкете (+ синхронизация меню с iiko).",
      "<strong>Детальная аналитика и ротация отзывов:</strong> статистика сканов по дням, часам и устройствам, а также распределение оценок 5★ по площадкам.",
    ],
  };

  return renderEmailLayout({
    userId: state.userId,
    preheader: `Персональный код ${code} действует до ${until}. Годовой PRO за ${price} вместо ${list}`,
    title: `Через 2 дня закроется год PRO со скидкой`,
    bodyHtml: `
      <p style="font-size:16px;color:#374151;">${greeting(state)}</p>
      <p style="font-size:16px;color:#374151;">
        Напоминаем, что до <strong>${until}</strong> для вашего аккаунта открыта персональная цена на годовой тариф PRO: <strong>${price}</strong> вместо ${list}. После этой даты стоимость вернётся к стандартной.
      </p>
      ${card}
      <p style="margin:20px 0 8px;font-size:16px;font-weight:700;color:#111827;">Зачем переходить на PRO сейчас:</p>
      ${bulletList(bulletsByProfile[profile])}
      <p style="margin:18px 0 0;font-size:13px;color:#6b7280;">
        Код <strong>${code}</strong> привязан к этому аккаунту. Со следующего года действует стандартная цена (${list} в год). Это разовая оплата: автопродление включается, только если вы сами отметите его при оплате.
      </p>
    `,
    cta: { label: `Успеть подключить PRO за ${price}`, href: `${base}/dashboard/subscription` },
  });
}

export type LifecycleTemplateRenderer = (state: LifecycleUserState) => string;

export const LIFECYCLE_TEMPLATE_RENDERERS: Record<string, LifecycleTemplateRenderer> = {
  welcome: renderWelcomeEmail,
  no_establishment_d1: renderNoEstablishmentD1Email,
  no_establishment_d3: renderNoEstablishmentD3Email,
  no_qr_d1: renderNoQrD1Email,
  no_qr_d4: renderNoQrD4Email,
  no_scans_d2: renderNoScansD2Email,
  no_scans_d5: renderNoScansD5Email,
  no_reviews_d3: renderNoReviewsD3Email,
  connect_telegram_d2: renderConnectTelegramD2Email,
  feedback_d7: renderFeedbackD7Email,
  feedback_d90: renderFeedbackD90Email,
  feedback_d365: renderFeedbackD365Email,
  pro_hint_d14: renderProHintD14Email,
  pro_offer_d14: renderProOfferD14Email,
  pro_offer_reminder: renderProOfferReminderEmail,
  pro_offer_redirect: renderProOfferRedirectEmail,
};

export const LIFECYCLE_EMAIL_SUBJECTS: Record<
  string,
  string | ((state: LifecycleUserState) => string)
> = {
  welcome: "Добро пожаловать в QrStars — умные QR-коды для вашего бизнеса",
  no_establishment_d1: "3 минуты до первого QR-кода — начнём?",
  no_establishment_d3: "Получайте обратную связь до публикации отзыва",
  no_qr_d1: "Заведение готово — создайте первый QR-код",
  no_qr_d4: "Какой QR-код вам нужен: отзывы, меню или микролендинг?",
  no_scans_d2: (state) => NO_SCANS_D2[resolveNoScansProfile(state.topQrMode)].subject,
  no_scans_d5: (state) => NO_SCANS_D5[resolveNoScansProfile(state.topQrMode)].subject,
  no_reviews_d3: "Ваш QR-код уже сканируют — настройте сбор отзывов",
  connect_telegram_d2: "Подключите Telegram для уведомлений о жалобах",
  feedback_d7: "Как вам QrStars? Опрос займёт всего 30 секунд",
  feedback_d90: "3 месяца с QrStars — поделитесь опытом",
  feedback_d365: "Год с QrStars — как изменилась работа с отзывами?",
  feedback_launch: "Помогите нам сделать QrStars лучше — короткий опрос",
  pro_hint_d14: "Больше отзывов и ваш бренд с тарифом PRO",
  pro_offer_d14: (state) => {
    const offer = state.proIntroOffer;
    const price = offer ? formatRub(offer.amountRub) : formatRub(PLAN_PRICING.PRO.yearlyRub);
    const list = offer ? formatRub(offer.listAmountRub) : formatRub(PLAN_PRICING.PRO.yearlyRub);
    const until = offer ? formatMskDayMonth(offer.expiresAt) : "";
    const profile = resolveProOfferQrProfile(state.topQrMode);
    if (profile === "redirect") {
      return `Прямой переход по QR без экрана QrStars: PRO за ${price} вместо ${list} до ${until}`;
    }
    if (profile === "content") {
      return `Микросайт и ваш бренд без вотермарки: PRO за ${price} вместо ${list} до ${until}`;
    }
    return `Год PRO за ${price} вместо ${list}: ротация отзывов и микросайт, до ${until}`;
  },
  pro_offer_redirect: (state) => {
    const offer = state.proIntroOffer;
    const price = offer ? formatRub(offer.amountRub) : formatRub(PLAN_PRICING.PRO.yearlyRub);
    const scans = state.topRedirectQr?.scansCount ?? 0;
    return `Ваш QR отсканировали ${scansPhrase(scans)} — уберите экран QrStars за ${price}`;
  },
  pro_offer_reminder: (state) => {
    const offer = state.proIntroOffer;
    const price = offer ? formatRub(offer.amountRub) : formatRub(PLAN_PRICING.PRO.yearlyRub);
    const until = offer ? formatMskDayMonth(offer.expiresAt) : "";
    return `Осталось 2 дня: годовой PRO за ${price} до ${until}`;
  },
};
