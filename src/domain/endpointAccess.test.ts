import { describe, expect, it } from "vitest";
import { ALL_PERMISSION_KEYS } from "@/lib/team";
import { createApiClient } from "@/services/apiClient";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
import {
  ACCESS_REFINEMENTS,
  ENDPOINT_ACCESS,
  requiredPermissionsFor,
  type ApiEndpointMethod,
  type EndpointAccess,
} from "./endpointAccess";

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
  it("cobre exatamente todos os 135 métodos de IVerticeApiClient em tempo de compilação e execução", () => {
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
    expect(matrixKeys).toHaveLength(135);
    expect(ENDPOINT_ACCESS.listWorkflowVersions).toBe("workflows.view");
    expect(ENDPOINT_ACCESS.getWorkflowVersion).toBe("workflows.view");
    expect(ENDPOINT_ACCESS.getWorkflowTriggers).toBe("workflows.view");
    expect(ENDPOINT_ACCESS.rotateWebhookSecret).toBe("workflows.publish");
    expect(ENDPOINT_ACCESS.cancelRun).toBe("runs.execute");
    expect(ENDPOINT_ACCESS.retryRun).toBe("workflows.view");
    expect(ENDPOINT_ACCESS.listRunEvents).toBe("runs.view");
    expect(ENDPOINT_ACCESS.uploadFile).toBe("runs.execute");
    expect(ENDPOINT_ACCESS.listAuditEvents).toBe("audit.view");
    expect(ENDPOINT_ACCESS.listAgentVersions).toBe(ENDPOINT_ACCESS.getAgent);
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

  it("LV-58 — aplica acesso base workflows.view e tabela completa de requiredPermissionsFor e ACCESS_REFINEMENTS", () => {
    expect(ENDPOINT_ACCESS.transitionWorkflowStatus).toBe("workflows.view");
    expect(ENDPOINT_ACCESS.startRun).toBe("workflows.view");
    expect(ENDPOINT_ACCESS.retryRun).toBe("workflows.view");
    expect(Object.keys(ACCESS_REFINEMENTS).sort()).toEqual([
      "retryRun",
      "startRun",
      "transitionWorkflowStatus",
    ]);

    // Tabela completa de transitionWorkflowStatus (por target_status)
    expect(requiredPermissionsFor("transitionWorkflowStatus", { target_status: "shadow" })).toEqual(
      ["workflows.publish"],
    );
    expect(
      requiredPermissionsFor("transitionWorkflowStatus", { target_status: "published" }),
    ).toEqual(["workflows.publish"]);
    expect(
      requiredPermissionsFor("transitionWorkflowStatus", { target_status: "draft_only" }),
    ).toEqual(["workflows.edit"]);
    expect(
      requiredPermissionsFor("transitionWorkflowStatus", { target_status: "archived" }),
    ).toEqual(["workflows.edit"]);

    // Tabela completa de startRun e retryRun (por mode)
    expect(requiredPermissionsFor("startRun", { mode: "simulation" })).toEqual(["workflows.edit"]);
    expect(requiredPermissionsFor("startRun", { mode: "shadow" })).toEqual(["runs.execute"]);
    expect(requiredPermissionsFor("startRun", { mode: "production" })).toEqual(["runs.execute"]);
    expect(requiredPermissionsFor("retryRun", { mode: "simulation" })).toEqual(["workflows.edit"]);
    expect(requiredPermissionsFor("retryRun", { mode: "shadow" })).toEqual(["runs.execute"]);
    expect(requiredPermissionsFor("retryRun", { mode: "production" })).toEqual(["runs.execute"]);

    // Fail-closed quando discriminador está ausente ou desconhecido
    expect([...requiredPermissionsFor("transitionWorkflowStatus")].sort()).toEqual([
      "workflows.edit",
      "workflows.publish",
    ]);
    expect(
      [...requiredPermissionsFor("transitionWorkflowStatus", { target_status: "invalido" })].sort(),
    ).toEqual(["workflows.edit", "workflows.publish"]);
    expect([...requiredPermissionsFor("startRun")].sort()).toEqual([
      "runs.execute",
      "workflows.edit",
    ]);
    expect([...requiredPermissionsFor("startRun", { mode: "toString" })].sort()).toEqual([
      "runs.execute",
      "workflows.edit",
    ]);

    // Métodos sem refinamento espelham ENDPOINT_ACCESS
    expect(requiredPermissionsFor("createWorkflow")).toEqual(["workflows.edit"]);
    expect(requiredPermissionsFor("listRuns")).toEqual(["runs.view"]);
    expect(requiredPermissionsFor("login")).toEqual([]);
    expect(requiredPermissionsFor("getMyProfile")).toEqual([]);
    expect(requiredPermissionsFor("getPlatformOverview")).toEqual([]);
  });
});
