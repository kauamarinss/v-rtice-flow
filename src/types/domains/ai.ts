/**
 * Contratos tipados da Central de Provedores de IA (BYOK) — Vértice (Etapa 10 / PROMPT-LV-10).
 * Regras: todos os valores monetários e limites financeiros são estritamente em centavos inteiros
 * (`*_cents`), nunca `float`; zero `any`.
 */

export type AiProviderKind =
  "openai" | "anthropic" | "google_gemini" | "deepseek" | "openrouter" | "local_self_hosted";

export type AiProviderStatus = "active" | "degraded" | "disabled" | "planned_local";

export type AiApiKeyScope = "organization" | "agent_override" | "workflow_override";

export type AiApiKeyStatus = "active" | "revoked" | "expired";

export type AiFallbackTrigger = "rate_limit_429" | "timeout" | "provider_5xx";

export interface AiModelOption {
  id: string;
  label: string;
  context_window_tokens: number;
  /** Custo estimado de entrada por 1M tokens em centavos inteiros (zero float). */
  input_cost_per_1m_cents: number;
  /** Custo estimado de saída por 1M tokens em centavos inteiros (zero float). */
  output_cost_per_1m_cents: number;
  supports_tools: boolean;
  supports_json_schema: boolean;
}

export interface AiApiKeyRecord {
  id: string;
  label: string;
  masked_key: string;
  scope: AiApiKeyScope;
  status: AiApiKeyStatus;
  last_checked_at: string | null;
  /** Teto mensal opcional dedicado à chave em centavos inteiros (null = segue limite do provedor). */
  monthly_budget_cents: number | null;
  /** Gasto estimado nos últimos 30 dias em centavos inteiros. */
  estimated_spend_cents: number;
  /** Consumo estimado em tokens inteiros nos últimos 30 dias. */
  estimated_tokens_30d: number;
  /** Última mensagem local de checagem de formato (UI-HONESTY-01). */
  last_check_note?: string | null;
}

export interface AiProviderConfig {
  id: string;
  organization_id: string;
  kind: AiProviderKind;
  display_name: string;
  status: AiProviderStatus;
  /** URL base opcional para OpenRouter ou endpoints compatíveis/locais (vLLM, Ollama). */
  base_url?: string | null;
  is_default_provider: boolean;
  default_model_id: string;
  available_models: AiModelOption[];
  keys: AiApiKeyRecord[];
  /** Limite mensal de tokens (inteiro). */
  monthly_token_limit: number;
  /** Teto mensal em centavos inteiros (zero float). */
  monthly_budget_cents: number;
  /** Tokens estimados nos últimos 30 dias (inteiro). */
  estimated_tokens_30d: number;
  /** Gasto estimado nos últimos 30 dias em centavos inteiros (zero float). */
  estimated_spend_cents: number;
  /** Latência mediana em milissegundos inteiros. */
  latency_p50_ms: number | null;
}

export interface AiFallbackChainEntry {
  provider_id: string;
  model_id: string;
}

export interface AiFallbackPolicy {
  organization_id: string;
  enabled: boolean;
  trigger_on: AiFallbackTrigger[];
  ordered_chain: AiFallbackChainEntry[];
}

export interface UpsertAiProviderRequest {
  id?: string;
  kind: AiProviderKind;
  display_name: string;
  status?: AiProviderStatus;
  base_url?: string | null;
  is_default_provider?: boolean;
  default_model_id?: string;
  monthly_token_limit?: number;
  monthly_budget_cents?: number;
}

export interface AddAiProviderKeyRequest {
  label: string;
  raw_key: string;
  scope: AiApiKeyScope;
  monthly_budget_cents?: number | null;
}

export interface AiKeyFormatValidationResult {
  provider_id: string;
  key_id: string;
  format_valid: boolean;
  checked_at: string;
  message: string;
}

export interface SaveAiFallbackPolicyRequest {
  organization_id?: string;
  enabled: boolean;
  trigger_on: AiFallbackTrigger[];
  ordered_chain: AiFallbackChainEntry[];
}

/* ── Estúdio de Agentes de IA & Orquestração Multi-Agente (Etapa 11 / PROMPT-LV-11) ── */

export type AgentRoleKind = "specialist" | "coordinator";

export type AgentStatus = "draft" | "shadow" | "active" | "archived";

export type AgentTone =
  "formal_audit" | "analytical_direct" | "consultative" | "operational_concise";

export type AgentToolPermissionMode = "read_only" | "propose_with_approval" | "execute_governed";

export type AgentShareScope = "organization" | "department_only" | "private_owner";

