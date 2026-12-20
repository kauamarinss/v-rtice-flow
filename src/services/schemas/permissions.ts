import * as z from "zod";
import type {
  AuditEvent,
  AuditEventActor,
  AuditEventActorKind,
  AuditEventChange,
  AuditEventFilter,
  CustomRoleEntity,
  FreezeWindowEntity,
  FreezeWindowScope,
  MfaPolicy,
  OrgSecuritySettings,
  PaginatedResponse,
  PermissionKey,
  SaveOrgSecuritySettingsRequest,
  SsoProvider,
  UpsertFreezeWindowRequest,
  UpsertRoleRequest,
} from "@/types/verticeApi";
import {
  intCentsSchema,
  jsonValueSchema,
  paginatedResponseSchema,
  platformRoleSchema,
} from "./common";

const permissionKeySchema = z
  .enum([
    "inbox.view",
    "approvals.decide",
    "quarantine.resolve",
    "reconciliation.execute",
    "workflows.view",
    "workflows.edit",
    "workflows.publish",
    "runs.view",
    "runs.execute",
    "integrations.manage",
    "ai_providers.manage",
    "agents.manage",
    "team.manage",
    "audit.view",
    "billing.view",
    "settings.manage",
  ])
  .meta({ id: "PermissionKey" }) satisfies z.ZodType<PermissionKey>;

export const customRoleEntitySchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    name: z.string(),
    base_role: platformRoleSchema,
    is_system: z.boolean(),
    permissions: z.array(permissionKeySchema),
    default_approval_ceiling_cents: intCentsSchema.nullable(),
  })
  .meta({ id: "CustomRoleEntity" }) satisfies z.ZodType<CustomRoleEntity>;

export const customRoleListSchema = z.array(customRoleEntitySchema) satisfies z.ZodType<
  CustomRoleEntity[]
>;

const mfaPolicySchema = z
  .enum(["optional", "admins_only", "required_all"])
  .meta({ id: "MfaPolicy" }) satisfies z.ZodType<MfaPolicy>;

export const ssoProviderSchema = z
  .enum(["none", "okta", "microsoft_entra", "google_workspace_saml"])
  .meta({ id: "SsoProvider" }) satisfies z.ZodType<SsoProvider>;

export const orgSecuritySettingsSchema = z
  .object({
    organization_id: z.string(),
    sod_enforced: z.boolean(),
    mfa_policy: mfaPolicySchema,
    sso_enabled: z.boolean(),
    sso_provider: ssoProviderSchema,
    sso_domain: z.string(),
    session_timeout_minutes: z.number().int(),
  })
  .meta({ id: "OrgSecuritySettings" }) satisfies z.ZodType<OrgSecuritySettings>;

const freezeWindowScopeSchema = z
  .enum(["all_production", "financial_only", "selected_departments"])
  .meta({ id: "FreezeWindowScope" }) satisfies z.ZodType<FreezeWindowScope>;

export const freezeWindowEntitySchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    title: z.string(),
    reason: z.string(),
    starts_at: z.string(),
    ends_at: z.string(),
    scope: freezeWindowScopeSchema,
    department_ids: z.array(z.string()).exactOptional(),
    active: z.boolean(),
  })
  .meta({ id: "FreezeWindowEntity" }) satisfies z.ZodType<FreezeWindowEntity>;

export const freezeWindowListSchema = z.array(freezeWindowEntitySchema) satisfies z.ZodType<
  FreezeWindowEntity[]
>;

export const upsertRoleRequestSchema = z.object({
  id: z.string().exactOptional(),
  name: z.string(),
  base_role: platformRoleSchema,
  permissions: z.array(permissionKeySchema),
  default_approval_ceiling_cents: intCentsSchema.nullable(),
}) satisfies z.ZodType<UpsertRoleRequest>;

export const upsertFreezeWindowRequestSchema = z.object({
  id: z.string().exactOptional(),
  title: z.string(),
  reason: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  scope: freezeWindowScopeSchema,
  department_ids: z.array(z.string()).exactOptional(),
  active: z.boolean(),
}) satisfies z.ZodType<UpsertFreezeWindowRequest>;

export const saveOrgSecuritySettingsRequestSchema = z.object({
  sod_enforced: z.boolean(),
  mfa_policy: mfaPolicySchema,
  sso_enabled: z.boolean(),
  sso_provider: ssoProviderSchema,
  sso_domain: z.string(),
  session_timeout_minutes: z.number().int(),
}) satisfies z.ZodType<SaveOrgSecuritySettingsRequest>;

export const auditEventActorKindSchema = z
  .enum(["user", "system", "platform_support"])
  .meta({ id: "AuditEventActorKind" }) satisfies z.ZodType<AuditEventActorKind>;

export const auditEventActorSchema = z
  .object({
    kind: auditEventActorKindSchema,
    user_id: z.string().exactOptional(),
    name: z.string().exactOptional(),
    ip: z.string().exactOptional(),
  })
  .meta({ id: "AuditEventActor" }) satisfies z.ZodType<AuditEventActor>;

export const auditEventChangeSchema = z
  .object({
    field: z.string(),
    from: jsonValueSchema.exactOptional(),
    to: jsonValueSchema.exactOptional(),
  })
  .meta({ id: "AuditEventChange" }) satisfies z.ZodType<AuditEventChange>;

export const auditEventSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    at: z.string(),
    actor: auditEventActorSchema,
    action: z.string(),
    entity_type: z.string(),
    entity_id: z.string(),
    entity_label: z.string().exactOptional(),
    request_id: z.string().exactOptional(),
    summary: z.string(),
    changes: z.array(auditEventChangeSchema).exactOptional(),
  })
  .meta({ id: "AuditEvent" }) satisfies z.ZodType<AuditEvent>;

export const paginatedAuditEventsSchema = paginatedResponseSchema(
  auditEventSchema,
) satisfies z.ZodType<PaginatedResponse<AuditEvent>>;

export const auditEventFilterSchema = z.object({
  cursor: z.string().exactOptional(),
  limit: z.number().int().exactOptional(),
  search: z.string().exactOptional(),
  from: z.string().exactOptional(),
  to: z.string().exactOptional(),
  actor_user_id: z.string().exactOptional(),
  entity_type: z.string().exactOptional(),
  entity_id: z.string().exactOptional(),
  action: z.string().exactOptional(),
}) satisfies z.ZodType<AuditEventFilter>;
