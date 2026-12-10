from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import case, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import (
    assert_alert_access,
    get_current_user,
    is_admin,
    log_audit,
    notify_active_admins,
    scope_alert_query,
)
from app.api.routes.ai_analyses import serialize_analysis
from app.db.models import (
    AIAnalysis,
    Alert,
    AlertTimelineEvent,
    AnalystReview,
    Asset,
    Notification,
    User,
)
from app.db.session import get_db
from app.schemas.ai import ReviewActionRequest

router = APIRouter(prefix="/api/reviews", tags=["analyst-review"])

SEVERITY_ORDER = case(
    (Alert.severity == "CRITICAL", 1),
    (Alert.severity == "HIGH", 2),
    (Alert.severity == "MEDIUM", 3),
    else_=4,
)


def _derive_review_status(alert: Alert) -> str:
    for rev in alert.reviews:
        if rev.decision in {"APPROVED", "ESCALATED", "REANALYSIS_REQUESTED", "ACKNOWLEDGED"}:
            return rev.decision
    if alert.status == "PENDING_REVIEW":
        return "PENDING_REVIEW"
    if any(a.status == "COMPLETED" for a in alert.analyses):
        return "PENDING_REVIEW"
    return "AWAITING_ENRICHMENT"


def _serialize_review_entry(r: AnalystReview) -> dict:
    return {
        "id": r.id,
        "alert_id": r.alert_id,
        "analysis_id": r.analysis_id,
        "decision": r.decision,
        "previous_status": r.previous_status,
        "new_status": r.new_status,
        "notes": r.notes,
        "reviewer": (
            {"id": r.reviewer.id, "full_name": r.reviewer.full_name, "role": r.reviewer.role}
            if r.reviewer
            else None
        ),
        "created_at": r.created_at.isoformat(),
    }


