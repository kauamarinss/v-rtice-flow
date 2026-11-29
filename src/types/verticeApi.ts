/**
 * Contratos tipados Vértice ↔ FastAPI (v2.1.1).
 * Regras: dinheiro em centavos inteiros (`*_cents`) ou string decimal (`*_decimal`), nunca float;
 * controle otimista de rascunho sempre via `expected_revision`.
 */

export type WorkflowStatus = "draft_only" | "shadow" | "published" | "archived";
export type RunMode = "simulation" | "shadow" | "production";
export type RunStatus =
  | "queued"
  | "running"
  | "waiting_approval"
  | "requires_reconciliation"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired" | "cancelled";
export type ReconcileAction =
  | "verify_remote"
  | "mark_already_committed"
  | "authorize_single_retry"
  | "abort";
export type ValidationSource = "mock_client_preview" | "server_compiler";

export type NodeKind =
  | "source"
  | "deterministic"
  | "ai_agent"
  | "decision"
  | "approval"
  | "action"
  | "terminal";

/** ISO-8601 UTC string */
export type IsoDateTime = string;

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  description?: string;
  /** Configuração livre serializável em JSON */
  config: Record<string, string | number | boolean | null>;
  position: { x: number; y: number };
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  condition?: string;
}

export interface WorkflowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface WorkflowSummary {
  id: string;
  code: string;
  name: string;
  description: string;
  status: WorkflowStatus;
  revision: number;
  owner: string;
  updated_at: IsoDateTime;
  node_count: number;
}

export interface WorkflowDetail extends WorkflowSummary {
  graph: WorkflowGraph;
  /** Teto de orçamento por execução, em centavos inteiros */
  budget_cap_cents: number | null;
  currency: "BRL";
}

export type PatchOp =
  | { op: "add_node"; node: GraphNode }
  | { op: "update_node"; node_id: string; changes: Partial<Omit<GraphNode, "id">> }
  | { op: "remove_node"; node_id: string }
  | { op: "add_edge"; edge: GraphEdge }
  | { op: "remove_edge"; edge_id: string }
  | { op: "update_metadata"; changes: { name?: string; description?: string } };

export interface PatchDraftRequest {
  expected_revision: number;
  ops: PatchOp[];
}

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  node_id?: string;
}

export interface ValidationReport {
  workflow_id: string;
  revision: number;
  validation_source: ValidationSource;
  valid: boolean;
  issues: ValidationIssue[];
  checked_at: IsoDateTime;
}

export interface RunStep {
  node_id: string;
  label: string;
  status: RunStatus;
  started_at: IsoDateTime | null;
  finished_at: IsoDateTime | null;
  output_summary?: string;
}

export interface RunSummary {
  id: string;
  workflow_id: string;
  workflow_code: string;
  workflow_name: string;
  mode: RunMode;
  status: RunStatus;
  started_at: IsoDateTime;
  finished_at: IsoDateTime | null;
  /** Valor monetário envolvido (string decimal, ex.: "12873.40") */
  amount_decimal: string | null;
  reference: string;
}

export interface RunDetail extends RunSummary {
  steps: RunStep[];
  idempotency_key: string;
}

export interface Approval {
  id: string;
  run_id: string;
  workflow_code: string;
  title: string;
  reason: string;
  status: ApprovalStatus;
  amount_decimal: string | null;
  requested_at: IsoDateTime;
  sla_due_at: IsoDateTime;
  revision: number;
}

export interface DecideApprovalRequest {
  decision: "approved" | "rejected";
  comment?: string;
  expected_revision: number;
}

export interface StartRunRequest {
  workflow_id: string;
  mode: RunMode;
}

export interface ReconcileRequest {
  action: ReconcileAction;
  note?: string;
}

export type ApiErrorCode =
  | "REVISION_CONFLICT"
  | "NOT_FOUND"
  | "INVALID_STATE"
  | "VALIDATION_FAILED";

export class VerticeApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "VerticeApiError";
  }
}

export interface RunFilter {
  workflow_id?: string;
  status?: RunStatus;
  mode?: RunMode;
}

export interface IVerticeApiClient {
  readonly isMockMode: boolean;
  listWorkflows(): Promise<WorkflowSummary[]>;
  getWorkflow(id: string): Promise<WorkflowDetail>;
  patchWorkflowDraft(id: string, req: PatchDraftRequest): Promise<WorkflowDetail>;
  validateWorkflow(id: string): Promise<ValidationReport>;
  listRuns(filter?: RunFilter): Promise<RunSummary[]>;
  getRun(id: string): Promise<RunDetail>;
  startRun(req: StartRunRequest): Promise<RunDetail>;
  reconcileRun(id: string, req: ReconcileRequest): Promise<RunDetail>;
  listApprovals(status?: ApprovalStatus): Promise<Approval[]>;
  decideApproval(id: string, req: DecideApprovalRequest): Promise<Approval>;
}
