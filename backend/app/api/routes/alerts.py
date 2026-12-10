import json
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import asc, case, desc, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import (
    assert_alert_access,
    create_notification_deduped,
    get_current_user,
    is_admin,
    log_audit,
    notify_active_admins,
    require_admin,
    scope_alert_query,
    validate_active_analyst,
)
from app.api.routes.ai_analyses import serialize_analysis
from app.db.models import AIAnalysis, Alert, AlertTimelineEvent, Asset, InvestigationNote, User
from app.db.session import get_db
from app.schemas.common import (
    AlertAssignRequest,
    AlertStatusUpdateRequest,
    AlertUpdateRequest,
    InvestigationNoteCreateRequest,
    JsonImportRequest,
    SyntheticGenerateRequest,
)
from app.services.intake import parse_and_validate_json_alerts, resolve_responsible_team
from app.services.rules_engine import (
    evaluate_ownership_routing,
    evaluate_severity_rules,
    get_workspace_settings,
)
from app.services.synthetic.generator import (
    SYNTHETIC_SCENARIOS,
    build_synthetic_alert_payload,
)

router = APIRouter(prefix="/api/alerts", tags=["alerts"])

SEVERITY_RANK = case(
    (Alert.severity == "CRITICAL", 4),
    (Alert.severity == "HIGH", 3),
    (Alert.severity == "MEDIUM", 2),
    else_=1,
)


def _next_alert_code(db: Session) -> str:
    count = db.query(Alert).count() + 1
    while True:
        code = f"ALT-2026-{count:04d}"
        if not db.query(Alert).filter(Alert.alert_code == code).first():
            return code
        count += 1


def _serialize_alert_summary(a: Alert) -> dict:
    return {
        "id": a.id,
        "alert_code": a.alert_code,
        "title": a.title,
        "summary": a.summary,
        "category": a.category,
        "severity": a.severity,
        "status": a.status,
        "source_system": a.source_system,
        "ingestion_method": a.ingestion_method,
        "is_simulated": a.is_simulated,
        "prompt_injection_flagged": a.prompt_injection_flagged,
        "source_ip": a.source_ip,
        "target_host": a.target_host,
        "responsible_team": a.responsible_team,
        "detected_at": a.detected_at.isoformat(),
        "assigned_at": a.assigned_at.isoformat() if a.assigned_at else None,
        "assignment_note": a.assignment_note,
        "acknowledged_at": a.acknowledged_at.isoformat() if a.acknowledged_at else None,
        "metadata_edited": bool(a.metadata_edited),
        "last_edited_at": a.last_edited_at.isoformat() if a.last_edited_at else None,
        "created_at": a.created_at.isoformat(),
        "asset": (
            {
                "id": a.asset.id,
                "asset_code": a.asset.asset_code,
                "name": a.asset.name,
                "category": a.asset.category,
                "criticality": a.asset.criticality,
                "hostname": a.asset.hostname,
                "ip_address": a.asset.ip_address,
            }
            if a.asset
            else None
        ),
        "assigned_to": (
            {
                "id": a.assigned_to.id,
                "full_name": a.assigned_to.full_name,
                "username": a.assigned_to.username,
                "role": a.assigned_to.role,
            }
            if a.assigned_to
            else None
        ),
    }


