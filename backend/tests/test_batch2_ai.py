import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TEST_DB = Path(__file__).resolve().parent / "test_sentinel_batch2.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["GROQ_API_KEY"] = ""  # Ensure missing-key test is deterministic

from app.api.routes.ai_analyses import get_ai_provider_dep  # noqa: E402
from app.core.redaction import redact_sensitive_data  # noqa: E402
from app.db.models import AuditEvent  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.services.ai.enrichment_pipeline import (  # noqa: E402
    DuplicateEnrichmentError,
    _acquire_alert_job,
    _release_alert_job,
)
from app.services.ai.groq_provider import GroqProvider, MockGroqProvider  # noqa: E402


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


def test_sensitive_data_redaction():
    payload = {
        "user": "jdoe",
        "password": "SuperSecretPassword123!",
        "api_key": "gsk_1234567890abcdef1234567890abcdef",
        "headers": {
            "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature123",
            "User-Agent": "Mozilla/5.0",
        },
        "note": "Failed auth with token=my_secret_tok_999 and gsk_9876543210fedcba9876543210fedcba",
    }
    redacted, count = redact_sensitive_data(payload)
    assert count >= 4
    assert redacted["password"] == "[REDACTED_SECRET]"
    assert redacted["api_key"] == "[REDACTED_SECRET]"
    assert redacted["headers"]["Authorization"] == "[REDACTED_SECRET]"
    assert "SuperSecretPassword123" not in json.dumps(redacted)
    assert "gsk_" not in json.dumps(redacted)
    # Original input must remain completely untouched
    assert payload["password"] == "SuperSecretPassword123!"


def test_missing_groq_key_handled_honestly(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "groq_api_key", "")
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    app.dependency_overrides[get_ai_provider_dep] = lambda: GroqProvider(api_key="", model_name="openai/gpt-oss-120b")

    status_res = client.get("/api/ai/status")
    assert status_res.status_code == 200
    assert status_res.json()["provider"] == "groq"
    assert status_res.json()["api_key_configured"] is False

    res = client.post("/api/alerts/1/enrich")
    assert res.status_code == 503
    assert "GROQ_API_KEY" in res.json()["detail"]

    # Failure must be recorded honestly in analyses history while preserving the alert
    hist = client.get("/api/alerts/1/analyses")
    assert hist.status_code == 200
    assert hist.json()["items"][0]["status"] == "FAILED"


def test_malformed_and_fabricated_evidence_validation(client: TestClient):
    # Malformed non-JSON output must be rejected cleanly with 422
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="malformed")
    mal = client.post("/api/alerts/1/enrich")
    assert mal.status_code == 422
    assert "malformed" in mal.json()["detail"].lower()

    # Fabricated evidence reference & invented IP must be flagged by deterministic verifier
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="fabricated_evidence")
    fab = client.post("/api/alerts/1/enrich")
    assert fab.status_code == 201
    analysis = fab.json()["analysis"]
    assert analysis["is_mock"] is True
    assert analysis["validation_passed"] is False
    assert len(analysis["unsupported_claims"]) >= 2
    assert any("nonexistent_field_xyz" in c for c in analysis["unsupported_claims"])
    assert any("192.0.2.250" in c for c in analysis["unsupported_claims"])


def test_missing_risk_assessment_and_required_fields_strictly_rejected(client: TestClient):
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    original_before = client.get("/api/alerts/1").json()["alert"]["raw_payload"]

    # Missing risk_assessment (even after repair retry) MUST fail with 422 — never made optional
    provider_missing_risk = MockGroqProvider(mode="missing_risk_assessment")
    app.dependency_overrides[get_ai_provider_dep] = lambda: provider_missing_risk
    res_risk = client.post("/api/alerts/1/enrich")
    assert res_risk.status_code == 422
    assert "risk_assessment" in res_risk.json()["detail"]
    assert provider_missing_risk.call_count == 2  # initial + 1 controlled repair attempt

    # Missing limitations MUST fail with 422
    provider_missing_lim = MockGroqProvider(mode="missing_limitations")
    app.dependency_overrides[get_ai_provider_dep] = lambda: provider_missing_lim
    res_lim = client.post("/api/alerts/1/enrich")
    assert res_lim.status_code == 422
    assert "limitations" in res_lim.json()["detail"]
    assert provider_missing_lim.call_count == 2

    # Missing observed_evidence MUST fail with 422
    provider_missing_ev = MockGroqProvider(mode="missing_observed_evidence")
    app.dependency_overrides[get_ai_provider_dep] = lambda: provider_missing_ev
    res_ev = client.post("/api/alerts/1/enrich")
    assert res_ev.status_code == 422
    assert "observed_evidence" in res_ev.json()["detail"]

    # Confirm original alert raw payload remained untouched across all failures
    assert client.get("/api/alerts/1").json()["alert"]["raw_payload"] == original_before


