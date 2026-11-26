"""QR-визитка мастера: онбординг intent=card, новые поля визитки, форма заявки, OG и реф-код через OAuth."""

import html
import re
import uuid

import requests as req_lib

from conftest import login, reset_user_to_free, set_user_plan, unique_code


def unique_email(prefix="card"):
    return f"{prefix}-{uuid.uuid4().hex[:8]}@test.example.com"


def new_user_session(base_url, prefix="card"):
    email = unique_email(prefix)
    password = "secure123"
    reg = req_lib.post(
        f"{base_url}/api/auth/register",
        json={"email": email, "password": password, "consentPd": True},
    )
    assert reg.status_code == 200, reg.text
    session = req_lib.Session()
    login(session, base_url, email, password)
    return session, email


def quick_start_card(session, base_url, **overrides):
    payload = {
        "intent": "card",
        "name": "Сергей Петров",
        "profession": "Электрик",
        "phone": "8 (999) 123-45-67",
        "whatsapp": "8 (999) 123-45-67",
        "telegram": "@master_sergey",
        "serviceArea": "Казань, выезд по городу",
        "industry": "SERVICES",
    }
    payload.update(overrides)
    return session.post(f"{base_url}/api/setup/quick-start", json=payload)


def guest_headers():
    """Свой IP на тест: у формы заявки лимит 5 сообщений за 10 минут с одного IP."""
    return {"X-Forwarded-For": f"10.77.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}"}


def og_content(page_html, prop):
    match = re.search(rf'<meta property="{prop}" content="([^"]*)"', page_html)
    return html.unescape(match.group(1)) if match else None


# --- Онбординг intent=card ---


def test_quick_start_card_creates_card_and_qr(base_url):
    session, _ = new_user_session(base_url)
    r = quick_start_card(session, base_url)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["intent"] == "card"
    assert data["qrcode"]["mode"] == "BUSINESS_CARD"
    assert data["qrcode"]["label"] == "Визитка"

    ests = session.get(f"{base_url}/api/establishments").json()["establishments"]
    assert len(ests) == 1
    assert ests[0]["name"] == "Сергей Петров"
    assert ests[0]["industry"] == "SERVICES"
    assert ests[0]["hasBusinessCard"] is True

    cards = session.get(f"{base_url}/api/business-cards").json()["businessCards"]
    assert len(cards) == 1
    card = cards[0]
    assert card["fullName"] == "Сергей Петров"
    assert card["title"] == "Электрик"
    assert card["whatsapp"] == "8 (999) 123-45-67"
    assert card["telegram"] == "@master_sergey"
    assert card["serviceArea"] == "Казань, выезд по городу"
    # Форма заявки работает сразу: email регистрации как канал по умолчанию
    assert card["contactEnabled"] is True
    assert card["contactMessenger"]["provider"] == "EMAIL"

    page = req_lib.get(f"{base_url}/q/{data['qrcode']['code']}")
    assert page.status_code == 200
    assert "Сергей Петров" in page.text
    assert "Позвонить" in page.text
    assert "tel:+79991234567" in page.text
    assert "https://wa.me/79991234567" in page.text
    assert "https://t.me/master_sergey" in page.text
    assert "Оставить заявку" in page.text


def test_card_switches_from_email_to_telegram_after_linking(base_url):
    """Мастер создал визитку до привязки Telegram: заявки шли на email.
    После привязки Telegram визитка переключается на него, иначе заявки так и уходят на почту."""
    session, _ = new_user_session(base_url, "card-tg")
    r = quick_start_card(session, base_url)
    assert r.status_code == 200, r.text
    card = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]
    assert card["contactMessenger"]["provider"] == "EMAIL"

    link = session.post(
        f"{base_url}/api/messenger-contacts",
        json={"provider": "TELEGRAM", "externalId": str(uuid.uuid4().int % 10**9), "label": "Мой Telegram"},
    )
    assert link.status_code == 200, link.text

    card = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]
    assert card["contactEnabled"] is True
    assert card["contactMessenger"]["provider"] == "TELEGRAM"


