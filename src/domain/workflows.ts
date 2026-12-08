import { resolveDepartmentLabel } from "@/lib/format";
import type {
  DepartmentEntity,
  WorkflowFilter,
  WorkflowStatus,
  WorkflowSummary,
} from "@/types/verticeApi";

export type WorkflowStatusCounts = Record<"all" | Exclude<WorkflowStatus, "archived">, number>;

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Avalia se uma automação corresponde ao termo de busca textual livre
 * (código, nome, descrição, responsável e departamento resolvido).
 *
 * @migrate-to-backend A busca textual de automações deve ser executada no backend FastAPI
 * (índice trigram/full-text em PostgreSQL) antes da paginação por cursor.
 */
export function matchesWorkflowSearch(
  workflow: WorkflowSummary,
  rawQuery: string,
  departments: readonly DepartmentEntity[] = [],
): boolean {
  const q = normalizeSearchText(rawQuery);
  if (!q) return true;
  const deptLabel = resolveDepartmentLabel(workflow.department, departments);
  const haystack = normalizeSearchText(
    `${workflow.code} ${workflow.name} ${workflow.description} ${workflow.owner} ${workflow.department} ${deptLabel}`,
  );
  return haystack.includes(q);
}

/**
 * Filtra automações do tenant por busca textual, departamento e status.
 * Quando `filter.status` não é informado, exclui automações `archived` do catálogo ativo.
 *
 * @migrate-to-backend A filtragem de `GET /api/v1/workflows` deve ocorrer no backend FastAPI
 * antes da paginação por cursor.
 */
export function filterWorkflows(
  workflows: readonly WorkflowSummary[],
  filter?: Pick<WorkflowFilter, "search" | "status" | "department">,
  departments: readonly DepartmentEntity[] = [],
): WorkflowSummary[] {
  const search = filter?.search ?? "";
  const status = filter?.status;
  const department = filter?.department;

  return workflows.filter((wf) => {
    if (status) {
      if (wf.status !== status) return false;
    } else if (wf.status === "archived") {
      return false;
    }
    if (department && wf.department !== department) return false;
    if (search && !matchesWorkflowSearch(wf, search, departments)) return false;
    return true;
  });
}

/**
 * Calcula contagens por aba de status (`all`, `published`, `shadow`, `draft_only`)
 * sobre o conjunto já filtrado por busca/departamento, antes do filtro de status e paginação.
 *
 * @migrate-to-backend As contagens agregadas (`status_counts`) devem ser computadas via
 * `GROUP BY status` no backend FastAPI antes do `LIMIT`/`CURSOR`.
 */
export function computeWorkflowStatusCounts(
  workflows: readonly WorkflowSummary[],
): WorkflowStatusCounts {
  let published = 0;
  let shadow = 0;
  let draftOnly = 0;

  for (const wf of workflows) {
    if (wf.status === "published") published += 1;
    else if (wf.status === "shadow") shadow += 1;
    else if (wf.status === "draft_only") draftOnly += 1;
  }

  return {
    all: published + shadow + draftOnly,
    published,
    shadow,
    draft_only: draftOnly,
  };
}
