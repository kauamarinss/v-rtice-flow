import * as z from "zod";
import type {
  AcceptInviteRequest,
  AiBillingMode,
  AnonymousSession,
  AuthenticatedSession,
  ConfirmMfaEnrollmentRequest,
  ConfirmMfaEnrollmentResult,
  CreateOrganizationRequest,
  DisableMfaRequest,
  DiscoverSsoRequest,
  EnabledPlatformModule,
  InviteTokenResolution,
  InviteTokenStatus,
  LoginResult,
  MfaEnrollment,
  NotificationPreferences,
  OrganizationEntitlements,
  OrganizationPlan,
  OrganizationSegment,
  OrganizationStatus,
  OrganizationSummary,
  SessionState,
  SessionUser,
  SsoDiscoveryResult,
  StartSsoRequest,
  StartSsoResult,
  SupportSessionState,
  UpdateMyProfileRequest,
  UpdateOrganizationAdminRequest,
  UpdateOrganizationEntitlementsRequest,
  UserProfile,
  VerifyMfaChallengeRequest,
} from "@/types/verticeApi";
import { isRecoveryCode, isTotpCode, MFA_RECOVERY_CODES_COUNT } from "@/domain/mfa";
import { intCentsSchema, isoDateTimeSchema, platformRoleSchema } from "./common";
import { ssoProviderSchema } from "./permissions";

export const enabledPlatformModuleSchema = z
  .enum([
    "core_governance",
    "enterprise_security_sso",
    "freeze_windows_sod",
    "on_prem_gateway",
    "mcp_connectors",
  ])
  .meta({ id: "EnabledPlatformModule" }) satisfies z.ZodType<EnabledPlatformModule>;

export const aiBillingModeSchema = z
  .enum(["byok", "managed_quota"])
  .meta({ id: "AiBillingMode" }) satisfies z.ZodType<AiBillingMode>;

export const organizationEntitlementsSchema = z
  .object({
    contract_label: z.string(),
    external_contract_ref: z.string().exactOptional(),
    monthly_run_limit: z.number().int(),
    max_active_agents: z.number().int(),
    max_active_flows: z.number().int(),
    ai_billing_mode: aiBillingModeSchema,
    monthly_ai_budget_cents: intCentsSchema,
    enabled_modules: z.array(enabledPlatformModuleSchema),
    updated_at: z.string(),
  })
  .meta({ id: "OrganizationEntitlements" }) satisfies z.ZodType<OrganizationEntitlements>;

export const organizationSegmentSchema = z
  .enum(["varejo", "contabil", "comercial", "financeiro", "servicos"])
  .meta({ id: "OrganizationSegment" }) satisfies z.ZodType<OrganizationSegment>;

export const organizationStatusSchema = z
  .enum(["active", "trial", "suspended"])
  .meta({ id: "OrganizationStatus" }) satisfies z.ZodType<OrganizationStatus>;

export const organizationPlanSchema = z
  .enum(["starter", "growth", "enterprise"])
  .meta({ id: "OrganizationPlan" }) satisfies z.ZodType<OrganizationPlan>;

export const organizationSummarySchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    segment: organizationSegmentSchema,
    cnpj: z.string(),
    status: organizationStatusSchema,
    plan: organizationPlanSchema,
    monthly_run_limit: z.number().int(),
    monthly_ai_budget_cents: intCentsSchema,
    entitlements: organizationEntitlementsSchema.exactOptional(),
    created_at: z.string(),
    deleted_at: z.string().nullable().exactOptional(),
  })
  .meta({ id: "OrganizationSummary" }) satisfies z.ZodType<OrganizationSummary>;

export const organizationSummaryListSchema = z.array(organizationSummarySchema) satisfies z.ZodType<
  OrganizationSummary[]
>;

const sessionUserSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    role_id: z.string(),
    platform_role: platformRoleSchema,
    approval_ceiling_cents: intCentsSchema.nullable(),
    organization_ids: z.array(z.string()),
    active_organization_id: z.string(),
    department_ids: z.array(z.string()),
  })
  .meta({ id: "SessionUser" }) satisfies z.ZodType<SessionUser>;

