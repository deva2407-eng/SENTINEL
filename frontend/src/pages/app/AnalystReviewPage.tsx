import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { StructuredReportView } from '../../components/ai/StructuredReportView';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SimulatedBadge } from '../../components/ui/StatusBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError, formatRelativeTime, formatTimestamp } from '../../services/api';
import type {
  ReviewDecision,
  ReviewDetailResponse,
  ReviewQueueItem,
  UserSummary,
} from '../../types/sentinel';

const REVIEW_BADGE_STYLE: Record<string, string> = {
  PENDING_REVIEW: 'border-cyan-electric/35 bg-cyan-electric/10 text-cyan-electric',
  APPROVED: 'border-lime-signal/40 bg-lime-signal/10 text-lime-signal',
  ESCALATED: 'border-severity-critical/45 bg-severity-critical/10 text-red-300',
  REANALYSIS_REQUESTED: 'border-amber-400/40 bg-amber-500/10 text-amber-300',
  ACKNOWLEDGED: 'border-sky-400/35 bg-sky-500/10 text-sky-300',
  AWAITING_ENRICHMENT: 'border-white/15 bg-white/[0.04] text-ink-muted',
};

export function AnalystReviewPage() {
  const { isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast, refreshNotifications } = useNotifications();

  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [analysts, setAnalysts] = useState<UserSummary[]>([]);
  const [assignedToId, setAssignedToId] = useState('');
  const [selectedAlertId, setSelectedAlertId] = useState<number | null>(() => {
    const param = searchParams.get('alert');
    return param ? Number(param) : null;
  });
  const [detail, setDetail] = useState<ReviewDetailResponse | null>(null);

  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('');
  const [reviewStatus, setReviewStatus] = useState('');

  const [loadingQueue, setLoadingQueue] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [enriching, setEnriching] = useState(false);

  const [confirmDecision, setConfirmDecision] = useState<ReviewDecision | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [quickNote, setQuickNote] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    apiRequest<{ users: UserSummary[] }>('/api/auth/users?role=ANALYST')
      .then((res) => setAnalysts(res.users))
      .catch(() => {});
  }, [isAdmin]);

  const loadQueue = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (severity) params.set('severity', severity);
      if (reviewStatus) params.set('review_status', reviewStatus);
      if (isAdmin && assignedToId) params.set('assigned_to_id', assignedToId);
      const res = await apiRequest<{ items: ReviewQueueItem[] }>(
        `/api/reviews/queue?${params.toString()}`
      );
      setQueue(res.items);
      if (!selectedAlertId && res.items.length > 0) {
        setSelectedAlertId(res.items[0].alert_id);
      }
    } catch {
      pushToast({ tone: 'error', title: 'Could not load Analyst Review Queue' });
    } finally {
      setLoadingQueue(false);
    }
  }, [search, severity, reviewStatus, assignedToId, isAdmin, selectedAlertId, pushToast]);

  const loadDetail = useCallback(async (alertId: number) => {
    setLoadingDetail(true);
    try {
      const res = await apiRequest<ReviewDetailResponse>(`/api/reviews/${alertId}`);
      setDetail(res);
    } catch {
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadQueue();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  useEffect(() => {
    if (selectedAlertId) {
      void loadDetail(selectedAlertId);
    }
  }, [selectedAlertId, loadDetail]);

  async function submitDecision(decision: ReviewDecision, notes?: string) {
    if (!selectedAlertId) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<ReviewDetailResponse>(
        `/api/reviews/${selectedAlertId}/decision`,
        {
          method: 'POST',
          body: JSON.stringify({ decision, notes: notes?.trim() || null }),
        }
      );
      setDetail(res);
      setConfirmDecision(null);
      setDecisionNotes('');
      setQuickNote('');
      pushToast({
        tone: 'success',
        title: `Review decision recorded: ${decision.replace(/_/g, ' ')}`,
        description: 'Action logged to the audit trail. No autonomous external remediation executed.',
      });
      await refreshNotifications();
      await loadQueue();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Review action failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRunEnrichmentFromReview() {
    if (!selectedAlertId) return;
    setEnriching(true);
    try {
      await apiRequest(`/api/alerts/${selectedAlertId}/enrich`, { method: 'POST' });
      pushToast({ tone: 'success', title: 'Groq AI analysis ready for human review' });
      await refreshNotifications();
      await Promise.all([loadQueue(), loadDetail(selectedAlertId)]);
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'AI enrichment failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setEnriching(false);
    }
  }

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <SectionKicker label="HUMAN OVERSIGHT QUEUE" accent="lime" className="mb-2" />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            Analyst Review
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Inspect Groq-generated findings, verify evidence against source alerts, and record audited human decisions.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadQueue()}>
          <RefreshCw size={14} className={loadingQueue ? 'animate-spin' : ''} />
          <span>Refresh Queue</span>
        </Button>
      </div>

      {/* Filters */}
      <SurfaceCard className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            />
            <input
              type="search"
              aria-label="Search review queue"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by alert ID, title, or asset..."
              className="w-full rounded-btn border border-white/15 bg-navy-950 pl-9 pr-3.5 py-2 text-sm text-ink-primary"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2 text-sm text-ink-primary"
            >
              <option value="">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filter by review status"
              value={reviewStatus}
              onChange={(e) => setReviewStatus(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2 text-sm text-ink-primary"
            >
              <option value="">All Review States</option>
              <option value="PENDING_REVIEW">Pending Review</option>
              <option value="APPROVED">Approved</option>
              <option value="ESCALATED">Escalated</option>
              <option value="REANALYSIS_REQUESTED">Reanalysis Requested</option>
              <option value="ACKNOWLEDGED">Acknowledged</option>
              <option value="AWAITING_ENRICHMENT">Awaiting Enrichment</option>
            </select>
          </div>

          {isAdmin && (
            <div className="md:col-span-12 lg:col-span-12">
              <select
                aria-label="Filter review queue by assigned analyst"
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
                className="w-full sm:w-64 rounded-btn border border-white/15 bg-navy-950 px-3 py-2 text-xs text-ink-secondary"
              >
                <option value="">All Analysts (Organisation-Wide)</option>
                <option value="0">Unassigned Alerts Only</option>
                {analysts.map((a) => (
                  <option key={a.id} value={a.id}>
                    Assigned to: {a.full_name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </SurfaceCard>

      {/* Split Queue + Review Detail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Queue */}
        <SurfaceCard className="xl:col-span-4 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] bg-navy-950/60 font-mono text-[12px] text-ink-muted">
            Queue ({queue.length} alert{queue.length === 1 ? '' : 's'})
          </div>

          {queue.length === 0 ? (
            <div className="p-6">
              <EmptyState
                Icon={ClipboardCheck}
                title="No alerts in queue"
                description="Adjust your filters or enrich an alert from the Alert Centre."
              />
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[760px] overflow-y-auto">
              {queue.map((item) => {
                const selected = item.alert_id === selectedAlertId;
                const badgeCls =
                  REVIEW_BADGE_STYLE[item.review_status] ?? REVIEW_BADGE_STYLE.AWAITING_ENRICHMENT;
                return (
                  <button
                    key={item.alert_id}
                    type="button"
                    onClick={() => {
                      setSelectedAlertId(item.alert_id);
                      setSearchParams({ alert: String(item.alert_id) });
                    }}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-cyan-electric/[0.09] border-l-2 border-l-lime-signal'
                        : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <span className="font-mono text-[12px] text-cyan-electric">
                        {item.alert_code}
                      </span>
                      <span className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded border ${badgeCls}`}>
                        {item.review_status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-ink-primary line-clamp-2">
                      {item.title}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <SeverityBadge severity={item.severity} className="text-[10px] px-1.5 py-0.5" />
                        {item.is_simulated && <SimulatedBadge />}
                      </div>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>

                    <p className="mt-1.5 font-mono text-[11px] text-ink-muted truncate">
                      {item.asset ? item.asset.name : 'Unlinked asset'} · AI: {item.ai_status}
                      {isAdmin
                        ? ` · ${item.assigned_to ? item.assigned_to.full_name : 'Unassigned'}`
                        : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </SurfaceCard>

        {/* Right Review Detail */}
        <div className="xl:col-span-8 space-y-6">
          {loadingDetail ? (
            <div className="h-96 rounded-card border border-white/[0.08] bg-navy-850/60 animate-pulse" />
          ) : !detail ? (
            <EmptyState
              Icon={ClipboardCheck}
              title="Select an Alert to Review"
              description="Choose an item from the Analyst Review Queue on the left to inspect its original alert summary, AI analysis, and decision history."
            />
          ) : (
            <>
              {/* Decision Control Header */}
              <SurfaceCard accent="lime" className="p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] text-cyan-electric">
                        {detail.alert.alert_code}
                      </span>
                      <SeverityBadge severity={detail.alert.severity} />
                      {detail.alert.is_simulated && <SimulatedBadge />}
                      <span
                        className={`font-mono text-[11px] uppercase px-2.5 py-1 rounded border ${
                          REVIEW_BADGE_STYLE[detail.review_status] ?? ''
                        }`}
                      >
                        Review: {detail.review_status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h2 className="font-display text-[24px] font-bold text-ink-primary">
                      {detail.alert.title}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {detail.alert.summary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link to={`/app/alerts/${detail.alert.id}`}>
                      <Button variant="outline" size="sm">
                        <span>Investigation</span>
                        <ArrowUpRight size={14} />
                      </Button>
                    </Link>
                  </div>
                </div>

                {/* Human Oversight Decision Buttons */}
                <div className="pt-4 border-t border-white/[0.08] flex flex-wrap items-center gap-2.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void submitDecision('ACKNOWLEDGED')}
                  >
                    <Check size={14} />
                    <span>Acknowledge</span>
                  </Button>

                  <Button
                    variant="primary"
                    size="sm"
                    disabled={submitting || !detail.latest_completed_analysis}
                    onClick={() => setConfirmDecision('APPROVED')}
                  >
                    <CheckCircle2 size={14} />
                    <span>Approve Findings</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => setConfirmDecision('REANALYSIS_REQUESTED')}
                  >
                    <RefreshCw size={14} />
                    <span>Request Reanalysis</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => setConfirmDecision('ESCALATED')}
                    className="border-severity-critical/45 text-red-300 hover:border-severity-critical"
                  >
                    <AlertTriangle size={14} />
                    <span>{isAdmin ? 'Escalate' : 'Escalate to Admin'}</span>
                  </Button>
                </div>
              </SurfaceCard>

              {/* AI Findings Packet */}
              {detail.latest_completed_analysis ? (
                <StructuredReportView
                  analysis={detail.latest_completed_analysis}
                  ruleSeverity={detail.alert.severity}
                />
              ) : (
                <SurfaceCard className="p-6 space-y-4 border-cyan-electric/25">
                  <p className="font-display text-lg font-semibold text-ink-primary">
                    Awaiting Groq AI Enrichment
                  </p>
                  <p className="text-sm text-ink-secondary">
                    {isAdmin
                      ? 'No completed AI analysis exists for this alert yet. Once the assigned Analyst initiates Groq enrichment, the structured findings will appear here for oversight.'
                      : 'No completed AI analysis exists for this alert yet. Run enrichment first so you can review observed evidence, hypotheses, and limitations before approving findings.'}
                  </p>
                  {!isAdmin && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={enriching}
                      onClick={() => void handleRunEnrichmentFromReview()}
                    >
                      <Sparkles size={14} />
                      <span>{enriching ? 'Running Groq Enrichment...' : 'Run Groq AI Enrichment'}</span>
                    </Button>
                  )}
                </SurfaceCard>
              )}

              {/* Quick Review Note + Review History */}
              <SurfaceCard className="p-6 space-y-5">
                <h3 className="font-display text-lg font-semibold text-ink-primary">
                  Review Notes &amp; Decision History ({detail.review_history.length})
                </h3>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    placeholder="Add an audited review note..."
                    className="flex-1 rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={submitting || quickNote.trim().length < 2}
                    onClick={() => void submitDecision('NOTE_ADDED', quickNote)}
                  >
                    <MessageSquarePlus size={14} />
                    <span>Add Note</span>
                  </Button>
                </div>

                {detail.review_history.length === 0 ? (
                  <p className="text-sm text-ink-muted">No review decisions recorded yet.</p>
                ) : (
                  <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                    {detail.review_history.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                          <span className="text-lime-signal font-semibold">
                            {rev.decision.replace(/_/g, ' ')}
                          </span>
                          <span className="text-ink-muted">
                            {formatTimestamp(rev.created_at)}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-ink-secondary">
                          Reviewer: {rev.reviewer?.full_name ?? 'Analyst'}{' '}
                          {rev.previous_status && rev.new_status
                            ? `· State: ${rev.previous_status} → ${rev.new_status}`
                            : ''}
                        </p>
                        {rev.notes && (
                          <p className="text-sm text-ink-primary pt-1">{rev.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </SurfaceCard>
            </>
          )}
        </div>
      </div>

      {/* Confirmation Dialog for Consequential Actions */}
      <Modal
        open={confirmDecision !== null}
        onClose={() => {
          setConfirmDecision(null);
          setDecisionNotes('');
        }}
        title={
          confirmDecision === 'APPROVED'
            ? 'Confirm Approval of AI Findings'
            : confirmDecision === 'ESCALATED'
              ? 'Confirm Alert Escalation'
              : 'Request AI Reanalysis'
        }
        subtitle={
          confirmDecision === 'APPROVED'
            ? 'Approval records your human sign-off on the AI analysis. SENTINEL will NOT execute any automatic blocking, isolation, or remediation.'
            : confirmDecision === 'ESCALATED'
              ? 'Escalation records a high-priority audit event and raises a priority notification for the security team.'
              : 'Flags this alert for re-running AI enrichment with updated context or prompt versions.'
        }
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">
              Analyst explanation / rationale
            </label>
            <textarea
              rows={3}
              value={decisionNotes}
              onChange={(e) => setDecisionNotes(e.target.value)}
              placeholder="Document why you are making this decision..."
              className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setConfirmDecision(null);
                setDecisionNotes('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={submitting}
              onClick={() => confirmDecision && void submitDecision(confirmDecision, decisionNotes)}
            >
              {submitting ? 'Recording...' : `Confirm ${confirmDecision?.replace(/_/g, ' ')}`}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
