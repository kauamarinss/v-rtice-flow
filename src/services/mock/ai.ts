import {
  VerticeApiError,
  type AddAiProviderKeyRequest,
  type AiApiKeyRecord,
  type AiFallbackPolicy,
  type AiFallbackTrigger,
  type AiKeyFormatValidationResult,
  type AiModelOption,
  type AiProviderConfig,
  type AiProviderKind,
  type SaveAiFallbackPolicyRequest,
  type UpsertAiProviderRequest,
} from "@/types/verticeApi";
import { AI_PROVIDER_KIND_LABELS } from "@/lib/ai";
import { clone, getActiveOrgId, type MockStore } from "./store";
import { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID } from "./tenants";

/** Catálogo demonstrativo de modelos por provedor com custos em centavos inteiros por 1M tokens. */
export const AI_PROVIDER_MODEL_CATALOG: Record<AiProviderKind, readonly AiModelOption[]> = {
  openai: [
    {
      id: "gpt-4.1",
      label: "GPT-4.1",
      context_window_tokens: 1_047_576,
      input_cost_per_1m_cents: 1_100,
      output_cost_per_1m_cents: 4_400,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "gpt-4.1-mini",
      label: "GPT-4.1 mini",
      context_window_tokens: 1_047_576,
      input_cost_per_1m_cents: 220,
      output_cost_per_1m_cents: 880,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "o4-mini",
      label: "o4-mini (Raciocínio)",
      context_window_tokens: 200_000,
      input_cost_per_1m_cents: 605,
      output_cost_per_1m_cents: 2_420,
      supports_tools: true,
      supports_json_schema: true,
    },
  ],
  anthropic: [
    {
      id: "claude-sonnet-4",
      label: "Claude Sonnet 4",
      context_window_tokens: 200_000,
      input_cost_per_1m_cents: 1_650,
      output_cost_per_1m_cents: 8_250,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "claude-3-7-sonnet",
      label: "Claude 3.7 Sonnet",
      context_window_tokens: 200_000,
      input_cost_per_1m_cents: 1_650,
      output_cost_per_1m_cents: 8_250,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "claude-3-5-haiku",
      label: "Claude 3.5 Haiku",
      context_window_tokens: 200_000,
      input_cost_per_1m_cents: 440,
      output_cost_per_1m_cents: 2_200,
      supports_tools: true,
      supports_json_schema: false,
    },
  ],
  google_gemini: [
    {
      id: "gemini-2.5-pro",
      label: "Gemini 2.5 Pro",
      context_window_tokens: 1_048_576,
      input_cost_per_1m_cents: 690,
      output_cost_per_1m_cents: 5_500,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "gemini-2.5-flash",
      label: "Gemini 2.5 Flash",
      context_window_tokens: 1_048_576,
      input_cost_per_1m_cents: 85,
      output_cost_per_1m_cents: 330,
      supports_tools: true,
      supports_json_schema: true,
    },
  ],
  deepseek: [
    {
      id: "deepseek-chat",
      label: "DeepSeek V3 Chat",
      context_window_tokens: 128_000,
      input_cost_per_1m_cents: 150,
      output_cost_per_1m_cents: 600,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "deepseek-reasoner",
      label: "DeepSeek R1 Reasoner",
      context_window_tokens: 128_000,
      input_cost_per_1m_cents: 300,
      output_cost_per_1m_cents: 1_200,
      supports_tools: false,
      supports_json_schema: true,
    },
  ],
  openrouter: [
    {
      id: "openrouter/auto",
      label: "OpenRouter Auto Router",
      context_window_tokens: 200_000,
      input_cost_per_1m_cents: 500,
      output_cost_per_1m_cents: 1_800,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "anthropic/claude-sonnet-4",
      label: "Anthropic Claude Sonnet 4 (via OpenRouter)",
      context_window_tokens: 200_000,
      input_cost_per_1m_cents: 1_680,
      output_cost_per_1m_cents: 8_400,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "google/gemini-2.5-flash",
      label: "Google Gemini 2.5 Flash (via OpenRouter)",
      context_window_tokens: 1_048_576,
      input_cost_per_1m_cents: 90,
      output_cost_per_1m_cents: 350,
      supports_tools: true,
      supports_json_schema: true,
    },
  ],
  local_self_hosted: [
    {
      id: "llama-3.3-70b-instruct",
      label: "Llama 3.3 70B Instruct (vLLM)",
      context_window_tokens: 128_000,
      input_cost_per_1m_cents: 0,
      output_cost_per_1m_cents: 0,
      supports_tools: true,
      supports_json_schema: true,
    },
    {
      id: "qwen-2.5-32b-instruct",
      label: "Qwen 2.5 32B Instruct (Ollama)",
      context_window_tokens: 128_000,
      input_cost_per_1m_cents: 0,
      output_cost_per_1m_cents: 0,
      supports_tools: true,
      supports_json_schema: true,
    },
  ],
};

