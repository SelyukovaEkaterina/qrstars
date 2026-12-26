import time

import requests
import pytest

from conftest import login, set_user_plan


def test_get_establishments_authenticated(owner_session, base_url):
    r = owner_session.get(f"{base_url}/api/establishments")
    assert r.status_code == 200
    data = r.json()
    assert "establishments" in data
    assert len(data["establishments"]) > 0

    est = data["establishments"][0]
    assert "id" in est
    assert "name" in est
    assert "yandexMapsUrl" in est
    assert "qrcodesCount" in est
    assert "reviewsCount" in est
    assert "totalScans" in est


def test_create_establishment(owner_session, admin_session, base_url):
    set_user_plan(admin_session, base_url, "NETWORK")
    r = owner_session.post(
        f"{base_url}/api/establishments",
        json={
            "name": "E2E New Establishment",
            "yandexMapsUrl": "https://yandex.ru/maps/org/e2e-new",
            "address": "Test Address 123",
            "phone": "+79998887766",
        },
    )
    assert r.status_code == 200
    data = r.json()
    assert data["establishment"]["name"] == "E2E New Establishment"
    assert data["establishment"]["yandexMapsUrl"] == "https://yandex.ru/maps/org/e2e-new"


def test_create_establishment_without_yandex_maps(owner_session, admin_session, base_url):
    set_user_plan(admin_session, base_url, "NETWORK")
    r = owner_session.post(
        f"{base_url}/api/establishments",
        json={"name": "Only Name"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["establishment"]["name"] == "Only Name"
    assert data["establishment"]["yandexMapsUrl"] is None


def test_create_establishment_missing_name(owner_session, base_url):
    r = owner_session.post(
        f"{base_url}/api/establishments",
        json={"yandexMapsUrl": "https://yandex.ru/maps/org/test"},
    )
    assert r.status_code == 400


def test_delete_establishment(owner_session, admin_session, base_url):
    set_user_plan(admin_session, base_url, "NETWORK")
    create_r = owner_session.post(
        f"{base_url}/api/establishments",
        json={
            "name": "E2E To Delete",
            "yandexMapsUrl": "https://yandex.ru/maps/org/to-delete",
        },
    )
    assert create_r.status_code == 200
    est_id = create_r.json()["establishment"]["id"]

    del_r = owner_session.delete(
        f"{base_url}/api/establishments",
        params={"id": est_id},
    )
    assert del_r.status_code == 200
    assert del_r.json()["success"] is True

    get_r = owner_session.get(f"{base_url}/api/establishments")
    ids = [e["id"] for e in get_r.json()["establishments"]]
    assert est_id not in ids


def test_delete_establishment_not_found(owner_session, base_url):
    r = owner_session.delete(
        f"{base_url}/api/establishments",
        params={"id": "nonexistentid"},
    )
    assert r.status_code == 404


def test_delete_establishment_missing_id(owner_session, base_url):
    r = owner_session.delete(f"{base_url}/api/establishments")
    assert r.status_code == 400


def test_create_first_establishment_auto_links_qr(http, base_url):
    """При создании первой организации непривязанный QR привязывается автоматически."""
    email = f"e2e-onboard-{int(time.time())}@test.local"
    password = "testpass123"

    reg = http.post(
        f"{base_url}/api/auth/register",
        json={
            "email": email,
            "password": password,
            "name": "E2E Onboard",
            "consentPd": True,
        },
    )
    assert reg.status_code == 200, reg.text

    session = login(http, base_url, email, password)

    qr_r = session.post(
        f"{base_url}/api/qrcodes",
        json={"code": f"e2elink{int(time.time()) % 100000}"},
    )
    assert qr_r.status_code == 200, qr_r.text
    qr_id = qr_r.json()["qrcode"]["id"]

    est_r = session.post(
        f"{base_url}/api/establishments",
        json={
            "name": "E2E First Org",
            "yandexMapsUrl": "https://yandex.ru/maps/org/e2e-first",
            "qrCodeId": qr_id,
        },
    )
    assert est_r.status_code == 200, est_r.text
    data = est_r.json()
    assert data["linkedQrId"] == qr_id

    qr_get = session.get(f"{base_url}/api/qrcodes", params={"id": qr_id})
    assert qr_get.status_code == 200
    qr = qr_get.json()["qrcode"]
    assert qr["establishmentId"] == data["establishment"]["id"]
    assert qr["isActive"] is True


def test_network_plan_limited_to_five_establishments(owner_session, admin_session, base_url):
    """«Сеть» — до 5 заведений; дальше 403 с подсказкой написать в поддержку."""
    set_user_plan(admin_session, base_url, "NETWORK")
    initial = len(owner_session.get(f"{base_url}/api/establishments").json()["establishments"])
    created = []
    try:
        blocked = None
        for i in range(6):
            r = owner_session.post(f"{base_url}/api/establishments", json={"name": f"E2E Limit {i}"})
            if r.status_code == 403:
                blocked = r
                break
            assert r.status_code == 200
            created.append(r.json()["establishment"]["id"])
        assert blocked is not None, "лимит заведений на «Сети» не сработал"
        assert initial + len(created) == max(5, initial)
        body = blocked.json()
        assert "техподдержк" in body["error"]
        assert body["upgradeRequired"] == "NETWORK"
    finally:
        for est_id in created:
            owner_session.delete(f"{base_url}/api/establishments", params={"id": est_id})


def test_subscription_plans_network_is_yearly_five_points(owner_session, base_url):
    r = owner_session.get(f"{base_url}/api/subscription")
    assert r.status_code == 200
    network = r.json()["plans"]["NETWORK"]
    assert network["pricing"]["yearlyRub"] == 2900
    assert network["establishmentLimit"] == 5


def test_subscription_returns_top_qr_mode(owner_session, base_url):
    """Режим главного QR нужен странице тарифов, чтобы подобрать выгоды PRO."""
    body = owner_session.get(f"{base_url}/api/subscription").json()
    qrcodes = owner_session.get(f"{base_url}/api/qrcodes").json()["qrcodes"]
    assert "topQrMode" in body
    if qrcodes:
        assert body["topQrMode"] in {q["mode"] for q in qrcodes}


def test_subscription_requires_auth(base_url):
    assert requests.get(f"{base_url}/api/subscription").status_code == 401
