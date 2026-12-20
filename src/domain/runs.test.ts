import { beforeEach, describe, expect, it } from "vitest";
import {
  computeRunStatusCounts,
  countPendingAttentionRuns,
  filterRuns,
  isRunPendingAttention,
  matchesRunDateBounds,
  matchesRunSearch,
  matchesRunStatusFilter,
} from "@/domain/runs";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import type { RunSummary } from "@/types/verticeApi";

function makeRun(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    id: "run_2001",
    organization_id: "org_atlas_varejo",
    workflow_id: "wf_auto_01",
    workflow_code: "AUTO-01",
    workflow_name: "Auditoria 3-Way Match NFe × Pedido × Recebimento",
    workflow_version: "v1.7-sombra",
    mode: "production",
    status: "succeeded",
    started_at: "2026-11-28T14:30:00Z",
    finished_at: "2026-11-28T14:31:00Z",
    duration_ms: 60_000,
    amount_decimal: "12500.00",
    reference: "NFe 080412 · Atlas Embalagens",
    pending_summary: null,
    has_pending_approval: false,
    has_open_quarantine: false,
    has_uncertain_external_op: false,
    triggered_by_user_id: null,
    trigger_kind: "webhook",
    retry_of_run_id: null,
    cancel_reason: null,
    ...overrides,
  };
}

