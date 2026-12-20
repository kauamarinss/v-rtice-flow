import type {
  Approval,
  ApprovalFilter,
  QuarantineFilter,
  QuarantineRecord,
  RunFilter,
  RunStatus,
  RunStatusFilter,
  RunStatusQuery,
  RunSummary,
} from "@/types/verticeApi";

export interface ApprovalStatusCounts extends Record<string, number> {
  all: number;
  pending: number;
  approved: number;
  rejected: number;
  expired: number;
  cancelled: number;
}

export interface QuarantineStatusCounts extends Record<string, number> {
  all: number;
  open: number;
  released: number;
  discarded: number;
}

export interface RunStatusCounts extends Record<string, number> {
  all: number;
  waiting_action: number;
  reconciliation: number;
  succeeded: number;
  failed_other: number;
  waiting_approval: number;
  requires_reconciliation: number;
  running: number;
  queued: number;
  failed: number;
  cancelled: number;
  expired: number;
}

function normalizeRunText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isIsoDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

/**
 * Avalia se uma execução corresponde ao termo de busca textual livre
 * (ID da execução, código/nome/versão da automação, referência externa e resumo de pendência).
 *
 * @migrate-to-backend A busca textual de `GET /api/v1/runs` deve ser executada no backend FastAPI
 * antes da paginação por cursor.
 */
export function matchesRunSearch(run: RunSummary, rawQuery: string): boolean {
  const q = normalizeRunText(rawQuery);
  if (!q) return true;
  const haystack = normalizeRunText(
    `${run.id} ${run.workflow_code} ${run.workflow_name} ${run.workflow_version ?? ""} ${run.reference} ${run.pending_summary ?? ""}`,
  );
  return haystack.includes(q);
}

/**
 * Avalia se uma execução pertence à aba operacional ou ao status canônico informado.
 * Aceita tanto os agrupamentos operacionais (`all`, `waiting_action`, `reconciliation`,
 * `succeeded`, `failed_other`) quanto os valores canônicos de `RunStatus`.
 *
 * @migrate-to-backend O mapeamento de abas operacionais e filtro de status de `GET /api/v1/runs`
 * deve ocorrer no backend FastAPI antes da paginação por cursor.
 */
export function matchesRunStatusFilter(
  run: RunSummary,
  filter?: RunStatus | RunStatusFilter | RunStatusQuery,
): boolean {
  if (!filter || filter === "all") return true;

  switch (filter) {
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
    default:
      return run.status === filter;
  }
}

export function matchesIsoDateBounds(isoDate: string, from?: string, to?: string): boolean {
  const trimmedFrom = from?.trim() ?? "";
  const trimmedTo = to?.trim() ?? "";
  if (!trimmedFrom && !trimmedTo) return true;

  const targetMs = Date.parse(isoDate);
  if (Number.isNaN(targetMs)) return true;

  const targetDateIso = toIsoLocalDate(new Date(targetMs));

  if (trimmedFrom) {
    if (isIsoDateOnly(trimmedFrom)) {
      if (targetDateIso < trimmedFrom) return false;
    } else {
      const fromMs = Date.parse(trimmedFrom);
      if (!Number.isNaN(fromMs) && targetMs < fromMs) return false;
    }
  }

  if (trimmedTo) {
    if (isIsoDateOnly(trimmedTo)) {
      if (targetDateIso > trimmedTo) return false;
    } else {
      const toMs = Date.parse(trimmedTo);
      if (!Number.isNaN(toMs) && targetMs > toMs) return false;
    }
  }

  return true;
}

/**
 * Avalia se o instante `started_at` da execução está dentro dos limites inclusivos `[from..to]`.
 *
 * @migrate-to-backend O recorte temporal `from`/`to` de `GET /api/v1/runs` deve ser filtrado
 * diretamente na consulta SQL do backend FastAPI.
 */
export function matchesRunDateBounds(run: RunSummary, from?: string, to?: string): boolean {
  return matchesIsoDateBounds(run.started_at, from, to);
}

/**
 * Filtra execuções do tenant por automação, modo, janela de datas (`from`/`to`),
 * status (canônico ou agrupamento operacional) e busca textual.
 *
 * @migrate-to-backend A filtragem de `GET /api/v1/runs` deve ocorrer integralmente no backend
 * FastAPI antes da paginação por cursor.
 */
export function filterRuns(
  runs: readonly RunSummary[],
  filter?: Pick<RunFilter, "search" | "status" | "mode" | "workflow_id" | "from" | "to">,
): RunSummary[] {
  const search = filter?.search ?? "";
  const status = filter?.status;
  const mode = filter?.mode;
  const workflowId = filter?.workflow_id;
  const from = filter?.from;
  const to = filter?.to;

  return runs.filter((run) => {
    if (workflowId && run.workflow_id !== workflowId) return false;
    if (mode && run.mode !== mode) return false;
    if (!matchesRunDateBounds(run, from, to)) return false;
    if (status && !matchesRunStatusFilter(run, status)) return false;
    if (search && !matchesRunSearch(run, search)) return false;
    return true;
  });
}

