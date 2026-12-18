import {
  VerticeApiError,
  type AcceptInviteRequest,
  type AdminAuditLogEntry,
  type AiBillingMode,
  type AuthenticatedSession,
  type CapacityRevisionRequest,
  type ConfirmMfaEnrollmentRequest,
  type ConfirmMfaEnrollmentResult,
  type CreateCapacityRevisionRequest,
  type CreateOrganizationRequest,
  type CustomRoleEntity,
  type DeletionResult,
  type DepartmentEntity,
  type DisableMfaRequest,
  type DiscoverSsoRequest,
  type EnabledPlatformModule,
  type FieldValidationError,
  type GlobalReconciliationSummary,
  type InviteTokenResolution,
  type LoginResult,
  type MfaEnrollment,
  type NotificationPreferences,
  type OrganizationAdminUsageRow,
  type OrganizationEntitlements,
  type OrganizationMember,
  type OrganizationPlan,
  type OrganizationSegment,
  type OrganizationStatus,
  type OrganizationSummary,
  type OrgSecuritySettings,
  type PlatformAdminDetails,
  type PlatformOverviewMetrics,
  type PlatformRole,
  type SessionState,
  type SessionUser,
  type SsoDiscoveryResult,
  type StartSsoRequest,
  type StartSsoResult,
  type SupportSessionState,
  type SupportTicket,
  type UpdateMyProfileRequest,
  type UpdateOrganizationAdminRequest,
  type UpdateOrganizationEntitlementsRequest,
  type UserProfile,
  type VerifyMfaChallengeRequest,
} from "@/types/verticeApi";
import {
  MFA_CHALLENGE_TTL_MS,
  MFA_RECOVERY_CODES_COUNT,
  isMfaRequiredByPolicy,
  isRecoveryCode,
  isTotpCode,
} from "@/domain/mfa";
import { isPasswordStrong } from "@/domain/password";
import {
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  computeSessionExpiresAt,
  computeSessionExpiryState,
} from "@/domain/session";
import { extractEmailDomain, normalizeSsoDomain, resolveSafeAuthRedirect } from "@/domain/sso";
import { formatCentsBRL } from "@/lib/format";
import {
  ORGANIZATION_PLAN_LABELS,
  ORGANIZATION_STATUS_LABELS,
  PLATFORM_ROLE_LABELS,
  ROLE_DEMO_META,
  SEGMENT_DEFAULT_DEPARTMENTS,
} from "@/lib/tenant";
import { buildDefaultAiDataForNewOrg } from "./ai";
import {
  CEO_DEMO_EMAIL,
  CEO_DEMO_NAME,
  CEO_DEMO_PASSCODE,
  DEMO_MFA_CODE,
  DEMO_USER_PASSWORD,
} from "./demoCredentials";
import { computeQuotaTotalsForOrg } from "./notificationsAndBilling";
import type { MockStore } from "./store";
import { buildSystemRolesForOrg } from "./team";
import { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID } from "./tenantIds";

export { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID };

export interface StoredSession {
  authenticated: boolean;
  /** Timestamp ISO-8601 UTC de expiração deslizante da sessão autenticada (`LV-52` / `B02`). */
  expires_at?: string;
  ceo_session_unlocked?: boolean;
  support_session?: SupportSessionState | null;
  user: SessionUser;
}

export function getOrgSessionTimeoutMinutes(
  orgSecuritySettings: Record<string, OrgSecuritySettings> | undefined,
  orgId: string,
): number {
  const configured = orgSecuritySettings?.[orgId]?.session_timeout_minutes;
  return typeof configured === "number" && Number.isFinite(configured) && configured > 0
    ? configured
    : DEFAULT_SESSION_TIMEOUT_MINUTES;
}

export function touchSessionExpiry(store: MockStore, nowMs = Date.now()): string {
  const orgId = store.session.user.active_organization_id || DEFAULT_ORG_ID;
  const timeoutMinutes = getOrgSessionTimeoutMinutes(store.org_security_settings, orgId);
  const nextExpiresAt = computeSessionExpiresAt(nowMs, timeoutMinutes);
  store.session.expires_at = nextExpiresAt;
  return nextExpiresAt;
}

export function isStoredSessionExpired(session: StoredSession, nowMs = Date.now()): boolean {
  if (!session.authenticated || !session.expires_at) return false;
  return computeSessionExpiryState(session.expires_at, nowMs).status === "expired";
}

export function clearExpiredSession(session: StoredSession): void {
  session.authenticated = false;
  session.ceo_session_unlocked = false;
  session.support_session = null;
  delete session.expires_at;
}

export function buildDefaultEntitlementsForOrg(
  org: Pick<
    OrganizationSummary,
    "slug" | "plan" | "monthly_run_limit" | "monthly_ai_budget_cents" | "created_at"
  >,
): OrganizationEntitlements {
  if (org.plan === "enterprise") {
    return {
      contract_label: "Contrato Corporativo Enterprise",
      external_contract_ref: `CPQ-${org.slug.toUpperCase()}-2026`,
      monthly_run_limit: org.monthly_run_limit,
      max_active_agents: 25,
      max_active_flows: 50,
      ai_billing_mode: "byok",
      monthly_ai_budget_cents: org.monthly_ai_budget_cents,
      enabled_modules: [
        "core_governance",
        "enterprise_security_sso",
        "freeze_windows_sod",
        "on_prem_gateway",
        "mcp_connectors",
      ],
      updated_at: org.created_at,
    };
  }
  if (org.plan === "growth") {
    return {
      contract_label: "Contrato Operacional Growth",
      external_contract_ref: `CPQ-${org.slug.toUpperCase()}-2026`,
      monthly_run_limit: org.monthly_run_limit,
      max_active_agents: 10,
      max_active_flows: 20,
      ai_billing_mode: "byok",
      monthly_ai_budget_cents: org.monthly_ai_budget_cents,
      enabled_modules: ["core_governance", "freeze_windows_sod", "mcp_connectors"],
      updated_at: org.created_at,
    };
  }
  return {
    contract_label: "Contrato Operacional Inicial",
    external_contract_ref: `CPQ-${org.slug.toUpperCase()}-2026`,
    monthly_run_limit: org.monthly_run_limit,
    max_active_agents: 3,
    max_active_flows: 8,
    ai_billing_mode: "byok",
    monthly_ai_budget_cents: org.monthly_ai_budget_cents,
    enabled_modules: ["core_governance"],
    updated_at: org.created_at,
  };
}

