import { Check, ChevronDown, Minus, Share, SquarePlus, WifiOff, X } from "lucide-react";

/**
 * Свёрнутое объяснение «Приложения на телефоне» для владельца: как выглядит у клиента (макеты экранов Android / iPhone),
 * что происходит без интернета и в каких браузерах работает. Встраивается в `SiteAppSettings`.
 */

type Kind = "microsite" | "card";

const SAMPLE: Record<Kind, { name: string; sub: string; tiles: string[]; icon: string; short: string; host: string }> = {
  microsite: {
    name: "Кофейня «Бобр»",
    sub: "Кофе и выпечка · с 8:00",
    tiles: ["Меню", "Wi‑Fi", "Отзыв", "Контакты"],
    icon: "☕",
    short: "Бобр",
    host: "bobr.qrstars.ru",
  },
  card: {
    name: "Сергей Петров",
    sub: "Электрик · Северный район",
    tiles: ["Позвонить", "WhatsApp", "Услуги", "Заявка"],
    icon: "⚡",
    short: "Сергей",
    host: "sergey.qrstars.ru",
  },
};

function Phone({ children, caption }: { children: React.ReactNode; caption: string }) {
  return (
    <figure className="flex w-[150px] shrink-0 flex-col items-center gap-2">
      <div className="relative h-[290px] w-[146px] overflow-hidden rounded-[24px] border-[5px] border-gray-800 bg-white shadow-lg">
        <div className="absolute left-1/2 top-1 z-10 h-2.5 w-12 -translate-x-1/2 rounded-full bg-gray-800" />
        {children}
      </div>
      <figcaption className="text-center text-xs leading-snug text-gray-600">{caption}</figcaption>
    </figure>
  );
}

