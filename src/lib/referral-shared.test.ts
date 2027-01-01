import { test } from "node:test";
import assert from "node:assert/strict";
import { maskEmail } from "./referral-shared";

test("maskEmail оставляет первую букву и домен", () => {
  assert.equal(maskEmail("ivan@mail.ru"), "i***@mail.ru");
  assert.equal(maskEmail("a@b.co"), "a***@b.co");
  assert.equal(maskEmail("weird"), "***");
  assert.equal(maskEmail("@nolocal.ru"), "***");
});
