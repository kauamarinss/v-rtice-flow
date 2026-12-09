import * as z from "zod";
import type {
  AiBillingMode,
  AnonymousSession,
  AuthenticatedSession,
  EnabledPlatformModule,
  OrganizationEntitlements,
  OrganizationPlan,
  OrganizationSegment,
  OrganizationStatus,
  OrganizationSummary,
  SessionState,
  SessionUser,
  SupportSessionState,
} from "@/types/verticeApi";
import { intCentsSchema, platformRoleSchema } from "./common";

export const enabledPlatformModuleSchema = z.enum([
  "core_governance",
  "enterprise_security_sso",
  "freeze_windows_sod",
  "on_prem_gateway",
  "mcp_connectors",
]) satisfies z.ZodType<EnabledPlatformModule>;

export const aiBillingModeSchema = z.enum([
  "byok",
  "managed_quota",
]) satisfies z.ZodType<AiBillingMode>;

export const organizationEntitlementsSchema = z.object({
  contract_label: z.string(),
  external_contract_ref: z.string().exactOptional(),
  monthly_run_limit: z.number().int(),
  max_active_agents: z.number().int(),
  max_active_flows: z.number().int(),
  ai_billing_mode: aiBillingModeSchema,
  monthly_ai_budget_cents: intCentsSchema,
  enabled_modules: z.array(enabledPlatformModuleSchema),
  updated_at: z.string(),
}) satisfies z.ZodType<OrganizationEntitlements>;

export const organizationSegmentSchema = z.enum([
  "varejo",
  "contabil",
  "comercial",
  "financeiro",
  "servicos",
]) satisfies z.ZodType<OrganizationSegment>;

export const organizationStatusSchema = z.enum([
  "active",
  "trial",
  "suspended",
]) satisfies z.ZodType<OrganizationStatus>;

export const organizationPlanSchema = z.enum([
  "starter",
  "growth",
  "enterprise",
]) satisfies z.ZodType<OrganizationPlan>;

export const organizationSummarySchema = z.object({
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
}) satisfies z.ZodType<OrganizationSummary>;

export const sessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role_id: z.string(),
  platform_role: platformRoleSchema,
  approval_ceiling_cents: intCentsSchema.nullable(),
  organization_ids: z.array(z.string()),
  active_organization_id: z.string(),
  department_ids: z.array(z.string()),
}) satisfies z.ZodType<SessionUser>;

export const supportSessionStateSchema = z.object({
  active: z.boolean(),
  actor_name: z.string(),
  organization_id: z.string(),
  organization_name: z.string(),
  reason: z.string(),
  started_at: z.string(),
}) satisfies z.ZodType<SupportSessionState>;

export const authenticatedSessionSchema = z.object({
  authenticated: z.literal(true),
  ceo_session_unlocked: z.boolean().exactOptional(),
  support_session: supportSessionStateSchema.nullable().exactOptional(),
  user: sessionUserSchema,
  active_organization: organizationSummarySchema,
  available_organizations: z.array(organizationSummarySchema),
}) satisfies z.ZodType<AuthenticatedSession>;

export const anonymousSessionSchema = z.object({
  authenticated: z.literal(false),
}) satisfies z.ZodType<AnonymousSession>;

export const sessionStateSchema = z.discriminatedUnion("authenticated", [
  authenticatedSessionSchema,
  anonymousSessionSchema,
]) satisfies z.ZodType<SessionState>;
