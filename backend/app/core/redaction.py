import re
from typing import Any

PASSWORD_KEYS = ("password", "passwd", "pwd", "credential")
TOKEN_KEYS = ("token", "authorization", "bearer")
API_KEY_KEYS = ("api_key", "apikey", "secret", "private_key", "access_key", "client_secret")
COOKIE_KEYS = ("cookie", "session_id", "session_token")

INLINE_PATTERNS_BY_GROUP = {
    "tokens": [
        (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), True),
        (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), False),
    ],
    "api_keys": [
        (re.compile(r"\bgsk_[A-Za-z0-9]{16,}\b"), False),
        (re.compile(r"\bsk-[A-Za-z0-9\-_]{16,}\b"), False),
        (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), False),
    ],
    "inline": [
        (re.compile(r"((?:password|passwd|pwd|secret|token|api_key)\s*[:=]\s*)([^\s,;\"']+)", re.IGNORECASE), True),
    ],
}

DEFAULT_REDACTION_CONFIG = {
    "redaction_enabled": True,
    "redact_passwords": True,
    "redact_tokens_jwt": True,
    "redact_api_keys": True,
    "redact_cookies_sessions": True,
    "redact_inline_secrets": True,
}


def _is_sensitive_key(key: str, cfg: dict[str, bool]) -> bool:
    lowered = key.lower().strip()
    if cfg.get("redact_passwords", True) and any(f in lowered for f in PASSWORD_KEYS):
        return True
    if cfg.get("redact_tokens_jwt", True) and any(f in lowered for f in TOKEN_KEYS):
        return True
    if cfg.get("redact_api_keys", True) and any(f in lowered for f in API_KEY_KEYS):
        return True
    if cfg.get("redact_cookies_sessions", True) and any(f in lowered for f in COOKIE_KEYS):
        return True
    return False


def _redact_string(text: str, cfg: dict[str, bool]) -> tuple[str, int]:
    count = 0
    current = text
    active_patterns: list[tuple[re.Pattern[str], bool]] = []
    if cfg.get("redact_tokens_jwt", True):
        active_patterns.extend(INLINE_PATTERNS_BY_GROUP["tokens"])
    if cfg.get("redact_api_keys", True):
        active_patterns.extend(INLINE_PATTERNS_BY_GROUP["api_keys"])
    if cfg.get("redact_inline_secrets", True):
        active_patterns.extend(INLINE_PATTERNS_BY_GROUP["inline"])

    for pattern, keep_prefix in active_patterns:
        replacement = r"\1[REDACTED_SECRET]" if keep_prefix else "[REDACTED_SECRET]"
        new_text, n = pattern.subn(replacement, current)
        if n > 0:
            count += n
            current = new_text
    return current, count


def redact_sensitive_data(
    data: Any,
    config: dict[str, bool] | None = None,
) -> tuple[Any, int]:
    """
    Recursively returns a deep-redacted copy of arbitrary JSON-compatible data
    along with the count of redacted fields/matches. Never mutates input in place.
    """
    cfg = {**DEFAULT_REDACTION_CONFIG, **(config or {})}
    if not cfg.get("redaction_enabled", True):
        return data, 0

    if isinstance(data, dict):
        result: dict[str, Any] = {}
        total = 0
        for key, val in data.items():
            if _is_sensitive_key(str(key), cfg):
                result[key] = "[REDACTED_SECRET]"
                total += 1
            else:
                cleaned_val, n = redact_sensitive_data(val, cfg)
                result[key] = cleaned_val
                total += n
        return result, total

    if isinstance(data, list):
        cleaned_list = []
        total = 0
        for item in data:
            cleaned_item, n = redact_sensitive_data(item, cfg)
            cleaned_list.append(cleaned_item)
            total += n
        return cleaned_list, total

    if isinstance(data, str):
        return _redact_string(data, cfg)

    return data, 0
