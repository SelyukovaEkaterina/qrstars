/**
 * Цепочка редиректов ссылки из QR-кода — для сканера на лендинге (`/skaner-qr-koda.html`).
 * Адрес присылает кто угодно, поэтому защита от SSRF: только http(s) на 80/443, адрес сайта
 * резолвим сами, внутренние сети отклоняем и подключаемся ровно к проверенному IP
 * (иначе DNS мог бы подмениться между проверкой и запросом). Так — на каждом шаге цепочки.
 */
import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

export const MAX_HOPS = 10;
const HOP_TIMEOUT_MS = 6_000;
const TOTAL_TIMEOUT_MS = 15_000;
const HTML_MAX_BYTES = 128_000;
const UA = "Mozilla/5.0 (compatible; QrStarsLinkCheck/1.0; +https://qrstars.ru)";

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(net, prefix, "ipv4");
}

/** Только публичный IPv4: в контейнере нет IPv6, а его формы — лишний способ спрятать внутренний адрес. */
export function isPublicIpv4(ip: string): boolean {
  return isIP(ip) === 4 && !blocked.check(ip, "ipv4");
}

export type TraceError = "blocked" | "dns" | "tls" | "timeout" | "unreachable" | "too_many" | "loop";

export interface HopResponse {
  status: number;
  location?: string | null;
  /** Начало HTML — только у ответов без Location. */
  html?: string;
}

export class HopError extends Error {
  constructor(readonly code: TraceError) {
    super(code);
  }
}

export interface TraceHop {
  url: string;
  status: number | null;
  /** Как ушли дальше: HTTP-редирект, meta refresh или динамический QR QrStars. */
  via?: "http" | "meta" | "qrstars";
}

export interface TraceResult {
  hops: TraceHop[];
  finalUrl: string;
  title: string | null;
  error: TraceError | null;
  /** Цепочка закончилась ссылкой приложения (`tg://`, `intent://`). */
  appLink: string | null;
}

/** http(s) на стандартном порту, без логина в адресе; иначе `null`. */
export function parseTraceUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  return isTraceable(url) ? url : null;
}

// `port` пустой, когда он стандартный для протокола.
function isTraceable(url: URL): boolean {
  return (url.protocol === "http:" || url.protocol === "https:") && !url.port && !url.username && !url.password;
}

async function resolvePublic(hostname: string): Promise<string> {
  if (isIP(hostname.replace(/^\[|\]$/g, ""))) {
    if (!isPublicIpv4(hostname)) throw new HopError("blocked");
    return hostname;
  }
  let addresses: string[];
  try {
    addresses = (await dnsLookup(hostname, { family: 4, all: true })).map((a) => a.address);
  } catch {
    throw new HopError("dns");
  }
  if (!addresses.length) throw new HopError("dns");
  if (!addresses.every(isPublicIpv4)) throw new HopError("blocked");
  return addresses[0];
}

function decodeHtml(body: Buffer, contentType: string): string {
  const charset =
    contentType.match(/charset=["']?([\w-]+)/i)?.[1] ??
    body.subarray(0, 2048).toString("latin1").match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return body.toString("utf-8");
  }
}

function requestPinned(url: URL, ip: string, signal: AbortSignal): Promise<HopResponse> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      {
        method: "GET",
        agent: false,
        signal,
        lookup: (_host, opts, cb) => {
          if (opts.all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: ip, family: 4 }]);
          else cb(null, ip, 4);
        },
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "Accept-Language": "ru,en;q=0.7",
          "Accept-Encoding": "identity",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location ?? null;
        const type = res.headers["content-type"] ?? "";
        const isRedirect = status >= 300 && status < 400 && location;
        if (isRedirect || !/html/i.test(type)) {
          res.destroy();
          resolve({ status, location: isRedirect ? location : null });
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        // Обрыв на середине страницы — не ошибка: статус уже есть, заголовок обычно в начале.
        const done = () => resolve({ status, html: decodeHtml(Buffer.concat(chunks), type) });
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= HTML_MAX_BYTES) {
            done();
            res.destroy();
          }
        });
        res.on("end", done);
        res.on("error", done);
        res.on("close", done);
      },
    );
    req.on("error", (e: NodeJS.ErrnoException) => {
      if (signal.aborted) reject(new HopError("timeout"));
      else if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO/i.test(e.code ?? "")) reject(new HopError("tls"));
      else reject(new HopError("unreachable"));
    });
    req.end();
  });
}

