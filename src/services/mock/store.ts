import type {
  AdminAuditLogEntry,
  AgentEntity,
  AgentVersionSnapshot,
  AiApiKeyStatus,
  AiFallbackPolicy,
  AiProviderConfig,
  AiProviderStatus,
  Approval,
  AuditEvent,
  CapacityRevisionRequest,
  ConnectionStatus,
  ConnectionUsageLog,
  ConnectorAvailability,
  ConnectorCapability,
  ConnectorConnection,
  CustomRoleEntity,
  DepartmentEntity,
  EnvironmentVariable,
  ExternalOp,
  FreezeWindowEntity,
  JsonValue,
  McpDomainAllowlistRule,
  NotificationPreferences,
  OrgSecuritySettings,
  OrganizationMember,
  OrganizationSummary,
  QuarantineRecord,
  RunDetail,
  RunEvent,
  SessionUser,
  SupportTicket,
  TeamEntity,
  UserProfile,
  WebhookAuthMode,
  WorkflowDetail,
  WorkflowVersionRecord,
} from "@/types/verticeApi";
import { computeSessionExpiresAt } from "@/domain/session";
import { LEGACY_MOCK_STORE_KEY, MOCK_STORE_KEY } from "@/lib/storage";
import { createSeedStore } from "./seed";
import { DEFAULT_ORG_ID } from "./tenantIds";
import {
  buildDefaultEntitlementsForOrg,
  getOrgSessionTimeoutMinutes,
  resolveRoleIdForOrg,
  type StoredSession,
} from "./tenants";

export { LEGACY_MOCK_STORE_KEY, MOCK_STORE_KEY };

export interface MockPasswordResetToken {
  token: string;
  email: string;
  created_at: string;
  expires_at: string;
  used: boolean;
}

export interface MockPendingOAuthState {
  connection_id: string;
  organization_id: string;
  expires_at: string;
}

export interface MockLoginAttemptRecord {
  failed_count: number;
  locked_until?: string;
}

export interface MockPendingMfaChallenge {
  challenge_id: string;
  email: string;
  expires_at: string;
  pending_user: SessionUser;
  ceo_session_unlocked: boolean;
}

export interface MockPendingMfaEnrollment {
  email: string;
  secret_preview: string;
  otpauth_uri: string;
  expires_at: string;
}

export interface MockWebhookTriggerState {
  auth_mode: WebhookAuthMode;
  secret_preview: string;
  last_received_at: string | null;
}

export interface MockRunInputState {
  input?: Record<string, JsonValue>;
  input_file_ids?: string[];
}

export interface MockIdempotencyRecord {
  payload_hash: string;
  response: unknown;
  created_at: string;
}

