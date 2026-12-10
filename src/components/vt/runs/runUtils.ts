import type {
  Approval,
  ExternalOp,
  QuarantineRecord,
  RunDetail,
  RunMode,
  RunStatusFilter,
} from "@/types/verticeApi";

export type { RunStatusFilter };

export type RunModeFilter = "all" | RunMode;

export const RUN_MODE_FILTER_LABELS: Record<RunModeFilter, string> = {
  all: "Todos os modos",
  production: "Produção",
  shadow: "Modo sombra",
  simulation: "Simulação",
};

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
