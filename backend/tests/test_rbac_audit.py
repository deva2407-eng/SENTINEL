import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TEST_DB = Path(__file__).resolve().parent / "test_sentinel_rbac_audit.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"

from app.api.routes.ai_analyses import get_ai_provider_dep  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai.groq_provider import MockGroqProvider  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
    if TEST_DB.exists():
        TEST_DB.unlink()


def _login(client: TestClient, email: str, password: str) -> dict:
    res = client.post("/api/auth/login", json={"identifier": email, "password": password})
    assert res.status_code == 200, f"Login failed for {email}: {res.text}"
    return res.json()["user"]


def test_unauthenticated_requests_rejected_across_all_surfaces(client: TestClient):
    client.cookies.clear()
    protected_gets = [
        "/api/overview",
        "/api/alerts",
        "/api/alerts/1",
        "/api/alerts/1/analyses",
        "/api/analyses",
        "/api/reviews/queue",
        "/api/reviews/1",
        "/api/notifications",
        "/api/assets",
        "/api/assets/1",
        "/api/reports/summary",
        "/api/prompts/modules",
        "/api/admin/oversight",
        "/api/admin/workspace",
        "/api/auth/users",
    ]
    for path in protected_gets:
        r = client.get(path)
        assert r.status_code == 401, f"Expected 401 on GET {path}, got {r.status_code}"

    assert client.post("/api/alerts/import", json={"raw_json": "{}"}).status_code == 401
    assert client.post("/api/alerts/1/enrich").status_code == 401
    assert client.patch("/api/alerts/1/assign", json={"assigned_to_id": 2}).status_code == 401


