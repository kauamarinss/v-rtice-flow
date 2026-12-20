import * as z from "zod";
import type {
  CreateWorkflowRequest,
  GraphEdge,
  GraphNode,
  NodeCategory,
  NodeInputMapping,
  NodeKind,
  NodeOutputField,
  NodeTestResult,
  PaginatedResponse,
  PatchDraftRequest,
  PatchOp,
  RotateWebhookSecretRequest,
  RotatedWebhookSecret,
  TransitionWorkflowStatusRequest,
  ValidationIssue,
  ValidationIssueCode,
  ValidationReport,
  ValidationSource,
  WebhookAuthMode,
  WorkflowCreationOrigin,
  WorkflowDetail,
  WorkflowFilter,
  WorkflowGraph,
  WorkflowScheduleTrigger,
  WorkflowStatus,
  WorkflowSummary,
  WorkflowTriggers,
  WorkflowVersionRecord,
  WorkflowVersionSummary,
  WorkflowWebhookTrigger,
} from "@/types/verticeApi";
import { intCentsSchema, jsonRecordSchema, paginatedResponseSchema } from "./common";

export const workflowStatusSchema = z
  .enum(["draft_only", "shadow", "published", "archived"])
  .meta({ id: "WorkflowStatus" }) satisfies z.ZodType<WorkflowStatus>;

export const validationSourceSchema = z
  .enum(["server_compiler"])
  .meta({ id: "ValidationSource" }) satisfies z.ZodType<ValidationSource>;

export const nodeKindSchema = z
  .enum(["source", "deterministic", "ai_agent", "decision", "approval", "action", "terminal"])
  .meta({ id: "NodeKind" }) satisfies z.ZodType<NodeKind>;

export const nodeCategorySchema = z
  .enum(["trigger", "logic", "data", "action", "ai", "governance"])
  .meta({ id: "NodeCategory" }) satisfies z.ZodType<NodeCategory>;

export const nodeInputMappingSchema = z
  .object({
    target_field: z.string(),
    expression: z.string(),
    source_node_id: z.string().exactOptional(),
  })
  .meta({ id: "NodeInputMapping" }) satisfies z.ZodType<NodeInputMapping>;

export const nodeOutputFieldSchema = z
  .object({
    key: z.string(),
    label: z.string(),
    type: z.string(),
    example: z.string(),
  })
  .meta({ id: "NodeOutputField" }) satisfies z.ZodType<NodeOutputField>;

const graphNodeConfigValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const graphNodeSchema = z
  .object({
    id: z.string(),
    kind: nodeKindSchema,
    label: z.string(),
    description: z.string().exactOptional(),
    config: z.record(z.string(), graphNodeConfigValueSchema),
    position: z.object({
      x: z.number(),
      y: z.number(),
    }),
    category: nodeCategorySchema.exactOptional(),
    subtype: z.string().exactOptional(),
    connection_id: z.string().nullable().exactOptional(),
    connector_slug: z.string().nullable().exactOptional(),
    capability_key: z.string().nullable().exactOptional(),
    agent_id: z.string().nullable().exactOptional(),
    provider_id: z.string().nullable().exactOptional(),
    model_id: z.string().nullable().exactOptional(),
    input_mappings: z.array(nodeInputMappingSchema).exactOptional(),
    output_schema: z.array(nodeOutputFieldSchema).exactOptional(),
  })
  .meta({ id: "GraphNode" }) satisfies z.ZodType<GraphNode>;

const graphNodeChangesSchema = z.object({
  kind: nodeKindSchema.exactOptional(),
  label: z.string().exactOptional(),
  description: z.string().exactOptional(),
  config: z.record(z.string(), graphNodeConfigValueSchema).exactOptional(),
  position: z
    .object({
      x: z.number(),
      y: z.number(),
    })
    .exactOptional(),
  category: nodeCategorySchema.exactOptional(),
  subtype: z.string().exactOptional(),
  connection_id: z.string().nullable().exactOptional(),
  connector_slug: z.string().nullable().exactOptional(),
  capability_key: z.string().nullable().exactOptional(),
  agent_id: z.string().nullable().exactOptional(),
  provider_id: z.string().nullable().exactOptional(),
  model_id: z.string().nullable().exactOptional(),
  input_mappings: z.array(nodeInputMappingSchema).exactOptional(),
  output_schema: z.array(nodeOutputFieldSchema).exactOptional(),
}) satisfies z.ZodType<Partial<Omit<GraphNode, "id">>>;

