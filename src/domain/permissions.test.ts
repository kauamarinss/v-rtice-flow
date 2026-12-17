import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_RBAC_CEILING_CENTS,
  DEFAULT_ROLE_PERMISSIONS,
} from "@/lib/team";
import { PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { DEFAULT_ORG_ID } from "@/services/mock/tenants";
import type {
  AnonymousSession,
  AuthenticatedSession,
  CustomRoleEntity,
  FreezeWindowEntity,
  OrgSecuritySettings,
  PlatformRole,
} from "@/types/verticeApi";
import { resolveEffectivePermissions } from "./permissions";

function makeSession(platformRole: PlatformRole, roleId: string): AuthenticatedSession {
  const org = {
    id: DEFAULT_ORG_ID,
    slug: "atlas-varejo",
    name: "Grupo Atlas Varejo",
    segment: "varejo" as const,
    cnpj: "08.441.200/0001-76",
    status: "active" as const,
    plan: "enterprise" as const,
    monthly_run_limit: 25_000,
    monthly_ai_budget_cents: 1_500_000,
    created_at: "2025-03-14T12:00:00Z",
  };
  return {
    authenticated: true,
    expires_at: "2026-12-31T23:59:59.000Z",
    ceo_session_unlocked: platformRole === "super_admin",
    support_session: null,
    user: {
      id: "usr_test_1",
      name: "Usuário Teste",
      email: "teste@atlasvarejo.com.br",
      role_id: roleId,
      platform_role: platformRole,
      approval_ceiling_cents: DEFAULT_RBAC_CEILING_CENTS[platformRole],
      organization_ids: [DEFAULT_ORG_ID],
      active_organization_id: DEFAULT_ORG_ID,
      department_ids: ["financeiro_fiscal"],
    },
    active_organization: org,
    available_organizations: [org],
  };
}

const SAMPLE_ROLES: CustomRoleEntity[] = [
  {
    id: "role_atlas_org_admin",
    organization_id: DEFAULT_ORG_ID,
    name: "Admin da Empresa",
    base_role: "org_admin",
    is_system: true,
    permissions: [...DEFAULT_ROLE_PERMISSIONS.org_admin],
    default_approval_ceiling_cents: null,
  },
  {
    id: "role_atlas_operator",
    organization_id: DEFAULT_ORG_ID,
    name: "Operador",
    base_role: "operator",
    is_system: true,
    permissions: ["inbox.view", "approvals.decide", "workflows.view", "runs.view"],
    default_approval_ceiling_cents: 1_000_000,
  },
  {
    id: "role_atlas_auditor",
    organization_id: DEFAULT_ORG_ID,
    name: "Auditor Fiscal",
    base_role: "operator",
    is_system: false,
    permissions: ["inbox.view", "quarantine.resolve", "workflows.view", "runs.view"],
    default_approval_ceiling_cents: 0,
  },
  {
    id: "role_atlas_senior_buyer",
    organization_id: DEFAULT_ORG_ID,
    name: "Comprador Sênior",
    base_role: "manager",
    is_system: false,
    permissions: ["inbox.view", "approvals.decide", "workflows.view", "runs.view"],
    default_approval_ceiling_cents: 50_000_000,
  },
];

const SECURITY_SOD_ON: OrgSecuritySettings = {
  organization_id: DEFAULT_ORG_ID,
  sod_enforced: true,
  mfa_policy: "admins_only",
  sso_enabled: false,
  sso_provider: "none",
  sso_domain: "atlasvarejo.com.br",
  session_timeout_minutes: 480,
};

const SAMPLE_FREEZE_WINDOWS: FreezeWindowEntity[] = [
  {
    id: "fw_active",
    organization_id: DEFAULT_ORG_ID,
    title: "Fechamento contábil mensal",
    reason: "Bloqueio de publicações durante apuração fiscal",
    scope: "financial_only",
    starts_at: "2026-11-29T00:00:00Z",
    ends_at: "2026-12-01T23:59:59Z",
    active: true,
  },
  {
    id: "fw_inactive_flag",
    organization_id: DEFAULT_ORG_ID,
    title: "Janela pausada manualmente",
    reason: "Desativada",
    scope: "all_production",
    starts_at: "2026-11-29T00:00:00Z",
    ends_at: "2026-12-01T23:59:59Z",
    active: false,
  },
  {
    id: "fw_expired",
    organization_id: DEFAULT_ORG_ID,
    title: "Black Friday encerrada",
    reason: "Janela passada",
    scope: "all_production",
    starts_at: "2026-11-20T00:00:00Z",
    ends_at: "2026-11-25T23:59:59Z",
    active: true,
  },
];

describe("resolveEffectivePermissions (domínio fail-closed)", () => {
  it("operates fail-closed when session is null or undefined", () => {
    const result = resolveEffectivePermissions({
      session: null,
      roles: SAMPLE_ROLES,
      securitySettings: { ...SECURITY_SOD_ON, sod_enforced: false },
      freezeWindows: SAMPLE_FREEZE_WINDOWS,
      nowMs: Date.parse("2026-11-30T12:00:00Z"),
    });

    expect(result.permissions.size).toBe(0);
    expect(result.platformRole).toBeNull();
    expect(result.roleName).toBeNull();
    expect(result.approvalCeilingCents).toBe(0);
    expect(result.isSodEnforced).toBe(true);
    expect(result.activeFreezeWindows).toEqual([]);
  });

  it("operates fail-closed when session is anonymous ({ authenticated: false })", () => {
    const anonymous: AnonymousSession = { authenticated: false };
    const result = resolveEffectivePermissions({
      session: anonymous,
      roles: SAMPLE_ROLES,
      securitySettings: { ...SECURITY_SOD_ON, sod_enforced: false },
      freezeWindows: SAMPLE_FREEZE_WINDOWS,
      nowMs: Date.parse("2026-11-30T12:00:00Z"),
    });

    expect(result.permissions.size).toBe(0);
    expect(result.platformRole).toBeNull();
    expect(result.roleName).toBeNull();
    expect(result.approvalCeilingCents).toBe(0);
    expect(result.isSodEnforced).toBe(true);
    expect(result.activeFreezeWindows).toEqual([]);
  });

  it("resolves custom role strictly by session.user.role_id even when another role shares base_role", () => {
    const session = makeSession("operator", "role_atlas_auditor");
    const result = resolveEffectivePermissions({
      session,
      roles: SAMPLE_ROLES,
      securitySettings: SECURITY_SOD_ON,
    });

    expect(result.platformRole).toBe("operator");
    expect(result.roleName).toBe("Auditor Fiscal");
    expect(result.permissions.has("quarantine.resolve")).toBe(true);
    expect(result.permissions.has("approvals.decide")).toBe(false);
    expect(result.approvalCeilingCents).toBe(0);
    expect(result.isSodEnforced).toBe(true);
  });

  it("falls back strictly to DEFAULT_ROLE_PERMISSIONS[platform_role] when role_id is not found (never picks another role by base_role or org_admin)", () => {
    // Há um papel customizado `role_atlas_senior_buyer` com base_role "manager" e teto 50M,
    // mas o session.user.role_id não existe na lista: deve usar DEFAULT_ROLE_PERMISSIONS.manager, nunca o papel customizado nem org_admin.
    const session = makeSession("manager", "role_inexistente_999");
    const result = resolveEffectivePermissions({
      session,
      roles: SAMPLE_ROLES,
    });

    expect(result.platformRole).toBe("manager");
    expect(result.roleName).toBe(PLATFORM_ROLE_LABELS.manager);
    expect([...result.permissions].sort()).toEqual([...DEFAULT_ROLE_PERMISSIONS.manager].sort());
    expect(result.permissions.has("team.manage")).toBe(false);
    expect(result.permissions.has("settings.manage")).toBe(false);
    expect(result.approvalCeilingCents).toBe(DEFAULT_RBAC_CEILING_CENTS.manager);
    expect(result.approvalCeilingCents).toBe(25_000_000);
  });

  it("grants full permissions and unlimited approvalCeilingCents (null) to super_admin", () => {
    const session = makeSession("super_admin", "role_platform_super_admin");
    const result = resolveEffectivePermissions({
      session,
      roles: SAMPLE_ROLES,
      securitySettings: SECURITY_SOD_ON,
    });

    expect(result.platformRole).toBe("super_admin");
    expect(result.roleName).toBe(PLATFORM_ROLE_LABELS.super_admin);
    expect(result.approvalCeilingCents).toBeNull();
    expect(result.permissions.size).toBe(ALL_PERMISSION_KEYS.length);
    for (const perm of ALL_PERMISSION_KEYS) {
      expect(result.permissions.has(perm)).toBe(true);
    }
    expect(result.isSodEnforced).toBe(true);
  });

  it("returns unlimited approvalCeilingCents (null) for authenticated org_admin and custom ceiling for custom role", () => {
    const adminResult = resolveEffectivePermissions({
      session: makeSession("org_admin", "role_atlas_org_admin"),
      roles: SAMPLE_ROLES,
    });
    expect(adminResult.approvalCeilingCents).toBeNull();

    const buyerResult = resolveEffectivePermissions({
      session: makeSession("manager", "role_atlas_senior_buyer"),
      roles: SAMPLE_ROLES,
    });
    expect(buyerResult.roleName).toBe("Comprador Sênior");
    expect(buyerResult.approvalCeilingCents).toBe(50_000_000);
  });

  it("filters activeFreezeWindows strictly by active flag and nowMs window", () => {
    const session = makeSession("org_admin", "role_atlas_org_admin");

    const insideWindow = resolveEffectivePermissions({
      session,
      roles: SAMPLE_ROLES,
      freezeWindows: SAMPLE_FREEZE_WINDOWS,
      nowMs: Date.parse("2026-11-30T12:00:00Z"),
    });
    expect(insideWindow.activeFreezeWindows.map((fw) => fw.id)).toEqual(["fw_active"]);

    const outsideWindow = resolveEffectivePermissions({
      session,
      roles: SAMPLE_ROLES,
      freezeWindows: SAMPLE_FREEZE_WINDOWS,
      nowMs: Date.parse("2026-12-05T12:00:00Z"),
    });
    expect(outsideWindow.activeFreezeWindows).toEqual([]);
  });

  it("enforces SoD fail-closed (isSodEnforced=true) when authenticated and securitySettings is missing, and respects explicit false", () => {
    const adminSession = makeSession("org_admin", "role_atlas_org_admin");

    const withoutSettings = resolveEffectivePermissions({
      session: adminSession,
      roles: SAMPLE_ROLES,
    });
    expect(withoutSettings.isSodEnforced).toBe(true);

    const withNullSettings = resolveEffectivePermissions({
      session: adminSession,
      roles: SAMPLE_ROLES,
      securitySettings: null,
    });
    expect(withNullSettings.isSodEnforced).toBe(true);

    const withExplicitFalse = resolveEffectivePermissions({
      session: adminSession,
      roles: SAMPLE_ROLES,
      securitySettings: { ...SECURITY_SOD_ON, sod_enforced: false },
    });
    expect(withExplicitFalse.isSodEnforced).toBe(false);
  });

  it("grants runs.execute by default to super_admin, org_admin, manager and operator, but not read-only custom roles", () => {
    expect(ALL_PERMISSION_KEYS).toContain("runs.execute");
    expect(DEFAULT_ROLE_PERMISSIONS.super_admin).toContain("runs.execute");
    expect(DEFAULT_ROLE_PERMISSIONS.org_admin).toContain("runs.execute");
    expect(DEFAULT_ROLE_PERMISSIONS.manager).toContain("runs.execute");
    expect(DEFAULT_ROLE_PERMISSIONS.operator).toContain("runs.execute");

    const auditorResult = resolveEffectivePermissions({
      session: makeSession("operator", "role_atlas_auditor"),
      roles: SAMPLE_ROLES,
      securitySettings: { ...SECURITY_SOD_ON, sod_enforced: false },
    });
    expect(auditorResult.permissions.has("runs.execute")).toBe(false);
  });
});
