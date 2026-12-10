import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import (
    get_current_user,
    log_audit,
    require_admin,
    validate_active_analyst,
)
from app.api.routes.auth import serialize_user
from app.core.config import settings
from app.core.security import hash_password
from app.db.models import (
    AIAnalysis,
    Alert,
    AlertTimelineEvent,
    AnalystReview,
    AuditEvent,
    InvestigationNote,
    OwnershipRoute,
    PromptModule,
    SeverityRule,
    User,
    WorkspaceSetting,
)
from app.db.session import get_db
from app.schemas.admin import (
    AIConfigUpdate,
    AdminUserCreateRequest,
    AdminUserUpdateRequest,
    OwnershipRouteCreateRequest,
    OwnershipRouteUpdateRequest,
    SeverityRuleCreateRequest,
    SeverityRuleUpdateRequest,
    WorkspaceSettingUpdate,
)
from app.services.ai.base_provider import AIProviderAPIError, AIProviderConfigError
from app.services.ai.groq_provider import GroqProvider
from app.services.rules_engine import (
    get_workspace_settings,
    resolve_effective_groq_config,
)

router = APIRouter(tags=["administration"])


def _serialize_workspace(ws: WorkspaceSetting) -> dict:
    return {
        "workspace_name": ws.workspace_name,
        "organization_name": ws.organization_name,
        "environment_label": ws.environment_label,
        "timezone": ws.timezone,
        "default_alert_page_size": ws.default_alert_page_size,
        "analysts_can_view_reports": ws.analysts_can_view_reports,
        "max_import_batch_size": ws.max_import_batch_size,
        "allow_synthetic_generation": ws.allow_synthetic_generation,
        "require_json_preview": ws.require_json_preview,
        "ai_model_override": ws.ai_model_override,
        "ai_timeout_seconds": ws.ai_timeout_seconds,
        "ai_max_retries": ws.ai_max_retries,
        "redaction_enabled": ws.redaction_enabled,
        "redact_passwords": ws.redact_passwords,
        "redact_tokens_jwt": ws.redact_tokens_jwt,
        "redact_api_keys": ws.redact_api_keys,
        "redact_cookies_sessions": ws.redact_cookies_sessions,
        "redact_inline_secrets": ws.redact_inline_secrets,
        "updated_at": ws.updated_at.isoformat(),
    }


def _serialize_severity_rule(r: SeverityRule) -> dict:
    return {
        "id": r.id,
        "name": r.name,
        "category_pattern": r.category_pattern,
        "asset_criticality": r.asset_criticality,
        "target_severity": r.target_severity,
        "priority": r.priority,
        "is_active": r.is_active,
        "description": r.description,
        "created_at": r.created_at.isoformat(),
        "updated_at": r.updated_at.isoformat(),
    }


def _serialize_routing_rule(r: OwnershipRoute) -> dict:
    return {
        "id": r.id,
        "name": r.name,
        "category_pattern": r.category_pattern,
        "min_severity": r.min_severity,
        "responsible_team": r.responsible_team,
        "default_assignee_id": r.default_assignee_id,
        "default_assignee_name": r.default_assignee.full_name if r.default_assignee else None,
        "priority": r.priority,
        "is_active": r.is_active,
        "created_at": r.created_at.isoformat(),
        "updated_at": r.updated_at.isoformat(),
    }


