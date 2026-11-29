import { beforeEach, describe, expect, it } from "vitest";
import { MockVerticeApiClient } from "./mockVerticeApiClient";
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

  it("AUTO-01 has the 3 input sources and 4 terminal branches", async () => {
    const wf = await api.getWorkflow("wf_auto_01");
    expect(wf.graph.nodes.filter((n) => n.kind === "source").map((n) => n.id).sort()).toEqual(
      ["src_dock_wms", "src_nfe_xml", "src_po_erp"],
    );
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

describe("Central de operações (overview)", () => {
  let api: MockVerticeApiClient;
  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("seeds run_1040 needing reconciliation in production mode", async () => {
    const run = await api.getRun("run_1040");
    expect(run.status).toBe("requires_reconciliation");
    expect(run.mode).toBe("production");
  });

  it("queue includes at least one approval, quarantine and reconciliation item", async () => {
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

  it("deciding an approval removes it from the queue", async () => {
    const before = await api.getOperationsOverview("today");
    const item = before.queue.find((q) => q.kind === "approval")!;
    await api.decideApproval(item.ref_id, { decision: "approved", expected_revision: item.revision });
    const after = await api.getOperationsOverview("today");
    expect(after.human_pending.value).toBe(before.human_pending.value - 1);
  });

  it("resolving quarantine with a stale revision returns 409", async () => {
    await expect(api.resolveQuarantine("qtn_301", { action: "release", expected_revision: 0 })).rejects.toMatchObject({
      status: 409,
    });
  });
});
