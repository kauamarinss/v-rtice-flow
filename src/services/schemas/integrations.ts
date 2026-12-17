import * as z from "zod";
import type {
  ApproveMcpToolChangeRequest,
  CapabilityRiskDeclaredBy,
  CapabilityRiskProfile,
  CapabilitySource,
  CompleteConnectionOAuthRequest,
  ConnectionEnvironment,
  ConnectionStatus,
  ConnectionTestResult,
  ConnectionUsageLog,
  ConnectorAuthType,
  ConnectorAvailability,
  ConnectorCapability,
  ConnectorCapabilityFieldType,
  ConnectorCapabilityOutputField,
  ConnectorCategory,
  ConnectorConfigField,
  ConnectorConfigFieldType,
  ConnectorConnection,
  ConnectorDefinition,
  CreateConnectionRequest,
  CreateMcpConnectionRequest,
  CustomHttpMethod,
  CustomHttpOperationInputField,
  DiscoverMcpServerRequest,
  EnvironmentVariable,
  EnvironmentVariableWorkflowRef,
  McpAuthMethod,
  McpDataClassification,
  McpDiscoveredTool,
  McpDomainAllowlistRule,
  McpInputRequiredBehavior,
  McpServerDiscoveryResult,
  McpServerMetadata,
  McpToolChangeKind,
  McpToolPermissionMode,
  McpToolPolicy,
  McpToolSchemaChange,
  McpToolSuspensionScope,
  McpTransportKind,
  OAuthInitiationResult,
  PaginatedResponse,
  TestConnectionRequest,
  TriggerDeliveryMode,
  UpdateConnectionRequest,
  UpdateMcpToolPoliciesRequest,
  UpsertCustomHttpOperationRequest,
  UpsertMcpDomainRuleRequest,
  UpsertVariableRequest,
  VariableEnvironment,
  VerticeSchema,
  VerticeSchemaFormat,
  VerticeSchemaProperty,
  VerticeSchemaType,
} from "@/types/verticeApi";
import { paginatedResponseSchema } from "./common";

export const connectorCategorySchema = z
  .enum([
    "google_workspace",
    "communication",
    "crm",
    "productivity",
    "support",
    "erp_business",
    "data",
    "marketing_ecommerce",
    "generic_api",
    "mcp_servers",
  ])
  .meta({ id: "ConnectorCategory" }) satisfies z.ZodType<ConnectorCategory>;

export const connectorAvailabilitySchema = z
  .enum(["available", "beta_preview", "planned"])
  .meta({ id: "ConnectorAvailability" }) satisfies z.ZodType<ConnectorAvailability>;

export const connectorAuthTypeSchema = z
  .enum(["oauth2", "api_key", "basic", "webhook_secret", "custom_http", "mcp"])
  .meta({ id: "ConnectorAuthType" }) satisfies z.ZodType<ConnectorAuthType>;

export const connectorCapabilityFieldTypeSchema = z
  .enum(["string", "number", "boolean", "object", "array"])
  .meta({ id: "ConnectorCapabilityFieldType" }) satisfies z.ZodType<ConnectorCapabilityFieldType>;

export const verticeSchemaTypeSchema = z
  .enum(["object", "string", "number", "integer", "boolean", "array"])
  .meta({ id: "VerticeSchemaType" }) satisfies z.ZodType<VerticeSchemaType>;

export const verticeSchemaFormatSchema = z
  .enum(["date", "date-time", "email", "uri", "decimal", "cpf_cnpj", "multiline", "json"])
  .meta({ id: "VerticeSchemaFormat" }) satisfies z.ZodType<VerticeSchemaFormat>;

