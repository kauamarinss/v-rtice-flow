import {
  VerticeApiError,
  type CreateWorkflowRequest,
  type DeletionResult,
  type Department,
  type FieldValidationError,
  type GraphNode,
  type JsonValue,
  type NodeOutputField,
  type NodeTestResult,
  type PageRequest,
  type PaginatedResponse,
  type PatchDraftRequest,
  type RotateWebhookSecretRequest,
  type RotatedWebhookSecret,
  type TransitionWorkflowStatusRequest,
  type ValidationReport,
  type WebhookAuthMode,
  type WorkflowDetail,
  type WorkflowFilter,
  type WorkflowGraph,
  type WorkflowStatus,
  type WorkflowSummary,
  type WorkflowTriggers,
  type WorkflowVersionRecord,
  type WorkflowVersionSummary,
} from "@/types/verticeApi";
import { evaluateWorkflowTransition } from "@/domain/governance";
import { validateGraph, type CompileContext } from "@/domain/engine";
import { countActiveFlows, evaluateActiveFlowsQuota } from "@/domain/quotas";
import { computeWorkflowStatusCounts, filterWorkflows } from "@/domain/workflows";
import { recordAuditEvent } from "./audit";
import {
  buildAntiRuptureCurveAGraph,
  buildThreeWayMatchGraph,
  syncWorkflowGraphCounts,
} from "./seed";
import { CONNECTOR_CATALOG } from "./connectorsCatalog";
import { paginateItems } from "./pagination";
import { clone, getActiveOrgId, type MockStore } from "./store";
import { buildDefaultEntitlementsForOrg } from "./tenants";

const DEFAULT_OWNER_BY_DEPARTMENT: Record<string, string> = {
  financeiro_fiscal: "Controladoria — Contas a Pagar",
  compras: "Suprimentos — Planejamento",
  operacoes: "Logística — Operações Integradas",
  comercial: "Operações Comerciais — Governança",
};

function resolveDefaultOwner(store: MockStore, orgId: string, department: Department): string {
  const mapped = DEFAULT_OWNER_BY_DEPARTMENT[department];
  if (mapped) return mapped;
  const orgDept = store.departments.find(
    (d) => d.organization_id === orgId && d.slug === department,
  );
  if (orgDept) return `${orgDept.name} — Operação`;
  return "Operações Corporativas";
}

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

