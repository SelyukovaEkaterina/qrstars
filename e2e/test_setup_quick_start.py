import uuid

import requests as req_lib

from conftest import login, set_user_plan, reset_user_to_free, upload_test_file_asset


def unique_email(prefix="qs"):
    return f"{prefix}-{uuid.uuid4().hex[:8]}@test.example.com"


def test_quick_start_saves_industry_and_applies_qr_style(base_url):
    email = unique_email("qs-auto")
    password = "secure123"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    assert reg.status_code == 200
    session = req_lib.Session()
    login(session, base_url, email, password)

    response = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Автосервис Тест",
            "industry": "AUTO",
            "yandexMapsUrl": "https://yandex.ru/maps/org/auto_test/123/",
        },
    )
    assert response.status_code == 200, response.text

    establishments = session.get(f"{base_url}/api/establishments").json()["establishments"]
    assert establishments[0]["industry"] == "AUTO"

    qr_id = response.json()["qrcode"]["id"]
    qr = session.get(f"{base_url}/api/qrcodes", params={"id": qr_id})
    assert qr.status_code == 200, qr.text
    assert qr.json()["qrcode"]["qrStyleTemplateId"] == "qr-preset-auto"


def test_quick_start_reviews_creates_review_mode_qr(base_url):
    email = unique_email()
    password = "secure123"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "name": "Quick Start", "consentPd": True},
    )
    assert reg.status_code == 200

    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "E2E Coffee",
            "yandexMapsUrl": "https://yandex.ru/maps/org/test/123/",
        },
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["establishment"]["name"] == "E2E Coffee"
    assert data["qrcode"]["mode"] == "REVIEW"
    code = data["qrcode"]["code"]

    scan = req_lib.get(f"{base_url}/q/{code}", allow_redirects=False)
    assert scan.status_code == 200

    ests = session.get(f"{base_url}/api/establishments")
    assert ests.status_code == 200
    assert len(ests.json().get("establishments", [])) == 1

    onboarding = session.get(f"{base_url}/api/user/onboarding")
    assert onboarding.status_code == 200
    assert onboarding.json().get("onboardingCompleted") is True


def test_quick_start_reviews_requires_yandex_url(base_url):
    email = unique_email("qs2")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "reviews", "name": "No Maps"},
    )
    assert r.status_code == 400


def test_quick_start_reviews_normalizes_url_without_https(base_url):
    email = unique_email("qs-norm")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Normalize URL Cafe",
            "yandexMapsUrl": "yandex.ru/maps/org/test/123",
        },
    )
    assert r.status_code == 200, r.text
    ests = session.get(f"{base_url}/api/establishments")
    assert ests.status_code == 200
    assert ests.json()["establishments"][0]["yandexMapsUrl"] == "https://yandex.ru/maps/org/test/123"


def test_quick_start_reviews_rejects_search_url(base_url):
    email = unique_email("qs-search")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Search URL Cafe",
            "yandexMapsUrl": "https://yandex.ru/maps/search/кафе",
        },
    )
    assert r.status_code == 400
    assert "карточку" in r.json().get("error", "").lower()


def test_quick_start_reviews_rejects_short_share_url(base_url):
    email = unique_email("qs-short")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Short URL Cafe",
            "yandexMapsUrl": "https://yandex.ru/maps/-/CDwZ6KMr",
        },
    )
    assert r.status_code == 400
    err = r.json().get("error", "").lower()
    assert "коротк" in err or "org" in err


def test_quick_start_reviews_rejects_maps_homepage(base_url):
    email = unique_email("qs-home")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Homepage Cafe",
            "yandexMapsUrl": "https://yandex.ru/maps/",
        },
    )
    assert r.status_code == 400
    assert "карточку" in r.json().get("error", "").lower()


