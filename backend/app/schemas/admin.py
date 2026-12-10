from typing import Literal
from pydantic import BaseModel, EmailStr, Field

SeverityLiteral = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
AssetCriticalityMatchLiteral = Literal["ANY", "CRITICAL", "HIGH", "MEDIUM", "LOW"]
RoleLiteral = Literal["ANALYST", "ADMIN"]


class WorkspaceSettingUpdate(BaseModel):
    workspace_name: str | None = Field(default=None, min_length=2, max_length=120)
    organization_name: str | None = Field(default=None, min_length=2, max_length=160)
    environment_label: str | None = Field(default=None, min_length=2, max_length=48)
    timezone: str | None = Field(default=None, min_length=2, max_length=64)
    default_alert_page_size: int | None = Field(default=None, ge=5, le=50)
    analysts_can_view_reports: bool | None = None
    max_import_batch_size: int | None = Field(default=None, ge=1, le=100)
    allow_synthetic_generation: bool | None = None
    require_json_preview: bool | None = None
    redaction_enabled: bool | None = None
    redact_passwords: bool | None = None
    redact_tokens_jwt: bool | None = None
    redact_api_keys: bool | None = None
    redact_cookies_sessions: bool | None = None
    redact_inline_secrets: bool | None = None


class AIConfigUpdate(BaseModel):
    groq_model: str | None = Field(default=None, min_length=2, max_length=120)
    ai_timeout_seconds: int | None = Field(default=None, ge=10, le=120)
    ai_max_retries: int | None = Field(default=None, ge=0, le=5)


class AdminUserCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    username: str = Field(min_length=3, max_length=60, pattern=r"^[a-zA-Z0-9_.-]+$")
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    role: RoleLiteral = "ANALYST"
    department: str = Field(default="Security Operations", min_length=2, max_length=120)
    job_title: str = Field(default="Security Analyst", min_length=2, max_length=120)


class AdminUserUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    role: RoleLiteral | None = None
    department: str | None = Field(default=None, min_length=2, max_length=120)
    job_title: str | None = Field(default=None, min_length=2, max_length=120)
    is_active: bool | None = None
    new_password: str | None = Field(default=None, min_length=10, max_length=128)


class SeverityRuleCreateRequest(BaseModel):
    name: str = Field(min_length=3, max_length=160)
    category_pattern: str = Field(min_length=1, max_length=120)
    asset_criticality: AssetCriticalityMatchLiteral = "ANY"
    target_severity: SeverityLiteral
    priority: int = Field(default=50, ge=1, le=999)
    is_active: bool = True
    description: str | None = Field(default=None, max_length=400)


class SeverityRuleUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=160)
    category_pattern: str | None = Field(default=None, min_length=1, max_length=120)
    asset_criticality: AssetCriticalityMatchLiteral | None = None
    target_severity: SeverityLiteral | None = None
    priority: int | None = Field(default=None, ge=1, le=999)
    is_active: bool | None = None
    description: str | None = Field(default=None, max_length=400)


class OwnershipRouteCreateRequest(BaseModel):
    name: str = Field(min_length=3, max_length=160)
    category_pattern: str = Field(min_length=1, max_length=120)
    min_severity: SeverityLiteral = "LOW"
    responsible_team: str = Field(min_length=2, max_length=120)
    default_assignee_id: int | None = None
    priority: int = Field(default=50, ge=1, le=999)
    is_active: bool = True


class OwnershipRouteUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=160)
    category_pattern: str | None = Field(default=None, min_length=1, max_length=120)
    min_severity: SeverityLiteral | None = None
    responsible_team: str | None = Field(default=None, min_length=2, max_length=120)
    default_assignee_id: int | None = None
    priority: int | None = Field(default=None, ge=1, le=999)
    is_active: bool | None = None
