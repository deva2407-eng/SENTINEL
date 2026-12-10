import json
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import (
    Alert,
    AlertTimelineEvent,
    Asset,
    AuditEvent,
    Notification,
    User,
)


def seed_initial_data(db: Session) -> None:
    """Idempotently seed baseline users, authorized assets, and starter simulated alerts."""
    if db.query(User).count() > 0:
        return

    now = datetime.now(timezone.utc)

    admin = User(
        full_name="Aarav Mehta",
        username="admin",
        email="admin@sentinel.sec",
        password_hash=hash_password("SentinelAdmin!2026"),
        role="ADMIN",
        department="Security Architecture",
        job_title="Lead Security Administrator",
        is_active=True,
    )
    analyst = User(
        full_name="Riya Sharma",
        username="analyst",
        email="analyst@sentinel.sec",
        password_hash=hash_password("SentinelAnalyst!2026"),
        role="ANALYST",
        department="Security Operations Centre",
        job_title="Tier-2 SOC Analyst",
        is_active=True,
    )
    analyst2 = User(
        full_name="Maya Chen",
        username="maya.chen",
        email="maya.chen@sentinel.sec",
        password_hash=hash_password("SentinelAnalyst!2026"),
        role="ANALYST",
        department="Identity & Endpoint Response",
        job_title="Incident Triage Analyst",
        is_active=True,
    )
    db.add_all([admin, analyst, analyst2])
    db.flush()

    assets = [
        Asset(
            asset_code="AST-001",
            name="Customer Portal Web Server",
            category="WEBSITE",
            hostname="portal-web-02.corp.local",
            ip_address="10.24.10.18",
            operating_system="Ubuntu 24.04 LTS",
            business_owner="Priya Nair",
            department="Digital Commerce",
            criticality="CRITICAL",
            approved_connections_json=json.dumps([
                "api-gateway-01.corp.local (HTTPS 443)",
                "sso-idp-01.corp.local (OIDC 443)",
                "waf-edge-west (TLS 443)",
            ]),
            notes="Public-facing authentication and customer account portal behind enterprise WAF.",
        ),
        Asset(
            asset_code="AST-002",
            name="Finance Ledger Primary Database",
            category="DATABASE",
            hostname="fin-db-primary.corp.local",
            ip_address="10.24.40.12",
            operating_system="Red Hat Enterprise Linux 9.4",
            business_owner="Vikram Desai",
            department="Corporate Finance",
            criticality="CRITICAL",
            approved_connections_json=json.dumps([
                "erp-app-01.corp.local (PostgreSQL 5432)",
                "backup-vault-01.corp.local (TLS 5432)",
            ]),
            notes="Stores regulated financial ledger records; strict change-window policy applies.",
        ),
        Asset(
            asset_code="AST-003",
            name="Identity Federation Server",
            category="SERVER",
            hostname="sso-idp-01.corp.local",
            ip_address="10.24.12.5",
            operating_system="Windows Server 2022",
            business_owner="Daniel Brooks",
            department="Identity Security",
            criticality="CRITICAL",
            approved_connections_json=json.dumps([
                "ad-dc-01.corp.local (LDAPS 636)",
                "portal-web-02.corp.local (HTTPS 443)",
            ]),
            notes="Central SAML/OIDC identity broker for workforce and privileged accounts.",
        ),
        Asset(
            asset_code="AST-004",
            name="Build & Artifact Application Server",
            category="SERVER",
            hostname="ci-runner-04.eng.local",
            ip_address="10.24.30.44",
            operating_system="Ubuntu 22.04 LTS",
            business_owner="Liam O'Connor",
            department="Platform Engineering",
            criticality="HIGH",
            approved_connections_json=json.dumps([
                "git-internal.corp.local (SSH 22)",
                "artifact-registry.corp.local (HTTPS 443)",
            ]),
            notes="Automated CI build worker with scoped read-only artifact credentials.",
        ),
        Asset(
            asset_code="AST-005",
            name="Executive Finance Workstation",
            category="ENDPOINT",
            hostname="wkst-fin-118.corp.local",
            ip_address="10.24.82.118",
            operating_system="Windows 11 Enterprise 24H2",
            business_owner="Elena Rostova",
            department="Corporate Finance",
            criticality="HIGH",
            approved_connections_json=json.dumps([
                "vpn-gw-01.corp.local (WireGuard/TLS)",
                "erp-app-01.corp.local (HTTPS 443)",
            ]),
            notes="Managed corporate endpoint enrolled in EDR monitoring.",
        ),
        Asset(
            asset_code="AST-006",
            name="Core Perimeter Firewall Gateway",
            category="NETWORK",
            hostname="fw-edge-01.net.local",
            ip_address="10.24.0.1",
            operating_system="PAN-OS 11.1",
            business_owner="Marcus Vance",
            department="Network Operations",
            criticality="HIGH",
            approved_connections_json=json.dumps([
                "core-sw-01.net.local (Trunk)",
                "siem-collector-01.sec.local (Syslog TLS 6514)",
            ]),
            notes="Primary egress/ingress inspection gateway exporting telemetry to SIEM.",
        ),
        Asset(
            asset_code="AST-007",
            name="Internal HR Knowledge Portal",
            category="WEBSITE",
            hostname="hr-portal.corp.local",
            ip_address="10.24.18.22",
            operating_system="Debian 12",
            business_owner="Ananya Iyer",
            department="People Operations",
            criticality="MEDIUM",
            approved_connections_json=json.dumps([
                "sso-idp-01.corp.local (HTTPS 443)",
            ]),
            notes="Internal intranet portal accessible only over corporate VPN.",
        ),
        Asset(
            asset_code="AST-008",
            name="QA Staging Analytics Endpoint",
            category="ENDPOINT",
            hostname="wkst-qa-09.corp.local",
            ip_address="10.24.91.9",
            operating_system="macOS 15.2",
            business_owner="Noah Kim",
            department="Quality Engineering",
            criticality="LOW",
            approved_connections_json=json.dumps([
                "staging-web-01.corp.local (HTTPS 443)",
            ]),
            notes="Non-production testing laptop with isolated staging access.",
        ),
    ]
    db.add_all(assets)
    db.flush()

    # Starter SIMULATED alerts so first-time users immediately see real database records
    starter_alerts = [
        {
            "alert_code": "ALT-2026-0001",
            "title": "Unscheduled Privileged Role Grant on Finance Ledger Database",
            "summary": "Database audit monitor observed role escalation to db_owner for service account svc-report-sync outside any approved maintenance window.",
            "category": "Privilege Escalation",
            "severity": "CRITICAL",
            "status": "NEW",
            "source_system": "db-audit-monitor",
            "ingestion_method": "SYNTHETIC",
            "is_simulated": True,
            "source_ip": "10.24.30.44",
            "target_host": "fin-db-primary.corp.local",
            "responsible_team": "Database Security",
            "asset": assets[1],
            "assigned_to": analyst,
            "detected_at": now - timedelta(minutes=24),
            "raw_payload": {
                "event_id": "SIM-DB-9041",
                "simulated": True,
                "source_system": "db-audit-monitor",
                "event_type": "db.role_assignment_changed",
                "actor": "svc-report-sync",
                "granted_role": "db_owner",
                "target_host": "fin-db-primary.corp.local",
                "source_ip": "10.24.30.44",
                "change_ticket": None,
                "timestamp": (now - timedelta(minutes=24)).isoformat(),
            },
        },
        {
            "alert_code": "ALT-2026-0002",
            "title": "High-Velocity Failed Login Burst on Customer Portal",
            "summary": "Web authentication monitor recorded 148 failed login attempts within 5 minutes targeting 23 distinct accounts from a single external IP.",
            "category": "Brute-Force Login",
            "severity": "HIGH",
            "status": "INVESTIGATING",
            "source_system": "web-auth-monitor",
            "ingestion_method": "SYNTHETIC",
            "is_simulated": True,
            "source_ip": "198.51.100.42",
            "target_host": "portal-web-02.corp.local",
            "responsible_team": "Identity Security",
            "asset": assets[0],
            "assigned_to": analyst,
            "detected_at": now - timedelta(hours=2, minutes=10),
            "raw_payload": {
                "event_id": "SIM-AUTH-8419",
                "simulated": True,
                "source_system": "web-auth-monitor",
                "event_type": "auth.failed_login_burst",
                "target_host": "portal-web-02.corp.local",
                "source_ip": "198.51.100.42",
                "attempts_5m": 148,
                "distinct_usernames": 23,
                "http_user_agent": "python-requests/2.31.0",
                "timestamp": (now - timedelta(hours=2, minutes=10)).isoformat(),
            },
        },
        {
            "alert_code": "ALT-2026-0003",
            "title": "Encoded PowerShell Execution Detected on Finance Workstation",
            "summary": "Endpoint telemetry flagged powershell.exe spawned by WINWORD.EXE with -EncodedCommand parameters attempting outbound DNS resolution.",
            "category": "Suspicious PowerShell",
            "severity": "HIGH",
            "status": "NEW",
            "source_system": "edr-telemetry-sensor",
            "ingestion_method": "SYNTHETIC",
            "is_simulated": True,
            "source_ip": "10.24.82.118",
            "target_host": "wkst-fin-118.corp.local",
            "responsible_team": "Endpoint Security",
            "asset": assets[4],
            "assigned_to": analyst2,
            "detected_at": now - timedelta(hours=4, minutes=35),
            "raw_payload": {
                "event_id": "SIM-EDR-4412",
                "simulated": True,
                "source_system": "edr-telemetry-sensor",
                "event_type": "process.suspicious_powershell",
                "parent_process": "WINWORD.EXE",
                "process_name": "powershell.exe",
                "command_flags": "-NoProfile -WindowStyle Hidden -EncodedCommand [REDACTED_SAMPLE]",
                "target_host": "wkst-fin-118.corp.local",
                "user": "erostova",
                "timestamp": (now - timedelta(hours=4, minutes=35)).isoformat(),
            },
        },
        {
            "alert_code": "ALT-2026-0004",
            "title": "Unusual Outbound Staging Transfer Volume Observed",
            "summary": "Network flow monitor detected 1.8 GB outbound HTTPS transfer from CI build runner to an uncategorized external storage endpoint.",
            "category": "Unusual Data Transfer",
            "severity": "MEDIUM",
            "status": "NEW",
            "source_system": "netflow-collector",
            "ingestion_method": "SYNTHETIC",
            "is_simulated": True,
            "source_ip": "10.24.30.44",
            "target_host": "ci-runner-04.eng.local",
            "responsible_team": "Network Security",
            "asset": assets[3],
            "assigned_to": None,
            "detected_at": now - timedelta(hours=7, minutes=15),
            "raw_payload": {
                "event_id": "SIM-NET-3190",
                "simulated": True,
                "source_system": "netflow-collector",
                "event_type": "network.high_egress_volume",
                "source_host": "ci-runner-04.eng.local",
                "source_ip": "10.24.30.44",
                "destination_ip": "203.0.113.77",
                "destination_port": 443,
                "bytes_out": 1932735283,
                "timestamp": (now - timedelta(hours=7, minutes=15)).isoformat(),
            },
        },
    ]

    for item in starter_alerts:
        alert = Alert(
            alert_code=item["alert_code"],
            title=item["title"],
            summary=item["summary"],
            category=item["category"],
            severity=item["severity"],
            status=item["status"],
            source_system=item["source_system"],
            ingestion_method=item["ingestion_method"],
            is_simulated=item["is_simulated"],
            source_ip=item["source_ip"],
            target_host=item["target_host"],
            responsible_team=item["responsible_team"],
            asset_id=item["asset"].id,
            assigned_to_id=item["assigned_to"].id if item["assigned_to"] else None,
            assigned_at=item["detected_at"] if item["assigned_to"] else None,
            created_by_id=admin.id,
            raw_payload_json=json.dumps(item["raw_payload"], indent=2),
            normalized_evidence_json=json.dumps(item["raw_payload"]),
            detected_at=item["detected_at"],
            acknowledged_at=(item["detected_at"] + timedelta(minutes=12)) if item["status"] == "INVESTIGATING" else None,
        )
        db.add(alert)
        db.flush()

        db.add(
            AlertTimelineEvent(
                alert_id=alert.id,
                actor_id=admin.id,
                event_type="ALERT_GENERATED",
                title="Simulated alert generated for workspace baseline",
                details=f"Source: {alert.source_system} · Linked asset: {item['asset'].name} ({item['asset'].asset_code})",
                created_at=item["detected_at"],
            )
        )
        if item["status"] == "INVESTIGATING":
            db.add(
                AlertTimelineEvent(
                    alert_id=alert.id,
                    actor_id=analyst.id,
                    event_type="STATUS_CHANGED",
                    title="Analyst marked alert as Investigating",
                    details="Initial login-velocity verification started.",
                    created_at=item["detected_at"] + timedelta(minutes=12),
                )
            )

        db.add(
            Notification(
                user_id=None,
                alert_id=alert.id,
                severity=alert.severity,
                category="ALERT_INGESTED",
                title=f"{alert.severity} Alert: {alert.title}",
                message=f"[SIMULATED] Affected asset: {item['asset'].name} ({item['asset'].asset_code})",
                target_route=f"/app/alerts/{alert.id}",
                dedupe_key=f"seed-alert-{alert.alert_code}",
                is_read=(item["status"] == "INVESTIGATING"),
                created_at=item["detected_at"],
            )
        )

    db.add(
        AuditEvent(
            actor_id=admin.id,
            action="WORKSPACE_SEEDED",
            entity_type="SYSTEM",
            entity_id="init",
            details_json=json.dumps({"assets": len(assets), "simulated_alerts": len(starter_alerts)}),
        )
    )
    db.commit()