def test_quick_start_card_requires_phone_or_messenger(base_url):
    session, _ = new_user_session(base_url)
    # Без телефона и мессенджеров — ошибка; с Telegram без телефона визитка создаётся
    # (test_setup_quick_start.py::test_quick_start_card_without_phone_needs_messenger).
    r = quick_start_card(session, base_url, phone="", whatsapp="", telegram="")
    assert r.status_code == 400
    assert "телефон" in r.json()["error"].lower()

    r = quick_start_card(session, base_url, phone="123")
    assert r.status_code == 400

    assert session.get(f"{base_url}/api/establishments").json()["establishments"] == []


def test_quick_start_card_requires_name(base_url):
    session, _ = new_user_session(base_url)
    r = quick_start_card(session, base_url, name="  ")
    assert r.status_code == 400
    assert r.json()["error"] == "Укажите имя"


def test_quick_start_card_unauthorized(base_url):
    r = req_lib.post(
        f"{base_url}/api/setup/quick-start",
        json={"intent": "card", "name": "Аноним", "phone": "+79990000000"},
    )
    assert r.status_code == 401


def test_quick_start_card_reuses_existing_project_card(base_url):
    session, _ = new_user_session(base_url)
    first = quick_start_card(session, base_url)
    assert first.status_code == 200, first.text
    est_id = first.json()["establishment"]["id"]

    second = quick_start_card(session, base_url, establishmentId=est_id, name="Другое имя")
    assert second.status_code == 200, second.text
    assert second.json()["qrcode"]["mode"] == "BUSINESS_CARD"

    cards = session.get(f"{base_url}/api/business-cards").json()["businessCards"]
    assert len(cards) == 1
    assert cards[0]["fullName"] == "Сергей Петров"

    page = req_lib.get(f"{base_url}/q/{second.json()['qrcode']['code']}")
    assert "Сергей Петров" in page.text


# --- Поля визитки мастера ---


def test_business_card_master_fields_are_normalized_and_rendered(base_url):
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    card_id = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]["id"]

    services = [{"name": " Замена розетки ", "price": "от 400 ₽"}, {"name": "", "price": "100"}]
    services += [{"name": f"Услуга {i}", "price": ""} for i in range(40)]
    r = session.put(
        f"{base_url}/api/business-cards",
        json={
            "id": card_id,
            "services": services,
            "workHours": "Ежедневно 8:00–21:00",
            "reviewsUrl": "https://www.avito.ru/user/master/profile",
            "maxUrl": "https://max.ru/u/master",
            "about": "",
        },
    )
    assert r.status_code == 200, r.text
    card = r.json()["businessCard"]
    assert card["services"][0] == {"name": "Замена розетки", "price": "от 400 ₽"}
    assert len(card["services"]) == 30
    assert card["workHours"] == "Ежедневно 8:00–21:00"
    assert card["about"] is None
    # Поля, которых нет в запросе, не трогаем
    assert card["title"] == "Электрик"

    page = req_lib.get(f"{base_url}/q/{created['qrcode']['code']}").text
    assert "Услуги и цены" in page
    assert "Замена розетки" in page
    assert "от 400 ₽" in page
    assert "Отзывы обо мне" in page
    assert "https://max.ru/u/master" in page
    assert "Ежедневно 8:00–21:00" in page


