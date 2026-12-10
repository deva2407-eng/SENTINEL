import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileUp,
  FlaskConical,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SimulatedBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError, formatRelativeTime } from '../../services/api';
import type {
  AlertSummary,
  AssetSummary,
  UserSummary,
} from '../../types/sentinel';
import { EditAlertModal } from './components/EditAlertModal';
import { JsonImportModal } from './components/JsonImportModal';
import { SyntheticGeneratorModal } from './components/SyntheticGeneratorModal';

interface AlertListResponse {
  items: AlertSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  available_categories: string[];
}

export function AlertCentrePage() {
  const { isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { refreshNotifications, pushToast } = useNotifications();

  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const [severity, setSeverity] = useState(searchParams.get('severity') ?? '');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') ?? '');
  const [category, setCategory] = useState(searchParams.get('category') ?? '');
  const [assetId, setAssetId] = useState(searchParams.get('asset_id') ?? '');
  const [assignedToId, setAssignedToId] = useState(searchParams.get('assigned_to_id') ?? '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') ?? '');
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') ?? '');
  const [sortBy, setSortBy] = useState('detected_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AlertListResponse | null>(null);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [analysts, setAnalysts] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [syntheticOpen, setSyntheticOpen] = useState(false);

  // Admin management modals (Assign/Reassign + Assignment Note, Edit Metadata)
  const [assignTarget, setAssignTarget] = useState<AlertSummary | null>(null);
  const [assignSelectedId, setAssignSelectedId] = useState<string>('');
  const [assignNote, setAssignNote] = useState('');
  const [assignSaving, setAssignSaving] = useState(false);

  const [editTarget, setEditTarget] = useState<AlertSummary | null>(null);

  useEffect(() => {
    apiRequest<{ items: AssetSummary[] }>('/api/assets')
      .then((assetsRes) => setAssets(assetsRes.items))
      .catch(() => {});
    if (isAdmin) {
      apiRequest<{ users: UserSummary[] }>('/api/auth/users?role=ANALYST')
        .then((usersRes) => setAnalysts(usersRes.users))
        .catch(() => {});
    }
  }, [isAdmin]);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (severity) params.set('severity', severity);
      if (statusFilter) params.set('status', statusFilter);
      if (category) params.set('category', category);
      if (assetId) params.set('asset_id', assetId);
      if (assignedToId) params.set('assigned_to_id', assignedToId);
      if (dateFrom) params.set('date_from', new Date(dateFrom).toISOString());
      if (dateTo) params.set('date_to', new Date(`${dateTo}T23:59:59`).toISOString());
      params.set('sort_by', sortBy);
      params.set('sort_dir', sortDir);
      params.set('page', String(page));
      params.set('page_size', '10');

      const res = await apiRequest<AlertListResponse>(`/api/alerts?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [
    search,
    severity,
    statusFilter,
    category,
    assetId,
    assignedToId,
    dateFrom,
    dateTo,
    sortBy,
    sortDir,
    page,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAlerts();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadAlerts]);

  const hasActiveFilters = Boolean(
    search || severity || statusFilter || category || assetId || assignedToId || dateFrom || dateTo
  );

  function clearAllFilters() {
    setSearch('');
    setSeverity('');
    setStatusFilter('');
    setCategory('');
    setAssetId('');
    setAssignedToId('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setSearchParams({});
  }

  async function handleConfirmAssign() {
    if (!assignTarget) return;
    setAssignSaving(true);
    try {
      const res = await apiRequest<{ alert: { alert_code: string; assigned_to: { full_name: string } | null } }>(
        `/api/alerts/${assignTarget.id}/assign`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            assigned_to_id: assignSelectedId ? Number(assignSelectedId) : null,
            assignment_note: assignNote.trim() || null,
          }),
        }
      );
      pushToast({
        tone: 'success',
        title: res.alert.assigned_to
          ? `${res.alert.alert_code} assigned to ${res.alert.assigned_to.full_name}`
          : `${res.alert.alert_code} moved to unassigned queue`,
        description: 'Assignment logged and relevant users notified.',
      });
      setAssignTarget(null);
      setAssignNote('');
      await Promise.all([loadAlerts(), refreshNotifications()]);
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Assignment update failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setAssignSaving(false);
    }
  }

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <SectionKicker
            label={isAdmin ? 'CENTRAL TRIAGE & INTAKE QUEUE' : 'ASSIGNED INVESTIGATION QUEUE'}
            accent="cyan"
            className="mb-2"
          />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            Alert Centre
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            {isAdmin
              ? 'Search, filter, assign alerts to analysts, import authorised JSON files, or generate clearly labelled simulated scenarios.'
              : 'Search, filter, and investigate security alerts assigned to your analyst account.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="md" onClick={() => setImportOpen(true)}>
              <FileUp size={16} aria-hidden="true" />
              <span>Import JSON</span>
            </Button>
            <Button variant="primary" size="md" onClick={() => setSyntheticOpen(true)}>
              <FlaskConical size={16} aria-hidden="true" />
              <span>Generate Synthetic Alert</span>
            </Button>
          </div>
        )}
      </div>

      {/* Search & Filter Panel */}
      <SurfaceCard className="p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search alerts"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by alert ID, title, asset, IP, or host..."
              className="w-full rounded-btn border border-white/15 bg-navy-950 pl-10 pr-4 py-2.5 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-cyan-electric/65 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by severity"
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-sm text-ink-primary focus:border-cyan-electric/65 focus:outline-none"
            >
              <option value="">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-sm text-ink-primary focus:border-cyan-electric/65 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">All Active (Open)</option>
              <option value="NEW">New</option>
              <option value="ENRICHED">Enriched</option>
              <option value="INVESTIGATING">Investigating</option>
              <option value="PENDING_REVIEW">Pending Review</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Sort alerts"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [col, dir] = e.target.value.split(':');
                setSortBy(col);
                setSortDir(dir as 'asc' | 'desc');
                setPage(1);
              }}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-sm text-ink-primary focus:border-cyan-electric/65 focus:outline-none"
            >
              <option value="detected_at:desc">Sort: Newest Detected</option>
              <option value="detected_at:asc">Sort: Oldest Detected</option>
              <option value="severity:desc">Sort: Highest Severity</option>
              <option value="status:asc">Sort: Status (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Secondary Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="rounded-btn border border-white/12 bg-navy-950 px-3 py-2 text-xs text-ink-secondary focus:border-cyan-electric/65 focus:outline-none"
          >
            <option value="">All Categories</option>
            {data?.available_categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by asset"
            value={assetId}
            onChange={(e) => {
              setAssetId(e.target.value);
              setPage(1);
            }}
            className="rounded-btn border border-white/12 bg-navy-950 px-3 py-2 text-xs text-ink-secondary focus:border-cyan-electric/65 focus:outline-none"
          >
            <option value="">All Authorized Assets</option>
            {assets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.asset_code} · {asset.name}
              </option>
            ))}
          </select>

          {isAdmin && (
            <select
              aria-label="Filter by assigned analyst"
              value={assignedToId}
              onChange={(e) => {
                setAssignedToId(e.target.value);
                setPage(1);
              }}
              className="rounded-btn border border-white/12 bg-navy-950 px-3 py-2 text-xs text-ink-secondary focus:border-cyan-electric/65 focus:outline-none"
            >
              <option value="">All Assignees</option>
              <option value="0">Unassigned Only</option>
              {analysts.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name}
                </option>
              ))}
            </select>
          )}

          <input
            type="date"
            aria-label="Detected from date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="rounded-btn border border-white/12 bg-navy-950 px-3 py-2 font-mono text-xs text-ink-secondary focus:border-cyan-electric/65 focus:outline-none"
          />

          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="Detected to date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="flex-1 min-w-0 rounded-btn border border-white/12 bg-navy-950 px-3 py-2 font-mono text-xs text-ink-secondary focus:border-cyan-electric/65 focus:outline-none"
            />
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                title="Clear all filters"
                className="inline-flex items-center gap-1 rounded-btn border border-white/15 px-2.5 py-2 text-xs text-ink-secondary hover:text-lime-signal hover:border-lime-signal/40 transition-colors cursor-pointer"
              >
                <X size={13} />
                <span>Reset</span>
              </button>
            )}
          </div>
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

      {/* Results Table */}
      <SurfaceCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.08] bg-navy-950/55 flex items-center justify-between text-xs font-mono text-ink-muted">
          <span>
            {loading ? 'Loading alerts...' : `${data?.total ?? 0} matching alert${data?.total === 1 ? '' : 's'}`}
          </span>
          <span>Click any alert to open its Investigation workspace</span>
        </div>

        {!loading && data && data.items.length === 0 ? (
          <div className="p-8">
            <EmptyState
              Icon={AlertTriangle}
              title={
                hasActiveFilters
                  ? 'No alerts match your current filters'
                  : isAdmin
                    ? 'No alerts in workspace yet'
                    : 'No alerts currently assigned to you'
              }
              description={
                hasActiveFilters
                  ? 'Adjust or reset your search terms and filters to inspect stored alerts.'
                  : isAdmin
                    ? 'Import a monitoring JSON export or generate a simulated scenario to begin investigating.'
                    : 'When an Administrator assigns an alert to your account, it will appear here for investigation and AI enrichment.'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" size="sm" onClick={clearAllFilters}>
                    Clear Filters
                  </Button>
                ) : isAdmin ? (
                  <Button variant="primary" size="sm" onClick={() => setSyntheticOpen(true)}>
                    Generate Synthetic Alert
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-navy-950/40 font-mono text-[12px] uppercase tracking-[0.12em] text-ink-muted">
                  <th className="py-3.5 px-5 font-medium">Alert</th>
                  <th className="py-3.5 px-4 font-medium">Severity</th>
                  <th className="py-3.5 px-4 font-medium">Affected Asset</th>
                  <th className="py-3.5 px-4 font-medium">Detected</th>
                  <th className="py-3.5 px-4 font-medium">Status</th>
                  <th className="py-3.5 px-4 font-medium">Analyst</th>
                  <th className="py-3.5 px-5 font-medium text-right">
                    {isAdmin ? 'Manage & Inspect' : 'Action'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {data?.items.map((alert) => (
                  <tr
                    key={alert.id}
                    onClick={() => navigate(`/app/alerts/${alert.id}`)}
                    className="hover:bg-cyan-electric/[0.04] transition-colors cursor-pointer group"
                  >
                    <td className="py-4 px-5 max-w-[360px]">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="font-mono text-[12px] text-cyan-electric">
                          {alert.alert_code}
                        </span>
                        {alert.is_simulated && <SimulatedBadge />}
                        {alert.metadata_edited && (
                          <span
                            title="Administrative metadata was edited; original source payload remains preserved"
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-cyan-electric/10 border border-cyan-electric/30 font-mono text-[10px] uppercase text-cyan-electric"
                          >
                            Edited
                          </span>
                        )}
                        {alert.prompt_injection_flagged && (
                          <span
                            title="Untrusted text flagged as potential prompt-injection attempt"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 font-mono text-[10px] uppercase text-amber-300"
                          >
                            <ShieldAlert size={11} />
                            Untrusted Text
                          </span>
                        )}
                      </div>
                      <p className="font-medium text-sm text-ink-primary group-hover:text-cyan-glow transition-colors line-clamp-1">
                        {alert.title}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">{alert.category}</p>
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      <SeverityBadge severity={alert.severity} />
                    </td>

                    <td className="py-4 px-4">
                      {alert.asset ? (
                        <div>
                          <p className="text-sm text-ink-primary">{alert.asset.name}</p>
                          <p className="font-mono text-[12px] text-ink-muted">
                            {alert.asset.asset_code} · {alert.asset.category}
                          </p>
                        </div>
                      ) : (
                        <span className="text-xs text-ink-muted">Unlinked asset</span>
                      )}
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap font-mono text-[13px] text-ink-secondary">
                      {formatRelativeTime(alert.detected_at)}
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      <StatusBadge status={alert.status} />
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap text-sm text-ink-secondary">
                      {alert.assigned_to ? (
                        alert.assigned_to.full_name
                      ) : (
                        <span className="font-mono text-xs text-amber-300">Unassigned</span>
                      )}
                    </td>

                    <td
                      className="py-4 px-5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              title={alert.assigned_to ? 'Reassign Analyst' : 'Assign Analyst'}
                              aria-label={`Assign ${alert.alert_code}`}
                              onClick={() => {
                                setAssignTarget(alert);
                                setAssignSelectedId(alert.assigned_to ? String(alert.assigned_to.id) : '');
                                setAssignNote(alert.assignment_note ?? '');
                              }}
                              className="inline-flex items-center gap-1 rounded-btn border border-white/12 bg-navy-950/75 px-2.5 py-1.5 font-mono text-[11px] text-ink-secondary hover:text-lime-signal hover:border-lime-signal/40 transition-colors cursor-pointer"
                            >
                              <UserCheck size={13} aria-hidden="true" />
                              <span>{alert.assigned_to ? 'Reassign' : 'Assign'}</span>
                            </button>
                            <button
                              type="button"
                              title="Edit Alert Metadata"
                              aria-label={`Edit ${alert.alert_code}`}
                              onClick={() => setEditTarget(alert)}
                              className="inline-flex items-center justify-center rounded-btn border border-white/12 bg-navy-950/75 p-1.5 text-ink-secondary hover:text-cyan-electric hover:border-cyan-electric/45 transition-colors cursor-pointer"
                            >
                              <Edit3 size={13} aria-hidden="true" />
                            </button>
                          </>
                        )}
                        <Link
                          to={`/app/alerts/${alert.id}`}
                          className="inline-flex items-center gap-1.5 pl-1.5 text-sm font-medium text-cyan-electric hover:text-lime-signal transition-colors"
                        >
                          <span>{isAdmin ? 'Inspect' : 'Investigate'}</span>
                          <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data && data.total_pages > 1 && (
          <div className="px-5 py-3.5 border-t border-white/[0.08] bg-navy-950/45 flex items-center justify-between">
            <span className="font-mono text-[12px] text-ink-muted">
              Page {data.page} of {data.total_pages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={15} />
                <span>Previous</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
              >
                <span>Next</span>
                <ChevronRight size={15} />
              </Button>
            </div>
          </div>
        )}
      </SurfaceCard>

      {/* Admin-Only Intake Modals */}
      {isAdmin && (
        <>
          <JsonImportModal
            open={importOpen}
            onClose={() => setImportOpen(false)}
            onImported={(count, firstId) => {
              setImportOpen(false);
              pushToast({
                tone: 'success',
                title: `Imported ${count} alert${count === 1 ? '' : 's'}`,
                description: 'Original source payloads preserved and matched with authorized assets.',
              });
              void refreshNotifications();
              void loadAlerts();
              if (count === 1 && firstId) {
                navigate(`/app/alerts/${firstId}`);
              }
            }}
          />

          <SyntheticGeneratorModal
            open={syntheticOpen}
            assets={assets}
            analysts={analysts}
            onClose={() => setSyntheticOpen(false)}
            onGenerated={(alert) => {
              setSyntheticOpen(false);
              pushToast({
                tone: 'success',
                title: `Generated SIMULATED alert ${alert.alert_code}`,
                description: alert.assigned_to
                  ? `Assigned to ${alert.assigned_to.full_name} (notified) · Asset: ${alert.asset?.name ?? 'selected asset'}.`
                  : `Left unassigned in Admin triage queue · Asset: ${alert.asset?.name ?? 'selected asset'}.`,
              });
              void refreshNotifications();
              navigate(`/app/alerts/${alert.id}`);
            }}
          />

          {/* Admin Assign / Reassign Modal */}
          <Modal
            open={assignTarget !== null}
            onClose={() => setAssignTarget(null)}
            title={
              assignTarget
                ? `${assignTarget.assigned_to ? 'Reassign' : 'Assign'} Alert · ${assignTarget.alert_code}`
                : 'Assign Alert'
            }
            subtitle="Only active Analyst accounts can receive alert assignments. Previous and new assignees are notified automatically."
            maxWidthClass="max-w-lg"
          >
            <div className="space-y-4">
              {assignTarget && (
                <div className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3.5 space-y-1">
                  <p className="text-sm font-medium text-ink-primary">{assignTarget.title}</p>
                  <p className="font-mono text-xs text-ink-muted">
                    Current assignee:{' '}
                    <span className="text-cyan-electric">
                      {assignTarget.assigned_to ? assignTarget.assigned_to.full_name : 'Unassigned'}
                    </span>
                  </p>
                </div>
              )}
              <div>
                <label
                  htmlFor="modal-assign-analyst"
                  className="block text-sm font-medium text-ink-primary mb-1.5"
                >
                  Target Active Analyst
                </label>
                <select
                  id="modal-assign-analyst"
                  value={assignSelectedId}
                  onChange={(e) => setAssignSelectedId(e.target.value)}
                  className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
                >
                  <option value="">Unassigned (Move back to Admin triage)</option>
                  {analysts
                    .filter((u) => u.is_active && u.role === 'ANALYST')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} (@{u.username}) · {u.department}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="modal-assign-note"
                  className="block text-sm font-medium text-ink-primary mb-1.5"
                >
                  Assignment Note (Optional)
                </label>
                <textarea
                  id="modal-assign-note"
                  rows={3}
                  maxLength={1000}
                  value={assignNote}
                  onChange={(e) => setAssignNote(e.target.value)}
                  placeholder="Optional instructions or triage context for the assigned Analyst..."
                  className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-lime-signal/70 focus:outline-none"
                />
              </div>
              <div className="pt-2 border-t border-white/[0.08] flex justify-end gap-3">
                <Button variant="ghost" size="sm" onClick={() => setAssignTarget(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={assignSaving}
                  onClick={() => void handleConfirmAssign()}
                >
                  <UserCheck size={14} aria-hidden="true" />
                  <span>{assignSaving ? 'Updating...' : 'Save Assignment'}</span>
                </Button>
              </div>
            </div>
          </Modal>

          {/* Admin Edit Alert Metadata Modal */}
          <EditAlertModal
            open={editTarget !== null}
            alert={
              editTarget
                ? {
                    id: editTarget.id,
                    alert_code: editTarget.alert_code,
                    title: editTarget.title,
                    summary: editTarget.summary,
                    severity: editTarget.severity,
                    category: editTarget.category,
                    responsible_team: editTarget.responsible_team,
                    asset_id: editTarget.asset?.id ?? null,
                  }
                : null
            }
            assets={assets}
            onClose={() => setEditTarget(null)}
            onUpdated={(updated) => {
              setEditTarget(null);
              pushToast({
                tone: 'success',
                title: `Updated metadata for ${updated.alert_code}`,
                description: 'Original monitoring source payload preserved; audit trail and notifications recorded.',
              });
              void Promise.all([loadAlerts(), refreshNotifications()]);
            }}
          />
        </>
      )}
    </div>
  );
}
