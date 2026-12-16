import { describe, expect, it } from "vitest";
import { buildSecurityHeaders } from "./securityHeaders";

describe("buildSecurityHeaders", () => {
  it("gera CSP padrão sem apiBaseUrl e inclui X-Frame-Options: DENY quando frameAncestors é 'none'", () => {
    const headers = buildSecurityHeaders({
      apiBaseUrl: "",
      frameAncestors: "'none'",
    });

    expect(headers["Content-Security-Policy"]).toBe(
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
    );
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
    expect(headers["X-Frame-Options"]).toBe("DENY");
  });

  it("extrai apenas a origem de apiBaseUrl em connect-src", () => {
    const headers = buildSecurityHeaders({
      apiBaseUrl: "https://api.exemplo.com:8443/v1/workflows?debug=1",
      frameAncestors: "'none'",
    });

    expect(headers["Content-Security-Policy"]).toContain(
      "connect-src 'self' https://api.exemplo.com:8443;",
    );
    expect(headers["Content-Security-Policy"]).not.toContain("/v1/workflows");
  });

  it("ignora apiBaseUrl inválido ou com protocolo não HTTP(S)", () => {
    const invalidInputs = [
      "nao-e-uma-url",
      "javascript:alert(1)",
      "ftp://files.exemplo.com",
      "https://api.exemplo.com\r\nX-Injected: 1",
    ];

    for (const apiBaseUrl of invalidInputs) {
      const headers = buildSecurityHeaders({
        apiBaseUrl,
        frameAncestors: "'none'",
      });
      expect(headers["Content-Security-Policy"]).toContain("connect-src 'self';");
    }
  });

  it("aceita origens https:// e 'self' em frameAncestors e omite X-Frame-Options", () => {
    const singleOrigin = buildSecurityHeaders({
      apiBaseUrl: "",
      frameAncestors: "https://app.lovable.dev",
    });

    expect(singleOrigin["Content-Security-Policy"]).toContain(
      "frame-ancestors https://app.lovable.dev;",
    );
    expect(singleOrigin["X-Frame-Options"]).toBeUndefined();

    const multipleOrigins = buildSecurityHeaders({
      apiBaseUrl: "https://api.vertice.ai",
      frameAncestors: "'self' https://lovable.dev https://preview.lovable.app:8443",
    });

    expect(multipleOrigins["Content-Security-Policy"]).toContain(
      "frame-ancestors 'self' https://lovable.dev https://preview.lovable.app:8443;",
    );
    expect(multipleOrigins["X-Frame-Options"]).toBeUndefined();
  });

  it("reverte valores maliciosos ou inválidos de frameAncestors para 'none' com X-Frame-Options: DENY", () => {
    const maliciousInputs = [
      "'none'; script-src *",
      "https://app.exemplo.com, https://outro.com",
      "https://app.exemplo.com\r\nX-Evil: 1",
      "http://inseguro.exemplo.com",
      "*",
      "https://app.exemplo.com/caminho",
      "'none' https://app.exemplo.com",
      "",
      "   ",
    ];

    for (const frameAncestors of maliciousInputs) {
      const headers = buildSecurityHeaders({
        apiBaseUrl: "",
        frameAncestors,
      });

      expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none';");
      expect(headers["X-Frame-Options"]).toBe("DENY");
    }
  });
});
