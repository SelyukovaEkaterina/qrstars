"""Fake door «Заказать готовые наклейки» (H-016): события опроса и отчёт /api/admin/stickers."""

import uuid

import requests as req_lib

from conftest import login


def _register(base_url):
    email = f"stk-{uuid.uuid4().hex[:8]}@test.example.com"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": "secure123", "name": "Sticker User", "consentPd": True},
    )
    assert reg.status_code == 200, reg.text
    return login(req_lib.Session(), base_url, email, "secure123")


BASE = {"place": "qr_card", "item": "sticker", "design": "custom", "qty": 10}


def test_sticker_funnel_events_accepted(base_url):
    session = _register(base_url)
    for payload in (
        {"event": "dash.print_sheet_opened", "props": {"mode": "REVIEW"}},
        {"event": "dash.stickers_opened", "props": {"place": "qr_card", "mode": "REVIEW"}},
        {"event": "dash.stickers_ordered", "props": BASE},
    ):
        r = session.post(f"{base_url}/api/events", json=payload)
        assert r.status_code == 200, r.text


def test_sticker_survey_is_normalized(base_url):
    session = _register(base_url)
    r = session.post(
        f"{base_url}/api/events",
        json={
            "event": "dash.stickers_survey",
            "props": {
                **BASE,
                "price": "1 200 ₽",
                "tooExpensive": "",
                "delivery": "ozon_pvz",
                "reasons": "no_printer,evil",
                "city": "Казань",
                "notify": True,
                "junk": "x" * 50,
            },
        },
    )
    assert r.status_code == 200, r.text

    events = session.get(f"{base_url}/api/events").json()["events"]
    survey = next(e for e in events if e["event"] == "dash.stickers_survey")
    props = survey["props"]
    assert props["price"] == 1200
    assert props["tooExpensive"] is None
    assert props["reasons"] == "no_printer"
    assert props["notify"] is True
    assert "junk" not in props


def test_sticker_survey_rejects_bad_answers(base_url):
    session = _register(base_url)
    bad = [
        {**BASE, "price": ""},
        {**BASE, "price": "не знаю"},
        {**BASE, "price": "500", "qty": 7},
        {**BASE, "price": "500", "item": "mug"},
        {**BASE, "price": "500", "place": "landing"},
    ]
    for props in bad:
        r = session.post(f"{base_url}/api/events", json={"event": "dash.stickers_survey", "props": props})
        assert r.status_code == 400, props


def test_admin_sticker_report(admin_session, base_url):
    r = admin_session.get(f"{base_url}/api/admin/stickers", params={"days": 7})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["days"] == 7
    assert [s["key"] for s in data["funnel"]] == ["print", "opened", "ordered", "answered"]
    for key in ("prices", "responses", "delivery", "reasons"):
        assert isinstance(data[key], list)

    r = admin_session.get(f"{base_url}/api/admin/stickers", params={"days": 9999})
    assert r.json()["days"] == 180


def test_admin_sticker_report_forbidden_for_owner(base_url):
    session = _register(base_url)
    assert session.get(f"{base_url}/api/admin/stickers").status_code == 403
    assert req_lib.get(f"{base_url}/api/admin/stickers").status_code == 401