def test_analyst_strict_isolation_and_blocked_admin_apis(client: TestClient):
    """
    Starter DB assignments:
    - Alert 1 (CRITICAL): assigned to Analyst 1 (user 2, analyst@sentinel.sec)
    - Alert 2 (HIGH): assigned to Analyst 1 (user 2)
    - Alert 3 (HIGH): assigned to Analyst 2 (user 3, maya.chen@sentinel.sec)
    - Alert 4 (MEDIUM): unassigned (None)
    """
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")
    analyst1 = _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert analyst1["id"] == 2
    assert analyst1["role"] == "ANALYST"

    # 1. Overview scoped strictly to Analyst 1
    ov = client.get("/api/overview")
    assert ov.status_code == 200
    ov_data = ov.json()
    assert ov_data["scope"] == "ASSIGNED_ONLY"
    assert ov_data["metrics"]["active_alerts"] == 2
    assert ov_data["analyst_workload"] is None
    assert {a["id"] for a in ov_data["attention_required"]} <= {1, 2}

    # 2. Alert list returns ONLY Alerts 1 & 2, even if Analyst attempts to filter by other assignee or unassigned
    for qs in ["", "?assigned_to_id=3", "?assigned_to_id=0"]:
        res = client.get(f"/api/alerts{qs}")
        assert res.status_code == 200
        ids = {a["id"] for a in res.json()["items"]}
        assert ids == {1, 2}, f"Leaked alerts on /api/alerts{qs}: {ids}"

    # 3. Direct access by ID to another Analyst's alert (3) or unassigned alert (4) MUST return 403
    for forbidden_id in (3, 4, 9999):
        assert client.get(f"/api/alerts/{forbidden_id}").status_code == 403
        assert client.patch(f"/api/alerts/{forbidden_id}/status", json={"status": "INVESTIGATING"}).status_code == 403
        assert client.post(f"/api/alerts/{forbidden_id}/notes", json={"content": "Unauthorized note"}).status_code == 403
        assert client.post(f"/api/alerts/{forbidden_id}/enrich").status_code == 403
        assert client.get(f"/api/alerts/{forbidden_id}/analyses").status_code == 403
        assert client.get(f"/api/reviews/{forbidden_id}").status_code == 403
        assert client.post(f"/api/reviews/{forbidden_id}/decision", json={"decision": "ACKNOWLEDGED"}).status_code == 403

    # 4. Review queue returns ONLY Analyst 1's assigned alerts
    rq = client.get("/api/reviews/queue")
    assert rq.status_code == 200
    assert {q["alert_id"] for q in rq.json()["items"]} == {1, 2}

    # 5. Notifications contain ONLY alerts assigned to Analyst 1 (never Alert 3 or Alert 4)
    notifs = client.get("/api/notifications")
    assert notifs.status_code == 200
    notif_alert_ids = {n["alert_id"] for n in notifs.json()["items"] if n["alert_id"] is not None}
    assert notif_alert_ids <= {1, 2}

    # 6. Asset profile for Asset 5 (linked to Alert 3, assigned to Analyst 2) must NOT leak Alert 3
    asset5 = client.get("/api/assets/5")
    assert asset5.status_code == 200
    assert asset5.json()["asset"]["related_alerts"] == []
    assert asset5.json()["asset"]["alert_count"] == 0

    # 7. Analyst CANNOT import JSON, generate synthetic alerts, assign alerts, list users, or access Prompt Lab / Admin APIs
    assert client.post("/api/alerts/import/preview", json={"raw_json": "{}"}).status_code == 403
    assert client.post("/api/alerts/import", json={"raw_json": "{}"}).status_code == 403
    assert client.get("/api/alerts/synthetic/scenarios").status_code == 403
    assert (
        client.post(
            "/api/alerts/synthetic/generate",
            json={"scenario_id": "malware_detection", "asset_id": 1, "severity": "HIGH"},
        ).status_code
        == 403
    )
    assert client.patch("/api/alerts/1/assign", json={"assigned_to_id": 3}).status_code == 403
    assert client.get("/api/auth/users").status_code == 403
    assert client.get("/api/prompts/modules").status_code == 403
    assert client.get("/api/prompts/test-runs").status_code == 403
    assert client.post("/api/prompts/test", json={"alert_id": 3}).status_code == 403
    assert client.post("/api/prompts/eval/run", json={}).status_code == 403
    assert client.get("/api/admin/oversight").status_code == 403
    assert client.get("/api/admin/workspace").status_code == 403
    assert client.get("/api/admin/users").status_code == 403
    assert client.get("/api/admin/audit").status_code == 403

    # 8. Analyst CAN investigate, enrich, note, review, and escalate their OWN assigned alert (Alert 1)
    assert client.get("/api/alerts/1").status_code == 200
    enr = client.post("/api/alerts/1/enrich")
    assert enr.status_code == 201
    assert enr.json()["analysis"]["triggered_by"]["id"] == 2

    note = client.post("/api/alerts/1/notes", json={"content": "Checked database change log; no ticket exists."})
    assert note.status_code == 201

    esc = client.post(
        "/api/reviews/1/decision",
        json={"decision": "ESCALATED", "notes": "Escalating privileged role grant to Admin."},
    )
    assert esc.status_code == 201
    assert esc.json()["review_status"] == "ESCALATED"

    # Analyst 2 (Maya) must NOT see Analyst 1's escalation notification or Alert 1's AI analysis
    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    maya_notifs = client.get("/api/notifications").json()["items"]
    assert all(n["alert_id"] != 1 for n in maya_notifs)
    maya_analyses = client.get("/api/analyses").json()["items"]
    assert all(a["alert_id"] != 1 for a in maya_analyses)
    assert client.get("/api/alerts/1").status_code == 403


