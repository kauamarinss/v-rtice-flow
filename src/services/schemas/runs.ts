import * as z from "zod";
import type {
  Approval,
  ApprovalBatchItem,
  ApprovalFilter,
  ApprovalItemEvidence,
  ApprovalStatus,
  CancelRunRequest,
  DecideApprovalRequest,
  EscalateApprovalRequest,
  ExternalOp,
  FileRef,
  GenericApprovalEvidence,
  GenericEvidenceField,
  GenericEvidenceFieldFormat,
  GenericEvidenceSource,
  NavigationCounts,
  OperationalQueueItem,
  OperationsOverview,
  OverviewFilter,
  OverviewPeriod,
  PaginatedResponse,
  QuarantineFilter,
  QuarantineRecord,
  QuarantineRow,
  QuarantineStatus,
  QueueKind,
  ReconcileAction,
  ReconcileAuditEntry,
  ReconcileExternalOpRequest,
  ReconcileRequest,
  RemoteVerificationResult,
  ResolveQuarantineRequest,
  RetryRunRequest,
  RunDetail,
  RunEvent,
  RunEventActor,
  RunEventActorKind,
  RunEventType,
  RunFilter,
  RunMode,
  RunStatus,
  RunStatusGroup,
  RunStatusQuery,
  RunStep,
  RunSummary,
  RunTriggerKind,
  SeriesPoint,
  StartRunRequest,
  StepAuditKind,
  StepAuditNote,
  StepStatus,
  StockTurnoverEvidence,
  ThreeWayMatchEvidence,
  UploadFilePurpose,
  UploadFileRequest,
} from "@/types/verticeApi";
import {
  decimalStringSchema,
  intCentsSchema,
  jsonRecordSchema,
  paginatedResponseSchema,
} from "./common";
import { nodeKindSchema, workflowGraphSchema } from "./workflows";

export const runModeSchema = z
  .enum(["simulation", "shadow", "production"])
  .meta({ id: "RunMode" }) satisfies z.ZodType<RunMode>;

export const runTriggerKindSchema = z
  .enum(["manual", "schedule", "webhook", "retry", "system"])
  .meta({ id: "RunTriggerKind" }) satisfies z.ZodType<RunTriggerKind>;

export const runStatusSchema = z
  .enum([
    "queued",
    "running",
    "waiting_approval",
    "requires_reconciliation",
    "succeeded",
    "failed",
    "cancelled",
    "expired",
  ])
  .meta({ id: "RunStatus" }) satisfies z.ZodType<RunStatus>;

export const stepStatusSchema = z
  .enum([
    "queued",
    "running",
    "waiting_approval",
    "requires_reconciliation",
    "succeeded",
    "failed",
    "cancelled",
    "expired",
    "skipped",
  ])
  .meta({ id: "StepStatus" }) satisfies z.ZodType<StepStatus>;

export const runStatusGroupSchema = z
  .enum(["waiting_action", "reconciliation", "failed_other"])
  .meta({ id: "RunStatusGroup" }) satisfies z.ZodType<RunStatusGroup>;

export const runStatusQuerySchema = z
  .enum([
    "queued",
    "running",
    "waiting_approval",
    "requires_reconciliation",
    "succeeded",
    "failed",
    "cancelled",
    "expired",
    "waiting_action",
    "reconciliation",
    "failed_other",
  ])
  .meta({ id: "RunStatusQuery" }) satisfies z.ZodType<RunStatusQuery>;

export const runFilterSchema = z.object({
  cursor: z.string().exactOptional(),
  limit: z.number().int().exactOptional(),
  search: z.string().exactOptional(),
  workflow_id: z.string().exactOptional(),
  status: runStatusQuerySchema.exactOptional(),
  mode: runModeSchema.exactOptional(),
  from: z.string().exactOptional(),
  to: z.string().exactOptional(),
}) satisfies z.ZodType<RunFilter>;

export const stepAuditKindSchema = z
  .enum(["approval", "quarantine", "reconciliation", "system"])
  .meta({ id: "StepAuditKind" }) satisfies z.ZodType<StepAuditKind>;