export interface MockStore {
  version: "2.2.0";
  organizations: OrganizationSummary[];
  session: StoredSession;
  workflows: WorkflowDetail[];
  /** Histórico de revisões por `workflow.id` (recurso separado — LV-61). */
  workflow_versions: Record<string, WorkflowVersionRecord[]>;
  runs: RunDetail[];
  approvals: Approval[];
  quarantine: QuarantineRecord[];
  external_ops: ExternalOp[];
  connections: ConnectorConnection[];
  connection_usage_logs: ConnectionUsageLog[];
  /** Capacidades dinâmicas por conexão (operações REST nomeadas, OpenAPI, MCP). */
  connection_capabilities: Record<string, ConnectorCapability[]>;
  /** Estados OAuth pendentes aguardando callback `/integrations/oauth/callback` (LV-31). */
  pending_oauth_states: Record<string, MockPendingOAuthState>;
  ai_providers: AiProviderConfig[];
  ai_fallback_policies: Record<string, AiFallbackPolicy>;
  environment_variables: EnvironmentVariable[];
  /** Vínculos seedados/derivados de `variable.id -> workflow_id[]` para computar `used_in_workflows` (LV-61). */
  variable_workflow_ids: Record<string, string[]>;
  agents: AgentEntity[];
  /** Histórico de snapshots por `agent.id` (recurso separado — LV-61). */
  agent_versions: Record<string, AgentVersionSnapshot[]>;
  /** Vínculos seedados/derivados de `agent.id -> workflow_id[]` para computar `linked_workflows` (LV-61). */
  agent_workflow_ids: Record<string, string[]>;
  departments: DepartmentEntity[];
  teams: TeamEntity[];
  roles: CustomRoleEntity[];
  members: OrganizationMember[];
  freeze_windows: FreezeWindowEntity[];
  org_security_settings: Record<string, OrgSecuritySettings>;
  /** Solicitações de revisão de capacidade operacional encaminhadas ao comercial externo (LV-19). */
  capacity_revision_requests: CapacityRevisionRequest[];
  /** IDs de notificações marcadas como lidas por organização (persistido em localStorage). */
  read_notification_ids_by_org: Record<string, string[]>;
  /** Perfis pessoais persistidos por `user.id` (LV-30). */
  user_profiles_by_id: Record<string, UserProfile>;
  /** Preferências de notificação persistidas por `user.id` (LV-30). */
  notification_preferences_by_user_id: Record<string, NotificationPreferences>;
  /** Tokens temporários de redefinição de senha registrados no mock (LV-30). */
  password_reset_tokens: MockPasswordResetToken[];
  /** Controle local de tentativas consecutivas de login e lockout por e-mail (LV-50 / A12). */
  login_attempts_by_email?: Record<string, MockLoginAttemptRecord>;
  /** Estado de inscrição MFA por e-mail normalizado (LV-53 / B03). */
  mfa_enrolled_by_email: Record<string, boolean>;
  /** Códigos de recuperação MFA ativos (uso único) por e-mail normalizado (LV-53 / B03). */
  mfa_recovery_codes_by_email: Record<string, string[]>;
  /** Desafios de MFA pendentes durante login em 2 etapas (LV-53 / B03). */
  pending_mfa_challenges: Record<string, MockPendingMfaChallenge>;
  /** Inscrições MFA iniciadas aguardando confirmação TOTP por e-mail (LV-53 / B03). */
  pending_mfa_enrollments_by_email: Record<string, MockPendingMfaEnrollment>;
  /** Registros de idempotência por chave composta `${orgId}:${userId}:${method}:${key}` (janela 24 h — LV-51 / A02). */
  idempotency_records: Record<string, MockIdempotencyRecord>;
  /** Sobrescritas globais de disponibilidade de conectores gerenciadas pelo Fundador & CEO · Vértice (LV-15). */
  connector_availability_overrides: Record<string, ConnectorAvailability>;
  /** Regras globais de domínios MCP permitidos/bloqueados pelo Fundador & CEO · Vértice (LV-22). */
  mcp_domain_rules: McpDomainAllowlistRule[];
  /** Fila demonstrativa global de chamados cross-tenant (LV-15). */
  support_tickets: SupportTicket[];
  /** Trilha de ações administrativas realizadas no Painel Executivo Vértice (LV-15). */
  admin_audit_logs: AdminAuditLogEntry[];
  /** Trilha de auditoria consultável por organização (`GET /audit-events` — LV-63). */
  audit_events: AuditEvent[];
  /** Estado de gatilhos webhook por `workflow.id` (LV-63). */
  workflow_webhook_triggers: Record<string, MockWebhookTriggerState>;
  /** Entrada e arquivos anexados por `run.id` para `retryRun` (LV-63). */
  run_inputs: Record<string, MockRunInputState>;
  /** Eventos adicionais gravados por `run.id` (ex.: cancelamento — LV-63). */
  run_extra_events: Record<string, RunEvent[]>;
  /** Instante de referência dos dados demonstrativos (ISO). */
  reference_at: string;
  /** Eventos compactos por organização: [minutos desde epoch, departamento 0..3, desfecho 0=sucesso 1=falha 2=intervenção] */
  activity_by_org: Record<string, [number, number, number][]>;
}

/** Visão filtrada de uma única organização para métricas, filas e snapshots. */
export interface ScopedOrgStore {
  organization_id: string;
  workflows: WorkflowDetail[];
  runs: RunDetail[];
  approvals: Approval[];
  quarantine: QuarantineRecord[];
  external_ops: ExternalOp[];
  reference_at: string;
  activity: [number, number, number][];
}

interface LegacyV211Store {
  version: "2.1.1";
  workflows: WorkflowDetail[];
  runs: RunDetail[];
  approvals: Approval[];
  quarantine: QuarantineRecord[];
  external_ops: ExternalOp[];
  reference_at: string;
  activity: [number, number, number][];
}

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function getActiveOrgId(store: MockStore): string {
  return store.session.user.active_organization_id || DEFAULT_ORG_ID;
}

