"""E2E: приложение на телефоне (PWA) для короткого адреса `{slug}.qrstars.ru` — PRO / «Сеть»."""

import uuid

import requests

from conftest import reset_user_to_free, set_user_plan
from test_business_card_master import guest_headers, new_user_session, quick_start_card

BROWSER_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
)


def _host(slug):
    return {"Host": f"{slug}.qrstars.ru", "User-Agent": BROWSER_UA}


def _card_project_with_slug(base_url, admin_session, prefix, plan="PRO", enable=True):
    session, email = new_user_session(base_url, prefix)
    created = quick_start_card(session, base_url).json()
    est_id = created["establishment"]["id"]
    if plan:
        set_user_plan(admin_session, base_url, plan, email=email)
    slug = f"app-{uuid.uuid4().hex[:8]}"
    r = session.put(f"{base_url}/api/establishments/{est_id}/page", json={"shortSlug": slug})
    assert r.status_code == 200, r.text
    if enable:
        r = session.put(f"{base_url}/api/establishments/{est_id}/page", json={"siteAppEnabled": True})
        assert r.status_code == 200, r.text
        assert r.json()["establishment"]["siteAppEnabled"] is True
    return session, email, est_id, slug


def _event(base_url, slug, event, headers=None, ua=BROWSER_UA):
    h = {"User-Agent": ua, "Content-Type": "application/json", **(headers or guest_headers())}
    return requests.post(f"{base_url}/api/site-app-event", json={"slug": slug, "event": event}, headers=h)


def test_pro_short_address_is_installable(base_url, admin_session):
    _, email, _, slug = _card_project_with_slug(base_url, admin_session, "siteapp-pro")
    try:
        page = requests.get(f"{base_url}/", headers=_host(slug))
        assert page.status_code == 200
        assert 'rel="manifest" href="/manifest.webmanifest"' in page.text
        assert 'rel="apple-touch-icon"' in page.text

        manifest = requests.get(f"{base_url}/manifest.webmanifest", headers=_host(slug))
        assert manifest.status_code == 200, manifest.text
        assert "manifest+json" in manifest.headers["content-type"]
        data = manifest.json()
        assert data["display"] == "standalone"
        assert data["start_url"] == "/"
        assert data["name"] == "Сергей Петров"
        assert len(data["short_name"]) <= 12
        assert any(i["sizes"] == "512x512" for i in data["icons"])

        for size in (180, 192, 512):
            icon = requests.get(f"{base_url}/app-icon-{size}.png", headers=_host(slug))
            assert icon.status_code == 200, (size, icon.text[:200])
            assert icon.headers["content-type"] == "image/png"
            assert icon.content[:4] == b"\x89PNG"
        assert requests.get(f"{base_url}/app-icon-64.png", headers=_host(slug)).status_code == 404

        sw = requests.get(f"{base_url}/sw.js", headers=_host(slug))
        assert sw.status_code == 200
        assert "javascript" in sw.headers["content-type"]
        assert "networkFirstPage" in sw.text
    finally:
        reset_user_to_free(admin_session, base_url, email=email)


def test_free_short_address_not_installable(base_url, admin_session):
    _, email, _, slug = _card_project_with_slug(base_url, admin_session, "siteapp-free", plan="PRO")
    # Адрес задан на PRO, потом тариф закончился.
    reset_user_to_free(admin_session, base_url, email=email)
    page = requests.get(f"{base_url}/", headers=_host(slug))
    assert 'rel="manifest"' not in page.text
    assert requests.get(f"{base_url}/manifest.webmanifest", headers=_host(slug)).status_code == 404
    assert requests.get(f"{base_url}/app-icon-192.png", headers=_host(slug)).status_code == 404


def test_app_host_has_no_manifest(base_url, admin_session):
    """На app.qrstars.ru (/a/{slug}) приложения нет: там же кабинет, origin общий."""
    _, email, _, slug = _card_project_with_slug(base_url, admin_session, "siteapp-apphost")
    try:
        page = requests.get(f"{base_url}/a/{slug}", headers={"User-Agent": BROWSER_UA})
        assert page.status_code == 200
        assert 'rel="manifest"' not in page.text
        assert requests.get(f"{base_url}/manifest.webmanifest").status_code == 404
    finally:
        reset_user_to_free(admin_session, base_url, email=email)