/**
 * Mascara a chave de API preservando apenas o prefixo de formato (para checagem local)
 * e os 4 caracteres finais — o segredo completo nunca é armazenado.
 */
export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return `••••${trimmed.slice(-4)}`;
  }
  const suffix = trimmed.slice(-4);
  if (trimmed.startsWith("sk-proj-")) return `sk-proj-••••${suffix}`;
  if (trimmed.startsWith("sk-ant-")) return `sk-ant-••••${suffix}`;
  if (trimmed.startsWith("sk-or-")) return `sk-or-••••${suffix}`;
  if (trimmed.startsWith("sk-")) return `sk-••••${suffix}`;
  if (trimmed.startsWith("AIza")) return `AIza••••${suffix}`;
  return `${trimmed.slice(0, 4)}••••${suffix}`;
}

function isKeyPrefixCompatible(kind: AiProviderKind, maskedKey: string): boolean {
  switch (kind) {
    case "openai":
      return maskedKey.startsWith("sk-");
    case "anthropic":
      return maskedKey.startsWith("sk-ant-");
    case "google_gemini":
      return maskedKey.startsWith("AIza");
    case "deepseek":
      return maskedKey.startsWith("sk-");
    case "openrouter":
      return maskedKey.startsWith("sk-or-");
    case "local_self_hosted":
      return maskedKey.trim().length > 0;
  }
}

function getExpectedPrefixHint(kind: AiProviderKind): string {
  switch (kind) {
    case "openai":
      return "sk- ou sk-proj-";
    case "anthropic":
      return "sk-ant-";
    case "google_gemini":
      return "AIza";
    case "deepseek":
      return "sk-";
    case "openrouter":
      return "sk-or-";
    case "local_self_hosted":
      return "token local";
  }
}

