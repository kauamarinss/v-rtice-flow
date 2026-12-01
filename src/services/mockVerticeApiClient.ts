import {
  VerticeApiError,
  type Approval,
  type ApprovalStatus,
  type CreateWorkflowRequest,
  type DecideApprovalRequest,
  type Department,
  type ExternalOp,
  type IVerticeApiClient,
  type OverviewPeriod,
  type PatchDraftRequest,
  type PrototypeSnapshot,
  type QuarantineRecord,
  type ReconcileExternalOpRequest,
  type ReconcileRequest,
  type ResolveQuarantineRequest,
  type RunDetail,
  type RunFilter,
  type RunStep,
  type RunSummary,
  type StartRunRequest,
  type TransitionWorkflowStatusRequest,
  type ValidationIssue,
  type ValidationReport,
  type WorkflowDetail,
  type WorkflowGraph,
  type WorkflowStatus,
  type WorkflowSummary,
} from "@/types/verticeApi";
import {
  calculateItemLineCents,
  centsToDecimal,
  exceedsAllowanceCeilingDecimal,
  isDifferentFromSuggested,
  maxAllowanceQty,
  normalizeDecimalQuantityInput,
  parseCanonicalDecimalScaled,
} from "@/lib/format";
import {
  buildAntiRuptureCurveAGraph,
  buildThreeWayMatchGraph,
  createSeedStore,
  syncWorkflowGraphCounts,
  type MockStore,
} from "./mockSeed";
import { computeOverview } from "./mockOverview";

export const MOCK_STORE_KEY = "vertice_mock_store_v2_1_1";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_OWNER_BY_DEPARTMENT: Record<Department, string> = {
  financeiro_fiscal: "Controladoria — Contas a Pagar",
  compras: "Suprimentos — Planejamento",
  operacoes: "Logística — Operações Integradas",
  comercial: "Operações Comerciais — Governança",
};

function nextWorkflowIdentifiers(store: MockStore): { id: string; code: string } {
  let maxSeq = store.workflows.length;
  for (const wf of store.workflows) {
    const codeMatch = /^AUTO-(\d+)$/i.exec(wf.code);
    if (codeMatch?.[1]) maxSeq = Math.max(maxSeq, Number.parseInt(codeMatch[1], 10));
    const idMatch = /^wf_auto_(\d+)$/i.exec(wf.id);
    if (idMatch?.[1]) maxSeq = Math.max(maxSeq, Number.parseInt(idMatch[1], 10));
  }
  const next = maxSeq + 1;
  const padded = String(next).padStart(2, "0");
  return { id: `wf_auto_${padded}`, code: `AUTO-${padded}` };
}

function deriveAssistantTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) return "Nova automação híbrida";
  const firstClause = cleaned.split(/[.!?;]/)[0]?.trim() ?? cleaned;
  const capitalized = firstClause.charAt(0).toUpperCase() + firstClause.slice(1);
  return capitalized.length > 64 ? `${capitalized.slice(0, 61).trimEnd()}…` : capitalized;
}

function runLocalStructuralCheck(graph: WorkflowGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (graph.nodes.length === 0) {
    issues.push({
      severity: "warning",
      code: "EMPTY_GRAPH",
      message: "O rascunho ainda não possui etapas desenhadas.",
    });
    return issues;
  }

  const ids = new Set(graph.nodes.map((x) => x.id));
  for (const edge of graph.edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) {
      issues.push({
        severity: "error",
        code: "DANGLING_EDGE",
        message: `Conexão ${edge.id} aponta para etapa inexistente.`,
      });
    }
  }

  if (!graph.nodes.some((n) => n.kind === "source")) {
    issues.push({
      severity: "warning",
      code: "MISSING_SOURCE",
      message: "Nenhuma etapa de entrada (fonte) foi definida neste fluxo.",
    });
  }

  if (!graph.nodes.some((n) => n.kind === "terminal")) {
    issues.push({
      severity: "warning",
      code: "MISSING_TERMINAL",
      message: "Nenhuma etapa terminal (desfecho) foi definida neste fluxo.",
    });
  }

  for (const node of graph.nodes) {
    const hasIn = graph.edges.some((x) => x.target === node.id);
    const hasOut = graph.edges.some((x) => x.source === node.id);
    if (node.kind !== "source" && !hasIn) {
      issues.push({
        severity: "error",
        code: "UNREACHABLE_NODE",
        message: `"${node.label}" não recebe nenhuma conexão.`,
        node_id: node.id,
      });
    }
    if (node.kind !== "terminal" && !hasOut) {
      issues.push({
        severity: "warning",
        code: "DEAD_END",
        message: `"${node.label}" não leva a nenhuma etapa.`,
        node_id: node.id,
      });
    }
  }

  return issues;
}

function computeNextActiveVersion(
  current: string | null,
  targetStatus: WorkflowStatus,
): string | null {
  if (targetStatus === "draft_only" || targetStatus === "archived") {
    return null;
  }
  const match = current ? /^v(\d+)\.(\d+)/.exec(current) : null;
  const major = match?.[1] ? Number.parseInt(match[1], 10) : 1;
  const minor = match?.[2] ? Number.parseInt(match[2], 10) : 0;
  if (targetStatus === "shadow") {
    const nextMinor = current ? minor + 1 : 0;
    return `v${major}.${nextMinor}-sombra`;
  }
  const nextMinor = current ? (current.endsWith("-sombra") ? minor : minor + 1) : 0;
  return `v${major}.${nextMinor}`;
}