def _serialize_alert_detail(a: Alert) -> dict:
    base = _serialize_alert_summary(a)
    try:
        raw_payload = json.loads(a.raw_payload_json)
    except json.JSONDecodeError:
        raw_payload = {"raw": a.raw_payload_json}

    asset_full = None
    if a.asset:
        try:
            connections = json.loads(a.asset.approved_connections_json)
        except json.JSONDecodeError:
            connections = []
        asset_full = {
            "id": a.asset.id,
            "asset_code": a.asset.asset_code,
            "name": a.asset.name,
            "category": a.asset.category,
            "hostname": a.asset.hostname,
            "ip_address": a.asset.ip_address,
            "operating_system": a.asset.operating_system,
            "business_owner": a.asset.business_owner,
            "department": a.asset.department,
            "criticality": a.asset.criticality,
            "approved_connections": connections,
            "notes": a.asset.notes,
        }

    base.update(
        {
            "asset": asset_full,
            "raw_payload": raw_payload,
            "last_edited_by": (
                {
                    "id": a.last_edited_by.id,
                    "full_name": a.last_edited_by.full_name,
                    "role": a.last_edited_by.role,
                }
                if a.last_edited_by
                else None
            ),
            "notes": [
                {
                    "id": n.id,
                    "content": n.content,
                    "author": (
                        {
                            "id": n.author.id,
                            "full_name": n.author.full_name,
                            "role": n.author.role,
                        }
                        if n.author
                        else None
                    ),
                    "created_at": n.created_at.isoformat(),
                }
                for n in a.notes
            ],
            "timeline": [
                {
                    "id": ev.id,
                    "event_type": ev.event_type,
                    "title": ev.title,
                    "details": ev.details,
                    "actor_name": ev.actor.full_name if ev.actor else "System",
                    "created_at": ev.created_at.isoformat(),
                }
                for ev in a.timeline
            ],
            "analyses_count": len(a.analyses),
            "latest_analysis": serialize_analysis(a.analyses[0]) if a.analyses else None,
            "latest_completed_analysis": (
                serialize_analysis(next((x for x in a.analyses if x.status == "COMPLETED"), None))
                if any(x.status == "COMPLETED" for x in a.analyses)
                else None
            ),
        }
    )
    return base


