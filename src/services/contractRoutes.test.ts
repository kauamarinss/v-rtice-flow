import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACCESS_REFINEMENTS,
  ENDPOINT_ACCESS,
  type ApiEndpointMethod,
} from "@/domain/endpointAccess";
import { MODULE_REQUIREMENTS } from "@/domain/modules";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import {
  CONTRACT_ROUTES,
  PART_A_CONTRACT_METHODS,
  type ContractRoute,
} from "@/services/contractRoutes";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
import { voidResponseSchema } from "@/services/schemas";
import { VerticeApiError } from "@/types/verticeApi";

const NON_API_PROTOTYPE_METHODS = new Set([
  "constructor",
  "setActiveOrganizationId",
  "getActiveOrganizationId",
  "syncOrgFromSession",
  "buildUrl",
  "request",
]);

function extractPathParams(path: string): string[] {
  const params: string[] = [];
  for (const match of path.matchAll(/\{([^}]+)\}/g)) {
    if (match[1]) params.push(match[1]);
  }
  return params;
}

function extractFunctionParamNames(fn: unknown): string[] {
  if (typeof fn !== "function") return [];
  const source = Function.prototype.toString.call(fn);
  const match = /\(([^)]*)\)/.exec(source);
  if (!match?.[1]) return [];
  return match[1]
    .split(",")
    .map((part) =>
      part
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/=.*$/, "")
        .replace(/^\.\.\./, "")
        .trim(),
    )
    .filter((name) => name.length > 0);
}

