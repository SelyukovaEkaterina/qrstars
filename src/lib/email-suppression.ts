/**
 * Временная пауза маркетинговых писем на отдельные почтовые домены.
 *
 * 2026-12-01 ежемесячная рассылка отчётов (786 писем за день против ~200 обычных) уронила
 * репутацию IP у Gmail: со 2 декабря он отклоняет почти всё («550 5.7.1 likely unsolicited
 * mail»). Пока репутация восстанавливается, на Gmail не шлём ничего необязательного:
 * цепочку (в т.ч. welcome), предложения PRO и ежемесячный отчёт. Транзакционные письма
 * (жалобы, заявки, сброс пароля, поддержка) идут как обычно.
 *
 * Пауза снимается сама после `until`. Продлить или добавить домен — правкой этого списка.
 */
export const MARKETING_EMAIL_PAUSES: ReadonlyArray<{
  domains: readonly string[];
  until: string;
  reason: string;
}> = [
  {
    domains: ["gmail.com", "googlemail.com"],
    until: "2026-12-26T00:00:00+03:00",
    reason: "gmail_spam_block_2026_12",
  },
];

export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at >= 0 ? email.slice(at + 1).trim().toLowerCase() : "";
}

/** Причина паузы, если маркетинговое письмо на этот адрес сейчас слать нельзя; иначе null. */
export function marketingEmailPauseReason(email: string, now = new Date()): string | null {
  const domain = emailDomain(email);
  if (!domain) return null;
  for (const pause of MARKETING_EMAIL_PAUSES) {
    if (now.getTime() >= new Date(pause.until).getTime()) continue;
    if (pause.domains.includes(domain)) return pause.reason;
  }
  return null;
}
