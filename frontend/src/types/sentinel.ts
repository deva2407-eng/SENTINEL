export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type AlertStatus = 'NEW' | 'ENRICHED' | 'INVESTIGATING' | 'PENDING_REVIEW' | 'CLOSED';
export type AssetCategory = 'WEBSITE' | 'SERVER' | 'DATABASE' | 'ENDPOINT' | 'NETWORK';
export type UserRole = 'ANALYST' | 'ADMIN';
export type PulseStateValue = 'IDLE' | 'PROCESSING' | 'COMPLETED' | 'ERROR';

export interface UserSummary {
  id: number;
  full_name: string;
  username: string;
  email: string;
  role: UserRole;
  department: string;
  job_title: string;
  is_active: boolean;
}

export interface PulseSnapshot {
  state: PulseStateValue;
  active_jobs: number;
  message: string;
  updated_at: string;
}

export interface AssetSummary {
  id: number;
  asset_code: string;
  name: string;
  category: AssetCategory;
  hostname: string | null;
  ip_address: string | null;
  operating_system: string | null;
  business_owner: string;
  department: string;
  criticality: SeverityLevel;
  approved_connections: string[];
  notes: string | null;
  alert_count: number;
  created_at: string;
  updated_at: string;
}

export interface AssetProfile extends AssetSummary {
  related_alerts: {
    id: number;
    alert_code: string;
    title: string;
    severity: SeverityLevel;
    status: AlertStatus;
    category: string;
    is_simulated: boolean;
    detected_at: string;
    assigned_to: string | null;
  }[];
}

export interface AlertAssetMini {
  id: number;
  asset_code: string;
  name: string;
  category: AssetCategory;
  criticality: SeverityLevel;
  hostname?: string | null;
  ip_address?: string | null;
}

export interface AlertSummary {
  id: number;
  alert_code: string;
  title: string;
  summary: string;
  category: string;
  severity: SeverityLevel;
  status: AlertStatus;
  source_system: string;
  ingestion_method: string;
  is_simulated: boolean;
  prompt_injection_flagged: boolean;
  source_ip: string | null;
  target_host: string | null;
  responsible_team: string | null;
  detected_at: string;
  assigned_at?: string | null;
  assignment_note?: string | null;
  acknowledged_at: string | null;
  metadata_edited?: boolean;
  last_edited_at?: string | null;
  created_at: string;
  asset: AlertAssetMini | null;
  assigned_to: {
    id: number;
    full_name: string;
    username: string;
    role: UserRole;
  } | null;
}

export interface InvestigationNote {
  id: number;
  content: string;
  author: { id: number; full_name: string; role: UserRole } | null;
  created_at: string;
}

export interface AlertTimelineEvent {
  id: number;
  event_type: string;
  title: string;
  details: string | null;
  actor_name: string;
  created_at: string;
}

// --- Batch 2 Structured AI Types ---

export interface ObservedEvidenceItem {
  description: string;
  source_field: string;
  why_it_matters: string;
  observation_type: 'DIRECTLY_OBSERVED' | 'DERIVED';
}

export interface PossibleExplanationItem {
  hypothesis: string;
  likelihood: 'LOW' | 'MEDIUM' | 'HIGH';
  confirmed: boolean;
  supporting_fields: string[];
  rationale: string;
}

export interface RiskAssessmentSection {
  suggested_risk: SeverityLevel;
  confidence_level: 'LOW' | 'MODERATE' | 'HIGH';
  confidence_score: number;
  rationale: string;
  uncertainties: string[];
  missing_information: string[];
}

export interface RecommendedStepItem {
  step_number: number;
  action: string;
  what_to_inspect: string;
  why: string;
}

