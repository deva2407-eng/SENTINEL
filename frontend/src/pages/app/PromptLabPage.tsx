import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart2,
  CheckCircle2,
  Cpu,
  FlaskConical,
  GitCompare,
  History,
  Lock,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { apiRequest, ApiError, formatRelativeTime, formatTimestamp } from '../../services/api';
import type {
  AIProviderStatus,
  AlertSummary,
  AssetSummary,
  EvalRunItem,
  PromptComparisonResult,
  PromptModuleItem,
  PromptTestRunItem,
} from '../../types/sentinel';

type LabTab = 'workbench' | 'compare' | 'evaluate';

interface EvalDatasetSampleMeta {
  sample_id: string;
  label: string;
  category: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  prompt_injection_flagged: boolean;
  has_asset: boolean;
}

export function PromptLabPage() {
  const { isAdmin } = useAuth();
  const { pushToast } = useNotifications();

  const [activeTab, setActiveTab] = useState<LabTab>('workbench');
  const [providerStatus, setProviderStatus] = useState<AIProviderStatus | null>(null);
  const [modules, setModules] = useState<PromptModuleItem[]>([]);
  const [alerts, setAlerts] = useState<AlertSummary[]>([]);
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [testRuns, setTestRuns] = useState<PromptTestRunItem[]>([]);
  const [evalDataset, setEvalDataset] = useState<EvalDatasetSampleMeta[]>([]);
  const [evalRuns, setEvalRuns] = useState<EvalRunItem[]>([]);

  const [selectedModuleId, setSelectedModuleId] = useState<number | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [changeDescription, setChangeDescription] = useState('');
  const [activateOnSave, setActivateOnSave] = useState(true);
  const [savingVersion, setSavingVersion] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Right Panel Test Config
  const [testAlertId, setTestAlertId] = useState<string>('');
  const [testAssetId, setTestAssetId] = useState<string>('');
  const [useUnsavedDraft, setUseUnsavedDraft] = useState(false);
  const [runningTest, setRunningTest] = useState(false);
  const [latestTestRun, setLatestTestRun] = useState<PromptTestRunItem | null>(null);
  const [testError, setTestError] = useState('');

  // Compare Tab State
  const [cmpModuleId, setCmpModuleId] = useState<number | null>(null);
  const [cmpVersionA, setCmpVersionA] = useState<number | null>(null);
  const [cmpVersionB, setCmpVersionB] = useState<number | null>(null);
  const [cmpAlertId, setCmpAlertId] = useState<string>('');
  const [runningCompare, setRunningCompare] = useState(false);
  const [comparison, setComparison] = useState<PromptComparisonResult | null>(null);
  const [compareError, setCompareError] = useState('');

  // Eval Tab State
  const [runningEval, setRunningEval] = useState(false);
  const [activeEval, setActiveEval] = useState<EvalRunItem | null>(null);
  const [evalError, setEvalError] = useState('');

  const [loading, setLoading] = useState(true);

  const loadLab = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, modsRes, alertsRes, assetsRes, runsRes, dsRes, evalsRes] =
        await Promise.all([
          apiRequest<AIProviderStatus>('/api/ai/status'),
          apiRequest<{ modules: PromptModuleItem[] }>('/api/prompts/modules'),
          apiRequest<{ items: AlertSummary[] }>('/api/alerts?page=1&page_size=25'),
          apiRequest<{ items: AssetSummary[] }>('/api/assets'),
          apiRequest<{ items: PromptTestRunItem[] }>('/api/prompts/test-runs'),
          apiRequest<{ samples: EvalDatasetSampleMeta[] }>('/api/prompts/eval/dataset'),
          apiRequest<{ items: EvalRunItem[] }>('/api/prompts/eval/runs'),
        ]);

      setProviderStatus(statusRes);
      setModules(modsRes.modules);
      setAlerts(alertsRes.items);
      setAssets(assetsRes.items);
      setTestRuns(runsRes.items);
      setEvalDataset(dsRes.samples);
      setEvalRuns(evalsRes.items);
      if (evalsRes.items.length > 0 && !activeEval) {
        setActiveEval(evalsRes.items[0]);
      }

      if (modsRes.modules.length > 0) {
        setSelectedModuleId((prev) => prev ?? modsRes.modules[0].id);
        setCmpModuleId((prev) => prev ?? modsRes.modules[0].id);
      }
      if (alertsRes.items.length > 0) {
        setTestAlertId((prev) => prev || String(alertsRes.items[0].id));
        setCmpAlertId((prev) => prev || String(alertsRes.items[0].id));
      }
    } catch {
      pushToast({ tone: 'error', title: 'Unable to load Prompt Engineering Laboratory' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadLab();
  }, [loadLab]);

  const currentModule = modules.find((m) => m.id === selectedModuleId) ?? modules[0] ?? null;
  const currentVersion =
    currentModule?.versions.find((v) => v.id === selectedVersionId) ??
    currentModule?.active_version ??
    null;

  // Sync editor when selected module or version changes
  useEffect(() => {
    if (currentVersion) {
      setSelectedVersionId(currentVersion.id);
      setEditorContent(currentVersion.content);
      setSaveError('');
    }
  }, [currentVersion?.id]);

  // Sync compare version selectors when compare module changes
  const cmpModule = modules.find((m) => m.id === cmpModuleId) ?? modules[0] ?? null;
  useEffect(() => {
    if (!cmpModule) return;
    const versions = cmpModule.versions;
    if (versions.length > 0) {
      setCmpVersionA(versions[versions.length - 1].id);
      setCmpVersionB(versions[0].id);
    }
  }, [cmpModule?.id, cmpModule?.versions.length]);

  const hasUnsavedChanges = Boolean(
    currentVersion && editorContent.trim() !== currentVersion.content.trim()
  );

  function selectModuleSafely(modId: number) {
    if (
      hasUnsavedChanges &&
      !window.confirm('You have unsaved edits in this prompt module. Discard unsaved changes?')
    ) {
      return;
    }
    const target = modules.find((m) => m.id === modId);
    setSelectedModuleId(modId);
    setSelectedVersionId(target?.active_version?.id ?? target?.versions[0]?.id ?? null);
    setUseUnsavedDraft(false);
  }

  async function handleSaveNewVersion(event: FormEvent) {
    event.preventDefault();
    if (!currentModule || !isAdmin) return;
    setSaveError('');

    if (editorContent.trim().length < 20) {
      setSaveError('Prompt content must be at least 20 characters.');
      return;
    }
    if (changeDescription.trim().length < 4) {
      setSaveError('Provide a concise change description for the audit log.');
      return;
    }

    setSavingVersion(true);
    try {
      const res = await apiRequest<{ version: { id: number; version_tag: string } }>(
        `/api/prompts/modules/${currentModule.id}/versions`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: editorContent.trim(),
            change_description: changeDescription.trim(),
            activate: activateOnSave,
          }),
        }
      );
      setChangeDescription('');
      setUseUnsavedDraft(false);
      pushToast({
        tone: 'success',
        title: `Saved ${currentModule.name} ${res.version.version_tag}`,
        description: activateOnSave ? 'Activated for live enrichment.' : 'Saved to version history.',
      });
      await loadLab();
      setSelectedVersionId(res.version.id);
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : 'Failed to save prompt version.');
    } finally {
      setSavingVersion(false);
    }
  }

  async function handleActivateVersion(versionId: number) {
    if (!currentModule || !isAdmin) return;
    try {
      await apiRequest(`/api/prompts/modules/${currentModule.id}/versions/${versionId}/activate`, {
        method: 'POST',
      });
      pushToast({ tone: 'success', title: 'Prompt version activated' });
      await loadLab();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Activation failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    }
  }

  async function handleRollback(targetVersionId: number, targetTag: string) {
    if (!currentModule || !isAdmin) return;
    if (
      !window.confirm(
        `Create a new active version restoring the exact prompt content from ${targetTag}? Historical versions will remain intact.`
      )
    ) {
      return;
    }
    try {
      const res = await apiRequest<{ version: { id: number; version_tag: string } }>(
        `/api/prompts/modules/${currentModule.id}/rollback`,
        {
          method: 'POST',
          body: JSON.stringify({
            target_version_id: targetVersionId,
            change_description: `Non-destructive rollback to ${targetTag}`,
          }),
        }
      );
      pushToast({
        tone: 'success',
        title: `Rolled back via ${res.version.version_tag}`,
        description: `Restored content from ${targetTag} without rewriting history.`,
      });
      await loadLab();
      setSelectedVersionId(res.version.id);
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Rollback failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    }
  }

  async function handleRunTest() {
    if (!currentModule) return;
    setRunningTest(true);
    setTestError('');
    try {
      const res = await apiRequest<{ test_run: PromptTestRunItem }>('/api/prompts/test', {
        method: 'POST',
        body: JSON.stringify({
          module_id: currentModule.id,
          prompt_version_id: currentVersion?.id ?? null,
          alert_id: testAlertId ? Number(testAlertId) : null,
          asset_id: testAssetId ? Number(testAssetId) : null,
          override_content: isAdmin && useUnsavedDraft ? editorContent : null,
        }),
      });
      setLatestTestRun(res.test_run);
      pushToast({
        tone: 'success',
        title: 'Prompt test completed via Groq',
        description: `${res.test_run.latency_ms ?? 0} ms · Schema ${res.test_run.validation_passed ? 'verified' : 'flagged'}`,
      });
      await loadLab();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Prompt test failed.';
      setTestError(msg);
      pushToast({ tone: 'error', title: 'Prompt test failed', description: msg });
    } finally {
      setRunningTest(false);
    }
  }

  async function handleRunCompare() {
    if (!cmpModule || !cmpVersionA || !cmpVersionB) return;
    setRunningCompare(true);
    setCompareError('');
    try {
      const res = await apiRequest<{ comparison: PromptComparisonResult }>('/api/prompts/compare', {
        method: 'POST',
        body: JSON.stringify({
          module_id: cmpModule.id,
          version_a_id: cmpVersionA,
          version_b_id: cmpVersionB,
          alert_id: cmpAlertId ? Number(cmpAlertId) : null,
        }),
      });
      setComparison(res.comparison);
      pushToast({ tone: 'success', title: 'Version comparison completed via Groq' });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Version comparison failed.';
      setCompareError(msg);
      pushToast({ tone: 'error', title: 'Comparison failed', description: msg });
    } finally {
      setRunningCompare(false);
    }
  }

  async function handleRunEvaluation() {
    setRunningEval(true);
    setEvalError('');
    try {
      const res = await apiRequest<{ evaluation: EvalRunItem }>('/api/prompts/eval/run', {
        method: 'POST',
        body: JSON.stringify({
          module_id: currentModule?.id ?? null,
          prompt_version_id: currentVersion?.id ?? null,
        }),
      });
      setActiveEval(res.evaluation);
      pushToast({
        tone: 'success',
        title: 'Evaluation run completed',
        description: `Measured across ${res.evaluation.metrics.total_samples} curated synthetic alerts.`,
      });
      await loadLab();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Evaluation run failed.';
      setEvalError(msg);
      pushToast({ tone: 'error', title: 'Evaluation failed', description: msg });
    } finally {
      setRunningEval(false);
    }
  }

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <SectionKicker label="PROMPT ENGINEERING WORKBENCH" accent="lime" className="mb-2" />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            Prompt Engineering Laboratory
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Version, test, compare, and empirically evaluate SENTINEL&apos;s 8 modular Groq prompt templates with full auditability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {providerStatus && (
            <span className="inline-flex items-center gap-2 rounded-btn border border-cyan-electric/30 bg-cyan-electric/[0.08] px-3.5 py-2 font-mono text-[12px] text-cyan-electric">
              <Cpu size={14} aria-hidden="true" />
              <span>
                GROQ · {providerStatus.model_name}{' '}
                {providerStatus.api_key_configured ? '(Key Ready)' : '(Key Missing)'}
              </span>
            </span>
          )}
          {!isAdmin && (
            <span className="inline-flex items-center gap-1.5 rounded-btn border border-white/15 bg-navy-950/70 px-3 py-2 font-mono text-[12px] text-ink-muted">
              <Lock size={13} className="text-cyan-electric" />
              <span>Analyst Read-Only</span>
            </span>
          )}
        </div>
      </div>

      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Prompt Laboratory views"
        className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3"
      >
        {[
          { id: 'workbench' as LabTab, label: 'Prompt Modules & Editor', Icon: FlaskConical },
          { id: 'compare' as LabTab, label: 'Compare Versions', Icon: GitCompare },
          { id: 'evaluate' as LabTab, label: 'Evaluation Suite', Icon: BarChart2 },
        ].map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-btn text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-lime-signal text-navy-950 font-semibold'
                  : 'border border-white/12 bg-navy-950/60 text-ink-secondary hover:text-ink-primary hover:border-cyan-electric/40'
              }`}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="h-96 rounded-card border border-white/[0.08] bg-navy-850/60 animate-pulse" />
      ) : activeTab === 'workbench' ? (
        /* THREE-PANEL WORKBENCH */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT PANEL: 8 Prompt Modules */}
          <SurfaceCard className="xl:col-span-3 p-4 space-y-2">
            <p className="px-2 pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted border-b border-white/[0.08]">
              Prompt Modules ({modules.length})
            </p>
            <div className="space-y-1.5">
              {modules.map((mod) => {
                const selected = mod.id === currentModule?.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => selectModuleSafely(mod.id)}
                    className={`w-full text-left rounded-btn px-3 py-2.5 border transition-colors cursor-pointer ${
                      selected
                        ? 'border-cyan-electric/45 bg-cyan-electric/[0.10] text-ink-primary'
                        : 'border-transparent hover:bg-white/[0.03] text-ink-secondary'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate">
                        {mod.sort_order}. {mod.name}
                      </span>
                      <span className="font-mono text-[11px] text-lime-signal shrink-0">
                        {mod.active_version?.version_tag ?? 'v1.0.0'}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-ink-muted">
                      {mod.versions.length} version{mod.versions.length === 1 ? '' : 's'}
                    </p>
                  </button>
                );
              })}
            </div>
          </SurfaceCard>

          {/* CENTER PANEL: Prompt Editor + Version History */}
          <div className="xl:col-span-5 space-y-5">
            {currentModule && (
              <SurfaceCard accent="cyan" className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-[21px] font-bold text-ink-primary">
                      {currentModule.name}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                      {currentModule.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] px-2.5 py-1 rounded border border-lime-signal/35 bg-lime-signal/10 text-lime-signal">
                      {currentVersion?.version_tag}
                    </span>
                    {hasUnsavedChanges && (
                      <span className="font-mono text-[11px] uppercase px-2 py-1 rounded border border-amber-400/40 bg-amber-500/15 text-amber-300">
                        Unsaved Edits
                      </span>
                    )}
                  </div>
                </div>

                <form onSubmit={handleSaveNewVersion} className="space-y-4">
                  <div>
                    <textarea
                      rows={12}
                      aria-label="Prompt template content"
                      readOnly={!isAdmin}
                      value={editorContent}
                      onChange={(e) => setEditorContent(e.target.value)}
                      className="w-full rounded-btn border border-white/15 bg-navy-950 p-4 font-mono text-[13px] leading-[1.65] text-ink-primary focus:border-cyan-electric/65 focus:outline-none read-only:opacity-85"
                    />
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-ink-muted">
                      <span>{editorContent.split('\n').length} lines</span>
                      <span>{editorContent.length} chars</span>
                    </div>
                  </div>

                  {isAdmin ? (
                    <div className="space-y-3 pt-3 border-t border-white/[0.08]">
                      <input
                        type="text"
                        value={changeDescription}
                        onChange={(e) => setChangeDescription(e.target.value)}
                        placeholder="Change description (required for audit log)..."
                        className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-subtle focus:border-lime-signal/70 focus:outline-none"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activateOnSave}
                            onChange={(e) => setActivateOnSave(e.target.checked)}
                            className="accent-lime-signal"
                          />
                          <span>Activate new version immediately</span>
                        </label>

                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          disabled={savingVersion || !hasUnsavedChanges}
                        >
                          <Save size={14} aria-hidden="true" />
                          <span>{savingVersion ? 'Saving...' : 'Save as New Version'}</span>
                        </Button>
                      </div>

                      {saveError && (
                        <p role="alert" className="text-xs text-red-300">
                          {saveError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-muted border-t border-white/[0.08] pt-3">
                      Only Administrators can publish or roll back global prompt versions. Analysts may inspect all versions and run sandbox tests.
                    </p>
                  )}
                </form>
              </SurfaceCard>
            )}

            {/* Version History */}
            {currentModule && (
              <SurfaceCard className="p-5 space-y-3">
                <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-wider text-cyan-electric">
                  <History size={15} aria-hidden="true" />
                  <span>Version History ({currentModule.versions.length})</span>
                </div>

                <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                  {currentModule.versions.map((ver) => (
                    <div
                      key={ver.id}
                      className={`rounded-btn border p-3.5 space-y-1.5 ${
                        ver.id === currentVersion?.id
                          ? 'border-cyan-electric/45 bg-cyan-electric/[0.06]'
                          : 'border-white/[0.08] bg-navy-950/65'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedVersionId(ver.id)}
                            className="font-mono text-xs font-semibold text-ink-primary hover:text-cyan-electric cursor-pointer"
                          >
                            {ver.version_tag}
                          </button>
                          {ver.is_active && (
                            <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-lime-signal/15 border border-lime-signal/35 text-lime-signal">
                              Active
                            </span>
                          )}
                          {ver.rolled_back_from_id && (
                            <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-white/5 text-ink-muted">
                              Rollback
                            </span>
                          )}
                        </div>

                        {isAdmin && !ver.is_active && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleActivateVersion(ver.id)}
                              className="font-mono text-[11px] text-cyan-electric hover:text-lime-signal cursor-pointer"
                            >
                              Activate
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRollback(ver.id, ver.version_tag)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-secondary hover:text-lime-signal cursor-pointer"
                            >
                              <RotateCcw size={11} />
                              <span>Restore</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <p className="text-xs text-ink-secondary">{ver.change_description}</p>
                      <p className="font-mono text-[11px] text-ink-muted">
                        {ver.created_by?.full_name ?? 'System'} · {formatTimestamp(ver.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            )}
          </div>

          {/* RIGHT PANEL: Test Configuration & Output */}
          <div className="xl:col-span-4 space-y-5">
            <SurfaceCard accent="lime" className="p-5 space-y-4">
              <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-lime-signal">
                Test Configuration (Groq)
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Sample Alert
                  </label>
                  <select
                    value={testAlertId}
                    onChange={(e) => setTestAlertId(e.target.value)}
                    className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2 text-xs text-ink-primary"
                  >
                    <option value="">Curated Synthetic Sample #1</option>
                    {alerts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.alert_code} · {a.title.slice(0, 48)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Authorized Asset Context Override
                  </label>
                  <select
                    value={testAssetId}
                    onChange={(e) => setTestAssetId(e.target.value)}
                    className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2 text-xs text-ink-primary"
                  >
                    <option value="">Use alert&apos;s linked asset</option>
                    {assets.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.asset_code} · {asset.name}
                      </option>
                    ))}
                  </select>
                </div>

                {isAdmin && hasUnsavedChanges && (
                  <label className="inline-flex items-center gap-2 text-xs text-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useUnsavedDraft}
                      onChange={(e) => setUseUnsavedDraft(e.target.checked)}
                      className="accent-lime-signal"
                    />
                    <span>Test with unsaved editor draft</span>
                  </label>
                )}
              </div>

              <Button
                variant="primary"
                size="md"
                className="w-full"
                disabled={runningTest}
                onClick={() => void handleRunTest()}
              >
                <Play size={15} aria-hidden="true" />
                <span>{runningTest ? 'Executing Groq Test...' : 'Run Prompt Test'}</span>
              </Button>

              {testError && (
                <div
                  role="alert"
                  className="rounded-btn border border-severity-critical/40 bg-severity-critical/10 p-3 text-xs text-red-200 flex items-start gap-2"
                >
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-severity-critical" />
                  <span>{testError}</span>
                </div>
              )}

              {latestTestRun && (
                <div className="pt-3 border-t border-white/[0.08] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] uppercase text-cyan-electric">
                      {latestTestRun.provider.toUpperCase()} · {latestTestRun.model_name}
                    </span>
                    <span
                      className={`font-mono text-[11px] uppercase ${
                        latestTestRun.validation_passed ? 'text-lime-signal' : 'text-amber-300'
                      }`}
                    >
                      {latestTestRun.validation_passed ? 'Schema & Evidence Valid' : 'Flagged Claims'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-3 font-mono text-[11px] text-ink-muted">
                    {latestTestRun.latency_ms !== null && <span>{latestTestRun.latency_ms} ms</span>}
                    {latestTestRun.token_usage && (
                      <span>{latestTestRun.token_usage.total_tokens} tokens</span>
                    )}
                  </div>

                  {latestTestRun.structured_output && (
                    <div className="space-y-2 rounded-btn border border-white/[0.08] bg-navy-950/80 p-3.5 text-xs">
                      <p className="text-ink-primary leading-relaxed">
                        {latestTestRun.structured_output.executive_summary}
                      </p>
                      <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] font-mono text-[11px] text-ink-muted">
                        <span>
                          Risk: {latestTestRun.structured_output.risk_assessment.suggested_risk}
                        </span>
                        <span>
                          Evidence: {latestTestRun.structured_output.observed_evidence.length} · Steps:{' '}
                          {latestTestRun.structured_output.recommended_steps.length}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </SurfaceCard>

            {/* Recent Test History */}
            <SurfaceCard className="p-5 space-y-3">
              <p className="font-mono text-[12px] uppercase tracking-wider text-ink-muted">
                Recent Test History ({testRuns.length})
              </p>
              {testRuns.length === 0 ? (
                <p className="text-xs text-ink-muted">No prompt test runs recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                  {testRuns.slice(0, 8).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setLatestTestRun(r)}
                      className="w-full text-left rounded-btn border border-white/[0.07] bg-navy-950/60 p-3 hover:border-cyan-electric/35 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="text-cyan-electric truncate">{r.prompt_version_tag}</span>
                        <span
                          className={
                            r.status === 'COMPLETED' ? 'text-lime-signal' : 'text-severity-critical'
                          }
                        >
                          {r.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-secondary truncate">{r.sample_label}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-ink-muted">
                        {r.model_name} · {formatRelativeTime(r.created_at)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </SurfaceCard>
          </div>
        </div>
      ) : activeTab === 'compare' ? (
        /* COMPARE VERSIONS TAB */
        <div className="space-y-6">
          <SurfaceCard className="p-6 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Prompt Module
                </label>
                <select
                  value={cmpModuleId ?? ''}
                  onChange={(e) => setCmpModuleId(Number(e.target.value))}
                  className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-sm text-ink-primary"
                >
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.versions.length}v)
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Version A
                </label>
                <select
                  value={cmpVersionA ?? ''}
                  onChange={(e) => setCmpVersionA(Number(e.target.value))}
                  className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 font-mono text-xs text-ink-primary"
                >
                  {cmpModule?.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.version_tag}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Version B
                </label>
                <select
                  value={cmpVersionB ?? ''}
                  onChange={(e) => setCmpVersionB(Number(e.target.value))}
                  className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 font-mono text-xs text-ink-primary"
                >
                  {cmpModule?.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.version_tag}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Sample Alert
                </label>
                <select
                  value={cmpAlertId}
                  onChange={(e) => setCmpAlertId(e.target.value)}
                  className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2.5 text-xs text-ink-primary"
                >
                  <option value="">Curated Synthetic Sample #1</option>
                  {alerts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.alert_code} · {a.title.slice(0, 42)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={runningCompare}
                  onClick={() => void handleRunCompare()}
                >
                  <GitCompare size={15} />
                  <span>{runningCompare ? 'Running...' : 'Compare'}</span>
                </Button>
              </div>
            </div>

            {compareError && (
              <p
                role="alert"
                className="rounded-btn border border-severity-critical/40 bg-severity-critical/10 px-4 py-3 text-sm text-red-200"
              >
                {compareError}
              </p>
            )}
          </SurfaceCard>

          {comparison && (
            <div className="space-y-5">
              {/* Diff Summary Ribbon */}
              <SurfaceCard accent="cyan" className="p-5 grid grid-cols-2 sm:grid-cols-5 gap-4 font-mono text-xs">
                <div>
                  <span className="text-ink-muted block">Executive Summary</span>
                  <span className="text-ink-primary font-semibold">
                    {comparison.diff_summary.summary_changed ? 'Changed' : 'Identical'}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">Evidence Items</span>
                  <span className="text-cyan-electric font-semibold">
                    {comparison.diff_summary.evidence_count_a} vs {comparison.diff_summary.evidence_count_b}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">Hypotheses</span>
                  <span className="text-cyan-electric font-semibold">
                    {comparison.diff_summary.hypotheses_count_a} vs {comparison.diff_summary.hypotheses_count_b}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">Suggested Risk</span>
                  <span className="text-lime-signal font-semibold">
                    {comparison.diff_summary.risk_a ?? '—'} → {comparison.diff_summary.risk_b ?? '—'}
                  </span>
                </div>
                <div>
                  <span className="text-ink-muted block">Latency Delta</span>
                  <span className="text-ink-primary font-semibold">
                    {comparison.diff_summary.latency_delta_ms !== null
                      ? `${comparison.diff_summary.latency_delta_ms >= 0 ? '+' : ''}${comparison.diff_summary.latency_delta_ms} ms`
                      : 'N/A'}
                  </span>
                </div>
              </SurfaceCard>

              {/* Side-by-Side Comparison Panels */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {[
                  { label: `Version A · ${comparison.version_a_tag}`, run: comparison.run_a, accent: 'cyan' as const },
                  { label: `Version B · ${comparison.version_b_tag}`, run: comparison.run_b, accent: 'lime' as const },
                ].map(({ label, run, accent }) => (
                  <SurfaceCard key={label} accent={accent} className="p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                      <h3 className="font-display text-lg font-bold text-ink-primary">{label}</h3>
                      <div className="flex items-center gap-3 font-mono text-[11px] text-ink-muted">
                        {run.latency_ms !== null && <span>{run.latency_ms} ms</span>}
                        {run.token_usage && <span>{run.token_usage.total_tokens} tok</span>}
                        <span className={run.validation_passed ? 'text-lime-signal' : 'text-amber-300'}>
                          {run.validation_passed ? 'Valid' : 'Flagged'}
                        </span>
                      </div>
                    </div>

                    {run.structured_output ? (
                      <div className="space-y-4 text-sm">
                        <div>
                          <p className="font-mono text-[11px] uppercase text-ink-muted mb-1">
                            Executive Summary
                          </p>
                          <p className="text-ink-primary leading-relaxed">
                            {run.structured_output.executive_summary}
                          </p>
                        </div>

                        <div>
                          <p className="font-mono text-[11px] uppercase text-ink-muted mb-1.5">
                            Observed Evidence ({run.structured_output.observed_evidence.length})
                          </p>
                          <ul className="space-y-1.5 text-xs text-ink-secondary">
                            {run.structured_output.observed_evidence.map((ev, i) => (
                              <li key={i}>
                                <code className="text-cyan-electric">{ev.source_field}</code>: {ev.description}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <p className="font-mono text-[11px] uppercase text-ink-muted mb-1.5">
                            Hypotheses ({run.structured_output.possible_explanations.length})
                          </p>
                          <ul className="space-y-1 text-xs text-ink-secondary">
                            {run.structured_output.possible_explanations.map((h, i) => (
                              <li key={i}>• [{h.likelihood}] {h.hypothesis}</li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <p className="font-mono text-[11px] uppercase text-ink-muted mb-1.5">
                            Recommended Steps ({run.structured_output.recommended_steps.length})
                          </p>
                          <ol className="space-y-1 text-xs text-ink-secondary">
                            {run.structured_output.recommended_steps.map((s) => (
                              <li key={s.step_number}>
                                {s.step_number}. {s.action}
                              </li>
                            ))}
                          </ol>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-red-200">{run.error_message}</p>
                    )}
                  </SurfaceCard>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* EVALUATION SUITE TAB */
        <div className="space-y-6">
          <SurfaceCard accent="cyan" className="p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-[22px] font-bold text-ink-primary">
                  Curated Synthetic Evaluation Suite ({evalDataset.length} Benchmarks)
                </h2>
                <p className="text-sm text-ink-secondary">
                  Measurements are computed strictly from actual Groq responses on this curated test dataset—not universal AI accuracy guarantees.
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                disabled={runningEval}
                onClick={() => void handleRunEvaluation()}
              >
                <BarChart2 size={16} aria-hidden="true" />
                <span>{runningEval ? 'Running 4-Sample Eval...' : 'Run Evaluation Suite'}</span>
              </Button>
            </div>

            {evalError && (
              <div
                role="alert"
                className="rounded-btn border border-severity-critical/40 bg-severity-critical/10 px-4 py-3 text-sm text-red-200"
              >
                {evalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              {evalDataset.map((s) => (
                <div
                  key={s.sample_id}
                  className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-cyan-electric">{s.sample_id}</span>
                    <SeverityBadge severity={s.severity} className="text-[10px] px-1.5 py-0.5" />
                  </div>
                  <p className="text-xs font-medium text-ink-primary">{s.label}</p>
                  <p className="font-mono text-[10px] text-ink-muted">
                    {s.prompt_injection_flagged ? 'Prompt-injection test' : s.has_asset ? 'Linked asset' : 'Unlinked asset test'}
                  </p>
                </div>
              ))}
            </div>
          </SurfaceCard>

          {activeEval && (
            <div className="space-y-5">
              {/* 8 Measured Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  ['Evidence Accuracy', `${Math.round(activeEval.metrics.evidence_accuracy * 100)}%`],
                  ['Unsupported-Claim Rate', `${Math.round(activeEval.metrics.unsupported_claim_rate * 100)}%`],
                  ['Hypothesis Separation', `${Math.round(activeEval.metrics.hypothesis_separation * 100)}%`],
                  ['Schema Validity', `${Math.round(activeEval.metrics.schema_validity * 100)}%`],
                  ['Completeness', `${Math.round(activeEval.metrics.completeness * 100)}%`],
                  ['Readability', `${Math.round(activeEval.metrics.readability * 100)}%`],
                  ['Consistency', `${Math.round(activeEval.metrics.consistency * 100)}%`],
                  [
                    'Avg Processing Time',
                    activeEval.metrics.avg_processing_ms !== null
                      ? `${activeEval.metrics.avg_processing_ms} ms`
                      : 'N/A',
                  ],
                ].map(([label, val]) => (
                  <SurfaceCard key={label} className="p-4">
                    <span className="block font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      {label}
                    </span>
                    <span className="mt-2 block font-display text-2xl font-bold text-ink-primary">
                      {val}
                    </span>
                  </SurfaceCard>
                ))}
              </div>

              {/* Per-Sample Results */}
              <SurfaceCard className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold text-ink-primary">
                    Individual Test Results ({activeEval.prompt_version_tag})
                  </h3>
                  <span className="font-mono text-xs text-ink-muted">
                    {activeEval.provider.toUpperCase()} · {activeEval.model_name} ·{' '}
                    {formatTimestamp(activeEval.created_at)}
                  </span>
                </div>

                <div className="space-y-3">
                  {activeEval.results.map((r) => (
                    <div
                      key={r.sample_id}
                      className="rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-cyan-electric">{r.sample_id}</span>
                          <span className="text-sm font-medium text-ink-primary">{r.label}</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          {r.evidence_verified ? (
                            <span className="inline-flex items-center gap-1 text-lime-signal">
                              <CheckCircle2 size={13} />
                              Evidence OK
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <ShieldAlert size={13} />
                              Flagged
                            </span>
                          )}
                          {r.latency_ms !== undefined && (
                            <span className="text-ink-muted">{r.latency_ms} ms</span>
                          )}
                        </div>
                      </div>
                      {r.executive_summary && (
                        <p className="text-xs leading-relaxed text-ink-secondary">
                          {r.executive_summary}
                        </p>
                      )}
                      {r.error_message && (
                        <p className="text-xs text-red-300">{r.error_message}</p>
                      )}
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            </div>
          )}

          {evalRuns.length > 1 && (
            <SurfaceCard className="p-5 space-y-2">
              <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
                Past Evaluation Runs ({evalRuns.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {evalRuns.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => setActiveEval(run)}
                    className={`rounded-btn border px-3 py-1.5 font-mono text-xs cursor-pointer ${
                      activeEval?.id === run.id
                        ? 'border-lime-signal bg-lime-signal/10 text-lime-signal'
                        : 'border-white/10 bg-navy-950/60 text-ink-secondary hover:border-cyan-electric/40'
                    }`}
                  >
                    Run #{run.id} · {run.prompt_version_tag} ({Math.round(run.metrics.evidence_accuracy * 100)}%)
                  </button>
                ))}
              </div>
            </SurfaceCard>
          )}
        </div>
      )}
    </div>
  );
}
