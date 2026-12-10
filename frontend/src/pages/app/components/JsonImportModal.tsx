import { useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { SeverityBadge } from '../../../components/ui/SeverityBadge';
import { SimulatedBadge } from '../../../components/ui/StatusBadge';
import { apiRequest, ApiError } from '../../../services/api';
import type { ImportPreviewResponse } from '../../../types/sentinel';

interface JsonImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (importedCount: number, firstAlertId?: number) => void;
}

const SAMPLE_JSON = JSON.stringify(
  {
    alerts: [
      {
        title: 'Anomalous Session Replay Detected on Customer Portal',
        summary:
          'WAF monitoring observed an active authentication cookie reused from two geographically distant IP addresses within 40 seconds.',
        category: 'Unauthorized Access',
        severity: 'HIGH',
        source_system: 'waf-edge-west',
        source_ip: '203.0.113.55',
        target_host: 'portal-web-02.corp.local',
        timestamp: new Date().toISOString(),
        waf_rule_id: 'WAF-4409',
        session_fingerprint: 'fp_99a4c2d1',
      },
    ],
  },
  null,
  2
);

export function JsonImportModal({ open, onClose, onImported }: JsonImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawJson, setRawJson] = useState('');
  const [filename, setFilename] = useState<string>('');
  const [assignmentNote, setAssignmentNote] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');

  function resetState() {
    setRawJson('');
    setFilename('');
    setAssignmentNote('');
    setPreview(null);
    setError('');
  }

  function handleClose() {
    resetState();
    onClose();
  }

  function readFile(file: File) {
    setError('');
    setPreview(null);
    if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
      setError('Please select a valid .json file.');
      return;
    }
    if (file.size > 500_000) {
      setError('File exceeds the 500 KB intake limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setRawJson(content);
      setFilename(file.name);
    };
    reader.onerror = () => setError('Unable to read the selected file.');
    reader.readAsText(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) readFile(file);
  }

  async function handleValidatePreview() {
    setError('');
    setPreview(null);
    if (!rawJson.trim()) {
      setError('Upload a JSON file or paste JSON alert content before validating.');
      return;
    }
    setValidating(true);
    try {
      const res = await apiRequest<ImportPreviewResponse>('/api/alerts/import/preview', {
        method: 'POST',
        body: JSON.stringify({ raw_json: rawJson, filename: filename || 'manual-input.json' }),
      });
      setPreview(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Validation request failed.');
    } finally {
      setValidating(false);
    }
  }

  async function handleConfirmImport() {
    if (!preview?.valid) return;
    setCommitting(true);
    setError('');
    try {
      const res = await apiRequest<{
        imported_count: number;
        alerts: { id: number; alert_code: string }[];
      }>('/api/alerts/import', {
        method: 'POST',
        body: JSON.stringify({
          raw_json: rawJson,
          filename: filename || 'manual-input.json',
          assignment_note: assignmentNote.trim() || null,
        }),
      });
      const firstId = res.alerts[0]?.id;
      resetState();
      onImported(res.imported_count, firstId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed.');
    } finally {
      setCommitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Import Alerts via JSON"
      subtitle="Safely parse, validate, and preview monitoring alerts before persisting. Original raw JSON payloads are preserved verbatim."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-card border-2 border-dashed p-6 text-center transition-colors ${
            dragActive
              ? 'border-lime-signal bg-lime-signal/[0.06]'
              : 'border-white/15 bg-navy-950/55 hover:border-cyan-electric/45'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) readFile(file);
            }}
          />
          <Upload size={22} className="mx-auto text-cyan-electric mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-ink-primary">
            Drag &amp; drop a JSON alert export here, or browse local files
          </p>
          <p className="mt-1 font-mono text-[12px] text-ink-muted">
            Supports single alert objects, JSON arrays, or &#123; "alerts": [...] &#125; (max 50 records)
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileJson size={15} />
              <span>Select JSON File</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRawJson(SAMPLE_JSON);
                setFilename('sample-waf-alert.json');
                setPreview(null);
                setError('');
              }}
            >
              Load Sample JSON
            </Button>
          </div>
          {filename && (
            <p className="mt-3 font-mono text-[12px] text-lime-signal">
              Loaded: {filename}
            </p>
          )}
        </div>

        {/* Raw JSON Textarea */}
        <div>
          <label
            htmlFor="json-import-editor"
            className="block text-sm font-medium text-ink-primary mb-2"
          >
            JSON Payload (treated strictly as untrusted data)
          </label>
          <textarea
            id="json-import-editor"
            rows={7}
            value={rawJson}
            onChange={(e) => {
              setRawJson(e.target.value);
              setPreview(null);
            }}
            placeholder='{"title": "Suspicious login activity", "severity": "HIGH", "target_host": "portal-web-02.corp.local"}'
            className="w-full rounded-btn border border-white/15 bg-navy-950 p-3.5 font-mono text-[13px] text-ink-primary placeholder:text-ink-subtle focus:border-cyan-electric/65 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="json-import-note"
            className="block text-sm font-medium text-ink-primary mb-1.5"
          >
            Optional Assignment / Intake Note
          </label>
          <input
            id="json-import-note"
            type="text"
            maxLength={1000}
            value={assignmentNote}
            onChange={(e) => setAssignmentNote(e.target.value)}
            placeholder="Optional context for the Analyst investigating the imported alert(s)..."
            className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-cyan-electric/65 focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-btn border border-severity-critical/40 bg-severity-critical/10 px-4 py-3 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {/* Validation & Preview Results */}
        {preview && (
          <div className="space-y-4 rounded-card border border-white/12 bg-navy-950/75 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {preview.valid ? (
                  <CheckCircle2 size={18} className="text-lime-signal" />
                ) : (
                  <AlertTriangle size={18} className="text-severity-critical" />
                )}
                <h3 className="font-display text-base font-semibold text-ink-primary">
                  {preview.valid
                    ? `Validation passed — ${preview.valid_count} alert${preview.valid_count === 1 ? '' : 's'} ready to import`
                    : `Validation failed (${preview.error_count} error${preview.error_count === 1 ? '' : 's'})`}
                </h3>
              </div>
              <span className="font-mono text-[12px] text-ink-muted">
                No automatic remediation will be executed
              </span>
            </div>

            {preview.errors.length > 0 && (
              <ul className="space-y-1.5 rounded-btn border border-severity-critical/35 bg-severity-critical/10 p-3.5 text-sm text-red-200">
                {preview.errors.map((errMsg, idx) => (
                  <li key={idx}>• {errMsg}</li>
                ))}
              </ul>
            )}

            {preview.items.length > 0 && (
              <div className="space-y-3 max-h-[240px] overflow-y-auto pr-1">
                {preview.items.map((item) => (
                  <div
                    key={item.index}
                    className="rounded-btn border border-white/[0.08] bg-navy-900/90 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-sm text-ink-primary">
                        #{item.index} · {item.title}
                      </span>
                      <div className="flex items-center gap-2">
                        <SeverityBadge severity={item.severity} className="text-[11px] px-2 py-0.5" />
                        {item.is_simulated && <SimulatedBadge />}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12px] text-ink-muted">
                      <span>Source: {item.source_system}</span>
                      <span>
                        Asset:{' '}
                        {item.matched_asset_code
                          ? `${item.matched_asset_name} (${item.matched_asset_code})`
                          : 'Unmatched'}
                      </span>
                      <span>Extra raw fields preserved: {item.extra_fields_count}</span>
                    </div>

                    {item.prompt_injection_flagged && (
                      <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded px-2.5 py-1.5">
                        <ShieldAlert size={14} className="shrink-0" />
                        <span>
                          Instruction-like text detected inside alert content — flagged &amp; isolated as untrusted data.
                        </span>
                      </div>
                    )}

                    {item.warnings.length > 0 && (
                      <p className="text-xs text-ink-secondary">
                        Notes: {item.warnings.join(' ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-end gap-3">
          <Button variant="ghost" size="md" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => void handleValidatePreview()}
            disabled={validating || !rawJson.trim()}
          >
            {validating ? 'Validating...' : 'Validate & Preview'}
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => void handleConfirmImport()}
            disabled={!preview?.valid || committing}
          >
            {committing
              ? 'Importing...'
              : `Confirm Import${preview?.valid ? ` (${preview.valid_count})` : ''}`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
