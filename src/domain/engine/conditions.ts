/**
 * Avaliador determinístico de condições `{ field, operator, value }` e combinadores `AND` / `OR`.
 *
 * - Comparação numérica 100% exata em BigInt (zero float).
 * - Suporta operadores canônicos e aliases do inspetor visual (`src/domain/nodeInspector.ts`).
 * - Lado direito (`value`) aceita expressões `{{ caminho }}`.
 *
 * @migrate-to-backend O backend FastAPI (BE-07 / BE-09) deve replicar exatamente esta
 * semântica e passar em todos os casos de `docs/contract-fixtures/conditions.json`.
 */

import type { JsonValue } from "@/types/verticeApi";
import { evaluateExpression, type ExpressionContext, type ExpressionWarning } from "./expressions";

export const CANONICAL_CONDITION_OPERATORS = [
  "equals",
  "not_equals",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
  "not_contains",
  "in",
  "is_empty",
  "is_not_empty",
] as const;

export type CanonicalConditionOperator = (typeof CANONICAL_CONDITION_OPERATORS)[number];

/** Mapa completo de operadores aceitos (canônicos + aliases do inspetor visual em português/símbolos). */
export const CONDITION_OPERATOR_ALIASES: Readonly<Record<string, CanonicalConditionOperator>> = {
  equals: "equals",
  "==": "equals",
  not_equals: "not_equals",
  "!=": "not_equals",
  gt: "gt",
  ">": "gt",
  gte: "gte",
  ">=": "gte",
  lt: "lt",
  "<": "lt",
  lte: "lte",
  "<=": "lte",
  contains: "contains",
  contém: "contains",
  not_contains: "not_contains",
  "não contém": "not_contains",
  in: "in",
  is_empty: "is_empty",
  vazio: "is_empty",
  is_not_empty: "is_not_empty",
  "não vazio": "is_not_empty",
};

export type ConditionCombinator = "AND" | "OR";

export interface ConditionRule {
  field: string;
  operator: string;
  value: string;
}

export interface ConditionEvaluationDetail {
  field: string;
  operator: CanonicalConditionOperator;
  left: JsonValue;
  right: JsonValue;
  passed: boolean;
}

export type ConditionGroupResult =
  | {
      ok: true;
      passed: boolean;
      passed_count: number;
      total_count: number;
      details: ConditionEvaluationDetail[];
      warnings: ExpressionWarning[];
    }
  | {
      ok: false;
      error_code: "CONDITION_INVALID_OPERATOR" | "EXPRESSION_INVALID";
      message: string;
    };

export function normalizeConditionOperator(raw: string): CanonicalConditionOperator | null {
  const key = raw.trim();
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(CONDITION_OPERATOR_ALIASES, key)) {
    return CONDITION_OPERATOR_ALIASES[key] ?? null;
  }
  const lower = key.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CONDITION_OPERATOR_ALIASES, lower)) {
    return CONDITION_OPERATOR_ALIASES[lower] ?? null;
  }
  return null;
}

interface ExactDecimal {
  negative: boolean;
  unscaled: bigint;
  scale: number;
}