/**
 * Regra canônica compartilhada entre o badge da Sidebar (`GET /api/v1/navigation/counts`)
 * e o indicador de atenção pendente em `/runs`.
 *
 * @migrate-to-backend A contagem de execuções aguardando atenção deve ser computada
 * sobre todos os registros da organização no backend FastAPI (sem truncamento por página).
 */
export function isRunPendingAttention(run: Pick<RunSummary, "status">): boolean {
  return run.status === "waiting_approval" || run.status === "requires_reconciliation";
}

/**
 * Conta todas as execuções que exigem atenção operacional (`waiting_approval` ou `requires_reconciliation`).
 *
 * @migrate-to-backend Utilizada pelo endpoint `GET /api/v1/navigation/counts` no backend FastAPI.
 */
export function countPendingAttentionRuns(runs: readonly Pick<RunSummary, "status">[]): number {
  let count = 0;
  for (const run of runs) {
    if (isRunPendingAttention(run)) count += 1;
  }
  return count;
}

/**
 * Calcula contagens agregadas por agrupamento operacional e por status canônico
 * sobre o conjunto filtrado (antes da aba `status` e antes da paginação).
 *
 * @migrate-to-backend As contagens agregadas (`status_counts`) de `GET /api/v1/runs` devem ser
 * calculadas no backend FastAPI antes do `LIMIT`/cursor.
 */
export function computeRunStatusCounts(runs: readonly RunSummary[]): RunStatusCounts {
  const counts: RunStatusCounts = {
    all: runs.length,
    waiting_action: 0,
    reconciliation: 0,
    succeeded: 0,
    failed_other: 0,
    waiting_approval: 0,
    requires_reconciliation: 0,
    running: 0,
    queued: 0,
    failed: 0,
    cancelled: 0,
    expired: 0,
  };

  for (const run of runs) {
    if (matchesRunStatusFilter(run, "waiting_action")) counts.waiting_action += 1;
    if (matchesRunStatusFilter(run, "reconciliation")) counts.reconciliation += 1;
    if (matchesRunStatusFilter(run, "succeeded")) counts.succeeded += 1;
    if (matchesRunStatusFilter(run, "failed_other")) counts.failed_other += 1;

    switch (run.status) {
      case "waiting_approval":
        counts.waiting_approval += 1;
        break;
      case "requires_reconciliation":
        counts.requires_reconciliation += 1;
        break;
      case "running":
        counts.running += 1;
        break;
      case "queued":
        counts.queued += 1;
        break;
      case "failed":
        counts.failed += 1;
        break;
      case "cancelled":
        counts.cancelled += 1;
        break;
      case "expired":
        counts.expired += 1;
        break;
      case "succeeded":
        break;
    }
  }

  return counts;
}

function compareIsoDescThenIdDesc(aDate: string, aId: string, bDate: string, bId: string): number {
  const aMs = Date.parse(aDate);
  const bMs = Date.parse(bDate);
  if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && bMs !== aMs) {
    return bMs - aMs;
  }
  if (bDate !== aDate) {
    return bDate.localeCompare(aDate);
  }
  return bId.localeCompare(aId);
}

/**
 * Ordenação determinística de aprovações para paginação por cursor opaco:
 * `requested_at` decrescente, depois `id` decrescente.
 *
 * @migrate-to-backend Mesma cláusula `ORDER BY requested_at DESC, id DESC` no backend FastAPI.
 */
export function sortApprovalsStable(approvals: readonly Approval[]): Approval[] {
  return [...approvals].sort((a, b) =>
    compareIsoDescThenIdDesc(a.requested_at, a.id, b.requested_at, b.id),
  );
}

/**
 * Avalia se uma aprovação corresponde ao termo de busca textual livre.
 *
 * @migrate-to-backend A busca textual de `GET /api/v1/approvals` deve ser executada no backend
 * FastAPI antes da paginação por cursor.
 */
export function matchesApprovalSearch(approval: Approval, rawQuery: string): boolean {
  const q = normalizeRunText(rawQuery);
  if (!q) return true;
  const haystack = normalizeRunText(
    `${approval.id} ${approval.run_id} ${approval.workflow_code} ${approval.title} ${approval.reason} ${approval.target_system}`,
  );
  return haystack.includes(q);
}

