import * as z from "zod";
import type { PaginatedResponse, WorkflowStatus, WorkflowSummary } from "@/types/verticeApi";
import { paginatedResponseSchema } from "./common";

export const workflowStatusSchema = z.enum([
  "draft_only",
  "shadow",
  "published",
  "archived",
]) satisfies z.ZodType<WorkflowStatus>;

export const workflowSummarySchema = z.object({
  id: z.string(),
  organization_id: z.string().exactOptional(),
  code: z.string(),
  name: z.string(),
  description: z.string(),
  department: z.string(),
  status: workflowStatusSchema,
  revision: z.number().int(),
  active_version: z.string().nullable(),
  owner: z.string(),
  updated_at: z.string(),
  node_count: z.number().int(),
  deterministic_node_count: z.number().int(),
  ai_node_count: z.number().int(),
  success_rate_7d_tenths: z.number().int().nullable(),
  runs_7d_count: z.number().int(),
  has_run_history: z.boolean(),
  spark_7d: z.array(z.number().int()),
  deleted_at: z.string().nullable().exactOptional(),
}) satisfies z.ZodType<WorkflowSummary>;

export const paginatedWorkflowsSchema = paginatedResponseSchema(
  workflowSummarySchema,
) satisfies z.ZodType<PaginatedResponse<WorkflowSummary>>;
