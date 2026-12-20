import {
  VerticeApiError,
  type AddAiProviderKeyRequest,
  type AgentEntity,
  type AgentFilter,
  type AgentLinkedWorkflow,
  type AgentMemoryConfig,
  type AgentPlaygroundMessage,
  type AgentPlaygroundSimulatedToolCall,
  type AgentRoleKind,
  type AgentShareScope,
  type AgentStatus,
  type AgentSummary,
  type AgentTone,
  type AgentToolBinding,
  type AgentToolPermissionMode,
  type AgentVersionSnapshot,
  type AiApiKeyRecord,
  type AiFallbackPolicy,
  type AiFallbackTrigger,
  type AiKeyFormatValidationResult,
  type AiModelOption,
  type AiProviderConfig,
  type AiProviderKind,
  type BlockingDependency,
  type CreateAgentRequest,
  type DeletionResult,
  type PageRequest,
  type PaginatedResponse,
  type SaveAiFallbackPolicyRequest,
  type UpdateAgentRequest,
  type UpsertAiProviderRequest,
} from "@/types/verticeApi";
import { computeAgentStatusCounts, filterAgents, sortAgentsStable } from "@/domain/agentStudio";
import { countActiveAgents, evaluateActiveAgentsQuota } from "@/domain/quotas";
import { AGENT_TONE_LABELS, AGENT_TOOL_PERMISSION_LABELS, AI_PROVIDER_KIND_LABELS } from "@/lib/ai";
import { recordAuditEvent } from "./audit";
import { CONNECTOR_CATALOG } from "./connectorsCatalog";
import { paginateItems } from "./pagination";
import { clone, getActiveOrgId, type MockStore } from "./store";
import {
  DEFAULT_ORG_ID,
  PRISMA_ORG_ID,
  VANGUARDA_ORG_ID,
  buildDefaultEntitlementsForOrg,
} from "./tenants";

/** Catálogo demonstrativo de modelos por provedor com custos em centavos inteiros por 1M tokens. */
const AI_PROVIDER_MODEL_CATALOG: Record<AiProviderKind, readonly AiModelOption[]> = {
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
function maskApiKey(rawKey: string): string {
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
      status: "active",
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
          status: "active",
          last_checked_at: "2026-11-29T12:10:00Z",
          monthly_budget_cents: 450_000,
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
          status: "active",
          last_checked_at: "2026-11-28T16:40:00Z",
          monthly_budget_cents: 150_000,
          estimated_spend_cents: 94_100,
          estimated_tokens_30d: 14_650_000,
          last_check_note:
            "Formato compatível (sk-proj-). Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.",
        },
      ],
      monthly_token_limit: 120_000_000,
      monthly_budget_cents: 600_000,
      estimated_tokens_30d: 62_850_000,
      estimated_spend_cents: 412_500,
      latency_p50_ms: 640,
    },
    {
      id: "aip_atlas_anthropic",
      organization_id: DEFAULT_ORG_ID,
      kind: "anthropic",
      display_name: "Anthropic",
      status: "active",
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
          status: "active",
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
      latency_p50_ms: 910,
    },
    {
      id: "aip_atlas_gemini",
      organization_id: DEFAULT_ORG_ID,
      kind: "google_gemini",
      display_name: "Google Gemini",
      status: "active",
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
          status: "active",
          last_checked_at: "2026-11-29T11:00:00Z",
          monthly_budget_cents: 300_000,
          estimated_spend_cents: 148_200,
          estimated_tokens_30d: 58_900_000,
          last_check_note:
            "Formato compatível (AIza). Verificação apenas de formato local — validação real na API do provedor ocorrerá no backend.",
        },
      ],
      monthly_token_limit: 150_000_000,
      monthly_budget_cents: 300_000,
      estimated_tokens_30d: 58_900_000,
      estimated_spend_cents: 148_200,
      latency_p50_ms: 520,
    },
    {
      id: "aip_atlas_deepseek",
      organization_id: DEFAULT_ORG_ID,
      kind: "deepseek",
      display_name: "DeepSeek",
      status: "degraded",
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
          status: "active",
          last_checked_at: "2026-11-29T08:45:00Z",
          monthly_budget_cents: 150_000,
          estimated_spend_cents: 42_800,
          estimated_tokens_30d: 9_150_000,
          last_check_note: "Formato compatível (sk-). Latência elevada simulada em modo protótipo.",
        },
      ],
      monthly_token_limit: 60_000_000,
      monthly_budget_cents: 150_000,
      estimated_tokens_30d: 9_150_000,
      estimated_spend_cents: 42_800,
      latency_p50_ms: 1_840,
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
      latency_p50_ms: null,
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
      latency_p50_ms: null,
    },

    /* ── Contabilidade Prisma Ltda. (6 provedores) ─────────────────────────── */
    {
      id: "aip_prisma_anthropic",
      organization_id: PRISMA_ORG_ID,
      kind: "anthropic",
      display_name: "Anthropic",
      status: "active",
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
          status: "active",
          last_checked_at: "2026-11-29T09:15:00Z",
          monthly_budget_cents: 350_000,
          estimated_spend_cents: 162_000,
          estimated_tokens_30d: 5_200_000,
        },
      ],
      monthly_token_limit: 25_000_000,
      monthly_budget_cents: 350_000,
      estimated_tokens_30d: 5_200_000,
      estimated_spend_cents: 162_000,
      latency_p50_ms: 880,
    },
    {
      id: "aip_prisma_openai",
      organization_id: PRISMA_ORG_ID,
      kind: "openai",
      display_name: "OpenAI",
      status: "active",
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
          status: "active",
          last_checked_at: "2026-11-28T14:20:00Z",
          monthly_budget_cents: 250_000,
          estimated_spend_cents: 54_500,
          estimated_tokens_30d: 9_800_000,
        },
      ],
      monthly_token_limit: 40_000_000,
      monthly_budget_cents: 250_000,
      estimated_tokens_30d: 9_800_000,
      estimated_spend_cents: 54_500,
      latency_p50_ms: 610,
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
      latency_p50_ms: null,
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
      latency_p50_ms: null,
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
      latency_p50_ms: null,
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
      latency_p50_ms: null,
    },

    /* ── Vanguarda Comercial B2B (6 provedores) ────────────────────────────── */
    {
      id: "aip_vanguarda_gemini",
      organization_id: VANGUARDA_ORG_ID,
      kind: "google_gemini",
      display_name: "Google Gemini",
      status: "active",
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
          status: "active",
          last_checked_at: "2026-11-29T10:40:00Z",
          monthly_budget_cents: 150_000,
          estimated_spend_cents: 76_400,
          estimated_tokens_30d: 26_100_000,
        },
      ],
      monthly_token_limit: 80_000_000,
      monthly_budget_cents: 150_000,
      estimated_tokens_30d: 26_100_000,
      estimated_spend_cents: 76_400,
      latency_p50_ms: 490,
    },
    {
      id: "aip_vanguarda_openai",
      organization_id: VANGUARDA_ORG_ID,
      kind: "openai",
      display_name: "OpenAI",
      status: "active",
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
          status: "active",
          last_checked_at: "2026-11-28T13:10:00Z",
          monthly_budget_cents: 100_000,
          estimated_spend_cents: 41_000,
          estimated_tokens_30d: 2_300_000,
        },
      ],
      monthly_token_limit: 30_000_000,
      monthly_budget_cents: 100_000,
      estimated_tokens_30d: 2_300_000,
      estimated_spend_cents: 41_000,
      latency_p50_ms: 720,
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
      latency_p50_ms: null,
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
      latency_p50_ms: null,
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
      latency_p50_ms: null,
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
      latency_p50_ms: null,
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

