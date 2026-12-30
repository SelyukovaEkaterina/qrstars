"""Страницы из блоков (CustomPage type=BLOCKS): очистка блоков, голосование на форме-хранилище, QR на страницу на FREE."""
import json
import uuid

import requests as req_lib

from conftest import login


def _new_user(base_url, prefix="blocks"):
    email = f"{prefix}-{uuid.uuid4().hex[:8]}@test.example.com"
    password = "secure123"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "name": "Blocks User", "consentPd": True},
    )
    assert reg.status_code == 200, reg.text
    session = req_lib.Session()
    login(session, base_url, email, password)
    r = session.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "redirect", "name": "Блоки", "redirectUrl": "https://example.com"},
    )
    assert r.status_code == 200, r.text
    return session, r.json()["establishment"]["id"]


def _create_page(session, base_url, est_id, blocks, label="Программа"):
    r = session.post(
        f"{base_url}/api/custom-pages",
        json={
            "establishmentId": est_id,
            "type": "BLOCKS",
            "menuItemLabel": label,
            "title": label,
            "content": json.dumps({"v": 1, "blocks": blocks}),
        },
    )
    assert r.status_code == 201, r.text
    page = r.json()["customPage"]
    return page, json.loads(page["content"])["blocks"]


POLL = {"type": "poll", "question": "Какую тему разобрать?", "options": ["Отзывы", "Соцсети", "Цены"], "showResults": True}


def test_blocks_are_sanitized(base_url):
    session, est_id = _new_user(base_url, "blocks-clean")
    page, blocks = _create_page(
        session,
        base_url,
        est_id,
        [
            {"type": "evil", "text": "x"},
            {"type": "buttons", "items": [{"label": "Взлом", "url": "javascript:alert(1)"}, {"label": "Чат", "url": "t.me/chat"}]},
            {"type": "schedule", "days": [{"items": [{"start": "9.30", "title": "Кофе"}, {"start": "10:00"}]}]},
        ],
    )
    assert page["type"] == "BLOCKS"
    assert [b["type"] for b in blocks] == ["buttons", "schedule"]
    assert blocks[0]["items"] == [{"label": "Чат", "url": "https://t.me/chat"}]
    assert blocks[1]["days"][0]["items"] == [{"start": "09:30", "end": "", "title": "Кофе", "speaker": "", "note": ""}]


def test_poll_votes_results_and_privacy(base_url):
    session, est_id = _new_user(base_url, "blocks-poll")
    page, blocks = _create_page(session, base_url, est_id, [POLL], label="Голосование")
    form_id = blocks[0]["formId"]
    assert form_id

    # Повторное сохранение не плодит формы.
    again = session.put(
        f"{base_url}/api/custom-pages",
        json={"id": page["id"], "content": json.dumps({"v": 1, "blocks": blocks})},
    )
    assert again.status_code == 200, again.text
    assert json.loads(again.json()["customPage"]["content"])["blocks"][0]["formId"] == form_id

    # Форма-хранилище не видна в списке форм.
    forms = session.get(f"{base_url}/api/forms", params={"establishmentId": est_id}).json()["forms"]
    assert form_id not in [f["id"] for f in forms]

    results = req_lib.get(f"{base_url}/api/page-polls/{form_id}").json()
    assert [o["label"] for o in results["options"]] == POLL["options"]
    assert results["total"] == 0