def test_controlled_structured_repair_recovers_missing_required_fields(client: TestClient):
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")

    # Initial response omits risk_assessment -> controlled 1-shot repair supplies valid risk_assessment
    repair_risk_provider = MockGroqProvider(mode="missing_risk_then_repaired")
    app.dependency_overrides[get_ai_provider_dep] = lambda: repair_risk_provider
    res = client.post("/api/alerts/1/enrich")
    assert res.status_code == 201
    assert repair_risk_provider.call_count == 2
    analysis = res.json()["analysis"]
    assert analysis["status"] == "COMPLETED"
    assert analysis["validation_passed"] is True
    assert analysis["structured_output"]["risk_assessment"]["suggested_risk"] in {"CRITICAL", "HIGH", "MEDIUM", "LOW"}
    assert len(analysis["structured_output"]["risk_assessment"]["uncertainties"]) >= 1
    assert len(analysis["structured_output"]["risk_assessment"]["missing_information"]) >= 1

    # Initial response omits limitations -> controlled 1-shot repair recovers cleanly
    repair_lim_provider = MockGroqProvider(mode="missing_limitations_then_repaired")
    app.dependency_overrides[get_ai_provider_dep] = lambda: repair_lim_provider
    res2 = client.post("/api/alerts/1/enrich")
    assert res2.status_code == 201
    assert repair_lim_provider.call_count == 2
    assert len(res2.json()["analysis"]["structured_output"]["limitations"]) >= 1


def test_duplicate_concurrent_enrichment_prevented(client: TestClient):
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")
    _acquire_alert_job(2)
    try:
        dup = client.post("/api/alerts/2/enrich")
        assert dup.status_code == 409
        assert "already running" in dup.json()["detail"].lower()
    finally:
        _release_alert_job(2, succeeded=True)


def test_prompt_lab_rbac_versioning_rollback_compare_and_eval(client: TestClient):
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")

    # Analyst MUST receive 403 on all global Prompt Lab endpoints
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    assert client.get("/api/prompts/modules").status_code == 403
    assert client.get("/api/prompts/test-runs").status_code == 403
    assert client.post("/api/prompts/test", json={"alert_id": 1}).status_code == 403
    assert client.post("/api/prompts/eval/run", json={}).status_code == 403

    # Admin inspects modules, creates v1.1.0, preserves v1.0.0 history, and performs non-destructive rollback (v1.2.0)
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    mods = client.get("/api/prompts/modules")
    assert mods.status_code == 200
    assert len(mods.json()["modules"]) == 8
    first_mod = mods.json()["modules"][0]
    mod_id = first_mod["id"]
    v1_id = first_mod["active_version"]["id"]

    # Confirm Analyst is also blocked from creating versions on a known module_id
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    forb = client.post(
        f"/api/prompts/modules/{mod_id}/versions",
        json={"content": "Unauthorized analyst edit attempt for prompt module.", "change_description": "Should fail"},
    )
    assert forb.status_code == 403

    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    created = client.post(
        f"/api/prompts/modules/{mod_id}/versions",
        json={
            "content": first_mod["active_version"]["content"] + "\n6. Prioritize brevity for Tier-1 triage.",
            "change_description": "Added brevity guideline for Tier-1 triage.",
            "activate": True,
        },
    )
    assert created.status_code == 201
    v2 = created.json()["version"]
    assert v2["version_tag"] == "v1.1.0"
    assert v2["is_active"] is True

    # Non-destructive rollback to v1.0.0 creates v1.2.0
    rb = client.post(
        f"/api/prompts/modules/{mod_id}/rollback",
        json={"target_version_id": v1_id, "change_description": "Restoring baseline v1.0.0 wording."},
    )
    assert rb.status_code == 201
    v3 = rb.json()["version"]
    assert v3["version_tag"] == "v1.2.0"
    assert v3["rolled_back_from_id"] == v1_id

    # Prompt comparison between v1.0.0 and v1.1.0
    comp = client.post(
        "/api/prompts/compare",
        json={"module_id": mod_id, "version_a_id": v1_id, "version_b_id": v2["id"], "alert_id": 1},
    )
    assert comp.status_code == 201
    comp_data = comp.json()["comparison"]
    assert comp_data["version_a_tag"] == "v1.0.0"
    assert comp_data["version_b_tag"] == "v1.1.0"
    assert comp_data["run_a"]["validation_passed"] is True
    assert comp_data["run_b"]["validation_passed"] is True

    # Evaluation dataset run
    ev = client.post("/api/prompts/eval/run", json={"module_id": mod_id, "prompt_version_id": v3["id"]})
    assert ev.status_code == 201
    ev_data = ev.json()["evaluation"]
    assert ev_data["metrics"]["completed_samples"] == 4
    assert ev_data["metrics"]["schema_validity"] == 1.0
    assert ev_data["metrics"]["evidence_accuracy"] == 1.0
    assert ev_data["metrics"]["hypothesis_separation"] == 1.0