export const graphEdgeSchema = z
  .object({
    id: z.string(),
    source: z.string(),
    target: z.string(),
    condition: z.string().exactOptional(),
  })
  .meta({ id: "GraphEdge" }) satisfies z.ZodType<GraphEdge>;

export const workflowGraphSchema = z
  .object({
    nodes: z.array(graphNodeSchema),
    edges: z.array(graphEdgeSchema),
  })
  .meta({ id: "WorkflowGraph" }) satisfies z.ZodType<WorkflowGraph>;

export const workflowVersionSummarySchema = z
  .object({
    revision: z.number().int(),
    saved_at: z.string(),
    summary: z.string(),
    status: workflowStatusSchema,
  })
  .meta({ id: "WorkflowVersionSummary" }) satisfies z.ZodType<WorkflowVersionSummary>;

export const workflowVersionRecordSchema = workflowVersionSummarySchema
  .extend({
    graph: workflowGraphSchema,
  })
  .meta({ id: "WorkflowVersionRecord" }) satisfies z.ZodType<WorkflowVersionRecord>;

export const paginatedWorkflowVersionsSchema = paginatedResponseSchema(
  workflowVersionSummarySchema,
) satisfies z.ZodType<PaginatedResponse<WorkflowVersionSummary>>;

export const workflowCreationOriginSchema = z
  .enum(["blank_assistant", "template_three_way_match", "template_anti_rupture_curve_a"])
  .meta({ id: "WorkflowCreationOrigin" }) satisfies z.ZodType<WorkflowCreationOrigin>;

export const workflowSummarySchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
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
  })
  .meta({ id: "WorkflowSummary" }) satisfies z.ZodType<WorkflowSummary>;

export const workflowDetailSchema = workflowSummarySchema
  .extend({
    graph: workflowGraphSchema,
    budget_cap_cents: intCentsSchema.nullable(),
    currency: z.literal("BRL"),
    created_from: workflowCreationOriginSchema.exactOptional(),
    assistant_starter_prompt: z.string().exactOptional(),
    last_edited_by_user_id: z.string().nullable(),
    published_by_user_id: z.string().nullable(),
  })
  .meta({ id: "WorkflowDetail" }) satisfies z.ZodType<WorkflowDetail>;

export const paginatedWorkflowsSchema = paginatedResponseSchema(
  workflowSummarySchema,
) satisfies z.ZodType<PaginatedResponse<WorkflowSummary>>;

export const workflowFilterSchema = z.object({
  cursor: z.string().exactOptional(),
  limit: z.number().int().exactOptional(),
  search: z.string().exactOptional(),
  status: workflowStatusSchema.exactOptional(),
  department: z.string().exactOptional(),
}) satisfies z.ZodType<WorkflowFilter>;

export const createWorkflowRequestSchema = z.object({
  origin: workflowCreationOriginSchema,
  name: z.string().exactOptional(),
  description: z.string().exactOptional(),
  department: z.string().exactOptional(),
  owner: z.string().exactOptional(),
  assistant_prompt: z.string().exactOptional(),
}) satisfies z.ZodType<CreateWorkflowRequest>;

export const patchOpSchema = z
  .discriminatedUnion("op", [
    z.object({
      op: z.literal("add_node"),
      node: graphNodeSchema,
    }),
    z.object({
      op: z.literal("update_node"),
      node_id: z.string(),
      changes: graphNodeChangesSchema,
    }),
    z.object({
      op: z.literal("remove_node"),
      node_id: z.string(),
    }),
    z.object({
      op: z.literal("add_edge"),
      edge: graphEdgeSchema,
    }),
    z.object({
      op: z.literal("remove_edge"),
      edge_id: z.string(),
    }),
    z.object({
      op: z.literal("update_metadata"),
      changes: z.object({
        name: z.string().exactOptional(),
        description: z.string().exactOptional(),
      }),
    }),
  ])
  .meta({ id: "PatchOp" }) satisfies z.ZodType<PatchOp>;

export const patchDraftRequestSchema = z.object({
  expected_revision: z.number().int(),
  ops: z.array(patchOpSchema),
}) satisfies z.ZodType<PatchDraftRequest>;

export const transitionWorkflowStatusRequestSchema = z.object({
  target_status: workflowStatusSchema,
  expected_revision: z.number().int(),
  note: z.string().exactOptional(),
}) satisfies z.ZodType<TransitionWorkflowStatusRequest>;

