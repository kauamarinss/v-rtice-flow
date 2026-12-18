import type {
  Department,
  FreezeWindowEntity,
  IsoDateTime,
  WorkflowStatus,
} from "@/types/verticeApi";
import {
  FINANCIAL_DEPARTMENT_SLUGS,
  evaluateApprovalDecision,
  evaluateWorkflowTransition,
  resolveApprovalCeilingCents,
  type ApprovalCeilingMemberInput,
  type ApprovalCeilingRoleInput,
  type EvaluateApprovalDecisionInput,
  type GovernanceBlockDetails,
  type GovernanceBlockRule,
  type GovernanceEvaluationResult,
} from "./governance";

export type SerializedGovernanceOutcome =
  | { allowed: true }
  | {
      allowed: false;
      rule: GovernanceBlockRule;
      details: GovernanceBlockDetails;
    };

export interface GovernanceCeilingCase {
  id: string;
  description: string;
  input: {
    member: ApprovalCeilingMemberInput | null;
    role: ApprovalCeilingRoleInput | null;
  };
  expected: number | null;
}

export interface GovernanceApprovalCase {
  id: string;
  description: string;
  input: EvaluateApprovalDecisionInput;
  expected: SerializedGovernanceOutcome;
}

export interface GovernanceTransitionCaseInput {
  targetStatus: WorkflowStatus;
  actorUserId: string;
  lastEditedByUserId: string | null;
  sodEnforced: boolean;
  activeFreezeWindows: FreezeWindowEntity[];
  workflowDepartment: Department;
  now: IsoDateTime;
}

export interface GovernanceTransitionCase {
  id: string;
  description: string;
  input: GovernanceTransitionCaseInput;
  expected: SerializedGovernanceOutcome;
}

export interface GovernanceFixture {
  schema_version: "1.0.0";
  financial_department_slugs: string[];
  ceiling_cases: GovernanceCeilingCase[];
  approval_cases: GovernanceApprovalCase[];
  transition_cases: GovernanceTransitionCase[];
}

const FIXTURE_ORG_ID = "org_atlas_varejo";

const FW_ALL_PRODUCTION: FreezeWindowEntity = {
  id: "frz_all_prod",
  organization_id: FIXTURE_ORG_ID,
  title: "Inventário Geral de Lojas",
  reason: "Bloqueio total durante contagem física anual.",
  starts_at: "2026-12-01T00:00:00.000Z",
  ends_at: "2026-12-03T23:59:59.000Z",
  scope: "all_production",
  active: true,
};

const FW_FINANCIAL_ONLY: FreezeWindowEntity = {
  id: "frz_fin_only",
  organization_id: FIXTURE_ORG_ID,
  title: "Fechamento Contábil Mensal",
  reason: "Estabilidade fiscal durante apuração de balancete.",
  starts_at: "2026-12-01T00:00:00.000Z",
  ends_at: "2026-12-03T23:59:59.000Z",
  scope: "financial_only",
  active: true,
};

const FW_SELECTED_DEPTS: FreezeWindowEntity = {
  id: "frz_selected_ops_comp",
  organization_id: FIXTURE_ORG_ID,
  title: "Congelamento Operações & Compras",
  reason: "Migração de ERP WMS nos centros de distribuição.",
  starts_at: "2026-12-01T00:00:00.000Z",
  ends_at: "2026-12-03T23:59:59.000Z",
  scope: "selected_departments",
  department_ids: ["operacoes", "compras"],
  active: true,
};

const FW_INACTIVE: FreezeWindowEntity = {
  id: "frz_inactive",
  organization_id: FIXTURE_ORG_ID,
  title: "Janela Desativada Manualmente",
  reason: "Suspensa pelo administrador.",
  starts_at: "2026-12-01T00:00:00.000Z",
  ends_at: "2026-12-03T23:59:59.000Z",
  scope: "all_production",
  active: false,
};

const FW_EXPIRED: FreezeWindowEntity = {
  id: "frz_expired",
  organization_id: FIXTURE_ORG_ID,
  title: "Black Friday Encerrada",
  reason: "Congelamento de pico de vendas encerrado.",
  starts_at: "2026-11-25T00:00:00.000Z",
  ends_at: "2026-11-28T23:59:59.000Z",
  scope: "all_production",
  active: true,
};

const FW_EMPTY_SELECTED_DEPTS: FreezeWindowEntity = {
  id: "frz_empty_selected",
  organization_id: FIXTURE_ORG_ID,
  title: "Janela sem departamentos selecionados",
  reason: "Configuração sem departamentos vinculados.",
  starts_at: "2026-12-01T00:00:00.000Z",
  ends_at: "2026-12-03T23:59:59.000Z",
  scope: "selected_departments",
  department_ids: [],
  active: true,
};

