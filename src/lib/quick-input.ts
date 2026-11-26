import { extractPastedUrl } from "./two-gis-url";
import { projectNameFromUrl } from "./redirect-project-name";

/**
 * Что вставили в поле «Просто QR на ссылку» мастера. После запуска (2026-11-25) туда
 * вставляли не только ссылки: путь к файлу на компьютере («C:\…\памятка.pdf»,
 * «file:///…»), Wi‑Fi («wifi: пароль»), ссылки приложений («alfabank://…»), номер
 * телефона и просто текст. Каждому — свой следующий шаг вместо «это не ссылка».
 */
export type QuickInput =
  | { kind: "link"; url: string }
  | { kind: "file"; fileName: string }
  | { kind: "wifi"; ssid: string; password: string }
  | { kind: "app" }
  | { kind: "phone" }
  | { kind: "text" };

const FILE_EXT =
  /\.(pdf|docx?|xlsx?|pptx?|odt|ods|rtf|txt|csv|jpe?g|png|webp|gif|heic|bmp|tiff?|mp3|wav|m4a|ogg|mp4|mov|avi|mkv|zip|rar|7z|psd|cdr|ai|djvu|epub|fb2)$/i;

function baseName(path: string): string {
  let name = path.split(/[\\/]/).filter(Boolean).pop() ?? path;
  try {
    name = decodeURIComponent(name);
  } catch {
    /* битая %-последовательность — оставляем как есть */
  }
  return name.trim();
}

/** Строка стандарта `WIFI:T:WPA;S:сеть;P:пароль;;` (так кодируют Wi‑Fi в QR). */
function parseWifiUri(raw: string): { ssid: string; password: string } | null {
  if (!/^WIFI:/i.test(raw)) return null;
  const field = (key: string) => {
    const m = raw.match(new RegExp(`[:;]${key}:((?:\\\\.|[^;])*)`, "i"));
    return m ? m[1].replace(/\\(.)/g, "$1") : "";
  };
  return { ssid: field("S"), password: field("P") };
}

export function classifyQuickInput(raw: string): QuickInput {
  const text = raw.trim();
  if (!text) return { kind: "text" };

  const wifiUri = parseWifiUri(text);
  if (wifiUri) return { kind: "wifi", ...wifiUri };
  // «wifi: пароль», «Wi-Fi Ромашка», «вайфай …» — что из этого сеть, а что пароль, не угадать.
  if (/^(wi-?fi|вай-?фай)\b/i.test(text)) return { kind: "wifi", ssid: "", password: "" };

  // Файл на компьютере: открыть его с телефона гостя по такому адресу нельзя.
  if (
    /^file:\/\//i.test(text) ||
    /^[a-z]:[\\/]/i.test(text) ||
    text.startsWith("\\\\") ||
    /^\/(Users|home|private|var|tmp|Volumes)\//.test(text) ||
    /^content:\/\//i.test(text)
  ) {
    return { kind: "file", fileName: baseName(text) };
  }
  // «памятка.pdf» без схемы и без пути — имя файла, а не домен.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && !text.includes("/") && FILE_EXT.test(text)) {
    return { kind: "file", fileName: baseName(text) };
  }

  const url = extractPastedUrl(text);
  if (projectNameFromUrl(url)) return { kind: "link", url };

  // Ссылка приложения (alfabank://, tg://, intent://) — у гостя этого приложения может не быть.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^https?:/i.test(text)) return { kind: "app" };

  const digits = text.replace(/\D/g, "");
  if (/^[\d\s()+-]+$/.test(text) && digits.length >= 10 && digits.length <= 12) {
    return { kind: "phone" };
  }
  return { kind: "text" };
}
