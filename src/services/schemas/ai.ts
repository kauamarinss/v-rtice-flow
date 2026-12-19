import * as z from "zod";
import type {
  AddAiProviderKeyRequest,
  AgentEntity,
  AgentFilter,
  AgentLinkedWorkflow,
  AgentMemoryConfig,
  AgentPlaygroundMessage,
  AgentPlaygroundSimulatedToolCall,
  AgentRoleKind,
  AgentShareScope,
  AgentStatus,
  AgentSummary,
  AgentTone,
  AgentToolBinding,
  AgentToolPermissionMode,
  AgentVersionSnapshot,
  AiApiKeyRecord,
  AiApiKeyScope,
  AiApiKeyStatus,
  AiFallbackChainEntry,
  AiFallbackPolicy,
  AiFallbackTrigger,
  AiKeyFormatValidationResult,
  AiModelOption,
  AiProviderConfig,
  AiProviderKind,
  AiProviderStatus,
  CreateAgentRequest,
  InstalledTemplateResult,
  PaginatedResponse,
  SaveAiFallbackPolicyRequest,
  TemplateItem,
  TemplateKind,
  TemplateSegment,
  UpdateAgentRequest,
  UpsertAiProviderRequest,
} from "@/types/verticeApi";
import { intCentsSchema, paginatedResponseSchema } from "./common";
import { workflowDetailSchema, workflowStatusSchema } from "./workflows";

/* ── Provedores de IA (BYOK) ──────────────────────────────────────────────── */

export const aiProviderKindSchema = z
  .enum(["openai", "anthropic", "google_gemini", "deepseek", "openrouter", "local_self_hosted"])
  .meta({ id: "AiProviderKind" }) satisfies z.ZodType<AiProviderKind>;

export const aiProviderStatusSchema = z
  .enum(["active", "degraded", "disabled", "planned_local"])
  .meta({ id: "AiProviderStatus" }) satisfies z.ZodType<AiProviderStatus>;

export const aiApiKeyScopeSchema = z
  .enum(["organization", "agent_override", "workflow_override"])
  .meta({ id: "AiApiKeyScope" }) satisfies z.ZodType<AiApiKeyScope>;

export const aiApiKeyStatusSchema = z
  .enum(["active", "revoked", "expired"])
  .meta({ id: "AiApiKeyStatus" }) satisfies z.ZodType<AiApiKeyStatus>;

export const aiFallbackTriggerSchema = z
  .enum(["rate_limit_429", "timeout", "provider_5xx"])
  .meta({ id: "AiFallbackTrigger" }) satisfies z.ZodType<AiFallbackTrigger>;

export const aiModelOptionSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    context_window_tokens: z.number().int(),
    input_cost_per_1m_cents: intCentsSchema,
    output_cost_per_1m_cents: intCentsSchema,
    supports_tools: z.boolean(),
    supports_json_schema: z.boolean(),
  })
  .meta({ id: "AiModelOption" }) satisfies z.ZodType<AiModelOption>;

/**
 * Schema estrito de registro de chave BYOK: rejeita qualquer campo extra (em especial `raw_key`)
 * para impedir vazamento de segredo em respostas da API.
 */
export const aiApiKeyRecordSchema = z
  .strictObject({
    id: z.string(),
    label: z.string(),
    masked_key: z.string(),
    scope: aiApiKeyScopeSchema,
    status: aiApiKeyStatusSchema,
    last_checked_at: z.string().nullable(),
    monthly_budget_cents: intCentsSchema.nullable(),
    estimated_spend_cents: intCentsSchema,
    estimated_tokens_30d: z.number().int(),
    last_check_note: z.string().nullable().exactOptional(),
  })
  .meta({ id: "AiApiKeyRecord" }) satisfies z.ZodType<AiApiKeyRecord>;

/**
 * Schema estrito de provedor de IA (BYOK): rejeita `raw_key` tanto na raiz quanto dentro de `keys`.
 */