/**
 * Filtra aprovações do tenant por `status`, `run_id`, `workflow_id`, intervalo temporal (`from`/`to`)
 * e busca textual.
 *
 * @migrate-to-backend A filtragem de `GET /api/v1/approvals` deve ocorrer integralmente no backend
 * FastAPI antes da paginação por cursor.
 */
export function filterApprovals(
  approvals: readonly Approval[],
  filter?: Pick<ApprovalFilter, "search" | "status" | "run_id" | "workflow_id" | "from" | "to">,
  resolveWorkflowId?: (approval: Approval) => string | undefined,
): Approval[] {
  const search = filter?.search ?? "";
  const status = filter?.status;
  const runId = filter?.run_id;
  const workflowId = filter?.workflow_id;
  const from = filter?.from;
  const to = filter?.to;

  return approvals.filter((apr) => {
    if (runId && apr.run_id !== runId) return false;
    if (workflowId) {
      const resolvedWfId = resolveWorkflowId?.(apr);
      if (resolvedWfId !== workflowId) return false;
    }
    if (!matchesIsoDateBounds(apr.requested_at, from, to)) return false;
    if (status && apr.status !== status) return false;
    if (search && !matchesApprovalSearch(apr, search)) return false;
    return true;
  });
}

/**
 * Calcula `status_counts` sobre o conjunto filtrado de aprovações antes da paginação.
 *
 * @migrate-to-backend As contagens agregadas (`status_counts`) de `GET /api/v1/approvals` devem ser
 * calculadas no backend FastAPI antes do `LIMIT`/cursor.
 */
export function computeApprovalStatusCounts(approvals: readonly Approval[]): ApprovalStatusCounts {
  const counts: ApprovalStatusCounts = {
    all: approvals.length,
    pending: 0,
    approved: 0,
    rejected: 0,
    expired: 0,
    cancelled: 0,
  };
  for (const apr of approvals) {
    counts[apr.status] += 1;
  }
  return counts;
}

/**
 * Ordenação determinística de registros em quarentena para paginação por cursor opaco:
 * `detected_at` decrescente, depois `id` decrescente.
 *
 * @migrate-to-backend Mesma cláusula `ORDER BY detected_at DESC, id DESC` no backend FastAPI.
 */
export function sortQuarantinesStable(records: readonly QuarantineRecord[]): QuarantineRecord[] {
  return [...records].sort((a, b) =>
    compareIsoDescThenIdDesc(a.detected_at, a.id, b.detected_at, b.id),
  );
}

/**
 * Avalia se um registro em quarentena corresponde ao termo de busca textual livre.
 *
 * @migrate-to-backend A busca textual de `GET /api/v1/quarantines` deve ser executada no backend
 * FastAPI antes da paginação por cursor.
 */
export function matchesQuarantineSearch(record: QuarantineRecord, rawQuery: string): boolean {
  const q = normalizeRunText(rawQuery);
  if (!q) return true;
  const haystack = normalizeRunText(
    `${record.id} ${record.run_id} ${record.workflow_code} ${record.title} ${record.reason} ${record.target_system}`,
  );
  return haystack.includes(q);
}

/**
 * Filtra registros em quarentena do tenant por `status`, `run_id` e busca textual.
 *
 * @migrate-to-backend A filtragem de `GET /api/v1/quarantines` deve ocorrer integralmente no backend
 * FastAPI antes da paginação por cursor.
 */
export function filterQuarantines(
  records: readonly QuarantineRecord[],
  filter?: Pick<QuarantineFilter, "search" | "status" | "run_id">,
): QuarantineRecord[] {
  const search = filter?.search ?? "";
  const status = filter?.status;
  const runId = filter?.run_id;

  return records.filter((rec) => {
    if (runId && rec.run_id !== runId) return false;
    if (status && rec.status !== status) return false;
    if (search && !matchesQuarantineSearch(rec, search)) return false;
    return true;
  });
}

/**
 * Calcula `status_counts` sobre o conjunto filtrado de quarentenas antes da paginação.
 *
 * @migrate-to-backend As contagens agregadas (`status_counts`) de `GET /api/v1/quarantines` devem ser
 * calculadas no backend FastAPI antes do `LIMIT`/cursor.
 */
export function computeQuarantineStatusCounts(
  records: readonly QuarantineRecord[],
): QuarantineStatusCounts {
  const counts: QuarantineStatusCounts = {
    all: records.length,
    open: 0,
    released: 0,
    discarded: 0,
  };
  for (const rec of records) {
    counts[rec.status] += 1;
  }
  return counts;
}

/* ── Ciclo de vida de execuções & limites de upload (LV-63) ──────────────── */

export const CANCELLABLE_RUN_STATUSES: readonly RunStatus[] = [
  "queued",
  "running",
  "waiting_approval",
  "requires_reconciliation",
];

