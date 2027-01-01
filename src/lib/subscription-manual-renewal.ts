/**
 * Подписка без автопродления: напоминания, досрочная оплата и перенос оставшихся дней.
 * Чистые функции без серверных зависимостей (юнит-тест рядом).
 */

const MS_DAY = 24 * 60 * 60 * 1000;

/** За сколько дней до конца открываем ручное продление. Раньше — защита от случайной двойной оплаты. */
export const MANUAL_RENEWAL_WINDOW_DAYS = 30;

/** За сколько дней до конца напоминаем письмом (от раннего к позднему). */
export const MANUAL_RENEWAL_REMINDER_DAYS = [14, 3] as const;

export interface RenewableSubscription {
  plan: string;
  status: string;
  /** Счёт, от которого списываем продления. Пусто — человек не включал автопродление. */
  parentInvoiceId: number | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
  giftReason: string | null;
  isTrial: boolean;
}

/** Спишем ли деньги сами в конце периода. */
export function isAutoRenewing(
  sub: Pick<RenewableSubscription, "parentInvoiceId" | "cancelAtPeriodEnd">
): boolean {
  return sub.parentInvoiceId != null && !sub.cancelAtPeriodEnd;
}

/** Оплаченная подписка, которая закончится сама (не подарок и не триал). */
function endsByItself(sub: RenewableSubscription): boolean {
  return (
    sub.status === "ACTIVE" &&
    (sub.plan === "PRO" || sub.plan === "NETWORK") &&
    !sub.giftReason &&
    !sub.isTrial &&
    !isAutoRenewing(sub)
  );
}

/** Можно ли оплатить следующий год того же тарифа, не дожидаясь конца. */
export function canRenewManually(
  sub: RenewableSubscription | null | undefined,
  now = new Date()
): boolean {
  if (!sub?.currentPeriodEnd || !endsByItself(sub)) return false;
  return sub.currentPeriodEnd.getTime() - now.getTime() <= MANUAL_RENEWAL_WINDOW_DAYS * MS_DAY;
}

/** Нужно ли сейчас напоминание о конце периода. `lastSentAt` — когда ушло предыдущее. */
export function manualRenewalReminderDue(
  sub: RenewableSubscription,
  lastSentAt: Date | null,
  now = new Date()
): boolean {
  if (!sub.currentPeriodEnd || !endsByItself(sub)) return false;
  const end = sub.currentPeriodEnd.getTime();
  if (end <= now.getTime()) return false;
  // Самый поздний из наступивших порогов: пропущенные ранние письма не догоняем.
  const stage = [...MANUAL_RENEWAL_REMINDER_DAYS]
    .reverse()
    .find((days) => end - now.getTime() <= days * MS_DAY);
  if (stage === undefined) return false;
  return !lastSentAt || lastSentAt.getTime() < end - stage * MS_DAY;
}

/** Остаток действующей подписки, который переносится в новый оплаченный период. */
export function carryOverMs(
  sub: Pick<RenewableSubscription, "plan" | "currentPeriodEnd" | "giftReason" | "isTrial"> | null | undefined,
  newPlan: string,
  now = new Date()
): number {
  if (!sub?.currentPeriodEnd || sub.isTrial) return 0;
  // Подарочные дни переносятся в любой тариф, оплаченные — только в тот же.
  if (!sub.giftReason && sub.plan !== newPlan) return 0;
  return Math.max(0, sub.currentPeriodEnd.getTime() - now.getTime());
}
