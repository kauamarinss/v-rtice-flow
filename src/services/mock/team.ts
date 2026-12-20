import {
  VerticeApiError,
  type BlockingDependency,
  type CustomRoleEntity,
  type DeletionResult,
  type DepartmentEntity,
  type FreezeWindowEntity,
  type InviteMemberRequest,
  type MemberActivityEvent,
  type MemberActivitySummary,
  type OrgSecuritySettings,
  type OrganizationMember,
  type PageRequest,
  type PaginatedResponse,
  type PermissionKey,
  type SaveOrgSecuritySettingsRequest,
  type TeamEntity,
  type UpdateMemberRequest,
  type UpsertDepartmentRequest,
  type UpsertFreezeWindowRequest,
  type UpsertRoleRequest,
  type UpsertTeamRequest,
} from "@/types/verticeApi";
import { evaluateSecuritySettingsModuleAccess } from "@/domain/modules";
import { paginateItems } from "./pagination";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_RBAC_CEILING_CENTS,
  DEFAULT_ROLE_PERMISSIONS,
  slugifyDepartment,
} from "@/lib/team";
import { decimalToCents } from "@/lib/format";
import { recordAuditEvent } from "./audit";
import { getOrganizationUsageOp } from "./notificationsAndBilling";
import { clone, getActiveOrgId, scopeStoreForOrg, type MockStore } from "./store";
import {
  DEFAULT_ORG_ID,
  PRISMA_ORG_ID,
  VANGUARDA_ORG_ID,
  buildDefaultEntitlementsForOrg,
} from "./tenants";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSION_KEYS);

function nextId(prefix: string, existingIds: readonly string[]): string {
  let max = existingIds.length;
  const re = new RegExp(`^${prefix}_(\\d+)$`);
  for (const id of existingIds) {
    const m = re.exec(id);
    if (m?.[1]) max = Math.max(max, Number.parseInt(m[1], 10));
  }
  return `${prefix}_${String(max + 1).padStart(3, "0")}`;
}

function assertValidCeilingCents(value: number | null, fieldLabel: string): void {
  if (value === null) return;
  if (!Number.isInteger(value) || value < 0) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      `${fieldLabel} deve ser um inteiro em centavos >= 0 ou null (ilimitado).`,
    );
  }
}

function sanitizePermissions(raw: readonly PermissionKey[]): PermissionKey[] {
  const unique = new Set<PermissionKey>();
  for (const perm of raw) {
    if (VALID_PERMISSION_SET.has(perm)) {
      unique.add(perm);
    }
  }
  return [...unique];
}

export function buildSystemRolesForOrg(orgId: string, prefix: string): CustomRoleEntity[] {
  return [
    {
      id: `role_${prefix}_org_admin`,
      organization_id: orgId,
      name: "Admin da Empresa",
      base_role: "org_admin",
      is_system: true,
      permissions: [...DEFAULT_ROLE_PERMISSIONS.org_admin],
      default_approval_ceiling_cents: DEFAULT_RBAC_CEILING_CENTS.org_admin,
    },
    {
      id: `role_${prefix}_manager`,
      organization_id: orgId,
      name: "Gestor",
      base_role: "manager",
      is_system: true,
      permissions: [...DEFAULT_ROLE_PERMISSIONS.manager],
      default_approval_ceiling_cents: DEFAULT_RBAC_CEILING_CENTS.manager,
    },
    {
      id: `role_${prefix}_operator`,
      organization_id: orgId,
      name: "Operador",
      base_role: "operator",
      is_system: true,
      permissions: [...DEFAULT_ROLE_PERMISSIONS.operator],
      default_approval_ceiling_cents: DEFAULT_RBAC_CEILING_CENTS.operator,
    },
  ];
}