export const verticeSchemaPropertySchema: z.ZodType<VerticeSchemaProperty> = z
  .lazy(() =>
    z.object({
      type: verticeSchemaTypeSchema,
      title: z.string().exactOptional(),
      description: z.string().exactOptional(),
      enum: z.array(z.string()).exactOptional(),
      format: verticeSchemaFormatSchema.exactOptional(),
      default: z.union([z.string(), z.number(), z.boolean()]).exactOptional(),
      placeholder: z.string().exactOptional(),
      items: verticeSchemaPropertySchema.exactOptional(),
      properties: z.record(z.string(), verticeSchemaPropertySchema).exactOptional(),
      required: z.array(z.string()).exactOptional(),
    }),
  )
  .meta({ id: "VerticeSchemaProperty" });

export const verticeSchemaSchema = z
  .object({
    type: z.literal("object"),
    properties: z.record(z.string(), verticeSchemaPropertySchema),
    required: z.array(z.string()).exactOptional(),
    additionalProperties: z.boolean().exactOptional(),
  })
  .meta({ id: "VerticeSchema" }) satisfies z.ZodType<VerticeSchema>;

export const capabilityRiskDeclaredBySchema = z
  .enum(["vertice", "provider", "org_override"])
  .meta({ id: "CapabilityRiskDeclaredBy" }) satisfies z.ZodType<CapabilityRiskDeclaredBy>;

export const capabilityRiskProfileSchema = z
  .object({
    reads_external: z.boolean(),
    writes_external: z.boolean(),
    destructive: z.boolean(),
    idempotent: z.boolean(),
    declared_by: capabilityRiskDeclaredBySchema,
    provider_hints: z.record(z.string(), z.unknown()).exactOptional(),
  })
  .meta({ id: "CapabilityRiskProfile" }) satisfies z.ZodType<CapabilityRiskProfile>;

export const capabilitySourceSchema = z
  .enum(["catalog", "openapi", "http_operation", "mcp"])
  .meta({ id: "CapabilitySource" }) satisfies z.ZodType<CapabilitySource>;

export const triggerDeliveryModeSchema = z
  .enum(["webhook", "polling", "stream"])
  .meta({ id: "TriggerDeliveryMode" }) satisfies z.ZodType<TriggerDeliveryMode>;

export const customHttpMethodSchema = z
  .enum(["GET", "POST", "PUT", "PATCH", "DELETE"])
  .meta({ id: "CustomHttpMethod" }) satisfies z.ZodType<CustomHttpMethod>;

export const connectorCapabilityOutputFieldSchema = z
  .object({
    key: z.string(),
    label: z.string(),
    type: connectorCapabilityFieldTypeSchema,
    example: z.string(),
  })
  .meta({
    id: "ConnectorCapabilityOutputField",
  }) satisfies z.ZodType<ConnectorCapabilityOutputField>;

/* ── MCP Governado ────────────────────────────────────────────────────────── */

export const mcpTransportKindSchema = z
  .enum(["streamable_http", "on_prem_gateway_planned"])
  .meta({ id: "McpTransportKind" }) satisfies z.ZodType<McpTransportKind>;

export const mcpAuthMethodSchema = z
  .enum(["oauth_2_1", "static_header", "secret_ref"])
  .meta({ id: "McpAuthMethod" }) satisfies z.ZodType<McpAuthMethod>;

export const mcpDataClassificationSchema = z
  .enum(["public_operational", "internal_business", "fiscal_pii_restricted"])
  .meta({ id: "McpDataClassification" }) satisfies z.ZodType<McpDataClassification>;

export const mcpInputRequiredBehaviorSchema = z
  .enum(["create_human_pending", "fail_step"])
  .meta({ id: "McpInputRequiredBehavior" }) satisfies z.ZodType<McpInputRequiredBehavior>;

export const mcpToolPermissionModeSchema = z
  .enum(["read_only", "propose_with_approval", "execute_governed"])
  .meta({ id: "McpToolPermissionMode" }) satisfies z.ZodType<McpToolPermissionMode>;

export const mcpToolSuspensionScopeSchema = z
  .enum(["none", "agents_only", "flows_and_agents"])
  .meta({ id: "McpToolSuspensionScope" }) satisfies z.ZodType<McpToolSuspensionScope>;