@router.get("/api/workspace/context")
def get_public_workspace_context(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Safe non-sensitive workspace metadata for authenticated Analysts and Admins."""
    _ = current_user
    ws = get_workspace_settings(db)
    return {
        "workspace_name": ws.workspace_name,
        "organization_name": ws.organization_name,
        "environment_label": ws.environment_label,
        "timezone": ws.timezone,
        "analysts_can_view_reports": ws.analysts_can_view_reports,
        "allow_synthetic_generation": ws.allow_synthetic_generation,
    }


# --- WORKSPACE & GENERAL SETTINGS (ADMIN ONLY) ---

@router.get("/api/admin/workspace")
def admin_get_workspace(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    ws = get_workspace_settings(db)
    return {"workspace": _serialize_workspace(ws)}


@router.patch("/api/admin/workspace")
def admin_update_workspace(
    payload: WorkspaceSettingUpdate,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    ws = get_workspace_settings(db)
    changes: dict = {}
    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            cleaned = value.strip() if isinstance(value, str) else value
            setattr(ws, field, cleaned)
            changes[field] = cleaned
    ws.updated_by_id = admin_user.id

    log_audit(
        db,
        actor_id=admin_user.id,
        action="WORKSPACE_SETTINGS_UPDATED",
        entity_type="WORKSPACE_SETTING",
        entity_id=str(ws.id),
        details=changes,
        request=request,
    )
    db.commit()
    db.refresh(ws)
    return {"workspace": _serialize_workspace(ws)}


# --- USERS & ROLES (ADMIN ONLY) ---

@router.get("/api/admin/users")
def admin_list_users(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    users = db.query(User).order_by(User.id.asc()).all()
    return {
        "users": [
            {
                **serialize_user(u),
                "created_at": u.created_at.isoformat(),
                "updated_at": u.updated_at.isoformat(),
            }
            for u in users
        ]
    }


@router.post("/api/admin/users", status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: AdminUserCreateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    clean_email = payload.email.strip().lower()
    clean_username = payload.username.strip().lower()

    if db.query(User).filter(or_(User.email.ilike(clean_email), User.username.ilike(clean_username))).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with that email or username already exists.",
        )

    user = User(
        full_name=payload.full_name.strip(),
        username=clean_username,
        email=clean_email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        department=payload.department.strip(),
        job_title=payload.job_title.strip(),
        is_active=True,
    )
    db.add(user)
    db.flush()

    log_audit(
        db,
        actor_id=admin_user.id,
        action="USER_CREATED",
        entity_type="USER",
        entity_id=str(user.id),
        details={"username": user.username, "email": user.email, "role": user.role},
        request=request,
    )
    db.commit()
    db.refresh(user)
    return {"user": {**serialize_user(user), "created_at": user.created_at.isoformat()}}


@router.patch("/api/admin/users/{user_id}")
def admin_update_user(
    user_id: int,
    payload: AdminUserUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if target.id == admin_user.id:
        if payload.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot deactivate their own active account.",
            )
        if payload.role == "ANALYST":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot demote their own role.",
            )

    changes: dict = {}
    if payload.full_name is not None:
        target.full_name = payload.full_name.strip()
        changes["full_name"] = target.full_name
    if payload.role is not None:
        target.role = payload.role
        changes["role"] = payload.role
    if payload.department is not None:
        target.department = payload.department.strip()
        changes["department"] = target.department
    if payload.job_title is not None:
        target.job_title = payload.job_title.strip()
        changes["job_title"] = target.job_title
    if payload.is_active is not None:
        target.is_active = payload.is_active
        changes["is_active"] = payload.is_active
    if payload.new_password:
        target.password_hash = hash_password(payload.new_password)
        changes["password_reset"] = True

    log_audit(
        db,
        actor_id=admin_user.id,
        action="USER_UPDATED",
        entity_type="USER",
        entity_id=str(target.id),
        details={"username": target.username, **changes},
        request=request,
    )
    db.commit()
    db.refresh(target)
    return {"user": {**serialize_user(target), "updated_at": target.updated_at.isoformat()}}


# --- ALERT INGESTION STATUS (ADMIN ONLY) ---

@router.get("/api/admin/ingestion")
def admin_get_ingestion_status(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    ws = get_workspace_settings(db)
    total_alerts = db.query(Alert).count()
    json_imported = db.query(Alert).filter(Alert.ingestion_method == "JSON_IMPORT").count()
    synthetic_alerts = db.query(Alert).filter(Alert.is_simulated.is_(True)).count()
    injection_flagged = db.query(Alert).filter(Alert.prompt_injection_flagged.is_(True)).count()
    unlinked_assets = db.query(Alert).filter(Alert.asset_id.is_(None)).count()

    return {
        "settings": {
            "max_import_batch_size": ws.max_import_batch_size,
            "allow_synthetic_generation": ws.allow_synthetic_generation,
            "require_json_preview": ws.require_json_preview,
        },
        "stats": {
            "total_alerts": total_alerts,
            "json_imported": json_imported,
            "synthetic_alerts": synthetic_alerts,
            "prompt_injection_flagged": injection_flagged,
            "unlinked_assets": unlinked_assets,
        },
        "validation_guards": [
            "Maximum payload size 500 KB per JSON upload",
            "Canonical schema validation preserving all extra fields verbatim in raw_payload_json",
            "Prompt-injection phrase detection & untrusted-data isolation",
            "Mandatory SIMULATED tagging on all synthetic alerts",
            "Zero automatic external remediation or blocking on ingest",
        ],
    }


# --- SEVERITY RULES (ADMIN ONLY) ---

@router.get("/api/admin/severity-rules")
def admin_list_severity_rules(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    rules = db.query(SeverityRule).order_by(SeverityRule.priority.asc(), SeverityRule.id.asc()).all()
    return {"rules": [_serialize_severity_rule(r) for r in rules]}


@router.post("/api/admin/severity-rules", status_code=status.HTTP_201_CREATED)
def admin_create_severity_rule(
    payload: SeverityRuleCreateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rule = SeverityRule(
        name=payload.name.strip(),
        category_pattern=payload.category_pattern.strip(),
        asset_criticality=payload.asset_criticality,
        target_severity=payload.target_severity,
        priority=payload.priority,
        is_active=payload.is_active,
        description=payload.description.strip() if payload.description else None,
        created_by_id=admin_user.id,
    )
    db.add(rule)
    db.flush()
    log_audit(
        db,
        actor_id=admin_user.id,
        action="SEVERITY_RULE_CREATED",
        entity_type="SEVERITY_RULE",
        entity_id=str(rule.id),
        details={"name": rule.name, "target_severity": rule.target_severity, "priority": rule.priority},
        request=request,
    )
    db.commit()
    db.refresh(rule)
    return {"rule": _serialize_severity_rule(rule)}


@router.patch("/api/admin/severity-rules/{rule_id}")
def admin_update_severity_rule(
    rule_id: int,
    payload: SeverityRuleUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rule = db.get(SeverityRule, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Severity rule not found.")

    changes: dict = {}
    for field, val in payload.model_dump(exclude_unset=True).items():
        if val is not None:
            cleaned = val.strip() if isinstance(val, str) else val
            setattr(rule, field, cleaned)
            changes[field] = cleaned

    log_audit(
        db,
        actor_id=admin_user.id,
        action="SEVERITY_RULE_UPDATED",
        entity_type="SEVERITY_RULE",
        entity_id=str(rule.id),
        details=changes,
        request=request,
    )
    db.commit()
    db.refresh(rule)
    return {"rule": _serialize_severity_rule(rule)}


@router.delete("/api/admin/severity-rules/{rule_id}")
def admin_delete_severity_rule(
    rule_id: int,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rule = db.get(SeverityRule, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Severity rule not found.")
    name = rule.name
    db.delete(rule)
    log_audit(
        db,
        actor_id=admin_user.id,
        action="SEVERITY_RULE_DELETED",
        entity_type="SEVERITY_RULE",
        entity_id=str(rule_id),
        details={"name": name},
        request=request,
    )
    db.commit()
    return {"message": f"Severity rule '{name}' deleted."}


# --- OWNERSHIP & ROUTING (ADMIN ONLY) ---

@router.get("/api/admin/routing-rules")
def admin_list_routing_rules(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    routes = (
        db.query(OwnershipRoute)
        .options(joinedload(OwnershipRoute.default_assignee))
        .order_by(OwnershipRoute.priority.asc(), OwnershipRoute.id.asc())
        .all()
    )
    return {"routes": [_serialize_routing_rule(r) for r in routes]}


@router.post("/api/admin/routing-rules", status_code=status.HTTP_201_CREATED)
def admin_create_routing_rule(
    payload: OwnershipRouteCreateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if payload.default_assignee_id is not None:
        validate_active_analyst(db, payload.default_assignee_id)

    route = OwnershipRoute(
        name=payload.name.strip(),
        category_pattern=payload.category_pattern.strip(),
        min_severity=payload.min_severity,
        responsible_team=payload.responsible_team.strip(),
        default_assignee_id=payload.default_assignee_id,
        priority=payload.priority,
        is_active=payload.is_active,
        created_by_id=admin_user.id,
    )
    db.add(route)
    db.flush()
    log_audit(
        db,
        actor_id=admin_user.id,
        action="OWNERSHIP_ROUTE_CREATED",
        entity_type="OWNERSHIP_ROUTE",
        entity_id=str(route.id),
        details={"name": route.name, "team": route.responsible_team},
        request=request,
    )
    db.commit()
    loaded = (
        db.query(OwnershipRoute)
        .options(joinedload(OwnershipRoute.default_assignee))
        .filter(OwnershipRoute.id == route.id)
        .first()
    )
    return {"route": _serialize_routing_rule(loaded)}


@router.patch("/api/admin/routing-rules/{route_id}")
def admin_update_routing_rule(
    route_id: int,
    payload: OwnershipRouteUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    route = db.get(OwnershipRoute, route_id)
    if not route:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routing policy not found.")

    changes: dict = {}
    data = payload.model_dump(exclude_unset=True)
    for field, val in data.items():
        if field == "default_assignee_id":
            if val is not None:
                validate_active_analyst(db, val)
            route.default_assignee_id = val
            changes[field] = val
        elif val is not None:
            cleaned = val.strip() if isinstance(val, str) else val
            setattr(route, field, cleaned)
            changes[field] = cleaned

    log_audit(
        db,
        actor_id=admin_user.id,
        action="OWNERSHIP_ROUTE_UPDATED",
        entity_type="OWNERSHIP_ROUTE",
        entity_id=str(route.id),
        details=changes,
        request=request,
    )
    db.commit()
    loaded = (
        db.query(OwnershipRoute)
        .options(joinedload(OwnershipRoute.default_assignee))
        .filter(OwnershipRoute.id == route.id)
        .first()
    )
    return {"route": _serialize_routing_rule(loaded)}


@router.delete("/api/admin/routing-rules/{route_id}")
def admin_delete_routing_rule(
    route_id: int,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    route = db.get(OwnershipRoute, route_id)
    if not route:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routing policy not found.")
    name = route.name
    db.delete(route)
    log_audit(
        db,
        actor_id=admin_user.id,
        action="OWNERSHIP_ROUTE_DELETED",
        entity_type="OWNERSHIP_ROUTE",
        entity_id=str(route_id),
        details={"name": name},
        request=request,
    )
    db.commit()
    return {"message": f"Routing policy '{name}' deleted."}


# --- GROQ AI CONFIGURATION & DATA PROTECTION (ADMIN ONLY) ---

@router.get("/api/admin/ai-config")
def admin_get_ai_config(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    cfg = resolve_effective_groq_config(db)
    modules_count = db.query(PromptModule).count()
    completed_runs = db.query(AIAnalysis).filter(AIAnalysis.status == "COMPLETED").count()
    failed_runs = db.query(AIAnalysis).filter(AIAnalysis.status == "FAILED").count()
    return {
        **cfg,
        "key_storage_notice": "GROQ_API_KEY is stored exclusively server-side in backend/.env and is never exposed to browsers or logs.",
        "prompt_modules_count": modules_count,
        "completed_analyses": completed_runs,
        "failed_analyses": failed_runs,
    }


@router.patch("/api/admin/ai-config")
def admin_update_ai_config(
    payload: AIConfigUpdate,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    ws = get_workspace_settings(db)
    changes: dict = {}
    if payload.groq_model is not None:
        ws.ai_model_override = payload.groq_model.strip()
        changes["groq_model"] = ws.ai_model_override
    if payload.ai_timeout_seconds is not None:
        ws.ai_timeout_seconds = payload.ai_timeout_seconds
        changes["ai_timeout_seconds"] = ws.ai_timeout_seconds
    if payload.ai_max_retries is not None:
        ws.ai_max_retries = payload.ai_max_retries
        changes["ai_max_retries"] = ws.ai_max_retries
    ws.updated_by_id = admin_user.id

    log_audit(
        db,
        actor_id=admin_user.id,
        action="AI_CONFIG_UPDATED",
        entity_type="AI_CONFIG",
        entity_id="groq",
        details=changes,
        request=request,
    )
    db.commit()
    return admin_get_ai_config(admin_user, db)


@router.post("/api/admin/ai-config/test")
def admin_test_groq_connection(
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    cfg = resolve_effective_groq_config(db)
    provider = GroqProvider(
        api_key=settings.groq_api_key,
        model_name=cfg["model_name"],
        max_retries=0,
    )
    try:
        res = provider.complete_json(
            system_prompt='Respond strictly with valid JSON: {"status": "ok"}',
            user_prompt="Health check. Return JSON {\"status\": \"ok\"}.",
            timeout_seconds=min(20, cfg["timeout_seconds"]),
        )
        log_audit(
            db,
            actor_id=admin_user.id,
            action="GROQ_CONNECTION_TEST_PASSED",
            entity_type="AI_CONFIG",
            entity_id=cfg["model_name"],
            details={"latency_ms": res.latency_ms},
            request=request,
        )
        db.commit()
        return {
            "ok": True,
            "provider": "groq",
            "model_name": cfg["model_name"],
            "latency_ms": res.latency_ms,
            "message": f"Groq API responded cleanly using '{cfg['model_name']}' ({res.latency_ms} ms).",
        }
    except (AIProviderConfigError, AIProviderAPIError) as exc:
        log_audit(
            db,
            actor_id=admin_user.id,
            action="GROQ_CONNECTION_TEST_FAILED",
            entity_type="AI_CONFIG",
            entity_id=cfg["model_name"],
            details={"error": str(exc)},
            request=request,
        )
        db.commit()
        return {
            "ok": False,
            "provider": "groq",
            "model_name": cfg["model_name"],
            "latency_ms": None,
            "message": str(exc),
        }


@router.get("/api/admin/data-protection")
def admin_get_data_protection(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    ws = get_workspace_settings(db)
    total_redacted = db.query(func.coalesce(func.sum(AIAnalysis.redacted_fields_count), 0)).scalar() or 0
    return {
        "settings": {
            "redaction_enabled": ws.redaction_enabled,
            "redact_passwords": ws.redact_passwords,
            "redact_tokens_jwt": ws.redact_tokens_jwt,
            "redact_api_keys": ws.redact_api_keys,
            "redact_cookies_sessions": ws.redact_cookies_sessions,
            "redact_inline_secrets": ws.redact_inline_secrets,
        },
        "total_secrets_redacted": int(total_redacted),
        "categories": [
            {
                "key": "redact_passwords",
                "label": "Passwords & Credentials",
                "description": "Fields matching password, passwd, pwd, credential, or inline password= values.",
            },
            {
                "key": "redact_tokens_jwt",
                "label": "Authentication Tokens & JWTs",
                "description": "Authorization headers, Bearer tokens, and signed JWT strings (eyJ...).",
            },
            {
                "key": "redact_api_keys",
                "label": "API Keys & Cloud Access Keys",
                "description": "api_key, secret, private_key, client_secret, gsk_..., sk-..., and AKIA... patterns.",
            },
            {
                "key": "redact_cookies_sessions",
                "label": "Cookies & Session Identifiers",
                "description": "Cookie headers and session_id / session_token keys.",
            },
            {
                "key": "redact_inline_secrets",
                "label": "Inline Secret Patterns in Text",
                "description": "Scans free-text summaries and log strings for embedded tokens or credentials.",
            },
        ],
        "preservation_guarantee": "Redaction is applied exclusively to a deep copy before Groq AI analysis. Original raw_payload_json stored on Alert records is never modified.",
    }


# --- IMMUTABLE AUDIT HISTORY (ADMIN ONLY, STRICTLY READ-ONLY) ---

@router.get("/api/admin/audit")
def admin_list_audit_events(
    search: str | None = Query(default=None),
    action: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    actor_id: int | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    query = db.query(AuditEvent).options(joinedload(AuditEvent.actor))

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.outerjoin(User).filter(
            or_(
                AuditEvent.action.ilike(term),
                AuditEvent.entity_type.ilike(term),
                AuditEvent.entity_id.ilike(term),
                AuditEvent.details_json.ilike(term),
                User.full_name.ilike(term),
                User.username.ilike(term),
            )
        )

    if action:
        query = query.filter(AuditEvent.action == action)
    if entity_type:
        query = query.filter(AuditEvent.entity_type == entity_type)
    if actor_id is not None:
        query = query.filter(AuditEvent.actor_id == actor_id)
    if date_from:
        try:
            dt_f = datetime.fromisoformat(date_from.replace("Z", "+00:00"))
            query = query.filter(AuditEvent.created_at >= dt_f)
        except ValueError:
            pass
    if date_to:
        try:
            dt_t = datetime.fromisoformat(date_to.replace("Z", "+00:00"))
            query = query.filter(AuditEvent.created_at <= dt_t)
        except ValueError:
            pass

    total = query.count()
    rows = (
        query.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    actions = [r[0] for r in db.query(AuditEvent.action).distinct().order_by(AuditEvent.action.asc()).all() if r[0]]
    entity_types = [
        r[0] for r in db.query(AuditEvent.entity_type).distinct().order_by(AuditEvent.entity_type.asc()).all() if r[0]
    ]

    items = []
    for ev in rows:
        try:
            details = json.loads(ev.details_json) if ev.details_json else {}
        except json.JSONDecodeError:
            details = {"raw": ev.details_json}
        items.append(
            {
                "id": ev.id,
                "action": ev.action,
                "entity_type": ev.entity_type,
                "entity_id": ev.entity_id,
                "details": details,
                "ip_address": ev.ip_address,
                "actor": (
                    {"id": ev.actor.id, "full_name": ev.actor.full_name, "username": ev.actor.username, "role": ev.actor.role}
                    if ev.actor
                    else None
                ),
                "created_at": ev.created_at.isoformat(),
            }
        )

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "available_actions": actions,
        "available_entity_types": entity_types,
    }


# --- ADMIN ANALYST OVERSIGHT & ACCOUNTABILITY (ADMIN ONLY, 100% DB-BACKED) ---

def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _minutes_between(start: datetime | None, end: datetime | None) -> float | None:
    if not start or not end:
        return None
    diff = (_ensure_utc(end) - _ensure_utc(start)).total_seconds() / 60.0
    if diff < 0:
        return None
    return round(diff, 1)


@router.get("/api/admin/oversight")
def admin_get_analyst_oversight(
    analyst_id: int | None = Query(default=None),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Organisation-wide supervisor oversight calculated strictly from persisted
    alerts, investigation notes, AI analyses, analyst reviews, and timestamps.
    Never invents performance scores or claims unrecorded work.
    """
    _ = admin_user
    now = datetime.now(timezone.utc)

    analysts = (
        db.query(User)
        .filter(User.role == "ANALYST", User.is_active.is_(True))
        .order_by(User.full_name.asc())
        .all()
    )

    alerts = (
        db.query(Alert)
        .options(
            joinedload(Alert.asset),
            joinedload(Alert.assigned_to),
            joinedload(Alert.notes).joinedload(InvestigationNote.author),
            joinedload(Alert.analyses).joinedload(AIAnalysis.triggered_by),
            joinedload(Alert.reviews).joinedload(AnalystReview.reviewer),
        )
        .order_by(Alert.detected_at.desc())
        .all()
    )

    all_notes = (
        db.query(InvestigationNote)
        .options(joinedload(InvestigationNote.author), joinedload(InvestigationNote.alert))
        .order_by(InvestigationNote.created_at.desc())
        .all()
    )
    all_reviews = (
        db.query(AnalystReview)
        .options(joinedload(AnalystReview.reviewer), joinedload(AnalystReview.alert))
        .order_by(AnalystReview.created_at.desc())
        .all()
    )
    all_analyses = (
        db.query(AIAnalysis)
        .options(joinedload(AIAnalysis.triggered_by), joinedload(AIAnalysis.alert))
        .order_by(AIAnalysis.created_at.desc())
        .all()
    )
    admin_timeline_events = (
        db.query(AlertTimelineEvent)
        .options(joinedload(AlertTimelineEvent.actor), joinedload(AlertTimelineEvent.alert))
        .filter(
            AlertTimelineEvent.event_type.in_(
                [
                    "ALERT_IMPORTED",
                    "SYNTHETIC_GENERATED",
                    "ALERT_ASSIGNED",
                    "ALERT_EDITED",
                    "ADMIN_REEVALUATION_COMPLETED",
                    "ADMIN_REEVALUATION_FAILED",
                ]
            )
        )
        .order_by(AlertTimelineEvent.created_at.desc())
        .limit(40)
        .all()
    )

    def _is_escalated(a: Alert) -> bool:
        return bool(a.reviews) and a.reviews[0].decision == "ESCALATED"

    def _latest_review_decision(a: Alert) -> str | None:
        return a.reviews[0].decision if a.reviews else None

    sev_rank_map = {"CRITICAL": 1, "HIGH": 2, "MEDIUM": 3, "LOW": 4}

    # Global oversight summary counters
    open_alerts = [a for a in alerts if a.status != "CLOSED"]
    unassigned_open = [a for a in open_alerts if a.assigned_to_id is None]
    assigned_open = [a for a in open_alerts if a.assigned_to_id is not None]
    unack_assigned = [a for a in assigned_open if a.acknowledged_at is None]
    investigating_open = [a for a in open_alerts if a.status == "INVESTIGATING"]
    pending_review_open = [a for a in open_alerts if a.status == "PENDING_REVIEW"]
    escalated_open = [a for a in open_alerts if _is_escalated(a)]
    closed_alerts = [a for a in alerts if a.status == "CLOSED"]
    approved_reviews_total = sum(1 for r in all_reviews if r.decision == "APPROVED")

    # Per-Analyst factual workload & activity breakdown
    analyst_rows = []
    for analyst in analysts:
        assigned = [a for a in alerts if a.assigned_to_id == analyst.id]
        active = [a for a in assigned if a.status != "CLOSED"]
        unack = [a for a in active if a.acknowledged_at is None]
        investigating = [a for a in active if a.status == "INVESTIGATING"]
        pending_rev = [a for a in active if a.status == "PENDING_REVIEW"]
        escalated = [a for a in active if _is_escalated(a)]
        closed = [a for a in assigned if a.status == "CLOSED"]

        authored_notes = [n for n in all_notes if n.author_id == analyst.id]
        triggered_ai = [an for an in all_analyses if an.triggered_by_id == analyst.id]
        reviewed_entries = [r for r in all_reviews if r.reviewer_id == analyst.id]
        approved_entries = [r for r in reviewed_entries if r.decision == "APPROVED"]

        detect_to_ack_vals = [
            m
            for a in assigned
            if (m := _minutes_between(a.detected_at, a.acknowledged_at)) is not None
        ]
        assign_to_ack_vals = [
            m
            for a in assigned
            if (m := _minutes_between(a.assigned_at, a.acknowledged_at)) is not None
        ]

        activity_timestamps: list[datetime] = []
        if authored_notes:
            activity_timestamps.append(_ensure_utc(authored_notes[0].created_at))
        if triggered_ai:
            activity_timestamps.append(_ensure_utc(triggered_ai[0].created_at))
        if reviewed_entries:
            activity_timestamps.append(_ensure_utc(reviewed_entries[0].created_at))
        latest_activity = max(activity_timestamps).isoformat() if activity_timestamps else None

        analyst_rows.append(
            {
                "analyst": serialize_user(analyst),
                "assigned_total": len(assigned),
                "active_assigned": len(active),
                "unacknowledged_count": len(unack),
                "investigating_count": len(investigating),
                "pending_review_count": len(pending_rev),
                "escalated_count": len(escalated),
                "closed_count": len(closed),
                "notes_authored_count": len(authored_notes),
                "ai_analyses_triggered_count": len(triggered_ai),
                "approved_reviews_count": len(approved_entries),
                "total_review_decisions_count": len(reviewed_entries),
                "avg_detect_to_ack_minutes": (
                    round(sum(detect_to_ack_vals) / len(detect_to_ack_vals), 1)
                    if detect_to_ack_vals
                    else None
                ),
                "avg_assign_to_ack_minutes": (
                    round(sum(assign_to_ack_vals) / len(assign_to_ack_vals), 1)
                    if assign_to_ack_vals
                    else None
                ),
                "latest_activity_at": latest_activity,
            }
        )

    # Unassigned open alerts queue
    unassigned_queue = [
        {
            "id": a.id,
            "alert_code": a.alert_code,
            "title": a.title,
            "severity": a.severity,
            "status": a.status,
            "category": a.category,
            "is_simulated": a.is_simulated,
            "asset_name": a.asset.name if a.asset else None,
            "detected_at": a.detected_at.isoformat(),
            "elapsed_since_detection_minutes": _minutes_between(a.detected_at, now),
        }
        for a in sorted(
            unassigned_open,
            key=lambda x: (sev_rank_map.get(x.severity, 9), _ensure_utc(x.detected_at)),
        )
    ]

    # Active assigned alerts with full timing & progress indicators
    filtered_assigned = (
        [a for a in assigned_open if a.assigned_to_id == analyst_id]
        if analyst_id is not None
        else assigned_open
    )
    outstanding_assignments = [
        {
            "id": a.id,
            "alert_code": a.alert_code,
            "title": a.title,
            "severity": a.severity,
            "status": a.status,
            "category": a.category,
            "is_simulated": a.is_simulated,
            "asset_name": a.asset.name if a.asset else None,
            "assigned_to": (
                {"id": a.assigned_to.id, "full_name": a.assigned_to.full_name, "username": a.assigned_to.username}
                if a.assigned_to
                else None
            ),
            "detected_at": a.detected_at.isoformat(),
            "assigned_at": a.assigned_at.isoformat() if a.assigned_at else None,
            "acknowledged_at": a.acknowledged_at.isoformat() if a.acknowledged_at else None,
            "elapsed_since_detection_minutes": _minutes_between(a.detected_at, now),
            "elapsed_since_assignment_minutes": _minutes_between(a.assigned_at, now),
            "detect_to_ack_minutes": _minutes_between(a.detected_at, a.acknowledged_at),
            "assign_to_ack_minutes": _minutes_between(a.assigned_at, a.acknowledged_at),
            "notes_count": len(a.notes),
            "ai_runs_count": len(a.analyses),
            "latest_review_decision": _latest_review_decision(a),
            "is_escalated": _is_escalated(a),
            "metadata_edited": bool(a.metadata_edited),
            "last_edited_at": a.last_edited_at.isoformat() if a.last_edited_at else None,
        }
        for a in sorted(
            filtered_assigned,
            key=lambda x: (
                0 if _is_escalated(x) else 1,
                0 if x.acknowledged_at is None else 1,
                sev_rank_map.get(x.severity, 9),
                _ensure_utc(x.detected_at),
            ),
        )
    ]

    # Recent verified work log (notes, review decisions, AI analyses triggered)
    recent_work: list[dict] = []
    for n in all_notes[:20]:
        if analyst_id is not None and n.author_id != analyst_id:
            continue
        recent_work.append(
            {
                "kind": "NOTE",
                "id": f"note-{n.id}",
                "alert_id": n.alert_id,
                "alert_code": n.alert.alert_code if n.alert else None,
                "alert_title": n.alert.title if n.alert else None,
                "actor_name": n.author.full_name if n.author else "Unknown",
                "actor_role": n.author.role if n.author else "ANALYST",
                "summary": n.content[:220],
                "created_at": n.created_at.isoformat(),
            }
        )
    for r in all_reviews[:20]:
        if analyst_id is not None and r.reviewer_id != analyst_id:
            continue
        recent_work.append(
            {
                "kind": "REVIEW",
                "id": f"review-{r.id}",
                "alert_id": r.alert_id,
                "alert_code": r.alert.alert_code if r.alert else None,
                "alert_title": r.alert.title if r.alert else None,
                "actor_name": r.reviewer.full_name if r.reviewer else "Unknown",
                "actor_role": r.reviewer.role if r.reviewer else "ANALYST",
                "summary": f"Decision: {r.decision}" + (f" — {r.notes[:160]}" if r.notes else ""),
                "created_at": r.created_at.isoformat(),
            }
        )
    for an in all_analyses[:20]:
        if analyst_id is not None and an.triggered_by_id != analyst_id:
            continue
        recent_work.append(
            {
                "kind": "AI_ANALYSIS",
                "id": f"ai-{an.id}",
                "alert_id": an.alert_id,
                "alert_code": an.alert.alert_code if an.alert else None,
                "alert_title": an.alert.title if an.alert else None,
                "actor_name": an.triggered_by.full_name if an.triggered_by else "System",
                "actor_role": an.triggered_by.role if an.triggered_by else "SYSTEM",
                "summary": (
                    f"{an.provider.upper()} ({an.model_name}) · {an.status}"
                    + (f" · Suggested risk: {an.suggested_risk}" if an.suggested_risk else "")
                ),
                "created_at": an.created_at.isoformat(),
            }
        )
    timeline_kind_map = {
        "ALERT_IMPORTED": "CREATED",
        "SYNTHETIC_GENERATED": "CREATED",
        "ALERT_ASSIGNED": "ASSIGNMENT",
        "ALERT_EDITED": "EDIT",
        "ADMIN_REEVALUATION_COMPLETED": "REEVALUATION",
        "ADMIN_REEVALUATION_FAILED": "REEVALUATION",
    }
    for ev in admin_timeline_events:
        if analyst_id is not None and (not ev.alert or ev.alert.assigned_to_id != analyst_id):
            continue
        recent_work.append(
            {
                "kind": timeline_kind_map.get(ev.event_type, "ASSIGNMENT"),
                "id": f"tl-{ev.id}",
                "alert_id": ev.alert_id,
                "alert_code": ev.alert.alert_code if ev.alert else None,
                "alert_title": ev.alert.title if ev.alert else None,
                "actor_name": ev.actor.full_name if ev.actor else "System",
                "actor_role": ev.actor.role if ev.actor else "SYSTEM",
                "summary": f"{ev.title}" + (f" — {ev.details[:180]}" if ev.details else ""),
                "created_at": ev.created_at.isoformat(),
            }
        )

    recent_work.sort(key=lambda item: item["created_at"], reverse=True)

    return {
        "generated_at": now.isoformat(),
        "summary": {
            "total_alerts": len(alerts),
            "open_alerts": len(open_alerts),
            "unassigned_alerts": len(unassigned_open),
            "unacknowledged_assigned_alerts": len(unack_assigned),
            "investigating_alerts": len(investigating_open),
            "pending_review_alerts": len(pending_review_open),
            "escalated_alerts": len(escalated_open),
            "approved_reviews_count": approved_reviews_total,
            "closed_alerts": len(closed_alerts),
            "active_analysts_count": len(analysts),
        },
        "analysts": analyst_rows,
        "unassigned_alerts": unassigned_queue,
        "outstanding_assignments": outstanding_assignments,
        "recent_analyst_work": recent_work[:40],
    }