export function buildSeedOrganizations(): OrganizationSummary[] {
  const baseOrgs: OrganizationSummary[] = [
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
  return baseOrgs.map((org) => ({
    ...org,
    entitlements: buildDefaultEntitlementsForOrg(org),
  }));
}

export function resolveRoleIdForOrg(
  roles: readonly CustomRoleEntity[] | undefined,
  members: readonly OrganizationMember[] | undefined,
  orgId: string,
  platformRole: PlatformRole,
  email?: string,
): string {
  if (platformRole === "super_admin") {
    return "role_platform_super_admin";
  }
  if (email && members) {
    const normalized = email.trim().toLowerCase();
    const matchedMember = members.find(
      (m) =>
        m.organization_id === orgId &&
        m.email.toLowerCase() === normalized &&
        m.platform_role === platformRole,
    );
    if (matchedMember?.role_id) {
      return matchedMember.role_id;
    }
  }
  if (roles) {
    const matchedSystemRole = roles.find(
      (r) => r.organization_id === orgId && r.is_system && r.base_role === platformRole,
    );
    if (matchedSystemRole) {
      return matchedSystemRole.id;
    }
  }
  if (orgId === DEFAULT_ORG_ID) return `role_atlas_${platformRole}`;
  if (orgId === PRISMA_ORG_ID) return `role_prisma_${platformRole}`;
  if (orgId === VANGUARDA_ORG_ID) return `role_vanguarda_${platformRole}`;
  const orgSuffix = orgId.replace(/^org_/, "");
  return `role_${orgSuffix}_${platformRole}`;
}

export function buildDefaultSession(): StoredSession {
  const preset = ROLE_DEMO_META.org_admin;
  return {
    authenticated: true,
    expires_at: computeSessionExpiresAt(Date.now(), DEFAULT_SESSION_TIMEOUT_MINUTES),
    ceo_session_unlocked: false,
    user: {
      id: "mem_atlas_001",
      name: preset.demoName,
      email: preset.demoEmail,
      role_id: "role_atlas_org_admin",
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
  roles?: readonly CustomRoleEntity[],
  members?: readonly OrganizationMember[],
  orgSecuritySettings?: Record<string, OrgSecuritySettings>,
): SessionState {
  if (!session.authenticated) {
    return { authenticated: false };
  }

  const activeOrganizations = organizations.filter((org) => org.deleted_at == null);
  const available = activeOrganizations.filter((org) =>
    session.user.organization_ids.includes(org.id),
  );
  const fallbackList = available.length > 0 ? available : activeOrganizations;
  const active =
    fallbackList.find((org) => org.id === session.user.active_organization_id) ?? fallbackList[0]!;

  const roleId =
    session.user.role_id ||
    resolveRoleIdForOrg(roles, members, active.id, session.user.platform_role, session.user.email);

  const timeoutMinutes = getOrgSessionTimeoutMinutes(orgSecuritySettings, active.id);
  const expiresAt =
    typeof session.expires_at === "string" && session.expires_at.length > 0
      ? session.expires_at
      : computeSessionExpiresAt(Date.now(), timeoutMinutes);

  const authenticatedSession: AuthenticatedSession = {
    authenticated: true,
    expires_at: expiresAt,
    ceo_session_unlocked: Boolean(
      session.ceo_session_unlocked || session.user.platform_role === "super_admin",
    ),
    support_session: session.support_session?.active ? session.support_session : null,
    user: {
      ...session.user,
      role_id: roleId,
      active_organization_id: active.id,
    },
    active_organization: active,
    available_organizations: fallbackList,
  };

  return cloneValue(authenticatedSession);
}

export function renewSessionOp(store: MockStore): AuthenticatedSession {
  touchSessionExpiry(store);
  const resolved = resolveSessionState(
    store.organizations,
    store.session,
    store.roles,
    store.members,
    store.org_security_settings,
  );
  if (!resolved.authenticated) {
    throw new VerticeApiError("UNAUTHORIZED", 401, "Sessão não autenticada.");
  }
  return resolved;
}

export function listOrganizationsOp(organizations: OrganizationSummary[]): OrganizationSummary[] {
  return cloneValue(organizations.filter((org) => org.deleted_at == null));
}

export function switchOrganizationOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
  orgId: string,
  roles?: readonly CustomRoleEntity[],
  members?: readonly OrganizationMember[],
  orgSecuritySettings?: Record<string, OrgSecuritySettings>,
): SessionState {
  const target = organizations.find((org) => org.id === orgId && org.deleted_at == null);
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
  session.user.role_id = resolveRoleIdForOrg(
    roles,
    members,
    target.id,
    session.user.platform_role,
    session.user.email,
  );
  session.expires_at = computeSessionExpiresAt(
    Date.now(),
    getOrgSessionTimeoutMinutes(orgSecuritySettings, target.id),
  );
  return resolveSessionState(organizations, session, roles, members, orgSecuritySettings);
}

export function switchDemoRoleOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
  role: PlatformRole,
  roles?: readonly CustomRoleEntity[],
  members?: readonly OrganizationMember[],
  orgSecuritySettings?: Record<string, OrgSecuritySettings>,
): SessionState {
  const preset = ROLE_DEMO_META[role];
  if (!preset) {
    throw new VerticeApiError("VALIDATION_FAILED", 422, `Papel inválido: ${String(role)}.`);
  }
  session.user.platform_role = role;
  session.user.approval_ceiling_cents = preset.approvalCeilingCents;
  const activeOrgId = session.user.active_organization_id || DEFAULT_ORG_ID;
  if (role === "super_admin") {
    session.user.id = "usr_ceo_001";
    session.user.name = CEO_DEMO_NAME;
    session.user.email = CEO_DEMO_EMAIL;
    session.ceo_session_unlocked = true;
    session.user.organization_ids = organizations
      .filter((o) => o.deleted_at == null)
      .map((o) => o.id);
  } else {
    if (session.ceo_session_unlocked) {
      session.user.name = preset.demoName;
      session.user.email = preset.demoEmail;
    }
    const matchedMember =
      members?.find(
        (m) =>
          m.organization_id === activeOrgId &&
          m.email.toLowerCase() === session.user.email.toLowerCase() &&
          m.platform_role === role,
      ) ??
      members?.find(
        (m) =>
          m.email.toLowerCase() === session.user.email.toLowerCase() && m.platform_role === role,
      );
    session.user.id = matchedMember?.id ?? `usr_demo_${role}`;
    if (matchedMember) {
      session.user.approval_ceiling_cents = matchedMember.approval_ceiling_cents;
    }
  }
  session.user.role_id = resolveRoleIdForOrg(roles, members, activeOrgId, role, session.user.email);
  if (session.authenticated) {
    session.expires_at = computeSessionExpiresAt(
      Date.now(),
      getOrgSessionTimeoutMinutes(orgSecuritySettings, activeOrgId),
    );
  }
  return resolveSessionState(organizations, session, roles, members, orgSecuritySettings);
}

export function unlockCeoTestModeOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
  passcode: string,
  orgSecuritySettings?: Record<string, OrgSecuritySettings>,
): SessionState {
  if (passcode.trim() !== CEO_DEMO_PASSCODE) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      401,
      `Senha demonstrativa do CEO inválida. Utilize "${CEO_DEMO_PASSCODE}" no ambiente de teste.`,
    );
  }
  session.authenticated = true;
  session.ceo_session_unlocked = true;
  session.user.id = "usr_ceo_001";
  session.user.name = CEO_DEMO_NAME;
  session.user.email = CEO_DEMO_EMAIL;
  session.user.role_id = "role_platform_super_admin";
  session.user.platform_role = "super_admin";
  session.user.approval_ceiling_cents = null;
  session.user.organization_ids = organizations
    .filter((o) => o.deleted_at == null)
    .map((o) => o.id);
  session.expires_at = computeSessionExpiresAt(
    Date.now(),
    getOrgSessionTimeoutMinutes(
      orgSecuritySettings,
      session.user.active_organization_id || DEFAULT_ORG_ID,
    ),
  );
  return resolveSessionState(organizations, session, undefined, undefined, orgSecuritySettings);
}

const MAX_CONSECUTIVE_LOGIN_FAILURES = 5;
const LOGIN_LOCKOUT_SECONDS = 15 * 60;
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function isUserMfaEnrolled(store: MockStore, email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (store.mfa_enrolled_by_email && normalized in store.mfa_enrolled_by_email) {
    return Boolean(store.mfa_enrolled_by_email[normalized]);
  }
  const matchedMember = store.members.find((m) => m.email.toLowerCase() === normalized);
  return Boolean(matchedMember?.mfa_enabled);
}

function setUserMfaEnrolled(store: MockStore, email: string, enrolled: boolean): void {
  const normalized = email.trim().toLowerCase();
  store.mfa_enrolled_by_email ??= {};
  store.mfa_enrolled_by_email[normalized] = enrolled;
  for (const member of store.members) {
    if (member.email.toLowerCase() === normalized) {
      member.mfa_enabled = enrolled;
    }
  }
  if (store.user_profiles_by_id?.[normalized]) {
    store.user_profiles_by_id[normalized].mfa_enrolled = enrolled;
  }
}

function generateRecoveryCodes(count = MFA_RECOVERY_CODES_COUNT): string[] {
  const codes = new Set<string>();
  const pickBlock = () => {
    let out = "";
    for (let i = 0; i < 4; i += 1) {
      const idx = Math.floor(Math.random() * RECOVERY_ALPHABET.length);
      out += RECOVERY_ALPHABET[idx] ?? "A";
    }
    return out;
  };
  while (codes.size < count) {
    codes.add(`${pickBlock()}-${pickBlock()}`);
  }
  return [...codes];
}

