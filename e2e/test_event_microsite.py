"""Мастер «Мероприятие» (intent=event): микросайт с регистрацией и разделами из ввода, PRO-гейт, демо."""
import json
import uuid

import requests as req_lib

from conftest import login, set_user_plan


def _new_user(base_url, prefix="event"):
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@test.example.com"
    password = "secure123"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "name": "Event User", "consentPd": True},
    )
    assert reg.status_code == 200, reg.text
    session = req_lib.Session()
    login(session, base_url, email, password)
    return session, email


def _pro_user(base_url, admin_session, prefix="event-pro"):
    session, email = _new_user(base_url, prefix)
    set_user_plan(admin_session, base_url, "PRO", email=email)
    return session


EVENT = {
    "intent": "event",
    "name": "Конференция «Кофе и гости»",
    "eventTemplate": "conference",
    "eventDate": "15 марта, 10:00",
    "eventPlace": "Лофт «Кислород», Казань, ул. Баумана, 1",
    "eventAbout": "Для владельцев кофеен.",
    "eventProgram": "10:00 — Регистрация\n11:00 — Доклад <b>про отзывы</b>",
    "eventPeople": "Анна Смирнова — маркетолог",
}


def test_free_user_gets_paywall(base_url):
    session, _ = _new_user(base_url, "event-free")
    r = session.post(f"{base_url}/api/setup/quick-start", json=EVENT)
    assert r.status_code == 403, r.text
    assert r.json().get("upgradeRequired") == "PRO"


def test_pro_creates_event_microsite(base_url, admin_session):
    session = _pro_user(base_url, admin_session)
    r = session.post(f"{base_url}/api/setup/quick-start", json=EVENT)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["intent"] == "event"
    assert data["qrcode"]["mode"] == "LANDING"
    assert data["qrcode"]["label"] == "Мероприятие"
    est_id = data["establishment"]["id"]

    page = session.get(f"{base_url}/api/establishments/{est_id}/page")
    assert page.status_code == 200, page.text
    est = page.json()["establishment"]
    assert est["landingSubtitle"] == "15 марта, 10:00 · Лофт «Кислород»"
    assert est["address"] == EVENT["eventPlace"]
    assert est["siteTemplate"] == "classic"
    assert all(v is False for v in est["pageModules"].values())

    labels = [p["menuItemLabel"] for p in est["customPages"]]
    assert sorted(labels) == sorted(["О мероприятии", "Программа", "Спикеры"])
    program = next(p for p in est["customPages"] if p["menuItemLabel"] == "Программа")
    # Программа — страница из блоков: расписание по пунктам, HTML из ввода не исполняется.
    assert program["type"] == "BLOCKS"
    doc = json.loads(program["content"])
    items = doc["blocks"][0]["days"][0]["items"]
    assert [i["start"] for i in items] == ["10:00", "11:00"]
    assert items[1]["title"] == "Доклад <b>про отзывы</b>"
    people = next(p for p in est["customPages"] if p["menuItemLabel"] == "Спикеры")
    assert json.loads(people["content"])["blocks"][0]["items"][0]["name"] == "Анна Смирнова"

    # Регистрация — первым блоком (кнопка первого экрана).
    order = est["moduleOrder"]
    assert order[0].startswith("form-")
    assert est["moduleTypes"][order[0]]["type"] == "form"

    scan = req_lib.get(f"{base_url}/q/{data['qrcode']['code']}")
    assert scan.status_code == 200
    assert "15 марта" in scan.text
    assert "Регистрация на мероприятие" in scan.text


def test_empty_sections_are_not_created(base_url, admin_session):
    session = _pro_user(base_url, admin_session, "event-min")
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "event", "name": "Вечеринка", "eventTemplate": "party", "eventDate": "31 декабря"},
    )
    assert r.status_code == 200, r.text
    est_id = r.json()["establishment"]["id"]
    est = session.get(f"{base_url}/api/establishments/{est_id}/page").json()["establishment"]
    assert [p["menuItemLabel"] for p in est["customPages"]] == ["О вечеринке"]
    assert est["siteTemplate"] == "bold"
    assert est["pageAppearance"] == "dark"


def test_event_requires_date_and_name(base_url, admin_session):
    session = _pro_user(base_url, admin_session, "event-bad")
    no_date = session.post(f"{base_url}/api/setup/quick-start", json={"intent": "event", "name": "X"})
    assert no_date.status_code == 400
    assert "дату" in no_date.json()["error"]
    no_name = session.post(f"{base_url}/api/setup/quick-start", json={"intent": "event", "eventDate": "завтра"})
    assert no_name.status_code == 400
    assert "мероприятия" in no_name.json()["error"]
    too_long = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "event", "name": "X", "eventDate": "x" * 81},
    )
    assert too_long.status_code == 400


def test_event_demo_pages(base_url):
    for code, words in {
        "demo-event": ["Программа", "Спикеры", "Регистрация на мероприятие"],
        "demo-party": ["Тайминг", "Артисты", "Регистрация на мероприятие"],
    }.items():
        r = req_lib.get(f"{base_url}/q/{code}")
        assert r.status_code == 200, code
        for w in words:
            assert w in r.text, (code, w)
