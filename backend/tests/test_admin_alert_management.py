import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TEST_DB = Path(__file__).resolve().parent / "test_sentinel_admin_mgmt.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"

from app.api.routes.ai_analyses import get_ai_provider_dep  # noqa: E402
from app.db.models import AuditEvent  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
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


def test_synthetic_optional_assignment_and_notifications(client: TestClient):
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")

    # 1. Default synthetic generation (no assigned_to_id) -> stays UNASSIGNED, notifies Admin only
    gen_unassigned = client.post(
        "/api/alerts/synthetic/generate",
        json={
            "scenario_id": "brute_force_login",
            "asset_id": 1,
            "severity": "HIGH",
            "event_details": "Simulated login burst left unassigned.",
        },
    )
    assert gen_unassigned.status_code == 201
    unassigned_alert = gen_unassigned.json()["alert"]
    assert unassigned_alert["is_simulated"] is True
    assert unassigned_alert["assigned_to"] is None
    assert unassigned_alert["assigned_at"] is None

    # Admin sees ingestion notification
    admin_notifs = client.get("/api/notifications").json()["items"]
    assert any(n["alert_id"] == unassigned_alert["id"] for n in admin_notifs)

    # Analyst 1 & Analyst 2 do NOT see unassigned alert notification
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert all(n["alert_id"] != unassigned_alert["id"] for n in client.get("/api/notifications").json()["items"])
    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    assert all(n["alert_id"] != unassigned_alert["id"] for n in client.get("/api/notifications").json()["items"])

    # 2. Admin cannot assign synthetic alert to an ADMIN account (user 1)
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    bad_syn = client.post(
        "/api/alerts/synthetic/generate",
        json={
            "scenario_id": "malware_detection",
            "asset_id": 5,
            "severity": "CRITICAL",
            "assigned_to_id": 1,
        },
    )
    assert bad_syn.status_code == 400

    # 3. Synthetic generation WITH optional assigned_to_id=3 (Maya Chen) -> assigned + notified immediately
    gen_assigned = client.post(
        "/api/alerts/synthetic/generate",
        json={
            "scenario_id": "malware_detection",
            "asset_id": 5,
            "severity": "CRITICAL",
            "event_details": "Simulated trojan assigned to Maya at creation.",
            "assigned_to_id": 3,
        },
    )
    assert gen_assigned.status_code == 201
    assigned_alert = gen_assigned.json()["alert"]
    assert assigned_alert["is_simulated"] is True
    assert assigned_alert["assigned_to"]["id"] == 3
    assert assigned_alert["assigned_at"] is not None
    assert any(ev["event_type"] == "ALERT_ASSIGNED" for ev in assigned_alert["timeline"])

    # Maya sees CRITICAL ASSIGNMENT notification; Riya does NOT
    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    maya_notifs = client.get("/api/notifications").json()["items"]
    matching_maya = [n for n in maya_notifs if n["alert_id"] == assigned_alert["id"]]
    assert len(matching_maya) == 1
    assert matching_maya[0]["category"] == "ASSIGNMENT"
    assert matching_maya[0]["severity"] == "CRITICAL"

    # Read & acknowledge persistence works for Maya
    nid = matching_maya[0]["id"]
    ack_res = client.patch(f"/api/notifications/{nid}/acknowledge")
    assert ack_res.status_code == 200
    assert ack_res.json()["notification"]["is_read"] is True
    assert ack_res.json()["notification"]["acknowledged_at"] is not None

    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert all(n["alert_id"] != assigned_alert["id"] for n in client.get("/api/notifications").json()["items"])


