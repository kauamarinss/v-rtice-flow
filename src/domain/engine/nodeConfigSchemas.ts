/**
 * Schemas Zod de configuração por subtipo executável na v1 (`GraphNode.config`),
 * incluindo parse e validação estrutural dos campos `*_json`.
 *
 * @migrate-to-backend O backend FastAPI (BE-07 / BE-09) deve validar exatamente estes
 * campos de configuração, espelhados em `docs/contract-fixtures/node-catalog.json`.
 */

import * as z from "zod";
import type { GraphNode } from "@/types/verticeApi";
import { normalizeConditionOperator, type ConditionRule } from "./conditions";
import {
  ENGINE_RETRY_LIMITS,
  ENGINE_TIMEOUT_LIMITS,
  NODE_FAILURE_MODES,
  type ExecutableSubtypeV1,
} from "./executableSubtypes";

export interface ParsedSwitchCase {
  match: string;
  label: string;
}

export interface ParsedDataMapping {
  target: string;
  expression: string;
}

export const commonNodeConfigSchema = z
  .object({
    connector: z.string().exactOptional(),
    step_key: z.string().exactOptional(),
    failure_mode: z.enum(NODE_FAILURE_MODES).exactOptional(),
    quarantine_port: z.boolean().exactOptional(),
    retry_max_attempts: z
      .number()
      .int()
      .min(ENGINE_RETRY_LIMITS.MIN_ATTEMPTS)
      .max(ENGINE_RETRY_LIMITS.MAX_ATTEMPTS)
      .exactOptional(),
    retry_backoff_seconds: z
      .number()
      .int()
      .min(ENGINE_RETRY_LIMITS.MIN_BACKOFF_SECONDS)
      .max(ENGINE_RETRY_LIMITS.MAX_BACKOFF_SECONDS)
      .exactOptional(),
    timeout_seconds: z
      .number()
      .int()
      .min(ENGINE_TIMEOUT_LIMITS.MIN_TIMEOUT_SECONDS)
      .max(ENGINE_TIMEOUT_LIMITS.MAX_TIMEOUT_SECONDS)
      .exactOptional(),
  })
  .loose();

const CRON_5_FIELD_RE = /^(\S+\s+){4}\S+$/;
const IDENTIFIER_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const triggerManualConfigSchema = commonNodeConfigSchema.extend({
  trigger_mode: z.literal("manual").exactOptional(),
});

const triggerScheduleConfigSchema = commonNodeConfigSchema.extend({
  cron_expression: z.string().min(9),
  timezone: z.string().min(1).exactOptional(),
});

const triggerWebhookConfigSchema = commonNodeConfigSchema.extend({
  http_method: z.enum(["GET", "POST", "PUT"]).exactOptional(),
  webhook_url_demo: z.string().exactOptional(),
  signature_header: z.string().exactOptional(),
});

const logicConditionsConfigSchema = commonNodeConfigSchema.extend({
  logic_combinator: z.enum(["AND", "OR"]).exactOptional(),
  logic_conditions_json: z.string().min(2),
});

const logicSwitchConfigSchema = commonNodeConfigSchema.extend({
  switch_field: z.string().min(1),
  switch_cases_json: z.string().min(2),
});

const logicWaitConfigSchema = commonNodeConfigSchema.extend({
  wait_duration: z.number().int().min(1),
  wait_unit: z.enum(["segundos", "minutos", "horas", "dias"]),
});

const logicBranchConfigSchema = commonNodeConfigSchema.extend({
  branch_strategy: z.literal("parallel_all").exactOptional(),
});

const logicErrorHandlerConfigSchema = commonNodeConfigSchema.extend({
  max_retries: z.number().int().min(0).max(5).exactOptional(),
  fallback_action: z
    .enum(["quarantine_and_notify", "continue_with_fallback", "halt_run"])
    .exactOptional(),
});

const dataMapConfigSchema = commonNodeConfigSchema.extend({
  strict_schema: z.boolean().exactOptional(),
  mappings_json: z.string().exactOptional(),
});

const dataFilterConfigSchema = commonNodeConfigSchema.extend({
  source_expression: z.string().exactOptional(),
  logic_combinator: z.enum(["AND", "OR"]).exactOptional(),
  logic_conditions_json: z.string().exactOptional(),
});