const supportSessionStateSchema = z
  .object({
    active: z.boolean(),
    actor_name: z.string(),
    organization_id: z.string(),
    organization_name: z.string(),
    reason: z.string(),
    started_at: z.string(),
  })
  .meta({ id: "SupportSessionState" }) satisfies z.ZodType<SupportSessionState>;

export const authenticatedSessionSchema = z
  .object({
    authenticated: z.literal(true),
    expires_at: isoDateTimeSchema,
    ceo_session_unlocked: z.boolean().exactOptional(),
    support_session: supportSessionStateSchema.nullable().exactOptional(),
    user: sessionUserSchema,
    active_organization: organizationSummarySchema,
    available_organizations: z.array(organizationSummarySchema),
  })
  .meta({ id: "AuthenticatedSession" }) satisfies z.ZodType<AuthenticatedSession>;

const anonymousSessionSchema = z
  .object({
    authenticated: z.literal(false),
  })
  .meta({ id: "AnonymousSession" }) satisfies z.ZodType<AnonymousSession>;

export const sessionStateSchema = z
  .discriminatedUnion("authenticated", [authenticatedSessionSchema, anonymousSessionSchema])
  .meta({ id: "SessionState" }) satisfies z.ZodType<SessionState>;

export const userProfileSchema = z
  .object({
    display_name: z.string(),
    job_title: z.string(),
    mfa_enrolled: z.boolean(),
  })
  .meta({ id: "UserProfile" }) satisfies z.ZodType<UserProfile>;

export const updateMyProfileRequestSchema = z.object({
  display_name: z.string().exactOptional(),
  job_title: z.string().exactOptional(),
}) satisfies z.ZodType<UpdateMyProfileRequest>;

export const notificationPreferencesSchema = z
  .object({
    sla_email: z.boolean(),
    reconciliation_immediate: z.boolean(),
    daily_digest: z.boolean(),
  })
  .meta({ id: "NotificationPreferences" }) satisfies z.ZodType<NotificationPreferences>;

export const switchOrganizationRequestSchema = z.object({
  organization_id: z.string(),
}) satisfies z.ZodType<{ organization_id: string }>;

export const enterCeoSupportModeRequestSchema = z.object({
  organization_id: z.string(),
  reason: z.string(),
}) satisfies z.ZodType<{ organization_id: string; reason: string }>;

export const loginRequestSchema = z.object({
  email: z.string(),
  password: z.string(),
}) satisfies z.ZodType<{ email: string; password: string }>;

export const loginResultSchema = z
  .discriminatedUnion("status", [
    z.object({
      status: z.literal("authenticated"),
      session: authenticatedSessionSchema,
    }),
    z.object({
      status: z.literal("mfa_required"),
      challenge_id: z.string().min(1),
      methods: z.array(z.literal("totp")).min(1),
      expires_at: isoDateTimeSchema,
    }),
    z.object({
      status: z.literal("mfa_enrollment_required"),
      session: authenticatedSessionSchema,
    }),
  ])
  .meta({ id: "LoginResult" }) satisfies z.ZodType<LoginResult>;

export const verifyMfaChallengeRequestSchema = z.object({
  challenge_id: z.string().min(1),
  code: z.string().refine((value) => isTotpCode(value) || isRecoveryCode(value), {
    message: "Código deve ser TOTP de 6 dígitos ou código de recuperação XXXX-XXXX.",
  }),
}) satisfies z.ZodType<VerifyMfaChallengeRequest>;

export const mfaEnrollmentSchema = z
  .object({
    otpauth_uri: z.string().min(1),
    secret_preview: z.string().min(1),
    expires_at: isoDateTimeSchema,
  })
  .meta({ id: "MfaEnrollment" }) satisfies z.ZodType<MfaEnrollment>;

export const confirmMfaEnrollmentRequestSchema = z.object({
  code: z.string(),
}) satisfies z.ZodType<ConfirmMfaEnrollmentRequest>;

