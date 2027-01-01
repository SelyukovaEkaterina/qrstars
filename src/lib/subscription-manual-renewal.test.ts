import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canRenewManually,
  carryOverMs,
  isAutoRenewing,
  manualRenewalReminderDue,
  type RenewableSubscription,
} from "./subscription-manual-renewal";

const DAY = 86_400_000;
const now = new Date("2027-11-01T03:00:00Z");
const inDays = (n: number) => new Date(now.getTime() + n * DAY);

function sub(over: Partial<RenewableSubscription> = {}): RenewableSubscription {
  return {
    plan: "PRO",
    status: "ACTIVE",
    parentInvoiceId: null,
    cancelAtPeriodEnd: false,
    currentPeriodEnd: inDays(10),
    giftReason: null,
    isTrial: false,
    ...over,
  };
}

test("автопродление — только со счётом для списаний и без отмены", () => {
  assert.equal(isAutoRenewing(sub()), false);
  assert.equal(isAutoRenewing(sub({ parentInvoiceId: 5 })), true);
  assert.equal(isAutoRenewing(sub({ parentInvoiceId: 5, cancelAtPeriodEnd: true })), false);
});

test("продлить вручную можно за 30 дней и только без автопродления", () => {
  assert.equal(canRenewManually(sub(), now), true);
  assert.equal(canRenewManually(sub({ currentPeriodEnd: inDays(31) }), now), false);
  assert.equal(canRenewManually(sub({ parentInvoiceId: 5 }), now), false);
  assert.equal(canRenewManually(sub({ parentInvoiceId: 5, cancelAtPeriodEnd: true }), now), true);
  assert.equal(canRenewManually(sub({ giftReason: "referral" }), now), false);
  assert.equal(canRenewManually(sub({ currentPeriodEnd: null }), now), false);
  assert.equal(canRenewManually(null, now), false);
});

test("при ежедневном cron уходят ровно два письма: за 14 и за 3 дня", () => {
  for (const offset of [0, 0.4]) {
    const s = sub({ currentPeriodEnd: inDays(20 + offset) });
    let last: Date | null = null;
    const sent: number[] = [];
    for (let d = 0; d < 22; d++) {
      const at = inDays(d);
      if (manualRenewalReminderDue(s, last, at)) {
        sent.push(Math.ceil(20 + offset - d));
        last = at;
      }
    }
    assert.deepEqual(sent, [14, 3]);
  }
});

test("напоминание не уходит при автопродлении, подарке и после конца периода", () => {
  assert.equal(manualRenewalReminderDue(sub({ parentInvoiceId: 5 }), null, now), false);
  assert.equal(manualRenewalReminderDue(sub({ giftReason: "referral" }), null, now), false);
  assert.equal(manualRenewalReminderDue(sub({ isTrial: true }), null, now), false);
  assert.equal(manualRenewalReminderDue(sub({ currentPeriodEnd: inDays(-1) }), null, now), false);
});

test("остаток переносится в тот же тариф, подарочный — в любой", () => {
  assert.equal(carryOverMs(sub(), "PRO", now), 10 * DAY);
  assert.equal(carryOverMs(sub(), "NETWORK", now), 0);
  assert.equal(carryOverMs(sub({ giftReason: "referral" }), "NETWORK", now), 10 * DAY);
  assert.equal(carryOverMs(sub({ currentPeriodEnd: inDays(-2) }), "PRO", now), 0);
  assert.equal(carryOverMs(sub({ isTrial: true }), "PRO", now), 0);
  assert.equal(carryOverMs(null, "PRO", now), 0);
});