export const stepAuditNoteSchema = z
  .object({
    at: z.string(),
    kind: stepAuditKindSchema,
    actor: z.string(),
    summary: z.string(),
    remote_ref: z.string().exactOptional(),
    justification: z.string().exactOptional(),
  })
  .meta({ id: "StepAuditNote" }) satisfies z.ZodType<StepAuditNote>;

export const runStepSchema = z
  .object({
    node_id: z.string(),
    label: z.string(),
    node_kind: nodeKindSchema.exactOptional(),
    subtype: z.string().exactOptional(),
    status: stepStatusSchema,
    attempt: z.number().int().min(1).exactOptional(),
    error_code: z.string().exactOptional(),
    error_message: z.string().exactOptional(),
    started_at: z.string().nullable(),
    finished_at: z.string().nullable(),
    duration_ms: z.number().int().nullable().exactOptional(),
    output_summary: z.string().exactOptional(),
    quarantine_port: z.boolean().exactOptional(),
    quarantined_rows_count: z.number().int().exactOptional(),
    idempotency_key: z.string().nullable().exactOptional(),
    input_payload: jsonRecordSchema.exactOptional(),
    output_payload: jsonRecordSchema.exactOptional(),
    audit_notes: z.array(stepAuditNoteSchema).exactOptional(),
  })
  .meta({ id: "RunStep" }) satisfies z.ZodType<RunStep>;

export const runSummarySchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    workflow_id: z.string(),
    workflow_code: z.string(),
    workflow_name: z.string(),
    workflow_version: z.string().exactOptional(),
    mode: runModeSchema,
    status: runStatusSchema,
    started_at: z.string(),
    finished_at: z.string().nullable(),
    duration_ms: z.number().int().nullable().exactOptional(),
    estimated_ai_cost_cents: intCentsSchema.exactOptional(),
    amount_decimal: z.string().nullable(),
    reference: z.string(),
    pending_summary: z.string().nullable().exactOptional(),
    has_pending_approval: z.boolean().exactOptional(),
    has_open_quarantine: z.boolean().exactOptional(),
    has_uncertain_external_op: z.boolean().exactOptional(),
    triggered_by_user_id: z.string().nullable(),
    trigger_kind: runTriggerKindSchema,
    retry_of_run_id: z.string().nullable(),
    cancel_reason: z.string().nullable(),
  })
  .meta({ id: "RunSummary" }) satisfies z.ZodType<RunSummary>;

export const runDetailSchema = runSummarySchema
  .extend({
    steps: z.array(runStepSchema),
    idempotency_key: z.string(),
  })
  .meta({ id: "RunDetail" }) satisfies z.ZodType<RunDetail>;

export const paginatedRunsSchema = paginatedResponseSchema(runSummarySchema) satisfies z.ZodType<
  PaginatedResponse<RunSummary>
>;

export const startRunRequestSchema = z.object({
  idempotency_key: z.string(),
  workflow_id: z.string(),
  mode: runModeSchema,
  reference: z.string().exactOptional(),
  draft_graph: workflowGraphSchema.exactOptional(),
  input: jsonRecordSchema.exactOptional(),
  input_file_ids: z.array(z.string()).exactOptional(),
}) satisfies z.ZodType<StartRunRequest>;

export const cancelRunRequestSchema = z.object({
  idempotency_key: z.string(),
  reason: z.string().exactOptional(),
}) satisfies z.ZodType<CancelRunRequest>;

export const retryRunRequestSchema = z.object({
  idempotency_key: z.string(),
  input: jsonRecordSchema.exactOptional(),
  input_file_ids: z.array(z.string()).exactOptional(),
}) satisfies z.ZodType<RetryRunRequest>;

export const runEventTypeSchema = z
  .enum([
    "run_started",
    "step_started",
    "step_succeeded",
    "step_failed",
    "step_skipped",
    "step_retry_scheduled",
    "step_would_execute",
    "approval_requested",
    "approval_decided",
    "approval_expired",
    "quarantine_opened",
    "quarantine_resolved",
    "external_op_uncertain",
    "external_op_reconciled",
    "budget_exceeded",
    "run_succeeded",
    "run_failed",
    "run_cancelled",
  ])
  .meta({ id: "RunEventType" }) satisfies z.ZodType<RunEventType>;

