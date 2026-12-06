/**
 * Contratos tipados da Central de Integrações v2 — Vértice (PROMPT-LV-19).
 * Inclui VerticeSchema (subconjunto tipado de JSON Schema), CapabilityRiskProfile,
 * capacidades por conexão, OAuth em 2 etapas, teste estruturado e operações REST nomeadas.
 * Zero `any`, zero `float` financeiro.
 */

export type ConnectorCategory =
  | "google_workspace"
  | "communication"
  | "crm"
  | "productivity"
  | "support"
  | "erp_business"
  | "data"
  | "marketing_ecommerce"
  | "generic_api";

export type ConnectorAvailability = "available" | "beta_preview" | "planned";

export type ConnectorAuthType =
  | "oauth2"
  | "api_key"
  | "basic"
  | "webhook_secret"
  | "custom_http";

export type ConnectorCapabilityFieldType =
  | "string"
  | "number"
  | "boolean"
  | "object"
  | "array";

export type VerticeSchemaType =
  | "object"
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "array";

export type VerticeSchemaFormat =
  | "date"
  | "date-time"
  | "email"
  | "uri"
  | "decimal"
  | "cpf_cnpj"
  | "multiline"
  | "json";

export interface VerticeSchemaProperty {
  type: VerticeSchemaType;
  title?: string;
  description?: string;
  enum?: string[];
  format?: VerticeSchemaFormat;
  default?: string | number | boolean;
  placeholder?: string;
  items?: VerticeSchemaProperty;
  properties?: Record<string, VerticeSchemaProperty>;
  required?: string[];
}

