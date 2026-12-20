import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiEndpointMethod } from "@/domain/endpointAccess";
import { CONTRACT_ROUTES, type ContractRoute } from "@/services/contractRoutes";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
import {
  VerticeApiError,
  type AgentEntity,
  type AgentPlaygroundMessage,
  type AgentSummary,
  type AgentVersionSnapshot,
  type AiFallbackPolicy,
  type AiKeyFormatValidationResult,
  type AiProviderConfig,
  type Approval,
  type AuditEvent,
  type CapacityRevisionRequest,
  type ConnectionTestResult,
  type ConnectionUsageLog,
  type ConnectorCapability,
  type ConnectorConnection,
  type ConnectorDefinition,
  type CustomRoleEntity,
  type DeletionResult,
  type DepartmentEntity,
  type EnvironmentVariable,
  type ExternalOp,
  type FileRef,
  type FreezeWindowEntity,
  type InstalledTemplateResult,
  type InviteTokenResolution,
  type McpDomainAllowlistRule,
  type McpServerDiscoveryResult,
  type MemberActivitySummary,
  type NavigationCounts,
  type NodeTestResult,
  type NotificationItem,
  type NotificationPreferences,
  type OAuthInitiationResult,
  type OperationsOverview,
  type OrgSecuritySettings,
  type OrganizationEntitlements,
  type OrganizationMember,
  type OrganizationSummary,
  type OrganizationUsageSummary,
  type PaginatedResponse,
  type PlatformAdminDetails,
  type PlatformOverviewMetrics,
  type QuarantineRecord,
  type RotatedWebhookSecret,
  type RunDetail,
  type RunEvent,
  type RunSummary,
  type SessionState,
  type SupportTicket,
  type TeamEntity,
  type TemplateItem,
  type UserProfile,
  type ValidationReport,
  type WorkflowDetail,
  type WorkflowGraph,
  type WorkflowSummary,
  type WorkflowTriggers,
  type WorkflowVersionRecord,
  type WorkflowVersionSummary,
} from "@/types/verticeApi";

function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

function getHeader(init: RequestInit | undefined, name: string): string | null {
  const headers = init?.headers;
  if (!headers) return null;
  if (headers instanceof Headers) return headers.get(name);
  if (Array.isArray(headers)) {
    const found = headers.find(([k]) => k.toLowerCase() === name.toLowerCase());
    return found?.[1] ?? null;
  }
  const map = headers as Record<string, string>;
  for (const [k, v] of Object.entries(map)) {
    if (k.toLowerCase() === name.toLowerCase()) return v;
  }
  return null;
}

function resolveTemplatePath(template: string, params: Record<string, string> = {}): string {
  return template.replace(/\{([^}]+)\}/g, (_match, key: string) => {
    const value = params[key];
    if (value === undefined) {
      throw new Error(`Parâmetro de path "{${key}}" ausente na fixture para "${template}".`);
    }
    return encodeURIComponent(value);
  });
}

const ORG_ID = "org_atlas_varejo";

const VALID_ENTITLEMENTS: OrganizationEntitlements = {
  contract_label: "Contrato Corporativo Enterprise",
  external_contract_ref: "CPQ-ATLAS-2026",
  monthly_run_limit: 25_000,
  max_active_agents: 25,
  max_active_flows: 50,
  ai_billing_mode: "byok",
  monthly_ai_budget_cents: 1_500_000,
  enabled_modules: ["core_governance", "enterprise_security_sso", "freeze_windows_sod"],
  updated_at: "2026-11-29T12:00:00Z",
};

const VALID_ORG: OrganizationSummary = {
  id: ORG_ID,
  slug: "atlas-varejo",
  name: "Grupo Atlas Varejo",
  segment: "varejo",
  cnpj: "08.441.200/0001-76",
  status: "active",
  plan: "enterprise",
  monthly_run_limit: 25_000,
  monthly_ai_budget_cents: 1_500_000,
  entitlements: VALID_ENTITLEMENTS,
  created_at: "2025-03-14T12:00:00Z",
};

const VALID_AUTH_SESSION: SessionState = {
  authenticated: true,
  expires_at: "2026-12-31T23:59:59.000Z",
  ceo_session_unlocked: false,
  support_session: null,
  user: {
    id: "usr_admin",
    name: "Ricardo Almeida",
    email: "ricardo.almeida@atlasvarejo.com.br",
    role_id: "role_atlas_org_admin",
    platform_role: "org_admin",
    approval_ceiling_cents: null,
    organization_ids: [ORG_ID],
    active_organization_id: ORG_ID,
    department_ids: ["financeiro_fiscal"],
  },
  active_organization: VALID_ORG,
  available_organizations: [VALID_ORG],
};

const VALID_ANON_SESSION: SessionState = { authenticated: false };

const VALID_PROFILE: UserProfile = {
  display_name: "Ricardo Almeida",
  job_title: "Controller",
  mfa_enrolled: true,
};

const VALID_NOTIF_PREFS: NotificationPreferences = {
  sla_email: true,
  reconciliation_immediate: true,
  daily_digest: false,
};

const VALID_INVITE: InviteTokenResolution = {
  status: "valid",
  token: "inv-token-1",
  organization_id: ORG_ID,
  organization_name: "Grupo Atlas Varejo",
  segment: "varejo",
  role: "operator",
  role_name: "Operador",
  approval_ceiling_cents: 1_000_000,
  invited_name: "Camila",
  invited_email: "camila@atlas.com",
};

const EMPTY_GRAPH: WorkflowGraph = { nodes: [], edges: [] };

const VALID_WORKFLOW_SUMMARY: WorkflowSummary = {
  id: "wf_auto_01",
  organization_id: ORG_ID,
  code: "AUTO-01",
  name: "Auditoria 3-Way Match",
  description: "Conciliação fiscal",
  department: "financeiro_fiscal",
  status: "shadow",
  revision: 7,
  active_version: "v1.7-sombra",
  owner: "Controladoria",
  updated_at: "2026-11-29T12:00:00Z",
  node_count: 12,
  deterministic_node_count: 11,
  ai_node_count: 1,
  success_rate_7d_tenths: 984,
  runs_7d_count: 142,
  has_run_history: true,
  spark_7d: [18, 22, 19, 24, 21, 20, 18],
};

const VALID_WORKFLOW_DETAIL: WorkflowDetail = {
  ...VALID_WORKFLOW_SUMMARY,
  graph: EMPTY_GRAPH,
  budget_cap_cents: 25_000_000,
  currency: "BRL",
  last_edited_by_user_id: "mem_atlas_002",
  published_by_user_id: null,
};

const VALID_WORKFLOW_PAGE: PaginatedResponse<WorkflowSummary> = {
  items: [VALID_WORKFLOW_SUMMARY],
  next_cursor: null,
  total: 1,
  status_counts: { all: 1, shadow: 1, published: 0, draft_only: 0 },
};

const VALID_WORKFLOW_VERSION_SUMMARY: WorkflowVersionSummary = {
  revision: 4,
  saved_at: "2026-11-28T10:00:00Z",
  summary: "Revisão de tolerância fiscal",
  status: "shadow",
};

const VALID_WORKFLOW_VERSION_RECORD: WorkflowVersionRecord = {
  ...VALID_WORKFLOW_VERSION_SUMMARY,
  graph: EMPTY_GRAPH,
};

const VALID_WORKFLOW_VERSIONS_PAGE: PaginatedResponse<WorkflowVersionSummary> = {
  items: [VALID_WORKFLOW_VERSION_SUMMARY],
  next_cursor: null,
  total: 1,
};

const VALID_VALIDATION_REPORT: ValidationReport = {
  workflow_id: "wf_auto_01",
  revision: 7,
  validation_source: "server_compiler",
  valid: true,
  issues: [],
  checked_at: "2026-11-29T12:00:00Z",
};

const VALID_NODE_TEST_RESULT: NodeTestResult = {
  workflow_id: "wf_auto_01",
  node_id: "src_nfe_xml",
  node_label: "Parse XML NFe",
  tested_at: "2026-11-29T12:00:00Z",
  duration_ms: 115,
  status: "succeeded",
  resolved_input: { workflow_code: "AUTO-01" },
  output_payload: { status: "ok" },
  warnings: [],
  simulation_notice: "Teste local com dados demonstrativos",
};

const VALID_RUN_SUMMARY: RunSummary = {
  id: "run_1042",
  organization_id: ORG_ID,
  workflow_id: "wf_auto_01",
  workflow_code: "AUTO-01",
  workflow_name: "Auditoria 3-Way Match",
  workflow_version: "v1.7-sombra",
  mode: "shadow",
  status: "waiting_approval",
  started_at: "2026-11-29T14:00:00Z",
  finished_at: null,
  duration_ms: 1_850,
  estimated_ai_cost_cents: 42,
  amount_decimal: "48230.75",
  reference: "NFe-080412",
  pending_summary: "Aprovação pendente",
  has_pending_approval: true,
  has_open_quarantine: false,
  has_uncertain_external_op: false,
  triggered_by_user_id: null,
  trigger_kind: "webhook",
  retry_of_run_id: null,
  cancel_reason: null,
};

const VALID_RUN_DETAIL: RunDetail = {
  ...VALID_RUN_SUMMARY,
  idempotency_key: "idem-parity-start-run-01",
  steps: [
    {
      node_id: "src_nfe_xml",
      label: "Parse XML NFe",
      node_kind: "source",
      status: "succeeded",
      started_at: "2026-11-29T14:00:00Z",
      finished_at: "2026-11-29T14:00:01Z",
      duration_ms: 1_000,
    },
  ],
};

const VALID_RUN_PAGE: PaginatedResponse<RunSummary> = {
  items: [VALID_RUN_SUMMARY],
  next_cursor: null,
  total: 1,
  status_counts: { all: 1, waiting_action: 1, reconciliation: 0, succeeded: 0, failed_other: 0 },
};

const VALID_RUN_EVENT: RunEvent = {
  id: "revt_run_1042_0001",
  organization_id: ORG_ID,
  run_id: "run_1042",
  seq: 1,
  at: "2026-11-29T14:00:00Z",
  type: "run_started",
  node_id: null,
  actor: { kind: "trigger", name: "webhook" },
  data: { mode: "shadow", trigger_kind: "webhook" },
};

const VALID_RUN_EVENTS_PAGE: PaginatedResponse<RunEvent> = {
  items: [VALID_RUN_EVENT],
  next_cursor: null,
  total: 1,
};

const VALID_WORKFLOW_TRIGGERS: WorkflowTriggers = {
  webhook: {
    url: "https://api.vertice.ai/api/v1/hooks/hk_wf_auto_01",
    auth_mode: "hmac",
    secret_preview: "whsec_••••9a4c",
    enabled: true,
    last_received_at: "2026-11-29T14:00:00Z",
  },
  schedule: null,
};

const VALID_ROTATED_WEBHOOK_SECRET: RotatedWebhookSecret = {
  url: "https://api.vertice.ai/api/v1/hooks/hk_wf_auto_01",
  auth_mode: "hmac",
  secret: "whsec_new_secret_value_0123456789abcdef",
  secret_preview: "whsec_••••cdef",
};

const VALID_FILE_REF: FileRef = {
  id: "file_001",
  organization_id: ORG_ID,
  name: "lote-nfe.csv",
  content_type: "text/csv",
  size_bytes: 2048,
  sha256: "a".repeat(64),
  created_at: "2026-11-29T14:00:00Z",
  expires_at: "2026-11-30T14:00:00Z",
};

const VALID_AUDIT_EVENT: AuditEvent = {
  id: "aud_001",
  organization_id: ORG_ID,
  at: "2026-11-29T14:20:00Z",
  actor: { kind: "user", user_id: "usr_admin", name: "Ricardo Almeida" },
  action: "workflow.published",
  entity_type: "workflow",
  entity_id: "wf_auto_01",
  entity_label: "AUTO-01",
  summary: "Automação publicada em produção.",
  changes: [{ field: "status", from: "shadow", to: "published" }],
};

const VALID_AUDIT_EVENTS_PAGE: PaginatedResponse<AuditEvent> = {
  items: [VALID_AUDIT_EVENT],
  next_cursor: null,
  total: 1,
};