def test_admin_edit_alert_metadata_preserves_original_source_and_notifies(client: TestClient):
    # Analyst CANNOT edit alert metadata even on their own assigned alert (Alert 1)
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    forb_edit = client.patch(
        "/api/alerts/1",
        json={"title": "Analyst Tampering Attempt", "severity": "LOW"},
    )
    assert forb_edit.status_code == 403

    # Admin captures immutable original raw_payload before editing
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    before = client.get("/api/alerts/1").json()["alert"]
    original_raw = json.dumps(before["raw_payload"], sort_keys=True)

    # Empty / unchanged edit rejected cleanly with 400
    noop = client.patch("/api/alerts/1", json={"title": before["title"]})
    assert noop.status_code == 400

    # Admin updates title, summary, severity, category, responsible_team
    edited = client.patch(
        "/api/alerts/1",
        json={
            "title": "Escalated Privileged Role Grant on Finance Ledger DB (Verified Scope)",
            "summary": "Admin-clarified description: db_owner grant confirmed outside change window.",
            "severity": "HIGH",
            "category": "Privilege Escalation (DB)",
            "responsible_team": "Database & Identity Security",
            "edit_reason": "Clarified category and team after initial triage.",
        },
    )
    assert edited.status_code == 200
    after = edited.json()["alert"]
    assert after["title"] == "Escalated Privileged Role Grant on Finance Ledger DB (Verified Scope)"
    assert after["severity"] == "HIGH"
    assert after["metadata_edited"] is True
    assert after["last_edited_at"] is not None
    assert after["last_edited_by"]["role"] == "ADMIN"

    # Original monitoring-source payload MUST remain 100% immutable
    assert json.dumps(after["raw_payload"], sort_keys=True) == original_raw

    # Timeline records before/after diff
    edit_events = [ev for ev in after["timeline"] if ev["event_type"] == "ALERT_EDITED"]
    assert len(edit_events) == 1
    assert "CRITICAL" in (edit_events[0]["details"] or "")
    assert "HIGH" in (edit_events[0]["details"] or "")

    # Audit log captures structured before/after diff
    db = SessionLocal()
    try:
        ev = (
            db.query(AuditEvent)
            .filter(AuditEvent.action == "ALERT_METADATA_EDITED", AuditEvent.entity_id == after["alert_code"])
            .order_by(AuditEvent.id.desc())
            .first()
        )
        assert ev is not None
        details = json.loads(ev.details_json)
        assert details["original_payload_preserved"] is True
        assert details["changes"]["severity"] == {"before": "CRITICAL", "after": "HIGH"}
    finally:
        db.close()

    # Admin and assigned Analyst (user 2) both receive ALERT_EDITED notifications; Maya (user 3) does NOT
    assert any(n["category"] == "ALERT_EDITED" and n["alert_id"] == 1 for n in client.get("/api/notifications").json()["items"])

    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert any(n["category"] == "ALERT_EDITED" and n["alert_id"] == 1 for n in client.get("/api/notifications").json()["items"])

    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    assert all(n["alert_id"] != 1 for n in client.get("/api/notifications").json()["items"])


def test_analyst_only_enrichment_reanalysis_admin_oversight_and_assignment_notes(client: TestClient):
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")

    # 1. Admin creates & assigns a simulated alert with an optional assignment_note -> ZERO auto AI enrichment
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    created = client.post(
        "/api/alerts/synthetic/generate",
        json={
            "scenario_id": "suspicious_powershell",
            "asset_id": 5,
            "severity": "HIGH",
            "assigned_to_id": 2,
            "assignment_note": "Please verify PowerShell parent process and correlate with EDR timeline.",
        },
    )
    assert created.status_code == 201
    alert_obj = created.json()["alert"]
    alert_id = alert_obj["id"]
    assert alert_obj["analyses_count"] == 0
    assert alert_obj["assignment_note"] == "Please verify PowerShell parent process and correlate with EDR timeline."
    assert alert_obj["raw_payload"] is not None
    assert alert_obj["asset"]["id"] == 5

    # 2. Admin CANNOT initiate AI enrichment or re-evaluation through normal alert workflow (403)
    assert client.post(f"/api/alerts/{alert_id}/enrich").status_code == 403
    assert client.post(f"/api/alerts/{alert_id}/reevaluate", json={"reason": "Admin attempt"}).status_code == 403
    assert client.get(f"/api/alerts/{alert_id}/analyses").json()["total"] == 0

    # 3. Assigned Analyst (user 2) sees raw_payload, asset, and Admin assignment_note, and initiates FIRST enrichment
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    detail = client.get(f"/api/alerts/{alert_id}").json()["alert"]
    assert detail["raw_payload"] is not None
    assert detail["asset"]["id"] == 5
    assert detail["assignment_note"] == "Please verify PowerShell parent process and correlate with EDR timeline."

    # Another Analyst (Maya, user 3) CANNOT enrich or inspect Alert assigned to user 2
    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get(f"/api/alerts/{alert_id}").status_code == 403
    assert client.post(f"/api/alerts/{alert_id}/enrich").status_code == 403

    # Back to assigned Analyst (user 2): run initial enrichment
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    first = client.post(f"/api/alerts/{alert_id}/enrich")
    assert first.status_code == 201
    first_analysis = first.json()["analysis"]
    first_id = first_analysis["id"]
    assert first_analysis["status"] == "COMPLETED"
    assert first_analysis["validation_passed"] is True
    assert first_analysis["triggered_by"]["id"] == 2

    # Analyst requests reanalysis and triggers a second enrichment -> preserves both versions
    req_re = client.post(
        f"/api/reviews/{alert_id}/decision",
        json={"decision": "REANALYSIS_REQUESTED", "notes": "Running updated analysis after checking host logs."},
    )
    assert req_re.status_code == 201
    assert req_re.json()["review_status"] == "REANALYSIS_REQUESTED"

    second = client.post(f"/api/alerts/{alert_id}/enrich")
    assert second.status_code == 201
    second_id = second.json()["analysis"]["id"]
    assert second_id != first_id

    # Analyst can add investigation note, approve findings, and escalate
    assert client.post(f"/api/alerts/{alert_id}/notes", json={"content": "Correlated with EDR process tree."}).status_code == 201
    assert client.post(f"/api/reviews/{alert_id}/decision", json={"decision": "APPROVED", "notes": "Evidence verified."}).status_code == 201
    assert client.post(f"/api/reviews/{alert_id}/decision", json={"decision": "ESCALATED", "notes": "Escalating to Admin."}).status_code == 201

    # 4. Admin retains FULL read-only oversight of all existing analyses without ability to initiate new enrichment
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    hist = client.get(f"/api/alerts/{alert_id}/analyses")
    assert hist.status_code == 200
    assert len(hist.json()["items"]) == 2
    assert {a["id"] for a in hist.json()["items"]} == {first_id, second_id}

    all_analyses = client.get("/api/analyses")
    assert all_analyses.status_code == 200
    assert any(a["id"] == second_id for a in all_analyses.json()["items"])

    # Admin still blocked from initiating enrichment even after analyses exist
    assert client.post(f"/api/alerts/{alert_id}/enrich").status_code == 403
    assert client.post(f"/api/alerts/{alert_id}/reevaluate").status_code == 403

    # Admin updating assignment with a new assignment_note persists cleanly
    upd_assign = client.patch(
        f"/api/alerts/{alert_id}/assign",
        json={"assigned_to_id": 2, "assignment_note": "Updated handoff note for final sign-off."},
    )
    assert upd_assign.status_code == 200
    assert upd_assign.json()["alert"]["assignment_note"] == "Updated handoff note for final sign-off."