export function buildSeedAiData(): {
  providers: AiProviderConfig[];
  fallbackPolicies: Record<string, AiFallbackPolicy>;
} {
  const providers: AiProviderConfig[] = [
    /* ── Grupo Atlas Varejo (6 provedores) ─────────────────────────────────── */
    {
      id: "aip_atlas_openai",
      organization_id: DEFAULT_ORG_ID,
      kind: "openai",
      display_name: "OpenAI",
      status: "configured_demo",
      base_url: null,
      is_default_provider: true,
      default_model_id: "gpt-4.1-mini",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openai]),
      keys: [
        {
          id: "key_atlas_oai_01",
          label: "Chave Principal · Controladoria",
          masked_key: "sk-proj-••••9a4f",
          scope: "organization",
          status: "active_demo",
          last_checked_at: "2026-11-29T12:10:00Z",
          monthly_budget_cents: 600_000,
          estimated_spend_cents: 318_400,
          estimated_tokens_30d: 48_200_000,
          last_check_note:
            "Formato compatível (sk-proj-). Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.",
        },
        {
          id: "key_atlas_oai_02",
          label: "Agente Fiscal · 3-Way Match",
          masked_key: "sk-proj-••••4b2c",
          scope: "agent_override",
          status: "active_demo",
          last_checked_at: "2026-11-28T16:40:00Z",
          monthly_budget_cents: 200_000,
          estimated_spend_cents: 94_100,
          estimated_tokens_30d: 14_650_000,
          last_check_note:
            "Formato compatível (sk-proj-). Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.",
        },
      ],
      monthly_token_limit: 120_000_000,
      monthly_budget_cents: 800_000,
      estimated_tokens_30d: 62_850_000,
      estimated_spend_cents: 412_500,
      latency_p50_ms_demo: 640,
    },
    {
      id: "aip_atlas_anthropic",
      organization_id: DEFAULT_ORG_ID,
      kind: "anthropic",
      display_name: "Anthropic",
      status: "configured_demo",
      base_url: null,
      is_default_provider: false,
      default_model_id: "claude-sonnet-4",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.anthropic]),
      keys: [
        {
          id: "key_atlas_ant_01",
          label: "Auditoria Documental & Jurídico",
          masked_key: "sk-ant-••••71e2",
          scope: "organization",
          status: "active_demo",
          last_checked_at: "2026-11-29T10:25:00Z",
          monthly_budget_cents: 450_000,
          estimated_spend_cents: 385_000,
          estimated_tokens_30d: 11_400_000,
          last_check_note:
            "Formato compatível (sk-ant-). Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.",
        },
        {
          id: "key_atlas_ant_02",
          label: "Chave Legada Homologação",
          masked_key: "sk-ant-••••0f88",
          scope: "workflow_override",
          status: "revoked",
          last_checked_at: "2026-10-12T09:15:00Z",
          monthly_budget_cents: 100_000,
          estimated_spend_cents: 0,
          estimated_tokens_30d: 0,
          last_check_note: "Chave revogada no histórico local de auditoria.",
        },
      ],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: 450_000,
      estimated_tokens_30d: 11_400_000,
      estimated_spend_cents: 385_000, // 85% do teto -> alerta visual >= 80%
      latency_p50_ms_demo: 910,
    },
    {
      id: "aip_atlas_gemini",
      organization_id: DEFAULT_ORG_ID,
      kind: "google_gemini",
      display_name: "Google Gemini",
      status: "configured_demo",
      base_url: null,
      is_default_provider: false,
      default_model_id: "gemini-2.5-flash",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.google_gemini]),
      keys: [
        {
          id: "key_atlas_gem_01",
          label: "Processamento Longo de XMLs",
          masked_key: "AIza••••3d91",
          scope: "organization",
          status: "active_demo",
          last_checked_at: "2026-11-29T11:00:00Z",
          monthly_budget_cents: 400_000,
          estimated_spend_cents: 148_200,
          estimated_tokens_30d: 58_900_000,
          last_check_note:
            "Formato compatível (AIza). Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.",
        },
      ],
      monthly_token_limit: 150_000_000,
      monthly_budget_cents: 400_000,
      estimated_tokens_30d: 58_900_000,
      estimated_spend_cents: 148_200,
      latency_p50_ms_demo: 520,
    },
    {
      id: "aip_atlas_deepseek",
      organization_id: DEFAULT_ORG_ID,
      kind: "deepseek",
      display_name: "DeepSeek",
      status: "degraded_demo",
      base_url: "https://api.deepseek.com/v1",
      is_default_provider: false,
      default_model_id: "deepseek-chat",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.deepseek]),
      keys: [
        {
          id: "key_atlas_ds_01",
          label: "Classificação em Lote (Contingência)",
          masked_key: "sk-••••c81a",
          scope: "workflow_override",
          status: "active_demo",
          last_checked_at: "2026-11-29T08:45:00Z",
          monthly_budget_cents: 200_000,
          estimated_spend_cents: 42_800,
          estimated_tokens_30d: 9_150_000,
          last_check_note:
            "Formato compatível (sk-). Latência elevada simulada em modo protótipo.",
        },
      ],
      monthly_token_limit: 60_000_000,
      monthly_budget_cents: 200_000,
      estimated_tokens_30d: 9_150_000,
      estimated_spend_cents: 42_800,
      latency_p50_ms_demo: 1_840,
    },
    {
      id: "aip_atlas_openrouter",
      organization_id: DEFAULT_ORG_ID,
      kind: "openrouter",
      display_name: "OpenRouter",
      status: "disabled",
      base_url: "https://openrouter.ai/api/v1",
      is_default_provider: false,
      default_model_id: "openrouter/auto",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openrouter]),
      keys: [],
      monthly_token_limit: 50_000_000,
      monthly_budget_cents: 300_000,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
    {
      id: "aip_atlas_local",
      organization_id: DEFAULT_ORG_ID,
      kind: "local_self_hosted",
      display_name: "Modelos Locais (vLLM / Ollama)",
      status: "planned_local",
      base_url: "http://vllm-interno.atlasvarejo.local:8000/v1",
      is_default_provider: false,
      default_model_id: "llama-3.3-70b-instruct",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.local_self_hosted]),
      keys: [],
      monthly_token_limit: 200_000_000,
      monthly_budget_cents: 0,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },

    /* ── Contabilidade Prisma Ltda. (6 provedores) ─────────────────────────── */
    {
      id: "aip_prisma_anthropic",
      organization_id: PRISMA_ORG_ID,
      kind: "anthropic",
      display_name: "Anthropic",
      status: "configured_demo",
      base_url: null,
      is_default_provider: true,
      default_model_id: "claude-sonnet-4",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.anthropic]),
      keys: [
        {
          id: "key_prisma_ant_01",
          label: "Equipe Fiscal SPED",
          masked_key: "sk-ant-••••55a0",
          scope: "organization",
          status: "active_demo",
          last_checked_at: "2026-11-29T09:15:00Z",
          monthly_budget_cents: 300_000,
          estimated_spend_cents: 162_000,
          estimated_tokens_30d: 5_200_000,
        },
      ],
      monthly_token_limit: 25_000_000,
      monthly_budget_cents: 300_000,
      estimated_tokens_30d: 5_200_000,
      estimated_spend_cents: 162_000,
      latency_p50_ms_demo: 880,
    },
    {
      id: "aip_prisma_openai",
      organization_id: PRISMA_ORG_ID,
      kind: "openai",
      display_name: "OpenAI",
      status: "configured_demo",
      base_url: null,
      is_default_provider: false,
      default_model_id: "gpt-4.1-mini",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openai]),
      keys: [
        {
          id: "key_prisma_oai_01",
          label: "Fallback Contábil",
          masked_key: "sk-proj-••••21e9",
          scope: "organization",
          status: "active_demo",
          last_checked_at: "2026-11-28T14:20:00Z",
          monthly_budget_cents: 200_000,
          estimated_spend_cents: 54_500,
          estimated_tokens_30d: 9_800_000,
        },
      ],
      monthly_token_limit: 40_000_000,
      monthly_budget_cents: 200_000,
      estimated_tokens_30d: 9_800_000,
      estimated_spend_cents: 54_500,
      latency_p50_ms_demo: 610,
    },
    {
      id: "aip_prisma_gemini",
      organization_id: PRISMA_ORG_ID,
      kind: "google_gemini",
      display_name: "Google Gemini",
      status: "disabled",
      base_url: null,
      is_default_provider: false,
      default_model_id: "gemini-2.5-flash",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.google_gemini]),
      keys: [],
      monthly_token_limit: 30_000_000,
      monthly_budget_cents: 150_000,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
    {
      id: "aip_prisma_deepseek",
      organization_id: PRISMA_ORG_ID,
      kind: "deepseek",
      display_name: "DeepSeek",
      status: "disabled",
      base_url: "https://api.deepseek.com/v1",
      is_default_provider: false,
      default_model_id: "deepseek-chat",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.deepseek]),
      keys: [],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: 100_000,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
    {
      id: "aip_prisma_openrouter",
      organization_id: PRISMA_ORG_ID,
      kind: "openrouter",
      display_name: "OpenRouter",
      status: "disabled",
      base_url: "https://openrouter.ai/api/v1",
      is_default_provider: false,
      default_model_id: "openrouter/auto",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openrouter]),
      keys: [],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: 100_000,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
    {
      id: "aip_prisma_local",
      organization_id: PRISMA_ORG_ID,
      kind: "local_self_hosted",
      display_name: "Modelos Locais (vLLM / Ollama)",
      status: "planned_local",
      base_url: null,
      is_default_provider: false,
      default_model_id: "qwen-2.5-32b-instruct",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.local_self_hosted]),
      keys: [],
      monthly_token_limit: 50_000_000,
      monthly_budget_cents: 0,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },

    /* ── Vanguarda Comercial B2B (6 provedores) ────────────────────────────── */
    {
      id: "aip_vanguarda_gemini",
      organization_id: VANGUARDA_ORG_ID,
      kind: "google_gemini",
      display_name: "Google Gemini",
      status: "configured_demo",
      base_url: null,
      is_default_provider: true,
      default_model_id: "gemini-2.5-flash",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.google_gemini]),
      keys: [
        {
          id: "key_vanguarda_gem_01",
          label: "Mesa Comercial B2B",
          masked_key: "AIza••••88f2",
          scope: "organization",
          status: "active_demo",
          last_checked_at: "2026-11-29T10:40:00Z",
          monthly_budget_cents: 250_000,
          estimated_spend_cents: 76_400,
          estimated_tokens_30d: 26_100_000,
        },
      ],
      monthly_token_limit: 80_000_000,
      monthly_budget_cents: 250_000,
      estimated_tokens_30d: 26_100_000,
      estimated_spend_cents: 76_400,
      latency_p50_ms_demo: 490,
    },
    {
      id: "aip_vanguarda_openai",
      organization_id: VANGUARDA_ORG_ID,
      kind: "openai",
      display_name: "OpenAI",
      status: "configured_demo",
      base_url: null,
      is_default_provider: false,
      default_model_id: "gpt-4.1",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openai]),
      keys: [
        {
          id: "key_vanguarda_oai_01",
          label: "Propostas Enterprise",
          masked_key: "sk-proj-••••7f12",
          scope: "agent_override",
          status: "active_demo",
          last_checked_at: "2026-11-28T13:10:00Z",
          monthly_budget_cents: 150_000,
          estimated_spend_cents: 41_000,
          estimated_tokens_30d: 2_300_000,
        },
      ],
      monthly_token_limit: 30_000_000,
      monthly_budget_cents: 150_000,
      estimated_tokens_30d: 2_300_000,
      estimated_spend_cents: 41_000,
      latency_p50_ms_demo: 720,
    },
    {
      id: "aip_vanguarda_anthropic",
      organization_id: VANGUARDA_ORG_ID,
      kind: "anthropic",
      display_name: "Anthropic",
      status: "disabled",
      base_url: null,
      is_default_provider: false,
      default_model_id: "claude-sonnet-4",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.anthropic]),
      keys: [],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: 150_000,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
    {
      id: "aip_vanguarda_deepseek",
      organization_id: VANGUARDA_ORG_ID,
      kind: "deepseek",
      display_name: "DeepSeek",
      status: "disabled",
      base_url: "https://api.deepseek.com/v1",
      is_default_provider: false,
      default_model_id: "deepseek-chat",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.deepseek]),
      keys: [],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: 100_000,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
    {
      id: "aip_vanguarda_openrouter",
      organization_id: VANGUARDA_ORG_ID,
      kind: "openrouter",
      display_name: "OpenRouter",
      status: "disabled",
      base_url: "https://openrouter.ai/api/v1",
      is_default_provider: false,
      default_model_id: "openrouter/auto",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openrouter]),
      keys: [],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: 100_000,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
    {
      id: "aip_vanguarda_local",
      organization_id: VANGUARDA_ORG_ID,
      kind: "local_self_hosted",
      display_name: "Modelos Locais (vLLM / Ollama)",
      status: "planned_local",
      base_url: null,
      is_default_provider: false,
      default_model_id: "llama-3.3-70b-instruct",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.local_self_hosted]),
      keys: [],
      monthly_token_limit: 50_000_000,
      monthly_budget_cents: 0,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms_demo: null,
    },
  ];

  const fallbackPolicies: Record<string, AiFallbackPolicy> = {
    [DEFAULT_ORG_ID]: {
      organization_id: DEFAULT_ORG_ID,
      enabled: true,
      trigger_on: ["rate_limit_429", "timeout", "provider_5xx"],
      ordered_chain: [
        { provider_id: "aip_atlas_openai", model_id: "gpt-4.1-mini" },
        { provider_id: "aip_atlas_anthropic", model_id: "claude-sonnet-4" },
        { provider_id: "aip_atlas_gemini", model_id: "gemini-2.5-flash" },
      ],
    },
    [PRISMA_ORG_ID]: {
      organization_id: PRISMA_ORG_ID,
      enabled: true,
      trigger_on: ["rate_limit_429", "provider_5xx"],
      ordered_chain: [
        { provider_id: "aip_prisma_anthropic", model_id: "claude-sonnet-4" },
        { provider_id: "aip_prisma_openai", model_id: "gpt-4.1-mini" },
      ],
    },
    [VANGUARDA_ORG_ID]: {
      organization_id: VANGUARDA_ORG_ID,
      enabled: false,
      trigger_on: ["rate_limit_429", "timeout"],
      ordered_chain: [
        { provider_id: "aip_vanguarda_gemini", model_id: "gemini-2.5-flash" },
        { provider_id: "aip_vanguarda_openai", model_id: "gpt-4.1" },
      ],
    },
  };

  return { providers, fallbackPolicies };
}