def test_quick_start_landing_requires_pro(base_url, admin_session):
    email = unique_email("qs3")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    blocked = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "landing", "name": "Guest Page Only"},
    )
    assert blocked.status_code == 403
    assert blocked.json().get("upgradeRequired") == "PRO"

    set_user_plan(admin_session, base_url, "PRO", email)
    try:
        r = session.post(
            f"{base_url}/api/setup/quick-start",
            json={"intent": "landing", "name": "Guest Page Only"},
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["intent"] == "landing"
        assert data["qrcode"]["mode"] == "LANDING"

        ests = session.get(f"{base_url}/api/establishments")
        assert ests.status_code == 200
        est_list = ests.json().get("establishments", [])
        assert len(est_list) == 1

        page = session.get(f"{base_url}/api/establishments/{est_list[0]['id']}/page")
        assert page.status_code == 200
        modules = page.json().get("establishment", {}).get("pageModules", {})
        assert modules.get("review") is False
        assert modules.get("menu") is True
    finally:
        reset_user_to_free(admin_session, base_url, email)


def test_quick_start_landing_with_yandex_enables_reviews(base_url, admin_session):
    email = unique_email("qs3b")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    yandex = "https://yandex.ru/maps/org/test/456/"
    set_user_plan(admin_session, base_url, "PRO", email)
    try:
        r = session.post(
            f"{base_url}/api/setup/quick-start",
            json={
                "intent": "landing",
                "name": "Landing With Reviews",
                "yandexMapsUrl": yandex,
            },
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["qrcode"]["mode"] == "LANDING"

        ests = session.get(f"{base_url}/api/establishments")
        est_list = ests.json().get("establishments", [])
        assert est_list[0]["yandexMapsUrl"] == yandex

        page = session.get(f"{base_url}/api/establishments/{est_list[0]['id']}/page")
        assert page.status_code == 200
        modules = page.json().get("establishment", {}).get("pageModules", {})
        assert modules.get("review") is True
    finally:
        reset_user_to_free(admin_session, base_url, email)


def test_quick_start_existing_establishment_reviews_uses_saved_yandex(base_url):
    email = unique_email("qs5b")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)

    yandex = "https://yandex.ru/maps/org/existing-saved/789/"
    first = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Cafe With Yandex",
            "yandexMapsUrl": yandex,
        },
    )
    assert first.status_code == 200, first.text
    est_id = first.json()["establishment"]["id"]

    second = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "establishmentId": est_id,
        },
    )
    assert second.status_code == 200, second.text
    data = second.json()
    assert data["establishment"]["id"] == est_id
    assert data["qrcode"]["mode"] == "REVIEW"
    assert data["qrcode"]["code"] != first.json()["qrcode"]["code"]

    ests = session.get(f"{base_url}/api/establishments")
    assert ests.status_code == 200
    est_list = ests.json().get("establishments", [])
    assert len(est_list) == 1
    assert est_list[0]["yandexMapsUrl"] == yandex


def test_quick_start_existing_establishment_adds_review_qr(base_url):
    email = unique_email("qs5")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)

    first = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Existing Org Cafe",
            "yandexMapsUrl": "https://yandex.ru/maps/org/existing/111/",
        },
    )
    assert first.status_code == 200, first.text
    est_id = first.json()["establishment"]["id"]

    second = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "establishmentId": est_id,
            "yandexMapsUrl": "https://yandex.ru/maps/org/existing/789/",
        },
    )
    assert second.status_code == 200, second.text
    data = second.json()
    assert data["establishment"]["id"] == est_id
    assert data["qrcode"]["mode"] == "REVIEW"

    ests = session.get(f"{base_url}/api/establishments")
    assert ests.status_code == 200
    assert len(ests.json().get("establishments", [])) == 1


def test_quick_start_saves_legal_requisites(base_url):
    email = unique_email("qs-legal")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    legal_name = "ИП Тестов Тест Тестович"
    inn = "123456789012"
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Legal Requisites Cafe",
            "yandexMapsUrl": "https://yandex.ru/maps/org/legal/123/",
            "legalName": legal_name,
            "inn": inn,
        },
    )
    assert r.status_code == 200, r.text
    est_id = r.json()["establishment"]["id"]

    settings = session.get(f"{base_url}/api/settings", params={"id": est_id})
    assert settings.status_code == 200
    est = settings.json()["establishment"]
    assert est["legalName"] == legal_name
    assert est["inn"] == inn