/** Inicializa provedores BYOK limpos (0 gasto, prontos para configuração) para novas organizações. */
export function buildDefaultAiDataForNewOrg(
  orgId: string,
  prefix: string,
  budgetCents: number,
): {
  providers: AiProviderConfig[];
  fallbackPolicy: AiFallbackPolicy;
} {
  const safeBudget = Math.max(0, Math.trunc(budgetCents));
  const providers: AiProviderConfig[] = [
    {
      id: `aip_${prefix}_openai`,
      organization_id: orgId,
      kind: "openai",
      display_name: "OpenAI",
      status: "disabled",
      base_url: null,
      is_default_provider: true,
      default_model_id: "gpt-4.1-mini",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openai]),
      keys: [],
      monthly_token_limit: 50_000_000,
      monthly_budget_cents: safeBudget,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms: null,
    },
    {
      id: `aip_${prefix}_anthropic`,
      organization_id: orgId,
      kind: "anthropic",
      display_name: "Anthropic",
      status: "disabled",
      base_url: null,
      is_default_provider: false,
      default_model_id: "claude-sonnet-4",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.anthropic]),
      keys: [],
      monthly_token_limit: 30_000_000,
      monthly_budget_cents: safeBudget,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms: null,
    },
    {
      id: `aip_${prefix}_gemini`,
      organization_id: orgId,
      kind: "google_gemini",
      display_name: "Google Gemini",
      status: "disabled",
      base_url: null,
      is_default_provider: false,
      default_model_id: "gemini-2.5-flash",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.google_gemini]),
      keys: [],
      monthly_token_limit: 50_000_000,
      monthly_budget_cents: safeBudget,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms: null,
    },
    {
      id: `aip_${prefix}_deepseek`,
      organization_id: orgId,
      kind: "deepseek",
      display_name: "DeepSeek",
      status: "disabled",
      base_url: "https://api.deepseek.com/v1",
      is_default_provider: false,
      default_model_id: "deepseek-chat",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.deepseek]),
      keys: [],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: safeBudget,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms: null,
    },
    {
      id: `aip_${prefix}_openrouter`,
      organization_id: orgId,
      kind: "openrouter",
      display_name: "OpenRouter",
      status: "disabled",
      base_url: "https://openrouter.ai/api/v1",
      is_default_provider: false,
      default_model_id: "openrouter/auto",
      available_models: clone([...AI_PROVIDER_MODEL_CATALOG.openrouter]),
      keys: [],
      monthly_token_limit: 20_000_000,
      monthly_budget_cents: safeBudget,
      estimated_tokens_30d: 0,
      estimated_spend_cents: 0,
      latency_p50_ms: null,
    },
    {
      id: `aip_${prefix}_local`,
      organization_id: orgId,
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
      latency_p50_ms: null,
    },
  ];

  const fallbackPolicy: AiFallbackPolicy = {
    organization_id: orgId,
    enabled: false,
    trigger_on: ["rate_limit_429", "timeout"],
    ordered_chain: [
      { provider_id: `aip_${prefix}_openai`, model_id: "gpt-4.1-mini" },
      { provider_id: `aip_${prefix}_anthropic`, model_id: "claude-sonnet-4" },
    ],
  };

  return { providers, fallbackPolicy };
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
      "VALIDATION_ERROR",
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
      "VALIDATION_ERROR",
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
        409,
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
          "VALIDATION_ERROR",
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
          409,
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
  const nextStatus = isLocal ? "planned_local" : (req.status ?? "active");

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
    latency_p50_ms: isLocal ? null : 680,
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
      409,
      "Modelos Locais (vLLM / Ollama) estão em suporte planejado e não aceitam chaves BYOK nesta etapa.",
    );
  }

  const label = req.label.trim();
  if (!label) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe um rótulo para identificar esta chave de API.",
    );
  }

  const rawKey = req.raw_key.trim();
  if (rawKey.length < 8) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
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
    status: "active",
    last_checked_at: null,
    monthly_budget_cents: budgetCents,
    estimated_spend_cents: 0,
    estimated_tokens_30d: 0,
    last_check_note: null,
  };

  provider.keys.unshift(newRecord);
  if (provider.status === "disabled") {
    provider.status = "active";
    provider.latency_p50_ms ??= 690;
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
    throw new VerticeApiError("INVALID_STATE", 409, "Não é possível validar uma chave revogada.");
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
      409,
      "Provedores em suporte planejado não podem ser definidos como padrão da organização.",
    );
  }

  const model = provider.available_models.find((m) => m.id === modelId);
  if (!model) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      `Modelo "${modelId}" não disponível em ${provider.display_name}.`,
    );
  }

  provider.default_model_id = model.id;
  if (provider.status === "disabled") {
    provider.status = "active";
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
    store.ai_providers.filter((p) => p.organization_id === activeOrgId).map((p) => [p.id, p]),
  );

  const uniqueTriggers = Array.from(new Set(policy.trigger_on)).filter((t) =>
    VALID_TRIGGERS.has(t),
  );

  if (policy.enabled && uniqueTriggers.length === 0) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Selecione ao menos um gatilho (429, Timeout ou 5xx) para manter o fallback ativo.",
    );
  }

  if (policy.enabled && policy.ordered_chain.length < 2) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "A política de fallback ativa exige pelo menos 2 etapas na cadeia (primário e secundário).",
    );
  }

  for (const step of policy.ordered_chain) {
    const prov = orgProviders.get(step.provider_id);
    if (!prov) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `Provedor "${step.provider_id}" na cadeia de fallback não pertence à organização ativa.`,
      );
    }
    if (prov.status === "planned_local") {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `O provedor "${prov.display_name}" está em suporte planejado e não pode compor a cadeia de fallback.`,
      );
    }
    if (!prov.available_models.some((m) => m.id === step.model_id)) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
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

export function deleteAiProviderOp(store: MockStore, providerId: string): DeletionResult {
  const activeOrgId = getActiveOrgId(store);
  const provider = findOrgProviderOrThrow(store, providerId);
  const blockingDependencies: BlockingDependency[] = [];

  if (provider.is_default_provider) {
    blockingDependencies.push({
      id: provider.id,
      label: `${provider.display_name} (Provedor padrão da organização)`,
      type: "default_ai_provider",
    });
  }

  const activeAgents = store.agents.filter(
    (a) => a.organization_id === activeOrgId && a.deleted_at == null && a.status !== "archived",
  );
  const otherActiveProviders = store.ai_providers.filter(
    (p) => p.organization_id === activeOrgId && p.id !== provider.id && p.status === "active",
  );

  for (const agent of activeAgents) {
    const pinnedToProvider = agent.provider_id === provider.id;
    const reliesAsSoleActive =
      agent.provider_id === null &&
      provider.status === "active" &&
      otherActiveProviders.length === 0;
    if (pinnedToProvider || reliesAsSoleActive) {
      blockingDependencies.push({
        id: agent.id,
        label: `${agent.code} · ${agent.name}`,
        type: "agent",
      });
    }
  }

  if (blockingDependencies.length > 0) {
    throw new VerticeApiError(
      "DEPENDENCY_CONFLICT",
      409,
      "Defina outro provedor padrão da organização e desvincule agentes ativos antes de excluir este provedor de IA.",
      [],
      undefined,
      {
        blocking_dependencies: blockingDependencies,
      },
    );
  }

  const idx = store.ai_providers.findIndex(
    (p) => p.id === provider.id && p.organization_id === activeOrgId,
  );
  if (idx !== -1) {
    store.ai_providers.splice(idx, 1);
  }

  const fallback = store.ai_fallback_policies[activeOrgId];
  if (fallback) {
    fallback.ordered_chain = fallback.ordered_chain.filter(
      (entry) => entry.provider_id !== provider.id,
    );
    if (fallback.ordered_chain.length < 2) {
      fallback.enabled = false;
    }
  }

  return {
    id: provider.id,
    deletion_mode: "hard",
    deleted_at: null,
  };
}

/* ── Estúdio de Agentes de IA & Orquestração Multi-Agente (LV-11) ────────── */

const VALID_AGENT_ROLES: ReadonlySet<AgentRoleKind> = new Set(["specialist", "coordinator"]);
const VALID_AGENT_STATUSES: ReadonlySet<AgentStatus> = new Set([
  "draft",
  "shadow",
  "active",
  "archived",
]);
const VALID_AGENT_TONES: ReadonlySet<AgentTone> = new Set([
  "formal_audit",
  "analytical_direct",
  "consultative",
  "operational_concise",
]);
const VALID_TOOL_PERMISSIONS: ReadonlySet<AgentToolPermissionMode> = new Set([
  "read_only",
  "propose_with_approval",
  "execute_governed",
]);
const VALID_SHARE_SCOPES: ReadonlySet<AgentShareScope> = new Set([
  "organization",
  "department_only",
  "private_owner",
]);

const DEFAULT_MEMORY_CONFIG: AgentMemoryConfig = {
  short_term_window_messages: 12,
  persist_entity_context: true,
  context_sources: ["Histórico da execução atual", "Evidências fiscais e cadastrais da entidade"],
  max_tokens_per_run: 8_000,
  max_cost_per_run_cents: 150,
  require_human_approval_for_writes: true,
};

export interface SeededAgentsBundle {
  agents: AgentEntity[];
  agentVersions: Record<string, AgentVersionSnapshot[]>;
  agentWorkflowIds: Record<string, string[]>;
}

