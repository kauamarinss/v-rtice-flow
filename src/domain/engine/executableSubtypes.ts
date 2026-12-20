/**
 * Catálogo normativo de subtipos executáveis na v1, políticas de falha/retry/timeout
 * e portas de saída do motor de automações.
 *
 * Contagem verificada em `src/components/vt/editor/nodeCatalog.ts`:
 * - 36 subtipos estáticos em 6 categorias (8 trigger, 8 logic, 8 data, 3 action, 6 ai, 3 governance)
 * - + 1 subtipo dinâmico do construtor visual (`ai_agent_ref`, vínculo direto a agente em `/agents`)
 * - Total: 37 subtipos (26 executáveis na v1, 11 fora da v1).
 *
 * @migrate-to-backend O backend FastAPI (BE-07 / BE-09) deve validar os mesmos subtipos
 * executáveis e políticas de timeout/retry exportados em `docs/contract-fixtures/node-catalog.json`.
 */

import type { GraphNode, NodeCategory, NodeKind } from "@/types/verticeApi";

export const NODE_FAILURE_MODES = ["halt_run", "quarantine", "retry_once", "escalate"] as const;
export type EngineFailureMode = (typeof NODE_FAILURE_MODES)[number];

/** Subtipos executáveis na versão 1 do motor de automações. */
export const EXECUTABLE_SUBTYPES_V1 = [
  // Gatilhos (3)
  "trigger_manual",
  "trigger_schedule",
  "trigger_webhook",
  // Lógica (7)
  "logic_if_else",
  "logic_switch",
  "logic_and_or",
  "logic_filter",
  "logic_wait",
  "logic_branch",
  "logic_error_handler",
  // Dados (5)
  "data_map",
  "data_filter",
  "data_format_convert",
  "data_json",
  "data_variable",
  // Ações & Integrações (2)
  "action_connector",
  "action_http",
  // Inteligência Artificial (6)
  "ai_classify",
  "ai_extract",
  "ai_analyze",
  "ai_summarize",
  "ai_generate",
  "ai_agent_ref",
  // Governança (3)
  "gov_approval",
  "gov_quarantine",
  "gov_terminal",
] as const;

export type ExecutableSubtypeV1 = (typeof EXECUTABLE_SUBTYPES_V1)[number];

/** Subtipos presentes no catálogo visual mas fora do escopo executável na v1. */
export const NON_EXECUTABLE_SUBTYPES_V1 = [
  "trigger_new_record",
  "trigger_data_change",
  "trigger_email",
  "trigger_external_event",
  "trigger_subworkflow",
  "logic_loop",
  "data_query",
  "data_transform",
  "data_join",
  "action_mcp_tool",
  "ai_orchestrate",
] as const;

export type NonExecutableSubtypeV1 = (typeof NON_EXECUTABLE_SUBTYPES_V1)[number];

export type KnownNodeSubtype = ExecutableSubtypeV1 | NonExecutableSubtypeV1;

export const EXECUTABLE_SUBTYPE_V1_SET: ReadonlySet<string> = new Set(EXECUTABLE_SUBTYPES_V1);

export const KNOWN_SUBTYPE_SET: ReadonlySet<string> = new Set([
  ...EXECUTABLE_SUBTYPES_V1,
  ...NON_EXECUTABLE_SUBTYPES_V1,
]);

export interface SubtypeEnginePolicy {
  subtype: KnownNodeSubtype;
  category: NodeCategory;
  kind: NodeKind;
  executable_v1: boolean;
  default_timeout_seconds: number;
  max_timeout_seconds: number;
  default_retry_max_attempts: number;
  /** Portas condicionais fixas válidas para arestas de saída (além de casos dinâmicos no `logic_switch` e `quarantined`). */
  output_ports: readonly string[];
  /** Indica se o subtipo encerra o ramo (não aceita arestas de saída). */
  is_terminal?: boolean;
  /** Justificativa curta quando fora da v1. */
  non_executable_reason?: string;
}

