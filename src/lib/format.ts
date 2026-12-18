import type {
  DefaultDepartmentSlug,
  Department,
  DepartmentEntity,
  QuarantineRecord,
} from "@/types/verticeApi";

export const DEPARTMENT_LABELS: Record<DefaultDepartmentSlug, string> = {
  financeiro_fiscal: "Financeiro/Fiscal",
  compras: "Compras",
  operacoes: "Operações",
  comercial: "Comercial",
};

export const DEPARTMENT_ORDER: readonly DefaultDepartmentSlug[] = [
  "financeiro_fiscal",
  "compras",
  "operacoes",
  "comercial",
];

/** Resolve o nome legível de um departamento (dinâmico ou legado) sem fallback indefinido. */
export function resolveDepartmentLabel(
  slug: Department,
  departments?: ReadonlyArray<Pick<DepartmentEntity, "slug" | "name">>,
): string {
  const fromOrg = departments?.find((d) => d.slug === slug);
  if (fromOrg) return fromOrg.name;
  if (slug in DEPARTMENT_LABELS) {
    return DEPARTMENT_LABELS[slug as DefaultDepartmentSlug];
  }
  return slug
    .split(/[_-]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Converte entrada monetária pt-BR ou decimal em centavos inteiros exatos usando BigInt (zero float).
 * Aceita formatos como "10000", "10.000,00", "R$ 48.230,75", "10000.50".
 * Retorna `null` se o formato for inválido ou negativo.
 */
export function parseBrlInputToCents(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/[\s\u00a0]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("-")) return null;

  let intDigits = "";
  let fracDigits = "";

  if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts.length !== 2) return null;
    const rawInt = (parts[0] ?? "").replace(/\./g, "");
    const rawFrac = parts[1] ?? "";
    if (!/^\d+$/.test(rawInt) || !/^\d{1,2}$/.test(rawFrac)) return null;
    intDigits = rawInt;
    fracDigits = rawFrac.padEnd(2, "0");
  } else if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    const lastPart = parts[parts.length - 1] ?? "";
    if (parts.length === 2 && /^\d+$/.test(parts[0] ?? "") && /^\d{1,2}$/.test(lastPart)) {
      intDigits = parts[0] ?? "0";
      fracDigits = lastPart.padEnd(2, "0");
    } else if (parts.every((p, idx) => (idx === 0 ? /^\d{1,3}$/.test(p) : /^\d{3}$/.test(p)))) {
      intDigits = parts.join("");
      fracDigits = "00";
    } else {
      return null;
    }
  } else {
    if (!/^\d+$/.test(cleaned)) return null;
    intDigits = cleaned;
    fracDigits = "00";
  }

  const cents = BigInt(intDigits) * 100n + BigInt(fracDigits);
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(cents);
}

/** Formata centavos inteiros para valor editável pt-BR sem prefixo R$ ("10.000,00") sem float. */
export function formatCentsForInput(cents: number | null): string {
  if (cents === null || !Number.isInteger(cents)) return "";
  const neg = cents < 0;
  const abs = BigInt(neg ? -cents : cents);
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${intFmt.format(whole)},${frac}`;
}

const intFmt = new Intl.NumberFormat("pt-BR");
const QTY_SCALE_DIGITS = 4;
const QTY_SCALE = 10_000n;
const CANONICAL_DECIMAL_RE = /^\d+(?:\.\d{1,4})?$/;
const FORMULA_PREFIX_RE = /^[\s\r\n\t]*[=+\-@]/;

/** Converte centavos inteiros para string decimal exata ("48230.75") sem aritmética de float. */
export function centsToDecimal(cents: number): string {
  if (!Number.isInteger(cents)) {
    throw new Error(`Valor em centavos deve ser inteiro, recebido: ${cents}`);
  }
  const neg = cents < 0;
  const abs = BigInt(neg ? -cents : cents);
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${whole.toString()}.${frac}`;
}

