import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACCESS_REFINEMENTS,
  ENDPOINT_ACCESS,
  type ApiEndpointMethod,
} from "@/domain/endpointAccess";
import { MODULE_REQUIREMENTS } from "@/domain/modules";
import { ALL_PERMISSION_KEYS } from "@/lib/team";
import { CONTRACT_ROUTES, type ContractRoute } from "@/services/contractRoutes";
import {
  buildOpenApiDocument,
  serializeOpenApiDocument,
  type OpenApiDocument,
  type OpenApiOperation,
} from "./buildOpenApiDocument";

const COMMITTED_OPENAPI_PATH = path.resolve(
  process.cwd(),
  "docs",
  "openapi",
  "vertice-v1.openapi.json",
);

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

function collectAllRefs(node: unknown, refs: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectAllRefs(item, refs);
    }
    return refs;
  }
  if (typeof node === "object" && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") {
        refs.push(value);
      } else {
        collectAllRefs(value, refs);
      }
    }
  }
  return refs;
}

function resolveJsonPointer(root: unknown, pointer: string): unknown {
  if (!pointer.startsWith("#/")) {
    return undefined;
  }
  const segments = pointer
    .slice(2)
    .split("/")
    .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"));

  let current: unknown = root;
  for (const segment of segments) {
    if (typeof current !== "object" || current === null || !(segment in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function listAllOperations(doc: OpenApiDocument): Array<{
  path: string;
  httpMethod: string;
  operation: OpenApiOperation;
}> {
  const result: Array<{ path: string; httpMethod: string; operation: OpenApiOperation }> = [];
  for (const [routePath, pathItem] of Object.entries(doc.paths)) {
    for (const [httpMethod, operation] of Object.entries(pathItem)) {
      if (operation) {
        result.push({ path: routePath, httpMethod, operation });
      }
    }
  }
  return result;
}

describe("LV-57 — OpenAPI 3.1 gerado do contrato e extensões x-vertice", () => {
  const generatedDoc = buildOpenApiDocument();
  const generatedRaw = serializeOpenApiDocument(generatedDoc);
  const committedRaw = normalizeNewlines(readFileSync(COMMITTED_OPENAPI_PATH, "utf8"));
  const committedDoc = JSON.parse(committedRaw) as OpenApiDocument;

  it("(a) documento em memória é idêntico ao arquivo commitado e determinístico", () => {
    expect(
      generatedDoc,
      "docs/openapi/vertice-v1.openapi.json desatualizado — rode bun run openapi:generate",
    ).toEqual(committedDoc);

    expect(
      generatedRaw,
      "Serialização determinística difere do arquivo commitado — rode bun run openapi:generate",
    ).toBe(committedRaw);

    // Garante determinismo entre chamadas repetidas
    expect(serializeOpenApiDocument(buildOpenApiDocument())).toBe(generatedRaw);
  });

  it("(b) declara exatamente 135 operationIds únicos alinhados a CONTRACT_ROUTES e metadados OpenAPI 3.1", () => {
    expect(generatedDoc.openapi).toBe("3.1.0");
    expect(generatedDoc.jsonSchemaDialect).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(generatedDoc.info).toEqual({
      title: "Vértice Flow API",
      version: "1.0.0-draft",
    });
    expect(generatedDoc.servers).toEqual([{ url: "/api/v1" }]);
    expect(generatedDoc["x-vertice-permission-keys"]).toEqual([...ALL_PERMISSION_KEYS]);
    expect(generatedDoc.components.securitySchemes.vt_session).toMatchObject({
      type: "apiKey",
      in: "cookie",
      name: "vt_session",
    });

    const operations = listAllOperations(generatedDoc);
    const operationIds = operations.map((entry) => entry.operation.operationId);

    expect(operations).toHaveLength(135);
    expect(new Set(operationIds).size).toBe(135);
    expect([...operationIds].sort()).toEqual(Object.keys(CONTRACT_ROUTES).sort());
  });

  it("(c) resolve 100% dos $ref internos sem referências quebradas ou schemas anônimos __shared", () => {
    const refs = collectAllRefs(generatedDoc);
    expect(refs.length).toBeGreaterThan(100);
    expect(generatedDoc.components.schemas["__shared"]).toBeUndefined();

    for (const ref of refs) {
      expect(ref, `Referência deve apontar para #/components/schemas/...: ${ref}`).toMatch(
        /^#\/components\/schemas\/[A-Za-z0-9_]+$/,
      );
      const resolved = resolveJsonPointer(generatedDoc, ref);
      expect(resolved, `$ref não resolvido no OpenAPI: ${ref}`).toBeDefined();
    }
  });

  it("(d) espelha x-vertice-access = ENDPOINT_ACCESS, x-vertice-module, flags x-vertice-* e security/headers em todos os 135 métodos", () => {
    const operations = listAllOperations(generatedDoc);

    for (const { operation } of operations) {
      const methodName: ApiEndpointMethod = operation.operationId;
      const route: ContractRoute = CONTRACT_ROUTES[methodName];

      expect(operation["x-vertice-access"], `${methodName}.x-vertice-access`).toBe(
        ENDPOINT_ACCESS[methodName],
      );
      expect(
        operation["x-vertice-access-refinement"],
        `${methodName}.x-vertice-access-refinement`,
      ).toEqual(ACCESS_REFINEMENTS[methodName]);
      expect(operation["x-vertice-module"], `${methodName}.x-vertice-module`).toBe(
        MODULE_REQUIREMENTS[methodName],
      );
      expect(operation["x-vertice-org-header"], `${methodName}.x-vertice-org-header`).toBe(
        route.orgHeader,
      );
      expect(operation["x-vertice-idempotent"], `${methodName}.x-vertice-idempotent`).toBe(
        route.idempotency,
      );
      expect(operation["x-vertice-if-match"], `${methodName}.x-vertice-if-match`).toBe(
        route.ifMatch,
      );
      expect(operation["x-vertice-doc-section"], `${methodName}.x-vertice-doc-section`).toBe(
        route.docSection,
      );

      if (ENDPOINT_ACCESS[methodName] === "public") {
        expect(operation.security, `${methodName}.security`).toEqual([]);
      } else {
        expect(operation.security, `${methodName}.security`).toEqual([{ vt_session: [] }]);
      }

      if (route.successStatus === 204) {
        expect(operation.responses["204"]?.content).toBeUndefined();
      } else {
        expect(operation.responses[String(route.successStatus)]?.content).toBeDefined();
      }
    }

    // Conferência pontual das 3 operações-chave (login, startRun e /admin/overview)
    const loginOp = generatedDoc.paths["/auth/login"]?.post;
    expect(loginOp?.operationId).toBe("login");
    expect(loginOp?.security).toEqual([]);
    expect(loginOp?.["x-vertice-org-header"]).toBe(false);
    expect(loginOp?.parameters?.some((p) => p.name === "X-Organization-Id")).toBe(false);
    expect(loginOp?.parameters?.some((p) => p.name === "X-CSRF-Token")).toBe(true);

    const startRunOp = generatedDoc.paths["/runs"]?.post;
    expect(startRunOp?.operationId).toBe("startRun");
    expect(startRunOp?.["x-vertice-access"]).toBe("workflows.view");
    expect(startRunOp?.["x-vertice-access-refinement"]).toEqual({
      by: "mode",
      rules: {
        production: ["runs.execute"],
        shadow: ["runs.execute"],
        simulation: ["workflows.edit"],
      },
    });
    expect(startRunOp?.["x-vertice-org-header"]).toBe(true);
    expect(startRunOp?.["x-vertice-idempotent"]).toBe(true);
    expect(startRunOp?.parameters?.some((p) => p.name === "X-Organization-Id")).toBe(true);
    expect(startRunOp?.parameters?.some((p) => p.name === "Idempotency-Key")).toBe(true);

    const transitionOp = generatedDoc.paths["/workflows/{id}/status"]?.post;
    expect(transitionOp?.operationId).toBe("transitionWorkflowStatus");
    expect(transitionOp?.["x-vertice-access"]).toBe("workflows.view");
    expect(transitionOp?.["x-vertice-access-refinement"]).toEqual({
      by: "target_status",
      rules: {
        archived: ["workflows.edit"],
        draft_only: ["workflows.edit"],
        published: ["workflows.publish"],
        shadow: ["workflows.publish"],
      },
    });

    const adminOverviewOp = generatedDoc.paths["/admin/overview"]?.get;
    expect(adminOverviewOp?.operationId).toBe("getPlatformOverview");
    expect(adminOverviewOp?.["x-vertice-access"]).toBe("super_admin");
    expect(adminOverviewOp?.["x-vertice-org-header"]).toBe(false);
    expect(adminOverviewOp?.parameters).toBeUndefined();

    // LV-63: upload multipart, x-vertice-module, audit-events, triggers, cancel/retry/events
    const uploadOp = generatedDoc.paths["/files"]?.post;
    expect(uploadOp?.operationId).toBe("uploadFile");
    expect(uploadOp?.["x-vertice-access"]).toBe("runs.execute");
    expect(uploadOp?.requestBody?.content["multipart/form-data"]).toBeDefined();
    expect(uploadOp?.requestBody?.content["application/json"]).toBeUndefined();
    expect(uploadOp?.responses["413"]).toBeDefined();
    expect(uploadOp?.responses["415"]).toBeDefined();

    expect(generatedDoc.paths["/mcp/discover"]?.post?.["x-vertice-module"]).toBe("mcp_connectors");
    expect(generatedDoc.paths["/governance/freeze-windows"]?.get?.["x-vertice-module"]).toBe(
      "freeze_windows_sod",
    );
    expect(generatedDoc.paths["/audit-events"]?.get?.["x-vertice-access"]).toBe("audit.view");
    expect(generatedDoc.paths["/runs/{id}/cancel"]?.post?.["x-vertice-idempotent"]).toBe(true);
    expect(generatedDoc.paths["/runs/{id}/retry"]?.post?.["x-vertice-access-refinement"]).toEqual(
      startRunOp?.["x-vertice-access-refinement"],
    );
    expect(generatedDoc.paths["/runs/{runId}/events"]?.get?.operationId).toBe("listRunEvents");
    expect(generatedDoc.paths["/workflows/{id}/triggers"]?.get?.operationId).toBe(
      "getWorkflowTriggers",
    );
    expect(
      generatedDoc.paths["/workflows/{id}/triggers/webhook/rotate-secret"]?.post?.[
        "x-vertice-idempotent"
      ],
    ).toBe(true);
  });

  it("(e) mantém campos .exactOptional() fora de required em componentes e corpos de requisição", () => {
    const errorEnvelope = generatedDoc.components.schemas["ErrorEnvelope"];
    expect(errorEnvelope).toBeDefined();
    const errorRequired = errorEnvelope?.["required"];
    expect(Array.isArray(errorRequired)).toBe(true);
    expect(errorRequired).toContain("code");
    expect(errorRequired).toContain("message");
    expect(errorRequired).not.toContain("request_id");
    expect(errorRequired).not.toContain("field_errors");
    expect(errorRequired).not.toContain("details");

    const workflowDetail = generatedDoc.components.schemas["WorkflowDetail"];
    expect(workflowDetail).toBeDefined();
    const workflowRequired = workflowDetail?.["required"];
    expect(Array.isArray(workflowRequired)).toBe(true);
    expect(workflowRequired).toContain("id");
    expect(workflowRequired).not.toContain("versions");
    expect(workflowRequired).not.toContain("deleted_at");

    const startRunBodySchema =
      generatedDoc.paths["/runs"]?.post?.requestBody?.content["application/json"]?.schema;
    expect(startRunBodySchema?.["required"]).toEqual(["idempotency_key", "workflow_id", "mode"]);
    expect(startRunBodySchema?.["required"]).not.toContain("draft_graph");
    expect(startRunBodySchema?.["required"]).not.toContain("reference");
    expect(startRunBodySchema?.["required"]).not.toContain("input");
    expect(startRunBodySchema?.["required"]).not.toContain("input_file_ids");
  });
});