export const confirmMfaEnrollmentResultSchema = z
  .object({
    profile: userProfileSchema,
    recovery_codes: z
      .array(
        z.string().refine((value) => isRecoveryCode(value), {
          message: "Código de recuperação deve seguir o formato XXXX-XXXX.",
        }),
      )
      .length(MFA_RECOVERY_CODES_COUNT),
  })
  .meta({ id: "ConfirmMfaEnrollmentResult" }) satisfies z.ZodType<ConfirmMfaEnrollmentResult>;

export const disableMfaRequestSchema = z.object({
  code: z.string(),
}) satisfies z.ZodType<DisableMfaRequest>;

export const discoverSsoRequestSchema = z.object({
  email: z.string(),
}) satisfies z.ZodType<DiscoverSsoRequest>;

export const ssoDiscoveryResultSchema = z
  .object({
    sso_enabled: z.boolean(),
    provider: ssoProviderSchema.exactOptional(),
    organization_name: z.string().min(1).exactOptional(),
  })
  .meta({ id: "SsoDiscoveryResult" }) satisfies z.ZodType<SsoDiscoveryResult>;

export const startSsoRequestSchema = z.object({
  email: z.string(),
  redirect: z.string().exactOptional(),
}) satisfies z.ZodType<StartSsoRequest>;

export const startSsoResultSchema = z
  .object({
    authorization_url: z.string().min(1),
  })
  .meta({ id: "StartSsoResult" }) satisfies z.ZodType<StartSsoResult>;

export const requestPasswordResetRequestSchema = z.object({
  email: z.string(),
}) satisfies z.ZodType<{ email: string }>;

export const confirmPasswordResetRequestSchema = z.object({
  token: z.string(),
  new_password: z.string(),
}) satisfies z.ZodType<{ token: string; new_password: string }>;

export const inviteTokenStatusSchema = z
  .enum(["valid", "invalid", "expired", "used"])
  .meta({ id: "InviteTokenStatus" }) satisfies z.ZodType<InviteTokenStatus>;

export const inviteTokenResolutionSchema = z
  .object({
    status: inviteTokenStatusSchema,
    token: z.string(),
    organization_id: z.string().exactOptional(),
    organization_name: z.string().exactOptional(),
    segment: organizationSegmentSchema.exactOptional(),
    role: platformRoleSchema.exactOptional(),
    role_name: z.string().exactOptional(),
    approval_ceiling_cents: intCentsSchema.nullable().exactOptional(),
    invited_name: z.string().exactOptional(),
    invited_email: z.string().exactOptional(),
  })
  .meta({ id: "InviteTokenResolution" }) satisfies z.ZodType<InviteTokenResolution>;

export const acceptInviteRequestSchema = z.object({
  name: z.string(),
  email: z.string(),
  password: z.string(),
}) satisfies z.ZodType<AcceptInviteRequest>;

export const createOrganizationRequestSchema = z.object({
  idempotency_key: z.string(),
  name: z.string(),
  slug: z.string(),
  segment: organizationSegmentSchema,
  cnpj: z.string(),
  plan: organizationPlanSchema,
  admin_name: z.string(),
  admin_email: z.string(),
  monthly_run_limit: z.number().int(),
  monthly_ai_budget_cents: intCentsSchema,
}) satisfies z.ZodType<CreateOrganizationRequest>;

export const updateOrganizationAdminRequestSchema = z.object({
  status: organizationStatusSchema.exactOptional(),
  plan: organizationPlanSchema.exactOptional(),
  monthly_run_limit: z.number().int().exactOptional(),
  monthly_ai_budget_cents: intCentsSchema.exactOptional(),
}) satisfies z.ZodType<UpdateOrganizationAdminRequest>;

export const updateOrganizationEntitlementsRequestSchema = z.object({
  contract_label: z.string().exactOptional(),
  external_contract_ref: z.string().exactOptional(),
  monthly_run_limit: z.number().int().exactOptional(),
  max_active_agents: z.number().int().exactOptional(),
  max_active_flows: z.number().int().exactOptional(),
  ai_billing_mode: aiBillingModeSchema.exactOptional(),
  monthly_ai_budget_cents: intCentsSchema.exactOptional(),
  enabled_modules: z.array(enabledPlatformModuleSchema).exactOptional(),
}) satisfies z.ZodType<UpdateOrganizationEntitlementsRequest>;