export function scopeStoreForOrg(store: MockStore, orgId = getActiveOrgId(store)): ScopedOrgStore {
  return {
    organization_id: orgId,
    workflows: store.workflows.filter((w) => w.organization_id === orgId && w.deleted_at == null),
    runs: store.runs.filter((r) => r.organization_id === orgId),
    approvals: store.approvals.filter((a) => a.organization_id === orgId),
    quarantine: store.quarantine.filter((q) => q.organization_id === orgId),
    external_ops: store.external_ops.filter((op) => op.organization_id === orgId),
    reference_at: store.reference_at,
    activity: store.activity_by_org[orgId] ?? [],
  };
}

function hasValidCoreEntities(
  parsed: {
    workflows?: WorkflowDetail[];
    runs?: RunDetail[];
    approvals?: Approval[];
    quarantine?: QuarantineRecord[];
    external_ops?: ExternalOp[];
  },
  requireOrganizationId = true,
): boolean {
  if (
    !Array.isArray(parsed.quarantine) ||
    !Array.isArray(parsed.external_ops) ||
    (requireOrganizationId &&
      !parsed.external_ops.every((op) => typeof op.organization_id === "string"))
  ) {
    return false;
  }
  if (
    !Array.isArray(parsed.workflows) ||
    !parsed.workflows.every(
      (w) =>
        (!requireOrganizationId || typeof w.organization_id === "string") &&
        typeof w.department === "string" &&
        typeof w.deterministic_node_count === "number" &&
        typeof w.ai_node_count === "number" &&
        Array.isArray(w.spark_7d),
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(parsed.approvals) ||
    !parsed.approvals.every(
      (a) =>
        (!requireOrganizationId || typeof a.organization_id === "string") &&
        Array.isArray(a.items) &&
        typeof a.expected_preview_sha256 === "string" &&
        a.items.every(
          (it) =>
            typeof it.suggested_qty_decimal === "string" &&
            typeof it.approved_qty_decimal === "string" &&
            (it.evidence.kind !== "stock_turnover" ||
              typeof it.evidence.wms_position.coverage_days_decimal === "string"),
        ),
    )
  ) {
    return false;
  }
  if (
    !parsed.quarantine.every(
      (q) =>
        (!requireOrganizationId || typeof q.organization_id === "string") &&
        Array.isArray(q.rows) &&
        typeof q.total_rows_ingested === "number",
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(parsed.runs) ||
    !parsed.runs.every(
      (r) =>
        (!requireOrganizationId || typeof r.organization_id === "string") &&
        typeof r.workflow_version === "string" &&
        Array.isArray(r.steps) &&
        r.steps.every((s) => typeof s.node_kind === "string"),
    )
  ) {
    return false;
  }
  return true;
}

function isStoreSchemaCurrent(parsed: Partial<MockStore> | null | undefined): parsed is MockStore {
  if (!parsed || parsed.version !== "2.2.0") return false;
  if (!Array.isArray(parsed.organizations) || parsed.organizations.length === 0) return false;
  if (
    !parsed.session ||
    typeof parsed.session.authenticated !== "boolean" ||
    !parsed.session.user
  ) {
    return false;
  }
  if (!parsed.activity_by_org || typeof parsed.activity_by_org !== "object") return false;
  return hasValidCoreEntities(parsed);
}

function isLegacyV211Store(
  parsed: Partial<LegacyV211Store> | null | undefined,
): parsed is LegacyV211Store {
  if (!parsed || parsed.version !== "2.1.1") return false;
  if (!Array.isArray(parsed.activity)) return false;
  return hasValidCoreEntities(parsed, false);
}

function migrateLegacyV211ToMultiTenant(legacy: LegacyV211Store): MockStore {
  const fresh = createSeedStore();
  const nonAtlasWorkflows = fresh.workflows.filter((w) => w.organization_id !== DEFAULT_ORG_ID);
  const nonAtlasRuns = fresh.runs.filter((r) => r.organization_id !== DEFAULT_ORG_ID);
  const nonAtlasApprovals = fresh.approvals.filter((a) => a.organization_id !== DEFAULT_ORG_ID);
  const nonAtlasQuarantine = fresh.quarantine.filter((q) => q.organization_id !== DEFAULT_ORG_ID);
  const nonAtlasExternalOps = fresh.external_ops.filter(
    (op) => op.organization_id !== DEFAULT_ORG_ID,
  );

  return {
    ...fresh,
    reference_at: legacy.reference_at || fresh.reference_at,
    workflows: [
      ...legacy.workflows.map((w) => ({ ...w, organization_id: DEFAULT_ORG_ID })),
      ...nonAtlasWorkflows,
    ],
    runs: [...legacy.runs.map((r) => ({ ...r, organization_id: DEFAULT_ORG_ID })), ...nonAtlasRuns],
    approvals: [
      ...legacy.approvals.map((a) => ({ ...a, organization_id: DEFAULT_ORG_ID })),
      ...nonAtlasApprovals,
    ],
    quarantine: [
      ...legacy.quarantine.map((q) => ({ ...q, organization_id: DEFAULT_ORG_ID })),
      ...nonAtlasQuarantine,
    ],
    external_ops: [
      ...legacy.external_ops.map((op) => ({ ...op, organization_id: DEFAULT_ORG_ID })),
      ...nonAtlasExternalOps,
    ],
    activity_by_org: {
      ...fresh.activity_by_org,
      [DEFAULT_ORG_ID]: legacy.activity,
    },
  };
}

function normalizeLegacyConnectionStatus(raw: string): ConnectionStatus {
  if (raw === "configured_demo" || raw === "connected_demo") return "active";
  if (raw === "needs_reauth_demo") return "needs_reauth";
  if (raw === "disconnected") return "disabled";
  if (
    raw === "pending_authorization" ||
    raw === "active" ||
    raw === "needs_reauth" ||
    raw === "expired" ||
    raw === "error" ||
    raw === "rate_limited" ||
    raw === "disabled"
  ) {
    return raw;
  }
  return "active";
}

function normalizeLegacyAvailability(raw: string): ConnectorAvailability {
  if (raw === "available_demo" || raw === "available") return "available";
  if (raw === "beta_preview") return "beta_preview";
  if (raw === "planned") return "planned";
  return "available";
}

function normalizeLegacyAiProviderStatus(raw: string): AiProviderStatus {
  if (raw === "configured_demo" || raw === "active_demo" || raw === "active") return "active";
  if (raw === "degraded_demo" || raw === "degraded") return "degraded";
  if (raw === "disabled") return "disabled";
  if (raw === "planned_local") return "planned_local";
  return "active";
}

function normalizeLegacyAiKeyStatus(raw: string): AiApiKeyStatus {
  if (raw === "active_demo" || raw === "active") return "active";
  if (raw === "revoked") return "revoked";
  if (raw === "expired") return "expired";
  return "active";
}

function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* modo privado / cota de storage indisponível: mantém operação em memória */
  }
}

