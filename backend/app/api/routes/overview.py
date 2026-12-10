from fastapi import APIRouter, Depends
from sqlalchemy import case
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, is_admin, pulse_tracker, scope_alert_query
from app.db.models import (
    AIAnalysis,
    Alert,
    AlertTimelineEvent,
    AnalystReview,
    InvestigationNote,
    User,
)
from app.db.session import get_db

router = APIRouter(prefix="/api", tags=["overview"])

SEVERITY_ORDER = case(
    (Alert.severity == "CRITICAL", 1),
    (Alert.severity == "HIGH", 2),
    (Alert.severity == "MEDIUM", 3),
    else_=4,
)


@router.get("/system/pulse")
def get_intelligence_pulse(current_user: User = Depends(get_current_user)):
    _ = current_user
    return pulse_tracker.snapshot()


def _build_admin_workload_snapshot(db: Session) -> list[dict]:
    analysts = (
        db.query(User)
        .filter(User.role == "ANALYST", User.is_active.is_(True))
        .order_by(User.full_name.asc())
        .all()
    )
    alerts = (
        db.query(Alert)
        .options(joinedload(Alert.reviews))
        .filter(Alert.assigned_to_id.isnot(None))
        .all()
    )
    notes_by_author: dict[int, int] = {}
    for (author_id,) in db.query(InvestigationNote.author_id).filter(InvestigationNote.author_id.isnot(None)).all():
        notes_by_author[author_id] = notes_by_author.get(author_id, 0) + 1

    ai_by_actor: dict[int, int] = {}
    for (actor_id,) in db.query(AIAnalysis.triggered_by_id).filter(AIAnalysis.triggered_by_id.isnot(None)).all():
        ai_by_actor[actor_id] = ai_by_actor.get(actor_id, 0) + 1

    approved_by_reviewer: dict[int, int] = {}
    for (rev_id,) in (
        db.query(AnalystReview.reviewer_id)
        .filter(AnalystReview.reviewer_id.isnot(None), AnalystReview.decision == "APPROVED")
        .all()
    ):
        approved_by_reviewer[rev_id] = approved_by_reviewer.get(rev_id, 0) + 1

    rows = []
    for analyst in analysts:
        assigned = [a for a in alerts if a.assigned_to_id == analyst.id]
        active = [a for a in assigned if a.status != "CLOSED"]
        unack = [a for a in active if a.acknowledged_at is None]
        investigating = [a for a in active if a.status == "INVESTIGATING"]
        pending_rev = [a for a in active if a.status == "PENDING_REVIEW"]
        escalated = [
            a
            for a in active
            if any(
                r.decision == "ESCALATED"
                for r in a.reviews[:1]
            )
        ]
        rows.append(
            {
                "analyst_id": analyst.id,
                "full_name": analyst.full_name,
                "username": analyst.username,
                "department": analyst.department,
                "active_assigned": len(active),
                "unacknowledged": len(unack),
                "investigating": len(investigating),
                "pending_review": len(pending_rev),
                "escalated": len(escalated),
                "notes_count": notes_by_author.get(analyst.id, 0),
                "ai_runs_triggered": ai_by_actor.get(analyst.id, 0),
                "approved_reviews": approved_by_reviewer.get(analyst.id, 0),
            }
        )
    return rows


@router.get("/overview")
def get_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    admin_view = is_admin(current_user)
    base_alerts = scope_alert_query(db.query(Alert), current_user)

    active_alerts = base_alerts.filter(Alert.status != "CLOSED").count()
    critical_alerts = base_alerts.filter(
        Alert.severity == "CRITICAL", Alert.status != "CLOSED"
    ).count()
    high_alerts = base_alerts.filter(
        Alert.severity == "HIGH", Alert.status != "CLOSED"
    ).count()
    pending_reviews = base_alerts.filter(Alert.status == "PENDING_REVIEW").count()
    enriched_alerts = base_alerts.filter(Alert.status == "ENRICHED").count()
    unassigned_alerts = (
        db.query(Alert)
        .filter(Alert.assigned_to_id.is_(None), Alert.status != "CLOSED")
        .count()
        if admin_view
        else 0
    )

    # Maximum 3 highest-priority open alerts requiring immediate attention within user scope
    attention_rows = (
        scope_alert_query(
            db.query(Alert).options(joinedload(Alert.asset), joinedload(Alert.assigned_to)),
            current_user,
        )
        .filter(Alert.status != "CLOSED")
        .order_by(SEVERITY_ORDER.asc(), Alert.detected_at.desc())
        .limit(3)
        .all()
    )

    attention_required = [
        {
            "id": a.id,
            "alert_code": a.alert_code,
            "title": a.title,
            "summary": a.summary,
            "severity": a.severity,
            "status": a.status,
            "is_simulated": a.is_simulated,
            "detected_at": a.detected_at.isoformat(),
            "asset": (
                {
                    "id": a.asset.id,
                    "asset_code": a.asset.asset_code,
                    "name": a.asset.name,
                    "category": a.asset.category,
                    "criticality": a.asset.criticality,
                }
                if a.asset
                else None
            ),
            "assigned_to": (
                {"id": a.assigned_to.id, "full_name": a.assigned_to.full_name}
                if a.assigned_to
                else None
            ),
        }
        for a in attention_rows
    ]

    events_q = db.query(AlertTimelineEvent).options(
        joinedload(AlertTimelineEvent.actor), joinedload(AlertTimelineEvent.alert)
    )
    if not admin_view:
        events_q = events_q.join(Alert, AlertTimelineEvent.alert_id == Alert.id).filter(
            Alert.assigned_to_id == current_user.id
        )
    recent_events = (
        events_q.order_by(AlertTimelineEvent.created_at.desc())
        .limit(10)
        .all()
    )

    recent_activity = [
        {
            "id": ev.id,
            "alert_id": ev.alert_id,
            "alert_code": ev.alert.alert_code if ev.alert else None,
            "event_type": ev.event_type,
            "title": ev.title,
            "details": ev.details,
            "actor_name": ev.actor.full_name if ev.actor else "System",
            "created_at": ev.created_at.isoformat(),
        }
        for ev in recent_events
    ]

    return {
        "scope": "ORGANIZATION" if admin_view else "ASSIGNED_ONLY",
        "metrics": {
            "active_alerts": active_alerts,
            "critical_alerts": critical_alerts,
            "high_alerts": high_alerts,
            "pending_reviews": pending_reviews,
            "enriched_alerts": enriched_alerts,
            "unassigned_alerts": unassigned_alerts,
        },
        "attention_required": attention_required,
        "recent_activity": recent_activity,
        "analyst_workload": _build_admin_workload_snapshot(db) if admin_view else None,
        "pulse": pulse_tracker.snapshot(),
    }