def test_reassignment_notifies_admin_old_and_new_assignees_and_shows_in_oversight(client: TestClient):
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")

    # Alert 2 is currently assigned to Analyst 1 (user 2). Reassign to Analyst 2 (Maya, user 3).
    res = client.patch("/api/alerts/2/assign", json={"assigned_to_id": 3})
    assert res.status_code == 200
    assert res.json()["alert"]["assigned_to"]["id"] == 3

    # 1. Admin received ASSIGNMENT notification
    admin_notifs = client.get("/api/notifications").json()["items"]
    assert any(
        n["category"] == "ASSIGNMENT" and n["alert_id"] == 2 and "Reassigned" in n["title"]
        for n in admin_notifs
    )

    # 2. New assignee (Maya, user 3) received ASSIGNMENT notification with alert severity (HIGH)
    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    maya_notifs = client.get("/api/notifications").json()["items"]
    assert any(
        n["category"] == "ASSIGNMENT" and n["alert_id"] == 2 and n["severity"] == "HIGH"
        for n in maya_notifs
    )

    # 3. Old assignee (Riya, user 2) received REASSIGNED_AWAY notification, still cannot access /api/alerts/2
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    riya_notifs = client.get("/api/notifications").json()["items"]
    assert any(
        n["category"] == "REASSIGNED_AWAY" and "ALT-2026-0002" in n["title"]
        for n in riya_notifs
    )
    assert client.get("/api/alerts/2").status_code == 403

    # 4. Admin Oversight reflects created alerts, assignments, edits, and AI analyses
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    oversight = client.get("/api/admin/oversight").json()
    kinds = {item["kind"] for item in oversight["recent_analyst_work"]}
    assert "CREATED" in kinds
    assert "ASSIGNMENT" in kinds
    assert "EDIT" in kinds
    assert "AI_ANALYSIS" in kinds