/**
 * Normaliza enums legados (`*_demo`, `disconnected`) e hidrata campos novos (LV-19)
 * sem quebrar sessões salvas em `localStorage`.
 */
function normalizeStoreLegacyValues(store: MockStore): { store: MockStore; changed: boolean } {
  let changed = false;

  if (!Array.isArray(store.connections)) {
    store.connections = [];
    changed = true;
  }
  for (const conn of store.connections) {
    if (!conn || typeof conn !== "object") continue;
    const nextStatus = normalizeLegacyConnectionStatus(String(conn.status ?? ""));
    if (nextStatus !== conn.status) {
      conn.status = nextStatus;
      changed = true;
    }
  }

  if (
    !store.connector_availability_overrides ||
    typeof store.connector_availability_overrides !== "object"
  ) {
    store.connector_availability_overrides = {};
    changed = true;
  }
  for (const [slug, avail] of Object.entries(store.connector_availability_overrides)) {
    const nextAvail = normalizeLegacyAvailability(String(avail ?? ""));
    if (nextAvail !== avail) {
      store.connector_availability_overrides[slug] = nextAvail;
      changed = true;
    }
  }

  if (!Array.isArray(store.ai_providers)) {
    store.ai_providers = [];
    changed = true;
  }
  for (const provider of store.ai_providers) {
    if (!provider || typeof provider !== "object") continue;
    const nextProviderStatus = normalizeLegacyAiProviderStatus(String(provider.status ?? ""));
    if (nextProviderStatus !== provider.status) {
      provider.status = nextProviderStatus;
      changed = true;
    }
    if (!Array.isArray(provider.keys)) {
      provider.keys = [];
      changed = true;
    }
    const rawProvider = provider as unknown as Record<string, unknown>;
    if ("latency_p50_ms_demo" in rawProvider) {
      if (provider.latency_p50_ms === undefined) {
        provider.latency_p50_ms = (rawProvider["latency_p50_ms_demo"] as number | null) ?? null;
      }
      delete rawProvider["latency_p50_ms_demo"];
      changed = true;
    }
    for (const key of provider.keys) {
      if (!key || typeof key !== "object") continue;
      const nextKeyStatus = normalizeLegacyAiKeyStatus(String(key.status ?? ""));
      if (nextKeyStatus !== key.status) {
        key.status = nextKeyStatus;
        changed = true;
      }
    }
  }

  if (!store.connection_capabilities || typeof store.connection_capabilities !== "object") {
    store.connection_capabilities = {};
    changed = true;
  }
  if (!store.pending_oauth_states || typeof store.pending_oauth_states !== "object") {
    store.pending_oauth_states = {};
    changed = true;
  }
  if (!store.idempotency_records || typeof store.idempotency_records !== "object") {
    store.idempotency_records = {};
    changed = true;
  }
  if (!store.mfa_enrolled_by_email || typeof store.mfa_enrolled_by_email !== "object") {
    store.mfa_enrolled_by_email = {
      "ricardo.almeida@atlasvarejo.com.br": true,
    };
    changed = true;
  }
  if (!store.mfa_recovery_codes_by_email || typeof store.mfa_recovery_codes_by_email !== "object") {
    store.mfa_recovery_codes_by_email = {};
    changed = true;
  }
  if (!store.pending_mfa_challenges || typeof store.pending_mfa_challenges !== "object") {
    store.pending_mfa_challenges = {};
    changed = true;
  }
  if (
    !store.pending_mfa_enrollments_by_email ||
    typeof store.pending_mfa_enrollments_by_email !== "object"
  ) {
    store.pending_mfa_enrollments_by_email = {};
    changed = true;
  }
  if (!Array.isArray(store.capacity_revision_requests)) {
    store.capacity_revision_requests = [];
    changed = true;
  }
  if (!Array.isArray(store.mcp_domain_rules)) {
    store.mcp_domain_rules = [];
    changed = true;
  }

  for (const org of store.organizations) {
    if (!org || typeof org !== "object") continue;
    if (!org.entitlements) {
      org.entitlements = buildDefaultEntitlementsForOrg(org);
      changed = true;
    }
  }

  if (Array.isArray(store.members)) {
    for (const member of store.members) {
      if (!member || typeof member !== "object") continue;
      const rawMember = member as unknown as Record<string, unknown>;
      if ("mfa_enabled_demo" in rawMember) {
        if (typeof member.mfa_enabled !== "boolean") {
          member.mfa_enabled = Boolean(rawMember["mfa_enabled_demo"]);
        }
        delete rawMember["mfa_enabled_demo"];
        changed = true;
      }
    }
  }

  if (store.org_security_settings && typeof store.org_security_settings === "object") {
    for (const sec of Object.values(store.org_security_settings)) {
      if (!sec || typeof sec !== "object") continue;
      const rawSec = sec as unknown as Record<string, unknown>;
      if ("sod_enforced_demo" in rawSec) {
        if (typeof sec.sod_enforced !== "boolean") {
          sec.sod_enforced = Boolean(rawSec["sod_enforced_demo"]);
        }
        delete rawSec["sod_enforced_demo"];
        changed = true;
      }
      if ("sso_enabled_demo" in rawSec) {
        if (typeof sec.sso_enabled !== "boolean") {
          sec.sso_enabled = Boolean(rawSec["sso_enabled_demo"]);
        }
        delete rawSec["sso_enabled_demo"];
        changed = true;
      }
    }
  }

  if (store.session?.user && !store.session.user.role_id) {
    store.session.user.role_id = resolveRoleIdForOrg(
      store.roles,
      store.members,
      store.session.user.active_organization_id || DEFAULT_ORG_ID,
      store.session.user.platform_role,
      store.session.user.email,
    );
    changed = true;
  }

  if (store.session?.authenticated && !store.session.expires_at) {
    const activeOrgId = store.session.user.active_organization_id || DEFAULT_ORG_ID;
    store.session.expires_at = computeSessionExpiresAt(
      Date.now(),
      getOrgSessionTimeoutMinutes(store.org_security_settings, activeOrgId),
    );
    changed = true;
  }

  for (const wf of store.workflows) {
    if (!wf || typeof wf !== "object") continue;
    if (wf.last_edited_by_user_id === undefined) {
      wf.last_edited_by_user_id = null;
      changed = true;
    }
    if (wf.published_by_user_id === undefined) {
      wf.published_by_user_id = null;
      changed = true;
    }
    const wfRecord = wf as unknown as Record<string, unknown>;
    if ("versions" in wfRecord) {
      if (Array.isArray(wfRecord["versions"]) && !store.workflow_versions[wf.id]) {
        store.workflow_versions[wf.id] = wfRecord["versions"] as WorkflowVersionRecord[];
      }
      delete wfRecord["versions"];
      changed = true;
    }
  }

  for (const agent of store.agents) {
    if (!agent || typeof agent !== "object") continue;
    const agentRecord = agent as unknown as Record<string, unknown>;
    if ("versions" in agentRecord) {
      if (Array.isArray(agentRecord["versions"]) && !store.agent_versions[agent.id]) {
        store.agent_versions[agent.id] = agentRecord["versions"] as AgentVersionSnapshot[];
      }
      delete agentRecord["versions"];
      changed = true;
    }
    if ("used_in_workflow_ids" in agentRecord) {
      if (
        Array.isArray(agentRecord["used_in_workflow_ids"]) &&
        !store.agent_workflow_ids[agent.id]
      ) {
        store.agent_workflow_ids[agent.id] = agentRecord["used_in_workflow_ids"] as string[];
      }
      delete agentRecord["used_in_workflow_ids"];
      changed = true;
    }
  }

  for (const variable of store.environment_variables) {
    if (!variable || typeof variable !== "object") continue;
    const varRecord = variable as unknown as Record<string, unknown>;
    if ("used_in_workflow_ids" in varRecord) {
      if (
        Array.isArray(varRecord["used_in_workflow_ids"]) &&
        !store.variable_workflow_ids[variable.id]
      ) {
        store.variable_workflow_ids[variable.id] = varRecord["used_in_workflow_ids"] as string[];
      }
      delete varRecord["used_in_workflow_ids"];
      changed = true;
    }
  }

  for (const run of store.runs) {
    if (!run || typeof run !== "object") continue;
    if (run.triggered_by_user_id === undefined) {
      run.triggered_by_user_id = null;
      changed = true;
    }
    if (!run.trigger_kind) {
      run.trigger_kind = run.mode === "simulation" ? "manual" : "system";
      changed = true;
    }
    if (run.retry_of_run_id === undefined) {
      run.retry_of_run_id = null;
      changed = true;
    }
    if (run.cancel_reason === undefined) {
      run.cancel_reason = null;
      changed = true;
    }
  }

  for (const role of store.roles) {
    if (!role || typeof role !== "object" || !role.is_system) continue;
    if (
      (role.base_role === "org_admin" || role.base_role === "manager") &&
      !role.permissions.includes("audit.view")
    ) {
      role.permissions = [...role.permissions, "audit.view"];
      changed = true;
    }
  }

  for (const apr of store.approvals) {
    if (!apr || typeof apr !== "object") continue;
    if (apr.requested_by_user_id === undefined) {
      apr.requested_by_user_id = null;
      changed = true;
    }
  }

  return { store, changed };
}

