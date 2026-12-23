import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { hasPaidFeatures } from "@/lib/plans";
import { landingCorsHeaders } from "@/lib/public-cors";
import { countActiveQr3dJobs, createQr3dJob, isQr3dWorkerOnline, parseQr3dJob, qr3dJobView, QR3D_QUEUE_MAX, QR3D_USER_ACTIVE_MAX } from "@/lib/qr3d-jobs";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { sessionUserId } from "@/lib/session-user";
import { effectivePlan, findActiveSubscription } from "@/lib/subscription-utils";

const DAY = 24 * 3600_000;

export function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: landingCorsHeaders(request) });
}

/** Работает ли серверный рендер: без воркера интерфейс его не предлагает. */
export async function GET(request: Request) {
  return NextResponse.json({ available: await isQr3dWorkerOnline() }, { headers: landingCorsHeaders(request) });
}

/** Поставить 3D-ролик в очередь: для устройств без WebGPU. Лендинг (без сессии) — до 3 в сутки с IP, в кабинете — только PRO/«Сеть». */
export async function POST(request: Request) {
  const headers = landingCorsHeaders(request);
  const fail = (status: number, error: string, extra = {}) => NextResponse.json({ error, ...extra }, { status, headers });

  const parsed = parseQr3dJob(await request.json().catch(() => null));
  if (!parsed.ok) return fail(400, parsed.error);
  const session = await getServerSession(authOptions);
  const userId = session ? (sessionUserId(session) ?? null) : null;
  const paid = userId ? hasPaidFeatures(effectivePlan(await findActiveSubscription(userId))) : false;
  if (userId && !paid) return fail(403, "3D-ролики в кабинете входят в тариф PRO.", { upgradeRequired: "PRO" });
  if (!(await isQr3dWorkerOnline())) return fail(503, "Рендер на сервере сейчас недоступен. Откройте страницу на компьютере.");
  if (userId && (await countActiveQr3dJobs(userId)) >= QR3D_USER_ACTIVE_MAX) return fail(429, "Три ролика уже в работе. Дождитесь одного из них.");
  if ((await countActiveQr3dJobs()) >= QR3D_QUEUE_MAX) return fail(503, "Очередь заполнена. Попробуйте через полчаса.");
  if (!paid && !rateLimit(`qr3d:${getClientIp(request)}`, 3, DAY).ok) {
    return fail(429, "Бесплатный ролик на сегодня уже сделан.", { upgradeRequired: "PRO" });
  }

  const job = await createQr3dJob(parsed.params, userId);
  return NextResponse.json(await qr3dJobView(job.id), { status: 201, headers });
}
