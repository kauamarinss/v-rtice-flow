import { beforeEach, describe, expect, it } from "vitest";
import { getApiClient, getPrototypeTools } from "./apiClient";
import {
  LEGACY_MOCK_STORE_KEY,
  MOCK_STORE_KEY,
  MockVerticeApiClient,
} from "./mockVerticeApiClient";
import { computeCompletionRateTenths, formatDurationMs, formatTenths } from "@/lib/format";
import { computeUsagePercentInt, getBudgetThresholdTone, parseBrlToCents } from "@/lib/ai";
import { buildAuditableRunExportReport } from "@/components/vt/runs/runUtils";
import { VerticeApiError } from "@/types/verticeApi";

describe("MockVerticeApiClient", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("rejects a draft patch with a stale expected_revision as 409 REVISION_CONFLICT", async () => {
    const wf = await api.getWorkflow("wf_auto_01");
    await expect(
      api.patchWorkflowDraft(wf.id, { expected_revision: wf.revision - 1, ops: [] }),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT", status: 409 });
  });

  it("increments revision after a valid patch", async () => {
    const wf = await api.getWorkflow("wf_auto_01");
    const next = await api.patchWorkflowDraft(wf.id, {
      expected_revision: wf.revision,
      ops: [{ op: "update_metadata", changes: { name: "Novo nome" } }],
    });
    expect(next.revision).toBe(wf.revision + 1);
  });

  it("AUTO-01 has the 3 input sources (parse_nfe, fetch_po, fetch_receipt) and 4 terminal branches", async () => {
    const wf = await api.getWorkflow("wf_auto_01");
    const sources = wf.graph.nodes.filter((n) => n.kind === "source");
    expect(sources.map((n) => n.id).sort()).toEqual(["src_dock_wms", "src_nfe_xml", "src_po_erp"]);
    expect(sources.map((n) => n.config["step_key"]).sort()).toEqual([
      "fetch_po",
      "fetch_receipt",
      "parse_nfe",
    ]);
    expect(
      wf.graph.nodes
        .filter((n) => n.kind === "terminal")
        .map((n) => n.id)
        .sort(),
    ).toEqual(["t_clean_match", "t_reject_glosa", "t_release_erp", "t_sla_escalation"]);
  });

  it("returns server_compiler as canonical validation_source on workflow validation", async () => {
    const report = await api.validateWorkflow("wf_auto_01");
    expect(report.validation_source).toBe("server_compiler");
  });

  it("refuses production runs for non-published workflows", async () => {
    await expect(
      api.startRun({
        idempotency_key: "idem-non-published-prod-01",
        workflow_id: "wf_auto_02",
        mode: "production",
      }),
    ).rejects.toBeInstanceOf(VerticeApiError);
  });
});

