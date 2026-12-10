import json
import re
from typing import Any

from app.schemas.ai import StructuredAIAnalysisOutput

IPV4_PATTERN = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")


def _collect_field_paths(obj: Any, prefix: str = "") -> set[str]:
    paths: set[str] = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            full = f"{prefix}.{k}" if prefix else str(k)
            paths.add(full.lower())
            paths.add(str(k).lower())
            paths.update(_collect_field_paths(v, full))
    elif isinstance(obj, list):
        for item in obj:
            paths.update(_collect_field_paths(item, prefix))
    return paths


def verify_analysis_evidence(
    analysis: StructuredAIAnalysisOutput,
    input_context: dict[str, Any],
) -> tuple[bool, list[str]]:
    """
    Deterministically verifies AI-cited evidence references and checks for
    invented IPs or confirmed-hypothesis violations against the supplied input.
    Returns (validation_passed, unsupported_claims).
    """
    valid_paths = _collect_field_paths(input_context)
    serialized_input = json.dumps(input_context, ensure_ascii=False)
    allowed_ips = set(IPV4_PATTERN.findall(serialized_input))

    unsupported_claims: list[str] = []

    for idx, ev in enumerate(analysis.observed_evidence, start=1):
        ref = ev.source_field.strip().lower()
        # Normalize array bracket notation like approved_connections[0]
        normalized_ref = re.sub(r"\[\d+\]", "", ref)
        leaf = normalized_ref.split(".")[-1]

        if normalized_ref not in valid_paths and leaf not in valid_paths:
            unsupported_claims.append(
                f"Observed evidence #{idx} cites source_field '{ev.source_field}', which does not exist in the supplied alert or authorized asset context."
            )

        # Verify no fabricated IP addresses appear in observed evidence
        cited_ips = set(IPV4_PATTERN.findall(ev.description))
        invented_ips = cited_ips - allowed_ips
        if invented_ips:
            unsupported_claims.append(
                f"Observed evidence #{idx} references IP(s) {', '.join(sorted(invented_ips))} not present in supplied input."
            )

    # Verify hypotheses are strictly marked unconfirmed
    for idx, hyp in enumerate(analysis.possible_explanations, start=1):
        if hyp.confirmed is True:
            unsupported_claims.append(
                f"Hypothesis #{idx} was marked confirmed=true; hypotheses must remain explicitly unconfirmed."
            )

    return len(unsupported_claims) == 0, unsupported_claims