function buildCompileContext(
  store: MockStore,
  orgId: string,
  targetStatus: WorkflowStatus,
): CompileContext {
  const allowedVarEnvs =
    targetStatus === "published" || targetStatus === "shadow"
      ? new Set(["all", "production", "shadow"])
      : new Set(["all", "draft"]);

  return {
    targetStatus,
    connections: store.connections.filter((c) => c.organization_id === orgId),
    agents: store.agents.filter((a) => a.organization_id === orgId && a.deleted_at == null),
    aiProviders: store.ai_providers.filter((p) => p.organization_id === orgId),
    variableKeys: store.environment_variables
      .filter((v) => v.organization_id === orgId && allowedVarEnvs.has(v.environment))
      .map((v) => v.key),
  };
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

function computeWorkflowHasRunHistory(
  store: MockStore,
  workflowId: string,
  orgId: string,
): boolean {
  return store.runs.some((r) => r.workflow_id === workflowId && r.organization_id === orgId);
}

function toWorkflowSummary(store: MockStore, w: WorkflowDetail): WorkflowSummary {
  const synced = syncWorkflowGraphCounts(clone(w));
  const orgId = synced.organization_id;
  synced.has_run_history = computeWorkflowHasRunHistory(store, synced.id, orgId);
  const {
    graph: _g,
    budget_cap_cents: _b,
    currency: _c,
    created_from: _cf,
    assistant_starter_prompt: _ap,
    last_edited_by_user_id: _le,
    published_by_user_id: _pb,
    ...rest
  } = synced;
  return rest;
}

/** Garante que qualquer fluxo legado ou recém-criado possua linha do tempo de revisões coerente. */
function ensureWorkflowVersions(store: MockStore, wf: WorkflowDetail): WorkflowVersionRecord[] {
  const existing = store.workflow_versions[wf.id];
  if (Array.isArray(existing) && existing.length > 0) {
    return existing;
  }
  const baseMs = Date.parse(wf.updated_at) || Date.parse("2026-11-29T12:00:00Z");
  const history: WorkflowVersionRecord[] = [];
  if (wf.revision > 1) {
    const prevRev = wf.revision - 1;
    const prevGraph = clone(wf.graph);
    if (prevGraph.nodes.length > 1) {
      const firstEditable = prevGraph.nodes.find(
        (n) => n.kind === "approval" || n.kind === "deterministic",
      );
      if (firstEditable) {
        firstEditable.description = `${firstEditable.description ?? "Regra anterior"} (snapshot anterior r${prevRev})`;
      }
    }
    history.push({
      revision: prevRev,
      saved_at: new Date(baseMs - 86_400_000).toISOString(),
      summary: `Revisão r${prevRev} · Calibração de regras e parâmetros operacionais`,
      status: wf.status === "published" ? "shadow" : "draft_only",
      graph: prevGraph,
    });
  }
  history.push({
    revision: wf.revision,
    saved_at: wf.updated_at,
    summary:
      wf.revision === 1
        ? "Revisão inicial do fluxo"
        : `Revisão r${wf.revision} · Versão atual salva (${wf.graph.nodes.length} etapas)`,
    status: wf.status,
    graph: clone(wf.graph),
  });
  store.workflow_versions[wf.id] = history;
  return history;
}

function appendWorkflowVersion(store: MockStore, wf: WorkflowDetail, summary: string): void {
  const versions = ensureWorkflowVersions(store, wf);
  const filtered = versions.filter((v) => v.revision !== wf.revision);
  filtered.push({
    revision: wf.revision,
    saved_at: wf.updated_at,
    summary,
    status: wf.status,
    graph: clone(wf.graph),
  });
  store.workflow_versions[wf.id] = filtered;
}

function summarizePatchOps(ops: PatchDraftRequest["ops"]): string {
  const added = ops.filter((o) => o.op === "add_node").length;
  const updated = ops.filter((o) => o.op === "update_node").length;
  const removed = ops.filter((o) => o.op === "remove_node").length;
  const edges = ops.filter((o) => o.op === "add_edge" || o.op === "remove_edge").length;
  const meta = ops.some((o) => o.op === "update_metadata");
  const parts: string[] = [];
  if (added > 0) parts.push(`+${added} etapa(s)`);
  if (updated > 0) parts.push(`${updated} etapa(s) ajustada(s)`);
  if (removed > 0) parts.push(`-${removed} etapa(s)`);
  if (edges > 0) parts.push(`${edges} conexão(ões)`);
  if (meta) parts.push("metadados atualizados");
  return parts.length > 0 ? `Rascunho salvo (${parts.join(", ")})` : "Rascunho salvo";
}

function findScopedWorkflow(store: MockStore, id: string): WorkflowDetail | undefined {
  const orgId = getActiveOrgId(store);
  return store.workflows.find(
    (w) => w.id === id && w.organization_id === orgId && w.deleted_at == null,
  );
}

export function listWorkflowsOp(
  store: MockStore,
  filter?: WorkflowFilter,
): PaginatedResponse<WorkflowSummary> {
  const orgId = getActiveOrgId(store);
  const all = store.workflows
    .filter((w) => w.organization_id === orgId && w.deleted_at == null)
    .map((w) => toWorkflowSummary(store, w));
  const orgDepartments = store.departments.filter((d) => d.organization_id === orgId);

  // Calcula status_counts sobre o conjunto filtrado por busca e departamento ANTES da aba `status` e paginação
  const baseForCounts = filterWorkflows(
    all,
    {
      ...(filter?.search !== undefined ? { search: filter.search } : {}),
      ...(filter?.department !== undefined ? { department: filter.department } : {}),
    },
    orgDepartments,
  );
  const status_counts = computeWorkflowStatusCounts(baseForCounts);

  const matched = filter?.status ? filterWorkflows(all, filter, orgDepartments) : baseForCounts;
  const page = paginateItems(matched, {
    ...(filter?.cursor !== undefined ? { cursor: filter.cursor } : {}),
    ...(filter?.limit !== undefined ? { limit: filter.limit } : {}),
  });

  return {
    ...page,
    status_counts,
  };
}

export function getWorkflowOp(store: MockStore, id: string): WorkflowDetail {
  const wf = findScopedWorkflow(store, id);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
  ensureWorkflowVersions(store, wf);
  const result = syncWorkflowGraphCounts(clone(wf));
  result.has_run_history = computeWorkflowHasRunHistory(store, result.id, result.organization_id);
  return result;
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
        owner: trimmedOwner || resolveDefaultOwner(store, orgId, department),
        updated_at: now,
        budget_cap_cents: null,
        currency: "BRL",
        node_count: 0,
        deterministic_node_count: 0,
        ai_node_count: 0,
        success_rate_7d_tenths: null,
        runs_7d_count: 0,
        has_run_history: false,
        spark_7d: [0, 0, 0, 0, 0, 0, 0],
        created_from: "blank_assistant",
        ...(trimmedPrompt ? { assistant_starter_prompt: trimmedPrompt } : {}),
        last_edited_by_user_id: store.session.user.id,
        published_by_user_id: null,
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
        owner: trimmedOwner || resolveDefaultOwner(store, orgId, department),
        updated_at: now,
        budget_cap_cents: null,
        currency: "BRL",
        node_count: 0,
        deterministic_node_count: 0,
        ai_node_count: 0,
        success_rate_7d_tenths: null,
        runs_7d_count: 0,
        has_run_history: false,
        spark_7d: [0, 0, 0, 0, 0, 0, 0],
        created_from: "template_three_way_match",
        last_edited_by_user_id: store.session.user.id,
        published_by_user_id: null,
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
        owner: trimmedOwner || resolveDefaultOwner(store, orgId, department),
        updated_at: now,
        budget_cap_cents: 25_000_000,
        currency: "BRL",
        node_count: 0,
        deterministic_node_count: 0,
        ai_node_count: 0,
        success_rate_7d_tenths: null,
        runs_7d_count: 0,
        has_run_history: false,
        spark_7d: [0, 0, 0, 0, 0, 0, 0],
        created_from: "template_anti_rupture_curve_a",
        last_edited_by_user_id: store.session.user.id,
        published_by_user_id: null,
        graph: buildAntiRuptureCurveAGraph(),
      });
      break;
    }
  }

  ensureWorkflowVersions(store, created);
  store.workflows.unshift(created);
  recordAuditEvent(store, {
    action: "workflow.created",
    entity_type: "workflow",
    entity_id: created.id,
    entity_label: `${created.code} · ${created.name}`,
    summary: `Automação ${created.code} criada em rascunho.`,
  });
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
    has_run_history: false,
    spark_7d: [0, 0, 0, 0, 0, 0, 0],
    last_edited_by_user_id: store.session.user.id,
    published_by_user_id: null,
  });
  ensureWorkflowVersions(store, duplicated);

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
  ensureWorkflowVersions(store, wf);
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
  ensureWorkflowVersions(store, wf);
  wf.revision += 1;
  syncWorkflowGraphCounts(wf);
  wf.updated_at = new Date().toISOString();
  wf.last_edited_by_user_id = store.session.user.id;
  appendWorkflowVersion(store, wf, summarizePatchOps(req.ops));
  recordAuditEvent(store, {
    action: "workflow.updated",
    entity_type: "workflow",
    entity_id: wf.id,
    entity_label: `${wf.code} · ${wf.name}`,
    summary: `Rascunho atualizado para revisão r${wf.revision}.`,
  });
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
  const orgId = getActiveOrgId(store);
  const sodEnforced = store.org_security_settings[orgId]?.sod_enforced ?? true;
  const orgFreezeWindows = store.freeze_windows.filter((fw) => fw.organization_id === orgId);
  const governance = evaluateWorkflowTransition({
    targetStatus: req.target_status,
    actorUserId: store.session.user.id,
    lastEditedByUserId: wf.last_edited_by_user_id,
    sodEnforced,
    activeFreezeWindows: orgFreezeWindows,
    workflowDepartment: wf.department,
  });
  if (!governance.allowed) {
    throw new VerticeApiError(
      "GOVERNANCE_BLOCKED",
      409,
      governance.message,
      [],
      undefined,
      governance.details,
    );
  }
  if (wf.status === req.target_status) {
    throw new VerticeApiError("INVALID_STATE", 409, "A automação já se encontra neste estágio.");
  }
  if (wf.status === "archived" && req.target_status !== "draft_only") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "Reative o fluxo como Rascunho antes de promovê-lo para Modo sombra ou Produção.",
    );
  }
  if (req.target_status === "shadow" || req.target_status === "published") {
    const org = store.organizations.find((o) => o.id === orgId && o.deleted_at == null);
    const entitlements = org ? (org.entitlements ?? buildDefaultEntitlementsForOrg(org)) : null;
    if (entitlements) {
      const usedFlows = countActiveFlows(
        store.workflows.filter((w) => w.organization_id === orgId),
      );
      const quotaDecision = evaluateActiveFlowsQuota({
        used: usedFlows,
        limit: entitlements.max_active_flows,
        currentStatus: wf.status,
        targetStatus: req.target_status,
      });
      if (!quotaDecision.allowed) {
        throw new VerticeApiError(
          quotaDecision.code,
          quotaDecision.status,
          quotaDecision.message,
          [],
          undefined,
          quotaDecision.details,
        );
      }
    }

    const issues = validateGraph(wf.graph, buildCompileContext(store, orgId, req.target_status));
    const errorIssues = issues.filter((issue) => issue.severity === "error");
    if (errorIssues.length > 0) {
      const fieldErrors: FieldValidationError[] = errorIssues.map((issue) => ({
        field: issue.node_id
          ? issue.code === "CONNECTION_DRAFT_IN_PRODUCTION" || issue.code === "CONNECTION_REQUIRED"
            ? `nodes.${issue.node_id}.connection_id`
            : `nodes.${issue.node_id}`
          : "graph",
        message: issue.message,
        code: issue.code,
      }));
      throw new VerticeApiError("VALIDATION_ERROR", 422, errorIssues[0]!.message, fieldErrors);
    }
  }

  ensureWorkflowVersions(store, wf);
  const previousStatus = wf.status;
  wf.status = req.target_status;
  wf.active_version = computeNextActiveVersion(wf.active_version, req.target_status);
  if (req.target_status === "published") {
    wf.published_by_user_id = store.session.user.id;
  }
  wf.revision += 1;
  syncWorkflowGraphCounts(wf);
  wf.updated_at = new Date().toISOString();
  appendWorkflowVersion(
    store,
    wf,
    req.note
      ? `Estágio alterado para ${req.target_status}: ${req.note}`
      : `Estágio alterado para ${req.target_status}`,
  );
  const auditAction =
    req.target_status === "archived"
      ? "workflow.archived"
      : req.target_status === "published" || req.target_status === "shadow"
        ? "workflow.published"
        : "workflow.updated";
  recordAuditEvent(store, {
    action: auditAction,
    entity_type: "workflow",
    entity_id: wf.id,
    entity_label: `${wf.code} · ${wf.name}`,
    summary: `Estágio alterado de ${previousStatus} para ${req.target_status}.`,
    changes: [{ field: "status", from: previousStatus, to: req.target_status }],
  });
  return clone(wf);
}