describe("Central de operações, aprovações em lote, quarentena, reconciliação e persistência", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("seeds run_1040 / ext_901 needing reconciliation strictly in production mode", async () => {
    const run = await api.getRun("run_1040");
    const extOp = await api.getExternalOp("ext_901");
    expect(run.status).toBe("requires_reconciliation");
    expect(run.mode).toBe("production");
    expect(extOp.run_id).toBe("run_1040");
    expect(extOp.status).toBe("uncertain");
  });

  it("queue includes approval, quarantine and reconciliation items and matches human_pending KPI", async () => {
    const o = await api.getOperationsOverview({ period: "7d" });
    const kinds = new Set(o.queue.map((q) => q.kind));
    expect([...kinds].sort()).toEqual(["approval", "quarantine", "reconciliation"]);
    expect(o.human_pending.value).toBe(o.queue.length);
  });

  it("KPIs, series and donut are derived from the same store", async () => {
    const o = await api.getOperationsOverview({ period: "30d" });
    const seriesTotal = o.series.reduce((a, p) => a + p.current_runs, 0);
    const deptTotal = o.by_department.reduce((a, d) => a + d.count, 0);
    expect(seriesTotal).toBe(o.eligible_runs.value);
    expect(deptTotal).toBe(o.eligible_runs.value);
    expect(o.health.total).toBe(o.eligible_runs.value);
    expect(o.series).toHaveLength(30);
  });

  it("computes partial batch approval in exact integer cents and updates linked run", async () => {
    const apr = await api.getApproval("apr_501");
    // itm_501_1: 100 * 18_450 = 1_845_000 cents
    // itm_501_2: deselected = 0 cents
    // itm_501_3: 45 * 20_485 = 921_825 cents
    // Total exato = 2_766_825 cents ("27668.25")
    const decided = await api.decideApproval("apr_501", {
      idempotency_key: "idem_test_apr_501_partial",
      expected_preview_sha256: apr.expected_preview_sha256,
      expected_revision: apr.revision,
      decision: "approved",
      selected_item_ids: ["itm_501_1", "itm_501_3"],
      item_overrides: { itm_501_1: "100" },
      justification: "Glosa parcial do item 2 e ajuste comercial de 20 RL no item 1.",
    });

    expect(decided.status).toBe("approved");
    expect(decided.approved_total_cents).toBe(2_766_825);
    expect(decided.amount_decimal).toBe("27668.25");

    const updatedRun = await api.getRun("run_1042");
    expect(updatedRun.status).toBe("succeeded");
    expect(updatedRun.amount_decimal).toBe("27668.25");

    // Idempotent replay with same idempotency_key and same payload returns same result
    const replay = await api.decideApproval("apr_501", {
      idempotency_key: "idem_test_apr_501_partial",
      expected_preview_sha256: apr.expected_preview_sha256,
      expected_revision: apr.revision,
      decision: "approved",
      selected_item_ids: ["itm_501_1", "itm_501_3"],
      item_overrides: { itm_501_1: "100" },
      justification: "Glosa parcial do item 2 e ajuste comercial de 20 RL no item 1.",
    });
    expect(replay.approved_total_cents).toBe(2_766_825);

    // Same idempotency_key with different payload returns 409 IDEMPOTENCY_KEY_REUSED
    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_test_apr_501_partial",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED", status: 409 });
  });

  it("allows +20% exact ceiling (144 RL for suggested 120 RL) and blocks above +20% (145 RL or 144.01 RL)", async () => {
    const apr = await api.getApproval("apr_501");

    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_over_20pct_int",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
        selected_item_ids: ["itm_501_1", "itm_501_2", "itm_501_3"],
        item_overrides: { itm_501_1: "145" },
        justification: "Tentativa acima do teto.",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_over_20pct_dec",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
        selected_item_ids: ["itm_501_1", "itm_501_2", "itm_501_3"],
        item_overrides: { itm_501_1: "144.01" },
        justification: "Tentativa decimal acima do teto.",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    const exactCeiling = await api.decideApproval("apr_501", {
      idempotency_key: "idem_exact_20pct",
      expected_preview_sha256: apr.expected_preview_sha256,
      decision: "approved",
      selected_item_ids: ["itm_501_1"],
      item_overrides: { itm_501_1: "144" },
      justification: "Autorizado até o limite exato de +20% da alçada.",
    });
    expect(exactCeiling.approved_total_cents).toBe(144 * 18_450);
  });

  it("enforces mandatory justification on item deselection, quantity override and total rejection", async () => {
    const apr = await api.getApproval("apr_501");

    // Item deselected without justification
    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_no_just_deselect",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
        selected_item_ids: ["itm_501_1", "itm_501_2"],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Quantity adjusted without justification
    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_no_just_override",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
        selected_item_ids: ["itm_501_1", "itm_501_2", "itm_501_3"],
        item_overrides: { itm_501_1: "110" },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Total rejection without justification
    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_no_just_reject",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "rejected",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Total rejection WITH justification succeeds
    const rejected = await api.decideApproval("apr_501", {
      idempotency_key: "idem_with_just_reject",
      expected_preview_sha256: apr.expected_preview_sha256,
      decision: "rejected",
      justification: "Divergência de tabela recusada pela controladoria.",
    });
    expect(rejected.status).toBe("rejected");
    expect(rejected.approved_total_cents).toBe(0);
    expect((await api.getRun("run_1042")).status).toBe("cancelled");
  });

  it("enforces justification when discarding quarantine and rejects stale revision with 409", async () => {
    await expect(
      api.resolveQuarantine("qtn_301", {
        idempotency_key: "idem-qtn-stale-rev-01",
        action: "release",
        expected_revision: 0,
      }),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT", status: 409 });

    await expect(
      api.resolveQuarantine("qtn_301", {
        idempotency_key: "idem-qtn-no-just-02",
        action: "discard",
        expected_revision: 1,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    const resolved = await api.resolveQuarantine("qtn_301", {
      idempotency_key: "idem-qtn-discard-ok-03",
      action: "discard",
      justification: "Fornecedor reemitirá NFe complementar para os 3 itens com erro cadastral.",
      expected_revision: 1,
    });
    expect(resolved.status).toBe("discarded");
    expect(resolved.discard_justification).toContain("NFe complementar");
  });

  it("handles all 4 ReconcileAction flows on ext_901 without blind retry", async () => {
    // 1. verify_remote keeps uncertain state and records honest mock verification
    const afterVerify = await api.reconcileExternalOp("ext_901", {
      idempotency_key: "idem-reconcile-verify-01",
      action: "verify_remote",
      expected_revision: 1,
    });
    expect(afterVerify.status).toBe("uncertain");
    expect(afterVerify.last_verification).not.toBeNull();
    expect(afterVerify.last_verification?.summary.toLowerCase()).toContain("simulação");
    expect((await api.getRun("run_1040")).status).toBe("requires_reconciliation");

    // 2. mark_already_committed requires remote_ref + note
    await expect(
      api.reconcileExternalOp("ext_901", {
        idempotency_key: "idem-reconcile-commit-no-ref-02",
        action: "mark_already_committed",
        note: "Faltou remote_ref",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    await expect(
      api.reconcileExternalOp("ext_901", {
        idempotency_key: "idem-reconcile-commit-no-note-03",
        action: "mark_already_committed",
        remote_ref: "SAP-BELNR-5105609921",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    const committed = await api.reconcileExternalOp("ext_901", {
      idempotency_key: "idem-reconcile-commit-ok-04",
      action: "mark_already_committed",
      remote_ref: "SAP-BELNR-5105609921",
      note: "Fatura localizada manualmente na transação MIR4 pela controladoria.",
    });
    expect(committed.status).toBe("committed");
    expect(committed.remote_ref).toBe("SAP-BELNR-5105609921");
    expect((await api.getRun("run_1040")).status).toBe("succeeded");

    // Reset and test 3. authorize_single_retry
    api.resetStore();
    await expect(
      api.reconcileExternalOp("ext_901", {
        idempotency_key: "idem-reconcile-retry-no-note-05",
        action: "authorize_single_retry",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    const retried = await api.reconcileExternalOp("ext_901", {
      idempotency_key: "idem-reconcile-retry-ok-06",
      action: "authorize_single_retry",
      note: "Confirmada ausência no SAP; autorizado 1 único reenvio idempotente.",
    });
    expect(retried.status).toBe("retry_authorized");
    expect((await api.getRun("run_1040")).status).toBe("queued");

    // Reset and test 4. abort
    api.resetStore();
    await expect(
      api.reconcileExternalOp("ext_901", {
        idempotency_key: "idem-reconcile-abort-no-note-07",
        action: "abort",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 422,
    });

    const aborted = await api.reconcileExternalOp("ext_901", {
      idempotency_key: "idem-reconcile-abort-ok-08",
      action: "abort",
      note: "NFe cancelada pelo emitente; operação abortada definitivamente.",
    });
    expect(aborted.status).toBe("aborted");
    expect((await api.getRun("run_1040")).status).toBe("cancelled");
  });

  it("persists all mutations in localStorage (vertice_mock_store_v2_1_1) across fresh client reload (F5)", async () => {
    const before = await api.getOperationsOverview({ period: "7d" });
    expect(before.human_pending.value).toBe(4);

    const apr502 = await api.getApproval("apr_502");
    await api.decideApproval("apr_502", {
      idempotency_key: "idem_persist_apr_502",
      expected_preview_sha256: apr502.expected_preview_sha256,
      decision: "approved",
    });

    await api.resolveQuarantine("qtn_301", {
      idempotency_key: "idem_persist_qtn_301",
      action: "discard",
      justification: "Descarte persistido no navegador.",
      expected_revision: 1,
    });

    await api.reconcileExternalOp("ext_901", {
      idempotency_key: "idem_persist_ext_901",
      action: "abort",
      note: "Aborto persistido no navegador.",
    });

    const rawStored = window.localStorage.getItem(MOCK_STORE_KEY);
    expect(rawStored).toBeTruthy();

    // Simulate browser F5 reload with a brand-new client instance reading from localStorage
    const reloadedClient = new MockVerticeApiClient(0);
    const afterReloadOverview = await reloadedClient.getOperationsOverview({ period: "7d" });
    expect(afterReloadOverview.human_pending.value).toBe(1); // Only apr_501 remains pending
    expect(afterReloadOverview.human_pending.reconciliation).toBe(0);
    expect((await reloadedClient.getQuarantine("qtn_301")).status).toBe("discarded");
    expect((await reloadedClient.getRun("run_1040")).status).toBe("cancelled");
  });
});

describe("Biblioteca /flows (LV-04): createWorkflow (conversa e templates) e duplicateWorkflow", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("exposes hybrid node counts, department, active_version and 7d sparkline in listWorkflows()", async () => {
    const page = await api.listWorkflows();
    const list = page.items;
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(page.total).toBe(list.length);
    for (const wf of list) {
      expect(wf.deterministic_node_count + wf.ai_node_count).toBe(wf.node_count);
      expect(wf.spark_7d).toHaveLength(7);
    }
    const auto01 = list.find((w) => w.id === "wf_auto_01");
    expect(auto01?.department).toBe("financeiro_fiscal");
    expect(auto01?.deterministic_node_count).toBe(11);
    expect(auto01?.ai_node_count).toBe(1);
  });

  it("creates a blank workflow with assistant prompt and persists across reload", async () => {
    const created = await api.createWorkflow({
      origin: "blank_assistant",
      department: "operacoes",
      assistant_prompt: "Monitorar ocorrências de transporte refrigerado e escalar atrasos.",
    });

    expect(created.status).toBe("draft_only");
    expect(created.revision).toBe(1);
    expect(created.active_version).toBeNull();
    expect(created.node_count).toBe(0);
    expect(created.deterministic_node_count).toBe(0);
    expect(created.ai_node_count).toBe(0);
    expect(created.department).toBe("operacoes");
    expect(created.assistant_starter_prompt).toContain("transporte refrigerado");

    const reloaded = new MockVerticeApiClient(0);
    const fetched = await reloaded.getWorkflow(created.id);
    expect(fetched.name).toBe(created.name);
    expect(fetched.assistant_starter_prompt).toBe(created.assistant_starter_prompt);
  });

  it("instantiates both 3-Way Match and Anti-Ruptura Curva A templates with valid graphs", async () => {
    const threeWay = await api.createWorkflow({
      origin: "template_three_way_match",
      name: "3-Way Match Filial Sul",
    });
    expect(threeWay.status).toBe("draft_only");
    expect(threeWay.deterministic_node_count).toBe(11);
    expect(threeWay.ai_node_count).toBe(1);
    expect(
      threeWay.graph.nodes
        .filter((n) => n.kind === "source")
        .map((n) => n.config["step_key"])
        .sort(),
    ).toEqual(["fetch_po", "fetch_receipt", "parse_nfe"]);
    expect(threeWay.graph.nodes.filter((n) => n.kind === "terminal")).toHaveLength(4);
    expect((await api.validateWorkflow(threeWay.id)).valid).toBe(true);

    const antiRupture = await api.createWorkflow({
      origin: "template_anti_rupture_curve_a",
    });
    expect(antiRupture.status).toBe("draft_only");
    expect(antiRupture.department).toBe("compras");
    expect(antiRupture.budget_cap_cents).toBe(25_000_000);
    expect(antiRupture.deterministic_node_count).toBe(9);
    expect(antiRupture.ai_node_count).toBe(1);
    expect((await api.validateWorkflow(antiRupture.id)).valid).toBe(true);
  });

  it("duplicates a published workflow into an independent draft copy", async () => {
    const copy = await api.duplicateWorkflow("wf_auto_03");
    expect(copy.id).not.toBe("wf_auto_03");
    expect(copy.status).toBe("draft_only");
    expect(copy.active_version).toBeNull();
    expect(copy.revision).toBe(1);
    expect(copy.name).toContain("(Cópia)");
    expect(copy.node_count).toBe(9);

    const original = await api.getWorkflow("wf_auto_03");
    expect(original.status).toBe("published");
    expect(original.active_version).toBe("v3.2");
  });
});

describe("Editor /flows/:id (LV-05): transições de estágio, validação mock_client_preview e simulação persistida", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("transitions workflow stage with valid expected_revision, increments revision and persists across reload", async () => {
    const before = await api.getWorkflow("wf_auto_01");
    expect(before.status).toBe("shadow");
    expect(before.revision).toBe(7);

    const published = await api.transitionWorkflowStatus("wf_auto_01", {
      target_status: "published",
      expected_revision: 7,
      note: "Promovido após validação em modo sombra.",
    });
    expect(published.status).toBe("published");
    expect(published.revision).toBe(8);
    expect(published.active_version).toBe("v1.7");

    // Simulate reload (F5)
    const reloaded = new MockVerticeApiClient(0);
    const persisted = await reloaded.getWorkflow("wf_auto_01");
    expect(persisted.status).toBe("published");
    expect(persisted.revision).toBe(8);
    expect(persisted.active_version).toBe("v1.7");
  });

  it("rejects stage transition on stale expected_revision with 409 REVISION_CONFLICT and blocks invalid lifecycle jumps", async () => {
    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "published",
        expected_revision: 6,
      }),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT", status: 409 });

    // Archive and ensure direct jump to published is blocked (must go through draft_only first)
    const archived = await api.transitionWorkflowStatus("wf_auto_01", {
      target_status: "archived",
      expected_revision: 7,
    });
    expect(archived.status).toBe("archived");

    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "published",
        expected_revision: archived.revision,
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE", status: 409 });

    // Blank graph cannot be promoted directly to shadow/published
    const blank = await api.createWorkflow({ origin: "blank_assistant" });
    await expect(
      api.transitionWorkflowStatus(blank.id, {
        target_status: "shadow",
        expected_revision: blank.revision,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
  });

  it("validates unsaved draft graph locally and tags canonical ValidationSource as server_compiler", async () => {
    const wf = await api.getWorkflow("wf_auto_01");
    const brokenDraft = {
      nodes: [
        ...wf.graph.nodes,
        {
          id: "orphan_det",
          kind: "deterministic" as const,
          label: "Etapa desconectada",
          config: {},
          position: { x: 400, y: 400 },
        },
      ],
      edges: wf.graph.edges,
    };

    const report = await api.validateWorkflow(wf.id, brokenDraft);
    expect(report.validation_source).toBe("server_compiler");
    expect(report.valid).toBe(false);
    expect(
      report.issues.some((i) => i.code === "NODE_UNREACHABLE" && i.node_id === "orphan_det"),
    ).toBe(true);
  });

  it("runs simulation mode, traces path steps, persists run in localStorage and survives reload", async () => {
    const beforeRuns = await api.listRuns();
    const sim = await api.startRun({
      idempotency_key: "idem-mock-sim-auto-01",
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Simulação de teste AUTO-01",
    });

    expect(sim.mode).toBe("simulation");
    expect(sim.status).toBe("succeeded");
    expect(sim.steps.length).toBeGreaterThanOrEqual(6);
    expect(sim.steps.map((s) => s.node_id)).toContain("src_nfe_xml");
    expect(sim.steps.map((s) => s.node_id)).toContain("src_po_erp");
    expect(sim.steps.map((s) => s.node_id)).toContain("src_dock_wms");
    expect(sim.steps.map((s) => s.node_id)).toContain("ai_divergence");

    // Verify immediate visibility in listRuns and persistence after fresh client reload (F5)
    const reloaded = new MockVerticeApiClient(0);
    const afterRuns = await reloaded.listRuns();
    expect(afterRuns.items.length).toBe(beforeRuns.items.length + 1);
    expect(afterRuns.items[0]?.id).toBe(sim.id);
    expect(afterRuns.items[0]?.mode).toBe("simulation");

    const fetchedDetail = await reloaded.getRun(sim.id);
    expect(fetchedDetail.steps).toHaveLength(sim.steps.length);
  });
});

describe("Execuções /runs e /runs/:id (Etapa 6): trilha auditável, quarentena, reconciliação e exportação JSON", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("enriches listRuns with workflow_version, dynamic pending flags and persists step audit_notes on governed decisions", async () => {
    const runs = (await api.listRuns()).items;
    const r1042 = runs.find((r) => r.id === "run_1042");
    const r1041 = runs.find((r) => r.id === "run_1041");
    const r1040 = runs.find((r) => r.id === "run_1040");

    expect(r1042?.workflow_version).toBe("v1.7-sombra");
    expect(r1042?.has_pending_approval).toBe(true);
    expect(r1041?.has_open_quarantine).toBe(true);
    expect(r1040?.has_uncertain_external_op).toBe(true);

    const quarantines1041 = await api.listQuarantines({ run_id: "run_1041" });
    expect(quarantines1041.items).toHaveLength(1);
    expect(quarantines1041.items[0]?.id).toBe("qtn_301");

    // Resolve quarantine on run_1041 and verify step audit note persists across reload
    await api.resolveQuarantine("qtn_301", {
      idempotency_key: "idem-audit-qtn-301-01",
      action: "discard",
      justification:
        "Itens cadastrados incorretamente pelo fornecedor; aguardando NFe complementar.",
      expected_revision: 1,
    });

    // Reconcile ext_901 on run_1040 and verify remote_ref + note appear in step audit_notes
    await api.reconcileExternalOp("ext_901", {
      idempotency_key: "idem-audit-ext-901-02",
      action: "mark_already_committed",
      remote_ref: "SAP-MIRO-9004412",
      note: "Confirmado lançamento na transação MIR4 pela controladoria.",
    });

    // Reload from localStorage (F5)
    const reloaded = new MockVerticeApiClient(0);
    const updated1041 = await reloaded.getRun("run_1041");
    expect(updated1041.has_open_quarantine).toBe(false);
    const normalizeStep = updated1041.steps.find((s) => s.node_id === "normalize");
    expect(
      normalizeStep?.audit_notes?.some(
        (n) => n.kind === "quarantine" && n.justification?.includes("NFe complementar"),
      ),
    ).toBe(true);

    const updated1040 = await reloaded.getRun("run_1040");
    expect(updated1040.status).toBe("succeeded");
    expect(updated1040.has_uncertain_external_op).toBe(false);
    const terminalStep = updated1040.steps.find((s) => s.node_id === "t_clean_match");
    expect(
      terminalStep?.audit_notes?.some(
        (n) => n.kind === "reconciliation" && n.remote_ref === "SAP-MIRO-9004412",
      ),
    ).toBe(true);
  });

  it("computes completion rate and formats duration without float drift and builds auditable JSON export with mock_prototype: true", async () => {
    // 1 of 7 -> 14.3% (143 tenths), 2 of 8 -> 25.0% (250 tenths)
    expect(computeCompletionRateTenths(0, 0)).toBeNull();
    expect(computeCompletionRateTenths(1, 7)).toBe(143);
    expect(formatTenths(143)).toBe("14,3");
    expect(computeCompletionRateTenths(2, 8)).toBe(250);
    expect(formatDurationMs(420)).toBe("420 ms");
    expect(formatDurationMs(2_310)).toBe("2,3 s");
    expect(formatDurationMs(70_000)).toBe("1 min 10 s");
    expect(formatDurationMs(86_400_000)).toBe("24 h 00 min");
    expect(formatDurationMs(null)).toBe("Em curso");

    const run = await api.getRun("run_1040");
    const extOp = await api.getExternalOp("run_1040");
    const report = buildAuditableRunExportReport({
      run,
      approvals: [],
      quarantines: [],
      externalOp: extOp,
      isMockMode: true,
    });

    expect(report.mock_prototype).toBe(true);
    expect(report.run.id).toBe("run_1040");
    expect(report.steps.length).toBeGreaterThanOrEqual(6);
    expect(report.decisions.external_op?.id).toBe("ext_901");
    expect(report.honesty_notice).toContain("Modo Protótipo (Mocks Locais)");
  });

  it("exports complete prototype snapshot with mock_prototype: true and restores official seed via resetPrototypeStore", async () => {
    const initial = await api.exportPrototypeSnapshot();
    expect(initial.mock_prototype).toBe(true);
    expect(initial.storage_key).toBe(MOCK_STORE_KEY);
    expect(initial.counts.workflows).toBe(4);
    expect(initial.counts.runs).toBe(7);
    expect(initial.counts.uncertain_external_ops).toBe(1);

    await api.createWorkflow({ origin: "blank_assistant", name: "Teste Snapshot" });
    await api.startRun({
      idempotency_key: "idem-snapshot-sim-01",
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Sim Snapshot",
    });

    const mutated = await api.exportPrototypeSnapshot();
    expect(mutated.counts.workflows).toBe(5);
    expect(mutated.counts.runs).toBe(8);
    expect(mutated.data.workflows.some((w) => w.name === "Teste Snapshot")).toBe(true);

    await api.resetPrototypeStore();
    const restored = await api.exportPrototypeSnapshot();
    expect(restored.counts.workflows).toBe(4);
    expect(restored.counts.runs).toBe(7);
    expect(restored.counts.uncertain_external_ops).toBe(1);
    expect(restored.data.workflows.some((w) => w.name === "Teste Snapshot")).toBe(false);
  });
});

describe("Fundação Multi-Tenant e Sessão Visual (Etapa 8 / PROMPT-LV-08)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("isolates workflows, runs, approvals, quarantines and overview metrics strictly per organization", async () => {
    const orgs = await api.listOrganizations();
    expect(orgs.map((o) => o.id)).toEqual([
      "org_atlas_varejo",
      "org_prisma_contabil",
      "org_vanguarda_comercial",
    ]);

    // 1. Default organization: Grupo Atlas Varejo (exact Phase 1 counts)
    const initialSession = await api.getSession();
    expect(initialSession.authenticated).toBe(true);
    if (!initialSession.authenticated) throw new Error("Expected authenticated session");
    expect(initialSession.active_organization.id).toBe("org_atlas_varejo");
    expect((await api.listWorkflows()).items).toHaveLength(4);
    expect((await api.listRuns()).items).toHaveLength(7);
    expect((await api.listApprovals({ status: "pending" })).items).toHaveLength(2);
    expect((await api.listQuarantines()).items).toHaveLength(1);
    await expect(api.getWorkflow("wf_prisma_01")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // 2. Switch to Contabilidade Prisma Ltda.
    const prismaSession = await api.switchOrganization("org_prisma_contabil");
    if (!prismaSession.authenticated) throw new Error("Expected authenticated session");
    expect(prismaSession.active_organization.name).toBe("Contabilidade Prisma Ltda.");
    const prismaWorkflows = (await api.listWorkflows()).items;
    expect(prismaWorkflows).toHaveLength(2);
    expect(prismaWorkflows.map((w) => w.code).sort()).toEqual(["CONT-01", "CONT-02"]);
    expect((await api.listRuns()).items).toHaveLength(2);
    expect((await api.listApprovals({ status: "pending" })).items).toHaveLength(1);
    expect((await api.listQuarantines()).items).toHaveLength(0);
    const prismaOverview = await api.getOperationsOverview({ period: "7d" });
    expect(prismaOverview.human_pending.value).toBe(1);
    await expect(api.getWorkflow("wf_auto_01")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(api.getRun("run_1040")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(api.getExternalOp("ext_901")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // 3. Switch to Vanguarda Comercial B2B (0 pending items -> empty inbox state)
    const vanguardaSession = await api.switchOrganization("org_vanguarda_comercial");
    if (!vanguardaSession.authenticated) throw new Error("Expected authenticated session");
    expect(vanguardaSession.active_organization.segment).toBe("comercial");
    const vanguardaWorkflows = (await api.listWorkflows()).items;
    expect(vanguardaWorkflows).toHaveLength(2);
    expect(vanguardaWorkflows.map((w) => w.code).sort()).toEqual(["COM-01", "COM-02"]);
    expect((await api.listRuns()).items).toHaveLength(2);
    const vanguardaOverview = await api.getOperationsOverview({ period: "7d" });
    expect(vanguardaOverview.human_pending.value).toBe(0);
    expect(vanguardaOverview.queue).toHaveLength(0);
  });

  it("persists organization switch across reload (F5) and safely migrates legacy v2.1.1 store", async () => {
    await api.switchOrganization("org_prisma_contabil");
    const createdInPrisma = await api.createWorkflow({
      origin: "blank_assistant",
      name: "Fechamento Fiscal Trimestral Prisma",
      department: "financeiro_fiscal",
    });

    // Fresh instance simulates browser F5 reload
    const reloaded = new MockVerticeApiClient(0);
    const persistedSession = await reloaded.getSession();
    if (!persistedSession.authenticated) throw new Error("Expected authenticated session");
    expect(persistedSession.active_organization.id).toBe("org_prisma_contabil");
    const prismaWfs = (await reloaded.listWorkflows()).items;
    expect(prismaWfs.some((w) => w.id === createdInPrisma.id)).toBe(true);

    // Switching back to Atlas must not leak Prisma's new workflow
    await reloaded.switchOrganization("org_atlas_varejo");
    const atlasWfs = (await reloaded.listWorkflows()).items;
    expect(atlasWfs.some((w) => w.id === createdInPrisma.id)).toBe(false);
    expect(atlasWfs).toHaveLength(4);

    // Verify safe migration from legacy key vertice_mock_store_v2_1_1
    const snapshotAtlas = await reloaded.exportPrototypeSnapshot();
    const legacyPayload = {
      version: "2.1.1",
      workflows: snapshotAtlas.data.workflows.map((w) =>
        w.id === "wf_auto_01" ? { ...w, name: "AUTO-01 Migrado da v2.1.1" } : w,
      ),
      runs: snapshotAtlas.data.runs,
      approvals: snapshotAtlas.data.approvals,
      quarantine: snapshotAtlas.data.quarantine,
      external_ops: snapshotAtlas.data.external_ops,
      reference_at: "2026-11-29T15:00:00Z",
      activity: [],
    };
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.setItem(LEGACY_MOCK_STORE_KEY, JSON.stringify(legacyPayload));

    const migratedClient = new MockVerticeApiClient(0);
    const migratedAuto01 = await migratedClient.getWorkflow("wf_auto_01");
    expect(migratedAuto01.name).toBe("AUTO-01 Migrado da v2.1.1");
    await migratedClient.switchOrganization("org_prisma_contabil");
    expect((await migratedClient.listWorkflows()).items).toHaveLength(2);
  });

  it("switches demo role with exact integer approval ceiling and persists login/logout state", async () => {
    const managerSession = await api.switchDemoRole("manager");
    if (!managerSession.authenticated) throw new Error("Expected authenticated session");
    expect(managerSession.user.platform_role).toBe("manager");
    expect(managerSession.user.approval_ceiling_cents).toBe(25_000_000);

    const operatorSession = await api.switchDemoRole("operator");
    if (!operatorSession.authenticated) throw new Error("Expected authenticated session");
    expect(operatorSession.user.platform_role).toBe("operator");
    expect(operatorSession.user.approval_ceiling_cents).toBe(1_000_000);

    // Survives reload
    const reloaded = new MockVerticeApiClient(0);
    const reloadedSession = await reloaded.getSession();
    if (!reloadedSession.authenticated) throw new Error("Expected authenticated session");
    expect(reloadedSession.user.platform_role).toBe("operator");

    // Logout & login
    const loggedOut = await reloaded.logout();
    expect(loggedOut).toEqual({ authenticated: false });

    const reloadedAfterLogout = new MockVerticeApiClient(0);
    expect(await reloadedAfterLogout.getSession()).toEqual({ authenticated: false });

    const loggedIn = await reloadedAfterLogout.login("kaua.marins@vertice.ai", "vertice-ceo");
    expect(loggedIn.status).toBe("mfa_enrollment_required");
    if (loggedIn.status === "mfa_required") throw new Error("Expected authenticated session");
    expect(loggedIn.session.authenticated).toBe(true);
    expect(loggedIn.session.user.platform_role).toBe("super_admin");
    expect(loggedIn.session.user.name).toBe("Kauã Marins");
    expect(loggedIn.session.user.approval_ceiling_cents).toBeNull();
    expect(loggedIn.session.ceo_session_unlocked).toBe(true);
  });
});

describe("Central de Integrações Extensível e Conexões Multi-Conta (Etapa 9 / PROMPT-LV-09)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("exposes an extensible catalog with 26+ connectors across all 9 categories and availability tiers", async () => {
    const connectors = await api.listConnectors();
    expect(connectors.length).toBeGreaterThanOrEqual(26);

    const categories = new Set(connectors.map((c) => c.category));
    expect([...categories].sort()).toEqual([
      "communication",
      "crm",
      "data",
      "erp_business",
      "generic_api",
      "google_workspace",
      "marketing_ecommerce",
      "mcp_servers",
      "productivity",
      "support",
    ]);

    const availabilities = new Set(connectors.map((c) => c.availability));
    expect([...availabilities].sort()).toEqual(["available", "beta_preview", "planned"]);

    const sap = await api.getConnector("sap-s4hana");
    expect(sap.name).toBe("SAP S/4HANA");
    expect(sap.capabilities.some((cap) => cap.key === "fetch_po")).toBe(true);

    await expect(api.getConnector("slug-inexistente")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("supports full connection CRUD, multiple accounts per connector, honest test, disconnect/reauthorize and reload persistence", async () => {
    // Seed already includes 1 Google Sheets account on Atlas
    const initialSheets = await api.listConnections("google-sheets");
    expect(initialSheets).toHaveLength(1);

    // Create 2 additional accounts for the same connector (Google Sheets -> OAuth starts pending_authorization)
    const sheetsCompras = await api.createConnection({
      connector_slug: "google-sheets",
      account_label: "Google Sheets · Compras",
      environment: "production",
      scopes: ["spreadsheets.readonly", "spreadsheets.write"],
      config_values: { workspace_domain: "compras.atlasvarejo.com.br" },
    });
    const sheetsFin = await api.createConnection({
      connector_slug: "google-sheets",
      account_label: "Google Sheets · Financeiro",
      environment: "shadow",
      scopes: ["spreadsheets.readonly"],
      config_values: { workspace_domain: "financeiro.atlasvarejo.com.br" },
    });

    expect(sheetsCompras.id).not.toBe(sheetsFin.id);
    expect(sheetsCompras.status).toBe("pending_authorization");

    // Complete OAuth authorization on sheetsFin
    const authorizedFin = await api.reauthorizeConnection(sheetsFin.id);
    expect(authorizedFin.status).toBe("active");

    // Update account label and environment
    const updatedCompras = await api.updateConnection(sheetsCompras.id, {
      account_label: "Google Sheets · Compras Matriz",
      environment: "shadow",
    });
    expect(updatedCompras.account_label).toBe("Google Sheets · Compras Matriz");
    expect(updatedCompras.environment).toBe("shadow");

    // Structured test records timestamp and honest simulation note
    const tested = await api.testConnection(sheetsFin.id);
    expect(tested.ok).toBe(true);
    expect(tested.http_status).toBe(200);
    expect(tested.summary.toLowerCase()).toContain("simulação");

    // Secret masking on API Key connector (never exposes raw secret)
    const restConn = await api.createConnection({
      connector_slug: "custom-rest-api",
      account_label: "TMS Logística · REST",
      environment: "production",
      config_values: {
        base_url: "https://tms.atlasvarejo.interno/api",
        auth_header_name: "Authorization (Bearer)",
        credential_secret: "sk_live_super_secret_9876",
      },
    });
    expect(restConn.config_summary["credential_secret"]).toBe("••••9876");
    expect(restConn.masked_credential_preview).not.toContain("super_secret");

    // Disconnect blocks test until reauthorized
    const disconnected = await api.disconnectConnection(sheetsFin.id);
    expect(disconnected.status).toBe("disabled");
    await expect(api.testConnection(sheetsFin.id)).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 409,
    });

    // Reauthorize restores active with honest note
    const reconnected = await api.reauthorizeConnection(sheetsFin.id);
    expect(reconnected.status).toBe("active");
    expect(reconnected.last_test_note?.toLowerCase()).toContain("simulação");

    // Usage logs for seeded SAP connection (paginated)
    const sapUsage = await api.listConnectionUsage("conn_atlas_sap_01");
    expect(sapUsage.items.length).toBeGreaterThanOrEqual(3);
    expect(
      sapUsage.items.some((u) => u.workflow_code === "AUTO-01" && u.capability_key === "fetch_po"),
    ).toBe(true);

    // Reload persistence (F5)
    const reloaded = new MockVerticeApiClient(0);
    const persistedSheets = await reloaded.listConnections("google-sheets");
    expect(persistedSheets).toHaveLength(3);
    expect(persistedSheets.some((c) => c.account_label === "Google Sheets · Compras Matriz")).toBe(
      true,
    );
    expect(persistedSheets.some((c) => c.account_label === "Google Sheets · Financeiro")).toBe(
      true,
    );
  });

  it("blocks creating connections on planned connectors and enforces required fields", async () => {
    await expect(
      api.createConnection({
        connector_slug: "bigquery",
        account_label: "BigQuery Analytics",
        environment: "shadow",
        config_values: { gcp_project_id: "proj", dataset_id: "ds" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE", status: 409 });

    await expect(
      api.createConnection({
        connector_slug: "sap-s4hana",
        account_label: "SAP sem URL",
        environment: "shadow",
        config_values: {},
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
  });

  it("enforces strict multi-tenant isolation of connections and usage logs across organizations", async () => {
    // Atlas seed: SAP, WMS, SEFAZ/REST, Slack, Google Sheets, MCP · CRM & Atendimento (6 connections)
    const atlasConns = await api.listConnections();
    expect(atlasConns.map((c) => c.connector_slug).sort()).toEqual([
      "custom-rest-api",
      "erp-wms-generico",
      "google-sheets",
      "mcp-server",
      "sap-s4hana",
      "slack",
    ]);

    // Create extra account in Atlas
    const atlasExtra = await api.createConnection({
      connector_slug: "google-sheets",
      account_label: "Google Sheets · Exclusiva Atlas",
      environment: "shadow",
    });

    // Switch to Prisma Contábil -> must NOT see Atlas connections
    await api.switchOrganization("org_prisma_contabil");
    const prismaConns = await api.listConnections();
    expect(prismaConns.map((c) => c.connector_slug).sort()).toEqual([
      "gmail",
      "google-drive",
      "postgresql",
    ]);
    expect(prismaConns.some((c) => c.id === atlasExtra.id)).toBe(false);

    // Cross-tenant mutation/reads must return 404 NOT_FOUND
    await expect(api.testConnection(atlasExtra.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(api.disconnectConnection("conn_atlas_sap_01")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(api.listConnectionUsage("conn_atlas_sap_01")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Switch to Vanguarda Comercial -> sees HubSpot, WhatsApp Business, Slack
    await api.switchOrganization("org_vanguarda_comercial");
    const vanguardaConns = await api.listConnections();
    expect(vanguardaConns.map((c) => c.connector_slug).sort()).toEqual([
      "hubspot",
      "slack",
      "whatsapp-business",
    ]);
  });
});

describe("Provedores de IA (BYOK) e Cofre de Variáveis e Segredos (Etapa 10 / PROMPT-LV-10)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("seeds all 6 AI provider kinds per org, enforces integer cents and marks local_self_hosted as planned_local", async () => {
    const providers = await api.listAiProviders();
    expect(providers.map((p) => p.kind).sort()).toEqual([
      "anthropic",
      "deepseek",
      "google_gemini",
      "local_self_hosted",
      "openai",
      "openrouter",
    ]);

    const local = providers.find((p) => p.kind === "local_self_hosted")!;
    expect(local.status).toBe("planned_local");

    for (const p of providers) {
      expect(Number.isInteger(p.monthly_budget_cents)).toBe(true);
      expect(Number.isInteger(p.estimated_spend_cents)).toBe(true);
      expect(Number.isInteger(p.monthly_token_limit)).toBe(true);
      for (const m of p.available_models) {
        expect(Number.isInteger(m.input_cost_per_1m_cents)).toBe(true);
        expect(Number.isInteger(m.output_cost_per_1m_cents)).toBe(true);
      }
    }

    // Float values in integer cent fields must be rejected
    const openai = providers.find((p) => p.kind === "openai")!;
    await expect(
      api.upsertAiProvider({
        id: openai.id,
        kind: "openai",
        display_name: "OpenAI",
        monthly_budget_cents: 1234.56,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Local self-hosted blocks BYOK keys and default promotion
    await expect(
      api.addAiProviderKey(local.id, {
        label: "Chave local",
        raw_key: "local-secret-1234",
        scope: "organization",
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE", status: 409 });
    await expect(api.setDefaultAiModel(local.id, "llama-3.3-70b-instruct")).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 409,
    });

    // Exact integer threshold helpers (zero float)
    expect(parseBrlToCents("8.000,50")).toBe(800_050);
    expect(parseBrlToCents("2500")).toBe(250_000);
    expect(computeUsagePercentInt(385_000, 450_000)).toBe(85);
    expect(getBudgetThresholdTone(359_999, 450_000)).toBe("ok");
    expect(getBudgetThresholdTone(360_000, 450_000)).toBe("warning");
    expect(getBudgetThresholdTone(450_000, 450_000)).toBe("danger");
  });

  it("manages multiple masked API keys, local format validation (UI-HONESTY-01), revocation audit history and default model switch with reload persistence", async () => {
    const rawSecret = "sk-proj-super-secret-value-77aa";
    const updated = await api.addAiProviderKey("aip_atlas_openai", {
      label: "Chave Compras BYOK",
      raw_key: rawSecret,
      scope: "workflow_override",
      monthly_budget_cents: 250_000,
    });

    const addedKey = updated.keys.find((k) => k.label === "Chave Compras BYOK")!;
    expect(addedKey).toBeTruthy();
    expect(addedKey.masked_key).toBe("sk-proj-••••77aa");
    expect(addedKey.status).toBe("active");
    expect(addedKey.monthly_budget_cents).toBe(250_000);

    // Ensure raw secret never leaks into localStorage
    const rawStoreJson = window.localStorage.getItem(MOCK_STORE_KEY) ?? "";
    expect(rawStoreJson).not.toContain(rawSecret);

    // Validate format locally (UI-HONESTY-01)
    const validation = await api.validateAiKeyFormat("aip_atlas_openai", addedKey.id);
    expect(validation.format_valid).toBe(true);
    expect(validation.checked_at).toBeTruthy();
    expect(validation.message).toContain("Verificação apenas de formato local");

    // Revoke key preserves audit record with status 'revoked'
    const afterRevoke = await api.revokeAiProviderKey("aip_atlas_openai", addedKey.id);
    const revokedRecord = afterRevoke.keys.find((k) => k.id === addedKey.id)!;
    expect(revokedRecord.status).toBe("revoked");

    // Switch organization default model to Anthropic claude-3-7-sonnet
    const newDefault = await api.setDefaultAiModel("aip_atlas_anthropic", "claude-3-7-sonnet");
    expect(newDefault.is_default_provider).toBe(true);
    expect(newDefault.default_model_id).toBe("claude-3-7-sonnet");

    // Save reordered fallback policy
    const savedPolicy = await api.saveAiFallbackPolicy({
      enabled: true,
      trigger_on: ["rate_limit_429", "timeout"],
      ordered_chain: [
        { provider_id: "aip_atlas_anthropic", model_id: "claude-3-7-sonnet" },
        { provider_id: "aip_atlas_gemini", model_id: "gemini-2.5-pro" },
        { provider_id: "aip_atlas_openai", model_id: "gpt-4.1" },
      ],
    });
    expect(savedPolicy.ordered_chain[0]?.provider_id).toBe("aip_atlas_anthropic");

    // Simulate F5 reload
    const reloaded = new MockVerticeApiClient(0);
    const reloadedProviders = await reloaded.listAiProviders();
    expect(reloadedProviders.find((p) => p.id === "aip_atlas_anthropic")?.is_default_provider).toBe(
      true,
    );
    expect(reloadedProviders.find((p) => p.id === "aip_atlas_openai")?.is_default_provider).toBe(
      false,
    );
    expect(
      reloadedProviders
        .find((p) => p.id === "aip_atlas_openai")
        ?.keys.find((k) => k.id === addedKey.id)?.status,
    ).toBe("revoked");

    const reloadedPolicy = await reloaded.getAiFallbackPolicy();
    expect(reloadedPolicy.trigger_on).toEqual(["rate_limit_429", "timeout"]);
    expect(reloadedPolicy.ordered_chain.map((c) => c.provider_id)).toEqual([
      "aip_atlas_anthropic",
      "aip_atlas_gemini",
      "aip_atlas_openai",
    ]);
  });

  it("validates variable keys, masks secrets, filters by environment and isolates strictly per organization", async () => {
    // Reject invalid key format
    await expect(
      api.upsertVariable({
        key: "chave-invalida",
        value: "123",
        is_secret: false,
        environment: "production",
        description: "Invalida",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Create variable and secret in Atlas
    const createdVar = await api.upsertVariable({
      key: "MINHA_VAR",
      value: "42000",
      is_secret: false,
      environment: "shadow",
      description: "Variável de teste em modo sombra",
    });
    expect(createdVar.key).toBe("MINHA_VAR");
    expect(createdVar.value_preview).toBe("42000");

    const rawSecretVal = "segredo-super-confidencial-999";
    const createdSecret = await api.upsertVariable({
      key: "TOKEN_ERP_SECRETO",
      value: rawSecretVal,
      is_secret: true,
      environment: "production",
      description: "Token secreto ERP",
    });
    expect(createdSecret.is_secret).toBe(true);
    expect(createdSecret.value_preview).toBe("••••••••");
    expect(window.localStorage.getItem(MOCK_STORE_KEY) ?? "").not.toContain(rawSecretVal);

    // Filter by environment
    const shadowVars = await api.listVariables("shadow");
    expect(shadowVars.some((v) => v.key === "MINHA_VAR")).toBe(true);
    expect(shadowVars.some((v) => v.key === "TOKEN_ERP_SECRETO")).toBe(false);

    // Multi-tenant isolation: switching to Prisma must NOT expose Atlas providers or variables
    await api.switchOrganization("org_prisma_contabil");
    const prismaVars = await api.listVariables();
    expect(prismaVars.some((v) => v.key === "MINHA_VAR")).toBe(false);
    expect(prismaVars.some((v) => v.key === "EMAIL_FISCAL_PRISMA")).toBe(true);

    // Cross-tenant delete/mutations must fail with 404
    await expect(api.deleteVariable(createdVar.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(api.setDefaultAiModel("aip_atlas_openai", "gpt-4.1")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Switch back to Atlas, delete createdVar, and confirm persistence across reload
    await api.switchOrganization("org_atlas_varejo");
    await api.deleteVariable(createdVar.id);

    const reloaded = new MockVerticeApiClient(0);
    const atlasVarsAfter = await reloaded.listVariables();
    expect(atlasVarsAfter.some((v) => v.key === "MINHA_VAR")).toBe(false);
    expect(atlasVarsAfter.some((v) => v.key === "TOKEN_ERP_SECRETO")).toBe(true);
  });
});

describe("Estúdio de Agentes de IA, Ferramentas, Orquestração Multi-Agente e Playground (Etapa 11 / PROMPT-LV-11)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("seeds realistic agents per organization and enforces strict multi-tenant isolation", async () => {
    // Atlas Varejo: AGT-01 (specialist), AGT-02 (specialist), AGT-03 (coordinator delegating to AGT-01 & AGT-02)
    const atlasAgentsPage = await api.listAgents();
    const atlasAgents = atlasAgentsPage.items;
    expect(atlasAgents.map((a) => a.code).sort()).toEqual(["AGT-01", "AGT-02", "AGT-03"]);
    const coordAtlas = atlasAgents.find((a) => a.code === "AGT-03")!;
    expect(coordAtlas.role_kind).toBe("coordinator");
    expect(coordAtlas.delegated_agent_ids).toEqual(["agt_atlas_01", "agt_atlas_02"]);
    expect(coordAtlas.provider_id).toBeNull();
    expect(coordAtlas.model_id).toBeNull();

    // All numeric budgets and temperatures must be exact integers (zero float)
    for (const agtSummary of atlasAgents) {
      expect(Number.isInteger(agtSummary.temperature_tenths)).toBe(true);
      const agtDetail = await api.getAgent(agtSummary.id);
      expect(Number.isInteger(agtDetail.memory_config.max_cost_per_run_cents)).toBe(true);
      expect(Number.isInteger(agtDetail.memory_config.max_tokens_per_run)).toBe(true);
    }

    // Switch to Contabilidade Prisma Ltda. -> sees AGT-01 Auditor & AGT-02 Classificador
    await api.switchOrganization("org_prisma_contabil");
    const prismaAgents = (await api.listAgents()).items;
    expect(prismaAgents.map((a) => a.name).sort()).toEqual([
      "Auditor de Documentos Fiscais",
      "Classificador Contábil",
    ]);

    // Cross-tenant reads/mutations/playground must fail with 404 NOT_FOUND
    await expect(api.getAgent("agt_atlas_01")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(api.duplicateAgent("agt_atlas_01")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(
      api.runAgentPlayground("agt_atlas_01", "Teste cross-tenant"),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Switch to Vanguarda Comercial B2B -> sees Qualificador B2B + Coordenador Comercial
    await api.switchOrganization("org_vanguarda_comercial");
    const vanguardaAgents = (await api.listAgents()).items;
    expect(vanguardaAgents.map((a) => a.name).sort()).toEqual([
      "Coordenador Comercial",
      "Qualificador de Leads B2B",
    ]);
    expect(vanguardaAgents.find((a) => a.role_kind === "coordinator")?.delegated_agent_ids).toEqual(
      ["agt_vanguarda_01"],
    );
  });

  it("supports natural-language creation, CRUD, optimistic locking (409 REVISION_CONFLICT), versioning/restore, duplication and reload persistence", async () => {
    // 1. Create via natural language -> synthesizes instructions, tone, and compatible org tools
    const createdNl = await api.createAgent({
      natural_language_prompt:
        "Auditar divergências de NFe contra pedidos no SAP e conferência no WMS, exigindo aprovação humana em glosas.",
    });
    expect(createdNl.code).toBe("AGT-04");
    expect(createdNl.status).toBe("draft");
    expect(createdNl.revision).toBe(1);
    expect((await api.listAgentVersions(createdNl.id)).items).toHaveLength(1);
    expect(createdNl.instructions).toContain("Auditar divergências de NFe");
    expect(createdNl.tool_bindings.length).toBeGreaterThanOrEqual(1);

    // Reject float temperature_tenths and float max_cost_per_run_cents
    await expect(
      api.updateAgent(createdNl.id, {
        expected_revision: 1,
        temperature_tenths: 2.5,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    await expect(
      api.updateAgent(createdNl.id, {
        expected_revision: 1,
        memory_config: {
          ...createdNl.memory_config,
          max_cost_per_run_cents: 12.75,
        },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // 2. Update agent with valid expected_revision -> increments revision and appends version snapshot
    const v2 = await api.updateAgent(createdNl.id, {
      expected_revision: 1,
      version_summary: "Upgrade para Claude Sonnet 4 e instruções refinadas",
      instructions: "Instruções revisadas v2: validar NCM, CFOP e preço exato em centavos.",
      provider_id: "aip_atlas_anthropic",
      model_id: "claude-sonnet-4",
      status: "shadow",
      temperature_tenths: 1,
    });
    expect(v2.revision).toBe(2);
    expect(v2.status).toBe("shadow");
    expect(v2.model_id).toBe("claude-sonnet-4");
    const v2Versions = await api.listAgentVersions(createdNl.id);
    expect(v2Versions.items).toHaveLength(2);
    expect(v2Versions.items[0]?.version).toBe(2);
    expect(v2Versions.items[0]?.model_id).toBe("claude-sonnet-4");

    // 3. Optimistic concurrency: stale expected_revision must fail with 409 REVISION_CONFLICT
    await expect(
      api.updateAgent(createdNl.id, {
        expected_revision: 1,
        instructions: "Tentativa obsoleta",
      }),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT", status: 409 });

    // 4. Restore version 1 -> reverts instructions/model and increments revision to r3
    const restored = await api.restoreAgentVersion(createdNl.id, 1);
    expect(restored.revision).toBe(3);
    expect(restored.instructions).toBe(createdNl.instructions);
    expect(restored.provider_id).toBeNull();
    expect(restored.model_id).toBeNull();
    const restoredVersions = await api.listAgentVersions(createdNl.id);
    expect(restoredVersions.items).toHaveLength(3);
    expect(restoredVersions.items[0]?.summary).toContain("Restaurada versão v1");

    // 5. Duplicate agent -> creates AGT-05 in draft r1 with clean workflow usage
    const duplicated = await api.duplicateAgent("agt_atlas_01");
    expect(duplicated.code).toBe("AGT-05");
    expect(duplicated.name).toBe("Analista Fiscal 3-Way Match (cópia)");
    expect(duplicated.status).toBe("draft");
    expect(duplicated.revision).toBe(1);
    expect(duplicated.linked_workflows).toEqual([]);

    // 6. Playground simulation on coordinator returns simulated delegation + tool calls + integer metrics
    const coordPlayground = await api.runAgentPlayground(
      "agt_atlas_03",
      "Verifique impacto cruzado entre NFe retida na doca e risco de ruptura Curva A hoje.",
    );
    expect(coordPlayground.role).toBe("assistant");
    expect(coordPlayground.content).toContain("Simulação visual de interface");
    expect(coordPlayground.simulated_delegation?.length).toBe(2);
    expect(coordPlayground.simulated_tool_calls?.length).toBe(2);
    expect(coordPlayground.would_pause_for_approval).toBe(true);
    expect(Number.isInteger(coordPlayground.estimated_tokens)).toBe(true);
    expect(Number.isInteger(coordPlayground.estimated_cost_cents)).toBe(true);

    // 7. Survives reload (F5)
    const reloaded = new MockVerticeApiClient(0);
    const reloadedAgent = await reloaded.getAgent(createdNl.id);
    expect(reloadedAgent.revision).toBe(3);
    expect((await reloaded.listAgentVersions(createdNl.id)).items).toHaveLength(3);
    const allAfterReload = (await reloaded.listAgents()).items;
    expect(allAfterReload.some((a) => a.id === duplicated.id)).toBe(true);
  });
});

describe("Equipe, Departamentos Dinâmicos, RBAC, SoD, Freeze Windows e Segurança (Etapa 13 / PROMPT-LV-13)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("manages dynamic departments and teams per organization, blocks deleting departments used by workflows, and persists across reload", async () => {
    const initialDepts = await api.listDepartments();
    expect(initialDepts.map((d) => d.slug)).toEqual([
      "financeiro_fiscal",
      "compras",
      "operacoes",
      "comercial",
    ]);

    // Create custom department "Prevenção de Perdas"
    const created = await api.upsertDepartment({
      name: "Prevenção de Perdas",
      color_hint: "amber",
      manager_member_id: "mem_atlas_002",
    });
    expect(created.slug).toBe("prevencao_de_perdas");
    expect(created.organization_id).toBe("org_atlas_varejo");

    // Create a team inside the new department
    const createdTeam = await api.upsertTeam({
      department_id: created.id,
      name: "Auditoria de Loja",
      member_ids: ["mem_atlas_002", "mem_atlas_003"],
    });
    expect(createdTeam.name).toBe("Auditoria de Loja");
    expect(createdTeam.member_ids).toEqual(["mem_atlas_002", "mem_atlas_003"]);

    // Deleting a department referenced by existing workflows fails with 409 DEPENDENCY_CONFLICT
    const finDept = initialDepts.find((d) => d.slug === "financeiro_fiscal")!;
    await expect(api.deleteDepartment(finDept.id)).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: expect.arrayContaining([
          expect.objectContaining({ type: "workflow" }),
        ]),
      },
    });

    // Multi-tenant isolation: Prisma does not see Atlas's custom department
    await api.switchOrganization("org_prisma_contabil");
    const prismaDepts = await api.listDepartments();
    expect(prismaDepts.some((d) => d.slug === "prevencao_de_perdas")).toBe(false);

    // Reload and switch back to Atlas -> custom department & team survive F5
    const reloaded = new MockVerticeApiClient(0);
    await reloaded.switchOrganization("org_atlas_varejo");
    expect((await reloaded.listDepartments()).some((d) => d.slug === "prevencao_de_perdas")).toBe(
      true,
    );
    expect((await reloaded.listTeams()).some((t) => t.id === createdTeam.id)).toBe(true);

    // Deleting unused custom department succeeds
    await reloaded.deleteDepartment(created.id);
    expect((await reloaded.listDepartments()).some((d) => d.id === created.id)).toBe(false);
  });

  it("invites members with integer cents ceiling and invite token, updates vacation delegate, toggles status, and validates inputs", async () => {
    const roles = await api.listRoles();
    const operatorRole = roles.find((r) => r.base_role === "operator" && r.is_system)!;
    expect(operatorRole.default_approval_ceiling_cents).toBe(1_000_000);

    // Invalid email rejected
    await expect(
      api.inviteMember({
        name: "Usuário Teste",
        email: "email-invalido",
        role_id: operatorRole.id,
        department_ids: ["dept_atlas_fin"],
        approval_ceiling_cents: 1_000_000,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Float ceiling rejected
    await expect(
      api.inviteMember({
        name: "Usuário Float",
        email: "float@atlasvarejo.com.br",
        role_id: operatorRole.id,
        department_ids: ["dept_atlas_fin"],
        approval_ceiling_cents: 100.5,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Valid invite creates invited member with copyable invite_token
    const invited = await api.inviteMember({
      name: "Beatriz Vasconcelos",
      email: "beatriz.vasconcelos@atlasvarejo.com.br",
      role_id: operatorRole.id,
      department_ids: ["dept_atlas_fin"],
      approval_ceiling_cents: 1_500_000,
      delegate_member_id: "mem_atlas_002",
    });
    expect(invited.status).toBe("invited");
    expect(invited.approval_ceiling_cents).toBe(1_500_000);
    expect(invited.delegate_member_id).toBe("mem_atlas_002");
    expect(invited.invite_token).toBeTruthy();

    // Update member ceiling & toggle disabled -> invited
    const updated = await api.updateMember(invited.id, {
      approval_ceiling_cents: 3_000_000,
      mfa_enabled: true,
    });
    expect(updated.approval_ceiling_cents).toBe(3_000_000);
    expect(updated.mfa_enabled).toBe(true);

    const disabled = await api.toggleMemberStatus(invited.id);
    expect(disabled.status).toBe("disabled");

    const reactivated = await api.toggleMemberStatus(invited.id);
    expect(reactivated.status).toBe("invited");

    // Survives reload
    const reloaded = new MockVerticeApiClient(0);
    const persisted = (await reloaded.listMembers()).items.find((m) => m.id === invited.id);
    expect(persisted?.approval_ceiling_cents).toBe(3_000_000);
  });

  it("creates custom RBAC roles, manages Freeze Windows with date validation, and persists Org Security Settings (MFA/SSO/SoD)", async () => {
    // 1. Custom RBAC role
    const customRole = await api.upsertRole({
      name: "Controller de Compras",
      base_role: "manager",
      permissions: ["inbox.view", "approvals.decide", "workflows.view", "runs.view"],
      default_approval_ceiling_cents: 7_500_000,
    });
    expect(customRole.is_system).toBe(false);
    expect(customRole.default_approval_ceiling_cents).toBe(7_500_000);

    // 2. Freeze window validation (ends_at <= starts_at fails)
    await expect(
      api.upsertFreezeWindow({
        title: "Janela Inválida",
        reason: "Teste de validação",
        starts_at: "2027-02-10T10:00:00Z",
        ends_at: "2027-02-10T09:00:00Z",
        scope: "all_production",
        active: true,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    const createdFreeze = await api.upsertFreezeWindow({
      title: "Black Friday Congelamento",
      reason: "Estabilidade total durante pico de pedidos",
      starts_at: "2026-11-25T00:00:00Z",
      ends_at: "2026-11-30T23:59:00Z",
      scope: "all_production",
      active: true,
    });
    expect(createdFreeze.title).toBe("Black Friday Congelamento");

    // 3. Org Security Settings (MFA/SSO/SoD)
    const savedSec = await api.saveOrgSecuritySettings({
      sod_enforced: true,
      mfa_policy: "required_all",
      sso_enabled: true,
      sso_provider: "okta",
      sso_domain: "atlasvarejo.com.br",
      session_timeout_minutes: 240,
    });
    expect(savedSec.sod_enforced).toBe(true);
    expect(savedSec.mfa_policy).toBe("required_all");
    expect(savedSec.sso_provider).toBe("okta");

    // Reload persistence
    const reloaded = new MockVerticeApiClient(0);
    expect((await reloaded.listRoles()).some((r) => r.name === "Controller de Compras")).toBe(true);
    expect((await reloaded.listFreezeWindows()).some((f) => f.id === createdFreeze.id)).toBe(true);
    const reloadedSec = await reloaded.getOrgSecuritySettings();
    expect(reloadedSec.sod_enforced).toBe(true);
    expect(reloadedSec.sso_domain).toBe("atlasvarejo.com.br");

    await reloaded.deleteFreezeWindow(createdFreeze.id);
    expect((await reloaded.listFreezeWindows()).some((f) => f.id === createdFreeze.id)).toBe(false);
  });
});

describe("Templates Multi-Segmento, Central de Notificações e Consumo/Plano (Etapa 14 / PROMPT-LV-14)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("lists 12+ multi-segment templates, filters by kind/segment and installs both workflow and agent templates with reload persistence", async () => {
    const allTemplates = await api.listTemplates();
    expect(allTemplates.length).toBeGreaterThanOrEqual(12);

    const segments = new Set(allTemplates.map((t) => t.segment));
    expect([...segments].sort()).toEqual([
      "comercial",
      "contabil",
      "financeiro",
      "operacoes",
      "varejo",
    ]);

    const contabilWorkflows = await api.listTemplates("workflow", "contabil");
    expect(contabilWorkflows.length).toBeGreaterThanOrEqual(2);
    expect(contabilWorkflows.every((t) => t.kind === "workflow" && t.segment === "contabil")).toBe(
      true,
    );

    const agentsOnly = await api.listTemplates("agent");
    expect(agentsOnly.length).toBeGreaterThanOrEqual(3);
    expect(agentsOnly.every((t) => t.kind === "agent")).toBe(true);

    // Install a contabil workflow template
    const wfResult = await api.installTemplate("tpl_contabil_triagem_nfe");
    expect(wfResult.kind).toBe("workflow");
    if (wfResult.kind === "workflow") {
      expect(wfResult.workflow.status).toBe("draft_only");
      expect(wfResult.workflow.name).toContain("Triagem e Extração de NFe/NFS-e");
      expect(wfResult.workflow.graph.nodes.length).toBeGreaterThanOrEqual(6);
      expect(wfResult.target_route).toBe(`/flows/${wfResult.workflow.id}`);
    }

    // Install a comercial agent template
    const agtResult = await api.installTemplate("tpl_comercial_agente_b2b");
    expect(agtResult.kind).toBe("agent");
    if (agtResult.kind === "agent") {
      expect(agtResult.agent.status).toBe("draft");
      expect(agtResult.agent.name).toBe("Agente Qualificador B2B");
      expect(agtResult.target_route).toBe(`/agents/${agtResult.agent.id}`);
    }

    // Reload persistence (F5)
    const reloaded = new MockVerticeApiClient(0);
    const workflowsAfter = (await reloaded.listWorkflows()).items;
    const agentsAfter = (await reloaded.listAgents()).items;
    expect(workflowsAfter.some((w) => w.id === wfResult.created_id)).toBe(true);
    expect(agentsAfter.some((a) => a.id === agtResult.created_id)).toBe(true);

    // Multi-tenant isolation: switching to Prisma must not leak Atlas installed workflow/agent
    await reloaded.switchOrganization("org_prisma_contabil");
    expect((await reloaded.listWorkflows()).items.some((w) => w.id === wfResult.created_id)).toBe(
      false,
    );
    expect((await reloaded.listAgents()).items.some((a) => a.id === agtResult.created_id)).toBe(
      false,
    );

    // Unknown template throws 404
    await expect(api.installTemplate("tpl_inexistente")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("derives dynamic notifications per org, persists single and bulk read states across reload", async () => {
    const initial = (await api.listNotifications()).items;
    expect(initial.length).toBeGreaterThanOrEqual(4);
    expect(initial.some((n) => n.kind === "reconciliation" && n.severity === "critical")).toBe(
      true,
    );
    expect(initial.some((n) => n.kind === "approval_sla")).toBe(true);
    expect(initial.some((n) => n.kind === "quarantine")).toBe(true);
    expect(initial.some((n) => n.kind === "quota_alert" && n.target_route === "/billing")).toBe(
      true,
    );
    expect(initial.every((n) => n.read === false)).toBe(true);

    // Mark single notification as read
    const firstId = initial[0]!.id;
    const marked = await api.markNotificationRead(firstId);
    expect(marked.read).toBe(true);

    const afterOne = (await api.listNotifications()).items;
    expect(afterOne.find((n) => n.id === firstId)?.read).toBe(true);
    expect(afterOne.filter((n) => !n.read).length).toBe(initial.length - 1);

    // Survives F5 reload
    const reloaded = new MockVerticeApiClient(0);
    expect((await reloaded.listNotifications()).items.find((n) => n.id === firstId)?.read).toBe(
      true,
    );

    // Mark all as read
    const afterAll = await reloaded.markAllNotificationsRead();
    expect(afterAll.every((n) => n.read === true)).toBe(true);

    const reloadedAgain = new MockVerticeApiClient(0);
    expect((await reloadedAgain.listNotifications()).items.every((n) => n.read === true)).toBe(
      true,
    );
  });

  it("computes exact integer usage/cost breakdown (zero float) and simulates plan change with quota update across reload", async () => {
    const usage = await api.getOrganizationUsage();
    expect(usage.organization_id).toBe("org_atlas_varejo");
    expect(usage.plan).toBe("enterprise");
    expect(usage.runs_limit).toBe(25_000);
    expect(usage.ai_budget_cents).toBe(1_500_000);

    // Exact integer checks (zero float)
    expect(Number.isInteger(usage.runs_month)).toBe(true);
    expect(Number.isInteger(usage.ai_tokens_used)).toBe(true);
    expect(Number.isInteger(usage.ai_cost_cents_month)).toBe(true);
    expect(Number.isInteger(usage.ai_budget_cents)).toBe(true);
    expect(Number.isInteger(usage.active_flows)).toBe(true);
    expect(Number.isInteger(usage.flows_limit)).toBe(true);
    expect(Number.isInteger(usage.active_agents)).toBe(true);
    expect(Number.isInteger(usage.agents_limit)).toBe(true);

    // Department & user sums reconcile exactly to org totals
    const deptRunsSum = usage.by_department.reduce((a, d) => a + d.runs, 0);
    const deptSpendSum = usage.by_department.reduce((a, d) => a + d.ai_spend_cents, 0);
    expect(deptRunsSum).toBe(usage.runs_month);
    expect(deptSpendSum).toBe(usage.ai_cost_cents_month);

    const userSpendSum = usage.by_user.reduce((a, u) => a + u.ai_spend_cents, 0);
    expect(userSpendSum).toBe(usage.ai_cost_cents_month);
    expect(usage.invoices.length).toBeGreaterThanOrEqual(3);
    expect(usage.invoices.every((inv) => Number.isInteger(inv.amount_cents))).toBe(true);

    // Simulate plan downgrade to Starter -> updates limits immediately
    const updatedOrg = await api.requestPlanChangeDemo("starter");
    expect(updatedOrg.plan).toBe("starter");
    expect(updatedOrg.monthly_run_limit).toBe(3_000);
    expect(updatedOrg.monthly_ai_budget_cents).toBe(250_000);

    const reloaded = new MockVerticeApiClient(0);
    const usageAfter = await reloaded.getOrganizationUsage();
    expect(usageAfter.plan).toBe("starter");
    expect(usageAfter.runs_limit).toBe(3_000);
    expect(usageAfter.ai_budget_cents).toBe(250_000);
    expect(usageAfter.members_limit).toBe(5);
    expect(usageAfter.flows_limit).toBe(5);
  });
});

describe("Console Super Admin Multi-Tenant (Etapa 15 / PROMPT-LV-15)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("creates new organizations with segment-specific departments, initial org_admin, immediate session availability and reload persistence", async () => {
    await api.switchDemoRole("super_admin");

    // Reject float AI budget and invalid CNPJ
    await expect(
      api.createOrganization({
        idempotency_key: "idem-org-float-budget-01",
        name: "Empresa Float Ltda.",
        slug: "empresa-float",
        segment: "varejo",
        cnpj: "12.345.678/0001-90",
        plan: "growth",
        admin_name: "Ana Paula",
        admin_email: "ana@float.com.br",
        monthly_run_limit: 10_000,
        monthly_ai_budget_cents: 1234.56,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    await expect(
      api.createOrganization({
        idempotency_key: "idem-org-short-cnpj-02",
        name: "Empresa CNPJ Curto",
        slug: "empresa-cnpj-curto",
        segment: "varejo",
        cnpj: "1234",
        plan: "starter",
        admin_name: "Ana Paula",
        admin_email: "ana@curto.com.br",
        monthly_run_limit: 3_000,
        monthly_ai_budget_cents: 250_000,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });

    // Create Varejo organization
    const varejoOrg = await api.createOrganization({
      idempotency_key: "idem-org-varejo-ok-03",
      name: "Supermercados Horizonte",
      slug: "supermercados-horizonte",
      segment: "varejo",
      cnpj: "12345678000190",
      plan: "growth",
      admin_name: "Carlos Eduardo",
      admin_email: "carlos@horizonte.com.br",
      monthly_run_limit: 12_000,
      monthly_ai_budget_cents: 750_000,
    });
    expect(varejoOrg.cnpj).toBe("12.345.678/0001-90");
    expect(varejoOrg.status).toBe("active");
    expect(varejoOrg.monthly_run_limit).toBe(12_000);
    expect(varejoOrg.monthly_ai_budget_cents).toBe(750_000);

    // Create Contabil organization
    const contabilOrg = await api.createOrganization({
      idempotency_key: "idem-org-contabil-ok-04",
      name: "Escritório Ápice Contábil",
      slug: "apice-contabil",
      segment: "contabil",
      cnpj: "98.765.432/0001-10",
      plan: "starter",
      admin_name: "Juliana Prado",
      admin_email: "juliana@apicecontabil.com.br",
      monthly_run_limit: 4_000,
      monthly_ai_budget_cents: 300_000,
    });

    // Both appear immediately in available_organizations
    const session = await api.getSession();
    if (!session.authenticated) throw new Error("Expected authenticated session");
    expect(session.available_organizations.some((o) => o.id === varejoOrg.id)).toBe(true);
    expect(session.available_organizations.some((o) => o.id === contabilOrg.id)).toBe(true);

    // Switch into Supermercados Horizonte -> verify Varejo departments & initial org_admin
    await api.switchOrganization(varejoOrg.id);
    const varejoDepts = await api.listDepartments();
    expect(varejoDepts.map((d) => d.name)).toEqual(["Compras", "Prevenção de Perdas", "Operações"]);
    const varejoMembers = (await api.listMembers()).items;
    expect(varejoMembers).toHaveLength(1);
    expect(varejoMembers[0]?.platform_role).toBe("org_admin");
    expect(varejoMembers[0]?.email).toBe("carlos@horizonte.com.br");
    expect((await api.listWorkflows()).items).toHaveLength(0);

    // Switch into Escritório Ápice Contábil -> verify Contábil departments
    await api.switchOrganization(contabilOrg.id);
    const contabilDepts = await api.listDepartments();
    expect(contabilDepts.map((d) => d.name)).toEqual(["Fiscal", "Contábil", "Folha"]);

    // Survives F5 reload
    const reloaded = new MockVerticeApiClient(0);
    const reloadedOrgs = await reloaded.listOrganizations();
    expect(reloadedOrgs.some((o) => o.id === varejoOrg.id)).toBe(true);
    expect(reloadedOrgs.some((o) => o.id === contabilOrg.id)).toBe(true);
  });

  it("updates organization limits/plan/status, computes exact integer platform overview, updates global connector availability and resolves support tickets with persistence", async () => {
    await api.switchDemoRole("super_admin");

    const overviewBefore = await api.getPlatformOverview();
    expect(overviewBefore.total_organizations).toBe(3);
    expect(overviewBefore.active_organizations).toBe(2);
    expect(overviewBefore.trial_organizations).toBe(1);
    expect(overviewBefore.suspended_organizations).toBe(0);
    expect(Number.isInteger(overviewBefore.total_runs_30d)).toBe(true);
    expect(Number.isInteger(overviewBefore.total_ai_spend_cents)).toBe(true);
    expect(overviewBefore.open_reconciliations_global).toBe(1);
    expect(overviewBefore.open_support_tickets).toBe(3);

    // Update limits and suspend Vanguarda
    const updatedVanguarda = await api.updateOrganizationAdmin("org_vanguarda_comercial", {
      status: "suspended",
      plan: "growth",
      monthly_run_limit: 8_500,
      monthly_ai_budget_cents: 500_000,
    });
    expect(updatedVanguarda.status).toBe("suspended");
    expect(updatedVanguarda.plan).toBe("growth");
    expect(updatedVanguarda.monthly_run_limit).toBe(8_500);
    expect(updatedVanguarda.monthly_ai_budget_cents).toBe(500_000);

    const overviewAfterSuspend = await api.getPlatformOverview();
    expect(overviewAfterSuspend.suspended_organizations).toBe(1);
    expect(overviewAfterSuspend.trial_organizations).toBe(0);

    // Global connector availability update: promote bigquery from 'planned' to 'beta_preview'
    const beforeBq = await api.getConnector("bigquery");
    expect(beforeBq.availability).toBe("planned");

    const updatedBq = await api.updateGlobalConnectorAvailability("bigquery", "beta_preview");
    expect(updatedBq.availability).toBe("beta_preview");

    // Reflects across all organizations (e.g. switching to Prisma Contábil)
    await api.switchOrganization("org_prisma_contabil");
    const prismaConnectors = await api.listConnectors();
    expect(prismaConnectors.find((c) => c.slug === "bigquery")?.availability).toBe("beta_preview");

    // Support tickets: assume and resolve
    const ticketsBefore = await api.listGlobalSupportTickets();
    const openTicket = ticketsBefore.find((t) => t.status === "open")!;
    expect(openTicket).toBeTruthy();

    const assumed = await api.resolveSupportTicket(openTicket.id, "in_progress");
    expect(assumed.status).toBe("in_progress");

    const resolved = await api.resolveSupportTicket(openTicket.id);
    expect(resolved.status).toBe("resolved");

    // Reload persistence (F5)
    const reloaded = new MockVerticeApiClient(0);
    const reloadedOverview = await reloaded.getPlatformOverview();
    expect(reloadedOverview.suspended_organizations).toBe(1);
    expect(reloadedOverview.open_support_tickets).toBe(2);
    expect((await reloaded.getConnector("bigquery")).availability).toBe("beta_preview");

    const details = await reloaded.getPlatformAdminDetails();
    expect(details.audit_logs.length).toBeGreaterThanOrEqual(4);
    expect(details.connector_active_orgs["sap-s4hana"]).toBe(1);
    expect(details.connector_active_orgs["slack"]).toBe(2);
  });

  describe("Contrato v2, Paginação por Cursor, Cotas/Entitlements & Integrações Dinâmicas (Etapa 19 / PROMPT-LV-19)", () => {
    it("separates IVerticeApiClient (zero demo/prototype methods) from IPrototypeTools", () => {
      const productApi = getApiClient();
      const protoTools = getPrototypeTools();

      const productKeys = Object.keys(productApi);
      const leakedDemoKeys = productKeys.filter((k) => /demo|prototype/i.test(k));
      expect(leakedDemoKeys).toEqual([]);
      expect(productKeys).not.toContain("switchDemoRole");
      expect(productKeys).not.toContain("unlockCeoTestMode");
      expect(productKeys).not.toContain("exportPrototypeSnapshot");
      expect(productKeys).not.toContain("resetPrototypeStore");
      expect(productKeys).not.toContain("requestPlanChangeDemo");
      expect(productKeys).not.toContain("simulateMcpDrift");
      expect(productKeys).not.toContain("setMockFailureMode");

      const protoKeys = Object.keys(protoTools).sort();
      expect(protoKeys).toEqual(
        [
          "exportPrototypeSnapshot",
          "getDemoAccessHints",
          "getLatestPasswordResetToken",
          "requestPlanChangeDemo",
          "resetPrototypeStore",
          "setMockFailureMode",
          "simulateMcpDrift",
          "switchDemoRole",
          "unlockCeoTestMode",
        ].sort(),
      );
    });

    it("paginates listRuns, listWorkflows, listMembers, listNotifications and listConnectionUsage with cursor without duplicates", async () => {
      const runsPage1 = await api.listRuns({ limit: 2 });
      expect(runsPage1.items).toHaveLength(2);
      expect(runsPage1.total).toBeGreaterThan(2);
      expect(runsPage1.next_cursor).toBeTruthy();

      const seenRunIds = new Set(runsPage1.items.map((r) => r.id));
      let cursor = runsPage1.next_cursor;
      while (cursor) {
        const nextPage = await api.listRuns({ limit: 2, cursor });
        for (const r of nextPage.items) {
          expect(seenRunIds.has(r.id)).toBe(false);
          seenRunIds.add(r.id);
        }
        cursor = nextPage.next_cursor;
      }
      expect(seenRunIds.size).toBe(runsPage1.total);

      const wfPage1 = await api.listWorkflows({ limit: 2 });
      expect(wfPage1.items.length).toBeLessThanOrEqual(2);
      expect(wfPage1.total).toBeGreaterThanOrEqual(wfPage1.items.length);

      const membersPage1 = await api.listMembers({ limit: 2 });
      expect(membersPage1.items).toHaveLength(2);
      expect(membersPage1.total).toBeGreaterThan(2);
      expect(membersPage1.next_cursor).toBeTruthy();
      const membersPage2 = await api.listMembers({ limit: 2, cursor: membersPage1.next_cursor! });
      expect(
        membersPage2.items.every((m) => !membersPage1.items.some((p1) => p1.id === m.id)),
      ).toBe(true);

      const notifPage1 = await api.listNotifications({ limit: 1 });
      expect(notifPage1.items.length).toBeLessThanOrEqual(1);
      expect(notifPage1.total).toBeGreaterThanOrEqual(notifPage1.items.length);

      const conns = await api.listConnections();
      const sapConn = conns.find((c) => c.connector_slug === "sap-s4hana")!;
      const usagePage = await api.listConnectionUsage(sapConn.id, { limit: 1 });
      expect(usagePage.total).toBeGreaterThanOrEqual(1);
      expect(usagePage.items).toHaveLength(1);
    });

    it("migrates legacy _demo statuses and hydrates missing entitlements from localStorage", async () => {
      // Ensure store is persisted to localStorage before injecting legacy values
      await api.markAllNotificationsRead();
      const raw = window.localStorage.getItem(MOCK_STORE_KEY);
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!) as Record<string, unknown>;

      // Inject legacy _demo status strings and strip entitlements
      const conns = parsed["connections"] as Array<Record<string, unknown>>;
      conns[0]!["status"] = "configured_demo";
      if (conns[1]) conns[1]["status"] = "needs_reauth_demo";
      if (conns[2]) conns[2]["status"] = "disconnected";

      const providers = parsed["ai_providers"] as Array<Record<string, unknown>>;
      providers[0]!["status"] = "active_demo";
      const keys = providers[0]!["keys"] as Array<Record<string, unknown>>;
      if (keys[0]) keys[0]["status"] = "active_demo";

      const orgs = parsed["organizations"] as Array<Record<string, unknown>>;
      for (const org of orgs) {
        delete org["entitlements"];
      }

      window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

      const migrated = new MockVerticeApiClient(0);
      const migratedConns = await migrated.listConnections();
      expect(
        migratedConns.every(
          (c) => !c.status.endsWith("_demo") && (c.status as string) !== "disconnected",
        ),
      ).toBe(true);

      const migratedProviders = await migrated.listAiProviders();
      expect(migratedProviders.every((p) => !p.status.endsWith("_demo"))).toBe(true);
      expect(migratedProviders[0]!.keys.every((k) => !k.status.endsWith("_demo"))).toBe(true);

      const usage = await migrated.getOrganizationUsage();
      expect(usage.entitlements).toBeDefined();
      expect(usage.entitlements!.monthly_run_limit).toBeGreaterThan(0);
      expect(usage.entitlements!.max_active_agents).toBeGreaterThan(0);
      expect(usage.entitlements!.max_active_flows).toBeGreaterThan(0);
    });

    it("supports structured testConnection (pre-save & saved), 2-step OAuth and reauthorization", async () => {
      // Pre-save testConnection returns structured 422 failure without throwing
      const preSaveFail = await api.testConnection({
        connector_slug: "custom-rest-api",
        environment: "production",
        config_values: { base_url: "", timeout_ms: "not-a-number" },
      });
      expect(preSaveFail.ok).toBe(false);
      expect(preSaveFail.http_status).toBe(422);
      expect(preSaveFail.summary).toContain("Timeout máximo (ms)");

      // Saving invalid config rejects with structured 422 VerticeApiError + fieldErrors
      try {
        await api.createConnection({
          connector_slug: "custom-rest-api",
          account_label: "API Inválida",
          environment: "production",
          config_values: { base_url: "", auth_header_name: "X-API-Key", timeout_ms: "abc" },
        });
        expect.unreachable("Should have failed validation");
      } catch (err) {
        expect(err).toBeInstanceOf(VerticeApiError);
        const apiErr = err as VerticeApiError;
        expect(apiErr.status).toBe(422);
        expect(apiErr.code).toBe("VALIDATION_ERROR");
        expect(apiErr.fieldErrors?.some((fe) => fe.field === "timeout_ms")).toBe(true);
      }

      // Valid pre-save test
      const preSaveOk = await api.testConnection({
        connector_slug: "custom-rest-api",
        environment: "production",
        config_values: {
          base_url: "https://erp.atlas.internal/v1",
          auth_header_name: "Authorization (Bearer)",
          timeout_ms: "5000",
        },
      });
      expect(preSaveOk.ok).toBe(true);
      expect(preSaveOk.http_status).toBe(200);
      expect(preSaveOk.latency_ms).toBeGreaterThan(0);
      expect(preSaveOk.summary.length).toBeGreaterThan(0);

      // Saved SEFAZ connection reports certificate_expires_in_days
      const sefazTest = await api.testConnection("conn_atlas_sefaz_01");
      expect(sefazTest.ok).toBe(true);
      expect(typeof sefazTest.certificate_expires_in_days).toBe("number");
      expect(sefazTest.certificate_expires_in_days!).toBeLessThanOrEqual(30);

      // 2-step OAuth: google-sheets starts as pending_authorization -> initiate -> completeConnectionOAuth -> active
      const createdOAuth = await api.createConnection({
        connector_slug: "google-sheets",
        account_label: "Google Planilhas Financeiro",
        environment: "production",
        config_values: { workspace_domain: "atlas.ind.br", default_spreadsheet_id: "1AbCdEfGhIjK" },
      });
      expect(createdOAuth.status).toBe("pending_authorization");

      const init = await api.initiateConnectionOAuth(createdOAuth.id);
      expect(init.authorization_url).toContain("/integrations/oauth/callback?");
      expect(init.state.length).toBeGreaterThan(6);

      const authorized = await api.completeConnectionOAuth({
        code: `mock_code_${createdOAuth.id}`,
        state: init.state,
      });
      expect(authorized.id).toBe(createdOAuth.id);
      expect(authorized.status).toBe("active");

      // Reutilização do mesmo state falha com 422 VALIDATION_ERROR
      await expect(
        api.completeConnectionOAuth({
          code: `mock_code_${createdOAuth.id}`,
          state: init.state,
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 422 });
    });

    it("creates named operations in custom-rest-api with inferred output_schema and enforces secret_ref deletion guard", async () => {
      const restConnector = await api.getConnector("custom-rest-api");
      const timeoutField = restConnector.config_fields.find((f) => f.key === "timeout_ms");
      expect(timeoutField?.type).toBe("number");

      // Create variable & link via secret_ref to a custom-rest-api connection
      const tokenVar = await api.upsertVariable({
        key: "ERP_REST_BEARER_SECRET",
        value: "tok_super_secret_1234",
        is_secret: true,
        environment: "production",
        description: "Token bearer da API legada",
      });

      const restConn = await api.createConnection({
        connector_slug: "custom-rest-api",
        account_label: "API Tributária Atlas",
        environment: "production",
        config_values: {
          base_url: "https://tributario.atlas.internal/api",
          auth_header_name: "Authorization (Bearer)",
          timeout_ms: "8000",
          credential_secret_ref: tokenVar.key,
        },
      });

      // Cross-reference guard: variable lists connection ID and cannot be deleted while referenced
      const varsAfterLink = await api.listVariables();
      const linkedVar = varsAfterLink.find((v) => v.id === tokenVar.id)!;
      expect(linkedVar.used_in_connection_ids).toContain(restConn.id);

      await expect(api.deleteVariable(tokenVar.id)).rejects.toMatchObject({
        code: "DEPENDENCY_CONFLICT",
        status: 409,
        details: {
          blocking_dependencies: [
            {
              id: restConn.id,
              label: restConn.account_label,
              type: "connection",
            },
          ],
        },
      });

      // Register named REST operation
      const createdOp = await api.upsertCustomHttpOperation(restConn.id, {
        label: "Consultar Alíquota ICMS",
        description: "Consulta tabela fiscal interna por UF e NCM",
        method: "POST",
        path: "/v1/icms/consulta",
        risk_profile: {
          reads_external: true,
          writes_external: false,
          destructive: false,
          idempotent: true,
          declared_by: "org_override",
        },
        input_fields: [
          { key: "uf", label: "UF Destino", type: "string", required: true },
          { key: "ncm", label: "Código NCM", type: "string", required: true },
          { key: "valor_centavos", label: "Valor (centavos)", type: "integer", required: false },
        ],
        sample_output_json: JSON.stringify({
          aliquota_percent: 18,
          st_aplicavel: true,
          codigo_regra: "REG-SP-2026",
        }),
      });

      expect(createdOp.source).toBe("http_operation");
      expect(createdOp.schema_hash).toBeTruthy();
      expect(createdOp.input_schema.required).toEqual(["uf", "ncm"]);
      expect(createdOp.output_schema?.properties).toHaveProperty("aliquota_percent");
      expect(createdOp.output_schema?.properties).toHaveProperty("st_aplicavel");

      const caps = await api.listConnectionCapabilities(restConn.id);
      expect(
        caps.some((c) => c.key === createdOp.key && c.label === "Consultar Alíquota ICMS"),
      ).toBe(true);
    });

    it("blocks publishing a workflow that uses a draft connection with 422 CONNECTION_DRAFT_IN_PRODUCTION", async () => {
      const draftConn = await api.createConnection({
        connector_slug: "sap-s4hana",
        account_label: "SAP Sandbox Rascunho",
        environment: "draft",
        config_values: {
          base_url: "https://sap-dev.atlas.internal",
          sap_client: "100",
          service_user: "SVC_VERTICE_DEV",
          service_password: "dev-secret-password",
        },
      });

      const wf = await api.getWorkflow("wf_auto_01");
      const targetNode = wf.graph.nodes.find((n) => n.connector_slug === "sap-s4hana")!;
      const patchedWf = await api.patchWorkflowDraft(wf.id, {
        expected_revision: wf.revision,
        ops: [
          {
            op: "update_node",
            node_id: targetNode.id,
            changes: { connection_id: draftConn.id },
          },
        ],
      });

      // Transition to published is blocked with 422 CONNECTION_DRAFT_IN_PRODUCTION
      try {
        await api.transitionWorkflowStatus(wf.id, {
          target_status: "published",
          expected_revision: patchedWf.revision,
        });
        expect.unreachable("Should have rejected publishing workflow with draft connection");
      } catch (err) {
        expect(err).toBeInstanceOf(VerticeApiError);
        const apiErr = err as VerticeApiError;
        expect(apiErr.status).toBe(422);
        expect(apiErr.code).toBe("VALIDATION_ERROR");
        expect(apiErr.fieldErrors?.some((fe) => fe.code === "CONNECTION_DRAFT_IN_PRODUCTION")).toBe(
          true,
        );
      }

      // And validateWorkflow flags CONNECTION_DRAFT_IN_PRODUCTION on an already published workflow
      const allWfs = await api.listWorkflows({ limit: 50 });
      const publishedSummary = allWfs.items.find((item) => item.status === "published");
      expect(publishedSummary).toBeTruthy();
      const publishedWf = await api.getWorkflow(publishedSummary!.id);
      const modifiedGraph = {
        ...publishedWf.graph,
        nodes: publishedWf.graph.nodes.map((n, idx) =>
          idx === 0 ? { ...n, connection_id: draftConn.id } : n,
        ),
      };
      const validation = await api.validateWorkflow(publishedWf.id, modifiedGraph);
      expect(validation.issues.some((i) => i.code === "CONNECTION_DRAFT_IN_PRODUCTION")).toBe(true);
    });

    it("manages operational entitlements and capacity revision requests without internal commercial pricing", async () => {
      const req = await api.requestCapacityRevision({
        requested_monthly_runs: 150000,
        requested_max_agents: 25,
        requested_max_flows: 80,
        requested_modules: ["mcp_connectors", "on_prem_gateway"],
        notes: "Expansão de operação fiscal no Q3",
      });
      expect(req.status).toBe("requested");
      expect(req.requested_monthly_runs).toBe(150000);

      const list = await api.listCapacityRevisionRequests();
      expect(list.some((r) => r.id === req.id)).toBe(true);

      // CEO updates operational entitlements (no commercial pricing fields)
      await api.unlockCeoTestMode("vertice-ceo");
      const updated = await api.updateOrganizationEntitlements("org_atlas_varejo", {
        contract_label: "Enterprise Sob Medida",
        external_contract_ref: "CPQ-2026-0891",
        monthly_run_limit: 150000,
        max_active_agents: 25,
        max_active_flows: 80,
        ai_billing_mode: "byok",
        monthly_ai_budget_cents: 800000,
        enabled_modules: [
          "core_governance",
          "enterprise_security_sso",
          "freeze_windows_sod",
          "on_prem_gateway",
          "mcp_connectors",
        ],
      });

      expect(updated.monthly_run_limit).toBe(150000);
      expect(updated.external_contract_ref).toBe("CPQ-2026-0891");
      expect(updated.enabled_modules).toContain("mcp_connectors");
      // Strictly no commercial pricing fields on OrganizationEntitlements
      expect("price_cents" in updated).toBe(false);
      expect("setup_fee_cents" in updated).toBe(false);
      expect("unit_agent_price_cents" in updated).toBe(false);

      // Reload persistence & sync with OrganizationUsage
      const reloaded = new MockVerticeApiClient(0);
      const usage = await reloaded.getOrganizationUsage();
      expect(usage.entitlements!.monthly_run_limit).toBe(150000);
      expect(usage.runs_limit).toBe(150000);
      expect(usage.agents_limit).toBe(25);
      expect(usage.flows_limit).toBe(80);
      expect(usage.ai_budget_cents).toBe(800000);
      expect(usage.capacity_revision_requests?.find((r) => r.id === req.id)?.status).toBe(
        "applied",
      );
    });

    it("cold-starts cleanly via getApiClient() with empty localStorage returning non-empty domain data (PROMPT-LV-19B)", async () => {
      window.localStorage.clear();
      const client = getApiClient();

      const [session, connectors, connections, workflowsPage, agentsPage, runsPage, overview] =
        await Promise.all([
          client.getSession(),
          client.listConnectors(),
          client.listConnections(),
          client.listWorkflows({ limit: 50 }),
          client.listAgents(),
          client.listRuns({ limit: 50 }),
          client.getOperationsOverview({ period: "7d" }),
        ]);

      expect(session.authenticated).toBe(true);
      if (!session.authenticated) throw new Error("Expected authenticated session");
      expect(session.active_organization.id).toBe("org_atlas_varejo");
      expect(connectors.length).toBeGreaterThanOrEqual(36);
      expect(connections.length).toBeGreaterThan(0);
      expect(workflowsPage.items.length).toBeGreaterThan(0);
      expect(agentsPage.items.length).toBeGreaterThan(0);
      expect(runsPage.items.length).toBeGreaterThan(0);
      expect(overview.active_automations.value).toBeGreaterThan(0);
      expect(overview.queue.length).toBeGreaterThan(0);
    });

    it("defensively migrates a legacy LV-18 snapshot (connected_demo, no entitlements, no connection_capabilities, no capacity_revision_requests) without throwing (PROMPT-LV-19B)", async () => {
      await api.markAllNotificationsRead();
      const raw = window.localStorage.getItem(MOCK_STORE_KEY);
      expect(raw).toBeTruthy();
      const lv18Snapshot = JSON.parse(raw!) as Record<string, unknown>;

      // Simula snapshot antigo da LV-18 sem campos da LV-19 e com status legado connected_demo
      delete lv18Snapshot["connection_capabilities"];
      delete lv18Snapshot["capacity_revision_requests"];
      const conns = lv18Snapshot["connections"] as Array<Record<string, unknown>>;
      if (conns[0]) conns[0]["status"] = "connected_demo";
      if (conns[1]) conns[1]["status"] = "configured_demo";
      if (conns[2]) conns[2]["status"] = "needs_reauth_demo";
      if (conns[3]) conns[3]["status"] = "disconnected";
      const orgs = lv18Snapshot["organizations"] as Array<Record<string, unknown>>;
      for (const org of orgs) {
        delete org["entitlements"];
      }
      window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(lv18Snapshot));

      const client = getApiClient();
      const [migratedConns, usage, connectors, overview] = await Promise.all([
        client.listConnections(),
        client.getOrganizationUsage(),
        client.listConnectors(),
        client.getOperationsOverview({ period: "7d" }),
      ]);

      expect(migratedConns.length).toBeGreaterThan(0);
      expect(migratedConns[0]?.status).toBe("active");
      expect(
        migratedConns.every(
          (c) => !String(c.status).endsWith("_demo") && (c.status as string) !== "disconnected",
        ),
      ).toBe(true);
      expect(usage.entitlements).toBeDefined();
      expect(usage.entitlements!.monthly_run_limit).toBeGreaterThan(0);
      expect(connectors.length).toBeGreaterThanOrEqual(36);
      expect(overview.queue.length).toBeGreaterThan(0);
    });
  });

  describe("LV-61 — Paginação de aprovações, quarentenas e agentes + versões como recurso", () => {
    let api: MockVerticeApiClient;

    beforeEach(() => {
      api = new MockVerticeApiClient(0);
      api.resetStore();
    });

    it("pagina listApprovals com ordenação estável (data DESC, id DESC) e status_counts sobre o total filtrado", async () => {
      // Força inicialização do store em localStorage e injeta aprovações extras com datas variadas e empates
      await api.listApprovals();
      const raw = window.localStorage.getItem(MOCK_STORE_KEY);
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!) as { approvals: Array<Record<string, unknown>> };
      const baseApproval = parsed.approvals.find(
        (a) => a["organization_id"] === "org_atlas_varejo",
      )!;
      expect(baseApproval).toBeDefined();

      const extraApprovals = [
        {
          ...baseApproval,
          id: "apr_pg_01",
          run_id: "run_1042",
          workflow_code: "AUTO-01",
          status: "pending",
          requested_at: "2026-12-01T10:00:00Z",
        },
        {
          ...baseApproval,
          id: "apr_pg_02",
          run_id: "run_1042",
          workflow_code: "AUTO-01",
          status: "pending",
          requested_at: "2026-12-01T10:00:00Z", // empate de timestamp -> apr_pg_02 vem antes de apr_pg_01
        },
        {
          ...baseApproval,
          id: "apr_pg_03",
          run_id: "run_1042",
          workflow_code: "AUTO-01",
          status: "approved",
          requested_at: "2026-12-02T10:00:00Z",
        },
        {
          ...baseApproval,
          id: "apr_pg_04",
          run_id: "run_1043",
          workflow_code: "AUTO-02",
          status: "rejected",
          requested_at: "2026-12-03T10:00:00Z",
        },
        {
          ...baseApproval,
          id: "apr_pg_05",
          run_id: "run_1042",
          workflow_code: "AUTO-01",
          status: "pending",
          requested_at: "2026-12-04T10:00:00Z",
        },
      ];
      parsed.approvals.push(...extraApprovals);
      window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

      const client = new MockVerticeApiClient(0);
      const page1 = await client.listApprovals({ limit: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.next_cursor).toBeTruthy();
      expect(page1.items[0]?.id).toBe("apr_pg_05");
      expect(page1.items[1]?.id).toBe("apr_pg_04");

      const page2 = await client.listApprovals({ limit: 2, cursor: page1.next_cursor! });
      expect(page2.items).toHaveLength(2);
      // Página 2 traz itens que a página 1 não trouxe e respeita desempate por id DESC
      const page1Ids = new Set(page1.items.map((a) => a.id));
      expect(page2.items.every((a) => !page1Ids.has(a.id))).toBe(true);
      expect(page2.items[0]?.id).toBe("apr_pg_03");
      expect(page2.items[1]?.id).toBe("apr_pg_02");

      // status_counts calculado sobre o total filtrado por workflow_id ANTES do filtro de status e paginação
      const filteredPending = await client.listApprovals({
        workflow_id: "wf_auto_01",
        status: "pending",
        limit: 2,
      });
      expect(filteredPending.items).toHaveLength(2);
      expect(filteredPending.items.every((a) => a.status === "pending")).toBe(true);
      expect(filteredPending.status_counts?.["approved"]).toBe(1);
      expect(filteredPending.status_counts?.["rejected"]).toBe(0);
      expect(filteredPending.status_counts?.["pending"]).toBeGreaterThanOrEqual(3);
      expect(filteredPending.status_counts?.["all"]).toBe(
        (filteredPending.status_counts?.["pending"] ?? 0) +
          (filteredPending.status_counts?.["approved"] ?? 0) +
          (filteredPending.status_counts?.["rejected"] ?? 0) +
          (filteredPending.status_counts?.["expired"] ?? 0) +
          (filteredPending.status_counts?.["cancelled"] ?? 0),
      );
    });

    it("pagina listQuarantines com ordenação estável (data DESC, id DESC) e status_counts correto", async () => {
      await api.listQuarantines();
      const raw = window.localStorage.getItem(MOCK_STORE_KEY);
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!) as { quarantine: Array<Record<string, unknown>> };
      const baseQuarantine = parsed.quarantine.find(
        (q) => q["organization_id"] === "org_atlas_varejo",
      )!;
      expect(baseQuarantine).toBeDefined();

      parsed.quarantine.push(
        {
          ...baseQuarantine,
          id: "qtn_pg_01",
          run_id: "run_1041",
          status: "open",
          detected_at: "2026-12-01T08:00:00Z",
        },
        {
          ...baseQuarantine,
          id: "qtn_pg_02",
          run_id: "run_1041",
          status: "open",
          detected_at: "2026-12-01T08:00:00Z", // empate -> qtn_pg_02 antes de qtn_pg_01
        },
        {
          ...baseQuarantine,
          id: "qtn_pg_03",
          run_id: "run_1041",
          status: "released",
          detected_at: "2026-12-02T08:00:00Z",
        },
        {
          ...baseQuarantine,
          id: "qtn_pg_04",
          run_id: "run_1042",
          status: "discarded",
          detected_at: "2026-12-03T08:00:00Z",
        },
      );
      window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

      const client = new MockVerticeApiClient(0);
      const page1 = await client.listQuarantines({ limit: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.next_cursor).toBeTruthy();
      expect(page1.items[0]?.id).toBe("qtn_pg_04");
      expect(page1.items[1]?.id).toBe("qtn_pg_03");

      const page2 = await client.listQuarantines({ limit: 2, cursor: page1.next_cursor! });
      expect(page2.items).toHaveLength(2);
      const page1Ids = new Set(page1.items.map((q) => q.id));
      expect(page2.items.every((q) => !page1Ids.has(q.id))).toBe(true);
      expect(page2.items[0]?.id).toBe("qtn_pg_02");
      expect(page2.items[1]?.id).toBe("qtn_pg_01");

      // status_counts filtrado por run_id antes do filtro de status e paginação
      const openFor1041 = await client.listQuarantines({
        run_id: "run_1041",
        status: "open",
        limit: 1,
      });
      expect(openFor1041.items).toHaveLength(1);
      expect(openFor1041.items[0]?.status).toBe("open");
      expect(openFor1041.status_counts?.["open"]).toBe(3); // seed qtn_301 + qtn_pg_01 + qtn_pg_02
      expect(openFor1041.status_counts?.["released"]).toBe(1);
      expect(openFor1041.status_counts?.["discarded"]).toBe(0);
      expect(openFor1041.status_counts?.["all"]).toBe(4);
    });

    it("pagina listAgents retornando AgentSummary sem campos pesados e com status_counts correto", async () => {
      for (let i = 1; i <= 4; i += 1) {
        const created = await api.createAgent({
          name: `Agente Paginado ${i}`,
          role_kind: "specialist",
          department_label: "Operações",
          description: `Descrição paginada ${i}`,
        });
        if (i === 1) {
          await api.updateAgent(created.id, {
            expected_revision: created.revision,
            status: "shadow",
          });
        }
      }

      const page1 = await api.listAgents({ limit: 3 });
      expect(page1.items).toHaveLength(3);
      expect(page1.next_cursor).toBeTruthy();

      const page2 = await api.listAgents({ limit: 3, cursor: page1.next_cursor! });
      expect(page2.items.length).toBeGreaterThanOrEqual(3);
      const page1Ids = new Set(page1.items.map((a) => a.id));
      expect(page2.items.every((a) => !page1Ids.has(a.id))).toBe(true);

      // AgentSummary não embute instructions, tool_bindings, memory_config, versions nem used_in_workflow_ids
      for (const summary of [...page1.items, ...page2.items]) {
        const record = summary as unknown as Record<string, unknown>;
        expect("instructions" in record).toBe(false);
        expect("tool_bindings" in record).toBe(false);
        expect("memory_config" in record).toBe(false);
        expect("versions" in record).toBe(false);
        expect("used_in_workflow_ids" in record).toBe(false);
      }

      // status_counts sobre a busca "Agente Paginado" antes do filtro de status
      const draftOnly = await api.listAgents({
        search: "Agente Paginado",
        status: "draft",
        limit: 2,
      });
      expect(draftOnly.items).toHaveLength(2);
      expect(draftOnly.items.every((a) => a.status === "draft")).toBe(true);
      expect(draftOnly.total).toBe(3);
      expect(draftOnly.status_counts).toEqual({
        all: 4,
        active: 0,
        shadow: 1,
        draft: 3,
        archived: 0,
      });
    });

    it("expõe versões de automação e agente como recursos próprios paginados (sem graph embutido na listagem)", async () => {
      const wfDetail = await api.getWorkflow("wf_auto_01");
      expect("versions" in (wfDetail as unknown as Record<string, unknown>)).toBe(false);

      // Cria uma 3ª revisão (r8) para garantir ao menos 2 páginas com limit: 2
      await api.patchWorkflowDraft("wf_auto_01", {
        expected_revision: wfDetail.revision,
        ops: [{ op: "update_metadata", changes: { name: "Auditoria 3-Way Match · r8" } }],
      });

      const wfVersionsP1 = await api.listWorkflowVersions("wf_auto_01", { limit: 2 });
      expect(wfVersionsP1.items).toHaveLength(2);
      expect(wfVersionsP1.next_cursor).toBeTruthy();
      expect("graph" in (wfVersionsP1.items[0] as unknown as Record<string, unknown>)).toBe(false);

      const wfVersionsP2 = await api.listWorkflowVersions("wf_auto_01", {
        limit: 2,
        cursor: wfVersionsP1.next_cursor!,
      });
      expect(wfVersionsP2.items.length).toBeGreaterThanOrEqual(1);
      const p1Revs = new Set(wfVersionsP1.items.map((v) => v.revision));
      expect(wfVersionsP2.items.every((v) => !p1Revs.has(v.revision))).toBe(true);

      const targetRev = wfVersionsP1.items[0]!.revision;
      const versionRecord = await api.getWorkflowVersion("wf_auto_01", targetRev);
      expect(versionRecord.revision).toBe(targetRev);
      expect(versionRecord.graph.nodes.length).toBeGreaterThan(0);

      await expect(api.getWorkflowVersion("wf_auto_01", 9999)).rejects.toMatchObject({
        code: "NOT_FOUND",
        status: 404,
      });

      // Versões de agente paginadas
      const agt = await api.createAgent({
        name: "Agente Histórico Paginado",
        role_kind: "specialist",
        department_label: "Fiscal",
        description: "Testa paginação de versões",
      });
      const r2 = await api.updateAgent(agt.id, {
        expected_revision: agt.revision,
        version_summary: "Revisão 2",
      });
      await api.updateAgent(agt.id, {
        expected_revision: r2.revision,
        version_summary: "Revisão 3",
      });

      const agtDetail = await api.getAgent(agt.id);
      expect("versions" in (agtDetail as unknown as Record<string, unknown>)).toBe(false);
      expect("used_in_workflow_ids" in (agtDetail as unknown as Record<string, unknown>)).toBe(
        false,
      );

      const agtVersP1 = await api.listAgentVersions(agt.id, { limit: 2 });
      expect(agtVersP1.items).toHaveLength(2);
      expect(agtVersP1.items[0]?.version).toBe(3);
      expect(agtVersP1.items[1]?.version).toBe(2);
      expect(agtVersP1.next_cursor).toBeTruthy();

      const agtVersP2 = await api.listAgentVersions(agt.id, {
        limit: 2,
        cursor: agtVersP1.next_cursor!,
      });
      expect(agtVersP2.items).toHaveLength(1);
      expect(agtVersP2.items[0]?.version).toBe(1);
      expect(agtVersP2.next_cursor).toBeNull();
    });
  });
});