export const aiProviderConfigSchema = z
  .strictObject({
    id: z.string(),
    organization_id: z.string(),
    kind: aiProviderKindSchema,
    display_name: z.string(),
    status: aiProviderStatusSchema,
    base_url: z.string().nullable().exactOptional(),
    is_default_provider: z.boolean(),
    default_model_id: z.string(),
    available_models: z.array(aiModelOptionSchema),
    keys: z.array(aiApiKeyRecordSchema),
    monthly_token_limit: z.number().int(),
    monthly_budget_cents: intCentsSchema,
    estimated_tokens_30d: z.number().int(),
    estimated_spend_cents: intCentsSchema,
    latency_p50_ms: z.number().int().nullable(),
  })
  .meta({ id: "AiProviderConfig" }) satisfies z.ZodType<AiProviderConfig>;

export const aiProviderConfigListSchema = z.array(aiProviderConfigSchema) satisfies z.ZodType<
  AiProviderConfig[]
>;

export const upsertAiProviderRequestSchema = z.object({
  id: z.string().exactOptional(),
  kind: aiProviderKindSchema,
  display_name: z.string(),
  status: aiProviderStatusSchema.exactOptional(),
  base_url: z.string().nullable().exactOptional(),
  is_default_provider: z.boolean().exactOptional(),
  default_model_id: z.string().exactOptional(),
  monthly_token_limit: z.number().int().exactOptional(),
  monthly_budget_cents: intCentsSchema.exactOptional(),
}) satisfies z.ZodType<UpsertAiProviderRequest>;

export const addAiProviderKeyRequestSchema = z.object({
  label: z.string(),
  raw_key: z.string(),
  scope: aiApiKeyScopeSchema,
  monthly_budget_cents: intCentsSchema.nullable().exactOptional(),
}) satisfies z.ZodType<AddAiProviderKeyRequest>;

export const aiKeyFormatValidationResultSchema = z
  .object({
    provider_id: z.string(),
    key_id: z.string(),
    format_valid: z.boolean(),
    checked_at: z.string(),
    message: z.string(),
  })
  .meta({ id: "AiKeyFormatValidationResult" }) satisfies z.ZodType<AiKeyFormatValidationResult>;

export const setDefaultAiModelRequestSchema = z.object({
  model_id: z.string(),
}) satisfies z.ZodType<{ model_id: string }>;

export const aiFallbackChainEntrySchema = z
  .object({
    provider_id: z.string(),
    model_id: z.string(),
  })
  .meta({ id: "AiFallbackChainEntry" }) satisfies z.ZodType<AiFallbackChainEntry>;

export const aiFallbackPolicySchema = z
  .object({
    organization_id: z.string(),
    enabled: z.boolean(),
    trigger_on: z.array(aiFallbackTriggerSchema),
    ordered_chain: z.array(aiFallbackChainEntrySchema),
  })
  .meta({ id: "AiFallbackPolicy" }) satisfies z.ZodType<AiFallbackPolicy>;

export const saveAiFallbackPolicyRequestSchema = z.object({
  enabled: z.boolean(),
  trigger_on: z.array(aiFallbackTriggerSchema),
  ordered_chain: z.array(aiFallbackChainEntrySchema),
}) satisfies z.ZodType<SaveAiFallbackPolicyRequest>;

/* ── Estúdio de Agentes de IA & Playground ────────────────────────────────── */

export const agentRoleKindSchema = z
  .enum(["specialist", "coordinator"])
  .meta({ id: "AgentRoleKind" }) satisfies z.ZodType<AgentRoleKind>;

export const agentStatusSchema = z
  .enum(["draft", "shadow", "active", "archived"])
  .meta({ id: "AgentStatus" }) satisfies z.ZodType<AgentStatus>;

export const agentToneSchema = z
  .enum(["formal_audit", "analytical_direct", "consultative", "operational_concise"])
  .meta({ id: "AgentTone" }) satisfies z.ZodType<AgentTone>;

export const agentToolPermissionModeSchema = z
  .enum(["read_only", "propose_with_approval", "execute_governed"])
  .meta({ id: "AgentToolPermissionMode" }) satisfies z.ZodType<AgentToolPermissionMode>;

export const agentShareScopeSchema = z
  .enum(["organization", "department_only", "private_owner"])
  .meta({ id: "AgentShareScope" }) satisfies z.ZodType<AgentShareScope>;