@router.get("")
def list_alerts(
    search: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    asset_id: int | None = Query(default=None),
    assigned_to_id: int | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    sort_by: str = Query(default="detected_at"),
    sort_dir: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = scope_alert_query(
        db.query(Alert).options(joinedload(Alert.asset), joinedload(Alert.assigned_to)),
        current_user,
    )

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.outerjoin(Asset).filter(
            or_(
                Alert.title.ilike(term),
                Alert.alert_code.ilike(term),
                Alert.summary.ilike(term),
                Alert.category.ilike(term),
                Alert.source_ip.ilike(term),
                Alert.target_host.ilike(term),
                Asset.name.ilike(term),
                Asset.asset_code.ilike(term),
            )
        )

    if severity:
        query = query.filter(Alert.severity == severity.upper())

    if status_filter:
        if status_filter.upper() == "ACTIVE":
            query = query.filter(Alert.status != "CLOSED")
        else:
            query = query.filter(Alert.status == status_filter.upper())

    if category:
        query = query.filter(Alert.category.ilike(f"%{category}%"))

    if asset_id is not None:
        query = query.filter(Alert.asset_id == asset_id)

    if is_admin(current_user) and assigned_to_id is not None:
        if assigned_to_id == 0:
            query = query.filter(Alert.assigned_to_id.is_(None))
        else:
            query = query.filter(Alert.assigned_to_id == assigned_to_id)

    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from.replace("Z", "+00:00"))
            query = query.filter(Alert.detected_at >= dt_from)
        except ValueError:
            pass

    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to.replace("Z", "+00:00"))
            query = query.filter(Alert.detected_at <= dt_to)
        except ValueError:
            pass

    total = query.count()

    sort_map = {
        "detected_at": Alert.detected_at,
        "severity": SEVERITY_RANK,
        "status": Alert.status,
        "title": Alert.title,
    }
    sort_col = sort_map.get(sort_by, Alert.detected_at)
    order_fn = asc if sort_dir.lower() == "asc" else desc

    rows = (
        query.order_by(order_fn(sort_col), desc(Alert.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    categories = [
        row[0]
        for row in scope_alert_query(db.query(Alert.category), current_user)
        .distinct()
        .order_by(Alert.category.asc())
        .all()
        if row[0]
    ]

    return {
        "items": [_serialize_alert_summary(a) for a in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
        "available_categories": categories,
    }


@router.get("/synthetic/scenarios")
def get_synthetic_scenarios(admin_user: User = Depends(require_admin)):
    _ = admin_user
    return {
        "scenarios": [
            {
                "id": s["id"],
                "name": s["name"],
                "category": s["category"],
                "default_severity": s["default_severity"],
                "source_system": s["source_system"],
                "default_source_ip": s["default_source_ip"],
                "default_details": s["default_details"],
            }
            for s in SYNTHETIC_SCENARIOS
        ]
    }


@router.post("/synthetic/generate", status_code=status.HTTP_201_CREATED)
def generate_synthetic_alert(
    payload: SyntheticGenerateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    ws = get_workspace_settings(db)
    if not ws.allow_synthetic_generation:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Synthetic alert generation is currently disabled by Administrator workspace policy.",
        )

    asset = db.get(Asset, payload.asset_id)
    if not asset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected authorized asset does not exist.",
        )

    try:
        generated = build_synthetic_alert_payload(
            scenario_id=payload.scenario_id,
            asset=asset,
            severity=payload.severity,
            event_details=payload.event_details,
            source_ip=payload.source_ip,
            detected_at=payload.detected_at,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    assignee: User | None = None
    if payload.assigned_to_id is not None:
        assignee = validate_active_analyst(db, payload.assigned_to_id)

    routed_team, _, _ = evaluate_ownership_routing(
        db,
        category=generated["category"],
        severity=generated["severity"],
        fallback_team=generated["responsible_team"],
    )
    now = datetime.now(timezone.utc)
    clean_assign_note = (
        payload.assignment_note.strip()
        if payload.assignment_note and payload.assignment_note.strip()
        else None
    )

    alert = Alert(
        alert_code=_next_alert_code(db),
        title=generated["title"],
        summary=generated["summary"],
        category=generated["category"],
        severity=generated["severity"],
        status="NEW",
        source_system=generated["source_system"],
        ingestion_method="SYNTHETIC",
        is_simulated=True,
        source_ip=generated["source_ip"],
        target_host=generated["target_host"],
        responsible_team=routed_team,
        asset_id=asset.id,
        assigned_to_id=assignee.id if assignee else None,
        assigned_at=now if assignee else None,
        assignment_note=clean_assign_note,
        created_by_id=admin_user.id,
        raw_payload_json=json.dumps(generated["raw_payload"], indent=2),
        normalized_evidence_json=json.dumps(generated["raw_payload"]),
        detected_at=generated["detected_at"],
    )
    db.add(alert)
    db.flush()

    assign_detail = (
        f" · Assigned to {assignee.full_name}"
        if assignee
        else " · Left unassigned in Admin triage queue"
    )
    note_suffix = f" · Assignment note: {clean_assign_note}" if clean_assign_note else ""
    db.add(
        AlertTimelineEvent(
            alert_id=alert.id,
            actor_id=admin_user.id,
            event_type="SYNTHETIC_GENERATED",
            title="Synthetic alert generated (SIMULATED)",
            details=f"Scenario: {payload.scenario_id} · Target asset: {asset.name} ({asset.asset_code}){assign_detail}{note_suffix}",
        )
    )
    if assignee:
        db.add(
            AlertTimelineEvent(
                alert_id=alert.id,
                actor_id=admin_user.id,
                event_type="ALERT_ASSIGNED",
                title=f"Alert assigned to {assignee.full_name} on creation",
                details=f"Previous: Unassigned → New: {assignee.full_name} · Assigned by {admin_user.full_name}{note_suffix}",
            )
        )

    notify_active_admins(
        db,
        dedupe_prefix=f"alert-created-{alert.alert_code}",
        severity=alert.severity,
        category="ALERT_INGESTED",
        title=f"{alert.severity} Alert: {alert.title}",
        message=(
            f"[SIMULATED] Linked asset: {asset.name} ({asset.asset_code}) · "
            + (f"Assigned to {assignee.full_name}" if assignee else "Unassigned")
        ),
        target_route=f"/app/alerts/{alert.id}",
        alert_id=alert.id,
    )
    if assignee:
        create_notification_deduped(
            db,
            dedupe_key=f"alert-created-assign-{alert.alert_code}-u{assignee.id}",
            severity=alert.severity,
            category="ASSIGNMENT",
            title=f"{alert.severity} Alert Assigned: {alert.alert_code}",
            message=(
                f"[SIMULATED] {admin_user.full_name} assigned '{alert.title}' to you · Asset: {asset.name} ({asset.asset_code})"
                + (f" · Note: {clean_assign_note[:160]}" if clean_assign_note else "")
            ),
            target_route=f"/app/alerts/{alert.id}",
            alert_id=alert.id,
            user_id=assignee.id,
        )

    log_audit(
        db,
        actor_id=admin_user.id,
        action="SYNTHETIC_ALERT_GENERATED",
        entity_type="ALERT",
        entity_id=alert.alert_code,
        details={
            "scenario_id": payload.scenario_id,
            "asset_code": asset.asset_code,
            "severity": alert.severity,
            "assigned_to_id": assignee.id if assignee else None,
            "assigned_to": assignee.full_name if assignee else "Unassigned",
            "assignment_note": clean_assign_note,
        },
        request=request,
    )
    db.commit()

    full_alert = (
        db.query(Alert)
        .options(
            joinedload(Alert.asset),
            joinedload(Alert.assigned_to),
            joinedload(Alert.last_edited_by),
            joinedload(Alert.notes).joinedload(InvestigationNote.author),
            joinedload(Alert.timeline).joinedload(AlertTimelineEvent.actor),
            joinedload(Alert.analyses).joinedload(AIAnalysis.triggered_by),
        )
        .filter(Alert.id == alert.id)
        .first()
    )
    return {"alert": _serialize_alert_detail(full_alert)}


@router.post("/import/preview")
def preview_json_import(
    payload: JsonImportRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    _ = admin_user
    records, errors = parse_and_validate_json_alerts(db, payload.raw_json)
    preview_items = [
        {
            "index": r["index"],
            "title": r["title"],
            "summary": r["summary"],
            "category": r["category"],
            "severity": r["severity"],
            "source_system": r["source_system"],
            "source_ip": r["source_ip"],
            "target_host": r["target_host"],
            "detected_at": r["detected_at"].isoformat(),
            "matched_asset_id": r["matched_asset"].id if r["matched_asset"] else None,
            "matched_asset_name": r["matched_asset"].name if r["matched_asset"] else None,
            "matched_asset_code": r["matched_asset"].asset_code if r["matched_asset"] else None,
            "extra_fields_count": r["extra_fields_count"],
            "prompt_injection_flagged": r["prompt_injection_flagged"],
            "is_simulated": r["is_simulated"],
            "warnings": r["warnings"],
        }
        for r in records
    ]
    return {
        "valid": len(records) > 0 and len(errors) == 0,
        "valid_count": len(records),
        "error_count": len(errors),
        "errors": errors,
        "items": preview_items,
    }


@router.post("/import", status_code=status.HTTP_201_CREATED)
def commit_json_import(
    payload: JsonImportRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    ws = get_workspace_settings(db)
    records, errors = parse_and_validate_json_alerts(db, payload.raw_json)
    if len(records) > ws.max_import_batch_size:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": f"Batch exceeds administrator limit of {ws.max_import_batch_size} alerts per import.",
                "errors": [f"Received {len(records)} alerts; max allowed is {ws.max_import_batch_size}."],
            },
        )
    if errors or not records:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"message": "JSON validation failed. Review errors before importing.", "errors": errors},
        )

    now = datetime.now(timezone.utc)
    clean_import_note = (
        payload.assignment_note.strip()
        if payload.assignment_note and payload.assignment_note.strip()
        else None
    )
    created_alerts: list[Alert] = []
    for rec in records:
        asset = rec["matched_asset"]
        rule_severity, matched_sev_rule = evaluate_severity_rules(
            db,
            category=rec["category"],
            base_severity=rec["severity"],
            asset_criticality=asset.criticality if asset else None,
        )
        routed_team, default_assignee_id, matched_route = evaluate_ownership_routing(
            db,
            category=rec["category"],
            severity=rule_severity,
            fallback_team=resolve_responsible_team(rec["category"]),
        )
        alert = Alert(
            alert_code=_next_alert_code(db),
            title=rec["title"],
            summary=rec["summary"],
            category=rec["category"],
            severity=rule_severity,
            status="NEW",
            source_system=rec["source_system"],
            ingestion_method="JSON_IMPORT",
            is_simulated=rec["is_simulated"],
            prompt_injection_flagged=rec["prompt_injection_flagged"],
            source_ip=rec["source_ip"],
            target_host=rec["target_host"],
            responsible_team=routed_team,
            asset_id=asset.id if asset else None,
            assigned_to_id=default_assignee_id,
            assigned_at=now if default_assignee_id is not None else None,
            assignment_note=clean_import_note,
            created_by_id=admin_user.id,
            raw_payload_json=json.dumps(rec["raw_payload"], indent=2),
            normalized_evidence_json=json.dumps(rec["raw_payload"]),
            detected_at=rec["detected_at"],
        )
        db.add(alert)
        db.flush()

        asset_text = f"{asset.name} ({asset.asset_code})" if asset else "No matching authorized asset"
        rule_notes = []
        if matched_sev_rule:
            rule_notes.append(f"Severity rule: {matched_sev_rule}")
        if matched_route:
            rule_notes.append(f"Route: {matched_route}")
        db.add(
            AlertTimelineEvent(
                alert_id=alert.id,
                actor_id=admin_user.id,
                event_type="ALERT_IMPORTED",
                title="Alert imported via JSON intake",
                details=(
                    f"File: {payload.filename or 'pasted-json'} · Source: {alert.source_system} · Asset: {asset_text}"
                    + (f" · {' | '.join(rule_notes)}" if rule_notes else "")
                ),
            )
        )

        notify_active_admins(
            db,
            dedupe_prefix=f"alert-import-{alert.alert_code}",
            severity=alert.severity,
            category="ALERT_INGESTED",
            title=f"{alert.severity} Alert Imported: {alert.title}",
            message=f"Source: {alert.source_system} · {asset_text}",
            target_route=f"/app/alerts/{alert.id}",
            alert_id=alert.id,
        )
        if default_assignee_id is not None:
            create_notification_deduped(
                db,
                dedupe_key=f"alert-import-routed-{alert.alert_code}-u{default_assignee_id}",
                severity=alert.severity,
                category="ASSIGNMENT",
                title=f"{alert.severity} Alert Assigned: {alert.alert_code}",
                message=f"Routed to you ({routed_team}) · Source: {alert.source_system} · {asset_text}",
                target_route=f"/app/alerts/{alert.id}",
                alert_id=alert.id,
                user_id=default_assignee_id,
            )
        created_alerts.append(alert)

    log_audit(
        db,
        actor_id=admin_user.id,
        action="JSON_ALERTS_IMPORTED",
        entity_type="ALERT_BATCH",
        entity_id=payload.filename or "json-import",
        details={
            "count": len(created_alerts),
            "alert_codes": [a.alert_code for a in created_alerts],
        },
        request=request,
    )
    db.commit()

    return {
        "imported_count": len(created_alerts),
        "alerts": [
            {"id": a.id, "alert_code": a.alert_code, "title": a.title, "severity": a.severity}
            for a in created_alerts
        ],
    }


@router.get("/{alert_id}")
def get_alert_detail(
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
            joinedload(Alert.last_edited_by),
            joinedload(Alert.notes).joinedload(InvestigationNote.author),
            joinedload(Alert.timeline).joinedload(AlertTimelineEvent.actor),
            joinedload(Alert.analyses).joinedload(AIAnalysis.triggered_by),
        ],
    )
    return {"alert": _serialize_alert_detail(alert)}


@router.patch("/{alert_id}")
def update_alert_metadata(
    alert_id: int,
    payload: AlertUpdateRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    Admin-only alert metadata editing.
    Strictly preserves immutable raw_payload_json and normalized_evidence_json,
    recording complete before/after diffs in timeline and audit logs and notifying
    Admins and the assigned Analyst.
    """
    alert = (
        db.query(Alert)
        .options(joinedload(Alert.asset), joinedload(Alert.assigned_to))
        .filter(Alert.id == alert_id)
        .first()
    )
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")

    provided = payload.model_dump(exclude_unset=True)
    changes: dict[str, dict[str, object]] = {}

    if "title" in provided and payload.title is not None:
        cleaned = payload.title.strip()
        if cleaned != alert.title:
            changes["title"] = {"before": alert.title, "after": cleaned}
            alert.title = cleaned

    if "summary" in provided and payload.summary is not None:
        cleaned = payload.summary.strip()
        if cleaned != alert.summary:
            changes["summary"] = {"before": alert.summary, "after": cleaned}
            alert.summary = cleaned

    if "severity" in provided and payload.severity is not None:
        if payload.severity != alert.severity:
            changes["severity"] = {"before": alert.severity, "after": payload.severity}
            alert.severity = payload.severity

    if "category" in provided and payload.category is not None:
        cleaned = payload.category.strip()
        if cleaned != alert.category:
            changes["category"] = {"before": alert.category, "after": cleaned}
            alert.category = cleaned

    if "responsible_team" in provided:
        cleaned = payload.responsible_team.strip() if payload.responsible_team else None
        if cleaned != alert.responsible_team:
            changes["responsible_team"] = {"before": alert.responsible_team, "after": cleaned}
            alert.responsible_team = cleaned

    if "asset_id" in provided:
        new_asset: Asset | None = None
        if payload.asset_id is not None:
            new_asset = db.get(Asset, payload.asset_id)
            if not new_asset:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Selected authorized asset does not exist.",
                )
        if payload.asset_id != alert.asset_id:
            old_asset_label = f"{alert.asset.asset_code} ({alert.asset.name})" if alert.asset else "Unlinked"
            new_asset_label = f"{new_asset.asset_code} ({new_asset.name})" if new_asset else "Unlinked"
            changes["asset"] = {"before": old_asset_label, "after": new_asset_label}
            alert.asset = new_asset
            alert.asset_id = new_asset.id if new_asset else None

    if not changes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No alert metadata changes were supplied.",
        )

    now = datetime.now(timezone.utc)
    alert.metadata_edited = True
    alert.last_edited_at = now
    alert.last_edited_by_id = admin_user.id

    diff_parts = [f"{k}: '{v['before']}' → '{v['after']}'" for k, v in changes.items()]
    reason_text = payload.edit_reason.strip() if payload.edit_reason and payload.edit_reason.strip() else None
    timeline_details = " · ".join(diff_parts)
    if reason_text:
        timeline_details = f"{timeline_details} · Reason: {reason_text}"

    db.add(
        AlertTimelineEvent(
            alert_id=alert.id,
            actor_id=admin_user.id,
            event_type="ALERT_EDITED",
            title=f"Alert metadata edited by {admin_user.full_name} ({', '.join(changes.keys())})",
            details=timeline_details[:800],
        )
    )

    edit_nonce = uuid4().hex[:6]
    changed_list = ", ".join(changes.keys())
    notify_active_admins(
        db,
        dedupe_prefix=f"alert-edit-{alert.id}-{edit_nonce}",
        severity="LOW",
        category="ALERT_EDITED",
        title=f"Alert Edited: {alert.alert_code}",
        message=f"{admin_user.full_name} updated {changed_list} on '{alert.title}'. Original source payload preserved.",
        target_route=f"/app/alerts/{alert.id}",
        alert_id=alert.id,
    )
    if alert.assigned_to_id is not None:
        create_notification_deduped(
            db,
            dedupe_key=f"alert-edit-{alert.id}-{edit_nonce}-u{alert.assigned_to_id}",
            severity=alert.severity if "severity" in changes else "MEDIUM",
            category="ALERT_EDITED",
            title=f"Assigned Alert Updated: {alert.alert_code}",
            message=f"{admin_user.full_name} updated {changed_list} on '{alert.title}'." + (f" Reason: {reason_text}" if reason_text else ""),
            target_route=f"/app/alerts/{alert.id}",
            alert_id=alert.id,
            user_id=alert.assigned_to_id,
        )

    log_audit(
        db,
        actor_id=admin_user.id,
        action="ALERT_METADATA_EDITED",
        entity_type="ALERT",
        entity_id=alert.alert_code,
        details={
            "changes": changes,
            "edit_reason": reason_text,
            "original_payload_preserved": True,
        },
        request=request,
    )
    db.commit()
    db.expire_all()
    return get_alert_detail(alert_id, admin_user, db)


@router.patch("/{alert_id}/status")
def update_alert_status(
    alert_id: int,
    payload: AlertStatusUpdateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = assert_alert_access(db, alert_id, current_user)

    previous_status = alert.status
    alert.status = payload.status
    if payload.status in {"INVESTIGATING", "PENDING_REVIEW", "CLOSED"} and alert.acknowledged_at is None:
        alert.acknowledged_at = datetime.now(timezone.utc)

    db.add(
        AlertTimelineEvent(
            alert_id=alert.id,
            actor_id=current_user.id,
            event_type="STATUS_CHANGED",
            title=f"Status updated from {previous_status} to {payload.status}",
            details=payload.note.strip() if payload.note else None,
        )
    )

    log_audit(
        db,
        actor_id=current_user.id,
        action="ALERT_STATUS_UPDATED",
        entity_type="ALERT",
        entity_id=alert.alert_code,
        details={"from": previous_status, "to": payload.status},
        request=request,
    )
    db.commit()
    db.expire_all()
    return get_alert_detail(alert_id, current_user, db)


@router.patch("/{alert_id}/assign")
def assign_alert(
    alert_id: int,
    payload: AlertAssignRequest,
    request: Request,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    alert = (
        db.query(Alert)
        .options(joinedload(Alert.assigned_to))
        .filter(Alert.id == alert_id)
        .first()
    )
    if not alert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")

    previous_assignee = alert.assigned_to
    previous_assignee_id = alert.assigned_to_id
    previous_label = previous_assignee.full_name if previous_assignee else "Unassigned"

    assignee = None
    if payload.assigned_to_id is not None:
        assignee = validate_active_analyst(db, payload.assigned_to_id)

    alert.assigned_to = assignee
    alert.assigned_to_id = assignee.id if assignee else None
    alert.assigned_at = datetime.now(timezone.utc) if assignee else None
    clean_note = (
        payload.assignment_note.strip()
        if payload.assignment_note is not None and payload.assignment_note.strip()
        else None
    )
    if "assignment_note" in payload.model_fields_set:
        alert.assignment_note = clean_note
    elif assignee is None:
        alert.assignment_note = None

    new_label = assignee.full_name if assignee else "Unassigned"
    is_reassignment = (
        previous_assignee_id is not None
        and assignee is not None
        and previous_assignee_id != assignee.id
    )
    action_title = (
        f"Alert reassigned to {new_label}"
        if is_reassignment
        else f"Alert unassigned (was {previous_label})"
        if assignee is None and previous_assignee_id is not None
        else f"Alert assigned to {new_label}"
    )
    note_suffix = f" · Assignment note: {alert.assignment_note}" if alert.assignment_note else ""

    db.add(
        AlertTimelineEvent(
            alert_id=alert.id,
            actor_id=admin_user.id,
            event_type="ALERT_ASSIGNED",
            title=action_title,
            details=f"Previous: {previous_label} → New: {new_label} · Updated by {admin_user.full_name}{note_suffix}",
        )
    )

    assign_nonce = uuid4().hex[:6]
    # 1. Notify active Admins about assignment / reassignment / unassignment
    notify_active_admins(
        db,
        dedupe_prefix=f"assign-admin-{alert.id}-{assign_nonce}",
        severity="LOW",
        category="ASSIGNMENT",
        title=f"{'Alert Reassigned' if is_reassignment else 'Alert Assigned' if assignee else 'Alert Unassigned'}: {alert.alert_code}",
        message=f"{admin_user.full_name} updated '{alert.title}' ({previous_label} → {new_label}).",
        target_route=f"/app/alerts/{alert.id}",
        alert_id=alert.id,
    )

    # 2. Notify newly assigned Analyst (with alert severity so Critical/High sound policies fire)
    if assignee and assignee.id != previous_assignee_id:
        create_notification_deduped(
            db,
            dedupe_key=f"assign-{alert.id}-{assignee.id}-{assign_nonce}",
            severity=alert.severity,
            category="ASSIGNMENT",
            title=f"{alert.severity} Alert {'Reassigned' if is_reassignment else 'Assigned'}: {alert.alert_code}",
            message=(
                f"{admin_user.full_name} assigned '{alert.title}' to you."
                + (f" Note: {alert.assignment_note[:160]}" if alert.assignment_note else "")
            ),
            target_route=f"/app/alerts/{alert.id}",
            alert_id=alert.id,
            user_id=assignee.id,
        )

    # 3. Notify previous Analyst when an alert is reassigned away or unassigned
    if previous_assignee_id is not None and (assignee is None or assignee.id != previous_assignee_id):
        create_notification_deduped(
            db,
            dedupe_key=f"reassign-away-{alert.id}-{previous_assignee_id}-{assign_nonce}",
            severity="LOW",
            category="REASSIGNED_AWAY",
            title=f"Alert Reassigned Away: {alert.alert_code}",
            message=(
                f"{admin_user.full_name} reassigned {alert.alert_code} ('{alert.title}') from your queue to {new_label}."
                if assignee
                else f"{admin_user.full_name} moved {alert.alert_code} ('{alert.title}') back to the unassigned triage queue."
            ),
            target_route="/app/alerts",
            alert_id=None,
            user_id=previous_assignee_id,
        )

    log_audit(
        db,
        actor_id=admin_user.id,
        action="ALERT_REASSIGNED" if is_reassignment else "ALERT_ASSIGNED",
        entity_type="ALERT",
        entity_id=alert.alert_code,
        details={
            "previous_assignee_id": previous_assignee_id,
            "previous_assignee": previous_label,
            "assigned_to_id": assignee.id if assignee else None,
            "assigned_to": new_label,
            "assignment_note": alert.assignment_note,
        },
        request=request,
    )
    db.commit()
    db.expire_all()
    return get_alert_detail(alert_id, admin_user, db)


@router.post("/{alert_id}/notes", status_code=status.HTTP_201_CREATED)
def add_investigation_note(
    alert_id: int,
    payload: InvestigationNoteCreateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = assert_alert_access(db, alert_id, current_user)

    note = InvestigationNote(
        alert_id=alert.id,
        author_id=current_user.id,
        content=payload.content.strip(),
    )
    db.add(note)
    db.flush()

    db.add(
        AlertTimelineEvent(
            alert_id=alert.id,
            actor_id=current_user.id,
            event_type="NOTE_ADDED",
            title=f"Investigation note added by {current_user.full_name}",
            details=payload.content.strip()[:180],
        )
    )

    log_audit(
        db,
        actor_id=current_user.id,
        action="INVESTIGATION_NOTE_ADDED",
        entity_type="ALERT",
        entity_id=alert.alert_code,
        details={"note_id": note.id},
        request=request,
    )
    db.commit()
    db.expire_all()
    return get_alert_detail(alert_id, current_user, db)
