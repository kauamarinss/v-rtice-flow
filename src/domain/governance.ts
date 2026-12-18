import { formatCentsBRL, formatDateTime } from "@/lib/format";
import { DEFAULT_RBAC_CEILING_CENTS, isFreezeWindowCurrentlyActive } from "@/lib/team";
import type {
  CustomRoleEntity,
  Department,
  FreezeWindowEntity,
  GovernanceBlockRule,
  IsoDateTime,
  OrganizationMember,
  PlatformRole,
  WorkflowStatus,
} from "@/types/verticeApi";

/**
 * Slugs de departamentos considerados financeiros/fiscais para janelas de congelamento
 * com escopo `"financial_only"`.
 *
 * @migrate-to-backend Compartilhado com o backend FastAPI via `docs/contract-fixtures/governance.json`.
 */
export const FINANCIAL_DEPARTMENT_SLUGS: readonly string[] = [
  "financeiro_fiscal",
  "financeiro",
  "fiscal",
  "contabil",
  "tesouraria",
  "controladoria",
];

const FINANCIAL_DEPARTMENT_SET: ReadonlySet<string> = new Set(FINANCIAL_DEPARTMENT_SLUGS);

export type GovernanceApprovalCeilingDetails = {
  rule: "approval_ceiling";
  ceiling_cents: number;
};

export type GovernanceSodDetails = {
  rule: "sod";
};

export type GovernanceFreezeWindowDetails = {
  rule: "freeze_window";
  freeze_window_id: string;
  freeze_window_ends_at: IsoDateTime;
};

export type GovernanceBlockDetails =
  GovernanceApprovalCeilingDetails | GovernanceSodDetails | GovernanceFreezeWindowDetails;

export type GovernanceEvaluationResult =
  | { allowed: true }
  | {
      allowed: false;
      rule: "approval_ceiling";
      message: string;
      details: GovernanceApprovalCeilingDetails;
    }
  | {
      allowed: false;
      rule: "sod";
      message: string;
      details: GovernanceSodDetails;
    }
  | {
      allowed: false;
      rule: "freeze_window";
      message: string;
      details: GovernanceFreezeWindowDetails;
    };

export type ApprovalCeilingMemberInput = Pick<OrganizationMember, "platform_role"> & {
  approval_ceiling_cents?: number | null;
};

export type ApprovalCeilingRoleInput = Pick<
  CustomRoleEntity,
  "base_role" | "default_approval_ceiling_cents"
>;

export interface EvaluateApprovalDecisionInput {
  decision: "approved" | "rejected";
  /** Soma aprovada em centavos inteiros exatos (zero float). */
  approvedTotalCents: number;
  approverUserId: string;
  /** Teto efetivo do aprovador em centavos inteiros, ou `null` para ilimitado. */
  approverCeilingCents: number | null;
  /** Usuário que originou a solicitação, ou `null` quando disparada automaticamente. */
  requestedByUserId: string | null;
  sodEnforced: boolean;
}

export interface EvaluateWorkflowTransitionInput {
  targetStatus: WorkflowStatus;
  actorUserId: string;
  lastEditedByUserId: string | null;
  sodEnforced: boolean;
  activeFreezeWindows: readonly FreezeWindowEntity[];
  workflowDepartment: Department;
  /** Instante de referência UTC (ISO-8601, Date ou epoch ms). Padrão: `Date.now()`. */
  now?: IsoDateTime | Date | number;
}

function resolveReferenceNowMs(now: IsoDateTime | Date | number | undefined): number {
  if (now === undefined) return Date.now();
  if (typeof now === "number") return now;
  if (now instanceof Date) return now.getTime();
  return Date.parse(now);
}

