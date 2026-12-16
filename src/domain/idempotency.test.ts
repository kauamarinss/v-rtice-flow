import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_KEY_MIN_LENGTH,
  IDEMPOTENCY_TTL_MS,
  canonicalizeIdempotencyPayload,
  computeIdempotencyPayloadHash,
  createIdempotencyKey,
  isValidIdempotencyKey,
} from "./idempotency";

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("domain/idempotency (A02 / LV-51)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gera UUID v4 válido e distinto a cada chamada via crypto.randomUUID", () => {
    const first = createIdempotencyKey();
    const second = createIdempotencyKey();

    expect(first).toMatch(UUID_V4_REGEX);
    expect(second).toMatch(UUID_V4_REGEX);
    expect(first).not.toBe(second);
    expect(isValidIdempotencyKey(first)).toBe(true);
    expect(isValidIdempotencyKey(second)).toBe(true);
  });

  it("usa fallback compatível com UUID v4 quando crypto.randomUUID não existe", () => {
    const stubCrypto = {
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) {
          arr[i] = (i * 17 + 5) & 0xff;
        }
        return arr;
      },
    };
    vi.stubGlobal("crypto", stubCrypto);

    const key = createIdempotencyKey();
    expect(key).toMatch(UUID_V4_REGEX);
    expect(isValidIdempotencyKey(key)).toBe(true);
  });

  it("usa fallback com Math.random quando globalThis.crypto está ausente", () => {
    vi.stubGlobal("crypto", undefined);

    const key = createIdempotencyKey();
    expect(key).toMatch(UUID_V4_REGEX);
    expect(isValidIdempotencyKey(key)).toBe(true);
  });

  it("valida comprimento (16..128) e caracteres permitidos incluindo chave determinística do BatchApprovalDrawer", () => {
    expect(IDEMPOTENCY_KEY_MIN_LENGTH).toBe(16);
    expect(IDEMPOTENCY_KEY_MAX_LENGTH).toBe(128);
    expect(IDEMPOTENCY_TTL_MS).toBe(24 * 60 * 60 * 1000);

    // Chave determinística do BatchApprovalDrawer
    expect(isValidIdempotencyKey("idem_decide_apr_501_r1_approved")).toBe(true);
    expect(isValidIdempotencyKey("idem_decide_apr_501_r1_rejected")).toBe(true);

    // Limites exatos e caracteres especiais permitidos (_ - : .)
    expect(isValidIdempotencyKey("a".repeat(16))).toBe(true);
    expect(isValidIdempotencyKey("Z".repeat(128))).toBe(true);
    expect(isValidIdempotencyKey("org:usr.action_2026-12-16")).toBe(true);

    // Inválidos: curto demais, longo demais, vazio, espaços ou caracteres fora da lista
    expect(isValidIdempotencyKey("")).toBe(false);
    expect(isValidIdempotencyKey("a".repeat(15))).toBe(false);
    expect(isValidIdempotencyKey("a".repeat(129))).toBe(false);
    expect(isValidIdempotencyKey("idem with spaces 123456")).toBe(false);
    expect(isValidIdempotencyKey("idem_invalid/slash_12345")).toBe(false);
    expect(isValidIdempotencyKey("idem_invalid!bang_123456")).toBe(false);
    expect(isValidIdempotencyKey("  idem_leading_spaces_123  ")).toBe(false);
  });

  it("calcula hash estável ignorando idempotency_key raiz, ordem de chaves e propriedades undefined", () => {
    const p1 = {
      idempotency_key: "11111111-1111-4111-8111-111111111111",
      workflow_id: "wf_auto_01",
      mode: "simulation",
      nested: { b: 2, a: 1 },
      optional_field: undefined,
    };
    const p2 = {
      nested: { a: 1, b: 2 },
      mode: "simulation",
      workflow_id: "wf_auto_01",
      idempotency_key: "22222222-2222-4222-8222-222222222222",
    };
    const p3 = {
      idempotency_key: "11111111-1111-4111-8111-111111111111",
      workflow_id: "wf_auto_01",
      mode: "shadow",
      nested: { a: 1, b: 2 },
    };

    expect(canonicalizeIdempotencyPayload(p1)).toBe(canonicalizeIdempotencyPayload(p2));
    expect(computeIdempotencyPayloadHash(p1)).toBe(computeIdempotencyPayloadHash(p2));
    expect(computeIdempotencyPayloadHash(p1)).not.toBe(computeIdempotencyPayloadHash(p3));
  });
});
