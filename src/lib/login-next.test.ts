import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasSessionCookie, loginPathFor, readLoginNextCookie, safeLoginNext } from "./login-next";

describe("safeLoginNext", () => {
  it("пускает страницы кабинета с параметрами", () => {
    for (const path of ["/dashboard", "/dashboard/subscription", "/dashboard/projects/abc/qrcodes/x?print=1"]) {
      assert.equal(safeLoginNext(path), path);
    }
  });

  it("отбрасывает чужие адреса и обход пути", () => {
    for (const path of [
      "https://evil.example/dashboard", "//evil.example/dashboard", "/\\evil.example", "/dashboard\\@evil",
      "/dashboardevil", "/dashboard/../admin", "/dashboard/%2e%2e/admin", "/admin", "/dashboard/\nx",
      "javascript:alert(1)", "", null, `/dashboard/${"a".repeat(600)}`,
    ]) {
      assert.equal(safeLoginNext(path), null, String(path));
    }
  });
});

describe("loginPathFor", () => {
  it("сохраняет адрес и убирает служебный _rsc", () => {
    assert.equal(loginPathFor("/dashboard/subscription", ""), "/login?next=%2Fdashboard%2Fsubscription");
    assert.equal(loginPathFor("/dashboard/start", "?intent=card&_rsc=1ab"), "/login?next=%2Fdashboard%2Fstart%3Fintent%3Dcard");
    assert.equal(loginPathFor("/dashboard", ""), "/login");
  });
});

describe("cookies", () => {
  it("читает закодированное и обычное значение", () => {
    assert.equal(readLoginNextCookie("%2Fdashboard%2Fsubscription"), "/dashboard/subscription");
    assert.equal(readLoginNextCookie("/dashboard/subscription"), "/dashboard/subscription");
    assert.equal(readLoginNextCookie("%E0%A4%A"), null);
    assert.equal(readLoginNextCookie("%2F%2Fevil.example"), null);
  });

  it("узнаёт сессию, в том числе разрезанную", () => {
    assert.equal(hasSessionCookie(["__Secure-next-auth.session-token"]), true);
    assert.equal(hasSessionCookie(["next-auth.session-token.0"]), true);
    assert.equal(hasSessionCookie(["next-auth.csrf-token", "_ym_uid"]), false);
  });
});