const VALID_EXTERNAL_OP: ExternalOp = {
  id: "ext_901",
  organization_id: ORG_ID,
  run_id: "run_1040",
  workflow_code: "AUTO-01",
  target_system: "SAP S/4HANA",
  operation_label: "Lançamento MIRO",
  idempotency_key: "idem-ext-901-000001",
  amount_cents: 4_823_075,
  status: "uncertain",
  failure_reason: "Timeout de rede após envio",
  dispatched_at: "2026-11-29T14:05:00Z",
  remote_ref: null,
  last_verification: null,
  audit_log: [],
  revision: 2,
};

const VALID_APPROVAL: Approval = {
  id: "apr_501",
  organization_id: ORG_ID,
  run_id: "run_1042",
  workflow_code: "AUTO-01",
  title: "Divergência NFe 080412",
  reason: "Quantidade faturada acima do recebido",
  status: "pending",
  mode: "shadow",
  target_system: "SAP S/4HANA",
  expected_preview_sha256: "sha256-abc",
  suggested_total_cents: 4_823_075,
  approved_total_cents: 4_823_075,
  amount_decimal: "48230.75",
  requested_at: "2026-11-29T14:00:00Z",
  requested_by_user_id: null,
  sla_due_at: "2026-11-30T14:00:00Z",
  revision: 3,
  items: [
    {
      id: "item_1",
      sku: "SKU-001",
      description: "Produto A",
      unit: "UN",
      suggested_qty_decimal: "118",
      approved_qty_decimal: "118",
      unit_price_cents: 40_192,
      selected: true,
      evidence: {
        kind: "three_way_match",
        divergence_summary: "2 unidades avariadas",
        nfe_xml: {
          access_key: "35261142108911000180550010000804121445109281",
          invoice_number: "080412",
          ncm: "8471.30.12",
          billed_qty: "120",
          unit_price_cents: 40_192,
          issued_at: "2026-11-29T10:00:00Z",
        },
        purchase_order: {
          po_number: "PO-4500081920",
          buyer: "Mariana Costa",
          ordered_qty: "120",
          contracted_price_cents: 40_192,
          tolerance_rule: "±0%",
        },
        dock_receipt: {
          receipt_id: "REC-JND-9941",
          dock: "Doca 03",
          inspector: "Lucas Ferreira",
          received_qty: "118",
          damaged_qty: "2",
          received_at: "2026-11-29T13:00:00Z",
        },
      },
    },
  ],
};

const VALID_QUARANTINE: QuarantineRecord = {
  id: "qtn_301",
  organization_id: ORG_ID,
  run_id: "run_1041",
  workflow_code: "AUTO-01",
  title: "Linhas retidas NFe",
  reason: "NCM inválido",
  target_system: "SAP S/4HANA",
  total_rows_ingested: 20,
  valid_rows_forwarded: 19,
  rows: [
    {
      id: "qrow_1",
      line_number: 4,
      source_ref: "NFe-080410",
      sku: "SKU-009",
      field: "ncm",
      raw_value: "0000",
      expected_rule: "8 dígitos válidos",
      error_code: "INVALID_NCM",
      reason: "NCM ausente na tabela TIPI",
      amount_cents: 120_000,
    },
  ],
  amount_decimal: "1200.00",
  detected_at: "2026-11-29T11:00:00Z",
  status: "open",
  revision: 1,
};

const VALID_APPROVAL_PAGE: PaginatedResponse<Approval> = {
  items: [VALID_APPROVAL],
  next_cursor: null,
  total: 1,
  status_counts: { all: 1, pending: 1, approved: 0, rejected: 0, expired: 0, cancelled: 0 },
};

const VALID_QUARANTINE_PAGE: PaginatedResponse<QuarantineRecord> = {
  items: [VALID_QUARANTINE],
  next_cursor: null,
  total: 1,
  status_counts: { all: 1, open: 1, released: 0, discarded: 0, retried: 0 },
};

const VALID_OVERVIEW: OperationsOverview = {
  period: "7d",
  reference_at: "2026-11-29T15:00:00Z",
  from: "2026-11-22",
  to: "2026-11-29",
  tz: "America/Sao_Paulo",
  range_label: "Últimos 7 dias",
  active_automations: { value: 2, total: 3 },
  eligible_runs: { value: 142, previous: 128, spark: [18, 22, 19, 24, 21, 20, 18] },
  simulated_hours: { value_tenths: 284, ai_cost_cents: 5_396, spark: [18, 22, 19] },
  human_pending: { value: 3, sla_near: 1, reconciliation: 1, spark: [1, 0, 2] },
  series: [
    {
      label: "29/11",
      current_runs: 18,
      previous_runs: 15,
      current_interventions: 1,
      previous_interventions: 2,
    },
  ],
  health: { succeeded: 138, total: 142 },
  by_department: [{ department: "financeiro_fiscal", label: "Financeiro/Fiscal", count: 90 }],
  heatmap: [[1, 2, 3, 4]],
  queue: [],
};

const VALID_NAV_COUNTS: NavigationCounts = {
  inbox_pending: 3,
  runs_attention: 2,
};

const VALID_NOTIFICATION: NotificationItem = {
  id: "ntf_1",
  organization_id: ORG_ID,
  severity: "warning",
  kind: "approval_sla",
  title: "SLA próximo",
  description: "Aprovação pendente há 12h",
  target_route: "/inbox",
  read: false,
  created_at: "2026-11-29T14:00:00Z",
};

const VALID_NOTIFICATION_PAGE: PaginatedResponse<NotificationItem> = {
  items: [VALID_NOTIFICATION],
  next_cursor: null,
  total: 1,
};

const VALID_CAPACITY_REVISION: CapacityRevisionRequest = {
  id: "cap_1",
  organization_id: ORG_ID,
  requested_monthly_runs: 100_000,
  notes: "Q4",
  status: "requested",
  created_at: "2026-11-29T14:00:00Z",
};

const VALID_USAGE: OrganizationUsageSummary = {
  organization_id: ORG_ID,
  plan: "enterprise",
  billing_cycle_label: "01/11/2026 – 30/11/2026",
  runs_month: 19_500,
  runs_limit: 25_000,
  ai_tokens_used: 1_200_000,
  ai_cost_cents_month: 420_000,
  ai_budget_cents: 1_500_000,
  active_members: 12,
  members_limit: 50,
  active_flows: 4,
  flows_limit: 50,
  active_agents: 3,
  agents_limit: 25,
  entitlements: VALID_ENTITLEMENTS,
  capacity_revision_requests: [VALID_CAPACITY_REVISION],
  by_department: [{ department_name: "Financeiro/Fiscal", runs: 19_500, ai_spend_cents: 420_000 }],
  by_user: [
    {
      member_name: "Ricardo Almeida",
      runs_triggered: 19_500,
      approvals_decided: 12,
      ai_spend_cents: 420_000,
    },
  ],
  invoices: [
    {
      id: "inv_1",
      month_label: "Novembro / 2026",
      amount_cents: 499_000,
      status: "open",
    },
  ],
};

const VALID_ROLE: CustomRoleEntity = {
  id: "role_atlas_org_admin",
  organization_id: ORG_ID,
  name: "Admin da Empresa",
  base_role: "org_admin",
  is_system: true,
  permissions: ["inbox.view", "team.manage", "settings.manage"],
  default_approval_ceiling_cents: null,
};

const VALID_FREEZE: FreezeWindowEntity = {
  id: "frz_001",
  organization_id: ORG_ID,
  title: "Fechamento Mensal",
  reason: "Congelamento contábil",
  starts_at: "2026-12-28T00:00:00Z",
  ends_at: "2026-12-31T23:59:00Z",
  scope: "financial_only",
  active: true,
};

const VALID_SECURITY: OrgSecuritySettings = {
  organization_id: ORG_ID,
  sod_enforced: true,
  mfa_policy: "admins_only",
  sso_enabled: false,
  sso_provider: "none",
  sso_domain: "atlasvarejo.com.br",
  session_timeout_minutes: 480,
};

const VALID_HARD_DELETE = (id: string): DeletionResult => ({
  id,
  deletion_mode: "hard",
  deleted_at: null,
});

const VALID_SOFT_DELETE = (id: string): DeletionResult => ({
  id,
  deletion_mode: "soft",
  deleted_at: "2026-12-08T20:00:00Z",
});

const VALID_CAPABILITY: ConnectorCapability = {
  key: "get_order",
  kind: "action",
  label: "Buscar pedido",
  description: "Consulta pedido no ERP",
  source: "http_operation",
  input_schema: { type: "object", properties: {} },
  risk_profile: {
    reads_external: true,
    writes_external: false,
    destructive: false,
    idempotent: true,
    declared_by: "org_override",
  },
  schema_hash: "sha256-cap-001",
  sample_output_fields: [{ key: "order_id", label: "ID Pedido", type: "string", example: "PO-1" }],
};

const VALID_CONNECTOR_DEF: ConnectorDefinition = {
  slug: "sap-s4hana",
  name: "SAP S/4HANA",
  short_description: "ERP Corporativo SAP",
  category: "erp_business",
  availability: "available",
  auth_type: "oauth2",
  icon_key: "sap",
  scopes: ["read:orders"],
  config_fields: [
    {
      key: "base_url",
      label: "URL Base",
      type: "url",
      required: true,
    },
  ],
  capabilities: [VALID_CAPABILITY],
  docs_notes: "Integração corporativa SAP.",
};

const VALID_CONNECTION: ConnectorConnection = {
  id: "conn_1",
  organization_id: ORG_ID,
  connector_slug: "sap-s4hana",
  account_label: "SAP Matriz",
  environment: "production",
  status: "active",
  auth_type: "oauth2",
  masked_credential_preview: "oauth_***_9f12",
  scopes: ["read:orders"],
  config_summary: { base_url: "https://sap.atlas.local" },
  last_tested_at: "2026-11-29T12:00:00Z",
  last_test_note: "Conectado com sucesso",
  created_at: "2026-11-01T10:00:00Z",
  usage_workflow_ids: ["wf_auto_01"],
  usage_agent_ids: ["agt_01"],
  mcp_metadata: null,
};

const VALID_CONNECTION_TEST: ConnectionTestResult = {
  ok: true,
  latency_ms: 92,
  http_status: 200,
  missing_scopes: [],
  certificate_expires_in_days: 120,
  summary: "Conexão validada",
  tested_at: "2026-11-29T12:00:00Z",
  connection_id: "conn_1",
};

const VALID_OAUTH_INIT: OAuthInitiationResult = {
  connection_id: "conn_1",
  connector_slug: "sap-s4hana",
  authorization_url: "https://idp.sap.local/oauth/authorize",
  state: "state_1",
  status: "pending_authorization",
  expires_at: "2026-11-29T12:15:00Z",
  simulated: true,
  notice: "Fluxo OAuth simulado",
};

const VALID_CONNECTION_USAGE_PAGE: PaginatedResponse<ConnectionUsageLog> = {
  items: [
    {
      id: "use_1",
      connection_id: "conn_1",
      workflow_id: "wf_auto_01",
      workflow_code: "AUTO-01",
      workflow_name: "Auditoria 3-Way Match",
      source_kind: "workflow",
      capability_key: "get_order",
      last_used_at: "2026-11-29T12:00:00Z",
      calls_7d: 42,
    },
  ],
  next_cursor: null,
  total: 1,
};

const VALID_VARIABLE: EnvironmentVariable = {
  id: "var_1",
  organization_id: ORG_ID,
  key: "SAP_URL",
  value_preview: "https://sap.local",
  is_secret: false,
  environment: "production",
  description: "Endpoint SAP",
  updated_at: "2026-11-29T12:00:00Z",
  used_in_workflows: [{ id: "wf_auto_01", code: "AUTO-01", name: "Auditoria 3-Way Match" }],
  used_in_connection_ids: ["conn_1"],
};

