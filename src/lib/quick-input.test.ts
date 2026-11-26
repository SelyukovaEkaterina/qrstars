import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyQuickInput } from "./quick-input";

test("ссылки — как раньше", () => {
  assert.deepEqual(classifyQuickInput("example.com"), { kind: "link", url: "example.com" });
  assert.equal(classifyQuickInput("https://t.me/qrstars").kind, "link");
  assert.equal(classifyQuickInput("Наш сайт: example.com/promo").kind, "link");
  // Ссылка на PDF в интернете — это ссылка, не файл.
  assert.equal(classifyQuickInput("https://example.com/menu.pdf").kind, "link");
});

test("путь к файлу на компьютере (реальные вводы из мастера)", () => {
  assert.deepEqual(classifyQuickInput("C:\\Users\\sholokhovaN\\Desktop\\технологическая карта.docx"), {
    kind: "file",
    fileName: "технологическая карта.docx",
  });
  assert.deepEqual(
    classifyQuickInput("file:///C:/Users/Andri/Downloads/памятка%20для%20родителей.pdf"),
    { kind: "file", fileName: "памятка для родителей.pdf" },
  );
  assert.equal(classifyQuickInput("/Users/me/Desktop/price.xlsx").kind, "file");
  assert.equal(classifyQuickInput("памятка.pdf").kind, "file");
  assert.equal(classifyQuickInput("photo.JPG").kind, "file");
});

test("Wi‑Fi", () => {
  assert.deepEqual(classifyQuickInput("WIFI:T:WPA;S:Romashka;P:secret\\;123;;"), {
    kind: "wifi",
    ssid: "Romashka",
    password: "secret;123",
  });
  assert.deepEqual(classifyQuickInput("wifi: vkrugu7i"), { kind: "wifi", ssid: "", password: "" });
  assert.equal(classifyQuickInput("Wi-Fi кафе").kind, "wifi");
});

test("ссылка приложения, телефон, текст", () => {
  assert.equal(
    classifyQuickInput("alfabank://webFeature?type=travelService&url=https%3A%2F%2Fmobile.trvlsol.ru").kind,
    "app",
  );
  assert.equal(classifyQuickInput("48576590915").kind, "phone");
  assert.equal(classifyQuickInput("+7 (999) 123-45-67").kind, "phone");
  assert.equal(classifyQuickInput("ВХОД ПОТВЕРЖДЕН").kind, "text");
  assert.equal(classifyQuickInput("9B(yK3$!HdKN").kind, "text");
  assert.equal(classifyQuickInput("").kind, "text");
});