export function loginDemoOp(store: MockStore, email: string, password: string): LoginResult {
  const { organizations, session, roles, members } = store;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um endereço de e-mail corporativo válido.",
      [{ field: "email", message: "Informe um endereço de e-mail corporativo válido." }],
    );
  }
  if (!password || !password.trim()) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, "Informe sua senha para continuar.", [
      { field: "password", message: "Informe sua senha para continuar." },
    ]);
  }

  store.login_attempts_by_email ??= {};
  const attemptsMap = store.login_attempts_by_email;
  const now = Date.now();
  const existingAttempt = attemptsMap[trimmed];

  if (existingAttempt?.locked_until) {
    const remainingMs = Date.parse(existingAttempt.locked_until) - now;
    if (remainingMs > 0) {
      const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
      throw new VerticeApiError(
        "ACCOUNT_LOCKED",
        423,
        "Conta temporariamente bloqueada devido a múltiplas tentativas inválidas.",
        [],
        undefined,
        { retry_after_seconds: retryAfterSeconds },
      );
    }
    delete attemptsMap[trimmed];
  }

  const expectedPassword =
    trimmed === CEO_DEMO_EMAIL.toLowerCase() ? CEO_DEMO_PASSCODE : DEMO_USER_PASSWORD;

  if (password !== expectedPassword) {
    const nextFailedCount = (attemptsMap[trimmed]?.failed_count ?? 0) + 1;
    if (nextFailedCount >= MAX_CONSECUTIVE_LOGIN_FAILURES) {
      attemptsMap[trimmed] = {
        failed_count: nextFailedCount,
        locked_until: new Date(now + LOGIN_LOCKOUT_SECONDS * 1000).toISOString(),
      };
      throw new VerticeApiError(
        "ACCOUNT_LOCKED",
        423,
        "Conta temporariamente bloqueada devido a múltiplas tentativas inválidas.",
        [],
        undefined,
        { retry_after_seconds: LOGIN_LOCKOUT_SECONDS },
      );
    }
    attemptsMap[trimmed] = { failed_count: nextFailedCount };
    throw new VerticeApiError("INVALID_CREDENTIALS", 401, "E-mail ou senha incorretos.");
  }

  delete attemptsMap[trimmed];

  const matchedRole = findRoleByDemoEmail(trimmed);
  const nextUser: SessionUser = cloneValue(session.user);
  nextUser.email = trimmed;
  let nextCeoUnlocked = false;

  const matchedMember = members?.find((m) => m.email.toLowerCase() === trimmed);

  if (matchedRole === "super_admin") {
    const preset = ROLE_DEMO_META.super_admin;
    nextCeoUnlocked = true;
    nextUser.id = "usr_ceo_001";
    nextUser.platform_role = "super_admin";
    nextUser.name = preset.demoName;
    nextUser.approval_ceiling_cents = preset.approvalCeilingCents;
    nextUser.organization_ids = organizations.filter((o) => o.deleted_at == null).map((o) => o.id);
  } else if (matchedRole) {
    const preset = ROLE_DEMO_META[matchedRole];
    nextCeoUnlocked = false;
    nextUser.id = matchedMember?.id ?? `usr_demo_${matchedRole}`;
    nextUser.platform_role = matchedRole;
    nextUser.name = matchedMember?.name ?? preset.demoName;
    nextUser.approval_ceiling_cents =
      matchedMember !== undefined
        ? matchedMember.approval_ceiling_cents
        : preset.approvalCeilingCents;
  } else {
    nextCeoUnlocked = false;
    if (matchedMember) {
      nextUser.id = matchedMember.id;
      nextUser.name = matchedMember.name;
      nextUser.platform_role = matchedMember.platform_role;
      nextUser.role_id = matchedMember.role_id;
      nextUser.approval_ceiling_cents = matchedMember.approval_ceiling_cents;
      nextUser.active_organization_id = matchedMember.organization_id;
      if (!nextUser.organization_ids.includes(matchedMember.organization_id)) {
        nextUser.organization_ids = [matchedMember.organization_id];
      }
    } else {
      nextUser.id = `usr_${trimmed.replace(/[^a-z0-9]+/g, "_")}`;
      nextUser.name = deriveNameFromEmail(trimmed);
    }
  }
  if (!members?.some((m) => m.email.toLowerCase() === trimmed) || matchedRole !== null) {
    nextUser.role_id = resolveRoleIdForOrg(
      roles,
      members,
      nextUser.active_organization_id || DEFAULT_ORG_ID,
      nextUser.platform_role,
      trimmed,
    );
  }

  const enrolled = isUserMfaEnrolled(store, trimmed);
  if (enrolled) {
    clearExpiredSession(session);
    const challengeId = `mfa_${now.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const expiresAt = new Date(now + MFA_CHALLENGE_TTL_MS).toISOString();
    store.pending_mfa_challenges ??= {};
    store.pending_mfa_challenges[challengeId] = {
      challenge_id: challengeId,
      email: trimmed,
      expires_at: expiresAt,
      pending_user: nextUser,
      ceo_session_unlocked: nextCeoUnlocked,
    };
    return {
      status: "mfa_required",
      challenge_id: challengeId,
      methods: ["totp"],
      expires_at: expiresAt,
    };
  }

  session.authenticated = true;
  session.ceo_session_unlocked = nextCeoUnlocked;
  session.support_session = null;
  session.user = nextUser;
  touchSessionExpiry(store, now);

  const resolved = resolveSessionState(
    organizations,
    session,
    roles,
    members,
    store.org_security_settings,
  );
  if (!resolved.authenticated) {
    throw new VerticeApiError("INTERNAL_ERROR", 500, "Falha ao estabelecer sessão autenticada.");
  }

  const activeOrgId = resolved.active_organization.id;
  const mfaPolicy = store.org_security_settings[activeOrgId]?.mfa_policy ?? "optional";
  if (isMfaRequiredByPolicy(mfaPolicy, resolved.user.platform_role)) {
    return { status: "mfa_enrollment_required", session: resolved };
  }

  return { status: "authenticated", session: resolved };
}

export function verifyMfaChallengeOp(
  store: MockStore,
  req: VerifyMfaChallengeRequest,
): AuthenticatedSession {
  const challengeId = typeof req.challenge_id === "string" ? req.challenge_id.trim() : "";
  const rawCode = typeof req.code === "string" ? req.code.trim().toUpperCase() : "";

  const challenges = store.pending_mfa_challenges ?? {};
  const challenge = challengeId ? challenges[challengeId] : undefined;
  const now = Date.now();

  if (!challenge) {
    throw new VerticeApiError(
      "MFA_CHALLENGE_EXPIRED",
      401,
      "Desafio de verificação inválido ou expirado. Entre novamente.",
    );
  }

  if (Date.parse(challenge.expires_at) <= now) {
    delete challenges[challengeId];
    throw new VerticeApiError(
      "MFA_CHALLENGE_EXPIRED",
      401,
      "O tempo do desafio de verificação expirou. Entre novamente.",
    );
  }

  if (isTotpCode(rawCode)) {
    if (rawCode !== DEMO_MFA_CODE) {
      throw new VerticeApiError("MFA_INVALID_CODE", 401, "Código de verificação inválido.");
    }
  } else if (isRecoveryCode(rawCode)) {
    store.mfa_recovery_codes_by_email ??= {};
    const userCodes = store.mfa_recovery_codes_by_email[challenge.email] ?? [];
    const codeIndex = userCodes.indexOf(rawCode);
    if (codeIndex === -1) {
      throw new VerticeApiError(
        "MFA_INVALID_CODE",
        401,
        "Código de recuperação inválido ou já utilizado.",
      );
    }
    userCodes.splice(codeIndex, 1);
    store.mfa_recovery_codes_by_email[challenge.email] = userCodes;
  } else {
    throw new VerticeApiError("MFA_INVALID_CODE", 401, "Código de verificação inválido.");
  }

  delete challenges[challengeId];
  store.session.authenticated = true;
  store.session.ceo_session_unlocked = challenge.ceo_session_unlocked;
  store.session.support_session = null;
  store.session.user = cloneValue(challenge.pending_user);
  touchSessionExpiry(store, now);

  const resolved = resolveSessionState(
    store.organizations,
    store.session,
    store.roles,
    store.members,
    store.org_security_settings,
  );
  if (!resolved.authenticated) {
    throw new VerticeApiError("INTERNAL_ERROR", 500, "Falha ao estabelecer sessão autenticada.");
  }
  return resolved;
}

export function startMfaEnrollmentOp(store: MockStore): MfaEnrollment {
  const user = requireAuthenticatedUser(store);
  const email = user.email.trim().toLowerCase();
  if (isUserMfaEnrolled(store, email)) {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "A autenticação em dois fatores já está ativa.",
    );
  }

  const secretCompact = "VRTF7K2M9Q4PX8N3";
  const secretPreview = "VRTF 7K2M 9Q4P X8N3";
  const otpauthUri = `otpauth://totp/Vertice:${encodeURIComponent(email)}?secret=${secretCompact}&issuer=Vertice`;
  const expiresAt = new Date(Date.now() + MFA_CHALLENGE_TTL_MS).toISOString();

  store.pending_mfa_enrollments_by_email ??= {};
  store.pending_mfa_enrollments_by_email[email] = {
    email,
    secret_preview: secretPreview,
    otpauth_uri: otpauthUri,
    expires_at: expiresAt,
  };

  return {
    otpauth_uri: otpauthUri,
    secret_preview: secretPreview,
    expires_at: expiresAt,
  };
}

export function confirmMfaEnrollmentOp(
  store: MockStore,
  req: ConfirmMfaEnrollmentRequest,
): ConfirmMfaEnrollmentResult {
  const user = requireAuthenticatedUser(store);
  const email = user.email.trim().toLowerCase();
  const pendingMap = store.pending_mfa_enrollments_by_email ?? {};
  const pending = pendingMap[email];

  if (!pending || Date.parse(pending.expires_at) <= Date.now()) {
    delete pendingMap[email];
    throw new VerticeApiError(
      "MFA_CHALLENGE_EXPIRED",
      401,
      "A configuração de MFA expirou. Inicie novamente.",
    );
  }

  const code = typeof req.code === "string" ? req.code.trim() : "";
  if (!isTotpCode(code) || code !== DEMO_MFA_CODE) {
    throw new VerticeApiError("MFA_INVALID_CODE", 401, "Código de verificação inválido.");
  }

  delete pendingMap[email];
  setUserMfaEnrolled(store, email, true);
  const recoveryCodes = generateRecoveryCodes(MFA_RECOVERY_CODES_COUNT);
  store.mfa_recovery_codes_by_email ??= {};
  store.mfa_recovery_codes_by_email[email] = [...recoveryCodes];

  return {
    profile: cloneValue(resolveUserProfileRecord(store, user)),
    recovery_codes: recoveryCodes,
  };
}

export function disableMfaOp(store: MockStore, req: DisableMfaRequest): UserProfile {
  const user = requireAuthenticatedUser(store);
  const email = user.email.trim().toLowerCase();

  if (!isUserMfaEnrolled(store, email)) {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "A autenticação em dois fatores não está ativa.",
    );
  }

  const code = typeof req.code === "string" ? req.code.trim().toUpperCase() : "";
  let codeValid = false;

  if (isTotpCode(code)) {
    codeValid = code === DEMO_MFA_CODE;
  } else if (isRecoveryCode(code)) {
    const userCodes = store.mfa_recovery_codes_by_email?.[email] ?? [];
    codeValid = userCodes.includes(code);
  }

  if (!codeValid) {
    throw new VerticeApiError("MFA_INVALID_CODE", 401, "Código de verificação inválido.");
  }

  setUserMfaEnrolled(store, email, false);
  if (store.mfa_recovery_codes_by_email) {
    delete store.mfa_recovery_codes_by_email[email];
  }
  if (store.pending_mfa_enrollments_by_email) {
    delete store.pending_mfa_enrollments_by_email[email];
  }

  return cloneValue(resolveUserProfileRecord(store, user));
}

