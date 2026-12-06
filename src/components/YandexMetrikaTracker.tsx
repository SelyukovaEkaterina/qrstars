"use client";

import { isAnalyticsDisabledClient } from "@/lib/analytics-exclusion";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

const METRIKA_ID = Number(process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID ?? "109307713");

/**
 * Просмотры при переходах внутри SPA. Первый просмотр шлёт сам `ym(…, 'init')` (с полным URL,
 * включая UTM), поэтому на первом рендере `hit` не отправляем — раньше каждая загрузка давала
 * два просмотра в одну секунду (~40% просмотров кабинета до 2026-11-11).
 * Смена только query (`?print=1`, чистка UTM через `router.replace`, `?form=`) — не новый просмотр:
 * считаем переход, только когда меняется pathname.
 */
let lastPathname: string | null = null;
let lastUrl: string | null = null;

export default function YandexMetrikaTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (isAnalyticsDisabledClient()) return;
    const query = searchParams.toString();
    const url = query ? `${pathname}?${query}` : pathname;
    if (lastPathname === null) {
      lastPathname = pathname;
      lastUrl = url;
      return;
    }
    if (pathname === lastPathname) {
      lastUrl = url;
      return;
    }
    const referer = lastUrl ? `${window.location.origin}${lastUrl}` : undefined;
    lastPathname = pathname;
    lastUrl = url;
    window.ym?.(METRIKA_ID, "hit", url, referer ? { referer } : undefined);
  }, [pathname, searchParams]);

  return null;
}