export function buildSeedAgents(): SeededAgentsBundle {
  const agentVersions: Record<string, AgentVersionSnapshot[]> = {
    agt_atlas_01: [
      {
        version: 1,
        created_at: "2026-11-12T10:15:00Z",
        summary: "Versão inicial para triagem de divergências de NFe × Pedido.",
        instructions:
          "Compare XML da NFe e Pedido de Compra no SAP S/4HANA, destacando diferenças de preço acima de 0,5% para revisão da controladoria.",
        model_id: "gpt-4.1-mini",
      },
      {
        version: 2,
        created_at: "2026-11-27T16:40:00Z",
        summary:
          "Inclusão obrigatória da conferência física WMS (3-Way Match completo) e upgrade para GPT-4.1.",
        instructions:
          "1. Cruze obrigatoriamente os três documentos de origem (parse_nfe, fetch_po e fetch_receipt) antes de emitir qualquer parecer.\n2. Classifique desvios de preço acima de ±0,5% ou quantidade acima de ±1 un indicando SKU, NCM e diferença em centavos exatos.\n3. Nunca autorize lançamento direto no SAP MIRO quando houver divergência — proponha liberação parcial ou glosa formal para aprovação humana.",
        model_id: "gpt-4.1",
      },
    ],
    agt_atlas_02: [
      {
        version: 1,
        created_at: "2026-11-18T11:20:00Z",
        summary: "Configuração inicial de projeção de cobertura Curva A em Modo sombra.",
        instructions:
          "Analise estoque livre no WMS e identifique SKUs Curva A com menos de 7 dias de cobertura.",
        model_id: "claude-3-7-sonnet",
      },
      {
        version: 2,
        created_at: "2026-11-28T10:05:00Z",
        summary: "Adicionada verificação de teto orçamentário e migração para Claude Sonnet 4.",
        instructions:
          "1. Avalie saldo livre, estoque em trânsito e estoque de segurança no WMS para todos os SKUs classificados como Curva A.\n2. Estime cobertura em dias exatos (string decimal) considerando lead time e lote mínimo do fornecedor.\n3. Ao propor pedido de compra (ME21N), sinalize explicitamente se o lote excede o teto orçamentário de R$ 250.000,00.",
        model_id: "claude-sonnet-4",
      },
    ],
    agt_atlas_03: [
      {
        version: 1,
        created_at: "2026-11-29T09:00:00Z",
        summary: "Orquestrador inicial vinculando AGT-01 e AGT-02 herdando modelo padrão da org.",
        instructions:
          "1. Classifique a solicitação recebida entre risco fiscal/recebimento (delegar ao AGT-01) e risco de ruptura/estoque (delegar ao AGT-02).\n2. Quando houver impacto cruzado entre atraso de NFe na doca e ruptura Curva A, acione ambos os especialistas e consolide um plano executivo único.\n3. Publique resumo estruturado no Slack da controladoria e registre trilha na planilha de auditoria mediante aprovação humana.",
        model_id: "org_default",
      },
    ],
    agt_prisma_01: [
      {
        version: 1,
        created_at: "2026-11-24T14:30:00Z",
        summary: "Versão inicial para triagem de XMLs e SPED Fiscal.",
        instructions:
          "1. Valide integridade de CNPJ emitente/destinatário, CFOP e CST nos XMLs recebidos na caixa fiscal.\n2. Aponte inconsistências de escrituração SPED indicando a linha exata e o código de rejeição.\n3. Arquive apenas documentos sem erro bloqueante na pasta auditada do cliente no Google Drive.",
        model_id: "claude-sonnet-4",
      },
    ],
    agt_prisma_02: [
      {
        version: 1,
        created_at: "2026-11-26T17:15:00Z",
        summary: "Rascunho inicial de classificação contábil assistida.",
        instructions:
          "1. Consulte histórico de classificações anteriores no PostgreSQL fiscal para manter consistência por fornecedor.\n2. Proponha conta contábil e histórico padrão para lançamentos OFX não conciliados automaticamente.\n3. Exija confirmação do contador responsável antes de gravar qualquer lançamento definitivo.",
        model_id: "org_default",
      },
    ],
    agt_vanguarda_01: [
      {
        version: 1,
        created_at: "2026-11-25T11:00:00Z",
        summary: "Versão inicial para qualificação de oportunidades HubSpot B2B.",
        instructions:
          "1. Avalie porte da conta, vertical B2B, margem estimada e prazo de implantação antes de atribuir pontuação de qualificação.\n2. Sinalize descontos acima de 12% para revisão da diretoria comercial.\n3. Nunca dispare template de WhatsApp sem revisão prévia quando o valor anual exceder R$ 100.000,00.",
        model_id: "gemini-2.5-flash",
      },
    ],
    agt_vanguarda_02: [
      {
        version: 1,
        created_at: "2026-11-27T15:20:00Z",
        summary: "Coordenador comercial vinculado ao AGT-01 e alertas Slack.",
        instructions:
          "1. Delegue triagem inicial e enriquecimento de contas ao Qualificador de Leads B2B (AGT-01).\n2. Consolide descontos solicitados, prazo de renovação e risco de churn preventivo em um briefing executivo.\n3. Envie alertas estruturados no canal #mesa-comercial do Slack quando houver oportunidade prioritária ou pedido de exceção.",
        model_id: "gpt-4.1",
      },
    ],
  };

  const agentWorkflowIds: Record<string, string[]> = {
    agt_atlas_01: ["wf_auto_01"],
    agt_atlas_02: ["wf_auto_02"],
    agt_atlas_03: ["wf_auto_01", "wf_auto_02"],
    agt_prisma_01: ["wf_prisma_01"],
    agt_prisma_02: ["wf_prisma_02"],
    agt_vanguarda_01: ["wf_vanguarda_01"],
    agt_vanguarda_02: ["wf_vanguarda_01", "wf_vanguarda_02"],
  };

  const agents: AgentEntity[] = [
    /* ── Grupo Atlas Varejo (3 agentes: 2 especialistas + 1 coordenador) ───── */
    {
      id: "agt_atlas_01",
      organization_id: DEFAULT_ORG_ID,
      code: "AGT-01",
      name: "Analista Fiscal 3-Way Match",
      description:
        "Audita divergências entre XML da NFe, Pedido de Compra no SAP e Conferência Física na Doca/WMS, preparando parecer fundamentado para alçada.",
      role_kind: "specialist",
      status: "active",
      department_label: "Financeiro/Fiscal",
      tone: "formal_audit",
      instructions:
        "1. Cruze obrigatoriamente os três documentos de origem (parse_nfe, fetch_po e fetch_receipt) antes de emitir qualquer parecer.\n2. Classifique desvios de preço acima de ±0,5% ou quantidade acima de ±1 un indicando SKU, NCM e diferença em centavos exatos.\n3. Nunca autorize lançamento direto no SAP MIRO quando houver divergência — proponha liberação parcial ou glosa formal para aprovação humana.",
      structured_output_rules:
        'Retornar JSON com campos obrigatórios: { "classification": string, "divergence_cents": integer, "recommended_action": "approve" | "partial_release" | "glosa", "grounded_sources": ["parse_nfe", "fetch_po", "fetch_receipt"] }.',
      provider_id: "aip_atlas_openai",
      model_id: "gpt-4.1",
      temperature_tenths: 2,
      tool_bindings: [
        {
          connection_id: "conn_atlas_sefaz_01",
          connector_slug: "custom-rest-api",
          capability_key: "parse_nfe",
          permission_mode: "read_only",
        },
        {
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "fetch_po",
          permission_mode: "read_only",
        },
        {
          connection_id: "conn_atlas_wms_01",
          connector_slug: "erp-wms-generico",
          capability_key: "fetch_receipt",
          permission_mode: "read_only",
        },
        {
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "post_miro_invoice",
          permission_mode: "propose_with_approval",
        },
      ],
      delegated_agent_ids: [],
      memory_config: {
        short_term_window_messages: 16,
        persist_entity_context: true,
        context_sources: [
          "Histórico de divergências por CNPJ fornecedor",
          "Regras contratuais de tolerância (AUTO-01)",
          "Tabela de NCM e CFOP homologados",
        ],
        max_tokens_per_run: 12_000,
        max_cost_per_run_cents: 120,
        require_human_approval_for_writes: true,
      },
      shared_with: "organization",
      revision: 2,
      updated_at: "2026-11-27T16:40:00Z",
    },
    {
      id: "agt_atlas_02",
      organization_id: DEFAULT_ORG_ID,
      code: "AGT-02",
      name: "Projetor de Ruptura Curva A",
      description:
        "Analisa posição de estoque no WMS, giro de 90 dias e lead time de fornecedores para propor reposições Curva A dentro do teto orçamentário.",
      role_kind: "specialist",
      status: "shadow",
      department_label: "Compras",
      tone: "analytical_direct",
      instructions:
        "1. Avalie saldo livre, estoque em trânsito e estoque de segurança no WMS para todos os SKUs classificados como Curva A.\n2. Estime cobertura em dias exatos (string decimal) considerando lead time e lote mínimo do fornecedor.\n3. Ao propor pedido de compra (ME21N), sinalize explicitamente se o lote excede o teto orçamentário de R$ 250.000,00.",
      structured_output_rules:
        'Retornar JSON com campos obrigatórios: { "critical_skus": string[], "min_coverage_days_decimal": string, "suggested_total_cents": integer, "exceeds_budget_cap": boolean }.',
      provider_id: "aip_atlas_anthropic",
      model_id: "claude-sonnet-4",
      temperature_tenths: 3,
      tool_bindings: [
        {
          connection_id: "conn_atlas_wms_01",
          connector_slug: "erp-wms-generico",
          capability_key: "fetch_stock_position",
          permission_mode: "read_only",
        },
        {
          connection_id: "conn_atlas_sheets_01",
          connector_slug: "google-sheets",
          capability_key: "sheets_lookup_rows",
          permission_mode: "read_only",
        },
        {
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "create_purchase_order",
          permission_mode: "propose_with_approval",
        },
      ],
      delegated_agent_ids: [],
      memory_config: {
        short_term_window_messages: 10,
        persist_entity_context: true,
        context_sources: [
          "Série histórica de consumo 30/60/90 dias",
          "Lead times contratuais de fornecedores Curva A",
        ],
        max_tokens_per_run: 10_000,
        max_cost_per_run_cents: 180,
        require_human_approval_for_writes: true,
      },
      shared_with: "department_only",
      revision: 2,
      updated_at: "2026-11-28T10:05:00Z",
    },
    {
      id: "agt_atlas_03",
      organization_id: DEFAULT_ORG_ID,
      code: "AGT-03",
      name: "Coordenador de Operações & Suprimentos",
      description:
        "Orquestra o Analista Fiscal (AGT-01) e o Projetor de Ruptura (AGT-02) para priorizar gargalos de abastecimento com impacto fiscal e financeiro.",
      role_kind: "coordinator",
      status: "active",
      department_label: "Operações",
      tone: "consultative",
      instructions:
        "1. Classifique a solicitação recebida entre risco fiscal/recebimento (delegar ao AGT-01) e risco de ruptura/estoque (delegar ao AGT-02).\n2. Quando houver impacto cruzado entre atraso de NFe na doca e ruptura Curva A, acione ambos os especialistas e consolide um plano executivo único.\n3. Publique resumo estruturado no Slack da controladoria e registre trilha na planilha de auditoria mediante aprovação humana.",
      structured_output_rules:
        'Retornar JSON com campos: { "delegated_agents": string[], "priority": "critica" | "alta" | "normal", "executive_summary": string, "requires_human_approval": boolean }.',
      provider_id: null,
      model_id: null,
      temperature_tenths: 3,
      tool_bindings: [
        {
          connection_id: "conn_atlas_slack_01",
          connector_slug: "slack",
          capability_key: "slack_post_message",
          permission_mode: "execute_governed",
        },
        {
          connection_id: "conn_atlas_sheets_01",
          connector_slug: "google-sheets",
          capability_key: "sheets_append_row",
          permission_mode: "propose_with_approval",
        },
      ],
      delegated_agent_ids: ["agt_atlas_01", "agt_atlas_02"],
      memory_config: {
        short_term_window_messages: 20,
        persist_entity_context: true,
        context_sources: [
          "Pareceres consolidados de AGT-01 e AGT-02",
          "Calendário de janelas de recebimento CD Jundiaí",
          "Alçadas corporativas de aprovação",
        ],
        max_tokens_per_run: 16_000,
        max_cost_per_run_cents: 250,
        require_human_approval_for_writes: true,
      },
      shared_with: "organization",
      revision: 1,
      updated_at: "2026-11-29T09:00:00Z",
    },

    /* ── Contabilidade Prisma Ltda. (2 agentes especialistas) ────────────────── */
    {
      id: "agt_prisma_01",
      organization_id: PRISMA_ORG_ID,
      code: "AGT-01",
      name: "Auditor de Documentos Fiscais",
      description:
        "Confere anexos XML/PDF recebidos por e-mail contra as regras SPED Fiscal e arquiva comprovantes validados no Google Drive do cliente.",
      role_kind: "specialist",
      status: "active",
      department_label: "Fiscal & SPED",
      tone: "formal_audit",
      instructions:
        "1. Valide integridade de CNPJ emitente/destinatário, CFOP e CST nos XMLs recebidos na caixa fiscal.\n2. Aponte inconsistências de escrituração SPED indicando a linha exata e o código de rejeição.\n3. Arquive apenas documentos sem erro bloqueante na pasta auditada do cliente no Google Drive.",
      structured_output_rules:
        'Retornar JSON com campos: { "client_cnpj": string, "valid_documents": integer, "anomalies": string[], "ready_for_sped": boolean }.',
      provider_id: "aip_prisma_anthropic",
      model_id: "claude-sonnet-4",
      temperature_tenths: 1,
      tool_bindings: [
        {
          connection_id: "conn_prisma_gmail_01",
          connector_slug: "gmail",
          capability_key: "gmail_message_received",
          permission_mode: "read_only",
        },
        {
          connection_id: "conn_prisma_drive_01",
          connector_slug: "google-drive",
          capability_key: "drive_upload_file",
          permission_mode: "execute_governed",
        },
      ],
      delegated_agent_ids: [],
      memory_config: {
        short_term_window_messages: 12,
        persist_entity_context: true,
        context_sources: [
          "Cadastro fiscal por CNPJ de cliente Prisma",
          "Manual de regras SPED EFD ICMS/IPI",
        ],
        max_tokens_per_run: 10_000,
        max_cost_per_run_cents: 160,
        require_human_approval_for_writes: true,
      },
      shared_with: "organization",
      revision: 1,
      updated_at: "2026-11-24T14:30:00Z",
    },
    {
      id: "agt_prisma_02",
      organization_id: PRISMA_ORG_ID,
      code: "AGT-02",
      name: "Classificador Contábil",
      description:
        "Sugere plano de contas, centro de custo e conciliação de lançamentos bancários OFX contra o razão contábil no PostgreSQL.",
      role_kind: "specialist",
      status: "draft",
      department_label: "Contabilidade",
      tone: "operational_concise",
      instructions:
        "1. Consulte histórico de classificações anteriores no PostgreSQL fiscal para manter consistência por fornecedor.\n2. Proponha conta contábil e histórico padrão para lançamentos OFX não conciliados automaticamente.\n3. Exija confirmação do contador responsável antes de gravar qualquer lançamento definitivo.",
      structured_output_rules:
        'Retornar JSON com campos: { "account_code": string, "cost_center": string, "confidence_tier": "alta" | "media" | "revisar" }.',
      provider_id: null,
      model_id: null,
      temperature_tenths: 2,
      tool_bindings: [
        {
          connection_id: "conn_prisma_pg_01",
          connector_slug: "postgresql",
          capability_key: "pg_query_rows",
          permission_mode: "read_only",
        },
        {
          connection_id: "conn_prisma_pg_01",
          connector_slug: "postgresql",
          capability_key: "pg_upsert_audit",
          permission_mode: "propose_with_approval",
        },
      ],
      delegated_agent_ids: [],
      memory_config: {
        short_term_window_messages: 8,
        persist_entity_context: true,
        context_sources: ["Plano de contas referencial", "Histórico de conciliações OFX"],
        max_tokens_per_run: 6_000,
        max_cost_per_run_cents: 90,
        require_human_approval_for_writes: true,
      },
      shared_with: "department_only",
      revision: 1,
      updated_at: "2026-11-26T17:15:00Z",
    },

    /* ── Vanguarda Comercial B2B (1 especialista + 1 coordenador) ──────────── */
    {
      id: "agt_vanguarda_01",
      organization_id: VANGUARDA_ORG_ID,
      code: "AGT-01",
      name: "Qualificador de Leads B2B",
      description:
        "Enriquece oportunidades enterprise no HubSpot, classifica aderência ICP e sugere mensagem inicial governada para WhatsApp Business.",
      role_kind: "specialist",
      status: "active",
      department_label: "Comercial B2B",
      tone: "analytical_direct",
      instructions:
        "1. Avalie porte da conta, vertical B2B, margem estimada e prazo de implantação antes de atribuir pontuação de qualificação.\n2. Sinalize descontos acima de 12% para revisão da diretoria comercial.\n3. Nunca dispare template de WhatsApp sem revisão prévia quando o valor anual exceder R$ 100.000,00.",
      structured_output_rules:
        'Retornar JSON com campos: { "icp_fit": "A" | "B" | "C", "estimated_arr_cents": integer, "next_step": string }.',
      provider_id: "aip_vanguarda_gemini",
      model_id: "gemini-2.5-flash",
      temperature_tenths: 4,
      tool_bindings: [
        {
          connection_id: "conn_vanguarda_hubspot_01",
          connector_slug: "hubspot",
          capability_key: "hubspot_update_deal",
          permission_mode: "propose_with_approval",
        },
        {
          connection_id: "conn_vanguarda_whatsapp_01",
          connector_slug: "whatsapp-business",
          capability_key: "whatsapp_send_template",
          permission_mode: "propose_with_approval",
        },
      ],
      delegated_agent_ids: [],
      memory_config: {
        short_term_window_messages: 10,
        persist_entity_context: true,
        context_sources: ["Critérios ICP Vanguarda B2B", "Tabela comercial Q4"],
        max_tokens_per_run: 8_000,
        max_cost_per_run_cents: 60,
        require_human_approval_for_writes: true,
      },
      shared_with: "organization",
      revision: 1,
      updated_at: "2026-11-25T11:00:00Z",
    },
    {
      id: "agt_vanguarda_02",
      organization_id: VANGUARDA_ORG_ID,
      code: "AGT-02",
      name: "Coordenador Comercial",
      description:
        "Coordena a qualificação de leads (AGT-01), consolida risco de margem em propostas enterprise e notifica a mesa comercial no Slack.",
      role_kind: "coordinator",
      status: "active",
      department_label: "Diretoria Comercial",
      tone: "consultative",
      instructions:
        "1. Delegue triagem inicial e enriquecimento de contas ao Qualificador de Leads B2B (AGT-01).\n2. Consolide descontos solicitados, prazo de renovação e risco de churn preventivo em um briefing executivo.\n3. Envie alertas estruturados no canal #mesa-comercial do Slack quando houver oportunidade prioritária ou pedido de exceção.",
      structured_output_rules:
        'Retornar JSON com campos: { "delegated_agents": string[], "deal_priority": "alta" | "media", "recommended_escalation": string }.',
      provider_id: "aip_vanguarda_openai",
      model_id: "gpt-4.1",
      temperature_tenths: 3,
      tool_bindings: [
        {
          connection_id: "conn_vanguarda_slack_01",
          connector_slug: "slack",
          capability_key: "slack_post_message",
          permission_mode: "execute_governed",
        },
      ],
      delegated_agent_ids: ["agt_vanguarda_01"],
      memory_config: {
        short_term_window_messages: 16,
        persist_entity_context: true,
        context_sources: ["Relatórios do AGT-01", "Política de descontos e alçadas B2B"],
        max_tokens_per_run: 12_000,
        max_cost_per_run_cents: 150,
        require_human_approval_for_writes: true,
      },
      shared_with: "organization",
      revision: 1,
      updated_at: "2026-11-27T15:20:00Z",
    },
  ];

  return { agents, agentVersions, agentWorkflowIds };
}

