import { NextResponse } from "next/server";
import { getPreset } from "@/lib/form-config";
import { formCreateFromPreset } from "@/lib/form-create";
import { logUserEvent } from "@/lib/user-events-server";
import { PLAN_LIMIT_HIT_EVENT } from "@/lib/user-events";
import prisma from "@/lib/prisma";
import { generateQRCode, parseHttpUrl } from "@/lib/utils";
import { requireDbUserId } from "@/lib/session-user";
import { DEMO_QR_PREFIX } from "@/lib/demo-qrcodes";
import {
  canAddEstablishment,
  effectivePlan,
  findActiveSubscription,
  getUpgradeHint,
  hasPaidFeatures,
} from "@/lib/subscription-utils";
import { LANDING_UPGRADE_ERROR } from "@/lib/qr-mode-access";
import { requireEstablishmentAccess } from "@/lib/establishment-access";
import {
  DEFAULT_PAGE_MODULES,
  GUEST_PAGE_MODULES,
  pageModulesToJson,
} from "@/lib/page-modules";
import { starterMenuCreateInput } from "@/lib/setup-starter-menu";
import { buildEventStarter, parseEventStarterInput, type EventStarter } from "@/lib/setup-starter-event";
import { seedEventMicrosite } from "@/lib/setup-event-seed";
import {
  YANDEX_MAPS_INVALID_ERROR,
  normalizeYandexMapsUrl,
  yandexMapsUrlError,
} from "@/lib/yandex-maps-url";
import {
  industryQrStylePreset,
  professionQrStylePreset,
  parseEstablishmentIndustry,
} from "@/lib/establishment-industry";
import { ensureQrStylePresets } from "@/lib/ensure-qr-style-presets";
import { isGeneratorStyleLayout } from "@/lib/generator-style";
import { QR_CODE_TEMPLATES, isBuiltInQrStyleTemplateId, qrStylePresetTemplateId } from "@/lib/qr-code-templates";
import { findRedirectUrlProblem } from "@/lib/redirect-url";
import { issueProIntroOffer } from "@/lib/subscription-intro-offer";
import {
  cardTextFieldsFromBody,
  maxHref,
  normalizeCardGallery,
  normalizeCardServices,
  phoneDigits,
  sanitizeSocialLinksInput,
} from "@/lib/business-card";
import { ensureDefaultEmailContact } from "@/lib/owner-messenger-notify";
import { checkTwoGisInput, extractPastedUrl } from "@/lib/two-gis-url";
import { projectNameFromUrl } from "@/lib/redirect-project-name";

function resolveYandexMapsUrl(raw: string | undefined): {
  normalized: string | null;
  error: string | null;
} {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return { normalized: null, error: null };
  }
  const error = yandexMapsUrlError(trimmed);
  if (error) {
    return { normalized: null, error };
  }
  return { normalized: normalizeYandexMapsUrl(trimmed)!, error: null };
}

export type SetupIntent = "reviews" | "landing" | "redirect" | "menu" | "card" | "form" | "file" | "wifi" | "event";

const CONTACT_PROVIDER_PRIORITY = ["TELEGRAM", "MAX", "EMAIL"] as const;

/**
 * Канал для формы «Оставить заявку» на новой визитке: мессенджер, если подключён,
 * иначе email регистрации — чтобы форма работала сразу, без похода в настройки.
 */
async function pickCardContactMessengerId(userId: string): Promise<string | null> {
  const findBest = async () => {
    const contacts = await prisma.messengerContact.findMany({
      where: { userId },
      select: { id: true, provider: true },
      orderBy: { createdAt: "asc" },
    });
    for (const provider of CONTACT_PROVIDER_PRIORITY) {
      const match = contacts.find((c) => c.provider === provider);
      if (match) return match.id;
    }
    return null;
  };
  const existing = await findBest();
  if (existing) return existing;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user?.email) return null;
  await ensureDefaultEmailContact(userId, user.email);
  return findBest();
}

