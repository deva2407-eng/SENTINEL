import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Cpu,
  Edit3,
  FileCode2,
  MessageSquarePlus,
  Server,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SimulatedBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError, formatRelativeTime, formatTimestamp } from '../../services/api';
import type { AlertDetail, AlertStatus, AssetSummary, UserSummary } from '../../types/sentinel';
import { getAlertInvestigationVisibility } from './alertInvestigationVisibility';
import { EditAlertModal } from './components/EditAlertModal';

export function AlertInvestigationPage() {
  const { id } = useParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const visibility = getAlertInvestigationVisibility(isAdmin);
  const { pushToast, refreshNotifications } = useNotifications();

  const [alert, setAlert] = useState<AlertDetail | null>(null);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [rawExpanded, setRawExpanded] = useState(true);
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [updatingAction, setUpdatingAction] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichError, setEnrichError] = useState('');
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [closeReason, setCloseReason] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignSelectedId, setAssignSelectedId] = useState('');
  const [assignNoteInput, setAssignNoteInput] = useState('');

  const loadAlert = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      if (isAdmin) {
        const [alertRes, usersRes, assetsRes] = await Promise.all([
          apiRequest<{ alert: AlertDetail }>(`/api/alerts/${id}`),
          apiRequest<{ users: UserSummary[] }>('/api/auth/users?role=ANALYST'),
          apiRequest<{ items: AssetSummary[] }>('/api/assets'),
        ]);
        setAlert(alertRes.alert);
        setUsers(usersRes.users);
        setAssets(assetsRes.items);
      } else {
        const alertRes = await apiRequest<{ alert: AlertDetail }>(`/api/alerts/${id}`);
        setAlert(alertRes.alert);
        setUsers([]);
        setAssets([]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load alert investigation.');
    } finally {
      setLoading(false);
    }
  }, [id, isAdmin]);

  useEffect(() => {
    void loadAlert();
  }, [loadAlert]);

  async function handleStatusChange(nextStatus: AlertStatus, note?: string) {
    if (!alert) return;
    setUpdatingAction(true);
    try {
      const res = await apiRequest<{ alert: AlertDetail }>(`/api/alerts/${alert.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, note: note?.trim() || null }),
      });
      setAlert(res.alert);
      pushToast({
        tone: 'success',
        title: `Status updated to ${nextStatus.replace('_', ' ')}`,
      });
      void refreshNotifications();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setUpdatingAction(false);
      setConfirmCloseOpen(false);
      setCloseReason('');
    }
  }

  async function handleAssignSubmit() {
    if (!alert) return;
    setUpdatingAction(true);
    try {
      const res = await apiRequest<{ alert: AlertDetail }>(`/api/alerts/${alert.id}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({
          assigned_to_id: assignSelectedId ? Number(assignSelectedId) : null,
          assignment_note: assignNoteInput.trim() || null,
        }),
      });
      setAlert(res.alert);
      setAssignModalOpen(false);
      pushToast({
        tone: 'success',
        title: 'Assignment updated',
        description: res.alert.assigned_to
          ? `Assigned to ${res.alert.assigned_to.full_name} (notified).`
          : 'Alert is now unassigned.',
      });
      void refreshNotifications();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Assignment failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setUpdatingAction(false);
    }
  }

  async function handleRunEnrichment() {
    if (!alert) return;
    setEnriching(true);
    setEnrichError('');
    try {
      await apiRequest(`/api/alerts/${alert.id}/enrich`, { method: 'POST' });
      pushToast({
        tone: 'success',
        title: 'Groq AI enrichment completed',
        description: 'Structured evidence analysis is ready for review.',
      });
      await refreshNotifications();
      await loadAlert();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'AI enrichment failed.';
      setEnrichError(msg);
      pushToast({
        tone: 'error',
        title: 'AI enrichment failed',
        description: msg,
      });
      await refreshNotifications();
      await loadAlert();
    } finally {
      setEnriching(false);
    }
  }

  async function handleAddNote(event: FormEvent) {
    event.preventDefault();
    if (!alert || noteContent.trim().length < 2) return;
    setSavingNote(true);
    try {
      const res = await apiRequest<{ alert: AlertDetail }>(`/api/alerts/${alert.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ content: noteContent.trim() }),
      });
      setAlert(res.alert);
      setNoteContent('');
      pushToast({ tone: 'success', title: 'Investigation note recorded' });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Could not save note',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSavingNote(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-28 rounded-card bg-navy-850/60 border border-white/[0.08] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-96 rounded-card bg-navy-850/60 border border-white/[0.08] animate-pulse" />
          <div className="lg:col-span-4 h-96 rounded-card bg-navy-850/60 border border-white/[0.08] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !alert) {
    return (
      <SurfaceCard className="p-8 max-w-xl mx-auto text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-ink-primary">
          Alert Unavailable
        </h1>
        <p className="text-sm text-ink-secondary">{error || 'This alert could not be found.'}</p>
        <Link to="/app/alerts">
          <Button variant="secondary" size="sm">
            <ArrowLeft size={15} />
            <span>Back to Alert Centre</span>
          </Button>
        </Link>
      </SurfaceCard>
    );
  }

  const evidenceEntries = Object.entries(alert.raw_payload).filter(
    ([, val]) => val !== null && val !== undefined && typeof val !== 'object'
  );

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      {/* Breadcrumb */}
      <Link
        to="/app/alerts"
        className="inline-flex items-center gap-2 text-sm text-ink-secondary hover:text-cyan-electric transition-colors"
      >
        <ArrowLeft size={15} aria-hidden="true" />
        <span>Back to Alert Centre</span>
      </Link>

      {/* Top Investigation Header */}
      <SurfaceCard accent="cyan" className="p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[13px] font-semibold text-cyan-electric">
                {alert.alert_code}
              </span>
              <SeverityBadge severity={alert.severity} />
              <StatusBadge status={alert.status} />
              {alert.is_simulated && <SimulatedBadge />}
            </div>

            <h1 className="font-display text-[26px] sm:text-[32px] font-bold leading-tight tracking-[-0.025em] text-ink-primary">
              {alert.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 font-mono text-[13px] text-ink-muted">
              <span>Category: {alert.category}</span>
              <span>Detected: {formatTimestamp(alert.detected_at)}</span>
              <span>Source: {alert.source_system}</span>
              <span>
                Assignment:{' '}
                {alert.assigned_to ? alert.assigned_to.full_name : 'Unassigned'}
              </span>
              {alert.assigned_at && <span>Assigned: {formatTimestamp(alert.assigned_at)}</span>}
              <span>Team: {alert.responsible_team ?? 'Security Operations'}</span>
            </div>
          </div>

          {/* Workflow Action Controls */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {isAdmin ? (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={updatingAction}
                  onClick={() => {
                    setAssignSelectedId(alert.assigned_to ? String(alert.assigned_to.id) : '');
                    setAssignNoteInput(alert.assignment_note ?? '');
                    setAssignModalOpen(true);
                  }}
                >
                  <UserCheck size={14} aria-hidden="true" />
                  <span>
                    {alert.assigned_to
                      ? `Assigned: ${alert.assigned_to.full_name} (Reassign)`
                      : 'Assign Analyst'}
                  </span>
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={updatingAction}
                  onClick={() => setEditOpen(true)}
                >
                  <Edit3 size={14} aria-hidden="true" />
                  <span>Edit Alert</span>
                </Button>
              </>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-btn border border-cyan-electric/30 bg-cyan-electric/[0.08] px-3 py-2 font-mono text-xs text-cyan-electric">
                <UserCheck size={14} aria-hidden="true" />
                <span>Assigned to {alert.assigned_to?.full_name ?? 'You'}</span>
              </span>
            )}

            {alert.status !== 'INVESTIGATING' && alert.status !== 'CLOSED' && (
              <Button
                variant="primary"
                size="sm"
                disabled={updatingAction}
                onClick={() => void handleStatusChange('INVESTIGATING')}
              >
                Mark Investigating
              </Button>
            )}

            {alert.status !== 'CLOSED' && (
              <Button
                variant="outline"
                size="sm"
                disabled={updatingAction}
                onClick={() => setConfirmCloseOpen(true)}
              >
                Close Alert
              </Button>
            )}
          </div>
        </div>

        {alert.assignment_note && (
          <div className="rounded-btn border border-lime-signal/30 bg-lime-signal/[0.07] px-4 py-3 flex items-start gap-3 text-sm">
            <UserCheck size={17} className="mt-0.5 shrink-0 text-lime-signal" aria-hidden="true" />
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-lime-signal">
                Administrator Assignment Note
              </p>
              <p className="mt-1 text-ink-primary leading-relaxed whitespace-pre-wrap">
                {alert.assignment_note}
              </p>
            </div>
          </div>
        )}

        {alert.metadata_edited && (
          <div className="rounded-btn border border-cyan-electric/30 bg-cyan-electric/[0.07] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
            <span>
              <strong className="font-mono uppercase text-cyan-electric">
                Admin-Edited Metadata:
              </strong>{' '}
              Triage metadata was updated
              {alert.last_edited_by ? ` by ${alert.last_edited_by.full_name}` : ''}
              {alert.last_edited_at ? ` (${formatTimestamp(alert.last_edited_at)})` : ''}.{' '}
              {visibility.showObservedSourceEvidence
                ? 'Original monitoring-source evidence in Section C remains preserved verbatim.'
                : 'Original monitoring-source payload remains preserved verbatim.'}
            </span>
          </div>
        )}

        {alert.prompt_injection_flagged && (
          <div className="rounded-btn border border-amber-400/35 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-sm text-amber-200">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
            <div>
              <strong className="font-semibold">Untrusted Instruction-Like Content Detected:</strong>{' '}
              This source payload contains text resembling prompt-injection instructions. SENTINEL isolates raw alert content strictly as untrusted data and never executes instructions found inside alerts.
            </div>
          </div>
        )}
      </SurfaceCard>

      {/* Main Two-Column Investigation Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Evidence & Analysis Column */}
        <div className="lg:col-span-8 space-y-6">
          {/* Admin Alert-Intake View: Deterministic Intake Summary & Original Raw Source JSON */}
          {visibility.showAdminIntakeOverview && (
            <SurfaceCard className="p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cyan-electric">
                    Alert Intake Summary &amp; Raw Source Payload
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Deterministic intake description and immutable source JSON for triage and Analyst assignment.
                  </p>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRawExpanded((prev) => !prev)}
                >
                  <FileCode2 size={15} aria-hidden="true" />
                  <span>{rawExpanded ? 'Hide Raw JSON' : 'Inspect Raw Source JSON'}</span>
                  {rawExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </Button>
              </div>

              <p className="text-[15px] leading-[1.75] text-ink-primary">
                {alert.summary}
              </p>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 font-mono text-[12px] text-ink-muted border-t border-white/[0.08] pt-3">
                <span>Source monitor: {alert.source_system}</span>
                <span>Intake method: {alert.ingestion_method}</span>
                <span>
                  Assignment status:{' '}
                  {alert.assigned_to
                    ? `Assigned to ${alert.assigned_to.full_name}`
                    : 'Unassigned (Awaiting Analyst)'}
                </span>
              </div>

              {rawExpanded && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between font-mono text-[12px] text-ink-muted">
                    <span>Original Raw Source JSON</span>
                    <span>Preserved verbatim · Never modified by AI enrichment</span>
                  </div>
                  <pre className="overflow-x-auto rounded-btn border border-cyan-electric/20 bg-navy-950 p-4 font-mono text-[13px] leading-relaxed text-cyan-muted">
                    {JSON.stringify(alert.raw_payload, null, 2)}
                  </pre>
                </div>
              )}
            </SurfaceCard>
          )}

          {/* A. What Happened & B. Why It Matters (Analyst Investigation Only) */}
          {(visibility.showWhatHappened || visibility.showWhyItMatters) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {visibility.showWhatHappened && (
                <SurfaceCard className="p-6 space-y-3">
                  <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cyan-electric">
                    A · What Happened?
                  </p>
                  <p className="text-[15px] leading-[1.75] text-ink-primary">
                    {alert.summary}
                  </p>
                  <div className="pt-2 font-mono text-[12px] text-ink-muted space-y-1">
                    <p>Source monitor: {alert.source_system}</p>
                    <p>Intake method: {alert.ingestion_method}</p>
                  </div>
                </SurfaceCard>
              )}

              {visibility.showWhyItMatters && (
                <SurfaceCard className="p-6 space-y-3">
                  <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-lime-signal">
                    B · Why It Matters
                  </p>
                  <p className="text-[15px] leading-[1.75] text-ink-secondary">
                    {alert.asset ? (
                      <>
                        This alert references{' '}
                        <strong className="text-ink-primary">{alert.asset.name}</strong> (
                        {alert.asset.category},{' '}
                        <strong className="text-ink-primary">
                          {alert.asset.criticality} criticality
                        </strong>
                        , owned by {alert.asset.business_owner} in {alert.asset.department}).
                        Suspicious activity on this asset warrants human verification before
                        determining whether an incident occurred.
                      </>
                    ) : (
                      'No authorized asset record is currently linked to this alert. Confirm target system ownership and criticality to assess operational impact.'
                    )}
                  </p>
                  <p className="font-mono text-[12px] text-ink-muted">
                    Unconfirmed until verified by analyst investigation.
                  </p>
                </SurfaceCard>
              )}
            </div>
          )}

          {/* C. Evidence + Immutable Raw Event (Analyst Investigation Only) */}
          {visibility.showObservedSourceEvidence && (
            <SurfaceCard className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cyan-electric">
                    C · Observed Source Evidence
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Supplied event fields preserved verbatim from the original alert payload.
                  </p>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRawExpanded((prev) => !prev)}
                >
                  <FileCode2 size={15} aria-hidden="true" />
                  <span>{rawExpanded ? 'Hide Raw JSON' : 'Inspect Raw Source JSON'}</span>
                  {rawExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 px-4 py-3">
                  <span className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    Source IP
                  </span>
                  <span className="block mt-1 font-mono text-[13px] text-ink-primary">
                    {alert.source_ip ?? 'Not supplied'}
                  </span>
                </div>
                <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 px-4 py-3">
                  <span className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    Target Host
                  </span>
                  <span className="block mt-1 font-mono text-[13px] text-ink-primary">
                    {alert.target_host ?? 'Not supplied'}
                  </span>
                </div>
                {evidenceEntries.slice(0, 8).map(([key, val]) => (
                  <div
                    key={key}
                    className="rounded-btn border border-white/[0.08] bg-navy-950/75 px-4 py-3"
                  >
                    <span className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      {key}
                    </span>
                    <span className="block mt-1 font-mono text-[13px] text-ink-primary break-all">
                      {String(val)}
                    </span>
                  </div>
                ))}
              </div>

              {rawExpanded && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between font-mono text-[12px] text-ink-muted">
                    <span>Immutable Original Alert Payload</span>
                    <span>Never modified by AI enrichment</span>
                  </div>
                  <pre className="overflow-x-auto rounded-btn border border-cyan-electric/20 bg-navy-950 p-4 font-mono text-[13px] leading-relaxed text-cyan-muted">
                    {JSON.stringify(alert.raw_payload, null, 2)}
                  </pre>
                </div>
              )}
            </SurfaceCard>
          )}

          {/* F. Structured AI Intelligence Analysis (Live Groq Pipeline) */}
          <SurfaceCard accent="cyan" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cpu size={18} className="text-cyan-electric" aria-hidden="true" />
                <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cyan-electric">
                  {isAdmin
                    ? 'Structured AI Intelligence Analysis · Read-Only Oversight'
                    : 'F · Structured AI Intelligence Analysis'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {visibility.canRunAiEnrichment && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={enriching}
                    onClick={() => void handleRunEnrichment()}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>
                      {enriching
                        ? 'Running Groq Analysis...'
                        : alert.analyses_count > 0
                          ? 'Re-run AI Enrichment'
                          : 'Run AI Enrichment'}
                    </span>
                  </Button>
                )}

                {alert.analyses_count > 0 && (
                  <Link to={`/app/alerts/${alert.id}/analysis`}>
                    <Button variant="secondary" size="sm">
                      <span>Open Full Analysis</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            {enrichError && (
              <div
                role="alert"
                className="rounded-btn border border-severity-critical/40 bg-severity-critical/10 px-4 py-3 text-sm text-red-200 flex items-start gap-2.5"
              >
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-severity-critical" />
                <span>{enrichError}</span>
              </div>
            )}

            {alert.latest_completed_analysis?.structured_output ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[12px] text-ink-muted">
                  <span>
                    {alert.latest_completed_analysis.provider.toUpperCase()} ·{' '}
                    {alert.latest_completed_analysis.model_name} · Prompt{' '}
                    {alert.latest_completed_analysis.prompt_version}
                    {alert.latest_completed_analysis.triggered_by
                      ? ` · Triggered by ${alert.latest_completed_analysis.triggered_by.full_name}`
                      : ''}
                  </span>
                  <span>
                    Suggested Risk:{' '}
                    <strong className="text-ink-primary">
                      {alert.latest_completed_analysis.suggested_risk}
                    </strong>{' '}
                    · Confidence:{' '}
                    {Math.round(
                      (alert.latest_completed_analysis.confidence_score ?? 0) * 100
                    )}
                    %
                  </span>
                </div>

                <p className="text-[15px] leading-[1.75] text-ink-primary">
                  {alert.latest_completed_analysis.structured_output.executive_summary}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
                  <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3">
                    <span className="text-ink-muted block">Observed Evidence</span>
                    <span className="text-lime-signal text-base font-bold">
                      {
                        alert.latest_completed_analysis.structured_output.observed_evidence
                          .length
                      }{' '}
                      items
                    </span>
                  </div>
                  <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3">
                    <span className="text-ink-muted block">Unconfirmed Hypotheses</span>
                    <span className="text-cyan-electric text-base font-bold">
                      {
                        alert.latest_completed_analysis.structured_output
                          .possible_explanations.length
                      }
                    </span>
                  </div>
                  <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3">
                    <span className="text-ink-muted block">Recommended Steps</span>
                    <span className="text-ink-primary text-base font-bold">
                      {
                        alert.latest_completed_analysis.structured_output.recommended_steps
                          .length
                      }
                    </span>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08]">
                  <span className="font-mono text-[12px] text-ink-muted">
                    {alert.latest_completed_analysis.validation_passed
                      ? 'All evidence references verified against source input.'
                      : `${alert.latest_completed_analysis.unsupported_claims.length} evidence warning(s) flagged — inspect full analysis.`}
                  </span>
                  <Link
                    to={`/app/reviews?alert=${alert.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-lime-signal hover:text-lime-bright"
                  >
                    <ClipboardCheck size={15} />
                    <span>Review &amp; Approve Findings</span>
                  </Link>
                </div>
              </div>
            ) : alert.latest_analysis?.status === 'FAILED' ? (
              <div className="rounded-btn border border-amber-400/35 bg-amber-500/10 p-4 text-sm text-amber-100 space-y-1">
                <p className="font-medium">
                  Last enrichment attempt failed ({formatRelativeTime(alert.latest_analysis.created_at)}):
                </p>
                <p className="text-xs text-amber-200/90">
                  {alert.latest_analysis.error_message}
                </p>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-ink-secondary">
                {isAdmin ? (
                  <>
                    No AI enrichment has been initiated for this alert yet. Assign this alert to an active Analyst so they can run Groq AI enrichment during investigation; completed analyses will appear here automatically for Administrator oversight.
                  </>
                ) : (
                  <>
                    No AI enrichment has been run for this alert yet. Click{' '}
                    <strong className="text-ink-primary">Run AI Enrichment</strong> to send
                    redacted telemetry and authorized asset context through SENTINEL&apos;s
                    versioned Groq pipeline without modifying the original alert.
                  </>
                )}
              </p>
            )}
          </SurfaceCard>

          {/* G. Analyst Investigation Notes */}
          <SurfaceCard className="p-6 space-y-5">
            <div>
              <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-lime-signal">
                {isAdmin
                  ? `Investigation Notes (${alert.notes.length})`
                  : `G · Analyst Investigation Notes (${alert.notes.length})`}
              </p>
              <p className="mt-1 text-sm text-ink-secondary">
                Record timestamped observations, verification results, and handoff notes.
              </p>
            </div>

            <form onSubmit={handleAddNote} className="space-y-3">
              <textarea
                rows={3}
                aria-label="Add investigation note"
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Document findings, verified logs, or escalation context..."
                className="w-full rounded-btn border border-white/15 bg-navy-950 p-3.5 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-lime-signal/70 focus:outline-none"
              />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={savingNote || noteContent.trim().length < 2}
                >
                  <MessageSquarePlus size={15} aria-hidden="true" />
                  <span>{savingNote ? 'Saving Note...' : 'Add Investigation Note'}</span>
                </Button>
              </div>
            </form>

            {alert.notes.length === 0 ? (
              <p className="text-sm text-ink-muted py-3 border-t border-white/[0.06]">
                No investigation notes recorded yet.
              </p>
            ) : (
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                {alert.notes.map((note) => (
                  <article
                    key={note.id}
                    className="rounded-btn border border-white/[0.08] bg-navy-950/65 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[12px]">
                      <span className="text-ink-primary font-medium">
                        {note.author?.full_name ?? 'Analyst'}{' '}
                        {note.author && (
                          <span className="text-cyan-electric">({note.author.role})</span>
                        )}
                      </span>
                      <span className="text-ink-muted">
                        {formatTimestamp(note.created_at)}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-ink-secondary whitespace-pre-wrap">
                      {note.content}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>

        {/* Right Context & Timeline Column */}
        <div className="lg:col-span-4 space-y-6">
          {/* D. Authorized Asset Context (Analyst Investigation Only) */}
          {visibility.showAuthorizedAssetContext && (
            <SurfaceCard accent="lime" className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-lime-signal">
                  D · Authorized Asset Context
                </p>
                <Server size={16} className="text-lime-signal" aria-hidden="true" />
              </div>

              {alert.asset ? (
                <div className="space-y-4">
                  <div>
                    <Link
                      to={`/app/assets/${alert.asset.id}`}
                      className="font-display text-[19px] font-semibold text-ink-primary hover:text-cyan-electric transition-colors"
                    >
                      {alert.asset.name}
                    </Link>
                    <p className="mt-1 font-mono text-[13px] text-cyan-electric">
                      {alert.asset.asset_code} · {alert.asset.category}
                    </p>
                  </div>

                  <dl className="space-y-2.5 text-sm border-t border-white/[0.08] pt-3">
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-muted">Criticality</dt>
                      <dd>
                        <SeverityBadge severity={alert.asset.criticality} className="text-[11px] px-2 py-0.5" />
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-muted">Business Owner</dt>
                      <dd className="text-ink-primary text-right">{alert.asset.business_owner}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-muted">Department</dt>
                      <dd className="text-ink-primary text-right">{alert.asset.department}</dd>
                    </div>
                    {alert.asset.ip_address && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-ink-muted">IP Address</dt>
                        <dd className="font-mono text-[13px] text-ink-primary">
                          {alert.asset.ip_address}
                        </dd>
                      </div>
                    )}
                    {alert.asset.operating_system && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-ink-muted">OS</dt>
                        <dd className="text-ink-secondary text-right">
                          {alert.asset.operating_system}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {alert.asset.approved_connections.length > 0 && (
                    <div className="border-t border-white/[0.08] pt-3 space-y-1.5">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                        Approved Connections
                      </p>
                      <ul className="space-y-1 font-mono text-[12px] text-ink-secondary">
                        {alert.asset.approved_connections.map((conn) => (
                          <li key={conn}>• {conn}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <Link to={`/app/assets/${alert.asset.id}`} className="block pt-1">
                    <Button variant="secondary" size="sm" className="w-full">
                      Open Full Asset Profile
                    </Button>
                  </Link>
                </div>
              ) : (
                <p className="text-sm leading-relaxed text-ink-secondary">
                  No authorized asset record matched this alert. SENTINEL never invents
                  asset metadata when an asset is not registered in Asset Intelligence.
                </p>
              )}
            </SurfaceCard>
          )}

          {/* E. Event Timeline */}
          <SurfaceCard className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-cyan-electric">
                {isAdmin ? 'Event Timeline' : 'E · Event Timeline'}
              </p>
              <Clock size={16} className="text-cyan-electric" aria-hidden="true" />
            </div>

            <ol className="relative border-l border-white/[0.10] ml-2 space-y-4">
              {alert.timeline.map((ev) => (
                <li key={ev.id} className="pl-4 relative">
                  <span
                    className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-cyan-electric ring-4 ring-navy-900"
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-ink-primary">{ev.title}</p>
                  {ev.details && (
                    <p className="mt-0.5 text-xs text-ink-secondary">{ev.details}</p>
                  )}
                  <p className="mt-1 font-mono text-[11px] text-ink-muted">
                    {ev.actor_name} · {formatRelativeTime(ev.created_at)}
                  </p>
                </li>
              ))}
            </ol>
          </SurfaceCard>
        </div>
      </div>

      {/* Confirmation Dialog for Closing Alert */}
      <Modal
        open={confirmCloseOpen}
        onClose={() => setConfirmCloseOpen(false)}
        title="Confirm Alert Closure"
        subtitle="Closing an alert removes it from active triage while preserving all original evidence, notes, and audit history."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="close-note"
              className="block text-sm font-medium text-ink-primary mb-1.5"
            >
              Closure rationale (optional)
            </label>
            <textarea
              id="close-note"
              rows={3}
              value={closeReason}
              onChange={(e) => setCloseReason(e.target.value)}
              placeholder="e.g., Confirmed authorized maintenance activity with asset owner."
              className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirmCloseOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={updatingAction}
              onClick={() => void handleStatusChange('CLOSED', closeReason)}
            >
              <CheckCircle2 size={15} />
              <span>Confirm Close Alert</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Admin-Only Edit Alert & Re-evaluate Modals */}
      {isAdmin && (
        <>
          <EditAlertModal
            open={editOpen}
            alert={{
              id: alert.id,
              alert_code: alert.alert_code,
              title: alert.title,
              summary: alert.summary,
              severity: alert.severity,
              category: alert.category,
              responsible_team: alert.responsible_team,
              asset_id: alert.asset?.id ?? null,
            }}
            assets={assets}
            onClose={() => setEditOpen(false)}
            onUpdated={(updated) => {
              setAlert(updated);
              setEditOpen(false);
              pushToast({
                tone: 'success',
                title: `Updated metadata for ${updated.alert_code}`,
                description: 'Original monitoring source payload preserved; audit log and notifications updated.',
              });
              void refreshNotifications();
            }}
          />

          <Modal
            open={assignModalOpen}
            onClose={() => setAssignModalOpen(false)}
            title={`${alert.assigned_to ? 'Reassign' : 'Assign'} Alert · ${alert.alert_code}`}
            subtitle="Select an active Analyst and include an optional handoff note. The assigned Analyst will receive a notification and initiate AI enrichment."
            maxWidthClass="max-w-lg"
          >
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="inv-assign-select"
                  className="block text-sm font-medium text-ink-primary mb-1.5"
                >
                  Target Active Analyst
                </label>
                <select
                  id="inv-assign-select"
                  value={assignSelectedId}
                  onChange={(e) => setAssignSelectedId(e.target.value)}
                  className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
                >
                  <option value="">Unassigned (Admin Triage Queue)</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} (@{u.username}) · {u.department}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="inv-assign-note"
                  className="block text-sm font-medium text-ink-primary mb-1.5"
                >
                  Assignment Note (Optional)
                </label>
                <textarea
                  id="inv-assign-note"
                  rows={3}
                  maxLength={1000}
                  value={assignNoteInput}
                  onChange={(e) => setAssignNoteInput(e.target.value)}
                  placeholder="Optional instructions or triage context for the assigned Analyst..."
                  className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <Button variant="ghost" size="sm" onClick={() => setAssignModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={updatingAction}
                  onClick={() => void handleAssignSubmit()}
                >
                  <UserCheck size={14} aria-hidden="true" />
                  <span>{updatingAction ? 'Saving...' : 'Save Assignment'}</span>
                </Button>
              </div>
            </div>
          </Modal>
        </>
      )}
    </div>
  );
}
