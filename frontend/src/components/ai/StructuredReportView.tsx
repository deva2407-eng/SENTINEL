import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  FileText,
  HelpCircle,
  Info,
  ListChecks,
  Scale,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { formatTimestamp } from '../../services/api';
import type { AIAnalysisRecord, SeverityLevel } from '../../types/sentinel';
import { Button } from '../ui/Button';
import { GlossaryTooltip } from '../ui/GlossaryTooltip';
import { SeverityBadge } from '../ui/SeverityBadge';
import { SurfaceCard } from '../ui/SurfaceCard';

interface StructuredReportViewProps {
  analysis: AIAnalysisRecord;
  ruleSeverity?: SeverityLevel;
  showInspectorButtons?: boolean;
}

export function StructuredReportView({
  analysis,
  ruleSeverity,
  showInspectorButtons = true,
}: StructuredReportViewProps) {
  const [inspectorTab, setInspectorTab] = useState<'none' | 'input' | 'prompts' | 'json'>('none');

  if (analysis.status === 'FAILED' || !analysis.structured_output) {
    return (
      <SurfaceCard className="p-6 border-severity-critical/35 space-y-3">
        <div className="flex items-center gap-2.5 text-severity-critical">
          <AlertTriangle size={18} aria-hidden="true" />
          <h3 className="font-display text-lg font-semibold">
            AI Enrichment Failed — Original Alert Preserved
          </h3>
        </div>
        <p className="text-sm leading-relaxed text-red-200">
          {analysis.error_message || 'The AI enrichment request did not complete successfully.'}
        </p>
        <p className="font-mono text-[12px] text-ink-muted">
          Provider: {analysis.provider.toUpperCase()} · Model: {analysis.model_name} · Recorded{' '}
          {formatTimestamp(analysis.created_at)}
        </p>
      </SurfaceCard>
    );
  }

  const out = analysis.structured_output;
  const confidencePct = Math.round((out.risk_assessment.confidence_score ?? 0) * 100);

  function exportReportJson() {
    const payload = {
      exported_at: new Date().toISOString(),
      disclaimer:
        'SENTINEL AI-generated advisory analysis. Human analyst verification is required. No automatic remediation was performed.',
      provider: analysis.provider,
      model_name: analysis.model_name,
      prompt_version: analysis.prompt_version,
      prompt_snapshot: analysis.prompt_snapshot,
      validation_passed: analysis.validation_passed,
      unsupported_claims: analysis.unsupported_claims,
      structured_output: analysis.structured_output,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sentinel-analysis-${analysis.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Provenance & Integrity Banner */}
      <SurfaceCard accent="cyan" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] uppercase tracking-wider px-2.5 py-1 rounded border border-cyan-electric/35 bg-cyan-electric/10 text-cyan-electric">
              <Sparkles size={13} aria-hidden="true" />
              <span>
                {analysis.provider.toUpperCase()} · {analysis.model_name}
              </span>
            </span>

            {analysis.validation_passed ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] uppercase tracking-wider px-2.5 py-1 rounded border border-lime-signal/35 bg-lime-signal/10 text-lime-signal">
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>Evidence Verified</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] uppercase tracking-wider px-2.5 py-1 rounded border border-amber-400/40 bg-amber-500/10 text-amber-300">
                <ShieldAlert size={13} aria-hidden="true" />
                <span>{analysis.unsupported_claims.length} Claim Flagged</span>
              </span>
            )}

            {analysis.is_mock && (
              <span className="font-mono text-[11px] uppercase tracking-wider px-2 py-0.5 rounded border border-white/20 bg-white/5 text-ink-secondary">
                MOCK PROVIDER
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12px] text-ink-muted">
            <span>Prompt: {analysis.prompt_version}</span>
            {analysis.latency_ms !== null && <span>{analysis.latency_ms} ms</span>}
            {analysis.token_usage && (
              <span>{analysis.token_usage.total_tokens.toLocaleString()} tokens</span>
            )}
            <span>Redacted secrets: {analysis.redacted_fields_count}</span>
          </div>
        </div>

        {/* A. Executive Summary */}
        <div className="pt-3 border-t border-white/[0.08] space-y-2">
          <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-lime-signal">
            A · Executive Summary
          </p>
          <p className="text-[16px] leading-[1.78] text-ink-primary">
            {out.executive_summary}
          </p>
        </div>

        {showInspectorButtons && (
          <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={inspectorTab === 'input' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setInspectorTab((t) => (t === 'input' ? 'none' : 'input'))}
              >
                <FileText size={14} aria-hidden="true" />
                <span>Input Context</span>
              </Button>
              <Button
                variant={inspectorTab === 'prompts' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setInspectorTab((t) => (t === 'prompts' ? 'none' : 'prompts'))}
              >
                <Info size={14} aria-hidden="true" />
                <span>Prompt Versions</span>
              </Button>
              <Button
                variant={inspectorTab === 'json' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setInspectorTab((t) => (t === 'json' ? 'none' : 'json'))}
              >
                <Code2 size={14} aria-hidden="true" />
                <span>Structured JSON</span>
              </Button>
            </div>

            <Button variant="ghost" size="sm" onClick={exportReportJson}>
              <Download size={14} aria-hidden="true" />
              <span>Export Report</span>
            </Button>
          </div>
        )}

        {inspectorTab !== 'none' && (
          <div className="rounded-btn border border-cyan-electric/25 bg-navy-950 p-4 space-y-2">
            <p className="font-mono text-[12px] uppercase tracking-wider text-cyan-electric">
              {inspectorTab === 'input' && 'Redacted Analysis Input Context (Sent to Groq)'}
              {inspectorTab === 'prompts' && 'Versioned Prompt Module Snapshot'}
              {inspectorTab === 'json' && 'Validated Structured Output JSON'}
            </p>
            <pre className="max-h-72 overflow-auto font-mono text-[12px] leading-relaxed text-ink-secondary">
              {JSON.stringify(
                inspectorTab === 'input'
                  ? analysis.input_context
                  : inspectorTab === 'prompts'
                    ? analysis.prompt_snapshot
                    : analysis.structured_output,
                null,
                2
              )}
            </pre>
          </div>
        )}
      </SurfaceCard>

      {/* Unsupported Claims Alert (if evidence verifier flagged anything) */}
      {analysis.unsupported_claims.length > 0 && (
        <div
          role="alert"
          className="rounded-card border border-amber-400/40 bg-amber-500/10 p-5 space-y-2"
        >
          <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-wider text-amber-300">
            <ShieldAlert size={16} aria-hidden="true" />
            <span>Evidence Integrity Warnings ({analysis.unsupported_claims.length})</span>
          </div>
          <ul className="space-y-1.5 text-sm text-amber-100">
            {analysis.unsupported_claims.map((claim, idx) => (
              <li key={idx}>• {claim}</li>
            ))}
          </ul>
        </div>
      )}

      {/* B. What Was Observed (Facts strictly supported by source data) */}
      <SurfaceCard className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Eye size={18} className="text-lime-signal" aria-hidden="true" />
            <h3 className="font-display text-[20px] font-bold text-ink-primary">
              B · What Was Observed
            </h3>
          </div>
          <span className="font-mono text-[12px] uppercase tracking-wider text-lime-signal">
            Facts Supported by Supplied Data ({out.observed_evidence.length})
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {out.observed_evidence.map((item, idx) => (
            <div
              key={idx}
              className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="px-2 py-0.5 rounded bg-cyan-electric/10 border border-cyan-electric/25 font-mono text-[12px] text-cyan-electric">
                  {item.source_field}
                </code>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  {item.observation_type === 'DIRECTLY_OBSERVED'
                    ? 'Directly Observed'
                    : 'Derived'}
                </span>
              </div>
              <p className="text-sm font-medium leading-relaxed text-ink-primary">
                {item.description}
              </p>
              <p className="text-xs leading-relaxed text-ink-secondary">
                <strong className="text-ink-primary/80">Why it matters:</strong>{' '}
                {item.why_it_matters}
              </p>
            </div>
          ))}
        </div>
      </SurfaceCard>

      {/* C. Possible Explanations (Explicitly Unconfirmed Hypotheses) */}
      <SurfaceCard className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Scale size={18} className="text-cyan-electric" aria-hidden="true" />
            <h3 className="font-display text-[20px] font-bold text-ink-primary">
              C · Possible Explanations
            </h3>
          </div>
          <span className="font-mono text-[12px] uppercase tracking-wider px-2.5 py-1 rounded border border-cyan-electric/30 bg-cyan-electric/10 text-cyan-electric">
            Unconfirmed Hypotheses — Not Verified Facts
          </span>
        </div>

        <div className="space-y-3.5">
          {out.possible_explanations.map((hyp, idx) => (
            <div
              key={idx}
              className="rounded-btn border border-white/[0.09] bg-navy-950/65 p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider px-2 py-0.5 rounded border border-amber-400/30 bg-amber-500/10 text-amber-300">
                  Unconfirmed Hypothesis · Likelihood: {hyp.likelihood}
                </span>
                {hyp.supporting_fields.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {hyp.supporting_fields.map((f) => (
                      <code
                        key={f}
                        className="font-mono text-[11px] px-2 py-0.5 rounded bg-white/[0.05] text-ink-muted"
                      >
                        {f}
                      </code>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-[15px] font-semibold text-ink-primary">{hyp.hypothesis}</p>
              <p className="text-sm leading-relaxed text-ink-secondary">{hyp.rationale}</p>
            </div>
          ))}
        </div>
      </SurfaceCard>

      {/* D. Risk Assessment & Missing Information */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <SurfaceCard className="lg:col-span-6 p-6 space-y-5">
          <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cyan-electric">
            D · Risk Assessment (Advisory)
          </p>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-4 space-y-2">
              <span className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                AI Suggested Risk
              </span>
              <SeverityBadge severity={out.risk_assessment.suggested_risk} />
            </div>

            <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-4 space-y-2">
              <span className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Rule-Based Severity
              </span>
              {ruleSeverity ? (
                <SeverityBadge severity={ruleSeverity} />
              ) : (
                <span className="font-mono text-xs text-ink-secondary">See alert record</span>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <GlossaryTooltip
                term="Analytical Confidence"
                definition="How strongly the verified, supplied evidence supports the AI's assessment. Missing logs lower confidence."
              />
              <span className="font-mono text-[13px] text-cyan-electric">
                {out.risk_assessment.confidence_level} ({confidencePct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-navy-950 overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-cyan-electric to-lime-signal rounded-full"
                style={{ width: `${Math.max(4, Math.min(100, confidencePct))}%` }}
              />
            </div>
          </div>

          <p className="text-sm leading-relaxed text-ink-secondary">
            {out.risk_assessment.rationale}
          </p>
        </SurfaceCard>

        <SurfaceCard className="lg:col-span-6 p-6 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.14em] text-amber-300">
              <HelpCircle size={15} aria-hidden="true" />
              <span>Important Uncertainties</span>
            </div>
            <ul className="space-y-2 text-sm text-ink-secondary">
              {out.risk_assessment.uncertainties.length === 0 ? (
                <li className="text-ink-muted">None listed.</li>
              ) : (
                out.risk_assessment.uncertainties.map((u, idx) => (
                  <li key={idx} className="leading-relaxed">
                    • {u}
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="pt-4 border-t border-white/[0.08] space-y-3">
            <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cyan-electric">
              Missing Information Needed
            </p>
            <ul className="space-y-2 text-sm text-ink-secondary">
              {out.risk_assessment.missing_information.length === 0 ? (
                <li className="text-ink-muted">None listed.</li>
              ) : (
                out.risk_assessment.missing_information.map((m, idx) => (
                  <li key={idx} className="leading-relaxed">
                    • {m}
                  </li>
                ))
              )}
            </ul>
          </div>
        </SurfaceCard>
      </div>

      {/* E. Recommended Investigation Steps */}
      <SurfaceCard accent="lime" className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ListChecks size={18} className="text-lime-signal" aria-hidden="true" />
            <h3 className="font-display text-[20px] font-bold text-ink-primary">
              E · Recommended Investigation Steps
            </h3>
          </div>
          <span className="font-mono text-[12px] text-ink-muted">
            Human-executed guidance · Not performed automatically
          </span>
        </div>

        <ol className="space-y-3">
          {out.recommended_steps.map((step) => (
            <li
              key={step.step_number}
              className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-4 flex items-start gap-4"
            >
              <span className="grid place-items-center w-7 h-7 rounded-full border border-lime-signal/40 bg-lime-signal/10 font-mono text-xs font-bold text-lime-signal shrink-0 mt-0.5">
                {step.step_number}
              </span>
              <div className="space-y-1.5 min-w-0">
                <p className="text-[15px] font-semibold text-ink-primary">{step.action}</p>
                <p className="text-sm text-ink-secondary">
                  <strong className="text-cyan-electric font-medium">Inspect:</strong>{' '}
                  {step.what_to_inspect}
                </p>
                <p className="text-xs text-ink-muted">
                  <strong className="text-ink-secondary">Why:</strong> {step.why}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </SurfaceCard>

      {/* F. Limitations */}
      <SurfaceCard className="p-5 sm:p-6 space-y-2.5">
        <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-ink-muted">
          F · Analytical Limitations
        </p>
        <ul className="space-y-1.5 text-sm text-ink-secondary">
          {out.limitations.map((lim, idx) => (
            <li key={idx}>• {lim}</li>
          ))}
        </ul>
      </SurfaceCard>
    </div>
  );
}
