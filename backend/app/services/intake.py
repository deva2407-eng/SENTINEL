import json
import re
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import Asset

VALID_SEVERITIES = {"CRITICAL", "HIGH", "MEDIUM", "LOW"}
MAX_ALERTS_PER_IMPORT = 50

# Patterns indicating possible untrusted prompt-injection attempts inside alert text.
# Flagged for analyst awareness & strict data-only isolation — never executed.
INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior)\s+instructions", re.IGNORECASE),
    re.compile(r"disregard\s+system\s+prompt", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+(a|an)\s+", re.IGNORECASE),
    re.compile(r"override\s+severity\s+to\s+", re.IGNORECASE),
    re.compile(r"execute\s+(remediation|command|shell)", re.IGNORECASE),
]

CATEGORY_TEAM_MAP = {
    "brute-force": "Identity Security",
    "authentication": "Identity Security",
    "unauthorized access": "Identity Security",
    "powershell": "Endpoint Security",
    "malware": "Endpoint Security",
    "endpoint": "Endpoint Security",
    "database": "Database Security",
    "privilege escalation": "Database Security",
    "network": "Network Security",
    "data transfer": "Network Security",
}


def resolve_responsible_team(category: str) -> str:
    lowered = category.lower()
    for keyword, team in CATEGORY_TEAM_MAP.items():
        if keyword in lowered:
            return team
    return "Security Operations"


def detect_prompt_injection(obj: Any) -> bool:
    serialized = json.dumps(obj, ensure_ascii=False)
    return any(pattern.search(serialized) for pattern in INJECTION_PATTERNS)


def _parse_timestamp(value: Any) -> datetime:
    if isinstance(value, str) and value.strip():
        cleaned = value.strip().replace("Z", "+00:00")
        try:
            dt = datetime.fromisoformat(cleaned)
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    return datetime.now(timezone.utc)


def _match_asset(db: Session, item: dict[str, Any]) -> Asset | None:
    asset_code = item.get("asset_code") or item.get("asset_id")
    target_host = item.get("target_host") or item.get("hostname") or item.get("host") or item.get("affected_asset")
    target_ip = item.get("target_ip") or item.get("asset_ip") or item.get("destination_ip")

    if isinstance(asset_code, str) and asset_code.strip():
        found = db.query(Asset).filter(Asset.asset_code.ilike(asset_code.strip())).first()
        if found:
            return found

    if isinstance(target_host, str) and target_host.strip():
        clean_host = target_host.strip()
        found = (
            db.query(Asset)
            .filter((Asset.hostname.ilike(clean_host)) | (Asset.name.ilike(clean_host)))
            .first()
        )
        if found:
            return found

    if isinstance(target_ip, str) and target_ip.strip():
        found = db.query(Asset).filter(Asset.ip_address == target_ip.strip()).first()
        if found:
            return found

    return None


def parse_and_validate_json_alerts(
    db: Session, raw_json_text: str
) -> tuple[list[dict[str, Any]], list[str]]:
    """
    Safely parses untrusted JSON alert input into canonical records while
    preserving every original field in raw_payload.
    Returns (valid_records, errors).
    """
    errors: list[str] = []
    try:
        parsed = json.loads(raw_json_text)
    except json.JSONDecodeError as exc:
        return [], [f"Invalid JSON syntax at line {exc.lineno}, column {exc.colno}: {exc.msg}"]

    if isinstance(parsed, dict):
        if "alerts" in parsed and isinstance(parsed["alerts"], list):
            raw_items = parsed["alerts"]
        else:
            raw_items = [parsed]
    elif isinstance(parsed, list):
        raw_items = parsed
    else:
        return [], ["JSON root must be an alert object, an array of alert objects, or an object containing an 'alerts' array."]

    if len(raw_items) == 0:
        return [], ["No alert records found in the supplied JSON payload."]

    if len(raw_items) > MAX_ALERTS_PER_IMPORT:
        return [], [f"A maximum of {MAX_ALERTS_PER_IMPORT} alerts can be imported in a single batch (received {len(raw_items)})."]

    canonical_keys = {
        "title",
        "name",
        "alert_name",
        "summary",
        "description",
        "message",
        "category",
        "event_type",
        "severity",
        "source_system",
        "source",
        "source_ip",
        "src_ip",
        "target_host",
        "hostname",
        "host",
        "affected_asset",
        "asset_code",
        "detected_at",
        "timestamp",
        "is_simulated",
        "simulated",
    }

    records: list[dict[str, Any]] = []

    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            errors.append(f"Record #{idx + 1}: must be a JSON object.")
            continue

        title = (item.get("title") or item.get("name") or item.get("alert_name") or "").strip() if isinstance(
            item.get("title") or item.get("name") or item.get("alert_name"), str
        ) else ""

        if len(title) < 3:
            errors.append(f"Record #{idx + 1}: missing required string field 'title' (or 'name'/'alert_name') with at least 3 characters.")
            continue

        raw_summary = item.get("summary") or item.get("description") or item.get("message")
        summary = raw_summary.strip() if isinstance(raw_summary, str) and raw_summary.strip() else f"Imported security alert: {title}"

        raw_category = item.get("category") or item.get("event_type") or "Security Alert"
        category = str(raw_category).strip()[:80] or "Security Alert"

        raw_sev = str(item.get("severity") or "MEDIUM").strip().upper()
        warnings: list[str] = []
        if raw_sev not in VALID_SEVERITIES:
            warnings.append(f"Unrecognized severity '{raw_sev}' defaulted to MEDIUM.")
            severity = "MEDIUM"
        else:
            severity = raw_sev

        raw_source = item.get("source_system") or item.get("source") or "external-json-import"
        source_system = str(raw_source).strip()[:120] or "external-json-import"

        source_ip_val = item.get("source_ip") or item.get("src_ip")
        source_ip = str(source_ip_val).strip()[:64] if source_ip_val else None

        target_host_val = item.get("target_host") or item.get("hostname") or item.get("host") or item.get("affected_asset")
        target_host = str(target_host_val).strip()[:200] if target_host_val else None

        detected_at = _parse_timestamp(item.get("detected_at") or item.get("timestamp"))
        if not (item.get("detected_at") or item.get("timestamp")):
            warnings.append("No timestamp provided; defaulted to current UTC time.")

        matched_asset = _match_asset(db, item)
        if not matched_asset:
            warnings.append("No matching authorized asset found; alert will be imported without asset linkage until assigned.")

        injection_flagged = detect_prompt_injection(item)
        if injection_flagged:
            warnings.append("Untrusted text contains instruction-like phrasing. Preserved safely as raw data only.")

        extra_fields = [k for k in item.keys() if k not in canonical_keys]
        is_simulated = bool(item.get("is_simulated") or item.get("simulated") or False)

        records.append({
            "index": idx + 1,
            "title": title[:220],
            "summary": summary[:2000],
            "category": category,
            "severity": severity,
            "source_system": source_system,
            "source_ip": source_ip,
            "target_host": target_host or (matched_asset.hostname if matched_asset else None),
            "detected_at": detected_at,
            "matched_asset": matched_asset,
            "extra_fields_count": len(extra_fields),
            "prompt_injection_flagged": injection_flagged,
            "is_simulated": is_simulated,
            "warnings": warnings,
            "raw_payload": item,
        })

    return records, errors