function nextRunId(store: MockStore): string {
  let maxId = 1043;
  for (const r of store.runs) {
    const m = /^run_(\d+)$/.exec(r.id);
    if (m?.[1]) maxId = Math.max(maxId, Number.parseInt(m[1], 10));
  }
  return `run_${maxId + 1}`;
}

function traceSimulatedPath(
  graph: WorkflowGraph,
  startedAt: string,
  workflowCode: string,
  runId: string,
): { steps: RunStep[]; totalDurationMs: number; aiStepCount: number } {
  if (graph.nodes.length === 0) return { steps: [], totalDurationMs: 0, aiStepCount: 0 };
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const sources = graph.nodes.filter((n) => n.kind === "source");
  const startNodes = sources.length > 0 ? sources : [graph.nodes[0]!];

  const visited = new Set<string>();
  const orderedIds: string[] = [];

  // 1. Inclui todas as fontes de entrada reais na ordem
  for (const src of startNodes) {
    if (!visited.has(src.id)) {
      visited.add(src.id);
      orderedIds.push(src.id);
    }
  }

  // 2. Percorre o caminho principal preferindo ramos híbridos (IA -> aprovação -> aprovado)
  let currentId: string | undefined = startNodes[0]?.id;
  let guard = 0;
  while (currentId && guard < graph.nodes.length + 4) {
    guard += 1;
    const outgoing = graph.edges.filter((edge) => edge.source === currentId && nodeMap.has(edge.target));
    if (outgoing.length === 0) break;

    const currentNode = nodeMap.get(currentId);
    let chosen = outgoing[0]!;

    if (currentNode?.kind === "decision") {
      const aiBranch = outgoing.find((ed) => nodeMap.get(ed.target)?.kind === "ai_agent");
      const approvalBranch = outgoing.find((ed) => nodeMap.get(ed.target)?.kind === "approval");
      chosen = aiBranch ?? approvalBranch ?? outgoing[0]!;
    } else if (currentNode?.kind === "approval") {
      const approvedBranch = outgoing.find((ed) => ed.condition === "approved");
      chosen = approvedBranch ?? outgoing[0]!;
    }

    if (visited.has(chosen.target)) break;
    visited.add(chosen.target);
    orderedIds.push(chosen.target);
    currentId = chosen.target;

    if (nodeMap.get(currentId)?.kind === "terminal") break;
  }

  const baseMs = Date.parse(startedAt);
  let cursorMs = 0;
  let aiStepCount = 0;

  const durationByKind: Record<WorkflowGraph["nodes"][number]["kind"], number> = {
    source: 340,
    deterministic: 210,
    ai_agent: 1_480,
    decision: 45,
    approval: 180,
    action: 260,
    terminal: 120,
  };

  const steps: RunStep[] = orderedIds.map((nodeId, idx) => {
    const node = nodeMap.get(nodeId)!;
    if (node.kind === "ai_agent") aiStepCount += 1;
    const stepDuration = durationByKind[node.kind] + idx * 25;
    const stepStartedAt = new Date(baseMs + cursorMs).toISOString();
    const stepFinishedAt = new Date(baseMs + cursorMs + stepDuration).toISOString();
    cursorMs += stepDuration + 60;

    const stepKey = typeof node.config["step_key"] === "string" ? ` (${node.config["step_key"]})` : "";
    const hasQuarantinePort =
      node.config["failure_mode"] === "quarantine" || node.config["quarantine_port"] === true;
    const quarantineTag = hasQuarantinePort ? " · 0 linhas retidas na porta quarantined" : "";
    const connector =
      typeof node.config["connector"] === "string" ? node.config["connector"] : "Motor Vértice";
    const summaryByKind: Record<typeof node.kind, string> = {
      source: `Leitura demonstrativa concluída${stepKey}${quarantineTag} (simulação local)`,
      deterministic: `Regra determinística avaliada${quarantineTag} (simulação local)`,
      ai_agent: "Parecer estruturado gerado em modo demonstrativo — sem chamada a LLM externo",
      decision: "Ramificação avaliada sobre massa demonstrativa (simulação local)",
      approval: "Prévia de alçada validada em modo simulação — sem escrita externa",
      action: "Efeito externo bloqueado fisicamente pelo modo simulation (simulação local)",
      terminal: "Desfecho alcançado em simulação local sem impacto em produção",
    };

    const stepIdemKey =
      node.kind === "approval" || node.kind === "action" || node.kind === "terminal"
        ? `idem_${runId}_${node.id}`
        : null;

    return {
      node_id: node.id,
      label: node.label,
      node_kind: node.kind,
      status: "succeeded",
      started_at: stepStartedAt,
      finished_at: stepFinishedAt,
      duration_ms: stepDuration,
      output_summary: summaryByKind[node.kind],
      quarantine_port: hasQuarantinePort,
      ...(hasQuarantinePort ? { quarantined_rows_count: 0 } : {}),
      ...(stepIdemKey ? { idempotency_key: stepIdemKey } : {}),
      input_payload: {
        workflow_code: workflowCode,
        node_id: node.id,
        node_kind: node.kind,
        connector,
        mode: "simulation",
      },
      output_payload: {
        status: "succeeded",
        external_write_executed: false,
        quarantined_rows: 0,
        mock_prototype: true,
      },
      audit_notes: [
        {
          at: stepFinishedAt,
          kind: "system",
          actor: "Simulador Local Vértice",
          summary: "Etapa percorrida em Modo Protótipo (Mocks Locais) sem efeitos externos.",
        },
      ],
    };
  });

  return { steps, totalDurationMs: cursorMs, aiStepCount };
}

