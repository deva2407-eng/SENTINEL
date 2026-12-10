import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  Lock,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { apiRequest, ApiError } from '../../services/api';

interface ReportSummaryResponse {
  scope?: 'ORGANIZATION' | 'ASSIGNED_ONLY';
  generated_at: string;
  filters: {
    date_from: string | null;
    date_to: string | null;
    include_simulated: boolean;
    compare: boolean;
  };
  totals: {
    total_alerts: number;
    critical_alerts: number;
    high_alerts: number;
    simulated_alerts: number;
    imported_alerts: number;
  };
  volume_over_time: {
    date: string;
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
  }[];
  severity_distribution: { severity: string; count: number }[];
  category_distribution: { category: string; count: number }[];
  ai_enrichment: {
    total_runs: number;
    completed: number;
    failed: number;
    success_rate: number | null;
    failure_rate: number | null;
    verified_evidence_rate: number | null;
    avg_latency_ms: number | null;
  };
  acknowledgement: {
    acknowledged_count: number;
    total_alerts: number;
    avg_ack_minutes: number | null;
    median_ack_minutes: number | null;
  };
  review_outcomes: {
    total_decisions: number;
    pending_review_alerts: number;
    breakdown: { decision: string; count: number }[];
    approved: number;
    escalated: number;
    reanalysis_requested: number;
    acknowledged: number;
  };
  comparison: {
    previous_from: string;
    previous_to: string;
    previous_totals: { total_alerts: number; critical_alerts: number };
    previous_ai_completed: number;
    previous_reviews_approved: number;
    deltas: {
      total_alerts: number;
      critical_alerts: number;
      ai_completed: number;
      reviews_approved: number;
    };
  } | null;
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#F04444',
  HIGH: '#F59E0B',
  MEDIUM: '#EAB308',
  LOW: '#5BB8C9',
};

const DECISION_COLORS: Record<string, string> = {
  APPROVED: '#B7F45A',
  ESCALATED: '#F04444',
  REANALYSIS_REQUESTED: '#F59E0B',
  ACKNOWLEDGED: '#13D9E8',
  NOTE_ADDED: '#6E8590',
};

type PresetKey = '7d' | '30d' | '90d' | 'all' | 'custom';

function formatDateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function DeltaPill({ delta }: { delta: number | undefined }) {
  if (delta === undefined) return null;
  if (delta === 0) {
    return (
      <span className="font-mono text-[11px] text-ink-muted">No change vs prior period</span>
    );
  }
  const positive = delta > 0;
  return (
    <span
      className={`inline-flex items-center gap-1 font-mono text-[11px] ${
        positive ? 'text-cyan-electric' : 'text-lime-signal'
      }`}
    >
      {positive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      <span>
        {positive ? `+${delta}` : delta} vs prior period
      </span>
    </span>
  );
}

export function ReportsPage() {
  const navigate = useNavigate();

  const [preset, setPreset] = useState<PresetKey>('30d');
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return formatDateInput(d);
  });
  const [dateTo, setDateTo] = useState(() => formatDateInput(new Date()));
  const [includeSimulated, setIncludeSimulated] = useState(true);
  const [compare, setCompare] = useState(true);

  const [data, setData] = useState<ReportSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState('');

  function applyPreset(next: PresetKey) {
    setPreset(next);
    if (next === 'all') {
      setDateFrom('');
      setDateTo('');
      return;
    }
    if (next === 'custom') return;
    const days = next === '7d' ? 7 : next === '30d' ? 30 : 90;
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setDateFrom(formatDateInput(start));
    setDateTo(formatDateInput(end));
  }

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (dateFrom) params.set('date_from', new Date(`${dateFrom}T00:00:00Z`).toISOString());
    if (dateTo) params.set('date_to', new Date(`${dateTo}T23:59:59Z`).toISOString());
    params.set('include_simulated', String(includeSimulated));
    params.set('compare', String(compare));
    return params.toString();
  }, [dateFrom, dateTo, includeSimulated, compare]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    setForbidden(false);
    try {
      const qs = buildQueryString();
      const res = await apiRequest<ReportSummaryResponse>(`/api/reports/summary?${qs}`);
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load report analytics.');
      }
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  function handleExport(format: 'json' | 'csv') {
    const qs = buildQueryString();
    window.open(`/api/reports/export?format=${format}&${qs}`, '_blank', 'noopener');
  }

  if (forbidden) {
    return (
      <div className="space-y-6 animate-sentinel-fade-up">
        <div>
          <SectionKicker label="LIVE OPERATIONAL ANALYTICS" accent="cyan" className="mb-2" />
          <h1 className="font-display text-[32px] font-bold text-ink-primary">
            Reports &amp; Intelligence
          </h1>
        </div>
        <EmptyState
          Icon={Lock}
          title="Reports Restricted by Workspace Policy"
          description={error || 'Your administrator has restricted Reports & Intelligence access to Administrators only.'}
        />
      </div>
    );
  }

  const nonZeroSeverities =
    data?.severity_distribution.filter((item) => item.count > 0) ?? [];

  return (
    <div className="space-y-7 animate-sentinel-fade-up">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <SectionKicker
            label={
              data?.scope === 'ASSIGNED_ONLY'
                ? 'SCOPED ANALYST ANALYTICS'
                : 'VERIFIABLE DATABASE ANALYTICS'
            }
            accent="cyan"
            className="mb-2"
          />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            Reports &amp; Intelligence
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {data?.scope === 'ASSIGNED_ONLY'
              ? 'Live metrics calculated strictly from alerts assigned to your account. Click any chart element to drill down into your queue.'
              : 'Every metric and chart is calculated live from stored SQLite alert, Groq enrichment, and analyst review records. Click any chart element to drill down.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => void loadReport()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => handleExport('csv')}>
            <Download size={14} aria-hidden="true" />
            <span>Export CSV</span>
          </Button>
          <Button variant="primary" size="sm" onClick={() => handleExport('json')}>
            <Download size={14} aria-hidden="true" />
            <span>Export JSON</span>
          </Button>
        </div>
      </div>

      {/* Date Range & Comparison Controls */}
      <SurfaceCard className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['7d', 'Last 7 Days'],
              ['30d', 'Last 30 Days'],
              ['90d', 'Last 90 Days'],
              ['all', 'All Time'],
            ] as [PresetKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`px-3 py-1.5 rounded-btn font-mono text-xs transition-colors cursor-pointer ${
                preset === key
                  ? 'bg-lime-signal text-navy-950 font-semibold'
                  : 'border border-white/12 bg-navy-950/60 text-ink-secondary hover:text-ink-primary hover:border-cyan-electric/40'
              }`}
            >
              {label}
            </button>
          ))}

          <div className="flex items-center gap-2 ml-1">
            <input
              type="date"
              aria-label="Report start date"
              value={dateFrom}
              onChange={(e) => {
                setPreset('custom');
                setDateFrom(e.target.value);
              }}
              className="rounded-btn border border-white/12 bg-navy-950 px-2.5 py-1.5 font-mono text-xs text-ink-primary"
            />
            <span className="font-mono text-xs text-ink-muted">to</span>
            <input
              type="date"
              aria-label="Report end date"
              value={dateTo}
              onChange={(e) => {
                setPreset('custom');
                setDateTo(e.target.value);
              }}
              className="rounded-btn border border-white/12 bg-navy-950 px-2.5 py-1.5 font-mono text-xs text-ink-primary"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-ink-secondary">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSimulated}
              onChange={(e) => setIncludeSimulated(e.target.checked)}
              className="accent-cyan-electric"
            />
            <span>Include SIMULATED alerts</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!dateFrom || !dateTo}
              checked={compare && Boolean(dateFrom && dateTo)}
              onChange={(e) => setCompare(e.target.checked)}
              className="accent-lime-signal disabled:opacity-40"
            />
            <span>Compare prior period</span>
          </label>
        </div>
      </SurfaceCard>

      {error && (
        <div
          role="alert"
          className="rounded-card border border-severity-critical/40 bg-severity-critical/10 px-5 py-4 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {/* Executive KPI Row */}
      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 rounded-card border border-white/[0.08] bg-navy-850/60 animate-pulse"
            />
          ))}
        </div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <SurfaceCard accent="cyan" className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                  Total Alerts
                </span>
                <Activity size={17} className="text-cyan-electric" />
              </div>
              <p className="font-display text-[34px] font-bold leading-none text-ink-primary">
                {data.totals.total_alerts}
              </p>
              <p className="font-mono text-[11px] text-ink-secondary">
                {data.totals.imported_alerts} imported · {data.totals.simulated_alerts} simulated
              </p>
              <DeltaPill delta={data.comparison?.deltas.total_alerts} />
            </SurfaceCard>

            <SurfaceCard accent="lime" className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                  Groq Enrichment Rate
                </span>
                <Cpu size={17} className="text-lime-signal" />
              </div>
              <p className="font-display text-[34px] font-bold leading-none text-ink-primary">
                {data.ai_enrichment.success_rate !== null
                  ? `${Math.round(data.ai_enrichment.success_rate * 100)}%`
                  : '—'}
              </p>
              <p className="font-mono text-[11px] text-ink-secondary">
                {data.ai_enrichment.completed} completed / {data.ai_enrichment.failed} failed ({data.ai_enrichment.total_runs} runs)
              </p>
              <DeltaPill delta={data.comparison?.deltas.ai_completed} />
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                  Avg Acknowledgement
                </span>
                <Clock size={17} className="text-cyan-electric" />
              </div>
              <p className="font-display text-[34px] font-bold leading-none text-ink-primary">
                {data.acknowledgement.avg_ack_minutes !== null
                  ? `${data.acknowledgement.avg_ack_minutes}m`
                  : '—'}
              </p>
              <p className="font-mono text-[11px] text-ink-secondary">
                {data.acknowledgement.acknowledged_count} of {data.acknowledgement.total_alerts} alerts acknowledged
                {data.acknowledgement.median_ack_minutes !== null
                  ? ` · median ${data.acknowledgement.median_ack_minutes}m`
                  : ''}
              </p>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                  Reviewed &amp; Approved
                </span>
                <CheckCircle2 size={17} className="text-lime-signal" />
              </div>
              <p className="font-display text-[34px] font-bold leading-none text-ink-primary">
                {data.review_outcomes.approved}
              </p>
              <p className="font-mono text-[11px] text-ink-secondary">
                {data.review_outcomes.total_decisions} total review decisions · {data.review_outcomes.pending_review_alerts} pending
              </p>
              <DeltaPill delta={data.comparison?.deltas.reviews_approved} />
            </SurfaceCard>
          </div>

          {data.totals.total_alerts === 0 && data.ai_enrichment.total_runs === 0 ? (
            <EmptyState
              Icon={BarChart3}
              title="No Records Found in This Date Range"
              description="Expand your date range, enable SIMULATED alerts, or import monitoring alerts in the Alert Centre. SENTINEL never displays fabricated charts when real data is absent."
              action={
                <Button variant="secondary" size="sm" onClick={() => applyPreset('all')}>
                  Switch to All Time
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Alert Volume Over Time */}
              <SurfaceCard className="xl:col-span-8 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-ink-primary">
                      Alert Volume Over Time
                    </h2>
                    <p className="text-xs text-ink-secondary">
                      Daily total alerts (Electric Cyan) and Critical alerts (Red)
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-ink-muted">
                    {data.volume_over_time.length} active day{data.volume_over_time.length === 1 ? '' : 's'}
                  </span>
                </div>

                {data.volume_over_time.length === 0 ? (
                  <p className="py-12 text-center text-sm text-ink-muted">
                    No alert timestamps recorded in this range.
                  </p>
                ) : (
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={data.volume_over_time}
                        margin={{ top: 10, right: 16, left: -16, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="sentinelCyanArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#13D9E8" stopOpacity={0.32} />
                            <stop offset="95%" stopColor="#13D9E8" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="rgba(164,206,214,0.08)" strokeDasharray="3 3" />
                        <XAxis
                          dataKey="date"
                          stroke="#6E8590"
                          tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                        />
                        <YAxis
                          allowDecimals={false}
                          stroke="#6E8590"
                          tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#050C14',
                            border: '1px solid rgba(19, 217, 232, 0.3)',
                            borderRadius: '8px',
                            fontFamily: 'JetBrains Mono',
                            fontSize: '12px',
                            color: '#EEF5F7',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="total"
                          name="Total Alerts"
                          stroke="#13D9E8"
                          strokeWidth={2}
                          fill="url(#sentinelCyanArea)"
                        />
                        <Area
                          type="monotone"
                          dataKey="critical"
                          name="Critical Alerts"
                          stroke="#F04444"
                          strokeWidth={2}
                          fill="transparent"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </SurfaceCard>

              {/* Severity Distribution (Drillable) */}
              <SurfaceCard className="xl:col-span-4 p-6 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-ink-primary">
                    Severity Distribution
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Click any severity to drill into matching alerts
                  </p>
                </div>

                {nonZeroSeverities.length === 0 ? (
                  <p className="py-12 text-center text-sm text-ink-muted">No alerts recorded.</p>
                ) : (
                  <>
                    <div className="h-[190px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={nonZeroSeverities}
                            dataKey="count"
                            nameKey="severity"
                            cx="50%"
                            cy="50%"
                            innerRadius={52}
                            outerRadius={78}
                            paddingAngle={3}
                            onClick={(entry: { payload?: { severity?: string } }) => {
                              const sev = entry?.payload?.severity;
                              if (sev) {
                                navigate(`/app/alerts?severity=${sev}`);
                              }
                            }}
                            style={{ cursor: 'pointer' }}
                          >
                            {nonZeroSeverities.map((entry) => (
                              <Cell
                                key={entry.severity}
                                fill={SEVERITY_COLORS[entry.severity] ?? '#13D9E8'}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#050C14',
                              border: '1px solid rgba(19, 217, 232, 0.3)',
                              borderRadius: '8px',
                              fontFamily: 'JetBrains Mono',
                              fontSize: '12px',
                              color: '#EEF5F7',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {data.severity_distribution.map((item) => (
                        <button
                          key={item.severity}
                          type="button"
                          onClick={() => navigate(`/app/alerts?severity=${item.severity}`)}
                          className="flex items-center justify-between rounded-btn border border-white/[0.08] bg-navy-950/70 px-3 py-2 text-xs hover:border-cyan-electric/45 transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2 font-mono text-ink-secondary">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: SEVERITY_COLORS[item.severity] }}
                            />
                            {item.severity}
                          </span>
                          <span className="font-mono font-bold text-ink-primary">{item.count}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </SurfaceCard>

              {/* Category Distribution (Drillable) */}
              <SurfaceCard className="xl:col-span-6 p-6 space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-ink-primary">
                    Alert Category Distribution
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Click any category bar to inspect underlying alerts
                  </p>
                </div>

                {data.category_distribution.length === 0 ? (
                  <p className="py-10 text-center text-sm text-ink-muted">No categories recorded.</p>
                ) : (
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.category_distribution}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 12, bottom: 4 }}
                      >
                        <CartesianGrid stroke="rgba(164,206,214,0.08)" horizontal={false} />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          stroke="#6E8590"
                          tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                        />
                        <YAxis
                          type="category"
                          dataKey="category"
                          width={145}
                          stroke="#9FB3BC"
                          tick={{ fontSize: 11, fontFamily: 'Inter' }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#050C14',
                            border: '1px solid rgba(19, 217, 232, 0.3)',
                            borderRadius: '8px',
                            fontFamily: 'JetBrains Mono',
                            fontSize: '12px',
                            color: '#EEF5F7',
                          }}
                        />
                        <Bar
                          dataKey="count"
                          name="Alerts"
                          fill="#13D9E8"
                          radius={[0, 4, 4, 0]}
                          style={{ cursor: 'pointer' }}
                          onClick={(entry: { payload?: { category?: string } }) => {
                            const cat = entry?.payload?.category;
                            if (cat) {
                              navigate(`/app/alerts?category=${encodeURIComponent(cat)}`);
                            }
                          }}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </SurfaceCard>

              {/* Analyst Review Outcomes & Groq Performance */}
              <SurfaceCard className="xl:col-span-6 p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-ink-primary">
                      Analyst Review Outcomes &amp; AI Reliability
                    </h2>
                    <p className="text-xs text-ink-secondary">
                      Human oversight decisions recorded across the review queue
                    </p>
                  </div>
                  {data.ai_enrichment.avg_latency_ms !== null && (
                    <span className="font-mono text-[11px] px-2.5 py-1 rounded border border-cyan-electric/30 bg-cyan-electric/10 text-cyan-electric">
                      Avg Groq Latency: {data.ai_enrichment.avg_latency_ms} ms
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3 font-mono text-xs">
                  <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3">
                    <span className="text-ink-muted block text-[11px]">Evidence Verified</span>
                    <span className="text-lime-signal font-bold text-lg">
                      {data.ai_enrichment.verified_evidence_rate !== null
                        ? `${Math.round(data.ai_enrichment.verified_evidence_rate * 100)}%`
                        : '—'}
                    </span>
                  </div>
                  <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3">
                    <span className="text-ink-muted block text-[11px]">Completed Runs</span>
                    <span className="text-cyan-electric font-bold text-lg">
                      {data.ai_enrichment.completed}
                    </span>
                  </div>
                  <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3">
                    <span className="text-ink-muted block text-[11px]">Failed Runs</span>
                    <span className="text-severity-critical font-bold text-lg">
                      {data.ai_enrichment.failed}
                    </span>
                  </div>
                </div>

                {data.review_outcomes.total_decisions === 0 ? (
                  <p className="py-8 text-center text-sm text-ink-muted">
                    No analyst review decisions recorded in this period yet.
                  </p>
                ) : (
                  <div className="h-[175px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.review_outcomes.breakdown}
                        margin={{ top: 4, right: 12, left: -16, bottom: 4 }}
                      >
                        <CartesianGrid stroke="rgba(164,206,214,0.08)" vertical={false} />
                        <XAxis
                          dataKey="decision"
                          stroke="#6E8590"
                          tick={{ fontSize: 10, fontFamily: 'JetBrains Mono' }}
                        />
                        <YAxis
                          allowDecimals={false}
                          stroke="#6E8590"
                          tick={{ fontSize: 11, fontFamily: 'JetBrains Mono' }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#050C14',
                            border: '1px solid rgba(19, 217, 232, 0.3)',
                            borderRadius: '8px',
                            fontFamily: 'JetBrains Mono',
                            fontSize: '12px',
                            color: '#EEF5F7',
                          }}
                        />
                        <Bar
                          dataKey="count"
                          name="Decisions"
                          radius={[4, 4, 0, 0]}
                          style={{ cursor: 'pointer' }}
                          onClick={() => navigate('/app/reviews')}
                        >
                          {data.review_outcomes.breakdown.map((entry) => (
                            <Cell
                              key={entry.decision}
                              fill={DECISION_COLORS[entry.decision] ?? '#13D9E8'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </SurfaceCard>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