const dataFormatConvertConfigSchema = commonNodeConfigSchema.extend({
  source_format: z.enum(["csv", "json", "xml", "xml_nfe"]),
  target_format: z.enum(["json", "csv"]),
  source_expression: z.string().exactOptional(),
  delimiter: z.enum([",", ";"]).exactOptional(),
});

const dataJsonConfigSchema = commonNodeConfigSchema.extend({
  json_path: z.string().exactOptional(),
  source_expression: z.string().exactOptional(),
  template_json: z.string().exactOptional(),
});

const dataVariableConfigSchema = commonNodeConfigSchema.extend({
  variable_name: z.string().min(1),
  variable_expression: z.string().min(1),
});

const actionConnectorConfigSchema = commonNodeConfigSchema.extend({
  idempotent: z.boolean().exactOptional(),
  writes_external: z.boolean().exactOptional(),
  params_json: z.string().exactOptional(),
  auth_secret_ref: z.string().exactOptional(),
});

const actionHttpConfigSchema = commonNodeConfigSchema.extend({
  http_method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  http_url: z.string().min(1),
  headers_json: z.string().exactOptional(),
  body_json: z.string().exactOptional(),
  auth_secret_ref: z.string().exactOptional(),
  idempotent: z.boolean().exactOptional(),
});

const aiNodeConfigSchema = commonNodeConfigSchema.extend({
  ai_prompt: z.string().exactOptional(),
  temperature_tenths: z.number().int().min(0).max(20).exactOptional(),
  max_tokens: z.number().int().min(1).max(32_000).exactOptional(),
  output_schema_json: z.string().exactOptional(),
});

const govApprovalConfigSchema = commonNodeConfigSchema.extend({
  sla_hours: z.number().int().min(1).max(720).nullable().exactOptional(),
  approval_ceiling_cents: z.number().int().min(0).nullable().exactOptional(),
});

const govQuarantineConfigSchema = commonNodeConfigSchema.extend({
  reason_expression: z.string().exactOptional(),
});

const govTerminalConfigSchema = commonNodeConfigSchema.extend({
  final_outcome: z.string().exactOptional(),
});

export const NODE_CONFIG_SCHEMAS: Readonly<Record<ExecutableSubtypeV1, z.ZodObject>> = {
  trigger_manual: triggerManualConfigSchema,
  trigger_schedule: triggerScheduleConfigSchema,
  trigger_webhook: triggerWebhookConfigSchema,
  logic_if_else: logicConditionsConfigSchema,
  logic_switch: logicSwitchConfigSchema,
  logic_and_or: logicConditionsConfigSchema,
  logic_filter: logicConditionsConfigSchema,
  logic_wait: logicWaitConfigSchema,
  logic_branch: logicBranchConfigSchema,
  logic_error_handler: logicErrorHandlerConfigSchema,
  data_map: dataMapConfigSchema,
  data_filter: dataFilterConfigSchema,
  data_format_convert: dataFormatConvertConfigSchema,
  data_json: dataJsonConfigSchema,
  data_variable: dataVariableConfigSchema,
  action_connector: actionConnectorConfigSchema,
  action_http: actionHttpConfigSchema,
  ai_classify: aiNodeConfigSchema,
  ai_extract: aiNodeConfigSchema,
  ai_analyze: aiNodeConfigSchema,
  ai_summarize: aiNodeConfigSchema,
  ai_generate: aiNodeConfigSchema,
  ai_agent_ref: aiNodeConfigSchema,
  gov_approval: govApprovalConfigSchema,
  gov_quarantine: govQuarantineConfigSchema,
  gov_terminal: govTerminalConfigSchema,
};

const rawConditionRuleSchema = z.object({
  field: z.string().min(1, "Campo da condição é obrigatório."),
  operator: z.string().min(1, "Operador da condição é obrigatório."),
  value: z.string(),
});

const rawSwitchCaseSchema = z.object({
  match: z.string().min(1, "Valor de correspondência (match) do caso é obrigatório."),
  label: z.string(),
});

export function parseStrictLogicConditionsJson(
  raw: unknown,
): { ok: true; rules: ConditionRule[] } | { ok: false; message: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return {
      ok: false,
      message: "Campo logic_conditions_json deve ser uma string JSON não vazia.",
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: "Campo logic_conditions_json contém JSON inválido." };
  }
  const arrResult = z.array(rawConditionRuleSchema).min(1).safeParse(parsed);
  if (!arrResult.success) {
    return {
      ok: false,
      message:
        "Campo logic_conditions_json deve conter ao menos uma regra { field, operator, value }.",
    };
  }
  for (const rule of arrResult.data) {
    if (!normalizeConditionOperator(rule.operator)) {
      return {
        ok: false,
        message: `Operador inválido em logic_conditions_json: "${rule.operator}".`,
      };
    }
  }
  return { ok: true, rules: arrResult.data };
}