const CANCELLABLE_RUN_STATUS_SET: ReadonlySet<RunStatus> = new Set(CANCELLABLE_RUN_STATUSES);

export const RETRYABLE_RUN_STATUSES: readonly RunStatus[] = ["failed", "cancelled", "expired"];

const RETRYABLE_RUN_STATUS_SET: ReadonlySet<RunStatus> = new Set(RETRYABLE_RUN_STATUSES);

/**
 * Indica se uma execução no `status` informado pode ser cancelada via `POST /runs/{id}/cancel`.
 *
 * @migrate-to-backend Mesma guarda de transição de estado no backend FastAPI (`409 INVALID_STATE` caso contrário).
 */
export function canCancelRunStatus(status: RunStatus): boolean {
  return CANCELLABLE_RUN_STATUS_SET.has(status);
}

/**
 * Indica se uma execução no `status` informado pode ser repetida via `POST /runs/{id}/retry`.
 *
 * @migrate-to-backend Mesma guarda de transição de estado no backend FastAPI (`409 INVALID_STATE` caso contrário).
 */
export function canRetryRunStatus(status: RunStatus): boolean {
  return RETRYABLE_RUN_STATUS_SET.has(status);
}

/** Limite de 25 MB para arquivos individuais CSV, JSON e XML. */
export const FILE_UPLOAD_MAX_STANDARD_BYTES = 25 * 1024 * 1024;

/** Limite de 50 MB para arquivos compactados ZIP. */
export const FILE_UPLOAD_MAX_ZIP_BYTES = 50 * 1024 * 1024;

/** Limite máximo de arquivos internos em um pacote ZIP. */
export const FILE_UPLOAD_MAX_ZIP_ENTRIES = 2_000;

const ALLOWED_STANDARD_MIME_TYPES = new Set<string>([
  "text/csv",
  "application/csv",
  "application/json",
  "text/json",
  "application/xml",
  "text/xml",
]);

const ALLOWED_ZIP_MIME_TYPES = new Set<string>([
  "application/zip",
  "application/x-zip-compressed",
  "multipart/x-zip",
]);

const ALLOWED_STANDARD_EXTENSIONS = new Set<string>([".csv", ".json", ".xml"]);

export type UploadFileValidationResult =
  | { valid: true; kind: "standard" | "zip"; normalizedContentType: string }
  | {
      valid: false;
      code: "PAYLOAD_TOO_LARGE" | "UNSUPPORTED_MEDIA_TYPE";
      status: 413 | 415;
      message: string;
    };

/**
 * Valida tipo de mídia e tamanho de arquivo de entrada para `POST /api/v1/files`.
 *
 * @migrate-to-backend O backend FastAPI aplica estas mesmas regras além da inspeção real
 * dos arquivos internos de pacotes ZIP (somente CSV/JSON/XML, até 2.000 arquivos).
 */
export function validateUploadFileMetadata(input: {
  name: string;
  contentType: string;
  sizeBytes: number;
}): UploadFileValidationResult {
  const mime = input.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const lowerName = input.name.trim().toLowerCase();
  const extMatch = /\.([a-z0-9]+)$/.exec(lowerName);
  const ext = extMatch ? `.${extMatch[1]}` : "";

  const isZip = ALLOWED_ZIP_MIME_TYPES.has(mime) || ext === ".zip";
  const isStandard = ALLOWED_STANDARD_MIME_TYPES.has(mime) || ALLOWED_STANDARD_EXTENSIONS.has(ext);

  if (!isZip && !isStandard) {
    return {
      valid: false,
      code: "UNSUPPORTED_MEDIA_TYPE",
      status: 415,
      message:
        "Tipo de arquivo não suportado. Envie arquivos CSV, JSON, XML ou um pacote ZIP contendo esses formatos.",
    };
  }

  if (isZip) {
    if (input.sizeBytes > FILE_UPLOAD_MAX_ZIP_BYTES) {
      return {
        valid: false,
        code: "PAYLOAD_TOO_LARGE",
        status: 413,
        message: "Pacote ZIP excede o limite máximo de 50 MB.",
      };
    }
    return {
      valid: true,
      kind: "zip",
      normalizedContentType: mime || "application/zip",
    };
  }

  if (input.sizeBytes > FILE_UPLOAD_MAX_STANDARD_BYTES) {
    return {
      valid: false,
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      message: "O arquivo excede o limite máximo de 25 MB para CSV, JSON e XML.",
    };
  }

  const fallbackMime =
    ext === ".csv" ? "text/csv" : ext === ".xml" ? "application/xml" : "application/json";
  return {
    valid: true,
    kind: "standard",
    normalizedContentType: mime || fallbackMime,
  };
}