function findOrgAgentOrThrow(store: MockStore, agentId: string): AgentEntity {
  const activeOrgId = getActiveOrgId(store);
  const found = store.agents.find(
    (a) => a.id === agentId && a.organization_id === activeOrgId && a.deleted_at == null,
  );
  if (!found) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Agente "${agentId}" não encontrado na organização ativa.`,
    );
  }
  return found;
}

function nextAgentCodeForOrg(store: MockStore, orgId: string): string {
  const orgAgents = store.agents.filter((a) => a.organization_id === orgId);
  let maxNum = orgAgents.length;
  for (const agt of orgAgents) {
    const match = /^AGT-(\d+)$/i.exec(agt.code);
    if (match?.[1]) {
      maxNum = Math.max(maxNum, Number.parseInt(match[1], 10));
    }
  }
  return `AGT-${String(maxNum + 1).padStart(2, "0")}`;
}

function assertValidTemperatureTenths(tenths: number): void {
  if (!Number.isInteger(tenths) || tenths < 0 || tenths > 10) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "A temperatura deve ser um inteiro entre 0 e 10 (representando 0,0 a 1,0 em décimos, sem float).",
    );
  }
}

function assertValidMemoryConfig(cfg: AgentMemoryConfig): void {
  if (
    !Number.isInteger(cfg.short_term_window_messages) ||
    cfg.short_term_window_messages < 0 ||
    cfg.short_term_window_messages > 100
  ) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "A janela de memória de curto prazo deve ser um número inteiro entre 0 e 100 mensagens.",
    );
  }
  if (!Number.isInteger(cfg.max_tokens_per_run) || cfg.max_tokens_per_run < 256) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "O teto de tokens por execução deve ser um número inteiro maior ou igual a 256.",
    );
  }
  assertIntegerNonNegative(cfg.max_cost_per_run_cents, "Teto de custo por execução (centavos)");
}

function validateProviderAndModel(
  store: MockStore,
  orgId: string,
  providerId: string | null,
  modelId: string | null,
): { provider_id: string | null; model_id: string | null } {
  if (providerId === null && modelId === null) {
    return { provider_id: null, model_id: null };
  }
  if (!providerId) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Selecione um provedor de IA válido ou opte por herdar o padrão da organização.",
    );
  }
  const provider = store.ai_providers.find(
    (p) => p.id === providerId && p.organization_id === orgId,
  );
  if (!provider) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      `Provedor de IA "${providerId}" não pertence à organização ativa.`,
    );
  }
  if (provider.status === "planned_local") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      `O provedor "${provider.display_name}" está em suporte planejado e não pode ser vinculado a agentes ativos.`,
    );
  }
  const chosenModel = modelId ?? provider.default_model_id;
  if (!provider.available_models.some((m) => m.id === chosenModel)) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      `O modelo "${chosenModel}" não pertence ao catálogo de ${provider.display_name}.`,
    );
  }
  return { provider_id: provider.id, model_id: chosenModel };
}

function validateToolBindings(
  store: MockStore,
  orgId: string,
  bindings: AgentToolBinding[],
): AgentToolBinding[] {
  const orgConns = new Map(
    store.connections.filter((c) => c.organization_id === orgId).map((c) => [c.id, c]),
  );
  const catalogBySlug = new Map(CONNECTOR_CATALOG.map((c) => [c.slug, c]));
  const seen = new Set<string>();
  const validated: AgentToolBinding[] = [];

  for (const b of bindings) {
    const conn = orgConns.get(b.connection_id);
    if (!conn) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `Conexão "${b.connection_id}" não pertence à organização ativa.`,
      );
    }
    if (conn.connector_slug !== b.connector_slug) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `A conexão "${conn.account_label}" não corresponde ao conector "${b.connector_slug}".`,
      );
    }
    const connectorDef = catalogBySlug.get(b.connector_slug);
    const dynamicCaps = store.connection_capabilities[b.connection_id] ?? [];
    const matchedCap =
      dynamicCaps.find((cap) => cap.key === b.capability_key) ??
      connectorDef?.capabilities.find((cap) => cap.key === b.capability_key);
    if (!connectorDef || !matchedCap) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `Capacidade "${b.capability_key}" não encontrada no conector "${b.connector_slug}".`,
      );
    }
    const mcpPolicy = conn.mcp_metadata?.tool_policies?.[b.capability_key] ?? matchedCap.mcp_policy;
    if (mcpPolicy && !mcpPolicy.enabled) {
      throw new VerticeApiError(
        "INVALID_STATE",
        409,
        `A ferramenta MCP "${b.capability_key}" está desativada pela política de governança.`,
      );
    }
    if (mcpPolicy && mcpPolicy.suspension_scope !== "none") {
      throw new VerticeApiError(
        "INVALID_STATE",
        409,
        `A ferramenta MCP "${b.capability_key}" está suspensa para agentes até revisão de alteração de schema/descrição.`,
      );
    }
    if (!VALID_TOOL_PERMISSIONS.has(b.permission_mode)) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `Modo de permissão inválido: "${b.permission_mode}".`,
      );
    }
    const dedupKey = `${b.connection_id}::${b.capability_key}`;
    if (!seen.has(dedupKey)) {
      seen.add(dedupKey);
      validated.push({
        connection_id: b.connection_id,
        connector_slug: b.connector_slug,
        capability_key: b.capability_key,
        permission_mode: b.permission_mode,
      });
    }
  }
  return validated;
}

function validateDelegatedAgents(
  store: MockStore,
  orgId: string,
  selfId: string | null,
  roleKind: AgentRoleKind,
  delegatedIds: string[],
): string[] {
  if (roleKind !== "coordinator") {
    return [];
  }
  const orgAgents = new Map(
    store.agents
      .filter((a) => a.organization_id === orgId && a.deleted_at == null)
      .map((a) => [a.id, a]),
  );
  const uniqueIds = Array.from(new Set(delegatedIds));
  for (const targetId of uniqueIds) {
    if (selfId && targetId === selfId) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        "Um agente coordenador não pode delegar tarefas para si mesmo.",
      );
    }
    const target = orgAgents.get(targetId);
    if (!target) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
        422,
        `Sub-agente "${targetId}" não encontrado na organização ativa.`,
      );
    }
  }
  return uniqueIds;
}

function synthesizeAgentFromNaturalLanguage(
  store: MockStore,
  orgId: string,
  prompt: string,
  explicitRoleKind?: AgentRoleKind,
): {
  name: string;
  description: string;
  role_kind: AgentRoleKind;
  department_label: string;
  tone: AgentTone;
  instructions: string;
  structured_output_rules: string;
  tool_bindings: AgentToolBinding[];
  delegated_agent_ids: string[];
} {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  const lower = cleaned
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const looksCoordinator =
    explicitRoleKind === "coordinator" ||
    (!explicitRoleKind &&
      /(coordenad|orquestr|deleg|multi-agente|sub-agente|supervis)/.test(lower));
  const roleKind: AgentRoleKind = looksCoordinator ? "coordinator" : "specialist";

  let departmentLabel = "Operações";
  let tone: AgentTone = "operational_concise";
  let defaultBaseName = looksCoordinator ? "Coordenador Operacional" : "Analista Operacional";

  if (/(fiscal|nfe|nf-e|sped|icms|imposto|glosa|tribut|contab|ofx|auditor)/.test(lower)) {
    departmentLabel = "Financeiro/Fiscal";
    tone = "formal_audit";
    defaultBaseName = looksCoordinator
      ? "Coordenador de Auditoria Fiscal"
      : "Especialista em Auditoria Fiscal";
  } else if (/(estoque|ruptura|compras|pedido|fornecedor|wms|curva a|suprimento)/.test(lower)) {
    departmentLabel = "Compras & Suprimentos";
    tone = "analytical_direct";
    defaultBaseName = looksCoordinator
      ? "Coordenador de Compras & Estoque"
      : "Analista de Compras & Estoque";
  } else if (/(lead|comercial|venda|proposta|crm|hubspot|desconto|cliente|churn)/.test(lower)) {
    departmentLabel = "Comercial B2B";
    tone = "consultative";
    defaultBaseName = looksCoordinator ? "Coordenador Comercial B2B" : "Especialista Comercial B2B";
  } else if (/(atendimento|suporte|ticket|sla|chamado)/.test(lower)) {
    departmentLabel = "Operações & Atendimento";
    tone = "operational_concise";
    defaultBaseName = looksCoordinator
      ? "Coordenador de Atendimento & SLA"
      : "Analista de Triagem & SLA";
  }

  // Derive concise title from first clause if informative
  const firstClause = cleaned.split(/[.!?;]/)[0]?.trim() ?? cleaned;
  const derivedName =
    firstClause.length >= 10 && firstClause.length <= 54
      ? firstClause.charAt(0).toUpperCase() + firstClause.slice(1)
      : defaultBaseName;

  const description = cleaned.length > 150 ? `${cleaned.slice(0, 147).trimEnd()}…` : cleaned;

  const instructions = [
    `Objetivo principal: ${cleaned}`,
    "",
    "Diretrizes de governança (geradas via pré-visualização simulada local):",
    "1. Fundamente cada conclusão exclusivamente nos dados retornados pelas ferramentas conectadas da organização.",
    "2. Reporte valores monetários e quantidades fiscais sempre com precisão exata, evitando arredondamentos arbitrários.",
    looksCoordinator
      ? "3. Delegue análises especializadas aos sub-agentes vinculados e consolide recomendações priorizadas antes de qualquer ação externa."
      : "3. Quando identificar divergência crítica ou escrita em sistema externo, proponha a ação para aprovação humana antes da efetivação.",
  ].join("\n");

  const structuredOutputRules = looksCoordinator
    ? 'Retornar JSON estruturado com { "summary": string, "delegated_steps": string[], "priority": "alta" | "media" | "normal", "requires_human_approval": boolean }.'
    : 'Retornar JSON estruturado com { "summary": string, "findings": string[], "recommended_action": string, "requires_human_approval": boolean }.';

  // Suggest compatible tools strictly from active organization's non-disconnected connections
  const activeConns = store.connections.filter(
    (c) => c.organization_id === orgId && c.status !== "disabled",
  );
  const catalogBySlug = new Map(CONNECTOR_CATALOG.map((c) => [c.slug, c]));
  const suggestedTools: AgentToolBinding[] = [];

  const isWriteCap = (capKey: string) =>
    /(post|create|send|append|upload|upsert|update|write)/.test(capKey.toLowerCase());

  const scoredConns = activeConns.map((conn) => {
    const def = catalogBySlug.get(conn.connector_slug);
    const haystack =
      `${conn.account_label} ${conn.connector_slug} ${def?.name ?? ""} ${def?.short_description ?? ""}`
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
    let score = 0;
    const keywords = [
      ["sap", "erp", "pedido", "miro", "fatura", "compra"],
      ["wms", "doca", "estoque", "recebimento", "ruptura"],
      ["nfe", "sefaz", "xml", "fiscal", "rest", "api"],
      ["slack", "alerta", "notific", "mensagem", "canal"],
      ["sheets", "planilha", "auditoria", "relatorio"],
      ["gmail", "email", "anexo", "drive", "pasta", "documento"],
      ["postgres", "sql", "banco", "contab", "ofx", "razao"],
      ["hubspot", "crm", "lead", "proposta", "comercial", "whatsapp"],
    ];
    for (const group of keywords) {
      if (group.some((k) => lower.includes(k)) && group.some((k) => haystack.includes(k))) {
        score += 3;
      }
    }
    return { conn, def, score };
  });

  scoredConns.sort((a, b) => b.score - a.score);

  for (const item of scoredConns) {
    if (suggestedTools.length >= 2) break;
    if (!item.def || item.def.capabilities.length === 0) continue;
    if (item.score === 0 && suggestedTools.length >= 1) break;
    const preferredCap =
      item.def.capabilities.find((cap) => cap.kind === "action") ?? item.def.capabilities[0];
    if (!preferredCap) continue;
    suggestedTools.push({
      connection_id: item.conn.id,
      connector_slug: item.conn.connector_slug,
      capability_key: preferredCap.key,
      permission_mode: isWriteCap(preferredCap.key) ? "propose_with_approval" : "read_only",
    });
  }

  const delegatedIds = looksCoordinator
    ? store.agents
        .filter(
          (a) =>
            a.organization_id === orgId &&
            a.deleted_at == null &&
            a.role_kind === "specialist" &&
            a.status !== "archived",
        )
        .slice(0, 2)
        .map((a) => a.id)
    : [];

  return {
    name: derivedName,
    description,
    role_kind: roleKind,
    department_label: departmentLabel,
    tone,
    instructions,
    structured_output_rules: structuredOutputRules,
    tool_bindings: suggestedTools,
    delegated_agent_ids: delegatedIds,
  };
}

function ensureAgentVersions(store: MockStore, agent: AgentEntity): AgentVersionSnapshot[] {
  const existing = store.agent_versions[agent.id];
  if (Array.isArray(existing) && existing.length > 0) {
    return existing;
  }
  const initial: AgentVersionSnapshot[] = [
    {
      version: agent.revision,
      created_at: agent.updated_at,
      summary: `Versão v${agent.revision} do agente ${agent.code}.`,
      instructions: agent.instructions,
      model_id: agent.model_id ?? "org_default",
    },
  ];
  store.agent_versions[agent.id] = initial;
  return initial;
}

function resolveAgentLinkedWorkflows(store: MockStore, agent: AgentEntity): AgentLinkedWorkflow[] {
  const idSet = new Set(store.agent_workflow_ids[agent.id] ?? []);
  return store.workflows
    .filter(
      (w) =>
        w.organization_id === agent.organization_id &&
        w.deleted_at == null &&
        (idSet.has(w.id) || w.graph.nodes.some((n) => n.agent_id === agent.id)),
    )
    .map((w) => ({
      id: w.id,
      code: w.code,
      name: w.name,
      status: w.status,
    }));
}

function withLinkedWorkflows(store: MockStore, agent: AgentEntity): AgentEntity {
  return {
    ...clone(agent),
    linked_workflows: resolveAgentLinkedWorkflows(store, agent),
  };
}

function toAgentSummary(store: MockStore, agent: AgentEntity): AgentSummary {
  const enriched = withLinkedWorkflows(store, agent);
  const {
    instructions: _instructions,
    tool_bindings: _toolBindings,
    memory_config: _memoryConfig,
    ...summary
  } = enriched;
  return summary;
}

export function listAgentsOp(
  store: MockStore,
  filter?: AgentFilter,
): PaginatedResponse<AgentSummary> {
  const activeOrgId = getActiveOrgId(store);
  const scoped = sortAgentsStable(
    store.agents
      .filter((a) => a.organization_id === activeOrgId && a.deleted_at == null)
      .map((agent) => toAgentSummary(store, agent)),
  );

  // Calcula status_counts sobre o conjunto filtrado por busca ANTES do filtro `status` e paginação
  const baseForCounts = filterAgents(scoped, {
    ...(filter?.search !== undefined ? { search: filter.search } : {}),
  });
  const status_counts = computeAgentStatusCounts(baseForCounts);

  const matched = filter?.status
    ? filterAgents(baseForCounts, { status: filter.status })
    : baseForCounts;

  const page = paginateItems(
    matched,
    {
      ...(filter?.cursor !== undefined ? { cursor: filter.cursor } : {}),
      ...(filter?.limit !== undefined ? { limit: filter.limit } : {}),
    },
    { defaultLimit: 25, maxLimit: 100 },
  );

  return {
    ...page,
    status_counts,
  };
}

export function getAgentOp(store: MockStore, id: string): AgentEntity {
  const agent = findOrgAgentOrThrow(store, id);
  ensureAgentVersions(store, agent);
  return withLinkedWorkflows(store, agent);
}

export function listAgentVersionsOp(
  store: MockStore,
  id: string,
  page?: PageRequest,
): PaginatedResponse<AgentVersionSnapshot> {
  const agent = findOrgAgentOrThrow(store, id);
  const versions = ensureAgentVersions(store, agent);
  const sorted = [...versions].sort((a, b) => {
    const aMs = Date.parse(a.created_at);
    const bMs = Date.parse(b.created_at);
    if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && bMs !== aMs) {
      return bMs - aMs;
    }
    return b.version - a.version;
  });
  return paginateItems(clone(sorted), page, {
    defaultLimit: 25,
    maxLimit: 100,
    searchMatcher: (snap, q) =>
      `v${snap.version} ${snap.summary} ${snap.model_id}`.toLowerCase().includes(q),
  });
}

export function createAgentOp(store: MockStore, req: CreateAgentRequest): AgentEntity {
  const activeOrgId = getActiveOrgId(store);
  const org = store.organizations.find((o) => o.id === activeOrgId && o.deleted_at == null);
  const entitlements = org ? (org.entitlements ?? buildDefaultEntitlementsForOrg(org)) : null;
  if (entitlements) {
    const usedAgents = countActiveAgents(
      store.agents.filter((a) => a.organization_id === activeOrgId),
    );
    const quotaDecision = evaluateActiveAgentsQuota({
      used: usedAgents,
      limit: entitlements.max_active_agents,
      currentStatus: null,
      targetStatus: "draft",
    });
    if (!quotaDecision.allowed) {
      throw new VerticeApiError(
        quotaDecision.code,
        quotaDecision.status,
        quotaDecision.message,
        [],
        undefined,
        quotaDecision.details,
      );
    }
  }
  const now = new Date().toISOString();
  const prompt = req.natural_language_prompt?.trim() ?? "";

  const synthesized = prompt
    ? synthesizeAgentFromNaturalLanguage(store, activeOrgId, prompt, req.role_kind)
    : null;

  const roleKind: AgentRoleKind = req.role_kind ?? synthesized?.role_kind ?? "specialist";
  if (!VALID_AGENT_ROLES.has(roleKind)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, `Tipo de agente inválido: "${roleKind}".`);
  }

  const name = (req.name?.trim() || synthesized?.name || "").trim();
  if (!name) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe o nome do agente ou descreva seu comportamento em linguagem natural.",
    );
  }

  const tone: AgentTone = req.tone ?? synthesized?.tone ?? "analytical_direct";
  if (!VALID_AGENT_TONES.has(tone)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, `Tom de comunicação inválido: "${tone}".`);
  }

  const sharedWith: AgentShareScope = req.shared_with ?? "organization";
  if (!VALID_SHARE_SCOPES.has(sharedWith)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, `Escopo de compartilhamento inválido.`);
  }

  const temperatureTenths = req.temperature_tenths ?? 2;
  assertValidTemperatureTenths(temperatureTenths);

  const memoryConfig: AgentMemoryConfig = {
    ...DEFAULT_MEMORY_CONFIG,
    ...req.memory_config,
    context_sources: req.memory_config?.context_sources
      ? [...req.memory_config.context_sources]
      : [...DEFAULT_MEMORY_CONFIG.context_sources],
  };
  assertValidMemoryConfig(memoryConfig);

  const resolvedModel = validateProviderAndModel(
    store,
    activeOrgId,
    req.provider_id ?? null,
    req.model_id ?? null,
  );

  const rawToolBindings = req.tool_bindings ?? synthesized?.tool_bindings ?? [];
  const validatedTools = validateToolBindings(store, activeOrgId, rawToolBindings);

  const rawDelegated = req.delegated_agent_ids ?? synthesized?.delegated_agent_ids ?? [];
  const validatedDelegated = validateDelegatedAgents(
    store,
    activeOrgId,
    null,
    roleKind,
    rawDelegated,
  );

  const instructions =
    req.instructions?.trim() ||
    synthesized?.instructions ||
    `Atue como ${name} com foco em clareza, rastreabilidade e governança corporativa.`;

  const structuredOutputRules =
    req.structured_output_rules?.trim() ||
    synthesized?.structured_output_rules ||
    'Retornar parecer estruturado em JSON com campos: { "summary": string, "evidence": string[], "requires_human_approval": boolean }.';

  const code = nextAgentCodeForOrg(store, activeOrgId);
  const id = `agt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const initialSnapshot: AgentVersionSnapshot = {
    version: 1,
    created_at: now,
    summary: prompt
      ? "Rascunho inicial gerado por descrição em linguagem natural (simulação local)."
      : "Versão inicial criada no Estúdio de Agentes.",
    instructions,
    model_id: resolvedModel.model_id ?? "org_default",
  };

  const created: AgentEntity = {
    id,
    organization_id: activeOrgId,
    code,
    name,
    description:
      req.description?.trim() ||
      synthesized?.description ||
      "Agente corporativo configurado no Estúdio de Agentes Vértice.",
    role_kind: roleKind,
    status: "draft",
    department_label: req.department_label?.trim() || synthesized?.department_label || "Operações",
    tone,
    instructions,
    structured_output_rules: structuredOutputRules,
    provider_id: resolvedModel.provider_id,
    model_id: resolvedModel.model_id,
    temperature_tenths: temperatureTenths,
    tool_bindings: validatedTools,
    delegated_agent_ids: validatedDelegated,
    memory_config: memoryConfig,
    shared_with: sharedWith,
    revision: 1,
    updated_at: now,
  };

  store.agents.push(created);
  store.agent_versions[created.id] = [initialSnapshot];
  store.agent_workflow_ids[created.id] = [];
  recordAuditEvent(store, {
    action: "agent.created",
    entity_type: "agent",
    entity_id: created.id,
    entity_label: `${created.code} · ${created.name}`,
    summary: `Agente ${created.code} criado em rascunho.`,
  });
  return withLinkedWorkflows(store, created);
}