function normalizeIdentifier(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function matchesFreezeWindowScope(fw: FreezeWindowEntity, workflowDepartment: Department): boolean {
  const normalizedDept = workflowDepartment.trim().toLowerCase();
  if (fw.scope === "all_production") {
    return true;
  }
  if (fw.scope === "financial_only") {
    return FINANCIAL_DEPARTMENT_SET.has(normalizedDept);
  }
  if (fw.scope === "selected_departments") {
    if (!Array.isArray(fw.department_ids) || fw.department_ids.length === 0) {
      return false;
    }
    return fw.department_ids.some((dept) => dept.trim().toLowerCase() === normalizedDept);
  }
  return false;
}

/**
 * Resolve o teto efetivo de alçada financeira em centavos inteiros (`null` = ilimitado):
 * - `super_admin` sempre possui teto ilimitado (`null`).
 * - Override individual do membro (`member.approval_ceiling_cents !== undefined`) vence o padrão do papel.
 * - Sem override no membro, aplica `role.default_approval_ceiling_cents`.
 * - Sem papel informado, usa `DEFAULT_RBAC_CEILING_CENTS[member.platform_role]` ou `0` (fail-closed).
 *
 * @migrate-to-backend Regra canônica de governança compartilhada com o backend FastAPI
 * via `docs/contract-fixtures/governance.json`.
 */
export function resolveApprovalCeilingCents(
  member: ApprovalCeilingMemberInput | null | undefined,
  role?: ApprovalCeilingRoleInput | null,
): number | null {
  const platformRole: PlatformRole | undefined = member?.platform_role ?? role?.base_role;
  if (platformRole === "super_admin") {
    return null;
  }
  if (member && member.approval_ceiling_cents !== undefined) {
    return member.approval_ceiling_cents;
  }
  if (role) {
    return role.default_approval_ceiling_cents;
  }
  if (member) {
    return DEFAULT_RBAC_CEILING_CENTS[member.platform_role];
  }
  return 0;
}

/**
 * Avalia as travas de governança de uma decisão de aprovação (SoD e teto de alçada financeira):
 * 1. Se `sodEnforced === true` e `approverUserId === requestedByUserId` (ambos não vazios),
 *    bloqueia com `rule: "sod"` (tanto aprovação quanto rejeição).
 * 2. Rejeitar (`decision === "rejected"`) nunca é bloqueado pelo teto de alçada.
 * 3. Aprovar (`decision === "approved"`) com `approverCeilingCents !== null` e
 *    `approvedTotalCents > approverCeilingCents` bloqueia com `rule: "approval_ceiling"`.
 *    Valores iguais ao teto ou com teto `null` (ilimitado) são permitidos.
 *
 * @migrate-to-backend Regra canônica de governança compartilhada com o backend FastAPI
 * via `docs/contract-fixtures/governance.json`.
 */
export function evaluateApprovalDecision({
  decision,
  approvedTotalCents,
  approverUserId,
  approverCeilingCents,
  requestedByUserId,
  sodEnforced,
}: EvaluateApprovalDecisionInput): GovernanceEvaluationResult {
  const approverId = normalizeIdentifier(approverUserId);
  const requesterId = normalizeIdentifier(requestedByUserId);

  if (
    sodEnforced &&
    requesterId.length > 0 &&
    approverId.length > 0 &&
    approverId === requesterId
  ) {
    return {
      allowed: false,
      rule: "sod",
      message:
        "Segregação de Funções (SoD) ativa: quem originou a solicitação não pode decidir esta aprovação.",
      details: { rule: "sod" },
    };
  }

  if (
    decision === "approved" &&
    approverCeilingCents !== null &&
    approvedTotalCents > approverCeilingCents
  ) {
    return {
      allowed: false,
      rule: "approval_ceiling",
      message: `Alçada financeira insuficiente: o lote soma ${formatCentsBRL(approvedTotalCents)}, acima do teto configurado de ${formatCentsBRL(approverCeilingCents)}.`,
      details: {
        rule: "approval_ceiling",
        ceiling_cents: approverCeilingCents,
      },
    };
  }

  return { allowed: true };
}

/**
 * Localiza a primeira janela de congelamento ativa em `now` (UTC) que bloqueia o departamento
 * informado, reaproveitando `isFreezeWindowCurrentlyActive` de `src/lib/team.ts`.
 *
 * @migrate-to-backend Regra canônica de governança compartilhada com o backend FastAPI
 * via `docs/contract-fixtures/governance.json`.
 */
export function findBlockingFreezeWindow(
  freezeWindows: readonly FreezeWindowEntity[],
  workflowDepartment: Department,
  now?: IsoDateTime | Date | number,
): FreezeWindowEntity | null {
  const nowMs = resolveReferenceNowMs(now);
  if (Number.isNaN(nowMs)) return null;

  for (const fw of freezeWindows) {
    if (!isFreezeWindowCurrentlyActive(fw.starts_at, fw.ends_at, fw.active, nowMs)) {
      continue;
    }
    if (matchesFreezeWindowScope(fw, workflowDepartment)) {
      return fw;
    }
  }
  return null;
}

/**
 * Avalia as travas de governança de uma transição de estágio de automação (SoD e Janelas de Congelamento):
 * - Somente promoções para `shadow` ou `published` sofrem bloqueio de SoD ou congelamento;
 *   transições para `draft_only` ou `archived` são sempre permitidas por esta camada.
 * - Com `sodEnforced === true`, o último editor do rascunho (`lastEditedByUserId`) não pode
 *   promover para `shadow` ou `published` (`rule: "sod"`).
 * - Se houver janela de congelamento ativa no instante UTC `now` cujo escopo alcance
 *   `workflowDepartment`, bloqueia com `rule: "freeze_window"` e `details` contendo
 *   `freeze_window_id` e `freeze_window_ends_at`.
 *
 * @migrate-to-backend Regra canônica de governança compartilhada com o backend FastAPI
 * via `docs/contract-fixtures/governance.json`.
 */
export function evaluateWorkflowTransition({
  targetStatus,
  actorUserId,
  lastEditedByUserId,
  sodEnforced,
  activeFreezeWindows,
  workflowDepartment,
  now,
}: EvaluateWorkflowTransitionInput): GovernanceEvaluationResult {
  if (targetStatus !== "shadow" && targetStatus !== "published") {
    return { allowed: true };
  }

  const actorId = normalizeIdentifier(actorUserId);
  const lastEditorId = normalizeIdentifier(lastEditedByUserId);

  if (sodEnforced && lastEditorId.length > 0 && actorId.length > 0 && actorId === lastEditorId) {
    const targetLabel =
      targetStatus === "published" ? "publicar em produção" : "promover para Modo sombra";
    return {
      allowed: false,
      rule: "sod",
      message: `Segregação de Funções (SoD) ativa: o autor da última edição do rascunho não pode ${targetLabel}. Outro aprovador autorizado deve concluir a promoção.`,
      details: { rule: "sod" },
    };
  }

  const blockingWindow = findBlockingFreezeWindow(activeFreezeWindows, workflowDepartment, now);
  if (blockingWindow) {
    const targetLabel =
      targetStatus === "published" ? "Publicações em produção" : "Promoções para Modo sombra";
    return {
      allowed: false,
      rule: "freeze_window",
      message: `${targetLabel} bloqueadas pela Janela de Congelamento "${blockingWindow.title}" até ${formatDateTime(blockingWindow.ends_at)}. Motivo: ${blockingWindow.reason}`,
      details: {
        rule: "freeze_window",
        freeze_window_id: blockingWindow.id,
        freeze_window_ends_at: blockingWindow.ends_at,
      },
    };
  }

  return { allowed: true };
}

export type { GovernanceBlockRule };