export interface StructuredAIAnalysisOutput {
  executive_summary: string;
  observed_evidence: ObservedEvidenceItem[];
  possible_explanations: PossibleExplanationItem[];
  risk_assessment: RiskAssessmentSection;
  recommended_steps: RecommendedStepItem[];
  limitations: string[];
}

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface AIAnalysisRecord {
  id: number;
  alert_id: number;
  status: 'COMPLETED' | 'FAILED';
  provider: string;
  model_name: string;
  prompt_version: string;
  prompt_snapshot: Record<string, string>;
  input_context: Record<string, unknown>;
  structured_output: StructuredAIAnalysisOutput | null;
  suggested_risk: SeverityLevel | null;
  confidence_score: number | null;
  token_usage: TokenUsage | null;
  latency_ms: number | null;
  validation_passed: boolean;
  unsupported_claims: string[];
  redacted_fields_count: number;
  is_mock: boolean;
  error_message: string | null;
  triggered_by: { id: number; full_name: string; role: UserRole } | null;
  created_at: string;
  alert?: {
    id: number;
    alert_code: string;
    title: string;
    severity: SeverityLevel;
    status: AlertStatus;
    category: string;
    is_simulated: boolean;
    asset_name: string | null;
  };
}

export interface AIProviderStatus {
  provider: string;
  model_name: string;
  api_key_configured: boolean;
  timeout_seconds: number;
  max_retries: number;
  prompt_modules_count: number;
  pulse: PulseSnapshot;
}

export interface AlertDetail extends Omit<AlertSummary, 'asset'> {
  asset: {
    id: number;
    asset_code: string;
    name: string;
    category: AssetCategory;
    hostname: string | null;
    ip_address: string | null;
    operating_system: string | null;
    business_owner: string;
    department: string;
    criticality: SeverityLevel;
    approved_connections: string[];
    notes: string | null;
  } | null;
  raw_payload: Record<string, unknown>;
  last_edited_by?: { id: number; full_name: string; role: UserRole } | null;
  notes: InvestigationNote[];
  timeline: AlertTimelineEvent[];
  analyses_count: number;
  latest_analysis: AIAnalysisRecord | null;
  latest_completed_analysis?: AIAnalysisRecord | null;
}

export interface PromptVersionItem {
  id: number;
  module_id: number;
  version_tag: string;
  content: string;
  change_description: string;
  is_active: boolean;
  rolled_back_from_id: number | null;
  created_by: { id: number; full_name: string; role: UserRole } | null;
  created_at: string;
}

export interface PromptModuleItem {
  id: number;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
  active_version: PromptVersionItem | null;
  versions: PromptVersionItem[];
}

export interface PromptTestRunItem {
  id: number;
  module_id: number | null;
  prompt_version_id: number | null;
  prompt_version_tag: string;
  alert_id: number | null;
  asset_id: number | null;
  sample_label: string;
  provider: string;
  model_name: string;
  is_mock: boolean;
  status: 'COMPLETED' | 'FAILED';
  input_context: Record<string, unknown>;
  structured_output: StructuredAIAnalysisOutput | null;
  validation_passed: boolean;
  unsupported_claims: string[];
  latency_ms: number | null;
  token_usage: TokenUsage | null;
  error_message: string | null;
  triggered_by: string;
  created_at: string;
}

export interface PromptComparisonResult {
  id: number;
  module_name: string;
  sample_label: string;
  version_a_tag: string;
  version_b_tag: string;
  run_a: PromptTestRunItem;
  run_b: PromptTestRunItem;
  diff_summary: {
    summary_changed: boolean;
    evidence_count_a: number;
    evidence_count_b: number;
    hypotheses_count_a: number;
    hypotheses_count_b: number;
    risk_a: string | null;
    risk_b: string | null;
    confidence_a: number | null;
    confidence_b: number | null;
    steps_count_a: number;
    steps_count_b: number;
    latency_delta_ms: number | null;
  };
  created_at: string;
}

export interface EvalSampleResult {
  sample_id: string;
  label: string;
  status: 'COMPLETED' | 'FAILED';
  schema_valid: boolean;
  evidence_verified: boolean;
  unsupported_claims: string[];
  hypothesis_separated: boolean;
  completeness: number;
  readability: number;
  suggested_risk?: SeverityLevel;
  confidence_score?: number;
  redacted_fields_count?: number;
  latency_ms?: number;
  token_usage?: TokenUsage | null;
  executive_summary?: string;
  error_message?: string;
}

