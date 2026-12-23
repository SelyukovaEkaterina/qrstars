"""E2E: после входа человек попадает туда, куда шёл (кнопка «Подключить PRO» из письма → тарифы)."""

import uuid
from urllib.parse import parse_qs, quote, urlparse

import pytest
import requests

from test_yandex_auth import finish_yandex_login, start_yandex_login, yandex_code


def test_dashboard_without_session_keeps_target(base_url):
    r = requests.get(f"{base_url}/dashboard/subscription", allow_redirects=False)
    assert r.status_code == 307
    location = urlparse(r.headers["Location"])
    assert location.path == "/login"
    assert parse_qs(location.query)["next"] == ["/dashboard/subscription"]
    # Адрес не должен уводить на внутренний хост контейнера.
    assert location.netloc in ("", urlparse(base_url).netloc)


def test_dashboard_root_goes_to_plain_login(base_url):
    r = requests.get(f"{base_url}/dashboard", allow_redirects=False)
    assert r.status_code == 307
    assert r.headers["Location"].endswith("/login")


def test_session_is_not_redirected_to_login(owner_session, base_url):
    r = owner_session.get(f"{base_url}/dashboard/subscription", allow_redirects=False)
    assert r.status_code == 200


@pytest.mark.parametrize(
    "cookie, expected",
    [
        ("/dashboard/subscription", "/dashboard/subscription"),
        ("//evil.example/dashboard", "/dashboard"),
        ("https://evil.example", "/dashboard"),
        ("/dashboard/../admin", "/dashboard"),
    ],
)
def test_yandex_login_returns_to_target(base_url, cookie, expected):
    suffix = uuid.uuid4().hex[:10]
    session = requests.Session()
    state = start_yandex_login(session, base_url)
    session.cookies.set("qrstars_login_next", quote(cookie, safe=""))
    r = finish_yandex_login(
        session, base_url, yandex_code(suffix, f"next-{suffix}@test.example.com"), state
    )
    assert r.status_code == 307
    location = urlparse(r.headers["Location"])
    assert location.path == expected
    assert "evil" not in location.netloc
    # Одноразово: следующий вход идёт в кабинет как обычно.
    cleared = [
        c for c in r.raw.headers.getlist("Set-Cookie") if c.startswith("qrstars_login_next=;")
    ]
    assert len(cleared) == 1 and "Max-Age=0" in cleared[0]
