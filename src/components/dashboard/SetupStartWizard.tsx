"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Card from "@/components/ui/Card";
import { downloadQrCode, QR_EXPORT_SIZE } from "@/lib/qr-download";
import { qrPreviewDataUrl } from "@/lib/qr-preview";
import {
  isBuiltInQrStyleTemplateId,
  type QrStyleTemplateSource,
  qrStylePresetTemplateId,
} from "@/lib/qr-code-templates";
import { scanUrlForCode, quotedEstablishmentName } from "@/lib/utils";
import { trackEvent } from "@/lib/track-event";
import {
  checkTwoGisInput,
  extractPastedUrl,
  isYandexMapsLink,
  utmPointsToTwoGis,
} from "@/lib/two-gis-url";
import { parseRequestedPlanParam, type RegistrationUtm } from "@/lib/registration-utm";
import { PLAN_PRICING, formatRub } from "@/lib/plans";
import {
  orderSetupIntents,
  parseSetupIntentParam,
  parseSetupUtmContext,
  resolveAutoSelectedIntent,
  type SetupIntentId,
} from "@/lib/setup-utm-intent";
import {
  normalizeYandexMapsUrl,
} from "@/lib/yandex-maps-url";
import YandexMapsUrlHelper from "@/components/dashboard/YandexMapsUrlHelper";
import LandingProPaywall from "@/components/dashboard/LandingProPaywall";
import YandexMapsOrgConfirm, {
  type YandexMapsOrgConfirmHandle,
} from "@/components/dashboard/YandexMapsOrgConfirm";
import {
  inferIndustryFromUtm,
  industryQrStylePreset,
  isHorecaIndustry,
  parseEstablishmentIndustry,
  type EstablishmentIndustry,
} from "@/lib/establishment-industry";
import {
  LEGAL_REQUISITES_HINT,
  LEGAL_REQUISITES_INCOMPLETE,
  LEGAL_REQUISITES_READY,
} from "@/lib/pd-consent";
import { SETUP_GUIDE_DISMISS_KEY } from "@/lib/setup-wizard-path";
import {
  projectCardPath,
  projectFormsPath,
  projectHomePath,
  projectPagePath,
  projectQrNewPath,
  projectQrPath,
  projectQrcodesPath,
} from "@/lib/project-routes";
import { MASTER_PROFESSION_SUGGESTIONS, maxHref, phoneDigits, telegramInputError } from "@/lib/business-card";
import TaplinkImportPanel, {
  type TaplinkImportedCard,
  type TaplinkImportResult,
} from "@/components/dashboard/TaplinkImportPanel";
import { TEMPLATE_ROUTES } from "@/lib/template-routes";
import {
  Store,
  MapPin,
  QrCode,
  CheckCircle2,
  Check,
  Bell,
  MessageCircle,
  ExternalLink,
  Download,
  ArrowRight,
  Sparkles,
  Star,
  LayoutGrid,
  ChevronLeft,
  ChevronDown,
  ArrowUpRight,
  Palette,
  UtensilsCrossed,
  Crown,
  Copy,
  LifeBuoy,
  LogOut,
  Contact,
  Share2,
  type LucideIcon,
  Printer,
  ClipboardList,
  AlertTriangle,
  CalendarDays,
} from "lucide-react";
import { FORM_PRESETS } from "@/lib/form-config";
import { EVENT_LIMITS, EVENT_TEMPLATES, getEventTemplate, type EventTemplateId } from "@/lib/setup-starter-event";
import { REDIRECT_INTERSTITIAL_SECONDS, redirectTargetLabel } from "@/lib/redirect-interstitial";
import { projectNameFromUrl } from "@/lib/redirect-project-name";
import SetupDesignPicker from "@/components/dashboard/SetupDesignPicker";
import SetupProOffer from "@/components/dashboard/SetupProOffer";
import { setupProOfferForIntent } from "@/lib/setup-pro-offer";
import MapReviewHint from "@/components/dashboard/MapReviewHint";
import { detectMapReviewLink, type MapReviewPlatform } from "@/lib/map-review-link";
import { takeRegisterDraft } from "@/lib/register-draft";
import SetupQuickCreate, { type QuickMode } from "@/components/dashboard/SetupQuickCreate";
import { signOutTo } from "@/lib/sign-out-client";

/** file / wifi — только из блока «Просто QR-код» сверху, карточек в сетке у них нет. */
export type SetupIntent = "reviews" | "landing" | "redirect" | "menu" | "card" | "form" | "file" | "wifi" | "event";

const REDIRECT_INSTANT_FEATURE = "Мгновенный переход по вашей ссылке при сканировании";
const REDIRECT_FREE_FEATURE = "Переход через короткий экран QrStars (на PRO — мгновенно)";

function intentFeatures(option: (typeof INTENT_OPTIONS)[number], paid: boolean): string[] {
  if (option.id !== "redirect" || paid) return option.features;
  return option.features.map((f) => (f === REDIRECT_INSTANT_FEATURE ? REDIRECT_FREE_FEATURE : f));
}

const INTENT_OPTIONS: {
  id: SetupIntentId;
  title: string;
  tagline: string;
  icon: LucideIcon;
  accent: string;
  iconWrap: string;
  features: string[];
  paid?: boolean;
}[] = [
  {
    id: "reviews",
    title: "Умный сбор отзывов",
    tagline: "Защита репутации на картах",
    icon: Star,
    accent: "hover:border-amber-300 hover:shadow-amber-100/80 group-hover:ring-amber-200",
    iconWrap: "bg-gradient-to-br from-amber-100 to-orange-50 text-amber-700 ring-amber-200/60",
    features: [
      "Гость ставит оценку 1–5★ сразу после сканирования",
      "4–5★ — предлагаем оставить отзыв на Яндекс.Картах или в 2GIS",
      "1–3★ — жалоба отправляется вам, а не в открытый доступ",
      "Все оценки и отзывы сохраняются в личном кабинете",
      "Уведомления о новых отзывах в Telegram, MAX или на email",
      "На тарифе PRO: свои сценарии, несколько площадок сразу и Авито",
    ],
  },
  {
    id: "menu",
    title: "QR-меню",
    tagline: "Электронное меню по QR-коду",
    icon: UtensilsCrossed,
    accent: "hover:border-rose-300 hover:shadow-rose-100/80 group-hover:ring-rose-200",
    iconWrap: "bg-gradient-to-br from-rose-100 to-orange-50 text-rose-700 ring-rose-200/60",
    features: [
      "Гость сканирует QR и сразу видит меню на телефоне",
      "Категории, цены и описания — редактируются в личном кабинете",
      "Можно включить корзину и приём заказов (PRO)",
      "Подходит для кафе, ресторанов и баров",
      "Позже можно добавить отзывы или микросайт (PRO)",
    ],
  },
  {
    id: "card",
    title: "QR-визитка",
    tagline: "Для мастера, специалиста или фрилансера",
    icon: Contact,
    accent: "hover:border-sky-300 hover:shadow-sky-100/80 group-hover:ring-sky-200",
    iconWrap: "bg-gradient-to-br from-sky-100 to-cyan-50 text-sky-700 ring-sky-200/60",
    features: [
      "Клиент сканирует QR и сразу звонит или пишет в WhatsApp / Telegram",
      "«Сохранить контакт» — ваш номер остаётся в телефоне клиента",
      "Услуги и цены, район выезда, фото, ссылка на отзывы",
      "Заявки с визитки приходят вам на почту или в мессенджер",
      "Бесплатно, без ограничения по времени",
    ],
  },
  {
    id: "landing",
    title: "Микросайт",
    tagline: "Визитка, ссылки и разделы — для бизнеса, доклада или видео",
    icon: LayoutGrid,
    paid: true,
    accent: "hover:border-indigo-400 hover:shadow-indigo-100/80 group-hover:ring-indigo-300",
    iconWrap: "bg-gradient-to-br from-indigo-100 to-violet-50 text-indigo-700 ring-indigo-200/60",
    features: [
      "Мобильная страница из блоков: контакты, ссылки, материалы",
      "Подходит кафе, спикерам конференций и авторам видео",
      "Сбор отзывов, меню и Wi-Fi можно включить рядом",
      "Простой визуальный редактор — справится каждый",
      "Позже можно создать отдельные QR-коды для каждого блока",
    ],
  },
  {
    id: "event",
    title: "Мероприятие",
    tagline: "Конференция, мастер-класс, вечеринка, концерт",
    icon: CalendarDays,
    paid: true,
    accent: "hover:border-fuchsia-300 hover:shadow-fuchsia-100/80 group-hover:ring-fuchsia-200",
    iconWrap: "bg-gradient-to-br from-fuchsia-100 to-pink-50 text-fuchsia-700 ring-fuchsia-200/60",
    features: [
      "Страница мероприятия: дата, место, программа, спикеры",
      "Регистрация гостей — заявки в кабинете, Telegram, MAX или на почту",
      "Место открывается на картах в один клик",
      "Программу можно поменять в любой момент — QR остаётся тем же",
      "С компьютера — полноценный сайт мероприятия",
    ],
  },
  {
    id: "form",
    title: "Анкета / форма",
    tagline: "Опрос, запись, регистрация, участие в акции",
    icon: ClipboardList,
    accent: "hover:border-violet-300 hover:shadow-violet-100/80 group-hover:ring-violet-200",
    iconWrap: "bg-gradient-to-br from-violet-100 to-fuchsia-50 text-violet-700 ring-violet-200/60",
    features: [
      "Гость сканирует QR и заполняет форму на телефоне — без приложений",
      "Готовые шаблоны: опрос гостей, запись, регистрация, акция, вакансия",
      "Варианты ответа, оценка звёздами, шкала 0–10, дата, телефон",
      "Ответы — в кабинете и сразу в Telegram, MAX или на почту",
      "Бесплатно: до 50 ответов в месяц",
    ],
  },
  {
    id: "redirect",
    title: "Прямая ссылка (редирект)",
    tagline: "Перенаправление на ваш сайт или соцсеть",
    icon: ArrowUpRight,
    accent: "hover:border-emerald-300 hover:shadow-emerald-100/80 group-hover:ring-emerald-200",
    iconWrap: "bg-gradient-to-br from-emerald-100 to-teal-50 text-emerald-700 ring-emerald-200/60",
    features: [
      REDIRECT_INSTANT_FEATURE,
      "Ссылку можно менять в любой момент — без перепечатки QR",
      "Подходит для сайта, Telegram-канала, соцсетей или приложения",
      "Встроенный конструктор дизайна: цвета, логотип, форма QR",
      "Позже можно переключить на визитку или сбор отзывов",
    ],
  },
];

function SetupWizardShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen w-full max-w-full overflow-hidden bg-slate-50 flex items-center justify-center px-4 py-10 sm:py-14">
      <div
        className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-indigo-200/40 blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute bottom-0 right-0 h-72 w-72 translate-x-1/3 rounded-full bg-violet-200/30 blur-3xl"
        aria-hidden
      />
      <div className="relative w-full">{children}</div>
    </div>
  );
}