export function buildSeedTeamData(): {
  departments: DepartmentEntity[];
  teams: TeamEntity[];
  roles: CustomRoleEntity[];
  members: OrganizationMember[];
  freeze_windows: FreezeWindowEntity[];
  org_security_settings: Record<string, OrgSecuritySettings>;
} {
  const departments: DepartmentEntity[] = [
    // Grupo Atlas Varejo — preserva exatamente os 4 slugs padrão da Fase 1
    {
      id: "dept_atlas_fin",
      organization_id: DEFAULT_ORG_ID,
      slug: "financeiro_fiscal",
      name: "Financeiro/Fiscal",
      color_hint: "terracotta",
      manager_member_id: "mem_atlas_001",
    },
    {
      id: "dept_atlas_comp",
      organization_id: DEFAULT_ORG_ID,
      slug: "compras",
      name: "Compras",
      color_hint: "amber",
      manager_member_id: "mem_atlas_002",
    },
    {
      id: "dept_atlas_ops",
      organization_id: DEFAULT_ORG_ID,
      slug: "operacoes",
      name: "Operações",
      color_hint: "green",
      manager_member_id: "mem_atlas_002",
    },
    {
      id: "dept_atlas_com",
      organization_id: DEFAULT_ORG_ID,
      slug: "comercial",
      name: "Comercial",
      color_hint: "neutral",
      manager_member_id: "mem_atlas_001",
    },
    // Contabilidade Prisma Ltda.
    {
      id: "dept_prisma_fin",
      organization_id: PRISMA_ORG_ID,
      slug: "financeiro_fiscal",
      name: "Fiscal & Tributário",
      color_hint: "terracotta",
      manager_member_id: "mem_prisma_001",
    },
    {
      id: "dept_prisma_ops",
      organization_id: PRISMA_ORG_ID,
      slug: "operacoes",
      name: "BPO Contábil",
      color_hint: "green",
      manager_member_id: "mem_prisma_002",
    },
    // Vanguarda Comercial B2B
    {
      id: "dept_vanguarda_com",
      organization_id: VANGUARDA_ORG_ID,
      slug: "comercial",
      name: "Comercial & Propostas",
      color_hint: "terracotta",
      manager_member_id: "mem_vanguarda_001",
    },
    {
      id: "dept_vanguarda_fin",
      organization_id: VANGUARDA_ORG_ID,
      slug: "financeiro_fiscal",
      name: "Crédito & Faturamento",
      color_hint: "amber",
      manager_member_id: "mem_vanguarda_001",
    },
  ];

  const teams: TeamEntity[] = [
    {
      id: "team_atlas_001",
      organization_id: DEFAULT_ORG_ID,
      department_id: "dept_atlas_fin",
      name: "Contas a Pagar & 3-Way Match",
      member_ids: ["mem_atlas_001", "mem_atlas_003", "mem_atlas_004"],
    },
    {
      id: "team_atlas_002",
      organization_id: DEFAULT_ORG_ID,
      department_id: "dept_atlas_comp",
      name: "Planejamento Curva A",
      member_ids: ["mem_atlas_002", "mem_atlas_005"],
    },
    {
      id: "team_atlas_003",
      organization_id: DEFAULT_ORG_ID,
      department_id: "dept_atlas_ops",
      name: "Auditoria de Fretes & Doca",
      member_ids: ["mem_atlas_002", "mem_atlas_003"],
    },
    {
      id: "team_prisma_001",
      organization_id: PRISMA_ORG_ID,
      department_id: "dept_prisma_fin",
      name: "Apuração & Conciliação",
      member_ids: ["mem_prisma_001", "mem_prisma_002"],
    },
    {
      id: "team_vanguarda_001",
      organization_id: VANGUARDA_ORG_ID,
      department_id: "dept_vanguarda_com",
      name: "Mesa de Crédito B2B",
      member_ids: ["mem_vanguarda_001", "mem_vanguarda_002"],
    },
  ];

  const roles: CustomRoleEntity[] = [
    ...buildSystemRolesForOrg(DEFAULT_ORG_ID, "atlas"),
    {
      id: "role_atlas_auditor",
      organization_id: DEFAULT_ORG_ID,
      name: "Auditor Fiscal",
      base_role: "operator",
      is_system: false,
      permissions: ["inbox.view", "quarantine.resolve", "workflows.view", "runs.view"],
      default_approval_ceiling_cents: 0,
    },
    ...buildSystemRolesForOrg(PRISMA_ORG_ID, "prisma"),
    ...buildSystemRolesForOrg(VANGUARDA_ORG_ID, "vanguarda"),
  ];

  const members: OrganizationMember[] = [
    // Grupo Atlas Varejo
    {
      id: "mem_atlas_001",
      organization_id: DEFAULT_ORG_ID,
      name: "Ricardo Almeida",
      email: "ricardo.almeida@atlasvarejo.com.br",
      role_id: "role_atlas_org_admin",
      role_name: "Admin da Empresa",
      platform_role: "org_admin",
      department_ids: ["dept_atlas_fin", "dept_atlas_comp", "dept_atlas_ops", "dept_atlas_com"],
      team_ids: ["team_atlas_001"],
      approval_ceiling_cents: null,
      delegate_member_id: "mem_atlas_002",
      status: "active",
      mfa_enabled: true,
      last_active_at: "2026-11-29T14:52:00Z",
    },
    {
      id: "mem_atlas_002",
      organization_id: DEFAULT_ORG_ID,
      name: "Mariana Costa",
      email: "mariana.costa@atlasvarejo.com.br",
      role_id: "role_atlas_manager",
      role_name: "Gestor",
      platform_role: "manager",
      department_ids: ["dept_atlas_comp", "dept_atlas_ops"],
      team_ids: ["team_atlas_002", "team_atlas_003"],
      approval_ceiling_cents: 25_000_000,
      delegate_member_id: "mem_atlas_001",
      status: "active",
      mfa_enabled: false,
      last_active_at: "2026-11-29T14:15:00Z",
    },
    {
      id: "mem_atlas_003",
      organization_id: DEFAULT_ORG_ID,
      name: "Lucas Ferreira",
      email: "lucas.ferreira@atlasvarejo.com.br",
      role_id: "role_atlas_operator",
      role_name: "Operador",
      platform_role: "operator",
      department_ids: ["dept_atlas_fin", "dept_atlas_ops"],
      team_ids: ["team_atlas_001", "team_atlas_003"],
      approval_ceiling_cents: 1_000_000,
      delegate_member_id: "mem_atlas_002",
      status: "active",
      mfa_enabled: false,
      last_active_at: "2026-11-29T13:40:00Z",
    },
    {
      id: "mem_atlas_004",
      organization_id: DEFAULT_ORG_ID,
      name: "Renata Barros",
      email: "renata.barros@atlasvarejo.com.br",
      role_id: "role_atlas_auditor",
      role_name: "Auditor Fiscal",
      platform_role: "operator",
      department_ids: ["dept_atlas_fin"],
      team_ids: ["team_atlas_001"],
      approval_ceiling_cents: 0,
      delegate_member_id: null,
      status: "active",
      mfa_enabled: false,
      last_active_at: "2026-11-28T19:10:00Z",
    },
    {
      id: "mem_atlas_005",
      organization_id: DEFAULT_ORG_ID,
      name: "Camila Nogueira",
      email: "camila.nogueira@atlasvarejo.com.br",
      role_id: "role_atlas_manager",
      role_name: "Gestor",
      platform_role: "manager",
      department_ids: ["dept_atlas_comp"],
      team_ids: ["team_atlas_002"],
      approval_ceiling_cents: 10_000_000,
      delegate_member_id: "mem_atlas_002",
      status: "invited",
      mfa_enabled: false,
      last_active_at: null,
      invite_token: "atlas-camila-2026",
    },
    // Contabilidade Prisma Ltda.
    {
      id: "mem_prisma_001",
      organization_id: PRISMA_ORG_ID,
      name: "Patrícia Lima",
      email: "patricia.lima@prismacontabil.com.br",
      role_id: "role_prisma_org_admin",
      role_name: "Admin da Empresa",
      platform_role: "org_admin",
      department_ids: ["dept_prisma_fin", "dept_prisma_ops"],
      team_ids: ["team_prisma_001"],
      approval_ceiling_cents: null,
      delegate_member_id: "mem_prisma_002",
      status: "active",
      mfa_enabled: false,
      last_active_at: "2026-11-29T13:20:00Z",
    },
    {
      id: "mem_prisma_002",
      organization_id: PRISMA_ORG_ID,
      name: "Diego Martins",
      email: "diego.martins@prismacontabil.com.br",
      role_id: "role_prisma_manager",
      role_name: "Gestor",
      platform_role: "manager",
      department_ids: ["dept_prisma_ops"],
      team_ids: ["team_prisma_001"],
      approval_ceiling_cents: 15_000_000,
      delegate_member_id: "mem_prisma_001",
      status: "active",
      mfa_enabled: false,
      last_active_at: "2026-11-29T11:45:00Z",
    },
    // Vanguarda Comercial B2B
    {
      id: "mem_vanguarda_001",
      organization_id: VANGUARDA_ORG_ID,
      name: "Bruno Souza",
      email: "bruno.souza@vanguardab2b.com.br",
      role_id: "role_vanguarda_org_admin",
      role_name: "Admin da Empresa",
      platform_role: "org_admin",
      department_ids: ["dept_vanguarda_com", "dept_vanguarda_fin"],
      team_ids: ["team_vanguarda_001"],
      approval_ceiling_cents: null,
      delegate_member_id: null,
      status: "active",
      mfa_enabled: false,
      last_active_at: "2026-11-29T12:15:00Z",
    },
    {
      id: "mem_vanguarda_002",
      organization_id: VANGUARDA_ORG_ID,
      name: "Fernanda Rocha",
      email: "fernanda.rocha@vanguardab2b.com.br",
      role_id: "role_vanguarda_operator",
      role_name: "Operador",
      platform_role: "operator",
      department_ids: ["dept_vanguarda_com"],
      team_ids: ["team_vanguarda_001"],
      approval_ceiling_cents: 1_000_000,
      delegate_member_id: "mem_vanguarda_001",
      status: "active",
      mfa_enabled: false,
      last_active_at: "2026-11-29T10:05:00Z",
    },
  ];

  const freeze_windows: FreezeWindowEntity[] = [
    {
      id: "frz_001",
      organization_id: DEFAULT_ORG_ID,
      title: "Fechamento Contábil Mensal",
      reason:
        "Congela publicações e alterações em fluxos financeiros durante apuração de balancete.",
      starts_at: "2026-12-28T00:00:00Z",
      ends_at: "2026-12-31T23:59:00Z",
      scope: "financial_only",
      active: true,
    },
    {
      id: "frz_002",
      organization_id: DEFAULT_ORG_ID,
      title: "Inventário Geral de Lojas",
      reason: "Bloqueia publicações em produção durante contagem física nos CDs e lojas.",
      starts_at: "2027-01-15T00:00:00Z",
      ends_at: "2027-01-17T23:59:00Z",
      scope: "all_production",
      active: true,
    },
    {
      id: "frz_003",
      organization_id: PRISMA_ORG_ID,
      title: "Entrega SPED Fiscal & EFD",
      reason: "Estabilidade obrigatória nos fluxos fiscais no fechamento da obrigação acessória.",
      starts_at: "2026-12-18T00:00:00Z",
      ends_at: "2026-12-20T23:59:00Z",
      scope: "financial_only",
      active: true,
    },
  ];

  const org_security_settings: Record<string, OrgSecuritySettings> = {
    [DEFAULT_ORG_ID]: {
      organization_id: DEFAULT_ORG_ID,
      sod_enforced: false,
      mfa_policy: "admins_only",
      sso_enabled: false,
      sso_provider: "microsoft_entra",
      sso_domain: "atlasvarejo.com.br",
      session_timeout_minutes: 480,
    },
    [PRISMA_ORG_ID]: {
      organization_id: PRISMA_ORG_ID,
      sod_enforced: true,
      mfa_policy: "required_all",
      sso_enabled: true,
      sso_provider: "google_workspace_saml",
      sso_domain: "prismacontabil.com.br",
      session_timeout_minutes: 240,
    },
    [VANGUARDA_ORG_ID]: {
      organization_id: VANGUARDA_ORG_ID,
      sod_enforced: false,
      mfa_policy: "optional",
      sso_enabled: false,
      sso_provider: "none",
      sso_domain: "vanguardab2b.com.br",
      session_timeout_minutes: 480,
    },
  };

  return {
    departments,
    teams,
    roles,
    members,
    freeze_windows,
    org_security_settings,
  };
}

