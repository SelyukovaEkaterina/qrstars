import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getStickerFakeDoorReport, parseReportDays } from "@/lib/sticker-fakedoor-report";

/** Отчёт fake door «Заказать готовые наклейки» (H-016). `?days=` — 1…180, по умолчанию 30. */
export async function GET(request: Request) {
  const { error } = await requireAdmin();
  if (error) return error;

  const days = parseReportDays(new URL(request.url).searchParams.get("days"));
  return NextResponse.json(await getStickerFakeDoorReport(days));
}
