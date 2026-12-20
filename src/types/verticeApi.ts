/**
 * Contratos tipados Vértice ↔ FastAPI (Contrato v2 — PROMPT-LV-19).
 * Regras: dinheiro em centavos inteiros (`*_cents`) ou string decimal (`*_decimal`), nunca float;
 * controle otimista sempre via `expected_revision`; separação estrita entre `IVerticeApiClient`
 * (produção FastAPI) e `IPrototypeTools` (utilitários locais de protótipo).
 */

import type {
  AcceptInviteRequest,
  AdminAuditActionKind,
  AdminAuditLogEntry,
  AiBillingMode,
  AnonymousSession,
  AuthenticatedSession,
  CapacityRevisionRequest,
  CapacityRevisionRequestStatus,
  ConfirmMfaEnrollmentRequest,
  ConfirmMfaEnrollmentResult,
  CreateCapacityRevisionRequest,
  CreateOrganizationRequest,
  CustomRoleEntity,
  DepartmentColorHint,
  DepartmentEntity,
  DepartmentUsageBreakdown,
  DisableMfaRequest,
  DiscoverSsoRequest,
  EnabledPlatformModule,
  FreezeWindowEntity,
  FreezeWindowScope,
  GlobalReconciliationSummary,
  InviteMemberRequest,
  InviteTokenResolution,
  InviteTokenStatus,
  InvoiceRecord,
  LoginResult,
  MemberActivityEvent,
  MemberActivityEventKind,
  MemberActivitySummary,
  MemberUsageBreakdown,
  MfaEnrollment,
  MfaPolicy,
  NotificationItem,
  NotificationKind,
  NotificationPreferences,
  NotificationSeverity,
  OrgSecuritySettings,
  OrganizationAdminUsageRow,
  OrganizationEntitlements,
  OrganizationMember,
  OrganizationMemberStatus,
  OrganizationPlan,
  OrganizationSegment,
  OrganizationStatus,
  OrganizationSummary,
  OrganizationUsageSummary,
  PermissionKey,
  PlatformAdminDetails,
  PlatformOverviewMetrics,
  PlatformRole,
  QuotaMetricKey,
  SaveOrgSecuritySettingsRequest,
  SessionState,
  SessionUser,
  SsoDiscoveryResult,
  SsoProvider,
  StartSsoRequest,
  StartSsoResult,
  SupportSessionState,
  SupportTicket,
  SupportTicketDemo,
  SupportTicketSeverity,
  SupportTicketStatus,
  TeamEntity,
  UpdateMemberRequest,
  UpdateMyProfileRequest,
  UpdateOrganizationAdminRequest,
  UpdateOrganizationEntitlementsRequest,
  UpsertDepartmentRequest,
  UpsertFreezeWindowRequest,
  UpsertRoleRequest,
  UpsertTeamRequest,
  UserProfile,
  VerifyMfaChallengeRequest,
} from "./domains/tenant";
import type {
  ApproveMcpToolChangeRequest,
  CapabilityRiskDeclaredBy,
  CapabilityRiskProfile,
  CapabilitySource,
  CompleteConnectionOAuthRequest,
  ConnectionEnvironment,
  ConnectionStatus,
  ConnectionTestResult,
  ConnectionUsageLog,
  ConnectorAuthType,
  ConnectorAvailability,
  ConnectorCapability,
  ConnectorCapabilityFieldType,
  ConnectorCapabilityOutputField,
  ConnectorCategory,
  ConnectorConfigField,
  ConnectorConfigFieldType,
  ConnectorConnection,
  ConnectorDefinition,
  CreateConnectionRequest,
  CreateMcpConnectionRequest,
  CustomHttpMethod,
  CustomHttpOperationInputField,
  DiscoverMcpServerRequest,
  EnvironmentVariable,
  EnvironmentVariableWorkflowRef,
  McpAuthMethod,
  McpDataClassification,
  McpDiscoveredTool,
  McpDomainAllowlistRule,
  McpInputRequiredBehavior,
  McpServerDiscoveryResult,
  McpServerMetadata,
  McpToolChangeKind,
  McpToolPermissionMode,
  McpToolPolicy,
  McpToolSchemaChange,
  McpToolSuspensionScope,
  McpTransportKind,
  OAuthInitiationResult,
  TestConnectionRequest,
  TriggerDeliveryMode,
  UpdateConnectionRequest,
  UpdateMcpToolPoliciesRequest,
  UpsertCustomHttpOperationRequest,
  UpsertMcpDomainRuleRequest,
  UpsertVariableRequest,
  VariableEnvironment,
  VerticeSchema,
  VerticeSchemaFormat,
  VerticeSchemaProperty,
  VerticeSchemaType,
} from "./domains/integrations";
import type {
  AddAiProviderKeyRequest,
  AgentEntity,
  AgentLinkedWorkflow,
  AgentMemoryConfig,
  AgentPlaygroundMessage,
  AgentPlaygroundSimulatedToolCall,
  AgentRoleKind,
  AgentShareScope,
  AgentStatus,
  AgentSummary,
  AgentTone,
  AgentToolBinding,
  AgentToolPermissionMode,
  AgentVersionSnapshot,
  AiApiKeyRecord,
  AiApiKeyScope,
  AiApiKeyStatus,
  AiFallbackChainEntry,
  AiFallbackPolicy,
  AiFallbackTrigger,
  AiKeyFormatValidationResult,
  AiModelOption,
  AiProviderConfig,
  AiProviderKind,
  AiProviderStatus,
  CreateAgentRequest,
  SaveAiFallbackPolicyRequest,
  TemplateItem,
  TemplateKind,
  TemplateSegment,
  UpdateAgentRequest,
  UpsertAiProviderRequest,
} from "./domains/ai";

export type {
  AcceptInviteRequest,
  AddAiProviderKeyRequest,
  AdminAuditActionKind,
  AdminAuditLogEntry,
  AgentEntity,
  AgentLinkedWorkflow,
  AgentMemoryConfig,
  AgentPlaygroundMessage,
  AgentPlaygroundSimulatedToolCall,
  AgentRoleKind,
  AgentShareScope,
  AgentStatus,
  AgentSummary,
  AgentTone,
  AgentToolBinding,
  AgentToolPermissionMode,
  AgentVersionSnapshot,
  AiApiKeyRecord,
  AiApiKeyScope,
  AiApiKeyStatus,
  AiBillingMode,
  AiFallbackChainEntry,
  AiFallbackPolicy,
  AiFallbackTrigger,
  AiKeyFormatValidationResult,
  AiModelOption,
  AiProviderConfig,
  AiProviderKind,
  AiProviderStatus,
  AnonymousSession,
  ApproveMcpToolChangeRequest,
  AuthenticatedSession,
  CapabilityRiskDeclaredBy,
  CapabilityRiskProfile,
  CapabilitySource,
  CapacityRevisionRequest,
  CapacityRevisionRequestStatus,
  CompleteConnectionOAuthRequest,
  ConfirmMfaEnrollmentRequest,
  ConfirmMfaEnrollmentResult,
  ConnectionEnvironment,
  ConnectionStatus,
  ConnectionTestResult,
  ConnectionUsageLog,
  ConnectorAuthType,
  ConnectorAvailability,
  ConnectorCapability,
  ConnectorCapabilityFieldType,
  ConnectorCapabilityOutputField,
  ConnectorCategory,
  ConnectorConfigField,
  ConnectorConfigFieldType,
  ConnectorConnection,
  ConnectorDefinition,
  CreateAgentRequest,
  CreateCapacityRevisionRequest,
  CreateConnectionRequest,
  CreateMcpConnectionRequest,
  CreateOrganizationRequest,
  CustomHttpMethod,
  CustomHttpOperationInputField,
  CustomRoleEntity,
  DepartmentColorHint,
  DepartmentEntity,
  DepartmentUsageBreakdown,
  DisableMfaRequest,
  DiscoverMcpServerRequest,
  DiscoverSsoRequest,
  EnabledPlatformModule,
  EnvironmentVariable,
  EnvironmentVariableWorkflowRef,
  FreezeWindowEntity,
  FreezeWindowScope,
  GlobalReconciliationSummary,
  InviteMemberRequest,
  InviteTokenResolution,
  InviteTokenStatus,
  InvoiceRecord,
  LoginResult,
  McpAuthMethod,
  McpDataClassification,
  McpDiscoveredTool,
  McpDomainAllowlistRule,
  McpInputRequiredBehavior,
  McpServerDiscoveryResult,
  McpServerMetadata,
  McpToolChangeKind,
  McpToolPermissionMode,
  McpToolPolicy,
  McpToolSchemaChange,
  McpToolSuspensionScope,
  McpTransportKind,
  MemberActivityEvent,
  MemberActivityEventKind,
  MemberActivitySummary,
  MemberUsageBreakdown,
  MfaEnrollment,
  MfaPolicy,
  NotificationItem,
  NotificationKind,
  NotificationPreferences,
  NotificationSeverity,
  OAuthInitiationResult,
  OrgSecuritySettings,
  OrganizationAdminUsageRow,
  OrganizationEntitlements,
  OrganizationMember,
  OrganizationMemberStatus,
  OrganizationPlan,
  OrganizationSegment,
  OrganizationStatus,
  OrganizationSummary,
  OrganizationUsageSummary,
  PermissionKey,
  PlatformAdminDetails,
  PlatformOverviewMetrics,
  PlatformRole,
  QuotaMetricKey,
  SaveAiFallbackPolicyRequest,
  SaveOrgSecuritySettingsRequest,
  SessionState,
  SessionUser,
  SsoDiscoveryResult,
  SsoProvider,
  StartSsoRequest,
  StartSsoResult,
  SupportSessionState,
  SupportTicket,
  SupportTicketDemo,
  SupportTicketSeverity,
  SupportTicketStatus,
  TeamEntity,
  TemplateItem,
  TemplateKind,
  TemplateSegment,
  TestConnectionRequest,
  TriggerDeliveryMode,
  UpdateAgentRequest,
  UpdateConnectionRequest,
  UpdateMcpToolPoliciesRequest,
  UpdateMemberRequest,
  UpdateMyProfileRequest,
  UpdateOrganizationAdminRequest,
  UpdateOrganizationEntitlementsRequest,
  UpsertAiProviderRequest,
  UpsertCustomHttpOperationRequest,
  UpsertDepartmentRequest,
  UpsertFreezeWindowRequest,
  UpsertMcpDomainRuleRequest,
  UpsertRoleRequest,
  UpsertTeamRequest,
  UpsertVariableRequest,
  UserProfile,
  VariableEnvironment,
  VerifyMfaChallengeRequest,
  VerticeSchema,
  VerticeSchemaFormat,
  VerticeSchemaProperty,
  VerticeSchemaType,
};

export type WorkflowStatus = "draft_only" | "shadow" | "published" | "archived";
export type RunMode = "simulation" | "shadow" | "production";
export type RunTriggerKind = "manual" | "schedule" | "webhook" | "retry" | "system";
export type GovernanceBlockRule = "approval_ceiling" | "sod" | "freeze_window";
export type RunStatus =
  | "queued"
  | "running"
  | "waiting_approval"
  | "requires_reconciliation"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired";
export type StepStatus = RunStatus | "skipped";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired" | "cancelled";
export type ReconcileAction =
  "verify_remote" | "mark_already_committed" | "authorize_single_retry" | "abort";
export type ValidationSource = "server_compiler";

export type NodeKind =
  "source" | "deterministic" | "ai_agent" | "decision" | "approval" | "action" | "terminal";

export type NodeCategory = "trigger" | "logic" | "data" | "action" | "ai" | "governance";

export interface NodeInputMapping {
  target_field: string;
  expression: string;
  source_node_id?: string;
}

export interface NodeOutputField {
  key: string;
  label: string;
  type: string;
  example: string;
}

/** ISO-8601 UTC string */
export type IsoDateTime = string;

/** String decimal exata (ex.: "120", "120.00", "48230.75"), nunca float. */
export type DecimalString = string;

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  description?: string;
  /** Configuração livre serializável em JSON */
  config: Record<string, string | number | boolean | null>;
  position: { x: number; y: number };
  /** Metadados estruturados v2 do Construtor Visual (PROMPT-LV-12) */
  category?: NodeCategory;
  subtype?: string;
  connection_id?: string | null;
  connector_slug?: string | null;
  capability_key?: string | null;
  agent_id?: string | null;
  provider_id?: string | null;
  model_id?: string | null;
  input_mappings?: NodeInputMapping[];
  output_schema?: NodeOutputField[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  condition?: string;
}

export interface WorkflowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface WorkflowVersionSummary {
  revision: number;
  saved_at: IsoDateTime;
  summary: string;
  status: WorkflowStatus;
}

export interface WorkflowVersionRecord extends WorkflowVersionSummary {
  graph: WorkflowGraph;
}

