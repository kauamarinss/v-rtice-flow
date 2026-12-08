import * as z from "zod";
import type { PaginatedResponse, RunMode, RunStatus, RunSummary } from "@/types/verticeApi";
import { intCentsSchema, paginatedResponseSchema } from "./common";

export const runModeSchema = z.enum([
  "simulation",
  "shadow",
  "production",
]) satisfies z.ZodType<RunMode>;

export const runStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_approval",
  "requires_reconciliation",
  "succeeded",
  "failed",
  "cancelled",
  "expired",
]) satisfies z.ZodType<RunStatus>;

export const runSummarySchema = z.object({
  id: z.string(),
  organization_id: z.string().exactOptional(),
  workflow_id: z.string(),
  workflow_code: z.string(),
  workflow_name: z.string(),
  workflow_version: z.string().exactOptional(),
  mode: runModeSchema,
  status: runStatusSchema,
  started_at: z.string(),
  finished_at: z.string().nullable(),
  duration_ms: z.number().int().nullable().exactOptional(),
  estimated_ai_cost_cents: intCentsSchema.exactOptional(),
  amount_decimal: z.string().nullable(),
  reference: z.string(),
  pending_summary: z.string().nullable().exactOptional(),
  has_pending_approval: z.boolean().exactOptional(),
  has_open_quarantine: z.boolean().exactOptional(),
  has_uncertain_external_op: z.boolean().exactOptional(),
}) satisfies z.ZodType<RunSummary>;

export const paginatedRunsSchema = paginatedResponseSchema(runSummarySchema) satisfies z.ZodType<
  PaginatedResponse<RunSummary>
>;