export interface AgentToolBinding {
  connection_id: string;
  connector_slug: string;
  capability_key: string;
  permission_mode: AgentToolPermissionMode;
}

export interface AgentMemoryConfig {
  short_term_window_messages: number;
  persist_entity_context: boolean;
  context_sources: string[];
  max_tokens_per_run: number;
  /** Teto de custo por execução em centavos inteiros exatos (zero float). */
  max_cost_per_run_cents: number;
  require_human_approval_for_writes: boolean;
}

export interface AgentVersionSnapshot {
  version: number;
  created_at: string;
  summary: string;
  instructions: string;
  model_id: string;
}

/** Resumo de automação vinculada a um agente (enriquecido por `getAgent` na camada de dados). */
export interface AgentLinkedWorkflow {
  id: string;
  code: string;
  name: string;
  status: "draft_only" | "shadow" | "published" | "archived";
}

export interface AgentEntity {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  description: string;
  role_kind: AgentRoleKind;
  status: AgentStatus;
  department_label: string;
  tone: AgentTone;
  instructions: string;
  /** Regras opcionais de saída estruturada (JSON / campos obrigatórios). */
  structured_output_rules?: string;
  /** `null` indica herdar o provedor padrão da organização. */
  provider_id: string | null;
  /** `null` indica herdar o modelo padrão da organização. */
  model_id: string | null;
  /** Temperatura em décimos inteiros (`0..10` representando `0,0` a `1,0`, zero float). */
  temperature_tenths: number;
  tool_bindings: AgentToolBinding[];
  /** Sub-agentes delegados (usado quando `role_kind === "coordinator"`). */
  delegated_agent_ids: string[];
  memory_config: AgentMemoryConfig;
  shared_with: AgentShareScope;
  revision: number;
  versions: AgentVersionSnapshot[];
  used_in_workflow_ids: string[];
  /** Automações vinculadas resolvidas diretamente pela camada de dados (sem listagem truncada no cliente). */
  linked_workflows?: AgentLinkedWorkflow[];
  updated_at: string;
  /** Timestamp ISO-8601 quando excluído via soft delete; omitido ou `null` quando ativo. */
  deleted_at?: string | null;
}

export interface AgentPlaygroundSimulatedToolCall {
  tool_label: string;
  permission_mode: string;
  summary: string;
}

export interface AgentPlaygroundMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  simulated_tool_calls?: AgentPlaygroundSimulatedToolCall[];
  simulated_delegation?: string[];
  would_pause_for_approval?: boolean;
  /** Tokens estimados (inteiro). */
  estimated_tokens: number;
  /** Custo estimado em centavos inteiros (zero float). */
  estimated_cost_cents: number;
  created_at: string;
}

export interface CreateAgentRequest {
  /** Descrição em linguagem natural para geração assistida simulada (UI-HONESTY-01). */
  natural_language_prompt?: string;
  role_kind?: AgentRoleKind;
  name?: string;
  description?: string;
  department_label?: string;
  tone?: AgentTone;
  instructions?: string;
  structured_output_rules?: string;
  provider_id?: string | null;
  model_id?: string | null;
  temperature_tenths?: number;
  tool_bindings?: AgentToolBinding[];
  delegated_agent_ids?: string[];
  memory_config?: Partial<AgentMemoryConfig>;
  shared_with?: AgentShareScope;
}

export interface UpdateAgentRequest {
  expected_revision: number;
  version_summary?: string;
  name?: string;
  description?: string;
  role_kind?: AgentRoleKind;
  status?: AgentStatus;
  department_label?: string;
  tone?: AgentTone;
  instructions?: string;
  structured_output_rules?: string;
  provider_id?: string | null;
  model_id?: string | null;
  temperature_tenths?: number;
  tool_bindings?: AgentToolBinding[];
  delegated_agent_ids?: string[];
  memory_config?: AgentMemoryConfig;
  shared_with?: AgentShareScope;
}

/* ── Biblioteca Corporativa de Templates Multi-Segmento (Etapa 14 / PROMPT-LV-14) ── */

export type TemplateKind = "workflow" | "agent";

export type TemplateSegment = "varejo" | "contabil" | "comercial" | "financeiro" | "operacoes";

export interface TemplateItem {
  id: string;
  kind: TemplateKind;
  segment: TemplateSegment;
  name: string;
  short_description: string;
  required_connector_slugs: string[];
  estimated_setup_minutes: number;
  deterministic_nodes_count: number;
  ai_nodes_count: number;
  highlights: string[];
  preview_steps: string[];
}