export function serializeGovernanceOutcome(
  result: GovernanceEvaluationResult,
): SerializedGovernanceOutcome {
  if (result.allowed) {
    return { allowed: true };
  }
  return {
    allowed: false,
    rule: result.rule,
    details: result.details,
  };
}

function createCeilingCase(
  id: string,
  description: string,
  member: ApprovalCeilingMemberInput | null,
  role: ApprovalCeilingRoleInput | null,
): GovernanceCeilingCase {
  return {
    id,
    description,
    input: { member, role },
    expected: resolveApprovalCeilingCents(member, role),
  };
}

function createApprovalCase(
  id: string,
  description: string,
  input: EvaluateApprovalDecisionInput,
): GovernanceApprovalCase {
  return {
    id,
    description,
    input,
    expected: serializeGovernanceOutcome(evaluateApprovalDecision(input)),
  };
}

function createTransitionCase(
  id: string,
  description: string,
  input: GovernanceTransitionCaseInput,
): GovernanceTransitionCase {
  return {
    id,
    description,
    input,
    expected: serializeGovernanceOutcome(evaluateWorkflowTransition(input)),
  };
}

/**
 * Gera de forma pura e determinística os vetores canônicos de governança
 * (`docs/contract-fixtures/governance.json`) consumidos pelo frontend e pelo backend FastAPI
 * (BE-07 e BE-10) para garantir paridade exata de alçada, SoD e janelas de congelamento.
 */
