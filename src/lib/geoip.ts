import maxmind from "maxmind";
import type { Reader, CityResponse } from "maxmind";
import { RU_CITY_REGIONS, ruCityName, ruSubdivisionName } from "@/lib/geo-names-ru";

let readerPromise: Promise<Reader<CityResponse> | null> | null = null;
/** Когда последний раз не нашли файл базы: повторяем попытку не чаще раза в 10 минут. */
let missingSince = 0;
const MISSING_RETRY_MS = 10 * 60 * 1000;

function getDbPath(): string {
  return process.env.GEOIP_DB_PATH || "data/GeoLite2-City.mmdb";
}

async function getReader(): Promise<Reader<CityResponse> | null> {
  // Раньше отсутствие файла кэшировалось навсегда: базу, скачанную после старта
  // контейнера, процесс не видел до перезапуска.
  if (readerPromise && !(missingSince && Date.now() - missingSince > MISSING_RETRY_MS)) {
    return readerPromise;
  }
  missingSince = 0;

  readerPromise = (async () => {
    const dbPath = getDbPath();
    try {
      const fs = await import("fs/promises");
      await fs.access(dbPath);
      return await maxmind.open<CityResponse>(dbPath, {
        cache: { max: 1000 },
        watchForUpdates: false,
      });
    } catch {
      missingSince = Date.now();
      return null;
    }
  })();

  return readerPromise;
}

function normalizeIp(ip: string): string {
  const v = ip.trim();
  // IPv4, отданный как IPv6 (::ffff:1.2.3.4)
  return v.toLowerCase().startsWith("::ffff:") && v.includes(".") ? v.slice(7) : v;
}

function isPublicIp(ip: string): boolean {
  if (!ip || ip === "unknown") return false;
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return !(v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80"));
  }
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || // раньше «172.2*» ловило и публичные 172.200–255
    (a === 192 && b === 168)
  );
}

/**
 * Локальный GeoIP-лукуп через MaxMind GeoLite2 (.mmdb).
 * Без внешних HTTP-вызовов. Если БД не сконфигурирована — "Не определён".
 */
export async function lookupGeoRegion(rawIp: string): Promise<string> {
  const ip = normalizeIp(rawIp || "");
  if (!isPublicIp(ip)) return "Локальная сеть";

  const reader = await getReader();
  if (!reader) return "Не определён";

  try {
    const result = reader.get(ip);
    if (!result) return "Не определён";

    return formatGeoRegion(result);
  } catch {
    return "Не определён";
  }
}

type GeoNames = { names?: { en?: string; ru?: string } } | undefined;

/**
 * «Город, Регион» для России и «Город, Страна» для остальных — всё по-русски.
 * Город без русского названия (у мобильных IP это часто соседний посёлок)
 * не показываем: остаётся регион или страна.
 */
export function formatGeoRegion(result: {
  city?: GeoNames;
  subdivisions?: GeoNames[];
  country?: GeoNames & { iso_code?: string };
}): string {
  const cityEn = result.city?.names?.en;
  const subEn = result.subdivisions?.[0]?.names?.en;
  const country = result.country?.names?.ru || result.country?.names?.en;

  if (result.country?.iso_code === "RU") {
    const region = ruSubdivisionName(subEn);
    const city = ruCityName(cityEn);
    if (region && RU_CITY_REGIONS.has(region)) return region;
    if (city && RU_CITY_REGIONS.has(city)) return city;
    if (city && region) return `${city}, ${region}`;
    return city || region || country || "Не определён";
  }

  const city = result.city?.names?.ru;
  return [city, country].filter(Boolean).join(", ") || "Не определён";
}
