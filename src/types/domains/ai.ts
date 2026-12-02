/**
 * Contratos tipados da Central de Provedores de IA (BYOK) — Vértice (Etapa 10 / PROMPT-LV-10).
 * Regras: todos os valores monetários e limites financeiros são estritamente em centavos inteiros
 * (`*_cents`), nunca `float`; zero `any`.
 */

export type AiProviderKind =
  | "openai"
  | "anthropic"
  | "google_gemini"
  | "deepseek"
  | "openrouter"
  | "local_self_hosted";

export type AiProviderStatus =
  | "configured_demo"
  | "degraded_demo"
  | "disabled"
  | "planned_local";

export type AiApiKeyScope = "organization" | "agent_override" | "workflow_override";

export type AiApiKeyStatus = "active_demo" | "revoked";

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
  /** Latência mediana demonstrativa em milissegundos inteiros. */
  latency_p50_ms_demo: number | null;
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
  validation_source: "mock_client_preview";
  message: string;
}

export interface SaveAiFallbackPolicyRequest {
  organization_id?: string;
  enabled: boolean;
  trigger_on: AiFallbackTrigger[];
  ordered_chain: AiFallbackChainEntry[];
}
