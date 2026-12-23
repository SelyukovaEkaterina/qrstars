import { test } from "node:test";
import assert from "node:assert/strict";
import { isClientAbort } from "./error-alerts.node";

test("обрыв загрузки клиентом — не алерт", () => {
  const e = Object.assign(new Error("aborted"), { code: "ECONNRESET" });
  assert.equal(isClientAbort(e), true);
  const e2 = new Error("aborted");
  e2.stack = "Error: aborted\n    at abortIncoming (node:_http_server:838:17)";
  assert.equal(isClientAbort(e2), true);
});

test("прочие ошибки остаются алертами", () => {
  assert.equal(isClientAbort(new Error("aborted")), false);
  assert.equal(isClientAbort(Object.assign(new Error("boom"), { code: "ECONNRESET" })), false);
  assert.equal(isClientAbort(null), false);
});