/* ── Departamentos Dinâmicos ──────────────────────────────────────────────── */

export function listDepartmentsOp(store: MockStore): DepartmentEntity[] {
  const orgId = getActiveOrgId(store);
  return clone(store.departments.filter((d) => d.organization_id === orgId));
}

export function upsertDepartmentOp(
  store: MockStore,
  req: UpsertDepartmentRequest,
): DepartmentEntity {
  const orgId = getActiveOrgId(store);
  const name = req.name.trim();
  if (name.length < 2) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um nome de departamento com pelo menos 2 caracteres.",
    );
  }

  const orgDepts = store.departments.filter((d) => d.organization_id === orgId);

  if (req.id) {
    const existing = orgDepts.find((d) => d.id === req.id);
    if (!existing) {
      throw new VerticeApiError("NOT_FOUND", 404, `Departamento ${req.id} não encontrado.`);
    }
    const nextSlug = req.slug?.trim() ? slugifyDepartment(req.slug) : existing.slug;
    const duplicate = orgDepts.find(
      (d) =>
        d.id !== existing.id &&
        (d.slug === nextSlug || d.name.toLowerCase() === name.toLowerCase()),
    );
    if (duplicate) {
      const message = `Já existe um departamento com o nome ou identificador "${duplicate.name}".`;
      throw new VerticeApiError("DUPLICATE_RESOURCE", 409, message, [
        { field: "name", message, code: "DUPLICATE_RESOURCE" },
      ]);
    }
    existing.name = name;
    existing.slug = nextSlug;
    existing.color_hint = req.color_hint;
    existing.manager_member_id = req.manager_member_id ?? null;
    return clone(existing);
  }

  const rawSlug = req.slug?.trim() ? slugifyDepartment(req.slug) : slugifyDepartment(name);
  if (orgDepts.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
    const message = `O departamento "${name}" já está cadastrado nesta organização.`;
    throw new VerticeApiError("DUPLICATE_RESOURCE", 409, message, [
      { field: "name", message, code: "DUPLICATE_RESOURCE" },
    ]);
  }

  let slug = rawSlug;
  let suffix = 2;
  while (orgDepts.some((d) => d.slug === slug)) {
    slug = `${rawSlug}_${suffix}`;
    suffix += 1;
  }

  const created: DepartmentEntity = {
    id: nextId(
      "dept",
      store.departments.map((d) => d.id),
    ),
    organization_id: orgId,
    slug,
    name,
    color_hint: req.color_hint,
    manager_member_id: req.manager_member_id ?? null,
  };
  store.departments.push(created);
  return clone(created);
}

