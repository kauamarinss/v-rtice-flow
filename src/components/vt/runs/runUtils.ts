import { toIsoLocalDate, type VtDateRangeValue } from "@/components/vt/VtDateRangePicker";
import { computeCompletionRateTenths } from "@/lib/format";
import type {
  Approval,
  ExternalOp,
  QuarantineRecord,
  RunDetail,
  RunMode,
  RunSummary,
} from "@/types/verticeApi";

export type RunStatusFilter =
  | "all"
  | "waiting_action"
  | "reconciliation"
  | "succeeded"
  | "failed_other";

export type RunModeFilter = "all" | RunMode;
export type RunPeriodFilter = "today" | "7d" | "30d" | "all";

export const RUN_MODE_FILTER_LABELS: Record<RunModeFilter, string> = {
  all: "Todos os modos",
  production: "Produção",
  shadow: "Modo sombra",
  simulation: "Simulação",
};

function normalizeRunText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function matchesRunSearch(run: RunSummary, rawQuery: string): boolean {
  const q = normalizeRunText(rawQuery);
  if (!q) return true;
  const haystack = normalizeRunText(
    `${run.id} ${run.workflow_code} ${run.workflow_name} ${run.workflow_version ?? ""} ${run.reference} ${run.pending_summary ?? ""}`,
  );
  return haystack.includes(q);
}

const PERIOD_WINDOW_MS: Record<Exclude<RunPeriodFilter, "all">, number> = {
  today: 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

export function matchesRunPeriodFilter(
  run: RunSummary,
  period: RunPeriodFilter,
  referenceMs: number,
): boolean {
  if (period === "all") return true;
  const startedMs = Date.parse(run.started_at);
  if (Number.isNaN(startedMs)) return true;
  return referenceMs - startedMs <= PERIOD_WINDOW_MS[period];
}

export function matchesRunDateRange(run: RunSummary, range: VtDateRangeValue): boolean {
  if (range.preset === "all") return true;
  const startedMs = Date.parse(run.started_at);
  if (Number.isNaN(startedMs)) return true;
  const runDateIso = toIsoLocalDate(new Date(startedMs));
  if (range.startDate && runDateIso < range.startDate) return false;
  if (range.endDate && runDateIso > range.endDate) return false;
  return true;
}

export function matchesRunStatusFilter(run: RunSummary, filter: RunStatusFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "waiting_action":
      return (
        run.status === "waiting_approval" ||
        run.status === "requires_reconciliation" ||
        Boolean(run.has_pending_approval) ||
        Boolean(run.has_open_quarantine) ||
        Boolean(run.has_uncertain_external_op)
      );
    case "reconciliation":
      return run.status === "requires_reconciliation";
    case "succeeded":
      return run.status === "succeeded";
    case "failed_other":
      return (
        run.status === "failed" ||
        run.status === "expired" ||
        run.status === "cancelled" ||
        run.status === "running" ||
        run.status === "queued"
      );
  }
}

export interface RunsMetrics {
  total: number;
  pendingAttention: number;
  inProgressOrWaiting: number;
  waitingApproval: number;
  runningOrQueued: number;
  reconciliation: number;
  succeeded: number;
  completionRateTenths: number | null;
  byMode: Record<RunMode, number>;
}

/** Regra canônica compartilhada entre o badge da Sidebar e o KPI de `/runs`. */
export function isRunPendingAttention(run: RunSummary): boolean {
  return run.status === "waiting_approval" || run.status === "requires_reconciliation";
}

export function countPendingAttentionRuns(runs: readonly RunSummary[]): number {
  let count = 0;
  for (const run of runs) {
    if (isRunPendingAttention(run)) count += 1;
  }
  return count;
}

/** Deriva métricas de resumo de `/runs` sem aritmética de float. */
export function computeRunsMetrics(runs: readonly RunSummary[]): RunsMetrics {
  let waitingApproval = 0;
  let runningOrQueued = 0;
  let reconciliation = 0;
  let succeeded = 0;
  const byMode: Record<RunMode, number> = {
    production: 0,
    shadow: 0,
    simulation: 0,
  };

  for (const run of runs) {
    byMode[run.mode] += 1;
    if (run.status === "waiting_approval") waitingApproval += 1;
    if (run.status === "running" || run.status === "queued") runningOrQueued += 1;
    if (run.status === "requires_reconciliation") reconciliation += 1;
    if (run.status === "succeeded") succeeded += 1;
  }

  const pendingAttention = waitingApproval + reconciliation;

  return {
    total: runs.length,
    pendingAttention,
    inProgressOrWaiting: pendingAttention + runningOrQueued,
    waitingApproval,
    runningOrQueued,
    reconciliation,
    succeeded,
    completionRateTenths: computeCompletionRateTenths(succeeded, runs.length),
    byMode,
  };
}