export interface NodeTestResult {
  workflow_id: string;
  node_id: string;
  node_label: string;
  tested_at: IsoDateTime;
  /** Duração simulada em milissegundos inteiros (zero float). */
  duration_ms: number;
  status: "succeeded" | "warning";
  resolved_input: Record<string, JsonValue>;
  output_payload: Record<string, JsonValue>;
  warnings: string[];
  simulation_notice: string;
}

/** @deprecated Utilize `NodeTestResult`. */
export type NodeDemoTestResult = NodeTestResult;

export interface WorkflowSummary {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  description: string;
  department: Department;
  status: WorkflowStatus;
  revision: number;
  /** Versão ativa implantada (ex.: "v3.2", "v1.7-sombra"), ou null se apenas rascunho */
  active_version: string | null;
  owner: string;
  updated_at: IsoDateTime;
  node_count: number;
  deterministic_node_count: number;
  ai_node_count: number;
  /** Taxa de sucesso 7d em décimos inteiros (ex.: 984 = 98,4%), sem float; null se sem execuções 7d */
  success_rate_7d_tenths: number | null;
  runs_7d_count: number;
  /** Verdadeiro se existir ao menos uma execução registrada para esta automação em qualquer período. */
  has_run_history: boolean;
  /** Série diária 7d (7 pontos inteiros) para mini-sparkline */
  spark_7d: number[];
  /** Timestamp ISO-8601 quando excluída via soft delete; omitido ou `null` quando ativa. */
  deleted_at?: string | null;
}

export interface WorkflowDetail extends WorkflowSummary {
  graph: WorkflowGraph;
  /** Teto de orçamento por execução, em centavos inteiros */
  budget_cap_cents: number | null;
  currency: "BRL";
  created_from?: WorkflowCreationOrigin;
  assistant_starter_prompt?: string;
  /** Identificador do último usuário que editou o rascunho (usado pela trava SoD — LV-59). */
  last_edited_by_user_id: string | null;
  /** Identificador do usuário que publicou a versão em produção (LV-59). */
  published_by_user_id: string | null;
}

export type PatchOp =
  | { op: "add_node"; node: GraphNode }
  | { op: "update_node"; node_id: string; changes: Partial<Omit<GraphNode, "id">> }
  | { op: "remove_node"; node_id: string }
  | { op: "add_edge"; edge: GraphEdge }
  | { op: "remove_edge"; edge_id: string }
  | { op: "update_metadata"; changes: { name?: string; description?: string } };

export interface PatchDraftRequest {
  expected_revision: number;
  ops: PatchOp[];
}

export interface TransitionWorkflowStatusRequest {
  target_status: WorkflowStatus;
  expected_revision: number;
  note?: string;
}

export type WebhookAuthMode = "hmac" | "token";

export interface WorkflowWebhookTrigger {
  url: string;
  auth_mode: WebhookAuthMode;
  secret_preview: string;
  enabled: boolean;
  last_received_at: IsoDateTime | null;
}

export interface WorkflowScheduleTrigger {
  cron: string;
  timezone: string;
  enabled: boolean;
  next_run_at: IsoDateTime | null;
}

export interface WorkflowTriggers {
  webhook: WorkflowWebhookTrigger | null;
  schedule: WorkflowScheduleTrigger | null;
}

export interface RotateWebhookSecretRequest {
  idempotency_key: string;
  auth_mode?: WebhookAuthMode;
}

export interface RotatedWebhookSecret {
  url: string;
  auth_mode: WebhookAuthMode;
  secret: string;
  secret_preview: string;
}

export type ValidationIssueCode =
  | "GRAPH_EMPTY"
  | "GRAPH_NO_TRIGGER"
  | "GRAPH_MULTIPLE_TRIGGERS"
  | "GRAPH_CYCLE"
  | "NODE_UNREACHABLE"
  | "EDGE_DANGLING"
  | "EDGE_CONDITION_INVALID"
  | "NODE_CONFIG_INVALID"
  | "EXPRESSION_INVALID"
  | "EXPRESSION_UNKNOWN_REF"
  | "NODE_NOT_EXECUTABLE"
  | "CONNECTION_REQUIRED"
  | "CONNECTION_DRAFT_IN_PRODUCTION"
  | "AGENT_REQUIRED";

export interface ValidationIssue {
  severity: "error" | "warning";
  code: ValidationIssueCode;
  message: string;
  node_id?: string;
}

export interface ValidationReport {
  workflow_id: string;
  revision: number;
  validation_source: ValidationSource;
  valid: boolean;
  issues: ValidationIssue[];
  checked_at: IsoDateTime;
}

/** Valor JSON serializável estritamente tipado (zero any). */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type StepAuditKind = "approval" | "quarantine" | "reconciliation" | "system";

export interface StepAuditNote {
  at: IsoDateTime;
  kind: StepAuditKind;
  actor: string;
  summary: string;
  remote_ref?: string;
  justification?: string;
}

export interface RunStep {
  node_id: string;
  label: string;
  node_kind?: NodeKind;
  /** Subtipo do catálogo de nós (ex.: `logic_if_else`, `action_http`, `gov_approval`). */
  subtype?: string;
  status: StepStatus;
  /** Número da tentativa executada (1-based inteiro). */
  attempt?: number;
  /** Código de erro estruturado quando a etapa falha (ex.: `BUDGET_EXCEEDED`). */
  error_code?: string;
  /** Mensagem diagnóstica da falha da etapa. */
  error_message?: string;
  started_at: IsoDateTime | null;
  finished_at: IsoDateTime | null;
  /** Duração exata da etapa em milissegundos inteiros (sem float). */
  duration_ms?: number | null;
  output_summary?: string;
  /** Indica se a etapa possui porta `quarantined` ativa ou reteve linhas. */
  quarantine_port?: boolean;
  quarantined_rows_count?: number;
  /** Chave de idempotência associada a efeitos externos ou alçadas nesta etapa. */
  idempotency_key?: string | null;
  /** Payloads demonstrativos serializáveis para o Inspetor de Payload & Evidência. */
  input_payload?: Record<string, JsonValue>;
  output_payload?: Record<string, JsonValue>;
  /** Trilha de auditoria específica da etapa (justificativas, notas de reconciliação, remote_ref). */
  audit_notes?: StepAuditNote[];
}

