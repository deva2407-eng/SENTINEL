from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import OwnershipRoute, SeverityRule, User, WorkspaceSetting


def seed_batch3_defaults(db: Session) -> None:
    """Idempotently seeds WorkspaceSetting, baseline SeverityRules, and OwnershipRoutes."""
    admin = db.query(User).filter(User.role == "ADMIN").first()
    analyst = db.query(User).filter(User.username == "analyst").first()
    analyst2 = db.query(User).filter(User.username == "maya.chen").first()
    admin_id = admin.id if admin else None

    if db.query(WorkspaceSetting).count() == 0:
        db.add(
            WorkspaceSetting(
                workspace_name="SENTINEL SOC Workspace",
                organization_name="Enterprise Security Operations",
                environment_label="Operations",
                timezone="UTC",
                default_alert_page_size=12,
                analysts_can_view_reports=True,
                max_import_batch_size=50,
                allow_synthetic_generation=True,
                require_json_preview=True,
                ai_model_override=None,
                ai_timeout_seconds=settings.ai_timeout_seconds,
                ai_max_retries=settings.ai_max_retries,
                redaction_enabled=True,
                redact_passwords=True,
                redact_tokens_jwt=True,
                redact_api_keys=True,
                redact_cookies_sessions=True,
                redact_inline_secrets=True,
                updated_by_id=admin_id,
            )
        )

    if db.query(SeverityRule).count() == 0:
        db.add_all(
            [
                SeverityRule(
                    name="Privilege Escalation on Critical Assets",
                    category_pattern="Privilege Escalation",
                    asset_criticality="CRITICAL",
                    target_severity="CRITICAL",
                    priority=10,
                    is_active=True,
                    description="Elevates privilege escalation alerts affecting CRITICAL assets to Critical severity.",
                    created_by_id=admin_id,
                ),
                SeverityRule(
                    name="Malware Detection on High/Critical Assets",
                    category_pattern="Malware",
                    asset_criticality="HIGH",
                    target_severity="CRITICAL",
                    priority=20,
                    is_active=True,
                    description="Treats confirmed malware signatures on High-criticality endpoints as Critical.",
                    created_by_id=admin_id,
                ),
                SeverityRule(
                    name="Brute-Force Against Critical Public Portals",
                    category_pattern="Brute-Force",
                    asset_criticality="CRITICAL",
                    target_severity="HIGH",
                    priority=30,
                    is_active=True,
                    description="Ensures credential stuffing or brute-force bursts on Critical websites are at least High.",
                    created_by_id=admin_id,
                ),
                SeverityRule(
                    name="Suspicious PowerShell Telemetry",
                    category_pattern="PowerShell",
                    asset_criticality="ANY",
                    target_severity="HIGH",
                    priority=40,
                    is_active=True,
                    description="Assigns High rule-based severity to obfuscated or suspicious PowerShell activity.",
                    created_by_id=admin_id,
                ),
            ]
        )

    if db.query(OwnershipRoute).count() == 0:
        db.add_all(
            [
                OwnershipRoute(
                    name="Authentication & Unauthorized Access",
                    category_pattern="Brute-Force",
                    min_severity="LOW",
                    responsible_team="Identity Security",
                    default_assignee_id=analyst.id if analyst else None,
                    priority=10,
                    is_active=True,
                    created_by_id=admin_id,
                ),
                OwnershipRoute(
                    name="Unauthorized Access Incidents",
                    category_pattern="Unauthorized Access",
                    min_severity="LOW",
                    responsible_team="Identity Security",
                    default_assignee_id=analyst.id if analyst else None,
                    priority=15,
                    is_active=True,
                    created_by_id=admin_id,
                ),
                OwnershipRoute(
                    name="Endpoint Malware & PowerShell",
                    category_pattern="PowerShell",
                    min_severity="LOW",
                    responsible_team="Endpoint Security",
                    default_assignee_id=analyst2.id if analyst2 else None,
                    priority=20,
                    is_active=True,
                    created_by_id=admin_id,
                ),
                OwnershipRoute(
                    name="Endpoint Malware Detections",
                    category_pattern="Malware",
                    min_severity="LOW",
                    responsible_team="Endpoint Security",
                    default_assignee_id=analyst2.id if analyst2 else None,
                    priority=25,
                    is_active=True,
                    created_by_id=admin_id,
                ),
                OwnershipRoute(
                    name="Database & Privilege Escalation",
                    category_pattern="Privilege Escalation",
                    min_severity="LOW",
                    responsible_team="Database Security",
                    default_assignee_id=analyst.id if analyst else None,
                    priority=30,
                    is_active=True,
                    created_by_id=admin_id,
                ),
                OwnershipRoute(
                    name="Network & Data Transfer Anomalies",
                    category_pattern="Data Transfer",
                    min_severity="LOW",
                    responsible_team="Network Security",
                    default_assignee_id=None,
                    priority=40,
                    is_active=True,
                    created_by_id=admin_id,
                ),
            ]
        )

    db.commit()
