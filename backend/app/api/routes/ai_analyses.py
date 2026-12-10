import json
import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import (
    assert_alert_access,
    get_current_user,
    is_admin,
    pulse_tracker,
)
from app.core.config import settings
from app.db.models import AIAnalysis, Alert, PromptModule, User
from app.db.session import get_db
from app.schemas.common import AlertReevaluateRequest
from app.services.ai.base_provider import (
    AIProviderAPIError,
    AIProviderConfigError,
    AIProviderMalformedOutputError,
    BaseAIProvider,
)
from app.services.ai.enrichment_pipeline import (
    DuplicateEnrichmentError,
    run_alert_enrichment,
)
from app.services.ai.groq_provider import GroqProvider
from app.services.rules_engine import resolve_effective_groq_config

router = APIRouter(prefix="/api", tags=["ai-analyses"])

# Sliding-window rate limit for expensive AI calls (15 per 60s per user)
_RATE_WINDOW_SECONDS = 60.0
_MAX_CALLS_PER_WINDOW = 15
_USER_CALL_TIMESTAMPS: dict[int, list[float]] = defaultdict(list)


def _check_ai_rate_limit(user_id: int) -> None:
    now = time.monotonic()
    recent = [ts for ts in _USER_CALL_TIMESTAMPS[user_id] if now - ts < _RATE_WINDOW_SECONDS]
    if len(recent) >= _MAX_CALLS_PER_WINDOW:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="AI enrichment rate limit reached. Wait a moment before running another analysis.",
        )
    recent.append(now)
    _USER_CALL_TIMESTAMPS[user_id] = recent


def get_ai_provider_dep(db: Session = Depends(get_db)) -> BaseAIProvider:
    cfg = resolve_effective_groq_config(db)
    return GroqProvider(
        api_key=settings.groq_api_key,
        model_name=cfg["model_name"],
        max_retries=cfg["max_retries"],
    )


def serialize_analysis(a: AIAnalysis, include_alert: bool = False) -> dict:
    def _safe_json(raw: str | None, fallback):
        if not raw:
            return fallback
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return fallback

    data = {
        "id": a.id,
        "alert_id": a.alert_id,
        "status": a.status,
        "provider": a.provider,
        "model_name": a.model_name,
        "prompt_version": a.prompt_version,
        "prompt_snapshot": _safe_json(a.prompt_snapshot_json, {}),
        "input_context": _safe_json(a.input_context_json, {}),
        "structured_output": _safe_json(a.structured_output_json, None) if a.status == "COMPLETED" else None,
        "suggested_risk": a.suggested_risk,
        "confidence_score": a.confidence_score,
        "token_usage": _safe_json(a.token_usage_json, None),
        "latency_ms": a.latency_ms,
        "validation_passed": a.validation_passed,
        "unsupported_claims": _safe_json(a.unsupported_claims_json, []),
        "redacted_fields_count": a.redacted_fields_count,
        "is_mock": a.is_mock,
        "error_message": a.error_message,
        "triggered_by": (
            {"id": a.triggered_by.id, "full_name": a.triggered_by.full_name, "role": a.triggered_by.role}
            if a.triggered_by
            else None
        ),
        "created_at": a.created_at.isoformat(),
    }
    if include_alert and a.alert:
        data["alert"] = {
            "id": a.alert.id,
            "alert_code": a.alert.alert_code,
            "title": a.alert.title,
            "severity": a.alert.severity,
            "status": a.alert.status,
            "category": a.alert.category,
            "is_simulated": a.alert.is_simulated,
            "asset_name": a.alert.asset.name if a.alert.asset else None,
        }
    return data


@router.get("/ai/status")
def get_ai_provider_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ = current_user
    cfg = resolve_effective_groq_config(db)
    modules_count = db.query(PromptModule).count()
    return {
        "provider": "groq",
        "model_name": cfg["model_name"],
        "api_key_configured": cfg["api_key_configured"],
        "timeout_seconds": cfg["timeout_seconds"],
        "max_retries": cfg["max_retries"],
        "prompt_modules_count": modules_count,
        "pulse": pulse_tracker.snapshot(),
    }


@router.post("/alerts/{alert_id}/enrich", status_code=status.HTTP_201_CREATED)
def enrich_alert(
    alert_id: int,
    request: Request,
    current_user: User = Depends(get_current_user),
    provider: BaseAIProvider = Depends(get_ai_provider_dep),
    db: Session = Depends(get_db),
):
    if current_user.role != "ANALYST":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="AI enrichment through the investigation workflow can only be initiated by the assigned Analyst. Administrators may inspect completed analyses for oversight.",
        )
    assert_alert_access(db, alert_id, current_user)
    _check_ai_rate_limit(current_user.id)
    try:
        analysis = run_alert_enrichment(
            db,
            alert_id=alert_id,
            actor=current_user,
            provider=provider,
            request=request,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except DuplicateEnrichmentError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    except AIProviderConfigError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    except AIProviderMalformedOutputError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except AIProviderAPIError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))

    loaded = (
        db.query(AIAnalysis)
        .options(joinedload(AIAnalysis.triggered_by), joinedload(AIAnalysis.alert).joinedload(Alert.asset))
        .filter(AIAnalysis.id == analysis.id)
        .first()
    )
    return {"analysis": serialize_analysis(loaded, include_alert=True)}


@router.post("/alerts/{alert_id}/reevaluate", status_code=status.HTTP_201_CREATED)
def admin_reevaluate_alert(
    alert_id: int,
    payload: AlertReevaluateRequest | None = None,
    current_user: User = Depends(get_current_user),
):
    """
    Disabled in the normal alert workflow: Analysts initiate first-time AI
    enrichment and reanalysis on assigned alerts, while Administrators retain
    read-only oversight of completed analyses.
    """
    _ = (alert_id, payload, current_user)
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Administrators cannot initiate new AI enrichment or re-evaluation from the normal alert workflow. Assigned Analysts run enrichment and reanalysis, while Administrators inspect completed analyses for oversight.",
    )


@router.get("/alerts/{alert_id}/analyses")
def list_alert_analyses(
    alert_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = assert_alert_access(db, alert_id, current_user)

    rows = (
        db.query(AIAnalysis)
        .options(joinedload(AIAnalysis.triggered_by))
        .filter(AIAnalysis.alert_id == alert_id)
        .order_by(AIAnalysis.created_at.desc(), AIAnalysis.id.desc())
        .all()
    )
    return {
        "alert_id": alert_id,
        "alert_code": alert.alert_code,
        "items": [serialize_analysis(a) for a in rows],
        "total": len(rows),
    }


@router.get("/analyses")
def list_all_analyses(
    status_filter: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(AIAnalysis).options(
        joinedload(AIAnalysis.triggered_by),
        joinedload(AIAnalysis.alert).joinedload(Alert.asset),
    )
    if not is_admin(current_user):
        query = query.join(Alert, AIAnalysis.alert_id == Alert.id).filter(
            Alert.assigned_to_id == current_user.id
        )
    if status_filter:
        query = query.filter(AIAnalysis.status == status_filter.upper())

    total = query.count()
    rows = (
        query.order_by(AIAnalysis.created_at.desc(), AIAnalysis.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [serialize_analysis(a, include_alert=True) for a in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }
