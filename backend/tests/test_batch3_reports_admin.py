import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TEST_DB = Path(__file__).resolve().parent / "test_sentinel_batch3.db"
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


def _login(client: TestClient, email: str, password: str):
    res = client.post("/api/auth/login", json={"identifier": email, "password": password})
    assert res.status_code == 200
    return res.json()["user"]


def test_analyst_blocked_from_all_admin_endpoints(client: TestClient):
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")

    admin_gets = [
        "/api/admin/workspace",
        "/api/admin/users",
        "/api/admin/ingestion",
        "/api/admin/severity-rules",
        "/api/admin/routing-rules",
        "/api/admin/ai-config",
        "/api/admin/data-protection",
        "/api/admin/audit",
    ]
    for path in admin_gets:
        r = client.get(path)
        assert r.status_code == 403, f"Expected 403 for Analyst on {path}, got {r.status_code}"

    assert client.patch("/api/admin/workspace", json={"workspace_name": "Hacked"}).status_code == 403
    assert client.post("/api/admin/severity-rules", json={"name": "X", "category_pattern": "*", "target_severity": "LOW"}).status_code == 403


def test_reports_analytics_exports_and_role_policy(client: TestClient):
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")

    # Run a real enrichment + review approval so reports reflect genuine DB records
    enr = client.post("/api/alerts/1/enrich")
    assert enr.status_code == 201
    rev = client.post("/api/reviews/1/decision", json={"decision": "APPROVED", "notes": "Verified."})
    assert rev.status_code == 201

    now = datetime.now(timezone.utc)
    dt_from = (now - timedelta(days=7)).isoformat()
    dt_to = (now + timedelta(minutes=5)).isoformat()

    rep = client.get("/api/reports/summary", params={"date_from": dt_from, "date_to": dt_to, "compare": "true"})
    assert rep.status_code == 200
    data = rep.json()
    assert data["scope"] == "ASSIGNED_ONLY"
    assert data["totals"]["total_alerts"] == 2
    assert data["ai_enrichment"]["completed"] >= 1
    expected_rate = round(
        data["ai_enrichment"]["completed"] / data["ai_enrichment"]["total_runs"], 4
    )
    assert data["ai_enrichment"]["success_rate"] == expected_rate
    assert 0.0 < data["ai_enrichment"]["success_rate"] <= 1.0
    assert data["review_outcomes"]["approved"] >= 1
    assert data["acknowledgement"]["acknowledged_count"] >= 2
    assert data["acknowledgement"]["avg_ack_minutes"] is not None
    assert data["comparison"] is not None
    assert "deltas" in data["comparison"]

    # Admin sees organisation-wide reports across all 4 starter alerts
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    admin_rep = client.get("/api/reports/summary", params={"date_from": dt_from, "date_to": dt_to, "compare": "true"})
    assert admin_rep.status_code == 200
    assert admin_rep.json()["scope"] == "ORGANIZATION"
    assert admin_rep.json()["totals"]["total_alerts"] >= 4
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")

    # Future empty window returns zero counts and null rates (never fabricated!)
    future_from = (now + timedelta(days=30)).isoformat()
    future_to = (now + timedelta(days=35)).isoformat()
    empty_rep = client.get("/api/reports/summary", params={"date_from": future_from, "date_to": future_to})
    assert empty_rep.status_code == 200
    e_data = empty_rep.json()
    assert e_data["totals"]["total_alerts"] == 0
    assert e_data["ai_enrichment"]["success_rate"] is None
    assert e_data["acknowledgement"]["avg_ack_minutes"] is None

    # Exports work in both JSON and CSV
    exp_json = client.get("/api/reports/export?format=json")
    assert exp_json.status_code == 200
    assert exp_json.headers["content-type"].startswith("application/json")
    exp_csv = client.get("/api/reports/export?format=csv")
    assert exp_csv.status_code == 200
    assert "Total Alerts" in exp_csv.text

    # Admin can restrict reports from Analysts; backend enforces 403
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    ws_upd = client.patch("/api/admin/workspace", json={"analysts_can_view_reports": False})
    assert ws_upd.status_code == 200

    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get("/api/reports/summary").status_code == 403

    # Restore analyst report access
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    assert client.patch("/api/admin/workspace", json={"analysts_can_view_reports": True}).status_code == 200


