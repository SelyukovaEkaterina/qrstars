"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import PlanBadge from "@/components/dashboard/PlanBadge";
import {
  Check,
  Crown,
  Loader2,
  Building2,
  ChevronDown,
  Calendar,
  CreditCard,
  CheckCircle,
  XCircle,
  Clock,
} from "lucide-react";
import {
  billingPeriodLabel,
  formatRub,
  formatPlanLabel,
  PLANS,
  CUSTOM_PLAN_HINT,
  calcSubscriptionAmount,
  type PlanId,
} from "@/lib/plans";
import { proHighlightsForMode } from "@/lib/plan-highlights";
import { Qr3dShowcase } from "@/components/dashboard/Qr3dSample";
import { LEGAL_OFFER_URL } from "@/lib/legal-urls";
import { trackEvent } from "@/lib/track-event";
import ReferralInviteCard from "@/components/dashboard/ReferralInviteCard";

interface SubscriptionState {
  plan: string;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** "referral" — подарочный PRO за приглашённого друга, без автосписаний. */
  giftReason?: string | null;
}

interface SubscriptionResponse {
  subscription: SubscriptionState | null;
  plan: PlanId;
  planLabel: string;
  hasPaidFeatures: boolean;
  establishmentCount: number;
  /** Включены ли автосписания у действующей подписки. */
  autoRenew: boolean;
  /** Автопродления нет и до конца меньше месяца — можно оплатить следующий год. */
  canRenew: boolean;
  establishmentLimit: number | null;
  canAddEstablishment: boolean;
  renewalPriceChange?: {
    previousAmount: number;
    newAmount: number;
    chargeDate: string;
    planLabel: string;
    daysUntilCharge: number;
  } | null;
  platformTariffChange?: {
    effectiveAt: string;
    message: string | null;
    daysUntilEffective: number;
  } | null;
  /** Режим самого сканируемого QR — под него подбираются выгоды PRO. */
  topQrMode?: string | null;
  referral?: { invited: boolean; bonusDays: number; bonusGranted: boolean } | null;
  introOffer?: {
    code: string;
    amountRub: number;
    listAmountRub: number;
    expiresAt: string;
    discountPercent: number;
  } | null;
}

interface HistoryItem {
  id: string;
  invId: number;
  kind: "INITIAL" | "RENEWAL";
  plan: string;
  billing: string;
  amount: number;
  status: "PENDING" | "PAID" | "FAILED";
  paidAt: string | null;
  createdAt: string;
}

