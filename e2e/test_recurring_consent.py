import pytest
import requests as req_lib

from conftest import reset_user_to_free
from robokassa_helpers import robokassa_result_url


def _checkout(session, base_url, **extra):
    r = session.post(
        f"{base_url}/api/subscription",
        json={"action": "subscribe", "plan": "PRO", **extra},
    )
    assert r.status_code == 200, r.text
    data = r.json()
    if data.get("mode") == "mock":
        pytest.skip("Robokassa not configured")
    return data


def _pay(base_url, checkout):
    url = robokassa_result_url(base_url, checkout["paymentId"], f"{checkout['amount']:.2f}")
    assert req_lib.get(url).status_code == 200


def test_subscribe_without_auto_renewal(owner_session, admin_session, base_url):
    """Без галочки — разовая оплата: карта не привязывается, автопродления нет."""
    reset_user_to_free(admin_session, base_url)
    checkout = _checkout(owner_session, base_url)
    assert "Recurring" not in checkout["paymentPost"]["fields"]
    _pay(base_url, checkout)

    state = owner_session.get(f"{base_url}/api/subscription").json()
    assert state["plan"] == "PRO"
    assert state["autoRenew"] is False
    assert state["subscription"]["parentInvoiceId"] is None
    # До конца почти год — продлевать рано, вторая оплата не проходит.
    assert state["canRenew"] is False
    again = owner_session.post(
        f"{base_url}/api/subscription", json={"action": "subscribe", "plan": "PRO"}
    )
    assert again.status_code == 400
    assert "30 дней" in again.json()["error"]


def test_subscribe_with_auto_renewal(owner_session, admin_session, base_url):
    reset_user_to_free(admin_session, base_url)
    checkout = _checkout(owner_session, base_url, recurringConsent=True)
    assert checkout["paymentPost"]["fields"]["Recurring"] == "true"
    _pay(base_url, checkout)
    state = owner_session.get(f"{base_url}/api/subscription").json()
    assert state["autoRenew"] is True
    assert state["subscription"]["parentInvoiceId"] == checkout["paymentId"]

    owner_session.post(f"{base_url}/api/subscription", json={"action": "cancel"})
    assert owner_session.get(f"{base_url}/api/subscription").json()["autoRenew"] is False


def test_consent_must_be_boolean_true(owner_session, admin_session, base_url):
    """Автосписания включает только явное true, а не любая непустая строка."""
    reset_user_to_free(admin_session, base_url)
    checkout = _checkout(owner_session, base_url, recurringConsent="false")
    assert "Recurring" not in checkout["paymentPost"]["fields"]


def test_subscribe_mock_with_consent(owner_session, admin_session, base_url):
    reset_user_to_free(admin_session, base_url)
    r = owner_session.post(
        f"{base_url}/api/subscription",
        json={
            "action": "subscribe",
            "plan": "PRO",
            "billing": "monthly",
            "recurringConsent": True,
        },
    )
    if r.status_code == 400 and "уже есть" in r.json().get("error", ""):
        pytest.skip("Subscription already PRO from prior test run")
    assert r.status_code == 200
    data = r.json()
    if "paymentRedirectUrl" in data or "paymentPost" in data or "paymentUrl" in data:
        pytest.skip("Robokassa configured — mock path not used")
    assert data["success"] is True
    assert data["mode"] == "mock"
