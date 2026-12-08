"use client";

import { useEffect } from "react";
import { SITE_APP_SW_PATH } from "@/lib/site-app";

/**
 * Короткий адрес без приложения на телефоне (владелец снял галочку или закончился PRO): снимаем service worker
 * и офлайн-кэши `site-*`, которые остались у гостя с тех пор, когда приложение было включено.
 */
export default function SiteAppCleanup() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        const ours = regs.filter((r) =>
          [r.active, r.waiting, r.installing].some((w) => w?.scriptURL.endsWith(SITE_APP_SW_PATH))
        );
        if (ours.length === 0) return;
        return Promise.all(ours.map((r) => r.unregister())).then(() =>
          caches?.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("site-")).map((k) => caches.delete(k))))
        );
      })
      .catch(() => {});
  }, []);
  return null;
}
