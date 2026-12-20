import {
  VerticeApiError,
  type Approval,
  type ApprovalFilter,
  type CancelRunRequest,
  type DecideApprovalRequest,
  type EscalateApprovalRequest,
  type ExternalOp,
  type JsonValue,
  type PageRequest,
  type PaginatedResponse,
  type QuarantineFilter,
  type QuarantineRecord,
  type ReconcileExternalOpRequest,
  type ReconcileRequest,
  type ResolveQuarantineRequest,
  type RetryRunRequest,
  type RunDetail,
  type RunEvent,
  type RunEventActor,
  type RunEventType,
  type RunFilter,
  type RunSummary,
  type StartRunRequest,
} from "@/types/verticeApi";
import { simulate } from "@/domain/engine";
import { evaluateApprovalDecision, resolveApprovalCeilingCents } from "@/domain/governance";
import { countMonthlyRunsUsed, evaluateMonthlyRunsQuota } from "@/domain/quotas";
import {
  canCancelRunStatus,
  canRetryRunStatus,
  computeApprovalStatusCounts,
  computeQuarantineStatusCounts,
  computeRunStatusCounts,
  filterApprovals,
  filterQuarantines,
  filterRuns,
  sortApprovalsStable,
  sortQuarantinesStable,
} from "@/domain/runs";
import { recordAuditEvent } from "./audit";
import { paginateItems } from "./pagination";
import { buildDefaultEntitlementsForOrg } from "./tenants";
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

