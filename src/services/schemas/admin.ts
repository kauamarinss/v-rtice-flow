import * as z from "zod";
import type {
  AdminAuditActionKind,
  AdminAuditLogEntry,
  ConnectorAvailability,
  GlobalReconciliationSummary,
  OrganizationAdminUsageRow,
  PlatformAdminDetails,
  PlatformOverviewMetrics,
  SupportTicket,
  SupportTicketSeverity,
  SupportTicketStatus,
} from "@/types/verticeApi";
import { intCentsSchema } from "./common";
import { connectorAvailabilitySchema } from "./integrations";

export const platformOverviewMetricsSchema = z
  .object({
    total_organizations: z.number().int(),
    active_organizations: z.number().int(),
    trial_organizations: z.number().int(),
    suspended_organizations: z.number().int(),
    total_runs_30d: z.number().int(),
    total_ai_spend_cents: intCentsSchema,
    open_reconciliations_global: z.number().int(),
    open_support_tickets: z.number().int(),
  })
  .meta({ id: "PlatformOverviewMetrics" }) satisfies z.ZodType<PlatformOverviewMetrics>;

export const organizationAdminUsageRowSchema = z
  .object({
    organization_id: z.string(),
    runs_30d: z.number().int(),
    ai_spend_cents: intCentsSchema,
    active_members: z.number().int(),
    active_workflows: z.number().int(),
    failed_runs: z.number().int(),
    total_runs: z.number().int(),
    error_rate_tenths: z.number().int(),
    open_reconciliations: z.number().int(),
  })
  .meta({ id: "OrganizationAdminUsageRow" }) satisfies z.ZodType<OrganizationAdminUsageRow>;

export const globalReconciliationSummarySchema = z
  .object({
    external_op_id: z.string(),
    run_id: z.string(),
    organization_id: z.string(),
    organization_name: z.string(),
    workflow_code: z.string(),
    target_system: z.string(),
    operation_label: z.string(),
    amount_cents: intCentsSchema.nullable(),
    dispatched_at: z.string(),
    failure_reason: z.string(),
  })
  .meta({ id: "GlobalReconciliationSummary" }) satisfies z.ZodType<GlobalReconciliationSummary>;

export const adminAuditActionKindSchema = z
  .enum([
    "org_created",
    "org_updated",
    "org_entitlements_updated",
    "org_suspended",
    "org_reactivated",
    "connector_availability_updated",
    "ticket_assumed",
    "ticket_resolved",
    "support_mode_started",
    "support_mode_ended",
  ])
  .meta({ id: "AdminAuditActionKind" }) satisfies z.ZodType<AdminAuditActionKind>;

export const adminAuditLogEntrySchema = z
  .object({
    id: z.string(),
    at: z.string(),
    actor: z.string(),
    action_kind: adminAuditActionKindSchema,
    target_label: z.string(),
    summary: z.string(),
  })
  .meta({ id: "AdminAuditLogEntry" }) satisfies z.ZodType<AdminAuditLogEntry>;

export const platformAdminDetailsSchema = z
  .object({
    org_usage: z.array(organizationAdminUsageRowSchema),
    connector_active_orgs: z.record(z.string(), z.number().int()),
    open_reconciliations: z.array(globalReconciliationSummarySchema),
    audit_logs: z.array(adminAuditLogEntrySchema),
  })
  .meta({ id: "PlatformAdminDetails" }) satisfies z.ZodType<PlatformAdminDetails>;

export const supportTicketSeveritySchema = z
  .enum(["high", "medium", "low"])
  .meta({ id: "SupportTicketSeverity" }) satisfies z.ZodType<SupportTicketSeverity>;

export const supportTicketStatusSchema = z
  .enum(["open", "in_progress", "resolved"])
  .meta({ id: "SupportTicketStatus" }) satisfies z.ZodType<SupportTicketStatus>;

export const supportTicketSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    organization_name: z.string(),
    subject: z.string(),
    severity: supportTicketSeveritySchema,
    status: supportTicketStatusSchema,
    created_at: z.string(),
  })
  .meta({ id: "SupportTicket" }) satisfies z.ZodType<SupportTicket>;

export const supportTicketListSchema = z.array(supportTicketSchema) satisfies z.ZodType<
  SupportTicket[]
>;

export const updateGlobalConnectorAvailabilityRequestSchema = z.object({
  availability: connectorAvailabilitySchema,
}) satisfies z.ZodType<{ availability: ConnectorAvailability }>;

export const resolveSupportTicketRequestSchema = z.object({
  status: z.enum(["in_progress", "resolved"]).exactOptional(),
}) satisfies z.ZodType<{ status?: "in_progress" | "resolved" }>;
