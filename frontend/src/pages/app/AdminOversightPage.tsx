import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  Edit3,
  FilePlus2,
  MessageSquare,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SimulatedBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError, formatRelativeTime } from '../../services/api';
import type { AdminOversightResponse } from '../../types/sentinel';

function formatMinutes(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = Math.round(minutes % 60);
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function AdminOversightPage() {
  const { pushToast, refreshNotifications } = useNotifications();

  const [data, setData] = useState<AdminOversightResponse | null>(null);
  const [selectedAnalystId, setSelectedAnalystId] = useState<number | null>(null);
  const [activityFilter, setActivityFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [assigningAlertId, setAssigningAlertId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const loadOversight = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = selectedAnalystId ? `?analyst_id=${selectedAnalystId}` : '';
      const res = await apiRequest<AdminOversightResponse>(`/api/admin/oversight${qs}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load analyst oversight data.');
    } finally {
      setLoading(false);
    }
  }, [selectedAnalystId]);

  useEffect(() => {
    void loadOversight();
  }, [loadOversight]);

  async function handleQuickAssign(alertId: number, analystIdStr: string) {
    setAssigningAlertId(alertId);
    try {
      await apiRequest(`/api/alerts/${alertId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({
          assigned_to_id: analystIdStr ? Number(analystIdStr) : null,
        }),
      });
      pushToast({
        tone: 'success',
        title: analystIdStr ? 'Alert assigned to Analyst' : 'Alert unassigned',
        description: 'Assignment recorded in timeline, audit log, and Analyst notifications.',
      });
      await Promise.all([loadOversight(), refreshNotifications()]);
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Assignment failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setAssigningAlertId(null);
    }
  }

  return (
    <div className="space-y-8 animate-sentinel-fade-up">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <SectionKicker label="ADMINISTRATOR SUPERVISORY VIEW" accent="lime" className="mb-2" />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            Analyst Oversight &amp; Workload
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Real-time accountability calculated strictly from persisted assignments, investigation notes, Groq analyses, and analyst review decisions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedAnalystId !== null && (
            <Button variant="ghost" size="sm" onClick={() => setSelectedAnalystId(null)}>
              Show All Analysts
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void loadOversight()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          <Link to="/app/alerts?assigned_to_id=0">
            <Button variant="secondary" size="sm">
              <span>Unassigned Queue</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-card border border-severity-critical/40 bg-severity-critical/10 px-5 py-4 text-sm text-red-200 flex items-center justify-between gap-4"
        >
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => void loadOversight()}>
            Retry
          </Button>
        </div>
      )}

      {/* Supervisory KPI Strip */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-card border border-white/[0.08] bg-navy-850/60 animate-pulse"
            />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <SurfaceCard accent="cyan" className="p-5">
              <div className="flex items-center justify-between text-ink-muted">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Unassigned Open</span>
                <AlertTriangle size={16} className="text-amber-300" />
              </div>
              <p className="mt-2 font-display text-[32px] font-bold leading-none text-ink-primary">
                {data.summary.unassigned_alerts}
              </p>
              <p className="mt-2 text-xs text-ink-secondary">Awaiting Admin assignment</p>
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <div className="flex items-center justify-between text-ink-muted">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Unacknowledged</span>
                <Clock size={16} className="text-cyan-electric" />
              </div>
              <p className="mt-2 font-display text-[32px] font-bold leading-none text-ink-primary">
                {data.summary.unacknowledged_assigned_alerts}
              </p>
              <p className="mt-2 text-xs text-ink-secondary">Assigned, not yet acknowledged</p>
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <div className="flex items-center justify-between text-ink-muted">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Investigating</span>
                <Activity size={16} className="text-cyan-electric" />
              </div>
              <p className="mt-2 font-display text-[32px] font-bold leading-none text-ink-primary">
                {data.summary.investigating_alerts}
              </p>
              <p className="mt-2 text-xs text-ink-secondary">
                {data.summary.pending_review_alerts} awaiting review
              </p>
            </SurfaceCard>

            <SurfaceCard
              className={`p-5 ${
                data.summary.escalated_alerts > 0 ? 'border-t-2 border-t-severity-critical/80' : ''
              }`}
            >
              <div className="flex items-center justify-between text-ink-muted">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Escalated</span>
                <AlertOctagon size={16} className="text-severity-critical" />
              </div>
              <p className="mt-2 font-display text-[32px] font-bold leading-none text-ink-primary">
                {data.summary.escalated_alerts}
              </p>
              <p className="mt-2 text-xs text-ink-secondary">Flagged for Admin attention</p>
            </SurfaceCard>

            <SurfaceCard accent="lime" className="p-5">
              <div className="flex items-center justify-between text-ink-muted">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Approved Reviews</span>
                <CheckCircle2 size={16} className="text-lime-signal" />
              </div>
              <p className="mt-2 font-display text-[32px] font-bold leading-none text-ink-primary">
                {data.summary.approved_reviews_count}
              </p>
              <p className="mt-2 text-xs text-ink-secondary">
                Across {data.summary.active_analysts_count} active analyst{data.summary.active_analysts_count === 1 ? '' : 's'}
              </p>
            </SurfaceCard>
          </div>

          {/* Per-Analyst Factual Workload Table */}
          <SurfaceCard className="overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Users size={17} className="text-cyan-electric" />
                <div>
                  <h2 className="font-display text-lg font-bold text-ink-primary">
                    Active Analyst Workload &amp; Recorded Activity
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Click an analyst row to filter outstanding assignments and recent work below. All metrics are direct database counts.
                  </p>
                </div>
              </div>
              <Link
                to="/app/settings"
                className="font-mono text-xs uppercase tracking-wider text-cyan-electric hover:text-lime-signal"
              >
                Manage Users
              </Link>
            </div>

            {data.analysts.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  Icon={Users}
                  title="No active Analyst accounts"
                  description="Create an Analyst account in Settings → Users & Roles to assign security alerts."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] bg-navy-950/50 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                      <th className="py-3 px-5">Analyst</th>
                      <th className="py-3 px-3 text-center">Active</th>
                      <th className="py-3 px-3 text-center">Unack</th>
                      <th className="py-3 px-3 text-center">Investigating</th>
                      <th className="py-3 px-3 text-center">Pending Rev</th>
                      <th className="py-3 px-3 text-center">Escalated</th>
                      <th className="py-3 px-3 text-center">Notes</th>
                      <th className="py-3 px-3 text-center">AI Runs</th>
                      <th className="py-3 px-3 text-center">Approved</th>
                      <th className="py-3 px-4">Avg Ack (Detect / Assign)</th>
                      <th className="py-3 px-5 text-right">Last Activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {data.analysts.map((row) => {
                      const isSelected = selectedAnalystId === row.analyst.id;
                      return (
                        <tr
                          key={row.analyst.id}
                          onClick={() =>
                            setSelectedAnalystId((prev) =>
                              prev === row.analyst.id ? null : row.analyst.id
                            )
                          }
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-cyan-electric/[0.11]'
                              : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <td className="py-3.5 px-5">
                            <p className="text-sm font-semibold text-ink-primary">
                              {row.analyst.full_name}
                            </p>
                            <p className="font-mono text-[11px] text-ink-muted">
                              @{row.analyst.username} · {row.analyst.department}
                            </p>
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm font-bold text-ink-primary">
                            {row.active_assigned}
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm">
                            <span
                              className={
                                row.unacknowledged_count > 0
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-ink-muted'
                              }
                            >
                              {row.unacknowledged_count}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm text-cyan-electric">
                            {row.investigating_count}
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm text-ink-secondary">
                            {row.pending_review_count}
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm">
                            <span
                              className={
                                row.escalated_count > 0
                                  ? 'text-severity-critical font-semibold'
                                  : 'text-ink-muted'
                              }
                            >
                              {row.escalated_count}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm text-ink-secondary">
                            {row.notes_authored_count}
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm text-ink-secondary">
                            {row.ai_analyses_triggered_count}
                          </td>
                          <td className="py-3.5 px-3 text-center font-mono text-sm text-lime-signal font-semibold">
                            {row.approved_reviews_count}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-ink-secondary whitespace-nowrap">
                            {formatMinutes(row.avg_detect_to_ack_minutes)} /{' '}
                            {formatMinutes(row.avg_assign_to_ack_minutes)}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-xs text-ink-muted whitespace-nowrap">
                            {row.latest_activity_at
                              ? formatRelativeTime(row.latest_activity_at)
                              : 'No activity'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>

          {/* Unassigned Alerts — Quick Admin Assignment */}
          <SurfaceCard accent="cyan" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Unassigned Open Alerts ({data.unassigned_alerts.length})
                </h2>
                <p className="text-xs text-ink-secondary">
                  Assign unassigned alerts directly to an active Analyst. Assignment logs timeline, audit, and Analyst notification events.
                </p>
              </div>
            </div>

            {data.unassigned_alerts.length === 0 ? (
              <p className="text-sm text-ink-secondary py-2">
                All open alerts are currently assigned to an Analyst.
              </p>
            ) : (
              <div className="space-y-3">
                {data.unassigned_alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/app/alerts/${alert.id}`}
                          className="font-mono text-xs text-cyan-electric hover:text-lime-signal"
                        >
                          {alert.alert_code}
                        </Link>
                        <SeverityBadge severity={alert.severity} className="text-[10px] px-2 py-0.5" />
                        <StatusBadge status={alert.status} />
                        {alert.is_simulated && <SimulatedBadge />}
                      </div>
                      <p className="text-sm font-medium text-ink-primary">{alert.title}</p>
                      <p className="font-mono text-[11px] text-ink-muted">
                        Asset: {alert.asset_name ?? 'Unlinked'} · Open for{' '}
                        {formatMinutes(alert.elapsed_since_detection_minutes)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <div className="flex items-center gap-2">
                        <UserCheck size={14} className="text-lime-signal" />
                        <select
                          aria-label={`Assign ${alert.alert_code}`}
                          disabled={assigningAlertId === alert.id}
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              void handleQuickAssign(alert.id, e.target.value);
                            }
                          }}
                          className="rounded-btn border border-white/15 bg-navy-900 px-3 py-1.5 text-xs text-ink-primary focus:border-lime-signal/70 focus:outline-none"
                        >
                          <option value="">Assign to Analyst...</option>
                          {data.analysts.map((a) => (
                            <option key={a.analyst.id} value={a.analyst.id}>
                              {a.analyst.full_name} ({a.active_assigned} active)
                            </option>
                          ))}
                        </select>
                      </div>

                      <Link to={`/app/alerts/${alert.id}`}>
                        <Button variant="outline" size="sm">
                          Inspect
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>

          {/* Outstanding Assignments + Recent Analyst Work */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Outstanding Assignments */}
            <SurfaceCard className="xl:col-span-7 overflow-hidden">
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-ink-primary">
                    Active Assigned Alerts ({data.outstanding_assignments.length})
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Sorted by escalated status, unacknowledged state, and severity.
                  </p>
                </div>
              </div>

              {data.outstanding_assignments.length === 0 ? (
                <div className="p-6 text-sm text-ink-muted text-center">
                  No active assigned alerts match the current filter.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-[600px] overflow-y-auto">
                  {data.outstanding_assignments.map((item) => (
                    <div key={item.id} className="p-4 hover:bg-white/[0.02] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/app/alerts/${item.id}`}
                            className="font-mono text-xs text-cyan-electric hover:text-lime-signal"
                          >
                            {item.alert_code}
                          </Link>
                          <SeverityBadge severity={item.severity} className="text-[10px] px-2 py-0.5" />
                          <StatusBadge status={item.status} />
                          {item.is_escalated && (
                            <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded border border-severity-critical/45 bg-severity-critical/15 text-red-300">
                              Escalated
                            </span>
                          )}
                          {!item.acknowledged_at && (
                            <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded border border-amber-400/35 bg-amber-500/10 text-amber-300">
                              Unacknowledged
                            </span>
                          )}
                          {item.metadata_edited && (
                            <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded border border-cyan-electric/35 bg-cyan-electric/10 text-cyan-electric">
                              Edited
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-ink-muted">
                          {item.assigned_to?.full_name ?? 'Unassigned'}
                        </span>
                      </div>

                      <p className="text-sm font-medium text-ink-primary">{item.title}</p>

                      <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] text-ink-muted">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span>Open: {formatMinutes(item.elapsed_since_detection_minutes)}</span>
                          {item.assigned_at && (
                            <span>
                              Assigned: {formatMinutes(item.elapsed_since_assignment_minutes)} ago
                            </span>
                          )}
                          <span>
                            Ack: {item.acknowledged_at ? formatMinutes(item.detect_to_ack_minutes) : 'Pending'}
                          </span>
                          <span>Notes: {item.notes_count}</span>
                          <span>AI Runs: {item.ai_runs_count}</span>
                        </div>

                        <div className="flex items-center gap-3">
                          <select
                            aria-label={`Reassign ${item.alert_code}`}
                            disabled={assigningAlertId === item.id}
                            value={item.assigned_to?.id ?? ''}
                            onChange={(e) => void handleQuickAssign(item.id, e.target.value)}
                            className="rounded border border-white/12 bg-navy-950 px-2 py-1 text-[11px] text-ink-secondary focus:border-lime-signal/60 focus:outline-none"
                          >
                            <option value="">Unassign</option>
                            {data.analysts.map((a) => (
                              <option key={a.analyst.id} value={a.analyst.id}>
                                {a.analyst.full_name}
                              </option>
                            ))}
                          </select>
                          <Link
                            to={`/app/alerts/${item.id}`}
                            className="text-cyan-electric hover:text-lime-signal inline-flex items-center gap-1"
                          >
                            <span>Inspect</span>
                            <ArrowRight size={12} />
                          </Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SurfaceCard>

            {/* Recent Verified Work Feed */}
            <SurfaceCard className="xl:col-span-5 overflow-hidden">
              <div className="px-6 py-4 border-b border-white/[0.08] space-y-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-ink-primary">
                    Verified Operational Activity Log
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Created alerts, assignments, metadata edits, AI re-evaluations, notes, and reviews recorded in SQLite.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['ALL', 'All'],
                      ['CREATED', 'Created'],
                      ['ASSIGNMENT', 'Assignments'],
                      ['EDIT', 'Edits'],
                      ['AI', 'AI & Re-eval'],
                      ['REVIEW_NOTE', 'Notes & Reviews'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActivityFilter(key)}
                      className={`px-2.5 py-1 rounded font-mono text-[11px] transition-colors cursor-pointer ${
                        activityFilter === key
                          ? 'bg-lime-signal text-navy-950 font-semibold'
                          : 'border border-white/12 bg-navy-950/70 text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const filteredWork = data.recent_analyst_work.filter((ev) => {
                  if (activityFilter === 'ALL') return true;
                  if (activityFilter === 'AI') return ev.kind === 'AI_ANALYSIS' || ev.kind === 'REEVALUATION';
                  if (activityFilter === 'REVIEW_NOTE') return ev.kind === 'NOTE' || ev.kind === 'REVIEW';
                  return ev.kind === activityFilter;
                });

                if (filteredWork.length === 0) {
                  return (
                    <div className="p-6 text-sm text-ink-muted text-center">
                      No recorded events match the current filter.
                    </div>
                  );
                }

                return (
                  <div className="divide-y divide-white/[0.06] max-h-[600px] overflow-y-auto">
                    {filteredWork.map((ev) => (
                      <Link
                        key={ev.id}
                        to={`/app/alerts/${ev.alert_id}`}
                        className="block p-4 hover:bg-white/[0.02] transition-colors space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                          <span className="inline-flex items-center gap-1.5 text-cyan-electric">
                            {ev.kind === 'NOTE' ? (
                              <MessageSquare size={12} />
                            ) : ev.kind === 'REVIEW' ? (
                              <ClipboardCheck size={12} className="text-lime-signal" />
                            ) : ev.kind === 'ASSIGNMENT' ? (
                              <UserCheck size={12} className="text-lime-signal" />
                            ) : ev.kind === 'EDIT' ? (
                              <Edit3 size={12} className="text-amber-300" />
                            ) : ev.kind === 'CREATED' ? (
                              <FilePlus2 size={12} className="text-cyan-electric" />
                            ) : ev.kind === 'REEVALUATION' ? (
                              <RefreshCw size={12} className="text-lime-signal" />
                            ) : (
                              <Cpu size={12} />
                            )}
                            <span>{ev.kind.replace('_', ' ')}</span>
                            {ev.alert_code && <span>· {ev.alert_code}</span>}
                          </span>
                          <span className="text-ink-muted">{formatRelativeTime(ev.created_at)}</span>
                        </div>
                        <p className="text-xs font-medium text-ink-primary line-clamp-2">
                          {ev.summary}
                        </p>
                        <p className="font-mono text-[11px] text-ink-muted">
                          By {ev.actor_name} ({ev.actor_role})
                        </p>
                      </Link>
                    ))}
                  </div>
                );
              })()}
            </SurfaceCard>
          </div>
        </>
      ) : null}
    </div>
  );
}
