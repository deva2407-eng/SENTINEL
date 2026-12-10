import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Clock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SimulatedBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, formatRelativeTime } from '../../services/api';
import type { OverviewResponse } from '../../types/sentinel';

export function OverviewPage() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadOverview() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<OverviewResponse>('/api/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace overview.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  const metricCards = data
    ? [
        {
          label: isAdmin ? 'Active Alerts' : 'My Assigned Alerts',
          value: data.metrics.active_alerts,
          helper: isAdmin
            ? `${data.metrics.unassigned_alerts} unassigned open`
            : 'Open alerts assigned to you',
          accent: 'cyan' as const,
          Icon: AlertTriangle,
          onClick: () => navigate('/app/alerts?status=ACTIVE'),
        },
        {
          label: isAdmin ? 'Critical Alerts' : 'My Critical Alerts',
          value: data.metrics.critical_alerts,
          helper: isAdmin
            ? 'Immediate organisation priority'
            : `${data.metrics.high_alerts} high-severity also open`,
          accent: 'none' as const,
          highlightCritical: data.metrics.critical_alerts > 0,
          Icon: AlertOctagon,
          onClick: () => navigate('/app/alerts?severity=CRITICAL&status=ACTIVE'),
        },
        {
          label: isAdmin ? 'Pending Reviews' : 'My Pending Reviews',
          value: data.metrics.pending_reviews,
          helper: 'Awaiting human sign-off',
          accent: 'none' as const,
          Icon: Clock,
          onClick: () => navigate('/app/alerts?status=PENDING_REVIEW'),
        },
        {
          label: isAdmin ? 'Enriched Alerts' : 'My Enriched Alerts',
          value: data.metrics.enriched_alerts,
          helper: 'Structured AI context attached',
          accent: 'lime' as const,
          Icon: Sparkles,
          onClick: () => navigate('/app/alerts?status=ENRICHED'),
        },
      ]
    : [];

  return (
    <div className="space-y-8 animate-sentinel-fade-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <SectionKicker
            label={`WELCOME BACK, ${user?.full_name?.toUpperCase() ?? 'ANALYST'}`}
            accent="lime"
            className="mb-2"
          />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            {isAdmin ? 'Operations Overview' : 'My Investigation Overview'}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {isAdmin
              ? 'Organisation-wide security summary calculated directly from stored alerts, assignments, and investigation records.'
              : 'Live queue summary scoped strictly to alerts assigned to your analyst account.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => void loadOverview()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          <Link to="/app/alerts">
            <Button variant="primary" size="sm">
              <span>Open Alert Centre</span>
              <ArrowRight size={15} aria-hidden="true" />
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
          <Button variant="outline" size="sm" onClick={() => void loadOverview()}>
            Retry
          </Button>
        </div>
      )}

      {/* 4 Live Clickable Metrics */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-[132px] rounded-card border border-white/[0.08] bg-navy-850/60 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {metricCards.map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left group cursor-pointer"
            >
              <SurfaceCard
                accent={card.accent}
                hoverable
                className={`p-6 h-full ${
                  card.highlightCritical
                    ? 'border-t-2 border-t-severity-critical/80'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] uppercase tracking-[0.14em] text-ink-muted">
                    {card.label}
                  </span>
                  <card.Icon
                    size={18}
                    className={
                      card.highlightCritical
                        ? 'text-severity-critical'
                        : card.accent === 'lime'
                          ? 'text-lime-signal'
                          : 'text-cyan-electric'
                    }
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-3 font-display text-[38px] font-bold leading-none text-ink-primary">
                  {card.value}
                </p>
                <p className="mt-3 flex items-center justify-between text-xs text-ink-secondary">
                  <span>{card.helper}</span>
                  <ArrowRight
                    size={14}
                    className="text-ink-muted group-hover:text-cyan-electric group-hover:translate-x-0.5 transition-all"
                    aria-hidden="true"
                  />
                </p>
              </SurfaceCard>
            </button>
          ))}
        </div>
      )}

      {/* Attention Required + Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-7 items-start">
        {/* Attention Required (max 3) */}
        <section className="xl:col-span-7 space-y-4" aria-labelledby="attention-heading">
          <div className="flex items-center justify-between">
            <div>
              <h2
                id="attention-heading"
                className="font-display text-[22px] font-bold text-ink-primary"
              >
                Attention Required
              </h2>
              <p className="text-sm text-ink-secondary">
                Top priority active alerts requiring analyst investigation.
              </p>
            </div>
            <Link
              to="/app/alerts"
              className="text-sm font-medium text-cyan-electric hover:text-lime-signal transition-colors"
            >
              View all alerts
            </Link>
          </div>

          {!loading && data && data.attention_required.length === 0 ? (
            <EmptyState
              Icon={ShieldCheck}
              title={
                isAdmin
                  ? 'No active alerts require attention'
                  : 'No active alerts assigned to your account'
              }
              description={
                isAdmin
                  ? 'Import a monitoring JSON alert or generate a simulated scenario from the Alert Centre to begin an investigation.'
                  : 'When an Administrator assigns an alert to you, it will appear here and in your Alert Centre immediately.'
              }
              action={
                <Link to="/app/alerts">
                  <Button variant="primary" size="sm">
                    {isAdmin ? 'Go to Alert Centre' : 'Open My Alert Queue'}
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {data?.attention_required.map((alert) => (
                <SurfaceCard
                  key={alert.id}
                  hoverable
                  className="p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[13px] text-cyan-electric">
                          {alert.alert_code}
                        </span>
                        <SeverityBadge severity={alert.severity} />
                        <StatusBadge status={alert.status} />
                        {alert.is_simulated && <SimulatedBadge />}
                      </div>
                      <h3 className="font-display text-[19px] font-semibold text-ink-primary leading-snug">
                        {alert.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed text-ink-secondary">
                    {alert.summary}
                  </p>

                  <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[13px] text-ink-muted">
                      <span>
                        Asset:{' '}
                        <strong className="font-medium text-ink-primary">
                          {alert.asset ? `${alert.asset.name} (${alert.asset.asset_code})` : 'Unlinked'}
                        </strong>
                      </span>
                      <span>Detected {formatRelativeTime(alert.detected_at)}</span>
                    </div>

                    <Link to={`/app/alerts/${alert.id}`}>
                      <Button variant="secondary" size="sm">
                        <span>View Investigation</span>
                        <ArrowRight size={14} aria-hidden="true" />
                      </Button>
                    </Link>
                  </div>
                </SurfaceCard>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activity Timeline */}
        <section className="xl:col-span-5 space-y-4" aria-labelledby="activity-heading">
          <div>
            <h2
              id="activity-heading"
              className="font-display text-[22px] font-bold text-ink-primary"
            >
              Recent Activity
            </h2>
            <p className="text-sm text-ink-secondary">
              Chronological record of imports, updates, and analyst actions.
            </p>
          </div>

          <SurfaceCard className="p-5 sm:p-6">
            {!loading && data && data.recent_activity.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Activity size={20} className="mx-auto text-ink-muted" />
                <p className="text-sm text-ink-secondary">No activity recorded yet.</p>
              </div>
            ) : (
              <ol className="relative border-l border-white/[0.10] ml-2 space-y-5">
                {data?.recent_activity.map((event) => (
                  <li key={event.id} className="pl-5 relative">
                    <span
                      className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-cyan-electric ring-4 ring-navy-900"
                      aria-hidden="true"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {event.alert_code ? (
                        <Link
                          to={`/app/alerts/${event.alert_id}`}
                          className="font-mono text-[12px] text-cyan-electric hover:text-lime-signal transition-colors"
                        >
                          {event.alert_code}
                        </Link>
                      ) : (
                        <span className="font-mono text-[12px] text-ink-muted">SYSTEM</span>
                      )}
                      <span className="font-mono text-[12px] text-ink-muted">
                        {formatRelativeTime(event.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-ink-primary">
                      {event.title}
                    </p>
                    {event.details && (
                      <p className="mt-0.5 text-xs text-ink-secondary line-clamp-2">
                        {event.details}
                      </p>
                    )}
                    <p className="mt-1 font-mono text-[11px] text-ink-muted">
                      Actor: {event.actor_name}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </SurfaceCard>
        </section>
      </div>

      {/* Admin-Only Analyst Workload Snapshot */}
      {isAdmin && data?.analyst_workload && (
        <SurfaceCard className="overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users size={17} className="text-lime-signal" aria-hidden="true" />
              <div>
                <h2 className="font-display text-lg font-bold text-ink-primary">
                  Analyst Workload &amp; Outstanding Assignments
                </h2>
                <p className="text-xs text-ink-secondary">
                  Live database counts per active Analyst · {data.metrics.unassigned_alerts} open alert
                  {data.metrics.unassigned_alerts === 1 ? '' : 's'} currently unassigned
                </p>
              </div>
            </div>
            <Link
              to="/app/oversight"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-electric hover:text-lime-signal transition-colors"
            >
              <span>Open Full Oversight</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-navy-950/45 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                  <th className="py-3 px-6">Analyst</th>
                  <th className="py-3 px-4 text-center">Active</th>
                  <th className="py-3 px-4 text-center">Unack</th>
                  <th className="py-3 px-4 text-center">Investigating</th>
                  <th className="py-3 px-4 text-center">Pending Review</th>
                  <th className="py-3 px-4 text-center">Escalated</th>
                  <th className="py-3 px-4 text-center">Notes</th>
                  <th className="py-3 px-4 text-center">AI Runs</th>
                  <th className="py-3 px-6 text-right">Approved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {data.analyst_workload.map((row) => (
                  <tr
                    key={row.analyst_id}
                    onClick={() => navigate(`/app/alerts?assigned_to_id=${row.analyst_id}`)}
                    className="hover:bg-cyan-electric/[0.04] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-6">
                      <p className="text-sm font-medium text-ink-primary">{row.full_name}</p>
                      <p className="font-mono text-[11px] text-ink-muted">{row.department}</p>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-sm font-bold text-ink-primary">
                      {row.active_assigned}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-sm">
                      <span className={row.unacknowledged > 0 ? 'text-amber-300 font-semibold' : 'text-ink-muted'}>
                        {row.unacknowledged}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-sm text-cyan-electric">
                      {row.investigating}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-sm text-ink-secondary">
                      {row.pending_review}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-sm">
                      <span className={row.escalated > 0 ? 'text-severity-critical font-semibold' : 'text-ink-muted'}>
                        {row.escalated}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-sm text-ink-secondary">
                      {row.notes_count}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-sm text-ink-secondary">
                      {row.ai_runs_triggered}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-sm font-semibold text-lime-signal">
                      {row.approved_reviews}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SurfaceCard>
      )}
    </div>
  );
}