function deriveRunGovernanceFields(
  store: MockStore,
  run: RunDetail,
): Pick<
  RunSummary,
  "pending_summary" | "has_pending_approval" | "has_open_quarantine" | "has_uncertain_external_op"
> {
  const pendingApproval = store.approvals.find(
    (a) => a.run_id === run.id && a.status === "pending",
  );
  const openQuarantine = store.quarantine.find(
    (q) => q.run_id === run.id && q.status === "open",
  );
  const uncertainOp = store.external_ops.find(
    (op) => op.run_id === run.id && op.status === "uncertain",
  );

  const notes: string[] = [];
  if (uncertainOp || run.status === "requires_reconciliation") {
    notes.push("Reconciliação pendente (Zero Retry Cego)");
  }
  if (pendingApproval) {
    notes.push(`Aprovação pendente (${pendingApproval.items.length} itens)`);
  }
  if (openQuarantine) {
    notes.push(`${openQuarantine.rows.length} linha(s) em quarentena`);
  }

  return {
    pending_summary: notes.length > 0 ? notes.join(" · ") : null,
    has_pending_approval: Boolean(pendingApproval),
    has_open_quarantine: Boolean(openQuarantine),
    has_uncertain_external_op: Boolean(uncertainOp || run.status === "requires_reconciliation"),
  };
}

function toSummary(w: WorkflowDetail): WorkflowSummary {
  const synced = syncWorkflowGraphCounts(clone(w));
  const {
    graph: _g,
    budget_cap_cents: _b,
    currency: _c,
    created_from: _cf,
    assistant_starter_prompt: _ap,
    ...rest
  } = synced;
  return rest;
}
function toRunSummary(r: RunDetail, store: MockStore): RunSummary {
  const { steps: _s, idempotency_key: _i, ...rest } = r;
  return {
    ...rest,
    ...deriveRunGovernanceFields(store, r),
  };
}

