import { describe, expect, it } from "vitest";
import {
  extractEmailDomain,
  getSsoCallbackErrorMessage,
  isValidHttpsUrl,
  normalizeSsoDomain,
  resolveSafeAuthRedirect,
} from "./sso";

describe("LV-54 (B04) — Regras puras de domínio de SSO (src/domain/sso.ts)", () => {
  it("normaliza domínios e extrai domínio de e-mails válidos", () => {
    expect(normalizeSsoDomain("  @PrismaContabil.COM.BR ")).toBe("prismacontabil.com.br");
    expect(extractEmailDomain("Patricia.Lima@PrismaContabil.com.br")).toBe("prismacontabil.com.br");
    expect(extractEmailDomain("sem-arroba")).toBeNull();
    expect(extractEmailDomain("invalido@")).toBeNull();
    expect(extractEmailDomain("")).toBeNull();
  });

  it("valida estritamente URLs HTTPS para redirecionamento externo", () => {
    expect(isValidHttpsUrl("https://idp.prismacontabil.com.br/saml/login")).toBe(true);
    expect(isValidHttpsUrl("http://idp.prismacontabil.com.br/saml/login")).toBe(false);
    expect(isValidHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isValidHttpsUrl("/login?sso=success")).toBe(false);
    expect(isValidHttpsUrl("not-a-url")).toBe(false);
  });

  it("impede open redirect em resolveSafeAuthRedirect", () => {
    expect(resolveSafeAuthRedirect("/flows")).toBe("/flows");
    expect(resolveSafeAuthRedirect("/runs/run_1042")).toBe("/runs/run_1042");
    expect(resolveSafeAuthRedirect(undefined)).toBe("/inbox");
    expect(resolveSafeAuthRedirect("https://evil.example/phish")).toBe("/inbox");
    expect(resolveSafeAuthRedirect("//evil.example/phish")).toBe("/inbox");
    expect(resolveSafeAuthRedirect("/\\evil.example")).toBe("/inbox");
    expect(resolveSafeAuthRedirect("/login?sso=success")).toBe("/inbox");
  });

  it("mapeia os 3 códigos canônicos de erro de callback SSO e fallback seguro", () => {
    expect(getSsoCallbackErrorMessage("SSO_DOMAIN_NOT_ALLOWED")).toMatch(/domínio/i);
    expect(getSsoCallbackErrorMessage("SSO_ASSERTION_INVALID")).toMatch(/inválida ou expirou/i);
    expect(getSsoCallbackErrorMessage("SSO_USER_NOT_PROVISIONED")).toMatch(/provisionada/i);
    expect(getSsoCallbackErrorMessage("UNKNOWN_CODE")).toMatch(/Não foi possível concluir/i);
  });
});