export function listWorkflowVersionsOp(
  store: MockStore,
  id: string,
  page?: PageRequest,
): PaginatedResponse<WorkflowVersionSummary> {
  const wf = findScopedWorkflow(store, id);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
  const versions = ensureWorkflowVersions(store, wf);
  const sorted = [...versions].sort((a, b) => {
    const aMs = Date.parse(a.saved_at);
    const bMs = Date.parse(b.saved_at);
    if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && bMs !== aMs) {
      return bMs - aMs;
    }
    return b.revision - a.revision;
  });
  const summaries: WorkflowVersionSummary[] = sorted.map((v) => ({
    revision: v.revision,
    saved_at: v.saved_at,
    summary: v.summary,
    status: v.status,
  }));
  return paginateItems(summaries, page, {
    defaultLimit: 25,
    maxLimit: 100,
    searchMatcher: (item, q) =>
      `r${item.revision} ${item.summary} ${item.status}`.toLowerCase().includes(q),
  });
}

export function getWorkflowVersionOp(
  store: MockStore,
  id: string,
  revision: number,
): WorkflowVersionRecord {
  const wf = findScopedWorkflow(store, id);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
  const versions = ensureWorkflowVersions(store, wf);
  const target = versions.find((v) => v.revision === revision);
  if (!target) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Revisão r${revision} não encontrada no histórico do fluxo ${wf.code}.`,
    );
  }
  return clone(target);
}

export function restoreWorkflowVersionOp(
  store: MockStore,
  id: string,
  revision: number,
  expectedRevision: number,
): WorkflowDetail {
  const wf = findScopedWorkflow(store, id);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
  if (wf.revision !== expectedRevision) {
    throw new VerticeApiError(
      "REVISION_CONFLICT",
      409,
      `Revisão esperada ${expectedRevision}, atual ${wf.revision}. Recarregue a revisão mais recente antes de restaurar.`,
    );
  }
  const versions = ensureWorkflowVersions(store, wf);
  const target = versions.find((v) => v.revision === revision);
  if (!target) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Revisão r${revision} não encontrada no histórico do fluxo ${wf.code}.`,
    );
  }

  wf.graph = clone(target.graph);
  wf.revision += 1;
  wf.updated_at = new Date().toISOString();
  wf.last_edited_by_user_id = store.session.user.id;
  syncWorkflowGraphCounts(wf);
  appendWorkflowVersion(
    store,
    wf,
    `Restaurado a partir da revisão r${revision} como novo rascunho`,
  );
  return clone(wf);
}