def test_demo_host_is_installable(base_url):
    host = {"Host": "demo.qrstars.ru", "User-Agent": BROWSER_UA}
    page = requests.get(f"{base_url}/", headers=host)
    assert page.status_code == 200
    assert 'rel="manifest" href="/manifest.webmanifest"' in page.text
    data = requests.get(f"{base_url}/manifest.webmanifest", headers=host).json()
    assert data["name"] == "Кофейня «Бобр»"
    icon = requests.get(f"{base_url}/app-icon-192.png", headers=host)
    assert icon.status_code == 200 and icon.content[:4] == b"\x89PNG"
    # На app-хосте демо без манифеста.
    assert 'rel="manifest"' not in requests.get(f"{base_url}/q/demo-landing").text


def test_app_events_in_stats(base_url, admin_session):
    session, email, est_id, slug = _card_project_with_slug(base_url, admin_session, "siteapp-stats")
    try:
        ip = guest_headers()
        assert _event(base_url, slug, "prompt_shown", headers=ip).status_code == 204
        assert _event(base_url, slug, "installed", headers=ip).status_code == 204
        assert _event(base_url, slug, "launch", headers=ip).status_code == 204
        assert _event(base_url, slug, "launch").status_code == 204
        # Мусор, роботы, чужие адреса — 204 без записи.
        assert _event(base_url, slug, "hack").status_code == 204
        assert _event(base_url, slug, "launch", ua="Mozilla/5.0 (compatible; YandexBot/3.0)").status_code == 204
        assert _event(base_url, "no-such-" + uuid.uuid4().hex[:6], "launch").status_code == 204
        bad = requests.post(
            f"{base_url}/api/site-app-event",
            data="not json",
            headers={"User-Agent": BROWSER_UA, "Content-Type": "application/json", **guest_headers()},
        )
        assert bad.status_code == 204
        # Лимит: 5 одинаковых событий в час с IP на адрес.
        for _ in range(7):
            _event(base_url, slug, "installed", headers=ip)

        r = session.get(f"{base_url}/api/analytics", params={"establishmentId": est_id, "period": "7d"})
        assert r.status_code == 200, r.text
        app = r.json()["siteVisits"]["app"]
        assert app == {"promptShown": 1, "installs": 5, "launches": 2}, app
        # Заходы по прямой ссылке события приложения не увеличивают.
        assert r.json()["siteVisits"]["total"] == 0
    finally:
        reset_user_to_free(admin_session, base_url, email=email)


def test_site_app_off_by_default_and_toggle(base_url, admin_session):
    """Галочка «Приложение на телефоне»: по умолчанию выключена, без неё манифеста и значков нет."""
    session, email, est_id, slug = _card_project_with_slug(base_url, admin_session, "siteapp-toggle", enable=False)
    url = f"{base_url}/api/establishments/{est_id}/page"
    try:
        assert session.get(url).json()["establishment"]["siteAppEnabled"] is False
        page = requests.get(f"{base_url}/", headers=_host(slug))
        assert page.status_code == 200
        assert 'rel="manifest"' not in page.text
        assert requests.get(f"{base_url}/manifest.webmanifest", headers=_host(slug)).status_code == 404
        assert requests.get(f"{base_url}/app-icon-192.png", headers=_host(slug)).status_code == 404

        assert session.put(url, json={"siteAppEnabled": "yes"}).status_code == 400

        assert session.put(url, json={"siteAppEnabled": True}).status_code == 200
        assert requests.get(f"{base_url}/manifest.webmanifest", headers=_host(slug)).status_code == 200
        assert 'rel="manifest"' in requests.get(f"{base_url}/", headers=_host(slug)).text

        assert session.put(url, json={"siteAppEnabled": False}).status_code == 200
        assert requests.get(f"{base_url}/manifest.webmanifest", headers=_host(slug)).status_code == 404
        assert 'rel="manifest"' not in requests.get(f"{base_url}/", headers=_host(slug)).text
    finally:
        reset_user_to_free(admin_session, base_url, email=email)


def test_free_cannot_enable_site_app(base_url, admin_session):
    session, email = new_user_session(base_url, "siteapp-free-toggle")
    est_id = quick_start_card(session, base_url).json()["establishment"]["id"]
    url = f"{base_url}/api/establishments/{est_id}/page"
    r = session.put(url, json={"siteAppEnabled": True})
    assert r.status_code == 403, r.text
    assert r.json().get("upgradeRequired") == "PRO"
    # Выключить можно на любом тарифе.
    assert session.put(url, json={"siteAppEnabled": False}).status_code == 200
