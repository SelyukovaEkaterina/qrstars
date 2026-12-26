import assert from "node:assert/strict";
import { test } from "node:test";
import { isNewAccount, NEW_ACCOUNT_DAYS, proHighlightsForMode } from "./plan-highlights";

test("для каждого режима QR — четыре разные выгоды", () => {
  for (const mode of ["REDIRECT", "REVIEW", "BUSINESS_CARD", "MENU", "FORM", "FILE", "WIFI", "LANDING", "TIPS", null, undefined]) {
    const { title, benefits } = proHighlightsForMode(mode);
    assert.ok(title);
    assert.equal(benefits.length, 4, String(mode));
    assert.equal(new Set(benefits.map((b) => b.title)).size, 4, String(mode));
  }
});

test("выгоды зависят от режима, без QR — про мини-сайт", () => {
  assert.notEqual(proHighlightsForMode("REDIRECT").title, proHighlightsForMode("REVIEW").title);
  assert.equal(proHighlightsForMode(null).title, proHighlightsForMode("FILE").title);
});

test("новый аккаунт — первые 30 дней", () => {
  const now = Date.UTC(2026, 11, 26);
  const day = 24 * 60 * 60 * 1000;
  assert.equal(isNewAccount(new Date(now), now), true);
  assert.equal(isNewAccount(new Date(now - (NEW_ACCOUNT_DAYS - 1) * day), now), true);
  assert.equal(isNewAccount(new Date(now - NEW_ACCOUNT_DAYS * day), now), false);
});
