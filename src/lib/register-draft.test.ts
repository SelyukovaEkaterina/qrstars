import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMapReviewLink } from "./map-review-link";
import { parseRegisterDraft, registerQuickMode, serializeRegisterDraft } from "./register-draft";

const mode = (qs: string) => registerQuickMode(new URLSearchParams(qs));

test("карточки 2GIS и Яндекс Карт узнаются, остальное — нет", () => {
  assert.equal(detectMapReviewLink("https://2gis.ru/moscow/firm/70000001012345678"), "2gis");
  assert.equal(detectMapReviewLink("Кафе Ромашка\nhttps://go.2gis.com/abc12"), "2gis");
  assert.equal(detectMapReviewLink("2gis.ru/moscow/firm/70000001012345678/tab/reviews/addreview"), "2gis");
  assert.equal(detectMapReviewLink("https://yandex.ru/maps/org/romashka/123456/reviews/?add-review=1"), "yandex");
  assert.equal(detectMapReviewLink("https://yandex.ru/maps/-/CDabc12"), "yandex");
  for (const other of [
    "",
    null,
    "https://yandex.ru/maps/",
    "https://yandex.ru/maps/213/moscow/search/cafe",
    "https://2gis.ru/moscow/search/кафе",
    "https://2gis.ru/moscow/geo/70030076123456789",
    "https://forms.yandex.ru/u/123",
    "https://disk.yandex.ru/i/abc",
    "https://evil.example/2gis.ru/firm/123",
  ]) {
    assert.equal(detectMapReviewLink(other), null, String(other));
  }
});

test("черновик: туда и обратно", () => {
  const draft = { kind: "reviews" as const, url: "https://go.2gis.com/abc", name: "Ромашка", stylePresetId: "art-heart" };
  assert.deepEqual(parseRegisterDraft(serializeRegisterDraft(draft, 1000), 2000), draft);
});

test("черновик: старый, битый и опасный отбрасываются", () => {
  const link = { kind: "link" as const, url: "example.com" };
  assert.equal(parseRegisterDraft(serializeRegisterDraft(link, 0), 25 * 3600_000), null);
  assert.equal(parseRegisterDraft("{"), null);
  assert.equal(parseRegisterDraft("null"), null);
  assert.equal(parseRegisterDraft(null), null);
  assert.equal(parseRegisterDraft(serializeRegisterDraft({ kind: "link", url: "javascript:alert(1)" })), null);
  assert.equal(parseRegisterDraft(serializeRegisterDraft({ kind: "link", url: `https://a.ru/${"x".repeat(2000)}` })), null);
  assert.equal(parseRegisterDraft(serializeRegisterDraft({ ...link, stylePresetId: "../x" }))?.stylePresetId, undefined);
});

test("шаг со ссылкой — только для ссылки и отзывов", () => {
  assert.equal(mode(""), "link");
  assert.equal(mode("intent=redirect"), "link");
  assert.equal(mode("utm_campaign=generator_search"), "link");
  assert.equal(mode("intent=reviews"), "reviews");
  assert.equal(mode("utm_source=qrstars&utm_campaign=reviews_landing"), "reviews");
  for (const qs of [
    "intent=menu", "intent=card", "intent=form", "intent=landing", "intent=event", "intent=file", "utm_campaign=menu_search",
    "utm_campaign=master_card", "utm_campaign=forms_blog", "establishmentInvite=t", "taplink=x", "qr_style=abc", "plan=pro",
    "intent=redirect&plan=pro",
  ]) {
    assert.equal(mode(qs), null, qs);
  }
});
