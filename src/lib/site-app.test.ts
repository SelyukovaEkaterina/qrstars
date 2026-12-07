import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSiteAppManifest,
  canAddToHomeScreenIos,
  isSiteAppEvent,
  shouldOfferSiteAppInstall,
  SITE_APP_PROMPT_SNOOZE_MS,
  siteAppRewritePath,
  siteAppShortName,
} from "./site-app";

test("служебные пути приложения на поддомене", () => {
  assert.equal(siteAppRewritePath("/manifest.webmanifest", "cafe"), "/a/cafe/manifest.webmanifest");
  assert.equal(siteAppRewritePath("/sw.js", "cafe"), "/site-app-sw.js");
  assert.equal(siteAppRewritePath("/app-icon-192.png", "cafe"), "/a/cafe/app-icon/192");
  assert.equal(siteAppRewritePath("/app-icon-512.png", "cafe"), "/a/cafe/app-icon/512");
  assert.equal(siteAppRewritePath("/app-icon-180.png", "demo"), "/a/demo/app-icon/180");
  assert.equal(siteAppRewritePath("/app-icon-64.png", "cafe"), null);
  assert.equal(siteAppRewritePath("/app-icon-.png", "cafe"), null);
  assert.equal(siteAppRewritePath("/", "cafe"), null);
  assert.equal(siteAppRewritePath("/api/site-visit", "cafe"), null);
});

test("короткое имя под значком", () => {
  assert.equal(siteAppShortName("Кофейня «Бобр»"), "Кофейня Бобр");
  assert.equal(siteAppShortName("Барбершоп «Борода»"), "Борода");
  assert.equal(siteAppShortName("Сергей Петров — электрик"), "Сергей");
  assert.equal(siteAppShortName("Суперкалифрагилистик"), "Суперкалифра");
  assert.equal(siteAppShortName("   "), "Сайт");
  for (const n of ["Шиномонтаж «Колесо» на Ленина", "Клиника доктора Иванова"]) {
    assert.ok(siteAppShortName(n).length <= 12, n);
  }
});

test("манифест: цвета, иконки, standalone", () => {
  const m = buildSiteAppManifest({ name: "Кофейня «Бобр»", description: " Кофе ", brandColor: "#ea580c", appearance: "dark" });
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, "/");
  assert.equal(m.scope, "/");
  assert.equal(m.theme_color, "#ea580c");
  assert.equal(m.background_color, "#0f172a");
  assert.equal(m.description, "Кофе");
  assert.ok(m.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  assert.ok(m.icons.some((i) => i.sizes === "192x192"));
  const bad = buildSiteAppManifest({ name: "", brandColor: "red;}", appearance: "light" });
  assert.equal(bad.theme_color, "#4f46e5");
  assert.equal(bad.background_color, "#ffffff");
  assert.equal(bad.name, "Сайт");
  assert.equal("description" in bad, false);
});

test("когда предлагать установку", () => {
  const now = Date.now();
  assert.equal(shouldOfferSiteAppInstall({ visits: 1, dismissedAt: null, now, standalone: false }), false);
  assert.equal(shouldOfferSiteAppInstall({ visits: 2, dismissedAt: null, now, standalone: false }), true);
  assert.equal(shouldOfferSiteAppInstall({ visits: 1, dismissedAt: null, now, standalone: false, demo: true }), true);
  assert.equal(shouldOfferSiteAppInstall({ visits: 5, dismissedAt: null, now, standalone: true }), false);
  assert.equal(shouldOfferSiteAppInstall({ visits: 5, dismissedAt: now - 1000, now, standalone: false }), false);
  assert.equal(
    shouldOfferSiteAppInstall({ visits: 5, dismissedAt: now - SITE_APP_PROMPT_SNOOZE_MS - 1, now, standalone: false }),
    true
  );
});

test("iOS: Safari да, встроенные браузеры нет", () => {
  const safari =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.equal(canAddToHomeScreenIos(safari), true);
  assert.equal(canAddToHomeScreenIos(safari.replace("Safari/604.1", "Safari/604.1 Telegram-iOS")), false);
  assert.equal(canAddToHomeScreenIos(`${safari} YaBrowser/24.1`), false);
  assert.equal(canAddToHomeScreenIos("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36"), false);
});

test("события приложения", () => {
  assert.equal(isSiteAppEvent("installed"), true);
  assert.equal(isSiteAppEvent("launch"), true);
  assert.equal(isSiteAppEvent("hack"), false);
  assert.equal(isSiteAppEvent(1), false);
});