/** Converte string decimal ("48230.75") para centavos inteiros exatos sem aritmética de float. */
export function decimalToCents(v: string | null): number | null {
  if (v === null) return null;
  const trimmed = v.trim();
  if (!trimmed) return null;
  const neg = trimmed.startsWith("-");
  const clean = neg ? trimmed.slice(1) : trimmed;
  const [intPart = "0", fracPart = ""] = clean.split(".");
  const digitsInt = intPart.replace(/\D/g, "") || "0";
  const digitsFrac = (fracPart.replace(/\D/g, "") + "00").slice(0, 2);
  const cents = BigInt(digitsInt) * 100n + BigInt(digitsFrac);
  return Number(neg ? -cents : cents);
}

/** Formata BigInt de centavos em BRL ("R$ 48.230,75") sem nenhuma divisão em float. */
function formatBigIntCentsBRL(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-R$\u00a0" : "R$\u00a0"}${intFmt.format(whole)},${frac}`;
}

/** Formata string decimal sem aritmética de float. */
export function formatDecimalBRL(v: string | null): string {
  const cents = decimalToCents(v);
  if (cents === null) return "—";
  return formatBigIntCentsBRL(BigInt(cents));
}

/** Formata centavos inteiros em BRL sem aritmética de float. */
export function formatCentsBRL(c: number | null): string {
  if (c === null) return "—";
  if (!Number.isInteger(c)) {
    throw new Error(`Centavos devem ser inteiros, recebido: ${c}`);
  }
  return formatBigIntCentsBRL(BigInt(c));
}

/** Formata décimos inteiros em pt-BR ("14,2") sem divisão em float. */
export function formatTenths(tenths: number): string {
  if (!Number.isInteger(tenths)) {
    throw new Error(`Décimos devem ser inteiros, recebido: ${tenths}`);
  }
  const neg = tenths < 0;
  const abs = BigInt(neg ? -tenths : tenths);
  const whole = abs / 10n;
  const frac = abs % 10n;
  return `${neg ? "-" : ""}${intFmt.format(whole)},${frac.toString()}`;
}

/** Formata string decimal exata ("3.5", "120.25", "120") em pt-BR sem float. */
export function formatDecimalPtBr(decimal: string): string {
  const trimmed = decimal.trim();
  if (!trimmed) return "—";
  const neg = trimmed.startsWith("-");
  const clean = neg ? trimmed.slice(1) : trimmed;
  const [intPart = "0", fracPart] = clean.split(".");
  const whole = BigInt(intPart.replace(/\D/g, "") || "0");
  const formattedWhole = `${neg ? "-" : ""}${intFmt.format(whole)}`;
  if (!fracPart) return formattedWhole;
  return `${formattedWhole},${fracPart}`;
}

/** Normaliza entrada de quantidade do usuário (aceita vírgula ou ponto, até 4 casas decimais) para string decimal canônica. */
export function normalizeDecimalQuantityInput(raw: string): string | null {
  const normalized = raw.trim().replace(",", ".");
  if (!CANONICAL_DECIMAL_RE.test(normalized)) return null;
  const [intPart = "0", fracPart] = normalized.split(".");
  const canonicalInt = BigInt(intPart).toString();
  if (!fracPart) return canonicalInt;
  const strippedFrac = fracPart.replace(/0+$/, "");
  return strippedFrac ? `${canonicalInt}.${strippedFrac}` : canonicalInt;
}

/** Converte string decimal canônica ("120", "120.5") para BigInt escalado em 10^4 (zero float). */
export function parseCanonicalDecimalScaled(decimal: string): bigint | null {
  const trimmed = decimal.trim();
  if (!CANONICAL_DECIMAL_RE.test(trimmed)) return null;
  const [intPart = "0", fracPart = ""] = trimmed.split(".");
  const paddedFrac = (fracPart + "0000").slice(0, QTY_SCALE_DIGITS);
  return BigInt(intPart) * QTY_SCALE + BigInt(paddedFrac);
}