export interface EvalRunItem {
  id: number;
  prompt_version_tag: string;
  provider: string;
  model_name: string;
  is_mock: boolean;
  metrics: {
    disclaimer: string;
    evidence_accuracy: number;
    unsupported_claim_rate: number;
    hypothesis_separation: number;
    completeness: number;
    readability: number;
    schema_validity: number;
    consistency: number;
    avg_processing_ms: number | null;
    completed_samples: number;
    total_samples: number;
  };
  results: EvalSampleResult[];
  triggered_by: string;
  created_at: string;
}

export type ReviewDecision =
  | 'ACKNOWLEDGED'
  | 'APPROVED'
  | 'REANALYSIS_REQUESTED'
  | 'ESCALATED'
  | 'NOTE_ADDED';

export interface ReviewQueueItem {
  alert_id: number;
  alert_code: string;
  title: string;
  severity: SeverityLevel;
  alert_status: AlertStatus;
  is_simulated: boolean;
  category: string;
  asset: { id: number; asset_code: string; name: string; criticality: SeverityLevel } | null;
  assigned_to: { id: number; full_name: string } | null;
  ai_status: 'COMPLETED' | 'FAILED' | 'NOT_RUN';
  suggested_risk: SeverityLevel | null;
  confidence_score: number | null;
  review_status: string;
  review_count: number;
  created_at: string;
}

export interface ReviewEntry {
  id: number;
  alert_id: number;
  analysis_id: number | null;
  decision: ReviewDecision;
  previous_status: string | null;
  new_status: string | null;
  notes: string | null;
  reviewer: { id: number; full_name: string; role: UserRole } | null;
  created_at: string;
}

export interface ReviewDetailResponse {
  alert: {
    id: number;
    alert_code: string;
    title: string;
    summary: string;
    category: string;
    severity: SeverityLevel;
    status: AlertStatus;
    is_simulated: boolean;
    source_system: string;
    source_ip: string | null;
    target_host: string | null;
    detected_at: string;
    asset: {
      id: number;
      asset_code: string;
      name: string;
      category: AssetCategory;
      criticality: SeverityLevel;
      business_owner: string;
      department: string;
    } | null;
    assigned_to: { id: number; full_name: string } | null;
  };
  review_status: string;
  latest_completed_analysis: AIAnalysisRecord | null;
  latest_attempt: AIAnalysisRecord | null;
  review_history: ReviewEntry[];
}

export interface SoundStateResponse {
  policy: {
    critical_mandatory_sound: boolean;
    allow_analyst_mute_high: boolean;
    critical_repeat_seconds: number;
    default_volume: number;
  };
  preferences: {
    master_enabled: boolean;
    critical_enabled: boolean;
    high_enabled: boolean;
    volume: number;
    audio_onboarded: boolean;
  };
  effective: {
    critical_sound_active: boolean;
    high_sound_active: boolean;
    medium_sound_active: boolean;
    low_sound_active: boolean;
    volume: number;
  };
}

export interface AdminWorkloadRow {
  analyst_id: number;
  full_name: string;
  username: string;
  department: string;
  active_assigned: number;
  unacknowledged: number;
  investigating: number;
  pending_review: number;
  escalated: number;
  notes_count: number;
  ai_runs_triggered: number;
  approved_reviews: number;
}

export interface OverviewResponse {
  scope: 'ORGANIZATION' | 'ASSIGNED_ONLY';
  metrics: {
    active_alerts: number;
    critical_alerts: number;
    high_alerts: number;
    pending_reviews: number;
    enriched_alerts: number;
    unassigned_alerts: number;
  };
  attention_required: {
    id: number;
    alert_code: string;
    title: string;
    summary: string;
    severity: SeverityLevel;
    status: AlertStatus;
    is_simulated: boolean;
    detected_at: string;
    asset: AlertAssetMini | null;
    assigned_to: { id: number; full_name: string } | null;
  }[];
  recent_activity: {
    id: number;
    alert_id: number;
    alert_code: string | null;
    event_type: string;
    title: string;
    details: string | null;
    actor_name: string;
    created_at: string;
  }[];
  analyst_workload: AdminWorkloadRow[] | null;
  pulse: PulseSnapshot;
}

