import {
  VerticeApiError,
  type CreateWorkflowRequest,
  type Department,
  type PatchDraftRequest,
  type TransitionWorkflowStatusRequest,
  type ValidationIssue,
  type ValidationReport,
  type WorkflowDetail,
  type WorkflowGraph,
  type WorkflowStatus,
  type WorkflowSummary,
} from "@/types/verticeApi";
import {
  buildAntiRuptureCurveAGraph,
  buildThreeWayMatchGraph,
  syncWorkflowGraphCounts,
} from "./seed";
import { clone, getActiveOrgId, type MockStore } from "./store";
import { DEFAULT_ORG_ID } from "./tenants";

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

export function runLocalStructuralCheck(graph: WorkflowGraph): ValidationIssue[] {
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

function toWorkflowSummary(w: WorkflowDetail): WorkflowSummary {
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

function findScopedWorkflow(store: MockStore, id: string): WorkflowDetail | undefined {
  const orgId = getActiveOrgId(store);
  return store.workflows.find((w) => w.id === id && (w.organization_id ?? DEFAULT_ORG_ID) === orgId);
}

export function listWorkflowsOp(store: MockStore): WorkflowSummary[] {
  const orgId = getActiveOrgId(store);
  return store.workflows
    .filter((w) => (w.organization_id ?? DEFAULT_ORG_ID) === orgId)
    .map(toWorkflowSummary);
}

export function getWorkflowOp(store: MockStore, id: string): WorkflowDetail {
  const wf = findScopedWorkflow(store, id);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
  return syncWorkflowGraphCounts(clone(wf));
}

export function createWorkflowOp(store: MockStore, req: CreateWorkflowRequest): WorkflowDetail {
  const orgId = getActiveOrgId(store);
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
        organization_id: orgId,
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
        organization_id: orgId,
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
        organization_id: orgId,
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
  return clone(created);
}

export function duplicateWorkflowOp(store: MockStore, id: string): WorkflowDetail {
  const orgId = getActiveOrgId(store);
  const source = findScopedWorkflow(store, id);
  if (!source) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);

  const nextIds = nextWorkflowIdentifiers(store);
  const now = new Date().toISOString();
  const baseName = source.name.replace(/\s*\(Cópia(?:\s+\d+)?\)$/i, "");
  const duplicated: WorkflowDetail = syncWorkflowGraphCounts({
    ...clone(source),
    id: nextIds.id,
    organization_id: orgId,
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
  return clone(duplicated);
}

export function patchWorkflowDraftOp(
  store: MockStore,
  id: string,
  req: PatchDraftRequest,
): WorkflowDetail {
  const wf = findScopedWorkflow(store, id);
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
  return clone(wf);
}

export function transitionWorkflowStatusOp(
  store: MockStore,
  id: string,
  req: TransitionWorkflowStatusRequest,
): WorkflowDetail {
  const wf = findScopedWorkflow(store, id);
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
  return clone(wf);
}

/** Pré-checagem estrutural simulada no cliente — NÃO é o compilador do servidor. */
export function validateWorkflowOp(
  store: MockStore,
  id: string,
  draftGraph?: WorkflowGraph,
): ValidationReport {
  const wf = getWorkflowOp(store, id);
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
