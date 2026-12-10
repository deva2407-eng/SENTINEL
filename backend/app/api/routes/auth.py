from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_audit, require_admin
from app.core.config import settings
from app.core.security import create_access_token, verify_password
from app.db.models import User
from app.db.session import get_db
from app.schemas.common import LoginRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "full_name": user.full_name,
        "username": user.username,
        "email": user.email,
        "role": user.role,
        "department": user.department,
        "job_title": user.job_title,
        "is_active": user.is_active,
    }


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    identifier = payload.identifier.strip().lower()
    user = (
        db.query(User)
        .filter(or_(User.email.ilike(identifier), User.username.ilike(identifier)))
        .first()
    )

    if not user or not verify_password(payload.password, user.password_hash):
        log_audit(
            db,
            actor_id=user.id if user else None,
            action="AUTH_LOGIN_FAILED",
            entity_type="USER",
            entity_id=identifier,
            details={"reason": "invalid_credentials"},
            request=request,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact a SENTINEL administrator.",
        )

    token = create_access_token(
        subject=str(user.id),
        role=user.role,
        extra={"username": user.username},
    )

    response.set_cookie(
        key=settings.cookie_name,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.jwt_expire_minutes * 60,
        path="/",
    )

    log_audit(
        db,
        actor_id=user.id,
        action="AUTH_LOGIN_SUCCESS",
        entity_type="USER",
        entity_id=str(user.id),
        details={"role": user.role},
        request=request,
    )
    db.commit()

    return {"user": serialize_user(user), "access_token": token}


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.delete_cookie(key=settings.cookie_name, path="/")
    log_audit(
        db,
        actor_id=current_user.id,
        action="AUTH_LOGOUT",
        entity_type="USER",
        entity_id=str(current_user.id),
        request=request,
    )
    db.commit()
    return {"message": "Signed out cleanly."}


@router.get("/me")
def me(current_user: User = Depends(get_current_user)):
    return {"user": serialize_user(current_user)}


@router.get("/users")
def list_assignable_users(
    role: str | None = Query(default="ANALYST"),
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin-only directory of active assignable Analysts (or all active users if role=ALL)."""
    _ = admin_user
    query = db.query(User).filter(User.is_active.is_(True))
    if role and role.upper() != "ALL":
        query = query.filter(User.role == role.upper())
    users = query.order_by(User.full_name.asc()).all()
    return {"users": [serialize_user(u) for u in users]}