def test_quick_start_menu_creates_menu_mode_qr_with_items(base_url):
    email = unique_email("qs-menu")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "menu", "name": "Menu Cafe"},
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["intent"] == "menu"
    assert data["qrcode"]["mode"] == "MENU"
    code = data["qrcode"]["code"]

    scan = req_lib.get(f"{base_url}/q/{code}", allow_redirects=False)
    assert scan.status_code == 200

    ests = session.get(f"{base_url}/api/establishments")
    assert ests.status_code == 200
    est_list = ests.json().get("establishments", [])
    assert len(est_list) == 1
    est_id = est_list[0]["id"]

    page = session.get(f"{base_url}/api/establishments/{est_id}/page")
    assert page.status_code == 200
    menu = page.json().get("establishment", {}).get("menu")
    assert menu is not None
    assert len(menu.get("items", [])) >= 3

    onboarding = session.get(f"{base_url}/api/user/onboarding")
    assert onboarding.status_code == 200
    assert onboarding.json().get("onboardingCompleted") is True


def test_quick_start_redirect_creates_project(base_url):
    email = unique_email("qs4")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "name": "Redirect Only", "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)

    # Без ссылки редирект не создаётся (название с 2026-11-24 необязательно — берётся из адреса).
    missing_url = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "name": "Промо-кампания"},
    )
    assert missing_url.status_code == 400, missing_url.text

    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "redirect",
            "name": "Промо-кампания",
            "redirectUrl": "https://example.com/promo",
            "qrLabel": "Промо-баннер",
        },
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["intent"] == "redirect"
    assert data["qrcode"]["mode"] == "REDIRECT"
    assert data["qrcode"]["label"] == "Промо-баннер"
    assert data["establishment"]["name"] == "Промо-кампания"

    ests = session.get(f"{base_url}/api/establishments")
    assert ests.status_code == 200
    assert len(ests.json().get("establishments", [])) == 1

    qrs = session.get(f"{base_url}/api/qrcodes")
    assert qrs.status_code == 200
    created = next(q for q in qrs.json().get("qrcodes", []) if q["id"] == data["qrcode"]["id"])
    assert created["establishmentId"] == data["establishment"]["id"]
    assert created["redirectUrl"] == "https://example.com/promo"

    status = session.get(f"{base_url}/api/setup/status")
    assert status.status_code == 200
    assert status.json().get("needsSetup") is False

    onboarding = session.get(f"{base_url}/api/user/onboarding")
    assert onboarding.status_code == 200
    assert onboarding.json().get("onboardingCompleted") is True


def test_quick_start_redirect_rejects_invalid_protocol(base_url):
    email = unique_email("qs5")
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "name": "Bad URL", "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)

    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "redirect",
            "redirectUrl": "htttps://example.com/promo",
        },
    )
    assert r.status_code == 400, r.text
    assert "ссылка" in r.json().get("error", "").lower()


def _new_session(base_url, prefix):
    email = unique_email(prefix)
    password = "secure123"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    assert reg.status_code == 200, reg.text
    session = req_lib.Session()
    login(session, base_url, email, password)
    return session


def test_quick_start_reviews_with_2gis_only_routes_free_guests_to_2gis(base_url):
    session = _new_session(base_url, "qs-2gis")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "2GIS Coffee",
            "twoGisUrl": "https://2gis.ru/moscow/firm/70000001012345678/37.6,55.7?m=1",
        },
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["qrcode"]["mode"] == "REVIEW"

    est = session.get(f"{base_url}/api/establishments").json()["establishments"][0]
    assert est["twoGisUrl"] == "https://2gis.ru/moscow/firm/70000001012345678"
    assert not est.get("yandexMapsUrl")

    scan = req_lib.get(f"{base_url}/api/scan/{data['qrcode']['code']}")
    assert scan.status_code == 200, scan.text
    routing = scan.json()["reviewRouting"]
    assert routing["5"]["action"] == "TWO_GIS"
    assert routing["4"]["action"] == "TWO_GIS"
    assert routing["2"]["action"] == "COMPLAINT"

    page = req_lib.get(f"{base_url}/q/{data['qrcode']['code']}")
    assert page.status_code == 200


