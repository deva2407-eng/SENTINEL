from typing import Any, Literal
from pydantic import BaseModel, Field

SeverityLiteral = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
ConfidenceLevelLiteral = Literal["LOW", "MODERATE", "HIGH"]
ObservationTypeLiteral = Literal["DIRECTLY_OBSERVED", "DERIVED"]
LikelihoodLiteral = Literal["LOW", "MEDIUM", "HIGH"]


class ObservedEvidenceItem(BaseModel):
    description: str = Field(min_length=4, max_length=600)
    source_field: str = Field(min_length=2, max_length=160)
    why_it_matters: str = Field(min_length=4, max_length=500)
    observation_type: ObservationTypeLiteral = "DIRECTLY_OBSERVED"


class PossibleExplanationItem(BaseModel):
    hypothesis: str = Field(min_length=5, max_length=500)
    likelihood: LikelihoodLiteral = "MEDIUM"
    confirmed: bool = False
    supporting_fields: list[str] = Field(default_factory=list)
    rationale: str = Field(min_length=4, max_length=600)


class RiskAssessmentSection(BaseModel):
    suggested_risk: SeverityLiteral
    confidence_level: ConfidenceLevelLiteral
    confidence_score: float = Field(ge=0.0, le=1.0)
    rationale: str = Field(min_length=8, max_length=1000)
    uncertainties: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)


class RecommendedStepItem(BaseModel):
    step_number: int = Field(ge=1, le=20)
    action: str = Field(min_length=4, max_length=300)
    what_to_inspect: str = Field(min_length=4, max_length=500)
    why: str = Field(min_length=4, max_length=500)


class StructuredAIAnalysisOutput(BaseModel):
    executive_summary: str = Field(min_length=12, max_length=1500)
    observed_evidence: list[ObservedEvidenceItem] = Field(min_length=1)
    possible_explanations: list[PossibleExplanationItem] = Field(min_length=1)
    risk_assessment: RiskAssessmentSection
    recommended_steps: list[RecommendedStepItem] = Field(min_length=1)
    limitations: list[str] = Field(min_length=1)


# Explicit strict JSON Schema passed to Groq Structured Outputs so every required
# field (including risk_assessment and limitations) is enforced at generation time.
SENTINEL_ANALYSIS_JSON_SCHEMA: dict[str, Any] = {
    "name": "sentinel_structured_analysis",
    "strict": True,
    "schema": {
        "type": "object",
        "additionalProperties": False,
        "required": [
            "executive_summary",
            "observed_evidence",
            "possible_explanations",
            "risk_assessment",
            "recommended_steps",
            "limitations",
        ],
        "properties": {
            "executive_summary": {"type": "string"},
            "observed_evidence": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": [
                        "description",
                        "source_field",
                        "why_it_matters",
                        "observation_type",
                    ],
                    "properties": {
                        "description": {"type": "string"},
                        "source_field": {"type": "string"},
                        "why_it_matters": {"type": "string"},
                        "observation_type": {
                            "type": "string",
                            "enum": ["DIRECTLY_OBSERVED", "DERIVED"],
                        },
                    },
                },
            },
            "possible_explanations": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": [
                        "hypothesis",
                        "likelihood",
                        "confirmed",
                        "supporting_fields",
                        "rationale",
                    ],
                    "properties": {
                        "hypothesis": {"type": "string"},
                        "likelihood": {
                            "type": "string",
                            "enum": ["LOW", "MEDIUM", "HIGH"],
                        },
                        "confirmed": {"type": "boolean"},
                        "supporting_fields": {
                            "type": "array",
                            "items": {"type": "string"},
                        },
                        "rationale": {"type": "string"},
                    },
                },
            },
            "risk_assessment": {
                "type": "object",
                "additionalProperties": False,
                "required": [
                    "suggested_risk",
                    "confidence_level",
                    "confidence_score",
                    "rationale",
                    "uncertainties",
                    "missing_information",
                ],
                "properties": {
                    "suggested_risk": {
                        "type": "string",
                        "enum": ["CRITICAL", "HIGH", "MEDIUM", "LOW"],
                    },
                    "confidence_level": {
                        "type": "string",
                        "enum": ["LOW", "MODERATE", "HIGH"],
                    },
                    "confidence_score": {"type": "number"},
                    "rationale": {"type": "string"},
                    "uncertainties": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    "missing_information": {
                        "type": "array",
                        "items": {"type": "string"},
                    },
                },
            },
            "recommended_steps": {
                "type": "array",
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": [
                        "step_number",
                        "action",
                        "what_to_inspect",
                        "why",
                    ],
                    "properties": {
                        "step_number": {"type": "integer"},
                        "action": {"type": "string"},
                        "what_to_inspect": {"type": "string"},
                        "why": {"type": "string"},
                    },
                },
            },
            "limitations": {
                "type": "array",
                "items": {"type": "string"},
            },
        },
    },
}


# --- Request Schemas for Batch 2 Routes ---

class PromptVersionCreateRequest(BaseModel):
    content: str = Field(min_length=20, max_length=12000)
    change_description: str = Field(min_length=4, max_length=300)
    activate: bool = True


class PromptRollbackRequest(BaseModel):
    target_version_id: int
    change_description: str | None = Field(default=None, max_length=300)


class PromptTestRunRequest(BaseModel):
    module_id: int | None = None
    prompt_version_id: int | None = None
    alert_id: int | None = None
    asset_id: int | None = None
    custom_alert_json: str | None = None
    override_content: str | None = None


class PromptCompareRequest(BaseModel):
    module_id: int
    version_a_id: int
    version_b_id: int
    alert_id: int | None = None
    asset_id: int | None = None


class PromptEvalRunRequest(BaseModel):
    module_id: int | None = None
    prompt_version_id: int | None = None


class ReviewActionRequest(BaseModel):
    decision: Literal["ACKNOWLEDGED", "APPROVED", "REANALYSIS_REQUESTED", "ESCALATED", "NOTE_ADDED"]
    notes: str | None = Field(default=None, max_length=2000)


class UserSoundPreferenceUpdate(BaseModel):
    master_enabled: bool | None = None
    critical_enabled: bool | None = None
    high_enabled: bool | None = None
    volume: float | None = Field(default=None, ge=0.0, le=1.0)
    audio_onboarded: bool | None = None


class SoundPolicyUpdate(BaseModel):
    critical_mandatory_sound: bool | None = None
    allow_analyst_mute_high: bool | None = None
    critical_repeat_seconds: int | None = Field(default=None, ge=3, le=30)
    default_volume: float | None = Field(default=None, ge=0.0, le=1.0)