function getFallbackOutputSchemaForNode(node: GraphNode): NodeOutputField[] {
  if (node.output_schema && node.output_schema.length > 0) {
    return node.output_schema;
  }
  const stepKey = typeof node.config["step_key"] === "string" ? node.config["step_key"] : "";
  if (stepKey === "parse_nfe" || node.id === "src_nfe_xml") {
    return [
      {
        key: "access_key",
        label: "Chave NFe (44 dígitos)",
        type: "string",
        example: "35261142108911000180550010000804121445109281",
      },
      { key: "invoice_number", label: "Número NFe", type: "string", example: "080412" },
      { key: "total_cents", label: "Total em centavos", type: "number", example: "4823075" },
      { key: "billed_qty", label: "Quantidade faturada", type: "number", example: "120" },
    ];
  }
  if (stepKey === "fetch_po" || node.id === "src_po_erp") {
    return [
      { key: "po_number", label: "Pedido ERP", type: "string", example: "PO-4500081920" },
      { key: "ordered_qty", label: "Quantidade pedida", type: "number", example: "120" },
      {
        key: "contracted_price_cents",
        label: "Preço contratado (centavos)",
        type: "number",
        example: "40192",
      },
    ];
  }
  if (stepKey === "fetch_receipt" || node.id === "src_dock_wms") {
    return [
      { key: "receipt_id", label: "ID recebimento doca", type: "string", example: "REC-JND-9941" },
      { key: "received_qty", label: "Quantidade recebida", type: "number", example: "118" },
      { key: "damaged_qty", label: "Quantidade avariada", type: "number", example: "2" },
    ];
  }
  if (node.kind === "ai_agent" || node.category === "ai") {
    return [
      {
        key: "classification",
        label: "Classificação IA",
        type: "string",
        example: "divergencia_quantidade",
      },
      { key: "confidence_pct", label: "Confiança (%)", type: "number", example: "94" },
      {
        key: "recommendation",
        label: "Recomendação",
        type: "string",
        example: "Encaminhar para aprovação de alçada",
      },
    ];
  }
  if (node.kind === "approval" || node.subtype === "gov_approval") {
    return [
      { key: "decision", label: "Decisão", type: "string", example: "approved" },
      {
        key: "approved_total_cents",
        label: "Total aprovado (centavos)",
        type: "number",
        example: "4823075",
      },
      { key: "approver_role", label: "Alçada", type: "string", example: "Controladoria" },
    ];
  }
  if (node.kind === "decision" || node.category === "logic") {
    return [
      {
        key: "matched_branch",
        label: "Ramo selecionado",
        type: "string",
        example: "com_divergencia",
      },
      { key: "condition_passed", label: "Condição atendida", type: "boolean", example: "true" },
    ];
  }
  return [
    { key: "status", label: "Status da etapa", type: "string", example: "ok" },
    { key: "record_id", label: "ID de referência", type: "string", example: "REC-2026-0042" },
    { key: "processed_count", label: "Registros processados", type: "number", example: "1" },
  ];
}

