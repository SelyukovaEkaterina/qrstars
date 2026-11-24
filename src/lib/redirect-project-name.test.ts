import { test } from "node:test";
import assert from "node:assert/strict";
import { projectNameFromUrl } from "./redirect-project-name";

test("домен без www и схемы", () => {
  assert.equal(projectNameFromUrl("https://www.example.com/promo?x=1"), "example.com");
  assert.equal(projectNameFromUrl("example.com"), "example.com");
  assert.equal(projectNameFromUrl("http://m.shop.ru"), "shop.ru");
});

test("соцсети — с именем аккаунта", () => {
  assert.equal(projectNameFromUrl("https://t.me/qrstars"), "t.me/qrstars");
  assert.equal(projectNameFromUrl("vk.com/club123"), "vk.com/club123");
  assert.equal(projectNameFromUrl("https://www.youtube.com/@qrstars"), "youtube.com/@qrstars");
  assert.equal(projectNameFromUrl("https://www.youtube.com/channel/UC123"), "youtube.com/UC123");
  assert.equal(projectNameFromUrl("https://t.me/"), "t.me");
});

test("кириллический домен — по-русски", () => {
  assert.equal(projectNameFromUrl("https://xn--d1acpjx3f.xn--p1ai/"), "яндекс.рф");
  assert.equal(projectNameFromUrl("пример.рф"), "пример.рф");
});

test("не ссылка — null", () => {
  assert.equal(projectNameFromUrl(""), null);
  assert.equal(projectNameFromUrl("Ромашка"), null);
  assert.equal(projectNameFromUrl("javascript:alert(1)"), null);
  assert.equal(projectNameFromUrl("mailto:a@b.ru"), null);
});

test("длинное имя обрезается", () => {
  const name = projectNameFromUrl(`https://${"a".repeat(80)}.ru`)!;
  assert.ok(name.length <= 60);
  assert.ok(name.endsWith("…"));
});