def test_quick_start_reviews_yandex_still_wins_on_free(base_url):
    session = _new_session(base_url, "qs-both")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Both Maps",
            "yandexMapsUrl": "https://yandex.ru/maps/org/test/123/",
            "twoGisUrl": "https://2gis.ru/moscow/firm/123",
        },
    )
    assert r.status_code == 200, r.text
    scan = req_lib.get(f"{base_url}/api/scan/{r.json()['qrcode']['code']}")
    assert scan.json()["reviewRouting"]["5"]["action"] == "YANDEX"


def test_quick_start_reviews_warns_on_non_card_2gis_url(base_url):
    session = _new_session(base_url, "qs-2gis-bad")
    cases = [
        ("https://2gis.ru/moscow/search/кафе", "two_gis_not_card"),
        ("https://2gis.ru/", "two_gis_not_card"),
        ("https://example.com/firm/1", "other_site"),
    ]
    for bad, reason in cases:
        r = session.post(
            f"{base_url}/api/setup/quick-start",
            json={"intent": "reviews", "name": "Bad 2GIS", "twoGisUrl": bad},
        )
        assert r.status_code == 400, (bad, r.text)
        assert r.json()["twoGisWarning"] == reason, (bad, r.text)
    assert session.get(f"{base_url}/api/establishments").json()["establishments"] == []


def test_quick_start_reviews_saves_confirmed_non_card_url(base_url):
    session = _new_session(base_url, "qs-2gis-confirmed")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Google Maps",
            "twoGisUrl": "https://www.google.com/maps/place/Romashka",
            "twoGisUrlConfirmed": True,
        },
    )
    assert r.status_code == 200, r.text
    est = session.get(f"{base_url}/api/establishments").json()["establishments"][0]
    assert est["twoGisUrl"] == "https://www.google.com/maps/place/Romashka"
    scan = req_lib.get(f"{base_url}/api/scan/{r.json()['qrcode']['code']}")
    assert scan.json()["reviewRouting"]["5"]["action"] == "TWO_GIS"


def test_quick_start_accepts_2gis_geo_share_link(base_url):
    session = _new_session(base_url, "qs-2gis-geo")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Geo share",
            "twoGisUrl": "https://2gis.ru/kirov/geo/70000001119100767?inv_by=a1235024&inv_ts=1795290007",
        },
    )
    assert r.status_code == 200, r.text
    est = session.get(f"{base_url}/api/establishments").json()["establishments"][0]
    assert est["twoGisUrl"] == "https://2gis.ru/kirov/firm/70000001119100767"


def test_quick_start_rejects_unsafe_2gis_url_even_confirmed(base_url):
    session = _new_session(base_url, "qs-2gis-js")
    for bad in ["javascript:alert(1)", "Кафе Ромашка"]:
        r = session.post(
            f"{base_url}/api/setup/quick-start",
            json={"intent": "reviews", "name": "JS", "twoGisUrl": bad, "twoGisUrlConfirmed": True},
        )
        assert r.status_code == 400, (bad, r.text)
        assert "twoGisWarning" not in r.json()
    assert session.get(f"{base_url}/api/establishments").json()["establishments"] == []


def test_quick_start_existing_establishment_reviews_uses_saved_2gis(base_url):
    session = _new_session(base_url, "qs-2gis-existing")
    first = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "reviews", "name": "Saved 2GIS", "twoGisUrl": "https://2gis.ru/spb/firm/555"},
    )
    assert first.status_code == 200, first.text
    est_id = first.json()["establishment"]["id"]

    second = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "reviews", "establishmentId": est_id},
    )
    assert second.status_code == 200, second.text
    assert second.json()["qrcode"]["mode"] == "REVIEW"


