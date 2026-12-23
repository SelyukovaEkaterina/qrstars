import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSetupProOfferMuted, isSetupProOfferSeen, setupProOfferForIntent } from "./setup-pro-offer";

describe("setupProOfferForIntent", () => {
  it("у каждого бесплатного сценария своё предложение", () => {
    for (const intent of ["redirect", "reviews", "card", "menu", "form"]) {
      const offer = setupProOfferForIntent(intent);
      assert.equal(offer?.variant, intent);
      assert.equal(offer?.benefits.length, 3);
    }
    assert.equal(setupProOfferForIntent("file")?.variant, "microsite");
    assert.equal(setupProOfferForIntent("wifi")?.variant, "microsite");
  });

  it("платным сценариям PRO не предлагаем", () => {
    assert.equal(setupProOfferForIntent("landing"), null);
    assert.equal(setupProOfferForIntent("event"), null);
  });
});

describe("isSetupProOfferMuted", () => {
  const now = Date.UTC(2026, 11, 23);
  const day = 86_400_000;
  it("после отказа молчит 30 дней", () => {
    assert.equal(isSetupProOfferMuted(String(now - day), now), true);
    assert.equal(isSetupProOfferMuted(String(now - 31 * day), now), false);
    assert.equal(isSetupProOfferMuted(null, now), false);
    assert.equal(isSetupProOfferMuted("мусор", now), false);
  });
});

describe("isSetupProOfferSeen", () => {
  it("обычный шрифт: нужно 30% карточки", () => {
    assert.equal(isSetupProOfferSeen(0, 954, 640), false);
    assert.equal(isSetupProOfferSeen(200, 954, 640), false);
    assert.equal(isSetupProOfferSeen(290, 954, 640), true);
  });

  it("крупный шрифт: 30% карточки не помещаются, хватает 40% экрана", () => {
    assert.equal(isSetupProOfferSeen(100, 2891, 640), false);
    assert.equal(isSetupProOfferSeen(260, 2891, 640), true);
  });
});
