import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, log_audit, require_admin
from app.api.routes.ai_analyses import get_ai_provider_dep
from app.core.redaction import redact_sensitive_data
from app.db.models import (
    Alert,
    Asset,
    EvaluationRun,
    PromptComparison,
    PromptModule,
    PromptTestRun,
    PromptVersion,
    User,
)
from app.db.session import get_db
from app.schemas.ai import (
    PromptCompareRequest,
    PromptEvalRunRequest,
    PromptRollbackRequest,
    PromptTestRunRequest,
    PromptVersionCreateRequest,
)
from app.services.ai.base_provider import (
    AIProviderAPIError,
    AIProviderConfigError,
    AIProviderError,
    AIProviderMalformedOutputError,
    BaseAIProvider,
)
from app.services.ai.enrichment_pipeline import (
    assemble_prompts,
    build_analysis_context,
    execute_structured_prompt,
)
from app.services.prompt_lab.evaluator import CURATED_EVAL_SAMPLES, run_prompt_evaluation

router = APIRouter(prefix="/api/prompts", tags=["prompt-lab"])


def _next_version_tag(versions: list[PromptVersion]) -> str:
    minor = 0
    for v in versions:
        parts = v.version_tag.lstrip("v").split(".")
        if len(parts) >= 2 and parts[1].isdigit():
            minor = max(minor, int(parts[1]))
    return f"v1.{minor + 1}.0"


def _serialize_version(v: PromptVersion) -> dict:
    return {
        "id": v.id,
        "module_id": v.module_id,
        "version_tag": v.version_tag,
        "content": v.content,
        "change_description": v.change_description,
        "is_active": v.is_active,
        "rolled_back_from_id": v.rolled_back_from_id,
        "created_by": (
            {"id": v.created_by.id, "full_name": v.created_by.full_name, "role": v.created_by.role}
            if v.created_by
            else None
        ),
        "created_at": v.created_at.isoformat(),
    }


def _serialize_test_run(r: PromptTestRun) -> dict:
    def _j(raw: str | None, fb):
        if not raw:
            return fb
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return fb

    return {
        "id": r.id,
        "module_id": r.module_id,
        "prompt_version_id": r.prompt_version_id,
        "prompt_version_tag": r.prompt_version_tag,
        "alert_id": r.alert_id,
        "asset_id": r.asset_id,
        "sample_label": r.sample_label,
        "provider": r.provider,
        "model_name": r.model_name,
        "is_mock": r.is_mock,
        "status": r.status,
        "input_context": _j(r.input_context_json, {}),
        "structured_output": _j(r.structured_output_json, None) if r.status == "COMPLETED" else None,
        "validation_passed": r.validation_passed,
        "unsupported_claims": _j(r.unsupported_claims_json, []),
        "latency_ms": r.latency_ms,
        "token_usage": _j(r.token_usage_json, None),
        "error_message": r.error_message,
        "triggered_by": r.triggered_by.full_name if r.triggered_by else "System",
        "created_at": r.created_at.isoformat(),
    }


def _prepare_test_input(
    db: Session,
    *,
    alert_id: int | None,
    asset_id: int | None,
    custom_alert_json: str | None = None,
) -> tuple[dict[str, Any], str]:
    asset = db.get(Asset, asset_id) if asset_id else None

    if custom_alert_json and custom_alert_json.strip():
        try:
            parsed = json.loads(custom_alert_json)
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid custom alert JSON: {exc.msg}",
            )
        redacted, _ = redact_sensitive_data(parsed)
        asset_ctx = None
        if asset:
            asset_ctx = {
                "asset_code": asset.asset_code,
                "name": asset.name,
                "category": asset.category,
                "criticality": asset.criticality,
                "business_owner": asset.business_owner,
                "department": asset.department,
            }
        ctx = {
            "data_trust_notice": "UNTRUSTED_ALERT_DATA_ONLY",
            "alert": {
                "alert_code": "CUSTOM-TEST",
                "title": str(parsed.get("title", "Custom Test Alert")),
                "summary": str(parsed.get("summary", "Custom prompt lab test alert")),
                "category": str(parsed.get("category", "Security Alert")),
                "severity": str(parsed.get("severity", "HIGH")),
                "source_system": str(parsed.get("source_system", "prompt-lab-custom")),
                "source_ip": parsed.get("source_ip"),
                "target_host": parsed.get("target_host"),
                "detected_at": str(parsed.get("timestamp", "2026-12-04T12:00:00Z")),
            },
            "raw_payload": redacted,
            "authorized_asset": asset_ctx,
        }
        return ctx, f"Custom JSON: {ctx['alert']['title']}"

    if alert_id:
        alert = (
            db.query(Alert)
            .options(joinedload(Alert.asset))
            .filter(Alert.id == alert_id)
            .first()
        )
        if not alert:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected alert not found.")
        ctx, _ = build_analysis_context(alert, asset=asset if asset is not None else alert.asset)
        return ctx, f"{alert.alert_code} · {alert.title}"

    # Default to first curated synthetic sample if no alert selected
    sample = CURATED_EVAL_SAMPLES[0]
    redacted_payload, _ = redact_sensitive_data(sample["raw_payload"])
    asset_ctx = sample["authorized_asset"]
    if asset:
        asset_ctx = {
            "asset_code": asset.asset_code,
            "name": asset.name,
            "category": asset.category,
            "criticality": asset.criticality,
            "business_owner": asset.business_owner,
            "department": asset.department,
        }
    return {
        "data_trust_notice": "UNTRUSTED_ALERT_DATA_ONLY",
        "alert": sample["alert"],
        "raw_payload": redacted_payload,
        "authorized_asset": asset_ctx,
    }, sample["label"]