def test_sound_policy_and_rbac(client: TestClient):
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")
    prefs = client.get("/api/sound/preferences")
    assert prefs.status_code == 200
    assert prefs.json()["policy"]["critical_mandatory_sound"] is True
    assert prefs.json()["effective"]["medium_sound_active"] is False
    assert prefs.json()["effective"]["low_sound_active"] is False

    # Analyst cannot disable critical sound when mandatory policy is enabled
    upd = client.patch("/api/sound/preferences", json={"critical_enabled": False, "high_enabled": False, "volume": 0.6})
    assert upd.status_code == 200
    assert upd.json()["effective"]["critical_sound_active"] is True
    assert upd.json()["effective"]["high_sound_active"] is False

    # Analyst forbidden from changing workspace policy
    forb = client.patch("/api/sound/policy", json={"critical_mandatory_sound": False})
    assert forb.status_code == 403

    # Admin can update workspace policy
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")
    pol = client.patch("/api/sound/policy", json={"critical_repeat_seconds": 8})
    assert pol.status_code == 200
    assert pol.json()["policy"]["critical_repeat_seconds"] == 8


def test_full_end_to_end_import_enrich_review_and_audit(client: TestClient):
    app.dependency_overrides[get_ai_provider_dep] = lambda: MockGroqProvider(mode="valid")
    # 1. Admin imports alert (Brute-Force Login auto-routes to Analyst 1 via OwnershipRoute)
    _login(client, "admin@sentinel.sec", "SentinelAdmin!2026")

    raw_source = {
        "title": "Credential Stuffing Wave With Embedded Token",
        "summary": "High rate of failed logins on Customer Portal with auth header leak.",
        "category": "Brute-Force Login",
        "severity": "CRITICAL",
        "source_system": "web-auth-monitor",
        "source_ip": "198.51.100.201",
        "target_host": "portal-web-02.corp.local",
        "session_token": "secret_session_value_must_redact",
    }

    imp = client.post("/api/alerts/import", json={"raw_json": json.dumps(raw_source), "filename": "e2e.json"})
    assert imp.status_code == 201
    alert_id = imp.json()["alerts"][0]["id"]

    # Switch to assigned Analyst 1 to enrich and review
    _login(client, "analyst@sentinel.sec", "SentinelAnalyst!2026")

    # 2. Run AI enrichment
    enr = client.post(f"/api/alerts/{alert_id}/enrich")
    assert enr.status_code == 201
    analysis = enr.json()["analysis"]
    assert analysis["status"] == "COMPLETED"
    assert analysis["validation_passed"] is True
    assert analysis["redacted_fields_count"] >= 1
    assert "secret_session_value_must_redact" not in json.dumps(analysis["input_context"])

    # 3. Inspect in Analyst Review Queue
    queue = client.get("/api/reviews/queue")
    assert queue.status_code == 200
    matched = [q for q in queue.json()["items"] if q["alert_id"] == alert_id]
    assert len(matched) == 1
    assert matched[0]["review_status"] == "PENDING_REVIEW"

    # 4. Acknowledge & Approve Findings
    ack = client.post(f"/api/reviews/{alert_id}/decision", json={"decision": "ACKNOWLEDGED", "notes": "Triage started."})
    assert ack.status_code == 201
    appv = client.post(
        f"/api/reviews/{alert_id}/decision",
        json={"decision": "APPROVED", "notes": "Evidence verified against WAF logs; proceeding with manual owner check."},
    )
    assert appv.status_code == 201
    assert appv.json()["review_status"] == "APPROVED"
    assert len(appv.json()["review_history"]) == 2

    # 5. Confirm original immutable raw payload was NEVER altered
    detail = client.get(f"/api/alerts/{alert_id}")
    assert detail.status_code == 200
    assert detail.json()["alert"]["raw_payload"]["session_token"] == "secret_session_value_must_redact"

    # 6. Confirm audit events exist in DB
    db = SessionLocal()
    try:
        actions = {e.action for e in db.query(AuditEvent).all()}
        assert "AI_ENRICHMENT_COMPLETED" in actions
        assert "ANALYST_REVIEW_APPROVED" in actions
        assert "PROMPT_VERSION_ROLLED_BACK" in actions
    finally:
        db.close()
