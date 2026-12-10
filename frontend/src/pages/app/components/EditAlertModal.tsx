import { useEffect, useState, type FormEvent } from 'react';
import { Save, ShieldAlert } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { apiRequest, ApiError } from '../../../services/api';
import type { AlertDetail, AssetSummary, SeverityLevel } from '../../../types/sentinel';

interface EditableAlertSeed {
  id: number;
  alert_code: string;
  title: string;
  summary: string;
  severity: SeverityLevel;
  category: string;
  responsible_team: string | null;
  asset_id: number | null;
}

interface EditAlertModalProps {
  open: boolean;
  alert: EditableAlertSeed | null;
  assets: AssetSummary[];
  onClose: () => void;
  onUpdated: (updated: AlertDetail) => void;
}

const SEVERITIES: SeverityLevel[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export function EditAlertModal({
  open,
  alert,
  assets,
  onClose,
  onUpdated,
}: EditAlertModalProps) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [severity, setSeverity] = useState<SeverityLevel>('HIGH');
  const [category, setCategory] = useState('');
  const [responsibleTeam, setResponsibleTeam] = useState('');
  const [assetId, setAssetId] = useState<string>('');
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !alert) return;
    setTitle(alert.title);
    setSummary(alert.summary);
    setSeverity(alert.severity);
    setCategory(alert.category);
    setResponsibleTeam(alert.responsible_team ?? '');
    setAssetId(alert.asset_id ? String(alert.asset_id) : '');
    setEditReason('');
    setError('');
  }, [open, alert]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!alert) return;
    setError('');

    const payload: Record<string, unknown> = {};
    if (title.trim() !== alert.title) payload.title = title.trim();
    if (summary.trim() !== alert.summary) payload.summary = summary.trim();
    if (severity !== alert.severity) payload.severity = severity;
    if (category.trim() !== alert.category) payload.category = category.trim();
    if ((responsibleTeam.trim() || null) !== (alert.responsible_team || null)) {
      payload.responsible_team = responsibleTeam.trim() || null;
    }
    const nextAssetId = assetId ? Number(assetId) : null;
    if (nextAssetId !== alert.asset_id) {
      payload.asset_id = nextAssetId;
    }

    if (Object.keys(payload).length === 0) {
      setError('No metadata fields were modified.');
      return;
    }
    if (editReason.trim()) {
      payload.edit_reason = editReason.trim();
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ alert: AlertDetail }>(`/api/alerts/${alert.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      onUpdated(res.alert);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update alert metadata.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={alert ? `Edit Alert Metadata · ${alert.alert_code}` : 'Edit Alert Metadata'}
      subtitle="Update administrative triage metadata without modifying the immutable original monitoring-source payload."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="rounded-btn border border-cyan-electric/30 bg-cyan-electric/[0.07] px-4 py-3 flex items-start gap-3">
          <ShieldAlert size={17} className="mt-0.5 text-cyan-electric shrink-0" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-ink-secondary">
            <strong className="font-mono uppercase text-cyan-electric">
              SOURCE PRESERVATION GUARANTEE:
            </strong>{' '}
            Original monitoring evidence (<code className="text-ink-primary">raw_payload</code>) is never overwritten. Every before-and-after metadata change is recorded in the timeline and immutable audit log, and the assigned Analyst is notified.
          </p>
        </div>

        <div>
          <label htmlFor="edit-title" className="block text-sm font-medium text-ink-primary mb-1.5">
            Alert Title
          </label>
          <input
            id="edit-title"
            required
            minLength={3}
            maxLength={220}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="edit-summary" className="block text-sm font-medium text-ink-primary mb-1.5">
            Description / Summary
          </label>
          <textarea
            id="edit-summary"
            required
            minLength={5}
            rows={4}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="edit-severity" className="block text-sm font-medium text-ink-primary mb-1.5">
              Severity
            </label>
            <select
              id="edit-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            >
              {SEVERITIES.map((sev) => (
                <option key={sev} value={sev}>
                  {sev}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="edit-category" className="block text-sm font-medium text-ink-primary mb-1.5">
              Category
            </label>
            <input
              id="edit-category"
              required
              minLength={2}
              maxLength={80}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="edit-team" className="block text-sm font-medium text-ink-primary mb-1.5">
              Responsible Team
            </label>
            <input
              id="edit-team"
              maxLength={120}
              value={responsibleTeam}
              onChange={(e) => setResponsibleTeam(e.target.value)}
              placeholder="e.g., Identity Security"
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-asset" className="block text-sm font-medium text-ink-primary mb-1.5">
              Linked Authorized Asset
            </label>
            <select
              id="edit-asset"
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            >
              <option value="">Unlinked Asset</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.asset_code} · {asset.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="edit-reason" className="block text-sm font-medium text-ink-primary mb-1.5">
            Reason for Edit (Audited, Optional)
          </label>
          <input
            id="edit-reason"
            maxLength={600}
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            placeholder="e.g., Clarified severity after asset criticality verification"
            className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
          />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-btn border border-severity-critical/40 bg-severity-critical/10 px-4 py-2.5 text-sm text-red-200"
          >
            {error}
          </p>
        )}

        <div className="pt-3 border-t border-white/[0.08] flex items-center justify-end gap-3">
          <Button variant="ghost" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="md" disabled={saving}>
            <Save size={15} aria-hidden="true" />
            <span>{saving ? 'Saving Metadata...' : 'Save Metadata Changes'}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