function parseExampleValue(type: string, example: string): JsonValue {
  if (type === "number") {
    const asInt = Number.parseInt(example, 10);
    if (Number.isInteger(asInt) && String(asInt) === example.trim()) return asInt;
  }
  if (type === "boolean") {
    if (example === "true") return true;
    if (example === "false") return false;
  }
  if (type === "array" || type === "object") {
    try {
      return JSON.parse(example) as JsonValue;
    } catch {
      return example;
    }
  }
  return example;
}

function resolveExpressionDemo(
  expression: string,
  nodeById: Map<string, GraphNode>,
  envMap: Map<string, { value_preview: string; is_secret: boolean }>,
): string {
  return expression.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, rawToken: string) => {
    const token = rawToken.trim();
    if (token.startsWith("env.")) {
      const envKey = token.slice(4);
      const foundEnv = envMap.get(envKey);
      if (!foundEnv) return `[env.${envKey} não definida]`;
      return foundEnv.is_secret ? "•••••• (segredo simulado)" : foundEnv.value_preview;
    }
    const dotIdx = token.indexOf(".");
    if (dotIdx > 0) {
      const srcId = token.slice(0, dotIdx);
      const fieldKey = token.slice(dotIdx + 1);
      const srcNode = nodeById.get(srcId);
      if (!srcNode) return `[etapa ${srcId} não encontrada]`;
      const schema = getFallbackOutputSchemaForNode(srcNode);
      const field = schema.find((f) => f.key === fieldKey);
      return field ? field.example : `[campo ${fieldKey}]`;
    }
    return `{{${token}}}`;
  });
}