function findSsoEnabledOrganizationForDomain(
  store: MockStore,
  domain: string,
): { organization: OrganizationSummary; settings: OrgSecuritySettings } | null {
  for (const org of store.organizations) {
    if (org.deleted_at != null || org.status === "suspended") continue;
    const settings = store.org_security_settings[org.id];
    if (!settings?.sso_enabled) continue;
    if (settings.sso_provider === "none") continue;
    if (normalizeSsoDomain(settings.sso_domain) === domain) {
      return { organization: org, settings };
    }
  }
  return null;
}

export function discoverSsoOp(store: MockStore, req: DiscoverSsoRequest): SsoDiscoveryResult {
  const email = typeof req.email === "string" ? req.email : "";
  const domain = extractEmailDomain(email);
  if (!domain) {
    return { sso_enabled: false };
  }

  const matched = findSsoEnabledOrganizationForDomain(store, domain);
  if (!matched) {
    return { sso_enabled: false };
  }

  return {
    sso_enabled: true,
    provider: matched.settings.sso_provider,
    organization_name: matched.organization.name,
  };
}

export function startSsoOp(store: MockStore, req: StartSsoRequest): StartSsoResult {
  const rawEmail = typeof req.email === "string" ? req.email : "";
  const trimmed = rawEmail.trim().toLowerCase();
  const domain = extractEmailDomain(trimmed);
  if (!domain) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um endereço de e-mail corporativo válido.",
      [{ field: "email", message: "Informe um endereço de e-mail corporativo válido." }],
    );
  }

  const matched = findSsoEnabledOrganizationForDomain(store, domain);
  if (!matched) {
    throw new VerticeApiError(
      "SSO_DOMAIN_NOT_ALLOWED",
      403,
      "O domínio do e-mail informado não possui autenticação SSO habilitada.",
    );
  }

  const { organization } = matched;
  const matchedMember = store.members.find(
    (m) => m.organization_id === organization.id && m.email.toLowerCase() === trimmed,
  );

  if (matchedMember?.status === "disabled") {
    throw new VerticeApiError(
      "SSO_USER_NOT_PROVISIONED",
      403,
      "Sua conta está desativada para autenticação via SSO nesta organização.",
    );
  }

  const nextUser: SessionUser = cloneValue(store.session.user);
  nextUser.email = trimmed;
  nextUser.active_organization_id = organization.id;
  nextUser.organization_ids = [organization.id];

  if (matchedMember) {
    nextUser.id = matchedMember.id;
    nextUser.name = matchedMember.name;
    nextUser.platform_role = matchedMember.platform_role;
    nextUser.role_id = matchedMember.role_id;
    nextUser.approval_ceiling_cents = matchedMember.approval_ceiling_cents;
    nextUser.department_ids = [...matchedMember.department_ids];
  } else {
    nextUser.id = `usr_sso_${organization.slug}`;
    nextUser.name = deriveNameFromEmail(trimmed);
    nextUser.platform_role = "operator";
    nextUser.role_id = resolveRoleIdForOrg(
      store.roles,
      store.members,
      organization.id,
      "operator",
      trimmed,
    );
    nextUser.approval_ceiling_cents = ROLE_DEMO_META.operator.approvalCeilingCents;
    nextUser.department_ids = store.departments
      .filter((d) => d.organization_id === organization.id)
      .map((d) => d.slug);
  }

  store.session.authenticated = true;
  store.session.ceo_session_unlocked = false;
  store.session.support_session = null;
  store.session.user = nextUser;
  touchSessionExpiry(store);

  const safeRedirect = resolveSafeAuthRedirect(req.redirect);
  const params = new URLSearchParams();
  params.set("sso", "success");
  params.set("redirect", safeRedirect);

  return {
    authorization_url: `/login?${params.toString()}`,
  };
}

const PASSWORD_RESET_TTL_MS = 30 * 60_000;