export function deleteDepartmentOp(store: MockStore, id: string): void {
  const orgId = getActiveOrgId(store);
  const idx = store.departments.findIndex((d) => d.id === id && d.organization_id === orgId);
  if (idx === -1) {
    throw new VerticeApiError("NOT_FOUND", 404, `Departamento ${id} não encontrado.`);
  }
  const target = store.departments[idx]!;
  const referencingWorkflows = store.workflows.filter(
    (wf) => wf.organization_id === orgId && wf.deleted_at == null && wf.department === target.slug,
  );
  if (referencingWorkflows.length > 0) {
    throw new VerticeApiError(
      "DEPENDENCY_CONFLICT",
      409,
      `O departamento "${target.name}" possui automações vinculadas e não pode ser removido.`,
      [],
      undefined,
      {
        blocking_dependencies: referencingWorkflows.map((wf) => ({
          id: wf.id,
          label: `${wf.code} · ${wf.name}`,
          type: "workflow",
        })),
      },
    );
  }
  store.departments.splice(idx, 1);
  store.teams = store.teams.filter((t) => !(t.organization_id === orgId && t.department_id === id));
  for (const m of store.members) {
    if (m.organization_id === orgId) {
      m.department_ids = m.department_ids.filter((depId) => depId !== id);
    }
  }
}

/* ── Equipes por Departamento ─────────────────────────────────────────────── */

export function listTeamsOp(store: MockStore): TeamEntity[] {
  const orgId = getActiveOrgId(store);
  return clone(store.teams.filter((t) => t.organization_id === orgId));
}

export function upsertTeamOp(store: MockStore, req: UpsertTeamRequest): TeamEntity {
  const orgId = getActiveOrgId(store);
  const name = req.name.trim();
  if (name.length < 2) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um nome de equipe com pelo menos 2 caracteres.",
    );
  }
  const dept = store.departments.find(
    (d) => d.id === req.department_id && d.organization_id === orgId,
  );
  if (!dept) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      "Departamento selecionado para a equipe não encontrado.",
    );
  }
  const validMemberIds = new Set(
    store.members.filter((m) => m.organization_id === orgId).map((m) => m.id),
  );
  const memberIds = [...new Set(req.member_ids.filter((id) => validMemberIds.has(id)))];

  if (req.id) {
    const existing = store.teams.find((t) => t.id === req.id && t.organization_id === orgId);
    if (!existing) {
      throw new VerticeApiError("NOT_FOUND", 404, `Equipe ${req.id} não encontrada.`);
    }
    existing.name = name;
    existing.department_id = req.department_id;
    existing.member_ids = memberIds;
    syncMemberTeamMembership(store, orgId, existing.id, memberIds);
    return clone(existing);
  }

  const created: TeamEntity = {
    id: nextId(
      "team",
      store.teams.map((t) => t.id),
    ),
    organization_id: orgId,
    department_id: req.department_id,
    name,
    member_ids: memberIds,
  };
  store.teams.push(created);
  syncMemberTeamMembership(store, orgId, created.id, memberIds);
  return clone(created);
}

function syncMemberTeamMembership(
  store: MockStore,
  orgId: string,
  teamId: string,
  memberIds: string[],
): void {
  const set = new Set(memberIds);
  for (const member of store.members) {
    if (member.organization_id !== orgId) continue;
    const has = member.team_ids.includes(teamId);
    if (set.has(member.id) && !has) {
      member.team_ids.push(teamId);
    } else if (!set.has(member.id) && has) {
      member.team_ids = member.team_ids.filter((id) => id !== teamId);
    }
  }
}

/* ── Funções RBAC & Matriz de Permissões ──────────────────────────────────── */