describe("src/domain/runs (A07)", () => {
  it("matchesRunSearch busca com normalização de acentos em ID, automação, referência e pendência", () => {
    const run = makeRun({
      reference: "Reposição Curva A · Distribuidora São Paulo",
      pending_summary: "Aprovação pendente (3 itens)",
    });

    expect(matchesRunSearch(run, "")).toBe(true);
    expect(matchesRunSearch(run, "run_2001")).toBe(true);
    expect(matchesRunSearch(run, "auto-01")).toBe(true);
    expect(matchesRunSearch(run, "reposicao curva a")).toBe(true);
    expect(matchesRunSearch(run, "aprovacao pendente")).toBe(true);
    expect(matchesRunSearch(run, "fornecedor-inexistente")).toBe(false);
  });

  it("matchesRunStatusFilter suporta abas operacionais e status canônicos", () => {
    const approvalRun = makeRun({ status: "waiting_approval", has_pending_approval: true });
    const quarantineSucceededRun = makeRun({ status: "succeeded", has_open_quarantine: true });
    const reconcileRun = makeRun({
      status: "requires_reconciliation",
      has_uncertain_external_op: true,
    });
    const failedRun = makeRun({ status: "failed" });
    const runningRun = makeRun({ status: "running" });

    expect(matchesRunStatusFilter(approvalRun, "all")).toBe(true);
    expect(matchesRunStatusFilter(approvalRun, "waiting_action")).toBe(true);
    expect(matchesRunStatusFilter(quarantineSucceededRun, "waiting_action")).toBe(true);
    expect(matchesRunStatusFilter(reconcileRun, "waiting_action")).toBe(true);
    expect(matchesRunStatusFilter(reconcileRun, "reconciliation")).toBe(true);
    expect(matchesRunStatusFilter(approvalRun, "reconciliation")).toBe(false);
    expect(matchesRunStatusFilter(quarantineSucceededRun, "succeeded")).toBe(true);
    expect(matchesRunStatusFilter(failedRun, "failed_other")).toBe(true);
    expect(matchesRunStatusFilter(runningRun, "failed_other")).toBe(true);
    expect(matchesRunStatusFilter(approvalRun, "waiting_approval")).toBe(true);
    expect(matchesRunStatusFilter(failedRun, "waiting_approval")).toBe(false);
  });

  it("matchesRunDateBounds e filterRuns aplicam recorte inclusivo [from..to] junto aos demais filtros", () => {
    const runNov10 = makeRun({
      id: "run_nov10",
      started_at: "2026-11-10T15:00:00Z",
      mode: "shadow",
      workflow_id: "wf_a",
    });
    const runNov20 = makeRun({
      id: "run_nov20",
      started_at: "2026-11-20T15:00:00Z",
      mode: "production",
      workflow_id: "wf_b",
      status: "requires_reconciliation",
    });
    const runNov29 = makeRun({
      id: "run_nov29",
      started_at: "2026-11-29T15:00:00Z",
      mode: "production",
      workflow_id: "wf_a",
    });

    expect(matchesRunDateBounds(runNov10, "2026-11-15", "2026-11-25")).toBe(false);
    expect(matchesRunDateBounds(runNov20, "2026-11-15", "2026-11-25")).toBe(true);
    expect(matchesRunDateBounds(runNov29, "2026-11-15", "2026-11-25")).toBe(false);

    const filtered = filterRuns([runNov10, runNov20, runNov29], {
      from: "2026-11-15",
      to: "2026-11-29",
      mode: "production",
      workflow_id: "wf_b",
      status: "reconciliation",
    });
    expect(filtered.map((r) => r.id)).toEqual(["run_nov20"]);
  });

  it("computeRunStatusCounts agrega abas operacionais e status canônicos", () => {
    const runs: RunSummary[] = [
      makeRun({ id: "r1", status: "waiting_approval", has_pending_approval: true }),
      makeRun({ id: "r2", status: "requires_reconciliation", has_uncertain_external_op: true }),
      makeRun({ id: "r3", status: "succeeded", has_open_quarantine: true }),
      makeRun({ id: "r4", status: "failed" }),
      makeRun({ id: "r5", status: "running" }),
    ];

    const counts = computeRunStatusCounts(runs);
    expect(counts.all).toBe(5);
    expect(counts.waiting_action).toBe(3);
    expect(counts.reconciliation).toBe(1);
    expect(counts.succeeded).toBe(1);
    expect(counts.failed_other).toBe(2);
    expect(counts.waiting_approval).toBe(1);
    expect(counts.requires_reconciliation).toBe(1);
    expect(counts.running).toBe(1);
    expect(counts.failed).toBe(1);
  });

  it("countPendingAttentionRuns e isRunPendingAttention contam todas as execuções pendentes mesmo acima de 100 registros", () => {
    const runs: RunSummary[] = [
      ...Array.from({ length: 105 }, (_, i) =>
        makeRun({
          id: `run_wait_${i}`,
          status: i % 5 === 0 ? "requires_reconciliation" : "waiting_approval",
        }),
      ),
      ...Array.from({ length: 20 }, (_, i) => makeRun({ id: `run_ok_${i}`, status: "succeeded" })),
    ];

    expect(isRunPendingAttention(runs[0]!)).toBe(true);
    expect(isRunPendingAttention(runs[110]!)).toBe(false);
    expect(countPendingAttentionRuns(runs)).toBe(105);
  });

  describe("integração com MockVerticeApiClient.listRuns (paginação + busca + status_counts)", () => {
    let api: MockVerticeApiClient;

    beforeEach(() => {
      window.localStorage.removeItem(MOCK_STORE_KEY);
      api = new MockVerticeApiClient(0);
    });

    it("com limit menor que o total, busca encontra item da página 2 e status_counts reflete o total filtrado antes da aba status e paginação", async () => {
      // Página 1 com limit=2 retorna apenas 2 de 7 execuções
      const page1 = await api.listRuns({ limit: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.total).toBe(7);
      expect(page1.next_cursor).not.toBeNull();
      expect(page1.status_counts?.["all"]).toBe(7);
      expect(page1.status_counts?.["reconciliation"]).toBe(1);

      // Item da página 2 não está na página 1
      const page2 = await api.listRuns({ limit: 2, cursor: page1.next_cursor! });
      expect(page2.items.length).toBeGreaterThan(0);
      const page2Run = page2.items[0]!;
      expect(page1.items.some((r) => r.id === page2Run.id)).toBe(false);

      // Busca pelo ID da página 2 com limit=1 encontra o item imediatamente e atualiza status_counts
      const searched = await api.listRuns({ limit: 1, search: page2Run.id });
      expect(searched.items).toHaveLength(1);
      expect(searched.items[0]?.id).toBe(page2Run.id);
      expect(searched.total).toBe(1);
      expect(searched.status_counts?.["all"]).toBe(1);

      // Filtrando pela aba `reconciliation` com limit=1, `status_counts.all` permanece 7 (antes da aba status)
      const reconciledOnly = await api.listRuns({ limit: 1, status: "reconciliation" });
      expect(reconciledOnly.items).toHaveLength(1);
      expect(reconciledOnly.items[0]?.status).toBe("requires_reconciliation");
      expect(reconciledOnly.total).toBe(1);
      expect(reconciledOnly.status_counts?.["all"]).toBe(7);
      expect(reconciledOnly.status_counts?.["reconciliation"]).toBe(1);
    });
  });
});
