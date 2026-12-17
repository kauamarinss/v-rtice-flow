import * as z from "zod";
import type {
  DepartmentColorHint,
  DepartmentEntity,
  InviteMemberRequest,
  MemberActivityEvent,
  MemberActivityEventKind,
  MemberActivitySummary,
  OrganizationMember,
  OrganizationMemberStatus,
  PaginatedResponse,
  TeamEntity,
  UpdateMemberRequest,
  UpsertDepartmentRequest,
  UpsertTeamRequest,
} from "@/types/verticeApi";
import { intCentsSchema, paginatedResponseSchema, platformRoleSchema } from "./common";

export const departmentColorHintSchema = z
  .enum(["neutral", "terracotta", "ai", "amber", "green"])
  .meta({ id: "DepartmentColorHint" }) satisfies z.ZodType<DepartmentColorHint>;

export const departmentEntitySchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    slug: z.string(),
    name: z.string(),
    color_hint: departmentColorHintSchema,
    manager_member_id: z.string().nullable(),
  })
  .meta({ id: "DepartmentEntity" }) satisfies z.ZodType<DepartmentEntity>;

export const departmentEntityListSchema = z.array(departmentEntitySchema) satisfies z.ZodType<
  DepartmentEntity[]
>;

export const upsertDepartmentRequestSchema = z.object({
  id: z.string().exactOptional(),
  slug: z.string().exactOptional(),
  name: z.string(),
  color_hint: departmentColorHintSchema,
  manager_member_id: z.string().nullable().exactOptional(),
}) satisfies z.ZodType<UpsertDepartmentRequest>;

export const teamEntitySchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    department_id: z.string(),
    name: z.string(),
    member_ids: z.array(z.string()),
  })
  .meta({ id: "TeamEntity" }) satisfies z.ZodType<TeamEntity>;

export const teamEntityListSchema = z.array(teamEntitySchema) satisfies z.ZodType<TeamEntity[]>;

export const upsertTeamRequestSchema = z.object({
  id: z.string().exactOptional(),
  department_id: z.string(),
  name: z.string(),
  member_ids: z.array(z.string()),
}) satisfies z.ZodType<UpsertTeamRequest>;

export const organizationMemberStatusSchema = z
  .enum(["active", "invited", "disabled"])
  .meta({ id: "OrganizationMemberStatus" }) satisfies z.ZodType<OrganizationMemberStatus>;

export const organizationMemberSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    name: z.string(),
    email: z.string(),
    role_id: z.string(),
    role_name: z.string(),
    platform_role: platformRoleSchema,
    department_ids: z.array(z.string()),
    team_ids: z.array(z.string()),
    approval_ceiling_cents: intCentsSchema.nullable(),
    delegate_member_id: z.string().nullable(),
    status: organizationMemberStatusSchema,
    mfa_enabled: z.boolean(),
    last_active_at: z.string().nullable(),
    invite_token: z.string().nullable().exactOptional(),
  })
  .meta({ id: "OrganizationMember" }) satisfies z.ZodType<OrganizationMember>;

export const paginatedMembersSchema = paginatedResponseSchema(
  organizationMemberSchema,
) satisfies z.ZodType<PaginatedResponse<OrganizationMember>>;

export const inviteMemberRequestSchema = z.object({
  name: z.string(),
  email: z.string(),
  role_id: z.string(),
  department_ids: z.array(z.string()),
  team_ids: z.array(z.string()).exactOptional(),
  approval_ceiling_cents: intCentsSchema.nullable(),
  delegate_member_id: z.string().nullable().exactOptional(),
}) satisfies z.ZodType<InviteMemberRequest>;

export const updateMemberRequestSchema = z.object({
  name: z.string().exactOptional(),
  role_id: z.string().exactOptional(),
  department_ids: z.array(z.string()).exactOptional(),
  team_ids: z.array(z.string()).exactOptional(),
  approval_ceiling_cents: intCentsSchema.nullable().exactOptional(),
  delegate_member_id: z.string().nullable().exactOptional(),
  mfa_enabled: z.boolean().exactOptional(),
}) satisfies z.ZodType<UpdateMemberRequest>;

export const memberActivityEventKindSchema = z
  .enum([
    "run_triggered",
    "approval_decided",
    "approval_escalated",
    "quarantine_resolved",
    "reconciliation_executed",
  ])
  .meta({ id: "MemberActivityEventKind" }) satisfies z.ZodType<MemberActivityEventKind>;

export const memberActivityEventSchema = z
  .object({
    id: z.string(),
    at: z.string(),
    kind: memberActivityEventKindSchema,
    title: z.string(),
    detail: z.string(),
    run_id: z.string().exactOptional(),
    workflow_code: z.string().exactOptional(),
    amount_cents: intCentsSchema.nullable().exactOptional(),
  })
  .meta({ id: "MemberActivityEvent" }) satisfies z.ZodType<MemberActivityEvent>;

export const memberActivitySummarySchema = z
  .object({
    member_id: z.string(),
    member_name: z.string(),
    member_email: z.string(),
    role_name: z.string(),
    platform_role: platformRoleSchema,
    runs_triggered: z.number().int(),
    approvals_decided: z.number().int(),
    quarantines_resolved: z.number().int(),
    reconciliations_executed: z.number().int(),
    ai_tokens_used: z.number().int(),
    ai_spend_cents: intCentsSchema,
    recent_events: z.array(memberActivityEventSchema),
  })
  .meta({ id: "MemberActivitySummary" }) satisfies z.ZodType<MemberActivitySummary>;