/** Converte BigInt escalado em 10^4 de volta para string decimal canônica (zero float). */
function formatScaledDecimalCanonical(scaled: bigint): string {
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const whole = abs / QTY_SCALE;
  const fracRaw = String(abs % QTY_SCALE)
    .padStart(QTY_SCALE_DIGITS, "0")
    .replace(/0+$/, "");
  const prefix = neg ? "-" : "";
  return fracRaw ? `${prefix}${whole.toString()}.${fracRaw}` : `${prefix}${whole.toString()}`;
}

/** Calcula o teto máximo permitido de quantidade pela alçada (+20%) como DecimalString exata (zero float). */
export function maxAllowanceQty(suggestedQtyDecimal: string): string {
  const suggestedScaled = parseCanonicalDecimalScaled(suggestedQtyDecimal);
  if (suggestedScaled === null || suggestedScaled <= 0n) return "0";
  const scaledMax = (suggestedScaled * 120n) / 100n;
  return formatScaledDecimalCanonical(scaledMax);
}

/** Verifica se uma string decimal exata ultrapassa o teto de alçada (+20%) sem float. */
export function exceedsAllowanceCeilingDecimal(
  approvedDecimal: string,
  suggestedQtyDecimal: string,
): boolean {
  const approvedScaled = parseCanonicalDecimalScaled(approvedDecimal);
  const suggestedScaled = parseCanonicalDecimalScaled(suggestedQtyDecimal);
  if (approvedScaled === null || suggestedScaled === null) return true;
  return approvedScaled * 100n > suggestedScaled * 120n;
}

/** Verifica se uma string decimal exata difere da quantidade sugerida original (sem float). */
export function isDifferentFromSuggested(
  approvedDecimal: string,
  suggestedQtyDecimal: string,
): boolean {
  const approvedScaled = parseCanonicalDecimalScaled(approvedDecimal);
  const suggestedScaled = parseCanonicalDecimalScaled(suggestedQtyDecimal);
  if (approvedScaled === null || suggestedScaled === null) return true;
  return approvedScaled !== suggestedScaled;
}

/** Calcula o subtotal em centavos inteiros exatos para `qtyDecimal * unitPriceCents` sem float. */
export function calculateItemLineCents(approvedDecimal: string, unitPriceCents: number): number {
  if (!Number.isInteger(unitPriceCents)) {
    throw new Error(`unitPriceCents deve ser inteiro, recebido: ${unitPriceCents}`);
  }
  const scaled = parseCanonicalDecimalScaled(approvedDecimal);
  if (scaled === null || scaled <= 0n) return 0;
  const totalCents = (scaled * BigInt(unitPriceCents) + QTY_SCALE / 2n) / QTY_SCALE;
  return Number(totalCents);
}

/** Calcula os totais sugerido e aprovado de um lote em centavos inteiros exatos (zero float). */
export function calculateBatchTotalsCents(
  items: ReadonlyArray<{ id: string; suggested_qty_decimal: string; unit_price_cents: number }>,
  selectedIds: ReadonlySet<string>,
  overrides?: Readonly<Record<string, string>>,
): { suggestedTotalCents: number; approvedTotalCents: number } {
  let suggested = 0n;
  let approved = 0n;

  for (const item of items) {
    suggested += BigInt(calculateItemLineCents(item.suggested_qty_decimal, item.unit_price_cents));

    if (selectedIds.has(item.id)) {
      const overrideRaw = overrides?.[item.id];
      const qtyDecimal =
        overrideRaw !== undefined
          ? normalizeDecimalQuantityInput(overrideRaw)
          : item.suggested_qty_decimal;
      if (qtyDecimal !== null) {
        approved += BigInt(calculateItemLineCents(qtyDecimal, item.unit_price_cents));
      }
    }
  }

  return {
    suggestedTotalCents: Number(suggested),
    approvedTotalCents: Number(approved),
  };
}

/**
 * Escapa célula CSV segundo RFC 4180 e neutraliza injeção de fórmulas (`=`, `+`, `-`, `@`).
 */
