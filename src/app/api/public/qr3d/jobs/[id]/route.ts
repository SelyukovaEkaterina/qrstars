import { NextResponse } from "next/server";
import { landingCorsHeaders } from "@/lib/public-cors";
import { qr3dJobView } from "@/lib/qr3d-jobs";

/** Состояние задания. Идентификатор случайный (128 бит), содержимое кода не отдаём. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = landingCorsHeaders(request);
  const job = await qr3dJobView((await params).id);
  return job ? NextResponse.json(job, { headers }) : NextResponse.json({ error: "Ролик не найден" }, { status: 404, headers });
}