export const runEventActorKindSchema = z
  .enum(["user", "system", "trigger"])
  .meta({ id: "RunEventActorKind" }) satisfies z.ZodType<RunEventActorKind>;

export const runEventActorSchema = z
  .object({
    kind: runEventActorKindSchema,
    user_id: z.string().exactOptional(),
    name: z.string().exactOptional(),
  })
  .meta({ id: "RunEventActor" }) satisfies z.ZodType<RunEventActor>;

export const runEventSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    run_id: z.string(),
    seq: z.number().int().min(1),
    at: z.string(),
    type: runEventTypeSchema,
    node_id: z.string().nullable(),
    actor: runEventActorSchema,
    data: jsonRecordSchema,
  })
  .meta({ id: "RunEvent" }) satisfies z.ZodType<RunEvent>;

export const paginatedRunEventsSchema = paginatedResponseSchema(runEventSchema) satisfies z.ZodType<
  PaginatedResponse<RunEvent>
>;

export const uploadFilePurposeSchema = z
  .enum(["run_input"])
  .meta({ id: "UploadFilePurpose" }) satisfies z.ZodType<UploadFilePurpose>;

export const uploadFileRequestSchema = z.object({
  purpose: uploadFilePurposeSchema,
}) satisfies z.ZodType<UploadFileRequest>;

export const fileRefSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    name: z.string(),
    content_type: z.string(),
    size_bytes: z.number().int().nonnegative(),
    sha256: z.string(),
    created_at: z.string(),
    expires_at: z.string(),
  })
  .meta({ id: "FileRef" }) satisfies z.ZodType<FileRef>;

export const reconcileActionSchema = z
  .enum(["verify_remote", "mark_already_committed", "authorize_single_retry", "abort"])
  .meta({ id: "ReconcileAction" }) satisfies z.ZodType<ReconcileAction>;

export const reconcileRequestSchema = z.object({
  idempotency_key: z.string(),
  action: reconcileActionSchema,
  note: z.string().exactOptional(),
  remote_ref: z.string().exactOptional(),
}) satisfies z.ZodType<ReconcileRequest>;

export const remoteVerificationResultSchema = z
  .object({
    checked_at: z.string(),
    remote_found: z.boolean(),
    remote_status: z.string(),
    suggested_remote_ref: z.string().nullable(),
    summary: z.string(),
  })
  .meta({ id: "RemoteVerificationResult" }) satisfies z.ZodType<RemoteVerificationResult>;

export const reconcileAuditEntrySchema = z
  .object({
    at: z.string(),
    action: reconcileActionSchema,
    note: z.string().exactOptional(),
    remote_ref: z.string().exactOptional(),
  })
  .meta({ id: "ReconcileAuditEntry" }) satisfies z.ZodType<ReconcileAuditEntry>;

export const externalOpSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    run_id: z.string(),
    workflow_code: z.string(),
    target_system: z.string(),
    operation_label: z.string(),
    idempotency_key: z.string(),
    amount_cents: intCentsSchema.nullable(),
    status: z.enum(["uncertain", "committed", "retry_authorized", "aborted"]),
    failure_reason: z.string(),
    dispatched_at: z.string(),
    remote_ref: z.string().nullable(),
    last_verification: remoteVerificationResultSchema.nullable(),
    audit_log: z.array(reconcileAuditEntrySchema),
    revision: z.number().int(),
  })
  .meta({ id: "ExternalOp" }) satisfies z.ZodType<ExternalOp>;

export const reconcileExternalOpRequestSchema = z.object({
  idempotency_key: z.string(),
  action: reconcileActionSchema,
  note: z.string().exactOptional(),
  remote_ref: z.string().exactOptional(),
  expected_revision: z.number().int().exactOptional(),
}) satisfies z.ZodType<ReconcileExternalOpRequest>;