export function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  if (/[",;\r\n']/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Gera CSV UTF-8 seguro das linhas retidas na porta `quarantined`. */
export function buildQuarantineCsv(record: QuarantineRecord): string {
  const header = [
    "quarantine_id",
    "run_id",
    "workflow_code",
    "line_number",
    "source_ref",
    "sku",
    "field",
    "raw_value",
    "error_code",
    "reason",
    "expected_rule",
    "amount_decimal",
  ].join(",");

  const lines = record.rows.map((row) =>
    [
      escapeCsvCell(record.id),
      escapeCsvCell(record.run_id),
      escapeCsvCell(record.workflow_code),
      escapeCsvCell(row.line_number),
      escapeCsvCell(row.source_ref),
      escapeCsvCell(row.sku),
      escapeCsvCell(row.field),
      escapeCsvCell(row.raw_value),
      escapeCsvCell(row.error_code),
      escapeCsvCell(row.reason),
      escapeCsvCell(row.expected_rule),
      escapeCsvCell(centsToDecimal(row.amount_cents)),
    ].join(","),
  );

  return [header, ...lines].join("\r\n");
}

/**
 * Método do Maior Resto (Hamilton / Hare-Niemeyer) usando aritmética inteira exata.
 * Garante que a soma das porcentagens feche exatamente em 100% sempre que total > 0.
 */
export function largestRemainderPercentages(counts: readonly number[]): number[] {
  const total = counts.reduce((acc, n) => acc + Math.max(0, Math.trunc(n)), 0);
  if (total <= 0) return counts.map(() => 0);

  const floors = counts.map((c) => Math.floor((Math.max(0, Math.trunc(c)) * 100) / total));
  const remainders = counts.map((c, index) => ({
    index,
    count: Math.max(0, Math.trunc(c)),
    remainder: (Math.max(0, Math.trunc(c)) * 100) % total,
  }));

  let deficit = 100 - floors.reduce((acc, f) => acc + f, 0);
  remainders.sort((a, b) => b.remainder - a.remainder || b.count - a.count || a.index - b.index);

  const result = [...floors];
  for (let i = 0; i < remainders.length && deficit > 0; i++) {
    const target = remainders[i];
    if (target) {
      result[target.index] = (result[target.index] ?? 0) + 1;
      deficit--;
    }
  }
  return result;
}

const dt = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
export function formatDateTime(iso: string | null): string {
  return iso ? dt.format(new Date(iso)) : "—";
}

/** Calcula taxa de conclusão em décimos inteiros (ex.: 857 = 85,7%) usando aritmética BigInt sem float. */
export function computeCompletionRateTenths(succeeded: number, total: number): number | null {
  const safeTotal = Math.max(0, Math.trunc(total));
  if (safeTotal === 0) return null;
  const safeSucceeded = Math.max(0, Math.min(safeTotal, Math.trunc(succeeded)));
  return Number((BigInt(safeSucceeded) * 1000n + BigInt(safeTotal) / 2n) / BigInt(safeTotal));
}

/** Formata duração em milissegundos inteiros em pt-BR sem aritmética de float. */
export function formatDurationMs(
  durationMs: number | null | undefined,
  fallback = "Em curso",
): string {
  if (
    durationMs === null ||
    durationMs === undefined ||
    !Number.isFinite(durationMs) ||
    durationMs < 0
  ) {
    return fallback;
  }
  const ms = Math.trunc(durationMs);
  if (ms < 1000) {
    return `${intFmt.format(ms)} ms`;
  }
  if (ms < 60_000) {
    const tenthsOfSecond = Math.trunc((ms + 50) / 100);
    return `${formatTenths(tenthsOfSecond)} s`;
  }
  const totalSeconds = Math.trunc(ms / 1000);
  if (totalSeconds < 3600) {
    const minutes = Math.trunc(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes} min ${String(seconds).padStart(2, "0")} s`;
  }
  const hours = Math.trunc(totalSeconds / 3600);
  const minutes = Math.trunc((totalSeconds % 3600) / 60);
  return `${hours} h ${String(minutes).padStart(2, "0")} min`;
}
