import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import {
  createVerticeQueryClient,
  defaultQueryRetryDelay,
  extractFieldErrors,
  formatGovernanceBlockedMessage,
  handleGlobalApiError,
  isGovernanceBlockedError,
  isRevisionConflictError,
  isUnauthorizedError,
} from "@/lib/apiErrorHandler";
import { readCookie } from "@/lib/cookies";
import { createApiClient, resetApiClientForTests } from "@/services/apiClient";
import { HttpVerticeApiClient, normalizeHttpErrorResponse } from "@/services/httpVerticeApiClient";
import { VerticeApiError, type SessionState } from "@/types/verticeApi";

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

function getHeaderValue(init: RequestInit | undefined, name: string): string | null {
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

const SAMPLE_ENTITLEMENTS = {
  contract_label: "Enterprise 2026",
  monthly_run_limit: 250_000,
  max_active_agents: 25,
  max_active_flows: 50,
  ai_billing_mode: "byok" as const,
  monthly_ai_budget_cents: 2_500_000,
  enabled_modules: ["core_governance" as const],
  updated_at: "2026-11-29T12:00:00Z",
};

const SAMPLE_APPROVAL = {
  id: "apr_101",
  organization_id: "org_prisma_contabil",
  run_id: "run_101",
  workflow_code: "AUTO-01",
  title: "Aprovação NFe",
  reason: "Divergência",
  status: "approved" as const,
  mode: "shadow" as const,
  target_system: "SAP S/4HANA",
  expected_preview_sha256: "abc123",
  suggested_total_cents: 100_000,
  approved_total_cents: 100_000,
  amount_decimal: "1000.00",
  requested_at: "2026-11-29T12:00:00Z",
  requested_by_user_id: null,
  sla_due_at: "2026-11-30T12:00:00Z",
  revision: 5,
  items: [],
};

const SAMPLE_QUARANTINE = {
  id: "q_201",
  organization_id: "org_prisma_contabil",
  run_id: "run_201",
  workflow_code: "AUTO-01",
  title: "Quarentena NFe",
  reason: "NCM inválido",
  target_system: "SAP S/4HANA",
  total_rows_ingested: 10,
  valid_rows_forwarded: 9,
  rows: [],
  amount_decimal: "500.00",
  detected_at: "2026-11-29T12:00:00Z",
  status: "released" as const,
  revision: 3,
};

const SAMPLE_EXTERNAL_OP = {
  id: "ext_901",
  organization_id: "org_prisma_contabil",
  run_id: "run_901",
  workflow_code: "AUTO-01",
  target_system: "SAP S/4HANA",
  operation_label: "MIRO",
  idempotency_key: "idem-reconcile-explicit-03",
  amount_cents: 100_000,
  status: "uncertain" as const,
  failure_reason: "Timeout",
  dispatched_at: "2026-11-29T12:00:00Z",
  remote_ref: null,
  last_verification: null,
  audit_log: [],
  revision: 8,
};

const SAMPLE_RUN_DETAIL = {
  id: "run_1045",
  organization_id: "org_prisma_contabil",
  workflow_id: "wf_auto_01",
  workflow_code: "AUTO-01",
  workflow_name: "Auditoria 3-Way Match",
  mode: "shadow" as const,
  status: "queued" as const,
  started_at: "2026-11-29T12:00:00Z",
  finished_at: null,
  amount_decimal: null,
  reference: "Manual",
  triggered_by_user_id: "mem_atlas_001",
  trigger_kind: "manual" as const,
  retry_of_run_id: null,
  cancel_reason: null,
  idempotency_key: "idem-start-run-explicit-04",
  steps: [],
};

const SAMPLE_WORKFLOW_DETAIL = {
  id: "wf_auto_01",
  organization_id: "org_prisma_contabil",
  code: "AUTO-01",
  name: "Auditoria 3-Way Match",
  description: "Conciliação fiscal",
  department: "financeiro_fiscal",
  status: "shadow" as const,
  revision: 6,
  active_version: "v1.7-sombra",
  owner: "Controladoria",
  updated_at: "2026-11-29T12:00:00Z",
  node_count: 0,
  deterministic_node_count: 0,
  ai_node_count: 0,
  success_rate_7d_tenths: null,
  runs_7d_count: 0,
  has_run_history: false,
  spark_7d: [0, 0, 0, 0, 0, 0, 0],
  graph: { nodes: [], edges: [] },
  budget_cap_cents: null,
  currency: "BRL" as const,
  last_edited_by_user_id: "mem_atlas_002",
  published_by_user_id: null,
};

const SAMPLE_OVERVIEW = {
  period: "30d" as const,
  reference_at: "2026-11-29T12:00:00Z",
  active_automations: { value: 1, total: 1 },
  eligible_runs: { value: 10, previous: 8, spark: [1, 2, 3] },
  simulated_hours: { value_tenths: 20, ai_cost_cents: 380, spark: [1, 2, 3] },
  human_pending: { value: 0, sla_near: 0, reconciliation: 0, spark: [0, 0, 0] },
  series: [],
  health: { succeeded: 10, total: 10 },
  by_department: [],
  heatmap: [[0, 0, 0, 0]],
  queue: [],
};

const SAMPLE_CAPACITY_REVISION = {
  id: "cap_1",
  organization_id: "org_atlas_varejo",
  requested_monthly_runs: 200_000,
  notes: "Expansão Q4",
  status: "requested" as const,
  created_at: "2026-11-29T12:00:00Z",
};

const SAMPLE_CAPABILITY = {
  key: "consultar_saldo",
  kind: "action" as const,
  label: "Consultar saldo",
  description: "Consulta saldo via API REST",
  source: "http_operation" as const,
  input_schema: { type: "object" as const, properties: {} },
  risk_profile: {
    reads_external: true,
    writes_external: false,
    destructive: false,
    idempotent: true,
    declared_by: "org_override" as const,
  },
  schema_hash: "sha256-cap-1",
  sample_output_fields: [],
};

const SAMPLE_CONNECTION = {
  id: "conn_1",
  organization_id: "org_atlas_varejo",
  connector_slug: "sap-s4hana",
  account_label: "SAP Matriz",
  environment: "production" as const,
  status: "active" as const,
  auth_type: "oauth2" as const,
  masked_credential_preview: "oauth_***_9f12",
  scopes: ["read:orders"],
  config_summary: { host: "sap.atlas.local" },
  last_tested_at: "2026-11-29T12:00:00Z",
  last_test_note: "OK",
  created_at: "2026-11-01T10:00:00Z",
  usage_workflow_ids: [],
};

const SAMPLE_OAUTH_INIT = {
  connection_id: "conn_1",
  connector_slug: "sap-s4hana",
  authorization_url: "https://idp.sap.local/oauth/authorize",
  state: "state_xyz",
  status: "pending_authorization" as const,
  expires_at: "2026-11-29T12:15:00Z",
  simulated: true,
  notice: "Fluxo OAuth simulado",
};

const SAMPLE_TEST_RESULT = {
  ok: true,
  latency_ms: 84,
  http_status: 200,
  missing_scopes: [],
  certificate_expires_in_days: 90,
  summary: "Conexão validada",
  tested_at: "2026-11-29T12:00:00Z",
};

const SAMPLE_CONNECTOR_DEF = {
  slug: "bigquery",
  name: "BigQuery",
  short_description: "Data Warehouse analítico",
  category: "data" as const,
  availability: "beta_preview" as const,
  auth_type: "oauth2" as const,
  icon_key: "bigquery",
  scopes: ["bigquery.readonly"],
  config_fields: [],
  capabilities: [],
  docs_notes: "Conector BigQuery",
};

const SAMPLE_PLATFORM_OVERVIEW = {
  total_organizations: 3,
  active_organizations: 2,
  trial_organizations: 1,
  suspended_organizations: 0,
  total_runs_30d: 1200,
  total_ai_spend_cents: 450_000,
  open_reconciliations_global: 1,
  open_support_tickets: 2,
};

const SAMPLE_PLATFORM_DETAILS = {
  org_usage: [],
  connector_active_orgs: { "sap-s4hana": 2 },
  open_reconciliations: [],
  audit_logs: [],
};

const SAMPLE_SUPPORT_TICKET = {
  id: "tkt_1",
  organization_id: "org_atlas_varejo",
  organization_name: "Atlas Varejo S.A.",
  subject: "Timeout SAP",
  severity: "high" as const,
  status: "resolved" as const,
  created_at: "2026-11-29T12:00:00Z",
};

const SAMPLE_MCP_DOMAIN_RULE = {
  id: "mcp_1",
  domain_pattern: "*.interno",
  status: "allowed" as const,
  note: "ok",
  updated_at: "2026-11-29T12:00:00Z",
  updated_by: "Kauã Marins",
};

const SAMPLE_AI_FALLBACK_POLICY = {
  organization_id: "org_atlas_varejo",
  enabled: true,
  trigger_on: ["rate_limit_429" as const],
  ordered_chain: [{ provider_id: "aip_1", model_id: "gpt-4.1" }],
};

const SAMPLE_SESSION: SessionState = {
  authenticated: true,
  expires_at: "2026-12-31T23:59:59.000Z",
  user: {
    id: "usr_admin",
    name: "Ricardo Almeida",
    email: "ricardo.almeida@atlasvarejo.com.br",
    role_id: "role_atlas_org_admin",
    platform_role: "org_admin",
    approval_ceiling_cents: null,
    organization_ids: ["org_atlas_varejo"],
    active_organization_id: "org_atlas_varejo",
    department_ids: ["dept_compras"],
  },
  active_organization: {
    id: "org_atlas_varejo",
    slug: "atlas-varejo",
    name: "Atlas Varejo S.A.",
    segment: "varejo",
    cnpj: "12.345.678/0001-90",
    status: "active",
    plan: "enterprise",
    monthly_run_limit: 100_000,
    monthly_ai_budget_cents: 1_500_000,
    created_at: "2026-01-01T00:00:00Z",
  },
  available_organizations: [],
};

describe("Etapa 20 — HttpVerticeApiClient, Interceptador Global e Roteamento apiClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetApiClientForTests();
  });

  it("sends credentials: 'include', Accept JSON and automatic X-Organization-Id synced from session", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(SAMPLE_SESSION))
      .mockResolvedValueOnce(jsonResponse({ items: [], next_cursor: null, total: 0 }));

    const client = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai/",
      fetchImpl: fetchMock,
    });

    expect(client.isMockMode).toBe(false);

    const session = await client.getSession();
    expect(session.authenticated).toBe(true);
    if (!session.authenticated) throw new Error("Expected authenticated session");
    expect(session.active_organization.id).toBe("org_atlas_varejo");
    expect(client.getActiveOrganizationId()).toBe("org_atlas_varejo");

    await client.listWorkflows();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url1, init1] = fetchMock.mock.calls[0]!;
    expect(url1).toBe("https://api.vertice.ai/api/v1/session");
    expect(init1?.credentials).toBe("include");
    expect(getHeaderValue(init1, "Accept")).toBe("application/json");

    const [url2, init2] = fetchMock.mock.calls[1]!;
    expect(url2).toBe("https://api.vertice.ai/api/v1/workflows");
    expect(init2?.credentials).toBe("include");
    expect(getHeaderValue(init2, "X-Organization-Id")).toBe("org_atlas_varejo");
  });

  it("sends Idempotency-Key mirroring DTO on critical mutations, rejects missing/invalid keys before fetch, and sends If-Match on optimistic writes", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(SAMPLE_APPROVAL))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_QUARANTINE))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_EXTERNAL_OP))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_RUN_DETAIL))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_SESSION.active_organization))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_WORKFLOW_DETAIL));

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
      getOrganizationId: () => "org_prisma_contabil",
    });

    // 0. Rejects missing or invalid idempotency_key with 422 VALIDATION_ERROR before fetch
    await expect(
      client.startRun({
        idempotency_key: "short",
        workflow_id: "wf_auto_01",
        mode: "shadow",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
    await expect(
      client.startRun({
        idempotency_key: "",
        workflow_id: "wf_auto_01",
        mode: "shadow",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
    expect(fetchMock).not.toHaveBeenCalled();

    // 1. decideApproval — mirrors req.idempotency_key + sends If-Match
    await client.decideApproval("apr_101", {
      idempotency_key: "idem-approval-explicit-99",
      expected_preview_sha256: "abc123",
      decision: "approved",
      expected_revision: 4,
    });

    // 2. resolveQuarantine — mirrors req.idempotency_key + sends If-Match
    await client.resolveQuarantine("q_201", {
      idempotency_key: "idem-quarantine-explicit-02",
      action: "release",
      justification: "Validado fiscalmente",
      expected_revision: 2,
    });

    // 3. reconcileExternalOp — mirrors req.idempotency_key + sends If-Match
    await client.reconcileExternalOp("ext_901", {
      idempotency_key: "idem-reconcile-explicit-03",
      action: "verify_remote",
      expected_revision: 7,
    });

    // 4. startRun — mirrors req.idempotency_key
    await client.startRun({
      idempotency_key: "idem-start-run-explicit-04",
      workflow_id: "wf_auto_01",
      mode: "shadow",
    });

    // 5. createOrganization — mirrors req.idempotency_key
    await client.createOrganization({
      idempotency_key: "idem-create-org-explicit-05",
      name: "Nova Corp",
      slug: "nova-corp",
      segment: "financeiro",
      cnpj: "99.888.777/0001-11",
      plan: "growth",
      admin_name: "Ana Lima",
      admin_email: "ana@novacorp.com.br",
      monthly_run_limit: 50_000,
      monthly_ai_budget_cents: 800_000,
    });

    // 6. patchWorkflowDraft — sends If-Match
    await client.patchWorkflowDraft("wf_auto_01", {
      expected_revision: 5,
      ops: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(6);

    const callApproval = fetchMock.mock.calls[0]!;
    expect(callApproval[0]).toBe("http://localhost:8000/api/v1/approvals/apr_101/decide");
    expect(getHeaderValue(callApproval[1], "X-Organization-Id")).toBe("org_prisma_contabil");
    expect(getHeaderValue(callApproval[1], "Idempotency-Key")).toBe("idem-approval-explicit-99");
    expect(getHeaderValue(callApproval[1], "If-Match")).toBe('"4"');

    const callQuarantine = fetchMock.mock.calls[1]!;
    expect(callQuarantine[0]).toBe("http://localhost:8000/api/v1/quarantines/q_201/resolve");
    expect(getHeaderValue(callQuarantine[1], "Idempotency-Key")).toBe(
      "idem-quarantine-explicit-02",
    );
    expect(getHeaderValue(callQuarantine[1], "If-Match")).toBe('"2"');

    const callReconcile = fetchMock.mock.calls[2]!;
    expect(callReconcile[0]).toBe("http://localhost:8000/api/v1/external-ops/ext_901/reconcile");
    expect(getHeaderValue(callReconcile[1], "Idempotency-Key")).toBe("idem-reconcile-explicit-03");
    expect(getHeaderValue(callReconcile[1], "If-Match")).toBe('"7"');

    const callStartRun = fetchMock.mock.calls[3]!;
    expect(callStartRun[0]).toBe("http://localhost:8000/api/v1/runs");
    expect(getHeaderValue(callStartRun[1], "Idempotency-Key")).toBe("idem-start-run-explicit-04");

    const callCreateOrg = fetchMock.mock.calls[4]!;
    expect(callCreateOrg[0]).toBe("http://localhost:8000/api/v1/admin/organizations");
    expect(getHeaderValue(callCreateOrg[1], "Idempotency-Key")).toBe("idem-create-org-explicit-05");

    const callPatchDraft = fetchMock.mock.calls[5]!;
    expect(callPatchDraft[0]).toBe("http://localhost:8000/api/v1/workflows/wf_auto_01/draft");
    expect(callPatchDraft[1]?.method).toBe("PATCH");
    expect(getHeaderValue(callPatchDraft[1], "If-Match")).toBe('"5"');
  });

  it("serializes cursor pagination and domain filters cleanly in query strings", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/api/v1/operations/overview") {
        return jsonResponse(SAMPLE_OVERVIEW);
      }
      if (path === "/api/v1/navigation/counts") {
        return jsonResponse({ inbox_pending: 2, runs_attention: 1 });
      }
      return jsonResponse({ items: [], next_cursor: "cur_next_2", total: 42 });
    });

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
      getOrganizationId: () => "org_atlas_varejo",
    });

    const wfPage = await client.listWorkflows({
      cursor: "cur_page_1",
      limit: 25,
      search: "3-way match",
      status: "shadow",
      department: "financeiro_fiscal",
    });
    expect(wfPage.next_cursor).toBe("cur_next_2");
    expect(wfPage.total).toBe(42);

    await client.listRuns({
      cursor: "cur_runs_3",
      limit: 10,
      search: "NF-900",
      workflow_id: "wf_auto_01",
      status: "waiting_approval",
      mode: "production",
      from: "2026-11-01",
      to: "2026-11-15",
    });

    await client.listConnectionUsage("conn_sap_1", { cursor: "cur_u1", limit: 15 });
    await client.listMembers({ cursor: "cur_m1", limit: 20, search: "Mariana" });
    await client.listNotifications({ cursor: "cur_n1", limit: 30 });
    await client.getOperationsOverview({
      period: "30d",
      from: "2026-11-01",
      to: "2026-11-15",
      tz: "America/Sao_Paulo",
    });
    await client.getNavigationCounts();

    const workflowsUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(workflowsUrl.pathname).toBe("/api/v1/workflows");
    expect(workflowsUrl.searchParams.get("cursor")).toBe("cur_page_1");
    expect(workflowsUrl.searchParams.get("limit")).toBe("25");
    expect(workflowsUrl.searchParams.get("search")).toBe("3-way match");
    expect(workflowsUrl.searchParams.get("status")).toBe("shadow");
    expect(workflowsUrl.searchParams.get("department")).toBe("financeiro_fiscal");

    const runsUrl = new URL(String(fetchMock.mock.calls[1]?.[0]));
    expect(runsUrl.pathname).toBe("/api/v1/runs");
    expect(runsUrl.searchParams.get("cursor")).toBe("cur_runs_3");
    expect(runsUrl.searchParams.get("limit")).toBe("10");
    expect(runsUrl.searchParams.get("search")).toBe("NF-900");
    expect(runsUrl.searchParams.get("workflow_id")).toBe("wf_auto_01");
    expect(runsUrl.searchParams.get("status")).toBe("waiting_approval");
    expect(runsUrl.searchParams.get("mode")).toBe("production");
    expect(runsUrl.searchParams.get("from")).toBe("2026-11-01");
    expect(runsUrl.searchParams.get("to")).toBe("2026-11-15");

    const usageUrl = new URL(String(fetchMock.mock.calls[2]?.[0]));
    expect(usageUrl.pathname).toBe("/api/v1/connections/conn_sap_1/usage");
    expect(usageUrl.searchParams.get("cursor")).toBe("cur_u1");
    expect(usageUrl.searchParams.get("limit")).toBe("15");

    const membersUrl = new URL(String(fetchMock.mock.calls[3]?.[0]));
    expect(membersUrl.pathname).toBe("/api/v1/members");
    expect(membersUrl.searchParams.get("search")).toBe("Mariana");

    const notifUrl = new URL(String(fetchMock.mock.calls[4]?.[0]));
    expect(notifUrl.pathname).toBe("/api/v1/notifications");
    expect(notifUrl.searchParams.get("cursor")).toBe("cur_n1");

    const overviewUrl = new URL(String(fetchMock.mock.calls[5]?.[0]));
    expect(overviewUrl.pathname).toBe("/api/v1/operations/overview");
    expect(overviewUrl.searchParams.get("period")).toBe("30d");
    expect(overviewUrl.searchParams.get("from")).toBe("2026-11-01");
    expect(overviewUrl.searchParams.get("to")).toBe("2026-11-15");
    expect(overviewUrl.searchParams.get("tz")).toBe("America/Sao_Paulo");

    const navCountsUrl = new URL(String(fetchMock.mock.calls[6]?.[0]));
    expect(navCountsUrl.pathname).toBe("/api/v1/navigation/counts");
    expect(getHeaderValue(fetchMock.mock.calls[6]?.[1], "X-Organization-Id")).toBe(
      "org_atlas_varejo",
    );
  });

  it("maps contract v2 integrations, entitlements, capacity-revisions and 204 DELETE endpoints", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      if (init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      const path = new URL(String(url)).pathname;
      if (path === "/api/v1/connections/conn_1/capabilities") {
        return jsonResponse([SAMPLE_CAPABILITY]);
      }
      if (path === "/api/v1/connections/conn_1/oauth/start") {
        return jsonResponse(SAMPLE_OAUTH_INIT);
      }
      if (path === "/api/v1/connections/oauth/complete") {
        return jsonResponse(SAMPLE_CONNECTION);
      }
      if (path === "/api/v1/connections/conn_1/test" || path === "/api/v1/connections/test") {
        return jsonResponse(SAMPLE_TEST_RESULT);
      }
      if (path === "/api/v1/mcp/connections/conn_mcp_1/check-changes") {
        return jsonResponse(SAMPLE_CONNECTION);
      }
      if (path === "/api/v1/connections/conn_http/operations") {
        return jsonResponse(SAMPLE_CAPABILITY);
      }
      if (path === "/api/v1/capacity-revisions" && init?.method === "POST") {
        return jsonResponse(SAMPLE_CAPACITY_REVISION);
      }
      if (path === "/api/v1/capacity-revisions" && init?.method === "GET") {
        return jsonResponse([SAMPLE_CAPACITY_REVISION]);
      }
      if (path.endsWith("/entitlements")) {
        return jsonResponse(SAMPLE_ENTITLEMENTS);
      }
      return jsonResponse({});
    });

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
      getOrganizationId: () => "org_atlas_varejo",
    });

    await client.listConnectionCapabilities("conn_1");
    await client.initiateConnectionOAuth("conn_1");
    await client.completeConnectionOAuth({ code: "code_abc", state: "state_xyz" });
    await client.testConnection("conn_1");
    await client.testConnection({ connector_slug: "sap-s4hana", environment: "shadow" });
    await client.checkMcpServerChanges("conn_mcp_1");
    await client.upsertCustomHttpOperation("conn_http", {
      label: "Consultar saldo",
      method: "GET",
      path: "/v1/saldo",
      risk_profile: {
        reads_external: true,
        writes_external: false,
        destructive: false,
        idempotent: true,
        declared_by: "org_override",
      },
      input_fields: [],
    });
    await client.requestCapacityRevision({ requested_monthly_runs: 200_000, notes: "Expansão Q4" });
    await client.listCapacityRevisionRequests("org_atlas_varejo");
    await client.updateOrganizationEntitlements("org_atlas_varejo", {
      monthly_run_limit: 250_000,
      monthly_ai_budget_cents: 2_500_000,
    });
    await client.deleteVariable("var_1");

    const called = fetchMock.mock.calls.map(([u, i]) => `${i?.method} ${String(u)}`);
    expect(called).toEqual([
      "GET http://localhost:8000/api/v1/connections/conn_1/capabilities",
      "POST http://localhost:8000/api/v1/connections/conn_1/oauth/start",
      "POST http://localhost:8000/api/v1/connections/oauth/complete",
      "POST http://localhost:8000/api/v1/connections/conn_1/test",
      "POST http://localhost:8000/api/v1/connections/test",
      "POST http://localhost:8000/api/v1/mcp/connections/conn_mcp_1/check-changes",
      "POST http://localhost:8000/api/v1/connections/conn_http/operations",
      "POST http://localhost:8000/api/v1/capacity-revisions",
      "GET http://localhost:8000/api/v1/capacity-revisions?organization_id=org_atlas_varejo",
      "PUT http://localhost:8000/api/v1/admin/organizations/org_atlas_varejo/entitlements",
      "DELETE http://localhost:8000/api/v1/variables/var_1",
    ]);

    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toEqual({
      code: "code_abc",
      state: "state_xyz",
    });
    expect(JSON.parse(String(fetchMock.mock.calls[5]?.[1]?.body))).toEqual({});
  });

  it("normalizes 401, 403, 409, 422 (canonical & FastAPI/Pydantic) and 500 responses into VerticeApiError", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    // 401 UNAUTHORIZED (request_id via header)
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { code: "UNAUTHORIZED", message: "Sessão expirada." },
        { status: 401, headers: { "X-Request-Id": "req_401_abc" } },
      ),
    );
    await expect(client.getSession()).rejects.toMatchObject({
      name: "VerticeApiError",
      status: 401,
      code: "UNAUTHORIZED",
      message: "Sessão expirada.",
      request_id: "req_401_abc",
    });

    // 403 FORBIDDEN
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          code: "FORBIDDEN",
          message: "Acesso restrito ao Fundador & CEO.",
          request_id: "req_403_xyz",
        },
        { status: 403 },
      ),
    );
    await expect(client.getPlatformOverview()).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
      message: "Acesso restrito ao Fundador & CEO.",
      request_id: "req_403_xyz",
    });

    // 409 REVISION_CONFLICT
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          code: "REVISION_CONFLICT",
          message: "Revisão desatualizada: esperado r3, atual r4.",
          request_id: "req_409_rev",
        },
        { status: 409 },
      ),
    );
    await expect(
      client.patchWorkflowDraft("wf_auto_01", { expected_revision: 3, ops: [] }),
    ).rejects.toMatchObject({
      status: 409,
      code: "REVISION_CONFLICT",
      request_id: "req_409_rev",
    });

    // 422 VALIDATION_ERROR (canonical Vértice format with field_errors)
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          code: "VALIDATION_ERROR",
          message: "Corrija os campos destacados.",
          request_id: "req_422_canon",
          field_errors: [
            { field: "timeout_ms", message: "Deve ser maior que zero.", code: "MIN_VALUE" },
            { field: "base_url", message: "URL HTTPS obrigatória.", code: "INVALID_URL" },
          ],
        },
        { status: 422 },
      ),
    );
    try {
      await client.createConnection({
        connector_slug: "custom-rest-api",
        account_label: "ERP",
        environment: "production",
      });
      throw new Error("Expected 422 rejection");
    } catch (err) {
      expect(err).toBeInstanceOf(VerticeApiError);
      const apiErr = err as VerticeApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.code).toBe("VALIDATION_ERROR");
      expect(apiErr.request_id).toBe("req_422_canon");
      expect(apiErr.field_errors).toHaveLength(2);
      expect(apiErr.fieldErrors[0]?.field).toBe("timeout_ms");
    }

    // 422 FastAPI / Pydantic native format (`detail: [{ loc, msg, type }]`)
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          detail: [
            {
              loc: ["body", "monthly_run_limit"],
              msg: "Input should be greater than 0",
              type: "greater_than",
            },
          ],
        },
        { status: 422, headers: { "X-Request-Id": "req_422_pyd" } },
      ),
    );
    try {
      await client.updateOrganizationEntitlements("org_atlas_varejo", { monthly_run_limit: -5 });
      throw new Error("Expected Pydantic 422 rejection");
    } catch (err) {
      expect(err).toBeInstanceOf(VerticeApiError);
      const apiErr = err as VerticeApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.code).toBe("VALIDATION_ERROR");
      expect(apiErr.request_id).toBe("req_422_pyd");
      expect(apiErr.field_errors).toEqual([
        {
          field: "monthly_run_limit",
          message: "Input should be greater than 0",
          code: "greater_than",
        },
      ]);
    }

    // 500 INTERNAL_ERROR
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          code: "INTERNAL_ERROR",
          message: "Falha interna inesperada.",
          request_id: "req_500_srv",
        },
        { status: 500 },
      ),
    );
    await expect(client.listOrganizations()).rejects.toMatchObject({
      status: 500,
      code: "INTERNAL_ERROR",
      request_id: "req_500_srv",
    });
  });

  it("normalizes network failures and timeouts into VerticeApiError", async () => {
    // 1. Network error (TypeError: Failed to fetch)
    const networkFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const networkClient = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: networkFetch,
    });

    await expect(networkClient.listConnectors()).rejects.toMatchObject({
      name: "VerticeApiError",
      status: 0,
      code: "NETWORK_ERROR",
    });

    // 2. Timeout (AbortController triggered by timeoutMs)
    const hangingFetch = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          });
        }),
    );

    const timeoutClient = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      timeoutMs: 25,
      fetchImpl: hangingFetch,
    });

    await expect(timeoutClient.listAgents()).rejects.toMatchObject({
      name: "VerticeApiError",
      status: 408,
      code: "TIMEOUT_ERROR",
    });
  });

  it("routes apiClient factory cleanly between mock mode and HTTP mode without loading mock chunk in HTTP mode", async () => {
    // Direct factory override checks
    const httpInstance = createApiClient({
      useMockApi: false,
      baseUrl: "https://api.vertice.local",
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(jsonResponse([])),
    });
    expect(httpInstance).toBeInstanceOf(HttpVerticeApiClient);
    expect(httpInstance.isMockMode).toBe(false);

    const mockInstance = createApiClient({ useMockApi: true });
    expect(mockInstance.isMockMode).toBe(true);

    // Module-level env check with VITE_USE_MOCK_API=false
    vi.stubEnv("VITE_USE_MOCK_API", "false");
    vi.stubEnv("VITE_API_BASE_URL", "https://fastapi.vertice.ai");
    vi.resetModules();

    const freshApiModule = await import("./apiClient");
    expect(freshApiModule.isMockMode).toBe(false);
    expect(freshApiModule.apiBaseUrl).toBe("https://fastapi.vertice.ai");

    const singleton = freshApiModule.getApiClient();
    expect(singleton.isMockMode).toBe(false);

    // Prototype tools must reject with 403 FORBIDDEN outside mock mode
    await expect(freshApiModule.getPrototypeTools().resetPrototypeStore()).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });

  it("intercepts 401 in QueryClient (clears session, notifies toast and redirects to /login) and handles 403/409/422/5xx", async () => {
    const onUnauthorized = vi.fn();
    const notifyError = vi.fn();

    const queryClient = createVerticeQueryClient({
      onUnauthorized,
      getCurrentPath: () => "/flows/wf_auto_01?tab=canvas",
      notify: { error: notifyError },
      retry: false,
    });

    queryClient.setQueryData(["session"], SAMPLE_SESSION);

    // 1. Simulated 401 from mocked fetch via HttpVerticeApiClient inside QueryClient
    const fetch401 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "UNAUTHORIZED", message: "Token expirado." },
          { status: 401, headers: { "X-Request-Id": "req_401_q" } },
        ),
      );
    const httpClient = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetch401,
    });

    await expect(
      queryClient.fetchQuery({
        queryKey: ["workflows", "test-401"],
        queryFn: () => httpClient.listWorkflows(),
      }),
    ).rejects.toBeInstanceOf(VerticeApiError);

    const updatedSession = queryClient.getQueryData<SessionState>(["session"]);
    expect(updatedSession?.authenticated).toBe(false);
    expect(notifyError).toHaveBeenCalledWith(
      "Sua sessão expirou. Faça login novamente para continuar.",
      { id: "vt-api-401" },
    );
    expect(onUnauthorized).toHaveBeenCalledWith(
      expect.objectContaining({
        redirect: "/flows/wf_auto_01?tab=canvas",
        reason: "session_expired",
      }),
    );

    // 2. 403 FORBIDDEN notifies without clearing a valid session
    queryClient.setQueryData(["session"], SAMPLE_SESSION);
    notifyError.mockClear();
    const outcome403 = handleGlobalApiError(
      new VerticeApiError("FORBIDDEN", 403, "Permissão insuficiente.", [], "req_403_ui"),
      { queryClient, source: "mutation", notify: { error: notifyError } },
    );
    expect(outcome403).toBe("forbidden_notified");
    expect(queryClient.getQueryData<SessionState>(["session"])?.authenticated).toBe(true);
    expect(notifyError).toHaveBeenCalledWith("Permissão insuficiente.", {
      id: "vt-api-403",
      description: "ID de suporte: req_403_ui",
    });

    // 3. 409 REVISION_CONFLICT propagates silently to editor conflict banner
    notifyError.mockClear();
    const outcome409 = handleGlobalApiError(
      new VerticeApiError("REVISION_CONFLICT", 409, "Revisão conflitante."),
      { queryClient, source: "mutation", notify: { error: notifyError } },
    );
    expect(outcome409).toBe("conflict_propagated");
    expect(notifyError).not.toHaveBeenCalled();

    // 4. 422 VALIDATION_ERROR extracts field_errors and focuses first invalid field
    const container = document.createElement("form");
    const firstInput = document.createElement("input");
    firstInput.name = "timeout_ms";
    const secondInput = document.createElement("input");
    secondInput.name = "base_url";
    container.append(firstInput, secondInput);
    document.body.append(container);

    try {
      const err422 = new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        "Dados inválidos.",
        [
          { field: "timeout_ms", message: "Informe um valor inteiro positivo." },
          { field: "base_url", message: "Endereço inválido." },
        ],
        "req_422_form",
      );
      const extracted = extractFieldErrors(err422, { container });
      expect(extracted.firstField).toBe("timeout_ms");
      expect(extracted.byField["timeout_ms"]).toBe("Informe um valor inteiro positivo.");
      expect(extracted.byField["base_url"]).toBe("Endereço inválido.");
      expect(extracted.requestId).toBe("req_422_form");
      expect(document.activeElement).toBe(firstInput);
    } finally {
      container.remove();
    }

    // 5. 5xx error renders opaque ApiErrorState with retry button and request_id
    const onRetry = vi.fn();
    render(
      createElement(ApiErrorState, {
        error: new VerticeApiError(
          "INTERNAL_ERROR",
          500,
          "Falha ao consultar o motor de execuções.",
          [],
          "req_500_support_42",
        ),
        onRetry,
      }),
    );

    const errorCard = screen.getByTestId("api-error-state");
    expect(errorCard.className).toContain("vt-surface-opaque");
    expect(errorCard.className).not.toContain("vt-glass");
    expect(screen.getByTestId("api-error-request-id")).toHaveTextContent("req_500_support_42");

    fireEvent.click(screen.getByTestId("api-error-retry-btn"));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("maps LV-30 account endpoints (password reset, invite with password, profile and notification preferences) to exact HTTP paths", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ status: "authenticated", session: SAMPLE_SESSION })) // login
      .mockResolvedValueOnce(new Response(null, { status: 204 })) // requestPasswordReset
      .mockResolvedValueOnce(new Response(null, { status: 204 })) // confirmPasswordReset
      .mockResolvedValueOnce(jsonResponse(SAMPLE_SESSION)) // acceptInvite
      .mockResolvedValueOnce(
        jsonResponse({
          display_name: "Ricardo Almeida",
          job_title: "Controller",
          mfa_enrolled: true,
        }),
      ) // getMyProfile
      .mockResolvedValueOnce(
        jsonResponse({
          display_name: "Ricardo A.",
          job_title: "CFO",
          mfa_enrolled: true,
        }),
      ) // updateMyProfile
      .mockResolvedValueOnce(
        jsonResponse({
          sla_email: true,
          reconciliation_immediate: true,
          daily_digest: false,
        }),
      ) // getNotificationPreferences
      .mockResolvedValueOnce(
        jsonResponse({
          sla_email: false,
          reconciliation_immediate: true,
          daily_digest: false,
        }),
      ); // updateNotificationPreferences

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    const logged = await client.login("ricardo.almeida@atlasvarejo.com.br", "Vertice2026");
    expect(logged.status).toBe("authenticated");
    if (logged.status !== "authenticated") throw new Error("Expected authenticated login");
    expect(logged.session.authenticated).toBe(true);

    await client.requestPasswordReset("ricardo.almeida@atlasvarejo.com.br");
    await client.confirmPasswordReset("rst_tok_1", "NovaSenha2026");
    await client.acceptInvite("tok-invite-1", {
      name: "Camila Nogueira",
      email: "camila@atlasvarejo.com.br",
      password: "Convite2026",
    });

    const profile = await client.getMyProfile();
    expect(profile.mfa_enrolled).toBe(true);

    const updatedProfile = await client.updateMyProfile({
      display_name: "Ricardo A.",
      job_title: "CFO",
    });
    expect(updatedProfile.display_name).toBe("Ricardo A.");

    const prefs = await client.getNotificationPreferences();
    expect(prefs.daily_digest).toBe(false);

    const updatedPrefs = await client.updateNotificationPreferences({
      sla_email: false,
      reconciliation_immediate: true,
      daily_digest: false,
    });
    expect(updatedPrefs.sla_email).toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(8);

    const [loginUrl, loginInit] = fetchMock.mock.calls[0]!;
    expect(loginUrl).toBe("http://localhost:8000/api/v1/auth/login");
    expect(loginInit?.method).toBe("POST");
    expect(JSON.parse(String(loginInit?.body))).toEqual({
      email: "ricardo.almeida@atlasvarejo.com.br",
      password: "Vertice2026",
    });
    expect(getHeaderValue(loginInit, "X-Organization-Id")).toBeNull();

    const [reqResetUrl, reqResetInit] = fetchMock.mock.calls[1]!;
    expect(reqResetUrl).toBe("http://localhost:8000/api/v1/auth/password-reset");
    expect(reqResetInit?.method).toBe("POST");
    expect(JSON.parse(String(reqResetInit?.body))).toEqual({
      email: "ricardo.almeida@atlasvarejo.com.br",
    });
    expect(getHeaderValue(reqResetInit, "X-Organization-Id")).toBeNull();

    const [confirmResetUrl, confirmResetInit] = fetchMock.mock.calls[2]!;
    expect(confirmResetUrl).toBe("http://localhost:8000/api/v1/auth/password-reset/confirm");
    expect(confirmResetInit?.method).toBe("POST");
    expect(JSON.parse(String(confirmResetInit?.body))).toEqual({
      token: "rst_tok_1",
      new_password: "NovaSenha2026",
    });
    expect(getHeaderValue(confirmResetInit, "X-Organization-Id")).toBeNull();

    const [inviteUrl, inviteInit] = fetchMock.mock.calls[3]!;
    expect(inviteUrl).toBe("http://localhost:8000/api/v1/auth/invites/tok-invite-1/accept");
    expect(inviteInit?.method).toBe("POST");
    expect(JSON.parse(String(inviteInit?.body))).toEqual({
      name: "Camila Nogueira",
      email: "camila@atlasvarejo.com.br",
      password: "Convite2026",
    });

    const [getProfileUrl, getProfileInit] = fetchMock.mock.calls[4]!;
    expect(getProfileUrl).toBe("http://localhost:8000/api/v1/me/profile");
    expect(getProfileInit?.method).toBe("GET");

    const [patchProfileUrl, patchProfileInit] = fetchMock.mock.calls[5]!;
    expect(patchProfileUrl).toBe("http://localhost:8000/api/v1/me/profile");
    expect(patchProfileInit?.method).toBe("PATCH");
    expect(JSON.parse(String(patchProfileInit?.body))).toEqual({
      display_name: "Ricardo A.",
      job_title: "CFO",
    });

    const [getNotifUrl, getNotifInit] = fetchMock.mock.calls[6]!;
    expect(getNotifUrl).toBe("http://localhost:8000/api/v1/me/notification-preferences");
    expect(getNotifInit?.method).toBe("GET");

    const [putNotifUrl, putNotifInit] = fetchMock.mock.calls[7]!;
    expect(putNotifUrl).toBe("http://localhost:8000/api/v1/me/notification-preferences");
    expect(putNotifInit?.method).toBe("PUT");
    expect(JSON.parse(String(putNotifInit?.body))).toEqual({
      sla_email: false,
      reconciliation_immediate: true,
      daily_digest: false,
    });
  });
});

