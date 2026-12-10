import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Edit3,
  Network,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SimulatedBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError, formatRelativeTime, formatTimestamp } from '../../services/api';
import type { AssetProfile, SeverityLevel } from '../../types/sentinel';

export function AssetProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const { pushToast } = useNotifications();

  const [asset, setAsset] = useState<AssetProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    business_owner: '',
    department: '',
    criticality: 'HIGH' as SeverityLevel,
    operating_system: '',
    ip_address: '',
    notes: '',
    approved_connections: '',
  });

  const loadAsset = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ asset: AssetProfile }>(`/api/assets/${id}`);
      setAsset(res.asset);
      setEditForm({
        name: res.asset.name,
        business_owner: res.asset.business_owner,
        department: res.asset.department,
        criticality: res.asset.criticality,
        operating_system: res.asset.operating_system ?? '',
        ip_address: res.asset.ip_address ?? '',
        notes: res.asset.notes ?? '',
        approved_connections: res.asset.approved_connections.join('\n'),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load asset profile.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadAsset();
  }, [loadAsset]);

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault();
    if (!asset) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ asset: AssetProfile }>(`/api/assets/${asset.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editForm.name.trim(),
          business_owner: editForm.business_owner.trim(),
          department: editForm.department.trim(),
          criticality: editForm.criticality,
          operating_system: editForm.operating_system.trim() || null,
          ip_address: editForm.ip_address.trim() || null,
          notes: editForm.notes.trim() || null,
          approved_connections: editForm.approved_connections
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
        }),
      });
      setAsset(res.asset);
      setEditOpen(false);
      pushToast({ tone: 'success', title: `Updated ${res.asset.asset_code}` });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Update failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="h-72 rounded-card bg-navy-850/60 border border-white/[0.08] animate-pulse" />
    );
  }

  if (error || !asset) {
    return (
      <SurfaceCard className="p-8 max-w-xl mx-auto text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-ink-primary">Asset Not Found</h1>
        <p className="text-sm text-ink-secondary">{error}</p>
        <Link to="/app/assets">
          <Button variant="secondary" size="sm">
            Back to Asset Intelligence
          </Button>
        </Link>
      </SurfaceCard>
    );
  }

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      <Link
        to="/app/assets"
        className="inline-flex items-center gap-2 text-sm text-ink-secondary hover:text-cyan-electric transition-colors"
      >
        <ArrowLeft size={15} aria-hidden="true" />
        <span>Back to Asset Intelligence</span>
      </Link>

      {/* Asset Header */}
      <SurfaceCard accent="lime" className="p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[13px] font-semibold text-cyan-electric">
                {asset.asset_code}
              </span>
              <span className="px-2.5 py-0.5 rounded border border-white/15 bg-navy-950 font-mono text-[11px] uppercase text-ink-secondary">
                {asset.category}
              </span>
              <SeverityBadge severity={asset.criticality} />
            </div>
            <h1 className="font-display text-[28px] sm:text-[34px] font-bold text-ink-primary">
              {asset.name}
            </h1>
            <p className="font-mono text-[13px] text-ink-muted">
              Updated {formatTimestamp(asset.updated_at)}
            </p>
          </div>

          {isAdmin && (
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 size={15} aria-hidden="true" />
              <span>Edit Asset Record</span>
            </Button>
          )}
        </div>
      </SurfaceCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Technical & Ownership Metadata */}
        <SurfaceCard className="lg:col-span-5 p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Server size={17} className="text-cyan-electric" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-ink-primary">
              Authorized Record Details
            </h2>
          </div>

          <dl className="divide-y divide-white/[0.06] text-sm">
            {[
              ['Hostname', asset.hostname ?? 'Not registered', true],
              ['IP Address', asset.ip_address ?? 'Not registered', true],
              ['Operating System', asset.operating_system ?? 'Unavailable', false],
              ['Business Owner', asset.business_owner, false],
              ['Department', asset.department, false],
            ].map(([label, val, mono]) => (
              <div key={String(label)} className="py-3 flex items-center justify-between gap-4">
                <dt className="text-ink-muted">{label}</dt>
                <dd className={mono ? 'font-mono text-[13px] text-ink-primary' : 'text-ink-primary'}>
                  {val}
                </dd>
              </div>
            ))}
          </dl>

          {asset.notes && (
            <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                Operational Context
              </p>
              <p className="text-sm leading-relaxed text-ink-secondary">{asset.notes}</p>
            </div>
          )}

          <div className="pt-2 border-t border-white/[0.08] space-y-2.5">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-cyan-electric">
              <Network size={14} aria-hidden="true" />
              <span>Approved Connections ({asset.approved_connections.length})</span>
            </div>
            {asset.approved_connections.length === 0 ? (
              <p className="text-xs text-ink-muted">No approved connections listed.</p>
            ) : (
              <ul className="space-y-1.5">
                {asset.approved_connections.map((conn) => (
                  <li
                    key={conn}
                    className="rounded-btn border border-white/[0.07] bg-navy-950/75 px-3 py-2 font-mono text-[12px] text-ink-secondary"
                  >
                    {conn}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SurfaceCard>

        {/* Related Security Alerts */}
        <SurfaceCard className="lg:col-span-7 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-ink-primary">
              Related Security Alerts ({asset.related_alerts.length})
            </h2>
            <Link
              to={`/app/alerts?asset_id=${asset.id}`}
              className="text-xs font-mono uppercase tracking-wider text-cyan-electric hover:text-lime-signal"
            >
              Filter in Alert Centre
            </Link>
          </div>

          {asset.related_alerts.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <ShieldCheck size={22} className="mx-auto text-lime-signal" />
              <p className="text-sm text-ink-secondary">
                No security alerts are currently linked to this asset.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {asset.related_alerts.map((alert) => (
                <Link
                  key={alert.id}
                  to={`/app/alerts/${alert.id}`}
                  className="block rounded-btn border border-white/[0.08] bg-navy-950/65 p-4 hover:border-cyan-electric/40 transition-colors"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[12px] text-cyan-electric">
                        {alert.alert_code}
                      </span>
                      <SeverityBadge severity={alert.severity} className="text-[11px] px-2 py-0.5" />
                      <StatusBadge status={alert.status} />
                      {alert.is_simulated && <SimulatedBadge />}
                    </div>
                    <span className="font-mono text-[12px] text-ink-muted">
                      {formatRelativeTime(alert.detected_at)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-ink-primary">{alert.title}</p>
                    <ArrowRight size={15} className="text-cyan-electric shrink-0" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>

      {/* Admin Edit Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit ${asset.asset_code}`}
        subtitle="Changes are recorded in the SENTINEL audit trail."
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Name</label>
              <input
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Criticality</label>
              <select
                value={editForm.criticality}
                onChange={(e) => setEditForm({ ...editForm, criticality: e.target.value as SeverityLevel })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
              >
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Business Owner</label>
              <input
                required
                value={editForm.business_owner}
                onChange={(e) => setEditForm({ ...editForm, business_owner: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Department</label>
              <input
                required
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">IP Address</label>
              <input
                value={editForm.ip_address}
                onChange={(e) => setEditForm({ ...editForm, ip_address: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-[13px] text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Operating System</label>
              <input
                value={editForm.operating_system}
                onChange={(e) => setEditForm({ ...editForm, operating_system: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">
              Approved Connections (one per line)
            </label>
            <textarea
              rows={3}
              value={editForm.approved_connections}
              onChange={(e) => setEditForm({ ...editForm, approved_connections: e.target.value })}
              className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 font-mono text-[13px] text-ink-primary"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">Notes</label>
            <textarea
              rows={2}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              className="w-full rounded-btn border border-white/15 bg-navy-950 p-3 text-sm text-ink-primary"
            />
          </div>

          <div className="pt-2 border-t border-white/[0.08] flex justify-end gap-3">
            <Button variant="ghost" size="sm" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