export function requestPasswordResetOp(store: MockStore, email: string): void {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !EMAIL_RE.test(trimmed)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um endereço de e-mail válido (ex.: nome@empresa.com.br).",
      [
        {
          field: "email",
          message: "Informe um endereço de e-mail válido (ex.: nome@empresa.com.br).",
        },
      ],
    );
  }
  const now = Date.now();
  const token = `rst_${now.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  if (!Array.isArray(store.password_reset_tokens)) {
    store.password_reset_tokens = [];
  }
  store.password_reset_tokens.push({
    token,
    email: trimmed,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + PASSWORD_RESET_TTL_MS).toISOString(),
    used: false,
  });
}

export function getLatestPasswordResetTokenOp(store: MockStore, email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !Array.isArray(store.password_reset_tokens)) return null;
  const now = Date.now();
  for (let i = store.password_reset_tokens.length - 1; i >= 0; i -= 1) {
    const entry = store.password_reset_tokens[i];
    if (entry && entry.email === trimmed && !entry.used && Date.parse(entry.expires_at) > now) {
      return entry.token;
    }
  }
  return null;
}

export function confirmPasswordResetOp(store: MockStore, token: string, newPassword: string): void {
  const trimmedToken = token.trim();
  const entry = Array.isArray(store.password_reset_tokens)
    ? store.password_reset_tokens.find((item) => item.token === trimmedToken)
    : undefined;

  if (!trimmedToken || !entry || entry.used || Date.parse(entry.expires_at) <= Date.now()) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Link inválido ou expirado. Solicite uma nova redefinição de senha.",
      [{ field: "token", message: "Link inválido ou expirado." }],
    );
  }

  if (!isPasswordStrong(newPassword)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "A nova senha deve ter no mínimo 8 caracteres, contendo letras e números.",
      [
        {
          field: "new_password",
          message: "A nova senha deve ter no mínimo 8 caracteres, contendo letras e números.",
        },
      ],
    );
  }

  entry.used = true;
}

const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  sla_email: true,
  reconciliation_immediate: true,
  daily_digest: true,
};

function requireAuthenticatedUser(store: MockStore): SessionUser {
  if (!store.session.authenticated) {
    throw new VerticeApiError(
      "UNAUTHORIZED",
      401,
      "Sua sessão expirou. Faça login novamente para continuar.",
    );
  }
  return store.session.user;
}

function resolveUserProfileRecord(store: MockStore, user: SessionUser): UserProfile {
  const emailKey = user.email.trim().toLowerCase();
  const existing = store.user_profiles_by_id?.[emailKey] ?? store.user_profiles_by_id?.[user.id];
  return {
    display_name: existing?.display_name ?? user.name,
    job_title: existing?.job_title ?? "Gestão Operacional",
    mfa_enrolled: isUserMfaEnrolled(store, emailKey),
  };
}

export function getMyProfileOp(store: MockStore): UserProfile {
  const user = requireAuthenticatedUser(store);
  return cloneValue(resolveUserProfileRecord(store, user));
}

export function updateMyProfileOp(store: MockStore, req: UpdateMyProfileRequest): UserProfile {
  const user = requireAuthenticatedUser(store);
  const current = resolveUserProfileRecord(store, user);

  const nextDisplayName =
    req.display_name !== undefined ? req.display_name.trim() : current.display_name;
  if (nextDisplayName.length < 3) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um nome de exibição com pelo menos 3 caracteres.",
      [
        {
          field: "display_name",
          message: "Informe um nome de exibição com pelo menos 3 caracteres.",
        },
      ],
    );
  }

  const nextJobTitle =
    req.job_title !== undefined ? req.job_title.trim() || "Gestão Operacional" : current.job_title;

  const updated: UserProfile = {
    display_name: nextDisplayName,
    job_title: nextJobTitle,
    mfa_enrolled: current.mfa_enrolled,
  };

  if (!store.user_profiles_by_id) {
    store.user_profiles_by_id = {};
  }
  store.user_profiles_by_id[user.email.trim().toLowerCase()] = updated;
  store.session.user.name = updated.display_name;
  return cloneValue(updated);
}

export function getNotificationPreferencesOp(store: MockStore): NotificationPreferences {
  const user = requireAuthenticatedUser(store);
  const stored = store.notification_preferences_by_user_id?.[user.id];
  return cloneValue(stored ?? DEFAULT_NOTIFICATION_PREFERENCES);
}

export function updateNotificationPreferencesOp(
  store: MockStore,
  req: NotificationPreferences,
): NotificationPreferences {
  const user = requireAuthenticatedUser(store);
  const updated: NotificationPreferences = {
    sla_email: Boolean(req.sla_email),
    reconciliation_immediate: Boolean(req.reconciliation_immediate),
    daily_digest: Boolean(req.daily_digest),
  };
  if (!store.notification_preferences_by_user_id) {
    store.notification_preferences_by_user_id = {};
  }
  store.notification_preferences_by_user_id[user.id] = updated;
  return cloneValue(updated);
}

export function logoutDemoOp(
  organizations: OrganizationSummary[],
  session: StoredSession,
): SessionState {
  clearExpiredSession(session);
  return resolveSessionState(organizations, session);
}

export function enterCeoSupportModeOp(
  store: MockStore,
  orgId: string,
  rawReason: string,
): SessionState {
  const isCeo =
    store.session.user.platform_role === "super_admin" ||
    Boolean(store.session.ceo_session_unlocked);
  if (!isCeo) {
    throw new VerticeApiError(
      "INVALID_STATE",
      403,
      "Modo Suporte Executivo é restrito ao Fundador & CEO · Vértice.",
    );
  }
  const reason = rawReason.trim();
  if (reason.length < 5) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe uma justificativa de suporte com pelo menos 5 caracteres.",
    );
  }
  const target = store.organizations.find((o) => o.id === orgId && o.deleted_at == null);
  if (!target) {
    throw new VerticeApiError("NOT_FOUND", 404, `Organização ${orgId} não encontrada.`);
  }
  if (!store.session.user.organization_ids.includes(orgId)) {
    store.session.user.organization_ids.push(orgId);
  }

  // Se havia outra sessão de suporte ativa em empresa diferente, registra o encerramento anterior
  if (
    store.session.support_session?.active &&
    store.session.support_session.organization_id !== target.id
  ) {
    appendAdminAudit(
      store,
      "support_mode_ended",
      store.session.support_session.organization_name,
      `Modo Suporte Executivo encerrado automaticamente ao alternar para ${target.name} (motivo anterior: "${store.session.support_session.reason}").`,
    );
  }

  const startedAt = new Date().toISOString();
  store.session.user.active_organization_id = target.id;
  store.session.support_session = {
    active: true,
    actor_name: CEO_DEMO_NAME,
    organization_id: target.id,
    organization_name: target.name,
    reason,
    started_at: startedAt,
  };

  appendAdminAudit(
    store,
    "support_mode_started",
    target.name,
    `Modo Suporte Executivo iniciado por ${CEO_DEMO_NAME}. Motivo: "${reason}".`,
  );

  touchSessionExpiry(store);
  return resolveSessionState(
    store.organizations,
    store.session,
    store.roles,
    store.members,
    store.org_security_settings,
  );
}

export function exitCeoSupportModeOp(store: MockStore): SessionState {
  const current = store.session.support_session;
  if (current?.active) {
    appendAdminAudit(
      store,
      "support_mode_ended",
      current.organization_name,
      `Modo Suporte Executivo encerrado por ${current.actor_name} em ${current.organization_name} (motivo: "${current.reason}").`,
    );
  }
  store.session.support_session = null;
  if (store.session.ceo_session_unlocked) {
    store.session.user.platform_role = "super_admin";
    store.session.user.role_id = "role_platform_super_admin";
    store.session.user.name = CEO_DEMO_NAME;
    store.session.user.email = CEO_DEMO_EMAIL;
    store.session.user.approval_ceiling_cents = null;
  }
  touchSessionExpiry(store);
  return resolveSessionState(
    store.organizations,
    store.session,
    store.roles,
    store.members,
    store.org_security_settings,
  );
}

export function resolveInviteTokenOp(store: MockStore, rawToken: string): InviteTokenResolution {
  const token = rawToken.trim();
  const lower = token.toLowerCase();

  if (!token) {
    return { status: "invalid", token: "" };
  }

  // Tokens de teste documentados para estados expirado e já utilizado
  if (
    lower === "expirado" ||
    lower === "expired" ||
    lower === "token-expirado" ||
    lower.includes("expirad") ||
    lower.includes("expired")
  ) {
    return { status: "expired", token };
  }

  if (
    lower === "usado" ||
    lower === "used" ||
    lower === "token-usado" ||
    lower === "aceito" ||
    lower.includes("usado") ||
    lower.includes("used")
  ) {
    return { status: "used", token };
  }

  // Procura convite real entre os colaboradores cadastrados no store
  const matchedMember = store.members.find(
    (m) => m.invite_token && m.invite_token.toLowerCase() === lower,
  );
  if (matchedMember) {
    const org = store.organizations.find((o) => o.id === matchedMember.organization_id);
    if (matchedMember.status === "active") {
      return {
        status: "used",
        token,
        ...(org
          ? { organization_id: org.id, organization_name: org.name, segment: org.segment }
          : {}),
        invited_email: matchedMember.email,
      };
    }
    if (matchedMember.status === "disabled") {
      return {
        status: "expired",
        token,
        ...(org
          ? { organization_id: org.id, organization_name: org.name, segment: org.segment }
          : {}),
        invited_email: matchedMember.email,
      };
    }
    return {
      status: "valid",
      token,
      organization_id: matchedMember.organization_id,
      organization_name: org?.name ?? "Organização Vértice",
      segment: org?.segment ?? "varejo",
      role: matchedMember.platform_role,
      role_name: matchedMember.role_name || PLATFORM_ROLE_LABELS[matchedMember.platform_role],
      approval_ceiling_cents: matchedMember.approval_ceiling_cents,
      invited_name: matchedMember.name,
      invited_email: matchedMember.email,
    };
  }

  // Tokens demonstrativos oficiais documentados para visualização rápida no protótipo
  const demoPresets: Record<
    string,
    { orgId: string; role: PlatformRole; email: string; name: string }
  > = {
    "demo-token": {
      orgId: DEFAULT_ORG_ID,
      role: "manager",
      email: "camila.nogueira@atlasvarejo.com.br",
      name: "Camila Nogueira",
    },
    "demo-prisma": {
      orgId: PRISMA_ORG_ID,
      role: "manager",
      email: "patricia.lima@prismacontabil.com.br",
      name: "Patrícia Lima",
    },
    "demo-vanguarda": {
      orgId: VANGUARDA_ORG_ID,
      role: "operator",
      email: "fernanda.rocha@vanguardab2b.com.br",
      name: "Fernanda Rocha",
    },
  };

  const preset = demoPresets[lower];
  if (preset) {
    const org = store.organizations.find((o) => o.id === preset.orgId);
    if (org) {
      return {
        status: "valid",
        token,
        organization_id: org.id,
        organization_name: org.name,
        segment: org.segment,
        role: preset.role,
        role_name: PLATFORM_ROLE_LABELS[preset.role],
        approval_ceiling_cents: ROLE_DEMO_META[preset.role].approvalCeilingCents,
        invited_name: preset.name,
        invited_email: preset.email,
      };
    }
  }

  return { status: "invalid", token };
}

export function acceptInviteDemoOp(
  store: MockStore,
  token: string,
  req: AcceptInviteRequest,
): SessionState {
  const resolution = resolveInviteTokenOp(store, token);
  if (resolution.status !== "valid" || !resolution.organization_id || !resolution.role) {
    throw new VerticeApiError(
      "INVALID_STATE",
      422,
      resolution.status === "expired"
        ? "Este convite expirou. Solicite um novo convite ao administrador da organização."
        : resolution.status === "used"
          ? "Este convite já foi aceito anteriormente. Faça login com suas credenciais."
          : "O token de convite informado é inválido ou não foi encontrado.",
    );
  }

  const trimmedName = req.name.trim();
  const trimmedEmail = req.email.trim().toLowerCase();
  if (trimmedName.length < 3) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe seu nome completo (mínimo 3 caracteres).",
    );
  }
  if (!EMAIL_RE.test(trimmedEmail)) {
    throw new VerticeApiError("VALIDATION_FAILED", 422, "Informe um e-mail corporativo válido.");
  }
  if (!req.password || !isPasswordStrong(req.password)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "A senha deve ter no mínimo 8 caracteres, contendo letras e números.",
      [
        {
          field: "password",
          message: "A senha deve ter no mínimo 8 caracteres, contendo letras e números.",
        },
      ],
    );
  }

  const lower = token.trim().toLowerCase();
  const matchedMember = store.members.find(
    (m) => m.invite_token && m.invite_token.toLowerCase() === lower,
  );
  if (matchedMember) {
    matchedMember.status = "active";
    matchedMember.name = trimmedName;
    matchedMember.email = trimmedEmail;
    matchedMember.last_active_at = new Date().toISOString();
  }

  const orgId = resolution.organization_id;
  if (!store.session.user.organization_ids.includes(orgId)) {
    store.session.user.organization_ids.push(orgId);
  }
  store.session.authenticated = true;
  store.session.ceo_session_unlocked = false;
  store.session.user.id =
    matchedMember?.id ?? `usr_invite_${trimmedEmail.replace(/[^a-z0-9]+/g, "_")}`;
  store.session.user.active_organization_id = orgId;
  store.session.user.name = trimmedName;
  store.session.user.email = trimmedEmail;
  store.session.user.platform_role = resolution.role;
  store.session.user.role_id =
    matchedMember?.role_id ??
    resolveRoleIdForOrg(store.roles, store.members, orgId, resolution.role, trimmedEmail);
  store.session.user.approval_ceiling_cents =
    resolution.approval_ceiling_cents ?? ROLE_DEMO_META[resolution.role].approvalCeilingCents;
  touchSessionExpiry(store);

  return resolveSessionState(
    store.organizations,
    store.session,
    store.roles,
    store.members,
    store.org_security_settings,
  );
}

/* ── Painel Executivo Vértice Multi-Tenant (Fundador & CEO · Kauã Marins) ─── */

const VALID_SEGMENTS = new Set<OrganizationSegment>([
  "varejo",
  "contabil",
  "comercial",
  "financeiro",
  "servicos",
]);
const VALID_PLANS = new Set<OrganizationPlan>(["starter", "growth", "enterprise"]);
const VALID_ORG_STATUSES = new Set<OrganizationStatus>(["active", "trial", "suspended"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function slugifyOrg(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function normalizeCnpj(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 14) return null;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

export function buildSeedSupportTickets(): SupportTicket[] {
  return [
    {
      id: "tkt_901",
      organization_id: DEFAULT_ORG_ID,
      organization_name: "Grupo Atlas Varejo",
      subject: "Timeout no gateway SAP MIRO (run_1040) exigindo verificação de reconciliação",
      severity: "high",
      status: "open",
      created_at: "2026-11-29T11:32:00Z",
    },
    {
      id: "tkt_902",
      organization_id: PRISMA_ORG_ID,
      organization_name: "Contabilidade Prisma Ltda.",
      subject: "Solicitação de habilitação do conector Omie ERP para clientes de BPO contábil",
      severity: "medium",
      status: "in_progress",
      created_at: "2026-11-28T16:15:00Z",
    },
    {
      id: "tkt_903",
      organization_id: VANGUARDA_ORG_ID,
      organization_name: "Vanguarda Comercial B2B",
      subject: "Dúvida sobre renovação de escopos OAuth no WhatsApp Business durante Trial",
      severity: "low",
      status: "open",
      created_at: "2026-11-28T10:40:00Z",
    },
    {
      id: "tkt_904",
      organization_id: DEFAULT_ORG_ID,
      organization_name: "Grupo Atlas Varejo",
      subject: "Revisão de cota mensal de execuções para pico de fechamento de novembro",
      severity: "medium",
      status: "resolved",
      created_at: "2026-11-25T14:05:00Z",
    },
  ];
}

export function buildSeedAdminAuditLogs(): AdminAuditLogEntry[] {
  return [
    {
      id: "aud_seed_001",
      at: "2026-11-28T18:10:00Z",
      actor: CEO_DEMO_NAME,
      action_kind: "org_updated",
      target_label: "Grupo Atlas Varejo",
      summary:
        "Orçamento de IA validado em R$ 15.000,00/mês e limite de 25.000 execuções (Enterprise).",
    },
    {
      id: "aud_seed_002",
      at: "2026-11-27T14:22:00Z",
      actor: CEO_DEMO_NAME,
      action_kind: "connector_availability_updated",
      target_label: "SAP S/4HANA",
      summary: "Conector mantido como Demonstrativo global para tenants Enterprise e Growth.",
    },
    {
      id: "aud_seed_003",
      at: "2026-11-25T15:00:00Z",
      actor: CEO_DEMO_NAME,
      action_kind: "ticket_resolved",
      target_label: "tkt_904 · Grupo Atlas Varejo",
      summary:
        "Chamado de revisão de cota concluído com orientação sobre alertas preventivos em 80%.",
    },
  ];
}

function appendAdminAudit(
  store: MockStore,
  actionKind: AdminAuditLogEntry["action_kind"],
  targetLabel: string,
  summary: string,
): void {
  store.admin_audit_logs.unshift({
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    actor: store.session.user.name || CEO_DEMO_NAME,
    action_kind: actionKind,
    target_label: targetLabel,
    summary,
  });
}

export function getPlatformOverviewOp(store: MockStore): PlatformOverviewMetrics {
  let active = 0;
  let trial = 0;
  let suspended = 0;
  let totalRuns30d = 0;
  let totalAiSpendCents = 0;

  const activeOrgs = store.organizations.filter((org) => org.deleted_at == null);
  for (const org of activeOrgs) {
    if (org.status === "active") active += 1;
    else if (org.status === "trial") trial += 1;
    else if (org.status === "suspended") suspended += 1;

    const totals = computeQuotaTotalsForOrg(store, org.id);
    totalRuns30d += Math.trunc(totals.runsUsed);
    totalAiSpendCents += Math.trunc(totals.aiSpendCents);
  }

  const openReconciliationsGlobal = store.external_ops.filter(
    (op) => op.status === "uncertain",
  ).length;
  const openSupportTickets = store.support_tickets.filter(
    (tkt) => tkt.status !== "resolved",
  ).length;

  return {
    total_organizations: activeOrgs.length,
    active_organizations: active,
    trial_organizations: trial,
    suspended_organizations: suspended,
    total_runs_30d: totalRuns30d,
    total_ai_spend_cents: totalAiSpendCents,
    open_reconciliations_global: openReconciliationsGlobal,
    open_support_tickets: openSupportTickets,
  };
}

export function getPlatformAdminDetailsOp(store: MockStore): PlatformAdminDetails {
  const orgNameById = new Map(store.organizations.map((o) => [o.id, o.name]));
  const activeOrgs = store.organizations.filter((org) => org.deleted_at == null);

  const orgUsage: OrganizationAdminUsageRow[] = activeOrgs.map((org) => {
    const totals = computeQuotaTotalsForOrg(store, org.id);
    const orgRuns = store.runs.filter((r) => (r.organization_id ?? DEFAULT_ORG_ID) === org.id);
    const failedRuns = orgRuns.filter(
      (r) =>
        r.status === "failed" || r.status === "expired" || r.status === "requires_reconciliation",
    ).length;
    const totalRuns = orgRuns.length;
    const errorRateTenths =
      totalRuns > 0
        ? Number((BigInt(failedRuns) * 1000n + BigInt(totalRuns) / 2n) / BigInt(totalRuns))
        : 0;
    const activeMembers = store.members.filter(
      (m) => m.organization_id === org.id && m.status === "active",
    ).length;
    const activeWorkflows = store.workflows.filter(
      (w) =>
        (w.organization_id ?? DEFAULT_ORG_ID) === org.id &&
        w.deleted_at == null &&
        (w.status === "shadow" || w.status === "published"),
    ).length;
    const openReconciliations = store.external_ops.filter(
      (op) => (op.organization_id ?? DEFAULT_ORG_ID) === org.id && op.status === "uncertain",
    ).length;

    return {
      organization_id: org.id,
      runs_30d: Math.trunc(totals.runsUsed),
      ai_spend_cents: Math.trunc(totals.aiSpendCents),
      active_members: activeMembers,
      active_workflows: activeWorkflows,
      failed_runs: failedRuns,
      total_runs: totalRuns,
      error_rate_tenths: errorRateTenths,
      open_reconciliations: openReconciliations,
    };
  });

  // Empresas distintas por conector com ao menos 1 conexão não desativada
  const orgSetsByConnector = new Map<string, Set<string>>();
  for (const conn of store.connections) {
    if (conn.status === "disabled") continue;
    const set = orgSetsByConnector.get(conn.connector_slug) ?? new Set<string>();
    set.add(conn.organization_id);
    orgSetsByConnector.set(conn.connector_slug, set);
  }
  const connectorActiveOrgs: Record<string, number> = {};
  for (const [slug, orgSet] of orgSetsByConnector.entries()) {
    connectorActiveOrgs[slug] = orgSet.size;
  }

  const openReconciliations: GlobalReconciliationSummary[] = store.external_ops
    .filter((op) => op.status === "uncertain")
    .map((op) => {
      const orgId = op.organization_id ?? DEFAULT_ORG_ID;
      return {
        external_op_id: op.id,
        run_id: op.run_id,
        organization_id: orgId,
        organization_name: orgNameById.get(orgId) ?? orgId,
        workflow_code: op.workflow_code,
        target_system: op.target_system,
        operation_label: op.operation_label,
        amount_cents: op.amount_cents,
        dispatched_at: op.dispatched_at,
        failure_reason: op.failure_reason,
      };
    })
    .sort((a, b) => Date.parse(b.dispatched_at) - Date.parse(a.dispatched_at));

  const auditLogs = [...store.admin_audit_logs].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return cloneValue({
    org_usage: orgUsage,
    connector_active_orgs: connectorActiveOrgs,
    open_reconciliations: openReconciliations,
    audit_logs: auditLogs,
  });
}

export function createOrganizationOp(
  store: MockStore,
  req: CreateOrganizationRequest,
): OrganizationSummary {
  const name = req.name.trim();
  if (name.length < 3) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe a razão social ou nome fantasia da empresa (mínimo 3 caracteres).",
    );
  }

  const cleanSlug = slugifyOrg(req.slug.trim() || name);
  if (cleanSlug.length < 2) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe um identificador (slug) válido para a organização.",
    );
  }
  if (store.organizations.some((o) => o.slug === cleanSlug)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Já existe uma empresa cadastrada com o slug "${cleanSlug}".`,
    );
  }

  if (!VALID_SEGMENTS.has(req.segment)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Segmento inválido: "${String(req.segment)}".`,
    );
  }

  const formattedCnpj = normalizeCnpj(req.cnpj);
  if (!formattedCnpj) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe um CNPJ válido com 14 dígitos (ex.: 12.345.678/0001-90).",
    );
  }

  if (!VALID_PLANS.has(req.plan)) {
    throw new VerticeApiError("VALIDATION_FAILED", 422, `Plano inválido: "${String(req.plan)}".`);
  }

  const adminName = req.admin_name.trim();
  if (adminName.length < 3) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe o nome completo do administrador inicial (mínimo 3 caracteres).",
    );
  }

  const adminEmail = req.admin_email.trim().toLowerCase();
  if (!EMAIL_RE.test(adminEmail)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe um e-mail corporativo válido para o administrador inicial.",
    );
  }

  if (!Number.isInteger(req.monthly_run_limit) || req.monthly_run_limit <= 0) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "O limite mensal de execuções deve ser um número inteiro maior que zero.",
    );
  }

  if (!Number.isInteger(req.monthly_ai_budget_cents) || req.monthly_ai_budget_cents < 0) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "O orçamento mensal de IA deve ser um valor inteiro em centavos >= 0.",
    );
  }

  const now = new Date().toISOString();
  const basePrefix = cleanSlug.replace(/-/g, "_");
  let orgId = `org_${basePrefix}`;
  let suffix = 2;
  while (store.organizations.some((o) => o.id === orgId)) {
    orgId = `org_${basePrefix}_${suffix}`;
    suffix += 1;
  }

  const createdOrg: OrganizationSummary = {
    id: orgId,
    slug: cleanSlug,
    name,
    segment: req.segment,
    cnpj: formattedCnpj,
    status: "active",
    plan: req.plan,
    monthly_run_limit: req.monthly_run_limit,
    monthly_ai_budget_cents: req.monthly_ai_budget_cents,
    created_at: now,
  };
  createdOrg.entitlements = buildDefaultEntitlementsForOrg(createdOrg);
  store.organizations.push(createdOrg);

  // 1. Papéis RBAC de sistema da nova organização
  const systemRoles = buildSystemRolesForOrg(orgId, basePrefix);
  store.roles.push(...systemRoles);
  const orgAdminRole = systemRoles.find((r) => r.base_role === "org_admin")!;

  // 2. Primeiro colaborador `org_admin`
  const adminMemberId = `mem_${basePrefix}_001`;

  // 3. Departamentos padrão conforme o segmento escolhido
  const deptTemplates = SEGMENT_DEFAULT_DEPARTMENTS[req.segment];
  const createdDepartments: DepartmentEntity[] = deptTemplates.map((tpl) => ({
    id: `dept_${basePrefix}_${tpl.slug}`,
    organization_id: orgId,
    slug: tpl.slug,
    name: tpl.name,
    color_hint: tpl.color_hint,
    manager_member_id: adminMemberId,
  }));
  store.departments.push(...createdDepartments);

  const adminMember: OrganizationMember = {
    id: adminMemberId,
    organization_id: orgId,
    name: adminName,
    email: adminEmail,
    role_id: orgAdminRole.id,
    role_name: orgAdminRole.name,
    platform_role: "org_admin",
    department_ids: createdDepartments.map((d) => d.id),
    team_ids: [],
    approval_ceiling_cents: null,
    delegate_member_id: null,
    status: "active",
    mfa_enabled: true,
    last_active_at: now,
  };
  store.members.push(adminMember);

  // 4. Segurança organizacional, provedores BYOK limpos e série de atividade zerada
  const emailDomain = adminEmail.split("@")[1] ?? `${cleanSlug}.com.br`;
  store.org_security_settings[orgId] = {
    organization_id: orgId,
    sod_enforced: false,
    mfa_policy: "admins_only",
    sso_enabled: false,
    sso_provider: "none",
    sso_domain: emailDomain,
    session_timeout_minutes: 480,
  };
  store.activity_by_org[orgId] = [];

  const aiSeed = buildDefaultAiDataForNewOrg(orgId, basePrefix, req.monthly_ai_budget_cents);
  store.ai_providers.push(...aiSeed.providers);
  store.ai_fallback_policies[orgId] = aiSeed.fallbackPolicy;

  // 5. Disponibilizar imediatamente no seletor de organização da sessão ativa
  if (!store.session.user.organization_ids.includes(orgId)) {
    store.session.user.organization_ids.push(orgId);
  }

  appendAdminAudit(
    store,
    "org_created",
    createdOrg.name,
    `Nova empresa cadastrada (${ORGANIZATION_PLAN_LABELS[createdOrg.plan]}, ${createdDepartments.length} departamentos padrão, admin ${adminEmail}).`,
  );

  return cloneValue(createdOrg);
}

export function updateOrganizationAdminOp(
  store: MockStore,
  orgId: string,
  req: UpdateOrganizationAdminRequest,
): OrganizationSummary {
  const org = store.organizations.find((o) => o.id === orgId && o.deleted_at == null);
  if (!org) {
    throw new VerticeApiError("NOT_FOUND", 404, `Organização "${orgId}" não encontrada.`);
  }

  if (req.status !== undefined && !VALID_ORG_STATUSES.has(req.status)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Status organizacional inválido: "${String(req.status)}".`,
    );
  }
  if (req.plan !== undefined && !VALID_PLANS.has(req.plan)) {
    throw new VerticeApiError("VALIDATION_FAILED", 422, `Plano inválido: "${String(req.plan)}".`);
  }
  if (
    req.monthly_run_limit !== undefined &&
    (!Number.isInteger(req.monthly_run_limit) || req.monthly_run_limit <= 0)
  ) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "O limite mensal de execuções deve ser um número inteiro maior que zero.",
    );
  }
  if (
    req.monthly_ai_budget_cents !== undefined &&
    (!Number.isInteger(req.monthly_ai_budget_cents) || req.monthly_ai_budget_cents < 0)
  ) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "O orçamento mensal de IA deve ser um valor inteiro em centavos >= 0.",
    );
  }

  const prevStatus = org.status;
  const changes: string[] = [];

  if (req.status !== undefined && req.status !== org.status) {
    org.status = req.status;
    changes.push(`status: ${ORGANIZATION_STATUS_LABELS[org.status]}`);
  }
  if (req.plan !== undefined && req.plan !== org.plan) {
    org.plan = req.plan;
    changes.push(`plano: ${ORGANIZATION_PLAN_LABELS[org.plan]}`);
  }
  if (req.monthly_run_limit !== undefined && req.monthly_run_limit !== org.monthly_run_limit) {
    org.monthly_run_limit = req.monthly_run_limit;
    if (org.entitlements) {
      org.entitlements.monthly_run_limit = req.monthly_run_limit;
      org.entitlements.updated_at = new Date().toISOString();
    }
    changes.push(`limite: ${org.monthly_run_limit.toLocaleString("pt-BR")} execuções/mês`);
  }
  if (
    req.monthly_ai_budget_cents !== undefined &&
    req.monthly_ai_budget_cents !== org.monthly_ai_budget_cents
  ) {
    org.monthly_ai_budget_cents = req.monthly_ai_budget_cents;
    if (org.entitlements) {
      org.entitlements.monthly_ai_budget_cents = req.monthly_ai_budget_cents;
      org.entitlements.updated_at = new Date().toISOString();
    }
    changes.push(`orçamento IA: ${formatCentsBRL(org.monthly_ai_budget_cents)}`);
  }

  if (changes.length > 0) {
    const kind: AdminAuditLogEntry["action_kind"] =
      req.status === "suspended" && prevStatus !== "suspended"
        ? "org_suspended"
        : prevStatus === "suspended" && req.status === "active"
          ? "org_reactivated"
          : "org_updated";
    appendAdminAudit(store, kind, org.name, `Configuração atualizada (${changes.join(" · ")}).`);
  }

  return cloneValue(org);
}