export function buildGovernanceFixture(): GovernanceFixture {
  const ceilingCases: GovernanceCeilingCase[] = [
    createCeilingCase(
      "super_admin_always_unlimited",
      "Fundador & CEO (super_admin) sempre tem teto ilimitado (null), ignorando overrides numéricos.",
      { platform_role: "super_admin", approval_ceiling_cents: 500_000 },
      { base_role: "operator", default_approval_ceiling_cents: 1_000_000 },
    ),
    createCeilingCase(
      "member_override_lower_than_role",
      "Override individual menor que o padrão do papel vence o teto do papel.",
      { platform_role: "manager", approval_ceiling_cents: 10_000_000 },
      { base_role: "manager", default_approval_ceiling_cents: 25_000_000 },
    ),
    createCeilingCase(
      "member_override_higher_than_role",
      "Override individual maior que o padrão do papel vence o teto do papel.",
      { platform_role: "operator", approval_ceiling_cents: 5_000_000 },
      { base_role: "operator", default_approval_ceiling_cents: 1_000_000 },
    ),
    createCeilingCase(
      "member_override_unlimited_null",
      "Override individual null (ilimitado) vence o teto numérico padrão do papel.",
      { platform_role: "manager", approval_ceiling_cents: null },
      { base_role: "manager", default_approval_ceiling_cents: 25_000_000 },
    ),
    createCeilingCase(
      "member_override_zero",
      "Override individual zero (0 centavos) vence o teto padrão do papel.",
      { platform_role: "operator", approval_ceiling_cents: 0 },
      { base_role: "operator", default_approval_ceiling_cents: 1_000_000 },
    ),
    createCeilingCase(
      "fallback_to_role_default_when_member_override_omitted",
      "Sem override individual no membro, herda o teto padrão do papel atribuído.",
      { platform_role: "manager" },
      { base_role: "manager", default_approval_ceiling_cents: 25_000_000 },
    ),
    createCeilingCase(
      "fallback_to_platform_default_when_role_absent",
      "Sem override individual e sem papel na lista, aplica o teto padrão do platform_role.",
      { platform_role: "operator" },
      null,
    ),
    createCeilingCase(
      "null_member_and_null_role_fail_closed_zero",
      "Sem membro nem papel resolvido, opera em fail-closed com teto 0.",
      null,
      null,
    ),
  ];

  const approvalCases: GovernanceApprovalCase[] = [
    createApprovalCase(
      "approve_below_ceiling_allowed",
      "Aprovação abaixo do teto financeiro com SoD ativa e atores distintos é permitida.",
      {
        decision: "approved",
        approvedTotalCents: 500_000,
        approverUserId: "mem_atlas_003",
        approverCeilingCents: 1_000_000,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "approve_equal_to_ceiling_allowed",
      "Borda obrigatória: total aprovado exatamente igual ao teto de alçada é permitido.",
      {
        decision: "approved",
        approvedTotalCents: 1_000_000,
        approverUserId: "mem_atlas_003",
        approverCeilingCents: 1_000_000,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "approve_one_cent_above_ceiling_blocked",
      "Aprovação 1 centavo acima do teto é bloqueada com rule=approval_ceiling e ceiling_cents.",
      {
        decision: "approved",
        approvedTotalCents: 1_000_001,
        approverUserId: "mem_atlas_003",
        approverCeilingCents: 1_000_000,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "approve_zero_ceiling_positive_amount_blocked",
      "Aprovador com teto zero não pode aprovar lote de valor positivo (1 centavo).",
      {
        decision: "approved",
        approvedTotalCents: 1,
        approverUserId: "mem_atlas_004",
        approverCeilingCents: 0,
        requestedByUserId: null,
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "approve_zero_ceiling_zero_amount_allowed",
      "Aprovador com teto zero pode aprovar lote de valor zero (0 centavos).",
      {
        decision: "approved",
        approvedTotalCents: 0,
        approverUserId: "mem_atlas_004",
        approverCeilingCents: 0,
        requestedByUserId: null,
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "approve_unlimited_ceiling_null_allowed",
      "Borda obrigatória: teto null (ilimitado) permite aprovar qualquer valor.",
      {
        decision: "approved",
        approvedTotalCents: 999_999_999,
        approverUserId: "mem_atlas_001",
        approverCeilingCents: null,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "reject_above_ceiling_allowed",
      "Borda obrigatória: rejeição nunca é bloqueada pelo teto de alçada financeira.",
      {
        decision: "rejected",
        approvedTotalCents: 50_000_000,
        approverUserId: "mem_atlas_003",
        approverCeilingCents: 1_000_000,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "reject_with_zero_ceiling_allowed",
      "Rejeição por aprovador com teto zero continua permitida.",
      {
        decision: "rejected",
        approvedTotalCents: 4_823_075,
        approverUserId: "mem_atlas_004",
        approverCeilingCents: 0,
        requestedByUserId: null,
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "sod_enforced_same_user_approve_blocked",
      "Com SoD ativa, o solicitante não pode aprovar a própria solicitação.",
      {
        decision: "approved",
        approvedTotalCents: 500_000,
        approverUserId: "mem_atlas_002",
        approverCeilingCents: null,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "sod_enforced_same_user_reject_blocked",
      "Com SoD ativa, o solicitante também não pode rejeitar a própria solicitação.",
      {
        decision: "rejected",
        approvedTotalCents: 500_000,
        approverUserId: "mem_atlas_002",
        approverCeilingCents: null,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "sod_disabled_same_user_approve_allowed",
      "Com SoD desativada, o solicitante pode aprovar dentro do próprio teto.",
      {
        decision: "approved",
        approvedTotalCents: 500_000,
        approverUserId: "mem_atlas_002",
        approverCeilingCents: 25_000_000,
        requestedByUserId: "mem_atlas_002",
        sodEnforced: false,
      },
    ),
    createApprovalCase(
      "sod_enforced_automatic_trigger_null_requester_allowed",
      "Com SoD ativa e gatilho automático (requestedByUserId=null), qualquer aprovador dentro do teto pode decidir.",
      {
        decision: "approved",
        approvedTotalCents: 1_000_000,
        approverUserId: "mem_atlas_003",
        approverCeilingCents: 1_000_000,
        requestedByUserId: null,
        sodEnforced: true,
      },
    ),
    createApprovalCase(
      "sod_precedes_ceiling_when_both_violated",
      "Quando SoD e teto de alçada são violados simultaneamente, SoD prevalece na avaliação.",
      {
        decision: "approved",
        approvedTotalCents: 50_000_000,
        approverUserId: "mem_atlas_003",
        approverCeilingCents: 1_000_000,
        requestedByUserId: "mem_atlas_003",
        sodEnforced: true,
      },
    ),
  ];

  const transitionCases: GovernanceTransitionCase[] = [
    createTransitionCase(
      "publish_allowed_different_actor_no_freeze",
      "Publicação em produção por usuário distinto sem janela ativa é permitida.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [],
        workflowDepartment: "financeiro_fiscal",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "shadow_allowed_different_actor_no_freeze",
      "Promoção para Modo sombra por usuário distinto sem janela ativa é permitida.",
      {
        targetStatus: "shadow",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [],
        workflowDepartment: "compras",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "draft_only_never_blocked_by_sod_or_freeze",
      "Retorno para Rascunho (draft_only) não é bloqueado por SoD nem por janela de congelamento.",
      {
        targetStatus: "draft_only",
        actorUserId: "mem_atlas_002",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "financeiro_fiscal",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "archived_never_blocked_by_sod_or_freeze",
      "Arquivamento (archived) não é bloqueado por SoD nem por janela de congelamento.",
      {
        targetStatus: "archived",
        actorUserId: "mem_atlas_002",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "financeiro_fiscal",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_blocked_by_sod_same_editor",
      "Com SoD ativa, o último editor não pode publicar o fluxo em produção.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_002",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [],
        workflowDepartment: "compras",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "shadow_blocked_by_sod_same_editor",
      "Com SoD ativa, o último editor também não pode promover o fluxo para Modo sombra.",
      {
        targetStatus: "shadow",
        actorUserId: "mem_atlas_002",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [],
        workflowDepartment: "compras",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_allowed_when_sod_disabled_same_editor",
      "Com SoD desativada, o último editor pode publicar normalmente.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_002",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: false,
        activeFreezeWindows: [],
        workflowDepartment: "compras",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_allowed_when_last_editor_null_sod_on",
      "Quando lastEditedByUserId é null (ex.: seed ou sistema), SoD não bloqueia a publicação.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: null,
        sodEnforced: true,
        activeFreezeWindows: [],
        workflowDepartment: "compras",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_blocked_by_all_production_freeze",
      "Janela ativa com escopo all_production bloqueia publicação em qualquer departamento.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "comercial",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "shadow_blocked_by_all_production_freeze",
      "Janela ativa com escopo all_production também bloqueia promoção para Modo sombra.",
      {
        targetStatus: "shadow",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "comercial",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_blocked_by_financial_only_freeze_on_financial_dept",
      "Janela financial_only bloqueia fluxos do departamento financeiro_fiscal.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_FINANCIAL_ONLY],
        workflowDepartment: "financeiro_fiscal",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_allowed_by_financial_only_freeze_outside_scope",
      "Borda obrigatória: janela financial_only não bloqueia departamento fora do escopo (compras).",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_FINANCIAL_ONLY],
        workflowDepartment: "compras",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_blocked_by_selected_departments_freeze_matching_dept",
      "Janela selected_departments bloqueia fluxo cujo departamento está na lista department_ids.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_SELECTED_DEPTS],
        workflowDepartment: "operacoes",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_allowed_by_selected_departments_freeze_outside_scope",
      "Borda obrigatória: janela selected_departments não bloqueia departamento fora de department_ids.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_SELECTED_DEPTS],
        workflowDepartment: "comercial",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_allowed_by_selected_departments_with_empty_list",
      "Janela selected_departments com department_ids vazio não bloqueia nenhum departamento.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_EMPTY_SELECTED_DEPTS],
        workflowDepartment: "operacoes",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_blocked_when_freeze_ends_now_inclusive",
      "Borda obrigatória: janela terminando exatamente agora (now === ends_at em UTC) ainda bloqueia (fronteira inclusiva).",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "compras",
        now: "2026-12-03T23:59:59.000Z",
      },
    ),
    createTransitionCase(
      "publish_allowed_one_ms_after_freeze_end",
      "1 milissegundo após ends_at (UTC) a janela expira e a publicação é liberada.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "compras",
        now: "2026-12-03T23:59:59.001Z",
      },
    ),
    createTransitionCase(
      "publish_blocked_when_freeze_starts_now_inclusive",
      "Janela iniciando exatamente agora (now === starts_at em UTC) já bloqueia (fronteira inclusiva).",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "compras",
        now: "2026-12-01T00:00:00.000Z",
      },
    ),
    createTransitionCase(
      "publish_allowed_when_freeze_inactive_or_expired",
      "Janelas com active=false ou já encerradas no passado são ignoradas na avaliação.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_001",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_INACTIVE, FW_EXPIRED],
        workflowDepartment: "financeiro_fiscal",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
    createTransitionCase(
      "sod_precedes_freeze_when_both_apply",
      "Quando SoD e janela de congelamento se aplicam simultaneamente, SoD prevalece na avaliação.",
      {
        targetStatus: "published",
        actorUserId: "mem_atlas_002",
        lastEditedByUserId: "mem_atlas_002",
        sodEnforced: true,
        activeFreezeWindows: [FW_ALL_PRODUCTION],
        workflowDepartment: "financeiro_fiscal",
        now: "2026-12-02T12:00:00.000Z",
      },
    ),
  ];

  return {
    schema_version: "1.0.0",
    financial_department_slugs: [...FINANCIAL_DEPARTMENT_SLUGS],
    ceiling_cases: ceilingCases,
    approval_cases: approvalCases,
    transition_cases: transitionCases,
  };
}

export function serializeGovernanceFixture(fixture: GovernanceFixture): string {
  return `${JSON.stringify(fixture, null, 2)}\n`;
}
