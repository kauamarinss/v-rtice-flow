/**
 * Contratos tipados da Central de Integrações — Vértice (Etapa 9 / PROMPT-LV-09).
 * Tudo orientado a metadados (`ConnectorDefinition`) para reutilização no
 * Estúdio de Agentes (LV-11) e Editor Visual v2 (LV-12). Zero `any`.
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

export type ConnectorAvailability = "available_demo" | "beta_preview" | "planned";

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
  sample_output_fields: ConnectorCapabilityOutputField[];
}

export interface ConnectorConfigField {
  key: string;
  label: string;
  type: "text" | "secret" | "url" | "select";
  required: boolean;
  placeholder?: string;
  options?: string[];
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
  | "configured_demo"
  | "needs_reauth_demo"
  | "disconnected";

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
}

export interface UpdateConnectionRequest {
  account_label?: string;
  environment?: ConnectionEnvironment;
  scopes?: string[];
  config_values?: Record<string, string>;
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
}

export interface UpsertVariableRequest {
  id?: string;
  key: string;
  value?: string;
  is_secret: boolean;
  environment: VariableEnvironment;
  description: string;
}
