/**
 * Название проекта для «Просто QR на ссылку»: человек вставил только адрес,
 * название не спрашиваем (на нём спотыкались — «Укажите название проекта»).
 * Без зависимостей: работает и в мастере, и в API.
 */

/** Площадки, где адрес — это аккаунт: важен первый сегмент пути (t.me/channel). */
const ACCOUNT_HOSTS = new Set([
  "t.me",
  "telegram.me",
  "vk.com",
  "vk.ru",
  "ok.ru",
  "instagram.com",
  "youtube.com",
  "rutube.ru",
  "dzen.ru",
  "tiktok.com",
  "max.ru",
  "taplink.cc",
  "wa.me",
  "github.com",
]);

const MAX_LENGTH = 60;

export function projectNameFromUrl(raw: string): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  let host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (!host.includes(".")) return null;
  // Кириллический домен показываем по-русски, а не punycode.
  if (host.includes("xn--")) {
    try {
      host = decodePunycodeHost(host);
    } catch {
      /* оставляем как есть */
    }
  }
  let name = host;
  if (ACCOUNT_HOSTS.has(host)) {
    const segment = url.pathname.split("/").filter(Boolean)[0];
    if (segment && !/^(s|share|watch|channel|c|club|public|joinchat)$/i.test(segment)) {
      let decoded = segment;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        /* битое %-кодирование — оставляем сегмент */
      }
      name = `${host}/${decoded}`;
    } else if (segment) {
      const second = url.pathname.split("/").filter(Boolean)[1];
      if (second) name = `${host}/${safeDecode(second)}`;
    }
  }
  return name.length > MAX_LENGTH ? `${name.slice(0, MAX_LENGTH - 1)}…` : name;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// --- Punycode (RFC 3492), только декодирование меток xn-- ---
const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;

function adapt(delta: number, numPoints: number, first: boolean): number {
  let d = first ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((BASE - TMIN) * TMAX) >> 1) {
    d = Math.floor(d / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - TMIN + 1) * d) / (d + SKEW));
}

function digit(cp: number): number {
  if (cp >= 48 && cp <= 57) return cp - 22;
  if (cp >= 65 && cp <= 90) return cp - 65;
  if (cp >= 97 && cp <= 122) return cp - 97;
  throw new Error("bad punycode");
}

function decodeLabel(input: string): string {
  const out: number[] = [];
  const basic = input.lastIndexOf("-");
  for (let j = 0; j < Math.max(basic, 0); j++) out.push(input.charCodeAt(j));
  let n = 128;
  let bias = 72;
  let i = 0;
  for (let idx = basic > 0 ? basic + 1 : 0; idx < input.length; ) {
    const oldi = i;
    let w = 1;
    for (let k = BASE; ; k += BASE) {
      if (idx >= input.length) throw new Error("bad punycode");
      const d = digit(input.charCodeAt(idx++));
      i += d * w;
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (d < t) break;
      w *= BASE - t;
    }
    bias = adapt(i - oldi, out.length + 1, oldi === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

function decodePunycodeHost(host: string): string {
  return host
    .split(".")
    .map((label) => (label.startsWith("xn--") ? decodeLabel(label.slice(4)) : label))
    .join(".");
}