export interface AuditableRunExportReport {
  schema_version: "vertice_run_audit_v2_1_1";
  exported_at: string;
  mock_prototype: boolean;
  honesty_notice: string;
  run: {
    id: string;
    workflow_id: string;
    workflow_code: string;
    workflow_name: string;
    workflow_version: string | null;
    mode: RunDetail["mode"];
    status: RunDetail["status"];
    started_at: string;
    finished_at: string | null;
    duration_ms: number | null;
    estimated_ai_cost_cents: number;
    amount_decimal: string | null;
    reference: string;
    idempotency_key: string;
  };
  steps: RunDetail["steps"];
  decisions: {
    approvals: Array<{
      id: string;
      status: Approval["status"];
      target_system: string;
      expected_preview_sha256: string;
      suggested_total_cents: number;
      approved_total_cents: number;
      decided_at: string | null;
      decision_idempotency_key: string | null;
      justification: string | null;
    }>;
    quarantines: Array<{
      id: string;
      status: QuarantineRecord["status"];
      total_rows_ingested: number;
      valid_rows_forwarded: number;
      quarantined_rows_count: number;
      resolved_at: string | null;
      discard_justification: string | null;
    }>;
    external_op: {
      id: string;
      status: ExternalOp["status"];
      target_system: string;
      idempotency_key: string;
      remote_ref: string | null;
      failure_reason: string;
      audit_log: ExternalOp["audit_log"];
    } | null;
  };
}

/** Monta relatório JSON estruturado e auditável com selo explícito UI-HONESTY-01. */
export function buildAuditableRunExportReport(params: {
  run: RunDetail;
  approvals: readonly Approval[];
  quarantines: readonly QuarantineRecord[];
  externalOp: ExternalOp | null;
  isMockMode: boolean;
  exportedAt?: string;
}): AuditableRunExportReport {
  const { run, approvals, quarantines, externalOp, isMockMode } = params;
  return {
    schema_version: "vertice_run_audit_v2_1_1",
    exported_at: params.exportedAt ?? new Date().toISOString(),
    mock_prototype: isMockMode,
    honesty_notice: isMockMode
      ? "Modo Protótipo (Mocks Locais) — relatório demonstrativo gerado no navegador; não representa auditoria criptográfica homologada pelo servidor."
      : "Relatório estruturado de execução Vértice.",
    run: {
      id: run.id,
      workflow_id: run.workflow_id,
      workflow_code: run.workflow_code,
      workflow_name: run.workflow_name,
      workflow_version: run.workflow_version ?? null,
      mode: run.mode,
      status: run.status,
      started_at: run.started_at,
      finished_at: run.finished_at,
      duration_ms: run.duration_ms ?? null,
      estimated_ai_cost_cents: run.estimated_ai_cost_cents ?? 0,
      amount_decimal: run.amount_decimal,
      reference: run.reference,
      idempotency_key: run.idempotency_key,
    },
    steps: run.steps,
    decisions: {
      approvals: approvals.map((a) => ({
        id: a.id,
        status: a.status,
        target_system: a.target_system,
        expected_preview_sha256: a.expected_preview_sha256,
        suggested_total_cents: a.suggested_total_cents,
        approved_total_cents: a.approved_total_cents,
        decided_at: a.decided_at ?? null,
        decision_idempotency_key: a.decision_idempotency_key ?? null,
        justification: a.justification ?? a.decision_comment ?? null,
      })),
      quarantines: quarantines.map((q) => ({
        id: q.id,
        status: q.status,
        total_rows_ingested: q.total_rows_ingested,
        valid_rows_forwarded: q.valid_rows_forwarded,
        quarantined_rows_count: q.rows.length,
        resolved_at: q.resolved_at ?? null,
        discard_justification: q.discard_justification ?? null,
      })),
      external_op: externalOp
        ? {
            id: externalOp.id,
            status: externalOp.status,
            target_system: externalOp.target_system,
            idempotency_key: externalOp.idempotency_key,
            remote_ref: externalOp.remote_ref,
            failure_reason: externalOp.failure_reason,
            audit_log: externalOp.audit_log,
          }
        : null,
    },
  };
}