export function listGlobalSupportTicketsOp(store: MockStore): SupportTicket[] {
  const rank: Record<SupportTicket["status"], number> = {
    open: 0,
    in_progress: 1,
    resolved: 2,
  };
  const sevRank: Record<SupportTicket["severity"], number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  const sorted = [...store.support_tickets].sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      sevRank[a.severity] - sevRank[b.severity] ||
      Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  return cloneValue(sorted);
}

export function resolveSupportTicketDemoOp(
  store: MockStore,
  ticketId: string,
  nextStatus: "in_progress" | "resolved" = "resolved",
): SupportTicket {
  const ticket = store.support_tickets.find((t) => t.id === ticketId);
  if (!ticket) {
    throw new VerticeApiError("NOT_FOUND", 404, `Chamado "${ticketId}" não encontrado.`);
  }
  if (nextStatus !== "in_progress" && nextStatus !== "resolved") {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Status de chamado inválido: "${String(nextStatus)}".`,
    );
  }
  ticket.status = nextStatus;

  appendAdminAudit(
    store,
    nextStatus === "resolved" ? "ticket_resolved" : "ticket_assumed",
    `${ticket.id} · ${ticket.organization_name}`,
    nextStatus === "resolved"
      ? `Chamado resolvido: "${ticket.subject}".`
      : `Chamado assumido para atendimento: "${ticket.subject}".`,
  );

  return cloneValue(ticket);
}

/* ── Cotas Operacionais (Entitlements) & Revisão de Capacidade (LV-19, Sem CPQ) ── */

const VALID_ENABLED_MODULES = new Set<EnabledPlatformModule>([
  "core_governance",
  "enterprise_security_sso",
  "freeze_windows_sod",
  "on_prem_gateway",
  "mcp_connectors",
]);

const VALID_AI_BILLING_MODES = new Set<AiBillingMode>(["byok", "managed_quota"]);

export function requestCapacityRevisionOp(
  store: MockStore,
  req: CreateCapacityRevisionRequest,
): CapacityRevisionRequest {
  const fieldErrors: FieldValidationError[] = [];
  const notes = req.notes.trim();
  if (notes.length < 5) {
    fieldErrors.push({
      field: "notes",
      message: "Descreva a necessidade operacional com pelo menos 5 caracteres.",
      code: "MIN_LENGTH",
    });
  }
  if (
    req.requested_monthly_runs !== undefined &&
    (!Number.isInteger(req.requested_monthly_runs) || req.requested_monthly_runs <= 0)
  ) {
    fieldErrors.push({
      field: "requested_monthly_runs",
      message: "O volume mensal solicitado deve ser um inteiro maior que zero.",
      code: "INVALID_INTEGER",
    });
  }
  if (
    req.requested_max_agents !== undefined &&
    (!Number.isInteger(req.requested_max_agents) || req.requested_max_agents <= 0)
  ) {
    fieldErrors.push({
      field: "requested_max_agents",
      message: "O limite de agentes ativos deve ser um inteiro maior que zero.",
      code: "INVALID_INTEGER",
    });
  }
  if (
    req.requested_max_flows !== undefined &&
    (!Number.isInteger(req.requested_max_flows) || req.requested_max_flows <= 0)
  ) {
    fieldErrors.push({
      field: "requested_max_flows",
      message: "O limite de fluxos ativos deve ser um inteiro maior que zero.",
      code: "INVALID_INTEGER",
    });
  }
  if (req.requested_modules !== undefined) {
    for (const mod of req.requested_modules) {
      if (!VALID_ENABLED_MODULES.has(mod)) {
        fieldErrors.push({
          field: "requested_modules",
          message: `Módulo desconhecido: "${String(mod)}".`,
          code: "INVALID_ENUM",
        });
      }
    }
  }
  if (fieldErrors.length > 0) {
    throw new VerticeApiError("VALIDATION_FAILED", 422, fieldErrors[0]!.message, fieldErrors);
  }

  const activeOrgId = store.session.user.active_organization_id || DEFAULT_ORG_ID;
  const created: CapacityRevisionRequest = {
    id: `caprev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    organization_id: activeOrgId,
    ...(req.requested_monthly_runs !== undefined
      ? { requested_monthly_runs: req.requested_monthly_runs }
      : {}),
    ...(req.requested_max_agents !== undefined
      ? { requested_max_agents: req.requested_max_agents }
      : {}),
    ...(req.requested_max_flows !== undefined
      ? { requested_max_flows: req.requested_max_flows }
      : {}),
    ...(req.requested_modules && req.requested_modules.length > 0
      ? { requested_modules: [...new Set(req.requested_modules)] }
      : {}),
    notes,
    status: "requested",
    created_at: new Date().toISOString(),
  };

  store.capacity_revision_requests.unshift(created);
  return cloneValue(created);
}