function WizardStepper({ labels, current }: { labels: string[]; current: number }) {
  return (
    <ol
      className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 text-xs text-gray-500"
      aria-label={`Шаг ${current + 1} из ${labels.length}`}
    >
      {labels.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-1.5">
            {i > 0 && <span className="text-gray-300" aria-hidden>→</span>}
            <span
              className={`flex items-center gap-1 rounded-full border bg-white px-2 py-1 ${
                active
                  ? "border-indigo-200 text-indigo-700"
                  : done
                    ? "border-green-200 text-green-700"
                    : "text-gray-400"
              }`}
              aria-current={active ? "step" : undefined}
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                  active
                    ? "bg-indigo-600 text-white"
                    : done
                      ? "bg-green-600 text-white"
                      : "bg-gray-200 text-gray-600"
                }`}
              >
                {done ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
              </span>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Запасной выход из мастера: поддержка (страница доступна без проекта) и выход из аккаунта. */
function WizardFooter() {
  return (
    <p className="flex items-center justify-center gap-4 text-sm text-slate-500">
      <Link href="/dashboard/support" className="inline-flex items-center gap-1 hover:text-indigo-600">
        <LifeBuoy className="h-4 w-4" />
        Поддержка
      </Link>
      <span className="text-slate-300" aria-hidden>·</span>
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-indigo-600"
        onClick={() => void signOutTo("/login")}
      >
        <LogOut className="h-4 w-4" />
        Выйти
      </button>
    </p>
  );
}

function IntentOptionCard({
  option,
  onSelect,
  recommended = false,
  secondary = false,
  paid = false,
}: {
  option: (typeof INTENT_OPTIONS)[number];
  onSelect: () => void;
  recommended?: boolean;
  secondary?: boolean;
  paid?: boolean;
}) {
  const Icon = option.icon;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative flex h-full flex-col rounded-2xl border bg-white/90 p-5 sm:p-6 text-left shadow-sm backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${
        recommended
          ? "border-amber-300 ring-2 ring-amber-200/80 shadow-amber-100/80"
          : secondary
            ? "border-slate-200/70 opacity-90 hover:opacity-100"
            : "border-slate-200/90"
      } ${option.accent}`}
    >
      {recommended && (
        <span className="absolute -top-2.5 left-4 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm">
          Рекомендуем
        </span>
      )}
      {option.paid && (
        <span className="absolute -top-2.5 right-4 inline-flex items-center gap-0.5 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm">
          <Crown className="h-3 w-3" />
          PRO
        </span>
      )}
      <div className="mb-3 sm:mb-4 flex items-start gap-3">
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ring-1 ${option.iconWrap}`}
        >
          <Icon className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <div className="min-w-0 pt-0.5">
          <h2 className="text-base font-bold text-slate-900 leading-snug">{option.title}</h2>
          <p className="mt-0.5 text-sm font-medium text-slate-500 sm:text-xs">{option.tagline}</p>
          {option.id === "reviews" && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm sm:text-xs font-medium leading-snug text-amber-900">
              Нужна ссылка на карточку в Яндекс.Картах или 2GIS
            </p>
          )}
        </div>
      </div>
      {/* На телефоне карточка — заголовок, слоган и CTA; подробности с sm+. */}
      <ul className="mb-5 hidden flex-1 space-y-2 sm:block">
        {intentFeatures(option, paid).slice(0, 3).map((feature) => (
          <li key={feature} className="flex items-start gap-2 text-xs leading-relaxed text-slate-600">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" strokeWidth={2.5} />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 transition group-hover:gap-2">
        Выбрать
        <ArrowRight className="h-4 w-4" />
      </span>
    </button>
  );
}

type Step = "org" | "intent" | "form" | "success";

export type SetupEstablishmentOption = {
  id: string;
  name: string;
  yandexMapsUrl: string | null;
  twoGisUrl?: string | null;
  phone: string | null;
  legalName: string | null;
  inn: string | null;
  industry: string | null;
  businessCardId?: string | null;
  /** false — чужой проект (доступ команды): PRO там зависит от подписки владельца. */
  isOwn?: boolean;
};

interface SetupStartWizardProps {
  /** Повторный просмотр мастера без создания проекта (для отладки). */
  rerun?: boolean;
  existingEstablishments?: SetupEstablishmentOption[];
  canAddNewEstablishment?: boolean;
  hasPaidFeatures?: boolean;
  /** UTM из User.registrationUtm, если в URL нет меток. */
  initialRegistrationUtm?: RegistrationUtm | null;
  /** Имя и телефон с регистрации — подставляются в форму QR-визитки, чтобы не спрашивать дважды. */
  ownerName?: string;
  ownerPhone?: string;
  /** «Новый QR» из проекта (`?project=`): проект выбран, мастер открывается на сценариях. */
  initialProjectId?: string | null;
}

export default function SetupStartWizard({
  rerun = false,
  existingEstablishments = [],
  canAddNewEstablishment = true,
  hasPaidFeatures = false,
  initialRegistrationUtm = null,
  ownerName = "",
  ownerPhone = "",
  initialProjectId = null,
}: SetupStartWizardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedPlan = parseRequestedPlanParam(searchParams.get("plan"));
  const utmCampaign =
    searchParams.get("utm_campaign") ?? initialRegistrationUtm?.utm_campaign ?? null;
  const utmContent =
    searchParams.get("utm_content") ?? initialRegistrationUtm?.utm_content ?? null;
  const utmTerm =
    searchParams.get("utm_term") ?? initialRegistrationUtm?.utm_term ?? null;
  const inferredIndustry = useMemo(
    () => inferIndustryFromUtm(utmCampaign, utmContent, utmTerm),
    [utmCampaign, utmContent, utmTerm]
  );
  const preselectedProject =
    !rerun && initialProjectId
      ? existingEstablishments.find((e) => e.id === initialProjectId) ?? null
      : null;
  const [industry, setIndustry] = useState<EstablishmentIndustry | null>(() =>
    preselectedProject ? parseEstablishmentIndustry(preselectedProject.industry) : inferredIndustry
  );
  const utmContext = useMemo(() => {
    return parseSetupUtmContext(utmCampaign, utmContent);
  }, [utmCampaign, utmContent]);
  const requestedIntent = useMemo(
    () => parseSetupIntentParam(searchParams.get("intent")),
    [searchParams]
  );
  const autoSelectedIntent = useMemo(
    () => requestedIntent ?? resolveAutoSelectedIntent(utmCampaign, utmContent),
    [requestedIntent, utmCampaign, utmContent]
  );
  const visibleIntentOptions = useMemo(() => {
    const ids = orderSetupIntents(
      INTENT_OPTIONS.map((o) => o.id),
      utmContext.hint
    );
    const options = ids
      .map((id) => INTENT_OPTIONS.find((o) => o.id === id))
      .filter((o): o is (typeof INTENT_OPTIONS)[number] => Boolean(o));
    const visible = utmContext.hideRedirect
      ? options.filter((o) => o.id !== "redirect")
      : options;
    if (industry && !isHorecaIndustry(industry)) {
      const ordered = [...visible.filter((o) => o.id !== "menu"), ...visible.filter((o) => o.id === "menu")];
      return industry === "SERVICES"
        ? [...ordered.filter((o) => o.id === "card"), ...ordered.filter((o) => o.id !== "card")]
        : ordered;
    }
    return visible;
  }, [industry, utmContext]);
  const hasExistingOrgs = existingEstablishments.length > 0 && !rerun;
  const isFirstLaunch = existingEstablishments.length === 0 && !rerun;
  const stepLabels = hasExistingOrgs
    ? ["Проект", "Сценарий", "Данные", "Готовый QR"]
    : ["Сценарий", "Данные", "Готовый QR"];
  const stepIndex = (s: Step): number => {
    const base = hasExistingOrgs ? 1 : 0;
    if (s === "org") return 0;
    if (s === "intent") return base;
    if (s === "form") return base + 1;
    return base + 2;
  };
  const paidFeatures = hasPaidFeatures;
  const [landingPaywallOpen, setLandingPaywallOpen] = useState(
    () =>
      (autoSelectedIntent === "landing" || autoSelectedIntent === "event") &&
      !hasPaidFeatures &&
      !rerun &&
      !(existingEstablishments.length > 0 && !rerun)
  );
  const [step, setStepState] = useState<Step>(() => {
    if (preselectedProject) return "intent";
    if (hasExistingOrgs) return "org";
    if ((autoSelectedIntent === "landing" || autoSelectedIntent === "event") && !hasPaidFeatures && !rerun) return "intent";
    if (autoSelectedIntent) return "form";
    return "intent";
  });
  const [orgMode, setOrgMode] = useState<"existing" | "new" | null>(() =>
    preselectedProject ? "existing" : null
  );
  const [selectedEstablishmentId, setSelectedEstablishmentId] = useState<string | null>(
    () => preselectedProject?.id ?? null
  );
  const [intent, setIntent] = useState<SetupIntent | null>(() =>
    preselectedProject ? null : autoSelectedIntent
  );
  const [formPresetId, setFormPresetId] = useState<string>(() => {
    // `?preset=event_registration` — со страницы «Регистрация на мероприятие».
    const fromUrl = searchParams.get("preset");
    return fromUrl && FORM_PRESETS.some((p) => p.id === fromUrl) ? fromUrl : "guest_survey";
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  /** Сервер отказал во второй визитке: проект с уже созданной визиткой — ведём в её редактор. */
  const [cardEditorProjectId, setCardEditorProjectId] = useState<string | null>(null);
  const [yandexUrlFieldError, setYandexUrlFieldError] = useState("");
  // Площадка для 4–5★ на FREE: одна, Яндекс или 2GIS. Со статей/рекламы про 2GIS — сразу 2GIS.
  const [reviewPlatform, setReviewPlatform] = useState<"yandex" | "2gis">(() =>
    utmPointsToTwoGis(utmCampaign, utmContent, utmTerm) ? "2gis" : "yandex"
  );
  const [twoGisFieldError, setTwoGisFieldError] = useState("");
  /** Ссылка не на карточку 2GIS или на другой сайт: показываем предупреждение, владелец может сохранить. */
  const [twoGisWarning, setTwoGisWarning] = useState("");
  /** Ввод, для которого владелец нажал «Всё равно сохранить» (ref — чтобы сразу запустить создание). */
  const twoGisAcceptedRef = useRef<string | null>(null);
  const [yandexConfirmedUrl, setYandexConfirmedUrl] = useState<string | null>(null);
  const [yandexPreviewReady, setYandexPreviewReady] = useState(false);
  const [requisitesOpen, setRequisitesOpen] = useState(false);
  const yandexCheckRef = useRef<YandexMapsOrgConfirmHandle>(null);
  const creatingRef = useRef(false);
  const [qrImageUrl, setQrImageUrl] = useState("");
  const [guestPreviewOpened, setGuestPreviewOpened] = useState(false);
  const [scanUrlCopied, setScanUrlCopied] = useState(false);

  const [form, setForm] = useState({
    name: "",
    qrLabel: "",
    yandexMapsUrl: "",
    twoGisUrl: "",
    phone: "",
    redirectUrl: "",
    legalName: "",
    inn: "",
  });
  const [telegramTouched, setTelegramTouched] = useState(false);
  const [cardForm, setCardForm] = useState({
    profession: "",
    whatsappSame: true,
    telegram: "",
    maxUrl: "",
    serviceArea: "",
  });
  const [eventForm, setEventForm] = useState<{
    template: EventTemplateId;
    date: string;
    place: string;
    about: string;
    program: string;
    people: string;
  }>({ template: "conference", date: "", place: "", about: "", program: "", people: "" });
  const [cardLinkShared, setCardLinkShared] = useState(false);
  // «Просто QR на ссылку» прямо на экране выбора: ссылка → сразу готовый QR, без второй формы.
  const quickSubmitPending = useRef(false);
  /** Ссылка Яндекс Карт подставлена — сразу проверяем карточку, человеку остаётся «Да, это мы». */
  const yandexAutoCheckPending = useRef(false);
  /** Создание уже запускали здесь: проект на сервере — наш, а не признак устаревшей страницы. */
  const createStartedRef = useRef(false);
  /** Черновик с `/register`: ссылка и стиль, выбранные до регистрации. */
  const draftHandled = useRef(false);
  const draftStyleRef = useRef<string | null>(null);
  const [draftLink, setDraftLink] = useState("");
  // Импорт с Taplink: имя, телефон и мессенджеры — в поля мастера, остальное уходит в quick-start.
  const taplinkParam = searchParams.get("taplink")?.trim() ?? "";
  const [taplinkCard, setTaplinkCard] = useState<TaplinkImportedCard | null>(null);
  const applyTaplinkImport = ({ card }: TaplinkImportResult) => {
    setTaplinkCard(card);
    setForm((prev) => ({
      ...prev,
      name: card.fullName || prev.name,
      phone: card.phone || prev.phone,
    }));
    setCardForm((prev) => ({
      ...prev,
      profession: card.title || prev.profession,
      telegram: card.telegram || prev.telegram,
      maxUrl: card.maxUrl || prev.maxUrl,
      serviceArea: prev.serviceArea || card.address || "",
      whatsappSame: card.whatsapp
        ? phoneDigits(card.whatsapp) === phoneDigits(card.phone || form.phone)
        : prev.whatsappSame,
    }));
  };
  const cardOwnerPrefilled = useRef(false);
  useEffect(() => {
    if (intent !== "card" || cardOwnerPrefilled.current) return;
    cardOwnerPrefilled.current = true;
    setForm((prev) => ({
      ...prev,
      name: prev.name || ownerName.trim(),
      phone: prev.phone || ownerPhone.trim(),
    }));
  }, [intent, ownerName, ownerPhone]);

  const [result, setResult] = useState<{
    establishment?: { id: string; name: string };
    qrcode: {
      id: string;
      code: string;
      qrStyleTemplateId?: string | null;
      /** Свой стиль (из генератора) — среди встроенных его нет. */
      qrStyleTemplate?: QrStyleTemplateSource | null;
      /** Сценарий «Анкета»: созданная форма — для перехода в её редактор. */
      formId?: string | null;
    };
    intent: SetupIntent;
    /** QR привязан к уже существующему меню проекта — демо-блюд нет. */
    menuReused?: boolean;
    /** Переезд с Taplink: персональная цена PRO на год (код уже привязан к аккаунту). */
    taplinkOffer?: { amountRub: number; listAmountRub: number; expiresAt: string };
  } | null>(null);

  const intentViewedSent = useRef(false);
  const autoIntentHandled = useRef(false);
  useEffect(() => {
    if (intentViewedSent.current) return;
    intentViewedSent.current = true;
    trackEvent("setup.intent_viewed");
  }, []);

  // Мастер мог открыться из кэша браузера (кнопка «назад» после создания проекта) в режиме
  // «первый запуск», хотя проект уже есть: шаг выбора проекта пропускался, и форма
  // заканчивалась отказом по лимиту тарифа. Сверяемся с сервером и перезагружаем страницу.
  useEffect(() => {
    if (rerun || existingEstablishments.length > 0) return;
    let cancelled = false;
    fetch("/api/establishments")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { establishments?: unknown[] } | null) => {
        if (cancelled || !data?.establishments?.length) return;
        // Проект создан только что в этом же мастере — это не устаревшая страница.
        if (creatingRef.current || createStartedRef.current) return;
        window.location.reload();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // Проверка один раз при открытии мастера.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeStep = (next: Step) => {
    if (next !== "form") setYandexPreviewReady(false);
    setStepState(next);
  };

  const selectedEstablishment = selectedEstablishmentId
    ? existingEstablishments.find((e) => e.id === selectedEstablishmentId) ?? null
    : null;
  const usingExistingOrg = orgMode === "existing" && !!selectedEstablishment;
  const existingCardProject = existingEstablishments.find((e) => e.businessCardId) ?? null;
  const existingHasReviewPlatform = Boolean(
    selectedEstablishment?.yandexMapsUrl || selectedEstablishment?.twoGisUrl
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await createFromForm();
  };

  const reportFormFailure = (
    failedIntent: SetupIntent | null,
    stage: "client" | "server" | "network",
    message: string,
    status?: number,
    /** Что ввели (только публичные ссылки на карточки) — чтобы понять, что не проходит проверку. */
    input?: string,
  ) => {
    trackEvent("setup.form_failed", {
      intent: failedIntent,
      stage,
      error: message.slice(0, 200),
      status,
      input: input ? input.trim().slice(0, 200) : undefined,
    });
  };

  const createFromForm = async (confirmedYandex?: string | null, orgName?: string) => {
    if (!intent || loading || creatingRef.current) return;

    const confirmed = confirmedYandex ?? yandexConfirmedUrl;
    // Название не вписали — берём с подтверждённой карточки Яндекс Карт.
    const projectName = form.name.trim() || (intent === "reviews" ? orgName?.trim().slice(0, 100) ?? "" : "");
    if (projectName && !form.name.trim()) setForm((prev) => ({ ...prev, name: projectName }));
    const reviewsNeedLink =
      intent === "reviews" && (!usingExistingOrg || !existingHasReviewPlatform);
    const yandexRequired = reviewsNeedLink && reviewPlatform === "yandex";
    if (reviewsNeedLink && reviewPlatform === "2gis") {
      if (isYandexMapsLink(form.twoGisUrl)) {
        // Вставили ссылку Яндекс.Карт в поле 2GIS — переключаем площадку, ссылку переносим.
        const yandexUrl = extractPastedUrl(form.twoGisUrl);
        setError("");
        setReviewPlatform("yandex");
        setForm({ ...form, twoGisUrl: "", yandexMapsUrl: yandexUrl });
        setTwoGisFieldError("");
        setTwoGisWarning("");
        setYandexUrlFieldError(
          "Это ссылка Яндекс.Карт — переключили площадку. Нажмите «Проверить ссылку» и подтвердите организацию."
        );
        reportFormFailure(intent, "client", "yandex_link_in_2gis_field", undefined, form.twoGisUrl);
        return;
      }
      const twoGisCheck = checkTwoGisInput(form.twoGisUrl);
      if (!twoGisCheck.ok) {
        setError("");
        setTwoGisFieldError(twoGisCheck.error);
        reportFormFailure(intent, "client", twoGisCheck.error, undefined, form.twoGisUrl);
        return;
      }
      if (twoGisCheck.warning && twoGisAcceptedRef.current !== form.twoGisUrl) {
        setError("");
        setTwoGisWarning(twoGisCheck.warning);
        trackEvent("setup.link_warning", {
          intent,
          reason: twoGisCheck.reason,
          accepted: false,
          input: form.twoGisUrl.trim().slice(0, 200),
        });
        return;
      }
    }
    if (yandexRequired) {
      const rawYandex = (confirmed || form.yandexMapsUrl).trim();
      if (!rawYandex) {
        const msg =
          "Укажите ссылку на карточку в Яндекс.Картах. Если карточки нет — вернитесь и выберите прямую ссылку или визитку.";
        setYandexUrlFieldError(msg);
        setError("");
        reportFormFailure(intent, "client", msg);
        return;
      }
      if (!confirmed) {
        setYandexUrlFieldError("Нажмите «Проверить ссылку», затем подтвердите организацию.");
        setError("");
        reportFormFailure(intent, "client", "yandex_not_confirmed");
        return;
      }
    }

    if (intent === "card") {
      if (!form.name.trim() && !(usingExistingOrg && selectedEstablishment?.businessCardId)) {
        setError("Укажите ваше имя");
        reportFormFailure(intent, "client", "Укажите ваше имя");
        return;
      }
      // Телефон или мессенджер: мастера без публичного номера уходили из мастера (2026-11).
      const phoneLen = form.phone.replace(/\D/g, "").length;
      if (phoneLen > 0 && phoneLen < 10) {
        setError("Проверьте телефон — в нём меньше 10 цифр");
        reportFormFailure(intent, "client", "Проверьте телефон — в нём меньше 10 цифр");
        return;
      }
      if (phoneLen === 0 && !cardForm.telegram.trim() && !cardForm.maxUrl.trim()) {
        const msg = "Укажите телефон или Telegram / MAX — чтобы клиенты могли связаться";
        setError(msg);
        reportFormFailure(intent, "client", msg);
        return;
      }
      if (cardForm.maxUrl.trim() && !maxHref(cardForm.maxUrl)) {
        const msg = "Ссылка на MAX должна вести на профиль, например https://max.ru/…";
        setError(msg);
        // Что ввели — чтобы понять, какие ссылки MAX не проходят проверку.
        reportFormFailure(intent, "client", msg, undefined, cardForm.maxUrl);
        return;
      }
      const tgError = telegramInputError(cardForm.telegram);
      if (tgError) {
        setError(tgError);
        reportFormFailure(intent, "client", tgError);
        return;
      }
    } else if (!usingExistingOrg && !projectName && intent !== "redirect") {
      const msg = intent === "event" ? "Укажите название мероприятия" : "Укажите название проекта";
      setError(msg);
      reportFormFailure(intent, "client", msg);
      return;
    }
    if (intent === "event" && !eventForm.date.trim()) {
      setError("Укажите дату и время мероприятия");
      reportFormFailure(intent, "client", "Укажите дату и время мероприятия");
      return;
    }

    if (intent === "redirect" && !form.redirectUrl.trim()) {
      setError("Укажите ссылку для перенаправления");
      reportFormFailure(intent, "client", "Укажите ссылку для перенаправления");
      return;
    }

    trackEvent("setup.form_submitted", {
      intent,
      rerun,
      orgMode: usingExistingOrg ? "existing" : "new",
    });
    creatingRef.current = true;
    createStartedRef.current = true;
    setLoading(true);
    setError("");
    setCardEditorProjectId(null);
    setYandexUrlFieldError("");
    setTwoGisFieldError("");
    setTwoGisWarning("");

    try {
      if (rerun) {
        const demoCode =
          intent === "reviews"
            ? "demo-review"
            : intent === "redirect"
              ? "demo-redirect"
              : intent === "menu"
                ? "demo-menu"
                : intent === "card"
                  ? "demo-business-card"
                  : intent === "form"
                    ? "demo-form"
                    : intent === "event"
                      ? getEventTemplate(eventForm.template).demoCode
                      : "demo-landing";
        const mockResult = {
          establishment: { id: "demo", name: form.name.trim() || "Демо-проект" },
          qrcode: {
            id: "demo",
            code: demoCode,
            qrStyleTemplateId: qrStylePresetTemplateId(industryQrStylePreset(industry)),
          },
          intent,
        };
        setResult(mockResult);
        trackEvent("setup.completed", { intent, rerun: true });
        const img = await qrPreviewDataUrl(scanUrlForCode(demoCode), {
          qrStyleTemplateId: mockResult.qrcode.qrStyleTemplateId,
          isPro: paidFeatures,
          size: 320,
        });
        setQrImageUrl(img);
        changeStep("success");
        return;
      }

      const payload: Record<string, string | boolean> = { ...form, name: projectName, intent };
      if (draftStyleRef.current) payload.qrStylePresetId = draftStyleRef.current;
      if (industry) payload.industry = industry;
      if (intent === "form") payload.formPresetId = formPresetId;
      if (intent === "event") {
        payload.eventTemplate = eventForm.template;
        payload.eventDate = eventForm.date;
        payload.eventPlace = eventForm.place;
        payload.eventAbout = eventForm.about;
        payload.eventProgram = eventForm.program;
        payload.eventPeople = eventForm.people;
      }
      if (intent === "card") {
        payload.profession = cardForm.profession;
        payload.telegram = cardForm.telegram;
        payload.maxUrl = cardForm.maxUrl;
        payload.serviceArea = cardForm.serviceArea;
        if (cardForm.whatsappSame && form.phone.trim()) payload.whatsapp = form.phone;
        else if (taplinkCard?.whatsapp) payload.whatsapp = taplinkCard.whatsapp;
        if (taplinkCard) {
          payload.importedCard = JSON.stringify({
            about: taplinkCard.about,
            avatarUrl: taplinkCard.avatarUrl,
            email: taplinkCard.email,
            address: taplinkCard.address,
            workHours: taplinkCard.workHours,
            services: taplinkCard.services,
            socialLinks: taplinkCard.socialLinks,
            gallery: taplinkCard.gallery,
          });
        }
      }
      if (usingExistingOrg && selectedEstablishmentId) {
        payload.establishmentId = selectedEstablishmentId;
        // Для визитки name — имя человека, а не название проекта.
        if (intent !== "card") delete payload.name;
      }
      if (confirmed) {
        payload.yandexMapsUrl = confirmed;
      } else if (form.yandexMapsUrl.trim()) {
        const normalized = normalizeYandexMapsUrl(form.yandexMapsUrl);
        if (normalized) payload.yandexMapsUrl = normalized;
      }
      delete payload.twoGisUrl;
      if (intent === "reviews" && reviewPlatform === "2gis") {
        // Выбрана 2GIS — Яндекс из прошлого ввода не отправляем, иначе гость уйдёт туда.
        delete payload.yandexMapsUrl;
        const twoGis = checkTwoGisInput(form.twoGisUrl);
        if (twoGis.ok) {
          payload.twoGisUrl = twoGis.url;
          if (twoGis.warning) payload.twoGisUrlConfirmed = true;
        }
      }

      const res = await fetch("/api/setup/quick-start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          res.status === 401
            ? data.error || "Сессия устарела. Выйдите и войдите снова."
            : data.error || "Не удалось создать проект";
        setError(msg);
        setCardEditorProjectId(
          typeof data.cardEditorProjectId === "string" ? data.cardEditorProjectId : null
        );
        reportFormFailure(
          intent,
          "server",
          msg,
          res.status,
          intent === "redirect" && res.status === 400 ? form.redirectUrl : undefined
        );
        return;
      }

      setResult({ ...data, intent });
      trackEvent("setup.completed", {
        intent,
        qrCodeId: data.qrcode.id,
        establishmentId: data.establishment?.id,
      });
      const img = await qrPreviewDataUrl(scanUrlForCode(data.qrcode.code), {
        qrStyleTemplateId: data.qrcode.qrStyleTemplateId,
        qrStyleTemplates: data.qrcode.qrStyleTemplate ? [data.qrcode.qrStyleTemplate] : [],
        isPro: paidFeatures,
        size: 320,
      });
      setQrImageUrl(img);
      changeStep("success");
    } catch (err) {
      setError("Ошибка соединения");
      reportFormFailure(intent, "network", err instanceof Error ? err.message : "unknown");
    } finally {
      creatingRef.current = false;
      setLoading(false);
    }
  };

  async function submitForExistingEstablishment(
    value: SetupIntent,
    selectedIndustry: EstablishmentIndustry | null = industry
  ) {
    // Двойной клик по карточке сценария создавал два QR.
    if (!selectedEstablishmentId || creatingRef.current) return;
    creatingRef.current = true;
    createStartedRef.current = true;
    trackEvent("setup.form_submitted", { intent: value, orgMode: "existing" });
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/setup/quick-start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent: value,
          establishmentId: selectedEstablishmentId,
          ...(selectedIndustry ? { industry: selectedIndustry } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg =
          res.status === 401
            ? data.error || "Сессия устарела. Выйдите и войдите снова."
            : data.error || "Не удалось создать QR-код";
        setError(msg);
        reportFormFailure(value, "server", msg, res.status);
        changeStep("form");
        return;
      }

      setResult({ ...data, intent: value });
      trackEvent("setup.completed", {
        intent: value,
        qrCodeId: data.qrcode.id,
        establishmentId: data.establishment?.id,
      });
      const img = await qrPreviewDataUrl(scanUrlForCode(data.qrcode.code), {
        qrStyleTemplateId: data.qrcode.qrStyleTemplateId,
        qrStyleTemplates: data.qrcode.qrStyleTemplate ? [data.qrcode.qrStyleTemplate] : [],
        isPro: paidFeatures,
        size: 320,
      });
      setQrImageUrl(img);
      changeStep("success");
    } catch (err) {
      setError("Ошибка соединения");
      reportFormFailure(value, "network", err instanceof Error ? err.message : "unknown");
      changeStep("form");
    } finally {
      creatingRef.current = false;
      setLoading(false);
    }
  }

  // Быстрая ссылка: шаг формы уже открыт с подставленной ссылкой — создаём QR сразу.
  // При ошибке человек остаётся в форме редиректа с текстом ошибки и своей ссылкой.
  useEffect(() => {
    if (!quickSubmitPending.current || step !== "form" || (intent !== "redirect" && intent !== "reviews")) return;
    quickSubmitPending.current = false;
    void createFromForm();
    // createFromForm читает актуальное состояние этого рендера.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, intent, form.redirectUrl, form.twoGisUrl]);

  useEffect(() => {
    if (!yandexAutoCheckPending.current || step !== "form" || intent !== "reviews") return;
    if (!yandexCheckRef.current) return;
    yandexAutoCheckPending.current = false;
    void yandexCheckRef.current.check();
  }, [step, intent, reviewPlatform, form.yandexMapsUrl]);

  /**
   * Ссылка на карточку 2GIS / Яндекс Карт → сценарий «Отзывы» с уже подставленной ссылкой.
   * С названием и ссылкой 2GIS QR создаётся сразу, у Яндекса сначала подтверждают организацию.
   */
  const startReviewsFromLink = (url: string, platform: MapReviewPlatform, via: string, name = "") => {
    trackEvent("setup.intent_selected", {
      intent: "reviews",
      via,
      orgMode: usingExistingOrg ? "existing" : orgMode ?? "new",
    });
    setIntent("reviews");
    setError("");
    setYandexUrlFieldError("");
    setTwoGisFieldError("");
    setTwoGisWarning("");
    setYandexConfirmedUrl(null);
    setReviewPlatform(platform);
    proceedWithIntent("reviews");
    const link = extractPastedUrl(url);
    setForm((prev) => ({
      ...prev,
      name: name || prev.name,
      redirectUrl: "",
      twoGisUrl: platform === "2gis" ? link : "",
      yandexMapsUrl: platform === "yandex" ? link : "",
    }));
    if (platform === "yandex") yandexAutoCheckPending.current = true;
    else if (name) quickSubmitPending.current = true;
  };

  const startQuickLink = (url: string, via = "quick_link") => {
    trackEvent("setup.intent_selected", {
      intent: "redirect",
      via,
      orgMode: usingExistingOrg ? "existing" : orgMode ?? "new",
    });
    setIntent("redirect");
    setError("");
    proceedWithIntent("redirect");
    setForm((prev) => ({ ...prev, redirectUrl: url }));
    quickSubmitPending.current = true;
  };

  const reportQuickInvalid = (reason: string, input: string, mode: QuickMode) => {
    reportFormFailure(
      mode === "link" ? "redirect" : mode,
      "client",
      reason,
      undefined,
      // Пароль Wi‑Fi в аналитику не пишем.
      mode === "wifi" ? undefined : input,
    );
  };

  /** QR на файл или Wi‑Fi прямо с экрана выбора: формы-шага у этих сценариев нет. */
  const createQuick = async (
    value: "file" | "wifi",
    extra: { fileAssetId?: string; wifiSsid?: string; wifiPassword?: string },
  ): Promise<string | null> => {
    if (loading || creatingRef.current) return null;
    trackEvent("setup.intent_selected", {
      intent: value,
      via: "quick_link",
      orgMode: usingExistingOrg ? "existing" : orgMode ?? "new",
    });
    trackEvent("setup.form_submitted", { intent: value, rerun, orgMode: usingExistingOrg ? "existing" : "new" });
    creatingRef.current = true;
    createStartedRef.current = true;
    setLoading(true);
    setIntent(value);
    try {
      if (rerun) {
        const demoCode = value === "file" ? "demo-file" : "demo-wifi";
        const mockResult = {
          establishment: { id: "demo", name: "Демо-проект" },
          qrcode: { id: "demo", code: demoCode, qrStyleTemplateId: qrStylePresetTemplateId(industryQrStylePreset(industry)) },
          intent: value,
        };
        setResult(mockResult);
        trackEvent("setup.completed", { intent: value, rerun: true });
        setQrImageUrl(
          await qrPreviewDataUrl(scanUrlForCode(demoCode), {
            qrStyleTemplateId: mockResult.qrcode.qrStyleTemplateId,
            isPro: paidFeatures,
            size: 320,
          }),
        );
        changeStep("success");
        return null;
      }
      const payload: Record<string, string> = { intent: value };
      if (extra.fileAssetId) payload.fileAssetId = extra.fileAssetId;
      if (extra.wifiSsid) payload.wifiSsid = extra.wifiSsid;
      if (extra.wifiPassword) payload.wifiPassword = extra.wifiPassword;
      if (industry) payload.industry = industry;
      if (usingExistingOrg && selectedEstablishmentId) payload.establishmentId = selectedEstablishmentId;
      const res = await fetch("/api/setup/quick-start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Не удалось создать QR-код";
        reportFormFailure(value, "server", msg, res.status);
        return msg;
      }
      setResult({ ...data, intent: value });
      trackEvent("setup.completed", {
        intent: value,
        qrCodeId: data.qrcode.id,
        establishmentId: data.establishment?.id,
      });
      setQrImageUrl(
        await qrPreviewDataUrl(scanUrlForCode(data.qrcode.code), {
          qrStyleTemplateId: data.qrcode.qrStyleTemplateId,
          qrStyleTemplates: data.qrcode.qrStyleTemplate ? [data.qrcode.qrStyleTemplate] : [],
          isPro: paidFeatures,
          size: 320,
        }),
      );
      changeStep("success");
      return null;
    } catch (err) {
      reportFormFailure(value, "network", err instanceof Error ? err.message : "unknown");
      return "Ошибка соединения. Попробуйте ещё раз.";
    } finally {
      creatingRef.current = false;
      setLoading(false);
    }
  };

  const proceedWithIntent = (value: SetupIntent) => {
    if (usingExistingOrg && selectedEstablishment) {
      setForm((prev) => ({
        ...prev,
        name: selectedEstablishment.name,
        phone: selectedEstablishment.phone || "",
        yandexMapsUrl: selectedEstablishment.yandexMapsUrl || "",
        legalName: selectedEstablishment.legalName || "",
        inn: selectedEstablishment.inn || "",
      }));
      const selectedIndustry = parseEstablishmentIndustry(selectedEstablishment.industry);
      setIndustry(selectedIndustry);
      if (value === "card") {
        // Имя человека не равно названию проекта — просим ввести заново.
        setForm((prev) => ({ ...prev, name: "" }));
      }
      if (
        value === "landing" ||
        value === "menu" ||
        (value === "reviews" &&
          (selectedEstablishment.yandexMapsUrl || selectedEstablishment.twoGisUrl)) ||
        (value === "card" && selectedEstablishment.businessCardId)
      ) {
        void submitForExistingEstablishment(value, selectedIndustry);
        return;
      }
    }

    changeStep("form");
  };

  const chooseIntent = (value: SetupIntent) => {
    trackEvent("setup.intent_selected", {
      intent: value,
      orgMode: usingExistingOrg ? "existing" : orgMode ?? "new",
    });
    setIntent(value);
    setError("");

    if ((value === "landing" || value === "event") && !paidFeatures && !rerun) {
      setLandingPaywallOpen(true);
      return;
    }

    proceedWithIntent(value);
  };

  // «Сначала QR, потом регистрация»: ссылку вставили на /register — создаём QR без повторного ввода.
  const applyRegisterDraft = () => {
    const draft = takeRegisterDraft();
    if (!draft) return;
    if (existingEstablishments.length > 0) {
      // Вошли в старый аккаунт: проект выбирает человек, ссылка ждёт в поле.
      setDraftLink(draft.url);
      return;
    }
    autoIntentHandled.current = true;
    draftStyleRef.current = draft.stylePresetId ?? null;
    const platform = draft.kind === "reviews" ? detectMapReviewLink(draft.url) : null;
    if (platform) startReviewsFromLink(draft.url, platform, "register_draft", draft.name);
    else startQuickLink(draft.url, "register_draft");
  };

  useEffect(() => {
    if (draftHandled.current || rerun) return;
    draftHandled.current = true;
    applyRegisterDraft();
    // Один раз при открытии мастера.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoSelectedIntent || autoIntentHandled.current || preselectedProject) return;

    // Авто-сценарий из URL/UTM: состояние (intent, шаг, paywall) задано при инициализации,
    // здесь только аналитика.
    if (step === "intent" || (step === "form" && intent === autoSelectedIntent)) {
      autoIntentHandled.current = true;
      trackEvent("setup.intent_selected", {
        intent: autoSelectedIntent,
        auto: true,
        orgMode: "new",
      });
    }
  }, [step, intent, autoSelectedIntent, preselectedProject]);

  const continueFromOrgStep = () => {
    if (!orgMode) return;
    if (orgMode === "existing" && !selectedEstablishmentId) {
      setError("Выберите проект из списка");
      return;
    }
    setError("");
    if (autoSelectedIntent) {
      autoIntentHandled.current = true;
      chooseIntent(autoSelectedIntent);
      return;
    }
    changeStep("intent");
  };

  const downloadQr = async (
    format: "png" | "svg",
    opts?: { transparentBackground?: boolean },
  ) => {
    if (!result) return;
    trackEvent("setup.qr_downloaded", {
      intent: result.intent,
      qrCodeId: result.qrcode.id,
      format,
      transparentBackground: !!opts?.transparentBackground,
    });
    await downloadQrCode(format, scanUrlForCode(result.qrcode.code), `qr-${result.qrcode.code}`, {
      qrStyleTemplateId: result.qrcode.qrStyleTemplateId,
      qrStyleTemplates: result.qrcode.qrStyleTemplate ? [result.qrcode.qrStyleTemplate] : [],
      isPro: paidFeatures,
      size: QR_EXPORT_SIZE,
      transparentBackground: opts?.transparentBackground,
    });
  };

  const openGuestPreview = (scanUrl: string) => {
    if (!result) return;
    trackEvent("setup.preview_opened", {
      intent: result.intent,
      qrCodeId: result.qrcode.id,
    });
    setGuestPreviewOpened(true);
    window.open(scanUrl, "_blank", "noopener,noreferrer");
  };

  /** Уйти из мастера до создания проекта — иначе SetupGuideRedirect вернёт обратно. */
  const leaveWizard = (href: string) => {
    trackEvent("setup.wizard_dismissed", { intent: intent ?? null });
    try {
      sessionStorage.setItem(SETUP_GUIDE_DISMISS_KEY, "1");
    } catch {
      /* приватный режим — редирект просто вернёт в мастер */
    }
    router.push(href);
  };

  const goNextStep = (destination: string, href: string) => {
    if (result) {
      trackEvent("setup.next_step_clicked", {
        intent: result.intent,
        destination,
      });
    }
    router.push(href);
  };

  // Предложение PRO на финале: только на FREE, в своём проекте и если нет другого оффера.
  const proOffer =
    result &&
    !rerun &&
    !paidFeatures &&
    !result.taplinkOffer &&
    requestedPlan !== "NETWORK" &&
    !(usingExistingOrg && selectedEstablishment?.isOwn === false)
      ? setupProOfferForIntent(result.intent)
      : null;
  const proOfferCard = proOffer && (
    <SetupProOffer
      offer={proOffer}
      targetLabel={
        proOffer.variant === "redirect"
          ? redirectTargetLabel(form.redirectUrl.includes("://") ? form.redirectUrl.trim() : `https://${form.redirectUrl.trim()}`)
          : null
      }
      force={requestedPlan === "PRO"}
      onDecline={() =>
        trackEvent("setup.next_step_clicked", { intent: result?.intent ?? null, destination: "pro_declined" })
      }
    />
  );

  if (step === "success" && result && result.intent === "card") {
    const scanUrl = scanUrlForCode(result.qrcode.code);
    const projectId = result.establishment?.id;
    const shareCardLink = async () => {
      trackEvent("setup.next_step_clicked", { intent: "card", destination: "share-card-link" });
      if (navigator.share) {
        try {
          await navigator.share({ title: "Моя визитка", url: scanUrl });
          setCardLinkShared(true);
        } catch {
          /* пользователь закрыл окно «Поделиться» */
        }
        return;
      }
      try {
        await navigator.clipboard.writeText(scanUrl);
        setCardLinkShared(true);
        setTimeout(() => setCardLinkShared(false), 2000);
      } catch {
        /* буфер обмена недоступен */
      }
    };
    return (
      <SetupWizardShell>
        <div className="max-w-lg mx-auto w-full space-y-6">
          <WizardStepper labels={stepLabels} current={stepIndex("success")} />
          {rerun && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">
              Демонстрация завершена — визитка и QR не создавались.
            </div>
          )}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-green-100 text-green-600 mb-2">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Визитка готова!</h1>
            <p className="text-gray-600 text-sm leading-relaxed">
              Клиент сканирует QR или открывает ссылку — и сразу звонит, пишет в мессенджер или сохраняет ваш номер.
            </p>
          </div>

          {result.taplinkOffer && (
            <div
              data-upsell="taplink-offer"
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950 leading-relaxed"
            >
              <p className="font-semibold">
                Для переехавших с Taplink: PRO на год за {formatRub(result.taplinkOffer.amountRub)} вместо{" "}
                {formatRub(result.taplinkOffer.listAmountRub)}
              </p>
              <p className="mt-1 text-indigo-900/80">
                Свой адрес вида имя.qrstars.ru, сайт для компьютера, без плашки QrStars. Цена держится до{" "}
                {new Date(result.taplinkOffer.expiresAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}.
              </p>
              <Link
                href="/dashboard/subscription"
                className="mt-2 inline-flex items-center rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Подключить PRO
              </Link>
            </div>
          )}

          <Card className="p-5 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="w-full sm:flex-1" onClick={() => openGuestPreview(scanUrl)}>
                <ExternalLink className="w-4 h-4 mr-2" />
                Посмотреть визитку
              </Button>
              <Button variant="outline" className="w-full sm:flex-1" onClick={() => void shareCardLink()}>
                {cardLinkShared ? <Check className="w-4 h-4 mr-2" /> : <Share2 className="w-4 h-4 mr-2" />}
                {cardLinkShared ? "Готово" : "Отправить ссылку"}
              </Button>
            </div>
            <p className="break-all rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-center font-mono text-xs text-gray-600">
              {scanUrl}
            </p>
            <p className="text-xs text-gray-500 leading-relaxed text-center">
              Ссылку можно отправить клиенту в WhatsApp после заказа или поставить в профиль на Авито.
            </p>
          </Card>

          <Card className="p-5 space-y-4 text-center">
            <p className="font-semibold text-gray-900">QR-код для наклейки или визитки</p>
            {qrImageUrl && (
              <img
                src={qrImageUrl}
                alt="QR-код визитки"
                className="max-w-40 max-h-40 w-auto h-auto mx-auto rounded-xl border border-gray-100 shadow-sm object-contain"
              />
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void downloadQr("png")} disabled={!qrImageUrl}>
                <Download className="w-4 h-4 mr-1" />
                PNG
              </Button>
              <Button variant="outline" size="sm" onClick={() => void downloadQr("svg")} disabled={!qrImageUrl}>
                <Download className="w-4 h-4 mr-1" />
                SVG для типографии
              </Button>
              {projectId && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goNextStep("print-sheet", `${projectQrPath(projectId, result.qrcode.id)}?print=1`)}
                >
                  <Printer className="w-4 h-4 mr-1" />
                  Наклейка для печати
                </Button>
              )}
            </div>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950 leading-relaxed text-left">
              <Sparkles className="inline w-3.5 h-3.5 mr-1 text-amber-600" />
              Наклейте QR на щиток, котёл или бойлер после работы. Через полгода клиент отсканирует его и позвонит вам, а не будет искать нового мастера.
            </p>
          </Card>

          {proOfferCard}

          {!rerun && (
            <Card className="p-4 space-y-3 border-slate-200 bg-white/90">
              <p className="font-semibold text-gray-950 flex items-center gap-2">
                Заявки клиентов — сразу в Telegram
                <Bell className="w-4 h-4 text-indigo-600" />
              </p>
              <p className="text-xs text-gray-600 leading-relaxed">
                Пока заявки с визитки приходят на почту и в кабинет. Подключите Telegram или MAX — и они будут приходить в мессенджер.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => goNextStep("notification-settings", "/dashboard/settings#notification-channels")}
              >
                <MessageCircle className="w-4 h-4 mr-1 text-blue-500" />
                Подключить Telegram или MAX
              </Button>
            </Card>
          )}

          {rerun ? (
            <p className="text-center text-sm text-gray-500">
              <button
                type="button"
                className="text-indigo-600 hover:text-indigo-800 font-medium"
                onClick={() => router.push("/dashboard")}
              >
                Закрыть
              </button>
            </p>
          ) : (
            <div className="space-y-3">
              {projectId && (
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => goNextStep("card-editor", `${projectCardPath(projectId)}?welcome=1`)}
                >
                  Добавить фото, услуги и цены
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              )}
              <p className="text-center text-sm text-gray-500">
                <button
                  type="button"
                  className="text-indigo-600 hover:text-indigo-800 font-medium"
                  onClick={() => {
                    router.refresh();
                    goNextStep("dashboard", projectId ? projectHomePath(projectId) : "/dashboard");
                  }}
                >
                  В кабинет
                </button>
              </p>
            </div>
          )}
        </div>
      </SetupWizardShell>
    );
  }

  if (step === "success" && result) {
    const scanUrl = scanUrlForCode(result.qrcode.code);
    const isReviews = result.intent === "reviews";
    const isRedirect = result.intent === "redirect";
    const isMenu = result.intent === "menu";
    const isFormResult = result.intent === "form";
    const isFile = result.intent === "file";
    const isWifi = result.intent === "wifi";
    /** «Просто QR» (ссылка, файл, Wi‑Fi): на финале — выбор красивого стиля, а не подсказки про проект. */
    const isSimpleQr = isRedirect || isFile || isWifi;
    const projectId = result.establishment?.id;
    return (
      <SetupWizardShell>
        <div className="max-w-lg mx-auto w-full space-y-6">
          <WizardStepper labels={stepLabels} current={stepIndex("success")} />
          {rerun && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">
              Демонстрация завершена — проект и QR не создавались.
            </div>
          )}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-green-100 text-green-600 mb-2">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 font-sans tracking-tight">
              {rerun ? "Мастер пройден" : "Готово! QR-код успешно создан"}
            </h1>
            <p className="text-gray-600 text-sm leading-relaxed">
              {isReviews ? (
                <>
                  Ваш QR-код для проекта <strong className="text-gray-950 font-semibold">{quotedEstablishmentName(result.establishment?.name)}</strong> настроен на сбор отзывов.
                  Пройдите три коротких шага: проверьте сценарий как гость, подготовьте QR к печати и подключите уведомления о новых отзывах.
                </>
              ) : isRedirect ? (
                <>
                  QR-код проекта <strong className="text-gray-950 font-semibold">{quotedEstablishmentName(result.establishment?.name)}</strong> готов.
                  {" "}
                  {paidFeatures
                    ? "При сканировании гости сразу перейдут по вашей ссылке"
                    : `При сканировании гости перейдут по вашей ссылке через короткий экран QrStars (${REDIRECT_INTERSTITIAL_SECONDS} сек.; на PRO — мгновенно)`}
                  {" "}— ссылку можно поменять в кабинете без перепечатки.
                </>
              ) : isFile ? (
                <>
                  QR-код открывает ваш файл — гость посмотрит или скачает его с телефона.
                  {" "}Файл можно заменить в кабинете, а QR перепечатывать не придётся.
                </>
              ) : isWifi ? (
                <>
                  Гость наведёт камеру и подключится к Wi‑Fi без ввода пароля.
                  {" "}Сменили пароль — поменяйте его в кабинете, QR останется тем же.
                </>
              ) : result.intent === "event" ? (
                <>
                  Сайт мероприятия{" "}
                  <strong className="text-gray-950 font-semibold">{quotedEstablishmentName(result.establishment?.name)}</strong>{" "}
                  готов: регистрация гостей и разделы, которые вы заполнили. Откройте его как гость, добавьте обложку и проверьте
                  программу — заявки на регистрацию придут в кабинет и уведомлениями.
                </>
              ) : isFormResult ? (
                <>
                  QR-код ведёт на анкету проекта{" "}
                  <strong className="text-gray-950 font-semibold">{quotedEstablishmentName(result.establishment?.name)}</strong>.
                  Проверьте вопросы и поменяйте их под себя — ответы будут приходить в кабинет и уведомлениями.
                </>
              ) : isMenu ? (
                <>
                  QR-код ведёт на электронное меню проекта{" "}
                  <strong className="text-gray-950 font-semibold">{quotedEstablishmentName(result.establishment?.name)}</strong>.
                  {result.menuReused
                    ? "Это ваше текущее меню — QR можно ставить на столы."
                    : "Замените блюда-примеры на свои — и QR можно ставить на столы."}
                </>
              ) : (
                <>
                  QR-код ведёт на микросайт проекта <strong className="text-gray-950 font-semibold">{quotedEstablishmentName(result.establishment?.name)}</strong>.
                  Перейдите в раздел «Микросайт», чтобы добавить ссылки, меню, контакты и отзывы.
                </>
              )}
            </p>
          </div>

          {isReviews && (
            <Card className="p-4 space-y-3 border-indigo-100 bg-indigo-50/50">
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
                  1
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-indigo-950 flex items-center gap-2">
                    Проверьте сценарий как гость
                    {guestPreviewOpened && <CheckCircle2 className="w-4 h-4 text-green-600" />}
                  </p>
                  <p className="mt-1 text-xs text-indigo-900/80 leading-relaxed">
                    Откройте QR-код в новой вкладке и попробуйте поставить 5★ и 2★. Вы увидите, как работает переход к отзыву на карте и форма для приватной жалобы.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full bg-white"
                onClick={() => openGuestPreview(scanUrl)}
              >
                <ExternalLink className="w-4 h-4 mr-1" />
                Открыть как гость
              </Button>
            </Card>
          )}

          {isMenu && !rerun && !result.menuReused && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 leading-relaxed">
              <p className="font-semibold">Сейчас в меню 4 блюда-примера</p>
              <p className="mt-1 text-xs">
                «Суп дня», «Салат свежий» и другие с выдуманными ценами. Гости увидят их, пока вы не
                замените позиции. Заполните меню до печати QR.
              </p>
              <p className="mt-2 text-xs text-amber-900/80">
                Нужен QR не на меню, а на текст, инструкцию или документ? В «Микросайте» добавьте свою
                страницу (текст или файл) и выберите её в карточке QR — это бесплатно.
              </p>
            </div>
          )}

          <Card className="p-6 space-y-6">
            <div>
              {isReviews ? (
                <div className="mb-4 flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">
                    2
                  </span>
                  <div>
                    <p className="font-semibold text-gray-950">Подготовьте QR-код к размещению</p>
                    <p className="mt-1 text-xs text-gray-500 leading-relaxed">
                      Скачайте PNG или SVG, распечатайте сами или отдайте дизайнеру. QR динамический — перепечатывать его после смены ссылок не нужно.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="block text-sm font-bold text-gray-800 text-center mb-3">
                  Ваш QR-код готов — скачайте его
                </p>
              )}
            </div>

            <div className="space-y-4 text-center">
                {!isReviews && (
                  <div className="text-center text-xs text-gray-500 leading-relaxed max-w-sm mx-auto">
                    Скачайте QR-код в высоком разрешении (PNG или SVG) для печати или передачи дизайнеру.
                  </div>
                )}
                {qrImageUrl && (
                  <img
                    src={qrImageUrl}
                    alt="QR-код"
                    className="max-w-44 max-h-44 w-auto h-auto mx-auto rounded-xl border border-gray-100 shadow-sm object-contain"
                  />
                )}
                <div className="mx-auto flex max-w-md items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2 text-left">
                  <span className="min-w-0 flex-1 break-all font-mono text-xs text-gray-600">
                    {scanUrl}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0 bg-white"
                    onClick={() => {
                      const copy = async () => {
                        if (navigator.clipboard) {
                          await navigator.clipboard.writeText(scanUrl);
                        } else {
                          const textarea = document.createElement("textarea");
                          textarea.value = scanUrl;
                          textarea.style.position = "fixed";
                          textarea.style.opacity = "0";
                          document.body.appendChild(textarea);
                          textarea.select();
                          document.execCommand("copy");
                          document.body.removeChild(textarea);
                        }
                        setScanUrlCopied(true);
                        setTimeout(() => setScanUrlCopied(false), 2000);
                      };
                      void copy();
                    }}
                  >
                    {scanUrlCopied ? <Check className="w-4 h-4 mr-1" /> : <Copy className="w-4 h-4 mr-1" />}
                    {scanUrlCopied ? "Готово" : "Скопировать"}
                  </Button>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => void downloadQr("png")} disabled={!qrImageUrl}>
                    <Download className="w-4 h-4 mr-1" />
                    PNG
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void downloadQr("png", { transparentBackground: true })}
                    disabled={!qrImageUrl}
                    title="Прозрачный фон"
                  >
                    <Download className="w-4 h-4 mr-1" />
                    PNG без фона
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void downloadQr("svg")} disabled={!qrImageUrl}>
                    <Download className="w-4 h-4 mr-1" />
                    SVG
                  </Button>
                  {result.establishment?.id && (
                    <Button
                      size="sm"
                      onClick={() =>
                        goNextStep(
                          "print-sheet",
                          `${projectQrPath(result.establishment!.id, result.qrcode.id)}?print=1`,
                        )
                      }
                    >
                      <Printer className="w-4 h-4 mr-1" />
                      Табличка для печати
                    </Button>
                  )}
                  {isReviews && !rerun && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        goNextStep(
                          "templates",
                          `${TEMPLATE_ROUTES.qr}?${new URLSearchParams({
                            bindQr: result.qrcode.id,
                            ...(result.qrcode.qrStyleTemplateId &&
                            isBuiltInQrStyleTemplateId(result.qrcode.qrStyleTemplateId)
                              ? {
                                  preset: result.qrcode.qrStyleTemplateId.slice(
                                    "qr-preset-".length,
                                  ),
                                }
                              : {}),
                          }).toString()}`,
                        )
                      }
                    >
                      <Palette className="w-4 h-4 mr-1" />
                      Настроить дизайн кода
                    </Button>
                  )}
                  {!isReviews && (
                    <Button variant="outline" size="sm" onClick={() => openGuestPreview(scanUrl)}>
                      <ExternalLink className="w-4 h-4 mr-1" />
                      Открыть как гость
                    </Button>
                  )}
                </div>
              </div>
          </Card>

          {isReviews && (
            <Card className="p-4 space-y-3 border-slate-200 bg-white/90">
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-700">
                  3
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-gray-950 flex items-center gap-2">
                    Получайте жалобы быстрее
                    <Bell className="w-4 h-4 text-indigo-600" />
                  </p>
                  <p className="mt-1 text-xs text-gray-600 leading-relaxed">
                    По умолчанию отзывы 1–3★ сохраняются в личном кабинете и отправляются на email. Можно подключить Telegram или MAX, чтобы реагировать на жалобы сразу.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() =>
                  goNextStep(
                    "notification-settings",
                    "/dashboard/settings#notification-channels",
                  )
                }
              >
                <MessageCircle className="w-4 h-4 mr-1 text-blue-500" />
                Настроить уведомления
              </Button>
            </Card>
          )}

          {proOfferCard}

          {isSimpleQr && !rerun && (
            <SetupDesignPicker
              scanUrl={scanUrl}
              onPick={(presetId) =>
                goNextStep(
                  presetId ? `templates:${presetId}` : "templates",
                  `${TEMPLATE_ROUTES.qr}?bindQr=${result.qrcode.id}${presetId ? `&preset=${encodeURIComponent(presetId)}` : ""}`,
                )
              }
            />
          )}

          {isFirstLaunch && !isSimpleQr && (
            <div className="bg-amber-50/80 border border-amber-200/50 rounded-xl p-4 text-xs text-amber-950 leading-relaxed space-y-1">
              <p className="font-bold flex items-center gap-1 text-amber-900">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                Вы сможете изменить настройки в личном кабинете
              </p>
              <p>
                {isReviews
                  ? "QR-код динамический: вы можете менять тексты, ссылки на площадки, превратить QR-код в микросайт с меню или описанием Ваших услуг в любой момент. Сам QR-код при этом перепечатывать не нужно."
                  : "В личном кабинете можно поменять цвета QR, добавить логотип и выбрать другое оформление."}
              </p>
            </div>
          )}

          {rerun ? (
            <p className="text-center text-sm text-gray-500">
              <button
                type="button"
                className="text-indigo-600 hover:text-indigo-800 font-medium"
                onClick={() => router.push("/dashboard")}
              >
                Закрыть
              </button>
            </p>
          ) : (
            <div className="space-y-3">
              {requestedPlan && !paidFeatures && !proOffer && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-left">
                  <p className="text-sm text-indigo-900">
                    Вы выбрали тариф {requestedPlan === "NETWORK" ? "«Сеть»" : "PRO"} на сайте —{" "}
                    {formatRub(PLAN_PRICING[requestedPlan].yearlyRub)} в год.
                  </p>
                  <Button
                    size="lg"
                    className="mt-3 w-full"
                    onClick={() =>
                      goNextStep("subscription", `/dashboard/subscription?plan=${requestedPlan.toLowerCase()}`)
                    }
                  >
                    Оформить {requestedPlan === "NETWORK" ? "«Сеть»" : "PRO"}
                  </Button>
                </div>
              )}
              {isFormResult && projectId && (
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => goNextStep("form-editor", projectFormsPath(projectId, result.qrcode.formId ?? undefined))}
                >
                  Настроить вопросы анкеты
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              )}
              {isMenu && projectId && (
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => goNextStep("my-page-menu", `${projectPagePath(projectId)}?section=menu`)}
                >
                  Заполнить меню
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              )}
              <Button
                size="lg"
                variant={((isMenu || isFormResult) && projectId) || (isSimpleQr && !rerun) ? "outline" : undefined}
                className="w-full"
                onClick={() =>
                  goNextStep(
                    "qrcode-settings",
                    result.establishment?.id
                      ? `${projectQrPath(result.establishment.id, result.qrcode.id)}?welcome=1`
                      : "/dashboard",
                  )
                }
              >
                Перейти к QR-коду
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
              {!isSimpleQr && !isReviews && !isMenu && !isFormResult && projectId && (
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full"
                  onClick={() => goNextStep("my-page", projectPagePath(projectId))}
                >
                  Оформить и наполнить микросайт
                </Button>
              )}
              <p className="text-center text-sm text-gray-500">
                <button
                  type="button"
                  className="text-indigo-600 hover:text-indigo-800 font-medium"
                  onClick={() => {
                    trackEvent("setup.next_step_clicked", {
                      intent: result.intent,
                      destination: "dashboard",
                    });
                    router.refresh();
                    router.push(
                      result.establishment?.id
                        ? projectHomePath(result.establishment.id)
                        : "/dashboard",
                    );
                  }}
                >
                  В кабинет
                </button>
              </p>
              {isFirstLaunch && (
                <p className="text-center text-xs text-gray-400 max-w-sm mx-auto">
                  Выбрали не тот сценарий? Ничего страшного — тип QR-кода, ссылки и разделы можно изменить в личном кабинете в любой момент.
                </p>
              )}
            </div>
          )}
        </div>
      </SetupWizardShell>
    );
  }

  if (step === "org") {
    return (
      <SetupWizardShell>
        <div className="mx-auto max-w-2xl w-full space-y-8">
          <div className="text-center space-y-4 px-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-white/80 px-4 py-1.5 text-sm font-medium text-indigo-800 shadow-sm backdrop-blur-sm">
              <Sparkles className="h-4 w-4 text-indigo-500" />
              Настройка QR
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Для какого проекта создаём QR-код?
            </h1>
            <p className="mx-auto max-w-lg text-sm leading-relaxed text-slate-600 sm:text-base">
              Выберите проект из списка или создайте новый. Затем выберите, куда будет вести QR-код.
            </p>
          </div>

          <WizardStepper labels={stepLabels} current={stepIndex("org")} />

          <Card className="space-y-4">
            {error && (
              <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
            )}

            <button
              type="button"
              onClick={() => {
                setOrgMode("existing");
                setError("");
              }}
              className={`w-full rounded-2xl border p-5 text-left transition ${
                orgMode === "existing"
                  ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600/25"
                  : "border-slate-200 bg-white hover:border-indigo-200"
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                  <Store className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">Существующий проект</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Создать дополнительный QR-код для уже добавленного проекта
                  </p>
                </div>
              </div>

              {orgMode === "existing" && (
                <div className="mt-4 space-y-2 border-t border-indigo-100 pt-4">
                  {existingEstablishments.map((est) => (
                    <label
                      key={est.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition ${
                        selectedEstablishmentId === est.id
                          ? "border-indigo-500 bg-white shadow-sm"
                          : "border-slate-200 bg-white/80 hover:border-indigo-200"
                      }`}
                    >
                      <input
                        type="radio"
                        name="establishment"
                        className="text-indigo-600"
                        checked={selectedEstablishmentId === est.id}
                        onChange={() => {
                          setSelectedEstablishmentId(est.id);
                          setError("");
                        }}
                      />
                      <span className="min-w-0">
                        <span className="block font-medium text-slate-900">{est.name}</span>
                        {(est.yandexMapsUrl || est.twoGisUrl) && (
                          <span className="block truncate text-xs text-slate-500">
                            {est.yandexMapsUrl ? "Яндекс.Карты подключены" : "2GIS подключён"}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setOrgMode("new");
                setSelectedEstablishmentId(null);
                setError("");
              }}
              disabled={!canAddNewEstablishment}
              className={`w-full rounded-2xl border p-5 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                orgMode === "new"
                  ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600/25"
                  : "border-slate-200 bg-white hover:border-indigo-200"
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Sparkles className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">Новый проект</p>
                  <p className="mt-1 text-sm text-slate-500">
                    {canAddNewEstablishment
                      ? "Добавить новый проект и сгенерировать для него первый QR-код"
                      : (
                        <>
                          Достигнут лимит проектов на вашем тарифе.{" "}
                          <Link
                            href="/dashboard/subscription"
                            className="font-medium text-indigo-600 hover:text-indigo-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            Обновите подписку
                          </Link>
                          , чтобы добавить новые.
                        </>
                      )}
                  </p>
                </div>
              </div>
            </button>

            {!canAddNewEstablishment && existingCardProject && (
              <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                Хотите поправить визитку?{" "}
                <Link
                  href={`/dashboard/projects/${existingCardProject.id}/card`}
                  className="font-medium text-indigo-600 hover:text-indigo-800"
                >
                  Изменить мою визитку
                </Link>{" "}
                — новый QR для этого не нужен.
              </p>
            )}

            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="w-full whitespace-nowrap sm:w-auto sm:min-w-[9rem]"
                onClick={() => router.push("/dashboard")}
              >
                В кабинет
              </Button>
              <Button
                type="button"
                className="w-full sm:flex-1"
                disabled={!orgMode || (orgMode === "existing" && !selectedEstablishmentId)}
                onClick={continueFromOrgStep}
              >
                Продолжить
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </Card>

          <WizardFooter />
        </div>
      </SetupWizardShell>
    );
  }

  if (step === "intent") {
    // Реклама «генератор qr / qr по ссылке» приводит людей, которым нужен просто QR на ссылку:
    // половина уходила с экрана из шести бизнес-сценариев за 30 секунд. Им — поле ссылки сверху.
    // Второй QR в своём проекте — тоже чаще всего «просто ссылка» (2026-11-28: в старой форме
    // «Новый QR» ссылку вписывали в название, и получался QR «Сбор отзывов»).
    const showQuickLink =
      usingExistingOrg ||
      (!utmContext.hideRedirect && (utmContext.hint === null || utmContext.hint === "generator"));
    const gridOptions = showQuickLink
      ? visibleIntentOptions.filter((o) => o.id !== "redirect")
      : visibleIntentOptions;
    return (
      <SetupWizardShell>
        <div className="mx-auto max-w-5xl w-full space-y-10">
          {rerun && (
            <div className="mx-auto max-w-2xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">
              Режим повторного просмотра — проект и QR не создаются, только демонстрация шагов мастера.
            </div>
          )}
          <div className="text-center space-y-4 px-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-white/80 px-4 py-1.5 text-sm font-medium text-indigo-800 shadow-sm backdrop-blur-sm">
              <Sparkles className="h-4 w-4 text-indigo-500" />
              {rerun ? "Повторный просмотр" : hasExistingOrgs ? "Настройка QR" : "Первый запуск"}
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              {usingExistingOrg
                ? `Какой QR-код нужен для ${quotedEstablishmentName(selectedEstablishment?.name)}?`
                : "С чего начнём?"}
            </h1>
            <p className="mx-auto max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
              {usingExistingOrg
                ? "Выберите сценарий работы для нового QR-кода. Вы сможете изменить его в любой момент."
                : showQuickLink
                  ? "Ссылка, файл или Wi‑Fi — и QR-код готов. Или выберите сценарий для бизнеса ниже."
                  : "Выберите основной сценарий. Мы создадим проект и сгенерируем QR-код. Настройки можно будет изменить позже."}
            </p>
          </div>

          <WizardStepper labels={stepLabels} current={stepIndex("intent")} />

          {hasExistingOrgs && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  changeStep("org");
                  setIntent(null);
                  setError("");
                }}
                className="flex items-center gap-1 text-sm text-gray-500 hover:text-indigo-600 transition"
              >
                <ChevronLeft className="w-4 h-4" />
                Назад к выбору проекта
              </button>
            </div>
          )}

          {utmContext.hint === "reviews" && (
            <div className="mx-auto max-w-2xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-amber-950 leading-relaxed">
              Вы перешли по ссылке про сбор отзывов — начните с «Умного сбора отзывов», чтобы гости оставляли оценки на Яндекс.Картах или в 2GIS, а жалобы приходили вам напрямую.
            </div>
          )}

          {utmContext.hint === "card" && (
            <div className="mx-auto max-w-2xl rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-center text-sm text-sky-950 leading-relaxed">
              Вы перешли по ссылке про визитку — начните с «QR-визитки»: заполните имя и телефон, и визитка с QR-кодом будет готова через минуту.
            </div>
          )}

          {utmContext.hint === "menu" && (
            <div className="mx-auto max-w-2xl rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm text-rose-950 leading-relaxed">
              Вы перешли по ссылке про электронное меню — начните с «QR-меню»: мы создадим проект, базовое меню и QR-код для столов.
            </div>
          )}

          {showQuickLink && (
            <SetupQuickCreate
              loading={loading}
              paidFeatures={paidFeatures}
              key={draftLink}
              initialUrl={draftLink}
              suggestReviews={!(usingExistingOrg && existingHasReviewPlatform)}
              onLink={(url) => startQuickLink(url)}
              onReviews={(url, platform) => {
                trackEvent("setup.alternative_clicked", { from: "maps_link", to: "reviews" });
                startReviewsFromLink(url, platform, "maps_link");
              }}
              onCreate={createQuick}
              onInvalid={reportQuickInvalid}
            />
          )}

          {showQuickLink && (
            <div className="mx-auto flex max-w-4xl items-center gap-3 text-sm font-medium text-slate-500">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-center">Или QR для бизнеса — отзывы, меню, визитка, анкета</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
          )}

          <div
            className={`grid gap-5 md:items-stretch ${
              gridOptions.length >= 4
                ? "md:grid-cols-2 max-w-4xl mx-auto"
                : gridOptions.length <= 2
                  ? "md:grid-cols-2 max-w-3xl mx-auto"
                  : "md:grid-cols-3"
            }`}
          >
            {gridOptions.map((option) => (
              <IntentOptionCard
                key={option.id}
                option={option}
                recommended={
                  (utmContext.hint === "reviews" && option.id === "reviews") ||
                  (utmContext.hint === "menu" && option.id === "menu") ||
                  (utmContext.hint === "generator" && option.id === "redirect") ||
                  (utmContext.hint === "card" && option.id === "card")
                }
                secondary={
                  utmContext.hint === "reviews"
                    ? option.id === "redirect"
                    : utmContext.hint === "menu"
                      ? option.id === "redirect"
                      : utmContext.hint === "generator"
                        ? option.id !== "redirect" && option.id !== "landing"
                        : false
                }
                onSelect={() => chooseIntent(option.id)}
                paid={paidFeatures}
              />
            ))}
          </div>

          {utmContext.hideRedirect && (
            <p className="text-center text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
              Нужен простой редирект по ссылке?{" "}
              <button
                type="button"
                className="font-medium text-indigo-600 hover:text-indigo-800"
                onClick={() => chooseIntent("redirect")}
              >
                Создать QR-редирект
              </button>
              {" "}— но это не настроит сбор отзывов на картах.
            </p>
          )}

          <p className="text-center text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
          {utmContext.hint === "reviews"
              ? "«Микросайт» (PRO) и «QR-меню» тоже подойдут — к ним можно добавить сбор отзывов."
              : utmContext.hint === "menu"
                ? "Нужны отзывы на картах? Выберите «Умный сбор отзывов» — или добавьте их позже в личном кабинете."
                : showQuickLink
                  ? "«Умный сбор отзывов» работает со ссылкой на организацию в Яндекс.Картах или 2GIS. Нет карточки на картах — сделайте QR на ссылку выше или QR-визитку."
                  : "Нет карточки на картах? Выберите прямую ссылку — она ведёт куда угодно: сайт, соцсеть, документ в облаке. «Умный сбор отзывов» работает со ссылкой на организацию в Яндекс.Картах или 2GIS."}
          </p>

          {usingExistingOrg && selectedEstablishmentId && (
            <p className="text-center text-sm text-slate-500">
              Нужен QR на свою страницу проекта или с ручной настройкой?{" "}
              <Link
                href={projectQrNewPath(selectedEstablishmentId)}
                className="font-medium text-indigo-600 hover:text-indigo-800"
                onClick={() => trackEvent("setup.alternative_clicked", { from: "existing_project", to: "qr_editor" })}
              >
                Расширенная настройка
              </Link>
            </p>
          )}

          {!rerun && (
            <p className="text-center text-sm text-slate-500">
              <button
                type="button"
                className="font-medium text-slate-600 underline-offset-2 hover:text-indigo-600 hover:underline"
                onClick={() =>
                  leaveWizard(
                    preselectedProject
                      ? projectQrcodesPath(preselectedProject.id)
                      : hasExistingOrgs
                        ? "/dashboard"
                        : "/dashboard/projects",
                  )
                }
              >
                {preselectedProject ? "Вернуться к QR-кодам проекта" : "Сначала осмотреться в кабинете"}
              </button>
            </p>
          )}

          {!rerun && <WizardFooter />}

          <LandingProPaywall
            open={landingPaywallOpen}
            onClose={() => {
              setLandingPaywallOpen(false);
              setIntent(null);
            }}
            heading={
              intent === "event"
                ? {
                    title: "Сайт мероприятия — на тарифе PRO",
                    text: "Дата, место, программа, спикеры и регистрация гостей на одной странице. Поменяли программу — QR на афишах остаётся тем же.",
                  }
                : undefined
            }
            freeAlternatives={[
              ...(intent === "event"
                ? [
                    {
                      title: "Регистрация на мероприятие",
                      text: "Бесплатная анкета по QR: имя, телефон, сколько придёт — заявки в кабинет и мессенджер",
                      onSelect: () => {
                        setLandingPaywallOpen(false);
                        trackEvent("setup.alternative_clicked", { from: "event_paywall", to: "form" });
                        setFormPresetId("event_registration");
                        chooseIntent("form");
                      },
                    },
                  ]
                : []),
              {
                title: "QR-визитка",
                text: "Имя, чем занимаетесь, телефон, мессенджеры и ссылки на одной странице",
                onSelect: () => {
                  setLandingPaywallOpen(false);
                  trackEvent("setup.alternative_clicked", { from: "landing_paywall", to: "card" });
                  chooseIntent("card");
                },
              },
              {
                title: "Прямая ссылка",
                text: "QR ведёт на сайт, соцсеть, видео, презентацию или документ в облаке",
                onSelect: () => {
                  setLandingPaywallOpen(false);
                  trackEvent("setup.alternative_clicked", { from: "landing_paywall", to: "redirect" });
                  chooseIntent("redirect");
                },
              },
            ]}
          />
        </div>
      </SetupWizardShell>
    );
  }

  const isReviews = intent === "reviews";
  const isRedirect = intent === "redirect";
  const redirectMapPlatform =
    isRedirect && !loading && !rerun && !(usingExistingOrg && existingHasReviewPlatform)
      ? detectMapReviewLink(form.redirectUrl)
      : null;
  const isMenu = intent === "menu";
  const isCard = intent === "card";
  const isForm = intent === "form";
  const reviewsNeedLink = isReviews && (!usingExistingOrg || !existingHasReviewPlatform);
  const yandexRequired = reviewsNeedLink && reviewPlatform === "yandex";
  const yandexNeedsCheck = Boolean(yandexRequired && !yandexConfirmedUrl);

  const autoSubmitExisting =
    usingExistingOrg &&
    (intent === "landing" ||
      intent === "menu" ||
      (intent === "reviews" && existingHasReviewPlatform) ||
      (intent === "card" && !!selectedEstablishment?.businessCardId));

  if (loading && autoSubmitExisting) {
    return (
      <SetupWizardShell>
        <div className="max-w-lg mx-auto w-full text-center space-y-4 py-16">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-indigo-100 text-indigo-600">
            <QrCode className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-semibold text-gray-900">Создаём QR-код…</h1>
          <p className="text-sm text-gray-500">Проект {quotedEstablishmentName(selectedEstablishment?.name)}</p>
        </div>
      </SetupWizardShell>
    );
  }

  return (
    <SetupWizardShell>
      <div className="max-w-lg mx-auto w-full space-y-8">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 text-sm font-medium">
            <Sparkles className="w-4 h-4" />
            {rerun ? "Повторный просмотр" : hasExistingOrgs ? "Настройка QR" : "Первый запуск"}
          </div>
          <h1 className="text-3xl font-bold text-gray-900">
            {isReviews
              ? "Настройка сбора отзывов"
              : isRedirect
                ? "QR-код на ссылку"
                : isMenu
                  ? "Настройка QR-меню"
                  : isCard
                    ? "Ваша QR-визитка"
                    : isForm
                      ? "Анкета по QR-коду"
                      : "Настройка микросайта"}
          </h1>
          <p className="text-gray-600 max-w-md mx-auto text-sm leading-relaxed">
            {isCard ? (
              "Имя и телефон — и визитка готова. Фото, услуги и цены добавите потом в кабинете."
            ) : usingExistingOrg ? (
              <>
                Создаём QR-код для проекта{" "}
                <strong className="text-gray-950 font-semibold">{quotedEstablishmentName(selectedEstablishment?.name)}</strong>.
                {isReviews
                  ? " Укажите ссылку на вашу карточку в Яндекс.Картах или 2GIS."
                  : isRedirect
                    ? " Введите ссылку, по которой будут переходить гости."
                    : isMenu
                      ? " Подтвердите создание QR-кода с базовым меню."
                      : isForm
                        ? " Выберите шаблон анкеты — вопросы поменяете потом."
                        : intent === "event"
                          ? " Разделы мероприятия и регистрация добавятся на микросайт проекта."
                          : " Подтвердите создание QR-кода для микросайта."}
              </>
            ) : isReviews ? (
              "Укажите название проекта и ссылку на карточку в Яндекс.Картах или 2GIS. Мы сгенерируем QR-код, который сразу начнёт собирать отзывы."
            ) : isRedirect ? (
              "Вставьте ссылку — QR-код будет готов сразу. Ссылку потом можно поменять в кабинете без перепечатки."
            ) : isMenu ? (
              "Введите название проекта. Мы создадим базовое меню с примерами позиций и QR-код для гостей."
            ) : isForm ? (
              "Выберите шаблон и укажите название проекта. Вопросы, варианты ответов и текст после отправки поменяете в кабинете."
            ) : intent === "event" ? (
              "Название, дата и место — остальное по желанию. Мы соберём страницу мероприятия с регистрацией и дадим QR-код для афиш и соцсетей."
            ) : (
              "Введите название проекта. Мы автоматически создадим для него микросайт и рабочий QR-код."
            )}
          </p>
        </div>

        <WizardStepper labels={stepLabels} current={stepIndex("form")} />

        <Card>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {error && (
              <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">
                {error}
                {cardEditorProjectId && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href={`/dashboard/projects/${cardEditorProjectId}/card`}
                      className="inline-flex h-10 items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
                    >
                      Изменить мою визитку
                    </Link>
                    <Link
                      href="/dashboard/subscription"
                      className="inline-flex h-10 items-center rounded-xl border border-indigo-200 bg-white px-4 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                    >
                      Тариф «Сеть»
                    </Link>
                  </div>
                )}
              </div>
            )}

            {isCard && (
              <>
                <TaplinkImportPanel
                  from="wizard"
                  compact
                  initialUrl={taplinkParam}
                  onImported={applyTaplinkImport}
                />
                <Input
                  label="Имя *"
                  className="max-sm:text-base"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Например: Сергей Иванов"
                  autoComplete="name"
                />
                <div>
                  <Input
                    label="Чем занимаетесь"
                    className="max-sm:text-base"
                    value={cardForm.profession}
                    onChange={(e) => setCardForm({ ...cardForm, profession: e.target.value })}
                    placeholder="Например: Электрик"
                    list="setup-card-professions"
                  />
                  <datalist id="setup-card-professions">
                    {MASTER_PROFESSION_SUGGESTIONS.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <Input
                    label="Телефон"
                    className="max-sm:text-base"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+7 (999) 123-45-67"
                  />
                  <label className="mt-2 flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                      checked={cardForm.whatsappSame}
                      onChange={(e) => setCardForm({ ...cardForm, whatsappSame: e.target.checked })}
                    />
                    На этот номер есть WhatsApp
                  </label>
                  <p className="mt-1 text-xs text-gray-500">
                    Не хотите показывать номер — оставьте пустым и укажите Telegram или MAX.
                  </p>
                </div>
                <Input
                  label="Telegram (необязательно)"
                  className="max-sm:text-base"
                  value={cardForm.telegram}
                  onChange={(e) => setCardForm({ ...cardForm, telegram: e.target.value })}
                  onBlur={() => setTelegramTouched(true)}
                  error={telegramTouched ? telegramInputError(cardForm.telegram) ?? undefined : undefined}
                  placeholder="@username"
                />
                <Input
                  label="MAX (необязательно)"
                  className="max-sm:text-base"
                  value={cardForm.maxUrl}
                  onChange={(e) => setCardForm({ ...cardForm, maxUrl: e.target.value })}
                  placeholder="Ссылка на профиль: max.ru/…"
                  inputMode="url"
                />
                <Input
                  label="Город или район работы (необязательно)"
                  className="max-sm:text-base"
                  value={cardForm.serviceArea}
                  onChange={(e) => setCardForm({ ...cardForm, serviceArea: e.target.value })}
                  placeholder="Например: Казань, выезд по городу"
                />
              </>
            )}

            {intent === "event" && (
              <fieldset>
                <legend className="mb-2 block text-sm font-medium text-gray-700">Какое мероприятие</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {EVENT_TEMPLATES.map((t) => {
                    const active = t.id === eventForm.template;
                    return (
                      <label
                        key={t.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                          active ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-gray-200 bg-white hover:border-indigo-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="eventTemplate"
                          value={t.id}
                          checked={active}
                          onChange={() => setEventForm((prev) => ({ ...prev, template: t.id }))}
                          className="sr-only"
                        />
                        <span className="text-xl leading-none" aria-hidden>{t.emoji}</span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-gray-900">{t.name}</span>
                          <span className="block text-xs text-gray-500 leading-snug">{t.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <a
                  href={`/q/${getEventTemplate(eventForm.template).demoCode}`}
                  target="_blank"
                  rel="noopener"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Посмотреть пример, как увидит гость
                </a>
              </fieldset>
            )}

            {!usingExistingOrg && !isCard && !isRedirect && (
              <div>
                <Input
                  label={intent === "event" ? "Название мероприятия *" : "Название проекта *"}
                  className="max-sm:text-base"
                  error={error === "Укажите название проекта" || error === "Укажите название мероприятия" ? error : undefined}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={
                    intent === "event"
                      ? eventForm.template === "party"
                        ? "Например: Новогодняя вечеринка 2027"
                        : "Например: Конференция «Ресторанный маркетинг»"
                      : "Например: кафе «Ромашка»"
                  }
                />
              </div>
            )}

            {intent === "event" && (
              <>
                <Input
                  label="Когда *"
                  className="max-sm:text-base"
                  maxLength={EVENT_LIMITS.date}
                  error={error === "Укажите дату и время мероприятия" ? error : undefined}
                  value={eventForm.date}
                  onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })}
                  placeholder="Например: 15 марта, 19:00"
                />
                <Input
                  label="Где (необязательно)"
                  className="max-sm:text-base"
                  maxLength={EVENT_LIMITS.place}
                  value={eventForm.place}
                  onChange={(e) => setEventForm({ ...eventForm, place: e.target.value })}
                  placeholder="Например: Лофт «Кислород», Казань, ул. Баумана, 1"
                />
                <EventTextarea
                  label="О мероприятии (необязательно)"
                  maxLength={EVENT_LIMITS.about}
                  rows={3}
                  value={eventForm.about}
                  onChange={(v) => setEventForm({ ...eventForm, about: v })}
                  placeholder="Для кого, о чём, что получит гость. Вход свободный по регистрации."
                />
                <EventTextarea
                  label={`${getEventTemplate(eventForm.template).programLabel} (необязательно, по строке на пункт)`}
                  maxLength={EVENT_LIMITS.program}
                  rows={4}
                  value={eventForm.program}
                  onChange={(v) => setEventForm({ ...eventForm, program: v })}
                  placeholder={getEventTemplate(eventForm.template).programPlaceholder}
                />
                <EventTextarea
                  label={`${getEventTemplate(eventForm.template).peopleLabel} (необязательно, «Имя — о ком»)`}
                  maxLength={EVENT_LIMITS.people}
                  rows={3}
                  value={eventForm.people}
                  onChange={(v) => setEventForm({ ...eventForm, people: v })}
                  placeholder={getEventTemplate(eventForm.template).peoplePlaceholder}
                />
                <p className="text-xs text-gray-500 leading-relaxed">
                  Создадим страницу с регистрацией гостей и разделами из того, что вы заполнили. Пустые поля — без разделов, примеров
                  в чужом тексте гость не увидит. Обложку, фото и ссылки добавите потом в редакторе микросайта.
                </p>
              </>
            )}

            {isForm && (
              <fieldset>
                <legend className="mb-2 block text-sm font-medium text-gray-700">Шаблон анкеты</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {FORM_PRESETS.map((p) => {
                    const active = p.id === formPresetId;
                    return (
                      <label
                        key={p.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                          active ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500" : "border-gray-200 bg-white hover:border-indigo-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="formPreset"
                          value={p.id}
                          checked={active}
                          onChange={() => setFormPresetId(p.id)}
                          className="sr-only"
                        />
                        <span className="text-xl leading-none" aria-hidden>{p.emoji}</span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-gray-900">{p.name}</span>
                          <span className="block text-xs text-gray-500 leading-snug">{p.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <a
                  href={`/q/demo-form?t=${formPresetId}`}
                  target="_blank"
                  rel="noopener"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Посмотреть, как увидит гость
                </a>
              </fieldset>
            )}

            {isRedirect && (
              <>
                <div>
                  <Input
                    label="Ссылка *"
                    className="max-sm:text-base"
                    type="text"
                    inputMode="url"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={form.redirectUrl}
                    onChange={(e) => setForm({ ...form, redirectUrl: e.target.value })}
                    placeholder="https://example.com"
                    required
                  />
                  <p className="text-xs text-gray-500 mt-1.5 flex items-start gap-1 leading-relaxed">
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-500" />
                    {paidFeatures
                      ? "При сканировании QR-кода гости будут сразу переходить по этой ссылке."
                      : `На бесплатном тарифе гость ${REDIRECT_INTERSTITIAL_SECONDS} сек. видит экран QrStars и переходит по ссылке. В PRO — переход сразу.`}
                  </p>
                  {redirectMapPlatform && (
                    <MapReviewHint
                      platform={redirectMapPlatform}
                      onReviews={() => {
                        trackEvent("setup.alternative_clicked", { from: "maps_link", to: "reviews" });
                        startReviewsFromLink(form.redirectUrl, redirectMapPlatform, "maps_link");
                      }}
                    />
                  )}
                </div>
                {!usingExistingOrg && (
                  <Input
                    label="Название проекта (необязательно)"
                    className="max-sm:text-base"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={projectNameFromUrl(form.redirectUrl) ?? "Подставим из ссылки"}
                  />
                )}
              </>
            )}

            {isReviews && reviewsNeedLink && (
              <div>
                <p className="mb-2 text-sm font-medium text-gray-700">Куда отправлять гостей с оценкой 4–5★</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Площадка для отзывов">
                  {(
                    [
                      { id: "yandex", label: "Яндекс.Карты" },
                      { id: "2gis", label: "2GIS" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={reviewPlatform === option.id}
                      onClick={() => {
                        setReviewPlatform(option.id);
                        setError("");
                        setYandexUrlFieldError("");
                        setTwoGisFieldError("");
                      }}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${
                        reviewPlatform === option.id
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500"
                          : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-gray-500">
                  На бесплатном тарифе — одна площадка. Обе сразу и Авито — в PRO.
                </p>
              </div>
            )}

            {isReviews && reviewsNeedLink && reviewPlatform === "2gis" && (
              <div>
                <Input
                  label="Ссылка на карточку в 2GIS *"
                  className="max-sm:text-base"
                  type="url"
                  inputMode="url"
                  value={form.twoGisUrl}
                  onChange={(e) => {
                    setTwoGisFieldError("");
                    setTwoGisWarning("");
                    setForm({ ...form, twoGisUrl: e.target.value });
                  }}
                  placeholder="https://2gis.ru/moscow/firm/…"
                  error={twoGisFieldError || undefined}
                />
                {twoGisWarning && (
                  <div
                    role="alert"
                    className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                  >
                    <p className="flex items-start gap-2 leading-relaxed">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <span>{twoGisWarning}</span>
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2 pl-6">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={loading}
                        onClick={() => {
                          const check = checkTwoGisInput(form.twoGisUrl);
                          twoGisAcceptedRef.current = form.twoGisUrl;
                          trackEvent("setup.link_warning", {
                            intent: intent ?? undefined,
                            reason: check.ok && check.warning ? check.reason : undefined,
                            accepted: true,
                            input: form.twoGisUrl.trim().slice(0, 200),
                          });
                          void createFromForm();
                        }}
                      >
                        Всё равно сохранить
                      </Button>
                      {(() => {
                        const check = checkTwoGisInput(form.twoGisUrl);
                        return check.ok ? (
                          <a
                            href={check.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-sm font-medium text-amber-800 hover:underline"
                          >
                            Открыть ссылку <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : null;
                      })()}
                    </div>
                  </div>
                )}
                <p className="text-xs text-gray-500 mt-1.5 flex items-start gap-1 leading-relaxed">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-500" />
                  Откройте свою организацию в 2GIS, нажмите «Поделиться» и скопируйте ссылку. Гости с
                  оценкой 4–5★ сразу попадут в форму отзыва.
                </p>
              </div>
            )}

            {isReviews && reviewsNeedLink && reviewPlatform === "yandex" && (
              <div>
                <YandexMapsOrgConfirm
                  ref={yandexCheckRef}
                  label={`Ссылка на карточку в Яндекс.Картах${yandexRequired ? " *" : ""}`}
                  value={form.yandexMapsUrl}
                  required={false}
                  previewOnBlur={false}
                  error={yandexUrlFieldError}
                  projectName={selectedEstablishment?.name || form.name}
                  onPreviewReadyChange={setYandexPreviewReady}
                  onChange={(url) => {
                    setYandexUrlFieldError("");
                    setForm({ ...form, yandexMapsUrl: url });
                  }}
                  onConfirmedChange={setYandexConfirmedUrl}
                  onConfirmed={(url, orgName) => {
                    setYandexConfirmedUrl(url);
                    void createFromForm(url, orgName);
                  }}
                />
                {yandexUrlFieldError && (
                  <button
                    type="button"
                    onClick={() => {
                      changeStep("intent");
                      setError("");
                      setYandexUrlFieldError("");
                    }}
                    className="mt-1 text-sm font-medium text-indigo-600 hover:text-indigo-800"
                  >
                    Назад к выбору сценария — прямая ссылка или визитка, если карточки нет
                  </button>
                )}
                <p className="text-xs text-gray-500 mt-1.5 flex items-start gap-1 leading-relaxed">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-500" />
                  Гости с оценкой 4–5★ перейдут сюда оставить отзыв. Нужна ссылка именно на вашу
                  организацию, не на поиск.
                </p>
                <YandexMapsUrlHelper
                  defaultOpen={!form.yandexMapsUrl.trim()}
                  searchName={form.name || selectedEstablishment?.name || ""}
                />
                <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                  Другие площадки (2GIS, Авито) можно добавить позже в настройках проекта.
                </p>
              </div>
            )}

            {isReviews && reviewsNeedLink && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-xs text-gray-600 leading-relaxed">
                Карточки на картах пока нет? Начните с{" "}
                <button
                  type="button"
                  onClick={() => {
                    trackEvent("setup.alternative_clicked", { from: "reviews_no_card", to: "card" });
                    chooseIntent("card");
                  }}
                  className="font-medium text-indigo-600 hover:text-indigo-800"
                >
                  QR-визитки
                </button>{" "}
                или{" "}
                <button
                  type="button"
                  onClick={() => {
                    trackEvent("setup.alternative_clicked", { from: "reviews_no_card", to: "redirect" });
                    chooseIntent("redirect");
                  }}
                  className="font-medium text-indigo-600 hover:text-indigo-800"
                >
                  прямой ссылки
                </button>
                . Сбор отзывов можно включить на этом же QR позже.
              </div>
            )}

            {intent === "landing" && (
              <>
                <Input
                  label="Номер телефона (необязательно)"
                  className="max-sm:text-base"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Например: +7 (999) 123-45-67"
                />
                <div>
                  <YandexMapsOrgConfirm
                    label="Ссылка на Яндекс.Карты (необязательно)"
                    value={form.yandexMapsUrl}
                    onChange={(url) => setForm({ ...form, yandexMapsUrl: url })}
                    onConfirmedChange={setYandexConfirmedUrl}
                    placeholder="https://yandex.ru/maps/org/..."
                  />
                  <p className="text-xs text-gray-500 mt-1.5 flex items-start gap-1 leading-relaxed">
                    <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-500" />
                    Если указать ссылку, на микросайте появится блок сбора отзывов. Довольных гостей мы направим на Яндекс.Карты.
                  </p>
                </div>
              </>
            )}

            {!isRedirect && intent !== "reviews" && !isCard && (
              <details
                className="group rounded-lg border border-slate-200 bg-slate-50/50"
                open={requisitesOpen}
                onToggle={(e) => setRequisitesOpen(e.currentTarget.open)}
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-gray-900 [&::-webkit-details-marker]:hidden">
                  Реквизиты (необязательно)
                  <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition group-open:rotate-180" />
                </summary>
                <div className="space-y-4 border-t border-slate-200 px-4 py-4">
                  <p className="text-xs text-gray-500 leading-relaxed">
                    {LEGAL_REQUISITES_HINT} Можно заполнить позже в настройках проекта.
                  </p>
                  <Input
                    label="Юридическое наименование"
                    value={form.legalName}
                    onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                    placeholder="ИП Иванов Иван Иванович / ООО «Название»"
                    className="max-sm:text-base"
                  />
                  <Input
                    label="ИНН"
                    inputMode="numeric"
                    value={form.inn}
                    onChange={(e) => setForm({ ...form, inn: e.target.value })}
                    placeholder="123456789012"
                    className="max-sm:text-base"
                  />
                  {form.legalName.trim() && form.inn.trim() ? (
                    <p className="text-xs text-green-600">
                      ✓ {LEGAL_REQUISITES_READY}
                    </p>
                  ) : form.legalName.trim() || form.inn.trim() ? (
                    <p className="text-xs text-amber-600">
                      ⚠ {LEGAL_REQUISITES_INCOMPLETE}
                    </p>
                  ) : null}
                </div>
              </details>
            )}

            {/* Дубль ошибки у кнопки: форма отзывов длинная, и на телефоне текст вверху не виден —
                человек жал «Создать» 19 раз, не понимая, что не так (2026-11-25). */}
            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </p>
            )}

            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  changeStep("intent");
                  setError("");
                }}
                className="w-full whitespace-nowrap sm:w-auto sm:min-w-[8rem]"
              >
                <ChevronLeft className="w-4 h-4 mr-1 inline shrink-0" />
                Назад
              </Button>
              <Button
                type={yandexNeedsCheck ? "button" : "submit"}
                className="w-full sm:flex-1"
                disabled={loading || (yandexNeedsCheck && yandexPreviewReady)}
                onClick={
                  yandexNeedsCheck
                    ? () => {
                        if (!form.yandexMapsUrl.trim()) {
                          setYandexUrlFieldError(
                            "Укажите ссылку на карточку в Яндекс.Картах. Если карточки нет — вернитесь и выберите прямую ссылку или визитку."
                          );
                          return;
                        }
                        void yandexCheckRef.current?.check();
                      }
                    : undefined
                }
              >
                {loading ? (
                  "Создаём..."
                ) : yandexNeedsCheck && !yandexPreviewReady ? (
                  "Проверить ссылку"
                ) : yandexNeedsCheck ? (
                  "Подтвердите карточку выше"
                ) : (
                  <>
                    <QrCode className="w-5 h-5 mr-2" />
                    {isCard ? "Создать визитку" : "Создать QR-код"}
                  </>
                )}
              </Button>
            </div>
            {!isReviews && !isRedirect && !isCard && (
              <p className="text-xs text-gray-500 text-center leading-relaxed pt-1">
                {isForm
                  ? "Вопросы, варианты ответов и текст после отправки меняются в разделе «Формы»."
                  : isMenu
                  ? "Добавить фото, изменить цены и включить корзину можно в разделе «Микросайт»."
                  : "Наполнить микросайт (добавить меню, Wi‑Fi, ссылки на соцсети) можно будет в личном кабинете."}
              </p>
            )}
          </form>
        </Card>

        <div className="rounded-xl border border-gray-200 bg-white/80 p-4 text-sm text-gray-600 space-y-2">
          <p className="font-semibold text-gray-900 flex items-center gap-2">
            <Store className="w-4 h-4 text-indigo-600" />
            Что вы получите в результате:
          </p>
          {isReviews ? (
            <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <li>Готовый QR-код, открывающий форму оценки 1–5★</li>
              <li>Умную маршрутизацию: хорошие отзывы идут на {reviewPlatform === "2gis" ? "2GIS" : "Яндекс.Карты"}, плохие — вам на почту или в Telegram</li>
              <li>Возможность в любой момент добавить на страницу меню или пароль от Wi-Fi</li>
            </ul>
          ) : isRedirect ? (
            <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <li>
                {paidFeatures
                  ? "Динамический QR-код, мгновенно перенаправляющий гостей по вашей ссылке"
                  : "Динамический QR-код: переход через короткий экран QrStars (на PRO — мгновенно)"}
              </li>
              <li>Возможность менять ссылку в личном кабинете без перепечатки самого QR-кода</li>
              <li>Доступ к визуальному конструктору дизайна QR-кода</li>
            </ul>
          ) : isCard ? (
            <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <li>Страницу-визитку с кнопками «Позвонить», WhatsApp, Telegram и MAX</li>
              <li>QR-код для наклейки, магнита или бумажной визитки</li>
              <li>Ссылку на визитку, которую можно отправить клиенту в мессенджер</li>
            </ul>
          ) : isForm ? (
            <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <li>QR-код, который сразу открывает анкету на телефоне гостя</li>
              <li>Ответы в кабинете и уведомления в Telegram, MAX или на почту</li>
              <li>Конструктор: свои вопросы, варианты, оценки, обязательные поля</li>
            </ul>
          ) : intent === "event" ? (
            <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <li>Страницу мероприятия: дата, место, программа, спикеры или артисты</li>
              <li>Регистрацию гостей — заявки в кабинете и уведомления в Telegram, MAX или на почту</li>
              <li>QR-код для афиши, билета и соцсетей — программу можно менять без перепечатки</li>
            </ul>
          ) : isMenu ? (
            <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <li>QR-код с готовым меню из нескольких категорий и позиций</li>
              <li>Редактор меню в личном кабинете — цены, фото, описания</li>
              <li>Гости видят меню сразу после сканирования, без приложений</li>
            </ul>
          ) : (
            <ul className="list-disc list-inside space-y-1.5 text-xs text-gray-600 leading-relaxed">
              <li>Мобильную страницу проекта с вашим фирменным стилем</li>
              <li>Удобный редактор для добавления меню, Wi‑Fi, контактов и ссылок на соцсети</li>
              <li>Возможность легко подключить сбор отзывов в любой момент</li>
            </ul>
          )}
        </div>

        {!rerun && <WizardFooter />}
      </div>
    </SetupWizardShell>
  );
}

/** Многострочное поле мастера мероприятия — в стиле `Input`. */
function EventTextarea({
  label,
  value,
  onChange,
  placeholder,
  rows,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows: number;
  maxLength: number;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-sm font-medium text-gray-700">{label}</span>
      <textarea
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-base sm:text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-y"
        rows={rows}
        maxLength={maxLength}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
