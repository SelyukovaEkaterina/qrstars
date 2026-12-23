"""Очередь серверного рендера 3D-роликов: /api/public/qr3d/jobs и /api/qr3d-worker/*."""

import os

import pytest
import requests

from conftest import reset_user_to_free, set_user_plan

SECRET = os.environ.get("QR3D_WORKER_SECRET", "test-qr3d-secret-for-e2e")
AUTH = {"Authorization": f"Bearer {SECRET}"}
JOB = {"text": "https://example.com/video", "style": "studio", "badge": "vk", "format": "square", "background": "studio", "loops": 1}
MP4 = b"\x00\x00\x00\x18ftypisom" + b"\x00" * 200


def claim(base_url):
    return requests.post(f"{base_url}/api/qr3d-worker/claim", headers=AUTH, timeout=30)


def create(base_url, **over):
    return requests.post(f"{base_url}/api/public/qr3d/jobs", json={**JOB, **over}, headers={"Origin": "https://qrstars.ru"}, timeout=30)


@pytest.fixture()
def empty_queue(base_url):
    """Воркер на связи, очередь пуста."""
    for _ in range(50):
        r = claim(base_url)
        if r.status_code == 204:
            return
        requests.patch(f"{base_url}/api/qr3d-worker/jobs/{r.json()['id']}", json={"failed": True}, headers=AUTH, timeout=30)
    pytest.fail("очередь не опустела")


def test_worker_requires_secret(base_url):
    for headers in ({}, {"Authorization": "Bearer wrong"}):
        assert requests.post(f"{base_url}/api/qr3d-worker/claim", headers=headers, timeout=30).status_code == 401
        assert requests.put(f"{base_url}/api/qr3d-worker/jobs/x", data=MP4, headers=headers, timeout=30).status_code == 401


@pytest.mark.parametrize("over", [{"text": ""}, {"text": "https://a.ru/" + "x" * 300}, {"style": "nope"}, {"badge": None}, {"loops": 100}, {"background": "red"}, {"badge": "custom"}, {"motion": {"camera": "nope"}}, {"style": "lava", "motion": {"speed": 5}}])
def test_rejects_bad_params(base_url, empty_queue, over):
    r = create(base_url, **over)
    assert r.status_code == 400, r.text
    assert r.json()["error"]


def test_full_cycle(base_url, empty_queue):
    assert requests.get(f"{base_url}/api/public/qr3d/jobs", timeout=30).json()["available"] is True
    r = create(base_url, style="brick", motion={"camera": "spin", "speed": "slow"})
    assert r.status_code == 201, r.text
    assert r.headers["Access-Control-Allow-Origin"] == "https://qrstars.ru"
    first, second = r.json(), create(base_url).json()
    assert (first["status"], first["ahead"], second["ahead"]) == ("QUEUED", 0, 1)
    assert "text" not in r.text

    job = claim(base_url).json()
    assert job["id"] == first["id"]
    assert job["params"]["text"] == JOB["text"]
    assert job["params"]["quality"] == "fast"
    assert job["params"]["style"] == "brick"
    assert job["params"]["motion"] == {"camera": "spin", "amp": "normal", "speed": "slow", "badgeMove": "style", "wave": "on"}
    worker_url, public_url = f"{base_url}/api/qr3d-worker/jobs/{job['id']}", f"{base_url}/api/public/qr3d/jobs/{job['id']}"

    assert requests.patch(worker_url, json={"progress": 0.5}, headers=AUTH, timeout=30).status_code == 200
    view = requests.get(public_url, timeout=30).json()
    assert (view["status"], view["progress"], view["url"]) == ("RUNNING", 0.5, None)

    assert requests.put(worker_url, data=b"not a video" * 20, headers=AUTH, timeout=30).status_code == 400
    assert requests.put(worker_url, data=MP4, headers=AUTH, timeout=30).status_code == 200
    view = requests.get(public_url, timeout=30).json()
    assert view["status"] == "DONE"
    assert view["url"] == f"/storage/qr3d/{job['id']}.mp4"
    # повторная сдача и чужое задание не принимаются
    assert requests.put(worker_url, data=MP4, headers=AUTH, timeout=30).status_code == 409


def test_failed_and_unknown(base_url, empty_queue):
    job_id = create(base_url).json()["id"]
    assert claim(base_url).json()["id"] == job_id
    assert requests.patch(f"{base_url}/api/qr3d-worker/jobs/{job_id}", json={"failed": True}, headers=AUTH, timeout=30).status_code == 200
    assert requests.get(f"{base_url}/api/public/qr3d/jobs/{job_id}", timeout=30).json()["status"] == "FAILED"
    assert requests.get(f"{base_url}/api/public/qr3d/jobs/unknown", timeout=30).status_code == 404


def test_cabinet_requires_pro(base_url, empty_queue, owner_session, admin_session):
    """Бесплатный ролик в день есть только на лендинге: с сессией FREE очередь закрыта, на PRO открыта."""
    url = f"{base_url}/api/public/qr3d/jobs"
    reset_user_to_free(admin_session, base_url)
    r = owner_session.post(url, json=JOB, timeout=30)
    assert r.status_code == 403, r.text
    assert r.json()["upgradeRequired"] == "PRO"
    set_user_plan(admin_session, base_url, "PRO")
    try:
        r = owner_session.post(url, json=JOB, timeout=30)
        assert r.status_code == 201, r.text
        assert claim(base_url).json()["id"] == r.json()["id"]
        requests.patch(f"{base_url}/api/qr3d-worker/jobs/{r.json()['id']}", json={"failed": True}, headers=AUTH, timeout=30)
    finally:
        reset_user_to_free(admin_session, base_url)