const VALID_AI_PROVIDER: AiProviderConfig = {
  id: "aip_1",
  organization_id: ORG_ID,
  kind: "openai",
  display_name: "OpenAI Corp",
  status: "active",
  base_url: null,
  is_default_provider: true,
  default_model_id: "gpt-4.1",
  available_models: [
    {
      id: "gpt-4.1",
      label: "GPT-4.1",
      context_window_tokens: 1_047_576,
      input_cost_per_1m_cents: 1_100,
      output_cost_per_1m_cents: 4_400,
      supports_tools: true,
      supports_json_schema: true,
    },
  ],
  keys: [
    {
      id: "key_1",
      label: "Prod",
      masked_key: "sk-proj-••••••••7890",
      scope: "organization",
      status: "active",
      last_checked_at: "2026-11-29T12:00:00Z",
      monthly_budget_cents: 500_000,
      estimated_spend_cents: 42_000,
      estimated_tokens_30d: 350_000,
      last_check_note: "Formato válido",
    },
  ],
  monthly_token_limit: 5_000_000,
  monthly_budget_cents: 500_000,
  estimated_tokens_30d: 350_000,
  estimated_spend_cents: 42_000,
  latency_p50_ms: 480,
};

const VALID_AI_KEY_VALIDATION: AiKeyFormatValidationResult = {
  provider_id: "aip_1",
  key_id: "key_1",
  format_valid: true,
  checked_at: "2026-11-29T12:00:00Z",
  message: "Formato compatível com provedor OpenAI.",
};

const VALID_AI_FALLBACK: AiFallbackPolicy = {
  organization_id: ORG_ID,
  enabled: true,
  trigger_on: ["rate_limit_429"],
  ordered_chain: [{ provider_id: "aip_1", model_id: "gpt-4.1" }],
};

const VALID_AGENT_SUMMARY: AgentSummary = {
  id: "agt_01",
  organization_id: ORG_ID,
  code: "AGT-01",
  name: "Auditor NFe",
  description: "Analisa divergências fiscais",
  role_kind: "specialist",
  status: "active",
  department_label: "Financeiro/Fiscal",
  tone: "formal_audit",
  provider_id: "aip_1",
  model_id: "gpt-4.1",
  temperature_tenths: 2,
  delegated_agent_ids: [],
  shared_with: "organization",
  revision: 3,
  linked_workflows: [
    {
      id: "wf_auto_01",
      code: "AUTO-01",
      name: "Auditoria 3-Way Match",
      status: "shadow",
    },
  ],
  updated_at: "2026-11-29T12:00:00Z",
};

const VALID_AGENT: AgentEntity = {
  ...VALID_AGENT_SUMMARY,
  instructions: "Auditar NFe contra PO e recebimento.",
  tool_bindings: [
    {
      connection_id: "conn_1",
      connector_slug: "sap-s4hana",
      capability_key: "get_order",
      permission_mode: "read_only",
    },
  ],
  memory_config: {
    short_term_window_messages: 10,
    persist_entity_context: true,
    context_sources: ["erp_po"],
    max_tokens_per_run: 8_000,
    max_cost_per_run_cents: 150,
    require_human_approval_for_writes: true,
  },
};

const VALID_AGENT_PAGE: PaginatedResponse<AgentSummary> = {
  items: [VALID_AGENT_SUMMARY],
  next_cursor: null,
  total: 1,
  status_counts: { all: 1, active: 1, shadow: 0, draft: 0 },
};

const VALID_AGENT_VERSION: AgentVersionSnapshot = {
  version: 2,
  created_at: "2026-11-28T12:00:00Z",
  summary: "Ajuste fiscal",
  instructions: "Auditar NFe.",
  model_id: "gpt-4.1",
};

const VALID_AGENT_VERSIONS_PAGE: PaginatedResponse<AgentVersionSnapshot> = {
  items: [VALID_AGENT_VERSION],
  next_cursor: null,
  total: 1,
};

const VALID_PLAYGROUND_MESSAGE: AgentPlaygroundMessage = {
  id: "msg_1",
  role: "assistant",
  content: "Análise concluída sem divergências.",
  simulated_tool_calls: [
    {
      tool_label: "SAP · Buscar pedido",
      permission_mode: "read_only",
      summary: "PO-4500081920 localizado",
    },
  ],
  would_pause_for_approval: false,
  estimated_tokens: 420,
  estimated_cost_cents: 12,
  created_at: "2026-11-29T12:00:00Z",
};

const VALID_DEPARTMENT: DepartmentEntity = {
  id: "dept_1",
  organization_id: ORG_ID,
  slug: "juridico",
  name: "Jurídico",
  color_hint: "neutral",
  manager_member_id: "mem_atlas_001",
};

const VALID_TEAM: TeamEntity = {
  id: "team_1",
  organization_id: ORG_ID,
  department_id: "dept_1",
  name: "Mesa Fiscal",
  member_ids: ["mem_atlas_001"],
};

const VALID_MEMBER: OrganizationMember = {
  id: "mem_atlas_001",
  organization_id: ORG_ID,
  name: "Ricardo Almeida",
  email: "ricardo.almeida@atlasvarejo.com.br",
  role_id: "role_atlas_org_admin",
  role_name: "Admin da Empresa",
  platform_role: "org_admin",
  department_ids: ["dept_1"],
  team_ids: ["team_1"],
  approval_ceiling_cents: null,
  delegate_member_id: null,
  status: "active",
  mfa_enabled: true,
  last_active_at: "2026-11-29T12:00:00Z",
};

const VALID_MEMBER_PAGE: PaginatedResponse<OrganizationMember> = {
  items: [VALID_MEMBER],
  next_cursor: null,
  total: 1,
};

const VALID_MEMBER_ACTIVITY: MemberActivitySummary = {
  member_id: "mem_atlas_001",
  member_name: "Ricardo Almeida",
  member_email: "ricardo.almeida@atlasvarejo.com.br",
  role_name: "Admin da Empresa",
  platform_role: "org_admin",
  runs_triggered: 14,
  approvals_decided: 8,
  quarantines_resolved: 2,
  reconciliations_executed: 1,
  ai_tokens_used: 125_000,
  ai_spend_cents: 4_200,
  recent_events: [
    {
      id: "evt_1",
      at: "2026-11-29T12:00:00Z",
      kind: "approval_decided",
      title: "Aprovação concluída",
      detail: "NFe 080412 liberada",
      run_id: "run_1042",
      workflow_code: "AUTO-01",
      amount_cents: 4_823_075,
    },
  ],
};

const VALID_TEMPLATE: TemplateItem = {
  id: "tpl_3way",
  kind: "workflow",
  segment: "varejo",
  name: "Auditoria 3-Way Match",
  short_description: "Conciliação fiscal automatizada",
  required_connector_slugs: ["sap-s4hana"],
  estimated_setup_minutes: 15,
  deterministic_nodes_count: 8,
  ai_nodes_count: 1,
  highlights: ["Zero float financeiro"],
  preview_steps: ["Ingerir XML NFe", "Conciliar PO"],
};

const VALID_INSTALLED_TEMPLATE: InstalledTemplateResult = {
  kind: "workflow",
  template_id: "tpl_3way",
  created_id: "wf_auto_01",
  target_route: "/flows/wf_auto_01",
  workflow: VALID_WORKFLOW_DETAIL,
};

const VALID_PLATFORM_OVERVIEW: PlatformOverviewMetrics = {
  total_organizations: 3,
  active_organizations: 2,
  trial_organizations: 1,
  suspended_organizations: 0,
  total_runs_30d: 1_540,
  total_ai_spend_cents: 620_000,
  open_reconciliations_global: 1,
  open_support_tickets: 2,
};

const VALID_PLATFORM_ADMIN_DETAILS: PlatformAdminDetails = {
  org_usage: [
    {
      organization_id: ORG_ID,
      runs_30d: 820,
      ai_spend_cents: 420_000,
      active_members: 12,
      active_workflows: 4,
      failed_runs: 10,
      total_runs: 820,
      error_rate_tenths: 12,
      open_reconciliations: 1,
    },
  ],
  connector_active_orgs: { "sap-s4hana": 2 },
  open_reconciliations: [
    {
      external_op_id: "ext_901",
      run_id: "run_1040",
      organization_id: ORG_ID,
      organization_name: "Grupo Atlas Varejo",
      workflow_code: "AUTO-01",
      target_system: "SAP S/4HANA",
      operation_label: "Lançamento MIRO",
      amount_cents: 4_823_075,
      dispatched_at: "2026-11-29T14:05:00Z",
      failure_reason: "Timeout",
    },
  ],
  audit_logs: [
    {
      id: "aud_1",
      at: "2026-11-29T12:00:00Z",
      actor: "Kauã Marins",
      action_kind: "org_entitlements_updated",
      target_label: "Grupo Atlas Varejo",
      summary: "Limite mensal atualizado",
    },
  ],
};

const VALID_SUPPORT_TICKET: SupportTicket = {
  id: "tkt_1",
  organization_id: ORG_ID,
  organization_name: "Grupo Atlas Varejo",
  subject: "Dúvida sobre certificado A1",
  severity: "medium",
  status: "in_progress",
  created_at: "2026-11-29T12:00:00Z",
};

const VALID_MCP_DISCOVERY: McpServerDiscoveryResult = {
  server_name: "MCP ERP",
  server_version: "1.0.0",
  protocol_version: "2025-03-26",
  detected_auth_method: "secret_ref",
  resources_count: 2,
  tools: [],
  discovered_at: "2026-11-29T12:00:00Z",
  simulated: true,
  notice: "Descoberta simulada",
};

const VALID_MCP_DOMAIN_RULE: McpDomainAllowlistRule = {
  id: "mcp_dom_01",
  domain_pattern: "*.interno",
  status: "allowed",
  note: "Rede interna",
  updated_at: "2026-11-29T12:00:00Z",
  updated_by: "Kauã Marins",
};

interface InvocationFixture {
  invoke: (client: HttpVerticeApiClient) => Promise<unknown>;
  pathParams?: Record<string, string>;
  mockResponse?: () => Response;
  expectedQuery?: Record<string, string>;
  expectedIdempotencyKey?: string;
  expectedIfMatch?: string | null;
  expectedBody?: unknown;
  expectedResponse?: unknown;
}

interface MethodParityFixture extends InvocationFixture {
  variants?: Record<string, InvocationFixture>;
}

/**
 * Fixtures de invocação para 100% dos 125 métodos de `CONTRACT_ROUTES` (e suas variantes).
 * Método HTTP, path template, `X-Organization-Id`, `Idempotency-Key`, `If-Match` e status
 * são lidos diretamente de `CONTRACT_ROUTES`.
 */