describe("LV-50 (A12, A29, A30, A32, B01) — Contrato de Erros, /admin, Retry-After e CSRF", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.cookie = "vt_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("A30: omite X-Organization-Id em todos os 12 endpoints /admin/* (inclusive entitlements e mcp-domains)", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (init?.method === "DELETE" && path.startsWith("/api/v1/admin/organizations/")) {
        return jsonResponse({
          id: "org_1",
          deletion_mode: "soft",
          deleted_at: "2026-12-01T00:00:00Z",
        });
      }
      if (init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (path.endsWith("/entitlements")) {
        return jsonResponse(SAMPLE_ENTITLEMENTS);
      }
      if (path === "/api/v1/admin/overview") {
        return jsonResponse(SAMPLE_PLATFORM_OVERVIEW);
      }
      if (path === "/api/v1/admin/details") {
        return jsonResponse(SAMPLE_PLATFORM_DETAILS);
      }
      if (path.endsWith("/availability")) {
        return jsonResponse(SAMPLE_CONNECTOR_DEF);
      }
      if (path === "/api/v1/admin/support-tickets") {
        return jsonResponse([SAMPLE_SUPPORT_TICKET]);
      }
      if (path.startsWith("/api/v1/admin/support-tickets/")) {
        return jsonResponse(SAMPLE_SUPPORT_TICKET);
      }
      if (path === "/api/v1/admin/mcp-domains" && init?.method === "GET") {
        return jsonResponse([SAMPLE_MCP_DOMAIN_RULE]);
      }
      if (path === "/api/v1/admin/mcp-domains" || path.startsWith("/api/v1/admin/mcp-domains/")) {
        return jsonResponse(SAMPLE_MCP_DOMAIN_RULE);
      }
      if (
        path === "/api/v1/admin/organizations" ||
        path.startsWith("/api/v1/admin/organizations/")
      ) {
        return jsonResponse(SAMPLE_SESSION.active_organization);
      }
      return jsonResponse({});
    });

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
      getOrganizationId: () => "org_atlas_varejo",
    });

    await client.getPlatformOverview();
    await client.getPlatformAdminDetails();
    await client.createOrganization({
      idempotency_key: "idem-admin-no-org-header-01",
      name: "Nova",
      slug: "nova",
      segment: "financeiro",
      cnpj: "12.345.678/0001-90",
      plan: "growth",
      admin_name: "Ana",
      admin_email: "ana@nova.com",
      monthly_run_limit: 50_000,
      monthly_ai_budget_cents: 500_000,
    });
    await client.updateOrganizationAdmin("org_atlas_varejo", { status: "active" });
    await client.deleteOrganization("org_atlas_varejo");
    await client.updateOrganizationEntitlements("org_atlas_varejo", {
      monthly_run_limit: 120_000,
    });
    await client.updateGlobalConnectorAvailability("bigquery", "beta_preview");
    await client.listGlobalSupportTickets();
    await client.resolveSupportTicket("tkt_1", "resolved");
    await client.listMcpDomainRules();
    await client.upsertMcpDomainRule({
      domain_pattern: "*.interno",
      status: "allowed",
      note: "ok",
    });
    await client.upsertMcpDomainRule({
      id: "mcp_1",
      domain_pattern: "*.interno",
      status: "blocked",
      note: "block",
    });
    await client.deleteMcpDomainRule("mcp_1");

    expect(fetchMock).toHaveBeenCalledTimes(13);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(String(url)).toContain("/api/v1/admin/");
      expect(getHeaderValue(init, "X-Organization-Id")).toBeNull();
    }
  });

  it("B01: envia X-CSRF-Token lido do cookie vt_csrf em POST/PUT/PATCH/DELETE (inclusive /auth/login) e omite em GET", async () => {
    document.cookie = "vt_csrf=csrf_tok_lv50_xyz; path=/";
    expect(readCookie("vt_csrf")).toBe("csrf_tok_lv50_xyz");
    expect(readCookie("inexistente")).toBeNull();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(SAMPLE_SESSION)) // GET /session
      .mockResolvedValueOnce(jsonResponse({ status: "authenticated", session: SAMPLE_SESSION })) // POST /auth/login
      .mockResolvedValueOnce(jsonResponse(SAMPLE_AI_FALLBACK_POLICY)) // PUT /ai/fallback-policy
      .mockResolvedValueOnce(
        jsonResponse({ display_name: "Ricardo", job_title: "Controller", mfa_enrolled: true }),
      ) // PATCH /me/profile
      .mockResolvedValueOnce(new Response(null, { status: 204 })); // DELETE /variables/v1

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
      getOrganizationId: () => "org_atlas_varejo",
    });

    await client.getSession();
    await client.login("ricardo.almeida@atlasvarejo.com.br", "Vertice2026");
    await client.saveAiFallbackPolicy({
      enabled: true,
      trigger_on: ["rate_limit_429"],
      ordered_chain: [{ provider_id: "aip_1", model_id: "gpt-4.1" }],
    });
    await client.updateMyProfile({ display_name: "Ricardo" });
    await client.deleteVariable("v1");

    expect(getHeaderValue(fetchMock.mock.calls[0]?.[1], "X-CSRF-Token")).toBeNull();
    expect(getHeaderValue(fetchMock.mock.calls[1]?.[1], "X-CSRF-Token")).toBe("csrf_tok_lv50_xyz");
    expect(getHeaderValue(fetchMock.mock.calls[2]?.[1], "X-CSRF-Token")).toBe("csrf_tok_lv50_xyz");
    expect(getHeaderValue(fetchMock.mock.calls[3]?.[1], "X-CSRF-Token")).toBe("csrf_tok_lv50_xyz");
    expect(getHeaderValue(fetchMock.mock.calls[4]?.[1], "X-CSRF-Token")).toBe("csrf_tok_lv50_xyz");
  });

  it("A32: lê Retry-After em segundos e em data HTTP em 429, 503 e 423 para details.retry_after_seconds", async () => {
    const futureDate = new Date(Date.now() + 90_000).toUTCString();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "RATE_LIMITED", message: "Limite atingido." },
          { status: 429, headers: { "Retry-After": "42" } },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "SERVICE_UNAVAILABLE", message: "Manutenção." },
          { status: 503, headers: { "Retry-After": futureDate } },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "ACCOUNT_LOCKED", message: "Conta bloqueada." },
          { status: 423, headers: { "Retry-After": "900" } },
        ),
      );

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    await expect(client.listWorkflows()).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      details: { retry_after_seconds: 42 },
    });

    try {
      await client.listRuns();
      throw new Error("Expected 503");
    } catch (err) {
      expect(err).toBeInstanceOf(VerticeApiError);
      const apiErr = err as VerticeApiError;
      expect(apiErr.status).toBe(503);
      expect(apiErr.code).toBe("SERVICE_UNAVAILABLE");
      expect(apiErr.details?.retry_after_seconds).toBeGreaterThanOrEqual(85);
      expect(apiErr.details?.retry_after_seconds).toBeLessThanOrEqual(95);
    }

    await expect(
      client.login("ricardo.almeida@atlasvarejo.com.br", "errada"),
    ).rejects.toMatchObject({
      status: 423,
      code: "ACCOUNT_LOCKED",
      details: { retry_after_seconds: 900 },
    });
  });

  it("A29 & A12: mapeia 409 sem código conhecido para INVALID_STATE e preserva todos os códigos novos", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ message: "Estado inválido genérico." }, { status: 409 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ code: "CODIGO_DESCONHECIDO", message: "Conflito." }, { status: 409 }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "INVALID_CREDENTIALS", message: "E-mail ou senha incorretos." },
          { status: 401 },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "CSRF_TOKEN_INVALID", message: "Token CSRF inválido." },
          { status: 403 },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            code: "DUPLICATE_RESOURCE",
            message: "Chave duplicada.",
            field_errors: [{ field: "key", message: "Já existe." }],
          },
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { code: "IDEMPOTENCY_KEY_REUSED", message: "Chave reutilizada com outro payload." },
          { status: 409 },
        ),
      );

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    await expect(client.getWorkflow("wf_1")).rejects.toMatchObject({
      status: 409,
      code: "INVALID_STATE",
    });
    await expect(client.getWorkflow("wf_2")).rejects.toMatchObject({
      status: 409,
      code: "INVALID_STATE",
    });
    await expect(client.login("a@b.com", "wrong")).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
    await expect(client.createWorkflow({ origin: "blank_assistant" })).rejects.toMatchObject({
      status: 403,
      code: "CSRF_TOKEN_INVALID",
    });
    await expect(
      client.upsertVariable({
        key: "DUP_KEY",
        value: "1",
        is_secret: false,
        environment: "production",
        description: "dup",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "DUPLICATE_RESOURCE",
      field_errors: [{ field: "key", message: "Já existe." }],
    });
    await expect(
      client.startRun({
        idempotency_key: "idem-http-409-reused-test-01",
        workflow_id: "wf_1",
        mode: "shadow",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "IDEMPOTENCY_KEY_REUSED",
    });
  });

  it("LV-60: aceita o código legado VALIDATION_FAILED vindo do servidor e o converte para VALIDATION_ERROR", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        {
          code: "VALIDATION_FAILED",
          message: "Campo obrigatório ausente.",
          field_errors: [{ field: "name", message: "Obrigatório." }],
        },
        { status: 422 },
      ),
    );

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    await expect(client.createWorkflow({ origin: "blank_assistant" })).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Campo obrigatório ausente.",
      field_errors: [{ field: "name", message: "Obrigatório." }],
    });
  });

  it("A12, A29, A32 & B01: valida isUnauthorizedError, isRevisionConflictError, CSRF_TOKEN_INVALID, RATE_LIMITED e retryDelay", () => {
    const onUnauthorized = vi.fn();
    const notifyError = vi.fn();
    const queryClient = createVerticeQueryClient({
      onUnauthorized,
      notify: { error: notifyError },
      retry: false,
    });
    queryClient.setQueryData(["session"], SAMPLE_SESSION);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    // 1. INVALID_CREDENTIALS, MFA_INVALID_CODE e MFA_CHALLENGE_EXPIRED (401) NÃO são unauthorized de sessão expirada
    const invalidCreds = new VerticeApiError(
      "INVALID_CREDENTIALS",
      401,
      "E-mail ou senha incorretos.",
    );
    const invalidMfaCode = new VerticeApiError("MFA_INVALID_CODE", 401, "Código inválido.");
    const expiredMfa = new VerticeApiError("MFA_CHALLENGE_EXPIRED", 401, "Desafio expirado.");
    expect(isUnauthorizedError(invalidCreds)).toBe(false);
    expect(isUnauthorizedError(invalidMfaCode)).toBe(false);
    expect(isUnauthorizedError(expiredMfa)).toBe(false);
    expect(isUnauthorizedError(new VerticeApiError("UNAUTHORIZED", 401, "Expirada"))).toBe(true);

    for (const nonSession401 of [invalidCreds, invalidMfaCode, expiredMfa]) {
      const outcome = handleGlobalApiError(nonSession401, {
        queryClient,
        source: "mutation",
        onUnauthorized,
        notify: { error: notifyError },
      });
      expect(outcome).toBe("ignored");
    }
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();

    // 2. isRevisionConflictError retorna true SÓ para REVISION_CONFLICT
    expect(isRevisionConflictError(new VerticeApiError("REVISION_CONFLICT", 409, "rev"))).toBe(
      true,
    );
    expect(isRevisionConflictError(new VerticeApiError("DEPENDENCY_CONFLICT", 409, "dep"))).toBe(
      false,
    );
    expect(isRevisionConflictError(new VerticeApiError("INVALID_STATE", 409, "state"))).toBe(false);
    expect(isRevisionConflictError(new VerticeApiError("DUPLICATE_RESOURCE", 409, "dup"))).toBe(
      false,
    );
    expect(
      isRevisionConflictError(new VerticeApiError("IDEMPOTENCY_KEY_REUSED", 409, "idem")),
    ).toBe(false);
    expect(
      isRevisionConflictError(
        new VerticeApiError("GOVERNANCE_BLOCKED", 409, "blocked", [], undefined, {
          rule: "sod",
        }),
      ),
    ).toBe(false);

    // 2b. 409 GOVERNANCE_BLOCKED não abre banner de revisão e muda a mensagem conforme details.rule
    const govCeilingErr = new VerticeApiError("GOVERNANCE_BLOCKED", 409, "raw", [], "req-gov-1", {
      rule: "approval_ceiling",
      ceiling_cents: 1_000_000,
    });
    const govSodErr = new VerticeApiError("GOVERNANCE_BLOCKED", 409, "raw", [], "req-gov-2", {
      rule: "sod",
    });
    const govFreezeErr = new VerticeApiError("GOVERNANCE_BLOCKED", 409, "raw", [], "req-gov-3", {
      rule: "freeze_window",
      freeze_window_id: "frz_001",
      freeze_window_ends_at: "2026-12-31T23:59:00Z",
    });

    expect(isGovernanceBlockedError(govCeilingErr)).toBe(true);
    expect(isRevisionConflictError(govCeilingErr)).toBe(false);

    const ceilingMsg = formatGovernanceBlockedMessage(govCeilingErr);
    const sodMsg = formatGovernanceBlockedMessage(govSodErr);
    const freezeMsg = formatGovernanceBlockedMessage(govFreezeErr);
    expect(ceilingMsg).toContain("10.000,00");
    expect(sodMsg).toContain("Segregação de Funções");
    expect(freezeMsg).toContain("janela de congelamento");
    expect(new Set([ceilingMsg, sodMsg, freezeMsg]).size).toBe(3);

    notifyError.mockClear();
    const govOutcome = handleGlobalApiError(govCeilingErr, {
      queryClient,
      source: "mutation",
      notify: { error: notifyError },
    });
    expect(govOutcome).toBe("governance_blocked_notified");
    expect(notifyError).toHaveBeenCalledWith(ceilingMsg, {
      id: "vt-api-governance-blocked",
      description: "ID de suporte: req-gov-1",
    });

    // 3. 403 CSRF_TOKEN_INVALID invalida sessão (sem tratar como FORBIDDEN) e mostra mensagem dedicada
    const csrfErr = new VerticeApiError("CSRF_TOKEN_INVALID", 403, "CSRF mismatch");
    const csrfOutcome = handleGlobalApiError(csrfErr, {
      queryClient,
      source: "mutation",
      notify: { error: notifyError },
    });
    expect(csrfOutcome).toBe("csrf_refreshed");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["session"] });
    expect(notifyError).toHaveBeenCalledWith(
      "Sua sessão de segurança foi renovada. Tente a ação novamente.",
      { id: "vt-api-csrf" },
    );

    // 4. 429 RATE_LIMITED em mutação exibe toast com Retry-After em segundos
    notifyError.mockClear();
    const rateErr = new VerticeApiError("RATE_LIMITED", 429, "Too many requests", [], undefined, {
      retry_after_seconds: 18,
    });
    const rateOutcome = handleGlobalApiError(rateErr, {
      queryClient,
      source: "mutation",
      notify: { error: notifyError },
    });
    expect(rateOutcome).toBe("rate_limited_notified");
    expect(notifyError).toHaveBeenCalledWith("Muitas requisições. Tente novamente em 18 s.", {
      id: "vt-api-429",
    });

    // 5. defaultQueryRetryDelay respeita retry_after_seconds até o limite de 60 s
    expect(defaultQueryRetryDelay(0, rateErr)).toBe(18_000);
    expect(
      defaultQueryRetryDelay(
        0,
        new VerticeApiError("SERVICE_UNAVAILABLE", 503, "Busy", [], undefined, {
          retry_after_seconds: 120,
        }),
      ),
    ).toBe(60_000);
    expect(defaultQueryRetryDelay(0, new VerticeApiError("INTERNAL_ERROR", 500, "Err"))).toBe(
      1_000,
    );
    expect(defaultQueryRetryDelay(1, new VerticeApiError("INTERNAL_ERROR", 500, "Err"))).toBe(
      2_000,
    );
  });

  it("LV-59: normalizeHttpErrorResponse preserva 409 GOVERNANCE_BLOCKED com details de regra", async () => {
    const ceilingResp = jsonResponse(
      {
        code: "GOVERNANCE_BLOCKED",
        message: "Alçada financeira insuficiente.",
        request_id: "req-gov-ceiling",
        details: {
          rule: "approval_ceiling",
          ceiling_cents: 1_000_000,
        },
      },
      { status: 409 },
    );
    const ceilingErr = await normalizeHttpErrorResponse(ceilingResp);
    expect(ceilingErr.status).toBe(409);
    expect(ceilingErr.code).toBe("GOVERNANCE_BLOCKED");
    expect(ceilingErr.details).toEqual({
      rule: "approval_ceiling",
      ceiling_cents: 1_000_000,
    });

    const freezeResp = jsonResponse(
      {
        code: "GOVERNANCE_BLOCKED",
        message: "Janela de congelamento ativa.",
        details: {
          rule: "freeze_window",
          freeze_window_id: "frz_001",
          freeze_window_ends_at: "2026-12-31T23:59:00Z",
        },
      },
      { status: 409 },
    );
    const freezeErr = await normalizeHttpErrorResponse(freezeResp);
    expect(freezeErr.status).toBe(409);
    expect(freezeErr.code).toBe("GOVERNANCE_BLOCKED");
    expect(freezeErr.details).toEqual({
      rule: "freeze_window",
      freeze_window_id: "frz_001",
      freeze_window_ends_at: "2026-12-31T23:59:00Z",
    });
  });
});
