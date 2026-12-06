import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";
import { buildMetrikaInitScript, isValidMetrikaCounterId } from "./metrika-init-script";

type YmCall = unknown[];

/** Выполняет текст скрипта в песочнице с минимальными window/document. Возвращает вызовы ym. */
export function runMetrikaScript(script: string, url: string): YmCall[] {
  const { hostname, pathname } = new URL(url);
  const inserted: unknown[] = [];
  const fakeScript = { parentNode: { insertBefore: (el: unknown) => inserted.push(el) } };
  const document = {
    scripts: [] as Array<{ src: string }>,
    createElement: () => ({}),
    getElementsByTagName: () => [fakeScript],
  };
  const sandbox: Record<string, unknown> = { document, location: { hostname, pathname } };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  const ym = sandbox.ym as { a?: YmCall[] } | undefined;
  assert.ok(ym, "ym stub not created");
  return (ym.a ?? []).map((args) => Array.from(args as ArrayLike<unknown>));
}

function initOptions(calls: YmCall[]): Record<string, unknown> {
  const init = calls.find((c) => c[1] === "init");
  assert.ok(init, "ym init not called");
  assert.equal(init[0], 109307713);
  return init[2] as Record<string, unknown>;
}

describe("buildMetrikaInitScript", () => {
  const script = buildMetrikaInitScript("109307713");

  it("has no backslashes (template-literal escapes broke it on 2026-11-11)", () => {
    assert.ok(!script.includes("\\"), script);
  });

  it("initialises the counter with Webvisor in the dashboard", () => {
    for (const url of [
      "https://app.qrstars.ru/register",
      "https://app.qrstars.ru/dashboard/start?intent=card",
      "https://app.qrstars.ru/",
      "https://app.qrstars.ru/admin",
      "http://localhost/dashboard",
    ]) {
      assert.equal(initOptions(runMetrikaScript(script, url)).webvisor, true, url);
    }
  });

  it("disables Webvisor on guest pages and client subdomains", () => {
    for (const url of [
      "https://app.qrstars.ru/q/abc123",
      "https://app.qrstars.ru/scan/abc",
      "https://app.qrstars.ru/a/koptilnya",
      "https://app.qrstars.ru/activate/xyz",
      "https://koptilnya.qrstars.ru/",
      "https://demo.qrstars.ru/",
    ]) {
      assert.equal(initOptions(runMetrikaScript(script, url)).webvisor, false, url);
    }
  });

  it("keeps Webvisor on dashboard paths that merely start with the same letters", () => {
    assert.equal(initOptions(runMetrikaScript(script, "https://app.qrstars.ru/admin/qrcodes")).webvisor, true);
  });
});

describe("isValidMetrikaCounterId", () => {
  it("accepts digits only", () => {
    assert.equal(isValidMetrikaCounterId("109307713"), true);
    assert.equal(isValidMetrikaCounterId(""), false);
    assert.equal(isValidMetrikaCounterId("1'); alert(1); //"), false);
    assert.equal(isValidMetrikaCounterId(undefined), false);
  });
});