/**
 * Дизайн, перенесённый из генератора на лендинге, применяется к первому QR пользователя
 * вместо отраслевого пресета. Дальше — обычные пресеты, чтобы не навязывать стиль.
 */
async function findFirstQrGeneratorStyleId(userId: string): Promise<string | null> {
  const hasQr = await prisma.qRCode.findFirst({ where: { userId }, select: { id: true } });
  if (hasQr) return null;
  const templates = await prisma.template.findMany({
    where: { userId },
    select: { id: true, layout: true },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return templates.find((t) => isGeneratorStyleLayout(t.layout))?.id ?? null;
}

const REDIRECT_NOT_A_LINK_ERROR =
  "Нужна ссылка: вставьте адрес страницы, например https://example.com. Чтобы показать телефон и контакты — выберите «QR-визитку»";

export async function POST(request: Request) {
  const auth = await requireDbUserId();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const userId = auth.userId;
  const body = await request.json();
  const {
    name,
    yandexMapsUrl,
    twoGisUrl,
    phone,
    legalName,
    inn,
    redirectUrl,
    qrLabel: rawQrLabel,
    industry: rawIndustry,
    intent: rawIntent,
    establishmentId: rawEstablishmentId,
  } = body as {
    name?: string;
    yandexMapsUrl?: string;
    twoGisUrl?: string;
    phone?: string;
    legalName?: string;
    inn?: string;
    redirectUrl?: string;
    qrLabel?: string;
    industry?: string;
    intent?: string;
    establishmentId?: string;
    formPresetId?: string;
    formTitle?: string;
    profession?: string;
    whatsapp?: string;
    telegram?: string;
    maxUrl?: string;
    serviceArea?: string;
    /** Импорт с Taplink (JSON): описание, фото, услуги, ссылки — поверх полей мастера. */
    importedCard?: string;
  };

  let establishmentId = rawEstablishmentId?.trim() || undefined;

  const intent: SetupIntent =
    rawIntent === "redirect"
      ? "redirect"
      : rawIntent === "landing"
        ? "landing"
        : rawIntent === "menu"
          ? "menu"
          : rawIntent === "card"
            ? "card"
            : rawIntent === "form"
              ? "form"
              : rawIntent === "file"
                ? "file"
                : rawIntent === "wifi"
                  ? "wifi"
                  : rawIntent === "event"
                    ? "event"
                    : "reviews";
  let trimmedName = name?.trim();
  const yandexResolved = resolveYandexMapsUrl(yandexMapsUrl);
  const trimmedYandex = yandexResolved.normalized;
  // Для отзывов на FREE достаточно одной площадки: Яндекс.Карты или 2GIS.
  const rawTwoGis = twoGisUrl?.trim() || "";
  // Мягкая проверка: не-карточку 2GIS и чужой сайт сохраняем, только если владелец
  // подтвердил предупреждение в мастере («Всё равно сохранить» → twoGisUrlConfirmed).
  const twoGisCheck = rawTwoGis ? checkTwoGisInput(rawTwoGis) : null;
  const twoGisConfirmed = body?.twoGisUrlConfirmed === true;
  const normalizedTwoGis =
    twoGisCheck?.ok && (!twoGisCheck.warning || twoGisConfirmed) ? twoGisCheck.url : null;
  // Как в карточке QR: «example.com» без схемы дополняем до https://
  // Вставили текст со ссылкой («Наш сайт: example.com/promo») — берём саму ссылку.
  const rawRedirect = typeof redirectUrl === "string" ? extractPastedUrl(redirectUrl) : "";
  const trimmedRedirect =
    rawRedirect && !/^[a-z][a-z0-9+.-]*:/i.test(rawRedirect) ? `https://${rawRedirect}` : rawRedirect;
  const trimmedQrLabel = rawQrLabel?.trim();
  const trimmedLegalName = legalName?.trim() || null;
  const trimmedInn = inn?.trim() || null;
  const industry = parseEstablishmentIndustry(rawIndustry);
  if (rawIndustry !== undefined && !industry) {
    return NextResponse.json({ error: "Некорректная отрасль" }, { status: 400 });
  }
  const professionPreset =
    rawIntent === "card" ? professionQrStylePreset(body.profession) : null;
  // Стиль, выбранный на предпросмотре до регистрации, важнее отраслевого и стиля из генератора.
  const chosenPreset = QR_CODE_TEMPLATES.find((preset) => preset.id === body.qrStylePresetId)?.id;
  const qrStyleTemplateId =
    (chosenPreset ? qrStylePresetTemplateId(chosenPreset) : null) ??
    (await findFirstQrGeneratorStyleId(userId)) ??
    qrStylePresetTemplateId(professionPreset ?? industryQrStylePreset(industry));
  // Свой стиль (из генератора) клиент не найдёт среди встроенных — отдаём его вместе с QR,
  // иначе мастер показывал и скачивал обычный ч/б код.
  const qrStyleTemplate = isBuiltInQrStyleTemplateId(qrStyleTemplateId)
    ? null
    : await prisma.template.findFirst({
        where: { id: qrStyleTemplateId, userId },
        select: { id: true, name: true, layout: true },
      });
  const qualifiedOnboarding = true;

  if (intent === "redirect") {
    if (!trimmedRedirect) {
      return NextResponse.json({ error: "Укажите ссылку для перенаправления" }, { status: 400 });
    }
    const parsedRedirect = parseHttpUrl(trimmedRedirect);
    // «https://Мой сайт» парсится как URL, но хост без точки — это название, а не адрес.
    if (!parsedRedirect || !parsedRedirect.hostname.includes(".")) {
      return NextResponse.json({ error: REDIRECT_NOT_A_LINK_ERROR }, { status: 400 });
    }
    const redirectProblem = findRedirectUrlProblem(trimmedRedirect);
    if (redirectProblem) {
      return NextResponse.json({ error: redirectProblem }, { status: 400 });
    }
  }

  // «Просто QR на ссылку»: название проекта не спрашиваем — берём из адреса.
  if (!establishmentId && !trimmedName && intent === "redirect") {
    trimmedName = projectNameFromUrl(trimmedRedirect) ?? undefined;
  }

  // QR на файл: файл уже загружен через /api/file-assets/upload — привязываем только свой.
  // В поле ссылки люди вставляли путь к файлу на компьютере («C:\…\памятка.pdf»).
  let fileAsset: { id: string; title: string | null; fileName: string } | null = null;
  if (intent === "file") {
    const fileAssetId = typeof body.fileAssetId === "string" ? body.fileAssetId : "";
    fileAsset = fileAssetId
      ? await prisma.fileAsset.findFirst({
          where: { id: fileAssetId, userId },
          select: { id: true, title: true, fileName: true },
        })
      : null;
    if (!fileAsset) {
      return NextResponse.json({ error: "Загрузите файл" }, { status: 400 });
    }
    if (!establishmentId && !trimmedName) {
      trimmedName = (fileAsset.title || fileAsset.fileName).slice(0, 60);
    }
  }

  // QR на Wi‑Fi: гость подключается к сети одним нажатием.
  const wifiSsid = typeof body.wifiSsid === "string" ? body.wifiSsid.trim().slice(0, 64) : "";
  const wifiPassword =
    typeof body.wifiPassword === "string" ? body.wifiPassword.trim().slice(0, 128) : "";
  if (intent === "wifi") {
    if (!wifiSsid) {
      return NextResponse.json({ error: "Укажите название сети Wi‑Fi" }, { status: 400 });
    }
    if (wifiPassword && wifiPassword.length < 8) {
      return NextResponse.json(
        { error: "Пароль Wi‑Fi — не короче 8 символов. Если пароля нет, оставьте поле пустым" },
        { status: 400 }
      );
    }
    if (!establishmentId && !trimmedName) trimmedName = `Wi‑Fi ${wifiSsid}`.slice(0, 60);
  }
  const wifiData = {
    ssid: wifiSsid,
    password: wifiPassword || null,
    encryption: wifiPassword ? "WPA" : "nopass",
  };

  // Мероприятие: дата обязательна, программа и спикеры — только то, что ввёл владелец.
  let eventStarter: EventStarter | null = null;
  if (intent === "event") {
    const parsed = parseEventStarterInput(body as Record<string, unknown>);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    eventStarter = buildEventStarter(parsed.value);
  }
  const eventPlace =
    intent === "event" && typeof body.eventPlace === "string" ? body.eventPlace.trim().slice(0, 200) || null : null;

  if (!establishmentId && !trimmedName) {
    return NextResponse.json(
      { error: intent === "card" ? "Укажите имя" : intent === "event" ? "Укажите название мероприятия" : "Укажите название проекта" },
      { status: 400 }
    );
  }

  // Поля визитки (intent=card): имя → fullName, профессия → title.
  const cardFields = cardTextFieldsFromBody({
    title: body.profession,
    phone,
    whatsapp: body.whatsapp,
    telegram: body.telegram,
    maxUrl: body.maxUrl?.trim() ? maxHref(body.maxUrl) ?? body.maxUrl : body.maxUrl,
    serviceArea: body.serviceArea,
  });
  // Импорт с Taplink: поля мастера важнее, из импорта — только то, чего в мастере нет.
  let importedCardData: Record<string, unknown> = {};
  if (intent === "card" && typeof body.importedCard === "string" && body.importedCard.length < 100_000) {
    try {
      const raw = JSON.parse(body.importedCard) as Record<string, unknown>;
      if (raw && typeof raw === "object") {
        const textFields = cardTextFieldsFromBody({
          about: raw.about ?? undefined,
          avatarUrl: raw.avatarUrl ?? undefined,
          email: raw.email ?? undefined,
          address: raw.address ?? undefined,
          workHours: raw.workHours ?? undefined,
        });
        const services = normalizeCardServices(raw.services);
        const socialLinks = sanitizeSocialLinksInput(raw.socialLinks);
        const gallery = normalizeCardGallery(raw.gallery);
        importedCardData = {
          ...Object.fromEntries(Object.entries(textFields).filter(([, v]) => v)),
          ...(services.length ? { services } : {}),
          ...(socialLinks.length ? { socialLinks } : {}),
          ...(gallery.length ? { gallery } : {}),
        };
      }
    } catch {
      importedCardData = {};
    }
  }
  // Переехал с Taplink на FREE — персональный код «год PRO за 900 ₽» (PRO_TAPLINK_OFFER) на 7 дней
  // (тот же механизм, что письмо pro_offer_d14; страница тарифов подставляет цену сама).
  const issueTaplinkOffer = async () => {
    if (intent !== "card" || Object.keys(importedCardData).length === 0) return null;
    if (hasPaidFeatures(effectivePlan(await findActiveSubscription(userId)))) return null;
    try {
      const offer = await issueProIntroOffer(userId, new Date(), "taplink");
      if (offer.usedAt) return null;
      return { amountRub: offer.amountRub, listAmountRub: offer.listAmountRub, expiresAt: offer.expiresAt };
    } catch (err) {
      console.error("[quick-start] taplink offer failed", err);
      return null;
    }
  };
  if (intent === "card" && body.maxUrl?.trim() && !maxHref(body.maxUrl)) {
    return NextResponse.json(
      { error: "Ссылка на MAX должна вести на профиль, например https://max.ru/…" },
      { status: 400 }
    );
  }
  // Телефон или хотя бы один мессенджер: мастера без публичного номера уходили из мастера.
  const cardHasMessenger = Boolean(
    cardFields.whatsapp?.trim() || cardFields.telegram?.trim() || cardFields.maxUrl?.trim()
  );
  const cardPhoneDigits = phoneDigits(cardFields.phone).length;
  if (intent === "card" && cardPhoneDigits > 0 && cardPhoneDigits < 10) {
    return NextResponse.json(
      { error: "Проверьте телефон — в нём меньше 10 цифр" },
      { status: 400 }
    );
  }
  if (intent === "card" && cardPhoneDigits === 0 && !cardHasMessenger) {
    return NextResponse.json(
      { error: "Укажите телефон или Telegram / WhatsApp / MAX — чтобы клиенты могли связаться" },
      { status: 400 }
    );
  }

  if (twoGisCheck && !normalizedTwoGis && intent !== "landing") {
    if (twoGisCheck.ok && twoGisCheck.warning) {
      return NextResponse.json(
        { error: twoGisCheck.warning, twoGisWarning: twoGisCheck.reason, twoGisUrl: twoGisCheck.url },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: twoGisCheck.ok ? null : twoGisCheck.error }, { status: 400 });
  }

  if (intent === "reviews" && !establishmentId) {
    if (!trimmedYandex && !normalizedTwoGis) {
      const error =
        yandexResolved.error ||
        "Укажите ссылку на Яндекс.Карты или 2GIS — по ней гости с оценкой 4–5★ перейдут оставить отзыв";
      return NextResponse.json({ error }, { status: 400 });
    }
  } else if (yandexMapsUrl?.trim()) {
    if (!trimmedYandex) {
      return NextResponse.json(
        { error: yandexResolved.error || YANDEX_MAPS_INVALID_ERROR },
        { status: 400 }
      );
    }
  }

  if (intent === "landing" && twoGisUrl?.trim()) {
    try {
      new URL(twoGisUrl.trim());
    } catch {
      return NextResponse.json({ error: "Некорректная ссылка на 2GIS" }, { status: 400 });
    }
  }

  const formPreset = getPreset(body.formPresetId) ?? getPreset("blank")!;
  const formTitle = typeof body.formTitle === "string" ? body.formTitle : null;

  const qrMode =
    intent === "reviews"
      ? "REVIEW"
      : intent === "redirect"
        ? "REDIRECT"
        : intent === "menu"
          ? "MENU"
          : intent === "card"
            ? "BUSINESS_CARD"
            : intent === "form"
              ? "FORM"
              : intent === "file"
                ? "FILE"
                : intent === "wifi"
                  ? "WIFI"
                  : "LANDING"; // landing и event
  const qrLabel =
    trimmedQrLabel ||
    (intent === "reviews"
      ? "Отзывы"
      : intent === "redirect"
        ? "Редирект"
        : intent === "menu"
          ? "Меню"
          : intent === "card"
            ? "Визитка"
            : intent === "form"
              ? formPreset.name
              : intent === "file"
                ? "Файл"
                : intent === "wifi"
                  ? "Wi‑Fi"
                  : intent === "event"
                    ? "Мероприятие"
                    : "Основной");

  const ownedCount = await prisma.establishment.count({ where: { userId } });
  const subscription = await findActiveSubscription(userId);
  const plan = effectivePlan(subscription);

  // Мероприятие — это микросайт: тот же гейт PRO.
  if ((intent === "landing" || intent === "event") && !hasPaidFeatures(plan)) {
    logUserEvent(userId, PLAN_LIMIT_HIT_EVENT, { limit: "landing", plan, via: "wizard", intent });
    return NextResponse.json(
      {
        error: LANDING_UPGRADE_ERROR,
        upgradeRequired: "PRO",
      },
      { status: 403 }
    );
  }

  let attachedToExisting = false;
  if (establishmentId) {
    const access = await requireEstablishmentAccess(userId, establishmentId);
    if (!access.ok) {
      return NextResponse.json({ error: "Заведение не найдено" }, { status: 404 });
    }
  } else if (!canAddEstablishment(plan, ownedCount)) {
    // Мастер открылся из кэша браузера в режиме «первый запуск», хотя проект уже есть
    // (вернулись кнопкой «назад»). Новый QR бесплатный — кладём его в единственный проект,
    // а не отказываем после заполненной формы.
    const onlyProject =
      ownedCount === 1
        ? await prisma.establishment.findFirst({
            where: { userId },
            select: { id: true, businessCardId: true },
          })
        : null;
    if (onlyProject && intent !== "card") {
      establishmentId = onlyProject.id;
      attachedToExisting = true;
    } else {
      const hint = getUpgradeHint(plan, ownedCount);
      logUserEvent(userId, PLAN_LIMIT_HIT_EVENT, { limit: "projects", plan, via: "wizard", intent });
      const hasCard = intent === "card" && !!onlyProject?.businessCardId;
      return NextResponse.json(
        {
          error: hasCard
            ? "Визитка у вас уже есть — её можно изменить в редакторе. Вторая визитка — это второй проект, он доступен на тарифе «Сеть»."
            : hint?.message || "Достигнут лимит заведений на текущем тарифе",
          upgradeRequired: hint?.requiredPlan,
          ...(hasCard ? { cardEditorProjectId: onlyProject.id } : {}),
        },
        { status: 403 }
      );
    }
  }

  let code: string | undefined;
  for (let i = 0; i < 10; i++) {
    const candidate = generateQRCode();
    if (candidate.startsWith(DEMO_QR_PREFIX)) continue;
    const exists = await prisma.qRCode.findUnique({ where: { code: candidate } });
    if (!exists) {
      code = candidate;
      break;
    }
  }

  if (!code) {
    return NextResponse.json({ error: "Не удалось сгенерировать QR-код" }, { status: 500 });
  }

  await ensureQrStylePresets();

  const cardContactMessengerId =
    intent === "card" ? await pickCardContactMessengerId(userId) : null;
  const cardCreateData = (fullName: string) => ({
    user: { connect: { id: userId } },
    fullName: fullName.slice(0, 200),
    ...importedCardData,
    ...cardFields,
    contactEnabled: !!cardContactMessengerId,
    ...(cardContactMessengerId
      ? { contactMessenger: { connect: { id: cardContactMessengerId } } }
      : {}),
  });

  if (establishmentId) {
    const establishment = await prisma.establishment.findUnique({
      where: { id: establishmentId },
      select: {
        id: true,
        name: true,
        yandexMapsUrl: true,
        twoGisUrl: true,
        businessCardId: true,
        menuId: true,
        wifiConfigId: true,
      },
    });
    if (!establishment) {
      return NextResponse.json({ error: "Заведение не найдено" }, { status: 404 });
    }

    const effectiveYandex =
      trimmedYandex ||
      normalizeYandexMapsUrl(establishment.yandexMapsUrl?.trim() || "") ||
      null;
    const effectiveTwoGis = normalizedTwoGis || establishment.twoGisUrl?.trim() || null;
    if (intent === "reviews") {
      if (!effectiveYandex && !effectiveTwoGis) {
        const error =
          yandexResolved.error ||
          "Укажите ссылку на Яндекс.Карты или 2GIS — по ней гости с оценкой 4–5★ перейдут оставить отзыв";
        return NextResponse.json({ error }, { status: 400 });
      }
    }

    let menuReused = false;
    const qrcode = await prisma.$transaction(async (tx) => {
      const establishmentUpdate: {
        yandexMapsUrl?: string;
        twoGisUrl?: string;
        legalName?: string;
        inn?: string;
        industry?: string;
      } = {};
      if (trimmedYandex && trimmedYandex !== establishment.yandexMapsUrl) {
        establishmentUpdate.yandexMapsUrl = trimmedYandex;
      }
      if (normalizedTwoGis && normalizedTwoGis !== establishment.twoGisUrl) {
        establishmentUpdate.twoGisUrl = normalizedTwoGis;
      }
      if (trimmedLegalName) establishmentUpdate.legalName = trimmedLegalName;
      if (trimmedInn) establishmentUpdate.inn = trimmedInn;
      if (industry) establishmentUpdate.industry = industry;
      if (Object.keys(establishmentUpdate).length > 0) {
        await tx.establishment.update({
          where: { id: establishmentId },
          data: establishmentUpdate,
        });
      }

      // У проекта уже есть меню — новый QR ведёт на него. Раньше мастер создавал
      // стартовое меню и подменял им меню проекта: напечатанные MENU-QR начинали
      // показывать «Суп дня» с выдуманными ценами.
      let menuId: string | undefined;
      if (intent === "menu") {
        menuId =
          establishment.menuId ??
          (
            await tx.qRMenu.findFirst({
              where: { estId: establishmentId },
              orderBy: { createdAt: "asc" },
              select: { id: true },
            })
          )?.id;
        if (menuId) {
          menuReused = true;
        } else {
          const menu = await tx.qRMenu.create({
            data: starterMenuCreateInput(establishmentId, establishment.name),
          });
          menuId = menu.id;
        }
        if (menuId !== establishment.menuId) {
          await tx.establishment.update({
            where: { id: establishmentId },
            data: { menu: { connect: { id: menuId } } },
          });
        }
      }

      // У проекта уже есть визитка — новый QR ведёт на неё, данные из формы не трогаем.
      let businessCardId: string | undefined;
      if (intent === "card") {
        businessCardId = establishment.businessCardId ?? undefined;
        if (!businessCardId) {
          const card = await tx.businessCard.create({
            data: { ...cardCreateData(trimmedName || establishment.name), estId: establishmentId },
          });
          businessCardId = card.id;
          await tx.establishment.update({
            where: { id: establishmentId },
            data: { businessCard: { connect: { id: card.id } } },
          });
        }
      }

      // У проекта одна сеть Wi‑Fi (её показывают все Wi‑Fi-QR проекта) — обновляем её,
      // а если сети ещё нет — создаём и делаем основной.
      let wifiConfigId: string | undefined;
      if (intent === "wifi") {
        if (establishment.wifiConfigId) {
          wifiConfigId = establishment.wifiConfigId;
          await tx.wifiConfig.update({ where: { id: wifiConfigId }, data: wifiData });
        } else {
          const wifi = await tx.wifiConfig.create({
            data: { ...wifiData, user: { connect: { id: userId } }, estId: establishmentId },
          });
          wifiConfigId = wifi.id;
          await tx.establishment.update({
            where: { id: establishmentId },
            data: { wifiConfig: { connect: { id: wifi.id } } },
          });
        }
      }

      if (eventStarter) {
        await seedEventMicrosite(tx, establishmentId!, eventStarter, { fresh: false, address: eventPlace });
      }

      const formId =
        intent === "form"
          ? (
              await tx.form.create({
                data: {
                  establishment: { connect: { id: establishmentId } },
                  ...formCreateFromPreset(formPreset, { title: formTitle, enabled: true }),
                },
                select: { id: true },
              })
            ).id
          : undefined;

      const qr = await tx.qRCode.create({
        data: {
          code,
          mode: qrMode,
          label: qrLabel,
          isActive: true,
          source: "DASHBOARD",
          user: { connect: { id: userId } },
          establishment: { connect: { id: establishmentId } },
          ...(formId ? { form: { connect: { id: formId } } } : {}),
          qrStyleTemplate: { connect: { id: qrStyleTemplateId } },
          ...(intent === "redirect" ? { redirectUrl: trimmedRedirect } : {}),
          ...(menuId ? { menu: { connect: { id: menuId } } } : {}),
          ...(businessCardId ? { businessCard: { connect: { id: businessCardId } } } : {}),
          ...(wifiConfigId ? { wifiConfig: { connect: { id: wifiConfigId } } } : {}),
          ...(fileAsset ? { fileAsset: { connect: { id: fileAsset.id } } } : {}),
        },
      });

      await tx.user.update({
        where: { id: userId },
        data: { onboardingCompleted: qualifiedOnboarding },
      });

      return qr;
    });

    const taplinkOffer = await issueTaplinkOffer();
    return NextResponse.json({
      intent,
      ...(taplinkOffer ? { taplinkOffer } : {}),
      ...(intent === "menu" ? { menuReused } : {}),
      ...(attachedToExisting ? { attachedToExisting: true } : {}),
      establishment: {
        id: establishment.id,
        name: establishment.name,
      },
      qrcode: {
        id: qrcode.id,
        code: qrcode.code,
        mode: qrcode.mode,
        label: qrcode.label,
        formId: qrcode.formId,
        qrStyleTemplateId,
        qrStyleTemplate,
      },
    });
  }

  const pageModules =
    intent === "landing" && !trimmedYandex ? GUEST_PAGE_MODULES : DEFAULT_PAGE_MODULES;

  const { establishment, qrcode } = await prisma.$transaction(async (tx) => {
    const establishment = await tx.establishment.create({
      data: {
        name: trimmedName!,
        industry: industry ?? (intent === "event" ? "OTHER" : industry),
        phone: phone?.trim() || null,
        yandexMapsUrl: trimmedYandex || null,
        twoGisUrl: normalizedTwoGis || (intent === "landing" ? rawTwoGis || null : null),
        legalName: trimmedLegalName,
        inn: trimmedInn,
        pageModules: pageModulesToJson(pageModules),
        user: { connect: { id: userId } },
      },
    });

    let menuId: string | undefined;
    if (intent === "menu") {
      const menu = await tx.qRMenu.create({
        data: starterMenuCreateInput(establishment.id, establishment.name),
      });
      menuId = menu.id;
      await tx.establishment.update({
        where: { id: establishment.id },
        data: { menu: { connect: { id: menu.id } } },
      });
    }

    let businessCardId: string | undefined;
    if (intent === "card") {
      const card = await tx.businessCard.create({
        data: { ...cardCreateData(trimmedName!), estId: establishment.id },
      });
      businessCardId = card.id;
      await tx.establishment.update({
        where: { id: establishment.id },
        data: { businessCard: { connect: { id: card.id } } },
      });
    }

    let wifiConfigId: string | undefined;
    if (intent === "wifi") {
      const wifi = await tx.wifiConfig.create({
        data: { ...wifiData, user: { connect: { id: userId } }, estId: establishment.id },
      });
      wifiConfigId = wifi.id;
      await tx.establishment.update({
        where: { id: establishment.id },
        data: { wifiConfig: { connect: { id: wifi.id } } },
      });
    }

    if (eventStarter) {
      await seedEventMicrosite(tx, establishment.id, eventStarter, { fresh: true, address: eventPlace });
    }

    const formId =
      intent === "form"
        ? (
            await tx.form.create({
              data: {
                establishment: { connect: { id: establishment.id } },
                ...formCreateFromPreset(formPreset, { title: formTitle, enabled: true }),
              },
              select: { id: true },
            })
          ).id
        : undefined;

    const qrcode = await tx.qRCode.create({
      data: {
        code,
        mode: qrMode,
        label: qrLabel,
        isActive: true,
        source: "DASHBOARD",
        user: { connect: { id: userId } },
        establishment: { connect: { id: establishment.id } },
        ...(formId ? { form: { connect: { id: formId } } } : {}),
        qrStyleTemplate: { connect: { id: qrStyleTemplateId } },
        ...(intent === "redirect" ? { redirectUrl: trimmedRedirect } : {}),
        ...(menuId ? { menu: { connect: { id: menuId } } } : {}),
        ...(businessCardId ? { businessCard: { connect: { id: businessCardId } } } : {}),
        ...(wifiConfigId ? { wifiConfig: { connect: { id: wifiConfigId } } } : {}),
        ...(fileAsset ? { fileAsset: { connect: { id: fileAsset.id } } } : {}),
      },
    });

    await tx.user.update({
      where: { id: userId },
      data: { onboardingCompleted: qualifiedOnboarding },
    });

    return { establishment, qrcode };
  });

    const taplinkOffer = await issueTaplinkOffer();
    return NextResponse.json({
      intent,
      ...(taplinkOffer ? { taplinkOffer } : {}),
      establishment: {
        id: establishment.id,
        name: establishment.name,
      },
      qrcode: {
        id: qrcode.id,
        code: qrcode.code,
        mode: qrcode.mode,
        label: qrcode.label,
        formId: qrcode.formId,
        qrStyleTemplateId,
        qrStyleTemplate,
      },
    });
  }
