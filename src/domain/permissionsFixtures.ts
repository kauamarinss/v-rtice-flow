import {
  ALL_PERMISSION_KEYS,
  DEFAULT_RBAC_CEILING_CENTS,
  DEFAULT_ROLE_PERMISSIONS,
} from "@/lib/team";
import { PLATFORM_ROLE_ORDER } from "@/lib/tenant";
import type {
  AuthenticatedSession,
  CustomRoleEntity,
  FreezeWindowEntity,
  OrgSecuritySettings,
  OrganizationSummary,
  PermissionKey,
  PlatformRole,
  SessionState,
} from "@/types/verticeApi";
import { resolveEffectivePermissions, type EffectivePermissions } from "./permissions";

export interface SerializedEffectivePermissions {
  platformRole: PlatformRole | null;
  roleName: string | null;
  permissions: PermissionKey[];
  approvalCeilingCents: number | null;
  isSodEnforced: boolean;
  activeFreezeWindows: FreezeWindowEntity[];
}

export interface PermissionsResolveCaseInput {
  session: SessionState | null;
  roles: CustomRoleEntity[];
  securitySettings: OrgSecuritySettings | null;
  freezeWindows: FreezeWindowEntity[];
  nowMs: number;
}

export interface PermissionsResolveCase {
  id: string;
  description: string;
  input: PermissionsResolveCaseInput;
  expected: SerializedEffectivePermissions;
}

export interface PermissionsFixture {
  schema_version: "1.0.0";
  permission_keys: PermissionKey[];
  platform_roles: PlatformRole[];
  default_role_permissions: Record<PlatformRole, PermissionKey[]>;
  default_ceiling_cents: Record<PlatformRole, number | null>;
  resolve_cases: PermissionsResolveCase[];
}

const FIXTURE_ORG_ID = "org_atlas_varejo";
const FIXTURE_NOW_ACTIVE_MS = Date.parse("2026-11-30T12:00:00.000Z");

const FIXTURE_ORG: OrganizationSummary = {
  id: FIXTURE_ORG_ID,
  slug: "atlas-varejo",
  name: "Grupo Atlas Varejo",
  segment: "varejo",
  cnpj: "08.441.200/0001-76",
  status: "active",
  plan: "enterprise",
  monthly_run_limit: 25_000,
  monthly_ai_budget_cents: 1_500_000,
  created_at: "2025-03-14T12:00:00Z",
};

function makeAuthenticatedSession(
  platformRole: PlatformRole,
  roleId: string,
  userId: string,
  email: string,
): AuthenticatedSession {
  return {
    authenticated: true,
    expires_at: "2026-12-31T23:59:59.000Z",
    ceo_session_unlocked: platformRole === "super_admin",
    support_session: null,
    user: {
      id: userId,
      name: "Usuário Fixture",
      email,
      role_id: roleId,
      platform_role: platformRole,
      approval_ceiling_cents: DEFAULT_RBAC_CEILING_CENTS[platformRole],
      organization_ids: [FIXTURE_ORG_ID],
      active_organization_id: FIXTURE_ORG_ID,
      department_ids: ["financeiro_fiscal"],
    },
    active_organization: FIXTURE_ORG,
    available_organizations: [FIXTURE_ORG],
  };
}

