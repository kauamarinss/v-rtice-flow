import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { apiErrorCodeSchema } from "@/services/schemas/common";
import type { ApiErrorCode } from "@/types/verticeApi";
import {
  ALL_API_ERROR_CODES,
  CLIENT_ONLY_ERROR_CODES,
  ERROR_DEFAULT_MESSAGES,
  ERROR_STATUS,
  SERVER_ERROR_CODES,
  buildErrorsFixture,
  isClientOnlyErrorCode,
  serializeErrorsFixture,
  type ErrorsFixture,
} from "./errorCatalog";

const COMMITTED_FIXTURE_PATH = path.resolve(
  process.cwd(),
  "docs",
  "contract-fixtures",
  "errors.json",
);

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

function collectTsFiles(dir: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      result.push(...collectTsFiles(full));
    } else if (full.endsWith(".ts") && !full.endsWith(".test.ts")) {
      result.push(full);
    }
  }
  return result;
}

describe("LV-60 — Catálogo canônico de erros (src/domain/errorCatalog.ts)", () => {
  it("cobre 100% dos códigos de apiErrorCodeSchema com status e mensagens padrão válidas", () => {
    const schemaCodes = [...apiErrorCodeSchema.options].sort();
    const catalogCodes = [...ALL_API_ERROR_CODES].sort();

    expect(catalogCodes).toEqual(schemaCodes);

    for (const code of ALL_API_ERROR_CODES) {
      expect(Number.isInteger(ERROR_STATUS[code]), `status inteiro para ${code}`).toBe(true);
      expect(
        ERROR_DEFAULT_MESSAGES[code].trim().length,
        `mensagem padrão para ${code}`,
      ).toBeGreaterThan(0);
    }
  });

  it("respeita o mapeamento HTTP canônico (incluindo SSO_ASSERTION_INVALID e códigos só de cliente)", () => {
    // 401
    expect(ERROR_STATUS.UNAUTHORIZED).toBe(401);
    expect(ERROR_STATUS.INVALID_CREDENTIALS).toBe(401);
    expect(ERROR_STATUS.MFA_INVALID_CODE).toBe(401);
    expect(ERROR_STATUS.MFA_CHALLENGE_EXPIRED).toBe(401);
    expect(ERROR_STATUS.SSO_ASSERTION_INVALID).toBe(401);

    // 403
    expect(ERROR_STATUS.FORBIDDEN).toBe(403);
    expect(ERROR_STATUS.MODULE_DISABLED).toBe(403);
    expect(ERROR_STATUS.CSRF_TOKEN_INVALID).toBe(403);
    expect(ERROR_STATUS.SSO_DOMAIN_NOT_ALLOWED).toBe(403);
    expect(ERROR_STATUS.SSO_USER_NOT_PROVISIONED).toBe(403);

    // 404
    expect(ERROR_STATUS.NOT_FOUND).toBe(404);

    // 409
    expect(ERROR_STATUS.REVISION_CONFLICT).toBe(409);
    expect(ERROR_STATUS.DEPENDENCY_CONFLICT).toBe(409);
    expect(ERROR_STATUS.INVALID_STATE).toBe(409);
    expect(ERROR_STATUS.DUPLICATE_RESOURCE).toBe(409);
    expect(ERROR_STATUS.IDEMPOTENCY_KEY_REUSED).toBe(409);
    expect(ERROR_STATUS.GOVERNANCE_BLOCKED).toBe(409);
    expect(ERROR_STATUS.QUOTA_EXCEEDED).toBe(409);

    // 413 / 415 / 422 / 423 / 429 / 500 / 503
    expect(ERROR_STATUS.PAYLOAD_TOO_LARGE).toBe(413);
    expect(ERROR_STATUS.UNSUPPORTED_MEDIA_TYPE).toBe(415);
    expect(ERROR_STATUS.VALIDATION_ERROR).toBe(422);
    expect(ERROR_STATUS.ACCOUNT_LOCKED).toBe(423);
    expect(ERROR_STATUS.RATE_LIMITED).toBe(429);
    expect(ERROR_STATUS.INTERNAL_ERROR).toBe(500);
    expect(ERROR_STATUS.SERVICE_UNAVAILABLE).toBe(503);

    // Códigos exclusivos do cliente HTTP
    expect(ERROR_STATUS.TIMEOUT_ERROR).toBe(408);
    expect(ERROR_STATUS.NETWORK_ERROR).toBe(0);
    expect([...CLIENT_ONLY_ERROR_CODES].sort()).toEqual(["NETWORK_ERROR", "TIMEOUT_ERROR"]);
    expect(isClientOnlyErrorCode("NETWORK_ERROR")).toBe(true);
    expect(isClientOnlyErrorCode("TIMEOUT_ERROR")).toBe(true);
    expect(isClientOnlyErrorCode("SSO_ASSERTION_INVALID")).toBe(false);
    expect(SERVER_ERROR_CODES).toContain("SSO_ASSERTION_INVALID");
    expect(SERVER_ERROR_CODES).not.toContain("NETWORK_ERROR");
    expect(SERVER_ERROR_CODES).not.toContain("TIMEOUT_ERROR");
  });

  it("varre src/services/mock e garante que todo new VerticeApiError('X', N) usa exatamente ERROR_STATUS[X]", () => {
    const mockDir = path.resolve(process.cwd(), "src", "services", "mock");
    const mockClientFile = path.resolve(
      process.cwd(),
      "src",
      "services",
      "mockVerticeApiClient.ts",
    );
    const files = [...collectTsFiles(mockDir), mockClientFile];

    const pattern = /new\s+VerticeApiError\s*\(\s*["']([A-Z_]+)["']\s*,\s*(\d+)/g;
    const mismatches: string[] = [];
    let checkedCount = 0;

    for (const file of files) {
      const content = readFileSync(file, "utf8");
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(content)) !== null) {
        checkedCount += 1;
        const code = match[1] as ApiErrorCode;
        const status = Number.parseInt(match[2] ?? "", 10);
        const line = content.slice(0, match.index).split("\n").length;
        const rel = path.relative(process.cwd(), file);

        if (!(code in ERROR_STATUS)) {
          mismatches.push(`${rel}:${line} — código desconhecido "${code}" (status ${status})`);
          continue;
        }
        const expectedStatus = ERROR_STATUS[code];
        if (status !== expectedStatus) {
          mismatches.push(
            `${rel}:${line} — ${code} emitido com status ${status}, esperado ${expectedStatus}`,
          );
        }
      }
    }

    expect(checkedCount).toBeGreaterThan(100);
    expect(mismatches).toEqual([]);
  });

  it("arquivo commitado docs/contract-fixtures/errors.json é idêntico ao gerado por buildErrorsFixture()", () => {
    const generated = buildErrorsFixture();
    const generatedRaw = serializeErrorsFixture(generated);
    const committedRaw = normalizeNewlines(readFileSync(COMMITTED_FIXTURE_PATH, "utf8"));
    const committed = JSON.parse(committedRaw) as ErrorsFixture;

    expect(
      generated,
      "docs/contract-fixtures/errors.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committed);
    expect(
      generatedRaw,
      "Serialização de errors.json difere do arquivo commitado — rode bun run contract:fixtures",
    ).toBe(committedRaw);
  });
});