describe("LV-55 (B10 / B09 parte A) — Tabela Única CONTRACT_ROUTES e Validação de Contrato", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetApiClientForTests();
  });

  it("registra exatamente 100% dos 135 métodos de IVerticeApiClient em sincronia com HttpVerticeApiClient e ENDPOINT_ACCESS", () => {
    const adapterMethods = Object.getOwnPropertyNames(HttpVerticeApiClient.prototype)
      .filter(
        (name) =>
          !NON_API_PROTOTYPE_METHODS.has(name) &&
          typeof (HttpVerticeApiClient.prototype as unknown as Record<string, unknown>)[name] ===
            "function",
      )
      .sort();

    const routeMethods = Object.keys(CONTRACT_ROUTES).sort();
    const accessMethods = Object.keys(ENDPOINT_ACCESS).sort();

    expect(routeMethods).toEqual(adapterMethods);
    expect(routeMethods).toEqual(accessMethods);
    expect(routeMethods).toHaveLength(135);
  });

  it("mantém paths bem-formados (iniciam com /, sem prefixo /api/v1 e sem barra final) em rotas principais e variantes", () => {
    const entries = Object.entries(CONTRACT_ROUTES) as Array<[ApiEndpointMethod, ContractRoute]>;

    for (const [methodName, route] of entries) {
      expect(route.path, `${methodName}.path`).toMatch(/^\/[^/]/);
      expect(route.path, `${methodName}.path`).not.toContain("/api/v1");
      expect(route.path.endsWith("/"), `${methodName}.path`).toBe(false);
      expect(route.docSection, `${methodName}.docSection`).toMatch(/^5\.[1-8]$/);
      expect(route.access, `${methodName}.access`).toBe(ENDPOINT_ACCESS[methodName]);
      expect(route.accessRefinement, `${methodName}.accessRefinement`).toEqual(
        ACCESS_REFINEMENTS[methodName],
      );
      expect(route.module, `${methodName}.module`).toBe(MODULE_REQUIREMENTS[methodName]);

      if (route.variants) {
        expect(route.variants.length, `${methodName}.variants`).toBeGreaterThan(0);
        for (const variant of route.variants) {
          expect(variant.path, `${methodName}.${variant.name}.path`).toMatch(/^\/[^/]/);
          expect(variant.path, `${methodName}.${variant.name}.path`).not.toContain("/api/v1");
          expect(variant.path.endsWith("/"), `${methodName}.${variant.name}.path`).toBe(false);
          expect(variant.when.trim().length, `${methodName}.${variant.name}.when`).toBeGreaterThan(
            0,
          );
        }
      }
    }
  });

  it("corresponde todos os parâmetros {x} do path aos argumentos do método em HttpVerticeApiClient", () => {
    const proto = HttpVerticeApiClient.prototype as unknown as Record<string, unknown>;
    const entries = Object.entries(CONTRACT_ROUTES) as Array<[ApiEndpointMethod, ContractRoute]>;

    for (const [methodName, route] of entries) {
      const argNames = extractFunctionParamNames(proto[methodName]);
      const pathParams = extractPathParams(route.path);

      for (const param of pathParams) {
        expect(
          argNames,
          `${methodName}: parâmetro {${param}} de "${route.path}" deve existir em (${argNames.join(", ")})`,
        ).toContain(param);
      }

      if (route.variants) {
        for (const variant of route.variants) {
          const variantParams = extractPathParams(variant.path);
          for (const param of variantParams) {
            // Variantes upsert* extraem {id} de req.id; testConnection(reqOrId) extrai {id} quando reqOrId é string
            const matchesArgOrDtoId =
              argNames.includes(param) ||
              (param === "id" && (argNames.includes("req") || argNames.includes("reqOrId")));
            expect(
              matchesArgOrDtoId,
              `${methodName}.${variant.name}: parâmetro {${param}} de "${variant.path}" não mapeado`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it("garante que 100% dos 135 métodos possuem responseSchema não nulo (0 métodos sem schema) e 204 usam voidResponseSchema", () => {
    expect(PART_A_CONTRACT_METHODS).toHaveLength(57);
    expect(new Set(PART_A_CONTRACT_METHODS).size).toBe(57);

    const entries = Object.entries(CONTRACT_ROUTES) as Array<[ApiEndpointMethod, ContractRoute]>;
    const withResponseSchema = entries.filter(([, route]) => route.responseSchema != null);
    const withoutResponseSchema = entries.filter(([, route]) => route.responseSchema == null);

    expect(withResponseSchema).toHaveLength(135);
    expect(withoutResponseSchema).toHaveLength(0);
    expect(CONTRACT_ROUTES.uploadFile.requestKind).toBe("multipart");

    for (const [methodName, route] of entries) {
      if (route.successStatus === 204) {
        expect(route.responseSchema, `${methodName} (204) deve usar voidResponseSchema`).toBe(
          voidResponseSchema,
        );
        expect(route.responseSchema.safeParse(undefined).success).toBe(true);
        expect(route.responseSchema.safeParse({}).success).toBe(false);
      }
    }
  });

  it("espelha exatamente os 11 endpoints idempotentes, 8 de controle otimista (If-Match) e 6 rotas 204", () => {
    const entries = Object.entries(CONTRACT_ROUTES) as Array<[ApiEndpointMethod, ContractRoute]>;

    const idempotentMethods = entries
      .filter(([, route]) => route.idempotency)
      .map(([name]) => name)
      .sort();
    expect(idempotentMethods).toEqual(
      [
        "approveMcpToolChange",
        "cancelRun",
        "createMcpConnection",
        "createOrganization",
        "decideApproval",
        "reconcileExternalOp",
        "reconcileRun",
        "resolveQuarantine",
        "retryRun",
        "rotateWebhookSecret",
        "startRun",
      ].sort(),
    );

    const ifMatchMethods = entries
      .filter(([, route]) => route.ifMatch)
      .map(([name]) => name)
      .sort();
    expect(ifMatchMethods).toEqual(
      [
        "decideApproval",
        "escalateApproval",
        "patchWorkflowDraft",
        "reconcileExternalOp",
        "resolveQuarantine",
        "restoreWorkflowVersion",
        "transitionWorkflowStatus",
        "updateAgent",
      ].sort(),
    );

    const void204Methods = entries
      .filter(([, route]) => route.successStatus === 204)
      .map(([name]) => name)
      .sort();
    expect(void204Methods).toEqual(
      [
        "confirmPasswordReset",
        "deleteDepartment",
        "deleteFreezeWindow",
        "deleteMcpDomainRule",
        "deleteVariable",
        "requestPasswordReset",
      ].sort(),
    );
  });

  it("valida requestSchema em DEV/test antes de enviar no HttpVerticeApiClient e no wrapper mock (erro de programação falha cedo)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn<typeof fetch>();

    const httpClient = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
      getOrganizationId: () => "org_atlas_varejo",
    });

    // Float em monthly_ai_budget_cents viola z.number().int() antes do fetch
    await expect(
      httpClient.updateOrganizationEntitlements("org_atlas_varejo", {
        monthly_ai_budget_cents: 1234.56,
      }),
    ).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "VALIDATION_ERROR",
      status: 422,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Também bloqueia antes de executar no wrapper do mock em DEV/test
    const mockClient = getApiClient();
    await expect(
      mockClient.updateOrganizationEntitlements("org_atlas_varejo", {
        monthly_ai_budget_cents: 99.9,
      }),
    ).rejects.toBeInstanceOf(VerticeApiError);

    expect(errorSpy).toHaveBeenCalled();
  });
});