export function updateAgentOp(store: MockStore, id: string, req: UpdateAgentRequest): AgentEntity {
  const activeOrgId = getActiveOrgId(store);
  const existing = findOrgAgentOrThrow(store, id);

  if (existing.revision !== req.expected_revision) {
    throw new VerticeApiError(
      "REVISION_CONFLICT",
      409,
      `Conflito de revisão ao salvar ${existing.code}: esperado r${req.expected_revision}, atual r${existing.revision}. Recarregue a versão mais recente antes de salvar.`,
    );
  }

  const nextName = req.name !== undefined ? req.name.trim() : existing.name;
  if (!nextName) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, "O nome do agente não pode ficar vazio.");
  }

  const nextRoleKind = req.role_kind ?? existing.role_kind;
  if (!VALID_AGENT_ROLES.has(nextRoleKind)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, `Tipo de agente inválido.`);
  }

  const nextStatus = req.status ?? existing.status;
  if (!VALID_AGENT_STATUSES.has(nextStatus)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, `Status de agente inválido.`);
  }

  const org = store.organizations.find((o) => o.id === activeOrgId && o.deleted_at == null);
  const entitlements = org ? (org.entitlements ?? buildDefaultEntitlementsForOrg(org)) : null;
  if (entitlements) {
    const usedAgents = countActiveAgents(
      store.agents.filter((a) => a.organization_id === activeOrgId),
    );
    const quotaDecision = evaluateActiveAgentsQuota({
      used: usedAgents,
      limit: entitlements.max_active_agents,
      currentStatus: existing.status,
      targetStatus: nextStatus,
    });
    if (!quotaDecision.allowed) {
      throw new VerticeApiError(
        quotaDecision.code,
        quotaDecision.status,
        quotaDecision.message,
        [],
        undefined,
        quotaDecision.details,
      );
    }
  }

  const nextTone = req.tone ?? existing.tone;
  if (!VALID_AGENT_TONES.has(nextTone)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, `Tom de comunicação inválido.`);
  }

  const nextShare = req.shared_with ?? existing.shared_with;
  if (!VALID_SHARE_SCOPES.has(nextShare)) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, `Escopo de compartilhamento inválido.`);
  }

  const nextTemp = req.temperature_tenths ?? existing.temperature_tenths;
  assertValidTemperatureTenths(nextTemp);

  const nextMemory = req.memory_config
    ? {
        ...req.memory_config,
        context_sources: [...req.memory_config.context_sources],
      }
    : existing.memory_config;
  assertValidMemoryConfig(nextMemory);

  const nextProviderId = req.provider_id !== undefined ? req.provider_id : existing.provider_id;
  const nextModelId = req.model_id !== undefined ? req.model_id : existing.model_id;
  const resolvedModel = validateProviderAndModel(store, activeOrgId, nextProviderId, nextModelId);

  const nextTools =
    req.tool_bindings !== undefined
      ? validateToolBindings(store, activeOrgId, req.tool_bindings)
      : existing.tool_bindings;

  const nextDelegated = validateDelegatedAgents(
    store,
    activeOrgId,
    existing.id,
    nextRoleKind,
    req.delegated_agent_ids !== undefined ? req.delegated_agent_ids : existing.delegated_agent_ids,
  );

  const nextInstructions =
    req.instructions !== undefined ? req.instructions.trim() : existing.instructions;
  if (!nextInstructions) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Informe as instruções do agente antes de salvar.",
    );
  }

  const now = new Date().toISOString();
  existing.name = nextName;
  if (req.description !== undefined) {
    existing.description = req.description.trim();
  }
  existing.role_kind = nextRoleKind;
  existing.status = nextStatus;
  if (req.department_label !== undefined) {
    existing.department_label = req.department_label.trim() || "Operações";
  }
  existing.tone = nextTone;
  existing.instructions = nextInstructions;
  if (req.structured_output_rules !== undefined) {
    existing.structured_output_rules = req.structured_output_rules.trim();
  }
  existing.provider_id = resolvedModel.provider_id;
  existing.model_id = resolvedModel.model_id;
  existing.temperature_tenths = nextTemp;
  existing.tool_bindings = nextTools;
  existing.delegated_agent_ids = nextDelegated;
  existing.memory_config = nextMemory;
  existing.shared_with = nextShare;
  existing.revision += 1;
  existing.updated_at = now;

  const versions = ensureAgentVersions(store, existing);
  versions.push({
    version: existing.revision,
    created_at: now,
    summary:
      req.version_summary?.trim() ||
      `Versão v${existing.revision} salva (${nextStatus === "active" ? "Ativo" : nextStatus === "shadow" ? "Modo sombra" : nextStatus === "archived" ? "Arquivado" : "Rascunho"}).`,
    instructions: existing.instructions,
    model_id: existing.model_id ?? "org_default",
  });

  return withLinkedWorkflows(store, existing);
}

