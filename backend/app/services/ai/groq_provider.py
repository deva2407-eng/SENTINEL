import json
import time
from typing import Any

from groq import (
    APIConnectionError,
    APIError,
    APITimeoutError,
    AuthenticationError,
    BadRequestError,
    Groq,
    RateLimitError,
)

from app.core.config import settings
from app.services.ai.base_provider import (
    AIProviderAPIError,
    AIProviderConfigError,
    AIProviderResponse,
    BaseAIProvider,
)


class GroqProvider(BaseAIProvider):
    """Server-side Groq Chat Completions provider using the official groq Python SDK."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model_name: str | None = None,
        max_retries: int | None = None,
    ) -> None:
        self.provider_name = "groq"
        self.api_key = (api_key if api_key is not None else settings.groq_api_key).strip()
        self.model_name = (model_name if model_name is not None else settings.groq_model).strip()
        self.max_retries = max_retries if max_retries is not None else settings.ai_max_retries
        self.is_mock = False

    def complete_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        timeout_seconds: int = 45,
        context_hint: dict[str, Any] | None = None,
        json_schema: dict[str, Any] | None = None,
    ) -> AIProviderResponse:
        _ = context_hint
        if not self.api_key:
            raise AIProviderConfigError(
                "GROQ_API_KEY is not configured on the server. Add GROQ_API_KEY and GROQ_MODEL to backend/.env to run live Groq AI enrichment."
            )

        if not self.model_name:
            raise AIProviderConfigError(
                "GROQ_MODEL is not configured on the server. Set GROQ_MODEL in backend/.env."
            )

        client = Groq(
            api_key=self.api_key,
            timeout=float(timeout_seconds),
            max_retries=self.max_retries,
        )

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]

        # Prefer strict JSON Schema structured outputs when supported by the selected Groq model;
        # fall back cleanly to json_object only if the model rejects json_schema format.
        response_format: dict[str, Any] = (
            {"type": "json_schema", "json_schema": json_schema}
            if json_schema
            else {"type": "json_object"}
        )

        started = time.perf_counter()
        try:
            completion = client.chat.completions.create(
                model=self.model_name,
                temperature=0.15,
                max_completion_tokens=4096,
                response_format=response_format,
                messages=messages,
            )
        except BadRequestError as exc:
            err_text = exc.message if hasattr(exc, "message") else str(exc)
            if json_schema and ("json_schema" in err_text.lower() or "response_format" in err_text.lower()):
                try:
                    completion = client.chat.completions.create(
                        model=self.model_name,
                        temperature=0.15,
                        max_completion_tokens=4096,
                        response_format={"type": "json_object"},
                        messages=messages,
                    )
                except APIError as fallback_exc:
                    raise AIProviderAPIError(
                        f"Groq rejected the request for model '{self.model_name}': {str(fallback_exc)}"
                    )
            else:
                raise AIProviderAPIError(
                    f"Groq rejected the request for model '{self.model_name}'. Verify GROQ_MODEL is valid and supports structured JSON output. ({err_text})"
                )
        except AuthenticationError:
            raise AIProviderAPIError(
                "Groq rejected the configured GROQ_API_KEY (authentication failed). Verify the key in backend/.env."
            )
        except RateLimitError:
            raise AIProviderAPIError(
                "Groq rate limit reached. Wait briefly and retry the analysis."
            )
        except APITimeoutError:
            raise AIProviderAPIError(
                f"Groq API request timed out after {timeout_seconds}s. Please retry."
            )
        except APIConnectionError:
            raise AIProviderAPIError(
                "Unable to connect to the Groq API. Check server network connectivity and retry."
            )
        except APIError as exc:
            raise AIProviderAPIError(f"Groq API error: {str(exc)}")

        latency_ms = int((time.perf_counter() - started) * 1000)
        raw_text = ""
        if completion.choices and completion.choices[0].message:
            raw_text = completion.choices[0].message.content or ""

        token_usage = None
        if getattr(completion, "usage", None):
            token_usage = {
                "prompt_tokens": int(completion.usage.prompt_tokens or 0),
                "completion_tokens": int(completion.usage.completion_tokens or 0),
                "total_tokens": int(completion.usage.total_tokens or 0),
            }

        return AIProviderResponse(
            raw_text=raw_text,
            provider=self.provider_name,
            model_name=self.model_name,
            latency_ms=latency_ms,
            token_usage=token_usage,
            is_mock=False,
        )


class MockGroqProvider(BaseAIProvider):
    """
    Deterministic mock Groq provider strictly for automated pytest suites.
    Never used silently in production API paths.
    """

    def __init__(
        self,
        *,
        model_name: str = "openai/gpt-oss-120b",
        mode: str = "valid",
    ) -> None:
        self.provider_name = "groq"
        self.model_name = model_name
        self.mode = mode
        # Supported test modes:
        # valid | malformed | fabricated_evidence | timeout |
        # missing_risk_assessment | missing_limitations | missing_observed_evidence |
        # missing_risk_then_repaired | missing_limitations_then_repaired
        self.is_mock = True
        self.call_count = 0

    def _build_valid_output(self, ctx: dict[str, Any], fabricated: bool = False) -> dict[str, Any]:
        alert = ctx.get("alert", {})
        asset = ctx.get("authorized_asset")
        title = alert.get("title", "Security alert")
        severity = alert.get("severity", "HIGH")
        source_ip = alert.get("source_ip")
        target_host = alert.get("target_host")

        observed = [
            {
                "description": f"Monitoring system '{alert.get('source_system', 'unknown')}' generated alert '{title}'.",
                "source_field": "alert.source_system",
                "why_it_matters": "Identifies the telemetry origin for follow-up verification.",
                "observation_type": "DIRECTLY_OBSERVED",
            }
        ]
        if source_ip:
            observed.append(
                {
                    "description": f"Supplied event lists source IP {source_ip}.",
                    "source_field": "alert.source_ip",
                    "why_it_matters": "Helps determine whether traffic originated internally or externally.",
                    "observation_type": "DIRECTLY_OBSERVED",
                }
            )
        if target_host:
            observed.append(
                {
                    "description": f"Event references target host {target_host}.",
                    "source_field": "alert.target_host",
                    "why_it_matters": "Links the event to a specific system in the environment.",
                    "observation_type": "DIRECTLY_OBSERVED",
                }
            )
        if asset:
            observed.append(
                {
                    "description": f"Authorized asset '{asset.get('name')}' has criticality {asset.get('criticality')} owned by {asset.get('business_owner')}.",
                    "source_field": "authorized_asset.criticality",
                    "why_it_matters": "Establishes potential operational sensitivity if unauthorized activity is confirmed.",
                    "observation_type": "DIRECTLY_OBSERVED",
                }
            )

        if fabricated:
            observed.append(
                {
                    "description": "Invented lateral movement to 192.0.2.250 was observed.",
                    "source_field": "raw_payload.nonexistent_field_xyz",
                    "why_it_matters": "Fabricated claim for verifier testing.",
                    "observation_type": "DIRECTLY_OBSERVED",
                }
            )

        return {
            "executive_summary": (
                f"The monitoring system reported '{title}' (severity {severity}). "
                f"{'The referenced system matches authorized asset ' + asset.get('name') + '.' if asset else 'No authorized asset record matched this alert.'} "
                "Human investigation is required to determine whether this activity is malicious or benign."
            ),
            "observed_evidence": observed,
            "possible_explanations": [
                {
                    "hypothesis": "Unconfirmed: Potential unauthorized or suspicious activity matching the alert category.",
                    "likelihood": "MEDIUM",
                    "confirmed": False,
                    "supporting_fields": ["alert.category", "alert.source_system"],
                    "rationale": "The reported telemetry matches patterns associated with this category, though intent is not yet verified.",
                },
                {
                    "hypothesis": "Unconfirmed: Authorized administrative maintenance or misconfigured internal automation.",
                    "likelihood": "LOW",
                    "confirmed": False,
                    "supporting_fields": ["alert.source_system"],
                    "rationale": "Operational scripts or unlogged changes can trigger similar monitoring thresholds.",
                },
            ],
            "risk_assessment": {
                "suggested_risk": severity if severity in {"CRITICAL", "HIGH", "MEDIUM", "LOW"} else "MEDIUM",
                "confidence_level": "MODERATE",
                "confidence_score": 0.68,
                "rationale": "Risk assessment reflects supplied telemetry and authorized asset criticality while recognizing corroborating logs are not yet available.",
                "uncertainties": [
                    "Whether the observed activity resulted in unauthorized access or data exposure.",
                    "Whether an out-of-band approved change window existed.",
                ],
                "missing_information": [
                    "Corroborating authentication or host process logs around the detected timestamp.",
                    "Confirmation from the business owner regarding planned activity.",
                ],
            },
            "recommended_steps": [
                {
                    "step_number": 1,
                    "action": "Verify telemetry in the originating monitoring platform",
                    "what_to_inspect": f"Correlated events in {alert.get('source_system', 'source monitor')} around {alert.get('detected_at', 'detected time')}",
                    "why": "Confirms alert accuracy and checks for preceding or subsequent activity.",
                },
                {
                    "step_number": 2,
                    "action": "Consult the authorized asset owner",
                    "what_to_inspect": f"Planned changes or expected behavior for {asset.get('name') if asset else 'the target host'}",
                    "why": "Rules out benign maintenance or expected service behavior before escalation.",
                },
                {
                    "step_number": 3,
                    "action": "Inspect adjacent access and network logs",
                    "what_to_inspect": f"Activity involving {source_ip or 'the reported source'} against approved connections",
                    "why": "Determines scope and informs whether formal incident escalation is warranted.",
                },
            ],
            "limitations": [
                "Analysis is limited strictly to the supplied alert payload and authorized asset metadata.",
                "SENTINEL cannot directly inspect live endpoints, confirm attacker intent, or execute remediation.",
            ],
        }

    def complete_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        timeout_seconds: int = 45,
        context_hint: dict[str, Any] | None = None,
        json_schema: dict[str, Any] | None = None,
    ) -> AIProviderResponse:
        _ = (system_prompt, user_prompt, timeout_seconds, json_schema)
        self.call_count += 1

        if self.mode == "timeout":
            raise AIProviderAPIError("Mock Groq timeout error for testing.")
        if self.mode == "malformed":
            return AIProviderResponse(
                raw_text="NOT VALID JSON {{{",
                provider=self.provider_name,
                model_name=self.model_name,
                latency_ms=14,
                token_usage=None,
                is_mock=True,
            )

        ctx = context_hint or {}
        output = self._build_valid_output(ctx, fabricated=(self.mode == "fabricated_evidence"))

        if self.mode == "missing_risk_assessment":
            output.pop("risk_assessment", None)
        elif self.mode == "missing_limitations":
            output.pop("limitations", None)
        elif self.mode == "missing_observed_evidence":
            output.pop("observed_evidence", None)
        elif self.mode == "missing_risk_then_repaired" and self.call_count == 1:
            output.pop("risk_assessment", None)
        elif self.mode == "missing_limitations_then_repaired" and self.call_count == 1:
            output.pop("limitations", None)

        return AIProviderResponse(
            raw_text=json.dumps(output),
            provider=self.provider_name,
            model_name=self.model_name,
            latency_ms=22,
            token_usage={"prompt_tokens": 410, "completion_tokens": 365, "total_tokens": 775},
            is_mock=True,
        )


def get_active_ai_provider() -> BaseAIProvider:
    return GroqProvider()