export interface RunSummary {
  id: string;
  organization_id: string;
  workflow_id: string;
  workflow_code: string;
  workflow_name: string;
  /** Versão executada da automação (ex.: "v1.7-sombra", "v3.2", "r3 · rascunho"). */
  workflow_version?: string;
  mode: RunMode;
  status: RunStatus;
  started_at: IsoDateTime;
  finished_at: IsoDateTime | null;
  /** Duração total da execução em milissegundos inteiros (sem float). */
  duration_ms?: number | null;
  /** Custo de IA simulado em centavos inteiros exatos (sem float). */
  estimated_ai_cost_cents?: number;
  /** Valor monetário envolvido (string decimal, ex.: "12873.40") */
  amount_decimal: string | null;
  reference: string;
  /** Resumo dinâmico de pendência/impacto derivado do store. */
  pending_summary?: string | null;
  /** Sinalizadores dinâmicos de pendências abertas vinculadas a esta execução. */
  has_pending_approval?: boolean;
  has_open_quarantine?: boolean;
  has_uncertain_external_op?: boolean;
  /** Identificador do usuário que disparou a execução, ou `null` quando automática (LV-59). */
  triggered_by_user_id: string | null;
  /** Origem do disparo da execução (LV-59). */
  trigger_kind: RunTriggerKind;
  /** Identificador da execução original quando esta execução foi criada via `retryRun` (LV-63). */
  retry_of_run_id: string | null;
  /** Motivo auditado do cancelamento quando `status === "cancelled"` (LV-63). */
  cancel_reason: string | null;
}

export interface RunDetail extends RunSummary {
  steps: RunStep[];
  idempotency_key: string;
}

export interface CancelRunRequest {
  idempotency_key: string;
  reason?: string;
}

export interface RetryRunRequest {
  idempotency_key: string;
  input?: Record<string, JsonValue>;
  input_file_ids?: string[];
}

export type RunEventType =
  | "run_started"
  | "step_started"
  | "step_succeeded"
  | "step_failed"
  | "step_skipped"
  | "step_retry_scheduled"
  | "step_would_execute"
  | "approval_requested"
  | "approval_decided"
  | "approval_expired"
  | "quarantine_opened"
  | "quarantine_resolved"
  | "external_op_uncertain"
  | "external_op_reconciled"
  | "budget_exceeded"
  | "run_succeeded"
  | "run_failed"
  | "run_cancelled";

export type RunEventActorKind = "user" | "system" | "trigger";

export interface RunEventActor {
  kind: RunEventActorKind;
  user_id?: string;
  name?: string;
}

export interface RunEvent {
  id: string;
  organization_id: string;
  run_id: string;
  seq: number;
  at: IsoDateTime;
  type: RunEventType;
  node_id: string | null;
  actor: RunEventActor;
  data: Record<string, JsonValue>;
}

export type AuditEventActorKind = "user" | "system" | "platform_support";

export interface AuditEventActor {
  kind: AuditEventActorKind;
  user_id?: string;
  name?: string;
  ip?: string;
}

export interface AuditEventChange {
  field: string;
  from?: JsonValue;
  to?: JsonValue;
}

export interface AuditEvent {
  id: string;
  organization_id: string;
  at: IsoDateTime;
  actor: AuditEventActor;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_label?: string;
  request_id?: string;
  summary: string;
  changes?: AuditEventChange[];
}

export interface AuditEventFilter extends PageRequest {
  from?: string;
  to?: string;
  actor_user_id?: string;
  entity_type?: string;
  entity_id?: string;
  action?: string;
}

export type UploadFilePurpose = "run_input";

export interface UploadFileRequest {
  purpose: UploadFilePurpose;
}

export interface FileRef {
  id: string;
  organization_id: string;
  name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  created_at: IsoDateTime;
  expires_at: IsoDateTime;
}

export interface ThreeWayMatchEvidence {
  kind: "three_way_match";
  divergence_summary: string;
  nfe_xml: {
    access_key: string;
    invoice_number: string;
    ncm: string;
    billed_qty: DecimalString;
    unit_price_cents: number;
    issued_at: IsoDateTime;
  };
  purchase_order: {
    po_number: string;
    buyer: string;
    ordered_qty: DecimalString;
    contracted_price_cents: number;
    tolerance_rule: string;
  };
  dock_receipt: {
    receipt_id: string;
    dock: string;
    inspector: string;
    received_qty: DecimalString;
    damaged_qty: DecimalString;
    received_at: IsoDateTime;
  };
}

export interface StockTurnoverEvidence {
  kind: "stock_turnover";
  divergence_summary: string;
  wms_position: {
    warehouse: string;
    free_stock_qty: DecimalString;
    in_transit_qty: DecimalString;
    safety_stock_qty: DecimalString;
    /** Dias de cobertura como string decimal exata (ex.: "3.5"), sem float */
    coverage_days_decimal: DecimalString;
  };
  turnover_history: {
    abc_class: "A" | "B" | "C";
    avg_daily_consumption: DecimalString;
    consumed_30d: DecimalString;
    consumed_60d: DecimalString;
    consumed_90d: DecimalString;
  };
  replenishment_policy: {
    supplier_name: string;
    lead_time_days: number;
    min_lot_qty: DecimalString;
    budget_cap_cents: number;
  };
}

export type GenericEvidenceFieldFormat = "text" | "money_cents" | "decimal" | "date" | "code";

export interface GenericEvidenceField {
  label: string;
  value: string;
  format?: GenericEvidenceFieldFormat;
}

export interface GenericEvidenceSource {
  label: string;
  ref?: string;
}

export interface GenericApprovalEvidence {
  kind: "generic";
  divergence_summary?: string;
  fields: GenericEvidenceField[];
  sources?: GenericEvidenceSource[];
}

export type ApprovalItemEvidence =
  ThreeWayMatchEvidence | StockTurnoverEvidence | GenericApprovalEvidence;

export interface ApprovalBatchItem {
  id: string;
  sku: string;
  description: string;
  unit: string;
  /** Quantidade sugerida como string decimal exata (sem float) */
  suggested_qty_decimal: DecimalString;
  /** Quantidade aprovada como string decimal exata (sem float) */
  approved_qty_decimal: DecimalString;
  /** Preço unitário em centavos inteiros exatos */
  unit_price_cents: number;
  selected: boolean;
  evidence: ApprovalItemEvidence;
}

export interface Approval {
  id: string;
  organization_id: string;
  run_id: string;
  workflow_code: string;
  title: string;
  reason: string;
  status: ApprovalStatus;
  mode: RunMode;
  target_system: string;
  expected_preview_sha256: string;
  /** Soma sugerida em centavos inteiros exatos */
  suggested_total_cents: number;
  /** Soma aprovada em centavos inteiros exatos */
  approved_total_cents: number;
  amount_decimal: DecimalString | null;
  requested_at: IsoDateTime;
  /** Identificador do usuário solicitante, ou `null` quando o gatilho foi automático (LV-59). */
  requested_by_user_id: string | null;
  sla_due_at: IsoDateTime;
  revision: number;
  items: ApprovalBatchItem[];
  justification?: string;
  decision_comment?: string;
  decision_idempotency_key?: string;
  decided_at?: IsoDateTime;
  /** Identificador do usuário que decidiu a aprovação (presente após decisão — LV-59). */
  decided_by_user_id?: string;
  /** Metadados de encaminhamento para alçada superior quando o valor excede o teto do perfil. */
  escalated_to_role?: "manager" | "org_admin" | null;
  escalated_to_name?: string | null;
  escalated_by_name?: string | null;
  escalated_at?: IsoDateTime | null;
  escalation_reason?: string | null;
}