export function listCapacityRevisionRequestsOp(
  store: MockStore,
  orgId?: string,
): CapacityRevisionRequest[] {
  const targetOrgId = orgId ?? (store.session.user.active_organization_id || DEFAULT_ORG_ID);
  const filtered = store.capacity_revision_requests.filter(
    (item) => item.organization_id === targetOrgId,
  );
  filtered.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return cloneValue(filtered);
}

export function updateOrganizationEntitlementsOp(
  store: MockStore,
  orgId: string,
  req: UpdateOrganizationEntitlementsRequest,
): OrganizationEntitlements {
  const org = store.organizations.find((o) => o.id === orgId && o.deleted_at == null);
  if (!org) {
    throw new VerticeApiError("NOT_FOUND", 404, `Organização "${orgId}" não encontrada.`);
  }

  const fieldErrors: FieldValidationError[] = [];
  if (
    req.monthly_run_limit !== undefined &&
    (!Number.isInteger(req.monthly_run_limit) || req.monthly_run_limit <= 0)
  ) {
    fieldErrors.push({
      field: "monthly_run_limit",
      message: "O limite mensal de execuções deve ser um inteiro maior que zero.",
      code: "INVALID_INTEGER",
    });
  }
  if (
    req.max_active_agents !== undefined &&
    (!Number.isInteger(req.max_active_agents) || req.max_active_agents <= 0)
  ) {
    fieldErrors.push({
      field: "max_active_agents",
      message: "O máximo de agentes ativos deve ser um inteiro maior que zero.",
      code: "INVALID_INTEGER",
    });
  }
  if (
    req.max_active_flows !== undefined &&
    (!Number.isInteger(req.max_active_flows) || req.max_active_flows <= 0)
  ) {
    fieldErrors.push({
      field: "max_active_flows",
      message: "O máximo de fluxos ativos deve ser um inteiro maior que zero.",
      code: "INVALID_INTEGER",
    });
  }
  if (
    req.monthly_ai_budget_cents !== undefined &&
    (!Number.isInteger(req.monthly_ai_budget_cents) || req.monthly_ai_budget_cents < 0)
  ) {
    fieldErrors.push({
      field: "monthly_ai_budget_cents",
      message: "O teto técnico mensal de IA deve ser um inteiro em centavos >= 0.",
      code: "INVALID_INTEGER",
    });
  }
  if (req.ai_billing_mode !== undefined && !VALID_AI_BILLING_MODES.has(req.ai_billing_mode)) {
    fieldErrors.push({
      field: "ai_billing_mode",
      message: `Modo de controle de IA inválido: "${String(req.ai_billing_mode)}".`,
      code: "INVALID_ENUM",
    });
  }
  if (req.enabled_modules !== undefined) {
    for (const mod of req.enabled_modules) {
      if (!VALID_ENABLED_MODULES.has(mod)) {
        fieldErrors.push({
          field: "enabled_modules",
          message: `Módulo inválido: "${String(mod)}".`,
          code: "INVALID_ENUM",
        });
      }
    }
  }
  if (fieldErrors.length > 0) {
    throw new VerticeApiError("VALIDATION_FAILED", 422, fieldErrors[0]!.message, fieldErrors);
  }

  const current = org.entitlements ?? buildDefaultEntitlementsForOrg(org);
  const now = new Date().toISOString();
  const nextExternalRef =
    req.external_contract_ref !== undefined
      ? req.external_contract_ref.trim()
      : (current.external_contract_ref ?? "");
  const next: OrganizationEntitlements = {
    contract_label: req.contract_label?.trim() || current.contract_label,
    ...(nextExternalRef ? { external_contract_ref: nextExternalRef } : {}),
    monthly_run_limit: req.monthly_run_limit ?? current.monthly_run_limit,
    max_active_agents: req.max_active_agents ?? current.max_active_agents,
    max_active_flows: req.max_active_flows ?? current.max_active_flows,
    ai_billing_mode: req.ai_billing_mode ?? current.ai_billing_mode,
    monthly_ai_budget_cents: req.monthly_ai_budget_cents ?? current.monthly_ai_budget_cents,
    enabled_modules: req.enabled_modules
      ? [...new Set(req.enabled_modules)]
      : [...current.enabled_modules],
    updated_at: now,
  };

  org.entitlements = next;
  org.monthly_run_limit = next.monthly_run_limit;
  org.monthly_ai_budget_cents = next.monthly_ai_budget_cents;

  for (const revReq of store.capacity_revision_requests) {
    if (
      revReq.organization_id === orgId &&
      (revReq.status === "requested" || revReq.status === "in_review")
    ) {
      revReq.status = "applied";
    }
  }

  appendAdminAudit(
    store,
    "org_entitlements_updated",
    org.name,
    `Cotas operacionais atualizadas: ${next.monthly_run_limit.toLocaleString("pt-BR")} exec./mês, ${next.max_active_agents} agentes, ${next.max_active_flows} fluxos, teto técnico IA ${formatCentsBRL(next.monthly_ai_budget_cents)}.`,
  );

  return cloneValue(next);
}