export const agentToolBindingSchema = z
  .object({
    connection_id: z.string(),
    connector_slug: z.string(),
    capability_key: z.string(),
    permission_mode: agentToolPermissionModeSchema,
  })
  .meta({ id: "AgentToolBinding" }) satisfies z.ZodType<AgentToolBinding>;

export const agentMemoryConfigSchema = z
  .object({
    short_term_window_messages: z.number().int(),
    persist_entity_context: z.boolean(),
    context_sources: z.array(z.string()),
    max_tokens_per_run: z.number().int(),
    max_cost_per_run_cents: intCentsSchema,
    require_human_approval_for_writes: z.boolean(),
  })
  .meta({ id: "AgentMemoryConfig" }) satisfies z.ZodType<AgentMemoryConfig>;

const partialAgentMemoryConfigSchema = z.object({
  short_term_window_messages: z.number().int().exactOptional(),
  persist_entity_context: z.boolean().exactOptional(),
  context_sources: z.array(z.string()).exactOptional(),
  max_tokens_per_run: z.number().int().exactOptional(),
  max_cost_per_run_cents: intCentsSchema.exactOptional(),
  require_human_approval_for_writes: z.boolean().exactOptional(),
}) satisfies z.ZodType<Partial<AgentMemoryConfig>>;

export const agentVersionSnapshotSchema = z
  .object({
    version: z.number().int(),
    created_at: z.string(),
    summary: z.string(),
    instructions: z.string(),
    model_id: z.string(),
  })
  .meta({ id: "AgentVersionSnapshot" }) satisfies z.ZodType<AgentVersionSnapshot>;

export const paginatedAgentVersionsSchema = paginatedResponseSchema(
  agentVersionSnapshotSchema,
) satisfies z.ZodType<PaginatedResponse<AgentVersionSnapshot>>;

export const agentLinkedWorkflowSchema = z
  .object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    status: workflowStatusSchema,
  })
  .meta({ id: "AgentLinkedWorkflow" }) satisfies z.ZodType<AgentLinkedWorkflow>;

export const agentSummarySchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    code: z.string(),
    name: z.string(),
    description: z.string(),
    role_kind: agentRoleKindSchema,
    status: agentStatusSchema,
    department_label: z.string(),
    tone: agentToneSchema,
    structured_output_rules: z.string().exactOptional(),
    provider_id: z.string().nullable(),
    model_id: z.string().nullable(),
    temperature_tenths: z.number().int(),
    delegated_agent_ids: z.array(z.string()),
    shared_with: agentShareScopeSchema,
    revision: z.number().int(),
    linked_workflows: z.array(agentLinkedWorkflowSchema).exactOptional(),
    updated_at: z.string(),
    deleted_at: z.string().nullable().exactOptional(),
  })
  .meta({ id: "AgentSummary" }) satisfies z.ZodType<AgentSummary>;

export const agentEntitySchema = agentSummarySchema
  .extend({
    instructions: z.string(),
    tool_bindings: z.array(agentToolBindingSchema),
    memory_config: agentMemoryConfigSchema,
  })
  .meta({ id: "AgentEntity" }) satisfies z.ZodType<AgentEntity>;

export const paginatedAgentsSchema = paginatedResponseSchema(
  agentSummarySchema,
) satisfies z.ZodType<PaginatedResponse<AgentSummary>>;

export const agentFilterSchema = z.object({
  cursor: z.string().exactOptional(),
  limit: z.number().int().exactOptional(),
  search: z.string().exactOptional(),
  status: agentStatusSchema.exactOptional(),
}) satisfies z.ZodType<AgentFilter>;

export const createAgentRequestSchema = z.object({
  natural_language_prompt: z.string().exactOptional(),
  role_kind: agentRoleKindSchema.exactOptional(),
  name: z.string().exactOptional(),
  description: z.string().exactOptional(),
  department_label: z.string().exactOptional(),
  tone: agentToneSchema.exactOptional(),
  instructions: z.string().exactOptional(),
  structured_output_rules: z.string().exactOptional(),
  provider_id: z.string().nullable().exactOptional(),
  model_id: z.string().nullable().exactOptional(),
  temperature_tenths: z.number().int().exactOptional(),
  tool_bindings: z.array(agentToolBindingSchema).exactOptional(),
  delegated_agent_ids: z.array(z.string()).exactOptional(),
  memory_config: partialAgentMemoryConfigSchema.exactOptional(),
  shared_with: agentShareScopeSchema.exactOptional(),
}) satisfies z.ZodType<CreateAgentRequest>;