def test_admin_oversight_assignment_validation_and_reassignment_flow(client: TestClient):
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")
    admin = _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    assert admin["role"] == "ADMIN"

    # 1. Admin views ALL alerts (including Alert 1, 2, 3, and unassigned Alert 4)
    all_alerts = client.get("/api/alerts")
    assert all_alerts.status_code == 200
    assert {a["id"] for a in all_alerts.json()["items"]} >= {1, 2, 3, 4}

    # 2. Admin sees escalation notification created by Analyst 1
    admin_notifs = client.get("/api/notifications").json()["items"]
    assert any(n["category"] == "ESCALATION" and n["alert_id"] == 1 for n in admin_notifs)

    # 3. Admin CANNOT assign an alert to an ADMIN user (user ID 1)
    bad_assign = client.patch("/api/alerts/4/assign", json={"assigned_to_id": admin["id"]})
    assert bad_assign.status_code == 400
    assert "analyst" in bad_assign.json()["detail"].lower()

    # 4. Admin assigns unassigned Alert 4 to Analyst 2 (Maya, user 3), verifying timeline + notification
    assign_maya = client.patch("/api/alerts/4/assign", json={"assigned_to_id": 3})
    assert assign_maya.status_code == 200
    alert4 = assign_maya.json()["alert"]
    assert alert4["assigned_to"]["id"] == 3
    assert alert4["assigned_at"] is not None
    assert any("Unassigned → New: Maya Chen" in (ev.get("details") or "") for ev in alert4["timeline"])

    # Maya can now access Alert 4, while Analyst 1 still gets 403
    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get("/api/alerts/4").status_code == 200
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get("/api/alerts/4").status_code == 403

    # 5. Admin reassigns Alert 4 from Maya (3) to Analyst 1 (2) — Maya immediately loses access!
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    reassign = client.patch("/api/alerts/4/assign", json={"assigned_to_id": 2})
    assert reassign.status_code == 200
    assert any("Maya Chen → New: Riya Sharma" in (ev.get("details") or "") for ev in reassign.json()["alert"]["timeline"])

    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get("/api/alerts/4").status_code == 403
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get("/api/alerts/4").status_code == 200

    # 6. Admin can unassign an alert cleanly
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    unassign = client.patch("/api/alerts/4/assign", json={"assigned_to_id": None})
    assert unassign.status_code == 200
    assert unassign.json()["alert"]["assigned_to"] is None
    assert unassign.json()["alert"]["assigned_at"] is None

    # 7. Admin imports an unrouted category alert -> stays unassigned by default
    imp = client.post(
        "/api/alerts/import",
        json={
            "raw_json": json.dumps(
                {
                    "title": "Suspicious DNS Tunneling Pattern",
                    "summary": "High entropy DNS TXT queries observed from staging workstation.",
                    "category": "DNS Anomaly",
                    "severity": "MEDIUM",
                    "source_system": "dns-sensor",
                    "target_host": "wkst-qa-09.corp.local",
                }
            ),
            "filename": "dns_test.json",
        },
    )
    assert imp.status_code == 201
    new_id = imp.json()["alerts"][0]["id"]
    assert client.get(f"/api/alerts/{new_id}").json()["alert"]["assigned_to"] is None

    # 8. Admin Oversight endpoint returns factual DB counts & Analyst 1's recorded work
    oversight = client.get("/api/admin/oversight")
    assert oversight.status_code == 200
    ov_data = oversight.json()
    assert ov_data["summary"]["unassigned_alerts"] >= 2
    assert ov_data["summary"]["escalated_alerts"] >= 1
    riya_row = next(r for r in ov_data["analysts"] if r["analyst"]["id"] == 2)
    assert riya_row["notes_authored_count"] >= 1
    assert riya_row["ai_analyses_triggered_count"] >= 1
    assert riya_row["escalated_count"] >= 1
    assert any(w["kind"] == "NOTE" and w["alert_id"] == 1 for w in ov_data["recent_analyst_work"])
    assert any(w["kind"] == "AI_ANALYSIS" and w["alert_id"] == 1 for w in ov_data["recent_analyst_work"])
    assert any(w["kind"] == "REVIEW" and w["alert_id"] == 1 for w in ov_data["recent_analyst_work"])


def test_inactive_user_token_immediately_rejected_and_cannot_be_assigned(client: TestClient):
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    created = client.post(
        "/api/admin/users",
        json={
            "full_name": "Temp Analyst",
            "username": "temp.analyst",
            "email": "temp.analyst@sentinel.sec",
            "password": "TempPassword!2026",
            "role": "ANALYST",
            "department": "SOC",
            "job_title": "Analyst",
        },
    )
    assert created.status_code == 201
    uid = created.json()["user"]["id"]

    # Login as Temp Analyst and capture bearer token
    login_res = client.post(
        "/api/auth/login",
        json={"identifier": "temp.analyst@sentinel.sec", "password": "TempPassword!2026"},
    )
    assert login_res.status_code == 200
    bearer_token = login_res.json()["access_token"]

    # Admin deactivates Temp Analyst
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    assert client.patch(f"/api/admin/users/{uid}", json={"is_active": False}).status_code == 200

    # Admin cannot assign an alert to the deactivated analyst
    assert client.patch("/api/alerts/4/assign", json={"assigned_to_id": uid}).status_code == 400

    # Existing JWT bearer token for deactivated user is rejected with 401
    client.cookies.clear()
    revoked = client.get("/api/overview", headers={"Authorization": f"Bearer {bearer_token}"})
    assert revoked.status_code == 401