export function parseStrictSwitchCasesJson(
  raw: unknown,
): { ok: true; cases: ParsedSwitchCase[] } | { ok: false; message: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, message: "Campo switch_cases_json deve ser uma string JSON não vazia." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: "Campo switch_cases_json contém JSON inválido." };
  }
  const arrResult = z.array(rawSwitchCaseSchema).min(1).safeParse(parsed);
  if (!arrResult.success) {
    return {
      ok: false,
      message: "Campo switch_cases_json deve conter ao menos um caso { match, label }.",
    };
  }
  const seen = new Set<string>();
  for (const c of arrResult.data) {
    if (seen.has(c.match)) {
      return {
        ok: false,
        message: `Caso duplicado em switch_cases_json: "${c.match}".`,
      };
    }
    seen.add(c.match);
  }
  return { ok: true, cases: arrResult.data };
}

export function parseStrictMappingsJson(
  raw: unknown,
): { ok: true; mappings: ParsedDataMapping[] } | { ok: false; message: string } {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: true, mappings: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: "Campo mappings_json contém JSON inválido." };
  }
  if (Array.isArray(parsed)) {
    const arrResult = z
      .array(z.object({ target: z.string().min(1), expression: z.string() }))
      .safeParse(parsed);
    if (!arrResult.success) {
      return {
        ok: false,
        message: "Campo mappings_json em formato lista deve conter objetos { target, expression }.",
      };
    }
    return { ok: true, mappings: arrResult.data };
  }
  if (typeof parsed === "object" && parsed !== null) {
    const recResult = z.record(z.string().min(1), z.string()).safeParse(parsed);
    if (!recResult.success) {
      return {
        ok: false,
        message:
          "Campo mappings_json em formato objeto deve mapear chave string para expressão string.",
      };
    }
    return {
      ok: true,
      mappings: Object.entries(recResult.data).map(([target, expression]) => ({
        target,
        expression,
      })),
    };
  }
  return { ok: false, message: "Campo mappings_json deve ser um objeto ou lista JSON válida." };
}

export interface NodeConfigValidationResult {
  ok: boolean;
  errors: string[];
}

function isSupportedFormatConversion(source: string, target: string): boolean {
  if (source === "csv" && target === "json") return true;
  if (source === "json" && target === "csv") return true;
  if ((source === "xml" || source === "xml_nfe") && target === "json") return true;
  return false;
}