def test_vote_counts_and_stays_out_of_inbox(base_url):
    session, est_id = _new_user(base_url, "blocks-vote")
    page, blocks = _create_page(session, base_url, est_id, [POLL], label="Голосование")
    form_id = blocks[0]["formId"]

    qr = session.post(
        f"{base_url}/api/qrcodes",
        json={"establishmentId": est_id, "mode": "CUSTOM_SECTION", "customSectionId": page["id"], "label": "Голосование"},
    )
    assert qr.status_code == 200, qr.text
    code = qr.json()["qrcode"]["code"]
    scan = req_lib.get(f"{base_url}/q/{code}")
    assert scan.status_code == 200
    assert "Какую тему разобрать?" in scan.text
    field_id = req_lib.get(f"{base_url}/api/page-polls/{form_id}").json()["fieldId"]

    for choice in ["Отзывы", "Отзывы", "Цены"]:
        v = req_lib.post(f"{base_url}/api/forms/{form_id}/submit", json={"values": {field_id: choice}})
        assert v.status_code == 200, v.text
    bad = req_lib.post(f"{base_url}/api/forms/{form_id}/submit", json={"values": {field_id: "Чужой вариант"}})
    assert bad.status_code == 400

    res = req_lib.get(f"{base_url}/api/page-polls/{form_id}").json()
    votes = {o["label"]: o["votes"] for o in res["options"]}
    assert votes == {"Отзывы": 2, "Соцсети": 0, "Цены": 1}
    assert res["total"] == 3

    inbox = session.get(f"{base_url}/api/establishments/{est_id}/form-submissions").json()
    assert inbox.get("total", len(inbox.get("submissions", []))) == 0
    assert inbox.get("unreadCount", 0) == 0

    # Итоги можно скрыть от гостей — владелец их видит всё равно.
    hidden = dict(json.loads(json.dumps(blocks[0])), showResults=False)
    r = session.put(f"{base_url}/api/custom-pages", json={"id": page["id"], "content": json.dumps({"v": 1, "blocks": [hidden]})})
    assert r.status_code == 200, r.text
    assert req_lib.get(f"{base_url}/api/page-polls/{form_id}").status_code == 404
    assert session.get(f"{base_url}/api/page-polls/{form_id}").status_code == 200


def test_foreign_form_is_dropped(base_url):
    s1, est1 = _new_user(base_url, "blocks-a")
    s2, est2 = _new_user(base_url, "blocks-b")
    other = s2.post(f"{base_url}/api/forms", json={"establishmentId": est2, "presetId": "feedback", "enabled": True})
    assert other.status_code == 200, other.text
    foreign_id = other.json()["form"]["id"]
    _, blocks = _create_page(s1, base_url, est1, [{"type": "form", "formId": foreign_id}])
    assert blocks[0]["formId"] == ""
    # Чужое голосование тоже не привязать: сервер заводит свою форму.
    _, poll_blocks = _create_page(s2, base_url, est2, [POLL])
    _, stolen = _create_page(s1, base_url, est1, [dict(POLL, formId=poll_blocks[0]["formId"])])
    assert stolen[0]["formId"] and stolen[0]["formId"] != poll_blocks[0]["formId"]


def test_page_poll_results_unknown(base_url):
    assert req_lib.get(f"{base_url}/api/page-polls/nope").status_code == 404


def test_photos_and_days_without_items(base_url):
    session, est_id = _new_user(base_url, "blocks-photos")
    page, blocks = _create_page(
        session,
        base_url,
        est_id,
        [
            {"type": "photos", "items": [{"url": "/storage/files/u/a.jpg", "caption": "Афиша клуба"}, {"url": "javascript:alert(1)"}]},
            {"type": "schedule", "title": "Встречи", "days": [{"label": "Клуб в 16:00", "date": "2027-01-03", "items": []}]},
        ],
    )
    assert blocks[0]["items"] == [{"url": "/storage/files/u/a.jpg", "caption": "Афиша клуба"}]
    qr = session.post(
        f"{base_url}/api/qrcodes",
        json={"establishmentId": est_id, "mode": "CUSTOM_SECTION", "customSectionId": page["id"], "label": "Клуб"},
    )
    assert qr.status_code in (200, 201), qr.text
    html = req_lib.get(f"{base_url}/q/{qr.json()['qrcode']['code']}").text
    assert "3 января, воскресенье" in html
    assert 'src="/storage/files/u/a.jpg"' in html
