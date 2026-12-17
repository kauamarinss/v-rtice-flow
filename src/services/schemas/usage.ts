import * as z from "zod";
import type {
  CapacityRevisionRequest,
  CapacityRevisionRequestStatus,
  CreateCapacityRevisionRequest,
  DepartmentUsageBreakdown,
  InvoiceRecord,
  MemberUsageBreakdown,
  OrganizationUsageSummary,
} from "@/types/verticeApi";
import { intCentsSchema } from "./common";
import {
  enabledPlatformModuleSchema,
  organizationEntitlementsSchema,
  organizationPlanSchema,
} from "./session";

export const capacityRevisionRequestStatusSchema = z
  .enum(["requested", "in_review", "applied"])
  .meta({ id: "CapacityRevisionRequestStatus" }) satisfies z.ZodType<CapacityRevisionRequestStatus>;

export const capacityRevisionRequestSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    requested_monthly_runs: z.number().int().exactOptional(),
    requested_max_agents: z.number().int().exactOptional(),
    requested_max_flows: z.number().int().exactOptional(),
    requested_modules: z.array(enabledPlatformModuleSchema).exactOptional(),
    notes: z.string(),
    status: capacityRevisionRequestStatusSchema,
    created_at: z.string(),
  })
  .meta({ id: "CapacityRevisionRequest" }) satisfies z.ZodType<CapacityRevisionRequest>;

export const capacityRevisionRequestListSchema = z.array(
  capacityRevisionRequestSchema,
) satisfies z.ZodType<CapacityRevisionRequest[]>;

export const createCapacityRevisionRequestSchema = z.object({
  requested_monthly_runs: z.number().int().exactOptional(),
  requested_max_agents: z.number().int().exactOptional(),
  requested_max_flows: z.number().int().exactOptional(),
  requested_modules: z.array(enabledPlatformModuleSchema).exactOptional(),
  notes: z.string(),
}) satisfies z.ZodType<CreateCapacityRevisionRequest>;

export const listCapacityRevisionsQuerySchema = z.object({
  organization_id: z.string().exactOptional(),
}) satisfies z.ZodType<{ organization_id?: string }>;

export const departmentUsageBreakdownSchema = z
  .object({
    department_name: z.string(),
    runs: z.number().int(),
    ai_spend_cents: intCentsSchema,
  })
  .meta({ id: "DepartmentUsageBreakdown" }) satisfies z.ZodType<DepartmentUsageBreakdown>;

export const memberUsageBreakdownSchema = z
  .object({
    member_name: z.string(),
    runs_triggered: z.number().int(),
    approvals_decided: z.number().int(),
    ai_spend_cents: intCentsSchema,
  })
  .meta({ id: "MemberUsageBreakdown" }) satisfies z.ZodType<MemberUsageBreakdown>;

export const invoiceRecordSchema = z
  .object({
    id: z.string(),
    month_label: z.string(),
    amount_cents: intCentsSchema,
    status: z.enum(["paid", "open"]),
  })
  .meta({ id: "InvoiceRecord" }) satisfies z.ZodType<InvoiceRecord>;

export const organizationUsageSummarySchema = z
  .object({
    organization_id: z.string(),
    plan: organizationPlanSchema,
    billing_cycle_label: z.string(),
    runs_used: z.number().int(),
    runs_limit: z.number().int(),
    ai_tokens_used: z.number().int(),
    ai_spend_cents: intCentsSchema,
    ai_budget_cents: intCentsSchema,
    active_members: z.number().int(),
    members_limit: z.number().int(),
    active_workflows: z.number().int(),
    workflows_limit: z.number().int(),
    active_agents: z.number().int().exactOptional(),
    agents_limit: z.number().int().exactOptional(),
    entitlements: organizationEntitlementsSchema.exactOptional(),
    capacity_revision_requests: z.array(capacityRevisionRequestSchema).exactOptional(),
    by_department: z.array(departmentUsageBreakdownSchema),
    by_user: z.array(memberUsageBreakdownSchema),
    invoices: z.array(invoiceRecordSchema),
  })
  .meta({ id: "OrganizationUsageSummary" }) satisfies z.ZodType<OrganizationUsageSummary>;
