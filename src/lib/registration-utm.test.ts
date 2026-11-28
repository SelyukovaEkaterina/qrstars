import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseRegistrationUtm,
  parseRegistrationUtmCookie,
  readOAuthRegistrationAttribution,
  REGISTRATION_REF_COOKIE,
  REGISTRATION_UTM_COOKIE,
  readRegistrationStartPath, buildDashboardStartUrl } from "./registration-utm";

describe("parseRegistrationUtmCookie", () => {
  const utm = { utm_source: "qrstars", utm_campaign: "reviews_landing", utm_content: "2gis" };

  it("reads raw and URI-encoded JSON", () => {
    assert.deepEqual(parseRegistrationUtmCookie(JSON.stringify(utm)), utm);
    assert.deepEqual(parseRegistrationUtmCookie(encodeURIComponent(JSON.stringify(utm))), utm);
  });

  it("drops unknown keys and ignores garbage", () => {
    assert.deepEqual(
      parseRegistrationUtmCookie(JSON.stringify({ utm_source: "x", evil: "1" })),
      { utm_source: "x" }
    );
    assert.equal(parseRegistrationUtmCookie("not-json"), null);
    assert.equal(parseRegistrationUtmCookie("%E0%A4%A"), null);
    assert.equal(parseRegistrationUtmCookie(undefined), null);
  });
});

describe("readOAuthRegistrationAttribution", () => {
  it("combines UTM cookie and _ym_uid", () => {
    const jar: Record<string, string> = {
      [REGISTRATION_UTM_COOKIE]: encodeURIComponent(JSON.stringify({ utm_campaign: "menu_search" })),
      _ym_uid: "1727712345123456789",
      [REGISTRATION_REF_COOKIE]: "BLOGGER_1",
    };
    assert.deepEqual(readOAuthRegistrationAttribution((name) => jar[name]), {
      registrationUtm: { utm_campaign: "menu_search" },
      metrikaClientId: "1727712345123456789",
      referralCode: "BLOGGER_1",
    });
  });

  it("returns nulls without cookies", () => {
    assert.deepEqual(readOAuthRegistrationAttribution(() => undefined), {
      registrationUtm: null,
      metrikaClientId: null,
      referralCode: null,
    });
  });
});

describe("parseRegistrationUtm: клик по рекламе Директа", () => {
  it("yclid с внутренними метками CTA → yandex / cpc", () => {
    assert.deepEqual(
      parseRegistrationUtm({
        yclid: "123",
        utm_source: "qrstars",
        utm_medium: "seo",
        utm_campaign: "main_landing",
        utm_content: "home",
      }),
      { yclid: "123", utm_source: "yandex", utm_medium: "cpc", utm_campaign: "main_landing", utm_content: "home" }
    );
    assert.deepEqual(parseRegistrationUtm({ ymclid: "9" }), {
      ymclid: "9",
      utm_source: "yandex",
      utm_medium: "cpc",
    });
  });

  it("явный внешний источник и визит без клика не меняет", () => {
    const direct = { yclid: "1", utm_source: "yandex", utm_medium: "cpc", utm_campaign: "715570892" };
    assert.deepEqual(parseRegistrationUtm(direct), direct);
    const seo = { utm_source: "qrstars", utm_medium: "seo" };
    assert.deepEqual(parseRegistrationUtm(seo), seo);
  });
});

describe("readRegistrationStartPath", () => {
  it("accepts the wizard path with intent and utm", () => {
    const path = "/dashboard/start?utm_campaign=master_card&intent=card";
    assert.equal(readRegistrationStartPath(encodeURIComponent(path)), path);
  });
  it("rejects foreign and protocol-relative targets", () => {
    assert.equal(readRegistrationStartPath("https://evil.example/"), null);
    assert.equal(readRegistrationStartPath("//evil.example/dashboard/start"), null);
    assert.equal(readRegistrationStartPath("/dashboard/settings"), null);
    assert.equal(readRegistrationStartPath(undefined), null);
  });
});

describe("buildDashboardStartUrl", () => {
  it("passes intent and a safe form preset through to the wizard", () => {
    const url = buildDashboardStartUrl(new URLSearchParams("intent=form&preset=event_registration"));
    assert.ok(url.includes("intent=form"));
    assert.ok(url.includes("preset=event_registration"));
    const bad = buildDashboardStartUrl(new URLSearchParams("intent=form&preset=%3Cscript%3E"));
    assert.ok(!bad.includes("preset="));
  });
});