export const mcpToolChangeKindSchema = z
  .enum(["description_changed", "schema_changed"])
  .meta({ id: "McpToolChangeKind" }) satisfies z.ZodType<McpToolChangeKind>;

export const mcpToolSchemaChangeSchema = z
  .object({
    tool_key: z.string(),
    tool_label: z.string(),
    kind: mcpToolChangeKindSchema,
    detected_at: z.string(),
    previous_schema_hash: z.string(),
    next_schema_hash: z.string(),
    previous_description: z.string(),
    next_description: z.string(),
    previous_input_schema: verticeSchemaSchema,
    next_input_schema: verticeSchemaSchema,
    suspension_scope: mcpToolSuspensionScopeSchema,
    reason: z.string(),
  })
  .meta({ id: "McpToolSchemaChange" }) satisfies z.ZodType<McpToolSchemaChange>;

export const mcpToolPolicySchema = z
  .object({
    tool_key: z.string(),
    enabled: z.boolean(),
    confirmed_risk_profile: capabilityRiskProfileSchema,
    risk_confirmed_by_admin: z.boolean(),
    permission_mode: mcpToolPermissionModeSchema,
    on_input_required: mcpInputRequiredBehaviorSchema,
    max_calls_per_run: z.number().int(),
    approved_schema_hash: z.string(),
    approved_description_hash: z.string(),
    suspension_scope: mcpToolSuspensionScopeSchema,
    pending_change: mcpToolSchemaChangeSchema.nullable().exactOptional(),
  })
  .meta({ id: "McpToolPolicy" }) satisfies z.ZodType<McpToolPolicy>;

export const mcpServerMetadataSchema = z
  .object({
    endpoint_url: z.string(),
    transport: mcpTransportKindSchema,
    auth_method: mcpAuthMethodSchema,
    server_name: z.string(),
    server_version: z.string(),
    protocol_version: z.string(),
    resources_count: z.number().int(),
    data_classification: mcpDataClassificationSchema,
    allows_fiscal_pii: z.boolean(),
    discovered_at: z.string(),
    tool_policies: z.record(z.string(), mcpToolPolicySchema),
  })
  .meta({ id: "McpServerMetadata" }) satisfies z.ZodType<McpServerMetadata>;

export const discoverMcpServerRequestSchema = z.object({
  endpoint_url: z.string(),
  transport: mcpTransportKindSchema,
  auth_method: mcpAuthMethodSchema,
  auth_header_name: z.string().exactOptional(),
  auth_token: z.string().exactOptional(),
  secret_ref: z.string().exactOptional(),
  allows_fiscal_pii: z.boolean().exactOptional(),
}) satisfies z.ZodType<DiscoverMcpServerRequest>;

export const mcpDiscoveredToolSchema = z
  .object({
    key: z.string(),
    label: z.string(),
    description: z.string(),
    input_schema: verticeSchemaSchema,
    output_schema: verticeSchemaSchema,
    server_risk_hint: capabilityRiskProfileSchema,
    schema_hash: z.string(),
    description_hash: z.string(),
    sample_output_fields: z.array(connectorCapabilityOutputFieldSchema),
  })
  .meta({ id: "McpDiscoveredTool" }) satisfies z.ZodType<McpDiscoveredTool>;

export const mcpServerDiscoveryResultSchema = z
  .object({
    server_name: z.string(),
    server_version: z.string(),
    protocol_version: z.string(),
    detected_auth_method: mcpAuthMethodSchema,
    resources_count: z.number().int(),
    tools: z.array(mcpDiscoveredToolSchema),
    discovered_at: z.string(),
    simulated: z.boolean(),
    notice: z.string(),
  })
  .meta({ id: "McpServerDiscoveryResult" }) satisfies z.ZodType<McpServerDiscoveryResult>;

export const connectionEnvironmentSchema = z
  .enum(["production", "shadow", "draft"])
  .meta({ id: "ConnectionEnvironment" }) satisfies z.ZodType<ConnectionEnvironment>;

