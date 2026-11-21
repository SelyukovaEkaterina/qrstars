"""Переезд с Taplink: POST /api/import/taplink (проверки ссылки и доступа) и импорт в мастере визитки.

Сеть до taplink.cc в тестовом окружении не гарантирована, поэтому загрузку страницы
не проверяем — разбор блоков покрыт юнит-тестом `src/lib/taplink-import.test.ts`.
"""

import json
import uuid

import requests as req_lib

from conftest import login


def new_user_session(base_url):
    email = f"taplink-{uuid.uuid4().hex[:8]}@test.example.com"
    password = "secure123"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    assert reg.status_code == 200, reg.text
    session = req_lib.Session()
    login(session, base_url, email, password)
    return session


def test_import_requires_login(base_url):
    r = req_lib.post(f"{base_url}/api/import/taplink", json={"url": "https://taplink.cc/demo"})
    assert r.status_code == 401


def test_import_rejects_non_taplink_urls(base_url):
    session = new_user_session(base_url)
    for url in ["", "https://example.com/page", "http://127.0.0.1:3000/api", "https://taplink.cc/profile/", "javascript:alert(1)"]:
        r = session.post(f"{base_url}/api/import/taplink", json={"url": url})
        assert r.status_code == 400, (url, r.text)
        assert r.json()["error"]


def test_import_custom_domain_hint(base_url):
    session = new_user_session(base_url)
    r = session.post(f"{base_url}/api/import/taplink", json={"url": "salon-rose.ru"})
    assert r.status_code == 400
    assert "taplink.cc" in r.json()["error"]


def test_quick_start_card_with_imported_fields(base_url):
    session = new_user_session(base_url)
    imported = {
        "about": "Работаем с 2015 года.\nСтерильные инструменты.",
        "email": "salon@example.com",
        "address": "ул. Виноградная, 18",
        "workHours": "Ежедневно с 10:00 до 22:00",
        "services": [{"name": "Маникюр", "price": "1 500 ₽"}, {"name": "", "price": "пусто"}],
        "socialLinks": [
            {"type": "custom", "url": "https://dikidi.net/123", "label": "Онлайн-запись"},
            {"type": "vk", "url": "https://vk.com/salon_rose"},
        ],
        "gallery": [
            {"url": "/storage/imports/u/1.jpg", "caption": "Омбре"},
            {"url": "javascript:alert(1)"},
        ],
    }
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "card",
            "name": "Салон «Роза»",
            "profession": "Маникюр и брови",
            "phone": "+7 999 111-22-33",
            "serviceArea": "Сочи",
            "importedCard": json.dumps(imported, ensure_ascii=False),
        },
    )
    assert r.status_code == 200, r.text
    # Переехавшим с Taplink — персональная цена PRO на год, она же на странице тарифов.
    offer = r.json()["taplinkOffer"]
    assert offer["amountRub"] == 900
    assert offer["listAmountRub"] == 990
    sub = session.get(f"{base_url}/api/subscription").json()
    assert sub["introOffer"]["amountRub"] == offer["amountRub"]

    card = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]
    assert card["fullName"] == "Салон «Роза»"
    assert card["title"] == "Маникюр и брови"
    assert card["serviceArea"] == "Сочи"
    assert card["about"].startswith("Работаем с 2015 года.")
    assert card["email"] == "salon@example.com"
    assert card["address"] == "ул. Виноградная, 18"
    assert card["workHours"] == "Ежедневно с 10:00 до 22:00"
    assert card["services"] == [{"name": "Маникюр", "price": "1 500 ₽"}]
    assert [link["url"] for link in card["socialLinks"]] == ["https://dikidi.net/123", "https://vk.com/salon_rose"]
    assert card["gallery"] == [{"url": "/storage/imports/u/1.jpg", "caption": "Омбре"}]


def test_quick_start_ignores_broken_imported_card(base_url):
    session = new_user_session(base_url)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={
            "intent": "card",
            "name": "Мастер Сергей",
            "phone": "+7 999 111-22-44",
            "importedCard": "{не json",
        },
    )
    assert r.status_code == 200, r.text
    assert "taplinkOffer" not in r.json()
    card = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]
    assert card["fullName"] == "Мастер Сергей"
    assert not card.get("about")


def test_register_with_taplink_redirects_logged_in_user_to_card_wizard(base_url):
    session = new_user_session(base_url)
    r = session.get(f"{base_url}/register?taplink=salon_rose", allow_redirects=False)
    assert r.status_code in (302, 303, 307, 308)
    assert "/dashboard/start?intent=card&taplink=salon_rose" in r.headers["location"]
