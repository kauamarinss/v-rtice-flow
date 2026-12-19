import {
  VerticeApiError,
  type Approval,
  type ApprovalFilter,
  type DecideApprovalRequest,
  type EscalateApprovalRequest,
  type ExternalOp,
  type PaginatedResponse,
  type QuarantineFilter,
  type QuarantineRecord,
  type ReconcileExternalOpRequest,
  type ReconcileRequest,
  type ResolveQuarantineRequest,
  type RunDetail,
  type RunFilter,
  type RunStep,
  type RunSummary,
  type StartRunRequest,
  type WorkflowGraph,
} from "@/types/verticeApi";
import { evaluateApprovalDecision, resolveApprovalCeilingCents } from "@/domain/governance";
import {
  computeApprovalStatusCounts,
  computeQuarantineStatusCounts,
  computeRunStatusCounts,
  filterApprovals,
  filterQuarantines,
  filterRuns,
  sortApprovalsStable,
  sortQuarantinesStable,
} from "@/domain/runs";
import { paginateItems } from "./pagination";
import {
  calculateItemLineCents,
  centsToDecimal,
  exceedsAllowanceCeilingDecimal,
  formatDecimalPtBr,
  isDifferentFromSuggested,
  maxAllowanceQty,
  normalizeDecimalQuantityInput,
  parseCanonicalDecimalScaled,
} from "@/lib/format";
import { clone, getActiveOrgId, type MockStore } from "./store";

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

  for (const src of startNodes) {
    if (!visited.has(src.id)) {
      visited.add(src.id);
      orderedIds.push(src.id);
    }
  }

  let currentId: string | undefined = startNodes[0]?.id;
  let guard = 0;
  while (currentId && guard < graph.nodes.length + 4) {
    guard += 1;
    const outgoing = graph.edges.filter(
      (edge) => edge.source === currentId && nodeMap.has(edge.target),
    );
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

    const stepKey =
      typeof node.config["step_key"] === "string" ? ` (${node.config["step_key"]})` : "";
    const hasQuarantinePort =
      node.config["failure_mode"] === "quarantine" || node.config["quarantine_port"] === true;
    const quarantineTag = hasQuarantinePort ? " · 0 linhas retidas na Quarentena" : "";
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
  const orgId = run.organization_id;
  const pendingApproval = store.approvals.find(
    (a) => a.organization_id === orgId && a.run_id === run.id && a.status === "pending",
  );
  const openQuarantine = store.quarantine.find(
    (q) => q.organization_id === orgId && q.run_id === run.id && q.status === "open",
  );
  const uncertainOp = store.external_ops.find(
    (op) => op.organization_id === orgId && op.run_id === run.id && op.status === "uncertain",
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

function toRunSummary(r: RunDetail, store: MockStore): RunSummary {
  const { steps: _s, idempotency_key: _i, ...rest } = r;
  return {
    ...rest,
    ...deriveRunGovernanceFields(store, r),
  };
}

export function listRunsOp(
  store: MockStore,
  filter: RunFilter = {},
): PaginatedResponse<RunSummary> {
  const orgId = getActiveOrgId(store);
  const allOrgRuns = store.runs
    .filter((r) => r.organization_id === orgId)
    .map((r) => toRunSummary(r, store));

  // Calcula status_counts sobre o conjunto filtrado (busca, modo, automação, período) ANTES da aba `status` e paginação
  const baseForCounts = filterRuns(allOrgRuns, {
    ...(filter.search !== undefined ? { search: filter.search } : {}),
    ...(filter.mode !== undefined ? { mode: filter.mode } : {}),
    ...(filter.workflow_id !== undefined ? { workflow_id: filter.workflow_id } : {}),
    ...(filter.from !== undefined ? { from: filter.from } : {}),
    ...(filter.to !== undefined ? { to: filter.to } : {}),
  });
  const status_counts = computeRunStatusCounts(baseForCounts);

  const matched = filter.status
    ? filterRuns(baseForCounts, { status: filter.status })
    : baseForCounts;
  const page = paginateItems(matched, {
    ...(filter.cursor !== undefined ? { cursor: filter.cursor } : {}),
    ...(filter.limit !== undefined ? { limit: filter.limit } : {}),
  });

  return {
    ...page,
    status_counts,
  };
}

export function getRunOp(store: MockStore, id: string): RunDetail {
  const orgId = getActiveOrgId(store);
  const run = store.runs.find((r) => r.id === id && r.organization_id === orgId);
  if (!run) throw new VerticeApiError("NOT_FOUND", 404, `Execução ${id} não encontrada.`);
  return {
    ...clone(run),
    ...deriveRunGovernanceFields(store, run),
  };
}

export function startRunOp(store: MockStore, req: StartRunRequest): RunDetail {
  const orgId = getActiveOrgId(store);
  const wf = store.workflows.find(
    (w) => w.id === req.workflow_id && w.organization_id === orgId && w.deleted_at == null,
  );
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, "Fluxo não encontrado.");
  if (req.mode === "production" && wf.status !== "published") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "Somente fluxos publicados executam em produção.",
    );
  }

  const graphForRun = req.mode === "simulation" && req.draft_graph ? req.draft_graph : wf.graph;
  if (req.mode === "simulation" && graphForRun.nodes.length === 0) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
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
    organization_id: orgId,
    workflow_id: wf.id,
    workflow_code: wf.code,
    workflow_name: wf.name,
    workflow_version: wf.active_version
      ? `${wf.active_version} · r${wf.revision}`
      : `r${wf.revision} · rascunho`,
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
    triggered_by_user_id: store.session.user.id,
    trigger_kind: "manual",
    idempotency_key: req.idempotency_key,
    steps: traced.steps,
  };
  store.runs.unshift(run);
  return {
    ...clone(run),
    ...deriveRunGovernanceFields(store, run),
  };
}

