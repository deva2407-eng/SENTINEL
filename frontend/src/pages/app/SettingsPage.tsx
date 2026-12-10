import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileUp,
  FlaskConical,
  GitBranch,
  History,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Trash2,
  Users,
  Volume2,
  XCircle,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SectionKicker } from '../../components/ui/SectionKicker';
import { SeverityBadge } from '../../components/ui/SeverityBadge';
import { SurfaceCard } from '../../components/ui/SurfaceCard';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { useSound } from '../../context/SoundContext';
import { apiRequest, ApiError, formatTimestamp } from '../../services/api';
import type { PromptModuleItem, SeverityLevel, UserRole, UserSummary } from '../../types/sentinel';

type SectionKey =
  | 'workspace'
  | 'users'
  | 'ingestion'
  | 'severity'
  | 'routing'
  | 'ai'
  | 'prompts'
  | 'protection'
  | 'audit';

interface WorkspaceSettingsData {
  workspace_name: string;
  organization_name: string;
  environment_label: string;
  timezone: string;
  default_alert_page_size: number;
  analysts_can_view_reports: boolean;
  max_import_batch_size: number;
  allow_synthetic_generation: boolean;
  require_json_preview: boolean;
  redaction_enabled: boolean;
  redact_passwords: boolean;
  redact_tokens_jwt: boolean;
  redact_api_keys: boolean;
  redact_cookies_sessions: boolean;
  redact_inline_secrets: boolean;
  updated_at: string;
}

interface AdminUserRow extends UserSummary {
  created_at: string;
}

interface IngestionData {
  settings: {
    max_import_batch_size: number;
    allow_synthetic_generation: boolean;
    require_json_preview: boolean;
  };
  stats: {
    total_alerts: number;
    json_imported: number;
    synthetic_alerts: number;
    prompt_injection_flagged: number;
    unlinked_assets: number;
  };
  validation_guards: string[];
}

interface SeverityRuleRow {
  id: number;
  name: string;
  category_pattern: string;
  asset_criticality: 'ANY' | SeverityLevel;
  target_severity: SeverityLevel;
  priority: number;
  is_active: boolean;
  description: string | null;
}

interface RoutingRuleRow {
  id: number;
  name: string;
  category_pattern: string;
  min_severity: SeverityLevel;
  responsible_team: string;
  default_assignee_id: number | null;
  default_assignee_name: string | null;
  priority: number;
  is_active: boolean;
}

interface AIConfigData {
  provider: string;
  model_name: string;
  env_default_model: string;
  model_override: string | null;
  timeout_seconds: number;
  max_retries: number;
  api_key_configured: boolean;
  key_storage_notice: string;
  prompt_modules_count: number;
  completed_analyses: number;
  failed_analyses: number;
}

interface DataProtectionData {
  settings: {
    redaction_enabled: boolean;
    redact_passwords: boolean;
    redact_tokens_jwt: boolean;
    redact_api_keys: boolean;
    redact_cookies_sessions: boolean;
    redact_inline_secrets: boolean;
  };
  total_secrets_redacted: number;
  categories: { key: string; label: string; description: string }[];
  preservation_guarantee: string;
}

interface AuditResponse {
  items: {
    id: number;
    action: string;
    entity_type: string;
    entity_id: string | null;
    details: Record<string, unknown>;
    ip_address: string | null;
    actor: { id: number; full_name: string; username: string; role: UserRole } | null;
    created_at: string;
  }[];
  total: number;
  page: number;
  total_pages: number;
  available_actions: string[];
  available_entity_types: string[];
}

const ADMIN_SECTIONS: { key: SectionKey; label: string; Icon: typeof Building2 }[] = [
  { key: 'workspace', label: 'Workspace', Icon: Building2 },
  { key: 'users', label: 'Users & Roles', Icon: Users },
  { key: 'ingestion', label: 'Alert Ingestion', Icon: FileUp },
  { key: 'severity', label: 'Severity Rules', Icon: Sliders },
  { key: 'routing', label: 'Ownership & Routing', Icon: GitBranch },
  { key: 'ai', label: 'AI Configuration', Icon: Cpu },
  { key: 'prompts', label: 'Prompt Engineering', Icon: FlaskConical },
  { key: 'protection', label: 'Data Protection', Icon: ShieldCheck },
  { key: 'audit', label: 'Audit History', Icon: History },
];