function findOrgProviderOrThrow(store: MockStore, providerId: string): AiProviderConfig {
  const activeOrgId = getActiveOrgId(store);
  const found = store.ai_providers.find(
    (p) => p.id === providerId && p.organization_id === activeOrgId,
  );
  if (!found) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Provedor de IA "${providerId}" não encontrado na organização ativa.`,
    );
  }
  return found;
}

function assertIntegerNonNegative(value: number, fieldLabel: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `${fieldLabel} deve ser um número inteiro maior ou igual a zero (sem ponto flutuante).`,
    );
  }
}

export function listAiProvidersOp(store: MockStore): AiProviderConfig[] {
  const activeOrgId = getActiveOrgId(store);
  return clone(store.ai_providers.filter((p) => p.organization_id === activeOrgId));
}

export function upsertAiProviderOp(
  store: MockStore,
  req: UpsertAiProviderRequest,
): AiProviderConfig {
  const activeOrgId = getActiveOrgId(store);
  const displayName = req.display_name.trim();
  if (!displayName) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe o nome de exibição do provedor de IA.",
    );
  }

  if (req.monthly_budget_cents !== undefined) {
    assertIntegerNonNegative(req.monthly_budget_cents, "Orçamento mensal (centavos)");
  }
  if (req.monthly_token_limit !== undefined) {
    assertIntegerNonNegative(req.monthly_token_limit, "Limite mensal de tokens");
  }

  const existing = req.id
    ? store.ai_providers.find((p) => p.id === req.id && p.organization_id === activeOrgId)
    : store.ai_providers.find((p) => p.kind === req.kind && p.organization_id === activeOrgId);

  if (existing) {
    if (existing.kind === "local_self_hosted" && req.status && req.status !== "planned_local") {
      throw new VerticeApiError(
        "INVALID_STATE",
        422,
        "Modelos Locais (vLLM / Ollama) estão em suporte planejado nesta etapa e não podem ser ativados.",
      );
    }

    existing.display_name = displayName;
    if (req.base_url !== undefined) {
      existing.base_url = req.base_url?.trim() || null;
    }
    if (req.status !== undefined && existing.kind !== "local_self_hosted") {
      existing.status = req.status;
    }
    if (req.monthly_budget_cents !== undefined) {
      existing.monthly_budget_cents = req.monthly_budget_cents;
    }
    if (req.monthly_token_limit !== undefined) {
      existing.monthly_token_limit = req.monthly_token_limit;
    }
    if (req.default_model_id !== undefined) {
      const modelExists = existing.available_models.some((m) => m.id === req.default_model_id);
      if (!modelExists) {
        throw new VerticeApiError(
          "VALIDATION_FAILED",
          422,
          `Modelo "${req.default_model_id}" não pertence ao catálogo de ${existing.display_name}.`,
        );
      }
      existing.default_model_id = req.default_model_id;
    }
    if (req.is_default_provider === true) {
      if (existing.status === "planned_local" || existing.status === "disabled") {
        throw new VerticeApiError(
          "INVALID_STATE",
          422,
          "Apenas provedores ativos podem ser definidos como padrão da organização.",
        );
      }
      for (const p of store.ai_providers) {
        if (p.organization_id === activeOrgId) {
          p.is_default_provider = p.id === existing.id;
        }
      }
    }
    return clone(existing);
  }

  const catalogModels = clone([...AI_PROVIDER_MODEL_CATALOG[req.kind]]);
  const defaultModelId =
    req.default_model_id && catalogModels.some((m) => m.id === req.default_model_id)
      ? req.default_model_id
      : (catalogModels[0]?.id ?? "");

  const isLocal = req.kind === "local_self_hosted";
  const nextStatus = isLocal ? "planned_local" : (req.status ?? "configured_demo");

  const created: AiProviderConfig = {
    id: `aip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    organization_id: activeOrgId,
    kind: req.kind,
    display_name: displayName,
    status: nextStatus,
    base_url: req.base_url?.trim() || null,
    is_default_provider: false,
    default_model_id: defaultModelId,
    available_models: catalogModels,
    keys: [],
    monthly_token_limit: req.monthly_token_limit ?? 50_000_000,
    monthly_budget_cents: req.monthly_budget_cents ?? (isLocal ? 0 : 300_000),
    estimated_tokens_30d: 0,
    estimated_spend_cents: 0,
    latency_p50_ms_demo: isLocal ? null : 680,
  };

  store.ai_providers.push(created);

  if (req.is_default_provider === true && !isLocal && nextStatus !== "disabled") {
    for (const p of store.ai_providers) {
      if (p.organization_id === activeOrgId) {
        p.is_default_provider = p.id === created.id;
      }
    }
  }

  return clone(created);
}