const PARITY_FIXTURES: Record<ApiEndpointMethod, MethodParityFixture> = {
  // ── 5.1 Sessão, Conta Pessoal, MFA, SSO & Multi-Tenant (22) ───────────────
  getSession: {
    invoke: (c) => c.getSession(),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
  },
  renewSession: {
    invoke: (c) => c.renewSession(),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
  },
  switchOrganization: {
    invoke: (c) => c.switchOrganization("org_prisma_contabil"),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedBody: { organization_id: "org_prisma_contabil" },
  },
  enterCeoSupportMode: {
    invoke: (c) => c.enterCeoSupportMode("org_prisma_contabil", "Auditoria fiscal"),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedBody: { organization_id: "org_prisma_contabil", reason: "Auditoria fiscal" },
  },
  exitCeoSupportMode: {
    invoke: (c) => c.exitCeoSupportMode(),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
  },
  login: {
    invoke: (c) => c.login("ricardo@atlas.com", "Vertice2026"),
    mockResponse: () => jsonResponse({ status: "authenticated", session: VALID_AUTH_SESSION }),
    expectedBody: { email: "ricardo@atlas.com", password: "Vertice2026" },
  },
  verifyMfaChallenge: {
    invoke: (c) => c.verifyMfaChallenge({ challenge_id: "mfa_chal_1", code: "123456" }),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedBody: { challenge_id: "mfa_chal_1", code: "123456" },
  },
  discoverSso: {
    invoke: (c) => c.discoverSso({ email: "patricia.lima@prismacontabil.com.br" }),
    mockResponse: () =>
      jsonResponse({
        sso_enabled: true,
        provider: "google_workspace_saml",
        organization_name: "Contabilidade Prisma Ltda.",
      }),
    expectedBody: { email: "patricia.lima@prismacontabil.com.br" },
  },
  startSso: {
    invoke: (c) => c.startSso({ email: "patricia.lima@prismacontabil.com.br", redirect: "/flows" }),
    mockResponse: () =>
      jsonResponse({
        authorization_url: "https://idp.prismacontabil.com.br/sso/saml?state=abc123",
      }),
    expectedBody: { email: "patricia.lima@prismacontabil.com.br", redirect: "/flows" },
  },
  logout: {
    invoke: (c) => c.logout(),
    mockResponse: () => jsonResponse(VALID_ANON_SESSION),
  },
  requestPasswordReset: {
    invoke: (c) => c.requestPasswordReset("ricardo@atlas.com"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedBody: { email: "ricardo@atlas.com" },
  },
  confirmPasswordReset: {
    invoke: (c) => c.confirmPasswordReset("tok_1", "NovaSenha2026"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedBody: { token: "tok_1", new_password: "NovaSenha2026" },
  },
  resolveInviteToken: {
    invoke: (c) => c.resolveInviteToken("inv-token-1"),
    pathParams: { token: "inv-token-1" },
    mockResponse: () => jsonResponse(VALID_INVITE),
  },
  acceptInvite: {
    invoke: (c) =>
      c.acceptInvite("inv-token-1", {
        name: "Camila",
        email: "camila@atlas.com",
        password: "Convite2026",
      }),
    pathParams: { token: "inv-token-1" },
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedBody: { name: "Camila", email: "camila@atlas.com", password: "Convite2026" },
  },
  getMyProfile: {
    invoke: (c) => c.getMyProfile(),
    mockResponse: () => jsonResponse(VALID_PROFILE),
  },
  updateMyProfile: {
    invoke: (c) => c.updateMyProfile({ display_name: "Ricardo A.", job_title: "CFO" }),
    mockResponse: () => jsonResponse(VALID_PROFILE),
    expectedBody: { display_name: "Ricardo A.", job_title: "CFO" },
  },
  startMfaEnrollment: {
    invoke: (c) => c.startMfaEnrollment(),
    mockResponse: () =>
      jsonResponse({
        otpauth_uri: "otpauth://totp/Vertice:ricardo@atlas.com?secret=VRTF7K2M&issuer=Vertice",
        secret_preview: "VRTF 7K2M 9Q4P X8N3",
        expires_at: "2026-12-16T12:05:00.000Z",
      }),
  },
  confirmMfaEnrollment: {
    invoke: (c) => c.confirmMfaEnrollment({ code: "123456" }),
    mockResponse: () =>
      jsonResponse({
        profile: VALID_PROFILE,
        recovery_codes: [
          "VRT1-9A2B",
          "VRT2-7C4D",
          "VRT3-8E5F",
          "VRT4-2G6H",
          "VRT5-9J7K",
          "VRT6-3M8N",
          "VRT7-4P9Q",
          "VRT8-5R2S",
          "VRT9-6T3U",
          "VRT0-1W4X",
        ],
      }),
    expectedBody: { code: "123456" },
  },
  disableMfa: {
    invoke: (c) => c.disableMfa({ code: "123456" }),
    mockResponse: () => jsonResponse({ ...VALID_PROFILE, mfa_enrolled: false }),
    expectedBody: { code: "123456" },
  },
  getNotificationPreferences: {
    invoke: (c) => c.getNotificationPreferences(),
    mockResponse: () => jsonResponse(VALID_NOTIF_PREFS),
  },
  updateNotificationPreferences: {
    invoke: (c) => c.updateNotificationPreferences(VALID_NOTIF_PREFS),
    mockResponse: () => jsonResponse(VALID_NOTIF_PREFS),
    expectedBody: VALID_NOTIF_PREFS,
  },
  listOrganizations: {
    invoke: (c) => c.listOrganizations(),
    mockResponse: () => jsonResponse([VALID_ORG]),
  },

  // ── 5.2 Automações / Workflows (10) ───────────────────────────────────────
  listWorkflows: {
    invoke: (c) =>
      c.listWorkflows({
        cursor: "cur_1",
        limit: 20,
        search: "3-way",
        status: "shadow",
        department: "financeiro_fiscal",
      }),
    mockResponse: () => jsonResponse(VALID_WORKFLOW_PAGE),
    expectedQuery: {
      cursor: "cur_1",
      limit: "20",
      search: "3-way",
      status: "shadow",
      department: "financeiro_fiscal",
    },
  },
  getWorkflow: {
    invoke: (c) => c.getWorkflow("wf_auto_01"),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_DETAIL),
  },
  createWorkflow: {
    invoke: (c) => c.createWorkflow({ origin: "blank_assistant", name: "Fluxo X" }),
    mockResponse: () => jsonResponse(VALID_WORKFLOW_DETAIL),
    expectedBody: { origin: "blank_assistant", name: "Fluxo X" },
  },
  duplicateWorkflow: {
    invoke: (c) => c.duplicateWorkflow("wf_auto_01"),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_DETAIL),
  },
  patchWorkflowDraft: {
    invoke: (c) => c.patchWorkflowDraft("wf_auto_01", { expected_revision: 7, ops: [] }),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_DETAIL),
    expectedIfMatch: '"7"',
    expectedBody: { expected_revision: 7, ops: [] },
  },
  transitionWorkflowStatus: {
    invoke: (c) =>
      c.transitionWorkflowStatus("wf_auto_01", {
        target_status: "published",
        expected_revision: 7,
        note: "Go-live",
      }),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_DETAIL),
    expectedIfMatch: '"7"',
    expectedBody: { target_status: "published", expected_revision: 7, note: "Go-live" },
  },
  validateWorkflow: {
    invoke: (c) => c.validateWorkflow("wf_auto_01", EMPTY_GRAPH),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_VALIDATION_REPORT),
    expectedBody: { draft_graph: EMPTY_GRAPH },
  },
  listWorkflowVersions: {
    invoke: (c) => c.listWorkflowVersions("wf_auto_01", { cursor: "v2", limit: 25 }),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_VERSIONS_PAGE),
    expectedQuery: { cursor: "v2", limit: "25" },
  },
  getWorkflowVersion: {
    invoke: (c) => c.getWorkflowVersion("wf_auto_01", 4),
    pathParams: { id: "wf_auto_01", revision: "4" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_VERSION_RECORD),
  },
  restoreWorkflowVersion: {
    invoke: (c) => c.restoreWorkflowVersion("wf_auto_01", 4, 7),
    pathParams: { id: "wf_auto_01", revision: "4" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_DETAIL),
    expectedIfMatch: '"7"',
    expectedBody: { expected_revision: 7 },
  },
  testWorkflowNode: {
    invoke: (c) => c.testWorkflowNode("wf_auto_01", "src_nfe_xml", EMPTY_GRAPH),
    pathParams: { workflowId: "wf_auto_01", nodeId: "src_nfe_xml" },
    mockResponse: () => jsonResponse(VALID_NODE_TEST_RESULT),
    expectedBody: { draft_graph: EMPTY_GRAPH },
  },
  getWorkflowTriggers: {
    invoke: (c) => c.getWorkflowTriggers("wf_auto_01"),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_WORKFLOW_TRIGGERS),
    expectedResponse: VALID_WORKFLOW_TRIGGERS,
  },
  rotateWebhookSecret: {
    invoke: (c) =>
      c.rotateWebhookSecret("wf_auto_01", {
        idempotency_key: "idem-parity-rotate-wh-09",
        auth_mode: "hmac",
      }),
    pathParams: { id: "wf_auto_01" },
    mockResponse: () => jsonResponse(VALID_ROTATED_WEBHOOK_SECRET),
    expectedIdempotencyKey: "idem-parity-rotate-wh-09",
    expectedBody: { idempotency_key: "idem-parity-rotate-wh-09", auth_mode: "hmac" },
    expectedResponse: VALID_ROTATED_WEBHOOK_SECRET,
  },
  deleteWorkflow: {
    invoke: (c) => c.deleteWorkflow("wf_auto_02"),
    pathParams: { workflowId: "wf_auto_02" },
    mockResponse: () => jsonResponse(VALID_SOFT_DELETE("wf_auto_02"), { status: 200 }),
    expectedResponse: VALID_SOFT_DELETE("wf_auto_02"),
  },

  // ── 5.3 Execuções, Aprovações, Quarentena, Reconciliação & Overview (15) ──
  listRuns: {
    invoke: (c) =>
      c.listRuns({
        cursor: "c2",
        limit: 15,
        search: "NFe",
        workflow_id: "wf_auto_01",
        status: "waiting_approval",
        mode: "shadow",
        from: "2026-11-01",
        to: "2026-11-30",
      }),
    mockResponse: () => jsonResponse(VALID_RUN_PAGE),
    expectedQuery: {
      cursor: "c2",
      limit: "15",
      search: "NFe",
      workflow_id: "wf_auto_01",
      status: "waiting_approval",
      mode: "shadow",
      from: "2026-11-01",
      to: "2026-11-30",
    },
  },
  getRun: {
    invoke: (c) => c.getRun("run_1042"),
    pathParams: { id: "run_1042" },
    mockResponse: () => jsonResponse(VALID_RUN_DETAIL),
  },
  startRun: {
    invoke: (c) =>
      c.startRun({
        idempotency_key: "idem-parity-start-run-01",
        workflow_id: "wf_auto_01",
        mode: "shadow",
        reference: "REF-1",
      }),
    mockResponse: () => jsonResponse(VALID_RUN_DETAIL),
    expectedIdempotencyKey: "idem-parity-start-run-01",
    expectedBody: {
      idempotency_key: "idem-parity-start-run-01",
      workflow_id: "wf_auto_01",
      mode: "shadow",
      reference: "REF-1",
    },
  },
  cancelRun: {
    invoke: (c) =>
      c.cancelRun("run_1042", {
        idempotency_key: "idem-parity-cancel-run-10",
        reason: "Cancelado pelo operador",
      }),
    pathParams: { id: "run_1042" },
    mockResponse: () =>
      jsonResponse({
        ...VALID_RUN_DETAIL,
        status: "cancelled",
        cancel_reason: "Cancelado pelo operador",
      }),
    expectedIdempotencyKey: "idem-parity-cancel-run-10",
    expectedBody: {
      idempotency_key: "idem-parity-cancel-run-10",
      reason: "Cancelado pelo operador",
    },
  },
  retryRun: {
    invoke: (c) =>
      c.retryRun("run_1042", {
        idempotency_key: "idem-parity-retry-run-11",
        input: { lote: "2026-11" },
        input_file_ids: ["file_001"],
      }),
    pathParams: { id: "run_1042" },
    mockResponse: () =>
      jsonResponse({
        ...VALID_RUN_DETAIL,
        id: "run_1043",
        retry_of_run_id: "run_1042",
        trigger_kind: "retry",
      }),
    expectedIdempotencyKey: "idem-parity-retry-run-11",
    expectedBody: {
      idempotency_key: "idem-parity-retry-run-11",
      input: { lote: "2026-11" },
      input_file_ids: ["file_001"],
    },
  },
  listRunEvents: {
    invoke: (c) => c.listRunEvents("run_1042", { cursor: "e1", limit: 50 }),
    pathParams: { runId: "run_1042" },
    mockResponse: () => jsonResponse(VALID_RUN_EVENTS_PAGE),
    expectedQuery: { cursor: "e1", limit: "50" },
    expectedResponse: VALID_RUN_EVENTS_PAGE,
  },
  uploadFile: {
    invoke: (c) =>
      c.uploadFile(new File(["sku,qty\nSKU-1,10\n"], "lote-nfe.csv", { type: "text/csv" }), {
        purpose: "run_input",
      }),
    mockResponse: () => jsonResponse(VALID_FILE_REF),
    expectedResponse: VALID_FILE_REF,
  },
  reconcileRun: {
    invoke: (c) =>
      c.reconcileRun("run_1040", {
        idempotency_key: "idem-parity-reconcile-run-02",
        action: "abort",
        note: "Cancelado pelo fornecedor",
      }),
    pathParams: { id: "run_1040" },
    mockResponse: () => jsonResponse(VALID_RUN_DETAIL),
    expectedIdempotencyKey: "idem-parity-reconcile-run-02",
    expectedBody: {
      idempotency_key: "idem-parity-reconcile-run-02",
      action: "abort",
      note: "Cancelado pelo fornecedor",
    },
  },
  getExternalOp: {
    invoke: (c) => c.getExternalOp("ext_901"),
    pathParams: { idOrRunId: "ext_901" },
    mockResponse: () => jsonResponse(VALID_EXTERNAL_OP),
  },
  reconcileExternalOp: {
    invoke: (c) =>
      c.reconcileExternalOp("ext_901", {
        idempotency_key: "idem-parity-reconcile-ext-03",
        action: "mark_already_committed",
        remote_ref: "SAP-1",
        note: "Confirmado",
        expected_revision: 2,
      }),
    pathParams: { idOrRunId: "ext_901" },
    mockResponse: () => jsonResponse(VALID_EXTERNAL_OP),
    expectedIdempotencyKey: "idem-parity-reconcile-ext-03",
    expectedIfMatch: '"2"',
    expectedBody: {
      idempotency_key: "idem-parity-reconcile-ext-03",
      action: "mark_already_committed",
      remote_ref: "SAP-1",
      note: "Confirmado",
      expected_revision: 2,
    },
  },
  listApprovals: {
    invoke: (c) =>
      c.listApprovals({
        cursor: "a1",
        limit: 25,
        status: "pending",
        run_id: "run_1042",
        workflow_id: "wf_auto_01",
        from: "2026-11-01",
        to: "2026-11-30",
      }),
    mockResponse: () => jsonResponse(VALID_APPROVAL_PAGE),
    expectedQuery: {
      cursor: "a1",
      limit: "25",
      status: "pending",
      run_id: "run_1042",
      workflow_id: "wf_auto_01",
      from: "2026-11-01",
      to: "2026-11-30",
    },
  },
  getApproval: {
    invoke: (c) => c.getApproval("apr_501"),
    pathParams: { id: "apr_501" },
    mockResponse: () => jsonResponse(VALID_APPROVAL),
  },
  decideApproval: {
    invoke: (c) =>
      c.decideApproval("apr_501", {
        idempotency_key: "idem-explicit-501",
        expected_preview_sha256: "sha256-abc",
        decision: "approved",
        expected_revision: 3,
      }),
    pathParams: { id: "apr_501" },
    mockResponse: () => jsonResponse(VALID_APPROVAL),
    expectedIdempotencyKey: "idem-explicit-501",
    expectedIfMatch: '"3"',
    expectedBody: {
      idempotency_key: "idem-explicit-501",
      expected_preview_sha256: "sha256-abc",
      decision: "approved",
      expected_revision: 3,
    },
  },
  escalateApproval: {
    invoke: (c) =>
      c.escalateApproval("apr_501", { reason: "Acima da alçada", expected_revision: 3 }),
    pathParams: { id: "apr_501" },
    mockResponse: () => jsonResponse(VALID_APPROVAL),
    expectedIfMatch: '"3"',
    expectedBody: { reason: "Acima da alçada", expected_revision: 3 },
  },
  listQuarantines: {
    invoke: (c) =>
      c.listQuarantines({ cursor: "q1", limit: 25, status: "open", run_id: "run_1041" }),
    mockResponse: () => jsonResponse(VALID_QUARANTINE_PAGE),
    expectedQuery: { cursor: "q1", limit: "25", status: "open", run_id: "run_1041" },
  },
  getQuarantine: {
    invoke: (c) => c.getQuarantine("qtn_301"),
    pathParams: { id: "qtn_301" },
    mockResponse: () => jsonResponse(VALID_QUARANTINE),
  },
  resolveQuarantine: {
    invoke: (c) =>
      c.resolveQuarantine("qtn_301", {
        idempotency_key: "idem-parity-quarantine-05",
        action: "release",
        justification: "Verificado",
        expected_revision: 1,
      }),
    pathParams: { id: "qtn_301" },
    mockResponse: () => jsonResponse(VALID_QUARANTINE),
    expectedIdempotencyKey: "idem-parity-quarantine-05",
    expectedIfMatch: '"1"',
    expectedBody: {
      idempotency_key: "idem-parity-quarantine-05",
      action: "release",
      justification: "Verificado",
      expected_revision: 1,
    },
  },
  getOperationsOverview: {
    invoke: (c) =>
      c.getOperationsOverview({
        period: "7d",
        from: "2026-11-22",
        to: "2026-11-29",
        tz: "America/Sao_Paulo",
      }),
    mockResponse: () => jsonResponse(VALID_OVERVIEW),
    expectedQuery: {
      period: "7d",
      from: "2026-11-22",
      to: "2026-11-29",
      tz: "America/Sao_Paulo",
    },
  },
  getNavigationCounts: {
    invoke: (c) => c.getNavigationCounts(),
    mockResponse: () => jsonResponse(VALID_NAV_COUNTS),
  },

  // ── 5.4 Central de Integrações v2 & Variáveis (17) ────────────────────────
  listConnectors: {
    invoke: (c) => c.listConnectors(),
    mockResponse: () => jsonResponse([VALID_CONNECTOR_DEF]),
  },
  getConnector: {
    invoke: (c) => c.getConnector("sap-s4hana"),
    pathParams: { slug: "sap-s4hana" },
    mockResponse: () => jsonResponse(VALID_CONNECTOR_DEF),
  },
  listConnections: {
    invoke: (c) => c.listConnections("sap-s4hana"),
    mockResponse: () => jsonResponse([VALID_CONNECTION]),
    expectedQuery: { connector_slug: "sap-s4hana" },
  },
  createConnection: {
    invoke: (c) =>
      c.createConnection({
        connector_slug: "sap-s4hana",
        account_label: "SAP Matriz",
        environment: "production",
      }),
    mockResponse: () => jsonResponse(VALID_CONNECTION),
    expectedBody: {
      connector_slug: "sap-s4hana",
      account_label: "SAP Matriz",
      environment: "production",
    },
  },
  updateConnection: {
    invoke: (c) => c.updateConnection("conn_1", { account_label: "SAP Filial" }),
    pathParams: { id: "conn_1" },
    mockResponse: () => jsonResponse(VALID_CONNECTION),
    expectedBody: { account_label: "SAP Filial" },
  },
  testConnection: {
    invoke: (c) => c.testConnection({ connector_slug: "sap-s4hana", environment: "shadow" }),
    mockResponse: () => jsonResponse(VALID_CONNECTION_TEST),
    expectedBody: { connector_slug: "sap-s4hana", environment: "shadow" },
    variants: {
      by_id: {
        invoke: (c) => c.testConnection("conn_1"),
        pathParams: { id: "conn_1" },
        mockResponse: () => jsonResponse(VALID_CONNECTION_TEST),
        expectedBody: {},
      },
    },
  },
  disconnectConnection: {
    invoke: (c) => c.disconnectConnection("conn_1"),
    pathParams: { id: "conn_1" },
    mockResponse: () => jsonResponse(VALID_CONNECTION),
  },
  initiateConnectionOAuth: {
    invoke: (c) => c.initiateConnectionOAuth("conn_1"),
    pathParams: { connectionId: "conn_1" },
    mockResponse: () => jsonResponse(VALID_OAUTH_INIT),
  },
  completeConnectionOAuth: {
    invoke: (c) => c.completeConnectionOAuth({ code: "code_1", state: "state_1" }),
    mockResponse: () => jsonResponse(VALID_CONNECTION),
    expectedBody: { code: "code_1", state: "state_1" },
  },
  reauthorizeConnection: {
    invoke: (c) => c.reauthorizeConnection("conn_1"),
    pathParams: { connectionId: "conn_1" },
    mockResponse: () => jsonResponse(VALID_CONNECTION),
  },
  listConnectionCapabilities: {
    invoke: (c) => c.listConnectionCapabilities("conn_1"),
    pathParams: { connectionId: "conn_1" },
    mockResponse: () => jsonResponse([VALID_CAPABILITY]),
  },
  refreshConnectionCapabilities: {
    invoke: (c) => c.refreshConnectionCapabilities("conn_1"),
    pathParams: { connectionId: "conn_1" },
    mockResponse: () => jsonResponse([VALID_CAPABILITY]),
  },
  upsertCustomHttpOperation: {
    invoke: (c) =>
      c.upsertCustomHttpOperation("conn_http", {
        label: "Buscar pedido",
        method: "GET",
        path: "/orders",
        risk_profile: {
          reads_external: true,
          writes_external: false,
          destructive: false,
          idempotent: true,
          declared_by: "org_override",
        },
        input_fields: [],
      }),
    pathParams: { connectionId: "conn_http" },
    mockResponse: () => jsonResponse(VALID_CAPABILITY),
  },
  listConnectionUsage: {
    invoke: (c) => c.listConnectionUsage("conn_1", { cursor: "u1", limit: 10 }),
    pathParams: { connectionId: "conn_1" },
    mockResponse: () => jsonResponse(VALID_CONNECTION_USAGE_PAGE),
    expectedQuery: { cursor: "u1", limit: "10" },
  },
  listVariables: {
    invoke: (c) => c.listVariables("production"),
    mockResponse: () => jsonResponse([VALID_VARIABLE]),
    expectedQuery: { environment: "production" },
  },
  upsertVariable: {
    invoke: (c) =>
      c.upsertVariable({
        key: "SAP_URL",
        value: "https://sap.local",
        is_secret: false,
        environment: "production",
        description: "Endpoint SAP",
      }),
    mockResponse: () => jsonResponse(VALID_VARIABLE),
    variants: {
      update: {
        invoke: (c) =>
          c.upsertVariable({
            id: "var_1",
            key: "SAP_URL",
            value: "https://sap2.local",
            is_secret: false,
            environment: "production",
            description: "Endpoint SAP",
          }),
        pathParams: { id: "var_1" },
        mockResponse: () => jsonResponse(VALID_VARIABLE),
      },
    },
  },
  deleteVariable: {
    invoke: (c) => c.deleteVariable("var_1"),
    pathParams: { id: "var_1" },
    mockResponse: () => new Response(null, { status: 204 }),
  },

  // ── 5.5 Provedores de IA (BYOK) & Agentes (17) ────────────────────────────
  listAiProviders: {
    invoke: (c) => c.listAiProviders(),
    mockResponse: () => jsonResponse([VALID_AI_PROVIDER]),
  },
  upsertAiProvider: {
    invoke: (c) =>
      c.upsertAiProvider({
        kind: "openai",
        display_name: "OpenAI Corp",
        monthly_budget_cents: 500_000,
      }),
    mockResponse: () => jsonResponse(VALID_AI_PROVIDER),
    variants: {
      update: {
        invoke: (c) =>
          c.upsertAiProvider({
            id: "aip_1",
            kind: "openai",
            display_name: "OpenAI Corp",
            monthly_budget_cents: 600_000,
          }),
        pathParams: { id: "aip_1" },
        mockResponse: () => jsonResponse(VALID_AI_PROVIDER),
      },
    },
  },
  addAiProviderKey: {
    invoke: (c) =>
      c.addAiProviderKey("aip_1", {
        label: "Prod",
        raw_key: "sk-test-1234567890",
        scope: "organization",
      }),
    pathParams: { providerId: "aip_1" },
    mockResponse: () => jsonResponse(VALID_AI_PROVIDER),
  },
  revokeAiProviderKey: {
    invoke: (c) => c.revokeAiProviderKey("aip_1", "key_1"),
    pathParams: { providerId: "aip_1", keyId: "key_1" },
    mockResponse: () => jsonResponse(VALID_AI_PROVIDER),
  },
  validateAiKeyFormat: {
    invoke: (c) => c.validateAiKeyFormat("aip_1", "key_1"),
    pathParams: { providerId: "aip_1", keyId: "key_1" },
    mockResponse: () => jsonResponse(VALID_AI_KEY_VALIDATION),
  },
  setDefaultAiModel: {
    invoke: (c) => c.setDefaultAiModel("aip_1", "gpt-4.1"),
    pathParams: { providerId: "aip_1" },
    mockResponse: () => jsonResponse(VALID_AI_PROVIDER),
    expectedBody: { model_id: "gpt-4.1" },
  },
  getAiFallbackPolicy: {
    invoke: (c) => c.getAiFallbackPolicy(),
    mockResponse: () => jsonResponse(VALID_AI_FALLBACK),
  },
  saveAiFallbackPolicy: {
    invoke: (c) =>
      c.saveAiFallbackPolicy({
        enabled: true,
        trigger_on: ["rate_limit_429"],
        ordered_chain: [{ provider_id: "aip_1", model_id: "gpt-4.1" }],
      }),
    mockResponse: () => jsonResponse(VALID_AI_FALLBACK),
  },
  deleteAiProvider: {
    invoke: (c) => c.deleteAiProvider("aip_1"),
    pathParams: { providerId: "aip_1" },
    mockResponse: () => jsonResponse(VALID_HARD_DELETE("aip_1"), { status: 200 }),
    expectedResponse: VALID_HARD_DELETE("aip_1"),
  },
  listAgents: {
    invoke: (c) => c.listAgents({ cursor: "ag1", limit: 25, search: "fiscal", status: "active" }),
    mockResponse: () => jsonResponse(VALID_AGENT_PAGE),
    expectedQuery: { cursor: "ag1", limit: "25", search: "fiscal", status: "active" },
  },
  getAgent: {
    invoke: (c) => c.getAgent("agt_01"),
    pathParams: { id: "agt_01" },
    mockResponse: () => jsonResponse(VALID_AGENT),
  },
  createAgent: {
    invoke: (c) =>
      c.createAgent({
        name: "Auditor NFe",
        role_kind: "specialist",
        department_label: "Financeiro/Fiscal",
        description: "Analisa divergências fiscais",
      }),
    mockResponse: () => jsonResponse(VALID_AGENT),
  },
  updateAgent: {
    invoke: (c) => c.updateAgent("agt_01", { expected_revision: 3, name: "Auditor v2" }),
    pathParams: { id: "agt_01" },
    mockResponse: () => jsonResponse(VALID_AGENT),
    expectedIfMatch: '"3"',
    expectedBody: { expected_revision: 3, name: "Auditor v2" },
  },
  duplicateAgent: {
    invoke: (c) => c.duplicateAgent("agt_01"),
    pathParams: { id: "agt_01" },
    mockResponse: () => jsonResponse(VALID_AGENT),
  },
  listAgentVersions: {
    invoke: (c) => c.listAgentVersions("agt_01", { cursor: "av1", limit: 25 }),
    pathParams: { id: "agt_01" },
    mockResponse: () => jsonResponse(VALID_AGENT_VERSIONS_PAGE),
    expectedQuery: { cursor: "av1", limit: "25" },
  },
  restoreAgentVersion: {
    invoke: (c) => c.restoreAgentVersion("agt_01", 2),
    pathParams: { id: "agt_01", version: "2" },
    mockResponse: () => jsonResponse(VALID_AGENT),
  },
  runAgentPlayground: {
    invoke: (c) => c.runAgentPlayground("agt_01", "Analisar NFe 123"),
    pathParams: { id: "agt_01" },
    mockResponse: () => jsonResponse(VALID_PLAYGROUND_MESSAGE),
    expectedBody: { prompt: "Analisar NFe 123" },
  },
  deleteAgent: {
    invoke: (c) => c.deleteAgent("agt_01"),
    pathParams: { agentId: "agt_01" },
    mockResponse: () => jsonResponse(VALID_SOFT_DELETE("agt_01"), { status: 200 }),
    expectedResponse: VALID_SOFT_DELETE("agt_01"),
  },

  // ── 5.6 Equipe, Governança, Templates, Notificações & Cotas (26) ──────────
  listDepartments: {
    invoke: (c) => c.listDepartments(),
    mockResponse: () => jsonResponse([VALID_DEPARTMENT]),
  },
  upsertDepartment: {
    invoke: (c) => c.upsertDepartment({ name: "Jurídico", color_hint: "neutral" }),
    mockResponse: () => jsonResponse(VALID_DEPARTMENT),
    variants: {
      update: {
        invoke: (c) => c.upsertDepartment({ id: "dept_1", name: "Jurídico", color_hint: "ai" }),
        pathParams: { id: "dept_1" },
        mockResponse: () => jsonResponse(VALID_DEPARTMENT),
      },
    },
  },
  deleteDepartment: {
    invoke: (c) => c.deleteDepartment("dept_1"),
    pathParams: { id: "dept_1" },
    mockResponse: () => new Response(null, { status: 204 }),
  },
  listTeams: {
    invoke: (c) => c.listTeams(),
    mockResponse: () => jsonResponse([VALID_TEAM]),
  },
  upsertTeam: {
    invoke: (c) => c.upsertTeam({ department_id: "dept_1", name: "Mesa Fiscal", member_ids: [] }),
    mockResponse: () => jsonResponse(VALID_TEAM),
    variants: {
      update: {
        invoke: (c) =>
          c.upsertTeam({
            id: "team_1",
            department_id: "dept_1",
            name: "Mesa Fiscal",
            member_ids: [],
          }),
        pathParams: { id: "team_1" },
        mockResponse: () => jsonResponse(VALID_TEAM),
      },
    },
  },
  listRoles: {
    invoke: (c) => c.listRoles(),
    mockResponse: () => jsonResponse([VALID_ROLE]),
  },
  upsertRole: {
    invoke: (c) =>
      c.upsertRole({
        name: "Auditor",
        base_role: "operator",
        permissions: ["inbox.view"],
        default_approval_ceiling_cents: 0,
      }),
    mockResponse: () => jsonResponse(VALID_ROLE),
    variants: {
      update: {
        invoke: (c) =>
          c.upsertRole({
            id: "role_1",
            name: "Auditor",
            base_role: "operator",
            permissions: ["inbox.view"],
            default_approval_ceiling_cents: 500_000,
          }),
        pathParams: { id: "role_1" },
        mockResponse: () => jsonResponse(VALID_ROLE),
      },
    },
  },
  listMembers: {
    invoke: (c) => c.listMembers({ cursor: "m1", limit: 25, search: "Ricardo" }),
    mockResponse: () => jsonResponse(VALID_MEMBER_PAGE),
    expectedQuery: { cursor: "m1", limit: "25", search: "Ricardo" },
  },
  getMemberActivitySummary: {
    invoke: (c) => c.getMemberActivitySummary("mem_atlas_001"),
    pathParams: { memberId: "mem_atlas_001" },
    mockResponse: () => jsonResponse(VALID_MEMBER_ACTIVITY),
  },
  inviteMember: {
    invoke: (c) =>
      c.inviteMember({
        name: "João Silva",
        email: "joao@atlas.com",
        role_id: "role_atlas_operator",
        department_ids: ["dept_atlas_fin"],
        approval_ceiling_cents: 1_000_000,
      }),
    mockResponse: () => jsonResponse(VALID_MEMBER),
  },
  updateMember: {
    invoke: (c) => c.updateMember("mem_1", { mfa_enabled: true }),
    pathParams: { id: "mem_1" },
    mockResponse: () => jsonResponse(VALID_MEMBER),
    expectedBody: { mfa_enabled: true },
  },
  toggleMemberStatus: {
    invoke: (c) => c.toggleMemberStatus("mem_1"),
    pathParams: { id: "mem_1" },
    mockResponse: () => jsonResponse(VALID_MEMBER),
  },
  removeTeamMember: {
    invoke: (c) => c.removeTeamMember("mem_1"),
    pathParams: { memberId: "mem_1" },
    mockResponse: () => jsonResponse(VALID_HARD_DELETE("mem_1"), { status: 200 }),
    expectedResponse: VALID_HARD_DELETE("mem_1"),
  },
  listFreezeWindows: {
    invoke: (c) => c.listFreezeWindows(),
    mockResponse: () => jsonResponse([VALID_FREEZE]),
  },
  upsertFreezeWindow: {
    invoke: (c) =>
      c.upsertFreezeWindow({
        title: "Fechamento",
        reason: "Balanço",
        starts_at: "2026-12-28T00:00:00Z",
        ends_at: "2026-12-31T23:59:00Z",
        scope: "all_production",
        active: true,
      }),
    mockResponse: () => jsonResponse(VALID_FREEZE),
    variants: {
      update: {
        invoke: (c) =>
          c.upsertFreezeWindow({
            id: "frz_001",
            title: "Fechamento",
            reason: "Balanço",
            starts_at: "2026-12-28T00:00:00Z",
            ends_at: "2026-12-31T23:59:00Z",
            scope: "all_production",
            active: false,
          }),
        pathParams: { id: "frz_001" },
        mockResponse: () => jsonResponse(VALID_FREEZE),
      },
    },
  },
  deleteFreezeWindow: {
    invoke: (c) => c.deleteFreezeWindow("frz_001"),
    pathParams: { id: "frz_001" },
    mockResponse: () => new Response(null, { status: 204 }),
  },
  getOrgSecuritySettings: {
    invoke: (c) => c.getOrgSecuritySettings(),
    mockResponse: () => jsonResponse(VALID_SECURITY),
  },
  saveOrgSecuritySettings: {
    invoke: (c) =>
      c.saveOrgSecuritySettings({
        sod_enforced: true,
        mfa_policy: "admins_only",
        sso_enabled: false,
        sso_provider: "none",
        sso_domain: "atlasvarejo.com.br",
        session_timeout_minutes: 480,
      }),
    mockResponse: () => jsonResponse(VALID_SECURITY),
  },
  listAuditEvents: {
    invoke: (c) =>
      c.listAuditEvents({
        cursor: "a1",
        limit: 25,
        action: "workflow.published",
        entity_type: "workflow",
        entity_id: "wf_auto_01",
        actor_user_id: "usr_admin",
        from: "2026-11-01",
        to: "2026-11-30",
      }),
    mockResponse: () => jsonResponse(VALID_AUDIT_EVENTS_PAGE),
    expectedQuery: {
      cursor: "a1",
      limit: "25",
      action: "workflow.published",
      entity_type: "workflow",
      entity_id: "wf_auto_01",
      actor_user_id: "usr_admin",
      from: "2026-11-01",
      to: "2026-11-30",
    },
    expectedResponse: VALID_AUDIT_EVENTS_PAGE,
  },
  listTemplates: {
    invoke: (c) => c.listTemplates("workflow", "varejo"),
    mockResponse: () => jsonResponse([VALID_TEMPLATE]),
    expectedQuery: { kind: "workflow", segment: "varejo" },
  },
  installTemplate: {
    invoke: (c) => c.installTemplate("tpl_3way"),
    pathParams: { templateId: "tpl_3way" },
    mockResponse: () => jsonResponse(VALID_INSTALLED_TEMPLATE),
  },
  listNotifications: {
    invoke: (c) => c.listNotifications({ cursor: "n1", limit: 20 }),
    mockResponse: () => jsonResponse(VALID_NOTIFICATION_PAGE),
    expectedQuery: { cursor: "n1", limit: "20" },
  },
  markNotificationRead: {
    invoke: (c) => c.markNotificationRead("ntf_1"),
    pathParams: { id: "ntf_1" },
    mockResponse: () => jsonResponse({ ...VALID_NOTIFICATION, read: true }),
  },
  markAllNotificationsRead: {
    invoke: (c) => c.markAllNotificationsRead(),
    mockResponse: () => jsonResponse([{ ...VALID_NOTIFICATION, read: true }]),
  },
  getOrganizationUsage: {
    invoke: (c) => c.getOrganizationUsage(),
    mockResponse: () => jsonResponse(VALID_USAGE),
  },
  requestCapacityRevision: {
    invoke: (c) => c.requestCapacityRevision({ requested_monthly_runs: 100_000, notes: "Q4" }),
    mockResponse: () => jsonResponse(VALID_CAPACITY_REVISION),
    expectedBody: { requested_monthly_runs: 100_000, notes: "Q4" },
  },
  listCapacityRevisionRequests: {
    invoke: (c) => c.listCapacityRevisionRequests(ORG_ID),
    mockResponse: () => jsonResponse([VALID_CAPACITY_REVISION]),
    expectedQuery: { organization_id: ORG_ID },
  },

  // ── 5.7 Painel Executivo Vértice (CEO — 9 métodos /admin/*) ──────────────
  updateOrganizationEntitlements: {
    invoke: (c) =>
      c.updateOrganizationEntitlements(ORG_ID, {
        monthly_run_limit: 200_000,
        monthly_ai_budget_cents: 2_000_000,
      }),
    pathParams: { orgId: ORG_ID },
    mockResponse: () => jsonResponse(VALID_ENTITLEMENTS),
    expectedBody: { monthly_run_limit: 200_000, monthly_ai_budget_cents: 2_000_000 },
  },
  getPlatformOverview: {
    invoke: (c) => c.getPlatformOverview(),
    mockResponse: () => jsonResponse(VALID_PLATFORM_OVERVIEW),
  },
  getPlatformAdminDetails: {
    invoke: (c) => c.getPlatformAdminDetails(),
    mockResponse: () => jsonResponse(VALID_PLATFORM_ADMIN_DETAILS),
  },
  createOrganization: {
    invoke: (c) =>
      c.createOrganization({
        idempotency_key: "idem-parity-create-org-08",
        name: "Nova Corp",
        slug: "nova-corp",
        segment: "financeiro",
        cnpj: "12.345.678/0001-90",
        plan: "growth",
        admin_name: "Ana",
        admin_email: "ana@nova.com",
        monthly_run_limit: 20_000,
        monthly_ai_budget_cents: 500_000,
      }),
    mockResponse: () => jsonResponse(VALID_ORG),
    expectedIdempotencyKey: "idem-parity-create-org-08",
  },
  updateOrganizationAdmin: {
    invoke: (c) => c.updateOrganizationAdmin(ORG_ID, { status: "active" }),
    pathParams: { orgId: ORG_ID },
    mockResponse: () => jsonResponse(VALID_ORG),
    expectedBody: { status: "active" },
  },
  deleteOrganization: {
    invoke: (c) => c.deleteOrganization(ORG_ID),
    pathParams: { organizationId: ORG_ID },
    mockResponse: () => jsonResponse(VALID_SOFT_DELETE(ORG_ID), { status: 200 }),
    expectedResponse: VALID_SOFT_DELETE(ORG_ID),
  },
  updateGlobalConnectorAvailability: {
    invoke: (c) => c.updateGlobalConnectorAvailability("bigquery", "beta_preview"),
    pathParams: { slug: "bigquery" },
    mockResponse: () =>
      jsonResponse({ ...VALID_CONNECTOR_DEF, slug: "bigquery", availability: "beta_preview" }),
    expectedBody: { availability: "beta_preview" },
  },
  listGlobalSupportTickets: {
    invoke: (c) => c.listGlobalSupportTickets(),
    mockResponse: () => jsonResponse([VALID_SUPPORT_TICKET]),
  },
  resolveSupportTicket: {
    invoke: (c) => c.resolveSupportTicket("tkt_1", "in_progress"),
    pathParams: { ticketId: "tkt_1" },
    mockResponse: () => jsonResponse(VALID_SUPPORT_TICKET),
    expectedBody: { status: "in_progress" },
  },

  // ── 5.8 Servidores MCP Governados & Allowlist Global (9) ──────────────────
  discoverMcpServer: {
    invoke: (c) =>
      c.discoverMcpServer({
        endpoint_url: "https://mcp.atlasvarejo.interno/sse",
        transport: "streamable_http",
        auth_method: "secret_ref",
      }),
    mockResponse: () => jsonResponse(VALID_MCP_DISCOVERY),
  },
  createMcpConnection: {
    invoke: (c) =>
      c.createMcpConnection({
        idempotency_key: "idem-parity-mcp-connect-06",
        account_label: "MCP ERP",
        environment: "shadow",
        endpoint_url: "https://mcp.atlasvarejo.interno/sse",
        transport: "streamable_http",
        auth_method: "secret_ref",
        data_classification: "internal_business",
        allows_fiscal_pii: false,
        discovery: {
          server_name: "MCP ERP",
          server_version: "1.0.0",
          protocol_version: "2025-03-26",
          detected_auth_method: "secret_ref",
          resources_count: 0,
          tools: [],
          discovered_at: "2026-11-29T12:00:00Z",
          simulated: true,
          notice: "Descoberta simulada",
        },
        tool_policies: [],
      }),
    mockResponse: () => jsonResponse(VALID_CONNECTION),
    expectedIdempotencyKey: "idem-parity-mcp-connect-06",
  },
  updateMcpToolPolicies: {
    invoke: (c) => c.updateMcpToolPolicies("conn_mcp_1", { tool_policies: [] }),
    pathParams: { connectionId: "conn_mcp_1" },
    mockResponse: () => jsonResponse(VALID_CONNECTION),
    expectedBody: { tool_policies: [] },
  },
  approveMcpToolChange: {
    invoke: (c) =>
      c.approveMcpToolChange("conn_mcp_1", "lookup_po", {
        idempotency_key: "idem-parity-mcp-approve-07",
      }),
    pathParams: { connectionId: "conn_mcp_1", toolKey: "lookup_po" },
    mockResponse: () => jsonResponse(VALID_CONNECTION),
    expectedIdempotencyKey: "idem-parity-mcp-approve-07",
    expectedBody: { idempotency_key: "idem-parity-mcp-approve-07" },
  },
  checkMcpServerChanges: {
    invoke: (c) => c.checkMcpServerChanges("conn_mcp_1"),
    pathParams: { connectionId: "conn_mcp_1" },
    mockResponse: () => jsonResponse(VALID_CONNECTION),
    expectedBody: {},
  },
  deleteMcpServer: {
    invoke: (c) => c.deleteMcpServer("conn_mcp_1"),
    pathParams: { connectionId: "conn_mcp_1" },
    mockResponse: () => jsonResponse(VALID_HARD_DELETE("conn_mcp_1"), { status: 200 }),
    expectedResponse: VALID_HARD_DELETE("conn_mcp_1"),
  },
  listMcpDomainRules: {
    invoke: (c) => c.listMcpDomainRules(),
    mockResponse: () => jsonResponse([VALID_MCP_DOMAIN_RULE]),
  },
  upsertMcpDomainRule: {
    invoke: (c) =>
      c.upsertMcpDomainRule({
        domain_pattern: "*.interno",
        status: "allowed",
        note: "Rede interna",
      }),
    mockResponse: () => jsonResponse(VALID_MCP_DOMAIN_RULE),
    variants: {
      update: {
        invoke: (c) =>
          c.upsertMcpDomainRule({
            id: "mcp_dom_01",
            domain_pattern: "*.interno",
            status: "blocked",
            note: "Bloqueado",
          }),
        pathParams: { id: "mcp_dom_01" },
        mockResponse: () => jsonResponse({ ...VALID_MCP_DOMAIN_RULE, status: "blocked" }),
      },
    },
  },
  deleteMcpDomainRule: {
    invoke: (c) => c.deleteMcpDomainRule("mcp_dom_01"),
    pathParams: { id: "mcp_dom_01" },
    mockResponse: () => new Response(null, { status: 204 }),
  },
};

