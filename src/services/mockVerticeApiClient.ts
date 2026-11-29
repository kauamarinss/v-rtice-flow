import {
  VerticeApiError,
  type Approval,
  type ApprovalStatus,
  type DecideApprovalRequest,
  type IVerticeApiClient,
  type PatchDraftRequest,
  type ReconcileRequest,
  type RunDetail,
  type RunFilter,
  type RunSummary,
  type StartRunRequest,
  type ValidationIssue,
  type ValidationReport,
  type WorkflowDetail,
  type WorkflowSummary,
} from "@/types/verticeApi";
import { createSeedStore, type MockStore } from "./mockSeed";
import { computeOverview } from "./mockOverview";
import type { OverviewPeriod, ResolveQuarantineRequest } from "@/types/verticeApi";

export const MOCK_STORE_KEY = "vertice_mock_store_v2_1_1";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

function toSummary(w: WorkflowDetail): WorkflowSummary {
  const { graph: _g, budget_cap_cents: _b, currency: _c, ...rest } = w;
  return rest;
}
function toRunSummary(r: RunDetail): RunSummary {
  const { steps: _s, idempotency_key: _i, ...rest } = r;
  return rest;
}

/** Cliente mock: estado local persistido em localStorage (no servidor/SSR usa memória). */
export class MockVerticeApiClient implements IVerticeApiClient {
  readonly isMockMode = true;
  private memory: MockStore | null = null;

  constructor(private readonly latencyMs = 120) {}