def test_business_card_gallery_is_saved_and_rendered(base_url):
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    card_id = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]["id"]

    gallery = [
        {"url": "/storage/works/one.jpg", "caption": "  Щиток под ключ  "},
        {"url": "javascript:alert(1)", "caption": "плохая"},
        {"url": "//evil.example/x.jpg"},
        {"url": "https://example.com/two.png"},
    ] + [{"url": f"/storage/works/{i}.jpg"} for i in range(20)]
    r = session.put(f"{base_url}/api/business-cards", json={"id": card_id, "gallery": gallery})
    assert r.status_code == 200, r.text
    saved = r.json()["businessCard"]["gallery"]
    assert len(saved) == 12
    assert saved[0] == {"url": "/storage/works/one.jpg", "caption": "Щиток под ключ"}
    assert saved[1] == {"url": "https://example.com/two.png"}
    assert all("javascript" not in g["url"] and not g["url"].startswith("//") for g in saved)

    # Без поля gallery в запросе галерея не трогается.
    r = session.put(f"{base_url}/api/business-cards", json={"id": card_id, "workHours": "с 9 до 18"})
    assert len(r.json()["businessCard"]["gallery"]) == 12

    page = req_lib.get(f"{base_url}/q/{created['qrcode']['code']}").text
    assert "Фото работ" in page
    assert "/storage/works/one.jpg" in page
    assert "Щиток под ключ" in page
    assert "evil.example" not in page
    # На FREE клиенты видят первые 3 фото, остальные сохранены до оплаты.
    assert "/storage/works/0.jpg" in page
    assert "/storage/works/1.jpg" not in page

    r = session.put(f"{base_url}/api/business-cards", json={"id": card_id, "gallery": []})
    assert r.json()["businessCard"]["gallery"] == []
    assert "Фото работ" not in req_lib.get(f"{base_url}/q/{created['qrcode']['code']}").text


def test_business_card_gallery_full_on_pro(base_url, admin_session):
    session, email = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    card_id = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]["id"]
    gallery = [{"url": f"/storage/works/{i}.jpg"} for i in range(6)]
    session.put(f"{base_url}/api/business-cards", json={"id": card_id, "gallery": gallery})
    set_user_plan(admin_session, base_url, "PRO", email=email)
    page = req_lib.get(f"{base_url}/q/{created['qrcode']['code']}").text
    assert "/storage/works/5.jpg" in page


def test_business_card_rejects_empty_name_on_update(base_url):
    session, _ = new_user_session(base_url)
    quick_start_card(session, base_url)
    card_id = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]["id"]
    r = session.put(f"{base_url}/api/business-cards", json={"id": card_id, "fullName": " "})
    assert r.status_code == 400


def test_business_card_unsafe_links_are_not_rendered(base_url):
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    card_id = session.get(f"{base_url}/api/business-cards").json()["businessCards"][0]["id"]
    r = session.put(
        f"{base_url}/api/business-cards",
        json={
            "id": card_id,
            "reviewsUrl": "javascript:alert(1)",
            "socialLinks": [{"type": "vk", "url": "javascript:alert(2)"}],
        },
    )
    assert r.status_code == 200
    page = req_lib.get(f"{base_url}/q/{created['qrcode']['code']}").text
    assert "javascript:alert" not in page
    assert "Отзывы обо мне" not in page


# --- Превью ссылки в мессенджерах ---


def test_business_card_og_meta_uses_person(base_url):
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    page = req_lib.get(f"{base_url}/q/{created['qrcode']['code']}").text
    assert og_content(page, "og:title") == "Сергей Петров — Электрик"
    assert "Казань" in (og_content(page, "og:description") or "")


# --- Форма «Оставить заявку» ---


def test_business_card_contact_sends_with_guest_phone(base_url):
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    r = req_lib.post(
        f"{base_url}/api/business-cards/contact",
        headers=guest_headers(),
        json={
            "qrCode": created["qrcode"]["code"],
            "guestName": "Анна",
            "guestPhone": "+7 900 000-00-00",
            "message": "Выбило автомат, нужен мастер сегодня",
        },
    )
    assert r.status_code == 200, r.text
    assert r.json()["success"] is True