interface ResolvedParityCase {
  label: string;
  methodName: ApiEndpointMethod;
  expectedMethod: ContractRoute["method"];
  expectedPath: string;
  expectedOrgHeader: string | null;
  expectsIdempotency: boolean;
  expectsIfMatch: boolean;
  fixture: InvocationFixture;
}

function buildParityCasesFromContractRoutes(): ResolvedParityCase[] {
  const cases: ResolvedParityCase[] = [];
  const entries = Object.entries(CONTRACT_ROUTES) as Array<[ApiEndpointMethod, ContractRoute]>;

  for (const [methodName, route] of entries) {
    const fixture = PARITY_FIXTURES[methodName];
    cases.push({
      label: methodName,
      methodName,
      expectedMethod: route.method,
      expectedPath: `/api/v1${resolveTemplatePath(route.path, fixture.pathParams)}`,
      expectedOrgHeader: route.orgHeader ? ORG_ID : null,
      expectsIdempotency: route.idempotency,
      expectsIfMatch: route.ifMatch,
      fixture,
    });

    if (route.variants) {
      for (const variant of route.variants) {
        const variantFixture = fixture.variants?.[variant.name];
        if (!variantFixture) {
          throw new Error(
            `Fixture ausente para variante "${variant.name}" do método "${methodName}".`,
          );
        }
        cases.push({
          label: `${methodName} [${variant.name}]`,
          methodName,
          expectedMethod: variant.method,
          expectedPath: `/api/v1${resolveTemplatePath(variant.path, variantFixture.pathParams)}`,
          expectedOrgHeader: route.orgHeader ? ORG_ID : null,
          expectsIdempotency: route.idempotency,
          expectsIfMatch: route.ifMatch,
          fixture: variantFixture,
        });
      }
    }
  }

  return cases;
}

