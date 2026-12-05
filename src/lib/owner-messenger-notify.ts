import prisma from "@/lib/prisma";
import { marketingEmailPauseReason } from "@/lib/email-suppression";
import type { MessengerProvider } from "@/generated/prisma/client";
import { normalizeInviteEmail } from "@/lib/establishment-access";

export type NotifyPurpose = "reviews" | "requests" | "reports";

type EstablishmentNotifyFields = {
  userId: string;
  notificationTelegramEnabled: boolean;
  notificationTelegramRequestsEnabled: boolean;
  notificationTelegramChatId: string | null;
  notificationMaxEnabled: boolean;
  notificationMaxRequestsEnabled: boolean;
  notificationMaxUserId: string | null;
  notificationEmailEnabled: boolean;
  notificationEmailRequestsEnabled: boolean;
  notificationEmail: string | null;
};

function telegramEnabledForPurpose(
  establishment: EstablishmentNotifyFields,
  purpose: NotifyPurpose
): boolean {
  return purpose === "reviews"
    ? establishment.notificationTelegramEnabled
    : establishment.notificationTelegramRequestsEnabled;
}

function maxEnabledForPurpose(
  establishment: EstablishmentNotifyFields,
  purpose: NotifyPurpose
): boolean {
  return purpose === "reviews"
    ? establishment.notificationMaxEnabled
    : establishment.notificationMaxRequestsEnabled;
}

function emailEnabledForPurpose(
  establishment: EstablishmentNotifyFields,
  purpose: NotifyPurpose
): boolean {
  return purpose === "reviews"
    ? establishment.notificationEmailEnabled
    : establishment.notificationEmailRequestsEnabled;
}

export async function getOwnerMessengerContacts(
  userId: string,
  provider: MessengerProvider
) {
  return prisma.messengerContact.findMany({
    where: { userId, provider },
    orderBy: { createdAt: "asc" },
  });
}

/** Куда слать Telegram для заведения: контакты аккаунта или legacy chatId. */
export async function getTelegramTargets(
  establishment: EstablishmentNotifyFields,
  purpose: NotifyPurpose = "reviews"
): Promise<string[]> {
  if (!telegramEnabledForPurpose(establishment, purpose)) return [];

  const contacts = await getOwnerMessengerContacts(establishment.userId, "TELEGRAM");
  if (contacts.length > 0) {
    return contacts.map((c) => c.externalId);
  }
  if (establishment.notificationTelegramChatId) {
    return [establishment.notificationTelegramChatId];
  }
  return [];
}

/** Куда слать MAX для заведения: контакты аккаунта или legacy userId. */
export async function getMaxTargets(
  establishment: EstablishmentNotifyFields,
  purpose: NotifyPurpose = "reviews"
): Promise<string[]> {
  if (!maxEnabledForPurpose(establishment, purpose)) return [];

  const contacts = await getOwnerMessengerContacts(establishment.userId, "MAX");
  if (contacts.length > 0) {
    return contacts.map((c) => c.externalId);
  }
  if (establishment.notificationMaxUserId) {
    return [establishment.notificationMaxUserId];
  }
  return [];
}

/** Email для уведомлений: контакты аккаунта или legacy поле заведения. */
export async function getEmailTargets(
  establishment: EstablishmentNotifyFields,
  purpose: NotifyPurpose = "reviews"
): Promise<string[]> {
  if (!emailEnabledForPurpose(establishment, purpose)) return [];

  const contacts = await getOwnerMessengerContacts(establishment.userId, "EMAIL");
  if (contacts.length > 0) {
    return contacts.map((c) => c.externalId);
  }
  if (establishment.notificationEmail) {
    return [establishment.notificationEmail];
  }
  return [];
}

export async function ownerHasMessengerProvider(
  userId: string,
  provider: MessengerProvider
): Promise<boolean> {
  const contact = await prisma.messengerContact.findFirst({
    where: { userId, provider },
    select: { id: true },
  });
  return !!contact;
}

const MESSENGER_NOTIFY_FIELDS: Record<
  Extract<MessengerProvider, "TELEGRAM" | "MAX">,
  { reviews: "notificationTelegramEnabled" | "notificationMaxEnabled"; requests: "notificationTelegramRequestsEnabled" | "notificationMaxRequestsEnabled" }
> = {
  TELEGRAM: { reviews: "notificationTelegramEnabled", requests: "notificationTelegramRequestsEnabled" },
  MAX: { reviews: "notificationMaxEnabled", requests: "notificationMaxRequestsEnabled" },
};

/**
 * Включить канал во всех проектах владельца: жалобы 1–3★ и заявки (формы, заказы
 * из меню, заявки с визитки). До 2026-11-15 включались только жалобы — ответы анкет
 * уходили лишь на почту, хотя в мастере обещаны «сразу в Telegram».
 */
export async function enableMessengerNotificationsForProvider(
  userId: string,
  provider: Extract<MessengerProvider, "TELEGRAM" | "MAX">,
  contactId?: string
): Promise<number> {
  const fields = MESSENGER_NOTIFY_FIELDS[provider];
  const result = await prisma.establishment.updateMany({
    where: { userId },
    data: { [fields.reviews]: true, [fields.requests]: true },
  });
  if (contactId) {
    // Заявки с визитки идут в канал самой визитки. Мастер ставит туда email регистрации,
    // если мессенджер ещё не привязан, — после привязки переводим такие визитки на него,
    // иначе заявки так и уходят на почту, которую мастер не читает.
    await prisma.businessCard.updateMany({
      where: {
        OR: [{ userId }, { establishment: { is: { userId } } }],
        AND: [
          {
            OR: [
              { contactMessengerId: null },
              { contactMessenger: { provider: "EMAIL" } },
            ],
          },
        ],
      },
      data: { contactMessengerId: contactId },
    }).catch((err) => console.error("Business card channel switch failed", err));
  }
  return result.count;
}

