import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HopError, htmlTitle, isPublicIpv4, metaRefreshTarget, parseTraceUrl, traceRedirects, type HopResponse } from "./redirect-trace";

const site = (map: Record<string, HopResponse>) => async (url: URL) => {
  const res = map[url.href];
  if (!res) throw new HopError("dns");
  return res;
};

describe("redirect-trace: защита от SSRF", () => {
  it("пропускает только публичные IPv4", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.17.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::ffff:127.0.0.1", "x"]) {
      assert.equal(isPublicIpv4(ip), false, ip);
    }
    assert.equal(isPublicIpv4("77.88.55.88"), true);
    assert.equal(isPublicIpv4("172.32.0.1"), true);
  });

  it("не берёт чужие схемы, порты и логин в адресе", () => {
    for (const u of ["ftp://a.ru", "javascript:alert(1)", "http://a.ru:8080/", "https://user:pass@a.ru/", "file:///etc/passwd", "a.ru", "", null, 5]) {
      assert.equal(parseTraceUrl(u), null, String(u));
    }
    assert.equal(parseTraceUrl("https://a.ru:443/x")?.href, "https://a.ru/x");
  });

  it("не ходит на внутренние адреса — ни сразу, ни через необычную запись IP", async () => {
    for (const u of ["http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://169.254.169.254/latest", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://localhost/"]) {
      const res = await traceRedirects(new URL(u));
      assert.equal(res.error, "blocked", u);
      assert.equal(res.hops[0].status, null);
    }
  });

  it("останавливается, если редирект ведёт на нестандартный порт", async () => {
    const res = await traceRedirects(new URL("https://a.ru/"), {
      fetchHop: site({ "https://a.ru/": { status: 302, location: "http://b.ru:6379/" } }),
    });
    assert.equal(res.error, "blocked");
    assert.equal(res.hops.length, 2);
  });
});

describe("redirect-trace: цепочка", () => {
  it("собирает HTTP и meta refresh, относительные адреса и заголовок", async () => {
    const res = await traceRedirects(new URL("https://clck.ru/abc#part"), {
      fetchHop: site({
        "https://clck.ru/abc#part": { status: 301, location: "https://a.ru/go" },
        "https://a.ru/go#part": { status: 200, html: '<META HTTP-EQUIV="Refresh" content="0; URL=\'/final?a=1&amp;b=2\'">' },
        "https://a.ru/final?a=1&b=2#part": { status: 200, html: "<title>\n Кафе &laquo;Ромашка&raquo; </title>" },
      }),
    });
    assert.deepEqual(res.hops.map((h) => [h.status, h.via]), [[301, "http"], [200, "meta"], [200, undefined]]);
    assert.equal(res.finalUrl, "https://a.ru/final?a=1&b=2#part");
    assert.equal(res.title, "Кафе «Ромашка»");
    assert.equal(res.error, null);
  });

  it("ловит цикл, слишком длинную цепочку, ошибку сайта и ссылку приложения", async () => {
    const loop = await traceRedirects(new URL("https://a.ru/"), {
      fetchHop: site({ "https://a.ru/": { status: 302, location: "https://b.ru/" }, "https://b.ru/": { status: 302, location: "https://a.ru/" } }),
    });
    assert.equal(loop.error, "loop");
    let n = 0;
    const long = await traceRedirects(new URL("https://a.ru/"), { fetchHop: async () => ({ status: 302, location: `/${++n}` }) });
    assert.equal(long.error, "too_many");
    const dead = await traceRedirects(new URL("https://a.ru/"), { fetchHop: site({ "https://a.ru/": { status: 302, location: "https://gone.ru/" } }) });
    assert.equal(dead.error, "dns");
    assert.equal(dead.finalUrl, "https://gone.ru/");
    const app = await traceRedirects(new URL("https://a.ru/"), { fetchHop: site({ "https://a.ru/": { status: 302, location: "tg://resolve?domain=x" } }) });
    assert.equal(app.appLink, "tg://resolve?domain=x");
  });

  it("свой QR берёт из resolveOwn и не запрашивает", async () => {
    const resolveOwn = async (u: URL) => (u.hostname === "app.qrstars.ru" ? (u.pathname === "/q/menu" ? null : "https://a.ru/") : undefined);
    const res = await traceRedirects(new URL("https://app.qrstars.ru/q/x"), { resolveOwn, fetchHop: site({ "https://a.ru/": { status: 200 } }) });
    assert.deepEqual(res.hops.map((h) => h.via), ["qrstars", undefined]);
    const menu = await traceRedirects(new URL("https://app.qrstars.ru/q/menu"), { resolveOwn, fetchHop: site({}) });
    assert.equal(menu.error, null);
    assert.equal(menu.hops.length, 1);
    const down = await traceRedirects(new URL("https://app.qrstars.ru/q/x"), { resolveOwn: async () => { throw new Error("db"); } });
    assert.equal(down.error, "unreachable");
  });

  it("не считает редиректом автообновление страницы", async () => {
    assert.equal(metaRefreshTarget('<meta http-equiv="refresh" content="300; url=/x">'), null);
    assert.equal(metaRefreshTarget('<meta http-equiv="refresh" content="5">'), null);
    assert.equal(htmlTitle("<p>нет</p>"), null);
  });
});