export function addAiProviderKeyOp(
  store: MockStore,
  providerId: string,
  req: AddAiProviderKeyRequest,
): AiProviderConfig {
  const provider = findOrgProviderOrThrow(store, providerId);
  if (provider.status === "planned_local" || provider.kind === "local_self_hosted") {
    throw new VerticeApiError(
      "INVALID_STATE",
      422,
      "Modelos Locais (vLLM / Ollama) estão em suporte planejado e não aceitam chaves BYOK nesta etapa.",
    );
  }

  const label = req.label.trim();
  if (!label) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe um rótulo para identificar esta chave de API.",
    );
  }

  const rawKey = req.raw_key.trim();
  if (rawKey.length < 8) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe uma chave de demonstração com pelo menos 8 caracteres (apenas o preview mascarado será salvo).",
    );
  }

  const budgetCents = req.monthly_budget_cents ?? null;
  if (budgetCents !== null) {
    assertIntegerNonNegative(budgetCents, "Teto mensal da chave (centavos)");
  }

  const maskedKey = maskApiKey(rawKey);
  const newRecord: AiApiKeyRecord = {
    id: `key_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    masked_key: maskedKey,
    scope: req.scope,
    status: "active_demo",
    last_checked_at: null,
    monthly_budget_cents: budgetCents,
    estimated_spend_cents: 0,
    estimated_tokens_30d: 0,
    last_check_note: null,
  };

  provider.keys.unshift(newRecord);
  if (provider.status === "disabled") {
    provider.status = "configured_demo";
    provider.latency_p50_ms_demo ??= 690;
  }

  return clone(provider);
}

export function revokeAiProviderKeyOp(
  store: MockStore,
  providerId: string,
  keyId: string,
): AiProviderConfig {
  const provider = findOrgProviderOrThrow(store, providerId);
  const target = provider.keys.find((k) => k.id === keyId);
  if (!target) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Chave "${keyId}" não encontrada no provedor ${provider.display_name}.`,
    );
  }

  target.status = "revoked";
  target.last_check_note =
    "Chave revogada localmente no Modo Protótipo (histórico preservado para auditoria).";

  return clone(provider);
}