export class MockStoreRepository {
  private memory: MockStore | null = null;

  load(): MockStore {
    if (typeof window === "undefined" || !window.localStorage) {
      this.memory ??= createSeedStore();
      return this.memory;
    }

    const raw = safeStorageGet(MOCK_STORE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<MockStore>;
        if (isStoreSchemaCurrent(parsed)) {
          const needsHydration =
            !Array.isArray(parsed.connections) ||
            !Array.isArray(parsed.connection_usage_logs) ||
            !parsed.connection_capabilities ||
            typeof parsed.connection_capabilities !== "object" ||
            !Array.isArray(parsed.ai_providers) ||
            !parsed.ai_fallback_policies ||
            typeof parsed.ai_fallback_policies !== "object" ||
            !Array.isArray(parsed.environment_variables) ||
            !Array.isArray(parsed.agents) ||
            !Array.isArray(parsed.departments) ||
            !Array.isArray(parsed.teams) ||
            !Array.isArray(parsed.roles) ||
            !Array.isArray(parsed.members) ||
            !Array.isArray(parsed.freeze_windows) ||
            !parsed.org_security_settings ||
            typeof parsed.org_security_settings !== "object" ||
            !Array.isArray(parsed.capacity_revision_requests) ||
            !parsed.read_notification_ids_by_org ||
            typeof parsed.read_notification_ids_by_org !== "object" ||
            !parsed.user_profiles_by_id ||
            typeof parsed.user_profiles_by_id !== "object" ||
            !parsed.notification_preferences_by_user_id ||
            typeof parsed.notification_preferences_by_user_id !== "object" ||
            !Array.isArray(parsed.password_reset_tokens) ||
            !parsed.connector_availability_overrides ||
            typeof parsed.connector_availability_overrides !== "object" ||
            !Array.isArray(parsed.mcp_domain_rules) ||
            !Array.isArray(parsed.support_tickets) ||
            !Array.isArray(parsed.admin_audit_logs) ||
            !parsed.idempotency_records ||
            typeof parsed.idempotency_records !== "object" ||
            !parsed.mfa_enrolled_by_email ||
            typeof parsed.mfa_enrolled_by_email !== "object" ||
            !parsed.mfa_recovery_codes_by_email ||
            typeof parsed.mfa_recovery_codes_by_email !== "object" ||
            !parsed.workflow_versions ||
            typeof parsed.workflow_versions !== "object" ||
            !parsed.agent_versions ||
            typeof parsed.agent_versions !== "object" ||
            !parsed.agent_workflow_ids ||
            typeof parsed.agent_workflow_ids !== "object" ||
            !parsed.variable_workflow_ids ||
            typeof parsed.variable_workflow_ids !== "object" ||
            !Array.isArray(parsed.audit_events) ||
            !parsed.workflow_webhook_triggers ||
            typeof parsed.workflow_webhook_triggers !== "object" ||
            !parsed.run_inputs ||
            typeof parsed.run_inputs !== "object" ||
            !parsed.run_extra_events ||
            typeof parsed.run_extra_events !== "object";

          let hydrated: MockStore;
          if (needsHydration) {
            const fresh = createSeedStore();
            hydrated = {
              ...parsed,
              connections: Array.isArray(parsed.connections)
                ? parsed.connections
                : fresh.connections,
              connection_usage_logs: Array.isArray(parsed.connection_usage_logs)
                ? parsed.connection_usage_logs
                : fresh.connection_usage_logs,
              connection_capabilities:
                parsed.connection_capabilities && typeof parsed.connection_capabilities === "object"
                  ? parsed.connection_capabilities
                  : fresh.connection_capabilities,
              ai_providers: Array.isArray(parsed.ai_providers)
                ? parsed.ai_providers
                : fresh.ai_providers,
              ai_fallback_policies:
                parsed.ai_fallback_policies && typeof parsed.ai_fallback_policies === "object"
                  ? parsed.ai_fallback_policies
                  : fresh.ai_fallback_policies,
              environment_variables: Array.isArray(parsed.environment_variables)
                ? parsed.environment_variables
                : fresh.environment_variables,
              variable_workflow_ids:
                parsed.variable_workflow_ids && typeof parsed.variable_workflow_ids === "object"
                  ? parsed.variable_workflow_ids
                  : fresh.variable_workflow_ids,
              agents: Array.isArray(parsed.agents) ? parsed.agents : fresh.agents,
              agent_versions:
                parsed.agent_versions && typeof parsed.agent_versions === "object"
                  ? parsed.agent_versions
                  : fresh.agent_versions,
              agent_workflow_ids:
                parsed.agent_workflow_ids && typeof parsed.agent_workflow_ids === "object"
                  ? parsed.agent_workflow_ids
                  : fresh.agent_workflow_ids,
              workflow_versions:
                parsed.workflow_versions && typeof parsed.workflow_versions === "object"
                  ? parsed.workflow_versions
                  : fresh.workflow_versions,
              departments: Array.isArray(parsed.departments)
                ? parsed.departments
                : fresh.departments,
              teams: Array.isArray(parsed.teams) ? parsed.teams : fresh.teams,
              roles: Array.isArray(parsed.roles) ? parsed.roles : fresh.roles,
              members: Array.isArray(parsed.members) ? parsed.members : fresh.members,
              freeze_windows: Array.isArray(parsed.freeze_windows)
                ? parsed.freeze_windows
                : fresh.freeze_windows,
              org_security_settings:
                parsed.org_security_settings && typeof parsed.org_security_settings === "object"
                  ? parsed.org_security_settings
                  : fresh.org_security_settings,
              capacity_revision_requests: Array.isArray(parsed.capacity_revision_requests)
                ? parsed.capacity_revision_requests
                : fresh.capacity_revision_requests,
              read_notification_ids_by_org:
                parsed.read_notification_ids_by_org &&
                typeof parsed.read_notification_ids_by_org === "object"
                  ? parsed.read_notification_ids_by_org
                  : {},
              user_profiles_by_id:
                parsed.user_profiles_by_id && typeof parsed.user_profiles_by_id === "object"
                  ? parsed.user_profiles_by_id
                  : {},
              notification_preferences_by_user_id:
                parsed.notification_preferences_by_user_id &&
                typeof parsed.notification_preferences_by_user_id === "object"
                  ? parsed.notification_preferences_by_user_id
                  : {},
              password_reset_tokens: Array.isArray(parsed.password_reset_tokens)
                ? parsed.password_reset_tokens
                : [],
              connector_availability_overrides:
                parsed.connector_availability_overrides &&
                typeof parsed.connector_availability_overrides === "object"
                  ? parsed.connector_availability_overrides
                  : {},
              mcp_domain_rules: Array.isArray(parsed.mcp_domain_rules)
                ? parsed.mcp_domain_rules
                : fresh.mcp_domain_rules,
              support_tickets: Array.isArray(parsed.support_tickets)
                ? parsed.support_tickets
                : fresh.support_tickets,
              admin_audit_logs: Array.isArray(parsed.admin_audit_logs)
                ? parsed.admin_audit_logs
                : fresh.admin_audit_logs,
              audit_events: Array.isArray(parsed.audit_events)
                ? parsed.audit_events
                : fresh.audit_events,
              workflow_webhook_triggers:
                parsed.workflow_webhook_triggers &&
                typeof parsed.workflow_webhook_triggers === "object"
                  ? parsed.workflow_webhook_triggers
                  : {},
              run_inputs:
                parsed.run_inputs && typeof parsed.run_inputs === "object" ? parsed.run_inputs : {},
              run_extra_events:
                parsed.run_extra_events && typeof parsed.run_extra_events === "object"
                  ? parsed.run_extra_events
                  : {},
              idempotency_records:
                parsed.idempotency_records && typeof parsed.idempotency_records === "object"
                  ? parsed.idempotency_records
                  : {},
              mfa_enrolled_by_email:
                parsed.mfa_enrolled_by_email && typeof parsed.mfa_enrolled_by_email === "object"
                  ? parsed.mfa_enrolled_by_email
                  : fresh.mfa_enrolled_by_email,
              mfa_recovery_codes_by_email:
                parsed.mfa_recovery_codes_by_email &&
                typeof parsed.mfa_recovery_codes_by_email === "object"
                  ? parsed.mfa_recovery_codes_by_email
                  : fresh.mfa_recovery_codes_by_email,
              pending_mfa_challenges:
                parsed.pending_mfa_challenges && typeof parsed.pending_mfa_challenges === "object"
                  ? parsed.pending_mfa_challenges
                  : {},
              pending_mfa_enrollments_by_email:
                parsed.pending_mfa_enrollments_by_email &&
                typeof parsed.pending_mfa_enrollments_by_email === "object"
                  ? parsed.pending_mfa_enrollments_by_email
                  : {},
            };
          } else {
            hydrated = parsed;
          }

          const normalized = normalizeStoreLegacyValues(hydrated);
          if (needsHydration || normalized.changed) {
            safeStorageSet(MOCK_STORE_KEY, JSON.stringify(normalized.store));
          }
          this.memory = normalized.store;
          return normalized.store;
        }
      } catch {
        /* fallback to migration or reseed below */
      }
    }

