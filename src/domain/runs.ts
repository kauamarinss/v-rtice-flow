import type {
  RunFilter,
  RunStatus,
  RunStatusFilter,
  RunStatusQuery,
  RunSummary,
} from "@/types/verticeApi";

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

/**
 * Avalia se o instante `started_at` da execução está dentro dos limites inclusivos `[from..to]`.
 *
 * @migrate-to-backend O recorte temporal `from`/`to` de `GET /api/v1/runs` deve ser filtrado
 * diretamente na consulta SQL do backend FastAPI.
 */
export function matchesRunDateBounds(run: RunSummary, from?: string, to?: string): boolean {
  const trimmedFrom = from?.trim() ?? "";
  const trimmedTo = to?.trim() ?? "";
  if (!trimmedFrom && !trimmedTo) return true;

  const startedMs = Date.parse(run.started_at);
  if (Number.isNaN(startedMs)) return true;

  const runDateIso = toIsoLocalDate(new Date(startedMs));

  if (trimmedFrom) {
    if (isIsoDateOnly(trimmedFrom)) {
      if (runDateIso < trimmedFrom) return false;
    } else {
      const fromMs = Date.parse(trimmedFrom);
      if (!Number.isNaN(fromMs) && startedMs < fromMs) return false;
    }
  }

  if (trimmedTo) {
    if (isIsoDateOnly(trimmedTo)) {
      if (runDateIso > trimmedTo) return false;
    } else {
      const toMs = Date.parse(trimmedTo);
      if (!Number.isNaN(toMs) && startedMs > toMs) return false;
    }
  }

  return true;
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
