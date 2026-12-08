import { createElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import {
  createVerticeQueryClient,
  extractFieldErrors,
  handleGlobalApiError,
} from "@/lib/apiErrorHandler";
import { createApiClient, resetApiClientForTests } from "@/services/apiClient";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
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

const SAMPLE_SESSION: SessionState = {
  authenticated: true,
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

  it("sends Idempotency-Key on critical mutations and If-Match on optimistic concurrency writes", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => jsonResponse({ id: "ok" }));

    const client = new HttpVerticeApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
      getOrganizationId: () => "org_prisma_contabil",
      generateIdempotencyKey: () => "idem-generated-uuid-01",
    });

    // 1. decideApproval — reuses explicit req.idempotency_key + sends If-Match
    await client.decideApproval("apr_101", {
      idempotency_key: "idem-approval-explicit-99",
      expected_preview_sha256: "abc123",
      decision: "approved",
      expected_revision: 4,
    });

    // 2. resolveQuarantine — auto-generates Idempotency-Key + sends If-Match
    await client.resolveQuarantine("q_201", {
      action: "release",
      justification: "Validado fiscalmente",
      expected_revision: 2,
    });

    // 3. reconcileExternalOp — auto-generates Idempotency-Key + sends If-Match
    await client.reconcileExternalOp("ext_901", {
      action: "verify_remote",
      expected_revision: 7,
    });

    // 4. startRun — auto-generates Idempotency-Key
    await client.startRun({ workflow_id: "wf_auto_01", mode: "shadow" });

    // 5. createOrganization — auto-generates Idempotency-Key
    await client.createOrganization({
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
    expect(getHeaderValue(callQuarantine[1], "Idempotency-Key")).toBe("idem-generated-uuid-01");
    expect(getHeaderValue(callQuarantine[1], "If-Match")).toBe('"2"');

    const callReconcile = fetchMock.mock.calls[2]!;
    expect(callReconcile[0]).toBe("http://localhost:8000/api/v1/external-ops/ext_901/reconcile");
    expect(getHeaderValue(callReconcile[1], "Idempotency-Key")).toBe("idem-generated-uuid-01");
    expect(getHeaderValue(callReconcile[1], "If-Match")).toBe('"7"');

    const callStartRun = fetchMock.mock.calls[3]!;
    expect(callStartRun[0]).toBe("http://localhost:8000/api/v1/runs");
    expect(getHeaderValue(callStartRun[1], "Idempotency-Key")).toBe("idem-generated-uuid-01");

    const callCreateOrg = fetchMock.mock.calls[4]!;
    expect(callCreateOrg[0]).toBe("http://localhost:8000/api/v1/admin/organizations");
    expect(getHeaderValue(callCreateOrg[1], "Idempotency-Key")).toBe("idem-generated-uuid-01");

    const callPatchDraft = fetchMock.mock.calls[5]!;
    expect(callPatchDraft[0]).toBe("http://localhost:8000/api/v1/workflows/wf_auto_01/draft");
    expect(callPatchDraft[1]?.method).toBe("PATCH");
    expect(getHeaderValue(callPatchDraft[1], "If-Match")).toBe('"5"');
  });

  it("serializes cursor pagination and domain filters cleanly in query strings", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () =>
        jsonResponse({ items: [], next_cursor: "cur_next_2", total: 42 }),
      );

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
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      if (init?.method === "DELETE") {
        return new Response(null, { status: 204 });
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
      "PUT http://localhost:8000/api/v1/organizations/org_atlas_varejo/entitlements",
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

    // Prototype tools must reject with 403 outside mock mode
    await expect(freshApiModule.getPrototypeTools().resetPrototypeStore()).rejects.toMatchObject({
      status: 403,
      code: "INVALID_STATE",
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
      .mockResolvedValueOnce(jsonResponse(SAMPLE_SESSION)) // login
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
    expect(logged.authenticated).toBe(true);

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
