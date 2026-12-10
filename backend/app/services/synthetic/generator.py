from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from app.db.models import Asset

SYNTHETIC_SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "brute_force_login",
        "name": "Brute-Force Login Attempts",
        "category": "Brute-Force Login",
        "default_severity": "HIGH",
        "source_system": "web-auth-monitor",
        "default_source_ip": "198.51.100.64",
        "responsible_team": "Identity Security",
        "default_details": "Repeated failed authentication requests observed across multiple user accounts within a 5-minute window.",
        "event_type": "auth.failed_login_burst",
        "telemetry_template": {
            "attempts_5m": 192,
            "distinct_usernames": 18,
            "auth_protocol": "HTTPS/Form",
            "lockout_triggered": True,
        },
    },
    {
        "id": "suspicious_powershell",
        "name": "Suspicious PowerShell Activity",
        "category": "Suspicious PowerShell",
        "default_severity": "HIGH",
        "source_system": "edr-telemetry-sensor",
        "default_source_ip": "10.24.82.118",
        "responsible_team": "Endpoint Security",
        "default_details": "Obfuscated PowerShell process launched with hidden window flags from an unexpected parent application.",
        "event_type": "process.suspicious_powershell",
        "telemetry_template": {
            "parent_process": "OUTLOOK.EXE",
            "process_name": "powershell.exe",
            "flags": "-NoProfile -ExecutionPolicy Bypass -EncodedCommand [SIMULATED_PAYLOAD]",
            "amsi_result": "Suspicious",
        },
    },
    {
        "id": "malware_detection",
        "name": "Malware Detection",
        "category": "Malware Detection",
        "default_severity": "CRITICAL",
        "source_system": "endpoint-av-monitor",
        "default_source_ip": "10.24.82.118",
        "responsible_team": "Endpoint Security",
        "default_details": "Endpoint monitoring reported a known malicious signature hash inside a user downloads directory.",
        "event_type": "endpoint.malware_signature_match",
        "telemetry_template": {
            "file_path": "C:\\Users\\Public\\Downloads\\invoice_update.exe",
            "sha256_prefix": "e3b0c44298fc1c149afbf4c8996fb924",
            "signature_family": "Simulated.Loader.Generic",
            "quarantine_status": "Pending human review (simulated)",
        },
    },
    {
        "id": "unusual_data_transfer",
        "name": "Unusual Data Transfer",
        "category": "Unusual Data Transfer",
        "default_severity": "HIGH",
        "source_system": "netflow-collector",
        "default_source_ip": "10.24.30.44",
        "responsible_team": "Network Security",
        "default_details": "Sustained outbound data volume exceeding 30-day baseline sent to an uncategorized external IP over TLS.",
        "event_type": "network.anomalous_egress",
        "telemetry_template": {
            "bytes_transferred": 2481920410,
            "baseline_daily_avg_bytes": 140000000,
            "destination_ip": "203.0.113.88",
            "destination_port": 443,
        },
    },
    {
        "id": "privilege_escalation",
        "name": "Privilege Escalation",
        "category": "Privilege Escalation",
        "default_severity": "CRITICAL",
        "source_system": "iam-audit-monitor",
        "default_source_ip": "10.24.12.29",
        "responsible_team": "Database Security",
        "default_details": "Non-administrative service account granted elevated system or database privileges without a linked change ticket.",
        "event_type": "iam.privileged_role_assigned",
        "telemetry_template": {
            "actor_account": "svc-automation-sync",
            "target_role": "SuperAdmin / db_owner",
            "change_ticket_present": False,
            "mfa_verified": False,
        },
    },
    {
        "id": "unauthorized_access",
        "name": "Unauthorized Access",
        "category": "Unauthorized Access",
        "default_severity": "HIGH",
        "source_system": "access-control-monitor",
        "default_source_ip": "198.51.100.119",
        "responsible_team": "Identity Security",
        "default_details": "Successful session established from an unrecognized geographic region outside typical working hours.",
        "event_type": "auth.anomalous_login_success",
        "telemetry_template": {
            "geo_anomaly": True,
            "previous_known_country": "IN",
            "observed_country": "Unrecognized VPN Exit",
            "session_type": "Web SSO",
        },
    },
    {
        "id": "suspicious_network_activity",
        "name": "Suspicious Network Activity",
        "category": "Suspicious Network Activity",
        "default_severity": "MEDIUM",
        "source_system": "ids-sensor-perimeter",
        "default_source_ip": "10.24.18.22",
        "responsible_team": "Network Security",
        "default_details": "Periodic low-volume outbound beaconing pattern observed toward a newly registered external domain.",
        "event_type": "network.periodic_beacon_pattern",
        "telemetry_template": {
            "interval_seconds": 300,
            "observed_beacons": 19,
            "destination_domain": "telemetry-sync-sim.example.invalid",
            "protocol": "HTTPS",
        },
    },
]

SCENARIO_INDEX = {s["id"]: s for s in SYNTHETIC_SCENARIOS}


def build_synthetic_alert_payload(
    *,
    scenario_id: str,
    asset: Asset,
    severity: str,
    event_details: str | None,
    source_ip: str | None,
    detected_at: datetime | None,
) -> dict[str, Any]:
    scenario = SCENARIO_INDEX.get(scenario_id)
    if not scenario:
        raise ValueError(f"Unknown synthetic scenario: {scenario_id}")

    ts = detected_at or datetime.now(timezone.utc)
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)

    chosen_ip = (source_ip or scenario["default_source_ip"]).strip()
    summary = (event_details or scenario["default_details"]).strip()

    raw_payload = {
        "event_id": f"SIM-{uuid4().hex[:8].upper()}",
        "simulated": True,
        "simulation_disclaimer": "Synthetic security alert generated inside SENTINEL for controlled demonstration and testing.",
        "scenario_id": scenario["id"],
        "source_system": scenario["source_system"],
        "event_type": scenario["event_type"],
        "severity_reported": severity,
        "target_host": asset.hostname or asset.name,
        "target_asset_code": asset.asset_code,
        "source_ip": chosen_ip,
        "summary": summary,
        "timestamp": ts.isoformat(),
        **scenario["telemetry_template"],
    }

    return {
        "title": f"{scenario['name']} on {asset.name}",
        "summary": summary,
        "category": scenario["category"],
        "severity": severity,
        "source_system": scenario["source_system"],
        "responsible_team": scenario["responsible_team"],
        "source_ip": chosen_ip,
        "target_host": asset.hostname or asset.name,
        "detected_at": ts,
        "raw_payload": raw_payload,
    }