def test_business_card_contact_is_saved_to_inbox(base_url):
    """Заявка с визитки сохраняется в «Заявки и вопросы» и не теряется при сбое канала."""
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    est_id = created["establishment"]["id"]
    r = req_lib.post(
        f"{base_url}/api/business-cards/contact",
        headers=guest_headers(),
        json={
            "qrCode": created["qrcode"]["code"],
            "guestName": "Анна",
            "guestPhone": "+7 925 111-22-33",
            "message": "Выбило автомат на кухне",
            "pdConsentGiven": True,
        },
    )
    assert r.status_code == 200, r.text

    inbox = session.get(f"{base_url}/api/establishments/{est_id}/form-submissions")
    assert inbox.status_code == 200, inbox.text
    data = inbox.json()
    assert data["total"] == 1
    assert data["unreadCount"] == 1
    sub = data["submissions"][0]
    assert sub["form"]["title"] == "Заявки с визитки"
    assert sub["qrCode"]["code"] == created["qrcode"]["code"]
    assert sub["pdConsentAt"]
    labels = {f["id"]: f["label"] for f in sub["form"]["fields"]}
    values = {labels[k]: v for k, v in sub["values"].items()}
    assert values == {
        "Имя": "Анна",
        "Телефон": "+7 925 111-22-33",
        "Сообщение": "Выбило автомат на кухне",
    }

    # Системная форма не попадает в список форм редактора микросайта.
    forms = session.get(f"{base_url}/api/forms", params={"establishmentId": est_id}).json()["forms"]
    assert all(f["title"] != "Заявки с визитки" for f in forms)

    # Вторая заявка идёт в ту же форму, а не создаёт новую.
    req_lib.post(
        f"{base_url}/api/business-cards/contact",
        headers=guest_headers(),
        json={"qrCode": created["qrcode"]["code"], "guestName": "Олег", "message": "Нужна розетка"},
    )
    data = session.get(f"{base_url}/api/establishments/{est_id}/form-submissions").json()
    assert data["total"] == 2
    assert len([f for f in data["forms"] if f["title"] == "Заявки с визитки"]) == 1


def test_business_card_leads_hidden_from_other_users(base_url):
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    est_id = created["establishment"]["id"]
    req_lib.post(
        f"{base_url}/api/business-cards/contact",
        headers=guest_headers(),
        json={"qrCode": created["qrcode"]["code"], "guestName": "Анна", "message": "Тест"},
    )
    other, _ = new_user_session(base_url, prefix="card-other")
    r = other.get(f"{base_url}/api/establishments/{est_id}/form-submissions")
    assert r.status_code == 404


def test_quick_start_card_saves_max_link(base_url):
    session, _ = new_user_session(base_url)
    r = quick_start_card(session, base_url, maxUrl="max.ru/sergey_electric")
    assert r.status_code == 200, r.text
    code = r.json()["qrcode"]["code"]
    page = req_lib.get(f"{base_url}/q/{code}")
    assert "https://max.ru/sergey_electric" in page.text


def test_quick_start_card_rejects_bad_max_link(base_url):
    session, _ = new_user_session(base_url)
    r = quick_start_card(session, base_url, maxUrl="javascript:alert(1)")
    assert r.status_code == 400
    assert "MAX" in r.json()["error"]


def test_quick_start_card_picks_qr_style_by_profession(base_url):
    session, _ = new_user_session(base_url)
    r = quick_start_card(session, base_url, profession="Электрик")
    assert r.status_code == 200, r.text
    assert r.json()["qrcode"]["qrStyleTemplateId"] == "qr-preset-master-electric"

    session2, _ = new_user_session(base_url)
    r2 = quick_start_card(session2, base_url, profession="Репетитор", industry="OTHER")
    assert r2.status_code == 200, r2.text
    assert r2.json()["qrcode"]["qrStyleTemplateId"] == "qr-preset-classic"


def test_business_card_contact_uses_project_card_for_qr_without_own_card(base_url):
    """QR переключили в «Визитку» из карточки QR: своей FK нет, визитка берётся с проекта."""
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    est_id = created["establishment"]["id"]

    code = unique_code("bcest")
    qr = session.post(
        f"{base_url}/api/qrcodes",
        json={"code": code, "mode": "BUSINESS_CARD", "establishmentId": est_id},
    )
    assert qr.status_code == 200, qr.text
    assert qr.json()["qrcode"].get("businessCardId") is None

    page = req_lib.get(f"{base_url}/q/{code}")
    assert "Сергей Петров" in page.text

    r = req_lib.post(
        f"{base_url}/api/business-cards/contact",
        headers=guest_headers(),
        json={"qrCode": code, "guestName": "Гость", "message": "Нужна консультация"},
    )
    assert r.status_code == 200, r.text