function FakePage({ kind, dim = false }: { kind: Kind; dim?: boolean }) {
  const s = SAMPLE[kind];
  return (
    <div className={`h-full ${dim ? "opacity-40" : ""}`}>
      <div className="h-20 bg-gradient-to-br from-indigo-700 to-indigo-400" />
      <div className="-mt-5 ml-2.5 flex h-10 w-10 items-center justify-center rounded-xl border-2 border-white bg-indigo-900 text-base">
        {s.icon}
      </div>
      <div className="px-2.5 pt-1.5">
        <div className="text-[10px] font-bold text-gray-900">{s.name}</div>
        <div className="text-[7px] text-gray-500">{s.sub}</div>
        <div className="mt-2.5 grid grid-cols-2 gap-1">
          {s.tiles.map((t) => (
            <div key={t} className="rounded-md bg-gray-100 py-2.5 text-center text-[7px] font-medium text-gray-700">
              {t}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Offer({ kind, ios }: { kind: Kind; ios?: boolean }) {
  return (
    <div className="absolute inset-x-1.5 bottom-2.5 rounded-xl bg-white p-1.5 shadow-[0_4px_16px_rgba(0,0,0,0.25)]">
      <div className="flex items-center gap-1.5">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-900 text-[10px]">
          {SAMPLE[kind].icon}
        </div>
        <div className="min-w-0">
          <div className="text-[7px] font-bold text-gray-900">Добавьте на экран телефона</div>
          <div className="text-[6px] leading-tight text-gray-500">Откроется в одно касание, даже без интернета</div>
        </div>
      </div>
      <div className="mt-1 flex gap-1">
        <div className="flex-1 rounded bg-indigo-600 py-0.5 text-center text-[6px] font-semibold text-white">
          {ios ? "Как добавить" : "Установить"}
        </div>
        <div className="px-1 py-0.5 text-[6px] text-gray-500">Не сейчас</div>
      </div>
    </div>
  );
}

function HomeScreen({ kind }: { kind: Kind }) {
  const colors = ["bg-sky-500", "bg-green-500", "bg-rose-500", "bg-violet-500", "bg-orange-400", "bg-teal-500", "bg-yellow-500"];
  return (
    <div className="h-full bg-gradient-to-b from-indigo-900 via-purple-800 to-pink-700 px-2.5 pt-8">
      <div className="grid grid-cols-4 gap-x-1.5 gap-y-2.5">
        {colors.map((c) => (
          <div key={c} className="flex flex-col items-center gap-0.5">
            <div className={`h-6 w-6 rounded-[7px] ${c} opacity-80`} />
            <div className="h-0.5 w-5 rounded bg-white/40" />
          </div>
        ))}
        <div className="flex flex-col items-center gap-0.5">
          <div className="flex h-6 w-6 items-center justify-center rounded-[7px] bg-indigo-900 text-[11px] ring-2 ring-white">
            {SAMPLE[kind].icon}
          </div>
          <div className="text-[5px] font-medium text-white">{SAMPLE[kind].short}</div>
        </div>
      </div>
    </div>
  );
}

type Support = "yes" | "partial" | "no";

const BROWSERS: { where: string; support: Support; note: string }[] = [
  { where: "Android: Chrome, Samsung Internet, Edge", support: "yes", note: "кнопка «Установить», значок появляется сам" },
  { where: "iPhone и iPad: Safari, Chrome", support: "yes", note: "по подсказке «Поделиться → На экран „Домой“»" },
  {
    where: "Android: Яндекс Браузер, Firefox",
    support: "partial",
    note: "предложения нет, но можно вручную: меню браузера → «Добавить на главный экран»",
  },
  {
    where: "Внутри Telegram, VK, Instagram, MAX",
    support: "no",
    note: "оттуда добавить нельзя — клиенту нужно открыть ссылку в браузере",
  },
];

function SupportIcon({ value }: { value: Support }) {
  if (value === "yes") return <Check className="h-4 w-4 text-green-600" />;
  if (value === "partial") return <Minus className="h-4 w-4 text-amber-500" />;
  return <X className="h-4 w-4 text-red-500" />;
}

export default function SiteAppGuide({ kind = "microsite" }: { kind?: Kind }) {
  const what = kind === "card" ? "визитку" : "сайт";
  return (
    <details className="group mt-3 rounded-lg border border-gray-200 bg-gray-50">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-gray-800 [&::-webkit-details-marker]:hidden">
        Как это выглядит у клиентов и где работает
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-gray-200 px-3 pb-4 pt-3 text-sm text-gray-700">
        <p>
          Это не приложение из App Store или Google Play: ничего скачивать и публиковать не нужно. Браузер клиента
          запоминает ваш{kind === "card" ? "у" : ""} {what} и ставит значок на экран — открывается как приложение, без
          адресной строки.
        </p>

        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
          <Phone caption="1. Клиент второй раз открывает страницу — внизу предложение">
            <div className="relative h-full">
              <FakePage kind={kind} />
              <Offer kind={kind} />
            </div>
          </Phone>
          <Phone caption="2. Android: «Установить» в окне браузера">
            <div className="relative h-full">
              <FakePage kind={kind} dim />
              <div className="absolute inset-x-0 bottom-0 rounded-t-xl bg-white p-2.5 shadow-2xl">
                <div className="flex items-center gap-1.5">
                  <div className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-900 text-[10px]">
                    {SAMPLE[kind].icon}
                  </div>
                  <div>
                    <div className="text-[8px] font-bold text-gray-900">Установить приложение?</div>
                    <div className="text-[6px] text-gray-500">{SAMPLE[kind].host}</div>
                  </div>
                </div>
                <div className="mt-2.5 flex justify-end gap-3 text-[7px] font-semibold text-sky-700">
                  <span>Отмена</span>
                  <span>Установить</span>
                </div>
              </div>
            </div>
          </Phone>
          <Phone caption="2. iPhone: подсказка, куда нажать">
            <div className="relative h-full">
              <FakePage kind={kind} dim />
              <div className="absolute inset-x-0 bottom-0 rounded-t-xl bg-gray-100 p-2.5 shadow-2xl">
                <div className="mb-1.5 text-[7px] font-bold text-gray-900">Как добавить на iPhone</div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1 rounded-md bg-white p-1 text-[6px] text-gray-700">
                    <Share className="h-2.5 w-2.5 text-sky-600" /> «Поделиться» внизу экрана
                  </div>
                  <div className="flex items-center gap-1 rounded-md bg-white p-1 text-[6px] text-gray-700">
                    <SquarePlus className="h-2.5 w-2.5" /> «На экран „Домой“»
                  </div>
                  <div className="flex items-center gap-1 rounded-md bg-white p-1 text-[6px] text-gray-700">
                    <Check className="h-2.5 w-2.5 text-green-600" /> «Добавить»
                  </div>
                </div>
              </div>
            </div>
          </Phone>
          <Phone caption={`3. На экране — значок с вашим ${kind === "card" ? "фото или логотипом" : "логотипом"}`}>
            <HomeScreen kind={kind} />
          </Phone>
          <Phone caption="4. Нет интернета — открывается последняя загруженная версия">
            <div className="relative h-full">
              <div className="flex items-center justify-center gap-1 bg-gray-800 pb-1 pt-4 text-[6px] text-white">
                <WifiOff className="h-2 w-2" /> Нет интернета · данные от 8 дек, 14:20
              </div>
              <FakePage kind={kind} />
            </div>
          </Phone>
        </div>

        <ul className="list-disc space-y-1 pl-5">
          <li>
            Предложение появляется со второго захода и только на главной; «Не сейчас» прячет его на 30 дней. На
            компьютере не показывается.
          </li>
          <li>
            Поменяли {kind === "card" ? "услуги или цены" : "меню или цены"} — у клиента обновится при следующем
            открытии с интернетом, переустанавливать не нужно.
          </li>
          <li>Без интернета можно смотреть, но не отправить заявку, жалобу или заказ.</li>
          <li>Уведомления на телефон клиенту не приходят.</li>
        </ul>

        <div>
          <p className="mb-1.5 font-medium text-gray-900">Где работает</p>
          <ul className="space-y-1.5">
            {BROWSERS.map((b) => (
              <li key={b.where} className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0">
                  <SupportIcon value={b.support} />
                </span>
                <span>
                  <span className="font-medium text-gray-900">{b.where}</span> — {b.note}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-500">
            Обычная камера телефона открывает QR в Safari (iPhone) или Chrome (Android) — то есть у большинства клиентов
            всё работает.
          </p>
        </div>
      </div>
    </details>
  );
}
