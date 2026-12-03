import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getEligibleCampaigns,
  isProIntroOfferEligible,
  isProRedirectOfferEligible,
  proIntroOfferDailyCapReached,
} from "@/lib/lifecycle-email-campaigns";
import {
  LIFECYCLE_EMAIL_SUBJECTS,
  renderProOfferRedirectEmail,
  shortRedirectTarget,
} from "@/lib/lifecycle-email-templates";
import type { LifecycleUserState } from "@/lib/lifecycle-email-state";
import { PRO_REDIRECT_OFFER } from "@/lib/plans";

process.env.NEXTAUTH_SECRET ??= "test-secret";

const NOW = new Date("2026-12-03T07:00:00.000Z");
const CREATED = new Date("2026-11-28T09:00:00.000Z");

function state(patch: Partial<LifecycleUserState> = {}): LifecycleUserState {
  return {
    userId: "user-1",
    email: "owner@example.com",
    name: null,
    role: "OWNER",
    marketingEmailsEnabled: true,
    registrationSource: null,
    createdAt: CREATED,
    firstScanAt: new Date("2026-11-28T12:00:00.000Z"),
    needsSetup: false,
    accessibleEstablishmentCount: 1,
    ownedQrCount: 1,
    totalScans: 12,
    reviewCount: 0,
    reviewsLast90Days: 0,
    scansLast90Days: 0,
    submittedFeedbackKinds: new Set(),
    hasTelegram: false,
    sentCampaignKeys: new Set(["welcome"]),
    plan: "FREE",
    firstOwnedEstablishmentAt: CREATED,
    firstOwnedQrAt: CREATED,
    topQrMode: "REDIRECT",
    topQr: { id: "qr-1", code: "abc123", establishmentId: "est-1" },
    topRedirectQr: {
      id: "qr-1",
      code: "abc123",
      establishmentId: "est-1",
      label: null,
      redirectUrl: "https://t.me/mychannel",
      scansCount: 12,
    },
    lastDashboardActivityAt: null,
    proOfferCampaignStartedAt: new Date("2026-10-19T00:00:00.000Z"),
    proIntroOffer: {
      code: "YEAR750-ABCDEF",
      amountRub: 750,
      listAmountRub: 990,
      expiresAt: new Date("2026-12-10T07:00:00.000Z"),
      usedAt: null,
    },
    ...patch,
  };
}

const keys = (s: LifecycleUserState) => getEligibleCampaigns(s, { now: NOW }).map((c) => c.key);

describe("pro_offer_redirect", () => {
  it("шлёт на 10+ сканах редиректа, не дожидаясь 14 дней", () => {
    assert.equal(isProRedirectOfferEligible(state()), true);
    assert.ok(keys(state()).includes(PRO_REDIRECT_OFFER.campaignKey));
  });

  it("не шлёт на 9 сканах, без редиректа, на PRO и повторно", () => {
    const qr = state().topRedirectQr!;
    assert.equal(isProRedirectOfferEligible(state({ topRedirectQr: { ...qr, scansCount: 9 } })), false);
    assert.equal(isProRedirectOfferEligible(state({ topRedirectQr: null })), false);
    assert.equal(isProRedirectOfferEligible(state({ plan: "PRO" })), false);
    assert.ok(
      !keys(state({ sentCampaignKeys: new Set(["pro_offer_redirect"]) })).includes("pro_offer_redirect")
    );
  });

  it("одно письмо со скидкой на человека: d14 и redirect не вместе", () => {
    const old = state({
      firstScanAt: new Date("2026-11-01T12:00:00.000Z"),
      createdAt: new Date("2026-11-01T09:00:00.000Z"),
    });
    // Подходит под оба — уходит только redirect.
    assert.equal(isProIntroOfferEligible(old, NOW), false);
    const k = keys(old);
    assert.ok(k.includes("pro_offer_redirect"));
    assert.ok(!k.includes("pro_offer_d14"));
    assert.ok(!k.includes("pro_hint_d14"));
    // Уже получил d14 — redirect не шлём.
    assert.ok(!keys(state({ sentCampaignKeys: new Set(["pro_offer_d14"]) })).includes("pro_offer_redirect"));
  });

  it("напоминание идёт и после письма по редиректу", () => {
    const s = state({
      sentCampaignKeys: new Set(["pro_offer_redirect"]),
      proIntroOffer: { ...state().proIntroOffer!, expiresAt: new Date("2026-12-04T19:00:00.000Z") },
    });
    assert.ok(keys(s).includes("pro_offer_reminder"));
  });

  it("лимит в день — свой у кампании, напоминания без лимита", () => {
    assert.equal(proIntroOfferDailyCapReached("pro_offer_redirect", PRO_REDIRECT_OFFER.maxPerDay - 1), false);
    assert.equal(proIntroOfferDailyCapReached("pro_offer_redirect", PRO_REDIRECT_OFFER.maxPerDay), true);
    assert.equal(proIntroOfferDailyCapReached("pro_offer_reminder", 1000), false);
  });

  it("письмо: число сканов, куда ведёт код, код скидки, без HTML из ссылки", () => {
    const qr = state().topRedirectQr!;
    const html = renderProOfferRedirectEmail(state());
    assert.match(html, /12 раз/);
    assert.match(html, /t\.me\/mychannel/);
    assert.match(html, /YEAR750-ABCDEF/);
    assert.match(html, /3 секунды/);
    const subjectFn = LIFECYCLE_EMAIL_SUBJECTS.pro_offer_redirect as (s: LifecycleUserState) => string;
    assert.equal(subjectFn(state()), "Ваш QR отсканировали 12 раз — уберите экран QrStars за 750 ₽");
    assert.match(subjectFn(state({ topRedirectQr: { ...qr, scansCount: 22 } })), /22 раза/);

    const evil = renderProOfferRedirectEmail(
      state({ topRedirectQr: { ...qr, redirectUrl: null, label: "<script>x</script>" } })
    );
    assert.ok(!evil.includes("<script>x"));
  });

  it("shortRedirectTarget", () => {
    assert.equal(shortRedirectTarget("https://www.example.ru/"), "example.ru");
    assert.equal(shortRedirectTarget("https://t.me/channel"), "t.me/channel");
    assert.equal(shortRedirectTarget("https://site.ru/very/long/path/that/goes/on/and/on"), "site.ru/…");
    assert.equal(shortRedirectTarget("not a url"), null);
  });
});