export function getExternalOpOp(store: MockStore, idOrRunId: string): ExternalOp {
  const orgId = getActiveOrgId(store);
  const op = store.external_ops.find(
    (x) => x.organization_id === orgId && (x.id === idOrRunId || x.run_id === idOrRunId),
  );
  if (!op)
    throw new VerticeApiError("NOT_FOUND", 404, `Operação externa ${idOrRunId} não encontrada.`);
  return clone(op);
}

export function reconcileExternalOpOp(
  store: MockStore,
  idOrRunId: string,
  req: ReconcileExternalOpRequest,
): ExternalOp {
  const orgId = getActiveOrgId(store);
  const op = store.external_ops.find(
    (x) => x.organization_id === orgId && (x.id === idOrRunId || x.run_id === idOrRunId),
  );
  if (!op) throw new VerticeApiError("NOT_FOUND", 404, "Operação externa não encontrada.");
  const run = store.runs.find((r) => r.id === op.run_id && r.organization_id === orgId);
  if (!run) throw new VerticeApiError("NOT_FOUND", 404, "Execução vinculada não encontrada.");

  if (run.mode !== "production") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "Apenas execuções em produção podem operar reconciliação de efeito externo.",
    );
  }
  if (req.expected_revision !== undefined && op.revision !== req.expected_revision) {
    throw new VerticeApiError(
      "REVISION_CONFLICT",
      409,
      "Esta operação externa foi atualizada por outro operador.",
    );
  }
  if (run.status !== "requires_reconciliation" || op.status !== "uncertain") {
    throw new VerticeApiError("INVALID_STATE", 409, "Esta operação externa já foi reconciliada.");
  }

  const note = req.note?.trim() ?? "";
  const remoteRef = req.remote_ref?.trim() ?? "";
  const now = new Date().toISOString();

  switch (req.action) {
    case "verify_remote": {
      op.last_verification = {
        checked_at: now,
        remote_found: false,
        remote_status:
          "Simulação local (Mocks Locais) · Nenhum registro efetivado na massa demonstrativa",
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
            summary:
              "Consulta remota simulada executada (verify_remote) — nenhum registro encontrado no mock local.",
            ...(note ? { justification: note } : {}),
          });
        }
      }
      break;
    }
    case "mark_already_committed": {
      if (!remoteRef) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
          422,
          "Informe a referência remota (remote_ref) comprovando o efeito já gravado.",
        );
      }
      if (!note) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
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
          "VALIDATION_ERROR",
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
          step.output_summary =
            "1 única tentativa autorizada sob a mesma chave de idempotência (simulação local)";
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
          "VALIDATION_ERROR",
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

  return clone(op);
}