    const legacyRaw = safeStorageGet(LEGACY_MOCK_STORE_KEY);
    if (legacyRaw) {
      try {
        const parsedLegacy = JSON.parse(legacyRaw) as Partial<LegacyV211Store>;
        if (isLegacyV211Store(parsedLegacy)) {
          const migrated = migrateLegacyV211ToMultiTenant(parsedLegacy);
          safeStorageSet(MOCK_STORE_KEY, JSON.stringify(migrated));
          this.memory = migrated;
          return migrated;
        }
      } catch {
        /* ignore malformed legacy data */
      }
    }

    const seed = createSeedStore();
    safeStorageSet(MOCK_STORE_KEY, JSON.stringify(seed));
    this.memory = seed;
    return seed;
  }

  save(store: MockStore): void {
    this.memory = store;
    if (typeof window === "undefined" || !window.localStorage) {
      return;
    }
    safeStorageSet(MOCK_STORE_KEY, JSON.stringify(store));
  }

  reset(): void {
    this.memory = null;
    if (typeof window !== "undefined") {
      try {
        window.localStorage?.removeItem(MOCK_STORE_KEY);
        window.localStorage?.removeItem(LEGACY_MOCK_STORE_KEY);
      } catch {
        /* ignore storage removal failure */
      }
    }
  }
}
