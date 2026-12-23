import { randomBytes, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import prisma from "@/lib/prisma";
import { deleteObject, getPublicUrl } from "@/lib/s3";
import { QR3D_BADGES } from "@/lib/qr3d/badges";
import { QR3D_STYLES } from "@/lib/qr3d/styles";
import { parseQr3dMotion, type Qr3dMotion } from "@/lib/qr3d/motion";
import { QR3D_FORMATS, QR3D_LOOPS, QR3D_TEXT_MAX, normalizeQr3dText, qr3dEcc } from "@/lib/qr3d/presets";
import { QR3D_MAX_MODULES } from "@/lib/qr3d/renderer";

/** Ролик на N150 считается 4–9 минут, вертикальный до 16: длиннее очередь никто не дождётся. */
export const QR3D_QUEUE_MAX = 4;
export const QR3D_USER_ACTIVE_MAX = 3;
const WORKER_KEY = "qr3d_worker_seen_at";
const WORKER_ONLINE_MS = 3 * 60_000;
/** Воркер молчит дольше — задание возвращается в очередь. */
const STALE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 2;
const KEEP_MS = 24 * 3600_000;

export type Qr3dJobParams = { text: string; style: string; badge: string; format: string; quality: "fast"; background: "studio" | "green"; loops: number; motion: Qr3dMotion };

const pick = <T extends string>(v: unknown, list: readonly { id: T }[]) => list.find((x) => x.id === v)?.id;

export function parseQr3dJob(body: unknown): { ok: true; params: Qr3dJobParams } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const text = typeof b.text === "string" ? normalizeQr3dText(b.text) : "";
  if (!text) return { ok: false, error: "Вставьте ссылку для QR-кода." };
  if (text.length > QR3D_TEXT_MAX) return { ok: false, error: "Слишком длинная ссылка: код в ролике получится мелким." };
  const style = pick(b.style, QR3D_STYLES), badge = pick(b.badge, QR3D_BADGES), format = pick(b.format, QR3D_FORMATS);
  const loops = QR3D_LOOPS.find((l) => l === b.loops), background = b.background === "green" || b.background === "studio" ? b.background : null;
  // Свой логотип сюда не доходит: картинка остаётся в браузере, такой ролик собирает устройство клиента.
  if (b.badge === "custom") return { ok: false, error: "Ролик со своим логотипом собирается только на вашем устройстве. Для сервера выберите готовый значок." };
  const motion = parseQr3dMotion((b.motion && typeof b.motion === "object" ? b.motion : {}) as Record<string, unknown>);
  if (!motion || !style || !badge || !format || !loops || !background) return { ok: false, error: "Неизвестные настройки ролика." };
  try {
    if (QRCode.create(text, { errorCorrectionLevel: qr3dEcc(text) }).modules.size > QR3D_MAX_MODULES) throw new Error("size");
  } catch {
    return { ok: false, error: "Слишком длинная ссылка: код в ролике получится мелким." };
  }
  // На сервере только 720p: 1080p на N150 занял бы очередь на десятки минут.
  return { ok: true, params: { text, style, badge, format, quality: "fast", background, loops, motion } };
}

export async function isQr3dWorkerOnline(): Promise<boolean> {
  const row = await prisma.platformMeta.findUnique({ where: { key: WORKER_KEY } });
  return !!row && Date.now() - new Date(row.value).getTime() < WORKER_ONLINE_MS;
}
async function touchWorker() {
  const value = new Date().toISOString();
  await prisma.platformMeta.upsert({ where: { key: WORKER_KEY }, create: { key: WORKER_KEY, value }, update: { value } });
}

export async function createQr3dJob(params: Qr3dJobParams, userId: string | null) {
  return prisma.qr3dJob.create({ data: { id: randomBytes(16).toString("hex"), params, userId } });
}
export const countActiveQr3dJobs = (userId?: string) =>
  prisma.qr3dJob.count({ where: { status: { in: ["QUEUED", "RUNNING"] }, ...(userId ? { userId } : {}) } });

export async function qr3dJobView(id: string) {
  const job = await prisma.qr3dJob.findUnique({ where: { id } });
  if (!job) return null;
  const ahead = job.status === "QUEUED"
    ? await prisma.qr3dJob.count({ where: { OR: [{ status: "RUNNING" }, { status: "QUEUED", createdAt: { lt: job.createdAt } }] } })
    : 0;
  return { id: job.id, status: job.status, progress: job.progress, ahead, url: job.fileKey ? getPublicUrl(job.fileKey) : null };
}

/** Содержимое кода (в нём может быть личная ссылка) после рендера не храним. */
const withoutText = (params: unknown) => ({ ...(params as Qr3dJobParams), text: "" });

async function sweep() {
  const stale = { status: "RUNNING", updatedAt: { lt: new Date(Date.now() - STALE_MS) } };
  await prisma.qr3dJob.updateMany({ where: { ...stale, attempts: { lt: MAX_ATTEMPTS } }, data: { status: "QUEUED", progress: 0 } });
  for (const j of await prisma.qr3dJob.findMany({ where: stale, take: 20 })) {
    await prisma.qr3dJob.update({ where: { id: j.id }, data: { status: "FAILED", params: withoutText(j.params) } });
  }
  for (const j of await prisma.qr3dJob.findMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_MS) } }, take: 20 })) {
    if (j.fileKey) await deleteObject(j.fileKey).catch(() => {});
    await prisma.qr3dJob.deleteMany({ where: { id: j.id } });
  }
}

/** Следующее задание. Условие в `updateMany` не даёт двум воркерам взять одно и то же. */
export async function claimQr3dJob() {
  await touchWorker();
  await sweep();
  for (let i = 0; i < 5; i++) {
    const next = await prisma.qr3dJob.findFirst({ where: { status: "QUEUED" }, orderBy: { createdAt: "asc" } });
    if (!next) return null;
    const { count } = await prisma.qr3dJob.updateMany({ where: { id: next.id, status: "QUEUED" }, data: { status: "RUNNING", progress: 0, attempts: { increment: 1 } } });
    if (count) return { id: next.id, params: next.params as Qr3dJobParams };
  }
  return null;
}
export async function setQr3dProgress(id: string, progress: number): Promise<boolean> {
  await touchWorker();
  const { count } = await prisma.qr3dJob.updateMany({ where: { id, status: "RUNNING" }, data: { progress: Math.max(0, Math.min(1, progress)) } });
  return count > 0;
}
export async function finishQr3dJob(id: string, fileKey: string | null): Promise<boolean> {
  await touchWorker();
  const job = await prisma.qr3dJob.findUnique({ where: { id } });
  if (job?.status !== "RUNNING") return false;
  await prisma.qr3dJob.update({ where: { id }, data: { status: fileKey ? "DONE" : "FAILED", progress: fileKey ? 1 : job.progress, fileKey, params: withoutText(job.params) } });
  return true;
}

export function isQr3dWorker(request: Request): boolean {
  const secret = process.env.QR3D_WORKER_SECRET?.trim();
  if (!secret) return false;
  const a = Buffer.from(request.headers.get("authorization") ?? ""), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