const CONTRACT_PARITY_CASES = buildParityCasesFromContractRoutes();

describe("LV-55 (B10) — Paridade 100% do HttpVerticeApiClient dirigida por CONTRACT_ROUTES", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("cobre exatamente 100% dos 135 métodos de CONTRACT_ROUTES e todas as suas variantes", () => {
    const nonApiMethods = new Set([
      "constructor",
      "setActiveOrganizationId",
      "getActiveOrganizationId",
      "syncOrgFromSession",
      "buildUrl",
      "request",
    ]);
    const adapterMethods = Object.getOwnPropertyNames(HttpVerticeApiClient.prototype)
      .filter(
        (name) =>
          !nonApiMethods.has(name) &&
          typeof (HttpVerticeApiClient.prototype as unknown as Record<string, unknown>)[name] ===
            "function",
      )
      .sort();

    const coveredMethods = [...new Set(CONTRACT_PARITY_CASES.map((c) => c.methodName))].sort();

    expect(coveredMethods).toEqual(adapterMethods);
    expect(coveredMethods).toHaveLength(135);
    expect(CONTRACT_PARITY_CASES).toHaveLength(143);
  });

  it.each(CONTRACT_PARITY_CASES)(
    "$label → $expectedMethod $expectedPath",
    async ({
      expectedMethod,
      expectedPath,
      expectedOrgHeader,
      expectsIdempotency,
      expectsIfMatch,
      fixture,
    }) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation(async () =>
          fixture.mockResponse ? fixture.mockResponse() : jsonResponse({}),
        );

      const client = new HttpVerticeApiClient({
        baseUrl: "https://api.vertice.ai",
        fetchImpl: fetchMock,
        getOrganizationId: () => ORG_ID,
      });

      const actualResponse = await fixture.invoke(client);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [rawUrl, init] = fetchMock.mock.calls[0]!;
      const parsedUrl = new URL(String(rawUrl));

      expect(init?.method).toBe(expectedMethod);
      expect(init?.credentials).toBe("include");
      expect(parsedUrl.pathname).toBe(expectedPath);
      expect(getHeader(init, "Accept")).toBe("application/json");
      expect(getHeader(init, "X-Organization-Id")).toBe(expectedOrgHeader);

      if (fixture.expectedQuery) {
        for (const [key, value] of Object.entries(fixture.expectedQuery)) {
          expect(parsedUrl.searchParams.get(key)).toBe(value);
        }
      }

      if (expectsIdempotency) {
        expect(fixture.expectedIdempotencyKey).toBeTruthy();
        expect(getHeader(init, "Idempotency-Key")).toBe(fixture.expectedIdempotencyKey);
        const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(parsedBody["idempotency_key"]).toBe(fixture.expectedIdempotencyKey);
      } else {
        expect(getHeader(init, "Idempotency-Key")).toBeNull();
      }

      if (expectsIfMatch) {
        expect(getHeader(init, "If-Match")).toBe(fixture.expectedIfMatch);
      } else {
        expect(getHeader(init, "If-Match")).toBeNull();
      }

      if (fixture.expectedBody !== undefined) {
        expect(getHeader(init, "Content-Type")).toBe("application/json");
        expect(JSON.parse(String(init?.body))).toEqual(fixture.expectedBody);
      }

      if (fixture.expectedResponse !== undefined) {
        expect(actualResponse).toEqual(fixture.expectedResponse);
      }
    },
  );

  it("cobre ramos opcionais (validateWorkflow sem draftGraph, escalateApproval vazio e resolveSupportTicket sem status)", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(VALID_VALIDATION_REPORT))
      .mockResolvedValueOnce(jsonResponse(VALID_APPROVAL))
      .mockResolvedValueOnce(jsonResponse(VALID_SUPPORT_TICKET));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
      getOrganizationId: () => ORG_ID,
    });

    await client.validateWorkflow("wf_auto_01");
    await client.escalateApproval("apr_501");
    await client.resolveSupportTicket("tkt_1");

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({});
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({});
    expect(getHeader(fetchMock.mock.calls[1]?.[1], "If-Match")).toBeNull();
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toEqual({});
  });

  it("LV-63 — uploadFile envia FormData multipart com file e purpose, sem Content-Type manual e com X-CSRF-Token", async () => {
    document.cookie = "vt_csrf=csrf-upload-token-123; path=/";
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse(VALID_FILE_REF));
    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
      getOrganizationId: () => ORG_ID,
    });

    const csvFile = new File(["sku,qty\nSKU-01,10\n"], "lote-nfe.csv", { type: "text/csv" });
    const uploaded = await client.uploadFile(csvFile, { purpose: "run_input" });

    expect(uploaded).toEqual(VALID_FILE_REF);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [rawUrl, init] = fetchMock.mock.calls[0]!;
    expect(new URL(String(rawUrl)).pathname).toBe("/api/v1/files");
    expect(init?.method).toBe("POST");
    expect(getHeader(init, "Content-Type")).toBeNull();
    expect(getHeader(init, "X-CSRF-Token")).toBe("csrf-upload-token-123");
    expect(getHeader(init, "X-Organization-Id")).toBe(ORG_ID);
    expect(init?.body).toBeInstanceOf(FormData);
    const fd = init?.body as FormData;
    expect(fd.get("purpose")).toBe("run_input");
    const sentFile = fd.get("file");
    expect(sentFile).toBeInstanceOf(Blob);
    document.cookie = "vt_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("LV-63 — normaliza 409 QUOTA_EXCEEDED, 403 MODULE_DISABLED, 413 PAYLOAD_TOO_LARGE e 415 UNSUPPORTED_MEDIA_TYPE com details", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            code: "QUOTA_EXCEEDED",
            message: "Limite mensal de execuções atingido.",
            details: { quota: "monthly_runs", limit: 3000, used: 3000 },
          },
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            code: "MODULE_DISABLED",
            message: "Módulo MCP desabilitado.",
            details: { module: "mcp_connectors" },
          },
          { status: 403 },
        ),
      )
      .mockResolvedValueOnce(new Response("", { status: 413 }))
      .mockResolvedValueOnce(new Response("", { status: 415 }));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
      getOrganizationId: () => ORG_ID,
    });

    await expect(
      client.startRun({
        idempotency_key: "idem-quota-test-0001",
        workflow_id: "wf_auto_01",
        mode: "production",
      }),
    ).rejects.toMatchObject({
      code: "QUOTA_EXCEEDED",
      status: 409,
      details: { quota: "monthly_runs", limit: 3000, used: 3000 },
    });

    await expect(client.listFreezeWindows()).rejects.toMatchObject({
      code: "MODULE_DISABLED",
      status: 403,
      details: { module: "mcp_connectors" },
    });

    const csvFile = new File(["a,b\n1,2\n"], "big.csv", { type: "text/csv" });
    await expect(client.uploadFile(csvFile, { purpose: "run_input" })).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
    });
    await expect(client.uploadFile(csvFile, { purpose: "run_input" })).rejects.toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE",
      status: 415,
    });
  });

  it("sincroniza e limpa activeOrganizationId em setActiveOrganizationId, logout e sessão anônima", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(VALID_AUTH_SESSION))
      .mockResolvedValueOnce(jsonResponse(VALID_ANON_SESSION));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
    });

    client.setActiveOrganizationId("  org_manual_1  ");
    expect(client.getActiveOrganizationId()).toBe("org_manual_1");
    client.setActiveOrganizationId("   ");
    expect(client.getActiveOrganizationId()).toBeNull();

    await client.getSession();
    expect(client.getActiveOrganizationId()).toBe(ORG_ID);

    await client.logout();
    expect(client.getActiveOrganizationId()).toBeNull();
  });

  it("trata erros HTTP 404/408/429/503 e corpo texto puro", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
    });

    fetchMock
      .mockResolvedValueOnce(new Response("Não encontrado", { status: 404 }))
      .mockResolvedValueOnce(new Response("", { status: 408 }))
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(new Response("", { status: 418 }))
      .mockResolvedValueOnce(
        new Response('{"detail":"Erro em texto JSON"}', {
          status: 400,
          headers: { "Content-Type": "text/plain" },
        }),
      );

    await expect(client.getWorkflow("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
      message: "Não encontrado",
    });
    await expect(client.getWorkflow("slow")).rejects.toMatchObject({
      code: "TIMEOUT_ERROR",
      status: 408,
    });
    await expect(client.getWorkflow("rate")).rejects.toMatchObject({
      code: "RATE_LIMITED",
      status: 429,
    });
    await expect(client.getWorkflow("unavail")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      status: 503,
    });
    await expect(client.getWorkflow("teapot")).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 418,
    });
    await expect(client.getWorkflow("text-json")).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 400,
      message: "Erro em texto JSON",
    });
  });
});