export const ENGINE_TIMEOUT_LIMITS = {
  LOGIC_DATA_DEFAULT_SECONDS: 10,
  ACTION_DEFAULT_SECONDS: 30,
  AI_DEFAULT_SECONDS: 120,
  MAX_TIMEOUT_SECONDS: 300,
  MIN_TIMEOUT_SECONDS: 1,
} as const;

export const ENGINE_RETRY_LIMITS = {
  MIN_ATTEMPTS: 0,
  MAX_ATTEMPTS: 5,
  DEFAULT_WRITE_ATTEMPTS: 0,
  DEFAULT_READ_OR_AI_ATTEMPTS: 2,
  MIN_BACKOFF_SECONDS: 1,
  MAX_BACKOFF_SECONDS: 300,
} as const;

/**
 * Calcula o backoff exponencial determinístico em segundos inteiros (limitado a 300s).
 */
export function computeRetryBackoffSeconds(baseSeconds: number, attempt: number): number {
  const clampedBase = Math.max(
    ENGINE_RETRY_LIMITS.MIN_BACKOFF_SECONDS,
    Math.min(ENGINE_RETRY_LIMITS.MAX_BACKOFF_SECONDS, Math.trunc(baseSeconds)),
  );
  const exp = Math.max(0, Math.trunc(attempt) - 1);
  const delay = clampedBase * 2 ** Math.min(exp, 10);
  return Math.min(ENGINE_RETRY_LIMITS.MAX_BACKOFF_SECONDS, delay);
}

