from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    username: Mapped[str] = mapped_column(String(60), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="ANALYST")  # ANALYST | ADMIN
    department: Mapped[str] = mapped_column(String(120), nullable=False, default="Security Operations")
    job_title: Mapped[str] = mapped_column(String(120), nullable=False, default="Security Analyst")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class Asset(Base):
    __tablename__ = "assets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    asset_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)  # WEBSITE|SERVER|DATABASE|ENDPOINT|NETWORK
    hostname: Mapped[str | None] = mapped_column(String(200), nullable=True, index=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    operating_system: Mapped[str | None] = mapped_column(String(120), nullable=True)
    business_owner: Mapped[str] = mapped_column(String(120), nullable=False)
    department: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    criticality: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # CRITICAL|HIGH|MEDIUM|LOW
    approved_connections_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    alerts: Mapped[list["Alert"]] = relationship(back_populates="asset")


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (
        Index("idx_alerts_severity_status", "severity", "status"),
        Index("idx_alerts_detected_at", "detected_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, index=True)  # CRITICAL|HIGH|MEDIUM|LOW
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="NEW", index=True)  # NEW|ENRICHED|INVESTIGATING|PENDING_REVIEW|CLOSED
    source_system: Mapped[str] = mapped_column(String(120), nullable=False)
    ingestion_method: Mapped[str] = mapped_column(String(32), nullable=False, default="JSON_IMPORT")  # JSON_IMPORT|SYNTHETIC|MONITORING
    is_simulated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    prompt_injection_flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    source_ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    target_host: Mapped[str | None] = mapped_column(String(200), nullable=True)
    responsible_team: Mapped[str | None] = mapped_column(String(120), nullable=True)

    asset_id: Mapped[int | None] = mapped_column(ForeignKey("assets.id", ondelete="SET NULL"), nullable=True, index=True)
    assigned_to_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # Immutable original source record preserved verbatim
    raw_payload_json: Mapped[str] = mapped_column(Text, nullable=False)
    normalized_evidence_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")

    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    assigned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    assignment_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Administrative metadata edit tracking (never modifies raw_payload_json)
    metadata_edited: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_edited_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    asset: Mapped[Asset | None] = relationship(back_populates="alerts")
    assigned_to: Mapped[User | None] = relationship(foreign_keys=[assigned_to_id])
    created_by: Mapped[User | None] = relationship(foreign_keys=[created_by_id])
    last_edited_by: Mapped[User | None] = relationship(foreign_keys=[last_edited_by_id])
    notes: Mapped[list["InvestigationNote"]] = relationship(
        back_populates="alert", cascade="all, delete-orphan", order_by="InvestigationNote.created_at.desc()"
    )
    timeline: Mapped[list["AlertTimelineEvent"]] = relationship(
        back_populates="alert", cascade="all, delete-orphan", order_by="AlertTimelineEvent.created_at.desc()"
    )
    analyses: Mapped[list["AIAnalysis"]] = relationship(
        back_populates="alert", cascade="all, delete-orphan", order_by="desc(AIAnalysis.id)"
    )
    reviews: Mapped[list["AnalystReview"]] = relationship(
        back_populates="alert", cascade="all, delete-orphan", order_by="desc(AnalystReview.id)"
    )


class InvestigationNote(Base):
    __tablename__ = "investigation_notes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    alert: Mapped[Alert] = relationship(back_populates="notes")
    author: Mapped[User | None] = relationship()


class AlertTimelineEvent(Base):
    __tablename__ = "alert_timeline_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    event_type: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    alert: Mapped[Alert] = relationship(back_populates="timeline")
    actor: Mapped[User | None] = relationship()


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    alert_id: Mapped[int | None] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"), nullable=True, index=True)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="LOW")
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    target_route: Mapped[str] = mapped_column(String(200), nullable=False, default="/app/alerts")
    dedupe_key: Mapped[str] = mapped_column(String(180), unique=True, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[str | None] = mapped_column(String(60), nullable=True)
    details_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    actor: Mapped[User | None] = relationship()


class AIAnalysis(Base):
    __tablename__ = "ai_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False, index=True)
    triggered_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="COMPLETED")  # COMPLETED | FAILED
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(48), nullable=False)
    input_context_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    structured_output_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    suggested_risk: Mapped[str | None] = mapped_column(String(16), nullable=True)
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    token_usage_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Batch 2 additive fields
    validation_passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    unsupported_claims_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    redacted_fields_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_mock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    prompt_snapshot_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    alert: Mapped[Alert] = relationship(back_populates="analyses")
    triggered_by: Mapped[User | None] = relationship()


class AnalystReview(Base):
    __tablename__ = "analyst_reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False, index=True)
    analysis_id: Mapped[int | None] = mapped_column(ForeignKey("ai_analyses.id", ondelete="SET NULL"), nullable=True)
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decision: Mapped[str] = mapped_column(String(32), nullable=False)  # ACKNOWLEDGED|APPROVED|REANALYSIS_REQUESTED|ESCALATED|NOTE_ADDED
    previous_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    new_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    alert: Mapped[Alert] = relationship(back_populates="reviews")
    reviewer: Mapped[User | None] = relationship()


class PromptModule(Base):
    __tablename__ = "prompt_modules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    versions: Mapped[list["PromptVersion"]] = relationship(
        back_populates="module", cascade="all, delete-orphan", order_by="PromptVersion.id.desc()"
    )


