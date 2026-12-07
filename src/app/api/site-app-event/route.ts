import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { isMicrositeSlug } from "@/lib/microsite-host";
import { startOfMskDay } from "@/lib/report-formatting";
import { isSiteAppEvent, SITE_APP_EVENT_COLUMN } from "@/lib/site-app";

const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|python|curl|wget|httpclient/i;

/**
 * События приложения на телефоне (`SiteAppInstall`): показ предложения, установка, запуск со значка.
 * Пишутся в посуточный `SiteVisitStat` проекта (день МСК). Всегда 204: гостю ответ не нужен.
 */
export async function POST(request: Request) {
  const done = new NextResponse(null, { status: 204 });

  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT_UA.test(ua)) return done;

  let slug = "";
  let event: unknown;
  try {
    const body = (await request.json()) as { slug?: unknown; event?: unknown };
    slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
    event = body.event;
  } catch {
    return done;
  }
  if (!isMicrositeSlug(slug) || !isSiteAppEvent(event)) return done;

  const ip = getClientIp(request);
  if (!rateLimit(`site-app:${ip}:${slug}:${event}`, 5, 60 * 60_000).ok) return done;
  if (!rateLimit(`site-app:${ip}`, 60, 60 * 60_000).ok) return done;

  const est = await prisma.establishment.findUnique({ where: { shortSlug: slug }, select: { id: true } });
  if (!est) return done;

  const column = SITE_APP_EVENT_COLUMN[event];
  const date = startOfMskDay(new Date());
  await prisma.siteVisitStat
    .upsert({
      where: { establishmentId_date: { establishmentId: est.id, date } },
      create: { establishmentId: est.id, date, [column]: 1 },
      update: { [column]: { increment: 1 } },
    })
    .catch(() => {});
  return done;
}