def test_quick_start_menu_reuses_existing_project_menu(base_url):
    """Повторный мастер «QR-меню» не подменяет меню проекта демо-блюдами."""
    email = unique_email("qs-menu-reuse")
    password = "secure123"
    assert req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    ).status_code == 200
    session = req_lib.Session()
    login(session, base_url, email, password)

    first = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "menu", "name": "Кафе Повтор"},
    )
    assert first.status_code == 200, first.text
    # Новый проект — меню стартовое (поле есть только в ветке существующего проекта).
    assert not first.json().get("menuReused")
    est_id = first.json()["establishment"]["id"]

    page = session.get(f"{base_url}/api/establishments/{est_id}/page").json()["establishment"]
    menu = page["menu"]
    own_items = [{"name": "Борщ владельца", "price": "350"}]
    upd = session.put(
        f"{base_url}/api/menus",
        json={"id": menu["id"], "title": menu.get("title") or "Меню", "items": own_items},
    )
    assert upd.status_code == 200, upd.text

    second = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "menu", "establishmentId": est_id},
    )
    assert second.status_code == 200, second.text
    assert second.json()["menuReused"] is True

    page2 = session.get(f"{base_url}/api/establishments/{est_id}/page").json()["establishment"]
    assert page2["menu"]["id"] == menu["id"]
    assert [i["name"] for i in page2["menu"]["items"]] == ["Борщ владельца"]

    qr = session.get(f"{base_url}/api/qrcodes", params={"id": second.json()["qrcode"]["id"]}).json()["qrcode"]
    assert qr["menuId"] == menu["id"]


def test_quick_start_redirect_accepts_bare_domain(base_url):
    """Как в карточке QR: ссылку без схемы дополняем до https://."""
    email = unique_email("qsbare")
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": "secure123", "name": "Bare Domain", "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, "secure123")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "name": "Сайт", "redirectUrl": "example.com/promo"},
    )
    assert r.status_code == 200, r.text
    qr = session.get(f"{base_url}/api/qrcodes", params={"id": r.json()["qrcode"]["id"]}).json()["qrcode"]
    assert qr["redirectUrl"] == "https://example.com/promo"


def test_quick_start_2gis_link_is_taken_from_shared_text(base_url):
    """«Поделиться» в приложении 2GIS копирует название и адрес вместе со ссылкой."""
    session = _new_session(base_url, "qs-2gis-text")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "reviews",
            "name": "Shared 2GIS",
            "twoGisUrl": "Кафе Ромашка, Ленина 1\nhttps://go.2gis.com/abc12",
        },
    )
    assert r.status_code == 200, r.text
    est = session.get(f"{base_url}/api/establishments").json()["establishments"][0]
    assert est["twoGisUrl"] == "https://go.2gis.com/abc12"


def test_quick_start_2gis_explains_non_link_input(base_url):
    session = _new_session(base_url, "qs-2gis-name")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "reviews", "name": "Name only", "twoGisUrl": "Кафе Ромашка"},
    )
    assert r.status_code == 400, r.text
    assert "не ссылка" in r.json()["error"]


def test_quick_start_redirect_takes_link_from_text(base_url):
    session = _new_session(base_url, "qs-redir-text")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "name": "Текст", "redirectUrl": "Наш сайт: https://example.com/promo"},
    )
    assert r.status_code == 200, r.text
    qr = session.get(f"{base_url}/api/qrcodes", params={"id": r.json()["qrcode"]["id"]}).json()["qrcode"]
    assert qr["redirectUrl"] == "https://example.com/promo"


def test_quick_start_redirect_without_name_takes_it_from_link(base_url):
    """«Просто QR на ссылку»: название не спрашиваем — проект называется по адресу."""
    session = _new_session(base_url, "qs-redir-noname")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "redirectUrl": "https://www.t.me/qrstars_channel"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["establishment"]["name"] == "t.me/qrstars_channel"
    qr = session.get(f"{base_url}/api/qrcodes", params={"id": r.json()["qrcode"]["id"]}).json()["qrcode"]
    assert qr["redirectUrl"] == "https://www.t.me/qrstars_channel"

    other = _new_session(base_url, "qs-redir-noname2")
    r2 = other.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "name": "  ", "redirectUrl": "example.com/promo"},
    )
    assert r2.status_code == 200, r2.text
    assert r2.json()["establishment"]["name"] == "example.com"


