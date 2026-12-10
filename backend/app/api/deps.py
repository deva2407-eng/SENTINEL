import json
from datetime import datetime, timezone
from typing import Any

from fastapi import Cookie, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import decode_access_token
from app.db.models import Alert, AuditEvent, Notification, User
from app.db.session import get_db


# Real in-memory Intelligence Pulse state (updated strictly by actual AI enrichment runs)
class PulseState:
    def __init__(self) -> None:
        self.state: str = "IDLE"  # IDLE | PROCESSING | COMPLETED | ERROR
        self.active_jobs: int = 0
        self.message: str = "Ready — no AI enrichment currently running"
        self.updated_at: datetime = datetime.now(timezone.utc)

    def snapshot(self) -> dict[str, Any]:
        return {
            "state": self.state,
            "active_jobs": self.active_jobs,
            "message": self.message,
            "updated_at": self.updated_at.isoformat(),
        }


pulse_tracker = PulseState()


def get_current_user(
    db: Session = Depends(get_db),
    sentinel_session: str | None = Cookie(default=None, alias=settings.cookie_name),
    authorization: str | None = Header(default=None),
) -> User:
    token: str | None = sentinel_session
    if not token and authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in to continue.",
        )

    payload = decode_access_token(token)
    if not payload or not payload.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired or is invalid. Please sign in again.",
        )

    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session token.",
        )

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is inactive or no longer exists.",
        )
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator permission is required for this action.",
        )
    return current_user


def is_admin(user: User) -> bool:
    return user.role == "ADMIN"


def scope_alert_query(query, current_user: User):
    """
    Enforces strict row-level alert visibility:
    - ADMIN sees all alerts organisation-wide.
    - ANALYST sees ONLY alerts explicitly assigned to their own user ID.
    """
    if is_admin(current_user):
        return query
    return query.filter(Alert.assigned_to_id == current_user.id)


def assert_alert_access(
    db: Session,
    alert_id: int,
    current_user: User,
    *,
    options: list[Any] | None = None,
) -> Alert:
    """
    Loads an Alert and enforces backend ownership/RBAC rules:
    - ADMIN may inspect/operate on any existing alert (404 if missing).
    - ANALYST may access ONLY alerts assigned to current_user.id;
      any unassigned, other-analyst, or non-existent ID returns a uniform
      403 Forbidden without leaking restricted alert metadata.
    """
    q = db.query(Alert)
    if options:
        q = q.options(*options)
    alert = q.filter(Alert.id == alert_id).first()

    if is_admin(current_user):
        if not alert:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Alert not found.",
            )
        return alert

    if not alert or alert.assigned_to_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this alert. Analysts may only access alerts assigned to their account.",
        )
    return alert


def validate_active_analyst(db: Session, user_id: int) -> User:
    """
    Validates that an alert assignee target is an existing, active ANALYST account.
    """
    assignee = db.get(User, user_id)
    if not assignee:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected analyst does not exist.",
        )
    if not assignee.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot assign alerts to a deactivated user account.",
        )
    if assignee.role != "ANALYST":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alerts can only be assigned to active Analyst accounts.",
        )
    return assignee


def notify_active_admins(
    db: Session,
    *,
    dedupe_prefix: str,
    severity: str,
    category: str,
    title: str,
    message: str,
    target_route: str,
    alert_id: int | None = None,
) -> list[Notification]:
    """Creates targeted, deduplicated notifications for every active Administrator."""
    admins = (
        db.query(User)
        .filter(User.role == "ADMIN", User.is_active.is_(True))
        .all()
    )
    created: list[Notification] = []
    for admin in admins:
        notif = create_notification_deduped(
            db,
            dedupe_key=f"{dedupe_prefix}-admin-{admin.id}",
            severity=severity,
            category=category,
            title=title,
            message=message,
            target_route=target_route,
            alert_id=alert_id,
            user_id=admin.id,
        )
        if notif is not None:
            created.append(notif)
    return created


def log_audit(
    db: Session,
    *,
    actor_id: int | None,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    details: dict[str, Any] | None = None,
    request: Request | None = None,
) -> AuditEvent:
    ip_address = None
    if request and request.client:
        ip_address = request.client.host

    event = AuditEvent(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        details_json=json.dumps(details or {}),
        ip_address=ip_address,
    )
    db.add(event)
    return event


def create_notification_deduped(
    db: Session,
    *,
    dedupe_key: str,
    severity: str,
    category: str,
    title: str,
    message: str,
    target_route: str,
    alert_id: int | None = None,
    user_id: int | None = None,
) -> Notification | None:
    existing = db.query(Notification).filter(Notification.dedupe_key == dedupe_key).first()
    if existing:
        return None
    notif = Notification(
        user_id=user_id,
        alert_id=alert_id,
        severity=severity,
        category=category,
        title=title,
        message=message,
        target_route=target_route,
        dedupe_key=dedupe_key,
    )
    db.add(notif)
    return notif