function isValidHttpUrlOrTemplate(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.includes("{{")) {
    return /^https?:\/\//i.test(trimmed) || trimmed.startsWith("{{");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Valida a configuração de um nó (`node.config`) contra o schema Zod do subtipo executável na v1,
 * realizando o parse estrito dos campos `*_json`.
 */
export function validateNodeConfig(node: GraphNode): NodeConfigValidationResult {
  const subtype = node.subtype;
  const errors: string[] = [];

  if (!subtype || !Object.prototype.hasOwnProperty.call(NODE_CONFIG_SCHEMAS, subtype)) {
    const baseCheck = commonNodeConfigSchema.safeParse(node.config);
    if (!baseCheck.success) {
      for (const issue of baseCheck.error.issues) {
        errors.push(`${issue.path.join(".") || "config"}: ${issue.message}`);
      }
    }
    return { ok: errors.length === 0, errors };
  }

  const schema = NODE_CONFIG_SCHEMAS[subtype as ExecutableSubtypeV1];
  const parsed = schema.safeParse(node.config);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`${issue.path.join(".") || "config"}: ${issue.message}`);
    }
    return { ok: false, errors };
  }

  // Validações semânticas e parse de campos `*_json`
  switch (subtype as ExecutableSubtypeV1) {
    case "trigger_schedule": {
      const cron = String(node.config["cron_expression"] ?? "").trim();
      if (!CRON_5_FIELD_RE.test(cron)) {
        errors.push("cron_expression deve possuir 5 campos cron separados por espaço.");
      }
      break;
    }
    case "logic_if_else":
    case "logic_and_or":
    case "logic_filter": {
      const condRes = parseStrictLogicConditionsJson(node.config["logic_conditions_json"]);
      if (!condRes.ok) errors.push(condRes.message);
      break;
    }
    case "logic_switch": {
      const casesRes = parseStrictSwitchCasesJson(node.config["switch_cases_json"]);
      if (!casesRes.ok) errors.push(casesRes.message);
      break;
    }
    case "data_map": {
      if (node.config["mappings_json"] !== undefined) {
        const mapRes = parseStrictMappingsJson(node.config["mappings_json"]);
        if (!mapRes.ok) errors.push(mapRes.message);
      }
      break;
    }
    case "data_filter": {
      if (typeof node.config["logic_conditions_json"] === "string") {
        const condRes = parseStrictLogicConditionsJson(node.config["logic_conditions_json"]);
        if (!condRes.ok) errors.push(condRes.message);
      }
      break;
    }
    case "data_format_convert": {
      const src = String(node.config["source_format"] ?? "");
      const dst = String(node.config["target_format"] ?? "");
      if (!isSupportedFormatConversion(src, dst)) {
        errors.push(
          `Conversão "${src} → ${dst}" não suportada na v1 (suportados: csv ↔ json e xml/xml_nfe → json).`,
        );
      }
      break;
    }
    case "data_json": {
      if (typeof node.config["template_json"] === "string" && node.config["template_json"].trim()) {
        try {
          JSON.parse(node.config["template_json"]);
        } catch {
          errors.push("Campo template_json contém JSON inválido.");
        }
      }
      break;
    }
    case "data_variable": {
      const varName = String(node.config["variable_name"] ?? "").trim();
      if (!IDENTIFIER_RE.test(varName)) {
        errors.push(
          `variable_name "${varName}" inválido (use identificador alfanumérico/underscore iniciado por letra ou _).`,
        );
      }
      break;
    }
    case "action_http": {
      const url = String(node.config["http_url"] ?? "");
      if (!isValidHttpUrlOrTemplate(url)) {
        errors.push("http_url deve iniciar com http:// ou https:// (ou expressão {{...}}).");
      }
      if (typeof node.config["headers_json"] === "string" && node.config["headers_json"].trim()) {
        try {
          const parsedHeaders: unknown = JSON.parse(node.config["headers_json"]);
          const check = z.record(z.string(), z.string()).safeParse(parsedHeaders);
          if (!check.success) {
            errors.push("headers_json deve ser um objeto JSON chave-valor string.");
          }
        } catch {
          errors.push("headers_json contém JSON inválido.");
        }
      }
      if (typeof node.config["body_json"] === "string" && node.config["body_json"].trim()) {
        try {
          JSON.parse(node.config["body_json"]);
        } catch {
          errors.push("body_json contém JSON inválido.");
        }
      }
      break;
    }
    case "action_connector": {
      if (typeof node.config["params_json"] === "string" && node.config["params_json"].trim()) {
        try {
          const parsedParams: unknown = JSON.parse(node.config["params_json"]);
          if (
            typeof parsedParams !== "object" ||
            parsedParams === null ||
            Array.isArray(parsedParams)
          ) {
            errors.push("params_json deve ser um objeto JSON.");
          }
        } catch {
          errors.push("params_json contém JSON inválido.");
        }
      }
      break;
    }
    case "ai_classify":
    case "ai_extract":
    case "ai_analyze":
    case "ai_summarize":
    case "ai_generate":
    case "ai_agent_ref": {
      if (
        typeof node.config["output_schema_json"] === "string" &&
        node.config["output_schema_json"].trim()
      ) {
        try {
          JSON.parse(node.config["output_schema_json"]);
        } catch {
          errors.push("output_schema_json contém JSON inválido.");
        }
      }
      break;
    }
    default:
      break;
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Converte o schema Zod de um subtipo em JSON Schema (Draft 2020-12) para exportação em
 * `docs/contract-fixtures/node-catalog.json`.
 */
export function buildNodeConfigJsonSchema(subtype: string): Record<string, unknown> {
  const schema = Object.prototype.hasOwnProperty.call(NODE_CONFIG_SCHEMAS, subtype)
    ? NODE_CONFIG_SCHEMAS[subtype as ExecutableSubtypeV1]
    : commonNodeConfigSchema;

  const raw = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "input",
  }) as Record<string, unknown>;

  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === "$schema") continue;
    cleaned[k] = v;
  }
  return cleaned;
}
