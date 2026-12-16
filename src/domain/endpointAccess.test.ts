import { describe, expect, it } from "vitest";
import { ALL_PERMISSION_KEYS } from "@/lib/team";
import { createApiClient } from "@/services/apiClient";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
import { ENDPOINT_ACCESS, type ApiEndpointMethod, type EndpointAccess } from "./endpointAccess";

const VALID_ACCESS_VALUES = new Set<string>([
  "public",
  "authenticated",
  "super_admin",
  ...ALL_PERMISSION_KEYS,
]);

const HTTP_INTERNAL_METHODS = new Set([
  "constructor",
  "setActiveOrganizationId",
  "getActiveOrganizationId",
  "syncOrgFromSession",
  "buildUrl",
  "request",
]);

describe("LV-50 (A04) — Matriz única de acesso por método (ENDPOINT_ACCESS)", () => {
  it("cobre exatamente todos os 125 métodos de IVerticeApiClient em tempo de compilação e execução", () => {
    const httpMethods = Object.getOwnPropertyNames(HttpVerticeApiClient.prototype)
      .filter(
        (name) =>
          !HTTP_INTERNAL_METHODS.has(name) &&
          typeof (HttpVerticeApiClient.prototype as unknown as Record<string, unknown>)[name] ===
            "function",
      )
      .sort();

    const lazyMockClient = createApiClient({ useMockApi: true });
    const mockClientMethods = Object.keys(lazyMockClient)
      .filter((key) => key !== "isMockMode")
      .sort();

    const matrixKeys = (Object.keys(ENDPOINT_ACCESS) as ApiEndpointMethod[]).sort();

    expect(matrixKeys).toEqual(httpMethods);
    expect(matrixKeys).toEqual(mockClientMethods);
    expect(matrixKeys).toHaveLength(125);
    expect(ENDPOINT_ACCESS.renewSession).toBe("authenticated");
    expect(ENDPOINT_ACCESS.verifyMfaChallenge).toBe("public");
    expect(ENDPOINT_ACCESS.discoverSso).toBe("public");
    expect(ENDPOINT_ACCESS.startSso).toBe("public");
    expect(ENDPOINT_ACCESS.startMfaEnrollment).toBe("authenticated");
    expect(ENDPOINT_ACCESS.confirmMfaEnrollment).toBe("authenticated");
    expect(ENDPOINT_ACCESS.disableMfa).toBe("authenticated");

    for (const key of matrixKeys) {
      const rule: EndpointAccess = ENDPOINT_ACCESS[key];
      expect(VALID_ACCESS_VALUES.has(rule)).toBe(true);
    }
  });

  it("classifica corretamente os 10 métodos públicos e todas as rotas /admin/* como super_admin", () => {
    const publicMethods = Object.entries(ENDPOINT_ACCESS)
      .filter(([, access]) => access === "public")
      .map(([method]) => method)
      .sort();

    expect(publicMethods).toEqual([
      "acceptInvite",
      "confirmPasswordReset",
      "discoverSso",
      "getSession",
      "login",
      "logout",
      "requestPasswordReset",
      "resolveInviteToken",
      "startSso",
      "verifyMfaChallenge",
    ]);

    const superAdminExpected: ApiEndpointMethod[] = [
      "enterCeoSupportMode",
      "exitCeoSupportMode",
      "listMcpDomainRules",
      "upsertMcpDomainRule",
      "deleteMcpDomainRule",
      "updateOrganizationEntitlements",
      "getPlatformOverview",
      "getPlatformAdminDetails",
      "createOrganization",
      "updateOrganizationAdmin",
      "deleteOrganization",
      "updateGlobalConnectorAvailability",
      "listGlobalSupportTickets",
      "resolveSupportTicket",
    ];

    for (const method of superAdminExpected) {
      expect(ENDPOINT_ACCESS[method]).toBe("super_admin");
    }
  });
});