/** Executa teste isolado local de uma etapa com payload demonstrativo (UI-HONESTY-01). */
export function testWorkflowNodeDemoOp(
  store: MockStore,
  workflowId: string,
  nodeId: string,
  draftGraph: WorkflowGraph,
): NodeTestResult {
  const wf = findScopedWorkflow(store, workflowId);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${workflowId} não encontrado.`);

  const node = draftGraph.nodes.find((n) => n.id === nodeId);
  if (!node) {
    throw new VerticeApiError("NOT_FOUND", 404, `Etapa "${nodeId}" não encontrada no rascunho.`);
  }

  const orgId = getActiveOrgId(store);
  const nodeById = new Map(draftGraph.nodes.map((n) => [n.id, n]));
  const envMap = new Map(
    store.environment_variables
      .filter((v) => v.organization_id === orgId)
      .map((v) => [v.key, { value_preview: v.value_preview, is_secret: v.is_secret }]),
  );

  const warnings: string[] = [];
  const resolvedInput: Record<string, JsonValue> = {};

  if (node.input_mappings && node.input_mappings.length > 0) {
    for (const mapping of node.input_mappings) {
      if (!mapping.target_field.trim()) continue;
      resolvedInput[mapping.target_field] = resolveExpressionDemo(
        mapping.expression,
        nodeById,
        envMap,
      );
    }
  } else {
    const incomingIds = draftGraph.edges
      .filter((ed) => ed.target === node.id)
      .map((ed) => ed.source);
    if (incomingIds.length > 0) {
      for (const srcId of incomingIds) {
        const srcNode = nodeById.get(srcId);
        if (!srcNode) continue;
        const sample: Record<string, JsonValue> = {};
        for (const f of getFallbackOutputSchemaForNode(srcNode)) {
          sample[f.key] = parseExampleValue(f.type, f.example);
        }
        resolvedInput[srcId] = sample;
      }
    } else {
      resolvedInput["trigger_source"] = node.subtype ?? node.kind;
      resolvedInput["workflow_code"] = wf.code;
    }
  }

  const outputPayload: Record<string, JsonValue> = {
    node_id: node.id,
    simulated: true,
  };

  let schemaFields = getFallbackOutputSchemaForNode(node);

  if (node.connection_id) {
    const conn = store.connections.find(
      (c) => c.id === node.connection_id && c.organization_id === orgId,
    );
    if (!conn) {
      warnings.push("A conexão vinculada não foi localizada na organização ativa.");
    } else if (conn.status === "disabled") {
      warnings.push(`A conexão "${conn.account_label}" está desativada em /integrations.`);
    } else if (
      conn.status === "needs_reauth" ||
      conn.status === "expired" ||
      conn.status === "pending_authorization"
    ) {
      warnings.push(`A conexão "${conn.account_label}" requer reautorização em /integrations.`);
    } else {
      outputPayload["connection_label"] = conn.account_label;
    }
  } else if (
    (node.kind === "action" || node.category === "action") &&
    node.subtype !== "action_http"
  ) {
    warnings.push(
      "Nenhuma conexão ativa vinculada a esta ação — vincule em Configuração ou /integrations.",
    );
  }

  if (node.connector_slug && node.capability_key) {
    const connectorDef = CONNECTOR_CATALOG.find((c) => c.slug === node.connector_slug);
    const customCaps = node.connection_id
      ? (store.connection_capabilities[node.connection_id] ?? [])
      : [];
    const capability =
      customCaps.find((cap) => cap.key === node.capability_key) ??
      connectorDef?.capabilities.find((cap) => cap.key === node.capability_key);
    if (
      capability &&
      capability.sample_output_fields.length > 0 &&
      (!node.output_schema || node.output_schema.length === 0)
    ) {
      schemaFields = capability.sample_output_fields;
    }
  }

  if (node.kind === "ai_agent" || node.category === "ai") {
    if (node.agent_id) {
      const agt = store.agents.find(
        (a) => a.id === node.agent_id && a.organization_id === orgId && a.deleted_at == null,
      );
      if (agt) {
        outputPayload["agent_code"] = agt.code;
        outputPayload["agent_name"] = agt.name;
        outputPayload["model_used"] = agt.model_id ?? "modelo_padrao_org";
      } else {
        warnings.push(
          "O agente vinculado não foi encontrado no Estúdio de Agentes da organização.",
        );
      }
    } else if (node.provider_id) {
      const prov = store.ai_providers.find(
        (p) => p.id === node.provider_id && p.organization_id === orgId,
      );
      if (!prov || prov.status === "disabled") {
        warnings.push("O provedor de IA selecionado está desativado em /ai-providers.");
      } else {
        outputPayload["provider"] = prov.display_name;
        outputPayload["model_used"] = node.model_id ?? prov.default_model_id;
      }
    } else {
      warnings.push(
        "Nenhum agente ou provedor específico selecionado — usará configuração demonstrativa padrão.",
      );
    }
  }

  for (const field of schemaFields) {
    outputPayload[field.key] = parseExampleValue(field.type, field.example);
  }

  const baseDurationMs =
    node.kind === "ai_agent"
      ? 420
      : node.kind === "action"
        ? 260
        : node.kind === "approval"
          ? 85
          : 115;

  return {
    workflow_id: workflowId,
    node_id: node.id,
    node_label: node.label,
    tested_at: new Date().toISOString(),
    duration_ms: baseDurationMs,
    status: warnings.length > 0 ? "warning" : "succeeded",
    resolved_input: resolvedInput,
    output_payload: outputPayload,
    warnings,
    simulation_notice: "Teste local com dados demonstrativos — sem efeito em sistemas externos",
  };
}

/** Valida o grafo utilizando o compilador canônico do motor (`src/domain/engine/compiler.ts`). */
export function validateWorkflowOp(
  store: MockStore,
  id: string,
  draftGraph?: WorkflowGraph,
): ValidationReport {
  const wf = getWorkflowOp(store, id);
  const orgId = getActiveOrgId(store);
  const graphToCheck = draftGraph ?? wf.graph;
  const issues = validateGraph(graphToCheck, buildCompileContext(store, orgId, wf.status));

  return {
    workflow_id: id,
    revision: wf.revision,
    validation_source: "server_compiler",
    valid: !issues.some((i) => i.severity === "error"),
    issues,
    checked_at: new Date().toISOString(),
  };
}

export function deleteWorkflowOp(store: MockStore, workflowId: string): DeletionResult {
  const orgId = getActiveOrgId(store);
  const idx = store.workflows.findIndex(
    (w) => w.id === workflowId && w.organization_id === orgId && w.deleted_at == null,
  );
  if (idx === -1) {
    throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${workflowId} não encontrado.`);
  }

  const wf = store.workflows[idx]!;
  if (wf.status === "published" || wf.status === "shadow") {
    const statusLabel =
      wf.status === "published" ? "Publicada em produção" : "Ativa em modo sombra";
    throw new VerticeApiError(
      "DEPENDENCY_CONFLICT",
      409,
      "Mova a automação para rascunho (draft_only) ou arquive antes de excluir.",
      [],
      undefined,
      {
        blocking_dependencies: [
          {
            id: wf.id,
            label: `${wf.code} · ${wf.name} (${statusLabel})`,
            type: "workflow_status",
          },
        ],
      },
    );
  }

  const hasHistory = computeWorkflowHasRunHistory(store, wf.id, orgId);
  if (hasHistory) {
    const now = new Date().toISOString();
    wf.deleted_at = now;
    wf.updated_at = now;
    recordAuditEvent(store, {
      action: "workflow.deleted",
      entity_type: "workflow",
      entity_id: wf.id,
      entity_label: `${wf.code} · ${wf.name}`,
      summary: `Automação ${wf.code} excluída (soft delete).`,
    });
    return {
      id: wf.id,
      deletion_mode: "soft",
      deleted_at: now,
    };
  }

  store.workflows.splice(idx, 1);
  delete store.workflow_versions[wf.id];
  delete store.workflow_webhook_triggers[wf.id];
  for (const agent of store.agents) {
    if (agent.organization_id === orgId) {
      const refs = store.agent_workflow_ids[agent.id];
      if (refs && refs.includes(wf.id)) {
        store.agent_workflow_ids[agent.id] = refs.filter((id) => id !== wf.id);
      }
    }
  }
  for (const variable of store.environment_variables) {
    if (variable.organization_id === orgId) {
      const refs = store.variable_workflow_ids[variable.id];
      if (refs && refs.includes(wf.id)) {
        store.variable_workflow_ids[variable.id] = refs.filter((id) => id !== wf.id);
      }
    }
  }

  recordAuditEvent(store, {
    action: "workflow.deleted",
    entity_type: "workflow",
    entity_id: wf.id,
    entity_label: `${wf.code} · ${wf.name}`,
    summary: `Automação ${wf.code} excluída permanentemente.`,
  });

  return {
    id: wf.id,
    deletion_mode: "hard",
    deleted_at: null,
  };
}