class PromptVersion(Base):
    __tablename__ = "prompt_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    module_id: Mapped[int] = mapped_column(ForeignKey("prompt_modules.id", ondelete="CASCADE"), nullable=False, index=True)
    version_tag: Mapped[str] = mapped_column(String(32), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    change_description: Mapped[str] = mapped_column(String(300), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    rolled_back_from_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    module: Mapped[PromptModule] = relationship(back_populates="versions")
    created_by: Mapped[User | None] = relationship()


class PromptTestRun(Base):
    __tablename__ = "prompt_test_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    module_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_modules.id", ondelete="SET NULL"), nullable=True)
    prompt_version_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_versions.id", ondelete="SET NULL"), nullable=True)
    prompt_version_tag: Mapped[str] = mapped_column(String(48), nullable=False)
    alert_id: Mapped[int | None] = mapped_column(ForeignKey("alerts.id", ondelete="SET NULL"), nullable=True)
    asset_id: Mapped[int | None] = mapped_column(ForeignKey("assets.id", ondelete="SET NULL"), nullable=True)
    sample_label: Mapped[str] = mapped_column(String(200), nullable=False)
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    is_mock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)  # COMPLETED | FAILED
    input_context_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    structured_output_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    validation_passed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    unsupported_claims_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    token_usage_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    triggered_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    triggered_by: Mapped[User | None] = relationship()


class PromptComparison(Base):
    __tablename__ = "prompt_comparisons"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    module_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_modules.id", ondelete="SET NULL"), nullable=True)
    version_a_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_versions.id", ondelete="SET NULL"), nullable=True)
    version_b_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_versions.id", ondelete="SET NULL"), nullable=True)
    alert_id: Mapped[int | None] = mapped_column(ForeignKey("alerts.id", ondelete="SET NULL"), nullable=True)
    sample_label: Mapped[str] = mapped_column(String(200), nullable=False)
    run_a_id: Mapped[int] = mapped_column(ForeignKey("prompt_test_runs.id", ondelete="CASCADE"), nullable=False)
    run_b_id: Mapped[int] = mapped_column(ForeignKey("prompt_test_runs.id", ondelete="CASCADE"), nullable=False)
    diff_summary_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class EvaluationRun(Base):
    __tablename__ = "evaluation_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    module_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_modules.id", ondelete="SET NULL"), nullable=True)
    prompt_version_id: Mapped[int | None] = mapped_column(ForeignKey("prompt_versions.id", ondelete="SET NULL"), nullable=True)
    prompt_version_tag: Mapped[str] = mapped_column(String(64), nullable=False)
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    is_mock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sample_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    metrics_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    results_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    triggered_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)

    triggered_by: Mapped[User | None] = relationship()


class SoundPolicy(Base):
    __tablename__ = "sound_policies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    critical_mandatory_sound: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    allow_analyst_mute_high: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    critical_repeat_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=6)
    default_volume: Mapped[float] = mapped_column(Float, nullable=False, default=0.75)
    updated_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class UserSoundPreference(Base):
    __tablename__ = "user_sound_preferences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    master_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    critical_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    high_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    volume: Mapped[float] = mapped_column(Float, nullable=False, default=0.75)
    audio_onboarded: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class WorkspaceSetting(Base):
    __tablename__ = "workspace_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    workspace_name: Mapped[str] = mapped_column(String(120), nullable=False, default="SENTINEL SOC Workspace")
    organization_name: Mapped[str] = mapped_column(String(160), nullable=False, default="Enterprise Security Operations")
    environment_label: Mapped[str] = mapped_column(String(48), nullable=False, default="Operations")
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="UTC")
    default_alert_page_size: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    analysts_can_view_reports: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # Alert ingestion configuration
    max_import_batch_size: Mapped[int] = mapped_column(Integer, nullable=False, default=50)
    allow_synthetic_generation: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    require_json_preview: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    # Groq AI configuration overrides (never stores GROQ_API_KEY)
    ai_model_override: Mapped[str | None] = mapped_column(String(120), nullable=True)
    ai_timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=45)
    ai_max_retries: Mapped[int] = mapped_column(Integer, nullable=False, default=2)

    # Sensitive-data redaction settings
    redaction_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    redact_passwords: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    redact_tokens_jwt: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    redact_api_keys: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    redact_cookies_sessions: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    redact_inline_secrets: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)

    updated_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class SeverityRule(Base):
    __tablename__ = "severity_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category_pattern: Mapped[str] = mapped_column(String(120), nullable=False)  # substring or '*'
    asset_criticality: Mapped[str] = mapped_column(String(16), nullable=False, default="ANY")  # ANY|CRITICAL|HIGH|MEDIUM|LOW
    target_severity: Mapped[str] = mapped_column(String(16), nullable=False)  # CRITICAL|HIGH|MEDIUM|LOW
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    description: Mapped[str | None] = mapped_column(String(400), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class OwnershipRoute(Base):
    __tablename__ = "ownership_routes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category_pattern: Mapped[str] = mapped_column(String(120), nullable=False)  # substring or '*'
    min_severity: Mapped[str] = mapped_column(String(16), nullable=False, default="LOW")  # LOW|MEDIUM|HIGH|CRITICAL
    responsible_team: Mapped[str] = mapped_column(String(120), nullable=False)
    default_assignee_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    default_assignee: Mapped[User | None] = relationship(foreign_keys=[default_assignee_id])
