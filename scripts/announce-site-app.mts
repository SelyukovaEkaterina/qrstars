#!/usr/bin/env tsx
/**
 * Рассылка о приложении на телефоне (PWA) платящим клиентам (2026-12-08).
 *
 * Галочка «Приложение на телефоне» по умолчанию выключена — письмо зовёт её включить.
 * Сегменты (первый подходящий проект владельца):
 *   paying_microsite — PRO / «Сеть», есть QR-микросайт: «включите галочку»;
 *   paying_card      — PRO / «Сеть», визитка без микросайта: «включите галочку»;
 *   free_microsite   — без PRO, но с микросайтом (сохранённым или замороженным): «это есть в PRO» + цена.
 * Не получают: отписавшиеся (`marketingEmailsEnabled = false`), уже включившие галочку,
 * адреса на домене с паузой маркетинга (`src/lib/email-suppression.ts`, Gmail до 2026-12-26) —
 * они не помечаются и получат письмо при запуске после паузы.
 *
 * По умолчанию — превью: ничего не отправляет, пишет счётчики и HTML писем в --out.
 *   npx tsx scripts/announce-site-app.mts
 *   npx tsx scripts/announce-site-app.mts --test you@mail.ru
 *   npx tsx scripts/announce-site-app.mts --send [--segments paying_microsite] [--limit 50]
 *
 * Повторный запуск безопасен: отправленное помечается в UserLifecycleEmail.
 */
import fs from "node:fs";
import path from "node:path";

const CAMPAIGN = "announce_site_app_2026_12";
const SEGMENTS = ["paying_microsite", "paying_card", "free_microsite"] as const;
type Segment = (typeof SEGMENTS)[number];

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}
const SEND = process.argv.includes("--send");
const TEST_TO = arg("test");
const OUT = arg("out") ?? "/tmp/announce-site-app";
const LIMIT = arg("limit") ? parseInt(arg("limit")!, 10) : Infinity;
const ONLY = arg("segments") ? (arg("segments")!.split(",").map((s) => s.trim()) as Segment[]) : [...SEGMENTS];
for (const s of ONLY) {
  if (!SEGMENTS.includes(s)) {
    console.error(`Неизвестный сегмент: ${s}. Доступны: ${SEGMENTS.join(", ")}`);
    process.exit(1);
  }
}

interface Recipient {
  userId: string;
  email: string;
  segment: Segment;
  projectId: string;
  projectName: string;
  shortSlug: string | null;
  scans: number;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const { renderEmailLayout, featureBlock, marketingUnsubscribeUrl } = await import("../src/lib/email-layout");
  const { sendMail } = await import("../src/lib/mailer");
  const { getBaseUrl } = await import("../src/lib/signed-user-token");
  const { marketingEmailPauseReason } = await import("../src/lib/email-suppression");
  const { PLAN_PRICING, formatRub } = await import("../src/lib/plans");
  const base = getBaseUrl();
  const proPrice = formatRub(PLAN_PRICING.PRO.yearlyRub);

