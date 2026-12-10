import json

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, is_admin, log_audit, require_admin
from app.db.models import Alert, Asset, User
from app.db.session import get_db
from app.schemas.common import AssetCreateRequest, AssetUpdateRequest

router = APIRouter(prefix="/api/assets", tags=["assets"])


def _next_asset_code(db: Session) -> str:
    count = db.query(Asset).count() + 1
    while True:
        code = f"AST-{count:03d}"
        if not db.query(Asset).filter(Asset.asset_code == code).first():
            return code
        count += 1


def _serialize_asset(asset: Asset, alert_count: int = 0) -> dict:
    try:
        connections = json.loads(asset.approved_connections_json)
    except json.JSONDecodeError:
        connections = []
    return {
        "id": asset.id,
        "asset_code": asset.asset_code,
        "name": asset.name,
        "category": asset.category,
        "hostname": asset.hostname,
        "ip_address": asset.ip_address,
        "operating_system": asset.operating_system,
        "business_owner": asset.business_owner,
        "department": asset.department,
        "criticality": asset.criticality,
        "approved_connections": connections,
        "notes": asset.notes,
        "alert_count": alert_count,
        "created_at": asset.created_at.isoformat(),
        "updated_at": asset.updated_at.isoformat(),
    }


@router.get("")
def list_assets(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    criticality: str | None = Query(default=None),
    department: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    counts_q = db.query(Alert.asset_id, func.count(Alert.id).label("cnt"))
    if not is_admin(current_user):
        counts_q = counts_q.filter(Alert.assigned_to_id == current_user.id)
    counts_subq = counts_q.group_by(Alert.asset_id).subquery()

    query = db.query(Asset, func.coalesce(counts_subq.c.cnt, 0)).outerjoin(
        counts_subq, Asset.id == counts_subq.c.asset_id
    )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Asset.name.ilike(term),
                Asset.asset_code.ilike(term),
                Asset.hostname.ilike(term),
                Asset.ip_address.ilike(term),
                Asset.business_owner.ilike(term),
                Asset.department.ilike(term),
            )
        )

    if category:
        query = query.filter(Asset.category == category.upper())
    if criticality:
        query = query.filter(Asset.criticality == criticality.upper())
    if department:
        query = query.filter(Asset.department.ilike(f"%{department}%"))

    rows = query.order_by(Asset.asset_code.asc()).all()
    departments = [
        r[0]
        for r in db.query(Asset.department).distinct().order_by(Asset.department.asc()).all()
        if r[0]
    ]

    return {
        "items": [_serialize_asset(asset, int(cnt)) for asset, cnt in rows],
        "total": len(rows),
        "departments": departments,
    }


@router.get("/{asset_id}")
def get_asset_profile(
    asset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ = current_user
    asset = (
        db.query(Asset)
        .options(joinedload(Asset.alerts).joinedload(Alert.assigned_to))
        .filter(Asset.id == asset_id)
        .first()
    )
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Authorized asset not found.")

    visible_alerts = [
        a
        for a in asset.alerts
        if is_admin(current_user) or a.assigned_to_id == current_user.id
    ]
    related_alerts = sorted(visible_alerts, key=lambda x: x.detected_at, reverse=True)
    profile = _serialize_asset(asset, alert_count=len(related_alerts))
    profile["related_alerts"] = [
        {
            "id": a.id,
            "alert_code": a.alert_code,
            "title": a.title,
            "severity": a.severity,
            "status": a.status,
            "category": a.category,
            "is_simulated": a.is_simulated,
            "detected_at": a.detected_at.isoformat(),
            "assigned_to": a.assigned_to.full_name if a.assigned_to else None,
        }
        for a in related_alerts
    ]
    return {"asset": profile}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_asset(
    payload: AssetCreateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    code = payload.asset_code.strip().upper() if payload.asset_code else _next_asset_code(db)
    if db.query(Asset).filter(Asset.asset_code == code).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Asset code '{code}' already exists.",
        )

    asset = Asset(
        asset_code=code,
        name=payload.name.strip(),
        category=payload.category,
        hostname=payload.hostname.strip() if payload.hostname else None,
        ip_address=payload.ip_address.strip() if payload.ip_address else None,
        operating_system=payload.operating_system.strip() if payload.operating_system else None,
        business_owner=payload.business_owner.strip(),
        department=payload.department.strip(),
        criticality=payload.criticality,
        approved_connections_json=json.dumps([c.strip() for c in payload.approved_connections if c.strip()]),
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(asset)
    db.flush()

    log_audit(
        db,
        actor_id=admin_user.id,
        action="ASSET_CREATED",
        entity_type="ASSET",
        entity_id=asset.asset_code,
        details={"name": asset.name, "category": asset.category, "criticality": asset.criticality},
        request=request,
    )
    db.commit()
    return {"asset": _serialize_asset(asset, 0)}


@router.patch("/{asset_id}")
def update_asset(
    asset_id: int,
    payload: AssetUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    asset = db.get(Asset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Authorized asset not found.")

    changes: dict = {}
    for field in [
        "name",
        "category",
        "hostname",
        "ip_address",
        "operating_system",
        "business_owner",
        "department",
        "criticality",
        "notes",
    ]:
        val = getattr(payload, field)
        if val is not None:
            cleaned = val.strip() if isinstance(val, str) else val
            setattr(asset, field, cleaned)
            changes[field] = cleaned

    if payload.approved_connections is not None:
        cleaned_list = [c.strip() for c in payload.approved_connections if c.strip()]
        asset.approved_connections_json = json.dumps(cleaned_list)
        changes["approved_connections"] = cleaned_list

    log_audit(
        db,
        actor_id=admin_user.id,
        action="ASSET_UPDATED",
        entity_type="ASSET",
        entity_id=asset.asset_code,
        details=changes,
        request=request,
    )
    db.commit()
    return get_asset_profile(asset_id, admin_user, db)
