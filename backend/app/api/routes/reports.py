import csv
import io
import json
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from statistics import median

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, is_admin, scope_alert_query
from app.db.models import AIAnalysis, Alert, AnalystReview, User
from app.db.session import get_db
from app.services.rules_engine import get_workspace_settings

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _ensure_reports_access(user: User, db: Session) -> None:
    if user.role == "ADMIN":
        return
    ws = get_workspace_settings(db)
    if not ws.analysts_can_view_reports:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Reports & Intelligence access is currently restricted to Administrators by workspace policy.",
        )


def _parse_dt(raw: str | None) -> datetime | None:
    if not raw or not raw.strip():
        return None
    cleaned = raw.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(cleaned)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _ensure_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _compute_period_metrics(
    db: Session,
    *,
    current_user: User,
    dt_from: datetime | None,
    dt_to: datetime | None,
    include_simulated: bool,
) -> dict:
    admin_view = is_admin(current_user)
    alert_q = scope_alert_query(db.query(Alert), current_user)
    if not include_simulated:
        alert_q = alert_q.filter(Alert.is_simulated.is_(False))
    if dt_from:
        alert_q = alert_q.filter(Alert.detected_at >= dt_from)
    if dt_to:
        alert_q = alert_q.filter(Alert.detected_at <= dt_to)

    alerts = alert_q.order_by(Alert.detected_at.asc()).all()
    alert_ids = [a.id for a in alerts]

    # When scoping for an Analyst, also collect ALL alert IDs assigned to them
    # so AIAnalysis/AnalystReview rows inside [dt_from, dt_to] are strictly owned by them.
    analyst_owned_alert_ids: list[int] | None = None
    if not admin_view:
        owned_q = db.query(Alert.id).filter(Alert.assigned_to_id == current_user.id)
        if not include_simulated:
            owned_q = owned_q.filter(Alert.is_simulated.is_(False))
        analyst_owned_alert_ids = [r[0] for r in owned_q.all()]

    # Severity distribution
    sev_counts = {"CRITICAL": 0, "HIGH": 0, "MEDIUM": 0, "LOW": 0}
    cat_counts: dict[str, int] = defaultdict(int)
    daily_buckets: dict[str, dict[str, int]] = {}
    ack_durations_min: list[float] = []
    simulated_count = 0
    imported_count = 0
    pending_review_alerts = 0

    for a in alerts:
        if a.severity in sev_counts:
            sev_counts[a.severity] += 1
        cat_counts[a.category or "Uncategorized"] += 1
        if a.is_simulated:
            simulated_count += 1
        else:
            imported_count += 1
        if a.status == "PENDING_REVIEW":
            pending_review_alerts += 1

        day_key = _ensure_utc(a.detected_at).strftime("%Y-%m-%d")
        if day_key not in daily_buckets:
            daily_buckets[day_key] = {
                "date": day_key,
                "total": 0,
                "critical": 0,
                "high": 0,
                "medium": 0,
                "low": 0,
            }
        daily_buckets[day_key]["total"] += 1
        sev_key = a.severity.lower()
        if sev_key in daily_buckets[day_key]:
            daily_buckets[day_key][sev_key] += 1

        if a.acknowledged_at:
            diff_min = (_ensure_utc(a.acknowledged_at) - _ensure_utc(a.detected_at)).total_seconds() / 60.0
            if diff_min >= 0:
                ack_durations_min.append(round(diff_min, 2))

    volume_over_time = [daily_buckets[k] for k in sorted(daily_buckets.keys())]
    severity_distribution = [
        {"severity": sev, "count": sev_counts[sev]}
        for sev in ["CRITICAL", "HIGH", "MEDIUM", "LOW"]
    ]
    category_distribution = [
        {"category": cat, "count": cnt}
        for cat, cnt in sorted(cat_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    # AI enrichment metrics (strictly from real AIAnalysis rows for alerts in scope)
    analysis_q = db.query(AIAnalysis)
    if not admin_view:
        analysis_q = (
            analysis_q.filter(AIAnalysis.alert_id.in_(analyst_owned_alert_ids))
            if analyst_owned_alert_ids
            else analysis_q.filter(False)
        )
    elif not include_simulated:
        analysis_q = analysis_q.filter(AIAnalysis.alert_id.in_(alert_ids)) if alert_ids else analysis_q.filter(False)
    if dt_from:
        analysis_q = analysis_q.filter(AIAnalysis.created_at >= dt_from)
    if dt_to:
        analysis_q = analysis_q.filter(AIAnalysis.created_at <= dt_to)

    analyses = analysis_q.all()
    completed_runs = [x for x in analyses if x.status == "COMPLETED"]
    failed_runs = [x for x in analyses if x.status == "FAILED"]
    verified_runs = [x for x in completed_runs if x.validation_passed]
    latencies = [x.latency_ms for x in completed_runs if x.latency_ms is not None]

    total_runs = len(analyses)
    ai_enrichment = {
        "total_runs": total_runs,
        "completed": len(completed_runs),
        "failed": len(failed_runs),
        "success_rate": round(len(completed_runs) / total_runs, 4) if total_runs > 0 else None,
        "failure_rate": round(len(failed_runs) / total_runs, 4) if total_runs > 0 else None,
        "verified_evidence_rate": (
            round(len(verified_runs) / len(completed_runs), 4) if len(completed_runs) > 0 else None
        ),
        "avg_latency_ms": int(sum(latencies) / len(latencies)) if latencies else None,
    }

    # Analyst review outcomes
    review_q = db.query(AnalystReview)
    if not admin_view:
        review_q = (
            review_q.filter(AnalystReview.alert_id.in_(analyst_owned_alert_ids))
            if analyst_owned_alert_ids
            else review_q.filter(False)
        )
    elif not include_simulated:
        review_q = review_q.filter(AnalystReview.alert_id.in_(alert_ids)) if alert_ids else review_q.filter(False)
    if dt_from:
        review_q = review_q.filter(AnalystReview.created_at >= dt_from)
    if dt_to:
        review_q = review_q.filter(AnalystReview.created_at <= dt_to)

    reviews = review_q.all()
    outcome_counts = {
        "APPROVED": 0,
        "ESCALATED": 0,
        "REANALYSIS_REQUESTED": 0,
        "ACKNOWLEDGED": 0,
        "NOTE_ADDED": 0,
    }
    for r in reviews:
        if r.decision in outcome_counts:
            outcome_counts[r.decision] += 1

    review_outcomes = {
        "total_decisions": len(reviews),
        "pending_review_alerts": pending_review_alerts,
        "breakdown": [
            {"decision": key, "count": outcome_counts[key]}
            for key in ["APPROVED", "ESCALATED", "REANALYSIS_REQUESTED", "ACKNOWLEDGED", "NOTE_ADDED"]
        ],
        "approved": outcome_counts["APPROVED"],
        "escalated": outcome_counts["ESCALATED"],
        "reanalysis_requested": outcome_counts["REANALYSIS_REQUESTED"],
        "acknowledged": outcome_counts["ACKNOWLEDGED"],
    }

    acknowledgement = {
        "acknowledged_count": len(ack_durations_min),
        "total_alerts": len(alerts),
        "avg_ack_minutes": (
            round(sum(ack_durations_min) / len(ack_durations_min), 1)
            if ack_durations_min
            else None
        ),
        "median_ack_minutes": round(median(ack_durations_min), 1) if ack_durations_min else None,
    }

    return {
        "totals": {
            "total_alerts": len(alerts),
            "critical_alerts": sev_counts["CRITICAL"],
            "high_alerts": sev_counts["HIGH"],
            "simulated_alerts": simulated_count,
            "imported_alerts": imported_count,
        },
        "volume_over_time": volume_over_time,
        "severity_distribution": severity_distribution,
        "category_distribution": category_distribution,
        "ai_enrichment": ai_enrichment,
        "acknowledgement": acknowledgement,
        "review_outcomes": review_outcomes,
    }


@router.get("/summary")
def get_reports_summary(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    include_simulated: bool = Query(default=True),
    compare: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ensure_reports_access(current_user, db)

    dt_from = _parse_dt(date_from)
    dt_to = _parse_dt(date_to)
    if dt_from and dt_to and dt_from > dt_to:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Start date must be earlier than end date.",
        )

    current = _compute_period_metrics(
        db,
        current_user=current_user,
        dt_from=dt_from,
        dt_to=dt_to,
        include_simulated=include_simulated,
    )

    comparison = None
    if compare and dt_from and dt_to:
        span = dt_to - dt_from
        if span.total_seconds() > 0:
            prev_to = dt_from - timedelta(seconds=1)
            prev_from = prev_to - span
            previous = _compute_period_metrics(
                db,
                current_user=current_user,
                dt_from=prev_from,
                dt_to=prev_to,
                include_simulated=include_simulated,
            )
            comparison = {
                "previous_from": prev_from.isoformat(),
                "previous_to": prev_to.isoformat(),
                "previous_totals": previous["totals"],
                "previous_ai_completed": previous["ai_enrichment"]["completed"],
                "previous_reviews_approved": previous["review_outcomes"]["approved"],
                "deltas": {
                    "total_alerts": current["totals"]["total_alerts"] - previous["totals"]["total_alerts"],
                    "critical_alerts": current["totals"]["critical_alerts"] - previous["totals"]["critical_alerts"],
                    "ai_completed": current["ai_enrichment"]["completed"] - previous["ai_enrichment"]["completed"],
                    "reviews_approved": current["review_outcomes"]["approved"] - previous["review_outcomes"]["approved"],
                },
            }

    return {
        "scope": "ORGANIZATION" if is_admin(current_user) else "ASSIGNED_ONLY",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "filters": {
            "date_from": dt_from.isoformat() if dt_from else None,
            "date_to": dt_to.isoformat() if dt_to else None,
            "include_simulated": include_simulated,
            "compare": compare,
        },
        **current,
        "comparison": comparison,
    }


@router.get("/export")
def export_report(
    format: str = Query(default="json", pattern="^(json|csv)$"),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    include_simulated: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ensure_reports_access(current_user, db)
    summary = get_reports_summary(
        date_from=date_from,
        date_to=date_to,
        include_simulated=include_simulated,
        compare=True,
        current_user=current_user,
        db=db,
    )

    if format == "json":
        body = json.dumps(summary, indent=2)
        return Response(
            content=body,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="sentinel-intelligence-report.json"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Section", "Metric", "Value"])
    writer.writerow(["Meta", "Generated At (UTC)", summary["generated_at"]])
    writer.writerow(["Meta", "Include Simulated Alerts", summary["filters"]["include_simulated"]])
    writer.writerow(["Totals", "Total Alerts", summary["totals"]["total_alerts"]])
    writer.writerow(["Totals", "Critical Alerts", summary["totals"]["critical_alerts"]])
    writer.writerow(["Totals", "High Alerts", summary["totals"]["high_alerts"]])
    writer.writerow(["Totals", "Simulated Alerts", summary["totals"]["simulated_alerts"]])
    writer.writerow(["Totals", "Imported Alerts", summary["totals"]["imported_alerts"]])
    for s in summary["severity_distribution"]:
        writer.writerow(["Severity Distribution", s["severity"], s["count"]])
    for c in summary["category_distribution"]:
        writer.writerow(["Category Distribution", c["category"], c["count"]])
    ai = summary["ai_enrichment"]
    writer.writerow(["AI Enrichment", "Total Runs", ai["total_runs"]])
    writer.writerow(["AI Enrichment", "Completed", ai["completed"]])
    writer.writerow(["AI Enrichment", "Failed", ai["failed"]])
    writer.writerow(["AI Enrichment", "Success Rate", ai["success_rate"] if ai["success_rate"] is not None else "N/A"])
    writer.writerow(["AI Enrichment", "Avg Latency (ms)", ai["avg_latency_ms"] if ai["avg_latency_ms"] is not None else "N/A"])
    ack = summary["acknowledgement"]
    writer.writerow(["Acknowledgement", "Acknowledged Alerts", ack["acknowledged_count"]])
    writer.writerow(["Acknowledgement", "Avg Ack Time (min)", ack["avg_ack_minutes"] if ack["avg_ack_minutes"] is not None else "N/A"])
    for b in summary["review_outcomes"]["breakdown"]:
        writer.writerow(["Analyst Review Outcomes", b["decision"], b["count"]])

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="sentinel-intelligence-report.csv"'},
    )