export const validateWorkflowBodySchema = z.object({
  draft_graph: workflowGraphSchema.exactOptional(),
}) satisfies z.ZodType<{ draft_graph?: WorkflowGraph }>;

export const validationIssueCodeSchema = z
  .enum([
    "GRAPH_EMPTY",
    "GRAPH_NO_TRIGGER",
    "GRAPH_MULTIPLE_TRIGGERS",
    "GRAPH_CYCLE",
    "NODE_UNREACHABLE",
    "EDGE_DANGLING",
    "EDGE_CONDITION_INVALID",
    "NODE_CONFIG_INVALID",
    "EXPRESSION_INVALID",
    "EXPRESSION_UNKNOWN_REF",
    "NODE_NOT_EXECUTABLE",
    "CONNECTION_REQUIRED",
    "CONNECTION_DRAFT_IN_PRODUCTION",
    "AGENT_REQUIRED",
  ])
  .meta({ id: "ValidationIssueCode" }) satisfies z.ZodType<ValidationIssueCode>;

export const validationIssueSchema = z
  .object({
    severity: z.enum(["error", "warning"]),
    code: validationIssueCodeSchema,
    message: z.string(),
    node_id: z.string().exactOptional(),
  })
  .meta({ id: "ValidationIssue" }) satisfies z.ZodType<ValidationIssue>;

export const validationReportSchema = z
  .object({
    workflow_id: z.string(),
    revision: z.number().int(),
    validation_source: validationSourceSchema,
    valid: z.boolean(),
    issues: z.array(validationIssueSchema),
    checked_at: z.string(),
  })
  .meta({ id: "ValidationReport" }) satisfies z.ZodType<ValidationReport>;

export const restoreWorkflowVersionBodySchema = z.object({
  expected_revision: z.number().int(),
}) satisfies z.ZodType<{ expected_revision: number }>;

export const testWorkflowNodeBodySchema = z.object({
  draft_graph: workflowGraphSchema,
}) satisfies z.ZodType<{ draft_graph: WorkflowGraph }>;

export const nodeTestResultSchema = z
  .object({
    workflow_id: z.string(),
    node_id: z.string(),
    node_label: z.string(),
    tested_at: z.string(),
    duration_ms: z.number().int(),
    status: z.enum(["succeeded", "warning"]),
    resolved_input: jsonRecordSchema,
    output_payload: jsonRecordSchema,
    warnings: z.array(z.string()),
    simulation_notice: z.string(),
  })
  .meta({ id: "NodeTestResult" }) satisfies z.ZodType<NodeTestResult>;

export const webhookAuthModeSchema = z
  .enum(["hmac", "token"])
  .meta({ id: "WebhookAuthMode" }) satisfies z.ZodType<WebhookAuthMode>;

export const workflowWebhookTriggerSchema = z
  .object({
    url: z.string(),
    auth_mode: webhookAuthModeSchema,
    secret_preview: z.string(),
    enabled: z.boolean(),
    last_received_at: z.string().nullable(),
  })
  .meta({ id: "WorkflowWebhookTrigger" }) satisfies z.ZodType<WorkflowWebhookTrigger>;

export const workflowScheduleTriggerSchema = z
  .object({
    cron: z.string(),
    timezone: z.string(),
    enabled: z.boolean(),
    next_run_at: z.string().nullable(),
  })
  .meta({ id: "WorkflowScheduleTrigger" }) satisfies z.ZodType<WorkflowScheduleTrigger>;

export const workflowTriggersSchema = z
  .object({
    webhook: workflowWebhookTriggerSchema.nullable(),
    schedule: workflowScheduleTriggerSchema.nullable(),
  })
  .meta({ id: "WorkflowTriggers" }) satisfies z.ZodType<WorkflowTriggers>;

export const rotateWebhookSecretRequestSchema = z.object({
  idempotency_key: z.string(),
  auth_mode: webhookAuthModeSchema.exactOptional(),
}) satisfies z.ZodType<RotateWebhookSecretRequest>;

export const rotatedWebhookSecretSchema = z
  .object({
    url: z.string(),
    auth_mode: webhookAuthModeSchema,
    secret: z.string(),
    secret_preview: z.string(),
  })
  .meta({ id: "RotatedWebhookSecret" }) satisfies z.ZodType<RotatedWebhookSecret>;