export function listRolesOp(store: MockStore): CustomRoleEntity[] {
  const orgId = getActiveOrgId(store);
  return clone(store.roles.filter((r) => r.organization_id === orgId));
}

export function upsertRoleOp(store: MockStore, req: UpsertRoleRequest): CustomRoleEntity {
  const orgId = getActiveOrgId(store);
  const name = req.name.trim();
  if (name.length < 2) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um nome de função com pelo menos 2 caracteres.",
    );
  }
  assertValidCeilingCents(req.default_approval_ceiling_cents, "Teto padrão de alçada");
  const permissions = sanitizePermissions(req.permissions);
  if (permissions.length === 0) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Selecione ao menos uma permissão para a função.",
    );
  }

  const orgRoles = store.roles.filter((r) => r.organization_id === orgId);

  if (req.id) {
    const existing = orgRoles.find((r) => r.id === req.id);
    if (!existing) {
      throw new VerticeApiError("NOT_FOUND", 404, `Função ${req.id} não encontrada.`);
    }
    if (!existing.is_system) {
      existing.name = name;
      existing.base_role = req.base_role;
    }
    // Admin da Empresa sempre retém team.manage e settings.manage para evitar lockout acidental
    existing.permissions =
      existing.is_system && existing.base_role === "org_admin"
        ? [...new Set<PermissionKey>([...permissions, "team.manage", "settings.manage"])]
        : permissions;
    existing.default_approval_ceiling_cents = req.default_approval_ceiling_cents;

    // Atualiza o nome de exibição nos colaboradores vinculados
    for (const member of store.members) {
      if (member.organization_id === orgId && member.role_id === existing.id) {
        member.role_name = existing.name;
        member.platform_role = existing.base_role;
      }
    }
    return clone(existing);
  }

  if (orgRoles.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      `Já existe uma função chamada "${name}" nesta organização.`,
    );
  }

  const created: CustomRoleEntity = {
    id: nextId(
      "role_custom",
      store.roles.map((r) => r.id),
    ),
    organization_id: orgId,
    name,
    base_role: req.base_role,
    is_system: false,
    permissions,
    default_approval_ceiling_cents: req.default_approval_ceiling_cents,
  };
  store.roles.push(created);
  return clone(created);
}

/* ── Colaboradores & Convites ─────────────────────────────────────────────── */

function normalizeMemberSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function listMembersOp(
  store: MockStore,
  page?: PageRequest,
): PaginatedResponse<OrganizationMember> {
  const orgId = getActiveOrgId(store);
  const all = clone(store.members.filter((m) => m.organization_id === orgId));
  return paginateItems(all, page, {
    searchMatcher: (m, q) => {
      const normalizedQ = normalizeMemberSearch(q);
      return (
        normalizeMemberSearch(m.name).includes(normalizedQ) ||
        normalizeMemberSearch(m.email).includes(normalizedQ) ||
        normalizeMemberSearch(m.role_name).includes(normalizedQ)
      );
    },
  });
}

export function inviteMemberOp(store: MockStore, req: InviteMemberRequest): OrganizationMember {
  const orgId = getActiveOrgId(store);
  const name = req.name.trim();
  const email = req.email.trim().toLowerCase();

  if (name.length < 3) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe o nome completo do colaborador (mínimo 3 caracteres).",
    );
  }
  if (!EMAIL_RE.test(email)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um endereço de e-mail corporativo válido.",
    );
  }
  assertValidCeilingCents(req.approval_ceiling_cents, "Alçada de aprovação");

  const duplicate = store.members.find(
    (m) => m.organization_id === orgId && m.email.toLowerCase() === email,
  );
  if (duplicate) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      `Já existe um colaborador ou convite cadastrado para ${email}.`,
    );
  }

  const role = store.roles.find((r) => r.id === req.role_id && r.organization_id === orgId);
  if (!role) {
    throw new VerticeApiError("NOT_FOUND", 404, "Função RBAC selecionada não encontrada.");
  }

  const id = nextId(
    "mem",
    store.members.map((m) => m.id),
  );
  const orgSlug = store.organizations.find((o) => o.id === orgId)?.slug ?? "org";
  const tokenSlug = slugifyDepartment(name).replace(/_/g, "-").slice(0, 18);
  const inviteToken = `${orgSlug.split("-")[0] ?? "vt"}-${tokenSlug}-${id.slice(-3)}`;

  const created: OrganizationMember = {
    id,
    organization_id: orgId,
    name,
    email,
    role_id: role.id,
    role_name: role.name,
    platform_role: role.base_role,
    department_ids: [...new Set(req.department_ids)],
    team_ids: [...new Set(req.team_ids ?? [])],
    approval_ceiling_cents: req.approval_ceiling_cents,
    delegate_member_id: req.delegate_member_id ?? null,
    status: "invited",
    mfa_enabled: false,
    last_active_at: null,
    invite_token: inviteToken,
  };

  store.members.unshift(created);
  return clone(created);
}

