import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createVerticeQueryClient,
  handleGlobalApiError,
  isDependencyConflictError,
  isRevisionConflictError,
} from "@/lib/apiErrorHandler";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { HttpVerticeApiClient, normalizeHttpErrorResponse } from "@/services/httpVerticeApiClient";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import type { MockStore } from "@/services/mock/store";
import { VerticeApiError, type DeletionResult } from "@/types/verticeApi";

function readRawMockStore(): MockStore {
  const raw = window.localStorage.getItem(MOCK_STORE_KEY);
  if (!raw) throw new Error("Expected mock store in localStorage");
  return JSON.parse(raw) as MockStore;
}

function writeRawMockStore(store: MockStore): void {
  window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(store));
}

describe("LV-26A — Exclusão Governada, DEPENDENCY_CONFLICT, DeletionResult e has_run_history", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    window.localStorage.clear();
    resetApiClientForTests();
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetApiClientForTests();
  });

  /* ── 1. DEPENDENCY_CONFLICT & apiErrorHandler ─────────────────────────── */

  it("isRevisionConflictError não trata 409 DEPENDENCY_CONFLICT como conflito otimista e não dispara toast global", () => {
    const depError = new VerticeApiError(
      "DEPENDENCY_CONFLICT",
      409,
      "Remova o agente das automações vinculadas antes de excluí-lo.",
      [],
      "req_dep_01",
      {
        blocking_dependencies: [
          { id: "wf_auto_01", label: "AUTO-01 · Auditoria 3-Way Match", type: "workflow" },
        ],
      },
    );
    const revError = new VerticeApiError("REVISION_CONFLICT", 409, "Revisão desatualizada.");

    expect(isDependencyConflictError(depError)).toBe(true);
    expect(isRevisionConflictError(depError)).toBe(false);
    expect(isDependencyConflictError(revError)).toBe(false);
    expect(isRevisionConflictError(revError)).toBe(true);

    const qc = createVerticeQueryClient({ retry: false });
    const notify = { error: vi.fn(), warning: vi.fn() };

    const depOutcome = handleGlobalApiError(depError, {
      queryClient: qc,
      source: "mutation",
      notify,
    });
    expect(depOutcome).toBe("ignored");
    expect(notify.error).not.toHaveBeenCalled();

    const revOutcome = handleGlobalApiError(revError, {
      queryClient: qc,
      source: "mutation",
      notify,
    });
    expect(revOutcome).toBe("conflict_propagated");
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("normalizeHttpErrorResponse preserva code=DEPENDENCY_CONFLICT e details.blocking_dependencies (envelope raiz e detail FastAPI)", async () => {
    const directRes = new Response(
      JSON.stringify({
        code: "DEPENDENCY_CONFLICT",
        message: "Automação ativa em produção.",
        request_id: "req_409_direct",
        details: {
          blocking_dependencies: [
            { id: "wf_auto_03", label: "AUTO-03 · Conciliação CT-e", type: "workflow_status" },
          ],
        },
      }),
      { status: 409, headers: { "Content-Type": "application/json" } },
    );

    const parsedDirect = await normalizeHttpErrorResponse(directRes);
    expect(parsedDirect.code).toBe("DEPENDENCY_CONFLICT");
    expect(parsedDirect.status).toBe(409);
    expect(parsedDirect.request_id).toBe("req_409_direct");
    expect(parsedDirect.details?.blocking_dependencies).toEqual([
      { id: "wf_auto_03", label: "AUTO-03 · Conciliação CT-e", type: "workflow_status" },
    ]);

    const wrappedRes = new Response(
      JSON.stringify({
        detail: {
          code: "DEPENDENCY_CONFLICT",
          message: "Agente em uso por automação.",
          details: {
            blocking_dependencies: [
              { id: "wf_auto_01", label: "AUTO-01 · 3-Way Match", type: "workflow" },
            ],
          },
        },
      }),
      {
        status: 409,
        headers: { "Content-Type": "application/json", "X-Request-Id": "req_409_wrapped" },
      },
    );

    const parsedWrapped = await normalizeHttpErrorResponse(wrappedRes);
    expect(parsedWrapped.code).toBe("DEPENDENCY_CONFLICT");
    expect(parsedWrapped.request_id).toBe("req_409_wrapped");
    expect(parsedWrapped.details?.blocking_dependencies).toEqual([
      { id: "wf_auto_01", label: "AUTO-01 · 3-Way Match", type: "workflow" },
    ]);
  });

  /* ── 2. has_run_history ───────────────────────────────────────────────── */

  it("calcula has_run_history=true mesmo quando só há execução antiga (>7 dias) e runs_7d_count===0", async () => {
    const created = await api.createWorkflow({
      origin: "blank_assistant",
      name: "Automação com Histórico Antigo",
    });
    expect(created.runs_7d_count).toBe(0);
    expect(created.has_run_history).toBe(false);

    // Injeta uma execução antiga (mais de 1 ano atrás) mantendo runs_7d_count === 0
    const store = readRawMockStore();
    store.runs.push({
      id: "run_legacy_2025",
      organization_id: created.organization_id!,
      workflow_id: created.id,
      workflow_code: created.code,
      workflow_name: created.name,
      workflow_version: "v1.0",
      mode: "production",
      status: "succeeded",
      started_at: "2025-01-15T10:00:00Z",
      finished_at: "2025-01-15T10:00:12Z",
      duration_ms: 12_000,
      estimated_ai_cost_cents: 0,
      amount_decimal: "1500.00",
      reference: "LOTE-ANTIGO-2025",
      triggered_by_user_id: null,
      trigger_kind: "schedule",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_legacy_2025",
      steps: [],
    });
    writeRawMockStore(store);

    const page = await api.listWorkflows({ search: "Automação com Histórico Antigo" });
    const summary = page.items.find((w) => w.id === created.id);
    expect(summary).toBeDefined();
    expect(summary?.runs_7d_count).toBe(0);
    expect(summary?.has_run_history).toBe(true);

    const detail = await api.getWorkflow(created.id);
    expect(detail.runs_7d_count).toBe(0);
    expect(detail.has_run_history).toBe(true);
  });

  /* ── 3. deleteWorkflow ────────────────────────────────────────────────── */

  it("deleteWorkflow bloqueia published/shadow (409), faz hard delete sem histórico, soft delete preservando /runs e exige permissão (403)", async () => {
    // Bloqueia shadow (wf_auto_01) e published (wf_auto_03)
    await expect(api.deleteWorkflow("wf_auto_01")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      message: "Mova a automação para rascunho (draft_only) ou arquive antes de excluir.",
      details: {
        blocking_dependencies: [
          expect.objectContaining({ id: "wf_auto_01", type: "workflow_status" }),
        ],
      },
    });
    await expect(api.deleteWorkflow("wf_auto_03")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
    });

    // Hard delete em draft_only sem execuções
    const freshDraft = await api.createWorkflow({
      origin: "blank_assistant",
      name: "Rascunho Descartável",
    });
    const hardRes = await api.deleteWorkflow(freshDraft.id);
    expect(hardRes).toEqual<DeletionResult>({
      id: freshDraft.id,
      deletion_mode: "hard",
      deleted_at: null,
    });
    await expect(api.getWorkflow(freshDraft.id)).rejects.toMatchObject({ status: 404 });

    // Soft delete em draft_only COM execuções (wf_auto_02 tem runs no seed) preserva /runs
    const runsBefore = await api.listRuns({ workflow_id: "wf_auto_02" });
    expect(runsBefore.total).toBeGreaterThan(0);

    const softRes = await api.deleteWorkflow("wf_auto_02");
    expect(softRes.id).toBe("wf_auto_02");
    expect(softRes.deletion_mode).toBe("soft");
    expect(typeof softRes.deleted_at).toBe("string");
    expect(softRes.deleted_at).not.toBeNull();

    // Oculta das listagens ativas e getWorkflow retorna 404
    const activeList = await api.listWorkflows();
    expect(activeList.items.some((w) => w.id === "wf_auto_02")).toBe(false);
    await expect(api.getWorkflow("wf_auto_02")).rejects.toMatchObject({ status: 404 });

    // Preserva /runs intactos
    const runsAfter = await api.listRuns({ workflow_id: "wf_auto_02" });
    expect(runsAfter.total).toBe(runsBefore.total);
    const firstRunId = runsAfter.items[0]!.id;
    const runDetail = await api.getRun(firstRunId);
    expect(runDetail.workflow_id).toBe("wf_auto_02");

    // 403 FORBIDDEN para operator
    await api.switchDemoRole("operator");
    await expect(api.deleteWorkflow("wf_auto_01")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  /* ── 4. deleteAgent ───────────────────────────────────────────────────── */

  it("deleteAgent bloqueia com workflows ativos vinculados (409), faz hard delete sem histórico, soft delete com histórico e exige permissão (403)", async () => {
    // agt_atlas_01 está vinculado a wf_auto_01 (ativo)
    await expect(api.deleteAgent("agt_atlas_01")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: [expect.objectContaining({ id: "wf_auto_01", type: "workflow" })],
      },
    });

    // Hard delete em agente rascunho recém-criado sem histórico
    const freshAgent = await api.createAgent({
      name: "Agente Temporário",
      role_kind: "specialist",
      department_label: "Operações",
      description: "Sem histórico",
    });
    const hardRes = await api.deleteAgent(freshAgent.id);
    expect(hardRes).toEqual<DeletionResult>({
      id: freshAgent.id,
      deletion_mode: "hard",
      deleted_at: null,
    });
    await expect(api.getAgent(freshAgent.id)).rejects.toMatchObject({ status: 404 });

    // Soft delete em agente com histórico (versão > 1 / status active) sem workflows vinculados
    const versionedAgent = await api.createAgent({
      name: "Agente Versionado",
      role_kind: "specialist",
      department_label: "Financeiro/Fiscal",
      description: "Com histórico de revisão",
    });
    await api.updateAgent(versionedAgent.id, {
      expected_revision: versionedAgent.revision,
      status: "active",
      version_summary: "Ativado para operação",
    });

    const softRes = await api.deleteAgent(versionedAgent.id);
    expect(softRes.id).toBe(versionedAgent.id);
    expect(softRes.deletion_mode).toBe("soft");
    expect(typeof softRes.deleted_at).toBe("string");

    const agentsAfter = await api.listAgents();
    expect(agentsAfter.items.some((a) => a.id === versionedAgent.id)).toBe(false);
    await expect(api.getAgent(versionedAgent.id)).rejects.toMatchObject({ status: 404 });

    // 403 FORBIDDEN para operator
    await api.switchDemoRole("operator");
    await expect(api.deleteAgent("agt_atlas_01")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  /* ── 5. deleteMcpServer ───────────────────────────────────────────────── */

  it("deleteMcpServer bloqueia vínculo em fluxo published/shadow (409), exclui quando desvinculado e exige permissão (403)", async () => {
    // Vincula conn_atlas_mcp_crm_01 ao fluxo wf_auto_01 (status: shadow)
    const wf1 = await api.getWorkflow("wf_auto_01");
    await api.patchWorkflowDraft("wf_auto_01", {
      expected_revision: wf1.revision,
      ops: [
        {
          op: "update_node",
          node_id: "src_nfe_xml",
          changes: { connection_id: "conn_atlas_mcp_crm_01" },
        },
      ],
    });

    await expect(api.deleteMcpServer("conn_atlas_mcp_crm_01")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: [expect.objectContaining({ id: "wf_auto_01", type: "workflow" })],
      },
    });

    // Remove o vínculo do fluxo shadow e exclui o servidor MCP
    const wf1Updated = await api.getWorkflow("wf_auto_01");
    await api.patchWorkflowDraft("wf_auto_01", {
      expected_revision: wf1Updated.revision,
      ops: [
        {
          op: "update_node",
          node_id: "src_nfe_xml",
          changes: { connection_id: "conn_atlas_sefaz_01" },
        },
      ],
    });

    const deleted = await api.deleteMcpServer("conn_atlas_mcp_crm_01");
    expect(deleted).toEqual<DeletionResult>({
      id: "conn_atlas_mcp_crm_01",
      deletion_mode: "hard",
      deleted_at: null,
    });
    const connsAfter = await api.listConnections("mcp-server");
    expect(connsAfter.some((c) => c.id === "conn_atlas_mcp_crm_01")).toBe(false);
    expect(readRawMockStore().connection_capabilities["conn_atlas_mcp_crm_01"]).toBeUndefined();

    // 403 FORBIDDEN para operator
    await api.switchDemoRole("operator");
    await expect(api.deleteMcpServer("conn_atlas_mcp_crm_01")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  /* ── 6. deleteAiProvider ──────────────────────────────────────────────── */

  it("deleteAiProvider bloqueia provedor padrão e provedor de agente ativo (409), exclui livre e exige permissão (403)", async () => {
    // 1. Provedor padrão da organização (aip_atlas_openai) -> 409
    await expect(api.deleteAiProvider("aip_atlas_openai")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: expect.arrayContaining([
          expect.objectContaining({ id: "aip_atlas_openai", type: "default_ai_provider" }),
        ]),
      },
    });

    // 2. Provedor não padrão, porém vinculado ao agente ativo agt_atlas_02 (aip_atlas_anthropic) -> 409
    await expect(api.deleteAiProvider("aip_atlas_anthropic")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: [expect.objectContaining({ id: "agt_atlas_02", type: "agent" })],
      },
    });

    // 3. Provedor sem agentes vinculados e não padrão (aip_atlas_openrouter) -> 200 hard delete
    const deleted = await api.deleteAiProvider("aip_atlas_openrouter");
    expect(deleted).toEqual<DeletionResult>({
      id: "aip_atlas_openrouter",
      deletion_mode: "hard",
      deleted_at: null,
    });
    const providersAfter = await api.listAiProviders();
    expect(providersAfter.some((p) => p.id === "aip_atlas_openrouter")).toBe(false);

    // 4. 403 FORBIDDEN para manager/operator
    await api.switchDemoRole("manager");
    await expect(api.deleteAiProvider("aip_atlas_gemini")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  /* ── 7. removeTeamMember ──────────────────────────────────────────────── */

  it("removeTeamMember bloqueia auto-remoção e último admin ativo (409), remove outro membro e exige permissão (403)", async () => {
    // 1. Auto-remoção + último admin ativo (Ricardo Almeida = mem_atlas_001) -> 409
    await expect(api.removeTeamMember("mem_atlas_001")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: expect.arrayContaining([
          expect.objectContaining({ id: "mem_atlas_001", type: "self_member" }),
          expect.objectContaining({ id: "mem_atlas_001", type: "last_active_admin" }),
        ]),
      },
    });

    // 2. Como CEO (super_admin, sessão diferente), tentar remover o único admin da org (mem_atlas_001) ainda bloqueia por last_active_admin
    await api.unlockCeoTestMode("vertice-ceo");
    await expect(api.removeTeamMember("mem_atlas_001")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: [
          expect.objectContaining({ id: "mem_atlas_001", type: "last_active_admin" }),
        ],
      },
    });

    // 3. Remover membro operacional (mem_atlas_004) -> 200 hard delete
    const removed = await api.removeTeamMember("mem_atlas_004");
    expect(removed).toEqual<DeletionResult>({
      id: "mem_atlas_004",
      deletion_mode: "hard",
      deleted_at: null,
    });
    const membersPage = await api.listMembers({ limit: 50 });
    expect(membersPage.items.some((m) => m.id === "mem_atlas_004")).toBe(false);

    // 4. 403 FORBIDDEN para manager
    await api.switchDemoRole("manager");
    await expect(api.removeTeamMember("mem_atlas_003")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  /* ── 8. deleteOrganization ────────────────────────────────────────────── */

  it("deleteOrganization exige super_admin (403), aplica soft delete, troca active_organization e bloqueia última empresa ativa (409)", async () => {
    // 1. org_admin recebe 403 FORBIDDEN
    await expect(api.deleteOrganization("org_vanguarda_comercial")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });

    // 2. CEO (super_admin) exclui a organização ATIVA (org_atlas_varejo) -> soft delete + troca active_organization
    await api.unlockCeoTestMode("vertice-ceo");
    const sessionBefore = await api.getSession();
    if (!sessionBefore.authenticated) throw new Error("Expected authenticated session");
    expect(sessionBefore.active_organization.id).toBe("org_atlas_varejo");

    const deletedActive = await api.deleteOrganization("org_atlas_varejo");
    expect(deletedActive.id).toBe("org_atlas_varejo");
    expect(deletedActive.deletion_mode).toBe("soft");
    expect(typeof deletedActive.deleted_at).toBe("string");

    const sessionAfter = await api.getSession();
    if (!sessionAfter.authenticated) throw new Error("Expected authenticated session");
    expect(sessionAfter.active_organization.id).toBe("org_prisma_contabil");
    expect(sessionAfter.available_organizations.some((o) => o.id === "org_atlas_varejo")).toBe(
      false,
    );

    const orgsAfter = await api.listOrganizations();
    expect(orgsAfter.some((o) => o.id === "org_atlas_varejo")).toBe(false);

    // 3. Tentar excluir a única organização com status 'active' restante (org_prisma_contabil) -> 409 DEPENDENCY_CONFLICT
    await expect(api.deleteOrganization("org_prisma_contabil")).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: [
          expect.objectContaining({
            id: "org_prisma_contabil",
            type: "last_active_organization",
          }),
        ],
      },
    });
  });

  /* ── 9. Lazy Proxy (apiClient.ts) + Zod validation ────────────────────── */

  it("encaminha e valida DeletionResult via Zod no cliente lazy (getApiClient) e no HttpVerticeApiClient", async () => {
    const lazyClient = getApiClient();
    const draft = await lazyClient.createWorkflow({
      origin: "blank_assistant",
      name: "Via Lazy Proxy",
    });
    const res = await lazyClient.deleteWorkflow(draft.id);
    expect(res).toEqual<DeletionResult>({
      id: draft.id,
      deletion_mode: "hard",
      deleted_at: null,
    });

    // HttpVerticeApiClient rejeita DeletionResult incoerente (soft com deleted_at: null) com 502
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "wf_1", deletion_mode: "soft", deleted_at: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const httpClient = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
    });
    await expect(httpClient.deleteWorkflow("wf_1")).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      status: 502,
      message: "Resposta da API fora do contrato.",
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