export const connectionStatusSchema = z
  .enum([
    "pending_authorization",
    "active",
    "needs_reauth",
    "expired",
    "error",
    "rate_limited",
    "disabled",
  ])
  .meta({ id: "ConnectionStatus" }) satisfies z.ZodType<ConnectionStatus>;

export const createMcpConnectionRequestSchema = z.object({
  idempotency_key: z.string(),
  account_label: z.string(),
  environment: connectionEnvironmentSchema,
  endpoint_url: z.string(),
  transport: mcpTransportKindSchema,
  auth_method: mcpAuthMethodSchema,
  auth_header_name: z.string().exactOptional(),
  auth_token: z.string().exactOptional(),
  secret_ref: z.string().exactOptional(),
  data_classification: mcpDataClassificationSchema,
  allows_fiscal_pii: z.boolean(),
  discovery: mcpServerDiscoveryResultSchema,
  tool_policies: z.array(mcpToolPolicySchema),
}) satisfies z.ZodType<CreateMcpConnectionRequest>;

export const updateMcpToolPoliciesRequestSchema = z.object({
  tool_policies: z.array(mcpToolPolicySchema),
}) satisfies z.ZodType<UpdateMcpToolPoliciesRequest>;

export const approveMcpToolChangeRequestSchema = z.object({
  idempotency_key: z.string(),
}) satisfies z.ZodType<ApproveMcpToolChangeRequest>;

export const mcpDomainAllowlistRuleSchema = z
  .object({
    id: z.string(),
    domain_pattern: z.string(),
    status: z.enum(["allowed", "blocked"]),
    note: z.string(),
    updated_at: z.string(),
    updated_by: z.string(),
  })
  .meta({ id: "McpDomainAllowlistRule" }) satisfies z.ZodType<McpDomainAllowlistRule>;

export const mcpDomainAllowlistRuleListSchema = z.array(
  mcpDomainAllowlistRuleSchema,
) satisfies z.ZodType<McpDomainAllowlistRule[]>;

export const upsertMcpDomainRuleRequestSchema = z.object({
  id: z.string().exactOptional(),
  domain_pattern: z.string(),
  status: z.enum(["allowed", "blocked"]),
  note: z.string(),
}) satisfies z.ZodType<UpsertMcpDomainRuleRequest>;

/* ── Conectores, Conexões, Capacidades & Operações HTTP Customizadas ──────── */

export const connectorCapabilitySchema = z
  .object({
    key: z.string(),
    kind: z.enum(["trigger", "action"]),
    label: z.string(),
    description: z.string(),
    source: capabilitySourceSchema,
    input_schema: verticeSchemaSchema,
    output_schema: verticeSchemaSchema.exactOptional(),
    risk_profile: capabilityRiskProfileSchema,
    schema_hash: z.string(),
    trigger_delivery: triggerDeliveryModeSchema.exactOptional(),
    monetary_amount_field: z.string().exactOptional(),
    deprecated: z.boolean().exactOptional(),
    http_method: customHttpMethodSchema.exactOptional(),
    http_path: z.string().exactOptional(),
    mcp_policy: mcpToolPolicySchema.exactOptional(),
    sample_output_fields: z.array(connectorCapabilityOutputFieldSchema),
  })
  .meta({ id: "ConnectorCapability" }) satisfies z.ZodType<ConnectorCapability>;

export const connectorCapabilityListSchema = z.array(connectorCapabilitySchema) satisfies z.ZodType<
  ConnectorCapability[]
>;

export const connectorConfigFieldTypeSchema = z
  .enum([
    "text",
    "secret",
    "url",
    "select",
    "number",
    "boolean",
    "multiline",
    "json",
    "secret_ref",
    "certificate",
  ])
  .meta({ id: "ConnectorConfigFieldType" }) satisfies z.ZodType<ConnectorConfigFieldType>;