/** Subconjunto tipado e renderizável de JSON Schema para inputs e outputs de capacidades. */
export interface VerticeSchema {
  type: "object";
  properties: Record<string, VerticeSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

export type CapabilityRiskDeclaredBy = "vertice" | "provider" | "org_override";

export interface CapabilityRiskProfile {
  reads_external: boolean;
  writes_external: boolean;
  destructive: boolean;
  idempotent: boolean;
  declared_by: CapabilityRiskDeclaredBy;
  provider_hints?: Record<string, unknown>;
}

export type CapabilitySource = "catalog" | "openapi" | "http_operation" | "mcp";

export type TriggerDeliveryMode = "webhook" | "polling" | "stream";

export type CustomHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ConnectorCapabilityOutputField {
  key: string;
  label: string;
  type: ConnectorCapabilityFieldType;
  example: string;
}

export interface ConnectorCapability {
  key: string;
  kind: "trigger" | "action";
  label: string;
  description: string;
  source: CapabilitySource;
  input_schema: VerticeSchema;
  output_schema?: VerticeSchema;
  risk_profile: CapabilityRiskProfile;
  schema_hash: string;
  trigger_delivery?: TriggerDeliveryMode;
  monetary_amount_field?: string;
  deprecated?: boolean;
  /** Metadados opcionais para operações nomeadas em `custom-rest-api`. */
  http_method?: CustomHttpMethod;
  http_path?: string;
  sample_output_fields: ConnectorCapabilityOutputField[];
}

export type ConnectorConfigFieldType =
  | "text"
  | "secret"
  | "url"
  | "select"
  | "number"
  | "boolean"
  | "multiline"
  | "json"
  | "secret_ref"
  | "certificate";

export interface ConnectorConfigField {
  key: string;
  label: string;
  type: ConnectorConfigFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  helper_text?: string;
}

export interface ConnectorDefinition {
  slug: string;
  name: string;
  short_description: string;
  category: ConnectorCategory;
  availability: ConnectorAvailability;
  auth_type: ConnectorAuthType;
  icon_key: string;
  scopes: string[];
  config_fields: ConnectorConfigField[];
  capabilities: ConnectorCapability[];
  docs_notes: string;
}

export type ConnectionStatus =
  | "pending_authorization"
  | "active"
  | "needs_reauth"
  | "expired"
  | "error"
  | "rate_limited"
  | "disabled";

export type ConnectionEnvironment = "production" | "shadow" | "draft";

export interface ConnectorConnection {
  id: string;
  organization_id: string;
  connector_slug: string;
  account_label: string;
  environment: ConnectionEnvironment;
  status: ConnectionStatus;
  auth_type: ConnectorAuthType;
  masked_credential_preview: string;
  scopes: string[];
  config_summary: Record<string, string>;
  /** Data de vencimento de credencial ou Certificado Digital A1 (ISO-8601 UTC), quando aplicável. */
  credential_expires_at?: string | null;
  last_tested_at: string | null;
  last_test_note: string | null;
  created_at: string;
  usage_workflow_ids: string[];
  /** IDs de agentes da organização que vinculam ferramentas nesta conexão (derivado dinamicamente). */
  usage_agent_ids?: string[];
}

export interface ConnectionUsageLog {
  id: string;
  connection_id: string;
  workflow_id: string;
  workflow_code: string;
  workflow_name: string;
  /** Origem do uso: fluxo do editor ou agente de IA (padrão: "workflow"). */
  source_kind?: "workflow" | "agent";
  agent_id?: string;
  capability_key: string;
  last_used_at: string;
  calls_7d: number;
}

export interface CreateConnectionRequest {
  connector_slug: string;
  account_label: string;
  environment: ConnectionEnvironment;
  scopes?: string[];
  config_values?: Record<string, string>;
  credential_expires_at?: string | null;
}

export interface UpdateConnectionRequest {
  account_label?: string;
  environment?: ConnectionEnvironment;
  scopes?: string[];
  config_values?: Record<string, string>;
  credential_expires_at?: string | null;
}

export interface TestConnectionRequest {
  connector_slug: string;
  account_label?: string;
  environment?: ConnectionEnvironment;
  scopes?: string[];
  config_values?: Record<string, string>;
  credential_expires_at?: string | null;
}

export interface ConnectionTestResult {
  ok: boolean;
  /** Latência simulada/medida em milissegundos inteiros (zero float). */
  latency_ms: number;
  http_status: number;
  missing_scopes: string[];
  /** Dias inteiros até o vencimento do certificado/credencial, ou null se não aplicável. */
  certificate_expires_in_days: number | null;
  summary: string;
  tested_at: string;
  connection_id?: string;
}

export interface OAuthInitiationResult {
  connection_id: string;
  connector_slug: string;
  authorization_url: string;
  state: string;
  status: ConnectionStatus;
  expires_at: string;
  simulated: boolean;
  notice: string;
}

export interface CustomHttpOperationInputField {
  key: string;
  label: string;
  type: "string" | "number" | "integer" | "boolean";
  required: boolean;
  description?: string;
  default_value?: string;
}

export interface UpsertCustomHttpOperationRequest {
  key?: string;
  label: string;
  description?: string;
  method: CustomHttpMethod;
  path: string;
  risk_profile: CapabilityRiskProfile;
  input_fields: CustomHttpOperationInputField[];
  /** JSON de exemplo de saída usado para inferir `output_schema` e `sample_output_fields`. */
  sample_output_json?: string;
  monetary_amount_field?: string;
}

/** Escopos de ambiente para o Cofre de Variáveis e Segredos (Etapa 10 / PROMPT-LV-10). */
export type VariableEnvironment = "all" | "draft" | "shadow" | "production";

export interface EnvironmentVariable {
  id: string;
  organization_id: string;
  key: string;
  value_preview: string;
  is_secret: boolean;
  environment: VariableEnvironment;
  description: string;
  updated_at: string;
  used_in_workflow_ids: string[];
  /** IDs de conexões que referenciam este segredo/variável via campo `secret_ref`. */
  used_in_connection_ids?: string[];
}

export interface UpsertVariableRequest {
  id?: string;
  key: string;
  value?: string;
  is_secret: boolean;
  environment: VariableEnvironment;
  description: string;
}