def test_admin_user_management_and_self_protection(client: TestClient):
    admin_user = _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")

    # Admin cannot deactivate or demote themselves
    assert client.patch(f"/api/admin/users/{admin_user['id']}", json={"is_active": False}).status_code == 400
    assert client.patch(f"/api/admin/users/{admin_user['id']}", json={"role": "ANALYST"}).status_code == 400

    # Create new user
    created = client.post(
        "/api/admin/users",
        json={
            "full_name": "Kiran Rao",
            "username": "kiran.rao",
            "email": "kiran.rao@sentinel.sec",
            "password": "StrongPassword!2026",
            "role": "ANALYST",
            "department": "Threat Triage",
            "job_title": "SOC Analyst",
        },
    )
    assert created.status_code == 201
    uid = created.json()["user"]["id"]

    # Deactivate user -> login must fail with 403
    deact = client.patch(f"/api/admin/users/{uid}", json={"is_active": False})
    assert deact.status_code == 200
    assert deact.json()["user"]["is_active"] is False

    blocked_login = client.post(
        "/api/auth/login",
        json={"identifier": "kiran.rao@sentinel.sec", "password": "StrongPassword!2026"},
    )
    assert blocked_login.status_code == 403

    # Re-login as admin and verify audit history captured user operations
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    audit = client.get("/api/admin/audit?action=USER_CREATED")
    assert audit.status_code == 200
    assert audit.json()["total"] >= 1


def test_severity_rules_routing_ai_config_and_audit_immutability(client: TestClient):
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")

    # Create high-priority severity rule + ownership route
    sev_rule = client.post(
        "/api/admin/severity-rules",
        json={
            "name": "Exfiltration Always Critical",
            "category_pattern": "Exfiltration",
            "asset_criticality": "ANY",
            "target_severity": "CRITICAL",
            "priority": 1,
        },
    )
    assert sev_rule.status_code == 201
    sev_rule_id = sev_rule.json()["rule"]["id"]

    route = client.post(
        "/api/admin/routing-rules",
        json={
            "name": "Exfiltration -> Data Loss Team",
            "category_pattern": "Exfiltration",
            "min_severity": "HIGH",
            "responsible_team": "Data Loss Prevention",
            "default_assignee_id": 2,
            "priority": 1,
        },
    )
    assert route.status_code == 201
    route_id = route.json()["route"]["id"]

    # Import alert reported as LOW -> rule elevates to CRITICAL & routes to Data Loss Prevention + assignee 2
    imp = client.post(
        "/api/alerts/import",
        json={
            "raw_json": json.dumps(
                {
                    "title": "Suspected Exfiltration Archive Upload",
                    "summary": "Large encrypted archive uploaded to external paste host.",
                    "category": "Data Exfiltration",
                    "severity": "LOW",
                    "source_system": "dlp-sensor",
                    "target_host": "fin-db-primary.corp.local",
                }
            ),
            "filename": "dlp_rule_test.json",
        },
    )
    assert imp.status_code == 201
    alert_id = imp.json()["alerts"][0]["id"]
    detail = client.get(f"/api/alerts/{alert_id}").json()["alert"]
    assert detail["severity"] == "CRITICAL"
    assert detail["responsible_team"] == "Data Loss Prevention"
    assert detail["assigned_to"]["id"] == 2

    # AI Config never exposes GROQ_API_KEY
    ai_cfg = client.get("/api/admin/ai-config")
    assert ai_cfg.status_code == 200
    assert ai_cfg.json()["provider"] == "groq"
    assert "gsk_" not in json.dumps(ai_cfg.json())

    # Audit log has no delete/patch mutation routes
    assert client.delete("/api/admin/audit").status_code == 405

    # Clean up test rules
    assert client.delete(f"/api/admin/severity-rules/{sev_rule_id}").status_code == 200
    assert client.delete(f"/api/admin/routing-rules/{route_id}").status_code == 200