function collectSimulationVars(
  store: MockStore,
  orgId: string,
): {
  vars: Record<string, string>;
  secretVarKeys: string[];
} {
  const vars: Record<string, string> = {};
  const secretVarKeys: string[] = [];
  for (const v of store.environment_variables) {
    if (v.organization_id !== orgId) continue;
    if (v.environment !== "all" && v.environment !== "draft") continue;
    vars[v.key] = v.value_preview;
    if (v.is_secret) secretVarKeys.push(v.key);
  }
  return { vars, secretVarKeys };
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
  const org = store.organizations.find((o) => o.id === orgId && o.deleted_at == null);
  const entitlements = org ? (org.entitlements ?? buildDefaultEntitlementsForOrg(org)) : null;
  if (entitlements) {
    const orgRuns = store.runs.filter((r) => r.organization_id === orgId);
    const usedRuns = countMonthlyRunsUsed(orgRuns, now);
    const quotaDecision = evaluateMonthlyRunsQuota({
      used: usedRuns,
      limit: entitlements.monthly_run_limit,
      mode: req.mode,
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

  const id = nextRunId(store);
  const simVars = collectSimulationVars(store, orgId);
  const simulated =
    req.mode === "simulation"
      ? simulate(graphForRun, {
          runId: id,
          workflowCode: wf.code,
          mode: "simulation",
          startedAt: now,
          vars: simVars.vars,
          secretVarKeys: simVars.secretVarKeys,
          budgetCapCents: wf.budget_cap_cents,
          ...(req.input ? { triggerPayload: req.input } : {}),
        })
      : null;
  const simAmountCents =
    req.mode === "simulation"
      ? wf.budget_cap_cents !== null
        ? Math.min(wf.budget_cap_cents, 1_845_000)
        : 1_287_340
      : null;
  const finishedAt =
    simulated !== null
      ? new Date(Date.parse(now) + simulated.total_duration_ms).toISOString()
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
    status: simulated !== null ? simulated.status : "queued",
    started_at: now,
    finished_at: finishedAt,
    duration_ms: simulated !== null ? simulated.total_duration_ms : null,
    estimated_ai_cost_cents: simulated !== null ? simulated.total_ai_cost_cents : 0,
    amount_decimal: simAmountCents !== null ? centsToDecimal(simAmountCents) : null,
    reference:
      req.reference?.trim() ||
      (req.mode === "simulation"
        ? `Simulação no editor (r${wf.revision} · Mocks Locais)`
        : "Execução manual"),
    triggered_by_user_id: store.session.user.id,
    trigger_kind: "manual",
    retry_of_run_id: null,
    cancel_reason: null,
    idempotency_key: req.idempotency_key,
    steps: simulated !== null ? simulated.steps : [],
  };
  store.runs.unshift(run);
  if (req.input !== undefined || req.input_file_ids !== undefined) {
    store.run_inputs ??= {};
    store.run_inputs[id] = {
      ...(req.input !== undefined ? { input: clone(req.input) } : {}),
      ...(req.input_file_ids !== undefined ? { input_file_ids: [...req.input_file_ids] } : {}),
    };
  }
  recordAuditEvent(store, {
    action: "run.started",
    entity_type: "run",
    entity_id: run.id,
    entity_label: `${run.workflow_code} · ${run.reference}`,
    summary: `Execução ${run.id} iniciada em modo ${run.mode}.`,
  });
  return {
    ...clone(run),
    ...deriveRunGovernanceFields(store, run),
  };
}

export function cancelRunOp(store: MockStore, id: string, req: CancelRunRequest): RunDetail {
  const orgId = getActiveOrgId(store);
  const run = store.runs.find((r) => r.id === id && r.organization_id === orgId);
  if (!run) throw new VerticeApiError("NOT_FOUND", 404, `Execução ${id} não encontrada.`);

  if (!canCancelRunStatus(run.status)) {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      `Não é possível cancelar uma execução no estado "${run.status}".`,
    );
  }

  const now = new Date().toISOString();
  const reason = req.reason?.trim() || null;
  const previousStatus = run.status;
  run.status = "cancelled";
  run.finished_at = now;
  run.duration_ms = Math.max(0, Date.parse(now) - Date.parse(run.started_at));
  run.cancel_reason = reason;

  for (const step of run.steps) {
    if (
      step.status === "queued" ||
      step.status === "running" ||
      step.status === "waiting_approval" ||
      step.status === "requires_reconciliation"
    ) {
      step.status = "cancelled";
      step.finished_at = now;
    }
  }

  for (const approval of store.approvals) {
    if (
      approval.organization_id === orgId &&
      approval.run_id === run.id &&
      approval.status === "pending"
    ) {
      approval.status = "cancelled";
      approval.decided_at = now;
      approval.revision += 1;
    }
  }

  store.run_extra_events ??= {};
  const extraList = (store.run_extra_events[run.id] ??= []);
  extraList.push({
    id: `revt_${run.id}_cancel_${Date.now().toString(36)}`,
    organization_id: orgId,
    run_id: run.id,
    seq: 1,
    at: now,
    type: "run_cancelled",
    node_id: null,
    actor: {
      kind: "user",
      user_id: store.session.user.id,
      name: store.session.user.name,
    },
    data: {
      previous_status: previousStatus,
      ...(reason ? { reason } : {}),
    },
  });

  recordAuditEvent(store, {
    action: "run.cancelled",
    entity_type: "run",
    entity_id: run.id,
    entity_label: `${run.workflow_code} · ${run.reference}`,
    summary: reason
      ? `Execução ${run.id} cancelada: ${reason}`
      : `Execução ${run.id} cancelada pelo operador.`,
    changes: [{ field: "status", from: previousStatus, to: "cancelled" }],
  });

  return {
    ...clone(run),
    ...deriveRunGovernanceFields(store, run),
  };
}

export function retryRunOp(store: MockStore, id: string, req: RetryRunRequest): RunDetail {
  const orgId = getActiveOrgId(store);
  const original = store.runs.find((r) => r.id === id && r.organization_id === orgId);
  if (!original) throw new VerticeApiError("NOT_FOUND", 404, `Execução ${id} não encontrada.`);

  if (!canRetryRunStatus(original.status)) {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      `Somente execuções com status failed, cancelled ou expired podem ser repetidas (atual: "${original.status}").`,
    );
  }

  const wf = store.workflows.find(
    (w) => w.id === original.workflow_id && w.organization_id === orgId && w.deleted_at == null,
  );
  if (!wf) throw new VerticeApiError("NOT_FOUND", 404, "Automação vinculada não encontrada.");

  const now = new Date().toISOString();
  const org = store.organizations.find((o) => o.id === orgId && o.deleted_at == null);
  const entitlements = org ? (org.entitlements ?? buildDefaultEntitlementsForOrg(org)) : null;
  if (entitlements) {
    const orgRuns = store.runs.filter((r) => r.organization_id === orgId);
    const usedRuns = countMonthlyRunsUsed(orgRuns, now);
    const quotaDecision = evaluateMonthlyRunsQuota({
      used: usedRuns,
      limit: entitlements.monthly_run_limit,
      mode: original.mode,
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

  const originalInputState = store.run_inputs?.[original.id];
  const nextInput = req.input !== undefined ? clone(req.input) : originalInputState?.input;
  const nextFileIds =
    req.input_file_ids !== undefined ? [...req.input_file_ids] : originalInputState?.input_file_ids;

  const newId = nextRunId(store);
  const simVars = collectSimulationVars(store, orgId);
  const simulated =
    original.mode === "simulation"
      ? simulate(wf.graph, {
          runId: newId,
          workflowCode: wf.code,
          mode: "simulation",
          startedAt: now,
          vars: simVars.vars,
          secretVarKeys: simVars.secretVarKeys,
          budgetCapCents: wf.budget_cap_cents,
          ...(nextInput ? { triggerPayload: nextInput } : {}),
        })
      : null;
  const finishedAt =
    simulated !== null
      ? new Date(Date.parse(now) + simulated.total_duration_ms).toISOString()
      : null;

  const retried: RunDetail = {
    id: newId,
    organization_id: orgId,
    workflow_id: wf.id,
    workflow_code: wf.code,
    workflow_name: wf.name,
    workflow_version: original.workflow_version ?? wf.active_version ?? `r${wf.revision}`,
    mode: original.mode,
    status: simulated !== null ? simulated.status : "queued",
    started_at: now,
    finished_at: finishedAt,
    duration_ms: simulated !== null ? simulated.total_duration_ms : null,
    estimated_ai_cost_cents: simulated !== null ? simulated.total_ai_cost_cents : 0,
    amount_decimal: original.amount_decimal,
    reference: original.reference,
    triggered_by_user_id: store.session.user.id,
    trigger_kind: "retry",
    retry_of_run_id: original.id,
    cancel_reason: null,
    idempotency_key: req.idempotency_key,
    steps: simulated !== null ? simulated.steps : [],
  };

  store.runs.unshift(retried);
  if (nextInput !== undefined || nextFileIds !== undefined) {
    store.run_inputs ??= {};
    store.run_inputs[newId] = {
      ...(nextInput !== undefined ? { input: clone(nextInput) } : {}),
      ...(nextFileIds !== undefined ? { input_file_ids: [...nextFileIds] } : {}),
    };
  }

  recordAuditEvent(store, {
    action: "run.started",
    entity_type: "run",
    entity_id: retried.id,
    entity_label: `${retried.workflow_code} · ${retried.reference}`,
    summary: `Nova tentativa ${retried.id} criada a partir de ${original.id} em modo ${retried.mode}.`,
  });

  return {
    ...clone(retried),
    ...deriveRunGovernanceFields(store, retried),
  };
}

function deriveEventsForRun(store: MockStore, run: RunDetail): RunEvent[] {
  const events: RunEvent[] = [];
  let seq = 0;

  const pushEvent = (params: {
    at: string;
    type: RunEventType;
    node_id: string | null;
    actor: RunEventActor;
    data: Record<string, JsonValue>;
  }) => {
    seq += 1;
    events.push({
      id: `revt_${run.id}_${String(seq).padStart(4, "0")}`,
      organization_id: run.organization_id,
      run_id: run.id,
      seq,
      at: params.at,
      type: params.type,
      node_id: params.node_id,
      actor: params.actor,
      data: params.data,
    });
  };

  const startActor: RunEventActor = run.triggered_by_user_id
    ? { kind: "user", user_id: run.triggered_by_user_id }
    : run.trigger_kind === "webhook" || run.trigger_kind === "schedule"
      ? { kind: "trigger", name: run.trigger_kind }
      : { kind: "system", name: "Motor Vértice" };

  pushEvent({
    at: run.started_at,
    type: "run_started",
    node_id: null,
    actor: startActor,
    data: {
      mode: run.mode,
      trigger_kind: run.trigger_kind,
      reference: run.reference,
      ...(run.retry_of_run_id ? { retry_of_run_id: run.retry_of_run_id } : {}),
    },
  });

  for (const step of run.steps) {
    if (step.status === "skipped") {
      pushEvent({
        at: run.started_at,
        type: "step_skipped",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: { label: step.label },
      });
      continue;
    }

    if (step.started_at) {
      pushEvent({
        at: step.started_at,
        type: "step_started",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: {
          label: step.label,
          ...(step.attempt !== undefined ? { attempt: step.attempt } : {}),
        },
      });
    }

    const finishedAt = step.finished_at ?? step.started_at ?? run.started_at;

    if (step.output_payload && step.output_payload["would_execute"] === true) {
      pushEvent({
        at: finishedAt,
        type: "step_would_execute",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: { label: step.label, mode: run.mode },
      });
    }

    if (step.quarantined_rows_count && step.quarantined_rows_count > 0) {
      pushEvent({
        at: finishedAt,
        type: "quarantine_opened",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: { quarantined_rows_count: step.quarantined_rows_count },
      });
    }

    if (step.status === "succeeded") {
      pushEvent({
        at: finishedAt,
        type: "step_succeeded",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: {
          label: step.label,
          ...(step.duration_ms != null ? { duration_ms: step.duration_ms } : {}),
        },
      });
    } else if (step.status === "failed") {
      if (step.error_code === "BUDGET_EXCEEDED") {
        pushEvent({
          at: finishedAt,
          type: "budget_exceeded",
          node_id: step.node_id,
          actor: { kind: "system", name: "Motor Vértice" },
          data: {
            ...(step.error_message ? { message: step.error_message } : {}),
          },
        });
      }
      pushEvent({
        at: finishedAt,
        type: "step_failed",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: {
          label: step.label,
          ...(step.error_code ? { error_code: step.error_code } : {}),
          ...(step.error_message ? { error_message: step.error_message } : {}),
        },
      });
    } else if (step.status === "waiting_approval") {
      pushEvent({
        at: finishedAt,
        type: "approval_requested",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: { label: step.label },
      });
    } else if (step.status === "requires_reconciliation") {
      pushEvent({
        at: finishedAt,
        type: "external_op_uncertain",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: {
          label: step.label,
          ...(step.idempotency_key ? { idempotency_key: step.idempotency_key } : {}),
        },
      });
    } else if (step.status === "expired") {
      pushEvent({
        at: finishedAt,
        type: "approval_expired",
        node_id: step.node_id,
        actor: { kind: "system", name: "Motor Vértice" },
        data: { label: step.label },
      });
    }

    for (const note of step.audit_notes ?? []) {
      const noteType: RunEventType =
        note.kind === "approval"
          ? "approval_decided"
          : note.kind === "quarantine"
            ? "quarantine_resolved"
            : note.kind === "reconciliation"
              ? "external_op_reconciled"
              : "step_succeeded";
      pushEvent({
        at: note.at,
        type: noteType,
        node_id: step.node_id,
        actor: { kind: "user", name: note.actor },
        data: {
          summary: note.summary,
          ...(note.remote_ref ? { remote_ref: note.remote_ref } : {}),
        },
      });
    }
  }

  const extras = store.run_extra_events?.[run.id] ?? [];
  for (const extra of extras) {
    pushEvent({
      at: extra.at,
      type: extra.type,
      node_id: extra.node_id,
      actor: extra.actor,
      data: extra.data,
    });
  }

  const hasTerminalEvent = events.some(
    (evt) =>
      evt.type === "run_succeeded" || evt.type === "run_failed" || evt.type === "run_cancelled",
  );
  if (!hasTerminalEvent) {
    const endAt = run.finished_at ?? run.started_at;
    if (run.status === "succeeded") {
      pushEvent({
        at: endAt,
        type: "run_succeeded",
        node_id: null,
        actor: { kind: "system", name: "Motor Vértice" },
        data: {
          ...(run.duration_ms != null ? { duration_ms: run.duration_ms } : {}),
        },
      });
    } else if (run.status === "failed") {
      pushEvent({
        at: endAt,
        type: "run_failed",
        node_id: null,
        actor: { kind: "system", name: "Motor Vértice" },
        data: {},
      });
    } else if (run.status === "cancelled") {
      pushEvent({
        at: endAt,
        type: "run_cancelled",
        node_id: null,
        actor: { kind: "system", name: "Motor Vértice" },
        data: {
          ...(run.cancel_reason ? { reason: run.cancel_reason } : {}),
        },
      });
    }
  }

  return events;
}

export function listRunEventsOp(
  store: MockStore,
  runId: string,
  page?: PageRequest,
): PaginatedResponse<RunEvent> {
  const orgId = getActiveOrgId(store);
  const run = store.runs.find((r) => r.id === runId && r.organization_id === orgId);
  if (!run) throw new VerticeApiError("NOT_FOUND", 404, `Execução ${runId} não encontrada.`);

  const events = deriveEventsForRun(store, run);
  return paginateItems(events, page, {
    defaultLimit: 50,
    maxLimit: 200,
    searchMatcher: (evt, q) =>
      `${evt.type} ${evt.node_id ?? ""} ${evt.actor.name ?? ""} ${JSON.stringify(evt.data)}`
        .toLowerCase()
        .includes(q),
  });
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
  recordAuditEvent(store, {
    action: "quarantine.resolved",
    entity_type: "quarantine",
    entity_id: q.id,
    entity_label: `${q.workflow_code} · ${q.title}`,
    summary: `Quarentena ${q.id} resolvida (${q.status}).`,
  });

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

  recordAuditEvent(store, {
    action: "quarantine.resolved",
    entity_type: "quarantine",
    entity_id: q.id,
    entity_label: `${q.workflow_code} · ${q.title}`,
    summary: `Quarentena ${q.id} resolvida (${q.status}).`,
  });

  return clone(q);
}
