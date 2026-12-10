import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Database,
  Globe,
  Laptop,
  Lock,
  Network,
  Plus,
  Search,
  Server,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError } from '../../services/api';
import type { AssetCategory, AssetSummary, SeverityLevel } from '../../types/sentinel';

const CATEGORY_ICON: Record<AssetCategory, typeof Server> = {
  WEBSITE: Globe,
  SERVER: Server,
  DATABASE: Database,
  ENDPOINT: Laptop,
  NETWORK: Network,
};

export function AssetIntelligencePage() {
  const { isAdmin } = useAuth();
  const { pushToast } = useNotifications();
  const navigate = useNavigate();

  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [criticality, setCriticality] = useState('');
  const [department, setDepartment] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    name: '',
    category: 'SERVER' as AssetCategory,
    hostname: '',
    ip_address: '',
    operating_system: '',
    business_owner: '',
    department: '',
    criticality: 'HIGH' as SeverityLevel,
    approved_connections: '',
    notes: '',
  });

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (category) params.set('category', category);
      if (criticality) params.set('criticality', criticality);
      if (department) params.set('department', department);
      const res = await apiRequest<{
        items: AssetSummary[];
        departments: string[];
      }>(`/api/assets?${params.toString()}`);
      setAssets(res.items);
      setDepartments(res.departments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load authorized assets.');
    } finally {
      setLoading(false);
    }
  }, [search, category, criticality, department]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAssets();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadAssets]);

  async function handleCreateAsset(event: FormEvent) {
    event.preventDefault();
    setFormError('');
    if (!form.name.trim() || !form.business_owner.trim() || !form.department.trim()) {
      setFormError('Asset name, business owner, and department are required.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ asset: AssetSummary }>('/api/assets', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          category: form.category,
          hostname: form.hostname.trim() || null,
          ip_address: form.ip_address.trim() || null,
          operating_system: form.operating_system.trim() || null,
          business_owner: form.business_owner.trim(),
          department: form.department.trim(),
          criticality: form.criticality,
          approved_connections: form.approved_connections
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
          notes: form.notes.trim() || null,
        }),
      });
      setCreateOpen(false);
      setForm({
        name: '',
        category: 'SERVER',
        hostname: '',
        ip_address: '',
        operating_system: '',
        business_owner: '',
        department: '',
        criticality: 'HIGH',
        approved_connections: '',
        notes: '',
      });
      pushToast({
        tone: 'success',
        title: `Authorized asset ${res.asset.asset_code} created`,
        description: res.asset.name,
      });
      void loadAssets();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create asset.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <SectionKicker label="AUTHORIZED CONTEXT REGISTRY" accent="lime" className="mb-2" />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            Asset Intelligence
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Authorized organizational assets used to enrich alerts with verified ownership, criticality, and approved connections.
          </p>
        </div>

        {isAdmin ? (
          <Button variant="primary" size="md" onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            <span>Register Authorized Asset</span>
          </Button>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-btn border border-white/12 bg-navy-950/70 px-3.5 py-2 font-mono text-[12px] text-ink-muted">
            <Lock size={13} className="text-cyan-electric" aria-hidden="true" />
            <span>Read-only (Admin required to edit)</span>
          </div>
        )}
      </div>

      {/* Filters */}
      <SurfaceCard className="p-4 sm:p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search assets"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by asset name, ID, hostname, IP, or owner..."
              className="w-full rounded-btn border border-white/15 bg-navy-950 pl-10 pr-4 py-2.5 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-cyan-electric/65 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by asset category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-sm text-ink-primary focus:border-cyan-electric/65 focus:outline-none"
            >
              <option value="">All Categories</option>
              <option value="WEBSITE">Websites</option>
              <option value="SERVER">Servers</option>
              <option value="DATABASE">Databases</option>
              <option value="ENDPOINT">Endpoints</option>
              <option value="NETWORK">Network</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by criticality"
              value={criticality}
              onChange={(e) => setCriticality(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-sm text-ink-primary focus:border-cyan-electric/65 focus:outline-none"
            >
              <option value="">All Criticality</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-sm text-ink-primary focus:border-cyan-electric/65 focus:outline-none"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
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

      {/* Asset Directory Grid */}
      {!loading && assets.length === 0 ? (
        <EmptyState
          Icon={Server}
          title="No matching authorized assets"
          description="Try clearing your search or category filter, or register a new authorized asset if you are an Administrator."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {assets.map((asset) => {
            const Icon = CATEGORY_ICON[asset.category] ?? Server;
            return (
              <SurfaceCard
                key={asset.id}
                hoverable
                className="p-6 flex flex-col justify-between gap-5 cursor-pointer"
              >
                <div onClick={() => navigate(`/app/assets/${asset.id}`)} className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="inline-flex items-center gap-2.5">
                      <span className="grid place-items-center w-9 h-9 rounded-[8px] border border-cyan-electric/30 bg-cyan-electric/[0.08] text-cyan-electric">
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      <div>
                        <span className="block font-mono text-[12px] text-cyan-electric">
                          {asset.asset_code}
                        </span>
                        <span className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                          {asset.category}
                        </span>
                      </div>
                    </div>
                    <SeverityBadge severity={asset.criticality} className="text-[11px] px-2 py-0.5" />
                  </div>

                  <div>
                    <h2 className="font-display text-[19px] font-semibold text-ink-primary">
                      {asset.name}
                    </h2>
                    <p className="mt-1 font-mono text-[12px] text-ink-muted truncate">
                      {asset.hostname ?? 'No hostname'} {asset.ip_address ? `· ${asset.ip_address}` : ''}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-white/[0.07] space-y-1 text-xs text-ink-secondary">
                    <p>
                      Owner: <span className="text-ink-primary">{asset.business_owner}</span>
                    </p>
                    <p>Department: {asset.department}</p>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between">
                  <span className="font-mono text-[12px] text-ink-secondary">
                    {asset.alert_count} associated alert{asset.alert_count === 1 ? '' : 's'}
                  </span>
                  <Link
                    to={`/app/assets/${asset.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-electric hover:text-lime-signal transition-colors"
                  >
                    <span>Profile</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}

      {/* Admin Create Asset Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register Authorized Asset"
        subtitle="Add a verified system record to Asset Intelligence for accurate alert enrichment."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateAsset} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Asset Name *
              </label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Payments API Server"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Category *
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as AssetCategory })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              >
                <option value="WEBSITE">Website</option>
                <option value="SERVER">Server</option>
                <option value="DATABASE">Database</option>
                <option value="ENDPOINT">Employee Endpoint</option>
                <option value="NETWORK">Network Device</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Hostname
              </label>
              <input
                value={form.hostname}
                onChange={(e) => setForm({ ...form, hostname: e.target.value })}
                placeholder="pay-api-01.corp.local"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-[13px] text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                IP Address
              </label>
              <input
                value={form.ip_address}
                onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                placeholder="10.24.55.10"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-[13px] text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Criticality *
              </label>
              <select
                value={form.criticality}
                onChange={(e) => setForm({ ...form, criticality: e.target.value as SeverityLevel })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              >
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Business Owner *
              </label>
              <input
                required
                value={form.business_owner}
                onChange={(e) => setForm({ ...form, business_owner: e.target.value })}
                placeholder="Karan Patel"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Department *
              </label>
              <input
                required
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="Payments Platform"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Operating System
              </label>
              <input
                value={form.operating_system}
                onChange={(e) => setForm({ ...form, operating_system: e.target.value })}
                placeholder="Ubuntu 24.04 LTS"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">
              Approved Connections (one per line)
            </label>
            <textarea
              rows={3}
              value={form.approved_connections}
              onChange={(e) => setForm({ ...form, approved_connections: e.target.value })}
              placeholder="fin-db-primary.corp.local (PostgreSQL 5432)"
              className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 font-mono text-[13px] text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">
              Operational Notes
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Context for analysts investigating alerts on this asset..."
              className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>

          {formError && (
            <p role="alert" className="text-sm text-red-200 bg-severity-critical/10 border border-severity-critical/35 rounded-btn px-3.5 py-2">
              {formError}
            </p>
          )}

          <div className="pt-2 border-t border-white/[0.08] flex justify-end gap-3">
            <Button variant="ghost" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? 'Registering...' : 'Save Authorized Asset'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
