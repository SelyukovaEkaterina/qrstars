import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { median, parseRubInput, parseStickerSurvey } from "./sticker-fakedoor";

describe("parseRubInput", () => {
  it("понимает то, что вводят руками", () => {
    assert.equal(parseRubInput("700"), 700);
    assert.equal(parseRubInput("1 490"), 1490);
    assert.equal(parseRubInput("1 490 ₽"), 1490);
    assert.equal(parseRubInput("500 руб."), 500);
    assert.equal(parseRubInput("500р"), 500);
    assert.equal(parseRubInput("990,50"), 990);
    assert.equal(parseRubInput(350), 350);
  });

  it("отбрасывает мусор, ноль и огромные суммы", () => {
    assert.equal(parseRubInput(""), null);
    assert.equal(parseRubInput("не знаю"), null);
    assert.equal(parseRubInput("0"), null);
    assert.equal(parseRubInput("-5"), null);
    assert.equal(parseRubInput("500-700"), null);
    assert.equal(parseRubInput("99999999"), null);
    assert.equal(parseRubInput(12.5), null);
  });
});

describe("parseStickerSurvey", () => {
  const base = { place: "qr_card", item: "sticker", design: "custom", qty: 10, price: "700" };

  it("принимает ответ и чистит лишнее", () => {
    const res = parseStickerSurvey({
      ...base,
      tooExpensive: "1 500",
      delivery: "ozon_pvz",
      reasons: "no_printer,hack,no_printer,ugly",
      city: "  Казань\n",
      notify: true,
      extra: "x",
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.value.price, 700);
    assert.equal(res.value.tooExpensive, 1500);
    assert.equal(res.value.delivery, "ozon_pvz");
    assert.equal(res.value.reasons, "no_printer,ugly");
    assert.equal(res.value.city, "Казань");
    assert.equal(res.value.notify, true);
    assert.equal("extra" in res.value, false);
  });

  it("без цены, с чужим вариантом или количеством — отказ", () => {
    assert.equal(parseStickerSurvey({ ...base, price: "" }).ok, false);
    assert.equal(parseStickerSurvey({ ...base, item: "mug" }).ok, false);
    assert.equal(parseStickerSurvey({ ...base, qty: 7 }).ok, false);
    assert.equal(parseStickerSurvey({ ...base, place: "landing" }).ok, false);
    assert.equal(parseStickerSurvey({ ...base, tooExpensive: "дорого" }).ok, false);
  });

  it("неизвестная доставка не ломает ответ", () => {
    const res = parseStickerSurvey({ ...base, delivery: "drone" });
    assert.equal(res.ok && res.value.delivery, null);
  });
});

describe("median", () => {
  it("считает медиану", () => {
    assert.equal(median([]), null);
    assert.equal(median([500]), 500);
    assert.equal(median([900, 100, 500]), 500);
    assert.equal(median([100, 200, 300, 1000]), 250);
  });
});
