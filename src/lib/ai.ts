import { formatTenths } from "@/lib/format";
import type {
  AiApiKeyScope,
  AiFallbackTrigger,
  AiProviderKind,
  AiProviderStatus,
  VariableEnvironment,
} from "@/types/verticeApi";

export const AI_PROVIDER_KIND_ORDER: readonly AiProviderKind[] = [
  "openai",
  "anthropic",
  "google_gemini",
  "deepseek",
  "openrouter",
  "local_self_hosted",
];

export const AI_PROVIDER_KIND_LABELS: Record<AiProviderKind, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google_gemini: "Google Gemini",
  deepseek: "DeepSeek",
  openrouter: "OpenRouter",
  local_self_hosted: "Modelos Locais (vLLM / Ollama)",
};

export const AI_PROVIDER_KIND_SUBTITLES: Record<AiProviderKind, string> = {
  openai: "Família GPT-4.1 e raciocínio o4-mini com chamadas de ferramentas estruturadas.",
  anthropic: "Família Claude 4 e 3.7 Sonnet orientada a auditoria fiscal e análise documental.",
  google_gemini: "Família Gemini 2.5 Pro e Flash com janela longa de 1M tokens.",
  deepseek: "Modelos DeepSeek Chat e Reasoner com alto custo-benefício operacional.",
  openrouter: "Gateway unificado multi-provedor compatível com endpoint OpenAI.",
  local_self_hosted: "Execução privada em vLLM ou Ollama na infraestrutura do cliente (Suporte planejado).",
};

export const AI_PROVIDER_STATUS_LABELS: Record<AiProviderStatus, string> = {
  configured_demo: "Configurado (demo)",
  degraded_demo: "Degradado (demo)",
  disabled: "Desativado",
  planned_local: "Suporte planejado",
};

export const AI_KEY_SCOPE_LABELS: Record<AiApiKeyScope, string> = {
  organization: "Organização",
  agent_override: "Override de agente",
  workflow_override: "Override de automação",
};

export const AI_FALLBACK_TRIGGER_LABELS: Record<AiFallbackTrigger, string> = {
  rate_limit_429: "429 Rate Limit",
  timeout: "Timeout",
  provider_5xx: "Erro do provedor (5xx)",
};

export const AI_FALLBACK_TRIGGER_DESCRIPTIONS: Record<AiFallbackTrigger, string> = {
  rate_limit_429: "Aciona o próximo provedor quando a cota por minuto da chave é atingida.",
  timeout: "Aciona fallback se o provedor principal exceder o tempo limite de resposta.",
  provider_5xx: "Aciona fallback diante de indisponibilidade temporária HTTP 500–504.",
};

export const VARIABLE_ENVIRONMENT_LABELS: Record<VariableEnvironment, string> = {
  all: "Todos os ambientes",
  production: "Produção",
  shadow: "Modo sombra",
  draft: "Rascunho",
};

export const ENV_VAR_KEY_REGEX = /^[A-Z][A-Z0-9_]*$/;

const intFmt = new Intl.NumberFormat("pt-BR");

/** Formata contagem inteira de tokens com separadores pt-BR (zero float). */
export function formatTokensExact(tokens: number): string {
  return intFmt.format(Math.max(0, Math.trunc(tokens)));
}

/** Formata contagem inteira de tokens de forma compacta usando apenas BigInt (zero float). */
export function formatTokensCompact(tokens: number): string {
  const safe = Math.max(0, Math.trunc(tokens));
  if (safe < 1_000) return intFmt.format(safe);
  const big = BigInt(safe);
  if (safe < 1_000_000) {
    const tenthsK = Number((big * 10n + 500n) / 1_000n);
    return `${formatTenths(tenthsK)} mil`;
  }
  const tenthsM = Number((big * 10n + 500_000n) / 1_000_000n);
  return `${formatTenths(tenthsM)} M`;
}

/** Calcula porcentagem inteira (0..999) de consumo vs. teto usando BigInt (zero float). */
export function computeUsagePercentInt(used: number, limit: number): number {
  const safeLimit = Math.trunc(limit);
  if (safeLimit <= 0) return 0;
  const safeUsed = Math.max(0, Math.trunc(used));
  return Number((BigInt(safeUsed) * 100n) / BigInt(safeLimit));
}

export type BudgetThresholdTone = "ok" | "warning" | "danger";

/**
 * Classifica o consumo financeiro contra o teto mensal em aritmética inteira exata:
 * - >= 100%: danger (#B42318 / #FDECEA)
 * - >= 80%:  warning (#87510D / #FFF3DB)
 * - < 80%:   ok
 */
export function getBudgetThresholdTone(used: number, limit: number): BudgetThresholdTone {
  const safeLimit = Math.trunc(limit);
  if (safeLimit <= 0) return "ok";
  const u = BigInt(Math.max(0, Math.trunc(used)));
  const l = BigInt(safeLimit);
  if (u >= l) return "danger";
  if (u * 100n >= l * 80n) return "warning";
  return "ok";
}

/**
 * Converte entrada textual BRL ("8.000,50", "8000,50", "8000.50", "8000") para centavos inteiros
 * exatos usando exclusivamente parsing de string + BigInt (zero float).
 */
export function parseBrlToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/^R\$\s*/i, "").replace(/\s+/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("-")) return null;

  let intDigits = "";
  let fracDigits = "";

  if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts.length !== 2) return null;
    intDigits = (parts[0] ?? "").replace(/\./g, "");
    fracDigits = parts[1] ?? "";
  } else if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts.length === 2 && (parts[1]?.length ?? 0) <= 2) {
      intDigits = parts[0] ?? "";
      fracDigits = parts[1] ?? "";
    } else {
      intDigits = cleaned.replace(/\./g, "");
      fracDigits = "";
    }
  } else {
    intDigits = cleaned;
  }

  if (!/^\d+$/.test(intDigits || "0") || (fracDigits !== "" && !/^\d+$/.test(fracDigits))) {
    return null;
  }

  const paddedFrac = (fracDigits + "00").slice(0, 2);
  const total = BigInt(intDigits || "0") * 100n + BigInt(paddedFrac);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(total);
}

/** Converte centavos inteiros para string editável em pt-BR ("8000,00") sem float. */
export function centsToBrlInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isInteger(cents)) return "";
  const abs = BigInt(Math.max(0, cents));
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${whole.toString()},${frac}`;
}