export function updateMemberOp(
  store: MockStore,
  id: string,
  req: UpdateMemberRequest,
): OrganizationMember {
  const orgId = getActiveOrgId(store);
  const member = store.members.find((m) => m.id === id && m.organization_id === orgId);
  if (!member) {
    throw new VerticeApiError("NOT_FOUND", 404, `Colaborador ${id} não encontrado.`);
  }

  if (req.name !== undefined) {
    const trimmed = req.name.trim();
    if (trimmed.length < 3) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        "O nome do colaborador deve ter ao menos 3 caracteres.",
      );
    }
    member.name = trimmed;
  }

  if (req.role_id !== undefined) {
    const role = store.roles.find((r) => r.id === req.role_id && r.organization_id === orgId);
    if (!role) {
      throw new VerticeApiError("NOT_FOUND", 404, "Função RBAC selecionada não encontrada.");
    }
    member.role_id = role.id;
    member.role_name = role.name;
    member.platform_role = role.base_role;
  }

  if (req.department_ids !== undefined) {
    member.department_ids = [...new Set(req.department_ids)];
  }
  if (req.team_ids !== undefined) {
    member.team_ids = [...new Set(req.team_ids)];
  }
  if (req.approval_ceiling_cents !== undefined) {
    assertValidCeilingCents(req.approval_ceiling_cents, "Alçada de aprovação");
    member.approval_ceiling_cents = req.approval_ceiling_cents;
  }
  if (req.delegate_member_id !== undefined) {
    if (req.delegate_member_id === member.id) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        "O colaborador não pode ser definido como substituto de si mesmo.",
      );
    }
    member.delegate_member_id = req.delegate_member_id;
  }
  if (req.mfa_enabled !== undefined) {
    member.mfa_enabled = req.mfa_enabled;
  }

  const isCurrentSessionUser =
    store.session.user.id === member.id ||
    store.session.user.email.toLowerCase() === member.email.toLowerCase();
  if (isCurrentSessionUser && store.session.user.platform_role !== "super_admin") {
    if (req.role_id !== undefined) {
      store.session.user.role_id = member.role_id;
      store.session.user.platform_role = member.platform_role;
    }
    if (req.approval_ceiling_cents !== undefined) {
      store.session.user.approval_ceiling_cents = member.approval_ceiling_cents;
    }
  }

  return clone(member);
}

export function toggleMemberStatusOp(store: MockStore, id: string): OrganizationMember {
  const orgId = getActiveOrgId(store);
  const member = store.members.find((m) => m.id === id && m.organization_id === orgId);
  if (!member) {
    throw new VerticeApiError("NOT_FOUND", 404, `Colaborador ${id} não encontrado.`);
  }
  if (member.status === "disabled") {
    member.status = member.last_active_at ? "active" : "invited";
  } else {
    member.status = "disabled";
  }
  return clone(member);
}

export function removeTeamMemberOp(store: MockStore, memberId: string): DeletionResult {
  const orgId = getActiveOrgId(store);
  const idx = store.members.findIndex((m) => m.id === memberId && m.organization_id === orgId);
  if (idx === -1) {
    throw new VerticeApiError("NOT_FOUND", 404, `Colaborador ${memberId} não encontrado.`);
  }

  const member = store.members[idx]!;
  const blockingDependencies: BlockingDependency[] = [];

  const sessionEmail = store.session.user.email.trim().toLowerCase();
  const isSelf =
    member.id === store.session.user.id || member.email.trim().toLowerCase() === sessionEmail;
  if (isSelf) {
    blockingDependencies.push({
      id: member.id,
      label: `${member.name} (Usuário da sessão ativa)`,
      type: "self_member",
    });
  }

  const isActiveAdmin =
    member.status === "active" &&
    (member.platform_role === "org_admin" || member.platform_role === "super_admin");
  if (isActiveAdmin) {
    const otherActiveAdmins = store.members.filter(
      (m) =>
        m.organization_id === orgId &&
        m.id !== member.id &&
        m.status === "active" &&
        (m.platform_role === "org_admin" || m.platform_role === "super_admin"),
    );
    if (otherActiveAdmins.length === 0) {
      blockingDependencies.push({
        id: member.id,
        label: `${member.name} (Último administrador ativo da organização)`,
        type: "last_active_admin",
      });
    }
  }

  if (blockingDependencies.length > 0) {
    const message = isSelf
      ? "Você não pode remover sua própria conta da organização."
      : "Não é possível remover o último administrador ativo da organização.";
    throw new VerticeApiError("DEPENDENCY_CONFLICT", 409, message, [], undefined, {
      blocking_dependencies: blockingDependencies,
    });
  }

  store.members.splice(idx, 1);

  // Limpa referências de equipes, chefias de departamento e delegações
  for (const team of store.teams) {
    if (team.organization_id === orgId) {
      team.member_ids = team.member_ids.filter((id) => id !== member.id);
    }
  }
  for (const dept of store.departments) {
    if (dept.organization_id === orgId && dept.manager_member_id === member.id) {
      dept.manager_member_id = null;
    }
  }
  for (const other of store.members) {
    if (other.organization_id === orgId && other.delegate_member_id === member.id) {
      other.delegate_member_id = null;
    }
  }

  return {
    id: member.id,
    deletion_mode: "hard",
    deleted_at: null,
  };
}

/* ── Janelas de Congelamento (Freeze Windows) ─────────────────────────────── */

export function listFreezeWindowsOp(store: MockStore): FreezeWindowEntity[] {
  const orgId = getActiveOrgId(store);
  return clone(
    store.freeze_windows
      .filter((fw) => fw.organization_id === orgId)
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)),
  );
}

