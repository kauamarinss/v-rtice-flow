import { beforeEach, describe, expect, it } from "vitest";
import {
  computeWorkflowStatusCounts,
  filterWorkflows,
  matchesWorkflowSearch,
} from "@/domain/workflows";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import type { DepartmentEntity, WorkflowSummary } from "@/types/verticeApi";

function makeWorkflow(overrides: Partial<WorkflowSummary> = {}): WorkflowSummary {
  return {
    id: "wf_1",
    organization_id: "org_atlas_varejo",
    code: "AUTO-01",
    name: "Auditoria 3-Way Match",
    description: "Conciliação fiscal NFe × Pedido × Doca",
    department: "financeiro_fiscal",
    status: "shadow",
    revision: 1,
    active_version: "v1.0-sombra",
    owner: "Controladoria",
    updated_at: "2026-11-29T12:00:00Z",
    node_count: 5,
    deterministic_node_count: 4,
    ai_node_count: 1,
    success_rate_7d_tenths: 950,
    runs_7d_count: 120,
    has_run_history: true,
    spark_7d: [10, 12, 15, 18, 20, 22, 23],
    ...overrides,
  };
}

const SAMPLE_DEPARTMENTS: DepartmentEntity[] = [
  {
    id: "dept_fin",
    organization_id: "org_atlas_varejo",
    slug: "financeiro_fiscal",
    name: "Financeiro/Fiscal",
    color_hint: "terracotta",
    manager_member_id: null,
  },
  {
    id: "dept_prev",
    organization_id: "org_atlas_varejo",
    slug: "prevencao_perdas",
    name: "Prevenção de Perdas",
    color_hint: "amber",
    manager_member_id: null,
  },
];

describe("src/domain/workflows (A07)", () => {
  it("matchesWorkflowSearch normaliza acentos e pesquisa em código, nome, descrição, owner e departamento", () => {
    const wf = makeWorkflow({
      department: "prevencao_perdas",
      name: "Reposição Anti-Ruptura",
    });

    expect(matchesWorkflowSearch(wf, "", SAMPLE_DEPARTMENTS)).toBe(true);
    expect(matchesWorkflowSearch(wf, "auto-01", SAMPLE_DEPARTMENTS)).toBe(true);
    expect(matchesWorkflowSearch(wf, "reposicao", SAMPLE_DEPARTMENTS)).toBe(true);
    expect(matchesWorkflowSearch(wf, "conciliacao fiscal", SAMPLE_DEPARTMENTS)).toBe(true);
    expect(matchesWorkflowSearch(wf, "controladoria", SAMPLE_DEPARTMENTS)).toBe(true);
    expect(matchesWorkflowSearch(wf, "prevencao de perdas", SAMPLE_DEPARTMENTS)).toBe(true);
    expect(matchesWorkflowSearch(wf, "termo-inexistente", SAMPLE_DEPARTMENTS)).toBe(false);
  });

  it("filterWorkflows exclui archived por padrão e filtra por status, departamento e busca", () => {
    const list: WorkflowSummary[] = [
      makeWorkflow({ id: "wf_1", code: "AUTO-01", status: "published", department: "compras" }),
      makeWorkflow({
        id: "wf_2",
        code: "AUTO-02",
        status: "shadow",
        department: "financeiro_fiscal",
      }),
      makeWorkflow({ id: "wf_3", code: "AUTO-03", status: "draft_only", department: "compras" }),
      makeWorkflow({ id: "wf_4", code: "AUTO-04", status: "archived", department: "compras" }),
    ];

    expect(filterWorkflows(list).map((w) => w.id)).toEqual(["wf_1", "wf_2", "wf_3"]);
    expect(filterWorkflows(list, { status: "archived" }).map((w) => w.id)).toEqual(["wf_4"]);
    expect(filterWorkflows(list, { department: "compras" }).map((w) => w.id)).toEqual([
      "wf_1",
      "wf_3",
    ]);
    expect(
      filterWorkflows(list, { department: "compras", status: "draft_only" }).map((w) => w.id),
    ).toEqual(["wf_3"]);
    expect(filterWorkflows(list, { search: "AUTO-02" }).map((w) => w.id)).toEqual(["wf_2"]);
  });

  it("computeWorkflowStatusCounts calcula totais ativos por aba ignorando archived", () => {
    const list: WorkflowSummary[] = [
      makeWorkflow({ id: "wf_1", status: "published" }),
      makeWorkflow({ id: "wf_2", status: "published" }),
      makeWorkflow({ id: "wf_3", status: "shadow" }),
      makeWorkflow({ id: "wf_4", status: "draft_only" }),
      makeWorkflow({ id: "wf_5", status: "archived" }),
    ];

    expect(computeWorkflowStatusCounts(list)).toEqual({
      all: 4,
      published: 2,
      shadow: 1,
      draft_only: 1,
    });
  });

  describe("integração com MockVerticeApiClient.listWorkflows (paginação + busca + status_counts)", () => {
    let api: MockVerticeApiClient;

    beforeEach(() => {
      window.localStorage.removeItem(MOCK_STORE_KEY);
      api = new MockVerticeApiClient(0);
    });

    it("com limit menor que o total, busca encontra item da página 2 e status_counts reflete o total filtrado antes da paginação", async () => {
      // Página 1 com limit=2 retorna apenas os 2 primeiros de 4 fluxos
      const page1 = await api.listWorkflows({ limit: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.total).toBe(4);
      expect(page1.next_cursor).not.toBeNull();
      expect(page1.status_counts?.["all"]).toBe(4);

      // Identifica explicitamente um fluxo que só existe na página 2
      const page2 = await api.listWorkflows({ limit: 2, cursor: page1.next_cursor! });
      expect(page2.items.length).toBeGreaterThan(0);
      const page2Item = page2.items[0]!;
      expect(page1.items.some((w) => w.id === page2Item.id)).toBe(false);

      // Busca pelo item da página 2 mantendo limit=1 -> encontra imediatamente na página 1
      const searchResult = await api.listWorkflows({ limit: 1, search: page2Item.code });
      expect(searchResult.items).toHaveLength(1);
      expect(searchResult.items[0]?.id).toBe(page2Item.id);
      expect(searchResult.total).toBe(1);
      expect(searchResult.status_counts?.["all"]).toBe(1);
      expect(searchResult.status_counts?.[page2Item.status]).toBe(1);

      // Filtro por status mantém status_counts calculado sobre a base antes da aba status
      const shadowOnly = await api.listWorkflows({ limit: 1, status: "shadow" });
      expect(shadowOnly.items.every((w) => w.status === "shadow")).toBe(true);
      expect(shadowOnly.status_counts?.["all"]).toBe(4);
      expect(shadowOnly.status_counts?.["shadow"]).toBe(shadowOnly.total);
    });
  });
});