def test_quick_start_without_name_still_required_for_other_intents(base_url):
    session = _new_session(base_url, "qs-menu-noname")
    r = session.post(f"{base_url}/api/setup/quick-start", json={"intent": "menu"})
    assert r.status_code == 400, r.text
    assert "название проекта" in r.json()["error"]
    # Редирект без названия и без нормальной ссылки — ошибка про ссылку, проект не создаётся.
    r2 = session.post(f"{base_url}/api/setup/quick-start", json={"intent": "redirect", "redirectUrl": "Ромашка"})
    assert r2.status_code == 400, r2.text
    assert "ссылка" in r2.json()["error"].lower()
    assert session.get(f"{base_url}/api/establishments").json()["establishments"] == []


def test_quick_start_redirect_rejects_plain_words(base_url):
    session = _new_session(base_url, "qs-redir-words")
    for bad in ["Ромашка", "мой сайт", "+79991234567"]:
        r = session.post(
            f"{base_url}/api/setup/quick-start",
            json={"intent": "redirect", "name": "Слова", "redirectUrl": bad},
        )
        assert r.status_code == 400, (bad, r.text)
        assert "ссылка" in r.json()["error"].lower()
    assert session.get(f"{base_url}/api/establishments").json()["establishments"] == []


def test_quick_start_at_project_limit_adds_qr_to_the_only_project(base_url):
    """Мастер из кэша браузера шлёт форму без establishmentId — QR идёт в существующий проект."""
    session = _new_session(base_url, "qs-limit-redir")
    first = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "name": "Первый", "redirectUrl": "https://example.com/one"},
    )
    assert first.status_code == 200, first.text
    second = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "name": "Второй", "redirectUrl": "https://example.com/two"},
    )
    assert second.status_code == 200, second.text
    data = second.json()
    assert data["attachedToExisting"] is True
    assert data["establishment"]["id"] == first.json()["establishment"]["id"]

    ests = session.get(f"{base_url}/api/establishments").json()["establishments"]
    assert len(ests) == 1 and ests[0]["name"] == "Первый"
    qr = session.get(f"{base_url}/api/qrcodes", params={"id": data["qrcode"]["id"]}).json()["qrcode"]
    assert qr["redirectUrl"] == "https://example.com/two"


def test_quick_start_second_card_on_free_points_to_card_editor(base_url):
    session = _new_session(base_url, "qs-limit-card")
    card = {"intent": "card", "name": "Иван Петров", "phone": "+79991234567", "profession": "Электрик"}
    first = session.post(f"{base_url}/api/setup/quick-start", json=card)
    assert first.status_code == 200, first.text
    second = session.post(f"{base_url}/api/setup/quick-start", json={**card, "name": "Пётр Иванов"})
    assert second.status_code == 403, second.text
    body = second.json()
    assert body["cardEditorProjectId"] == first.json()["establishment"]["id"]
    assert body["upgradeRequired"] == "NETWORK"
    assert "изменить" in body["error"]
    assert len(session.get(f"{base_url}/api/establishments").json()["establishments"]) == 1


def test_quick_start_file_creates_file_qr_named_after_file(base_url):
    """В поле ссылки вставляли путь к файлу на компьютере — теперь файл загружается, QR ведёт на него."""
    session = _new_session(base_url, "qs-file")
    asset = upload_test_file_asset(
        session, base_url, file_name="памятка для родителей.pdf", content=b"%PDF-1.4 test", mime_type="application/pdf"
    )
    r = session.post(f"{base_url}/api/setup/quick-start", json={"intent": "file", "fileAssetId": asset["id"]})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["qrcode"]["mode"] == "FILE"
    assert data["establishment"]["name"] == "памятка для родителей"
    qr = session.get(f"{base_url}/api/qrcodes", params={"id": data["qrcode"]["id"]}).json()["qrcode"]
    assert qr["fileAssetId"] == asset["id"]
    scan = session.get(f"{base_url}/q/{data['qrcode']['code']}")
    assert scan.status_code == 200
    assert "памятка для родителей" in scan.text