export function upsertFreezeWindowOp(
  store: MockStore,
  req: UpsertFreezeWindowRequest,
): FreezeWindowEntity {
  const orgId = getActiveOrgId(store);
  const title = req.title.trim();
  const reason = req.reason.trim();
  if (title.length < 3) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um título para a Janela de Congelamento (mínimo 3 caracteres).",
    );
  }
  const startMs = Date.parse(req.starts_at);
  const endMs = Date.parse(req.ends_at);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe datas de início e fim válidas para a Janela de Congelamento.",
    );
  }
  if (endMs <= startMs) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "A data/hora de término deve ser posterior ao início da Janela de Congelamento.",
    );
  }

  const normalizedStart = new Date(startMs).toISOString();
  const normalizedEnd = new Date(endMs).toISOString();

  if (req.id) {
    const existing = store.freeze_windows.find(
      (fw) => fw.id === req.id && fw.organization_id === orgId,
    );
    if (!existing) {
      throw new VerticeApiError(
        "NOT_FOUND",
        404,
        `Janela de Congelamento ${req.id} não encontrada.`,
      );
    }
    existing.title = title;
    existing.reason = reason || "Congelamento operacional programado.";
    existing.starts_at = normalizedStart;
    existing.ends_at = normalizedEnd;
    existing.scope = req.scope;
    if (req.scope === "selected_departments") {
      existing.department_ids = [...new Set(req.department_ids ?? [])];
    } else {
      delete existing.department_ids;
    }
    existing.active = req.active;
    return clone(existing);
  }

  const created: FreezeWindowEntity = {
    id: nextId(
      "frz",
      store.freeze_windows.map((fw) => fw.id),
    ),
    organization_id: orgId,
    title,
    reason: reason || "Congelamento operacional programado.",
    starts_at: normalizedStart,
    ends_at: normalizedEnd,
    scope: req.scope,
    ...(req.scope === "selected_departments"
      ? { department_ids: [...new Set(req.department_ids ?? [])] }
      : {}),
    active: req.active,
  };
  store.freeze_windows.push(created);
  return clone(created);
}

export function deleteFreezeWindowOp(store: MockStore, id: string): void {
  const orgId = getActiveOrgId(store);
  const idx = store.freeze_windows.findIndex((fw) => fw.id === id && fw.organization_id === orgId);
  if (idx === -1) {
    throw new VerticeApiError("NOT_FOUND", 404, `Janela de Congelamento ${id} não encontrada.`);
  }
  store.freeze_windows.splice(idx, 1);
}

/* ── Segurança da Organização (MFA, SSO & SoD) ────────────────────────────── */

export function getOrgSecuritySettingsOp(store: MockStore): OrgSecuritySettings {
  const orgId = getActiveOrgId(store);
  const existing = store.org_security_settings[orgId];
  if (existing) return clone(existing);

  const fallback: OrgSecuritySettings = {
    organization_id: orgId,
    sod_enforced: false,
    mfa_policy: "admins_only",
    sso_enabled: false,
    sso_provider: "none",
    sso_domain: "",
    session_timeout_minutes: 480,
  };
  store.org_security_settings[orgId] = fallback;
  return clone(fallback);
}

export function saveOrgSecuritySettingsOp(
  store: MockStore,
  req: SaveOrgSecuritySettingsRequest,
): OrgSecuritySettings {
  const orgId = getActiveOrgId(store);
  const org = store.organizations.find((o) => o.id === orgId && o.deleted_at == null);
  const entitlements = org ? (org.entitlements ?? buildDefaultEntitlementsForOrg(org)) : null;
  const currentSettings = store.org_security_settings[orgId] ?? null;
  if (entitlements) {
    const moduleDecision = evaluateSecuritySettingsModuleAccess(
      req,
      currentSettings,
      entitlements.enabled_modules,
    );
    if (!moduleDecision.allowed) {
      throw new VerticeApiError(
        moduleDecision.code,
        moduleDecision.status,
        moduleDecision.message,
        [],
        undefined,
        { module: moduleDecision.module },
      );
    }
  }

  if (
    !Number.isInteger(req.session_timeout_minutes) ||
    req.session_timeout_minutes < 15 ||
    req.session_timeout_minutes > 1440
  ) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "O tempo de expiração da sessão deve ser um inteiro entre 15 e 1440 minutos.",
    );
  }
  const ssoDomain = req.sso_domain.trim().toLowerCase();
  if (req.sso_enabled) {
    if (req.sso_provider === "none") {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        "Selecione um provedor SSO (Okta, Microsoft Entra ID ou Google Workspace SAML) ao ativar SSO.",
      );
    }
    if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(ssoDomain)) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        "Informe um domínio corporativo válido para SSO (ex.: empresa.com.br).",
      );
    }
  }

  const next: OrgSecuritySettings = {
    organization_id: orgId,
    sod_enforced: req.sod_enforced,
    mfa_policy: req.mfa_policy,
    sso_enabled: req.sso_enabled,
    sso_provider: req.sso_provider,
    sso_domain: ssoDomain,
    session_timeout_minutes: req.session_timeout_minutes,
  };
  store.org_security_settings[orgId] = next;
  recordAuditEvent(store, {
    action: "security.settings_updated",
    entity_type: "organization_security",
    entity_id: orgId,
    entity_label: org?.name ?? orgId,
    summary: "Políticas de segurança da organização atualizadas.",
    changes: [
      ...(currentSettings?.sod_enforced !== next.sod_enforced
        ? [
            {
              field: "sod_enforced",
              from: currentSettings?.sod_enforced ?? false,
              to: next.sod_enforced,
            },
          ]
        : []),
      ...(currentSettings?.mfa_policy !== next.mfa_policy
        ? [
            {
              field: "mfa_policy",
              from: currentSettings?.mfa_policy ?? "admins_only",
              to: next.mfa_policy,
            },
          ]
        : []),
      ...(currentSettings?.sso_enabled !== next.sso_enabled
        ? [
            {
              field: "sso_enabled",
              from: currentSettings?.sso_enabled ?? false,
              to: next.sso_enabled,
            },
          ]
        : []),
    ],
  });
  return clone(next);
}

/* ── Supervisão Gerencial sem Personificação (LV-18) ──────────────────────── */