  const subs = await prisma.subscription.findMany({
    where: {
      status: "ACTIVE",
      plan: { in: ["PRO", "NETWORK"] },
      isTrial: false,
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date() } }],
    },
    select: { userId: true },
  });
  const payingIds = new Set(subs.map((s) => s.userId));

  // Платящие и все, у кого есть свой активный QR-микросайт.
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { id: { in: [...payingIds] } },
        { establishments: { some: { qrcodes: { some: { isActive: true, mode: "LANDING" } } } } },
      ],
    },
    select: {
      id: true,
      email: true,
      marketingEmailsEnabled: true,
      lifecycleEmails: { where: { campaignKey: CAMPAIGN }, select: { id: true } },
      establishments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          shortSlug: true,
          siteAppEnabled: true,
          businessCard: { select: { id: true } },
          qrcodes: { where: { isActive: true }, select: { mode: true, scansCount: true } },
        },
      },
    },
  });

  const stats = { users: users.length, paying: 0, optedOut: 0, alreadySent: 0, alreadyEnabled: 0, noProject: 0, paused: 0 };
  const all: Recipient[] = [];
  for (const u of users) {
    const paying = payingIds.has(u.id);
    if (paying) stats.paying++;
    if (!u.email) continue;
    if (!u.marketingEmailsEnabled) {
      stats.optedOut++;
      continue;
    }
    if (u.lifecycleEmails.length) {
      stats.alreadySent++;
      continue;
    }
    const landing = u.establishments.find((e) => e.qrcodes.some((q) => q.mode === "LANDING"));
    const card = u.establishments.find(
      (e) => e.businessCard && !e.qrcodes.some((q) => q.mode === "LANDING") && e.qrcodes.some((q) => q.mode === "BUSINESS_CARD")
    );
    const project = paying ? (landing ?? card) : landing;
    if (!project) {
      stats.noProject++;
      continue;
    }
    if (project.siteAppEnabled) {
      stats.alreadyEnabled++;
      continue;
    }
    if (marketingEmailPauseReason(u.email)) {
      stats.paused++;
      continue;
    }
    all.push({
      userId: u.id,
      email: u.email,
      segment: !paying ? "free_microsite" : landing ? "paying_microsite" : "paying_card",
      projectId: project.id,
      projectName: project.name,
      shortSlug: project.shortSlug,
      scans: u.establishments.reduce((sum, e) => sum + e.qrcodes.reduce((s, q) => s + q.scansCount, 0), 0),
    });
  }

  const linkStyle = "color:#4f46e5;font-weight:600;text-decoration:none;";
  function utm(url: string, segment: Segment, content: string): string {
    const u = new URL(url);
    u.searchParams.set("utm_source", "email");
    u.searchParams.set("utm_medium", "lifecycle");
    u.searchParams.set("utm_campaign", "site_app");
    u.searchParams.set("utm_content", `${segment}_${content}`);
    return u.toString();
  }

  function render(r: Recipient): { subject: string; html: string } {
    if (r.segment === "free_microsite") {
      const demo = utm("https://demo.qrstars.ru", r.segment, "demo");
      return {
        subject: "Ваш микросайт может стать приложением на телефоне клиента",
        html: renderEmailLayout({
          userId: r.userId,
          preheader: `Значок на экране телефона, меню и цены без интернета — в PRO за ${proPrice} в год`,
          title: "Микросайт — как приложение на телефоне",
          bodyHtml: `
            <p>Здравствуйте!</p>
            <p>В PRO появилось приложение на телефоне. Клиент добавляет ваш микросайт на экран телефона — рядом с другими приложениями появляется значок с вашим логотипом. В следующий раз он откроет вас в одно касание, а не будет искать QR или ссылку в переписке.</p>
            ${featureBlock("Работает без интернета", "Если связи нет — в подвале, за городом, на мероприятии — откроется последняя загруженная версия: меню, цены и контакты.")}
            ${featureBlock("Без магазина приложений", "Ничего не нужно публиковать в App Store или Google Play. Клиенту с Android мы предложим кнопку «Установить», с iPhone — подсказку, как добавить на экран.")}
            ${featureBlock("Только в PRO", `Приложение на телефоне доступно на тарифе PRO — ${proPrice} в год. В него же входят короткий адрес вида <b>vashe-kafe.qrstars.ru</b>, сайт для компьютера, White Label без вотермарки QrStars и расширенная аналитика.`)}
            <p style="margin:20px 0 0;font-size:15px;color:#374151;">Посмотрите, как это выглядит: откройте <a href="${demo}" style="${linkStyle}">demo.qrstars.ru</a> с телефона.</p>`,
          cta: { label: `Подключить PRO — ${proPrice} в год`, href: utm(`${base}/dashboard/subscription`, r.segment, "pricing") },
        }),
      };
    }
    const isCard = r.segment === "paying_card";
    const what = isCard ? "визитку" : "сайт";
    const editor = utm(
      `${base}/dashboard/projects/${r.projectId}/${isCard ? "card" : "page"}`,
      r.segment,
      "editor"
    );
    const demo = utm("https://demo.qrstars.ru", r.segment, "demo");
    const content = isCard ? "услуги, цены и контакты" : "меню, цены и контакты";
    const addressBlock = r.shortSlug
      ? `Приложение ставится с вашего адреса <b>${escapeHtml(r.shortSlug)}.qrstars.ru</b> — включите галочку, и всё заработает.`
      : `Приложение ставится с короткого адреса вида <b>${isCard ? "ivan-elektrik" : "vashe-kafe"}.qrstars.ru</b>. Задайте его в редакторе ${isCard ? "визитки" : "микросайта"} и включите галочку.`;
    return {
      subject: isCard ? "Ваша визитка теперь может стать приложением на телефоне" : "Ваш сайт теперь может стать приложением на телефоне",
      html: renderEmailLayout({
        userId: r.userId,
        preheader: `Значок на экране телефона клиента, ${content} — даже без интернета`,
        title: `Ваш${isCard ? "а" : ""} ${what} — как приложение на телефоне`,
        bodyHtml: `
          <p>Здравствуйте!</p>
          <p>В PRO появилось приложение на телефоне — оно уже входит в ваш тариф. Клиент добавляет ваш${isCard ? "у" : ""} ${what} на экран телефона — рядом с другими приложениями появляется значок с вашим логотипом${isCard ? " или фото" : ""}. В следующий раз он откроет вас в одно касание, а не будет искать QR или ссылку в переписке.</p>
          ${featureBlock("Работает без интернета", `Если связи нет — в подвале, за городом, на мероприятии — откроется последняя загруженная версия: ${content}.`)}
          ${featureBlock("Без магазина приложений", "Ничего не нужно публиковать в App Store или Google Play. Клиенту с Android мы предложим кнопку «Установить», с iPhone — подсказку, как добавить на экран.")}
          ${featureBlock("Как включить", `${addressBlock} Галочка «Приложение на телефоне» — в редакторе ${isCard ? "визитки" : "микросайта"}, сверху. Сколько клиентов установили и открывали со значка, видно в «Статистике».`)}
          <p style="margin:20px 0 0;font-size:15px;color:#374151;">Посмотрите, как это выглядит: откройте <a href="${demo}" style="${linkStyle}">demo.qrstars.ru</a> с телефона.</p>`,
        cta: { label: "Включить приложение", href: editor },
      }),
    };
  }

  const available = Object.fromEntries(SEGMENTS.map((s) => [s, all.filter((r) => r.segment === s).length]));
  const chosen = all
    .filter((r) => ONLY.includes(r.segment))
    .sort((a, b) => b.scans - a.scans)
    .slice(0, LIMIT);
  console.log(
    JSON.stringify(
      {
        campaign: CAMPAIGN,
        ...stats,
        available,
        chosen: chosen.length,
        mode: SEND ? "send" : TEST_TO ? "test" : "preview",
      },
      null,
      2
    )
  );

  fs.mkdirSync(OUT, { recursive: true });
  for (const segment of ONLY) {
    const fake: Recipient = {
      userId: "test-preview",
      email: TEST_TO ?? "",
      segment,
      projectId: "test",
      projectName: "Тест",
      shortSlug: segment === "paying_microsite" ? "demo" : null,
      scans: 0,
    };
    const sample = chosen.find((r) => r.segment === segment) ?? fake;
    const { subject, html } = render(sample);
    fs.writeFileSync(path.join(OUT, `${segment}.html`), html);
    console.log(`preview ${segment}: «${subject}» → ${path.join(OUT, `${segment}.html`)}`);
    if (TEST_TO) {
      const t = render(fake);
      const ok = await sendMail(TEST_TO, `[тест] ${t.subject}`, t.html, { kind: "lifecycle" });
      console.log(`test ${segment} → ${ok ? "sent" : "FAILED"}`);
    }
  }

  if (!SEND) {
    await prisma.$disconnect();
    return;
  }

  let sent = 0;
  let failed = 0;
  for (const r of chosen) {
    try {
      await prisma.userLifecycleEmail.create({ data: { userId: r.userId, campaignKey: CAMPAIGN } });
    } catch {
      continue;
    }
    const { subject, html } = render(r);
    const ok = await sendMail(r.email, subject, html, {
      kind: "lifecycle",
      listUnsubscribeUrl: marketingUnsubscribeUrl(r.userId),
    });
    if (ok) sent++;
    else {
      failed++;
      await prisma.userLifecycleEmail.deleteMany({ where: { userId: r.userId, campaignKey: CAMPAIGN } });
    }
    await new Promise((res) => setTimeout(res, 2000));
  }
  console.log(JSON.stringify({ sent, failed }));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
