/**
 * Parser e avaliador determinístico de referências `{{ caminho }}` do motor de automações.
 *
 * @migrate-to-backend O backend FastAPI (BE-07 / BE-09) deve implementar exatamente esta
 * gramática EBNF e estas regras de resolução/mascaramento, validando paridade contra
 * `docs/contract-fixtures/expressions.json`.
 */

import type { IsoDateTime, JsonValue, RunMode } from "@/types/verticeApi";

export const SECRET_MASK = "••••" as const;

export const RESERVED_EXPRESSION_ROOTS = ["trigger", "vars", "run"] as const;
export type ReservedExpressionRoot = (typeof RESERVED_EXPRESSION_ROOTS)[number];

/**
 * Propriedades proibidas em qualquer segmento de caminho para impedir prototype pollution
 * ou escape de sandbox (JavaScript/Python).
 */
export const FORBIDDEN_PATH_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "prototype",
  "constructor",
  "toString",
  "valueOf",
  "hasOwnProperty",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
  "__class__",
  "__dict__",
  "__globals__",
  "__builtins__",
  "__subclasses__",
]);

export type PathSegment = { kind: "property"; key: string } | { kind: "index"; index: number };

export interface ParsedExpressionPath {
  raw: string;
  root: string;
  segments: PathSegment[];
}

export type TemplateToken =
  { kind: "text"; value: string } | { kind: "interpolation"; path: ParsedExpressionPath };

export type ParseTemplateResult =
  | { ok: true; tokens: TemplateToken[]; isSingleReference: boolean }
  | { ok: false; error_code: "EXPRESSION_INVALID"; message: string };

export interface RunContextMeta {
  id: string;
  mode: RunMode;
  started_at: IsoDateTime;
}

export interface ExpressionContext {
  trigger?: Record<string, JsonValue>;
  nodes?: Record<string, Record<string, JsonValue>>;
  vars?: Record<string, JsonValue>;
  /** Chaves de `vars` marcadas como secretas (`is_secret === true`). */
  secretVarKeys?: readonly string[];
  run?: RunContextMeta;
}

export interface ExpressionWarning {
  code: "MISSING_REFERENCE" | "SECRET_MASKED";
  path: string;
  message: string;
}

export interface EvaluateExpressionOptions {
  /** Se true, uma referência ausente em `failureMode === "halt_run"` produz erro em vez de null. */
  required?: boolean;
  /** Política de falha do nó atual (usada junto com `required`). */
  failureMode?: "halt_run" | "quarantine" | "retry_once" | "escalate";
  /**
   * Somente campos de credencial de nós de ação podem receber `allowSecrets: true`.
   * Em todos os demais campos, variáveis secretas são mascaradas como `"••••"`.
   */
  allowSecrets?: boolean;
}

export type ExpressionEvalResult =
  | {
      ok: true;
      value: JsonValue;
      warnings: ExpressionWarning[];
    }
  | {
      ok: false;
      error_code: "EXPRESSION_INVALID" | "EXPRESSION_MISSING_REQUIRED";
      message: string;
      warnings: ExpressionWarning[];
    };

const IDENTIFIER_START_RE = /^[A-Za-z_]$/;
const IDENTIFIER_CHAR_RE = /^[A-Za-z0-9_-]$/;
const DIGIT_RE = /^[0-9]$/;

function isPlainRecord(value: unknown): value is Record<string, JsonValue> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Faz o parse estrito de um caminho `root(.key | [index])*` conforme a gramática EBNF do motor.
 * Não permite funções, operadores aritméticos, espaços no meio do caminho ou chaves de protótipo.
 */