export function duplicateAgentOp(store: MockStore, id: string): AgentEntity {
  const activeOrgId = getActiveOrgId(store);
  const source = findOrgAgentOrThrow(store, id);
  const org = store.organizations.find((o) => o.id === activeOrgId && o.deleted_at == null);
  const entitlements = org ? (org.entitlements ?? buildDefaultEntitlementsForOrg(org)) : null;
  if (entitlements) {
    const usedAgents = countActiveAgents(
      store.agents.filter((a) => a.organization_id === activeOrgId),
    );
    const quotaDecision = evaluateActiveAgentsQuota({
      used: usedAgents,
      limit: entitlements.max_active_agents,
      currentStatus: null,
      targetStatus: "draft",
    });
    if (!quotaDecision.allowed) {
      throw new VerticeApiError(
        quotaDecision.code,
        quotaDecision.status,
        quotaDecision.message,
        [],
        undefined,
        quotaDecision.details,
      );
    }
  }
  const now = new Date().toISOString();
  const nextCode = nextAgentCodeForOrg(store, activeOrgId);
  const copyId = `agt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const duplicated: AgentEntity = {
    ...clone(source),
    id: copyId,
    code: nextCode,
    name: `${source.name} (cópia)`,
    status: "draft",
    revision: 1,
    updated_at: now,
  };

  store.agents.push(duplicated);
  store.agent_versions[duplicated.id] = [
    {
      version: 1,
      created_at: now,
      summary: `Duplicado a partir de ${source.code} (${source.name}).`,
      instructions: source.instructions,
      model_id: source.model_id ?? "org_default",
    },
  ];
  store.agent_workflow_ids[duplicated.id] = [];
  return withLinkedWorkflows(store, duplicated);
}

export function restoreAgentVersionOp(store: MockStore, id: string, version: number): AgentEntity {
  const activeOrgId = getActiveOrgId(store);
  const existing = findOrgAgentOrThrow(store, id);
  const versions = ensureAgentVersions(store, existing);
  const target = versions.find((v) => v.version === version);
  if (!target) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Versão v${version} não encontrada no histórico do agente ${existing.code}.`,
    );
  }

  const now = new Date().toISOString();
  existing.instructions = target.instructions;

  if (target.model_id === "org_default") {
    existing.provider_id = null;
    existing.model_id = null;
  } else {
    const matchingProvider = store.ai_providers.find(
      (p) =>
        p.organization_id === activeOrgId &&
        p.status !== "planned_local" &&
        p.available_models.some((m) => m.id === target.model_id),
    );
    if (matchingProvider) {
      existing.provider_id = matchingProvider.id;
      existing.model_id = target.model_id;
    } else {
      existing.provider_id = null;
      existing.model_id = null;
    }
  }

  existing.revision += 1;
  existing.updated_at = now;
  versions.push({
    version: existing.revision,
    created_at: now,
    summary: `Restaurada versão v${target.version}`,
    instructions: existing.instructions,
    model_id: existing.model_id ?? "org_default",
  });

  return withLinkedWorkflows(store, existing);
}