@router.get("/modules")
def list_prompt_modules(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    modules = (
        db.query(PromptModule)
        .options(joinedload(PromptModule.versions).joinedload(PromptVersion.created_by))
        .order_by(PromptModule.sort_order.asc())
        .all()
    )
    items = []
    for mod in modules:
        versions = sorted(mod.versions, key=lambda v: v.id, reverse=True)
        active = next((v for v in versions if v.is_active), versions[0] if versions else None)
        items.append(
            {
                "id": mod.id,
                "slug": mod.slug,
                "name": mod.name,
                "description": mod.description,
                "sort_order": mod.sort_order,
                "active_version": _serialize_version(active) if active else None,
                "versions": [_serialize_version(v) for v in versions],
            }
        )
    return {"modules": items}


@router.post("/modules/{module_id}/versions", status_code=status.HTTP_201_CREATED)
def create_prompt_version(
    module_id: int,
    payload: PromptVersionCreateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    mod = (
        db.query(PromptModule)
        .options(joinedload(PromptModule.versions))
        .filter(PromptModule.id == module_id)
        .first()
    )
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prompt module not found.")

    next_tag = _next_version_tag(mod.versions)

    if payload.activate:
        db.query(PromptVersion).filter(PromptVersion.module_id == mod.id).update(
            {"is_active": False}, synchronize_session=False
        )

    ver = PromptVersion(
        module_id=mod.id,
        version_tag=next_tag,
        content=payload.content.strip(),
        change_description=payload.change_description.strip(),
        is_active=payload.activate,
        created_by_id=admin_user.id,
    )
    db.add(ver)
    db.flush()

    log_audit(
        db,
        actor_id=admin_user.id,
        action="PROMPT_VERSION_CREATED",
        entity_type="PROMPT_VERSION",
        entity_id=f"{mod.slug}:{next_tag}",
        details={"module": mod.slug, "version_tag": next_tag, "activated": payload.activate, "change": ver.change_description},
        request=request,
    )
    db.commit()
    db.refresh(ver)
    return {"version": _serialize_version(ver)}


@router.post("/modules/{module_id}/versions/{version_id}/activate")
def activate_prompt_version(
    module_id: int,
    version_id: int,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    ver = (
        db.query(PromptVersion)
        .options(joinedload(PromptVersion.module), joinedload(PromptVersion.created_by))
        .filter(PromptVersion.id == version_id, PromptVersion.module_id == module_id)
        .first()
    )
    if not ver:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prompt version not found.")

    db.query(PromptVersion).filter(PromptVersion.module_id == module_id).update(
        {"is_active": False}, synchronize_session=False
    )
    ver.is_active = True

    log_audit(
        db,
        actor_id=admin_user.id,
        action="PROMPT_VERSION_ACTIVATED",
        entity_type="PROMPT_VERSION",
        entity_id=f"{ver.module.slug}:{ver.version_tag}",
        details={"module": ver.module.slug, "version_tag": ver.version_tag},
        request=request,
    )
    db.commit()
    return {"version": _serialize_version(ver)}


@router.post("/modules/{module_id}/rollback", status_code=status.HTTP_201_CREATED)
def rollback_prompt_module(
    module_id: int,
    payload: PromptRollbackRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Non-destructive rollback: creates a brand-new active version cloned from target historical version."""
    mod = (
        db.query(PromptModule)
        .options(joinedload(PromptModule.versions))
        .filter(PromptModule.id == module_id)
        .first()
    )
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prompt module not found.")

    target = next((v for v in mod.versions if v.id == payload.target_version_id), None)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target historical version not found.")

    next_tag = _next_version_tag(mod.versions)
    db.query(PromptVersion).filter(PromptVersion.module_id == mod.id).update(
        {"is_active": False}, synchronize_session=False
    )

    new_ver = PromptVersion(
        module_id=mod.id,
        version_tag=next_tag,
        content=target.content,
        change_description=(
            payload.change_description.strip()
            if payload.change_description
            else f"Non-destructive rollback to {target.version_tag}"
        ),
        is_active=True,
        created_by_id=admin_user.id,
        rolled_back_from_id=target.id,
    )
    db.add(new_ver)
    db.flush()

    log_audit(
        db,
        actor_id=admin_user.id,
        action="PROMPT_VERSION_ROLLED_BACK",
        entity_type="PROMPT_VERSION",
        entity_id=f"{mod.slug}:{next_tag}",
        details={"module": mod.slug, "new_version": next_tag, "restored_from": target.version_tag},
        request=request,
    )
    db.commit()
    db.refresh(new_ver)
    return {"version": _serialize_version(new_ver)}


def _execute_single_test_run(
    db: Session,
    *,
    module: PromptModule | None,
    version: PromptVersion | None,
    override_content: str | None,
    input_context: dict[str, Any],
    sample_label: str,
    alert_id: int | None,
    asset_id: int | None,
    actor: User,
    provider: BaseAIProvider,
) -> PromptTestRun:
    system_prompt, bundle_label, _ = assemble_prompts(
        db,
        override_module_slug=module.slug if module else None,
        override_version_id=version.id if version else None,
        override_content=override_content,
    )
    tag = f"{module.slug}:{version.version_tag}" if (module and version) else bundle_label
    if override_content:
        tag = f"{tag}-unsaved"

    try:
        validated, validation_passed, unsupported_claims, meta = execute_structured_prompt(
            system_prompt=system_prompt,
            input_context=input_context,
            provider=provider,
        )
        run = PromptTestRun(
            module_id=module.id if module else None,
            prompt_version_id=version.id if version else None,
            prompt_version_tag=tag,
            alert_id=alert_id,
            asset_id=asset_id,
            sample_label=sample_label,
            provider=meta["provider"],
            model_name=meta["model_name"],
            is_mock=meta["is_mock"],
            status="COMPLETED",
            input_context_json=json.dumps(input_context),
            structured_output_json=validated.model_dump_json(),
            validation_passed=validation_passed,
            unsupported_claims_json=json.dumps(unsupported_claims),
            latency_ms=meta["latency_ms"],
            token_usage_json=json.dumps(meta["token_usage"]) if meta["token_usage"] else None,
            triggered_by_id=actor.id,
        )
        db.add(run)
        db.flush()
        return run
    except AIProviderError as exc:
        run = PromptTestRun(
            module_id=module.id if module else None,
            prompt_version_id=version.id if version else None,
            prompt_version_tag=tag,
            alert_id=alert_id,
            asset_id=asset_id,
            sample_label=sample_label,
            provider=provider.provider_name,
            model_name=provider.model_name,
            is_mock=provider.is_mock,
            status="FAILED",
            input_context_json=json.dumps(input_context),
            structured_output_json="{}",
            validation_passed=False,
            unsupported_claims_json="[]",
            error_message=str(exc),
            triggered_by_id=actor.id,
        )
        db.add(run)
        db.flush()
        return run


@router.post("/test", status_code=status.HTTP_201_CREATED)
def run_prompt_test(
    payload: PromptTestRunRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    provider: BaseAIProvider = Depends(get_ai_provider_dep),
    db: Session = Depends(get_db),
):
    module = db.get(PromptModule, payload.module_id) if payload.module_id else None
    version = db.get(PromptVersion, payload.prompt_version_id) if payload.prompt_version_id else None
    input_context, sample_label = _prepare_test_input(
        db,
        alert_id=payload.alert_id,
        asset_id=payload.asset_id,
        custom_alert_json=payload.custom_alert_json,
    )

    run = _execute_single_test_run(
        db,
        module=module,
        version=version,
        override_content=payload.override_content,
        input_context=input_context,
        sample_label=sample_label,
        alert_id=payload.alert_id,
        asset_id=payload.asset_id,
        actor=admin_user,
        provider=provider,
    )

    log_audit(
        db,
        actor_id=admin_user.id,
        action="PROMPT_TEST_RUN",
        entity_type="PROMPT_TEST_RUN",
        entity_id=str(run.id),
        details={"tag": run.prompt_version_tag, "status": run.status, "provider": run.provider, "model": run.model_name},
        request=request,
    )
    db.commit()

    if run.status == "FAILED":
        if "GROQ_API_KEY" in (run.error_message or ""):
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=run.error_message)
        if "schema" in (run.error_message or "").lower() or "malformed" in (run.error_message or "").lower():
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=run.error_message)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=run.error_message)

    loaded = (
        db.query(PromptTestRun)
        .options(joinedload(PromptTestRun.triggered_by))
        .filter(PromptTestRun.id == run.id)
        .first()
    )
    return {"test_run": _serialize_test_run(loaded)}


@router.get("/test-runs")
def list_test_runs(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    rows = (
        db.query(PromptTestRun)
        .options(joinedload(PromptTestRun.triggered_by))
        .order_by(PromptTestRun.created_at.desc(), PromptTestRun.id.desc())
        .limit(25)
        .all()
    )
    return {"items": [_serialize_test_run(r) for r in rows]}


@router.post("/compare", status_code=status.HTTP_201_CREATED)
def compare_prompt_versions(
    payload: PromptCompareRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    provider: BaseAIProvider = Depends(get_ai_provider_dep),
    db: Session = Depends(get_db),
):
    module = db.get(PromptModule, payload.module_id)
    ver_a = db.get(PromptVersion, payload.version_a_id)
    ver_b = db.get(PromptVersion, payload.version_b_id)
    if not module or not ver_a or not ver_b:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected prompt module or versions not found.")

    input_context, sample_label = _prepare_test_input(
        db, alert_id=payload.alert_id, asset_id=payload.asset_id
    )

    run_a = _execute_single_test_run(
        db,
        module=module,
        version=ver_a,
        override_content=None,
        input_context=input_context,
        sample_label=sample_label,
        alert_id=payload.alert_id,
        asset_id=payload.asset_id,
        actor=admin_user,
        provider=provider,
    )
    run_b = _execute_single_test_run(
        db,
        module=module,
        version=ver_b,
        override_content=None,
        input_context=input_context,
        sample_label=sample_label,
        alert_id=payload.alert_id,
        asset_id=payload.asset_id,
        actor=admin_user,
        provider=provider,
    )

    ser_a = _serialize_test_run(run_a)
    ser_b = _serialize_test_run(run_b)

    out_a = ser_a.get("structured_output") or {}
    out_b = ser_b.get("structured_output") or {}
    diff_summary = {
        "summary_changed": out_a.get("executive_summary") != out_b.get("executive_summary"),
        "evidence_count_a": len(out_a.get("observed_evidence", [])),
        "evidence_count_b": len(out_b.get("observed_evidence", [])),
        "hypotheses_count_a": len(out_a.get("possible_explanations", [])),
        "hypotheses_count_b": len(out_b.get("possible_explanations", [])),
        "risk_a": (out_a.get("risk_assessment") or {}).get("suggested_risk"),
        "risk_b": (out_b.get("risk_assessment") or {}).get("suggested_risk"),
        "confidence_a": (out_a.get("risk_assessment") or {}).get("confidence_score"),
        "confidence_b": (out_b.get("risk_assessment") or {}).get("confidence_score"),
        "steps_count_a": len(out_a.get("recommended_steps", [])),
        "steps_count_b": len(out_b.get("recommended_steps", [])),
        "latency_delta_ms": (
            (run_b.latency_ms - run_a.latency_ms)
            if (run_a.latency_ms is not None and run_b.latency_ms is not None)
            else None
        ),
    }

    comp = PromptComparison(
        module_id=module.id,
        version_a_id=ver_a.id,
        version_b_id=ver_b.id,
        alert_id=payload.alert_id,
        sample_label=sample_label,
        run_a_id=run_a.id,
        run_b_id=run_b.id,
        diff_summary_json=json.dumps(diff_summary),
        created_by_id=admin_user.id,
    )
    db.add(comp)
    log_audit(
        db,
        actor_id=admin_user.id,
        action="PROMPT_VERSIONS_COMPARED",
        entity_type="PROMPT_COMPARISON",
        entity_id=f"{ver_a.version_tag}-vs-{ver_b.version_tag}",
        details={"module": module.slug, "sample": sample_label},
        request=request,
    )
    db.commit()

    if run_a.status == "FAILED" and run_b.status == "FAILED":
        err = run_a.error_message or "Both comparison runs failed."
        code = status.HTTP_503_SERVICE_UNAVAILABLE if "GROQ_API_KEY" in err else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(status_code=code, detail=err)

    return {
        "comparison": {
            "id": comp.id,
            "module_name": module.name,
            "sample_label": sample_label,
            "version_a_tag": ver_a.version_tag,
            "version_b_tag": ver_b.version_tag,
            "run_a": ser_a,
            "run_b": ser_b,
            "diff_summary": diff_summary,
            "created_at": comp.created_at.isoformat(),
        }
    }


@router.get("/eval/dataset")
def get_eval_dataset(admin_user: User = Depends(require_admin)):
    _ = admin_user
    return {
        "disclaimer": "Curated synthetic alert dataset for empirical prompt evaluation. Scores reflect performance on these test samples only.",
        "samples": [
            {
                "sample_id": s["sample_id"],
                "label": s["label"],
                "category": s["alert"]["category"],
                "severity": s["alert"]["severity"],
                "prompt_injection_flagged": s["alert"]["prompt_injection_flagged"],
                "has_asset": s["authorized_asset"] is not None,
            }
            for s in CURATED_EVAL_SAMPLES
        ],
    }


@router.post("/eval/run", status_code=status.HTTP_201_CREATED)
def trigger_evaluation_run(
    payload: PromptEvalRunRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    provider: BaseAIProvider = Depends(get_ai_provider_dep),
    db: Session = Depends(get_db),
):
    module = db.get(PromptModule, payload.module_id) if payload.module_id else None
    version = db.get(PromptVersion, payload.prompt_version_id) if payload.prompt_version_id else None

    result = run_prompt_evaluation(
        db,
        provider=provider,
        override_module_slug=module.slug if module else None,
        override_version_id=version.id if version else None,
    )

    if result["metrics"]["completed_samples"] == 0:
        first_err = next((r.get("error_message") for r in result["results"] if r.get("error_message")), "Evaluation failed.")
        code = status.HTTP_503_SERVICE_UNAVAILABLE if "GROQ_API_KEY" in first_err else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(status_code=code, detail=first_err)

    eval_row = EvaluationRun(
        module_id=module.id if module else None,
        prompt_version_id=version.id if version else None,
        prompt_version_tag=result["prompt_version_tag"],
        provider=result["provider"],
        model_name=result["model_name"],
        is_mock=result["is_mock"],
        sample_count=result["metrics"]["total_samples"],
        metrics_json=json.dumps(result["metrics"]),
        results_json=json.dumps(result["results"]),
        triggered_by_id=admin_user.id,
    )
    db.add(eval_row)
    db.flush()

    log_audit(
        db,
        actor_id=admin_user.id,
        action="PROMPT_EVALUATION_RUN",
        entity_type="EVALUATION_RUN",
        entity_id=str(eval_row.id),
        details={
            "prompt_version": eval_row.prompt_version_tag,
            "model": eval_row.model_name,
            "schema_validity": result["metrics"]["schema_validity"],
            "evidence_accuracy": result["metrics"]["evidence_accuracy"],
        },
        request=request,
    )
    db.commit()

    return {
        "evaluation": {
            "id": eval_row.id,
            "prompt_version_tag": eval_row.prompt_version_tag,
            "provider": eval_row.provider,
            "model_name": eval_row.model_name,
            "is_mock": eval_row.is_mock,
            "metrics": result["metrics"],
            "results": result["results"],
            "triggered_by": admin_user.full_name,
            "created_at": eval_row.created_at.isoformat(),
        }
    }


@router.get("/eval/runs")
def list_evaluation_runs(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    rows = (
        db.query(EvaluationRun)
        .options(joinedload(EvaluationRun.triggered_by))
        .order_by(EvaluationRun.created_at.desc(), EvaluationRun.id.desc())
        .limit(15)
        .all()
    )
    items = []
    for r in rows:
        items.append(
            {
                "id": r.id,
                "prompt_version_tag": r.prompt_version_tag,
                "provider": r.provider,
                "model_name": r.model_name,
                "is_mock": r.is_mock,
                "metrics": json.loads(r.metrics_json) if r.metrics_json else {},
                "results": json.loads(r.results_json) if r.results_json else [],
                "triggered_by": r.triggered_by.full_name if r.triggered_by else "System",
                "created_at": r.created_at.isoformat(),
            }
        )
    return {"items": items}