export function parseExpressionPath(
  rawExpression: string,
): { ok: true; path: ParsedExpressionPath } | { ok: false; message: string } {
  const trimmed = rawExpression.trim();
  if (!trimmed) {
    return { ok: false, message: "Expressão vazia dentro de '{{ }}'." };
  }

  let cursor = 0;
  const len = trimmed.length;

  const readIdentifier = (): string | null => {
    if (cursor >= len || !IDENTIFIER_START_RE.test(trimmed[cursor]!)) {
      return null;
    }
    const start = cursor;
    cursor += 1;
    while (cursor < len && IDENTIFIER_CHAR_RE.test(trimmed[cursor]!)) {
      cursor += 1;
    }
    return trimmed.slice(start, cursor);
  };

  const root = readIdentifier();
  if (!root) {
    return {
      ok: false,
      message: `Identificador raiz inválido em "${trimmed}".`,
    };
  }
  if (FORBIDDEN_PATH_KEYS.has(root)) {
    return {
      ok: false,
      message: `Acesso à chave protegida "${root}" não é permitido.`,
    };
  }

  const segments: PathSegment[] = [];

  while (cursor < len) {
    const ch = trimmed[cursor]!;
    if (ch === ".") {
      cursor += 1;
      const key = readIdentifier();
      if (!key) {
        return {
          ok: false,
          message: `Propriedade inválida após '.' em "${trimmed}".`,
        };
      }
      if (FORBIDDEN_PATH_KEYS.has(key)) {
        return {
          ok: false,
          message: `Acesso à chave protegida "${key}" não é permitido.`,
        };
      }
      segments.push({ kind: "property", key });
      continue;
    }

    if (ch === "[") {
      cursor += 1;
      const digitStart = cursor;
      while (cursor < len && DIGIT_RE.test(trimmed[cursor]!)) {
        cursor += 1;
      }
      const digits = trimmed.slice(digitStart, cursor);
      if (!digits || cursor >= len || trimmed[cursor] !== "]") {
        return {
          ok: false,
          message: `Índice de lista inválido em "${trimmed}" (use inteiros não negativos, ex.: [0]).`,
        };
      }
      cursor += 1; // consome ']'
      const parsedIndex = Number.parseInt(digits, 10);
      if (!Number.isSafeInteger(parsedIndex) || parsedIndex < 0) {
        return {
          ok: false,
          message: `Índice de lista fora do intervalo seguro em "${trimmed}".`,
        };
      }
      segments.push({ kind: "index", index: parsedIndex });
      continue;
    }

    return {
      ok: false,
      message: `Caractere inesperado "${ch}" em "${trimmed}". Funções, operadores e espaços internos no caminho não são permitidos.`,
    };
  }

  return {
    ok: true,
    path: {
      raw: trimmed,
      root,
      segments,
    },
  };
}

/**
 * Tokeniza um template que pode conter texto literal e uma ou mais referências `{{ caminho }}`.
 */
export function parseExpressionTemplate(template: string): ParseTemplateResult {
  const tokens: TemplateToken[] = [];
  let cursor = 0;
  const len = template.length;

  while (cursor < len) {
    const openIdx = template.indexOf("{{", cursor);
    const strayCloseIdx = template.indexOf("}}", cursor);

    if (strayCloseIdx !== -1 && (openIdx === -1 || strayCloseIdx < openIdx)) {
      return {
        ok: false,
        error_code: "EXPRESSION_INVALID",
        message: 'Delimitador de fechamento "}}" encontrado sem abertura "{{" correspondente.',
      };
    }

    if (openIdx === -1) {
      if (cursor < len) {
        tokens.push({ kind: "text", value: template.slice(cursor) });
      }
      break;
    }

    if (openIdx > cursor) {
      tokens.push({ kind: "text", value: template.slice(cursor, openIdx) });
    }

    const closeIdx = template.indexOf("}}", openIdx + 2);
    if (closeIdx === -1) {
      return {
        ok: false,
        error_code: "EXPRESSION_INVALID",
        message: 'Expressão "{{" não fechada com "}}".',
      };
    }

    const inner = template.slice(openIdx + 2, closeIdx);
    if (inner.includes("{{")) {
      return {
        ok: false,
        error_code: "EXPRESSION_INVALID",
        message: 'Delimitador "{{" aninhado não é permitido dentro de uma referência.',
      };
    }

    const parsedPath = parseExpressionPath(inner);
    if (!parsedPath.ok) {
      return {
        ok: false,
        error_code: "EXPRESSION_INVALID",
        message: parsedPath.message,
      };
    }

    tokens.push({ kind: "interpolation", path: parsedPath.path });
    cursor = closeIdx + 2;
  }

  const isSingleReference = tokens.length === 1 && tokens[0]?.kind === "interpolation";
  return { ok: true, tokens, isSingleReference };
}