export const SUBTYPE_ENGINE_POLICIES: Readonly<Record<KnownNodeSubtype, SubtypeEnginePolicy>> = {
  // ── Gatilhos (8) ──
  trigger_manual: {
    subtype: "trigger_manual",
    category: "trigger",
    kind: "source",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  trigger_schedule: {
    subtype: "trigger_schedule",
    category: "trigger",
    kind: "source",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  trigger_webhook: {
    subtype: "trigger_webhook",
    category: "trigger",
    kind: "source",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  trigger_new_record: {
    subtype: "trigger_new_record",
    category: "trigger",
    kind: "source",
    executable_v1: false,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
    non_executable_reason: "Polling/CDC por conector planejado para v2.",
  },
  trigger_data_change: {
    subtype: "trigger_data_change",
    category: "trigger",
    kind: "source",
    executable_v1: false,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
    non_executable_reason: "Captura de alteração de campo em sistema externo planejada para v2.",
  },
  trigger_email: {
    subtype: "trigger_email",
    category: "trigger",
    kind: "source",
    executable_v1: false,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
    non_executable_reason: "Ingestão IMAP/Webhook de caixa postal planejada para v2.",
  },
  trigger_external_event: {
    subtype: "trigger_external_event",
    category: "trigger",
    kind: "source",
    executable_v1: false,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
    non_executable_reason: "Barramento assíncrono de eventos externos planejado para v2.",
  },
  trigger_subworkflow: {
    subtype: "trigger_subworkflow",
    category: "trigger",
    kind: "source",
    executable_v1: false,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
    non_executable_reason: "Composição recursiva de sub-fluxos planejada para v2.",
  },

  // ── Lógica (8) ──
  logic_if_else: {
    subtype: "logic_if_else",
    category: "logic",
    kind: "decision",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: ["true_branch", "false_branch"],
  },
  logic_switch: {
    subtype: "logic_switch",
    category: "logic",
    kind: "decision",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: ["default"],
  },
  logic_and_or: {
    subtype: "logic_and_or",
    category: "logic",
    kind: "decision",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: ["true_branch", "false_branch"],
  },
  logic_filter: {
    subtype: "logic_filter",
    category: "logic",
    kind: "decision",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: ["passed", "filtered_out"],
  },
  logic_loop: {
    subtype: "logic_loop",
    category: "logic",
    kind: "deterministic",
    executable_v1: false,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
    non_executable_reason: "Iteração em lote com subgrafo isolado planejada para v2.",
  },
  logic_wait: {
    subtype: "logic_wait",
    category: "logic",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  logic_branch: {
    subtype: "logic_branch",
    category: "logic",
    kind: "decision",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  logic_error_handler: {
    subtype: "logic_error_handler",
    category: "logic",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: ["normal", "error", "quarantined"],
  },

  // ── Dados (8) ──
  data_query: {
    subtype: "data_query",
    category: "data",
    kind: "deterministic",
    executable_v1: false,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
    non_executable_reason:
      "Consultas SQL/ERP parametrizadas fora da v1 (use action_connector na v1).",
  },
  data_transform: {
    subtype: "data_transform",
    category: "data",
    kind: "deterministic",
    executable_v1: false,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
    non_executable_reason:
      "A config no catálogo (normalize_currency_cents) não define mapeamento declarativo explícito; não é exprimível de forma unívoca como data_map na v1.",
  },
  data_map: {
    subtype: "data_map",
    category: "data",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  data_filter: {
    subtype: "data_filter",
    category: "data",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  data_join: {
    subtype: "data_join",
    category: "data",
    kind: "deterministic",
    executable_v1: false,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
    non_executable_reason: "Junção relacional multi-fonte por chave composta planejada para v2.",
  },
  data_format_convert: {
    subtype: "data_format_convert",
    category: "data",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  data_json: {
    subtype: "data_json",
    category: "data",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  data_variable: {
    subtype: "data_variable",
    category: "data",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },

  // ── Ações & Integrações (3) ──
  action_connector: {
    subtype: "action_connector",
    category: "action",
    kind: "action",
    executable_v1: true,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },
  action_mcp_tool: {
    subtype: "action_mcp_tool",
    category: "action",
    kind: "action",
    executable_v1: false,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
    non_executable_reason: "Execução remota em Servidores MCP governados planejada para v2.",
  },
  action_http: {
    subtype: "action_http",
    category: "action",
    kind: "action",
    executable_v1: true,
    default_timeout_seconds: 30,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
  },

  // ── Inteligência Artificial (6 estáticos + 1 dinâmico) ──
  ai_classify: {
    subtype: "ai_classify",
    category: "ai",
    kind: "ai_agent",
    executable_v1: true,
    default_timeout_seconds: 120,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
  },
  ai_extract: {
    subtype: "ai_extract",
    category: "ai",
    kind: "ai_agent",
    executable_v1: true,
    default_timeout_seconds: 120,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
  },
  ai_analyze: {
    subtype: "ai_analyze",
    category: "ai",
    kind: "ai_agent",
    executable_v1: true,
    default_timeout_seconds: 120,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
  },
  ai_summarize: {
    subtype: "ai_summarize",
    category: "ai",
    kind: "ai_agent",
    executable_v1: true,
    default_timeout_seconds: 120,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
  },
  ai_generate: {
    subtype: "ai_generate",
    category: "ai",
    kind: "ai_agent",
    executable_v1: true,
    default_timeout_seconds: 120,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
  },
  ai_agent_ref: {
    subtype: "ai_agent_ref",
    category: "ai",
    kind: "ai_agent",
    executable_v1: true,
    default_timeout_seconds: 120,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
  },
  ai_orchestrate: {
    subtype: "ai_orchestrate",
    category: "ai",
    kind: "ai_agent",
    executable_v1: false,
    default_timeout_seconds: 120,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 2,
    output_ports: [],
    non_executable_reason:
      "Orquestração multi-agente dinâmica com sub-delegação planejada para v2.",
  },

  // ── Governança (3) ──
  gov_approval: {
    subtype: "gov_approval",
    category: "governance",
    kind: "approval",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: ["approved", "rejected", "expired"],
  },
  gov_quarantine: {
    subtype: "gov_quarantine",
    category: "governance",
    kind: "deterministic",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: ["quarantined"],
  },
  gov_terminal: {
    subtype: "gov_terminal",
    category: "governance",
    kind: "terminal",
    executable_v1: true,
    default_timeout_seconds: 10,
    max_timeout_seconds: 300,
    default_retry_max_attempts: 0,
    output_ports: [],
    is_terminal: true,
  },
};

export function isExecutableSubtypeV1(subtype: string | undefined): subtype is ExecutableSubtypeV1 {
  return typeof subtype === "string" && EXECUTABLE_SUBTYPE_V1_SET.has(subtype);
}

export function resolveEngineNodeCategory(node: GraphNode): NodeCategory {
  if (node.category) return node.category;
  if (node.subtype && KNOWN_SUBTYPE_SET.has(node.subtype)) {
    return SUBTYPE_ENGINE_POLICIES[node.subtype as KnownNodeSubtype].category;
  }
  switch (node.kind) {
    case "source":
      return "trigger";
    case "decision":
      return "logic";
    case "deterministic":
      return node.subtype === "gov_quarantine" ? "governance" : "data";
    case "action":
      return "action";
    case "ai_agent":
      return "ai";
    case "approval":
    case "terminal":
      return "governance";
  }
}

export function resolveDefaultRetryMaxAttempts(node: GraphNode): number {
  const explicit = node.config["retry_max_attempts"];
  if (typeof explicit === "number" && Number.isInteger(explicit)) {
    return Math.max(
      ENGINE_RETRY_LIMITS.MIN_ATTEMPTS,
      Math.min(ENGINE_RETRY_LIMITS.MAX_ATTEMPTS, explicit),
    );
  }
  if (node.subtype === "action_http") {
    const method = String(node.config["http_method"] ?? "POST").toUpperCase();
    if (method === "GET" || node.config["idempotent"] === true) {
      return ENGINE_RETRY_LIMITS.DEFAULT_READ_OR_AI_ATTEMPTS;
    }
    return ENGINE_RETRY_LIMITS.DEFAULT_WRITE_ATTEMPTS;
  }
  if (node.subtype === "action_connector") {
    if (node.config["writes_external"] === false || node.config["idempotent"] === true) {
      return ENGINE_RETRY_LIMITS.DEFAULT_READ_OR_AI_ATTEMPTS;
    }
    return ENGINE_RETRY_LIMITS.DEFAULT_WRITE_ATTEMPTS;
  }
  if (node.subtype && KNOWN_SUBTYPE_SET.has(node.subtype)) {
    return SUBTYPE_ENGINE_POLICIES[node.subtype as KnownNodeSubtype].default_retry_max_attempts;
  }
  return resolveEngineNodeCategory(node) === "ai"
    ? ENGINE_RETRY_LIMITS.DEFAULT_READ_OR_AI_ATTEMPTS
    : ENGINE_RETRY_LIMITS.DEFAULT_WRITE_ATTEMPTS;
}

export function resolveDefaultTimeoutSeconds(node: GraphNode): number {
  const explicit = node.config["timeout_seconds"];
  if (typeof explicit === "number" && Number.isInteger(explicit)) {
    return Math.max(
      ENGINE_TIMEOUT_LIMITS.MIN_TIMEOUT_SECONDS,
      Math.min(ENGINE_TIMEOUT_LIMITS.MAX_TIMEOUT_SECONDS, explicit),
    );
  }
  if (node.subtype && KNOWN_SUBTYPE_SET.has(node.subtype)) {
    return SUBTYPE_ENGINE_POLICIES[node.subtype as KnownNodeSubtype].default_timeout_seconds;
  }
  const cat = resolveEngineNodeCategory(node);
  if (cat === "ai") return ENGINE_TIMEOUT_LIMITS.AI_DEFAULT_SECONDS;
  if (cat === "action") return ENGINE_TIMEOUT_LIMITS.ACTION_DEFAULT_SECONDS;
  return ENGINE_TIMEOUT_LIMITS.LOGIC_DATA_DEFAULT_SECONDS;
}