export const approvalStatusSchema = z
  .enum(["pending", "approved", "rejected", "expired", "cancelled"])
  .meta({ id: "ApprovalStatus" }) satisfies z.ZodType<ApprovalStatus>;

export const approvalFilterSchema = z.object({
  cursor: z.string().exactOptional(),
  limit: z.number().int().exactOptional(),
  search: z.string().exactOptional(),
  status: approvalStatusSchema.exactOptional(),
  run_id: z.string().exactOptional(),
  workflow_id: z.string().exactOptional(),
  from: z.string().exactOptional(),
  to: z.string().exactOptional(),
}) satisfies z.ZodType<ApprovalFilter>;

export const threeWayMatchEvidenceSchema = z
  .object({
    kind: z.literal("three_way_match"),
    divergence_summary: z.string(),
    nfe_xml: z.object({
      access_key: z.string(),
      invoice_number: z.string(),
      ncm: z.string(),
      billed_qty: decimalStringSchema,
      unit_price_cents: intCentsSchema,
      issued_at: z.string(),
    }),
    purchase_order: z.object({
      po_number: z.string(),
      buyer: z.string(),
      ordered_qty: decimalStringSchema,
      contracted_price_cents: intCentsSchema,
      tolerance_rule: z.string(),
    }),
    dock_receipt: z.object({
      receipt_id: z.string(),
      dock: z.string(),
      inspector: z.string(),
      received_qty: decimalStringSchema,
      damaged_qty: decimalStringSchema,
      received_at: z.string(),
    }),
  })
  .meta({ id: "ThreeWayMatchEvidence" }) satisfies z.ZodType<ThreeWayMatchEvidence>;

export const stockTurnoverEvidenceSchema = z
  .object({
    kind: z.literal("stock_turnover"),
    divergence_summary: z.string(),
    wms_position: z.object({
      warehouse: z.string(),
      free_stock_qty: decimalStringSchema,
      in_transit_qty: decimalStringSchema,
      safety_stock_qty: decimalStringSchema,
      coverage_days_decimal: decimalStringSchema,
    }),
    turnover_history: z.object({
      abc_class: z.enum(["A", "B", "C"]),
      avg_daily_consumption: decimalStringSchema,
      consumed_30d: decimalStringSchema,
      consumed_60d: decimalStringSchema,
      consumed_90d: decimalStringSchema,
    }),
    replenishment_policy: z.object({
      supplier_name: z.string(),
      lead_time_days: z.number().int(),
      min_lot_qty: decimalStringSchema,
      budget_cap_cents: intCentsSchema,
    }),
  })
  .meta({ id: "StockTurnoverEvidence" }) satisfies z.ZodType<StockTurnoverEvidence>;

export const genericEvidenceFieldFormatSchema = z
  .enum(["text", "money_cents", "decimal", "date", "code"])
  .meta({ id: "GenericEvidenceFieldFormat" }) satisfies z.ZodType<GenericEvidenceFieldFormat>;

export const genericEvidenceFieldSchema = z
  .object({
    label: z.string(),
    value: z.string(),
    format: genericEvidenceFieldFormatSchema.exactOptional(),
  })
  .meta({ id: "GenericEvidenceField" }) satisfies z.ZodType<GenericEvidenceField>;

export const genericEvidenceSourceSchema = z
  .object({
    label: z.string(),
    ref: z.string().exactOptional(),
  })
  .meta({ id: "GenericEvidenceSource" }) satisfies z.ZodType<GenericEvidenceSource>;

export const genericApprovalEvidenceSchema = z
  .object({
    kind: z.literal("generic"),
    divergence_summary: z.string().exactOptional(),
    fields: z.array(genericEvidenceFieldSchema),
    sources: z.array(genericEvidenceSourceSchema).exactOptional(),
  })
  .meta({ id: "GenericApprovalEvidence" }) satisfies z.ZodType<GenericApprovalEvidence>;

