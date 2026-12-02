import {
  VerticeApiError,
  type OrganizationSummary,
  type PlatformRole,
  type SessionState,
  type SessionUser,
} from "@/types/verticeApi";
import { ROLE_DEMO_META } from "@/lib/tenant";

export const DEFAULT_ORG_ID = "org_atlas_varejo";
export const PRISMA_ORG_ID = "org_prisma_contabil";
export const VANGUARDA_ORG_ID = "org_vanguarda_comercial";

export interface StoredSession {
  authenticated: boolean;
  user: SessionUser;
}

export function buildSeedOrganizations(): OrganizationSummary[] {
  return [
    {
      id: DEFAULT_ORG_ID,
      slug: "atlas-varejo",
      name: "Grupo Atlas Varejo",
      segment: "varejo",
      cnpj: "08.441.200/0001-76",
      status: "active",
      plan: "enterprise",
      monthly_run_limit: 25_000,
      monthly_ai_budget_cents: 1_500_000,
      created_at: "2025-03-14T12:00:00Z",
    },
    {
      id: PRISMA_ORG_ID,
      slug: "prisma-contabil",
      name: "Contabilidade Prisma Ltda.",
      segment: "contabil",
      cnpj: "27.915.480/0001-32",
      status: "active",
      plan: "growth",
      monthly_run_limit: 10_000,
      monthly_ai_budget_cents: 600_000,
      created_at: "2025-09-02T14:30:00Z",
    },
    {
      id: VANGUARDA_ORG_ID,
      slug: "vanguarda-comercial",
      name: "Vanguarda Comercial B2B",
      segment: "comercial",
      cnpj: "41.608.312/0001-95",
      status: "trial",
      plan: "starter",
      monthly_run_limit: 3_000,
      monthly_ai_budget_cents: 250_000,
      created_at: "2026-10-18T10:15:00Z",
    },
  ];
}

export function buildDefaultSession(): StoredSession {
  const preset = ROLE_DEMO_META.org_admin;
  return {
    authenticated: true,
    user: {
      id: "usr_demo_01",
      name: preset.demoName,
      email: preset.demoEmail,
      platform_role: "org_admin",
      approval_ceiling_cents: preset.approvalCeilingCents,
      organization_ids: [DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID],
      active_organization_id: DEFAULT_ORG_ID,
      department_ids: ["financeiro_fiscal", "compras", "operacoes", "comercial"],
    },
  };
}

function cloneValue<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function deriveNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const tokens = local
    .replace(/[._-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return "Usuário Corporativo";
  return tokens
    .slice(0, 3)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function findRoleByDemoEmail(email: string): PlatformRole | null {
  const normalized = email.trim().toLowerCase();
  for (const meta of Object.values(ROLE_DEMO_META)) {
    if (meta.demoEmail.toLowerCase() === normalized) {
      return meta.role;
    }
  }
  return null;
}

export function resolveSessionState(
  organizations: OrganizationSummary[],
  session: StoredSession,
): SessionState {
  const available = organizations.filter((org) => session.user.organization_ids.includes(org.id));
  const fallbackList = available.length > 0 ? available : organizations;
  const active =
    fallbackList.find((org) => org.id === session.user.active_organization_id) ??
    fallbackList[0]!;

  return cloneValue({
    authenticated: session.authenticated,
    user: {
      ...session.user,
      active_organization_id: active.id,
    },
    active_organization: active,
    available_organizations: fallbackList,
  });
}

export function listOrganizationsOp(organizations: OrganizationSummary[]): OrganizationSummary[] {
  return cloneValue(organizations);
}

export function switchOrganizationOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
  orgId: string,
): SessionState {
  const target = organizations.find((org) => org.id === orgId);
  if (!target) {
    throw new VerticeApiError("NOT_FOUND", 404, `Organização ${orgId} não encontrada.`);
  }
  if (!session.user.organization_ids.includes(orgId)) {
    throw new VerticeApiError(
      "INVALID_STATE",
      403,
      `O perfil atual não possui acesso à organização ${target.name}.`,
    );
  }
  session.user.active_organization_id = target.id;
  return resolveSessionState(organizations, session);
}

export function switchDemoRoleOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
  role: PlatformRole,
): SessionState {
  const preset = ROLE_DEMO_META[role];
  if (!preset) {
    throw new VerticeApiError("VALIDATION_FAILED", 422, `Papel inválido: ${String(role)}.`);
  }
  session.user.platform_role = role;
  session.user.approval_ceiling_cents = preset.approvalCeilingCents;
  return resolveSessionState(organizations, session);
}

export function loginDemoOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
  email: string,
): SessionState {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe um endereço de e-mail corporativo válido.",
    );
  }
  const matchedRole = findRoleByDemoEmail(trimmed);
  session.authenticated = true;
  session.user.email = trimmed;
  if (matchedRole) {
    const preset = ROLE_DEMO_META[matchedRole];
    session.user.platform_role = matchedRole;
    session.user.name = preset.demoName;
    session.user.approval_ceiling_cents = preset.approvalCeilingCents;
  } else {
    session.user.name = deriveNameFromEmail(trimmed);
  }
  return resolveSessionState(organizations, session);
}

export function logoutDemoOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
): SessionState {
  session.authenticated = false;
  return resolveSessionState(organizations, session);
}