export default function SubscriptionPage() {
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState<string | null>(null);
  const [data, setData] = useState<SubscriptionResponse | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [autoRenew, setAutoRenew] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const [loadFailed, setLoadFailed] = useState(false);

  // Раньше при ошибке запроса страница навсегда оставалась со спиннером.
  const load = () => {
    return fetch("/api/subscription")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json) => {
        setData(json);
        setLoading(false);
      })
      .catch(() => {
        setLoadFailed(true);
        setLoading(false);
      });
  };

  const loadHistory = () =>
    fetch("/api/subscription/history")
      .then((r) => r.json())
      .then((json) => {
        setHistory(json.history || []);
        setHistoryLoading(false);
      })
      .catch(() => setHistoryLoading(false));

  // Авторизацию проверяет dashboard/layout.tsx, здесь только загрузка данных.
  useEffect(() => {
    load();
    loadHistory();
    const params = new URLSearchParams(window.location.search);
    const st = params.get("status");
    if (st === "success") setStatusMessage("Оплата прошла успешно. Подписка активируется в течение минуты.");
    if (st === "fail") setStatusMessage("Оплата не завершена. Попробуйте снова или выберите другой способ.");
  }, []);

  const handleSubscribe = async (plan: "PRO" | "NETWORK") => {
    // consent — включил ли человек автопродление; оплатить можно и без него.
    trackEvent("dash.checkout_clicked", {
      plan,
      billing: "yearly",
      consent: autoRenew,
    });
    setNotice(null);
    setSubscribing(plan);
    try {
      const res = await fetch("/api/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "subscribe",
          plan,
          billing: "yearly",
          recurringConsent: autoRenew,
        }),
      });

      const json = await res.json();
      if (json.paymentRedirectUrl) {
        window.location.href = json.paymentRedirectUrl;
      } else if (json.paymentPost?.action && json.paymentPost?.fields) {
        const form = document.createElement("form");
        form.method = "POST";
        form.action = json.paymentPost.action;
        form.acceptCharset = "utf-8";
        for (const [name, value] of Object.entries(
          json.paymentPost.fields as Record<string, string>
        )) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = name;
          input.value = value;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
      } else if (json.paymentUrl) {
        window.location.href = json.paymentUrl;
      } else if (json.success) {
        if (json.message) setNotice({ tone: "success", text: json.message });
        await load();
      } else {
        setNotice({ tone: "error", text: json.error || "Не удалось оформить подписку" });
      }
    } catch {
      setNotice({ tone: "error", text: "Не удалось оформить подписку. Проверьте интернет и попробуйте ещё раз." });
    } finally {
      setSubscribing(null);
    }
  };

  const handleCancel = async () => {
    if (
      !confirm(
        "Отключить автопродление? Платные функции будут работать до конца оплаченного периода."
      )
    )
      return;
    setNotice(null);
    try {
      const res = await fetch("/api/subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setNotice({ tone: "error", text: json.error || "Не удалось отключить автопродление. Попробуйте ещё раз." });
        return;
      }
      setNotice({
        tone: "success",
        text: "Автопродление отключено. Платные функции работают до конца оплаченного периода.",
      });
      await load();
    } catch {
      setNotice({ tone: "error", text: "Не удалось отключить автопродление. Проверьте интернет и попробуйте ещё раз." });
    }
  };

  if (!loading && !data && loadFailed) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <main className="flex min-w-0 flex-1 items-center justify-center p-4">
          <div className="max-w-sm text-center space-y-3">
            <p className="font-semibold text-gray-900">Не удалось загрузить тариф</p>
            <p className="text-sm text-gray-500">Проверьте соединение и попробуйте ещё раз.</p>
            <button
              type="button"
              onClick={() => {
                setLoadFailed(false);
                setLoading(true);
                void load();
              }}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Обновить
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <main className="flex min-w-0 flex-1 items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
        </main>
      </div>
    );
  }

  const subscription = data.subscription;
  const currentPlan = data.plan;
  const isPaidActive =
    data.hasPaidFeatures && subscription?.status === "ACTIVE";
  const estCount = data.establishmentCount;
  const networkActive = currentPlan === "NETWORK" && isPaidActive;
  // Подарочный PRO не мешает оплате: карточка PRO остаётся доступной, остаток дней перенесётся.
  const isGift = isPaidActive && Boolean(subscription?.giftReason);
  const planCardPaidActive = isPaidActive && !isGift;

  const canBuyPro = !planCardPaidActive;
  const highlights = proHighlightsForMode(data.topQrMode);
  const introOffer = data.introOffer;
  const priceFor = (planId: "PRO" | "NETWORK") => {
    const p = PLANS[planId].pricing;
    if (planId === "PRO" && introOffer) {
      return {
        main: introOffer.amountRub,
        suffix: "первый год",
        note: `далее ${formatRub(introOffer.listAmountRub)}/год`,
        compareAt: introOffer.listAmountRub,
      };
    }
    return { main: p.yearlyRub, suffix: "/ год", note: p.yearlyNote, compareAt: undefined as number | undefined };
  };

  const yearlyAmount = (planId: "PRO" | "NETWORK") => calcSubscriptionAmount(planId, "yearly", estCount);
  const renewPlan =
    data.canRenew && (currentPlan === "PRO" || currentPlan === "NETWORK") ? currentPlan : null;

  return (
    <div className="flex min-h-screen bg-gray-50">
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="max-w-5xl mx-auto space-y-6 sm:space-y-8">
          <h1 className="text-2xl font-bold text-gray-900">Тариф и оплата</h1>

          {statusMessage && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
              {statusMessage}
            </div>
          )}

          {notice && (
            <div
              role={notice.tone === "error" ? "alert" : "status"}
              className={`rounded-lg border px-4 py-3 text-sm ${
                notice.tone === "error"
                  ? "border-red-200 bg-red-50 text-red-800"
                  : "border-green-200 bg-green-50 text-green-900"
              }`}
            >
              {notice.text}
            </div>
          )}

          {isPaidActive && (
            <Card className="bg-gradient-to-r from-indigo-50 to-white border-indigo-100">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <p className="text-sm text-gray-500">Ваш текущий тариф</p>
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-1">
                    <PlanBadge plan={currentPlan} />
                    {isPaidActive && (
                      <Badge variant="success">{isGift ? "Подарок за друга" : "Активна"}</Badge>
                    )}
                    {!isGift && !data.autoRenew && (
                      <Badge variant="default">Без автопродления</Badge>
                    )}
                  </div>
                  <p className="text-sm text-gray-600 mt-2">
                    Проектов: {estCount}
                    {data.establishmentLimit != null
                      ? ` / лимит ${data.establishmentLimit}`
                      : ""}
                  </p>
                  {subscription?.currentPeriodEnd && isPaidActive && (
                    <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Действует до{" "}
                      {new Date(subscription.currentPeriodEnd).toLocaleDateString("ru-RU")}
                    </p>
                  )}
                  {!isGift && !data.autoRenew && subscription?.currentPeriodEnd && (
                    <p className="text-xs text-gray-500 mt-1">
                      Сами ничего не спишем. Напомним письмом за 14 и за 3 дня до окончания.
                    </p>
                  )}
                  {isGift && (
                    <p className="text-xs text-gray-500 mt-1">
                      Подарочный PRO не продлевается сам и ничего не списывает. Оплатите PRO —
                      оставшиеся дни добавятся к оплаченному периоду.
                    </p>
                  )}
                </div>
                {!isGift && data.autoRenew && (
                  <Button variant="outline" size="sm" className="min-h-10 self-start sm:self-auto" onClick={handleCancel}>
                    Отключить автопродление
                  </Button>
                )}
              </div>
            </Card>
          )}

          {renewPlan && (
            <Card padding="sm" className="ring-2 ring-indigo-500 sm:p-6">
              <div className="max-w-xl space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    Продлите {formatPlanLabel(renewPlan)} ещё на год
                  </h2>
                  <p className="mt-1 text-sm text-gray-600">
                    Оставшиеся дни не сгорят: добавим их к новому периоду.
                  </p>
                </div>
                <PlanCheckout
                  planId={renewPlan}
                  subscribing={subscribing}
                  onSubscribe={() => handleSubscribe(renewPlan)}
                  label={`Продлить за ${formatRub(yearlyAmount(renewPlan))}`}
                  autoRenew={autoRenew}
                  onAutoRenewChange={setAutoRenew}
                  amount={yearlyAmount(renewPlan)}
                  nextAmount={yearlyAmount(renewPlan)}
                />
              </div>
            </Card>
          )}

          {data.platformTariffChange && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p className="font-medium">Изменение тарифов</p>
              <p className="mt-1">
                С{" "}
                {new Date(data.platformTariffChange.effectiveAt).toLocaleDateString(
                  "ru-RU",
                  { day: "numeric", month: "long", year: "numeric" }
                )}{" "}
                изменяется стоимость подписки.
                {data.platformTariffChange.message
                  ? ` ${data.platformTariffChange.message}`
                  : " Актуальные цены — на этой странице."}
              </p>
            </div>
          )}

          {data.renewalPriceChange && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <p className="font-medium">Изменение суммы списания</p>
              <p className="mt-1">
                {new Date(data.renewalPriceChange.chargeDate).toLocaleDateString(
                  "ru-RU",
                  { day: "numeric", month: "long", year: "numeric" }
                )}{" "}
                будет списано{" "}
                <strong>{formatRub(data.renewalPriceChange.newAmount)}</strong> вместо{" "}
                {formatRub(data.renewalPriceChange.previousAmount)} (тариф{" "}
                {data.renewalPriceChange.planLabel}). Отменить автопродление можно до этой
                даты.
              </p>
            </div>
          )}

          {canBuyPro && (
            <Card padding="sm" className="ring-2 ring-indigo-500 sm:p-6">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8">
                <div className="space-y-5">
                  <div>
                    <Badge variant="info">
                      <Crown className="mr-1 h-3 w-3" /> PRO
                    </Badge>
                    <h2 className="mt-2 text-xl font-bold text-gray-900 sm:text-2xl">{highlights.title}</h2>
                    <PlanPrice price={priceFor("PRO")} />
                  </div>
                  <PlanCheckout
                    planId="PRO"
                    subscribing={subscribing}
                    onSubscribe={() => handleSubscribe("PRO")}
                    label={`Оформить PRO за ${formatRub(priceFor("PRO").main)}`}
                    autoRenew={autoRenew}
                    onAutoRenewChange={setAutoRenew}
                    amount={priceFor("PRO").main}
                    nextAmount={yearlyAmount("PRO")}
                  />
                  <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    {highlights.benefits.map((b) => (
                      <li key={b.title} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
                        <span>
                          <span className="block text-sm font-semibold text-gray-900">{b.title}</span>
                          <span className="block text-sm text-gray-600">{b.text}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <PlanFeatures planId="PRO" label="Все возможности PRO" />
                </div>
                <div className="mx-auto w-full max-w-xs lg:max-w-none">
                  <Qr3dShowcase />
                </div>
              </div>
            </Card>
          )}

          {introOffer && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
              <p className="font-medium">
                Персональная цена на первый год PRO: {formatRub(introOffer.amountRub)} вместо{" "}
                {formatRub(introOffer.listAmountRub)}
              </p>
              <p className="mt-1">
                Код {introOffer.code} действует до{" "}
                {new Date(introOffer.expiresAt).toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "long",
                  timeZone: "Europe/Moscow",
                })}
                . Со следующего года действует обычная цена, сейчас это{" "}
                {formatRub(introOffer.listAmountRub)} в год.
              </p>
            </div>
          )}

          {data.referral && !data.referral.bonusGranted && !planCardPaidActive && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
              <p className="font-medium">
                Вы пришли по приглашению: +{data.referral.bonusDays} дней PRO в подарок
              </p>
              <p className="mt-1">
                Оплатите PRO или «Сеть» — к оплаченному периоду добавим ещё{" "}
                {data.referral.bonusDays} дней. Пригласившему вас тоже подарим месяц PRO.
              </p>
            </div>
          )}

          <div className={`grid grid-cols-1 items-start gap-4 sm:gap-6 ${networkActive ? "" : "lg:grid-cols-2"}`}>
            {!networkActive && (
              <Card padding="sm" className="space-y-4 sm:p-6">
                <div>
                  <Badge variant="info">
                    <Building2 className="mr-1 h-3 w-3" /> Сеть
                  </Badge>
                  <p className="mt-2 font-semibold text-gray-900">{PLANS.NETWORK.tagline}</p>
                  <PlanPrice price={priceFor("NETWORK")} />
                </div>
                <PlanCheckout
                  planId="NETWORK"
                  subscribing={subscribing}
                  onSubscribe={() => handleSubscribe("NETWORK")}
                  label="Оформить «Сеть»"
                  secondary
                  autoRenew={autoRenew}
                  onAutoRenewChange={setAutoRenew}
                  amount={yearlyAmount("NETWORK")}
                  nextAmount={yearlyAmount("NETWORK")}
                />
                <PlanFeatures planId="NETWORK" label="Что входит в «Сеть»" />
              </Card>
            )}
            <Card padding="sm" className="space-y-4 sm:p-6">
              {isPaidActive ? (
                <>
                  <p className="font-semibold text-gray-900">Ваш тариф: {formatPlanLabel(currentPlan)}</p>
                  <PlanFeatures planId={currentPlan} label="Что входит" />
                </>
              ) : (
                <>
                  <div>
                    <p className="text-sm text-gray-500">Сейчас у вас</p>
                    <div className="mt-1">
                      <PlanBadge plan={currentPlan} />
                    </div>
                    <p className="mt-2 text-sm text-gray-600">
                      Проектов: {estCount}
                      {data.establishmentLimit != null ? ` из ${data.establishmentLimit}` : ""}
                    </p>
                  </div>
                  <PlanFeatures planId="FREE" label="Что входит в FREE" />
                </>
              )}
            </Card>
          </div>

          <p className="text-xs text-gray-500 text-center">
            QR-кодов внутри проекта — без лимита на всех тарифах. Тарификация идёт по числу
            проектов, не по QR. PRO и «Сеть» оплачиваются на год.
          </p>
          <p className="text-xs text-gray-500 text-center -mt-4">
            * {CUSTOM_PLAN_HINT}{" "}
            <Link href="/dashboard/support" className="text-indigo-600 hover:underline">
              Написать в поддержку
            </Link>
          </p>

          <ReferralInviteCard place="subscription" />

          {historyLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
            </div>
          ) : history.length > 0 ? (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-gray-500" />
                История платежей
              </h2>
              <ul className="space-y-2 sm:hidden">
                {history.map((item) => {
                  const sc = paymentStatusConfig[item.status] || paymentStatusConfig.PENDING;
                  const StatusIcon = sc.icon;
                  return (
                    <li key={item.id} className="rounded-xl border border-gray-200 bg-white p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-900">
                            {formatPlanLabel(item.plan)} ·{" "}
                            {item.kind === "RENEWAL" ? "Продление" : "Подключение"}
                          </p>
                          <p className="mt-0.5 text-xs text-gray-500">
                            {formatPaymentDate(item.paidAt ?? item.createdAt)} ·{" "}
                            {billingPeriodLabel(item.billing)}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">
                          {formatRub(item.amount)}
                        </span>
                      </div>
                      <Badge variant={sc.variant} className="mt-2 flex w-fit items-center gap-1">
                        <StatusIcon className="w-3 h-3" />
                        {sc.label}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto rounded-xl border border-gray-200 sm:block">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-100 bg-gray-50/50">
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">
                        Дата
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">
                        Тариф
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">
                        Тип
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">
                        Период
                      </th>
                      <th className="text-right px-4 py-3 text-xs font-medium text-gray-500 uppercase">
                        Сумма
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase">
                        Статус
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => {
                      const sc =
                        paymentStatusConfig[item.status] || paymentStatusConfig.PENDING;
                      const StatusIcon = sc.icon;
                      const date = item.paidAt ?? item.createdAt;
                      return (
                        <tr
                          key={item.id}
                          className="border-b border-gray-50 last:border-0 hover:bg-gray-50/50"
                        >
                          <td className="px-4 py-3">
                            <span className="text-xs text-gray-700">
                              {formatPaymentDate(date)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-sm font-medium text-gray-900">
                              {formatPlanLabel(item.plan)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs text-gray-600">
                              {item.kind === "RENEWAL" ? "Продление" : "Подключение"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs text-gray-600">
                              {billingPeriodLabel(item.billing)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="text-sm font-semibold text-gray-900 tabular-nums">
                              {formatRub(item.amount)}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={sc.variant} className="flex items-center gap-1 w-fit">
                              <StatusIcon className="w-3 h-3" />
                              {sc.label}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

function formatPaymentDate(date: string): string {
  return new Date(date).toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const paymentStatusConfig: Record<
  string,
  { variant: "success" | "warning" | "danger"; label: string; icon: typeof CheckCircle }
> = {
  PAID: { variant: "success", label: "Оплачен", icon: CheckCircle },
  PENDING: { variant: "warning", label: "Ожидает", icon: Clock },
  FAILED: { variant: "danger", label: "Не прошёл", icon: XCircle },
};

function PlanPrice({
  price,
}: {
  price: { main: number; suffix: string; note: string; compareAt?: number };
}) {
  return (
    <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
      {price.compareAt != null && price.compareAt !== price.main && (
        <s className="text-lg text-gray-400">{formatRub(price.compareAt)}</s>
      )}
      <span className="text-3xl font-bold text-gray-900">{formatRub(price.main)}</span>
      <span className="text-sm text-gray-500">{price.suffix}</span>
      <span className="text-sm text-green-700">{price.note}</span>
    </p>
  );
}

function PlanFeatures({ planId, label }: { planId: PlanId; label: string }) {
  return (
    <details className="group border-t border-gray-100 pt-2">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 text-sm font-medium text-indigo-600 [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="mt-2 space-y-2">
        {PLANS[planId].features.map((text) => (
          <li key={text} className="flex items-start gap-2 text-sm text-gray-700">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Кнопка оплаты и автопродление по желанию. Без галочки это разовый платёж за год. */
function PlanCheckout({
  planId,
  subscribing,
  onSubscribe,
  label,
  secondary,
  autoRenew,
  onAutoRenewChange,
  amount,
  nextAmount,
}: {
  planId: "PRO" | "NETWORK";
  subscribing: string | null;
  onSubscribe: () => void;
  label: string;
  secondary?: boolean;
  autoRenew: boolean;
  onAutoRenewChange: (value: boolean) => void;
  /** Сколько заплатить сейчас. */
  amount: number;
  /** Сколько спишется через год, если включить автопродление. */
  nextAmount: number;
}) {
  return (
    <div className="space-y-3">
      <Button
        size="lg"
        variant={secondary ? "outline" : undefined}
        className="w-full"
        onClick={onSubscribe}
        disabled={subscribing !== null}
      >
        {subscribing === planId ? "Перенаправляем..." : label}
      </Button>
      <p className="text-sm text-gray-700">
        {autoRenew
          ? `Сейчас ${formatRub(amount)}, через год спишем ${formatRub(nextAmount)}. За 3 дня напомним письмом.`
          : `Разовая оплата за год: ${formatRub(amount)}. Сами ничего не спишем.`}
      </p>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
        <input
          type="checkbox"
          checked={autoRenew}
          onChange={(e) => onAutoRenewChange(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
        />
        <span className="text-xs leading-relaxed text-gray-700">
          <span className="block text-sm font-medium text-gray-900">
            Продлевать автоматически (по желанию)
          </span>
          Согласен на списание раз в год по{" "}
          <a
            href={LEGAL_OFFER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 hover:underline"
          >
            условиям оферты
          </a>
          . Отключить можно в один клик на этой странице.
        </span>
      </label>
    </div>
  );
}