export const approvalItemEvidenceSchema = z
  .discriminatedUnion("kind", [
    threeWayMatchEvidenceSchema,
    stockTurnoverEvidenceSchema,
    genericApprovalEvidenceSchema,
  ])
  .meta({ id: "ApprovalItemEvidence" }) satisfies z.ZodType<ApprovalItemEvidence>;

export const approvalBatchItemSchema = z
  .object({
    id: z.string(),
    sku: z.string(),
    description: z.string(),
    unit: z.string(),
    suggested_qty_decimal: decimalStringSchema,
    approved_qty_decimal: decimalStringSchema,
    unit_price_cents: intCentsSchema,
    selected: z.boolean(),
    evidence: approvalItemEvidenceSchema,
  })
  .meta({ id: "ApprovalBatchItem" }) satisfies z.ZodType<ApprovalBatchItem>;

export const approvalSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    run_id: z.string(),
    workflow_code: z.string(),
    title: z.string(),
    reason: z.string(),
    status: approvalStatusSchema,
    mode: runModeSchema,
    target_system: z.string(),
    expected_preview_sha256: z.string(),
    suggested_total_cents: intCentsSchema,
    approved_total_cents: intCentsSchema,
    amount_decimal: z.string().nullable(),
    requested_at: z.string(),
    requested_by_user_id: z.string().nullable(),
    sla_due_at: z.string(),
    revision: z.number().int(),
    items: z.array(approvalBatchItemSchema),
    justification: z.string().exactOptional(),
    decision_comment: z.string().exactOptional(),
    decision_idempotency_key: z.string().exactOptional(),
    decided_at: z.string().exactOptional(),
    decided_by_user_id: z.string().exactOptional(),
    escalated_to_role: z.enum(["manager", "org_admin"]).nullable().exactOptional(),
    escalated_to_name: z.string().nullable().exactOptional(),
    escalated_by_name: z.string().nullable().exactOptional(),
    escalated_at: z.string().nullable().exactOptional(),
    escalation_reason: z.string().nullable().exactOptional(),
  })
  .meta({ id: "Approval" }) satisfies z.ZodType<Approval>;

export const paginatedApprovalsSchema = paginatedResponseSchema(approvalSchema) satisfies z.ZodType<
  PaginatedResponse<Approval>
>;

export const decideApprovalRequestSchema = z.object({
  idempotency_key: z.string(),
  expected_preview_sha256: z.string(),
  decision: z.enum(["approved", "rejected"]),
  selected_item_ids: z.array(z.string()).exactOptional(),
  item_overrides: z.record(z.string(), z.string()).exactOptional(),
  justification: z.string().exactOptional(),
  expected_revision: z.number().int().exactOptional(),
}) satisfies z.ZodType<DecideApprovalRequest>;

export const escalateApprovalRequestSchema = z.object({
  reason: z.string().exactOptional(),
  expected_revision: z.number().int().exactOptional(),
}) satisfies z.ZodType<EscalateApprovalRequest>;

export const quarantineStatusSchema = z
  .enum(["open", "released", "discarded"])
  .meta({ id: "QuarantineStatus" }) satisfies z.ZodType<QuarantineStatus>;

export const quarantineRowSchema = z
  .object({
    id: z.string(),
    line_number: z.number().int(),
    source_ref: z.string(),
    sku: z.string(),
    field: z.string(),
    raw_value: z.string(),
    expected_rule: z.string(),
    error_code: z.string(),
    reason: z.string(),
    amount_cents: intCentsSchema,
  })
  .meta({ id: "QuarantineRow" }) satisfies z.ZodType<QuarantineRow>;

export const quarantineRecordSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    run_id: z.string(),
    workflow_code: z.string(),
    title: z.string(),
    reason: z.string(),
    target_system: z.string(),
    total_rows_ingested: z.number().int(),
    valid_rows_forwarded: z.number().int(),
    rows: z.array(quarantineRowSchema),
    amount_decimal: z.string().nullable(),
    detected_at: z.string(),
    status: quarantineStatusSchema,
    revision: z.number().int(),
    discard_justification: z.string().exactOptional(),
    resolution_justification: z.string().exactOptional(),
    resolved_at: z.string().exactOptional(),
  })
  .meta({ id: "QuarantineRecord" }) satisfies z.ZodType<QuarantineRecord>;