@router.get("/queue")
def get_review_queue(
    search: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    review_status: str | None = Query(default=None),
    assigned_to_id: int | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = scope_alert_query(
        db.query(Alert).options(
            joinedload(Alert.asset),
            joinedload(Alert.assigned_to),
            joinedload(Alert.analyses).joinedload(AIAnalysis.triggered_by),
            joinedload(Alert.reviews).joinedload(AnalystReview.reviewer),
        ),
        current_user,
    )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.outerjoin(Asset).filter(
            or_(
                Alert.title.ilike(term),
                Alert.alert_code.ilike(term),
                Asset.name.ilike(term),
                Asset.asset_code.ilike(term),
            )
        )

    if severity:
        query = query.filter(Alert.severity == severity.upper())

    if is_admin(current_user) and assigned_to_id is not None:
        if assigned_to_id == 0:
            query = query.filter(Alert.assigned_to_id.is_(None))
        else:
            query = query.filter(Alert.assigned_to_id == assigned_to_id)

    alerts = query.order_by(SEVERITY_ORDER.asc(), Alert.detected_at.desc()).all()

    items = []
    for a in alerts:
        r_status = _derive_review_status(a)
        if review_status and r_status != review_status.upper():
            continue

        latest_completed = next((an for an in a.analyses if an.status == "COMPLETED"), None)
        latest_any = a.analyses[0] if a.analyses else None
        ai_status = latest_any.status if latest_any else "NOT_RUN"

        items.append(
            {
                "alert_id": a.id,
                "alert_code": a.alert_code,
                "title": a.title,
                "severity": a.severity,
                "alert_status": a.status,
                "is_simulated": a.is_simulated,
                "category": a.category,
                "asset": (
                    {"id": a.asset.id, "asset_code": a.asset.asset_code, "name": a.asset.name, "criticality": a.asset.criticality}
                    if a.asset
                    else None
                ),
                "assigned_to": (
                    {"id": a.assigned_to.id, "full_name": a.assigned_to.full_name}
                    if a.assigned_to
                    else None
                ),
                "ai_status": ai_status,
                "suggested_risk": latest_completed.suggested_risk if latest_completed else None,
                "confidence_score": latest_completed.confidence_score if latest_completed else None,
                "review_status": r_status,
                "review_count": len(a.reviews),
                "created_at": a.detected_at.isoformat(),
            }
        )

    return {"items": items, "total": len(items)}


@router.get("/{alert_id}")
def get_review_detail(
    alert_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = assert_alert_access(
        db,
        alert_id,
        current_user,
        options=[
            joinedload(Alert.asset),
            joinedload(Alert.assigned_to),
            joinedload(Alert.analyses).joinedload(AIAnalysis.triggered_by),
            joinedload(Alert.reviews).joinedload(AnalystReview.reviewer),
        ],
    )

    latest_completed = next((an for an in alert.analyses if an.status == "COMPLETED"), None)
    latest_any = alert.analyses[0] if alert.analyses else None

    return {
        "alert": {
            "id": alert.id,
            "alert_code": alert.alert_code,
            "title": alert.title,
            "summary": alert.summary,
            "category": alert.category,
            "severity": alert.severity,
            "status": alert.status,
            "is_simulated": alert.is_simulated,
            "source_system": alert.source_system,
            "source_ip": alert.source_ip,
            "target_host": alert.target_host,
            "detected_at": alert.detected_at.isoformat(),
            "asset": (
                {
                    "id": alert.asset.id,
                    "asset_code": alert.asset.asset_code,
                    "name": alert.asset.name,
                    "category": alert.asset.category,
                    "criticality": alert.asset.criticality,
                    "business_owner": alert.asset.business_owner,
                    "department": alert.asset.department,
                }
                if alert.asset
                else None
            ),
            "assigned_to": (
                {"id": alert.assigned_to.id, "full_name": alert.assigned_to.full_name}
                if alert.assigned_to
                else None
            ),
        },
        "review_status": _derive_review_status(alert),
        "latest_completed_analysis": serialize_analysis(latest_completed) if latest_completed else None,
        "latest_attempt": serialize_analysis(latest_any) if latest_any else None,
        "review_history": [_serialize_review_entry(r) for r in alert.reviews],
    }


@router.post("/{alert_id}/decision", status_code=status.HTTP_201_CREATED)
def submit_review_decision(
    alert_id: int,
    payload: ReviewActionRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = assert_alert_access(
        db,
        alert_id,
        current_user,
        options=[joinedload(Alert.analyses), joinedload(Alert.reviews)],
    )

    latest_completed = next((an for an in alert.analyses if an.status == "COMPLETED"), None)
    if payload.decision == "APPROVED" and not latest_completed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot approve AI findings before a completed AI analysis exists for this alert.",
        )

    previous_status = alert.status
    now = datetime.now(timezone.utc)

    # Human decision transitions — NEVER executes external remediation or blocking
    if payload.decision == "ACKNOWLEDGED":
        if alert.acknowledged_at is None:
            alert.acknowledged_at = now
        if alert.status == "NEW":
            alert.status = "INVESTIGATING"
    elif payload.decision == "APPROVED":
        if alert.acknowledged_at is None:
            alert.acknowledged_at = now
        alert.status = "INVESTIGATING"
    elif payload.decision == "REANALYSIS_REQUESTED":
        alert.status = "ENRICHED"
    elif payload.decision == "ESCALATED":
        if alert.acknowledged_at is None:
            alert.acknowledged_at = now
        alert.status = "INVESTIGATING"

    # Acknowledge unread notifications belonging to the acting user for this alert
    if payload.decision in {"ACKNOWLEDGED", "APPROVED", "ESCALATED"}:
        db.query(Notification).filter(
            Notification.alert_id == alert.id,
            Notification.acknowledged_at.is_(None),
            or_(Notification.user_id == current_user.id, Notification.user_id.is_(None)),
        ).update({"is_read": True, "acknowledged_at": now}, synchronize_session=False)

    review = AnalystReview(
        alert_id=alert.id,
        analysis_id=latest_completed.id if latest_completed else None,
        reviewer_id=current_user.id,
        decision=payload.decision,
        previous_status=previous_status,
        new_status=alert.status,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(review)
    db.flush()

    title_map = {
        "ACKNOWLEDGED": f"Alert acknowledged by {current_user.full_name}",
        "APPROVED": f"AI findings approved by {current_user.full_name} (human review complete)",
        "REANALYSIS_REQUESTED": f"Reanalysis requested by {current_user.full_name}",
        "ESCALATED": f"Alert escalated by {current_user.full_name}",
        "NOTE_ADDED": f"Review note added by {current_user.full_name}",
    }

    db.add(
        AlertTimelineEvent(
            alert_id=alert.id,
            actor_id=current_user.id,
            event_type=f"REVIEW_{payload.decision}",
            title=title_map[payload.decision],
            details=payload.notes.strip() if payload.notes else f"State: {previous_status} -> {alert.status}",
        )
    )

    if payload.decision == "ESCALATED":
        notify_active_admins(
            db,
            dedupe_prefix=f"escalate-{alert.id}-{review.id}-{uuid4().hex[:4]}",
            severity="HIGH" if alert.severity != "CRITICAL" else "CRITICAL",
            category="ESCALATION",
            title=f"Escalated Alert: {alert.alert_code}",
            message=f"{current_user.full_name} escalated '{alert.title}'. {payload.notes or ''}".strip(),
            target_route=f"/app/reviews?alert={alert.id}",
            alert_id=alert.id,
        )

    log_audit(
        db,
        actor_id=current_user.id,
        action=f"ANALYST_REVIEW_{payload.decision}",
        entity_type="ANALYST_REVIEW",
        entity_id=str(review.id),
        details={
            "alert_code": alert.alert_code,
            "decision": payload.decision,
            "previous_status": previous_status,
            "new_status": alert.status,
            "notes": review.notes,
        },
        request=request,
    )
    db.commit()
    db.expire_all()
    return get_review_detail(alert_id, current_user, db)