export function validateAiKeyFormatDemoOp(
  store: MockStore,
  providerId: string,
  keyId: string,
): AiKeyFormatValidationResult {
  const provider = findOrgProviderOrThrow(store, providerId);
  const target = provider.keys.find((k) => k.id === keyId);
  if (!target) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Chave "${keyId}" não encontrada no provedor ${provider.display_name}.`,
    );
  }
  if (target.status === "revoked") {
    throw new VerticeApiError(
      "INVALID_STATE",
      422,
      "Não é possível validar uma chave revogada.",
    );
  }

  const now = new Date().toISOString();
  const formatValid = isKeyPrefixCompatible(provider.kind, target.masked_key);
  const providerLabel = AI_PROVIDER_KIND_LABELS[provider.kind];
  const expectedHint = getExpectedPrefixHint(provider.kind);

  const message = formatValid
    ? `Formato compatível com ${providerLabel}. Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.`
    : `Prefixo divergente do padrão esperado (${expectedHint}) para ${providerLabel}. Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.`;

  target.last_checked_at = now;
  target.last_check_note = message;

  return {
    provider_id: provider.id,
    key_id: target.id,
    format_valid: formatValid,
    checked_at: now,
    validation_source: "mock_client_preview",
    message,
  };
}

export function setDefaultAiModelOp(
  store: MockStore,
  providerId: string,
  modelId: string,
): AiProviderConfig {
  const activeOrgId = getActiveOrgId(store);
  const provider = findOrgProviderOrThrow(store, providerId);

  if (provider.status === "planned_local" || provider.kind === "local_self_hosted") {
    throw new VerticeApiError(
      "INVALID_STATE",
      422,
      "Provedores em suporte planejado não podem ser definidos como padrão da organização.",
    );
  }

  const model = provider.available_models.find((m) => m.id === modelId);
  if (!model) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Modelo "${modelId}" não disponível em ${provider.display_name}.`,
    );
  }

  provider.default_model_id = model.id;
  if (provider.status === "disabled") {
    provider.status = "configured_demo";
  }

  for (const p of store.ai_providers) {
    if (p.organization_id === activeOrgId) {
      p.is_default_provider = p.id === provider.id;
    }
  }

  return clone(provider);
}