export const connectorConfigFieldSchema = z
  .object({
    key: z.string(),
    label: z.string(),
    type: connectorConfigFieldTypeSchema,
    required: z.boolean(),
    placeholder: z.string().exactOptional(),
    options: z.array(z.string()).exactOptional(),
    helper_text: z.string().exactOptional(),
  })
  .meta({ id: "ConnectorConfigField" }) satisfies z.ZodType<ConnectorConfigField>;

export const connectorDefinitionSchema = z
  .object({
    slug: z.string(),
    name: z.string(),
    short_description: z.string(),
    category: connectorCategorySchema,
    availability: connectorAvailabilitySchema,
    auth_type: connectorAuthTypeSchema,
    icon_key: z.string(),
    scopes: z.array(z.string()),
    config_fields: z.array(connectorConfigFieldSchema),
    capabilities: z.array(connectorCapabilitySchema),
    docs_notes: z.string(),
  })
  .meta({ id: "ConnectorDefinition" }) satisfies z.ZodType<ConnectorDefinition>;

export const connectorDefinitionListSchema = z.array(connectorDefinitionSchema) satisfies z.ZodType<
  ConnectorDefinition[]
>;

export const connectorConnectionSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    connector_slug: z.string(),
    account_label: z.string(),
    environment: connectionEnvironmentSchema,
    status: connectionStatusSchema,
    auth_type: connectorAuthTypeSchema,
    masked_credential_preview: z.string(),
    scopes: z.array(z.string()),
    config_summary: z.record(z.string(), z.string()),
    credential_expires_at: z.string().nullable().exactOptional(),
    last_tested_at: z.string().nullable(),
    last_test_note: z.string().nullable(),
    created_at: z.string(),
    usage_workflow_ids: z.array(z.string()),
    usage_agent_ids: z.array(z.string()).exactOptional(),
    mcp_metadata: mcpServerMetadataSchema.nullable().exactOptional(),
  })
  .meta({ id: "ConnectorConnection" }) satisfies z.ZodType<ConnectorConnection>;

export const connectorConnectionListSchema = z.array(connectorConnectionSchema) satisfies z.ZodType<
  ConnectorConnection[]
>;

export const listConnectionsQuerySchema = z.object({
  connector_slug: z.string().exactOptional(),
}) satisfies z.ZodType<{ connector_slug?: string }>;

export const createConnectionRequestSchema = z.object({
  connector_slug: z.string(),
  account_label: z.string(),
  environment: connectionEnvironmentSchema,
  scopes: z.array(z.string()).exactOptional(),
  config_values: z.record(z.string(), z.string()).exactOptional(),
  credential_expires_at: z.string().nullable().exactOptional(),
}) satisfies z.ZodType<CreateConnectionRequest>;

export const updateConnectionRequestSchema = z.object({
  account_label: z.string().exactOptional(),
  environment: connectionEnvironmentSchema.exactOptional(),
  scopes: z.array(z.string()).exactOptional(),
  config_values: z.record(z.string(), z.string()).exactOptional(),
  credential_expires_at: z.string().nullable().exactOptional(),
}) satisfies z.ZodType<UpdateConnectionRequest>;

export const testConnectionRequestSchema = z.object({
  connector_slug: z.string(),
  account_label: z.string().exactOptional(),
  environment: connectionEnvironmentSchema.exactOptional(),
  scopes: z.array(z.string()).exactOptional(),
  config_values: z.record(z.string(), z.string()).exactOptional(),
  credential_expires_at: z.string().nullable().exactOptional(),
}) satisfies z.ZodType<TestConnectionRequest>;

export const connectionTestResultSchema = z
  .object({
    ok: z.boolean(),
    latency_ms: z.number().int(),
    http_status: z.number().int(),
    missing_scopes: z.array(z.string()),
    certificate_expires_in_days: z.number().int().nullable(),
    summary: z.string(),
    tested_at: z.string(),
    connection_id: z.string().exactOptional(),
  })
  .meta({ id: "ConnectionTestResult" }) satisfies z.ZodType<ConnectionTestResult>;