export function deleteOrganizationOp(store: MockStore, organizationId: string): DeletionResult {
  const org = store.organizations.find((o) => o.id === organizationId && o.deleted_at == null);
  if (!org) {
    throw new VerticeApiError("NOT_FOUND", 404, `Organização "${organizationId}" não encontrada.`);
  }

  const remainingOrgs = store.organizations.filter((o) => o.deleted_at == null && o.id !== org.id);
  const hasAnotherActiveOrg = remainingOrgs.some((o) => o.status === "active");

  if (remainingOrgs.length === 0 || (org.status === "active" && !hasAnotherActiveOrg)) {
    throw new VerticeApiError(
      "DEPENDENCY_CONFLICT",
      409,
      "Não é possível excluir a última empresa ativa da plataforma.",
      [],
      undefined,
      {
        blocking_dependencies: [
          {
            id: org.id,
            label: `${org.name} (Última empresa ativa da plataforma)`,
            type: "last_active_organization",
          },
        ],
      },
    );
  }

  const now = new Date().toISOString();
  org.deleted_at = now;

  store.session.user.organization_ids = store.session.user.organization_ids.filter(
    (id) => id !== org.id,
  );
  if (store.session.support_session?.organization_id === org.id) {
    store.session.support_session = null;
  }

  if (store.session.user.active_organization_id === org.id) {
    const nextOrg = remainingOrgs.find((o) => o.status === "active") ?? remainingOrgs[0]!;
    store.session.user.active_organization_id = nextOrg.id;
    if (!store.session.user.organization_ids.includes(nextOrg.id)) {
      store.session.user.organization_ids.push(nextOrg.id);
    }
    store.session.user.role_id = resolveRoleIdForOrg(
      store.roles,
      store.members,
      nextOrg.id,
      store.session.user.platform_role,
      store.session.user.email,
    );
  }

  appendAdminAudit(
    store,
    "org_suspended",
    org.name,
    `Organização "${org.name}" excluída via soft delete (histórico e auditoria preservados).`,
  );

  return {
    id: org.id,
    deletion_mode: "soft",
    deleted_at: now,
  };
}