/**
 * Extrai todos os caminhos `{{ caminho }}` presentes em um template, validando a sintaxe.
 */
export function extractExpressionPaths(
  template: string,
): { ok: true; paths: ParsedExpressionPath[] } | { ok: false; message: string } {
  const parsed = parseExpressionTemplate(template);
  if (!parsed.ok) {
    return { ok: false, message: parsed.message };
  }
  const paths: ParsedExpressionPath[] = [];
  for (const token of parsed.tokens) {
    if (token.kind === "interpolation") {
      paths.push(token.path);
    }
  }
  return { ok: true, paths };
}

interface ResolvedPathOutcome {
  found: boolean;
  value: JsonValue;
  maskedSecret: boolean;
}

function resolvePathInContext(
  parsedPath: ParsedExpressionPath,
  context: ExpressionContext,
  allowSecrets: boolean,
): ResolvedPathOutcome {
  const secretSet = new Set(context.secretVarKeys ?? []);

  let current: JsonValue | undefined;
  let startedFromVars = false;

  if (parsedPath.root === "trigger") {
    current = context.trigger ?? undefined;
  } else if (parsedPath.root === "vars") {
    current = context.vars ?? undefined;
    startedFromVars = true;
  } else if (parsedPath.root === "run") {
    if (context.run) {
      current = {
        id: context.run.id,
        mode: context.run.mode,
        started_at: context.run.started_at,
      };
    }
  } else if (
    context.nodes &&
    Object.prototype.hasOwnProperty.call(context.nodes, parsedPath.root)
  ) {
    current = context.nodes[parsedPath.root];
  }

  if (current === undefined) {
    return { found: false, value: null, maskedSecret: false };
  }

  // Referência direta ao objeto `vars` inteiro nunca pode expor segredos
  if (startedFromVars && parsedPath.segments.length === 0) {
    if (!allowSecrets && isPlainRecord(current) && secretSet.size > 0) {
      const sanitized: Record<string, JsonValue> = {};
      let masked = false;
      for (const [k, v] of Object.entries(current)) {
        if (secretSet.has(k)) {
          sanitized[k] = SECRET_MASK;
          masked = true;
        } else {
          sanitized[k] = v;
        }
      }
      return { found: true, value: sanitized, maskedSecret: masked };
    }
    return { found: true, value: current, maskedSecret: false };
  }

  for (let idx = 0; idx < parsedPath.segments.length; idx += 1) {
    const seg = parsedPath.segments[idx]!;
    if (seg.kind === "property") {
      if (!isPlainRecord(current) || !Object.prototype.hasOwnProperty.call(current, seg.key)) {
        return { found: false, value: null, maskedSecret: false };
      }
      if (startedFromVars && idx === 0 && secretSet.has(seg.key) && !allowSecrets) {
        return { found: true, value: SECRET_MASK, maskedSecret: true };
      }
      current = current[seg.key];
    } else {
      if (!Array.isArray(current) || seg.index < 0 || seg.index >= current.length) {
        return { found: false, value: null, maskedSecret: false };
      }
      current = current[seg.index];
    }
  }

  return { found: true, value: current ?? null, maskedSecret: false };
}