# --- Редактор визитки в кабинете ---


def test_project_card_page_access(base_url):
    session, _ = new_user_session(base_url)
    created = quick_start_card(session, base_url).json()
    est_id = created["establishment"]["id"]

    page = session.get(f"{base_url}/dashboard/projects/{est_id}/card")
    assert page.status_code == 200
    assert "QR-визитка" in page.text

    stranger, _ = new_user_session(base_url, "stranger")
    quick_start_card(stranger, base_url)
    other = stranger.get(f"{base_url}/dashboard/projects/{est_id}/card")
    assert other.status_code == 404


# --- Демо и регистрация ---


def test_demo_master_card(base_url):
    r = req_lib.get(f"{base_url}/q/demo-master")
    assert r.status_code == 200
    assert "Сергей Петров" in r.text
    assert "Услуги и цены" in r.text
    assert og_content(r.text, "og:title") == "Сергей Петров — Электрик"


def test_register_page_card_subtitle(base_url):
    r = req_lib.get(f"{base_url}/register?intent=card")
    assert r.status_code == 200
    assert "QR-визитку" in r.text


def test_vk_signup_keeps_referral_code_from_cookie(base_url):
    partner, _ = new_user_session(base_url, "partner")
    ref_code = partner.get(f"{base_url}/api/partner").json()["referralCode"]

    suffix = uuid.uuid4().hex[:10]
    email = f"vk-ref-{suffix}@test.example.com"
    session = req_lib.Session()
    session.cookies.set("qrstars_reg_ref", ref_code)
    response = session.post(
        f"{base_url}/auth/vk",
        headers={"Origin": "http://localhost:3000"},
        json={
            "code": f"valid|{suffix}|{email}|Иван|Иванов",
            "deviceId": "e2e-device",
            "codeVerifier": "a" * 64,
            "state": "e2e-state",
        },
    )
    assert response.status_code == 200, response.text

    referred = [u["emailMasked"] for u in partner.get(f"{base_url}/api/partner").json()["referredUsers"]]
    assert "v***@test.example.com" in referred


# --- Короткий адрес визитки ({slug}.qrstars.ru → /a/{slug}) ---


def test_short_address_opens_business_card_on_pro(base_url, admin_session):
    session, email = new_user_session(base_url, prefix="card-slug")
    created = quick_start_card(session, base_url).json()
    est_id = created["establishment"]["id"]
    set_user_plan(admin_session, base_url, "PRO", email=email)
    slug = f"master-{uuid.uuid4().hex[:8]}"
    r = session.put(f"{base_url}/api/establishments/{est_id}/page", json={"shortSlug": slug})
    assert r.status_code == 200, r.text
    page = req_lib.get(f"{base_url}/a/{slug}")
    assert page.status_code == 200
    assert "Сергей Петров" in page.text
    assert "Позвонить" in page.text
    # Кабинет показывает поле адреса, а не промо
    editor = session.get(f"{base_url}/dashboard/projects/{est_id}/card")
    assert "Свой адрес визитки" in editor.text
    assert "Подключить PRO" not in editor.text


def test_short_address_locked_on_free(base_url, admin_session):
    session, email = new_user_session(base_url, prefix="card-slug-free")
    created = quick_start_card(session, base_url).json()
    est_id = created["establishment"]["id"]
    slug = f"free-{uuid.uuid4().hex[:8]}"
    r = session.put(f"{base_url}/api/establishments/{est_id}/page", json={"shortSlug": slug})
    assert r.status_code == 200, r.text
    reset_user_to_free(admin_session, base_url, email=email)
    page = req_lib.get(f"{base_url}/a/{slug}")
    assert "Позвонить" not in page.text
    editor = session.get(f"{base_url}/dashboard/projects/{est_id}/card")
    assert "Свой адрес визитки" in editor.text
    assert "Подключить PRO" in editor.text
