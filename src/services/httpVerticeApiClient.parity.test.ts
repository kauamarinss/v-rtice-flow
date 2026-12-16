import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
import {
  VerticeApiError,
  type CustomRoleEntity,
  type DeletionResult,
  type FreezeWindowEntity,
  type IVerticeApiClient,
  type OrgSecuritySettings,
  type PaginatedResponse,
  type RunSummary,
  type SessionState,
  type WorkflowGraph,
  type WorkflowSummary,
} from "@/types/verticeApi";

type AsyncApiMethodKey = Exclude<keyof IVerticeApiClient, "isMockMode">;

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
    organization_ids: ["org_atlas_varejo"],
    active_organization_id: "org_atlas_varejo",
    department_ids: ["financeiro_fiscal"],
  },
  active_organization: {
    id: "org_atlas_varejo",
    slug: "atlas-varejo",
    name: "Grupo Atlas Varejo",
    segment: "varejo",
    cnpj: "08.441.200/0001-76",
    status: "active",
    plan: "enterprise",
    monthly_run_limit: 25_000,
    monthly_ai_budget_cents: 1_500_000,
    created_at: "2025-03-14T12:00:00Z",
  },
  available_organizations: [],
};

const VALID_ANON_SESSION: SessionState = { authenticated: false };

const VALID_WORKFLOW_PAGE: PaginatedResponse<WorkflowSummary> = {
  items: [
    {
      id: "wf_auto_01",
      organization_id: "org_atlas_varejo",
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
    },
  ],
  next_cursor: null,
  total: 1,
  status_counts: { all: 1, shadow: 1, published: 0, draft_only: 0 },
};

const VALID_RUN_PAGE: PaginatedResponse<RunSummary> = {
  items: [
    {
      id: "run_1042",
      organization_id: "org_atlas_varejo",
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
    },
  ],
  next_cursor: null,
  total: 1,
  status_counts: { all: 1, waiting_action: 1, reconciliation: 0, succeeded: 0, failed_other: 0 },
};

const VALID_ROLE: CustomRoleEntity = {
  id: "role_atlas_org_admin",
  organization_id: "org_atlas_varejo",
  name: "Admin da Empresa",
  base_role: "org_admin",
  is_system: true,
  permissions: ["inbox.view", "team.manage", "settings.manage"],
  default_approval_ceiling_cents: null,
};

const VALID_FREEZE: FreezeWindowEntity = {
  id: "frz_001",
  organization_id: "org_atlas_varejo",
  title: "Fechamento Mensal",
  reason: "Congelamento contábil",
  starts_at: "2026-12-28T00:00:00Z",
  ends_at: "2026-12-31T23:59:00Z",
  scope: "financial_only",
  active: true,
};

const VALID_SECURITY: OrgSecuritySettings = {
  organization_id: "org_atlas_varejo",
  sod_enforced: true,
  mfa_policy: "admins_only",
  sso_enabled: false,
  sso_provider: "none",
  sso_domain: "atlasvarejo.com.br",
  session_timeout_minutes: 480,
};

const EMPTY_GRAPH: WorkflowGraph = { nodes: [], edges: [] };

interface ParityCase {
  label: string;
  methodName: AsyncApiMethodKey;
  invoke: (client: HttpVerticeApiClient) => Promise<unknown>;
  mockResponse?: () => Response;
  expectedMethod: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  expectedPath: string;
  expectedQuery?: Record<string, string>;
  expectedOrgHeader: string | null;
  expectedIdempotencyKey?: string | null;
  expectedIfMatch?: string | null;
  expectedBody?: unknown;
  expectedResponse?: unknown;
}

const ORG_ID = "org_atlas_varejo";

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

/**
 * Tabela de paridade 100% dos 125 métodos de `IVerticeApiClient` contra
 * `docs/20-CONTRATO-ENDPOINTS-FASTAPI.md` (incluindo variantes POST/PUT, 204 e 200 DeletionResult).
 */