describe("LV-34 & LV-55 (B09 parte A) — Validação Runtime com Zod v4 no HttpVerticeApiClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejeita float em *_cents (monthly_ai_budget_cents / approval_ceiling_cents) com 502 INTERNAL_ERROR", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const invalidBudgetSession = {
      ...VALID_AUTH_SESSION,
      active_organization: {
        ...VALID_AUTH_SESSION.active_organization,
        monthly_ai_budget_cents: 1234.56,
      },
    };
    const invalidCeilingSession = {
      ...VALID_AUTH_SESSION,
      user: {
        ...VALID_AUTH_SESSION.user,
        approval_ceiling_cents: 999.99,
      },
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(invalidBudgetSession))
      .mockResolvedValueOnce(jsonResponse(invalidCeilingSession));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
    });

    await expect(client.getSession()).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "INTERNAL_ERROR",
      status: 502,
      message: "Resposta da API fora do contrato.",
    });

    await expect(client.getSession()).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "INTERNAL_ERROR",
      status: 502,
      message: "Resposta da API fora do contrato.",
    });

    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it("rejeita payloads malformados em métodos da parte A (getWorkflow, getApproval, getOrganizationUsage, getOperationsOverview, getRun, getExternalOp) com VerticeApiError 502", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. getWorkflow com budget_cap_cents em float
      .mockResolvedValueOnce(jsonResponse({ ...VALID_WORKFLOW_DETAIL, budget_cap_cents: 150.25 }))
      // 2. getApproval com suggested_total_cents em float
      .mockResolvedValueOnce(jsonResponse({ ...VALID_APPROVAL, suggested_total_cents: 42.5 }))
      // 3. getOrganizationUsage com ai_cost_cents_month em float
      .mockResolvedValueOnce(jsonResponse({ ...VALID_USAGE, ai_cost_cents_month: 19.99 }))
      // 4. getOperationsOverview com period inválido
      .mockResolvedValueOnce(jsonResponse({ ...VALID_OVERVIEW, period: "90d" }))
      // 5. getRun sem steps obrigatórios
      .mockResolvedValueOnce(jsonResponse({ ...VALID_RUN_SUMMARY, idempotency_key: "k" }))
      // 6. getExternalOp com amount_cents em float
      .mockResolvedValueOnce(jsonResponse({ ...VALID_EXTERNAL_OP, amount_cents: 10.5 }));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
      getOrganizationId: () => ORG_ID,
    });

    const malformedChecks: Array<() => Promise<unknown>> = [
      () => client.getWorkflow("wf_auto_01"),
      () => client.getApproval("apr_501"),
      () => client.getOrganizationUsage(),
      () => client.getOperationsOverview({ period: "7d" }),
      () => client.getRun("run_1042"),
      () => client.getExternalOp("ext_901"),
    ];

    for (const runCheck of malformedChecks) {
      await expect(runCheck()).rejects.toMatchObject({
        name: "VerticeApiError",
        code: "INTERNAL_ERROR",
        status: 502,
        message: "Resposta da API fora do contrato.",
      });
    }

    expect(errorSpy).toHaveBeenCalledTimes(malformedChecks.length);
  });

  it("rejeita SessionState malformado, float em RunSummary/CustomRoleEntity e corpo vazio com 502 INTERNAL_ERROR", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ authenticated: true }))
      .mockResolvedValueOnce(
        jsonResponse({
          ...VALID_RUN_PAGE,
          items: [{ ...VALID_RUN_PAGE.items[0]!, estimated_ai_cost_cents: 12.5 }],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse([{ ...VALID_ROLE, default_approval_ceiling_cents: 250.75 }]),
      )
      .mockResolvedValueOnce(jsonResponse({ ...VALID_SECURITY, mfa_policy: "invalid_mode" }))
      .mockResolvedValueOnce(jsonResponse([{ ...VALID_FREEZE, scope: "unknown_scope" }]))
      .mockResolvedValueOnce(
        jsonResponse({
          ...VALID_WORKFLOW_PAGE,
          status_counts: { all: 1.5 },
        }),
      )
      .mockResolvedValueOnce(new Response("", { status: 200 }));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
    });

    const checks: Array<() => Promise<unknown>> = [
      () => client.getSession(),
      () => client.listRuns(),
      () => client.listRoles(),
      () => client.getOrgSecuritySettings(),
      () => client.listFreezeWindows(),
      () => client.listWorkflows(),
      () => client.getSession(),
    ];

    for (const runCheck of checks) {
      try {
        await runCheck();
        throw new Error("Expected VerticeApiError 502");
      } catch (err) {
        expect(err).toBeInstanceOf(VerticeApiError);
        const apiErr = err as VerticeApiError;
        expect(apiErr.code).toBe("INTERNAL_ERROR");
        expect(apiErr.status).toBe(502);
        expect(apiErr.message).toBe("Resposta da API fora do contrato.");
      }
    }

    expect(errorSpy).toHaveBeenCalledTimes(checks.length);
  });
});

