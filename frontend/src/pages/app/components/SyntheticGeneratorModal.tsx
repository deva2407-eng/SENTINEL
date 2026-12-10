import { useEffect, useState, type FormEvent } from 'react';
import { FlaskConical, Info, UserCheck } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { apiRequest, ApiError } from '../../../services/api';
import type {
  AlertDetail,
  AssetSummary,
  SeverityLevel,
  SyntheticScenario,
  UserSummary,
} from '../../../types/sentinel';

interface SyntheticGeneratorModalProps {
  open: boolean;
  assets: AssetSummary[];
  analysts: UserSummary[];
  onClose: () => void;
  onGenerated: (alert: AlertDetail) => void;
}

const SEVERITIES: SeverityLevel[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export function SyntheticGeneratorModal({
  open,
  assets,
  analysts,
  onClose,
  onGenerated,
}: SyntheticGeneratorModalProps) {
  const [scenarios, setScenarios] = useState<SyntheticScenario[]>([]);
  const [scenarioId, setScenarioId] = useState('brute_force_login');
  const [assetId, setAssetId] = useState<number>(assets[0]?.id ?? 1);
  const [severity, setSeverity] = useState<SeverityLevel>('HIGH');
  const [assignedToId, setAssignedToId] = useState<string>('');
  const [assignmentNote, setAssignmentNote] = useState('');
  const [sourceIp, setSourceIp] = useState('');
  const [eventDetails, setEventDetails] = useState('');
  const [detectedAt, setDetectedAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setAssignedToId('');
    setAssignmentNote('');
    setDetectedAt(new Date().toISOString().slice(0, 16));
    if (assets.length > 0 && !assets.some((a) => a.id === assetId)) {
      setAssetId(assets[0].id);
    }

    apiRequest<{ scenarios: SyntheticScenario[] }>('/api/alerts/synthetic/scenarios')
      .then((res) => {
        setScenarios(res.scenarios);
        const first = res.scenarios[0];
        if (first) {
          setScenarioId(first.id);
          setSeverity(first.default_severity);
          setSourceIp(first.default_source_ip);
          setEventDetails(first.default_details);
        }
      })
      .catch(() => {
        setError('Unable to load synthetic scenarios.');
      });
  }, [open, assets]);

  function handleScenarioChange(nextId: string) {
    setScenarioId(nextId);
    const chosen = scenarios.find((s) => s.id === nextId);
    if (chosen) {
      setSeverity(chosen.default_severity);
      setSourceIp(chosen.default_source_ip);
      setEventDetails(chosen.default_details);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!assetId) {
      setError('Select an authorized asset for this synthetic alert.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ alert: AlertDetail }>('/api/alerts/synthetic/generate', {
        method: 'POST',
        body: JSON.stringify({
          scenario_id: scenarioId,
          asset_id: assetId,
          severity,
          source_ip: sourceIp.trim() || null,
          event_details: eventDetails.trim() || null,
          detected_at: detectedAt ? new Date(detectedAt).toISOString() : null,
          assigned_to_id: assignedToId ? Number(assignedToId) : null,
          assignment_note: assignmentNote.trim() || null,
        }),
      });
      onGenerated(res.alert);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate synthetic alert.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate Synthetic Security Alert"
      subtitle="Create a realistic, persistently stored alert record for controlled investigation, AI enrichment, and testing."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Mandatory SIMULATED Transparency Banner */}
        <div className="rounded-btn border border-cyan-electric/35 bg-cyan-electric/[0.08] px-4 py-3 flex items-start gap-3">
          <Info size={17} className="mt-0.5 text-cyan-electric shrink-0" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-ink-secondary">
            <strong className="font-mono uppercase text-cyan-electric">
              SIMULATED RECORD NOTICE:
            </strong>{' '}
            This alert will be permanently tagged as <strong className="text-ink-primary">SIMULATED</strong>{' '}
            across the Alert Centre, Investigation workspace, Notifications, and Reports. It will never be presented as a live incident.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="syn-scenario"
              className="block text-sm font-medium text-ink-primary mb-1.5"
            >
              Alert Scenario
            </label>
            <select
              id="syn-scenario"
              value={scenarioId}
              onChange={(e) => handleScenarioChange(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            >
              {scenarios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="syn-asset"
              className="block text-sm font-medium text-ink-primary mb-1.5"
            >
              Affected Authorized Asset
            </label>
            <select
              id="syn-asset"
              value={assetId}
              onChange={(e) => setAssetId(Number(e.target.value))}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            >
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.asset_code} · {asset.name} ({asset.category})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="syn-severity"
              className="block text-sm font-medium text-ink-primary mb-1.5"
            >
              Severity
            </label>
            <select
              id="syn-severity"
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
            <label
              htmlFor="syn-ip"
              className="block text-sm font-medium text-ink-primary mb-1.5"
            >
              Source IP
            </label>
            <input
              id="syn-ip"
              type="text"
              value={sourceIp}
              onChange={(e) => setSourceIp(e.target.value)}
              placeholder="198.51.100.64"
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-[13px] text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="syn-time"
              className="block text-sm font-medium text-ink-primary mb-1.5"
            >
              Detected Timestamp
            </label>
            <input
              id="syn-time"
              type="datetime-local"
              value={detectedAt}
              onChange={(e) => setDetectedAt(e.target.value)}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 font-mono text-[13px] text-ink-primary focus:border-lime-signal/70 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="syn-assignee"
            className="flex items-center gap-2 text-sm font-medium text-ink-primary mb-1.5"
          >
            <UserCheck size={15} className="text-lime-signal" aria-hidden="true" />
            <span>Assign to Analyst (Optional)</span>
          </label>
          <select
            id="syn-assignee"
            value={assignedToId}
            onChange={(e) => setAssignedToId(e.target.value)}
            className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary focus:border-lime-signal/70 focus:outline-none"
          >
            <option value="">Unassigned (Leave in Admin Triage Queue)</option>
            {analysts
              .filter((u) => u.is_active && u.role === 'ANALYST')
              .map((analyst) => (
                <option key={analyst.id} value={analyst.id}>
                  {analyst.full_name} (@{analyst.username}) · {analyst.department}
                </option>
              ))}
          </select>
          <p className="mt-1 font-mono text-[11px] text-ink-muted">
            When assigned, the selected active Analyst receives an immediate notification and initiates AI enrichment during investigation.
          </p>
        </div>

        <div>
          <label
            htmlFor="syn-assign-note"
            className="block text-sm font-medium text-ink-primary mb-1.5"
          >
            Assignment Note (Optional)
          </label>
          <textarea
            id="syn-assign-note"
            rows={2}
            maxLength={1000}
            value={assignmentNote}
            onChange={(e) => setAssignmentNote(e.target.value)}
            placeholder="Optional handoff guidance or context for the assigned Analyst..."
            className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-lime-signal/70 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="syn-details"
            className="block text-sm font-medium text-ink-primary mb-1.5"
          >
            Event Details
          </label>
          <textarea
            id="syn-details"
            rows={4}
            value={eventDetails}
            onChange={(e) => setEventDetails(e.target.value)}
            placeholder="Describe the simulated telemetry details..."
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
          <Button type="submit" variant="primary" size="md" disabled={submitting}>
            <FlaskConical size={16} aria-hidden="true" />
            <span>{submitting ? 'Generating...' : 'Generate SIMULATED Alert'}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
