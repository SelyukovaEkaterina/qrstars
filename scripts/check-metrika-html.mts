/**
 * Проверка счётчика Метрики по отданному HTML, без браузера.
 * Достаёт инлайн-скрипт `yandex-metrika` из ответа страницы, выполняет его в node:vm
 * и проверяет, что `ym(<id>, 'init', …)` вызывается и Вебвизор выставлен как надо.
 *
 *   npx tsx scripts/check-metrika-html.mts                      # прод: /register и /dashboard/start
 *   npx tsx scripts/check-metrika-html.mts http://localhost:3000/register
 *
 * Поломка 2026-11-11 (регулярка в шаблонной строке) этой проверкой ловится: скрипт падает
 * с ReferenceError до init. Запросов к mc.yandex.ru нет — статистику не засоряет.
 */
import vm from "node:vm";

const COUNTER_ID = Number(process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID ?? "109307713");
const START = "(function(m,e,t,r,i,k,a)";
const END = "trackLinks:true});";

const urls = process.argv.slice(2);
if (urls.length === 0) {
  urls.push("https://app.qrstars.ru/register", "https://app.qrstars.ru/dashboard/start");
}

/** Скрипт сидит в RSC-данных страницы строкой внутри строки: снимаем экранирование, пока оно есть. */
function extractScript(html: string): string | null {
  const from = html.indexOf(START);
  if (from < 0) return null;
  const to = html.indexOf(END, from);
  if (to < 0) return null;
  let s = html.slice(from, to + END.length);
  for (let i = 0; i < 4 && /\\[n"\\u]/.test(s); i++) {
    s = JSON.parse(`"${s}"`) as string;
  }
  return s;
}

function run(script: string, pageUrl: string): unknown[][] {
  const { hostname, pathname } = new URL(pageUrl);
  const fakeScript = { parentNode: { insertBefore: () => {} } };
  const sandbox: Record<string, unknown> = {
    document: { scripts: [], createElement: () => ({}), getElementsByTagName: () => [fakeScript] },
    location: { hostname, pathname },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  const ym = sandbox.ym as { a?: ArrayLike<unknown>[] } | undefined;
  return (ym?.a ?? []).map((a) => Array.from(a));
}

let failed = 0;
for (const url of urls) {
  // Страницы кабинета без сессии редиректят на /login — там тот же layout, проверяем, что пришло.
  const res = await fetch(url, { redirect: "follow", headers: { "user-agent": "qrstars-metrika-check" } });
  const finalUrl = res.url || url;
  const html = await res.text();
  const script = extractScript(html);
  if (!script) {
    console.error(`FAIL ${url}: скрипт Метрики не найден в HTML (HTTP ${res.status})`);
    failed++;
    continue;
  }
  try {
    const calls = run(script, finalUrl);
    const init = calls.find((c) => c[0] === COUNTER_ID && c[1] === "init");
    if (!init) throw new Error("ym init не вызван");
    const opts = init[2] as { webvisor?: boolean };
    const host = new URL(finalUrl).hostname;
    const guest = (host !== "app.qrstars.ru" && host !== "localhost") ||
      ["q", "scan", "a", "activate"].includes(new URL(finalUrl).pathname.split("/")[1]);
    if (opts.webvisor !== !guest) throw new Error(`webvisor=${opts.webvisor}, ожидался ${!guest}`);
    console.log(`OK   ${url} → ${finalUrl} (init, webvisor=${opts.webvisor})`);
  } catch (err) {
    console.error(`FAIL ${url} → ${finalUrl}: ${err instanceof Error ? `${err.name}: ${err.message}` : err}`);
    failed++;
  }
}
process.exit(failed ? 1 : 0);
