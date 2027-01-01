import prisma from "@/lib/prisma";
import type { BillingPeriod, PlanId } from "@/lib/plans";
import { markProIntroOfferUsed } from "@/lib/subscription-intro-offer";
import { notifyPaymentSuccess } from "@/lib/telegram-support";
import { invalidateEstablishmentScans } from "@/lib/content-cache";
import { grantReferralRewards } from "@/lib/referral";
import { carryOverMs } from "@/lib/subscription-manual-renewal";

export function subscriptionPeriodMs(billing: BillingPeriod | string | undefined): number {
  if (billing === "yearly") return 365 * 24 * 60 * 60 * 1000;
  if (billing === "halfyear") return 183 * 24 * 60 * 60 * 1000;
  return 30 * 24 * 60 * 60 * 1000;
}

/**
 * Отмечает первый платный доступ владельца. По этой метке его микросайт
 * остаётся опубликованным после возврата на FREE.
 */
export async function markFirstPaidAccess(userId: string) {
  await prisma.user.updateMany({
    where: { id: userId, firstPaidAccessAt: null },
    data: { firstPaidAccessAt: new Date() },
  });
}

export async function activateSubscription(params: {
  userId: string;
  plan: PlanId;
  billing: BillingPeriod;
  invoiceId: number;
  amount: number;
  /** Остаток прежней подписки (подарок или тот же тариф), который переносится в новый период. */
  carryOverMs?: number;
  /** Автопродление включено при оплате. Без него подписка гаснет сама в конце периода. */
  autoRenew: boolean;
}) {
  const periodEnd = new Date(
    Date.now() + subscriptionPeriodMs(params.billing) + (params.carryOverMs ?? 0)
  );

  await prisma.subscription.create({
    data: {
      plan: params.plan,
      status: "ACTIVE",
      userId: params.userId,
      invoiceId: params.invoiceId,
      parentInvoiceId: params.autoRenew ? params.invoiceId : null,
      billing: params.billing,
      currentPeriodStart: new Date(),
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      renewalAttempts: 0,
      renewalNoticeSentAt: null,
      priceChangeNoticeSentAt: null,
    },
  });

  await markFirstPaidAccess(params.userId);

  // PRO меняет вид скана (без вотермарки, мгновенный редирект) — не ждём 60 с кэша.
  void invalidateUserScans(params.userId);
}

async function invalidateUserScans(userId: string) {
  try {
    const ests = await prisma.establishment.findMany({ where: { userId }, select: { id: true } });
    await Promise.all(ests.map((e) => invalidateEstablishmentScans(e.id)));
  } catch {}
}

export async function renewSubscription(params: {
  subscriptionId: string;
  invoiceId: number;
  amount: number;
  billing: BillingPeriod;
  plan: PlanId;
  userId: string;
}) {
  const sub = await prisma.subscription.findUnique({
    where: { id: params.subscriptionId },
  });
  if (!sub) return;

  const base =
    sub.currentPeriodEnd && sub.currentPeriodEnd > new Date()
      ? sub.currentPeriodEnd
      : new Date();
  const periodEnd = new Date(base.getTime() + subscriptionPeriodMs(params.billing));

  await prisma.subscription.update({
    where: { id: params.subscriptionId },
    data: {
      status: "ACTIVE",
      invoiceId: params.invoiceId,
      billing: params.billing,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
      renewalAttempts: 0,
      renewalNoticeSentAt: null,
      priceChangeNoticeSentAt: null,
    },
  });
}

export async function handlePaidPaymentOrder(invId: number) {
  const order = await prisma.paymentOrder.findUnique({ where: { invId } });
  if (!order || order.status === "PAID") {
    return order;
  }

  await prisma.paymentOrder.update({
    where: { invId },
    data: { status: "PAID", paidAt: new Date() },
  });

  const amount = Number(order.amount);
  const billing = order.billing as BillingPeriod;
  const plan = order.plan as PlanId;

  if (order.kind === "INITIAL") {
    const existing = await prisma.subscription.findFirst({
      where: { userId: order.userId, status: "ACTIVE", plan: { not: "FREE" } },
    });
    // Подарочные дни («Приведи друга») и остаток того же тарифа при досрочном
    // продлении не сгорают — переносятся.
    const remainingMs = carryOverMs(existing, plan);
    if (existing) {
      await prisma.subscription.update({
        where: { id: existing.id },
        data: { status: "CANCELED", cancelAtPeriodEnd: false },
      });
    }
    // Продление не списалось, и человек оплатил сам: старую подписку больше не списываем.
    await prisma.subscription.updateMany({
      where: { userId: order.userId, status: "PAST_DUE" },
      data: { status: "CANCELED" },
    });
    await activateSubscription({
      userId: order.userId,
      plan,
      billing,
      invoiceId: invId,
      amount,
      carryOverMs: remainingMs,
      // Согласие на автосписания записано вместе с заказом.
      autoRenew: order.consentLogId != null,
    });
    if (plan === "PRO" && billing === "yearly") {
      await markProIntroOfferUsed(order.userId, amount, order.id);
    }
    await grantReferralRewards({ friendId: order.userId, plan, invId });
  } else {
    const sub = await prisma.subscription.findFirst({
      where: {
        userId: order.userId,
        status: { in: ["ACTIVE", "PAST_DUE"] },
        parentInvoiceId: order.parentInvId ?? undefined,
      },
      orderBy: { createdAt: "desc" },
    });
    if (sub) {
      await renewSubscription({
        subscriptionId: sub.id,
        invoiceId: invId,
        amount,
        billing,
        plan,
        userId: order.userId,
      });
    }
  }

  void notifyPaymentSuccess({
    userId: order.userId,
    plan,
    billing,
    amount,
    invId,
    kind: order.kind === "INITIAL" ? "INITIAL" : "RECURRING",
  }).catch((err) => console.error("notifyPaymentSuccess:", err));

  return order;
}