export const oauthInitiationResultSchema = z
  .object({
    connection_id: z.string(),
    connector_slug: z.string(),
    authorization_url: z.string(),
    state: z.string(),
    status: connectionStatusSchema,
    expires_at: z.string(),
    simulated: z.boolean(),
    notice: z.string(),
  })
  .meta({ id: "OAuthInitiationResult" }) satisfies z.ZodType<OAuthInitiationResult>;

export const completeConnectionOAuthRequestSchema = z.object({
  code: z.string(),
  state: z.string(),
}) satisfies z.ZodType<CompleteConnectionOAuthRequest>;

export const customHttpOperationInputFieldSchema = z
  .object({
    key: z.string(),
    label: z.string(),
    type: z.enum(["string", "number", "integer", "boolean"]),
    required: z.boolean(),
    description: z.string().exactOptional(),
    default_value: z.string().exactOptional(),
  })
  .meta({ id: "CustomHttpOperationInputField" }) satisfies z.ZodType<CustomHttpOperationInputField>;

export const upsertCustomHttpOperationRequestSchema = z.object({
  key: z.string().exactOptional(),
  label: z.string(),
  description: z.string().exactOptional(),
  method: customHttpMethodSchema,
  path: z.string(),
  risk_profile: capabilityRiskProfileSchema,
  input_fields: z.array(customHttpOperationInputFieldSchema),
  sample_output_json: z.string().exactOptional(),
  monetary_amount_field: z.string().exactOptional(),
}) satisfies z.ZodType<UpsertCustomHttpOperationRequest>;

export const connectionUsageLogSchema = z
  .object({
    id: z.string(),
    connection_id: z.string(),
    workflow_id: z.string(),
    workflow_code: z.string(),
    workflow_name: z.string(),
    source_kind: z.enum(["workflow", "agent"]).exactOptional(),
    agent_id: z.string().exactOptional(),
    capability_key: z.string(),
    last_used_at: z.string(),
    calls_7d: z.number().int(),
  })
  .meta({ id: "ConnectionUsageLog" }) satisfies z.ZodType<ConnectionUsageLog>;

export const paginatedConnectionUsageSchema = paginatedResponseSchema(
  connectionUsageLogSchema,
) satisfies z.ZodType<PaginatedResponse<ConnectionUsageLog>>;

/* ── Variáveis e Segredos ─────────────────────────────────────────────────── */

export const variableEnvironmentSchema = z
  .enum(["all", "draft", "shadow", "production"])
  .meta({ id: "VariableEnvironment" }) satisfies z.ZodType<VariableEnvironment>;

export const environmentVariableWorkflowRefSchema = z
  .object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
  })
  .meta({
    id: "EnvironmentVariableWorkflowRef",
  }) satisfies z.ZodType<EnvironmentVariableWorkflowRef>;

export const environmentVariableSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    key: z.string(),
    value_preview: z.string(),
    is_secret: z.boolean(),
    environment: variableEnvironmentSchema,
    description: z.string(),
    updated_at: z.string(),
    used_in_workflow_ids: z.array(z.string()),
    used_in_workflows: z.array(environmentVariableWorkflowRefSchema).exactOptional(),
    used_in_connection_ids: z.array(z.string()).exactOptional(),
  })
  .meta({ id: "EnvironmentVariable" }) satisfies z.ZodType<EnvironmentVariable>;

export const environmentVariableListSchema = z.array(environmentVariableSchema) satisfies z.ZodType<
  EnvironmentVariable[]
>;

export const listVariablesQuerySchema = z.object({
  environment: variableEnvironmentSchema.exactOptional(),
}) satisfies z.ZodType<{ environment?: VariableEnvironment }>;

export const upsertVariableRequestSchema = z.object({
  id: z.string().exactOptional(),
  key: z.string(),
  value: z.string().exactOptional(),
  is_secret: z.boolean(),
  environment: variableEnvironmentSchema,
  description: z.string(),
}) satisfies z.ZodType<UpsertVariableRequest>;
