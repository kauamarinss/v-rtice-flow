/**
 * @migrate-to-backend
 * Regras puras de idempotência para mutações críticas (`A02` / `LV-51`).
 * Prontas para espelhamento no backend FastAPI com os mesmos casos de teste.
 */

export const IDEMPOTENCY_KEY_MIN_LENGTH = 16;
export const IDEMPOTENCY_KEY_MAX_LENGTH = 128;
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_\-:.]+$/;
/** Janela oficial de retenção de registros de idempotência (24 horas em ms). */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

function formatUuidV4FromBytes(bytes: Uint8Array): string {
  const b = new Uint8Array(bytes);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(b, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Gera uma `Idempotency-Key` no formato UUID v4 via `crypto.randomUUID()`,
 * com fallback compatível para ambientes sem `randomUUID`.
 */
export function createIdempotencyKey(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }

  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return formatUuidV4FromBytes(bytes);
  }

  const bytes = new Uint8Array(16);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return formatUuidV4FromBytes(bytes);
}

/**
 * Valida o formato da `Idempotency-Key`:
 * - Comprimento entre 16 e 128 caracteres
 * - Apenas caracteres em `[A-Za-z0-9_\-:.]` (sem espaços ou caracteres de controle)
 */
export function isValidIdempotencyKey(key: string): boolean {
  if (typeof key !== "string") return false;
  if (key.length < IDEMPOTENCY_KEY_MIN_LENGTH || key.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
    return false;
  }
  return IDEMPOTENCY_KEY_PATTERN.test(key);
}

function canonicalizeValue(value: unknown, stripTopLevelIdempotencyKey = false): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item, false));
  }
  const source = value as Record<string, unknown>;
  const sortedKeys = Object.keys(source).sort();
  const normalized: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    if (stripTopLevelIdempotencyKey && key === "idempotency_key") {
      continue;
    }
    const entry = source[key];
    if (entry === undefined) continue;
    normalized[key] = canonicalizeValue(entry, false);
  }
  return normalized;
}

/**
 * Serializa de forma determinística um payload removendo `idempotency_key` no nível raiz
 * e ordenando chaves de objetos recursivamente.
 */
export function canonicalizeIdempotencyPayload(payload: unknown): string {
  return JSON.stringify(canonicalizeValue(payload, true)) ?? "null";
}

/**
 * Calcula um hash determinístico (duplo FNV-1a 64-bit em hexadecimal) do payload canônico
 * sem o campo `idempotency_key`, garantindo comparação estável independentemente da ordem de chaves.
 */
export function computeIdempotencyPayloadHash(payload: unknown): string {
  const canonical = canonicalizeIdempotencyPayload(payload);

  // Dois acumuladores independentes de 64 bits (BigInt) para minimizar colisões sem dependência externa
  const FNV_PRIME_64 = 0x100000001b3n;
  const MASK_64 = 0xffffffffffffffffn;
  let h1 = 0xcbf29ce484222325n;
  let h2 = 0x84222325cbf29ce4n;

  for (let i = 0; i < canonical.length; i++) {
    const code = BigInt(canonical.charCodeAt(i));
    h1 ^= code;
    h1 = (h1 * FNV_PRIME_64) & MASK_64;

    h2 ^= code + BigInt(i & 0xff);
    h2 = (h2 * FNV_PRIME_64) & MASK_64;
  }

  return `${h1.toString(16).padStart(16, "0")}${h2.toString(16).padStart(16, "0")}`;
}