const EXACT_DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d+))?$/;
const SCIENTIFIC_NUMBER_RE = /^([+-])?(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/;

function normalizeNumberString(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (EXACT_DECIMAL_RE.test(trimmed)) return trimmed;

  const sci = SCIENTIFIC_NUMBER_RE.exec(trimmed);
  if (!sci) return null;
  const sign = sci[1] === "-" ? "-" : "";
  const intPart = sci[2]!;
  const fracPart = sci[3] ?? "";
  const exp = Number.parseInt(sci[4]!, 10);
  if (!Number.isSafeInteger(exp) || Math.abs(exp) > 100) return null;

  const digits = `${intPart}${fracPart}`;
  const decimalPos = intPart.length + exp;
  if (decimalPos <= 0) {
    return `${sign}0.${"0".repeat(-decimalPos)}${digits}`;
  }
  if (decimalPos >= digits.length) {
    return `${sign}${digits}${"0".repeat(decimalPos - digits.length)}`;
  }
  return `${sign}${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
}

/**
 * Converte número JSON finito ou string decimal canônica (`"48230.75"`, `"-10"`, `"0.0050"`)
 * para representação decimal exata em BigInt (zero aritmética em ponto flutuante).
 */
export function parseExactDecimal(value: JsonValue): ExactDecimal | null {
  let raw: string | null = null;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    raw = normalizeNumberString(String(value));
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!EXACT_DECIMAL_RE.test(trimmed)) return null;
    raw = trimmed;
  } else {
    return null;
  }

  if (!raw) return null;
  const match = EXACT_DECIMAL_RE.exec(raw);
  if (!match) return null;

  const sign = match[1] === "-";
  const intPart = match[2]!;
  const fracPart = match[3] ?? "";
  const unscaled = BigInt(`${intPart}${fracPart}`);
  const negative = sign && unscaled !== 0n;
  return {
    negative,
    unscaled,
    scale: fracPart.length,
  };
}

/**
 * Compara dois decimais exatos retornando `-1`, `0` ou `1`.
 */
export function compareExactDecimals(a: ExactDecimal, b: ExactDecimal): -1 | 0 | 1 {
  const maxScale = Math.max(a.scale, b.scale);
  const aScaled = a.unscaled * 10n ** BigInt(maxScale - a.scale);
  const bScaled = b.unscaled * 10n ** BigInt(maxScale - b.scale);
  const aSigned = a.negative ? -aScaled : aScaled;
  const bSigned = b.negative ? -bScaled : bScaled;
  if (aSigned < bSigned) return -1;
  if (aSigned > bSigned) return 1;
  return 0;
}

function parseBooleanLiteral(value: JsonValue): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return null;
}

function isNullEquivalent(value: JsonValue): boolean {
  if (value === null) return true;
  if (typeof value === "string" && value.trim().toLowerCase() === "null") return true;
  return false;
}

/**
 * Verifica se um valor é considerado vazio pelo operador `is_empty` / `vazio`.
 * - `null`, `""` (ou string só com espaços), `[]` e `{}` são vazios.
 * - `0` e `false` NÃO são vazios.
 */
export function isValueEmpty(value: JsonValue): boolean {
  if (value === null) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.keys(value).length === 0;
  return false;
}

/**
 * Igualdade determinística entre valores resolvidos:
 * 1. `null` (aceita literal `"null"` no lado direito);
 * 2. Booleano (aceita literal `"true"` / `"false"` no lado direito);
 * 3. Decimal exato em BigInt quando ambos os lados representam números válidos;
 * 4. Texto case-sensitive por code-point (UTF-16) ou serialização JSON canônica para compostos.
 */
export function conditionValuesEqual(left: JsonValue, right: JsonValue): boolean {
  if (left === null) {
    return isNullEquivalent(right);
  }
  if (right === null) {
    return false;
  }

  if (typeof left === "boolean") {
    const rightBool = parseBooleanLiteral(right);
    return rightBool !== null && left === rightBool;
  }
  if (typeof right === "boolean") {
    const leftBool = parseBooleanLiteral(left);
    return leftBool !== null && leftBool === right;
  }

  const leftDec = parseExactDecimal(left);
  const rightDec = parseExactDecimal(right);
  if (leftDec !== null && rightDec !== null) {
    return compareExactDecimals(leftDec, rightDec) === 0;
  }

  if (typeof left === "string" && typeof right === "string") {
    return left === right;
  }

  if (typeof left === "object" && typeof right === "object") {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  return false;
}

function evaluateContains(left: JsonValue, right: JsonValue): boolean {
  if (left === null) return false;
  if (Array.isArray(left)) {
    return left.some((item) => conditionValuesEqual(item, right));
  }
  if (typeof left === "string") {
    if (right === null) return false;
    const needle = typeof right === "string" ? right : String(right);
    return left.toLowerCase().includes(needle.toLowerCase());
  }
  return false;
}

function evaluateIn(left: JsonValue, right: JsonValue): boolean {
  if (Array.isArray(right)) {
    return right.some((item) => conditionValuesEqual(left, item));
  }
  if (typeof right === "string") {
    const trimmed = right.trim();
    if (!trimmed) return false;
    const items = trimmed
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    return items.some((item) => conditionValuesEqual(left, item));
  }
  return false;
}

function resolveConditionOperand(
  raw: string,
  context: ExpressionContext,
): { ok: true; value: JsonValue; warnings: ExpressionWarning[] } | { ok: false; message: string } {
  if (!raw.includes("{{") && !raw.includes("}}")) {
    return { ok: true, value: raw, warnings: [] };
  }
  const evaluated = evaluateExpression(raw, context);
  if (!evaluated.ok) {
    return { ok: false, message: evaluated.message };
  }
  return { ok: true, value: evaluated.value, warnings: evaluated.warnings };
}

/**
 * Avalia um grupo de regras `{ field, operator, value }` combinado por `AND` ou `OR`.
 */
export function evaluateConditions(
  rules: readonly ConditionRule[],
  combinator: ConditionCombinator,
  context: ExpressionContext,
): ConditionGroupResult {
  const details: ConditionEvaluationDetail[] = [];
  const warnings: ExpressionWarning[] = [];
  let passedCount = 0;

  for (const rule of rules) {
    const operator = normalizeConditionOperator(rule.operator);
    if (!operator) {
      return {
        ok: false,
        error_code: "CONDITION_INVALID_OPERATOR",
        message: `Operador de condição não suportado: "${rule.operator}".`,
      };
    }

    const leftResolved = resolveConditionOperand(rule.field, context);
    if (!leftResolved.ok) {
      return {
        ok: false,
        error_code: "EXPRESSION_INVALID",
        message: leftResolved.message,
      };
    }
    warnings.push(...leftResolved.warnings);

    let rightValue: JsonValue = null;
    if (operator !== "is_empty" && operator !== "is_not_empty") {
      const rightResolved = resolveConditionOperand(rule.value, context);
      if (!rightResolved.ok) {
        return {
          ok: false,
          error_code: "EXPRESSION_INVALID",
          message: rightResolved.message,
        };
      }
      warnings.push(...rightResolved.warnings);
      rightValue = rightResolved.value;
    }

    const leftValue = leftResolved.value;
    let passed = false;

    switch (operator) {
      case "equals":
        passed = conditionValuesEqual(leftValue, rightValue);
        break;
      case "not_equals":
        passed = !conditionValuesEqual(leftValue, rightValue);
        break;
      case "gt":
      case "gte":
      case "lt":
      case "lte": {
        const lDec = parseExactDecimal(leftValue);
        const rDec = parseExactDecimal(rightValue);
        if (lDec !== null && rDec !== null) {
          const cmp = compareExactDecimals(lDec, rDec);
          passed =
            operator === "gt"
              ? cmp > 0
              : operator === "gte"
                ? cmp >= 0
                : operator === "lt"
                  ? cmp < 0
                  : cmp <= 0;
        } else {
          passed = false;
        }
        break;
      }
      case "contains":
        passed = evaluateContains(leftValue, rightValue);
        break;
      case "not_contains":
        passed = !evaluateContains(leftValue, rightValue);
        break;
      case "in":
        passed = evaluateIn(leftValue, rightValue);
        break;
      case "is_empty":
        passed = isValueEmpty(leftValue);
        break;
      case "is_not_empty":
        passed = !isValueEmpty(leftValue);
        break;
    }

    if (passed) passedCount += 1;
    details.push({
      field: rule.field,
      operator,
      left: leftValue,
      right: rightValue,
      passed,
    });
  }

  const passed =
    rules.length === 0
      ? false
      : combinator === "AND"
        ? passedCount === rules.length
        : passedCount > 0;

  return {
    ok: true,
    passed,
    passed_count: passedCount,
    total_count: rules.length,
    details,
    warnings,
  };
}
