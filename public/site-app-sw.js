/*
 * Service worker приложения микросайта / визитки на коротком адресе {slug}.qrstars.ru.
 * На поддомене отдаётся как /sw.js (перезапись в middleware), scope — весь поддомен.
 *
 * Страница — сначала сеть (свежие цены), без сети или при долгом ответе — последняя сохранённая версия.
 * Статика Next — из кэша (имена файлов с хэшем). Картинки — из кэша с обновлением в фоне.
 * API и POST не трогаем: формы и заказы без сети честно падают с ошибкой на странице.
 * Меняете логику — поднимите VERSION, старые кэши удалятся при активации.
 */
const VERSION = "v1";
const PAGES = "site-pages-" + VERSION;
const ASSETS = "site-assets-" + VERSION;
const IMAGES = "site-images-" + VERSION;
const KNOWN = [PAGES, ASSETS, IMAGES];
const NAV_TIMEOUT_MS = 3500;
const LIMITS = { [PAGES]: 20, [ASSETS]: 200, [IMAGES]: 150 };

const OFFLINE_HTML =
  '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  "<title>Нет интернета</title></head><body style=\"font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px;text-align:center;color:#334155\">" +
  "<div><p style=\"font-size:20px;font-weight:600;margin:0 0 8px\">Нет интернета</p>" +
  "<p style=\"margin:0 0 16px\">Страница ещё не сохранена на телефоне. Подключитесь к сети и откройте её снова.</p>" +
  '<button onclick="location.reload()" style="padding:10px 18px;border-radius:10px;border:0;background:#0f172a;color:#fff;font-size:16px">Обновить</button></div></body></html>';

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(PAGES)
      .then((cache) => cache.add("/"))
      .catch(() => undefined)
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("site-") && !KNOWN.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function bucketFor(url) {
  if (url.origin !== self.location.origin) return null;
  const p = url.pathname;
  if (p.startsWith("/api/") || p === "/sw.js") return null;
  if (p.startsWith("/_next/static/")) return ASSETS;
  if (
    p.startsWith("/storage/") ||
    p.startsWith("/covers/") ||
    p.startsWith("/demo/") ||
    p.startsWith("/photo-presets/") ||
    p.startsWith("/_next/image") ||
    p.startsWith("/app-icon-") ||
    p === "/manifest.webmanifest"
  ) {
    return IMAGES;
  }
  return null;
}

/** Ключ страницы без query: разделы микросайта (?s=menu) — та же страница, переключаются на клиенте. */
function pageKey(url) {
  return url.origin + url.pathname;
}

async function trim(cacheName) {
  const limit = LIMITS[cacheName];
  if (!limit) return;
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i += 1) await cache.delete(keys[i]);
}

async function put(cacheName, key, response) {
  if (!response || !response.ok || response.type !== "basic") return;
  const cache = await caches.open(cacheName);
  await cache.put(key, response);
  trim(cacheName).catch(() => undefined);
}

async function cachedPage(url) {
  const cache = await caches.open(PAGES);
  return (await cache.match(pageKey(url))) || (await cache.match(url.origin + "/"));
}

async function networkFirstPage(request) {
  const url = new URL(request.url);
  const network = fetch(request).then((res) => {
    put(PAGES, pageKey(url), res.clone()).catch(() => undefined);
    return res;
  });
  network.catch(() => undefined);
  const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), NAV_TIMEOUT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== "timeout") return first;
    // Сеть медленная (подвал, метро) — показываем сохранённое, если есть, свежая версия ляжет в кэш в фоне.
    const cached = await cachedPage(url);
    return cached || (await network);
  } catch {
    const cached = await cachedPage(url);
    return (
      cached ||
      new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })
    );
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  put(cacheName, request, res.clone()).catch(() => undefined);
  return res;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      put(cacheName, request, res.clone()).catch(() => undefined);
      return res;
    })
    .catch(() => undefined);
  if (hit) return hit;
  const res = await network;
  return res || new Response("", { status: 504 });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (url.pathname.startsWith("/api/")) return;
    event.respondWith(networkFirstPage(request));
    return;
  }
  // Запросы RSC (клиентская навигация Next) не кэшируем: микросайт живёт на одной странице.
  if (request.headers.get("RSC") === "1") return;

  const bucket = bucketFor(url);
  if (bucket === ASSETS) event.respondWith(cacheFirst(request, ASSETS));
  else if (bucket === IMAGES) event.respondWith(staleWhileRevalidate(request, IMAGES));
});

/**
 * Страница при первом заходе загрузилась до того, как заработал service worker, — её файлы он не видел.
 * Клиент присылает список (`performance` + адрес страницы), докачиваем недостающее в кэш.
 */
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "warm" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      for (const raw of data.urls.slice(0, 200)) {
        try {
          const url = new URL(raw, self.location.origin);
          if (url.origin !== self.location.origin) continue;
          if (raw === data.page) {
            const cache = await caches.open(PAGES);
            if (!(await cache.match(pageKey(url)))) {
              const res = await fetch(url.href, { credentials: "same-origin" });
              await put(PAGES, pageKey(url), res);
            }
            continue;
          }
          const bucket = bucketFor(url);
          if (!bucket) continue;
          const cache = await caches.open(bucket);
          if (await cache.match(url.href)) continue;
          const res = await fetch(url.href, { credentials: "same-origin" });
          await put(bucket, url.href, res);
        } catch {
          /* без сети — докачаем в следующий раз */
        }
      }
    })()
  );
});