export function reconcileRunOp(store: MockStore, id: string, req: ReconcileRequest): RunDetail {
  const orgId = getActiveOrgId(store);
  const hasExtOp = store.external_ops.some((x) => x.organization_id === orgId && x.run_id === id);
  if (hasExtOp) {
    reconcileExternalOpOp(store, id, {
      idempotency_key: req.idempotency_key,
      action: req.action,
      ...(req.note !== undefined ? { note: req.note } : {}),
      ...(req.remote_ref !== undefined ? { remote_ref: req.remote_ref } : {}),
    });
    return getRunOp(store, id);
  }

  const run = store.runs.find((r) => r.id === id && r.organization_id === orgId);
  if (!run) throw new VerticeApiError("NOT_FOUND", 404, "Execução não encontrada.");
  if (run.mode !== "production") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "Apenas execuções em produção permitem reconciliação.",
    );
  }
  if (run.status !== "requires_reconciliation") {
    throw new VerticeApiError("INVALID_STATE", 409, "Execução não requer reconciliação.");
  }
  const note = req.note?.trim() ?? "";
  const remoteRef = req.remote_ref?.trim() ?? "";
  if (req.action === "mark_already_committed" && (!remoteRef || !note)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, "Informe remote_ref e nota auditada.");
  }
  if ((req.action === "authorize_single_retry" || req.action === "abort") && !note) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, "Nota auditada obrigatória.");
  }
  const next: Record<ReconcileRequest["action"], RunDetail["status"]> = {
    verify_remote: "requires_reconciliation",
    mark_already_committed: "succeeded",
    authorize_single_retry: "queued",
    abort: "cancelled",
  };
  run.status = next[req.action];
  if (run.status === "succeeded" || run.status === "cancelled") {
    run.finished_at = new Date().toISOString();
  }
  return clone(run);
}

export function listApprovalsOp(
  store: MockStore,
  filter?: ApprovalFilter,
): PaginatedResponse<Approval> {
  const orgId = getActiveOrgId(store);
  const runWorkflowIdByRunId = new Map(
    store.runs.filter((r) => r.organization_id === orgId).map((r) => [r.id, r.workflow_id]),
  );
  const workflowIdByCode = new Map(
    store.workflows.filter((w) => w.organization_id === orgId).map((w) => [w.code, w.id]),
  );
  const resolveWorkflowId = (apr: Approval): string | undefined =>
    runWorkflowIdByRunId.get(apr.run_id) ?? workflowIdByCode.get(apr.workflow_code);

  const scopedSorted = sortApprovalsStable(
    store.approvals.filter((a) => a.organization_id === orgId),
  );

  // Calcula status_counts sobre o conjunto filtrado (antes do filtro `status` e paginação)
  const baseForCounts = filterApprovals(
    scopedSorted,
    {
      ...(filter?.search !== undefined ? { search: filter.search } : {}),
      ...(filter?.run_id !== undefined ? { run_id: filter.run_id } : {}),
      ...(filter?.workflow_id !== undefined ? { workflow_id: filter.workflow_id } : {}),
      ...(filter?.from !== undefined ? { from: filter.from } : {}),
      ...(filter?.to !== undefined ? { to: filter.to } : {}),
    },
    resolveWorkflowId,
  );
  const status_counts = computeApprovalStatusCounts(baseForCounts);

  const matched = filter?.status
    ? filterApprovals(baseForCounts, { status: filter.status }, resolveWorkflowId)
    : baseForCounts;

  const page = paginateItems(
    matched,
    {
      ...(filter?.cursor !== undefined ? { cursor: filter.cursor } : {}),
      ...(filter?.limit !== undefined ? { limit: filter.limit } : {}),
    },
    { defaultLimit: 25, maxLimit: 100 },
  );

  return {
    ...page,
    items: clone(page.items),
    status_counts,
  };
}