export function runAgentPlaygroundDemoOp(
  store: MockStore,
  id: string,
  prompt: string,
): AgentPlaygroundMessage {
  const activeOrgId = getActiveOrgId(store);
  const agent = findOrgAgentOrThrow(store, id);
  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
      422,
      "Digite um cenário ou pergunta para executar o teste simulado no Playground.",
    );
  }

  // Resolve effective model (agent override or active org default)
  const orgProviders = store.ai_providers.filter((p) => p.organization_id === activeOrgId);
  const effectiveProvider =
    (agent.provider_id
      ? orgProviders.find((p) => p.id === agent.provider_id)
      : orgProviders.find((p) => p.is_default_provider)) ?? orgProviders[0];
  const effectiveModelId = agent.model_id ?? effectiveProvider?.default_model_id ?? "gpt-4.1-mini";
  const effectiveModelOption = effectiveProvider?.available_models.find(
    (m) => m.id === effectiveModelId,
  );

  // Build simulated tool calls from agent's actual bound tools
  const connById = new Map(
    store.connections.filter((c) => c.organization_id === activeOrgId).map((c) => [c.id, c]),
  );
  const catalogBySlug = new Map(CONNECTOR_CATALOG.map((c) => [c.slug, c]));

  const simulatedToolCalls: AgentPlaygroundSimulatedToolCall[] = [];
  let wouldPauseForApproval = false;

  for (const binding of agent.tool_bindings) {
    const conn = connById.get(binding.connection_id);
    const def = catalogBySlug.get(binding.connector_slug);
    const connCaps = store.connection_capabilities[binding.connection_id] ?? [];
    const cap =
      connCaps.find((c) => c.key === binding.capability_key) ??
      def?.capabilities.find((c) => c.key === binding.capability_key);
    const isMcp = binding.connector_slug === "mcp-server" || cap?.source === "mcp";
    const mcpPolicy =
      conn?.mcp_metadata?.tool_policies?.[binding.capability_key] ?? cap?.mcp_policy;
    const toolLabel = isMcp
      ? `MCP · ${conn?.account_label ?? "Servidor MCP"} · ${cap?.label ?? binding.capability_key}`
      : `${def?.name ?? binding.connector_slug} · ${cap?.label ?? binding.capability_key}`;
    const accountInfo = conn && !isMcp ? ` (${conn.account_label})` : "";

    const effectivePermission =
      mcpPolicy && mcpPolicy.permission_mode === "read_only"
        ? "read_only"
        : mcpPolicy &&
            mcpPolicy.permission_mode === "propose_with_approval" &&
            binding.permission_mode === "execute_governed"
          ? "propose_with_approval"
          : binding.permission_mode;

    const isWriteAction =
      effectivePermission === "propose_with_approval" ||
      Boolean(cap?.risk_profile?.writes_external) ||
      (effectivePermission === "execute_governed" &&
        /(post|create|send|append|upload|upsert|update|write)/i.test(binding.capability_key));

    if (
      effectivePermission === "propose_with_approval" ||
      (agent.memory_config.require_human_approval_for_writes && isWriteAction)
    ) {
      wouldPauseForApproval = true;
    }

    const permLabel = AGENT_TOOL_PERMISSION_LABELS[effectivePermission];
    let summary: string;
    if (isMcp && mcpPolicy && (!mcpPolicy.enabled || mcpPolicy.suspension_scope !== "none")) {
      summary = `Bloqueada pela governança MCP (${mcpPolicy.suspension_scope !== "none" ? "alteração pendente de schema/descrição — proteção contra tool poisoning" : "ferramenta desativada"}).`;
    } else if (isMcp) {
      summary =
        effectivePermission === "read_only"
          ? `Chamada MCP simulada (${binding.capability_key} · hash ${mcpPolicy?.approved_schema_hash ?? cap?.schema_hash ?? "n/d"} · limite ${mcpPolicy?.max_calls_per_run ?? 20}/exec) em modo ${permLabel}.`
          : `Chamada MCP governada (${binding.capability_key} · hash ${mcpPolicy?.approved_schema_hash ?? cap?.schema_hash ?? "n/d"}) pausada para aprovação humana (${permLabel} · nenhuma escrita externa executada).`;
    } else {
      summary =
        effectivePermission === "read_only"
          ? `Consulta simulada em modo ${permLabel}${accountInfo} para reunir evidências referentes ao cenário informado (nenhuma chamada externa efetuada).`
          : effectivePermission === "propose_with_approval"
            ? `Ação preparada em prévia auditável${accountInfo} — execução pausada aguardando aprovação humana (${permLabel}).`
            : agent.memory_config.require_human_approval_for_writes && isWriteAction
              ? `Escrita retida pela trava "Exigir aprovação humana em escritas externas"${accountInfo} (simulação local).`
              : `Ação marcada como pronta para ${permLabel}${accountInfo} (nenhuma escrita real executada).`;
    }

    simulatedToolCalls.push({
      tool_label: toolLabel,
      permission_mode: isMcp ? `MCP · ${permLabel}` : permLabel,
      summary,
    });
  }

  // Build simulated delegation trace if coordinator with linked sub-agents
  const simulatedDelegation: string[] = [];
  if (agent.role_kind === "coordinator" && agent.delegated_agent_ids.length > 0) {
    for (const subId of agent.delegated_agent_ids) {
      const sub = store.agents.find(
        (a) => a.id === subId && a.organization_id === activeOrgId && a.deleted_at == null,
      );
      if (sub) {
        simulatedDelegation.push(
          `${sub.code} · ${sub.name} (${sub.department_label}) — análise especializada delegada`,
        );
      }
    }
  }

  // Exact integer token & cost estimation using BigInt (zero float!)
  const inputTokens = Math.max(
    180,
    Math.min(
      agent.memory_config.max_tokens_per_run,
      Math.trunc((trimmedPrompt.length + agent.instructions.length) / 3) +
        simulatedToolCalls.length * 140 +
        simulatedDelegation.length * 220,
    ),
  );
  const outputTokens = Math.min(
    Math.max(120, agent.memory_config.max_tokens_per_run - inputTokens),
    320 + simulatedToolCalls.length * 60 + simulatedDelegation.length * 90,
  );
  const totalTokens = Math.min(agent.memory_config.max_tokens_per_run, inputTokens + outputTokens);

  const inputRateCentsPer1M = BigInt(effectiveModelOption?.input_cost_per_1m_cents ?? 220);
  const outputRateCentsPer1M = BigInt(effectiveModelOption?.output_cost_per_1m_cents ?? 880);
  const rawCostCentsBig =
    (BigInt(inputTokens) * inputRateCentsPer1M +
      BigInt(outputTokens) * outputRateCentsPer1M +
      999_999n) /
    1_000_000n;
  const estimatedCostCents = Math.min(
    agent.memory_config.max_cost_per_run_cents,
    Math.max(effectiveModelOption?.input_cost_per_1m_cents === 0 ? 0 : 1, Number(rawCostCentsBig)),
  );

  const toneLabel = AGENT_TONE_LABELS[agent.tone];
  const modelDisplay = effectiveProvider
    ? `${effectiveProvider.display_name} · ${effectiveModelId}`
    : effectiveModelId;

  const responseParts: string[] = [
    `[Simulação visual de interface · ${agent.code} · ${toneLabel} · ${modelDisplay}]`,
    `Cenário analisado: "${trimmedPrompt.length > 140 ? `${trimmedPrompt.slice(0, 137)}…` : trimmedPrompt}".`,
  ];

  if (simulatedDelegation.length > 0) {
    responseParts.push(
      `Orquestração multi-agente simulada: delegação planejada para ${simulatedDelegation.length} sub-agente(s) especialista(s) da organização antes da síntese final.`,
    );
  }

  if (simulatedToolCalls.length > 0) {
    responseParts.push(
      `Ferramentas avaliadas (${simulatedToolCalls.length}): ${simulatedToolCalls.map((t) => t.tool_label).join("; ")}.`,
    );
  } else {
    responseParts.push(
      "Nenhuma ferramenta externa vinculada — resposta simulada apenas com base nas instruções e memória configuradas.",
    );
  }

  if (wouldPauseForApproval) {
    responseParts.push(
      "Governança acionada: o fluxo pausaria na fila de aprovação humana antes de efetivar qualquer escrita em sistema externo.",
    );
  }

  return {
    id: `pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    role: "assistant",
    content: responseParts.join("\n\n"),
    ...(simulatedToolCalls.length > 0 ? { simulated_tool_calls: simulatedToolCalls } : {}),
    ...(simulatedDelegation.length > 0 ? { simulated_delegation: simulatedDelegation } : {}),
    would_pause_for_approval: wouldPauseForApproval,
    estimated_tokens: totalTokens,
    estimated_cost_cents: estimatedCostCents,
    created_at: new Date().toISOString(),
  };
}

export function deleteAgentOp(store: MockStore, agentId: string): DeletionResult {
  const activeOrgId = getActiveOrgId(store);
  const agent = findOrgAgentOrThrow(store, agentId);

  const blockingWorkflows: BlockingDependency[] = [];
  const seenWfIds = new Set<string>();
  const usedWorkflowIdSet = new Set(store.agent_workflow_ids[agent.id] ?? []);

  for (const wf of store.workflows) {
    if (wf.organization_id !== activeOrgId || wf.deleted_at != null) continue;
    const referencedInGraph = wf.graph.nodes.some((node) => node.agent_id === agent.id);
    if (referencedInGraph || usedWorkflowIdSet.has(wf.id)) {
      if (!seenWfIds.has(wf.id)) {
        seenWfIds.add(wf.id);
        blockingWorkflows.push({
          id: wf.id,
          label: `${wf.code} · ${wf.name}`,
          type: "workflow",
        });
      }
    }
  }

  if (blockingWorkflows.length > 0) {
    throw new VerticeApiError(
      "DEPENDENCY_CONFLICT",
      409,
      "Remova o agente das automações vinculadas antes de excluí-lo.",
      [],
      undefined,
      {
        blocking_dependencies: blockingWorkflows,
      },
    );
  }

  // Verifica histórico operacional: versões adicionais, estágio diferente de rascunho ou execuções em workflows históricos
  const workflowsWithAgent = new Set<string>(store.agent_workflow_ids[agent.id] ?? []);
  for (const wf of store.workflows) {
    if (wf.organization_id !== activeOrgId) continue;
    if (wf.graph.nodes.some((node) => node.agent_id === agent.id)) {
      workflowsWithAgent.add(wf.id);
    }
  }
  const hasHistoricalRuns = store.runs.some(
    (r) => r.organization_id === activeOrgId && workflowsWithAgent.has(r.workflow_id),
  );
  const versionsCount = store.agent_versions[agent.id]?.length ?? agent.revision;
  const hasHistory = versionsCount > 1 || agent.status !== "draft" || hasHistoricalRuns;

  // Limpa referências em coordenadores da organização
  for (const other of store.agents) {
    if (other.organization_id === activeOrgId && other.delegated_agent_ids.includes(agent.id)) {
      other.delegated_agent_ids = other.delegated_agent_ids.filter((id) => id !== agent.id);
    }
  }

  if (hasHistory) {
    const now = new Date().toISOString();
    agent.deleted_at = now;
    agent.updated_at = now;
    return {
      id: agent.id,
      deletion_mode: "soft",
      deleted_at: now,
    };
  }

  const idx = store.agents.findIndex((a) => a.id === agent.id && a.organization_id === activeOrgId);
  if (idx !== -1) {
    store.agents.splice(idx, 1);
  }
  delete store.agent_versions[agent.id];
  delete store.agent_workflow_ids[agent.id];

  return {
    id: agent.id,
    deletion_mode: "hard",
    deleted_at: null,
  };
}