export interface AdminOversightResponse {
  generated_at: string;
  summary: {
    total_alerts: number;
    open_alerts: number;
    unassigned_alerts: number;
    unacknowledged_assigned_alerts: number;
    investigating_alerts: number;
    pending_review_alerts: number;
    escalated_alerts: number;
    approved_reviews_count: number;
    closed_alerts: number;
    active_analysts_count: number;
  };
  analysts: {
    analyst: UserSummary;
    assigned_total: number;
    active_assigned: number;
    unacknowledged_count: number;
    investigating_count: number;
    pending_review_count: number;
    escalated_count: number;
    closed_count: number;
    notes_authored_count: number;
    ai_analyses_triggered_count: number;
    approved_reviews_count: number;
    total_review_decisions_count: number;
    avg_detect_to_ack_minutes: number | null;
    avg_assign_to_ack_minutes: number | null;
    latest_activity_at: string | null;
  }[];
  unassigned_alerts: {
    id: number;
    alert_code: string;
    title: string;
    severity: SeverityLevel;
    status: AlertStatus;
    category: string;
    is_simulated: boolean;
    asset_name: string | null;
    detected_at: string;
    elapsed_since_detection_minutes: number | null;
  }[];
  outstanding_assignments: {
    id: number;
    alert_code: string;
    title: string;
    severity: SeverityLevel;
    status: AlertStatus;
    category: string;
    is_simulated: boolean;
    asset_name: string | null;
    assigned_to: { id: number; full_name: string; username: string } | null;
    detected_at: string;
    assigned_at: string | null;
    acknowledged_at: string | null;
    elapsed_since_detection_minutes: number | null;
    elapsed_since_assignment_minutes: number | null;
    detect_to_ack_minutes: number | null;
    assign_to_ack_minutes: number | null;
    notes_count: number;
    ai_runs_count: number;
    latest_review_decision: string | null;
    is_escalated: boolean;
    metadata_edited?: boolean;
    last_edited_at?: string | null;
  }[];
  recent_analyst_work: {
    kind: 'NOTE' | 'REVIEW' | 'AI_ANALYSIS' | 'CREATED' | 'ASSIGNMENT' | 'EDIT' | 'REEVALUATION';
    id: string;
    alert_id: number;
    alert_code: string | null;
    alert_title: string | null;
    actor_name: string;
    actor_role: string;
    summary: string;
    created_at: string;
  }[];
}

export interface NotificationItem {
  id: number;
  alert_id: number | null;
  alert_code?: string | null;
  alert_title?: string | null;
  alert_is_simulated?: boolean;
  assigned_at?: string;
  severity: SeverityLevel;
  category: string;
  title: string;
  message: string;
  target_route: string;
  is_read: boolean;
  acknowledged_at: string | null;
  created_at: string;
}

export interface SyntheticScenario {
  id: string;
  name: string;
  category: string;
  default_severity: SeverityLevel;
  source_system: string;
  default_source_ip: string;
  default_details: string;
}

export interface ImportPreviewItem {
  index: number;
  title: string;
  summary: string;
  category: string;
  severity: SeverityLevel;
  source_system: string;
  source_ip: string | null;
  target_host: string | null;
  detected_at: string;
  matched_asset_id: number | null;
  matched_asset_name: string | null;
  matched_asset_code: string | null;
  extra_fields_count: number;
  prompt_injection_flagged: boolean;
  is_simulated: boolean;
  warnings: string[];
}

export interface ImportPreviewResponse {
  valid: boolean;
  valid_count: number;
  error_count: number;
  errors: string[];
  items: ImportPreviewItem[];
}
