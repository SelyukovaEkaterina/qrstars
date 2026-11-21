import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { logUserEvent } from "@/lib/user-events-server";
import { parseTaplinkInput, taplinkToCardDraft, TAPLINK_SKIPPED_LABELS } from "@/lib/taplink-import";
import { copyTaplinkImage, fetchTaplinkPage } from "@/lib/taplink-fetch";

/**
 * Черновик визитки из страницы Taplink. Ничего не сохраняет: мастер или редактор визитки
 * подставляет поля в форму, человек проверяет и сохраняет сам.
 * Открываем только taplink.cc/{имя}; фото копируем к себе в хранилище.
 */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const perMinute = rateLimit(`taplink-import:m:${userId}`, 10, 60_000);
  const perHour = rateLimit(`taplink-import:h:${userId}`, 40, 3_600_000);
  if (!perMinute.ok || !perHour.ok) {
    return NextResponse.json({ error: "Слишком много попыток, попробуйте позже" }, { status: 429 });
  }

  const body = (await request.json().catch(() => ({}))) as { url?: unknown; from?: unknown };
  const parsed = parseTaplinkInput(typeof body.url === "string" ? body.url : "");
  const from = body.from === "wizard" ? "wizard" : "editor";
  if (!parsed.ok) {
    logUserEvent(userId, "dash.taplink_import", { ok: false, stage: "url", from });
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const page = await fetchTaplinkPage(parsed.slug);
  if (!page.ok) {
    logUserEvent(userId, "dash.taplink_import", { ok: false, stage: "fetch", from });
    return NextResponse.json({ error: page.error }, { status: 422 });
  }

  const { draft, report } = taplinkToCardDraft(page.data);
  const { avatarSourceUrl, ...card } = draft;
  const avatarUrl = avatarSourceUrl ? await copyTaplinkImage(avatarSourceUrl, userId) : null;
  const skipped = Object.keys(report.skipped).map((type) => TAPLINK_SKIPPED_LABELS[type] ?? type);
  const imported = avatarSourceUrl && !avatarUrl ? report.imported.filter((x) => x !== "фото") : report.imported;

  logUserEvent(userId, "dash.taplink_import", {
    ok: true,
    from,
    fields: imported.length,
    links: card.socialLinks.length,
    services: card.services.length,
    skipped: Object.keys(report.skipped),
  });

  return NextResponse.json({
    ok: true,
    sourceUrl: `https://taplink.cc/${parsed.slug}`,
    card: { ...card, avatarUrl },
    imported,
    skipped,
  });
}