def test_quick_start_file_requires_own_file(base_url):
    owner = _new_session(base_url, "qs-file-owner")
    asset = upload_test_file_asset(owner, base_url, file_name="secret.pdf", content=b"%PDF-1.4", mime_type="application/pdf")
    stranger = _new_session(base_url, "qs-file-stranger")
    r = stranger.post(f"{base_url}/api/setup/quick-start", json={"intent": "file", "fileAssetId": asset["id"]})
    assert r.status_code == 400, r.text
    r2 = stranger.post(f"{base_url}/api/setup/quick-start", json={"intent": "file"})
    assert r2.status_code == 400, r2.text
    assert stranger.get(f"{base_url}/api/establishments").json()["establishments"] == []


def test_quick_start_wifi_creates_wifi_qr(base_url):
    session = _new_session(base_url, "qs-wifi")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "wifi", "wifiSsid": "Romashka_Guest", "wifiPassword": "coffee2026"},
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["qrcode"]["mode"] == "WIFI"
    assert data["establishment"]["name"] == "Wi‑Fi Romashka_Guest"
    qr = session.get(f"{base_url}/api/qrcodes", params={"id": data["qrcode"]["id"]}).json()["qrcode"]
    assert qr["wifiConfig"]["ssid"] == "Romashka_Guest"
    assert qr["wifiConfig"]["password"] == "coffee2026"
    assert qr["wifiConfig"]["encryption"] == "WPA"
    scan = session.get(f"{base_url}/q/{data['qrcode']['code']}")
    assert scan.status_code == 200
    assert "Romashka_Guest" in scan.text

    # Открытая сеть — без пароля.
    other = _new_session(base_url, "qs-wifi-open")
    r2 = other.post(f"{base_url}/api/setup/quick-start", json={"intent": "wifi", "wifiSsid": "Free"})
    assert r2.status_code == 200, r2.text
    qr2 = other.get(f"{base_url}/api/qrcodes", params={"id": r2.json()["qrcode"]["id"]}).json()["qrcode"]
    assert qr2["wifiConfig"]["encryption"] == "nopass"


def test_quick_start_wifi_validates_input(base_url):
    session = _new_session(base_url, "qs-wifi-bad")
    r = session.post(f"{base_url}/api/setup/quick-start", json={"intent": "wifi", "wifiPassword": "coffee2026"})
    assert r.status_code == 400, r.text
    assert "сети" in r.json()["error"]
    r2 = session.post(f"{base_url}/api/setup/quick-start", json={"intent": "wifi", "wifiSsid": "Net", "wifiPassword": "123"})
    assert r2.status_code == 400, r2.text
    assert "8 символов" in r2.json()["error"]
    assert session.get(f"{base_url}/api/establishments").json()["establishments"] == []


def test_quick_start_card_without_phone_needs_messenger(base_url):
    """Мастера без публичного номера: визитка с Telegram/MAX вместо телефона."""
    session = _new_session(base_url, "qs-card-nophone")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "card", "name": "Анна Смирнова", "profession": "Маникюр"},
    )
    assert r.status_code == 400, r.text
    assert "Telegram" in r.json()["error"]
    r_short = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "card", "name": "Анна Смирнова", "phone": "12345", "telegram": "@anna"},
    )
    assert r_short.status_code == 400, r_short.text
    assert "10 цифр" in r_short.json()["error"]

    r2 = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "card", "name": "Анна Смирнова", "profession": "Маникюр", "telegram": "@anna_nails"},
    )
    assert r2.status_code == 200, r2.text
    assert r2.json()["qrcode"]["mode"] == "BUSINESS_CARD"
    scan = session.get(f"{base_url}/q/{r2.json()['qrcode']['code']}")
    assert scan.status_code == 200
    assert "anna_nails" in scan.text