export interface EscalateApprovalRequest {
  reason?: string;
  expected_revision?: number;
}

export interface DecideApprovalRequest {
  idempotency_key: string;
  expected_preview_sha256: string;
  decision: "approved" | "rejected";
  selected_item_ids?: string[];
  /** Mapa `item_id -> quantidade aprovada` como string decimal exata (sem float). */
  item_overrides?: Record<string, DecimalString>;
  justification?: string;
  expected_revision?: number;
}

export interface StartRunRequest {
  idempotency_key: string;
  workflow_id: string;
  mode: RunMode;
  reference?: string;
  /** Grafo em rascunho opcional para simulação no editor (usado apenas em mode === 'simulation'). */
  draft_graph?: WorkflowGraph;
  /** Payload inicial estruturado entregue sob `trigger` no motor de execução (LV-63). */
  input?: Record<string, JsonValue>;
  /** Identificadores de arquivos previamente enviados via `POST /api/v1/files` (LV-63). */
  input_file_ids?: string[];
}

export interface ReconcileRequest {
  idempotency_key: string;
  action: ReconcileAction;
  note?: string;
  remote_ref?: string;
}

export interface RemoteVerificationResult {
  checked_at: IsoDateTime;
  remote_found: boolean;
  remote_status: string;
  suggested_remote_ref: string | null;
  summary: string;
}

export interface ReconcileAuditEntry {
  at: IsoDateTime;
  action: ReconcileAction;
  note?: string;
  remote_ref?: string;
}

export interface ExternalOp {
  id: string;
  organization_id: string;
  run_id: string;
  workflow_code: string;
  target_system: string;
  operation_label: string;
  idempotency_key: string;
  /** Valor em centavos inteiros exatos */
  amount_cents: number | null;
  status: "uncertain" | "committed" | "retry_authorized" | "aborted";
  failure_reason: string;
  dispatched_at: IsoDateTime;
  remote_ref: string | null;
  last_verification: RemoteVerificationResult | null;
  audit_log: ReconcileAuditEntry[];
  revision: number;
}

export interface ReconcileExternalOpRequest {
  idempotency_key: string;
  action: ReconcileAction;
  note?: string;
  remote_ref?: string;
  expected_revision?: number;
}

export interface PageRequest {
  cursor?: string;
  limit?: number;
  search?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  next_cursor: string | null;
  total: number;
  status_counts?: Record<string, number>;
}

export interface FieldValidationError {
  field: string;
  message: string;
  code?: string;
}

export interface BlockingDependency {
  id: string;
  label: string;
  type: string;
}

export interface ApiErrorDetails {
  blocking_dependencies?: BlockingDependency[];
  retry_after_seconds?: number;
  rule?: GovernanceBlockRule;
  /** Teto de alçada aplicável em centavos inteiros quando `rule === "approval_ceiling"`. */
  ceiling_cents?: number;
  /** Identificador da janela de congelamento ativa quando `rule === "freeze_window"`. */
  freeze_window_id?: string;
  /** Timestamp ISO-8601 UTC de término da janela quando `rule === "freeze_window"`. */
  freeze_window_ends_at?: IsoDateTime;
  /** Métrica de cota excedida em `409 QUOTA_EXCEEDED` (LV-63). */
  quota?: QuotaMetricKey;
  /** Limite contratado da métrica em `409 QUOTA_EXCEEDED` (inteiro exato). */
  limit?: number;
  /** Uso atual apurado da métrica em `409 QUOTA_EXCEEDED` (inteiro exato). */
  used?: number;
  /** Módulo desabilitado em `403 MODULE_DISABLED` (LV-63). */
  module?: EnabledPlatformModule;
}

export interface DeletionResult {
  id: string;
  deletion_mode: "hard" | "soft";
  /** `null` quando `deletion_mode === "hard"`, ou timestamp ISO-8601 quando `deletion_mode === "soft"`. */
  deleted_at: string | null;
}

export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_LOCKED"
  | "MFA_INVALID_CODE"
  | "MFA_CHALLENGE_EXPIRED"
  | "SSO_DOMAIN_NOT_ALLOWED"
  | "SSO_ASSERTION_INVALID"
  | "SSO_USER_NOT_PROVISIONED"
  | "FORBIDDEN"
  | "MODULE_DISABLED"
  | "CSRF_TOKEN_INVALID"
  | "NOT_FOUND"
  | "REVISION_CONFLICT"
  | "GOVERNANCE_BLOCKED"
  | "DEPENDENCY_CONFLICT"
  | "INVALID_STATE"
  | "DUPLICATE_RESOURCE"
  | "IDEMPOTENCY_KEY_REUSED"
  | "QUOTA_EXCEEDED"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "NETWORK_ERROR"
  | "TIMEOUT_ERROR";

export class VerticeApiError extends Error {
  /** Identificador de correlação retornado pelo servidor (`X-Request-Id` / `request_id`). */
  public readonly request_id: string | undefined;
  /** Lista de erros por campo (contrato snake_case FastAPI; espelha `fieldErrors`). */
  public readonly field_errors: FieldValidationError[];
  /** Detalhes estruturados opcionais (ex.: `blocking_dependencies` em `409 DEPENDENCY_CONFLICT`). */
  public readonly details?: ApiErrorDetails;

