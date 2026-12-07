"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Share, SquarePlus, WifiOff, X } from "lucide-react";
import { OWNER_METRIKA_SECTION_EVENT } from "@/lib/owner-metrika";
import {
  canAddToHomeScreenIos,
  shouldOfferSiteAppInstall,
  siteAppIconPath,
  SITE_APP_SW_PATH,
  type SiteAppEvent,
} from "@/lib/site-app";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface SiteAppInstallProps {
  /** Короткий адрес; для демо — `demo` (события не пишутся). */
  slug: string;
  appName: string;
  demo?: boolean;
}

const MSK_DATE = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Moscow",
});

function readNumber(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeValue(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* приватный режим */
  }
}

function onceThisSession(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    /* считаем как есть */
  }
  return true;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/**
 * «Приложение на телефоне» на коротком адресе (PRO / «Сеть»): регистрирует service worker
 * (офлайн-копия страницы), показывает плашку «Нет интернета · данные от …» и предложение
 * добавить сайт на экран телефона (Android — системный диалог, iOS — подсказка «Поделиться → На экран „Домой“»).
 */
export default function SiteAppInstall({ slug, appName, demo = false }: SiteAppInstallProps) {
  const [offline, setOffline] = useState(false);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [offer, setOffer] = useState<"android" | "ios" | null>(null);
  const [iosHelp, setIosHelp] = useState(false);
  const promptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const shownRef = useRef(false);

  const keys = {
    synced: `qrstars_app_synced:${slug}`,
    visits: `qrstars_app_visits:${slug}`,
    dismissed: `qrstars_app_dismissed:${slug}`,
    installed: `qrstars_app_installed:${slug}`,
  };

  const send = (event: SiteAppEvent) => {
    if (demo) return;
    const body = JSON.stringify({ slug, event });
    try {
      if (navigator.sendBeacon?.("/api/site-app-event", new Blob([body], { type: "application/json" }))) return;
    } catch {
      /* упадём в fetch */
    }
    fetch("/api/site-app-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  };

  useEffect(() => {
    // ── Офлайн-копия ──
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register(SITE_APP_SW_PATH, { scope: "/", updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          const resources = performance
            .getEntriesByType("resource")
            .map((e) => e.name)
            .filter((u) => u.startsWith(location.origin));
          const page = location.origin + location.pathname;
          reg.active?.postMessage({ type: "warm", page, urls: [page, ...resources] });
        })
        .catch(() => {});
    }

    const goOnline = () => setOffline(false);
    const goOffline = () => {
      setOffline(true);
      setSyncedAt(readNumber(keys.synced));
    };
    // Страница загружена из сети — запоминаем, от какого времени данные в офлайн-копии.
    if (navigator.onLine) writeValue(keys.synced, String(Date.now()));
    else queueMicrotask(goOffline);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    // ── Запуск со значка ──
    const standalone = isStandalone();
    if (standalone) {
      if (onceThisSession(`qrstars_app_launch:${slug}`)) send("launch");
      // На iOS у приложения своё хранилище: первый запуск со значка = установка.
      if (!readNumber(keys.installed)) {
        writeValue(keys.installed, String(Date.now()));
        send("installed");
      }
    }

    // ── Предложение установить ──
    if (onceThisSession(`qrstars_app_visit:${slug}`)) {
      writeValue(keys.visits, String((readNumber(keys.visits) ?? 0) + 1));
    }
    const mobile = window.matchMedia?.("(pointer: coarse)").matches && window.innerWidth < 1024;
    const eligible =
      mobile &&
      !readNumber(keys.installed) &&
      shouldOfferSiteAppInstall({
        visits: readNumber(keys.visits) ?? 1,
        dismissedAt: readNumber(keys.dismissed),
        now: Date.now(),
        standalone,
        demo,
      });
    const onHome = () => !new URLSearchParams(location.search).get("s");

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      promptRef.current = e as BeforeInstallPromptEvent;
      if (eligible && onHome()) setOffer("android");
    };
    const onInstalled = () => {
      writeValue(keys.installed, String(Date.now()));
      setOffer(null);
      send("installed");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    let iosTimer: ReturnType<typeof setTimeout> | undefined;
    if (eligible && canAddToHomeScreenIos(navigator.userAgent)) {
      // Чуть позже — пусть гость сначала увидит страницу.
      iosTimer = setTimeout(() => {
        if (onHome()) setOffer("ios");
      }, demo ? 1500 : 4000);
    }

    // Ушли в раздел (меню, корзина) — плашка не мешает.
    const onSection = () => {
      if (!onHome()) setOffer(null);
    };
    window.addEventListener(OWNER_METRIKA_SECTION_EVENT, onSection);

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener(OWNER_METRIKA_SECTION_EVENT, onSection);
      if (iosTimer) clearTimeout(iosTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, demo]);

  useEffect(() => {
    if (offer && !shownRef.current) {
      shownRef.current = true;
      send("prompt_shown");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer]);

  const dismiss = () => {
    writeValue(keys.dismissed, String(Date.now()));
    setOffer(null);
  };

  const install = async () => {
    const p = promptRef.current;
    if (!p) return;
    promptRef.current = null;
    try {
      await p.prompt();
      const choice = await p.userChoice;
      if (choice.outcome === "dismissed") dismiss();
      else setOffer(null);
    } catch {
      setOffer(null);
    }
  };

  return (
    <>
      {offline && (
        <div
          role="status"
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-slate-900/95 px-4 py-2 text-center text-xs text-white shadow"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            Нет интернета{syncedAt ? ` · данные от ${MSK_DATE.format(syncedAt)}` : ""}. Отправить заявку или заказ можно,
            когда появится сеть.
          </span>
        </div>
      )}

      {offer && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-2xl">
            <div className="flex items-start gap-3">
              { }
              <img src={siteAppIconPath(192)} alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug">Добавьте «{appName}» на экран телефона</p>
                <p className="mt-0.5 text-xs leading-snug text-slate-600">
                  Откроется в одно касание, а цены и контакты будут под рукой даже без интернета.
                </p>
              </div>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Не сейчас"
                className="-m-1 shrink-0 rounded-lg p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {offer === "android" && (
              <button
                type="button"
                onClick={install}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <Download className="h-4 w-4" />
                Установить
              </button>
            )}

            {offer === "ios" &&
              (iosHelp ? (
                <ol className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <span className="font-semibold">1.</span> Нажмите
                    <Share className="h-4 w-4 text-sky-600" aria-label="Поделиться" />
                    «Поделиться» внизу экрана
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="font-semibold">2.</span> Выберите
                    <SquarePlus className="h-4 w-4" aria-hidden />
                    «На экран „Домой“»
                  </li>
                </ol>
              ) : (
                <button
                  type="button"
                  onClick={() => setIosHelp(true)}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <SquarePlus className="h-4 w-4" />
                  Как добавить
                </button>
              ))}
          </div>
        </div>
      )}
    </>
  );
}