def _user_with_redirect_project(base_url, prefix):
    email = unique_email(prefix)
    password = "secure123"
    req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    session = req_lib.Session()
    login(session, base_url, email, password)
    first = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "redirectUrl": "https://example.com/first"},
    )
    assert first.status_code == 200, first.text
    return session, first.json()["establishment"]["id"]


def test_new_qr_wizard_preselects_own_project(base_url):
    """«Новый QR» из проекта ведёт в мастер `?project=`: проект выбран, сверху — «Просто QR»."""
    session, est_id = _user_with_redirect_project(base_url, "qs-wiz")
    page = session.get(f"{base_url}/dashboard/start", params={"project": est_id})
    assert page.status_code == 200
    assert "Какой QR-код нужен для" in page.text
    assert "Просто QR-код" in page.text
    assert "Расширенная настройка" in page.text
    assert "Для какого проекта создаём QR-код?" not in page.text

    # Чужой проект не подставляется — обычный шаг выбора проекта.
    other, _ = _user_with_redirect_project(base_url, "qs-wiz-other")
    foreign = other.get(f"{base_url}/dashboard/start", params={"project": est_id})
    assert foreign.status_code == 200
    assert "Для какого проекта создаём QR-код?" in foreign.text
    assert "Какой QR-код нужен для" not in foreign.text


def test_quick_start_redirect_into_existing_project(base_url):
    """Второй QR на ссылку из мастера ложится в тот же проект и остаётся REDIRECT."""
    session, est_id = _user_with_redirect_project(base_url, "qs-wiz2")
    second = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "redirect",
            "establishmentId": est_id,
            "redirectUrl": "https://example.com/second",
        },
    )
    assert second.status_code == 200, second.text
    data = second.json()
    assert data["establishment"]["id"] == est_id
    assert data["qrcode"]["mode"] == "REDIRECT"
    ests = session.get(f"{base_url}/api/establishments").json()["establishments"]
    assert len(ests) == 1


def test_quick_start_uses_style_chosen_before_registration(base_url):
    """Стиль с предпросмотра на /register доезжает до QR; неизвестный id не ломает создание."""
    for preset, expected in (("art-heart", "qr-preset-art-heart"), ("../nope", "qr-preset-classic")):
        email = unique_email("qs-draft")
        password = "secure123"
        reg = req_lib.post(
            f"{base_url}/api/auth/register",
            json={"email": email, "password": password, "consentPd": True},
        )
        assert reg.status_code == 200
        session = req_lib.Session()
        login(session, base_url, email, password)
        r = session.post(
            f"{base_url}/api/setup/quick-start",
            json={"intent": "redirect", "redirectUrl": "example.com/promo", "qrStylePresetId": preset},
        )
        assert r.status_code == 200, r.text
        assert r.json()["qrcode"]["qrStyleTemplateId"] == expected


def test_register_shows_qr_step_before_form(base_url):
    """Ссылка и отзывы — сначала QR; меню, визитка, тариф и приглашение — сразу форма."""
    for query in ("", "?intent=redirect", "?intent=reviews", "?utm_campaign=reviews_landing"):
        html = req_lib.get(f"{base_url}/register{query}").text
        assert 'id="register-quick-url"' in html, query
        assert 'id="password"' not in html, query
        assert "Зарегистрироваться без ссылки" in html, query
        # Остальные сценарии видны и ведут в форму с сохранением меток.
        for intent in ("menu", "card", "form", "landing", "event", "file"):
            assert f"intent={intent}" in html, (query, intent)
    for query in ("?intent=menu", "?intent=card", "?intent=file", "?plan=pro", "?establishmentInvite=x", "?taplink=x"):
        html = req_lib.get(f"{base_url}/register{query}").text
        assert 'id="register-quick-url"' not in html, query
        assert 'id="password"' in html, query
