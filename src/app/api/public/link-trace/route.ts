import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { demoRedirectUrl, isDemoQrCode } from "@/lib/demo-qrcodes";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { parseTraceUrl, traceRedirects } from "@/lib/redirect-trace";
import { toHeaderSafeUrl } from "@/lib/redirect-url";

const LANDING_ORIGINS = [
  "https://qrstars.ru",
  "https://www.qrstars.ru",
  "http://localhost:4321",
  "http://127.0.0.1:4321",
];

function headers(request: Request) {
  const origin = request.headers.get("origin");
  return {
    "Access-Control-Allow-Origin": origin && LANDING_ORIGINS.includes(origin) ? origin : LANDING_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
    "Cache-Control": "no-store",
  };
}

/** Наш динамический QR: адрес из базы, без запроса к `/q/{code}` — проверка не должна попасть в сканы. */
async function resolveOwn(url: URL): Promise<string | null | undefined> {
  if (!/^(app\.|www\.)?qrstars\.ru$/.test(url.hostname)) return undefined;
  const code = url.pathname.match(/^\/(?:q|scan)\/([^/]+)\/?$/)?.[1];
  if (!code) return undefined;
  if (isDemoQrCode(code)) return code === "demo-redirect" ? demoRedirectUrl : null;
  const qr = await prisma.qRCode.findUnique({
    where: { code },
    select: { isActive: true, mode: true, redirectUrl: true },
  });
  return qr?.isActive && qr.mode === "REDIRECT" ? toHeaderSafeUrl(qr.redirectUrl) : null;
}

export function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: headers(request) });
}

/**
 * Куда ведёт ссылка из QR-кода: `{url}` → цепочка редиректов, конечный адрес, заголовок страницы.
 * Для сканера на лендинге. Адреса не сохраняем и не логируем: в них бывают личные токены.
 */
export async function POST(request: Request) {
  const fail = (status: number, error: string) =>
    NextResponse.json({ error }, { status, headers: headers(request) });

  const ip = getClientIp(request);
  const allowed =
    rateLimit(`link-trace:${ip}`, 15, 60_000).ok &&
    rateLimit(`link-trace-h:${ip}`, 100, 60 * 60_000).ok &&
    rateLimit("link-trace:all", 300, 60_000).ok;
  if (!allowed) return fail(429, "Слишком много проверок подряд. Попробуйте через минуту.");

  let raw: unknown;
  try {
    raw = ((await request.json()) as { url?: unknown } | null)?.url;
  } catch {
    return fail(400, "Нужен JSON с полем url.");
  }
  const url = parseTraceUrl(raw);
  if (!url) return fail(400, "Такой адрес проверить нельзя: нужна обычная ссылка http:// или https://.");

  return NextResponse.json(await traceRedirects(url, { resolveOwn }), { headers: headers(request) });
}