function isStoreSchemaCurrent(parsed: Partial<MockStore> | null | undefined): parsed is MockStore {
  if (!parsed || parsed.version !== "2.1.1") return false;
  if (!Array.isArray(parsed.activity) || !Array.isArray(parsed.quarantine) || !Array.isArray(parsed.external_ops)) {
    return false;
  }
  if (
    !Array.isArray(parsed.workflows) ||
    !parsed.workflows.every(
      (w) =>
        typeof w.department === "string" &&
        typeof w.deterministic_node_count === "number" &&
        typeof w.ai_node_count === "number" &&
        Array.isArray(w.spark_7d),
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(parsed.approvals) ||
    !parsed.approvals.every(
      (a) =>
        Array.isArray(a.items) &&
        typeof a.expected_preview_sha256 === "string" &&
        a.items.every(
          (it) =>
            typeof it.approved_qty_decimal === "string" &&
            (it.evidence.kind !== "stock_turnover" || typeof it.evidence.wms_position.coverage_days_decimal === "string"),
        ),
    )
  ) {
    return false;
  }
  if (!parsed.quarantine.every((q) => Array.isArray(q.rows) && typeof q.total_rows_ingested === "number")) {
    return false;
  }
  if (
    !Array.isArray(parsed.runs) ||
    !parsed.runs.every(
      (r) =>
        typeof r.workflow_version === "string" &&
        Array.isArray(r.steps) &&
        r.steps.every((s) => typeof s.node_kind === "string"),
    )
  ) {
    return false;
  }
  return true;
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
        const parsed = JSON.parse(raw) as Partial<MockStore>;
        if (isStoreSchemaCurrent(parsed)) return parsed;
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
    return syncWorkflowGraphCounts(clone(wf));
  }

  async createWorkflow(req: CreateWorkflowRequest): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.load();
    const { id, code } = nextWorkflowIdentifiers(store);
    const now = new Date().toISOString();
    const trimmedName = req.name?.trim() ?? "";
    const trimmedDesc = req.description?.trim() ?? "";
    const trimmedOwner = req.owner?.trim() ?? "";
    const trimmedPrompt = req.assistant_prompt?.trim() ?? "";

    let created: WorkflowDetail;

    switch (req.origin) {
      case "blank_assistant": {
        const department: Department = req.department ?? "financeiro_fiscal";
        created = syncWorkflowGraphCounts({
          id,
          code,
          name: trimmedName || deriveAssistantTitle(trimmedPrompt),
          description:
            trimmedDesc ||
            (trimmedPrompt
              ? `Rascunho iniciado com o Assistente Vértice: "${trimmedPrompt}"`
              : "Rascunho em branco aguardando estruturação assistida de etapas determinísticas e agentes de IA."),
          department,
          status: "draft_only",
          revision: 1,
          active_version: null,
          owner: trimmedOwner || DEFAULT_OWNER_BY_DEPARTMENT[department],
          updated_at: now,
          budget_cap_cents: null,
          currency: "BRL",
          node_count: 0,
          deterministic_node_count: 0,
          ai_node_count: 0,
          success_rate_7d_tenths: null,
          runs_7d_count: 0,
          spark_7d: [0, 0, 0, 0, 0, 0, 0],
          created_from: "blank_assistant",
          ...(trimmedPrompt ? { assistant_starter_prompt: trimmedPrompt } : {}),
          graph: { nodes: [], edges: [] },
        });
        break;
      }
      case "template_three_way_match": {
        const department: Department = req.department ?? "financeiro_fiscal";
        created = syncWorkflowGraphCounts({
          id,
          code,
          name: trimmedName || "Auditoria 3-Way Match NFe × Pedido × Recebimento",
          description:
            trimmedDesc ||
            "Cruza XML da NFe, Pedido de Compra no ERP e Conferência Física na Doca/WMS antes de liberar o pagamento.",
          department,
          status: "draft_only",
          revision: 1,
          active_version: null,
          owner: trimmedOwner || DEFAULT_OWNER_BY_DEPARTMENT[department],
          updated_at: now,
          budget_cap_cents: null,
          currency: "BRL",
          node_count: 0,
          deterministic_node_count: 0,
          ai_node_count: 0,
          success_rate_7d_tenths: null,
          runs_7d_count: 0,
          spark_7d: [0, 0, 0, 0, 0, 0, 0],
          created_from: "template_three_way_match",
          graph: buildThreeWayMatchGraph(),
        });
        break;
      }
      case "template_anti_rupture_curve_a": {
        const department: Department = req.department ?? "compras";
        created = syncWorkflowGraphCounts({
          id,
          code,
          name: trimmedName || "Reposição Anti-Ruptura Curva A",
          description:
            trimmedDesc ||
            "Projeta ruptura de itens Curva A, sugere pedidos de reposição e bloqueia acima do teto orçamentário.",
          department,
          status: "draft_only",
          revision: 1,
          active_version: null,
          owner: trimmedOwner || DEFAULT_OWNER_BY_DEPARTMENT[department],
          updated_at: now,
          budget_cap_cents: 25_000_000,
          currency: "BRL",
          node_count: 0,
          deterministic_node_count: 0,
          ai_node_count: 0,
          success_rate_7d_tenths: null,
          runs_7d_count: 0,
          spark_7d: [0, 0, 0, 0, 0, 0, 0],
          created_from: "template_anti_rupture_curve_a",
          graph: buildAntiRuptureCurveAGraph(),
        });
        break;
      }
    }

    store.workflows.unshift(created);
    this.save(store);
    return clone(created);
  }

  async duplicateWorkflow(id: string): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.load();
    const source = store.workflows.find((w) => w.id === id);
    if (!source) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);

    const nextIds = nextWorkflowIdentifiers(store);
    const now = new Date().toISOString();
    const baseName = source.name.replace(/\s*\(Cópia(?:\s+\d+)?\)$/i, "");
    const duplicated: WorkflowDetail = syncWorkflowGraphCounts({
      ...clone(source),
      id: nextIds.id,
      code: nextIds.code,
      name: `${baseName} (Cópia)`,
      status: "draft_only",
      revision: 1,
      active_version: null,
      updated_at: now,
      success_rate_7d_tenths: null,
      runs_7d_count: 0,
      spark_7d: [0, 0, 0, 0, 0, 0, 0],
    });

    store.workflows.unshift(duplicated);
    this.save(store);
    return clone(duplicated);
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
    syncWorkflowGraphCounts(wf);
    wf.updated_at = new Date().toISOString();
    this.save(store);
    return clone(wf);
  }

  async transitionWorkflowStatus(
    id: string,
    req: TransitionWorkflowStatusRequest,
  ): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.load();
    const wf = store.workflows.find((w) => w.id === id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
    if (wf.revision !== req.expected_revision) {
      throw new VerticeApiError(
        "REVISION_CONFLICT",
        409,
        `Revisão esperada ${req.expected_revision}, atual ${wf.revision}. Recarregue a revisão mais recente antes de alterar o estágio.`,
      );
    }
    if (wf.status === req.target_status) {
      throw new VerticeApiError("INVALID_STATE", 422, "A automação já se encontra neste estágio.");
    }
    if (wf.status === "archived" && req.target_status !== "draft_only") {
      throw new VerticeApiError(
        "INVALID_STATE",
        422,
        "Reative o fluxo como Rascunho antes de promovê-lo para Modo sombra ou Produção.",
      );
    }
    if (req.target_status === "shadow" || req.target_status === "published") {
      if (wf.graph.nodes.length === 0) {
        throw new VerticeApiError(
          "VALIDATION_FAILED",
          422,
          "Adicione ao menos uma etapa ao grafo antes de promover para Modo sombra ou Produção.",
        );
      }
      const issues = runLocalStructuralCheck(wf.graph);
      const firstError = issues.find((issue) => issue.severity === "error");
      if (firstError) {
        throw new VerticeApiError(
          "VALIDATION_FAILED",
          422,
          `Corrija os erros estruturais antes de promover o fluxo: ${firstError.message}`,
        );
      }
    }

    wf.status = req.target_status;
    wf.active_version = computeNextActiveVersion(wf.active_version, req.target_status);
    wf.revision += 1;
    syncWorkflowGraphCounts(wf);
    wf.updated_at = new Date().toISOString();
    this.save(store);
    return clone(wf);
  }

  /** Pré-checagem estrutural simulada no cliente — NÃO é o compilador do servidor. */
  async validateWorkflow(id: string, draftGraph?: WorkflowGraph): Promise<ValidationReport> {
    const wf = await this.getWorkflow(id);
    const graphToCheck = draftGraph ?? wf.graph;
    const issues = runLocalStructuralCheck(graphToCheck);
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
    const store = this.load();
    return store.runs
      .filter(
        (r) =>
          (!filter.workflow_id || r.workflow_id === filter.workflow_id) &&
          (!filter.status || r.status === filter.status) &&
          (!filter.mode || r.mode === filter.mode),
      )
      .map((r) => toRunSummary(r, store));
  }

  async getRun(id: string) {
    await this.tick();
    const store = this.load();
    const run = store.runs.find((r) => r.id === id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, `Execução ${id} não encontrada.`);
    return {
      ...clone(run),
      ...deriveRunGovernanceFields(store, run),
    };
  }

  async startRun(req: StartRunRequest) {
    await this.tick();
    const store = this.load();
    const wf = store.workflows.find((w) => w.id === req.workflow_id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, "Fluxo não encontrado.");
    if (req.mode === "production" && wf.status !== "published")
      throw new VerticeApiError("INVALID_STATE", 422, "Somente fluxos publicados executam em produção.");

    const graphForRun = req.mode === "simulation" && req.draft_graph ? req.draft_graph : wf.graph;
    if (req.mode === "simulation" && graphForRun.nodes.length === 0) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Adicione ao menos uma etapa ao grafo antes de simular a execução.",
      );
    }

    const now = new Date().toISOString();
    const id = nextRunId(store);
    const traced =
      req.mode === "simulation"
        ? traceSimulatedPath(graphForRun, now, wf.code, id)
        : { steps: [], totalDurationMs: 0, aiStepCount: 0 };
    const simAmountCents =
      req.mode === "simulation"
        ? wf.budget_cap_cents !== null
          ? Math.min(wf.budget_cap_cents, 1_845_000)
          : 1_287_340
        : null;
    const finishedAt =
      req.mode === "simulation"
        ? new Date(Date.parse(now) + traced.totalDurationMs).toISOString()
        : null;

    const run: RunDetail = {
      id,
      workflow_id: wf.id,
      workflow_code: wf.code,
      workflow_name: wf.name,
      workflow_version: wf.active_version ? `${wf.active_version} · r${wf.revision}` : `r${wf.revision} · rascunho`,
      mode: req.mode,
      status: req.mode === "simulation" ? "succeeded" : "queued",
      started_at: now,
      finished_at: finishedAt,
      duration_ms: req.mode === "simulation" ? traced.totalDurationMs : null,
      estimated_ai_cost_cents: traced.aiStepCount * 38,
      amount_decimal: simAmountCents !== null ? centsToDecimal(simAmountCents) : null,
      reference:
        req.reference?.trim() ||
        (req.mode === "simulation"
          ? `Simulação no editor (r${wf.revision} · Mocks Locais)`
          : "Execução manual"),
      idempotency_key: `idem_${id}`,
      steps: traced.steps,
    };
    store.runs.unshift(run);
    this.save(store);
    return {
      ...clone(run),
      ...deriveRunGovernanceFields(store, run),
    };
  }

  async getExternalOp(idOrRunId: string): Promise<ExternalOp> {
    await this.tick();
    const op = this.load().external_ops.find((x) => x.id === idOrRunId || x.run_id === idOrRunId);
    if (!op) throw new VerticeApiError("NOT_FOUND", 404, `Operação externa ${idOrRunId} não encontrada.`);
    return clone(op);
  }

  async reconcileExternalOp(idOrRunId: string, req: ReconcileExternalOpRequest): Promise<ExternalOp> {
    await this.tick();
    const store = this.load();
    const op = store.external_ops.find((x) => x.id === idOrRunId || x.run_id === idOrRunId);
    if (!op) throw new VerticeApiError("NOT_FOUND", 404, "Operação externa não encontrada.");
    const run = store.runs.find((r) => r.id === op.run_id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, "Execução vinculada não encontrada.");

    if (run.mode !== "production") {
      throw new VerticeApiError(
        "INVALID_STATE",
        422,
        "Apenas execuções em produção podem operar reconciliação de efeito externo.",
      );
    }
    if (req.expected_revision !== undefined && op.revision !== req.expected_revision) {
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Esta operação externa foi atualizada por outro operador.");
    }
    if (run.status !== "requires_reconciliation" || op.status !== "uncertain") {
      throw new VerticeApiError("INVALID_STATE", 422, "Esta operação externa já foi reconciliada.");
    }

    const note = req.note?.trim() ?? "";
    const remoteRef = req.remote_ref?.trim() ?? "";
    const now = new Date().toISOString();

    switch (req.action) {
      case "verify_remote": {
        op.last_verification = {
          checked_at: now,
          remote_found: false,
          remote_status: "Simulação local (Mocks Locais) · Nenhum registro efetivado na massa demonstrativa",
          suggested_remote_ref: null,
          summary: `Simulação visual de interface para ${op.idempotency_key} (nenhuma chamada real ao SAP S/4HANA foi realizada): nenhuma fatura efetivada automaticamente consta no mock local. Se houve escrituração manual pela controladoria, registre a referência em "Marcar como já efetivado"; caso contrário, autorize 1 única tentativa ou aborte.`,
        };
        op.audit_log.push({
          at: now,
          action: "verify_remote",
          ...(note ? { note } : {}),
        });
        op.revision += 1;
        for (const step of run.steps) {
          if (step.status === "requires_reconciliation") {
            step.audit_notes ??= [];
            step.audit_notes.push({
              at: now,
              kind: "reconciliation",
              actor: "Operador (Reconciliação)",
              summary: "Consulta remota simulada executada (verify_remote) — nenhum registro encontrado no mock local.",
              ...(note ? { justification: note } : {}),
            });
          }
        }
        break;
      }
      case "mark_already_committed": {
        if (!remoteRef) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Informe a referência remota (remote_ref) comprovando o efeito já gravado.",
          );
        }
        if (!note) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Nota auditada obrigatória para marcar a operação como já efetivada.",
          );
        }
        op.status = "committed";
        op.remote_ref = remoteRef;
        op.audit_log.push({
          at: now,
          action: "mark_already_committed",
          remote_ref: remoteRef,
          note,
        });
        op.revision += 1;
        run.status = "succeeded";
        run.finished_at = now;
        run.duration_ms = Math.max(0, Date.parse(now) - Date.parse(run.started_at));
        for (const step of run.steps) {
          if (step.status === "requires_reconciliation") {
            step.status = "succeeded";
            step.finished_at = now;
            step.output_summary = `Reconciliado (simulação local) com referência remota ${remoteRef}`;
            step.output_payload = {
              ...(step.output_payload ?? {}),
              reconcile_action: "mark_already_committed",
              remote_ref: remoteRef,
              effect_state: "committed",
              mock_prototype: true,
            };
            step.audit_notes ??= [];
            step.audit_notes.push({
              at: now,
              kind: "reconciliation",
              actor: "Operador (Reconciliação)",
              summary: `Operação marcada como já efetivada (remote_ref: ${remoteRef}).`,
              remote_ref: remoteRef,
              justification: note,
            });
          }
        }
        break;
      }
      case "authorize_single_retry": {
        if (!note) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Nota auditada obrigatória para autorizar uma única nova tentativa.",
          );
        }
        op.status = "retry_authorized";
        op.audit_log.push({
          at: now,
          action: "authorize_single_retry",
          note,
        });
        op.revision += 1;
        run.status = "queued";
        run.finished_at = null;
        run.duration_ms = null;
        for (const step of run.steps) {
          if (step.status === "requires_reconciliation") {
            step.status = "queued";
            step.output_summary = "1 única tentativa autorizada sob a mesma chave de idempotência (simulação local)";
            step.output_payload = {
              ...(step.output_payload ?? {}),
              reconcile_action: "authorize_single_retry",
              effect_state: "retry_authorized",
              idempotency_key: op.idempotency_key,
              mock_prototype: true,
            };
            step.audit_notes ??= [];
            step.audit_notes.push({
              at: now,
              kind: "reconciliation",
              actor: "Operador (Reconciliação)",
              summary: "Autorizada 1 única tentativa controlada sob a mesma chave de idempotência.",
              justification: note,
            });
          }
        }
        break;
      }
      case "abort": {
        if (!note) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Nota auditada obrigatória para abortar a operação externa.",
          );
        }
        op.status = "aborted";
        op.audit_log.push({
          at: now,
          action: "abort",
          note,
        });
        op.revision += 1;
        run.status = "cancelled";
        run.finished_at = now;
        run.duration_ms = Math.max(0, Date.parse(now) - Date.parse(run.started_at));
        for (const step of run.steps) {
          if (step.status === "requires_reconciliation") {
            step.status = "cancelled";
            step.finished_at = now;
            step.output_summary = "Operação abortada por decisão auditada (simulação local)";
            step.output_payload = {
              ...(step.output_payload ?? {}),
              reconcile_action: "abort",
              effect_state: "aborted",
              mock_prototype: true,
            };
            step.audit_notes ??= [];
            step.audit_notes.push({
              at: now,
              kind: "reconciliation",
              actor: "Operador (Reconciliação)",
              summary: "Operação externa abortada definitivamente sem reenvio.",
              justification: note,
            });
          }
        }
        break;
      }
    }

    this.save(store);
    return clone(op);
  }

  async reconcileRun(id: string, req: ReconcileRequest) {
    const store = this.load();
    const hasExtOp = store.external_ops.some((x) => x.run_id === id);
    if (hasExtOp) {
      await this.reconcileExternalOp(id, {
        action: req.action,
        ...(req.note !== undefined ? { note: req.note } : {}),
        ...(req.remote_ref !== undefined ? { remote_ref: req.remote_ref } : {}),
      });
      return this.getRun(id);
    }
    await this.tick();
    const run = store.runs.find((r) => r.id === id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, "Execução não encontrada.");
    if (run.mode !== "production") {
      throw new VerticeApiError("INVALID_STATE", 422, "Apenas execuções em produção permitem reconciliação.");
    }
    if (run.status !== "requires_reconciliation")
      throw new VerticeApiError("INVALID_STATE", 422, "Execução não requer reconciliação.");
    const note = req.note?.trim() ?? "";
    const remoteRef = req.remote_ref?.trim() ?? "";
    if (req.action === "mark_already_committed" && (!remoteRef || !note)) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Informe remote_ref e nota auditada.");
    }
    if ((req.action === "authorize_single_retry" || req.action === "abort") && !note) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Nota auditada obrigatória.");
    }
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

  async getApproval(id: string): Promise<Approval> {
    await this.tick();
    const apr = this.load().approvals.find((a) => a.id === id);
    if (!apr) throw new VerticeApiError("NOT_FOUND", 404, `Aprovação ${id} não encontrada.`);
    return clone(apr);
  }

  async decideApproval(id: string, req: DecideApprovalRequest) {
    await this.tick();
    const store = this.load();
    const apr = store.approvals.find((a) => a.id === id);
    if (!apr) throw new VerticeApiError("NOT_FOUND", 404, "Aprovação não encontrada.");

    const idempotencyKey = req.idempotency_key.trim();
    if (!idempotencyKey) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Chave de idempotência (idempotency_key) obrigatória.");
    }
    if (apr.status !== "pending" && apr.decision_idempotency_key === idempotencyKey) {
      return clone(apr);
    }

    if (req.expected_revision !== undefined && apr.revision !== req.expected_revision) {
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Esta aprovação foi alterada por outra pessoa.");
    }
    if (apr.status !== "pending") {
      throw new VerticeApiError("INVALID_STATE", 422, "Aprovação não está pendente.");
    }
    const expectedHash = req.expected_preview_sha256.trim();
    if (!expectedHash) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Hash da prévia do lote (expected_preview_sha256) obrigatório.");
    }
    if (expectedHash !== apr.expected_preview_sha256) {
      throw new VerticeApiError("REVISION_CONFLICT", 409, "O resumo do lote foi alterado antes da confirmação.");
    }

    const justification = req.justification?.trim() ?? "";
    const nextItems = clone(apr.items);
    const knownItemIds = new Set(nextItems.map((it) => it.id));

    if (req.selected_item_ids !== undefined) {
      for (const selId of req.selected_item_ids) {
        if (!knownItemIds.has(selId)) {
          throw new VerticeApiError("VALIDATION_FAILED", 422, `Item ${selId} não pertence a este lote.`);
        }
      }
      const selectedSet = new Set(req.selected_item_ids);
      for (const item of nextItems) {
        item.selected = selectedSet.has(item.id);
      }
    }

    if (req.item_overrides !== undefined) {
      for (const [overrideId, rawDecimal] of Object.entries(req.item_overrides)) {
        if (!knownItemIds.has(overrideId)) {
          throw new VerticeApiError("VALIDATION_FAILED", 422, `Item ${overrideId} não pertence a este lote.`);
        }
        if (parseCanonicalDecimalScaled(rawDecimal) === null) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            `Quantidade inválida em item_overrides[${overrideId}]: informe string decimal exata (ex.: "120").`,
          );
        }
      }
    }

    for (const item of nextItems) {
      const overrideRaw = req.item_overrides?.[item.id];
      const canonicalQty =
        overrideRaw !== undefined
          ? normalizeDecimalQuantityInput(overrideRaw)
          : String(item.suggested_qty);

      if (canonicalQty === null) {
        throw new VerticeApiError(
          "VALIDATION_FAILED",
          422,
          `Quantidade inválida para o item ${item.sku}: informe string decimal exata.`,
        );
      }

      if (item.selected && req.decision === "approved") {
        const scaled = parseCanonicalDecimalScaled(canonicalQty);
        if (scaled === null || scaled <= 0n) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            `Quantidade aprovada do item ${item.sku} deve ser maior que zero (ou desmarque o item).`,
          );
        }
        if (exceedsAllowanceCeilingDecimal(canonicalQty, item.suggested_qty)) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            `Item ${item.sku} excede o teto de alçada (+20%: máx. ${maxAllowanceQty(item.suggested_qty)} ${item.unit}).`,
          );
        }
        item.approved_qty_decimal = canonicalQty;
        item.approved_qty = Number(scaled / 10_000n);
      } else {
        item.selected = req.decision === "approved" ? item.selected : false;
        item.approved_qty_decimal = "0";
        item.approved_qty = 0;
      }
    }

    if (req.decision === "approved" && nextItems.length > 0 && !nextItems.some((it) => it.selected)) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Selecione ao menos um item para aprovar o lote ou utilize a rejeição total.",
      );
    }

    const hasAdjustments = nextItems.some(
      (it) => !it.selected || isDifferentFromSuggested(it.approved_qty_decimal, it.suggested_qty),
    );

    if ((req.decision === "rejected" || hasAdjustments) && !justification) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Justificativa obrigatória sempre que houver item desmarcado, quantidade ajustada ou rejeição total.",
      );
    }

    let approvedTotalBigInt = 0n;
    if (req.decision === "approved") {
      if (nextItems.length > 0) {
        for (const it of nextItems) {
          if (it.selected) {
            approvedTotalBigInt += BigInt(calculateItemLineCents(it.approved_qty_decimal, it.unit_price_cents));
          }
        }
      } else {
        approvedTotalBigInt = BigInt(apr.suggested_total_cents);
      }
    }
    const approvedTotalCents = Number(approvedTotalBigInt);
    const now = new Date().toISOString();

    apr.items = nextItems;
    apr.approved_total_cents = approvedTotalCents;
    if (req.decision === "approved") {
      apr.amount_decimal = centsToDecimal(approvedTotalCents);
    }
    apr.status = req.decision;
    apr.revision += 1;
    apr.decided_at = now;
    apr.decision_idempotency_key = idempotencyKey;
    if (justification) {
      apr.justification = justification;
      apr.decision_comment = justification;
    }

    const run = store.runs.find((r) => r.id === apr.run_id);
    if (run && run.status === "waiting_approval") {
      run.status = req.decision === "approved" ? "succeeded" : "cancelled";
      run.finished_at = now;
      run.duration_ms = Math.max(0, Date.parse(now) - Date.parse(run.started_at));
      if (req.decision === "approved") {
        run.amount_decimal = centsToDecimal(approvedTotalCents);
      }
      for (const step of run.steps) {
        if (step.status === "waiting_approval") {
          step.status = run.status;
          step.finished_at = now;
          step.duration_ms = step.started_at ? Math.max(0, Date.parse(now) - Date.parse(step.started_at)) : null;
          step.idempotency_key = idempotencyKey;
          step.output_summary =
            req.decision === "approved"
              ? `Lote aprovado (${centsToDecimal(approvedTotalCents)} BRL · simulação local)`
              : "Lote rejeitado pela alçada (simulação local)";
          step.output_payload = {
            ...(step.output_payload ?? {}),
            approval_id: apr.id,
            decision: req.decision,
            approved_total_cents: approvedTotalCents,
            selected_items: nextItems.filter((it) => it.selected).length,
            decision_idempotency_key: idempotencyKey,
            mock_prototype: true,
          };
          step.audit_notes ??= [];
          step.audit_notes.push({
            at: now,
            kind: "approval",
            actor: "Alçada Aprovadora",
            summary:
              req.decision === "approved"
                ? `Lote ${apr.id} aprovado (${nextItems.filter((it) => it.selected).length} de ${nextItems.length} itens · ${centsToDecimal(approvedTotalCents)} BRL).`
                : `Lote ${apr.id} rejeitado integralmente.`,
            ...(justification ? { justification } : {}),
          });
        }
      }
    }

    this.save(store);
    return clone(apr);
  }

  async listQuarantines(runId?: string): Promise<QuarantineRecord[]> {
    await this.tick();
    return clone(this.load().quarantine.filter((q) => !runId || q.run_id === runId));
  }

  async getQuarantine(id: string): Promise<QuarantineRecord> {
    await this.tick();
    const q = this.load().quarantine.find((x) => x.id === id);
    if (!q) throw new VerticeApiError("NOT_FOUND", 404, `Registro em quarentena ${id} não encontrado.`);
    return clone(q);
  }

  async resolveQuarantine(id: string, req: ResolveQuarantineRequest) {
    await this.tick();
    const store = this.load();
    const q = store.quarantine.find((x) => x.id === id);
    if (!q) throw new VerticeApiError("NOT_FOUND", 404, "Registro em quarentena não encontrado.");
    if (q.revision !== req.expected_revision)
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Este registro foi alterado por outra pessoa.");
    if (q.status !== "open") throw new VerticeApiError("INVALID_STATE", 422, "Registro já tratado.");

    const justification = req.justification?.trim() ?? "";
    if (req.action === "discard" && !justification) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Informe uma justificativa auditável para descartar as linhas em quarentena.",
      );
    }

    const now = new Date().toISOString();
    q.status = req.action === "release" ? "released" : "discarded";
    q.revision += 1;
    q.resolved_at = now;
    if (justification) q.discard_justification = justification;

    const linkedRun = store.runs.find((r) => r.id === q.run_id);
    if (linkedRun) {
      const qStep =
        linkedRun.steps.find((s) => (s.quarantined_rows_count ?? 0) > 0) ??
        linkedRun.steps.find((s) => s.quarantine_port);
      if (qStep) {
        qStep.output_payload = {
          ...(qStep.output_payload ?? {}),
          quarantine_id: q.id,
          quarantine_resolution: q.status,
          mock_prototype: true,
        };
        qStep.audit_notes ??= [];
        qStep.audit_notes.push({
          at: now,
          kind: "quarantine",
          actor: "Operador (Quarentena)",
          summary:
            req.action === "discard"
              ? `Lote em quarentena ${q.id} (${q.rows.length} linhas) descartado justificadamente.`
              : `Lote em quarentena ${q.id} liberado para reprocessamento.`,
          ...(justification ? { justification } : {}),
        });
      }
    }

    this.save(store);
    return clone(q);
  }

  async getOperationsOverview(period: OverviewPeriod) {
    await this.tick();
    return computeOverview(this.load(), period);
  }

  async exportPrototypeSnapshot(): Promise<PrototypeSnapshot> {
    await this.tick();
    const store = this.load();
    return {
      mock_prototype: true,
      schema_version: store.version,
      storage_key: MOCK_STORE_KEY,
      exported_at: new Date().toISOString(),
      counts: {
        workflows: store.workflows.length,
        runs: store.runs.length,
        pending_approvals: store.approvals.filter((a) => a.status === "pending").length,
        open_quarantines: store.quarantine.filter((q) => q.status === "open").length,
        uncertain_external_ops: store.external_ops.filter((op) => op.status === "uncertain").length,
      },
      data: {
        workflows: clone(store.workflows),
        runs: clone(store.runs),
        approvals: clone(store.approvals),
        quarantine: clone(store.quarantine),
        external_ops: clone(store.external_ops),
      },
    };
  }

  async resetPrototypeStore(): Promise<void> {
    await this.tick();
    this.resetStore();
    this.load();
  }
}