def test_analyst_login_assignment_modal_notifications_and_isolation(client: TestClient):
    """
    Covers:
    - Fresh Analyst account (starts with 0 assignments, then receives live assignment without reload)
    - Multiple offline assignments returned together sorted by severity with alert_title & assigned_at
    - No 10-minute expiry: older unread assignment notifications (>2h old) remain discoverable
    - Fetching notifications never auto-marks them read/acknowledged
    - Explicit acknowledgement & acknowledge-assignments permanently clear modal on subsequent logins
    - Reassignment-away notifications NEVER appear in unacknowledged_assignments
    - Admins ALWAYS receive empty unacknowledged_assignments
    """
    from datetime import datetime, timedelta, timezone
    from app.db.models import Notification

    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")

    # 1. Admin always receives empty unacknowledged_assignments (never gets Analyst modal)
    admin_res = client.get("/api/notifications")
    assert admin_res.status_code == 200
    assert admin_res.json()["unacknowledged_assignments"] == []

    # 2. Create a fresh Analyst account
    created_user = client.post(
        "/api/admin/users",
        json={
            "full_name": "Neha Verma",
            "username": "neha.verma",
            "email": "neha.verma@sentinel.sec",
            "password": "FreshAnalyst!2026",
            "role": "ANALYST",
            "department": "SOC Triage",
            "job_title": "Security Analyst",
        },
    )
    assert created_user.status_code == 201
    neha_id = created_user.json()["user"]["id"]

    # Fresh Analyst starts logged in with 0 unread assignments
    _login(client, "neha.verma@sentinel.sec", "FreshAnalyst!2026")
    initial = client.get("/api/notifications").json()
    assert initial["unacknowledged_assignments"] == []

    # 3. Admin assigns TWO alerts (MEDIUM + CRITICAL) to Neha while she is offline/logged in
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    a_med = client.post(
        "/api/alerts/synthetic/generate",
        json={
            "scenario_id": "unusual_data_transfer",
            "asset_id": 4,
            "severity": "MEDIUM",
            "assigned_to_id": neha_id,
        },
    ).json()["alert"]
    a_crit = client.post(
        "/api/alerts/synthetic/generate",
        json={
            "scenario_id": "privilege_escalation",
            "asset_id": 2,
            "severity": "CRITICAL",
            "assigned_to_id": neha_id,
        },
    ).json()["alert"]

    # Backdate the CRITICAL notification by 3 hours to prove NO 10-minute expiry exists
    db = SessionLocal()
    try:
        crit_notif = (
            db.query(Notification)
            .filter(Notification.user_id == neha_id, Notification.alert_id == a_crit["id"])
            .first()
        )
        assert crit_notif is not None
        crit_notif.created_at = datetime.now(timezone.utc) - timedelta(hours=3)
        db.commit()
    finally:
        db.close()

    # 4. Neha logs in / polls -> sees BOTH assignments grouped together, CRITICAL first, with alert_title & assigned_at
    _login(client, "neha.verma@sentinel.sec", "FreshAnalyst!2026")
    poll1 = client.get("/api/notifications").json()
    pending = poll1["unacknowledged_assignments"]
    assert len(pending) == 2
    assert pending[0]["severity"] == "CRITICAL"
    assert pending[0]["alert_id"] == a_crit["id"]
    assert pending[0]["alert_code"] == a_crit["alert_code"]
    assert pending[0]["alert_title"] == a_crit["title"]
    assert pending[0]["assigned_at"] is not None
    assert pending[1]["severity"] == "MEDIUM"
    assert pending[1]["alert_id"] == a_med["id"]

    # Fetching again does NOT auto-mark notifications as read or acknowledged
    poll2 = client.get("/api/notifications").json()
    assert len(poll2["unacknowledged_assignments"]) == 2

    # 5. Explicitly acknowledge the CRITICAL alert -> removed permanently; MEDIUM still remains
    ack_crit = client.patch(f"/api/notifications/{pending[0]['id']}/acknowledge")
    assert ack_crit.status_code == 200
    after_one_ack = client.get("/api/notifications").json()["unacknowledged_assignments"]
    assert len(after_one_ack) == 1
    assert after_one_ack[0]["alert_id"] == a_med["id"]

    # 6. Admin reassigns the MEDIUM alert AWAY from Neha to Maya (user 3)
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    assert client.patch(f"/api/alerts/{a_med['id']}/assign", json={"assigned_to_id": 3}).status_code == 200

    # Neha gets REASSIGNED_AWAY in items, NOT in unacknowledged_assignments!
    _login(client, "neha.verma@sentinel.sec", "FreshAnalyst!2026")
    neha_after_reassign = client.get("/api/notifications").json()
    assert neha_after_reassign["unacknowledged_assignments"] == []
    assert any(n["category"] == "REASSIGNED_AWAY" for n in neha_after_reassign["items"])

    # Maya now sees the MEDIUM alert in her unacknowledged_assignments!
    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    maya_pending = client.get("/api/notifications").json()["unacknowledged_assignments"]
    assert any(n["alert_id"] == a_med["id"] and n["category"] == "ASSIGNMENT" for n in maya_pending)

    # Explicit acknowledge-assignments clears Maya's modal permanently across subsequent logins
    ack_all = client.post("/api/notifications/acknowledge-assignments")
    assert ack_all.status_code == 200
    assert ack_all.json()["acknowledged_count"] >= 1

    _login(client, "maya.chen@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get("/api/notifications").json()["unacknowledged_assignments"] == []