function buildWebhookUrl(workflowId: string): string {
  return `https://api.vertice.ai/api/v1/hooks/hk_${workflowId}`;
}

export function getWorkflowTriggersOp(store: MockStore, id: string): WorkflowTriggers {
  const wf = findScopedWorkflow(store, id);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);

  const isActive = wf.status === "shadow" || wf.status === "published";
  const webhookNode = wf.graph.nodes.find((node) => node.subtype === "trigger_webhook");
  const scheduleNode = wf.graph.nodes.find((node) => node.subtype === "trigger_schedule");

  let webhook: WorkflowTriggers["webhook"] = null;
  if (webhookNode) {
    store.workflow_webhook_triggers ??= {};
    const saved = store.workflow_webhook_triggers[wf.id];
    const lastWebhookRun = store.runs.find(
      (r) =>
        r.organization_id === wf.organization_id &&
        r.workflow_id === wf.id &&
        r.trigger_kind === "webhook",
    );
    webhook = {
      url: buildWebhookUrl(wf.id),
      auth_mode: saved?.auth_mode ?? "hmac",
      secret_preview: saved?.secret_preview ?? "whsec_••••9a4c",
      enabled: isActive,
      last_received_at: saved?.last_received_at ?? lastWebhookRun?.started_at ?? null,
    };
  }

  let schedule: WorkflowTriggers["schedule"] = null;
  if (scheduleNode) {
    const rawCron = scheduleNode.config["cron_expression"];
    const rawTz = scheduleNode.config["timezone"];
    const cron = typeof rawCron === "string" && rawCron.trim() ? rawCron.trim() : "0 8 * * 1-5";
    const timezone = typeof rawTz === "string" && rawTz.trim() ? rawTz.trim() : "America/Sao_Paulo";
    schedule = {
      cron,
      timezone,
      enabled: isActive,
      next_run_at: isActive ? new Date(Date.now() + 3_600_000).toISOString() : null,
    };
  }

  return { webhook, schedule };
}

