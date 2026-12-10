from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


class AIProviderError(Exception):
    """Base exception for AI provider errors."""


class AIProviderConfigError(AIProviderError):
    """Raised when provider credentials or configuration are missing."""


class AIProviderAPIError(AIProviderError):
    """Raised when the upstream AI API fails, times out, or rejects the model."""


class AIProviderMalformedOutputError(AIProviderError):
    """Raised when the AI returns non-JSON or schema-invalid content."""


@dataclass
class AIProviderResponse:
    raw_text: str
    provider: str
    model_name: str
    latency_ms: int
    token_usage: dict[str, int] | None
    is_mock: bool = False


class BaseAIProvider(ABC):
    provider_name: str
    model_name: str
    is_mock: bool = False

    @abstractmethod
    def complete_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        timeout_seconds: int = 45,
        context_hint: dict[str, Any] | None = None,
        json_schema: dict[str, Any] | None = None,
    ) -> AIProviderResponse:
        """Executes a structured JSON completion request."""