export function getApprovalOp(store: MockStore, id: string): Approval {
  const orgId = getActiveOrgId(store);
  const apr = store.approvals.find((a) => a.id === id && a.organization_id === orgId);
  if (!apr) throw new VerticeApiError("NOT_FOUND", 404, `Aprovação ${id} não encontrada.`);
  return clone(apr);
}

export function decideApprovalOp(
  store: MockStore,
  id: string,
  req: DecideApprovalRequest,
): Approval {
  const orgId = getActiveOrgId(store);
  const apr = store.approvals.find((a) => a.id === id && a.organization_id === orgId);
  if (!apr) throw new VerticeApiError("NOT_FOUND", 404, "Aprovação não encontrada.");

  const idempotencyKey = req.idempotency_key.trim();
  if (!idempotencyKey) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Chave de idempotência (idempotency_key) obrigatória.",
    );
  }
  if (apr.status !== "pending" && apr.decision_idempotency_key === idempotencyKey) {
    return clone(apr);
  }

  if (req.expected_revision !== undefined && apr.revision !== req.expected_revision) {
    throw new VerticeApiError(
      "REVISION_CONFLICT",
      409,
      "Esta aprovação foi alterada por outra pessoa.",
    );
  }
  const expectedHash = req.expected_preview_sha256.trim();
  if (expectedHash && expectedHash !== apr.expected_preview_sha256) {
    throw new VerticeApiError(
      "REVISION_CONFLICT",
      409,
      "O resumo do lote foi alterado antes da confirmação.",
    );
  }

  // Ordem de avaliação (§5.3): 401/403 → 404 → 409 REVISION_CONFLICT → 409 GOVERNANCE_BLOCKED → validação de conteúdo
  const actor = store.session.user;
  const matchedMember = store.members.find(
    (m) =>
      m.organization_id === orgId &&
      (m.id === actor.id || m.email.toLowerCase() === actor.email.toLowerCase()),
  );
  const matchedRole = store.roles.find(
    (r) => r.organization_id === orgId && r.id === actor.role_id,
  );
  const approverCeilingCents = resolveApprovalCeilingCents(
    matchedMember ?? {
      platform_role: actor.platform_role,
      approval_ceiling_cents: actor.approval_ceiling_cents,
    },
    matchedRole ?? null,
  );
  const sodEnforced = store.org_security_settings[orgId]?.sod_enforced ?? true;

  let preliminaryApprovedTotalBigInt = 0n;
  if (req.decision === "approved") {
    if (apr.items.length > 0) {
      const selectedSet =
        req.selected_item_ids !== undefined ? new Set(req.selected_item_ids) : null;
      for (const item of apr.items) {
        const isSelected = selectedSet !== null ? selectedSet.has(item.id) : item.selected;
        if (!isSelected) continue;
        const overrideRaw = req.item_overrides?.[item.id];
        const qtyDecimal =
          overrideRaw !== undefined
            ? normalizeDecimalQuantityInput(overrideRaw)
            : item.suggested_qty_decimal;
        if (qtyDecimal !== null) {
          preliminaryApprovedTotalBigInt += BigInt(
            calculateItemLineCents(qtyDecimal, item.unit_price_cents),
          );
        }
      }
    } else {
      preliminaryApprovedTotalBigInt = BigInt(apr.suggested_total_cents);
    }
  }

  const governance = evaluateApprovalDecision({
    decision: req.decision,
    approvedTotalCents: Number(preliminaryApprovedTotalBigInt),
    approverUserId: actor.id,
    approverCeilingCents,
    requestedByUserId: apr.requested_by_user_id,
    sodEnforced,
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

  if (apr.status !== "pending") {
    throw new VerticeApiError("INVALID_STATE", 409, "Aprovação não está pendente.");
  }
  if (!expectedHash) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Hash da prévia do lote (expected_preview_sha256) obrigatório.",
    );
  }

  const justification = req.justification?.trim() ?? "";
  const nextItems = clone(apr.items);
  const knownItemIds = new Set(nextItems.map((it) => it.id));

  if (req.selected_item_ids !== undefined) {
    for (const selId of req.selected_item_ids) {
      if (!knownItemIds.has(selId)) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
          422,
          `Item ${selId} não pertence a este lote.`,
        );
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
        throw new VerticeApiError(
          "VALIDATION_ERROR",
          422,
          `Item ${overrideId} não pertence a este lote.`,
        );
      }
      if (parseCanonicalDecimalScaled(rawDecimal) === null) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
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
        : item.suggested_qty_decimal;

    if (canonicalQty === null) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `Quantidade inválida para o item ${item.sku}: informe string decimal exata.`,
      );
    }

    if (item.selected && req.decision === "approved") {
      const scaled = parseCanonicalDecimalScaled(canonicalQty);
      if (scaled === null || scaled <= 0n) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
          422,
          `Quantidade aprovada do item ${item.sku} deve ser maior que zero (ou desmarque o item).`,
        );
      }
      if (exceedsAllowanceCeilingDecimal(canonicalQty, item.suggested_qty_decimal)) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
          422,
          `Item ${item.sku} excede o teto de alçada (+20%: máx. ${formatDecimalPtBr(maxAllowanceQty(item.suggested_qty_decimal))} ${item.unit}).`,
        );
      }
      item.approved_qty_decimal = canonicalQty;
    } else {
      item.selected = req.decision === "approved" ? item.selected : false;
      item.approved_qty_decimal = "0";
    }
  }

  if (req.decision === "approved" && nextItems.length > 0 && !nextItems.some((it) => it.selected)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Selecione ao menos um item para aprovar o lote ou utilize a rejeição total.",
    );
  }

  const hasAdjustments = nextItems.some(
    (it) =>
      !it.selected || isDifferentFromSuggested(it.approved_qty_decimal, it.suggested_qty_decimal),
  );

  if ((req.decision === "rejected" || hasAdjustments) && !justification) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Justificativa obrigatória sempre que houver item desmarcado, quantidade ajustada ou rejeição total.",
    );
  }

  let approvedTotalBigInt = 0n;
  if (req.decision === "approved") {
    if (nextItems.length > 0) {
      for (const it of nextItems) {
        if (it.selected) {
          approvedTotalBigInt += BigInt(
            calculateItemLineCents(it.approved_qty_decimal, it.unit_price_cents),
          );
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
  apr.decided_by_user_id = actor.id;
  apr.decision_idempotency_key = idempotencyKey;
  if (justification) {
    apr.justification = justification;
    apr.decision_comment = justification;
  }

  const run = store.runs.find((r) => r.id === apr.run_id && r.organization_id === orgId);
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
        step.duration_ms = step.started_at
          ? Math.max(0, Date.parse(now) - Date.parse(step.started_at))
          : null;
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

  return clone(apr);
}

export function escalateApprovalOp(
  store: MockStore,
  id: string,
  req: EscalateApprovalRequest = {},
): Approval {
  const orgId = getActiveOrgId(store);
  const apr = store.approvals.find((a) => a.id === id && a.organization_id === orgId);
  if (!apr) throw new VerticeApiError("NOT_FOUND", 404, "Aprovação não encontrada.");
  if (req.expected_revision !== undefined && apr.revision !== req.expected_revision) {
    throw new VerticeApiError(
      "REVISION_CONFLICT",
      409,
      "Esta aprovação foi alterada por outra pessoa.",
    );
  }
  if (apr.status !== "pending") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "Somente aprovações pendentes podem ser encaminhadas.",
    );
  }

  const currentUser = store.session.user;
  const targetRole: "manager" | "org_admin" =
    currentUser.platform_role === "operator" ? "manager" : "org_admin";

  const orgMembers = store.members.filter(
    (m) => m.organization_id === orgId && m.status === "active",
  );
  const targetMember =
    orgMembers.find((m) => m.platform_role === targetRole) ??
    orgMembers.find((m) => m.platform_role === "org_admin") ??
    null;

  const targetName =
    targetMember?.name ?? (targetRole === "manager" ? "Gestor da Área" : "Admin da Empresa");
  const actorName = currentUser.name || "Operador";
  const reason =
    req.reason?.trim() ||
    `Lote acima do teto individual de alçada de ${actorName}; encaminhado para ${targetName}.`;
  const now = new Date().toISOString();

  apr.escalated_to_role = targetRole;
  apr.escalated_to_name = targetName;
  apr.escalated_by_name = actorName;
  apr.escalated_at = now;
  apr.escalation_reason = reason;
  apr.revision += 1;

  const run = store.runs.find((r) => r.id === apr.run_id && r.organization_id === orgId);
  if (run) {
    const approvalStep =
      run.steps.find((s) => s.status === "waiting_approval") ??
      run.steps.find((s) => s.node_kind === "approval");
    if (approvalStep) {
      approvalStep.audit_notes ??= [];
      approvalStep.audit_notes.push({
        at: now,
        kind: "approval",
        actor: actorName,
        summary: `Lote ${apr.id} encaminhado para alçada superior (${targetName}).`,
        justification: reason,
      });
    }
  }

  return clone(apr);
}

export function listQuarantinesOp(
  store: MockStore,
  filter?: QuarantineFilter,
): PaginatedResponse<QuarantineRecord> {
  const orgId = getActiveOrgId(store);
  const scopedSorted = sortQuarantinesStable(
    store.quarantine.filter((q) => q.organization_id === orgId),
  );

  const baseForCounts = filterQuarantines(scopedSorted, {
    ...(filter?.search !== undefined ? { search: filter.search } : {}),
    ...(filter?.run_id !== undefined ? { run_id: filter.run_id } : {}),
  });
  const status_counts = computeQuarantineStatusCounts(baseForCounts);

  const matched = filter?.status
    ? filterQuarantines(baseForCounts, { status: filter.status })
    : baseForCounts;

  const page = paginateItems(
    matched,
    {
      ...(filter?.cursor !== undefined ? { cursor: filter.cursor } : {}),
      ...(filter?.limit !== undefined ? { limit: filter.limit } : {}),
    },
    { defaultLimit: 25, maxLimit: 100 },
  );

  return {
    ...page,
    items: clone(page.items),
    status_counts,
  };
}

export function getQuarantineOp(store: MockStore, id: string): QuarantineRecord {
  const orgId = getActiveOrgId(store);
  const q = store.quarantine.find((x) => x.id === id && x.organization_id === orgId);
  if (!q)
    throw new VerticeApiError("NOT_FOUND", 404, `Registro em quarentena ${id} não encontrado.`);
  return clone(q);
}

export function resolveQuarantineOp(
  store: MockStore,
  id: string,
  req: ResolveQuarantineRequest,
): QuarantineRecord {
  const orgId = getActiveOrgId(store);
  const q = store.quarantine.find((x) => x.id === id && x.organization_id === orgId);
  if (!q) throw new VerticeApiError("NOT_FOUND", 404, "Registro em quarentena não encontrado.");
  if (q.revision !== req.expected_revision) {
    throw new VerticeApiError(
      "REVISION_CONFLICT",
      409,
      "Este registro foi alterado por outra pessoa.",
    );
  }
  if (q.status !== "open") throw new VerticeApiError("INVALID_STATE", 409, "Registro já tratado.");

  const justification = req.justification?.trim() ?? "";
  if (!justification) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      req.action === "release"
        ? "Informe uma justificativa auditável confirmando a correção na origem para liberar as linhas da Quarentena."
        : "Informe uma justificativa auditável para descartar as linhas em Quarentena.",
    );
  }

  const now = new Date().toISOString();
  const actorName = store.session.user.name || "Operador (Quarentena)";
  q.status = req.action === "release" ? "released" : "discarded";
  q.revision += 1;
  q.resolved_at = now;
  q.discard_justification = justification;
  q.resolution_justification = justification;

  const linkedRun = store.runs.find((r) => r.id === q.run_id && r.organization_id === orgId);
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
        actor: actorName,
        summary:
          req.action === "discard"
            ? `Lote em Quarentena ${q.id} (${q.rows.length} linhas) descartado justificadamente.`
            : `Lote em Quarentena ${q.id} (${q.rows.length} linhas) liberado para reprocessamento após correção na origem.`,
        justification,
      });
    }
  }

  return clone(q);
}
