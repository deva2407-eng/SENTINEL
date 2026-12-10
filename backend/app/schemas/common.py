from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field

SeverityLiteral = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
AlertStatusLiteral = Literal["NEW", "ENRICHED", "INVESTIGATING", "PENDING_REVIEW", "CLOSED"]
AssetCategoryLiteral = Literal["WEBSITE", "SERVER", "DATABASE", "ENDPOINT", "NETWORK"]
RoleLiteral = Literal["ANALYST", "ADMIN"]


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class UserSummary(BaseModel):
    id: int
    full_name: str
    username: str
    email: str
    role: RoleLiteral
    department: str
    job_title: str
    is_active: bool


class AssetCreateRequest(BaseModel):
    asset_code: str | None = Field(default=None, max_length=32)
    name: str = Field(min_length=2, max_length=160)
    category: AssetCategoryLiteral
    hostname: str | None = Field(default=None, max_length=200)
    ip_address: str | None = Field(default=None, max_length=64)
    operating_system: str | None = Field(default=None, max_length=120)
    business_owner: str = Field(min_length=2, max_length=120)
    department: str = Field(min_length=2, max_length=120)
    criticality: SeverityLiteral
    approved_connections: list[str] = Field(default_factory=list)
    notes: str | None = Field(default=None, max_length=2000)


class AssetUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    category: AssetCategoryLiteral | None = None
    hostname: str | None = Field(default=None, max_length=200)
    ip_address: str | None = Field(default=None, max_length=64)
    operating_system: str | None = Field(default=None, max_length=120)
    business_owner: str | None = Field(default=None, min_length=2, max_length=120)
    department: str | None = Field(default=None, min_length=2, max_length=120)
    criticality: SeverityLiteral | None = None
    approved_connections: list[str] | None = None
    notes: str | None = Field(default=None, max_length=2000)


class AlertStatusUpdateRequest(BaseModel):
    status: AlertStatusLiteral
    note: str | None = Field(default=None, max_length=1000)


class AlertAssignRequest(BaseModel):
    assigned_to_id: int | None = None
    assignment_note: str | None = Field(default=None, max_length=1000)


class AlertUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=220)
    summary: str | None = Field(default=None, min_length=5, max_length=4000)
    severity: SeverityLiteral | None = None
    category: str | None = Field(default=None, min_length=2, max_length=80)
    responsible_team: str | None = Field(default=None, max_length=120)
    asset_id: int | None = None
    edit_reason: str | None = Field(default=None, max_length=600)


class AlertReevaluateRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=600)


class InvestigationNoteCreateRequest(BaseModel):
    content: str = Field(min_length=2, max_length=4000)


class JsonImportRequest(BaseModel):
    raw_json: str = Field(min_length=2, max_length=500_000)
    filename: str | None = Field(default=None, max_length=180)
    assignment_note: str | None = Field(default=None, max_length=1000)


class SyntheticGenerateRequest(BaseModel):
    scenario_id: str = Field(min_length=2, max_length=64)
    asset_id: int
    severity: SeverityLiteral
    event_details: str | None = Field(default=None, max_length=2000)
    source_ip: str | None = Field(default=None, max_length=64)
    detected_at: datetime | None = None
    assigned_to_id: int | None = None
    assignment_note: str | None = Field(default=None, max_length=1000)


class PreviewAlertItem(BaseModel):
    index: int
    title: str
    summary: str
    category: str
    severity: SeverityLiteral
    source_system: str
    source_ip: str | None
    target_host: str | None
    detected_at: str
    matched_asset_id: int | None
    matched_asset_name: str | None
    matched_asset_code: str | None
    extra_fields_count: int
    prompt_injection_flagged: bool
    warnings: list[str]
    raw_payload: dict[str, Any]