  private load(): MockStore {
    if (typeof window === "undefined" || !window.localStorage) {
      this.memory ??= createSeedStore();
      return this.memory;
    }
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as MockStore;
        // Stores antigos (sem fila/atividade) são recriados para manter a massa consistente.
        if (parsed.version === "2.1.1" && Array.isArray(parsed.activity) && Array.isArray(parsed.quarantine)) return parsed;
      } catch {
        /* reseed below */
      }
    }
    const seed = createSeedStore();
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(seed));
    return seed;
  }

  private save(store: MockStore) {
    if (typeof window === "undefined" || !window.localStorage) {
      this.memory = store;
      return;
    }
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(store));
  }

  resetStore() {
    this.memory = null;
    if (typeof window !== "undefined") window.localStorage?.removeItem(MOCK_STORE_KEY);
  }

  private async tick() {
    if (this.latencyMs > 0) await delay(this.latencyMs);
  }

  async listWorkflows() {
    await this.tick();
    return this.load().workflows.map(toSummary);
  }

  async getWorkflow(id: string) {
    await this.tick();
    const wf = this.load().workflows.find((w) => w.id === id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
    return clone(wf);
  }

  async patchWorkflowDraft(id: string, req: PatchDraftRequest) {
    await this.tick();
    const store = this.load();
    const wf = store.workflows.find((w) => w.id === id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
    if (wf.revision !== req.expected_revision) {
      throw new VerticeApiError(
        "REVISION_CONFLICT",
        409,
        `Revisão esperada ${req.expected_revision}, atual ${wf.revision}.`,
      );
    }
    const g = wf.graph;
    for (const op of req.ops) {
      switch (op.op) {
        case "add_node":
          g.nodes.push(op.node);
          break;
        case "update_node": {
          const node = g.nodes.find((x) => x.id === op.node_id);
          if (node) Object.assign(node, op.changes);
          break;
        }
        case "remove_node":
          g.nodes = g.nodes.filter((x) => x.id !== op.node_id);
          g.edges = g.edges.filter((x) => x.source !== op.node_id && x.target !== op.node_id);
          break;
        case "add_edge":
          g.edges.push(op.edge);
          break;
        case "remove_edge":
          g.edges = g.edges.filter((x) => x.id !== op.edge_id);
          break;
        case "update_metadata":
          if (op.changes.name !== undefined) wf.name = op.changes.name;
          if (op.changes.description !== undefined) wf.description = op.changes.description;
          break;
      }
    }
    wf.revision += 1;
    wf.node_count = g.nodes.length;
    wf.updated_at = new Date().toISOString();
    this.save(store);
    return clone(wf);
  }

  /** Pré-checagem estrutural simulada no cliente — NÃO é o compilador do servidor. */
  async validateWorkflow(id: string): Promise<ValidationReport> {
    const wf = await this.getWorkflow(id);
    const issues: ValidationIssue[] = [];
    const ids = new Set(wf.graph.nodes.map((x) => x.id));
    for (const edge of wf.graph.edges) {
      if (!ids.has(edge.source) || !ids.has(edge.target))
        issues.push({ severity: "error", code: "DANGLING_EDGE", message: `Conexão ${edge.id} aponta para etapa inexistente.` });
    }
    for (const node of wf.graph.nodes) {
      const hasIn = wf.graph.edges.some((x) => x.target === node.id);
      const hasOut = wf.graph.edges.some((x) => x.source === node.id);
      if (node.kind !== "source" && !hasIn)
        issues.push({ severity: "error", code: "UNREACHABLE_NODE", message: `"${node.label}" não recebe nenhuma conexão.`, node_id: node.id });
      if (node.kind !== "terminal" && !hasOut)
        issues.push({ severity: "warning", code: "DEAD_END", message: `"${node.label}" não leva a nenhuma etapa.`, node_id: node.id });
    }
    return {
      workflow_id: id,
      revision: wf.revision,
      validation_source: "mock_client_preview",
      valid: !issues.some((i) => i.severity === "error"),
      issues,
      checked_at: new Date().toISOString(),
    };
  }

  async listRuns(filter: RunFilter = {}) {
    await this.tick();
    return this.load()
      .runs.filter(
        (r) =>
          (!filter.workflow_id || r.workflow_id === filter.workflow_id) &&
          (!filter.status || r.status === filter.status) &&
          (!filter.mode || r.mode === filter.mode),
      )
      .map(toRunSummary);
  }

  async getRun(id: string) {
    await this.tick();
    const run = this.load().runs.find((r) => r.id === id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, `Execução ${id} não encontrada.`);
    return clone(run);
  }

  async startRun(req: StartRunRequest) {
    await this.tick();
    const store = this.load();
    const wf = store.workflows.find((w) => w.id === req.workflow_id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, "Fluxo não encontrado.");
    if (req.mode === "production" && wf.status !== "published")
      throw new VerticeApiError("INVALID_STATE", 422, "Somente fluxos publicados executam em produção.");
    const now = new Date().toISOString();
    const id = `run_${1000 + store.runs.length + 43}`;
    const run: RunDetail = {
      id,
      workflow_id: wf.id,
      workflow_code: wf.code,
      workflow_name: wf.name,
      mode: req.mode,
      status: "queued",
      started_at: now,
      finished_at: null,
      amount_decimal: null,
      reference: "Simulação manual",
      idempotency_key: `idem_${id}`,
      steps: [],
    };
    store.runs.unshift(run);
    this.save(store);
    return clone(run);
  }

  async reconcileRun(id: string, req: ReconcileRequest) {
    await this.tick();
    const store = this.load();
    const run = store.runs.find((r) => r.id === id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, "Execução não encontrada.");
    if (run.status !== "requires_reconciliation")
      throw new VerticeApiError("INVALID_STATE", 422, "Execução não requer reconciliação.");
    const next: Record<ReconcileRequest["action"], RunDetail["status"]> = {
      verify_remote: "requires_reconciliation",
      mark_already_committed: "succeeded",
      authorize_single_retry: "queued",
      abort: "cancelled",
    };
    run.status = next[req.action];
    if (run.status === "succeeded" || run.status === "cancelled") run.finished_at = new Date().toISOString();
    this.save(store);
    return clone(run);
  }

  async listApprovals(status?: ApprovalStatus): Promise<Approval[]> {
    await this.tick();
    return clone(this.load().approvals.filter((a) => !status || a.status === status));
  }

  async decideApproval(id: string, req: DecideApprovalRequest) {
    await this.tick();
    const store = this.load();
    const apr = store.approvals.find((a) => a.id === id);
    if (!apr) throw new VerticeApiError("NOT_FOUND", 404, "Aprovação não encontrada.");
    if (apr.revision !== req.expected_revision)
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Esta aprovação foi alterada por outra pessoa.");
    if (apr.status !== "pending")
      throw new VerticeApiError("INVALID_STATE", 422, "Aprovação não está pendente.");
    apr.status = req.decision;
    apr.revision += 1;
    const run = store.runs.find((r) => r.id === apr.run_id);
    if (run && run.status === "waiting_approval") {
      run.status = req.decision === "approved" ? "succeeded" : "cancelled";
      run.finished_at = new Date().toISOString();
    }
    this.save(store);
    return clone(apr);
  }

  async resolveQuarantine(id: string, req: ResolveQuarantineRequest) {
    await this.tick();
    const store = this.load();
    const q = store.quarantine.find((x) => x.id === id);
    if (!q) throw new VerticeApiError("NOT_FOUND", 404, "Registro em quarentena não encontrado.");
    if (q.revision !== req.expected_revision)
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Este registro foi alterado por outra pessoa.");
    if (q.status !== "open") throw new VerticeApiError("INVALID_STATE", 422, "Registro já tratado.");
    q.status = req.action === "release" ? "released" : "discarded";
    q.revision += 1;
    this.save(store);
    return clone(q);
  }

  async getOperationsOverview(period: OverviewPeriod) {
    await this.tick();
    return computeOverview(this.load(), period);
  }
}