export function SettingsPage() {
  const { user, isAdmin } = useAuth();
  const { pushToast } = useNotifications();
  const { setSettingsOpen: openSoundModal } = useSound();

  const [activeSection, setActiveSection] = useState<SectionKey>('workspace');
  const [analystWorkspace, setAnalystWorkspace] = useState<{
    workspace_name: string;
    organization_name: string;
    environment_label: string;
    timezone: string;
    analysts_can_view_reports: boolean;
    allow_synthetic_generation: boolean;
  } | null>(null);

  // Admin Data States
  const [workspace, setWorkspace] = useState<WorkspaceSettingsData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [ingestion, setIngestion] = useState<IngestionData | null>(null);
  const [severityRules, setSeverityRules] = useState<SeverityRuleRow[]>([]);
  const [routingRules, setRoutingRules] = useState<RoutingRuleRow[]>([]);
  const [aiConfig, setAiConfig] = useState<AIConfigData | null>(null);
  const [promptModules, setPromptModules] = useState<PromptModuleItem[]>([]);
  const [dataProtection, setDataProtection] = useState<DataProtectionData | null>(null);
  const [audit, setAudit] = useState<AuditResponse | null>(null);

  const [saving, setSaving] = useState(false);

  // AI Connection Test State
  const [aiModelInput, setAiModelInput] = useState('');
  const [aiTimeoutInput, setAiTimeoutInput] = useState(45);
  const [aiRetriesInput, setAiRetriesInput] = useState(2);
  const [testingGroq, setTestingGroq] = useState(false);
  const [groqTestResult, setGroqTestResult] = useState<{
    ok: boolean;
    message: string;
    latency_ms: number | null;
  } | null>(null);

  // Modals: Create User, Severity Rule, Routing Rule
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    full_name: '',
    username: '',
    email: '',
    password: '',
    role: 'ANALYST' as UserRole,
    department: 'Security Operations',
    job_title: 'Security Analyst',
  });
  const [userError, setUserError] = useState('');

  const [newSevRuleOpen, setNewSevRuleOpen] = useState(false);
  const [newSevRule, setNewSevRule] = useState({
    name: '',
    category_pattern: '',
    asset_criticality: 'ANY' as 'ANY' | SeverityLevel,
    target_severity: 'HIGH' as SeverityLevel,
    priority: 50,
    description: '',
  });

  const [newRouteOpen, setNewRouteOpen] = useState(false);
  const [newRoute, setNewRoute] = useState({
    name: '',
    category_pattern: '',
    min_severity: 'LOW' as SeverityLevel,
    responsible_team: '',
    default_assignee_id: '',
    priority: 50,
  });

  // Audit Filters
  const [auditSearch, setAuditSearch] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [auditEntity, setAuditEntity] = useState('');
  const [auditPage, setAuditPage] = useState(1);

  const loadAudit = useCallback(async () => {
    if (!isAdmin) return;
    const params = new URLSearchParams();
    if (auditSearch.trim()) params.set('search', auditSearch.trim());
    if (auditAction) params.set('action', auditAction);
    if (auditEntity) params.set('entity_type', auditEntity);
    params.set('page', String(auditPage));
    params.set('page_size', '15');
    try {
      const res = await apiRequest<AuditResponse>(`/api/admin/audit?${params.toString()}`);
      setAudit(res);
    } catch {
      // Handled silently
    }
  }, [isAdmin, auditSearch, auditAction, auditEntity, auditPage]);

  const loadAdminSection = useCallback(async () => {
    if (!isAdmin) {
      const ctx = await apiRequest<{
        workspace_name: string;
        organization_name: string;
        environment_label: string;
        timezone: string;
        analysts_can_view_reports: boolean;
        allow_synthetic_generation: boolean;
      }>('/api/workspace/context').catch(() => null);
      setAnalystWorkspace(ctx);
      return;
    }

    try {
      const [wsRes, usersRes, ingRes, sevRes, routeRes, aiRes, modRes, dpRes] =
        await Promise.all([
          apiRequest<{ workspace: WorkspaceSettingsData }>('/api/admin/workspace'),
          apiRequest<{ users: AdminUserRow[] }>('/api/admin/users'),
          apiRequest<IngestionData>('/api/admin/ingestion'),
          apiRequest<{ rules: SeverityRuleRow[] }>('/api/admin/severity-rules'),
          apiRequest<{ routes: RoutingRuleRow[] }>('/api/admin/routing-rules'),
          apiRequest<AIConfigData>('/api/admin/ai-config'),
          apiRequest<{ modules: PromptModuleItem[] }>('/api/prompts/modules'),
          apiRequest<DataProtectionData>('/api/admin/data-protection'),
        ]);
      setWorkspace(wsRes.workspace);
      setUsers(usersRes.users);
      setIngestion(ingRes);
      setSeverityRules(sevRes.rules);
      setRoutingRules(routeRes.routes);
      setAiConfig(aiRes);
      setAiModelInput(aiRes.model_name);
      setAiTimeoutInput(aiRes.timeout_seconds);
      setAiRetriesInput(aiRes.max_retries);
      setPromptModules(modRes.modules);
      setDataProtection(dpRes);
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Unable to load administration settings',
        description: err instanceof ApiError ? err.message : undefined,
      });
    }
  }, [isAdmin, pushToast]);

  useEffect(() => {
    void loadAdminSection();
  }, [loadAdminSection]);

  useEffect(() => {
    if (isAdmin && activeSection === 'audit') {
      const timer = window.setTimeout(() => void loadAudit(), 160);
      return () => window.clearTimeout(timer);
    }
  }, [isAdmin, activeSection, loadAudit]);

  async function saveWorkspacePatch(patch: Partial<WorkspaceSettingsData>, successTitle: string) {
    setSaving(true);
    try {
      const res = await apiRequest<{ workspace: WorkspaceSettingsData }>('/api/admin/workspace', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setWorkspace(res.workspace);
      pushToast({ tone: 'success', title: successTitle });
      await loadAdminSection();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Save failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateUser(event: FormEvent) {
    event.preventDefault();
    setUserError('');
    setSaving(true);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(newUser),
      });
      setCreateUserOpen(false);
      setNewUser({
        full_name: '',
        username: '',
        email: '',
        password: '',
        role: 'ANALYST',
        department: 'Security Operations',
        job_title: 'Security Analyst',
      });
      pushToast({ tone: 'success', title: 'User account created and audited' });
      await loadAdminSection();
    } catch (err) {
      setUserError(err instanceof ApiError ? err.message : 'Unable to create user.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateUser(target: AdminUserRow, patch: Record<string, unknown>) {
    try {
      await apiRequest(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast({ tone: 'success', title: `Updated ${target.full_name}` });
      await loadAdminSection();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'User update rejected',
        description: err instanceof ApiError ? err.message : undefined,
      });
    }
  }

  async function handleCreateSeverityRule(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/severity-rules', {
        method: 'POST',
        body: JSON.stringify({
          ...newSevRule,
          description: newSevRule.description.trim() || null,
        }),
      });
      setNewSevRuleOpen(false);
      setNewSevRule({
        name: '',
        category_pattern: '',
        asset_criticality: 'ANY',
        target_severity: 'HIGH',
        priority: 50,
        description: '',
      });
      pushToast({ tone: 'success', title: 'Severity rule added' });
      await loadAdminSection();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Could not create rule',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSeverityRule(rule: SeverityRuleRow) {
    if (!window.confirm(`Delete severity rule "${rule.name}"? This action is audited.`)) return;
    await apiRequest(`/api/admin/severity-rules/${rule.id}`, { method: 'DELETE' });
    pushToast({ tone: 'success', title: 'Severity rule deleted' });
    await loadAdminSection();
  }

  async function handleCreateRoute(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/admin/routing-rules', {
        method: 'POST',
        body: JSON.stringify({
          name: newRoute.name,
          category_pattern: newRoute.category_pattern,
          min_severity: newRoute.min_severity,
          responsible_team: newRoute.responsible_team,
          default_assignee_id: newRoute.default_assignee_id ? Number(newRoute.default_assignee_id) : null,
          priority: newRoute.priority,
        }),
      });
      setNewRouteOpen(false);
      setNewRoute({
        name: '',
        category_pattern: '',
        min_severity: 'LOW',
        responsible_team: '',
        default_assignee_id: '',
        priority: 50,
      });
      pushToast({ tone: 'success', title: 'Ownership routing policy added' });
      await loadAdminSection();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Could not add routing policy',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRoute(route: RoutingRuleRow) {
    if (!window.confirm(`Delete routing policy "${route.name}"?`)) return;
    await apiRequest(`/api/admin/routing-rules/${route.id}`, { method: 'DELETE' });
    pushToast({ tone: 'success', title: 'Routing policy deleted' });
    await loadAdminSection();
  }

  async function handleSaveAiConfig(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setGroqTestResult(null);
    try {
      const updated = await apiRequest<AIConfigData>('/api/admin/ai-config', {
        method: 'PATCH',
        body: JSON.stringify({
          groq_model: aiModelInput.trim(),
          ai_timeout_seconds: aiTimeoutInput,
          ai_max_retries: aiRetriesInput,
        }),
      });
      setAiConfig(updated);
      pushToast({ tone: 'success', title: 'Groq AI configuration saved' });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'AI configuration update failed',
        description: err instanceof ApiError ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestGroq() {
    setTestingGroq(true);
    setGroqTestResult(null);
    try {
      const res = await apiRequest<{ ok: boolean; message: string; latency_ms: number | null }>(
        '/api/admin/ai-config/test',
        { method: 'POST' }
      );
      setGroqTestResult(res);
      pushToast({
        tone: res.ok ? 'success' : 'error',
        title: res.ok ? 'Groq API connection verified' : 'Groq connection check failed',
        description: res.message,
      });
    } catch (err) {
      setGroqTestResult({
        ok: false,
        message: err instanceof ApiError ? err.message : 'Unable to reach Groq test endpoint.',
        latency_ms: null,
      });
    } finally {
      setTestingGroq(false);
    }
  }

  // --- ANALYST VIEW (Backend-Enforced Non-Admin View) ---
  if (!isAdmin) {
    return (
      <div className="space-y-6 animate-sentinel-fade-up max-w-3xl">
        <div>
          <SectionKicker label="ROLE-SCOPED PREFERENCES" accent="cyan" className="mb-2" />
          <h1 className="font-display text-[32px] font-bold text-ink-primary">
            Settings
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Global workspace, user, routing, AI model, and audit administration require Administrator authorization (enforced server-side).
          </p>
        </div>

        <SurfaceCard accent="cyan" className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Lock size={18} className="text-cyan-electric" />
            <h2 className="font-display text-lg font-semibold text-ink-primary">
              Signed in as {user?.full_name} (Analyst)
            </h2>
          </div>

          {analystWorkspace && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-2 border-t border-white/[0.08]">
              <div>
                <dt className="font-mono text-xs text-ink-muted">Workspace</dt>
                <dd className="text-ink-primary mt-0.5">{analystWorkspace.workspace_name}</dd>
              </div>
              <div>
                <dt className="font-mono text-xs text-ink-muted">Organization</dt>
                <dd className="text-ink-primary mt-0.5">{analystWorkspace.organization_name}</dd>
              </div>
              <div>
                <dt className="font-mono text-xs text-ink-muted">Timezone</dt>
                <dd className="font-mono text-xs text-ink-primary mt-0.5">{analystWorkspace.timezone}</dd>
              </div>
              <div>
                <dt className="font-mono text-xs text-ink-muted">Reports Access</dt>
                <dd className="text-ink-primary mt-0.5">
                  {analystWorkspace.analysts_can_view_reports ? 'Permitted' : 'Admin Only'}
                </dd>
              </div>
            </dl>
          )}

          <div className="pt-4 border-t border-white/[0.08] flex flex-wrap gap-3">
            <Button variant="primary" size="sm" onClick={() => openSoundModal(true)}>
              <Volume2 size={15} />
              <span>Personal Alert Sound Preferences</span>
            </Button>
            <Link to="/app/prompt-lab">
              <Button variant="secondary" size="sm">
                <FlaskConical size={15} />
                <span>Inspect Prompt Modules (Read-Only)</span>
              </Button>
            </Link>
          </div>
        </SurfaceCard>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-sentinel-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <SectionKicker label="ADMINISTRATOR CONTROL PLANE" accent="lime" className="mb-2" />
          <h1 className="font-display text-[32px] sm:text-[36px] font-bold tracking-[-0.03em] text-ink-primary">
            Settings &amp; Administration
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            All configuration changes are strictly restricted to Administrators on the backend and recorded in the immutable Audit History.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={() => openSoundModal(true)}>
          <Volume2 size={15} />
          <span>Workspace Sound Policy</span>
        </Button>
      </div>

      {/* Modular 2-Column Settings Shell */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Section Navigation */}
        <SurfaceCard className="lg:col-span-3 p-3 space-y-1">
          {ADMIN_SECTIONS.map(({ key, label, Icon }) => {
            const active = activeSection === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveSection(key)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-btn text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-electric/[0.12] border border-cyan-electric/35 text-ink-primary'
                    : 'border border-transparent text-ink-secondary hover:text-ink-primary hover:bg-white/[0.03]'
                }`}
              >
                <Icon
                  size={16}
                  className={active ? 'text-lime-signal shrink-0' : 'text-ink-muted shrink-0'}
                />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </SurfaceCard>

        {/* Active Section Panel */}
        <div className="lg:col-span-9 space-y-5">
          {/* 1. WORKSPACE */}
          {activeSection === 'workspace' && workspace && (
            <SurfaceCard accent="cyan" className="p-6 sm:p-7 space-y-6">
              <div>
                <h2 className="font-display text-[22px] font-bold text-ink-primary">
                  Workspace &amp; Organization
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  General operational identity and analyst reporting visibility.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveWorkspacePatch(
                    {
                      workspace_name: workspace.workspace_name,
                      organization_name: workspace.organization_name,
                      environment_label: workspace.environment_label,
                      timezone: workspace.timezone,
                      default_alert_page_size: workspace.default_alert_page_size,
                      analysts_can_view_reports: workspace.analysts_can_view_reports,
                    },
                    'Workspace configuration saved'
                  );
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-ink-primary mb-1.5">
                      Workspace Name
                    </label>
                    <input
                      value={workspace.workspace_name}
                      onChange={(e) =>
                        setWorkspace({ ...workspace, workspace_name: e.target.value })
                      }
                      className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-ink-primary mb-1.5">
                      Organization Name
                    </label>
                    <input
                      value={workspace.organization_name}
                      onChange={(e) =>
                        setWorkspace({ ...workspace, organization_name: e.target.value })
                      }
                      className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-ink-primary mb-1.5">
                      Environment Label
                    </label>
                    <input
                      value={workspace.environment_label}
                      onChange={(e) =>
                        setWorkspace({ ...workspace, environment_label: e.target.value })
                      }
                      className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 text-sm text-ink-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-ink-primary mb-1.5">
                      Display Timezone
                    </label>
                    <select
                      value={workspace.timezone}
                      onChange={(e) => setWorkspace({ ...workspace, timezone: e.target.value })}
                      className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-xs text-ink-primary"
                    >
                      {['UTC', 'Asia/Kolkata', 'America/New_York', 'Europe/London', 'Asia/Singapore'].map(
                        (tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-ink-primary mb-1.5">
                      Default Alert Page Size
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={50}
                      value={workspace.default_alert_page_size}
                      onChange={(e) =>
                        setWorkspace({
                          ...workspace,
                          default_alert_page_size: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-sm text-ink-primary"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between gap-4 rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 cursor-pointer">
                  <div>
                    <span className="block text-sm font-medium text-ink-primary">
                      Permit Analysts to view Reports &amp; Intelligence
                    </span>
                    <span className="block text-xs text-ink-secondary mt-0.5">
                      When disabled, the backend enforces HTTP 403 on `/api/reports/*` for Analyst accounts.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={workspace.analysts_can_view_reports}
                    onChange={(e) =>
                      setWorkspace({ ...workspace, analysts_can_view_reports: e.target.checked })
                    }
                    className="w-4 h-4 accent-lime-signal"
                  />
                </label>

                <div className="flex justify-end pt-2">
                  <Button type="submit" variant="primary" size="md" disabled={saving}>
                    <Save size={15} />
                    <span>{saving ? 'Saving...' : 'Save Workspace Settings'}</span>
                  </Button>
                </div>
              </form>
            </SurfaceCard>
          )}

          {/* 2. USERS & ROLES */}
          {activeSection === 'users' && (
            <SurfaceCard accent="lime" className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-ink-primary">
                    Users &amp; Role Management ({users.length})
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Manage Analyst and Administrator accounts with server-enforced role authorization.
                  </p>
                </div>
                <Button variant="primary" size="sm" onClick={() => setCreateUserOpen(true)}>
                  <Plus size={15} />
                  <span>Create User</span>
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      <th className="py-3 pr-4">User</th>
                      <th className="py-3 px-3">Department</th>
                      <th className="py-3 px-3">Role</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-sm">
                    {users.map((u) => {
                      const isSelf = u.id === user?.id;
                      return (
                        <tr key={u.id}>
                          <td className="py-3.5 pr-4">
                            <p className="font-medium text-ink-primary">
                              {u.full_name} {isSelf && <span className="font-mono text-[11px] text-lime-signal">(You)</span>}
                            </p>
                            <p className="font-mono text-xs text-ink-muted">
                              {u.username} · {u.email}
                            </p>
                          </td>
                          <td className="py-3.5 px-3 text-xs text-ink-secondary">
                            {u.department}
                          </td>
                          <td className="py-3.5 px-3">
                            <select
                              aria-label={`Role for ${u.full_name}`}
                              disabled={isSelf}
                              value={u.role}
                              onChange={(e) =>
                                void handleUpdateUser(u, { role: e.target.value })
                              }
                              className="rounded-btn border border-white/15 bg-navy-950 px-2.5 py-1 font-mono text-xs text-ink-primary disabled:opacity-50"
                            >
                              <option value="ANALYST">ANALYST</option>
                              <option value="ADMIN">ADMIN</option>
                            </select>
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`font-mono text-[11px] uppercase px-2 py-0.5 rounded border ${
                                u.is_active
                                  ? 'border-lime-signal/35 bg-lime-signal/10 text-lime-signal'
                                  : 'border-severity-critical/35 bg-severity-critical/10 text-red-300'
                              }`}
                            >
                              {u.is_active ? 'Active' : 'Deactivated'}
                            </span>
                          </td>
                          <td className="py-3.5 pl-3 text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isSelf}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `${u.is_active ? 'Deactivate' : 'Reactivate'} account for ${u.full_name}?`
                                  )
                                ) {
                                  void handleUpdateUser(u, { is_active: !u.is_active });
                                }
                              }}
                            >
                              {u.is_active ? 'Deactivate' : 'Reactivate'}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SurfaceCard>
          )}

          {/* 3. ALERT INGESTION */}
          {activeSection === 'ingestion' && ingestion && workspace && (
            <SurfaceCard accent="cyan" className="p-6 sm:p-7 space-y-6">
              <div>
                <h2 className="font-display text-[22px] font-bold text-ink-primary">
                  Alert Ingestion Configuration &amp; Status
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Control JSON import limits and synthetic alert generation while preserving original source payloads.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono text-xs">
                {[
                  ['Total Alerts', ingestion.stats.total_alerts],
                  ['JSON Imported', ingestion.stats.json_imported],
                  ['SIMULATED', ingestion.stats.synthetic_alerts],
                  ['Injection Flagged', ingestion.stats.prompt_injection_flagged],
                  ['Unlinked Assets', ingestion.stats.unlinked_assets],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="rounded-btn border border-white/[0.08] bg-navy-950/75 p-3.5"
                  >
                    <span className="block text-[11px] text-ink-muted">{label}</span>
                    <span className="block mt-1 font-display text-xl font-bold text-ink-primary">
                      {val}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <div className="flex items-center justify-between gap-4">
                  <label className="text-sm text-ink-primary">
                    Maximum alerts per JSON upload batch (1–100)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={workspace.max_import_batch_size}
                    onChange={(e) =>
                      setWorkspace({ ...workspace, max_import_batch_size: Number(e.target.value) })
                    }
                    className="w-24 rounded-btn border border-white/15 bg-navy-950 px-3 py-1.5 font-mono text-sm text-ink-primary"
                  />
                </div>

                <label className="flex items-center justify-between gap-4 text-sm text-ink-primary cursor-pointer">
                  <span>Allow Synthetic Alert Generator (always tagged SIMULATED)</span>
                  <input
                    type="checkbox"
                    checked={workspace.allow_synthetic_generation}
                    onChange={(e) =>
                      setWorkspace({ ...workspace, allow_synthetic_generation: e.target.checked })
                    }
                    className="w-4 h-4 accent-lime-signal"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 text-sm text-ink-primary cursor-pointer">
                  <span>Require schema validation preview before JSON import commit</span>
                  <input
                    type="checkbox"
                    checked={workspace.require_json_preview}
                    onChange={(e) =>
                      setWorkspace({ ...workspace, require_json_preview: e.target.checked })
                    }
                    className="w-4 h-4 accent-lime-signal"
                  />
                </label>
              </div>

              <div className="rounded-btn border border-white/[0.08] bg-navy-950/60 p-4 space-y-1.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-cyan-electric">
                  Active Intake Validation Guards
                </p>
                {ingestion.validation_guards.map((g) => (
                  <p key={g} className="text-xs text-ink-secondary">
                    • {g}
                  </p>
                ))}
              </div>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    void saveWorkspacePatch(
                      {
                        max_import_batch_size: workspace.max_import_batch_size,
                        allow_synthetic_generation: workspace.allow_synthetic_generation,
                        require_json_preview: workspace.require_json_preview,
                      },
                      'Ingestion policy updated'
                    )
                  }
                >
                  <Save size={14} />
                  <span>Save Ingestion Policy</span>
                </Button>
              </div>
            </SurfaceCard>
          )}

          {/* 4. SEVERITY RULES */}
          {activeSection === 'severity' && (
            <SurfaceCard accent="cyan" className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-ink-primary">
                    Rule-Based Severity Engine ({severityRules.length})
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Deterministic rules evaluated in priority order on alert ingestion. Groq AI suggested risk is advisory only and never overrides these rules.
                  </p>
                </div>
                <Button variant="primary" size="sm" onClick={() => setNewSevRuleOpen(true)}>
                  <Plus size={15} />
                  <span>Add Severity Rule</span>
                </Button>
              </div>

              <div className="space-y-3">
                {severityRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-cyan-electric">P{rule.priority}</span>
                        <span className="font-semibold text-sm text-ink-primary">{rule.name}</span>
                        <SeverityBadge severity={rule.target_severity} className="text-[10px] px-2 py-0.5" />
                      </div>
                      <p className="font-mono text-xs text-ink-muted">
                        Match category: &quot;{rule.category_pattern}&quot; · Asset criticality: {rule.asset_criticality}
                      </p>
                      {rule.description && (
                        <p className="text-xs text-ink-secondary">{rule.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rule.is_active}
                          onChange={async (e) => {
                            await apiRequest(`/api/admin/severity-rules/${rule.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ is_active: e.target.checked }),
                            });
                            pushToast({ tone: 'success', title: 'Rule status updated' });
                            await loadAdminSection();
                          }}
                          className="accent-lime-signal"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSeverityRule(rule)}
                        aria-label={`Delete rule ${rule.name}`}
                        className="text-ink-muted hover:text-severity-critical transition-colors cursor-pointer"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}

          {/* 5. OWNERSHIP & ROUTING */}
          {activeSection === 'routing' && (
            <SurfaceCard accent="lime" className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-ink-primary">
                    Ownership &amp; Routing Policies ({routingRules.length})
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Route incoming alerts to responsible security teams and optional default analysts by category and minimum severity.
                  </p>
                </div>
                <Button variant="primary" size="sm" onClick={() => setNewRouteOpen(true)}>
                  <Plus size={15} />
                  <span>Add Routing Policy</span>
                </Button>
              </div>

              <div className="space-y-3">
                {routingRules.map((route) => (
                  <div
                    key={route.id}
                    className="rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-lime-signal">P{route.priority}</span>
                        <span className="font-semibold text-sm text-ink-primary">{route.name}</span>
                        <span className="font-mono text-xs px-2 py-0.5 rounded border border-cyan-electric/30 bg-cyan-electric/10 text-cyan-electric">
                          {route.responsible_team}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-ink-muted">
                        Category: &quot;{route.category_pattern}&quot; · Min Severity: {route.min_severity} · Default Assignee:{' '}
                        {route.default_assignee_name ?? 'Queue (Unassigned)'}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={route.is_active}
                          onChange={async (e) => {
                            await apiRequest(`/api/admin/routing-rules/${route.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ is_active: e.target.checked }),
                            });
                            pushToast({ tone: 'success', title: 'Routing policy updated' });
                            await loadAdminSection();
                          }}
                          className="accent-lime-signal"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRoute(route)}
                        aria-label={`Delete route ${route.name}`}
                        className="text-ink-muted hover:text-severity-critical transition-colors cursor-pointer"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}

          {/* 6. AI CONFIGURATION (GROQ EXCLUSIVE) */}
          {activeSection === 'ai' && aiConfig && (
            <SurfaceCard accent="cyan" className="p-6 sm:p-7 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-ink-primary">
                    Groq AI Provider Configuration
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    SENTINEL uses the Groq API exclusively for structured alert enrichment and Prompt Lab evaluations.
                  </p>
                </div>
                <span
                  className={`font-mono text-xs uppercase px-3 py-1 rounded border ${
                    aiConfig.api_key_configured
                      ? 'border-lime-signal/40 bg-lime-signal/10 text-lime-signal'
                      : 'border-amber-400/40 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {aiConfig.api_key_configured ? 'GROQ_API_KEY Configured' : 'GROQ_API_KEY Missing'}
                </span>
              </div>

              <div className="rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 text-xs text-ink-secondary flex items-start gap-2.5">
                <Shield size={16} className="mt-0.5 text-cyan-electric shrink-0" />
                <span>{aiConfig.key_storage_notice}</span>
              </div>

              <form onSubmit={handleSaveAiConfig} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-ink-primary mb-1.5">
                      Configured Groq Model
                    </label>
                    <input
                      value={aiModelInput}
                      onChange={(e) => setAiModelInput(e.target.value)}
                      placeholder="openai/gpt-oss-120b"
                      className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-sm text-ink-primary"
                    />
                    <p className="mt-1 font-mono text-[11px] text-ink-muted">
                      Environment default: {aiConfig.env_default_model}
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-ink-primary mb-1.5">
                      Timeout (seconds)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={120}
                      value={aiTimeoutInput}
                      onChange={(e) => setAiTimeoutInput(Number(e.target.value))}
                      className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2.5 font-mono text-sm text-ink-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={testingGroq}
                    onClick={() => void handleTestGroq()}
                  >
                    <RefreshCw size={14} className={testingGroq ? 'animate-spin' : ''} />
                    <span>{testingGroq ? 'Testing Groq API...' : 'Test Groq Connection'}</span>
                  </Button>

                  <Button type="submit" variant="primary" size="sm" disabled={saving}>
                    <Save size={14} />
                    <span>{saving ? 'Saving...' : 'Save AI Settings'}</span>
                  </Button>
                </div>
              </form>

              {groqTestResult && (
                <div
                  role="status"
                  className={`rounded-btn border p-4 text-sm flex items-start gap-2.5 ${
                    groqTestResult.ok
                      ? 'border-lime-signal/40 bg-lime-signal/10 text-ink-primary'
                      : 'border-severity-critical/45 bg-severity-critical/10 text-red-200'
                  }`}
                >
                  {groqTestResult.ok ? (
                    <CheckCircle2 size={17} className="mt-0.5 text-lime-signal shrink-0" />
                  ) : (
                    <XCircle size={17} className="mt-0.5 text-severity-critical shrink-0" />
                  )}
                  <span>{groqTestResult.message}</span>
                </div>
              )}
            </SurfaceCard>
          )}

          {/* 7. PROMPT ENGINEERING INTEGRATION */}
          {activeSection === 'prompts' && (
            <SurfaceCard accent="lime" className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-ink-primary">
                    Prompt Engineering Governance ({promptModules.length} Modules)
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Manage active prompt versions, side-by-side comparisons, non-destructive rollbacks, and curated evaluations in the integrated Prompt Engineering Laboratory.
                  </p>
                </div>

                <Link to="/app/prompt-lab">
                  <Button variant="primary" size="md">
                    <FlaskConical size={15} />
                    <span>Open Prompt Engineering Lab</span>
                    <ArrowRight size={15} />
                  </Button>
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {promptModules.map((mod) => (
                  <div
                    key={mod.id}
                    className="rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-ink-primary">
                        {mod.sort_order}. {mod.name}
                      </span>
                      <span className="font-mono text-xs text-lime-signal">
                        {mod.active_version?.version_tag}
                      </span>
                    </div>
                    <p className="text-xs text-ink-secondary line-clamp-2">{mod.description}</p>
                    <p className="font-mono text-[11px] text-ink-muted">
                      {mod.versions.length} immutable version{mod.versions.length === 1 ? '' : 's'}
                    </p>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          )}

          {/* 8. DATA PROTECTION */}
          {activeSection === 'protection' && dataProtection && workspace && (
            <SurfaceCard accent="cyan" className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-ink-primary">
                    Sensitive-Data Redaction &amp; Preservation
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Configure which credential and secret categories are redacted before alert data is sent to Groq.
                  </p>
                </div>
                <span className="font-mono text-xs px-3 py-1 rounded border border-cyan-electric/35 bg-cyan-electric/10 text-cyan-electric">
                  {dataProtection.total_secrets_redacted} secrets redacted to date
                </span>
              </div>

              <label className="flex items-center justify-between gap-4 rounded-btn border border-lime-signal/30 bg-lime-signal/[0.05] p-4 cursor-pointer">
                <div>
                  <span className="block text-sm font-semibold text-ink-primary">
                    Enable Automatic Sensitive-Data Redaction
                  </span>
                  <span className="block text-xs text-ink-secondary mt-0.5">
                    {dataProtection.preservation_guarantee}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={workspace.redaction_enabled}
                  onChange={(e) =>
                    setWorkspace({ ...workspace, redaction_enabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-lime-signal"
                />
              </label>

              <div className="space-y-2.5">
                {dataProtection.categories.map((cat) => {
                  const key = cat.key as keyof WorkspaceSettingsData;
                  const checked = Boolean(workspace[key]);
                  return (
                    <label
                      key={cat.key}
                      className="flex items-center justify-between gap-4 rounded-btn border border-white/[0.08] bg-navy-950/70 p-4 cursor-pointer"
                    >
                      <div>
                        <span className="block text-sm font-medium text-ink-primary">
                          {cat.label}
                        </span>
                        <span className="block text-xs text-ink-secondary mt-0.5">
                          {cat.description}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        disabled={!workspace.redaction_enabled}
                        checked={checked}
                        onChange={(e) =>
                          setWorkspace({ ...workspace, [key]: e.target.checked })
                        }
                        className="w-4 h-4 accent-cyan-electric disabled:opacity-40"
                      />
                    </label>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    void saveWorkspacePatch(
                      {
                        redaction_enabled: workspace.redaction_enabled,
                        redact_passwords: workspace.redact_passwords,
                        redact_tokens_jwt: workspace.redact_tokens_jwt,
                        redact_api_keys: workspace.redact_api_keys,
                        redact_cookies_sessions: workspace.redact_cookies_sessions,
                        redact_inline_secrets: workspace.redact_inline_secrets,
                      },
                      'Data protection settings saved'
                    )
                  }
                >
                  <Save size={14} />
                  <span>Save Redaction Policy</span>
                </Button>
              </div>
            </SurfaceCard>
          )}

          {/* 9. IMMUTABLE AUDIT HISTORY */}
          {activeSection === 'audit' && (
            <SurfaceCard accent="cyan" className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[22px] font-bold text-ink-primary">
                    Immutable Audit History ({audit?.total ?? 0})
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Tamper-resistant ledger of authentication, analyst reviews, AI enrichments, prompt changes, and administrative actions.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase px-2.5 py-1 rounded border border-white/15 bg-navy-950 text-ink-muted">
                  <Lock size={11} className="text-lime-signal" />
                  <span>Read-Only Ledger</span>
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5 relative">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                  />
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => {
                      setAuditSearch(e.target.value);
                      setAuditPage(1);
                    }}
                    placeholder="Search actor, action, entity, or details..."
                    className="w-full rounded-btn border border-white/15 bg-navy-950 pl-9 pr-3 py-2 text-xs text-ink-primary"
                  />
                </div>

                <div className="md:col-span-4">
                  <select
                    value={auditAction}
                    onChange={(e) => {
                      setAuditAction(e.target.value);
                      setAuditPage(1);
                    }}
                    className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2 font-mono text-xs text-ink-primary"
                  >
                    <option value="">All Actions</option>
                    {audit?.available_actions.map((act) => (
                      <option key={act} value={act}>
                        {act}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <select
                    value={auditEntity}
                    onChange={(e) => {
                      setAuditEntity(e.target.value);
                      setAuditPage(1);
                    }}
                    className="w-full rounded-btn border border-white/15 bg-navy-950 px-3 py-2 font-mono text-xs text-ink-primary"
                  >
                    <option value="">All Entities</option>
                    {audit?.available_entity_types.map((ent) => (
                      <option key={ent} value={ent}>
                        {ent}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 pr-3">Timestamp</th>
                      <th className="py-2.5 px-3">Actor</th>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Entity</th>
                      <th className="py-2.5 pl-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {audit?.items.map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-3 pr-3 whitespace-nowrap font-mono text-ink-muted">
                          {formatTimestamp(ev.created_at)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-ink-primary">
                          {ev.actor ? `${ev.actor.full_name} (${ev.actor.role})` : 'System'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-cyan-electric">
                          {ev.action}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-ink-secondary">
                          {ev.entity_type}
                          {ev.entity_id ? `:${ev.entity_id}` : ''}
                        </td>
                        <td className="py-3 pl-3 font-mono text-[11px] text-ink-muted max-w-[260px] truncate">
                          {JSON.stringify(ev.details)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {audit && audit.total_pages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                  <span className="font-mono text-xs text-ink-muted">
                    Page {audit.page} of {audit.total_pages}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={auditPage <= 1}
                      onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={14} />
                      <span>Prev</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={auditPage >= audit.total_pages}
                      onClick={() => setAuditPage((p) => Math.min(audit.total_pages, p + 1))}
                    >
                      <span>Next</span>
                      <ChevronRight size={14} />
                    </Button>
                  </div>
                </div>
              )}
            </SurfaceCard>
          )}
        </div>
      </div>

      {/* Create User Modal */}
      <Modal
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title="Create User Account"
        subtitle="Passwords are hashed with bcrypt server-side. Account creation is recorded in Audit History."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Full Name *</label>
              <input
                required
                value={newUser.full_name}
                onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Username *</label>
              <input
                required
                value={newUser.username}
                onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 font-mono text-sm text-ink-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Work Email *</label>
              <input
                required
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Role *</label>
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              >
                <option value="ANALYST">ANALYST</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">
              Initial Password (min 10 characters) *
            </label>
            <input
              required
              minLength={10}
              type="password"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Department</label>
              <input
                value={newUser.department}
                onChange={(e) => setNewUser({ ...newUser, department: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">Job Title</label>
              <input
                value={newUser.job_title}
                onChange={(e) => setNewUser({ ...newUser, job_title: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              />
            </div>
          </div>

          {userError && <p className="text-xs text-red-300">{userError}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setCreateUserOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              {saving ? 'Creating...' : 'Create User'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Severity Rule Modal */}
      <Modal
        open={newSevRuleOpen}
        onClose={() => setNewSevRuleOpen(false)}
        title="Add Rule-Based Severity Policy"
        subtitle="Evaluated in ascending priority order during alert ingestion."
      >
        <form onSubmit={handleCreateSeverityRule} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">Rule Name *</label>
            <input
              required
              value={newSevRule.name}
              onChange={(e) => setNewSevRule({ ...newSevRule, name: e.target.value })}
              placeholder="e.g. Ransomware Signatures Always Critical"
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Category Pattern (or *) *
              </label>
              <input
                required
                value={newSevRule.category_pattern}
                onChange={(e) => setNewSevRule({ ...newSevRule, category_pattern: e.target.value })}
                placeholder="Malware"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 font-mono text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Asset Criticality Condition
              </label>
              <select
                value={newSevRule.asset_criticality}
                onChange={(e) =>
                  setNewSevRule({
                    ...newSevRule,
                    asset_criticality: e.target.value as 'ANY' | SeverityLevel,
                  })
                }
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              >
                <option value="ANY">ANY</option>
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Assigned Severity *
              </label>
              <select
                value={newSevRule.target_severity}
                onChange={(e) =>
                  setNewSevRule({ ...newSevRule, target_severity: e.target.value as SeverityLevel })
                }
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Priority (1 = Highest)
              </label>
              <input
                type="number"
                min={1}
                max={999}
                value={newSevRule.priority}
                onChange={(e) => setNewSevRule({ ...newSevRule, priority: Number(e.target.value) })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 font-mono text-sm text-ink-primary"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">Description</label>
            <input
              value={newSevRule.description}
              onChange={(e) => setNewSevRule({ ...newSevRule, description: e.target.value })}
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setNewSevRuleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              Save Severity Rule
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Ownership Route Modal */}
      <Modal
        open={newRouteOpen}
        onClose={() => setNewRouteOpen(false)}
        title="Add Ownership & Routing Policy"
        subtitle="Automatically assigns responsible teams and optional analysts on alert intake."
      >
        <form onSubmit={handleCreateRoute} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink-primary mb-1.5">Policy Name *</label>
            <input
              required
              value={newRoute.name}
              onChange={(e) => setNewRoute({ ...newRoute, name: e.target.value })}
              placeholder="e.g. Cloud IAM Escalations"
              className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Category Pattern (or *) *
              </label>
              <input
                required
                value={newRoute.category_pattern}
                onChange={(e) => setNewRoute({ ...newRoute, category_pattern: e.target.value })}
                placeholder="Privilege Escalation"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 font-mono text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Minimum Severity
              </label>
              <select
                value={newRoute.min_severity}
                onChange={(e) =>
                  setNewRoute({ ...newRoute, min_severity: e.target.value as SeverityLevel })
                }
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Responsible Team *
              </label>
              <input
                required
                value={newRoute.responsible_team}
                onChange={(e) => setNewRoute({ ...newRoute, responsible_team: e.target.value })}
                placeholder="Identity Security"
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink-primary mb-1.5">
                Default Assignee (Optional)
              </label>
              <select
                value={newRoute.default_assignee_id}
                onChange={(e) => setNewRoute({ ...newRoute, default_assignee_id: e.target.value })}
                className="w-full rounded-btn border border-white/15 bg-navy-950 px-3.5 py-2 text-sm text-ink-primary"
              >
                <option value="">Unassigned (Team Queue)</option>
                {users
                  .filter((u) => u.is_active && u.role === 'ANALYST')
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} (Analyst)
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setNewRouteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving}>
              Save Routing Policy
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