export const updateAgentRequestSchema = z.object({
  expected_revision: z.number().int(),
  version_summary: z.string().exactOptional(),
  name: z.string().exactOptional(),
  description: z.string().exactOptional(),
  role_kind: agentRoleKindSchema.exactOptional(),
  status: agentStatusSchema.exactOptional(),
  department_label: z.string().exactOptional(),
  tone: agentToneSchema.exactOptional(),
  instructions: z.string().exactOptional(),
  structured_output_rules: z.string().exactOptional(),
  provider_id: z.string().nullable().exactOptional(),
  model_id: z.string().nullable().exactOptional(),
  temperature_tenths: z.number().int().exactOptional(),
  tool_bindings: z.array(agentToolBindingSchema).exactOptional(),
  delegated_agent_ids: z.array(z.string()).exactOptional(),
  memory_config: agentMemoryConfigSchema.exactOptional(),
  shared_with: agentShareScopeSchema.exactOptional(),
}) satisfies z.ZodType<UpdateAgentRequest>;

export const runAgentPlaygroundRequestSchema = z.object({
  prompt: z.string(),
}) satisfies z.ZodType<{ prompt: string }>;

export const agentPlaygroundSimulatedToolCallSchema = z
  .object({
    tool_label: z.string(),
    permission_mode: z.string(),
    summary: z.string(),
  })
  .meta({
    id: "AgentPlaygroundSimulatedToolCall",
  }) satisfies z.ZodType<AgentPlaygroundSimulatedToolCall>;

export const agentPlaygroundMessageSchema = z
  .object({
    id: z.string(),
    role: z.enum(["user", "assistant"]),
    content: z.string(),
    simulated_tool_calls: z.array(agentPlaygroundSimulatedToolCallSchema).exactOptional(),
    simulated_delegation: z.array(z.string()).exactOptional(),
    would_pause_for_approval: z.boolean().exactOptional(),
    estimated_tokens: z.number().int(),
    estimated_cost_cents: intCentsSchema,
    created_at: z.string(),
  })
  .meta({ id: "AgentPlaygroundMessage" }) satisfies z.ZodType<AgentPlaygroundMessage>;

/* ── Biblioteca Corporativa de Templates ──────────────────────────────────── */

export const templateKindSchema = z
  .enum(["workflow", "agent"])
  .meta({ id: "TemplateKind" }) satisfies z.ZodType<TemplateKind>;

export const templateSegmentSchema = z
  .enum(["varejo", "contabil", "comercial", "financeiro", "operacoes"])
  .meta({ id: "TemplateSegment" }) satisfies z.ZodType<TemplateSegment>;

export const templateItemSchema = z
  .object({
    id: z.string(),
    kind: templateKindSchema,
    segment: templateSegmentSchema,
    name: z.string(),
    short_description: z.string(),
    required_connector_slugs: z.array(z.string()),
    estimated_setup_minutes: z.number().int(),
    deterministic_nodes_count: z.number().int(),
    ai_nodes_count: z.number().int(),
    highlights: z.array(z.string()),
    preview_steps: z.array(z.string()),
  })
  .meta({ id: "TemplateItem" }) satisfies z.ZodType<TemplateItem>;

export const templateItemListSchema = z.array(templateItemSchema) satisfies z.ZodType<
  TemplateItem[]
>;

export const listTemplatesQuerySchema = z.object({
  kind: templateKindSchema.exactOptional(),
  segment: templateSegmentSchema.exactOptional(),
}) satisfies z.ZodType<{ kind?: TemplateKind; segment?: TemplateSegment }>;

export const installedTemplateResultSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("workflow"),
      template_id: z.string(),
      created_id: z.string(),
      target_route: z.string(),
      workflow: workflowDetailSchema,
    }),
    z.object({
      kind: z.literal("agent"),
      template_id: z.string(),
      created_id: z.string(),
      target_route: z.string(),
      agent: agentEntitySchema,
    }),
  ])
  .meta({ id: "InstalledTemplateResult" }) satisfies z.ZodType<InstalledTemplateResult>;
