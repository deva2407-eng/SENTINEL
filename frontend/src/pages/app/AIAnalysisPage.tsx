import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ClipboardCheck,
  Cpu,
  GitCompare,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { StructuredReportView } from '../../components/ai/StructuredReportView';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SimulatedBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError, formatRelativeTime, formatTimestamp } from '../../services/api';
import type {
  AIAnalysisRecord,
  AIProviderStatus,
  AlertDetail,
  AlertSummary,
} from '../../types/sentinel';

export function AIAnalysisPage() {
  const { id } = useParams<{ id?: string }>();
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const { pushToast, refreshNotifications } = useNotifications();

  const [providerStatus, setProviderStatus] = useState<AIProviderStatus | null>(null);
  const [recentAnalyses, setRecentAnalyses] = useState<AIAnalysisRecord[]>([]);
  const [availableAlerts, setAvailableAlerts] = useState<AlertSummary[]>([]);

  const [alert, setAlert] = useState<AlertDetail | null>(null);
  const [analyses, setAnalyses] = useState<AIAnalysisRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareId, setCompareId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const statusRes = await apiRequest<AIProviderStatus>('/api/ai/status');
      setProviderStatus(statusRes);

      if (id) {
        const [alertRes, histRes] = await Promise.all([
          apiRequest<{ alert: AlertDetail }>(`/api/alerts/${id}`),
          apiRequest<{ items: AIAnalysisRecord[] }>(`/api/alerts/${id}/analyses`),
        ]);
        setAlert(alertRes.alert);
        setAnalyses(histRes.items);
        if (histRes.items.length > 0) {
          setSelectedId(histRes.items[0].id);
          setCompareId(histRes.items[1]?.id ?? null);
        } else {
          setSelectedId(null);
          setCompareId(null);
        }
      } else {
        const [listRes, alertsRes] = await Promise.all([
          apiRequest<{ items: AIAnalysisRecord[] }>('/api/analyses?page=1&page_size=20'),
          apiRequest<{ items: AlertSummary[] }>('/api/alerts?page=1&page_size=15'),
        ]);
        setRecentAnalyses(listRes.items);
        setAvailableAlerts(alertsRes.items);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load AI Intelligence data.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRunEnrichment(targetAlertId: number) {
    setRunning(true);
    setError('');
    try {
      const res = await apiRequest<{ analysis: AIAnalysisRecord }>(
        `/api/alerts/${targetAlertId}/enrich`,
        { method: 'POST' }
      );
      pushToast({
        tone: 'success',
        title: 'Groq AI enrichment completed',
        description: `Suggested risk: ${res.analysis.suggested_risk ?? 'N/A'} · Ready for Analyst Review.`,
      });
      await refreshNotifications();
      if (!id) {
        navigate(`/app/alerts/${targetAlertId}/analysis`);
      } else {
        await loadData();
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'AI enrichment failed.';
      setError(msg);
      pushToast({
        tone: 'error',
        title: 'AI enrichment failed',
        description: msg,
      });
      await refreshNotifications();
      if (id) {
        await loadData();
      }
    } finally {
      setRunning(false);
    }
  }

  // --- HUB MODE (/app/analyses) ---
  if (!id) {
    return (
      <div className="space-y-7 animate-sentinel-fade-up">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <SectionKicker label="STRUCTURED GROQ INTELLIGENCE" accent="cyan" className="mb-2" />
            <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
              AI Intelligence Analysis
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Evidence-verified, schema-validated Groq analyses separating observed facts, unconfirmed hypotheses, and human-executed steps.
            </p>
          </div>

          {isAdmin && (
            <Link to="/app/prompt-lab">
              <Button variant="secondary" size="md">
                <Sparkles size={15} aria-hidden="true" />
                <span>Open Prompt Engineering Lab</span>
              </Button>
            </Link>
          )}
        </div>

        {/* Provider Status Card */}
        {providerStatus && (
          <SurfaceCard accent="cyan" className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid place-items-center w-10 h-10 rounded-[9px] border border-cyan-electric/35 bg-cyan-electric/10 text-cyan-electric">
                <Cpu size={19} aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-[12px] uppercase tracking-wider text-cyan-electric">
                  Configured Provider: GROQ · Model: {providerStatus.model_name}
                </p>
                <p className="text-sm text-ink-secondary mt-0.5">
                  {providerStatus.api_key_configured
                    ? 'Server-side GROQ_API_KEY detected. Ready for live structured alert enrichment.'
                    : 'GROQ_API_KEY is not configured in backend/.env yet. Enrichment requests will preserve alerts and report missing credentials honestly.'}
                </p>
              </div>
            </div>
            <span
              className={`font-mono text-[12px] uppercase tracking-wider px-3 py-1 rounded border ${
                providerStatus.api_key_configured
                  ? 'border-lime-signal/35 bg-lime-signal/10 text-lime-signal'
                  : 'border-amber-400/35 bg-amber-500/10 text-amber-300'
              }`}
            >
              {providerStatus.api_key_configured ? 'Groq Key Configured' : 'API Key Required'}
            </span>
          </SurfaceCard>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-card border border-severity-critical/40 bg-severity-critical/10 px-5 py-4 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Quick Select Alert to Enrich (Assigned Analysts Only) */}
          {!isAdmin && (
            <SurfaceCard className="xl:col-span-5 p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink-primary">
                  Run Enrichment on an Assigned Alert
                </h2>
                <p className="mt-1 text-xs text-ink-secondary">
                  Select an alert assigned to your account to execute the 11-step Groq enrichment pipeline.
                </p>
              </div>

              {availableAlerts.length === 0 ? (
                <p className="text-sm text-ink-muted py-4">
                  No alerts are currently assigned to your account.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {availableAlerts.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-btn border border-white/[0.08] bg-navy-950/65 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-mono text-[12px] text-cyan-electric">{a.alert_code}</span>
                          <SeverityBadge severity={a.severity} className="text-[10px] px-1.5 py-0.5" />
                          {a.is_simulated && <SimulatedBadge />}
                        </div>
                        <p className="text-sm font-medium text-ink-primary truncate">{a.title}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={running}
                          onClick={() => void handleRunEnrichment(a.id)}
                        >
                          <Play size={13} />
                          <span>{running ? 'Running...' : 'Analyze'}</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>
          )}

          {/* Stored Analysis History */}
          <SurfaceCard className={`${isAdmin ? 'xl:col-span-12' : 'xl:col-span-7'} p-6 space-y-4`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink-primary">
                  Stored AI Analyses ({recentAnalyses.length})
                </h2>
                {isAdmin && (
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    Read-only Administrator oversight of completed and historical Groq analyses initiated by Analysts.
                  </p>
                )}
              </div>
              <Button variant="ghost" size="sm" onClick={() => void loadData()} disabled={loading}>
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </Button>
            </div>

            {!loading && recentAnalyses.length === 0 ? (
              <EmptyState
                Icon={Cpu}
                title="No AI analyses recorded yet"
                description={
                  isAdmin
                    ? 'Once an assigned Analyst initiates Groq AI enrichment on an alert, the structured analysis and verification trail will appear here for oversight.'
                    : 'Trigger Groq enrichment on any assigned alert from the list on the left or from an Alert Investigation page. Each run is stored immutably with full evidence traceability.'
                }
              />
            ) : (
              <div className="space-y-3">
                {recentAnalyses.map((item) => (
                  <Link
                    key={item.id}
                    to={`/app/alerts/${item.alert_id}/analysis`}
                    className="block rounded-btn border border-white/[0.08] bg-navy-950/65 p-4 hover:border-cyan-electric/40 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] text-cyan-electric">
                          {item.alert?.alert_code ?? `ALT #${item.alert_id}`}
                        </span>
                        <span
                          className={`font-mono text-[11px] uppercase px-2 py-0.5 rounded border ${
                            item.status === 'COMPLETED'
                              ? 'border-lime-signal/35 bg-lime-signal/10 text-lime-signal'
                              : 'border-severity-critical/35 bg-severity-critical/10 text-red-300'
                          }`}
                        >
                          {item.status}
                        </span>
                        {item.suggested_risk && (
                          <SeverityBadge severity={item.suggested_risk} className="text-[10px] px-2 py-0.5" />
                        )}
                        {!item.validation_passed && item.status === 'COMPLETED' && (
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-amber-300">
                            <ShieldAlert size={11} />
                            Flagged
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[12px] text-ink-muted">
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-primary truncate">
                          {item.alert?.title ?? 'Alert Analysis'}
                        </p>
                        <p className="mt-1 font-mono text-[12px] text-ink-muted">
                          {item.provider.toUpperCase()} · {item.model_name} · Prompt {item.prompt_version}
                          {item.triggered_by ? ` · By ${item.triggered_by.full_name} (${item.triggered_by.role})` : ''}
                          {item.latency_ms !== null ? ` · ${item.latency_ms}ms` : ''}
                        </p>
                      </div>
                      <ArrowRight size={15} className="text-cyan-electric shrink-0" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    );
  }

  // --- ALERT DETAIL ANALYSIS MODE (/app/alerts/:id/analysis) ---
  const activeAnalysis = analyses.find((a) => a.id === selectedId) ?? analyses[0] ?? null;
  const secondAnalysis = analyses.find((a) => a.id === compareId) ?? null;

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/app/alerts/${id}`}
          className="inline-flex items-center gap-2 text-sm text-ink-secondary hover:text-cyan-electric transition-colors"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Alert Investigation</span>
        </Link>

        <Link
          to={`/app/reviews?alert=${id}`}
          className="inline-flex items-center gap-2 text-sm font-medium text-lime-signal hover:text-lime-bright transition-colors"
        >
          <ClipboardCheck size={15} aria-hidden="true" />
          <span>Open in Analyst Review Queue</span>
        </Link>
      </div>

      {/* Alert Header & Run Controls */}
      {alert && (
        <SurfaceCard className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[13px] text-cyan-electric">{alert.alert_code}</span>
              <SeverityBadge severity={alert.severity} />
              <StatusBadge status={alert.status} />
              {alert.is_simulated && <SimulatedBadge />}
            </div>
            <h1 className="font-display text-[26px] sm:text-[30px] font-bold text-ink-primary">
              {alert.title}
            </h1>
            <p className="font-mono text-[12px] text-ink-muted">
              Provider: GROQ ({providerStatus?.model_name ?? 'configured model'}) · Stored runs: {analyses.length}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {analyses.length >= 2 && (
              <Button
                variant={compareMode ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setCompareMode((prev) => !prev)}
              >
                <GitCompare size={15} aria-hidden="true" />
                <span>{compareMode ? 'Exit Compare' : 'Compare Runs'}</span>
              </Button>
            )}

            {!isAdmin && (
              <Button
                variant="primary"
                size="md"
                disabled={running}
                onClick={() => void handleRunEnrichment(alert.id)}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>
                  {running
                    ? 'Running Groq Analysis...'
                    : analyses.length > 0
                      ? 'Re-run Groq Analysis'
                      : 'Run Groq Analysis'}
                </span>
              </Button>
            )}
          </div>
        </SurfaceCard>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-card border border-severity-critical/40 bg-severity-critical/10 px-5 py-4 text-sm text-red-200 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="mt-0.5 text-severity-critical shrink-0" />
            <span>{error}</span>
          </div>
          {alert && !isAdmin && (
            <Button
              variant="outline"
              size="sm"
              disabled={running}
              onClick={() => void handleRunEnrichment(alert.id)}
            >
              Retry
            </Button>
          )}
        </div>
      )}

      {/* Analysis Run History Selector */}
      {analyses.length > 1 && (
        <SurfaceCard className="p-4 flex flex-wrap items-center gap-4">
          <label className="font-mono text-[12px] uppercase tracking-wider text-ink-muted">
            Primary Run:
            <select
              value={selectedId ?? ''}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="ml-2 rounded-btn border border-white/15 bg-navy-950 px-3 py-1.5 text-xs text-ink-primary"
            >
              {analyses.map((a) => (
                <option key={a.id} value={a.id}>
                  Run #{a.id} · {a.status} · {a.prompt_version} · {formatTimestamp(a.created_at)}
                </option>
              ))}
            </select>
          </label>

          {compareMode && (
            <label className="font-mono text-[12px] uppercase tracking-wider text-cyan-electric">
              Compare Against:
              <select
                value={compareId ?? ''}
                onChange={(e) => setCompareId(Number(e.target.value))}
                className="ml-2 rounded-btn border border-cyan-electric/35 bg-navy-950 px-3 py-1.5 text-xs text-ink-primary"
              >
                {analyses.map((a) => (
                  <option key={a.id} value={a.id}>
                    Run #{a.id} · {a.status} · {a.prompt_version} · {formatTimestamp(a.created_at)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </SurfaceCard>
      )}

      {loading ? (
        <div className="h-80 rounded-card border border-white/[0.08] bg-navy-850/60 animate-pulse" />
      ) : !activeAnalysis ? (
        <EmptyState
          Icon={Cpu}
          title="No AI Analysis Recorded for This Alert"
          description={
            isAdmin
              ? 'AI enrichment is initiated by the assigned Analyst during investigation. Completed analyses will appear here automatically for Administrator oversight.'
              : "Click 'Run Groq Analysis' above to execute the 11-step enrichment pipeline with sensitive-data redaction, authorized asset lookup, and deterministic evidence verification."
          }
        />
      ) : compareMode && secondAnalysis ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-wider text-lime-signal">
              Run #{activeAnalysis.id} ({activeAnalysis.prompt_version})
            </p>
            <StructuredReportView
              analysis={activeAnalysis}
              ruleSeverity={alert?.severity}
              showInspectorButtons={false}
            />
          </div>
          <div className="space-y-2">
            <p className="font-mono text-xs uppercase tracking-wider text-cyan-electric">
              Run #{secondAnalysis.id} ({secondAnalysis.prompt_version})
            </p>
            <StructuredReportView
              analysis={secondAnalysis}
              ruleSeverity={alert?.severity}
              showInspectorButtons={false}
            />
          </div>
        </div>
      ) : (
        <StructuredReportView analysis={activeAnalysis} ruleSeverity={alert?.severity} />
      )}
    </div>
  );
}