export function rotateWebhookSecretOp(
  store: MockStore,
  id: string,
  req: RotateWebhookSecretRequest,
): RotatedWebhookSecret {
  const wf = findScopedWorkflow(store, id);
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);

  const webhookNode = wf.graph.nodes.find((node) => node.subtype === "trigger_webhook");
  if (!webhookNode) {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "Esta automação não possui um gatilho do tipo webhook configurado.",
    );
  }

  store.workflow_webhook_triggers ??= {};
  const existing = store.workflow_webhook_triggers[wf.id];
  const authMode: WebhookAuthMode = req.auth_mode ?? existing?.auth_mode ?? "hmac";

  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`;
  const secret = `whsec_${randomPart}`;
  const secretPreview = `whsec_••••${secret.slice(-4)}`;

  store.workflow_webhook_triggers[wf.id] = {
    auth_mode: authMode,
    secret_preview: secretPreview,
    last_received_at: existing?.last_received_at ?? null,
  };

  recordAuditEvent(store, {
    action: "workflow.webhook_secret_rotated",
    entity_type: "workflow",
    entity_id: wf.id,
    entity_label: `${wf.code} · ${wf.name}`,
    summary: `Segredo do gatilho webhook rotacionado (modo ${authMode}).`,
    changes: [{ field: "webhook_auth_mode", from: existing?.auth_mode ?? "hmac", to: authMode }],
  });

  return {
    url: buildWebhookUrl(wf.id),
    auth_mode: authMode,
    secret,
    secret_preview: secretPreview,
  };
}