export function getMemberActivitySummaryOp(
  store: MockStore,
  memberId: string,
): MemberActivitySummary {
  const orgId = getActiveOrgId(store);
  const member = store.members.find((m) => m.id === memberId && m.organization_id === orgId);
  if (!member) {
    throw new VerticeApiError("NOT_FOUND", 404, `Colaborador ${memberId} não encontrado.`);
  }

  const usage = getOrganizationUsageOp(store);
  const memberUsage = usage.by_user.find((u) => u.member_name === member.name);
  const scoped = scopeStoreForOrg(store, orgId);

  const runsTriggered = memberUsage?.runs_triggered ?? 0;
  const approvalsDecidedBase = memberUsage?.approvals_decided ?? 0;
  const aiSpendCents = memberUsage?.ai_spend_cents ?? 0;

  // Proporção exata de tokens em inteiros (BigInt) sem float
  const aiTokensUsed =
    usage.ai_cost_cents_month > 0
      ? Number(
          (BigInt(usage.ai_tokens_used) * BigInt(aiSpendCents) +
            BigInt(usage.ai_cost_cents_month) / 2n) /
            BigInt(usage.ai_cost_cents_month),
        )
      : 0;

  const events: MemberActivityEvent[] = [];

  // 1. Coleta eventos reais registrados nas trilhas de auditoria das etapas da organização
  const memberNameLower = member.name.toLowerCase();
  let realQuarantines = 0;
  let realReconciliations = 0;
  let realApprovals = 0;

  for (const run of scoped.runs) {
    for (const step of run.steps) {
      for (const note of step.audit_notes ?? []) {
        if (note.actor.toLowerCase().includes(memberNameLower)) {
          const kind: MemberActivityEvent["kind"] =
            note.kind === "quarantine"
              ? "quarantine_resolved"
              : note.kind === "reconciliation"
                ? "reconciliation_executed"
                : note.summary.toLowerCase().includes("encaminhado")
                  ? "approval_escalated"
                  : "approval_decided";
          if (kind === "quarantine_resolved") realQuarantines += 1;
          if (kind === "reconciliation_executed") realReconciliations += 1;
          if (kind === "approval_decided") realApprovals += 1;
          events.push({
            id: `evt_note_${run.id}_${step.node_id}_${events.length}`,
            at: note.at,
            kind,
            title: note.summary,
            detail: note.justification ?? `${run.workflow_code} · ${run.reference}`,
            run_id: run.id,
            workflow_code: run.workflow_code,
            amount_cents: run.amount_decimal ? decimalToCents(run.amount_decimal) : null,
          });
        }
      }
    }
  }

  // 2. Complementa com eventos demonstrativos coerentes com as execuções/aprovações/quarentenas da org
  const orgRuns = scoped.runs.slice(0, 6);
  const memberIndex = Math.max(
    0,
    store.members.filter((m) => m.organization_id === orgId).findIndex((m) => m.id === member.id),
  );

  if (member.status === "active" && orgRuns.length > 0) {
    const primaryRun = orgRuns[memberIndex % orgRuns.length]!;
    const secondaryRun = orgRuns[(memberIndex + 1) % orgRuns.length];

    if (!events.some((e) => e.kind === "run_triggered" && e.run_id === primaryRun.id)) {
      events.push({
        id: `evt_run_${member.id}_${primaryRun.id}`,
        at: primaryRun.started_at,
        kind: "run_triggered",
        title: `Execução acompanhada · ${primaryRun.workflow_code}`,
        detail: `${primaryRun.workflow_name} — ${primaryRun.reference}`,
        run_id: primaryRun.id,
        workflow_code: primaryRun.workflow_code,
        amount_cents: primaryRun.amount_decimal ? decimalToCents(primaryRun.amount_decimal) : null,
      });
    }

    if (secondaryRun && secondaryRun.id !== primaryRun.id) {
      const isOperator = member.platform_role === "operator";
      events.push({
        id: `evt_hitl_${member.id}_${secondaryRun.id}`,
        at: member.last_active_at ?? secondaryRun.started_at,
        kind: isOperator ? "quarantine_resolved" : "approval_decided",
        title: isOperator
          ? `Triagem operacional em Quarentena · ${secondaryRun.workflow_code}`
          : `Decisão de alçada registrada · ${secondaryRun.workflow_code}`,
        detail: `${secondaryRun.reference} · trilha auditável vinculada à organização`,
        run_id: secondaryRun.id,
        workflow_code: secondaryRun.workflow_code,
        amount_cents: secondaryRun.amount_decimal
          ? decimalToCents(secondaryRun.amount_decimal)
          : null,
      });
    }

    if (member.platform_role === "manager" || member.platform_role === "org_admin") {
      const extOp = scoped.external_ops[0];
      if (extOp && !events.some((e) => e.kind === "reconciliation_executed")) {
        events.push({
          id: `evt_rec_${member.id}_${extOp.id}`,
          at: extOp.dispatched_at,
          kind: "reconciliation_executed",
          title: `Verificação remota de reconciliação · ${extOp.workflow_code}`,
          detail: `${extOp.target_system} · ${extOp.operation_label}`,
          run_id: extOp.run_id,
          workflow_code: extOp.workflow_code,
          amount_cents: extOp.amount_cents,
        });
      }
    }
  }

  events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const quarantinesResolved =
    realQuarantines +
    (member.status === "active" ? Math.max(1, Math.trunc(runsTriggered / 1200)) : 0);
  const reconciliationsExecuted =
    realReconciliations +
    (member.status === "active" && member.platform_role !== "operator" ? 1 : 0);

  return clone({
    member_id: member.id,
    member_name: member.name,
    member_email: member.email,
    role_name: member.role_name,
    platform_role: member.platform_role,
    runs_triggered: runsTriggered,
    approvals_decided: Math.max(approvalsDecidedBase, realApprovals),
    quarantines_resolved: quarantinesResolved,
    reconciliations_executed: reconciliationsExecuted,
    ai_tokens_used: aiTokensUsed,
    ai_spend_cents: aiSpendCents,
    recent_events: events.slice(0, 8),
  });
}