  constructor(
    public readonly code: ApiErrorCode,
    public readonly status: number,
    message: string,
    public readonly fieldErrors: FieldValidationError[] = [],
    requestId?: string,
    details?: ApiErrorDetails,
  ) {
    super(message);
    this.name = "VerticeApiError";
    this.field_errors = fieldErrors;
    this.request_id = requestId;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export type RunStatusGroup = "waiting_action" | "reconciliation" | "failed_other";
export type RunStatusFilter = "all" | RunStatusGroup | "succeeded";
export type RunStatusQuery = RunStatus | RunStatusGroup;

export interface WorkflowFilter extends PageRequest {
  status?: WorkflowStatus;
  department?: Department;
}

export interface RunFilter extends PageRequest {
  workflow_id?: string;
  status?: RunStatusQuery;
  mode?: RunMode;
  /** Data inicial inclusiva (YYYY-MM-DD ou ISO-8601). */
  from?: string;
  /** Data final inclusiva (YYYY-MM-DD ou ISO-8601). */
  to?: string;
}

export type QuarantineStatus = "open" | "released" | "discarded";

export interface ApprovalFilter extends PageRequest {
  status?: ApprovalStatus;
  run_id?: string;
  workflow_id?: string;
  /** Data inicial inclusiva (YYYY-MM-DD ou ISO-8601). */
  from?: string;
  /** Data final inclusiva (YYYY-MM-DD ou ISO-8601). */
  to?: string;
}

export interface QuarantineFilter extends PageRequest {
  status?: QuarantineStatus;
  run_id?: string;
}

export interface AgentFilter extends PageRequest {
  status?: AgentStatus;
}

export type OverviewPeriod = "today" | "7d" | "30d";

export interface OverviewFilter {
  period?: OverviewPeriod;
  from?: string;
  to?: string;
  tz?: string;
}
export type DefaultDepartmentSlug = "financeiro_fiscal" | "compras" | "operacoes" | "comercial";
export type Department = DefaultDepartmentSlug | (string & {});
export type QueueKind = "approval" | "quarantine" | "reconciliation";

export type WorkflowCreationOrigin =
  "blank_assistant" | "template_three_way_match" | "template_anti_rupture_curve_a";

export interface CreateWorkflowRequest {
  origin: WorkflowCreationOrigin;
  name?: string;
  description?: string;
  department?: Department;
  owner?: string;
  /** Instrução inicial em linguagem natural enviada ao Assistente Vértice */
  assistant_prompt?: string;
}

export interface QuarantineRow {
  id: string;
  line_number: number;
  source_ref: string;
  sku: string;
  field: string;
  raw_value: string;
  expected_rule: string;
  error_code: string;
  reason: string;
  /** Impacto da linha retida em centavos inteiros exatos */
  amount_cents: number;
}

export interface QuarantineRecord {
  id: string;
  organization_id: string;
  run_id: string;
  workflow_code: string;
  title: string;
  reason: string;
  target_system: string;
  total_rows_ingested: number;
  valid_rows_forwarded: number;
  rows: QuarantineRow[];
  amount_decimal: string | null;
  detected_at: IsoDateTime;
  status: QuarantineStatus;
  revision: number;
  discard_justification?: string;
  resolution_justification?: string;
  resolved_at?: IsoDateTime;
}

export interface ResolveQuarantineRequest {
  idempotency_key: string;
  action: "release" | "discard";
  justification?: string;
  expected_revision: number;
}

export interface OperationalQueueItem {
  id: string;
  kind: QueueKind;
  ref_id: string;
  run_id: string;
  workflow_code: string;
  title: string;
  detail: string;
  mode: RunMode;
  run_status: RunStatus;
  amount_decimal: string | null;
  due_at: IsoDateTime | null;
  sla_near: boolean;
  revision: number;
}

export interface SeriesPoint {
  label: string;
  current_runs: number;
  previous_runs: number;
  current_interventions: number;
  previous_interventions: number;
}

export interface NavigationCounts {
  inbox_pending: number;
  runs_attention: number;
}

export interface OperationsOverview {
  period: OverviewPeriod;
  /** Instante de referência dos dados demonstrativos */
  reference_at: IsoDateTime;
  /** Intervalo efetivo aplicado quando filtrado por datas (YYYY-MM-DD). */
  from?: string;
  to?: string;
  tz?: string;
  /** Rótulo descritivo do intervalo calculado. */
  range_label?: string;
  active_automations: { value: number; total: number };
  eligible_runs: { value: number; previous: number; spark: number[] };
  simulated_hours: { value_tenths: number; ai_cost_cents: number; spark: number[] };
  human_pending: { value: number; sla_near: number; reconciliation: number; spark: number[] };
  series: SeriesPoint[];
  health: { succeeded: number; total: number };
  by_department: { department: Department; label: string; count: number }[];
  /** heatmap[weekday 0=Seg..6=Dom][band 0..3] */
  heatmap: number[][];
  queue: OperationalQueueItem[];
}

export interface PrototypeStoreCounts {
  workflows: number;
  runs: number;
  pending_approvals: number;
  open_quarantines: number;
  uncertain_external_ops: number;
}

export interface PrototypeSnapshot {
  mock_prototype: true;
  schema_version: string;
  storage_key: string;
  organization_id?: string;
  exported_at: IsoDateTime;
  counts: PrototypeStoreCounts;
  data: {
    workflows: WorkflowDetail[];
    runs: RunDetail[];
    approvals: Approval[];
    quarantine: QuarantineRecord[];
    external_ops: ExternalOp[];
  };
}

export type InstalledTemplateResult =
  | {
      kind: "workflow";
      template_id: string;
      created_id: string;
      target_route: string;
      workflow: WorkflowDetail;
    }
  | {
      kind: "agent";
      template_id: string;
      created_id: string;
      target_route: string;
      agent: AgentEntity;
    };

/**
 * Contrato de produção Vértice ↔ FastAPI (100% livre de métodos `*Demo` ou de protótipo).
 * Utilitários exclusivos do ambiente de demonstração local ficam isolados em `IPrototypeTools`.
 */
export interface IVerticeApiClient {
  readonly isMockMode: boolean;

  /* ── Sessão, Conta Pessoal & Multi-Tenant ──────────────────────────────── */
  getSession(): Promise<SessionState>;
  renewSession(): Promise<AuthenticatedSession>;
  switchOrganization(orgId: string): Promise<SessionState>;
  enterCeoSupportMode(orgId: string, reason: string): Promise<SessionState>;
  exitCeoSupportMode(): Promise<SessionState>;
  login(email: string, password: string): Promise<LoginResult>;
  verifyMfaChallenge(req: VerifyMfaChallengeRequest): Promise<AuthenticatedSession>;
  discoverSso(req: DiscoverSsoRequest): Promise<SsoDiscoveryResult>;
  startSso(req: StartSsoRequest): Promise<StartSsoResult>;
  logout(): Promise<SessionState>;
  requestPasswordReset(email: string): Promise<void>;
  confirmPasswordReset(token: string, newPassword: string): Promise<void>;
  resolveInviteToken(token: string): Promise<InviteTokenResolution>;
  acceptInvite(token: string, req: AcceptInviteRequest): Promise<SessionState>;
  getMyProfile(): Promise<UserProfile>;
  updateMyProfile(req: UpdateMyProfileRequest): Promise<UserProfile>;
  startMfaEnrollment(): Promise<MfaEnrollment>;
  confirmMfaEnrollment(req: ConfirmMfaEnrollmentRequest): Promise<ConfirmMfaEnrollmentResult>;
  disableMfa(req: DisableMfaRequest): Promise<UserProfile>;
  getNotificationPreferences(): Promise<NotificationPreferences>;
  updateNotificationPreferences(req: NotificationPreferences): Promise<NotificationPreferences>;
  listOrganizations(): Promise<OrganizationSummary[]>;

  /* ── Automações (Workflows) ────────────────────────────────────────────── */
  listWorkflows(filter?: WorkflowFilter): Promise<PaginatedResponse<WorkflowSummary>>;
  getWorkflow(id: string): Promise<WorkflowDetail>;
  createWorkflow(req: CreateWorkflowRequest): Promise<WorkflowDetail>;
  duplicateWorkflow(id: string): Promise<WorkflowDetail>;
  patchWorkflowDraft(id: string, req: PatchDraftRequest): Promise<WorkflowDetail>;
  transitionWorkflowStatus(
    id: string,
    req: TransitionWorkflowStatusRequest,
  ): Promise<WorkflowDetail>;
  validateWorkflow(id: string, draftGraph?: WorkflowGraph): Promise<ValidationReport>;
  listWorkflowVersions(
    id: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<WorkflowVersionSummary>>;
  getWorkflowVersion(id: string, revision: number): Promise<WorkflowVersionRecord>;
  restoreWorkflowVersion(
    id: string,
    revision: number,
    expectedRevision: number,
  ): Promise<WorkflowDetail>;
  testWorkflowNode(
    workflowId: string,
    nodeId: string,
    draftGraph: WorkflowGraph,
  ): Promise<NodeTestResult>;
  getWorkflowTriggers(id: string): Promise<WorkflowTriggers>;
  rotateWebhookSecret(id: string, req: RotateWebhookSecretRequest): Promise<RotatedWebhookSecret>;
  deleteWorkflow(workflowId: string): Promise<DeletionResult>;

  /* ── Execuções, Aprovações, Quarentena e Reconciliação ─────────────────── */
  listRuns(filter?: RunFilter): Promise<PaginatedResponse<RunSummary>>;
  getRun(id: string): Promise<RunDetail>;
  startRun(req: StartRunRequest): Promise<RunDetail>;
  cancelRun(id: string, req: CancelRunRequest): Promise<RunDetail>;
  retryRun(id: string, req: RetryRunRequest): Promise<RunDetail>;
  listRunEvents(runId: string, page?: PageRequest): Promise<PaginatedResponse<RunEvent>>;
  uploadFile(file: Blob, req: UploadFileRequest): Promise<FileRef>;
  reconcileRun(id: string, req: ReconcileRequest): Promise<RunDetail>;
  getExternalOp(idOrRunId: string): Promise<ExternalOp>;
  reconcileExternalOp(idOrRunId: string, req: ReconcileExternalOpRequest): Promise<ExternalOp>;
  listApprovals(filter?: ApprovalFilter): Promise<PaginatedResponse<Approval>>;
  getApproval(id: string): Promise<Approval>;
  decideApproval(id: string, req: DecideApprovalRequest): Promise<Approval>;
  escalateApproval(id: string, req?: EscalateApprovalRequest): Promise<Approval>;
  listQuarantines(filter?: QuarantineFilter): Promise<PaginatedResponse<QuarantineRecord>>;
  getQuarantine(id: string): Promise<QuarantineRecord>;
  resolveQuarantine(id: string, req: ResolveQuarantineRequest): Promise<QuarantineRecord>;
  getOperationsOverview(filter: OverviewFilter): Promise<OperationsOverview>;
  getNavigationCounts(): Promise<NavigationCounts>;

  /* ── Central de Integrações v2 & Variáveis ─────────────────────────────── */
  listConnectors(): Promise<ConnectorDefinition[]>;
  getConnector(slug: string): Promise<ConnectorDefinition>;
  listConnections(connectorSlug?: string): Promise<ConnectorConnection[]>;
  createConnection(req: CreateConnectionRequest): Promise<ConnectorConnection>;
  updateConnection(id: string, req: UpdateConnectionRequest): Promise<ConnectorConnection>;
  testConnection(reqOrId: string | TestConnectionRequest): Promise<ConnectionTestResult>;
  disconnectConnection(id: string): Promise<ConnectorConnection>;
  initiateConnectionOAuth(connectionId: string): Promise<OAuthInitiationResult>;
  completeConnectionOAuth(req: CompleteConnectionOAuthRequest): Promise<ConnectorConnection>;
  reauthorizeConnection(connectionId: string): Promise<ConnectorConnection>;
  listConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]>;
  refreshConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]>;
  upsertCustomHttpOperation(
    connectionId: string,
    op: UpsertCustomHttpOperationRequest,
  ): Promise<ConnectorCapability>;
  listConnectionUsage(
    connectionId: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<ConnectionUsageLog>>;
  listVariables(env?: VariableEnvironment): Promise<EnvironmentVariable[]>;
  upsertVariable(req: UpsertVariableRequest): Promise<EnvironmentVariable>;
  deleteVariable(id: string): Promise<void>;

  /* ── Servidores MCP Governados (Etapa 22) ──────────────────────────────── */
  discoverMcpServer(req: DiscoverMcpServerRequest): Promise<McpServerDiscoveryResult>;
  createMcpConnection(req: CreateMcpConnectionRequest): Promise<ConnectorConnection>;
  updateMcpToolPolicies(
    connectionId: string,
    req: UpdateMcpToolPoliciesRequest,
  ): Promise<ConnectorConnection>;
  approveMcpToolChange(
    connectionId: string,
    toolKey: string,
    req: ApproveMcpToolChangeRequest,
  ): Promise<ConnectorConnection>;
  checkMcpServerChanges(connectionId: string): Promise<ConnectorConnection>;
  deleteMcpServer(connectionId: string): Promise<DeletionResult>;
  listMcpDomainRules(): Promise<McpDomainAllowlistRule[]>;
  upsertMcpDomainRule(req: UpsertMcpDomainRuleRequest): Promise<McpDomainAllowlistRule>;
  deleteMcpDomainRule(id: string): Promise<void>;

  /* ── Provedores de IA (BYOK) & Agentes ─────────────────────────────────── */
  listAiProviders(): Promise<AiProviderConfig[]>;
  upsertAiProvider(req: UpsertAiProviderRequest): Promise<AiProviderConfig>;
  addAiProviderKey(providerId: string, req: AddAiProviderKeyRequest): Promise<AiProviderConfig>;
  revokeAiProviderKey(providerId: string, keyId: string): Promise<AiProviderConfig>;
  validateAiKeyFormat(providerId: string, keyId: string): Promise<AiKeyFormatValidationResult>;
  setDefaultAiModel(providerId: string, modelId: string): Promise<AiProviderConfig>;
  getAiFallbackPolicy(): Promise<AiFallbackPolicy>;
  saveAiFallbackPolicy(policy: SaveAiFallbackPolicyRequest): Promise<AiFallbackPolicy>;
  deleteAiProvider(providerId: string): Promise<DeletionResult>;
  listAgents(filter?: AgentFilter): Promise<PaginatedResponse<AgentSummary>>;
  getAgent(id: string): Promise<AgentEntity>;
  listAgentVersions(
    id: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<AgentVersionSnapshot>>;
  createAgent(req: CreateAgentRequest): Promise<AgentEntity>;
  updateAgent(id: string, req: UpdateAgentRequest): Promise<AgentEntity>;
  duplicateAgent(id: string): Promise<AgentEntity>;
  restoreAgentVersion(id: string, version: number): Promise<AgentEntity>;
  runAgentPlayground(id: string, prompt: string): Promise<AgentPlaygroundMessage>;
  deleteAgent(agentId: string): Promise<DeletionResult>;

  /* ── Equipe, Governança, Notificações & Cotas/Telemetria ───────────────── */
  listDepartments(): Promise<DepartmentEntity[]>;
  upsertDepartment(req: UpsertDepartmentRequest): Promise<DepartmentEntity>;
  deleteDepartment(id: string): Promise<void>;
  listTeams(): Promise<TeamEntity[]>;
  upsertTeam(req: UpsertTeamRequest): Promise<TeamEntity>;
  listRoles(): Promise<CustomRoleEntity[]>;
  upsertRole(req: UpsertRoleRequest): Promise<CustomRoleEntity>;
  listMembers(page?: PageRequest): Promise<PaginatedResponse<OrganizationMember>>;
  getMemberActivitySummary(memberId: string): Promise<MemberActivitySummary>;
  inviteMember(req: InviteMemberRequest): Promise<OrganizationMember>;
  updateMember(id: string, req: UpdateMemberRequest): Promise<OrganizationMember>;
  toggleMemberStatus(id: string): Promise<OrganizationMember>;
  removeTeamMember(memberId: string): Promise<DeletionResult>;
  listFreezeWindows(): Promise<FreezeWindowEntity[]>;
  upsertFreezeWindow(req: UpsertFreezeWindowRequest): Promise<FreezeWindowEntity>;
  deleteFreezeWindow(id: string): Promise<void>;
  getOrgSecuritySettings(): Promise<OrgSecuritySettings>;
  saveOrgSecuritySettings(req: SaveOrgSecuritySettingsRequest): Promise<OrgSecuritySettings>;
  listAuditEvents(filter?: AuditEventFilter): Promise<PaginatedResponse<AuditEvent>>;
  listTemplates(kind?: TemplateKind, segment?: TemplateSegment): Promise<TemplateItem[]>;
  installTemplate(templateId: string): Promise<InstalledTemplateResult>;
  listNotifications(page?: PageRequest): Promise<PaginatedResponse<NotificationItem>>;
  markNotificationRead(id: string): Promise<NotificationItem>;
  markAllNotificationsRead(): Promise<NotificationItem[]>;
  getOrganizationUsage(): Promise<OrganizationUsageSummary>;
  requestCapacityRevision(req: CreateCapacityRevisionRequest): Promise<CapacityRevisionRequest>;
  listCapacityRevisionRequests(orgId?: string): Promise<CapacityRevisionRequest[]>;
  updateOrganizationEntitlements(
    orgId: string,
    req: UpdateOrganizationEntitlementsRequest,
  ): Promise<OrganizationEntitlements>;

  /* ── Painel Executivo Vértice (CEO) ────────────────────────────────────── */
  getPlatformOverview(): Promise<PlatformOverviewMetrics>;
  getPlatformAdminDetails(): Promise<PlatformAdminDetails>;
  createOrganization(req: CreateOrganizationRequest): Promise<OrganizationSummary>;
  updateOrganizationAdmin(
    orgId: string,
    req: UpdateOrganizationAdminRequest,
  ): Promise<OrganizationSummary>;
  deleteOrganization(organizationId: string): Promise<DeletionResult>;
  updateGlobalConnectorAvailability(
    slug: string,
    availability: ConnectorAvailability,
  ): Promise<ConnectorDefinition>;
  listGlobalSupportTickets(): Promise<SupportTicket[]>;
  resolveSupportTicket(
    ticketId: string,
    nextStatus?: "in_progress" | "resolved",
  ): Promise<SupportTicket>;
}

export interface DemoAccessHints {
  ceoName: string;
  ceoEmail: string;
  ceoPasscode: string;
  demoUserPassword: string;
  demoMfaCode: string;
  demoMfaRecoveryCode: string;
}

export interface MockFailureModeConfig {
  method?: keyof IVerticeApiClient;
  status: number;
  code: ApiErrorCode;
  message?: string;
  retryAfterSeconds?: number;
}

/**
 * Ferramentas exclusivas do ambiente local de demonstração/protótipo (`VITE_USE_MOCK_API=true`).
 * Nunca expostas no contrato de produção FastAPI (`IVerticeApiClient`).
 */
export interface IPrototypeTools {
  switchDemoRole(role: PlatformRole): Promise<SessionState>;
  unlockCeoTestMode(passcode: string): Promise<SessionState>;
  getDemoAccessHints(): Promise<DemoAccessHints>;
  /** Recupera o último token temporário de redefinição registrado no mock (apenas protótipo). */
  getLatestPasswordResetToken(email: string): Promise<string | null>;
  /** Simula localmente uma alteração de descrição ou schema_hash de ferramenta MCP. */
  simulateMcpDrift(connectionId: string, kind: McpToolChangeKind): Promise<ConnectorConnection>;
  /** Injeta falha simulada em chamadas de `IVerticeApiClient` no mock (ou limpa com `null`). */
  setMockFailureMode(config: MockFailureModeConfig | null): Promise<void>;
  exportPrototypeSnapshot(): Promise<PrototypeSnapshot>;
  resetPrototypeStore(): Promise<void>;
  /** Atalho demonstrativo legado para alternar perfil de cotas de referência no protótipo. */
  requestPlanChangeDemo(newPlan: OrganizationPlan): Promise<OrganizationSummary>;
}