describe("LV-56 (B09 parte B) — Validação Runtime com Zod v4 para Integrações, IA, Agentes, Equipe e Admin", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejeita respostas fora do contrato em listConnections, upsertVariable e deleteAgent com VerticeApiError 502", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. listConnections com status fora do enum
      .mockResolvedValueOnce(jsonResponse([{ ...VALID_CONNECTION, status: "connected_unknown" }]))
      // 2. upsertVariable com environment inválido
      .mockResolvedValueOnce(jsonResponse({ ...VALID_VARIABLE, environment: "staging" }))
      // 3. deleteAgent com hard delete contendo deleted_at não-nulo (viola invariante DeletionResult)
      .mockResolvedValueOnce(
        jsonResponse({
          id: "agt_01",
          deletion_mode: "hard",
          deleted_at: "2026-12-08T20:00:00Z",
        }),
      );

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
      getOrganizationId: () => ORG_ID,
    });

    const malformedPartBChecks: Array<() => Promise<unknown>> = [
      () => client.listConnections("sap-s4hana"),
      () =>
        client.upsertVariable({
          key: "SAP_URL",
          value: "https://sap.local",
          is_secret: false,
          environment: "production",
          description: "Endpoint SAP",
        }),
      () => client.deleteAgent("agt_01"),
    ];

    for (const runCheck of malformedPartBChecks) {
      await expect(runCheck()).rejects.toMatchObject({
        name: "VerticeApiError",
        code: "INTERNAL_ERROR",
        status: 502,
        message: "Resposta da API fora do contrato.",
      });
    }

    expect(errorSpy).toHaveBeenCalledTimes(malformedPartBChecks.length);
  });

  it("rejeita resposta de listAiProviders contendo raw_key (na chave BYOK ou na raiz do provedor) com 502 INTERNAL_ERROR", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const providerWithRawKeyInRecord = {
      ...VALID_AI_PROVIDER,
      keys: [
        {
          ...VALID_AI_PROVIDER.keys[0]!,
          raw_key: "sk-live-secret-leaked-123456",
        },
      ],
    };
    const providerWithRawKeyAtRoot = {
      ...VALID_AI_PROVIDER,
      raw_key: "sk-live-secret-leaked-root",
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse([providerWithRawKeyInRecord]))
      .mockResolvedValueOnce(jsonResponse([providerWithRawKeyAtRoot]));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
      getOrganizationId: () => ORG_ID,
    });

    await expect(client.listAiProviders()).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "INTERNAL_ERROR",
      status: 502,
      message: "Resposta da API fora do contrato.",
    });

    await expect(client.listAiProviders()).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "INTERNAL_ERROR",
      status: 502,
      message: "Resposta da API fora do contrato.",
    });

    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});
