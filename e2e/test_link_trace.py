"""Сканер QR на лендинге: POST /api/public/link-trace (цепочка редиректов ссылки).

Внешняя сеть в тестовом окружении не гарантирована: сама цепочка покрыта юнит-тестом
`src/lib/redirect-trace.test.ts`, здесь — проверки ввода, SSRF, CORS и наши QR-коды.
"""

import pytest
import requests

LANDING = "https://qrstars.ru"


def trace(base_url, url, origin=LANDING):
    return requests.post(
        f"{base_url}/api/public/link-trace", json={"url": url}, headers={"Origin": origin}, timeout=30
    )


def test_rejects_bad_input(base_url):
    for url in ["", "просто текст", "javascript:alert(1)", "ftp://example.com/", "https://user:pass@example.com/", None]:
        r = trace(base_url, url)
        assert r.status_code == 400, (url, r.text)
        assert r.json()["error"]


@pytest.mark.parametrize(
    "url",
    ["http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://169.254.169.254/latest/meta-data/", "http://db-test/"],
)
def test_internal_addresses_are_not_opened(base_url, url):
    r = trace(base_url, url)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["error"] in ("blocked", "dns")
    assert body["hops"][0]["status"] is None
    assert body["title"] is None


def test_own_dynamic_qr_is_resolved_without_scan_request(base_url):
    r = trace(base_url, "https://app.qrstars.ru/q/demo-redirect")
    assert r.status_code == 200, r.text
    hops = r.json()["hops"]
    assert hops[0]["via"] == "qrstars"
    assert hops[1]["url"] == "https://yandex.ru/maps/"

    menu = trace(base_url, "https://app.qrstars.ru/q/demo-menu").json()
    assert len(menu["hops"]) == 1
    assert menu["error"] is None


def test_cors_only_for_landing(base_url):
    preflight = requests.options(f"{base_url}/api/public/link-trace", headers={"Origin": LANDING})
    assert preflight.status_code == 204
    assert preflight.headers["Access-Control-Allow-Origin"] == LANDING
    foreign = trace(base_url, "http://127.0.0.1/", origin="https://evil.example")
    assert foreign.headers["Access-Control-Allow-Origin"] == LANDING