export function getAiFallbackPolicyOp(store: MockStore): AiFallbackPolicy {
  const activeOrgId = getActiveOrgId(store);
  const existing = store.ai_fallback_policies[activeOrgId];
  if (existing) {
    return clone(existing);
  }

  const orgProviders = store.ai_providers.filter(
    (p) => p.organization_id === activeOrgId && p.status !== "planned_local",
  );
  const defaultChain = orgProviders.slice(0, 2).map((p) => ({
    provider_id: p.id,
    model_id: p.default_model_id,
  }));

  const fallback: AiFallbackPolicy = {
    organization_id: activeOrgId,
    enabled: false,
    trigger_on: ["rate_limit_429", "timeout", "provider_5xx"],
    ordered_chain: defaultChain,
  };
  store.ai_fallback_policies[activeOrgId] = fallback;
  return clone(fallback);
}

const VALID_TRIGGERS: ReadonlySet<AiFallbackTrigger> = new Set([
  "rate_limit_429",
  "timeout",
  "provider_5xx",
]);

export function saveAiFallbackPolicyOp(
  store: MockStore,
  policy: SaveAiFallbackPolicyRequest,
): AiFallbackPolicy {
  const activeOrgId = getActiveOrgId(store);
  const orgProviders = new Map(
    store.ai_providers
      .filter((p) => p.organization_id === activeOrgId)
      .map((p) => [p.id, p]),
  );

  const uniqueTriggers = Array.from(new Set(policy.trigger_on)).filter((t) =>
    VALID_TRIGGERS.has(t),
  );

  if (policy.enabled && uniqueTriggers.length === 0) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Selecione ao menos um gatilho (429, Timeout ou 5xx) para manter o fallback ativo.",
    );
  }

  if (policy.enabled && policy.ordered_chain.length < 2) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "A política de fallback ativa exige pelo menos 2 etapas na cadeia (primário e secundário).",
    );
  }

  for (const step of policy.ordered_chain) {
    const prov = orgProviders.get(step.provider_id);
    if (!prov) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        `Provedor "${step.provider_id}" na cadeia de fallback não pertence à organização ativa.`,
      );
    }
    if (prov.status === "planned_local") {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        `O provedor "${prov.display_name}" está em suporte planejado e não pode compor a cadeia de fallback.`,
      );
    }
    if (!prov.available_models.some((m) => m.id === step.model_id)) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        `O modelo "${step.model_id}" não existe no provedor "${prov.display_name}".`,
      );
    }
  }

  const saved: AiFallbackPolicy = {
    organization_id: activeOrgId,
    enabled: policy.enabled,
    trigger_on: uniqueTriggers,
    ordered_chain: policy.ordered_chain.map((entry) => ({
      provider_id: entry.provider_id,
      model_id: entry.model_id,
    })),
  };

  store.ai_fallback_policies[activeOrgId] = saved;
  return clone(saved);
}
