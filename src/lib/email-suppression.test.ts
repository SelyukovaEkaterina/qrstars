import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emailDomain, marketingEmailPauseReason } from "@/lib/email-suppression";

describe("пауза маркетинговых писем по домену", () => {
  const during = new Date("2026-12-10T10:00:00+03:00");
  const after = new Date("2026-12-26T00:00:01+03:00");

  it("Gmail на паузе до 26.12, регистр и googlemail тоже", () => {
    assert.equal(marketingEmailPauseReason("a@gmail.com", during), "gmail_spam_block_2026_12");
    assert.equal(marketingEmailPauseReason("A@GMail.COM", during), "gmail_spam_block_2026_12");
    assert.equal(marketingEmailPauseReason("a@googlemail.com", during), "gmail_spam_block_2026_12");
  });

  it("после срока и для других доменов — можно слать", () => {
    assert.equal(marketingEmailPauseReason("a@gmail.com", after), null);
    assert.equal(marketingEmailPauseReason("a@yandex.ru", during), null);
    assert.equal(marketingEmailPauseReason("a@notgmail.com", during), null);
    assert.equal(marketingEmailPauseReason("broken", during), null);
  });

  it("emailDomain", () => {
    assert.equal(emailDomain("x@Mail.RU "), "mail.ru");
    assert.equal(emailDomain("nope"), "");
  });
});