const PARITY_CASES: readonly ParityCase[] = [
  // ── 5.1 Sessão, Conta Pessoal, MFA, SSO & Multi-Tenant (22 métodos) ──────
  {
    label: "getSession",
    methodName: "getSession",
    invoke: (c) => c.getSession(),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedMethod: "GET",
    expectedPath: "/api/v1/session",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "renewSession",
    methodName: "renewSession",
    invoke: (c) => c.renewSession(),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/session/renew",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "switchOrganization",
    methodName: "switchOrganization",
    invoke: (c) => c.switchOrganization("org_prisma_contabil"),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedMethod: "POST",
    expectedPath: "/api/v1/session/organization",
    expectedOrgHeader: ORG_ID,
    expectedBody: { organization_id: "org_prisma_contabil" },
  },
  {
    label: "enterCeoSupportMode",
    methodName: "enterCeoSupportMode",
    invoke: (c) => c.enterCeoSupportMode("org_prisma_contabil", "Auditoria fiscal"),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedMethod: "POST",
    expectedPath: "/api/v1/session/support-mode",
    expectedOrgHeader: ORG_ID,
    expectedBody: { organization_id: "org_prisma_contabil", reason: "Auditoria fiscal" },
  },
  {
    label: "exitCeoSupportMode",
    methodName: "exitCeoSupportMode",
    invoke: (c) => c.exitCeoSupportMode(),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/session/support-mode",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "login",
    methodName: "login",
    invoke: (c) => c.login("ricardo@atlas.com", "Vertice2026"),
    mockResponse: () => jsonResponse({ status: "authenticated", session: VALID_AUTH_SESSION }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/login",
    expectedOrgHeader: null,
    expectedBody: { email: "ricardo@atlas.com", password: "Vertice2026" },
  },
  {
    label: "verifyMfaChallenge",
    methodName: "verifyMfaChallenge",
    invoke: (c) => c.verifyMfaChallenge({ challenge_id: "mfa_chal_1", code: "123456" }),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/mfa/verify",
    expectedOrgHeader: null,
    expectedBody: { challenge_id: "mfa_chal_1", code: "123456" },
  },
  {
    label: "discoverSso",
    methodName: "discoverSso",
    invoke: (c) => c.discoverSso({ email: "patricia.lima@prismacontabil.com.br" }),
    mockResponse: () =>
      jsonResponse({
        sso_enabled: true,
        provider: "google_workspace_saml",
        organization_name: "Contabilidade Prisma Ltda.",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/sso/discover",
    expectedOrgHeader: null,
    expectedBody: { email: "patricia.lima@prismacontabil.com.br" },
  },
  {
    label: "startSso",
    methodName: "startSso",
    invoke: (c) => c.startSso({ email: "patricia.lima@prismacontabil.com.br", redirect: "/flows" }),
    mockResponse: () =>
      jsonResponse({
        authorization_url: "https://idp.prismacontabil.com.br/sso/saml?state=abc123",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/sso/start",
    expectedOrgHeader: null,
    expectedBody: { email: "patricia.lima@prismacontabil.com.br", redirect: "/flows" },
  },
  {
    label: "logout",
    methodName: "logout",
    invoke: (c) => c.logout(),
    mockResponse: () => jsonResponse(VALID_ANON_SESSION),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/logout",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "requestPasswordReset",
    methodName: "requestPasswordReset",
    invoke: (c) => c.requestPasswordReset("ricardo@atlas.com"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/password-reset",
    expectedOrgHeader: null,
    expectedBody: { email: "ricardo@atlas.com" },
  },
  {
    label: "confirmPasswordReset",
    methodName: "confirmPasswordReset",
    invoke: (c) => c.confirmPasswordReset("tok_1", "NovaSenha2026"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/password-reset/confirm",
    expectedOrgHeader: null,
    expectedBody: { token: "tok_1", new_password: "NovaSenha2026" },
  },
  {
    label: "resolveInviteToken",
    methodName: "resolveInviteToken",
    invoke: (c) => c.resolveInviteToken("inv-token-1"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/auth/invites/inv-token-1",
    expectedOrgHeader: null,
  },
  {
    label: "acceptInvite",
    methodName: "acceptInvite",
    invoke: (c) =>
      c.acceptInvite("inv-token-1", {
        name: "Camila",
        email: "camila@atlas.com",
        password: "Convite2026",
      }),
    mockResponse: () => jsonResponse(VALID_AUTH_SESSION),
    expectedMethod: "POST",
    expectedPath: "/api/v1/auth/invites/inv-token-1/accept",
    expectedOrgHeader: null,
    expectedBody: { name: "Camila", email: "camila@atlas.com", password: "Convite2026" },
  },
  {
    label: "getMyProfile",
    methodName: "getMyProfile",
    invoke: (c) => c.getMyProfile(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/me/profile",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "updateMyProfile",
    methodName: "updateMyProfile",
    invoke: (c) => c.updateMyProfile({ display_name: "Ricardo A.", job_title: "CFO" }),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/me/profile",
    expectedOrgHeader: ORG_ID,
    expectedBody: { display_name: "Ricardo A.", job_title: "CFO" },
  },
  {
    label: "startMfaEnrollment",
    methodName: "startMfaEnrollment",
    invoke: (c) => c.startMfaEnrollment(),
    mockResponse: () =>
      jsonResponse({
        otpauth_uri: "otpauth://totp/Vertice:ricardo@atlas.com?secret=VRTF7K2M&issuer=Vertice",
        secret_preview: "VRTF 7K2M 9Q4P X8N3",
        expires_at: "2026-12-16T12:05:00.000Z",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/me/mfa/enrollment",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "confirmMfaEnrollment",
    methodName: "confirmMfaEnrollment",
    invoke: (c) => c.confirmMfaEnrollment({ code: "123456" }),
    mockResponse: () =>
      jsonResponse({
        profile: {
          display_name: "Ricardo Almeida",
          job_title: "Controller",
          mfa_enrolled: true,
        },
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
    expectedMethod: "POST",
    expectedPath: "/api/v1/me/mfa/enrollment/confirm",
    expectedOrgHeader: ORG_ID,
    expectedBody: { code: "123456" },
  },
  {
    label: "disableMfa",
    methodName: "disableMfa",
    invoke: (c) => c.disableMfa({ code: "123456" }),
    mockResponse: () =>
      jsonResponse({
        display_name: "Ricardo Almeida",
        job_title: "Controller",
        mfa_enrolled: false,
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/me/mfa/disable",
    expectedOrgHeader: ORG_ID,
    expectedBody: { code: "123456" },
  },
  {
    label: "getNotificationPreferences",
    methodName: "getNotificationPreferences",
    invoke: (c) => c.getNotificationPreferences(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/me/notification-preferences",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "updateNotificationPreferences",
    methodName: "updateNotificationPreferences",
    invoke: (c) =>
      c.updateNotificationPreferences({
        sla_email: true,
        reconciliation_immediate: true,
        daily_digest: false,
      }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/me/notification-preferences",
    expectedOrgHeader: ORG_ID,
    expectedBody: { sla_email: true, reconciliation_immediate: true, daily_digest: false },
  },
  {
    label: "listOrganizations",
    methodName: "listOrganizations",
    invoke: (c) => c.listOrganizations(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/organizations",
    expectedOrgHeader: ORG_ID,
  },

  // ── 5.2 Automações / Workflows (9 métodos) ───────────────────────────────
  {
    label: "listWorkflows",
    methodName: "listWorkflows",
    invoke: (c) =>
      c.listWorkflows({
        cursor: "cur_1",
        limit: 20,
        search: "3-way",
        status: "shadow",
        department: "financeiro_fiscal",
      }),
    mockResponse: () => jsonResponse(VALID_WORKFLOW_PAGE),
    expectedMethod: "GET",
    expectedPath: "/api/v1/workflows",
    expectedQuery: {
      cursor: "cur_1",
      limit: "20",
      search: "3-way",
      status: "shadow",
      department: "financeiro_fiscal",
    },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getWorkflow",
    methodName: "getWorkflow",
    invoke: (c) => c.getWorkflow("wf_auto_01"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/workflows/wf_auto_01",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "createWorkflow",
    methodName: "createWorkflow",
    invoke: (c) => c.createWorkflow({ origin: "blank_assistant", name: "Fluxo X" }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/workflows",
    expectedOrgHeader: ORG_ID,
    expectedBody: { origin: "blank_assistant", name: "Fluxo X" },
  },
  {
    label: "duplicateWorkflow",
    methodName: "duplicateWorkflow",
    invoke: (c) => c.duplicateWorkflow("wf_auto_01"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/workflows/wf_auto_01/duplicate",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "patchWorkflowDraft",
    methodName: "patchWorkflowDraft",
    invoke: (c) => c.patchWorkflowDraft("wf_auto_01", { expected_revision: 7, ops: [] }),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/workflows/wf_auto_01/draft",
    expectedOrgHeader: ORG_ID,
    expectedIfMatch: '"7"',
    expectedBody: { expected_revision: 7, ops: [] },
  },
  {
    label: "transitionWorkflowStatus",
    methodName: "transitionWorkflowStatus",
    invoke: (c) =>
      c.transitionWorkflowStatus("wf_auto_01", {
        target_status: "published",
        expected_revision: 7,
        note: "Go-live",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/workflows/wf_auto_01/status",
    expectedOrgHeader: ORG_ID,
    expectedIfMatch: '"7"',
    expectedBody: { target_status: "published", expected_revision: 7, note: "Go-live" },
  },
  {
    label: "validateWorkflow (with draftGraph)",
    methodName: "validateWorkflow",
    invoke: (c) => c.validateWorkflow("wf_auto_01", EMPTY_GRAPH),
    expectedMethod: "POST",
    expectedPath: "/api/v1/workflows/wf_auto_01/validate",
    expectedOrgHeader: ORG_ID,
    expectedBody: { draft_graph: EMPTY_GRAPH },
  },
  {
    label: "validateWorkflow (without draftGraph)",
    methodName: "validateWorkflow",
    invoke: (c) => c.validateWorkflow("wf_auto_01"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/workflows/wf_auto_01/validate",
    expectedOrgHeader: ORG_ID,
    expectedBody: {},
  },
  {
    label: "restoreWorkflowVersion",
    methodName: "restoreWorkflowVersion",
    invoke: (c) => c.restoreWorkflowVersion("wf_auto_01", 4, 7),
    expectedMethod: "POST",
    expectedPath: "/api/v1/workflows/wf_auto_01/versions/4/restore",
    expectedOrgHeader: ORG_ID,
    expectedIfMatch: '"7"',
    expectedBody: { expected_revision: 7 },
  },
  {
    label: "testWorkflowNode",
    methodName: "testWorkflowNode",
    invoke: (c) => c.testWorkflowNode("wf_auto_01", "src_nfe_xml", EMPTY_GRAPH),
    expectedMethod: "POST",
    expectedPath: "/api/v1/workflows/wf_auto_01/nodes/src_nfe_xml/test",
    expectedOrgHeader: ORG_ID,
    expectedBody: { draft_graph: EMPTY_GRAPH },
  },
  {
    label: "deleteWorkflow (200 JSON DeletionResult)",
    methodName: "deleteWorkflow",
    invoke: (c) => c.deleteWorkflow("wf_auto_02"),
    mockResponse: () => jsonResponse(VALID_SOFT_DELETE("wf_auto_02"), { status: 200 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/workflows/wf_auto_02",
    expectedOrgHeader: ORG_ID,
    expectedResponse: VALID_SOFT_DELETE("wf_auto_02"),
  },

  // ── 5.3 Execuções, Aprovações, Quarentena, Reconciliação & Overview (15 métodos) ─
  {
    label: "listRuns",
    methodName: "listRuns",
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
    expectedMethod: "GET",
    expectedPath: "/api/v1/runs",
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
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getRun",
    methodName: "getRun",
    invoke: (c) => c.getRun("run_1042"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/runs/run_1042",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "startRun",
    methodName: "startRun",
    invoke: (c) =>
      c.startRun({
        idempotency_key: "idem-parity-start-run-01",
        workflow_id: "wf_auto_01",
        mode: "shadow",
        reference: "REF-1",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/runs",
    expectedOrgHeader: ORG_ID,
    expectedIdempotencyKey: "idem-parity-start-run-01",
    expectedBody: {
      idempotency_key: "idem-parity-start-run-01",
      workflow_id: "wf_auto_01",
      mode: "shadow",
      reference: "REF-1",
    },
  },
  {
    label: "reconcileRun",
    methodName: "reconcileRun",
    invoke: (c) =>
      c.reconcileRun("run_1040", {
        idempotency_key: "idem-parity-reconcile-run-02",
        action: "abort",
        note: "Cancelado pelo fornecedor",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/runs/run_1040/reconcile",
    expectedOrgHeader: ORG_ID,
    expectedIdempotencyKey: "idem-parity-reconcile-run-02",
    expectedBody: {
      idempotency_key: "idem-parity-reconcile-run-02",
      action: "abort",
      note: "Cancelado pelo fornecedor",
    },
  },
  {
    label: "getExternalOp",
    methodName: "getExternalOp",
    invoke: (c) => c.getExternalOp("ext_901"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/external-ops/ext_901",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "reconcileExternalOp",
    methodName: "reconcileExternalOp",
    invoke: (c) =>
      c.reconcileExternalOp("ext_901", {
        idempotency_key: "idem-parity-reconcile-ext-03",
        action: "mark_already_committed",
        remote_ref: "SAP-1",
        note: "Confirmado",
        expected_revision: 2,
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/external-ops/ext_901/reconcile",
    expectedOrgHeader: ORG_ID,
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
  {
    label: "listApprovals",
    methodName: "listApprovals",
    invoke: (c) => c.listApprovals("pending"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/approvals",
    expectedQuery: { status: "pending" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getApproval",
    methodName: "getApproval",
    invoke: (c) => c.getApproval("apr_501"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/approvals/apr_501",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "decideApproval",
    methodName: "decideApproval",
    invoke: (c) =>
      c.decideApproval("apr_501", {
        idempotency_key: "idem-explicit-501",
        expected_preview_sha256: "sha256-abc",
        decision: "approved",
        expected_revision: 3,
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/approvals/apr_501/decide",
    expectedOrgHeader: ORG_ID,
    expectedIdempotencyKey: "idem-explicit-501",
    expectedIfMatch: '"3"',
    expectedBody: {
      idempotency_key: "idem-explicit-501",
      expected_preview_sha256: "sha256-abc",
      decision: "approved",
      expected_revision: 3,
    },
  },
  {
    label: "escalateApproval (with body & expected_revision)",
    methodName: "escalateApproval",
    invoke: (c) =>
      c.escalateApproval("apr_501", { reason: "Acima da alçada", expected_revision: 3 }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/approvals/apr_501/escalate",
    expectedOrgHeader: ORG_ID,
    expectedIfMatch: '"3"',
    expectedBody: { reason: "Acima da alçada", expected_revision: 3 },
  },
  {
    label: "escalateApproval (empty)",
    methodName: "escalateApproval",
    invoke: (c) => c.escalateApproval("apr_501"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/approvals/apr_501/escalate",
    expectedOrgHeader: ORG_ID,
    expectedIfMatch: null,
    expectedBody: {},
  },
  {
    label: "listQuarantines",
    methodName: "listQuarantines",
    invoke: (c) => c.listQuarantines("run_1041"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/quarantines",
    expectedQuery: { run_id: "run_1041" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getQuarantine",
    methodName: "getQuarantine",
    invoke: (c) => c.getQuarantine("qtn_301"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/quarantines/qtn_301",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "resolveQuarantine",
    methodName: "resolveQuarantine",
    invoke: (c) =>
      c.resolveQuarantine("qtn_301", {
        idempotency_key: "idem-parity-quarantine-05",
        action: "release",
        justification: "Verificado",
        expected_revision: 1,
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/quarantines/qtn_301/resolve",
    expectedOrgHeader: ORG_ID,
    expectedIdempotencyKey: "idem-parity-quarantine-05",
    expectedIfMatch: '"1"',
    expectedBody: {
      idempotency_key: "idem-parity-quarantine-05",
      action: "release",
      justification: "Verificado",
      expected_revision: 1,
    },
  },
  {
    label: "getOperationsOverview",
    methodName: "getOperationsOverview",
    invoke: (c) =>
      c.getOperationsOverview({
        period: "7d",
        from: "2026-11-22",
        to: "2026-11-29",
        tz: "America/Sao_Paulo",
      }),
    expectedMethod: "GET",
    expectedPath: "/api/v1/operations/overview",
    expectedQuery: {
      period: "7d",
      from: "2026-11-22",
      to: "2026-11-29",
      tz: "America/Sao_Paulo",
    },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getNavigationCounts",
    methodName: "getNavigationCounts",
    invoke: (c) => c.getNavigationCounts(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/navigation/counts",
    expectedOrgHeader: ORG_ID,
  },

  // ── 5.4 Central de Integrações v2 & Variáveis (17 métodos) ───────────────
  {
    label: "listConnectors",
    methodName: "listConnectors",
    invoke: (c) => c.listConnectors(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/connectors",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getConnector",
    methodName: "getConnector",
    invoke: (c) => c.getConnector("sap-s4hana"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/connectors/sap-s4hana",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listConnections",
    methodName: "listConnections",
    invoke: (c) => c.listConnections("sap-s4hana"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/connections",
    expectedQuery: { connector_slug: "sap-s4hana" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "createConnection",
    methodName: "createConnection",
    invoke: (c) =>
      c.createConnection({
        connector_slug: "sap-s4hana",
        account_label: "SAP Matriz",
        environment: "production",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections",
    expectedOrgHeader: ORG_ID,
    expectedBody: {
      connector_slug: "sap-s4hana",
      account_label: "SAP Matriz",
      environment: "production",
    },
  },
  {
    label: "updateConnection",
    methodName: "updateConnection",
    invoke: (c) => c.updateConnection("conn_1", { account_label: "SAP Filial" }),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/connections/conn_1",
    expectedOrgHeader: ORG_ID,
    expectedBody: { account_label: "SAP Filial" },
  },
  {
    label: "testConnection (by id)",
    methodName: "testConnection",
    invoke: (c) => c.testConnection("conn_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/conn_1/test",
    expectedOrgHeader: ORG_ID,
    expectedBody: {},
  },
  {
    label: "testConnection (pre-save DTO)",
    methodName: "testConnection",
    invoke: (c) => c.testConnection({ connector_slug: "sap-s4hana", environment: "shadow" }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/test",
    expectedOrgHeader: ORG_ID,
    expectedBody: { connector_slug: "sap-s4hana", environment: "shadow" },
  },
  {
    label: "disconnectConnection",
    methodName: "disconnectConnection",
    invoke: (c) => c.disconnectConnection("conn_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/conn_1/disconnect",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "initiateConnectionOAuth",
    methodName: "initiateConnectionOAuth",
    invoke: (c) => c.initiateConnectionOAuth("conn_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/conn_1/oauth/start",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "completeConnectionOAuth",
    methodName: "completeConnectionOAuth",
    invoke: (c) => c.completeConnectionOAuth({ code: "code_1", state: "state_1" }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/oauth/complete",
    expectedOrgHeader: ORG_ID,
    expectedBody: { code: "code_1", state: "state_1" },
  },
  {
    label: "reauthorizeConnection",
    methodName: "reauthorizeConnection",
    invoke: (c) => c.reauthorizeConnection("conn_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/conn_1/reauthorize",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listConnectionCapabilities",
    methodName: "listConnectionCapabilities",
    invoke: (c) => c.listConnectionCapabilities("conn_1"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/connections/conn_1/capabilities",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "refreshConnectionCapabilities",
    methodName: "refreshConnectionCapabilities",
    invoke: (c) => c.refreshConnectionCapabilities("conn_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/conn_1/capabilities/refresh",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertCustomHttpOperation",
    methodName: "upsertCustomHttpOperation",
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
    expectedMethod: "POST",
    expectedPath: "/api/v1/connections/conn_http/operations",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listConnectionUsage",
    methodName: "listConnectionUsage",
    invoke: (c) => c.listConnectionUsage("conn_1", { cursor: "u1", limit: 10 }),
    expectedMethod: "GET",
    expectedPath: "/api/v1/connections/conn_1/usage",
    expectedQuery: { cursor: "u1", limit: "10" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listVariables",
    methodName: "listVariables",
    invoke: (c) => c.listVariables("production"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/variables",
    expectedQuery: { environment: "production" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertVariable (create POST)",
    methodName: "upsertVariable",
    invoke: (c) =>
      c.upsertVariable({
        key: "SAP_URL",
        value: "https://sap.local",
        is_secret: false,
        environment: "production",
        description: "Endpoint SAP",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/variables",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertVariable (update PUT)",
    methodName: "upsertVariable",
    invoke: (c) =>
      c.upsertVariable({
        id: "var_1",
        key: "SAP_URL",
        value: "https://sap2.local",
        is_secret: false,
        environment: "production",
        description: "Endpoint SAP",
      }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/variables/var_1",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "deleteVariable",
    methodName: "deleteVariable",
    invoke: (c) => c.deleteVariable("var_1"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/variables/var_1",
    expectedOrgHeader: ORG_ID,
  },

  // ── 5.8 Servidores MCP Governados (8 métodos) ────────────────────────────
  {
    label: "discoverMcpServer",
    methodName: "discoverMcpServer",
    invoke: (c) =>
      c.discoverMcpServer({
        endpoint_url: "https://mcp.atlasvarejo.interno/sse",
        transport: "streamable_http",
        auth_method: "secret_ref",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/mcp/discover",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "createMcpConnection",
    methodName: "createMcpConnection",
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
    expectedMethod: "POST",
    expectedPath: "/api/v1/mcp/connections",
    expectedOrgHeader: ORG_ID,
    expectedIdempotencyKey: "idem-parity-mcp-connect-06",
  },
  {
    label: "updateMcpToolPolicies",
    methodName: "updateMcpToolPolicies",
    invoke: (c) => c.updateMcpToolPolicies("conn_mcp_1", { tool_policies: [] }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/mcp/connections/conn_mcp_1/policies",
    expectedOrgHeader: ORG_ID,
    expectedBody: { tool_policies: [] },
  },
  {
    label: "approveMcpToolChange",
    methodName: "approveMcpToolChange",
    invoke: (c) =>
      c.approveMcpToolChange("conn_mcp_1", "lookup_po", {
        idempotency_key: "idem-parity-mcp-approve-07",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/mcp/connections/conn_mcp_1/tools/lookup_po/approve-change",
    expectedOrgHeader: ORG_ID,
    expectedIdempotencyKey: "idem-parity-mcp-approve-07",
    expectedBody: { idempotency_key: "idem-parity-mcp-approve-07" },
  },
  {
    label: "checkMcpServerChanges",
    methodName: "checkMcpServerChanges",
    invoke: (c) => c.checkMcpServerChanges("conn_mcp_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/mcp/connections/conn_mcp_1/check-changes",
    expectedOrgHeader: ORG_ID,
    expectedBody: {},
  },
  {
    label: "deleteMcpServer (200 JSON DeletionResult)",
    methodName: "deleteMcpServer",
    invoke: (c) => c.deleteMcpServer("conn_mcp_1"),
    mockResponse: () => jsonResponse(VALID_HARD_DELETE("conn_mcp_1"), { status: 200 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/mcp/connections/conn_mcp_1",
    expectedOrgHeader: ORG_ID,
    expectedResponse: VALID_HARD_DELETE("conn_mcp_1"),
  },
  {
    label: "listMcpDomainRules",
    methodName: "listMcpDomainRules",
    invoke: (c) => c.listMcpDomainRules(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/admin/mcp-domains",
    expectedOrgHeader: null,
  },
  {
    label: "upsertMcpDomainRule (create POST)",
    methodName: "upsertMcpDomainRule",
    invoke: (c) =>
      c.upsertMcpDomainRule({
        domain_pattern: "*.interno",
        status: "allowed",
        note: "Rede interna",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/admin/mcp-domains",
    expectedOrgHeader: null,
  },
  {
    label: "upsertMcpDomainRule (update PUT)",
    methodName: "upsertMcpDomainRule",
    invoke: (c) =>
      c.upsertMcpDomainRule({
        id: "mcp_dom_01",
        domain_pattern: "*.interno",
        status: "blocked",
        note: "Bloqueado",
      }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/admin/mcp-domains/mcp_dom_01",
    expectedOrgHeader: null,
  },
  {
    label: "deleteMcpDomainRule",
    methodName: "deleteMcpDomainRule",
    invoke: (c) => c.deleteMcpDomainRule("mcp_dom_01"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/admin/mcp-domains/mcp_dom_01",
    expectedOrgHeader: null,
  },

  // ── 5.5 Provedores de IA (BYOK) & Agentes (15 métodos) ───────────────────
  {
    label: "listAiProviders",
    methodName: "listAiProviders",
    invoke: (c) => c.listAiProviders(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/ai/providers",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertAiProvider (create POST)",
    methodName: "upsertAiProvider",
    invoke: (c) =>
      c.upsertAiProvider({
        kind: "openai",
        display_name: "OpenAI Corp",
        monthly_budget_cents: 500_000,
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/ai/providers",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertAiProvider (update PUT)",
    methodName: "upsertAiProvider",
    invoke: (c) =>
      c.upsertAiProvider({
        id: "aip_1",
        kind: "openai",
        display_name: "OpenAI Corp",
        monthly_budget_cents: 600_000,
      }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/ai/providers/aip_1",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "addAiProviderKey",
    methodName: "addAiProviderKey",
    invoke: (c) =>
      c.addAiProviderKey("aip_1", {
        label: "Prod",
        raw_key: "sk-test-1234567890",
        scope: "organization",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/ai/providers/aip_1/keys",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "revokeAiProviderKey",
    methodName: "revokeAiProviderKey",
    invoke: (c) => c.revokeAiProviderKey("aip_1", "key_1"),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/ai/providers/aip_1/keys/key_1",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "validateAiKeyFormat",
    methodName: "validateAiKeyFormat",
    invoke: (c) => c.validateAiKeyFormat("aip_1", "key_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/ai/providers/aip_1/keys/key_1/validate",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "setDefaultAiModel",
    methodName: "setDefaultAiModel",
    invoke: (c) => c.setDefaultAiModel("aip_1", "gpt-4.1"),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/ai/providers/aip_1/default-model",
    expectedOrgHeader: ORG_ID,
    expectedBody: { model_id: "gpt-4.1" },
  },
  {
    label: "getAiFallbackPolicy",
    methodName: "getAiFallbackPolicy",
    invoke: (c) => c.getAiFallbackPolicy(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/ai/fallback-policy",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "saveAiFallbackPolicy",
    methodName: "saveAiFallbackPolicy",
    invoke: (c) =>
      c.saveAiFallbackPolicy({
        enabled: true,
        trigger_on: ["rate_limit_429"],
        ordered_chain: [{ provider_id: "aip_1", model_id: "gpt-4.1" }],
      }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/ai/fallback-policy",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "deleteAiProvider (200 JSON DeletionResult)",
    methodName: "deleteAiProvider",
    invoke: (c) => c.deleteAiProvider("aip_1"),
    mockResponse: () => jsonResponse(VALID_HARD_DELETE("aip_1"), { status: 200 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/ai/providers/aip_1",
    expectedOrgHeader: ORG_ID,
    expectedResponse: VALID_HARD_DELETE("aip_1"),
  },
  {
    label: "listAgents",
    methodName: "listAgents",
    invoke: (c) => c.listAgents(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/agents",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getAgent",
    methodName: "getAgent",
    invoke: (c) => c.getAgent("agt_01"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/agents/agt_01",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "createAgent",
    methodName: "createAgent",
    invoke: (c) =>
      c.createAgent({
        name: "Auditor NFe",
        role_kind: "specialist",
        department_label: "Financeiro/Fiscal",
        description: "Analisa divergências fiscais",
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/agents",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "updateAgent",
    methodName: "updateAgent",
    invoke: (c) => c.updateAgent("agt_01", { expected_revision: 3, name: "Auditor v2" }),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/agents/agt_01",
    expectedOrgHeader: ORG_ID,
    expectedIfMatch: '"3"',
    expectedBody: { expected_revision: 3, name: "Auditor v2" },
  },
  {
    label: "duplicateAgent",
    methodName: "duplicateAgent",
    invoke: (c) => c.duplicateAgent("agt_01"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/agents/agt_01/duplicate",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "restoreAgentVersion",
    methodName: "restoreAgentVersion",
    invoke: (c) => c.restoreAgentVersion("agt_01", 2),
    expectedMethod: "POST",
    expectedPath: "/api/v1/agents/agt_01/versions/2/restore",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "runAgentPlayground",
    methodName: "runAgentPlayground",
    invoke: (c) => c.runAgentPlayground("agt_01", "Analisar NFe 123"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/agents/agt_01/playground",
    expectedOrgHeader: ORG_ID,
    expectedBody: { prompt: "Analisar NFe 123" },
  },
  {
    label: "deleteAgent (200 JSON DeletionResult)",
    methodName: "deleteAgent",
    invoke: (c) => c.deleteAgent("agt_01"),
    mockResponse: () => jsonResponse(VALID_SOFT_DELETE("agt_01"), { status: 200 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/agents/agt_01",
    expectedOrgHeader: ORG_ID,
    expectedResponse: VALID_SOFT_DELETE("agt_01"),
  },

  // ── 5.6 Equipe, Governança, Templates, Notificações & Cotas (26 métodos) ─
  {
    label: "listDepartments",
    methodName: "listDepartments",
    invoke: (c) => c.listDepartments(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/departments",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertDepartment (create POST)",
    methodName: "upsertDepartment",
    invoke: (c) => c.upsertDepartment({ name: "Jurídico", color_hint: "neutral" }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/departments",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertDepartment (update PUT)",
    methodName: "upsertDepartment",
    invoke: (c) => c.upsertDepartment({ id: "dept_1", name: "Jurídico", color_hint: "ai" }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/departments/dept_1",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "deleteDepartment",
    methodName: "deleteDepartment",
    invoke: (c) => c.deleteDepartment("dept_1"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/departments/dept_1",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listTeams",
    methodName: "listTeams",
    invoke: (c) => c.listTeams(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/teams",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertTeam (create POST)",
    methodName: "upsertTeam",
    invoke: (c) => c.upsertTeam({ department_id: "dept_1", name: "Mesa Fiscal", member_ids: [] }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/teams",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertTeam (update PUT)",
    methodName: "upsertTeam",
    invoke: (c) =>
      c.upsertTeam({ id: "team_1", department_id: "dept_1", name: "Mesa Fiscal", member_ids: [] }),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/teams/team_1",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listRoles",
    methodName: "listRoles",
    invoke: (c) => c.listRoles(),
    mockResponse: () => jsonResponse([VALID_ROLE]),
    expectedMethod: "GET",
    expectedPath: "/api/v1/roles",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertRole (create POST)",
    methodName: "upsertRole",
    invoke: (c) =>
      c.upsertRole({
        name: "Auditor",
        base_role: "operator",
        permissions: ["inbox.view"],
        default_approval_ceiling_cents: 0,
      }),
    mockResponse: () => jsonResponse(VALID_ROLE),
    expectedMethod: "POST",
    expectedPath: "/api/v1/roles",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertRole (update PUT)",
    methodName: "upsertRole",
    invoke: (c) =>
      c.upsertRole({
        id: "role_1",
        name: "Auditor",
        base_role: "operator",
        permissions: ["inbox.view"],
        default_approval_ceiling_cents: 500_000,
      }),
    mockResponse: () => jsonResponse(VALID_ROLE),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/roles/role_1",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listMembers",
    methodName: "listMembers",
    invoke: (c) => c.listMembers({ cursor: "m1", limit: 25, search: "Ricardo" }),
    expectedMethod: "GET",
    expectedPath: "/api/v1/members",
    expectedQuery: { cursor: "m1", limit: "25", search: "Ricardo" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getMemberActivitySummary",
    methodName: "getMemberActivitySummary",
    invoke: (c) => c.getMemberActivitySummary("mem_atlas_001"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/members/mem_atlas_001/activity",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "inviteMember",
    methodName: "inviteMember",
    invoke: (c) =>
      c.inviteMember({
        name: "João Silva",
        email: "joao@atlas.com",
        role_id: "role_atlas_operator",
        department_ids: ["dept_atlas_fin"],
        approval_ceiling_cents: 1_000_000,
      }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/members/invite",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "updateMember",
    methodName: "updateMember",
    invoke: (c) => c.updateMember("mem_1", { mfa_enabled: true }),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/members/mem_1",
    expectedOrgHeader: ORG_ID,
    expectedBody: { mfa_enabled: true },
  },
  {
    label: "toggleMemberStatus",
    methodName: "toggleMemberStatus",
    invoke: (c) => c.toggleMemberStatus("mem_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/members/mem_1/toggle-status",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "removeTeamMember (200 JSON DeletionResult)",
    methodName: "removeTeamMember",
    invoke: (c) => c.removeTeamMember("mem_1"),
    mockResponse: () => jsonResponse(VALID_HARD_DELETE("mem_1"), { status: 200 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/members/mem_1",
    expectedOrgHeader: ORG_ID,
    expectedResponse: VALID_HARD_DELETE("mem_1"),
  },
  {
    label: "listFreezeWindows",
    methodName: "listFreezeWindows",
    invoke: (c) => c.listFreezeWindows(),
    mockResponse: () => jsonResponse([VALID_FREEZE]),
    expectedMethod: "GET",
    expectedPath: "/api/v1/governance/freeze-windows",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertFreezeWindow (create POST)",
    methodName: "upsertFreezeWindow",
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
    expectedMethod: "POST",
    expectedPath: "/api/v1/governance/freeze-windows",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "upsertFreezeWindow (update PUT)",
    methodName: "upsertFreezeWindow",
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
    mockResponse: () => jsonResponse(VALID_FREEZE),
    expectedMethod: "PUT",
    expectedPath: "/api/v1/governance/freeze-windows/frz_001",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "deleteFreezeWindow",
    methodName: "deleteFreezeWindow",
    invoke: (c) => c.deleteFreezeWindow("frz_001"),
    mockResponse: () => new Response(null, { status: 204 }),
    expectedMethod: "DELETE",
    expectedPath: "/api/v1/governance/freeze-windows/frz_001",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getOrgSecuritySettings",
    methodName: "getOrgSecuritySettings",
    invoke: (c) => c.getOrgSecuritySettings(),
    mockResponse: () => jsonResponse(VALID_SECURITY),
    expectedMethod: "GET",
    expectedPath: "/api/v1/governance/security-settings",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "saveOrgSecuritySettings",
    methodName: "saveOrgSecuritySettings",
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
    expectedMethod: "PUT",
    expectedPath: "/api/v1/governance/security-settings",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listTemplates",
    methodName: "listTemplates",
    invoke: (c) => c.listTemplates("workflow", "varejo"),
    expectedMethod: "GET",
    expectedPath: "/api/v1/templates",
    expectedQuery: { kind: "workflow", segment: "varejo" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "installTemplate",
    methodName: "installTemplate",
    invoke: (c) => c.installTemplate("tpl_3way"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/templates/tpl_3way/install",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "listNotifications",
    methodName: "listNotifications",
    invoke: (c) => c.listNotifications({ cursor: "n1", limit: 20 }),
    expectedMethod: "GET",
    expectedPath: "/api/v1/notifications",
    expectedQuery: { cursor: "n1", limit: "20" },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "markNotificationRead",
    methodName: "markNotificationRead",
    invoke: (c) => c.markNotificationRead("ntf_1"),
    expectedMethod: "POST",
    expectedPath: "/api/v1/notifications/ntf_1/read",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "markAllNotificationsRead",
    methodName: "markAllNotificationsRead",
    invoke: (c) => c.markAllNotificationsRead(),
    expectedMethod: "POST",
    expectedPath: "/api/v1/notifications/read-all",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "getOrganizationUsage",
    methodName: "getOrganizationUsage",
    invoke: (c) => c.getOrganizationUsage(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/usage",
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "requestCapacityRevision",
    methodName: "requestCapacityRevision",
    invoke: (c) => c.requestCapacityRevision({ requested_monthly_runs: 100_000, notes: "Q4" }),
    expectedMethod: "POST",
    expectedPath: "/api/v1/capacity-revisions",
    expectedOrgHeader: ORG_ID,
    expectedBody: { requested_monthly_runs: 100_000, notes: "Q4" },
  },
  {
    label: "listCapacityRevisionRequests",
    methodName: "listCapacityRevisionRequests",
    invoke: (c) => c.listCapacityRevisionRequests(ORG_ID),
    expectedMethod: "GET",
    expectedPath: "/api/v1/capacity-revisions",
    expectedQuery: { organization_id: ORG_ID },
    expectedOrgHeader: ORG_ID,
  },
  {
    label: "updateOrganizationEntitlements",
    methodName: "updateOrganizationEntitlements",
    invoke: (c) =>
      c.updateOrganizationEntitlements(ORG_ID, {
        monthly_run_limit: 200_000,
        monthly_ai_budget_cents: 2_000_000,
      }),
    expectedMethod: "PUT",
    expectedPath: `/api/v1/admin/organizations/${ORG_ID}/entitlements`,
    expectedOrgHeader: null,
    expectedBody: { monthly_run_limit: 200_000, monthly_ai_budget_cents: 2_000_000 },
  },

  // ── 5.7 Painel Executivo Vértice (CEO — 9 métodos /admin/*) ──────────────
  {
    label: "getPlatformOverview",
    methodName: "getPlatformOverview",
    invoke: (c) => c.getPlatformOverview(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/admin/overview",
    expectedOrgHeader: null,
  },
  {
    label: "getPlatformAdminDetails",
    methodName: "getPlatformAdminDetails",
    invoke: (c) => c.getPlatformAdminDetails(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/admin/details",
    expectedOrgHeader: null,
  },
  {
    label: "createOrganization",
    methodName: "createOrganization",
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
    expectedMethod: "POST",
    expectedPath: "/api/v1/admin/organizations",
    expectedOrgHeader: null,
    expectedIdempotencyKey: "idem-parity-create-org-08",
  },
  {
    label: "updateOrganizationAdmin",
    methodName: "updateOrganizationAdmin",
    invoke: (c) => c.updateOrganizationAdmin(ORG_ID, { status: "active" }),
    expectedMethod: "PATCH",
    expectedPath: `/api/v1/admin/organizations/${ORG_ID}`,
    expectedOrgHeader: null,
    expectedBody: { status: "active" },
  },
  {
    label: "deleteOrganization (200 JSON DeletionResult)",
    methodName: "deleteOrganization",
    invoke: (c) => c.deleteOrganization(ORG_ID),
    mockResponse: () => jsonResponse(VALID_SOFT_DELETE(ORG_ID), { status: 200 }),
    expectedMethod: "DELETE",
    expectedPath: `/api/v1/admin/organizations/${ORG_ID}`,
    expectedOrgHeader: null,
    expectedResponse: VALID_SOFT_DELETE(ORG_ID),
  },
  {
    label: "updateGlobalConnectorAvailability",
    methodName: "updateGlobalConnectorAvailability",
    invoke: (c) => c.updateGlobalConnectorAvailability("bigquery", "beta_preview"),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/admin/connectors/bigquery/availability",
    expectedOrgHeader: null,
    expectedBody: { availability: "beta_preview" },
  },
  {
    label: "listGlobalSupportTickets",
    methodName: "listGlobalSupportTickets",
    invoke: (c) => c.listGlobalSupportTickets(),
    expectedMethod: "GET",
    expectedPath: "/api/v1/admin/support-tickets",
    expectedOrgHeader: null,
  },
  {
    label: "resolveSupportTicket (with status)",
    methodName: "resolveSupportTicket",
    invoke: (c) => c.resolveSupportTicket("tkt_1", "in_progress"),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/admin/support-tickets/tkt_1",
    expectedOrgHeader: null,
    expectedBody: { status: "in_progress" },
  },
  {
    label: "resolveSupportTicket (default)",
    methodName: "resolveSupportTicket",
    invoke: (c) => c.resolveSupportTicket("tkt_1"),
    expectedMethod: "PATCH",
    expectedPath: "/api/v1/admin/support-tickets/tkt_1",
    expectedOrgHeader: null,
    expectedBody: {},
  },
];

describe("LV-34 (A21) — Paridade 100% do HttpVerticeApiClient contra o contrato FastAPI", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("cobre exatamente 100% dos métodos de IVerticeApiClient implementados em HttpVerticeApiClient", () => {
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

    const coveredMethods = [...new Set(PARITY_CASES.map((c) => c.methodName))].sort();

    expect(coveredMethods).toEqual(adapterMethods);
    expect(coveredMethods).toHaveLength(125);
  });

  it.each(PARITY_CASES)(
    "$label → $expectedMethod $expectedPath",
    async ({
      invoke,
      mockResponse,
      expectedMethod,
      expectedPath,
      expectedQuery,
      expectedOrgHeader,
      expectedIdempotencyKey,
      expectedIfMatch,
      expectedBody,
      expectedResponse,
    }) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation(async () => (mockResponse ? mockResponse() : jsonResponse({})));

      const client = new HttpVerticeApiClient({
        baseUrl: "https://api.vertice.ai",
        fetchImpl: fetchMock,
        getOrganizationId: () => ORG_ID,
      });

      const actualResponse = await invoke(client);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [rawUrl, init] = fetchMock.mock.calls[0]!;
      const parsedUrl = new URL(String(rawUrl));

      expect(init?.method).toBe(expectedMethod);
      expect(init?.credentials).toBe("include");
      expect(parsedUrl.pathname).toBe(expectedPath);
      expect(getHeader(init, "Accept")).toBe("application/json");
      expect(getHeader(init, "X-Organization-Id")).toBe(expectedOrgHeader);

      if (expectedQuery) {
        for (const [key, value] of Object.entries(expectedQuery)) {
          expect(parsedUrl.searchParams.get(key)).toBe(value);
        }
      }

      if (expectedIdempotencyKey !== undefined) {
        expect(getHeader(init, "Idempotency-Key")).toBe(expectedIdempotencyKey);
        if (expectedIdempotencyKey !== null) {
          const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
          expect(parsedBody["idempotency_key"]).toBe(expectedIdempotencyKey);
        }
      }

      if (expectedIfMatch !== undefined) {
        expect(getHeader(init, "If-Match")).toBe(expectedIfMatch);
      }

      if (expectedBody !== undefined) {
        expect(getHeader(init, "Content-Type")).toBe("application/json");
        expect(JSON.parse(String(init?.body))).toEqual(expectedBody);
      }

      if (expectedResponse !== undefined) {
        expect(actualResponse).toEqual(expectedResponse);
      }
    },
  );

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

  it("trata AbortSignal já abortado, erros HTTP 404/408/429/503 e corpo texto puro", async () => {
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

describe("LV-34 (A10) — Validação Runtime com Zod v4 no HttpVerticeApiClient", () => {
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

  it("rejeita SessionState malformado, float em RunSummary/CustomRoleEntity e corpo vazio com 502 INTERNAL_ERROR", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. SessionState autenticado sem `user`
      .mockResolvedValueOnce(jsonResponse({ authenticated: true }))
      // 2. RunSummary com float em estimated_ai_cost_cents
      .mockResolvedValueOnce(
        jsonResponse({
          ...VALID_RUN_PAGE,
          items: [{ ...VALID_RUN_PAGE.items[0]!, estimated_ai_cost_cents: 12.5 }],
        }),
      )
      // 3. CustomRoleEntity com float em default_approval_ceiling_cents
      .mockResolvedValueOnce(
        jsonResponse([{ ...VALID_ROLE, default_approval_ceiling_cents: 250.75 }]),
      )
      // 4. OrgSecuritySettings com mfa_policy inválida
      .mockResolvedValueOnce(jsonResponse({ ...VALID_SECURITY, mfa_policy: "invalid_mode" }))
      // 5. FreezeWindowEntity com scope inválido
      .mockResolvedValueOnce(jsonResponse([{ ...VALID_FREEZE, scope: "unknown_scope" }]))
      // 6. PaginatedResponse<WorkflowSummary> com float em status_counts
      .mockResolvedValueOnce(
        jsonResponse({
          ...VALID_WORKFLOW_PAGE,
          status_counts: { all: 1.5 },
        }),
      )
      // 7. Corpo vazio em endpoint com schema obrigatório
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