/** Текст бота после привязки канала: что включили и где выключить. */
export function messengerLinkedHint(enabledCount: number): string {
  if (enabledCount === 0) {
    return "Когда появится проект, сюда будут приходить жалобы 1–3★ и заявки.";
  }
  // «всех N проектов» — после «всех» всегда родительный падеж множественного числа.
  const where = enabledCount === 1 ? "вашего проекта" : `всех ${enabledCount} проектов`;
  return (
    `Жалобы 1–3★ и заявки (формы, заказы, визитка) включены для ${where}.\n` +
    `Выключить — «Настройки проекта» → «Уведомления».`
  );
}

/** Включить email-уведомления (отзывы + заявки) во всех заведениях владельца. */
export async function enableEmailNotificationsForOwner(userId: string): Promise<number> {
  const result = await prisma.establishment.updateMany({
    where: { userId },
    data: {
      notificationEmailEnabled: true,
      notificationEmailRequestsEnabled: true,
    },
  });
  return result.count;
}

/**
 * Email регистрации как канал уведомлений по умолчанию.
 * Создаёт MessengerContact(EMAIL), если такого адреса ещё нет.
 * Если это первый EMAIL-контакт — включает тумблеры «Отзывы» и «Заявки».
 */
export async function ensureDefaultEmailContact(
  userId: string,
  email: string
): Promise<{ created: boolean; enabledEstablishments: number }> {
  const normalized = normalizeInviteEmail(email);
  if (!normalized || !normalized.includes("@")) {
    return { created: false, enabledEstablishments: 0 };
  }

  const existingSame = await prisma.messengerContact.findUnique({
    where: {
      userId_provider_externalId: {
        userId,
        provider: "EMAIL",
        externalId: normalized,
      },
    },
    select: { id: true },
  });
  if (existingSame) {
    return { created: false, enabledEstablishments: 0 };
  }

  const hadAnyEmail = await prisma.messengerContact.findFirst({
    where: { userId, provider: "EMAIL" },
    select: { id: true },
  });

  await prisma.messengerContact.create({
    data: {
      userId,
      provider: "EMAIL",
      externalId: normalized,
      label: normalized,
    },
  });

  let enabledEstablishments = 0;
  if (!hadAnyEmail) {
    enabledEstablishments = await enableEmailNotificationsForOwner(userId);
  }

  return { created: true, enabledEstablishments };
}

/**
 * Owner-level резолверы каналов для ежемесячного отчёта.
 * Отчёт сводный (на владельца), поэтому тумблеры на User, цели — MessengerContact.
 */
type OwnerReportFlags = {
  reportsEmailEnabled: boolean;
  reportsTelegramEnabled: boolean;
  reportsMaxEnabled: boolean;
};

async function getReportTargets(
  userId: string,
  provider: MessengerProvider,
  enabled: boolean
): Promise<string[]> {
  if (!enabled) return [];
  const contacts = await getOwnerMessengerContacts(userId, provider);
  return contacts.map((c) => c.externalId);
}

/** Telegram chat_id-ы для отчёта (из MessengerContact владельца). */
export async function getReportTelegramTargets(userId: string): Promise<string[]> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { reportsTelegramEnabled: true },
  });
  return getReportTargets(userId, "TELEGRAM", u?.reportsTelegramEnabled ?? false);
}

/** MAX user_id для отчёта (из MessengerContact владельца). */
export async function getReportMaxTargets(userId: string): Promise<string[]> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { reportsMaxEnabled: true },
  });
  return getReportTargets(userId, "MAX", u?.reportsMaxEnabled ?? false);
}

/**
 * Email для отчёта: контакты аккаунта (EMAIL), иначе user.email.
 * Учитывает marketingEmailsEnabled (one-click unsubscribe глушит email-канал).
 */
export async function getReportEmailTargets(userId: string): Promise<string[]> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      reportsEmailEnabled: true,
      marketingEmailsEnabled: true,
      email: true,
    },
  });
  if (!u || !u.reportsEmailEnabled) return [];
  const contacts = await getOwnerMessengerContacts(userId, "EMAIL");
  // Отчёт — не обязательное письмо: на домены на паузе (Gmail, src/lib/email-suppression.ts) не шлём.
  const allowed = (email: string) => !marketingEmailPauseReason(email);
  if (contacts.length > 0) return contacts.map((c) => c.externalId).filter(allowed);
  // Для отчётов email-фолбэк на user.email только если не отписался от marketing.
  return u.marketingEmailsEnabled && allowed(u.email) ? [u.email] : [];
}

/** Полный набор флагов отчётов для UI настроек. */
export async function getOwnerReportFlags(userId: string): Promise<OwnerReportFlags> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      reportsEmailEnabled: true,
      reportsTelegramEnabled: true,
      reportsMaxEnabled: true,
    },
  });
  return {
    reportsEmailEnabled: u?.reportsEmailEnabled ?? true,
    reportsTelegramEnabled: u?.reportsTelegramEnabled ?? false,
    reportsMaxEnabled: u?.reportsMaxEnabled ?? false,
  };
}