const FIXTURE_ROLES: CustomRoleEntity[] = [
  {
    id: "role_atlas_org_admin",
    organization_id: FIXTURE_ORG_ID,
    name: "Admin da Empresa",
    base_role: "org_admin",
    is_system: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.org_admin],
    default_approval_ceiling_cents: null,
  },
  {
    id: "role_atlas_manager",
    organization_id: FIXTURE_ORG_ID,
    name: "Gestor",
    base_role: "manager",
    is_system: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.manager],
    default_approval_ceiling_cents: 25_000_000,
  },
  {
    id: "role_atlas_operator",
    organization_id: FIXTURE_ORG_ID,
    name: "Operador",
    base_role: "operator",
    is_system: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.operator],
    default_approval_ceiling_cents: 1_000_000,
  },
  {
    id: "role_atlas_readonly",
    organization_id: FIXTURE_ORG_ID,
    name: "Observador Somente Leitura",
    base_role: "operator",
    is_system: false,
    permissions: ["inbox.view", "workflows.view", "runs.view"],
    default_approval_ceiling_cents: 0,
  },
  {
    id: "role_atlas_auditor",
    organization_id: FIXTURE_ORG_ID,
    name: "Auditor Fiscal",
    base_role: "operator",
    is_system: false,
    permissions: ["inbox.view", "quarantine.resolve", "workflows.view", "runs.view"],
    default_approval_ceiling_cents: 0,
  },
  {
    id: "role_atlas_senior_buyer",
    organization_id: FIXTURE_ORG_ID,
    name: "Comprador Sênior",
    base_role: "manager",
    is_system: false,
    permissions: ["inbox.view", "approvals.decide", "workflows.view", "runs.view"],
    default_approval_ceiling_cents: 50_000_000,
  },
];

const SECURITY_SOD_ON: OrgSecuritySettings = {
  organization_id: FIXTURE_ORG_ID,
  sod_enforced: true,
  mfa_policy: "admins_only",
  sso_enabled: false,
  sso_provider: "none",
  sso_domain: "atlasvarejo.com.br",
  session_timeout_minutes: 480,
};

const SECURITY_SOD_OFF: OrgSecuritySettings = {
  ...SECURITY_SOD_ON,
  sod_enforced: false,
};

const FIXTURE_FREEZE_WINDOWS: FreezeWindowEntity[] = [
  {
    id: "fw_active_financial",
    organization_id: FIXTURE_ORG_ID,
    title: "Fechamento contábil mensal",
    reason: "Bloqueio de publicações durante apuração fiscal",
    scope: "financial_only",
    starts_at: "2026-11-29T00:00:00.000Z",
    ends_at: "2026-12-01T23:59:59.000Z",
    active: true,
  },
  {
    id: "fw_active_overlap_depts",
    organization_id: FIXTURE_ORG_ID,
    title: "Congelamento inventário geral",
    reason: "Balanço anual de estoque",
    scope: "selected_departments",
    department_ids: ["operacoes", "compras"],
    starts_at: "2026-12-01T00:00:00.000Z",
    ends_at: "2026-12-02T23:59:59.000Z",
    active: true,
  },
  {
    id: "fw_inactive_flag",
    organization_id: FIXTURE_ORG_ID,
    title: "Janela pausada manualmente",
    reason: "Desativada pelo administrador",
    scope: "all_production",
    starts_at: "2026-11-29T00:00:00.000Z",
    ends_at: "2026-12-01T23:59:59.000Z",
    active: false,
  },
  {
    id: "fw_expired",
    organization_id: FIXTURE_ORG_ID,
    title: "Black Friday encerrada",
    reason: "Janela passada",
    scope: "all_production",
    starts_at: "2026-11-20T00:00:00.000Z",
    ends_at: "2026-11-25T23:59:59.000Z",
    active: true,
  },
  {
    id: "fw_invalid_date",
    organization_id: FIXTURE_ORG_ID,
    title: "Janela com data malformada",
    reason: "Teste defensivo contra datas inválidas",
    scope: "all_production",
    starts_at: "not-a-date",
    ends_at: "2026-12-31T23:59:59.000Z",
    active: true,
  },
];

