from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, case, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, is_admin
from app.db.models import Alert, Notification, User
from app.db.session import get_db

router = APIRouter(prefix="/api/notifications", tags=["notifications"])

SEVERITY_PRIORITY = case(
    (Notification.severity == "CRITICAL", 1),
    (Notification.severity == "HIGH", 2),
    (Notification.severity == "MEDIUM", 3),
    else_=4,
)


def _serialize_notification(n: Notification, alert: Alert | None = None) -> dict:
    return {
        "id": n.id,
        "alert_id": n.alert_id,
        "alert_code": alert.alert_code if alert else None,
        "alert_title": alert.title if alert else None,
        "alert_is_simulated": bool(alert.is_simulated) if alert else False,
        "assigned_at": (
            alert.assigned_at.isoformat()
            if (alert and alert.assigned_at)
            else n.created_at.isoformat()
        ),
        "severity": n.severity,
        "category": n.category,
        "title": n.title,
        "message": n.message,
        "target_route": n.target_route,
        "is_read": n.is_read,
        "acknowledged_at": n.acknowledged_at.isoformat() if n.acknowledged_at else None,
        "created_at": n.created_at.isoformat(),
    }


def _visible_notifications_query(db: Session, current_user: User):
    """
    Role-aware notification visibility:
    - ADMIN sees broadcast notifications (user_id IS NULL) and notifications targeted to them.
    - ANALYST sees ONLY notifications explicitly targeted to them (and if tied to an alert,
      still assigned to them) OR alert notifications tied to alerts currently assigned to them.
    """
    if is_admin(current_user):
        return db.query(Notification).filter(
            or_(Notification.user_id.is_(None), Notification.user_id == current_user.id)
        )

    return (
        db.query(Notification)
        .outerjoin(Alert, Notification.alert_id == Alert.id)
        .filter(
            or_(
                and_(
                    Notification.user_id == current_user.id,
                    or_(Notification.alert_id.is_(None), Alert.assigned_to_id == current_user.id),
                ),
                and_(
                    Notification.user_id.is_(None),
                    Alert.assigned_to_id == current_user.id,
                ),
            )
        )
    )


def _unacknowledged_analyst_assignments(db: Session, current_user: User) -> list[tuple[Notification, Alert]]:
    """
    Returns all persisted, unread, unacknowledged ASSIGNMENT notifications belonging
    exclusively to an authenticated ANALYST whose linked alert is still assigned to them.
    - Returns [] for Admins (Admins never receive the Analyst assignment modal).
    - Strictly excludes REASSIGNED_AWAY and non-assignment categories.
    - Has NO time expiry: unread assignments remain discoverable until acknowledged.
    """
    if is_admin(current_user):
        return []

    rows = (
        db.query(Notification, Alert)
        .join(Alert, Notification.alert_id == Alert.id)
        .filter(
            Notification.user_id == current_user.id,
            Notification.category == "ASSIGNMENT",
            Notification.is_read.is_(False),
            Notification.acknowledged_at.is_(None),
            Alert.assigned_to_id == current_user.id,
        )
        .order_by(SEVERITY_PRIORITY.asc(), Notification.created_at.desc(), Notification.id.desc())
        .all()
    )
    return rows


@router.get("")
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        _visible_notifications_query(db, current_user)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )
    alert_ids = {n.alert_id for n in rows if n.alert_id is not None}
    alerts_by_id: dict[int, Alert] = {}
    if alert_ids:
        for a in db.query(Alert).filter(Alert.id.in_(alert_ids)).all():
            alerts_by_id[a.id] = a

    assignment_pairs = _unacknowledged_analyst_assignments(db, current_user)
    unread_count = sum(1 for n in rows if not n.is_read)
    return {
        "items": [_serialize_notification(n, alerts_by_id.get(n.alert_id)) for n in rows],
        "unread_count": unread_count,
        "unacknowledged_assignments": [
            _serialize_notification(n, alert) for n, alert in assignment_pairs
        ],
    }


@router.patch("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        _visible_notifications_query(db, current_user)
        .filter(Notification.id == notification_id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    linked = db.get(Alert, notif.alert_id) if notif.alert_id else None
    return {"notification": _serialize_notification(notif, linked)}


@router.patch("/{notification_id}/acknowledge")
def acknowledge_notification(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        _visible_notifications_query(db, current_user)
        .filter(Notification.id == notification_id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    now = datetime.now(timezone.utc)
    notif.is_read = True
    notif.acknowledged_at = now
    db.commit()
    linked = db.get(Alert, notif.alert_id) if notif.alert_id else None
    return {"notification": _serialize_notification(notif, linked)}


@router.post("/acknowledge-assignments")
def acknowledge_all_analyst_assignments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Explicitly acknowledges all unread ASSIGNMENT notifications for the authenticated Analyst."""
    if is_admin(current_user):
        return {"acknowledged_count": 0}

    pairs = _unacknowledged_analyst_assignments(db, current_user)
    ids = [n.id for n, _ in pairs]
    if ids:
        now = datetime.now(timezone.utc)
        db.query(Notification).filter(Notification.id.in_(ids)).update(
            {"is_read": True, "acknowledged_at": now},
            synchronize_session=False,
        )
        db.commit()
    return {"acknowledged_count": len(ids)}


@router.post("/read-all")
def mark_all_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    visible_ids = [
        n.id
        for n in _visible_notifications_query(db, current_user)
        .filter(Notification.is_read.is_(False))
        .all()
    ]
    if visible_ids:
        db.query(Notification).filter(Notification.id.in_(visible_ids)).update(
            {"is_read": True}, synchronize_session=False
        )
    db.commit()
    return {"message": "All notifications marked as read."}