function stringifyForInterpolation(value: JsonValue): string {
  if (value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

/**
 * Avalia um template com referências `{{ caminho }}` contra o contexto de execução.
 *
 * - Template com única referência (sem texto ao redor): preserva o tipo JSON original.
 * - Template misto (texto + referências ou múltiplas referências): interpola em string (`null` → `""`).
 * - Referência ausente: resolve como `null` + aviso `MISSING_REFERENCE` (ou erro se `required && failureMode === "halt_run"`).
 * - Variáveis secretas fora de campos de credencial (`allowSecrets !== true`): mascaradas como `"••••"`.
 */
export function evaluateExpression(
  template: string,
  context: ExpressionContext,
  options: EvaluateExpressionOptions = {},
): ExpressionEvalResult {
  const parsed = parseExpressionTemplate(template);
  if (!parsed.ok) {
    return {
      ok: false,
      error_code: "EXPRESSION_INVALID",
      message: parsed.message,
      warnings: [],
    };
  }

  const allowSecrets = options.allowSecrets === true;
  const required = options.required === true;
  const haltOnMissing = required && options.failureMode === "halt_run";
  const warnings: ExpressionWarning[] = [];

  if (parsed.tokens.length === 0) {
    return { ok: true, value: "", warnings };
  }

  if (parsed.isSingleReference) {
    const token = parsed.tokens[0]!;
    if (token.kind !== "interpolation") {
      return { ok: true, value: token.value, warnings };
    }
    const resolved = resolvePathInContext(token.path, context, allowSecrets);
    if (!resolved.found) {
      const warning: ExpressionWarning = {
        code: "MISSING_REFERENCE",
        path: token.path.raw,
        message: `Referência "${token.path.raw}" não encontrada no contexto da execução.`,
      };
      warnings.push(warning);
      if (haltOnMissing) {
        return {
          ok: false,
          error_code: "EXPRESSION_MISSING_REQUIRED",
          message: `Campo obrigatório não resolvido: "${token.path.raw}".`,
          warnings,
        };
      }
      return { ok: true, value: null, warnings };
    }
    if (resolved.maskedSecret) {
      warnings.push({
        code: "SECRET_MASKED",
        path: token.path.raw,
        message: `Variável secreta "${token.path.raw}" mascarada fora de campo de credencial.`,
      });
    }
    return { ok: true, value: resolved.value, warnings };
  }

  const parts: string[] = [];
  for (const token of parsed.tokens) {
    if (token.kind === "text") {
      parts.push(token.value);
      continue;
    }
    const resolved = resolvePathInContext(token.path, context, allowSecrets);
    if (!resolved.found) {
      warnings.push({
        code: "MISSING_REFERENCE",
        path: token.path.raw,
        message: `Referência "${token.path.raw}" não encontrada no contexto da execução.`,
      });
      if (haltOnMissing) {
        return {
          ok: false,
          error_code: "EXPRESSION_MISSING_REQUIRED",
          message: `Campo obrigatório não resolvido: "${token.path.raw}".`,
          warnings,
        };
      }
      parts.push("");
      continue;
    }
    if (resolved.maskedSecret) {
      warnings.push({
        code: "SECRET_MASKED",
        path: token.path.raw,
        message: `Variável secreta "${token.path.raw}" mascarada fora de campo de credencial.`,
      });
    }
    parts.push(stringifyForInterpolation(resolved.value));
  }

  return { ok: true, value: parts.join(""), warnings };
}

/**
 * Mascara recursivamente valores secretos antes de persistir em saídas, eventos ou logs.
 */
export function redactSecretsInJson(value: JsonValue, secretValues: readonly string[]): JsonValue {
  const nonEmptySecrets = secretValues.filter((s) => s.length > 0);
  if (nonEmptySecrets.length === 0) return value;

  if (typeof value === "string") {
    let sanitized = value;
    for (const secret of nonEmptySecrets) {
      if (sanitized.includes(secret)) {
        sanitized = sanitized.split(secret).join(SECRET_MASK);
      }
    }
    return sanitized;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSecretsInJson(item, nonEmptySecrets));
  }
  if (isPlainRecord(value)) {
    const out: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactSecretsInJson(v, nonEmptySecrets);
    }
    return out;
  }
  return value;
}