function compareCodePoint(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function serializeEffectivePermissions(
  result: EffectivePermissions,
): SerializedEffectivePermissions {
  return {
    platformRole: result.platformRole,
    roleName: result.roleName,
    permissions: [...result.permissions].sort(compareCodePoint),
    approvalCeilingCents: result.approvalCeilingCents,
    isSodEnforced: result.isSodEnforced,
    activeFreezeWindows: result.activeFreezeWindows,
  };
}

function createResolveCase(
  id: string,
  description: string,
  input: PermissionsResolveCaseInput,
): PermissionsResolveCase {
  const result = resolveEffectivePermissions(input);
  return {
    id,
    description,
    input,
    expected: serializeEffectivePermissions(result),
  };
}

/**
 * Gera de forma pura e determinística a fixture canônica de permissões (`permissions.json`)
 * consumida pelo backend FastAPI para garantir paridade exata de RBAC, alçadas, SoD e freeze windows.
 */
export function buildPermissionsFixture(): PermissionsFixture {
  const resolveCases: PermissionsResolveCase[] = [
    createResolveCase(
      "null_session_fail_closed",
      "Sessão nula opera em modo fail-closed (sem permissões, teto 0, SoD ativo e sem janelas de congelamento).",
      {
        session: null,
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_OFF,
        freezeWindows: FIXTURE_FREEZE_WINDOWS,
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "anonymous_session_fail_closed",
      "Sessão anônima ({ authenticated: false }) opera em modo fail-closed mesmo com SoD desligado na org.",
      {
        session: { authenticated: false },
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_OFF,
        freezeWindows: FIXTURE_FREEZE_WINDOWS,
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "super_admin_full_permissions_sod_on",
      "Fundador & CEO (super_admin) recebe todas as 15 permissões (incluindo runs.execute), alçada ilimitada (null) e respeita SoD e freeze windows da org.",
      {
        session: makeAuthenticatedSession(
          "super_admin",
          "role_platform_super_admin",
          "usr_ceo",
          "kaua.marins@vertice.ai",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: FIXTURE_FREEZE_WINDOWS,
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "super_admin_without_security_settings",
      "Fundador & CEO (super_admin) sem securitySettings assume isSodEnforced=true (fail-closed) e mantém acesso pleno.",
      {
        session: makeAuthenticatedSession(
          "super_admin",
          "role_platform_super_admin",
          "usr_ceo",
          "kaua.marins@vertice.ai",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: null,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "org_admin_system_role_matched",
      "Admin da Empresa (org_admin) com papel de sistema correspondente recebe todas as permissões e teto ilimitado.",
      {
        session: makeAuthenticatedSession(
          "org_admin",
          "role_atlas_org_admin",
          "usr_admin",
          "ricardo.almeida@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "manager_system_role_matched",
      "Gestor (manager) com papel de sistema correspondente recebe permissões padrão de gestor e teto de R$ 250.000,00.",
      {
        session: makeAuthenticatedSession(
          "manager",
          "role_atlas_manager",
          "usr_manager",
          "mariana.costa@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_OFF,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "manager_custom_role_higher_ceiling",
      "Gestor vinculado a papel customizado (Comprador Sênior) aplica exatamente as permissões e teto (R$ 500.000,00) do papel.",
      {
        session: makeAuthenticatedSession(
          "manager",
          "role_atlas_senior_buyer",
          "usr_buyer",
          "comprador@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "operator_system_role_matched",
      "Operador com papel de sistema correspondente recebe runs.execute por padrão e teto de R$ 10.000,00.",
      {
        session: makeAuthenticatedSession(
          "operator",
          "role_atlas_operator",
          "usr_operator",
          "lucas.ferreira@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "readonly_custom_role_without_runs_execute",
      "Papel customizado somente leitura (Observador Somente Leitura) nunca recebe runs.execute nem permissões de escrita/publicação.",
      {
        session: makeAuthenticatedSession(
          "operator",
          "role_atlas_readonly",
          "usr_readonly",
          "observador@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_OFF,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "operator_custom_role_zero_ceiling",
      "Operador vinculado ao papel customizado Auditor Fiscal resolve estritamente por role_id (teto 0, quarantine.resolve sem approvals.decide).",
      {
        session: makeAuthenticatedSession(
          "operator",
          "role_atlas_auditor",
          "usr_auditor",
          "auditor@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "manager_unknown_role_id_fallback_strict",
      "Quando role_id não existe na lista, faz fallback estrito para DEFAULT_ROLE_PERMISSIONS[manager] sem herdar outro papel por base_role nem escalar para org_admin.",
      {
        session: makeAuthenticatedSession(
          "manager",
          "role_inexistente_999",
          "usr_manager_missing",
          "gestor.fallback@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_OFF,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "operator_unknown_role_id_empty_roles_fallback",
      "Operador com lista de papéis vazia e securitySettings ausente aplica fallback estrito para DEFAULT_ROLE_PERMISSIONS[operator] (com runs.execute), teto R$ 10.000,00 e isSodEnforced=true (fail-closed).",
      {
        session: makeAuthenticatedSession(
          "operator",
          "role_deleted_123",
          "usr_operator_fallback",
          "operador.fallback@atlasvarejo.com.br",
        ),
        roles: [],
        securitySettings: null,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "org_admin_unknown_role_id_fallback",
      "Admin da Empresa com role_id ausente na lista usa fallback padrão de org_admin (todas as permissões, teto ilimitado).",
      {
        session: makeAuthenticatedSession(
          "org_admin",
          "role_removed_admin",
          "usr_admin_fallback",
          "admin.fallback@atlasvarejo.com.br",
        ),
        roles: [],
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: [],
        nowMs: FIXTURE_NOW_ACTIVE_MS,
      },
    ),
    createResolveCase(
      "freeze_window_inclusive_start_boundary",
      "Fronteira inicial inclusiva (nowMs === starts_at) ativa apenas a janela cujo intervalo já começou e possui active=true.",
      {
        session: makeAuthenticatedSession(
          "org_admin",
          "role_atlas_org_admin",
          "usr_admin",
          "ricardo.almeida@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: FIXTURE_FREEZE_WINDOWS,
        nowMs: Date.parse("2026-11-29T00:00:00.000Z"),
      },
    ),
    createResolveCase(
      "freeze_window_overlapping_inclusive_end_boundary",
      "Fronteira final inclusiva (nowMs === ends_at) retorna ambas as janelas ativas sobrepostas e ignora inativas, expiradas e malformadas.",
      {
        session: makeAuthenticatedSession(
          "org_admin",
          "role_atlas_org_admin",
          "usr_admin",
          "ricardo.almeida@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_ON,
        freezeWindows: FIXTURE_FREEZE_WINDOWS,
        nowMs: Date.parse("2026-12-01T23:59:59.000Z"),
      },
    ),
    createResolveCase(
      "freeze_window_outside_all_windows",
      "Instante posterior a todas as janelas retorna activeFreezeWindows vazio.",
      {
        session: makeAuthenticatedSession(
          "org_admin",
          "role_atlas_org_admin",
          "usr_admin",
          "ricardo.almeida@atlasvarejo.com.br",
        ),
        roles: FIXTURE_ROLES,
        securitySettings: SECURITY_SOD_OFF,
        freezeWindows: FIXTURE_FREEZE_WINDOWS,
        nowMs: Date.parse("2026-12-10T12:00:00.000Z"),
      },
    ),
  ];

  const defaultRolePermissions: Record<PlatformRole, PermissionKey[]> = {
    super_admin: [...DEFAULT_ROLE_PERMISSIONS.super_admin],
    org_admin: [...DEFAULT_ROLE_PERMISSIONS.org_admin],
    manager: [...DEFAULT_ROLE_PERMISSIONS.manager],
    operator: [...DEFAULT_ROLE_PERMISSIONS.operator],
  };

  const defaultCeilingCents: Record<PlatformRole, number | null> = {
    super_admin: DEFAULT_RBAC_CEILING_CENTS.super_admin,
    org_admin: DEFAULT_RBAC_CEILING_CENTS.org_admin,
    manager: DEFAULT_RBAC_CEILING_CENTS.manager,
    operator: DEFAULT_RBAC_CEILING_CENTS.operator,
  };

  return {
    schema_version: "1.0.0",
    permission_keys: [...ALL_PERMISSION_KEYS],
    platform_roles: [...PLATFORM_ROLE_ORDER],
    default_role_permissions: defaultRolePermissions,
    default_ceiling_cents: defaultCeilingCents,
    resolve_cases: resolveCases,
  };
}

export function serializePermissionsFixture(fixture: PermissionsFixture): string {
  return `${JSON.stringify(fixture, null, 2)}\n`;
}
