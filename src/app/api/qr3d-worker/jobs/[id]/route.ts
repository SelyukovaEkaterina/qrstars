import { NextResponse } from "next/server";
import { finishQr3dJob, isQr3dWorker, setQr3dProgress } from "@/lib/qr3d-jobs";
import { uploadObject } from "@/lib/s3";

const MAX_FILE = 30 * 1024 * 1024;
type Ctx = { params: Promise<{ id: string }> };

/** `{progress}` — ход рендера, `{failed: true}` — не получилось. 409 — задание уже не наше. */
export async function PATCH(request: Request, { params }: Ctx) {
  if (!isQr3dWorker(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { progress?: unknown; failed?: unknown } | null;
  const ok = body?.failed === true ? await finishQr3dJob(id, null) : typeof body?.progress === "number" && (await setQr3dProgress(id, body.progress));
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Conflict" }, { status: 409 });
}

/** Готовый MP4 телом запроса. */
export async function PUT(request: Request, { params }: Ctx) {
  if (!isQr3dWorker(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const file = Buffer.from(await request.arrayBuffer());
  if (file.length < 100 || file.length > MAX_FILE || file.toString("latin1", 4, 8) !== "ftyp") return NextResponse.json({ error: "Нужен MP4 до 30 МБ" }, { status: 400 });
  // Сначала отмечаем живость: устаревшее задание файл не получит
  if (!(await setQr3dProgress(id, 1))) return NextResponse.json({ error: "Conflict" }, { status: 409 });
  const key = `qr3d/${id}.mp4`;
  await uploadObject(key, file, "video/mp4", { contentDisposition: 'attachment; filename="qr-3d.mp4"' });
  return (await finishQr3dJob(id, key)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Conflict" }, { status: 409 });
}