async function fetchHop(url: URL, deadline: number): Promise<HopResponse> {
  const ms = Math.min(HOP_TIMEOUT_MS, deadline - Date.now());
  if (ms <= 0) throw new HopError("timeout");
  // Таймер общий на DNS и запрос: сам dns.lookup отменить нельзя.
  const signal = AbortSignal.timeout(ms);
  const timeout = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(new HopError("timeout")), { once: true });
  });
  return Promise.race([resolvePublic(url.hostname).then((ip) => requestPinned(url, ip, signal)), timeout]);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", mdash: "—", ndash: "–" };

function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (m, dec, hex, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? m;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });
}

export function htmlTitle(html: string): string | null {
  const raw = html.match(/<title[^>]*>([^<]*)/i)?.[1];
  const title = raw ? decodeEntities(raw).replace(/\s+/g, " ").trim().slice(0, 200) : "";
  return title || null;
}

/** `<meta http-equiv="refresh" content="0; url=…">` с задержкой до 10 с — тоже редирект. */
export function metaRefreshTarget(html: string): string | null {
  for (const [tag] of html.matchAll(/<meta\s[^>]{0,2000}>/gi)) {
    if (!/http-equiv\s*=\s*["']?refresh/i.test(tag)) continue;
    const content = tag.match(/content\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/content\s*=\s*'([^']*)'/i)?.[1];
    const m = content?.match(/^\s*(\d+)[\d.]*\s*[;,]\s*url\s*=\s*['"]?([^'"]+)/i);
    if (m && Number(m[1]) <= 10) return decodeEntities(m[2].trim());
  }
  return null;
}

export interface TraceDeps {
  fetchHop?: (url: URL, deadline: number) => Promise<HopResponse>;
  /**
   * Свои динамические QR: адрес берём из базы, а не запросом — иначе проверка засчиталась бы
   * как скан. `undefined` — не наш код, `null` — наш, но дальше не ведёт.
   */
  resolveOwn?: (url: URL) => Promise<string | null | undefined>;
}

export async function traceRedirects(start: URL, deps: TraceDeps = {}): Promise<TraceResult> {
  const hopFetch = deps.fetchHop ?? fetchHop;
  const deadline = Date.now() + TOTAL_TIMEOUT_MS;
  const hops: TraceHop[] = [];
  const seen = new Set<string>();
  let url = start;
  const finish = (error: TraceError | null, title: string | null = null, appLink: string | null = null): TraceResult => ({
    hops, finalUrl: url.href, title, error, appLink,
  });

  for (;;) {
    if (seen.has(url.href)) return finish("loop");
    if (hops.length > MAX_HOPS) return finish("too_many");
    seen.add(url.href);
    const hop: TraceHop = { url: url.href, status: null };
    hops.push(hop);
    if (!isTraceable(url)) return finish("blocked");

    let next: string | null = null;
    let title: string | null = null;
    let own: string | null | undefined;
    try {
      own = await deps.resolveOwn?.(url);
    } catch {
      return finish("unreachable");
    }
    if (own === null) return finish(null);
    if (own) {
      next = own;
      hop.via = "qrstars";
    } else {
      let res: HopResponse;
      try {
        res = await hopFetch(url, deadline);
      } catch (e) {
        return finish(e instanceof HopError ? e.code : "unreachable");
      }
      hop.status = res.status;
      if (res.location) {
        next = res.location;
        hop.via = "http";
      } else if (res.html) {
        title = htmlTitle(res.html);
        next = metaRefreshTarget(res.html);
        if (next) hop.via = "meta";
      }
    }
    if (!next) return finish(null, title);

    let target: URL;
    try {
      target = new URL(next, url);
    } catch {
      delete hop.via;
      return finish(null, title);
    }
    if (target.protocol !== "http:" && target.protocol !== "https:") return finish(null, title, target.href.slice(0, 2000));
    // Страница, которая обновляет сама себя, — не редирект.
    if (hop.via === "meta" && target.href === url.href) {
      delete hop.via;
      return finish(null, title);
    }
    // У якоря нет своего запроса, но переносить его, как браузер, нужно: он виден в адресе.
    if (!target.hash && url.hash) target.hash = url.hash;
    url = target;
  }
}
