from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import OwnershipRoute, SeverityRule, User, WorkspaceSetting

SEVERITY_LEVEL_RANK = {
    "LOW": 1,
    "MEDIUM": 2,
    "HIGH": 3,
    "CRITICAL": 4,
}


def get_workspace_settings(db: Session) -> WorkspaceSetting:
    row = db.query(WorkspaceSetting).first()
    if not row:
        row = WorkspaceSetting(
            ai_timeout_seconds=settings.ai_timeout_seconds,
            ai_max_retries=settings.ai_max_retries,
        )
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def resolve_effective_groq_config(db: Session) -> dict:
    ws = get_workspace_settings(db)
    model_name = (ws.ai_model_override or settings.groq_model or "").strip()
    return {
        "provider": "groq",
        "model_name": model_name,
        "env_default_model": settings.groq_model,
        "model_override": ws.ai_model_override,
        "timeout_seconds": ws.ai_timeout_seconds,
        "max_retries": ws.ai_max_retries,
        "api_key_configured": bool(settings.groq_api_key.strip()),
    }


def _pattern_matches(pattern: str, value: str) -> bool:
    clean = pattern.strip()
    if clean == "*" or clean.lower() == "all":
        return True
    return clean.lower() in value.lower()


def evaluate_severity_rules(
    db: Session,
    *,
    category: str,
    base_severity: str,
    asset_criticality: str | None,
) -> tuple[str, str | None]:
    """
    Applies active Administrator-configured SeverityRules in priority order.
    Rule-based severity is authoritative and never silently overridden by AI.
    Returns (resolved_severity, matched_rule_name).
    """
    rules = (
        db.query(SeverityRule)
        .filter(SeverityRule.is_active.is_(True))
        .order_by(SeverityRule.priority.asc(), SeverityRule.id.asc())
        .all()
    )

    for rule in rules:
        if not _pattern_matches(rule.category_pattern, category):
            continue
        if rule.asset_criticality != "ANY":
            if not asset_criticality or asset_criticality.upper() != rule.asset_criticality.upper():
                continue
        return rule.target_severity, rule.name

    return base_severity, None


def evaluate_ownership_routing(
    db: Session,
    *,
    category: str,
    severity: str,
    fallback_team: str,
) -> tuple[str, int | None, str | None]:
    """
    Applies active Administrator-configured OwnershipRoutes in priority order.
    Returns (responsible_team, default_assignee_id, matched_route_name).
    """
    routes = (
        db.query(OwnershipRoute)
        .filter(OwnershipRoute.is_active.is_(True))
        .order_by(OwnershipRoute.priority.asc(), OwnershipRoute.id.asc())
        .all()
    )

    sev_rank = SEVERITY_LEVEL_RANK.get(severity.upper(), 1)
    for route in routes:
        if not _pattern_matches(route.category_pattern, category):
            continue
        min_rank = SEVERITY_LEVEL_RANK.get(route.min_severity.upper(), 1)
        if sev_rank < min_rank:
            continue
        assignee_id: int | None = None
        if route.default_assignee_id is not None:
            candidate = db.get(User, route.default_assignee_id)
            if candidate and candidate.is_active and candidate.role == "ANALYST":
                assignee_id = candidate.id
        return route.responsible_team, assignee_id, route.name

    return fallback_team, None, None