export const paginatedQuarantinesSchema = paginatedResponseSchema(
  quarantineRecordSchema,
) satisfies z.ZodType<PaginatedResponse<QuarantineRecord>>;

export const quarantineFilterSchema = z.object({
  cursor: z.string().exactOptional(),
  limit: z.number().int().exactOptional(),
  search: z.string().exactOptional(),
  status: quarantineStatusSchema.exactOptional(),
  run_id: z.string().exactOptional(),
}) satisfies z.ZodType<QuarantineFilter>;

export const resolveQuarantineRequestSchema = z.object({
  idempotency_key: z.string(),
  action: z.enum(["release", "discard"]),
  justification: z.string().exactOptional(),
  expected_revision: z.number().int(),
}) satisfies z.ZodType<ResolveQuarantineRequest>;

export const overviewPeriodSchema = z
  .enum(["today", "7d", "30d"])
  .meta({ id: "OverviewPeriod" }) satisfies z.ZodType<OverviewPeriod>;

export const overviewFilterSchema = z.object({
  period: overviewPeriodSchema.exactOptional(),
  from: z.string().exactOptional(),
  to: z.string().exactOptional(),
  tz: z.string().exactOptional(),
}) satisfies z.ZodType<OverviewFilter>;

export const queueKindSchema = z
  .enum(["approval", "quarantine", "reconciliation"])
  .meta({ id: "QueueKind" }) satisfies z.ZodType<QueueKind>;

export const operationalQueueItemSchema = z
  .object({
    id: z.string(),
    kind: queueKindSchema,
    ref_id: z.string(),
    run_id: z.string(),
    workflow_code: z.string(),
    title: z.string(),
    detail: z.string(),
    mode: runModeSchema,
    run_status: runStatusSchema,
    amount_decimal: z.string().nullable(),
    due_at: z.string().nullable(),
    sla_near: z.boolean(),
    revision: z.number().int(),
  })
  .meta({ id: "OperationalQueueItem" }) satisfies z.ZodType<OperationalQueueItem>;

export const seriesPointSchema = z
  .object({
    label: z.string(),
    current_runs: z.number().int(),
    previous_runs: z.number().int(),
    current_interventions: z.number().int(),
    previous_interventions: z.number().int(),
  })
  .meta({ id: "SeriesPoint" }) satisfies z.ZodType<SeriesPoint>;

export const operationsOverviewSchema = z
  .object({
    period: overviewPeriodSchema,
    reference_at: z.string(),
    from: z.string().exactOptional(),
    to: z.string().exactOptional(),
    tz: z.string().exactOptional(),
    range_label: z.string().exactOptional(),
    active_automations: z.object({
      value: z.number().int(),
      total: z.number().int(),
    }),
    eligible_runs: z.object({
      value: z.number().int(),
      previous: z.number().int(),
      spark: z.array(z.number().int()),
    }),
    simulated_hours: z.object({
      value_tenths: z.number().int(),
      ai_cost_cents: intCentsSchema,
      spark: z.array(z.number().int()),
    }),
    human_pending: z.object({
      value: z.number().int(),
      sla_near: z.number().int(),
      reconciliation: z.number().int(),
      spark: z.array(z.number().int()),
    }),
    series: z.array(seriesPointSchema),
    health: z.object({
      succeeded: z.number().int(),
      total: z.number().int(),
    }),
    by_department: z.array(
      z.object({
        department: z.string(),
        label: z.string(),
        count: z.number().int(),
      }),
    ),
    heatmap: z.array(z.array(z.number().int())),
    queue: z.array(operationalQueueItemSchema),
  })
  .meta({ id: "OperationsOverview" }) satisfies z.ZodType<OperationsOverview>;

export const navigationCountsSchema = z
  .object({
    inbox_pending: z.number().int(),
    runs_attention: z.number().int(),
  })
  .meta({ id: "NavigationCounts" }) satisfies z.ZodType<NavigationCounts>;
