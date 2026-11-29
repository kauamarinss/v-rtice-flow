import { beforeEach, describe, expect, it } from "vitest";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "./mockVerticeApiClient";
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
    expect(wf.graph.nodes.filter((n) => n.kind === "terminal").map((n) => n.id).sort()).toEqual(
      ["t_clean_match", "t_reject_glosa", "t_release_erp", "t_sla_escalation"],
    );
  });

  it("client validation is always labelled mock_client_preview", async () => {
    const report = await api.validateWorkflow("wf_auto_01");
    expect(report.validation_source).toBe("mock_client_preview");
  });

  it("refuses production runs for non-published workflows", async () => {
    await expect(api.startRun({ workflow_id: "wf_auto_02", mode: "production" })).rejects.toBeInstanceOf(
      VerticeApiError,
    );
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
    const o = await api.getOperationsOverview("7d");
    const kinds = new Set(o.queue.map((q) => q.kind));
    expect([...kinds].sort()).toEqual(["approval", "quarantine", "reconciliation"]);
    expect(o.human_pending.value).toBe(o.queue.length);
  });

  it("KPIs, series and donut are derived from the same store", async () => {
    const o = await api.getOperationsOverview("30d");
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

    // Idempotent replay with same idempotency_key returns same result
    const replay = await api.decideApproval("apr_501", {
      idempotency_key: "idem_test_apr_501_partial",
      expected_preview_sha256: apr.expected_preview_sha256,
      decision: "approved",
    });
    expect(replay.approved_total_cents).toBe(2_766_825);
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
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_over_20pct_dec",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
        selected_item_ids: ["itm_501_1", "itm_501_2", "itm_501_3"],
        item_overrides: { itm_501_1: "144.01" },
        justification: "Tentativa decimal acima do teto.",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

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
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    // Quantity adjusted without justification
    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_no_just_override",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
        selected_item_ids: ["itm_501_1", "itm_501_2", "itm_501_3"],
        item_overrides: { itm_501_1: "110" },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    // Total rejection without justification
    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_no_just_reject",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "rejected",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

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
      api.resolveQuarantine("qtn_301", { action: "release", expected_revision: 0 }),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT", status: 409 });

    await expect(
      api.resolveQuarantine("qtn_301", { action: "discard", expected_revision: 1 }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    const resolved = await api.resolveQuarantine("qtn_301", {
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
        action: "mark_already_committed",
        note: "Faltou remote_ref",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    await expect(
      api.reconcileExternalOp("ext_901", {
        action: "mark_already_committed",
        remote_ref: "SAP-BELNR-5105609921",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    const committed = await api.reconcileExternalOp("ext_901", {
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
      api.reconcileExternalOp("ext_901", { action: "authorize_single_retry" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    const retried = await api.reconcileExternalOp("ext_901", {
      action: "authorize_single_retry",
      note: "Confirmada ausência no SAP; autorizado 1 único reenvio idempotente.",
    });
    expect(retried.status).toBe("retry_authorized");
    expect((await api.getRun("run_1040")).status).toBe("queued");

    // Reset and test 4. abort
    api.resetStore();
    await expect(
      api.reconcileExternalOp("ext_901", { action: "abort" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 422 });

    const aborted = await api.reconcileExternalOp("ext_901", {
      action: "abort",
      note: "NFe cancelada pelo emitente; operação abortada definitivamente.",
    });
    expect(aborted.status).toBe("aborted");
    expect((await api.getRun("run_1040")).status).toBe("cancelled");
  });

  it("persists all mutations in localStorage (vertice_mock_store_v2_1_1) across fresh client reload (F5)", async () => {
    const before = await api.getOperationsOverview("7d");
    expect(before.human_pending.value).toBe(4);

    const apr502 = await api.getApproval("apr_502");
    await api.decideApproval("apr_502", {
      idempotency_key: "idem_persist_apr_502",
      expected_preview_sha256: apr502.expected_preview_sha256,
      decision: "approved",
    });

    await api.resolveQuarantine("qtn_301", {
      action: "discard",
      justification: "Descarte persistido no navegador.",
      expected_revision: 1,
    });

    await api.reconcileExternalOp("ext_901", {
      action: "abort",
      note: "Aborto persistido no navegador.",
    });

    const rawStored = window.localStorage.getItem(MOCK_STORE_KEY);
    expect(rawStored).toBeTruthy();

    // Simulate browser F5 reload with a brand-new client instance reading from localStorage
    const reloadedClient = new MockVerticeApiClient(0);
    const afterReloadOverview = await reloadedClient.getOperationsOverview("7d");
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
    const list = await api.listWorkflows();
    expect(list.length).toBeGreaterThanOrEqual(4);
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
