import * as z from "zod";
import {
  ENDPOINT_ACCESS,
  type AccessRefinement,
  type ApiEndpointMethod,
  type EndpointAccess,
} from "@/domain/endpointAccess";
import { ALL_PERMISSION_KEYS } from "@/lib/team";
import {
  CONTRACT_ROUTES,
  type ContractHttpMethod,
  type ContractRoute,
  type ContractRouteVariant,
} from "@/services/contractRoutes";
import { errorEnvelopeSchema } from "@/services/schemas";
import type { EnabledPlatformModule, PermissionKey } from "@/types/verticeApi";

export type OpenApiJsonSchema = Record<string, unknown>;

export interface OpenApiParameter {
  name: string;
  in: "path" | "query" | "header";
  required: boolean;
  description?: string;
  schema: OpenApiJsonSchema;
}

export interface OpenApiMediaType {
  schema: OpenApiJsonSchema;
}

export interface OpenApiRequestBody {
  required: boolean;
  content: {
    "application/json"?: OpenApiMediaType;
    "multipart/form-data"?: OpenApiMediaType;
  };
}

export interface OpenApiResponse {
  description: string;
  content?: {
    "application/json": OpenApiMediaType;
  };
}

export interface OpenApiVariantExtension {
  name: string;
  when: string;
  method: ContractHttpMethod;
  path: string;
  success_status: 200 | 201 | 204;
}

export interface OpenApiOperation {
  operationId: ApiEndpointMethod;
  tags: string[];
  security: Array<Record<string, string[]>>;
  parameters?: OpenApiParameter[];
  requestBody?: OpenApiRequestBody;
  responses: Record<string, OpenApiResponse>;
  "x-vertice-access": EndpointAccess;
  "x-vertice-access-refinement"?: AccessRefinement;
  "x-vertice-module"?: EnabledPlatformModule;
  "x-vertice-org-header": boolean;
  "x-vertice-idempotent": boolean;
  "x-vertice-if-match": boolean;
  "x-vertice-doc-section": string;
  "x-vertice-variants"?: OpenApiVariantExtension[];
}

export type OpenApiLowerHttpMethod = "get" | "post" | "put" | "patch" | "delete";

export type OpenApiPathItem = Partial<Record<OpenApiLowerHttpMethod, OpenApiOperation>>;

export interface OpenApiCookieSecurityScheme {
  type: "apiKey";
  in: "cookie";
  name: string;
  description: string;
}

export interface OpenApiDocument {
  openapi: "3.1.0";
  jsonSchemaDialect: "https://json-schema.org/draft/2020-12/schema";
  info: {
    title: string;
    version: string;
  };
  servers: Array<{ url: string }>;
  "x-vertice-permission-keys": PermissionKey[];
  paths: Record<string, OpenApiPathItem>;
  components: {
    securitySchemes: {
      vt_session: OpenApiCookieSecurityScheme;
    };
    schemas: Record<string, OpenApiJsonSchema>;
  };
}

const JSON_SCHEMA_DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema" as const;

const STATE_CHANGING_METHODS: ReadonlySet<ContractHttpMethod> = new Set<ContractHttpMethod>([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

const HTTP_METHOD_ORDER: readonly OpenApiLowerHttpMethod[] = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
];

const INTEGER_PATH_PARAMS: ReadonlySet<string> = new Set<string>(["revision", "version"]);

const DOC_SECTION_TAGS: Record<string, string> = {
  "5.1": "5.1 Sessão, Conta, MFA, SSO & Multi-Tenant",
  "5.2": "5.2 Automações / Workflows",
  "5.3": "5.3 Execuções, Aprovações, Quarentena & Reconciliação",
  "5.4": "5.4 Integrações & Variáveis",
  "5.5": "5.5 Provedores de IA & Agentes",
  "5.6": "5.6 Equipe, Governança, Templates, Notificações & Cotas",
  "5.7": "5.7 Painel Executivo Vértice (Admin)",
  "5.8": "5.8 Servidores MCP Governados",
};

const ERROR_ENVELOPE_REF: OpenApiJsonSchema = {
  $ref: "#/components/schemas/ErrorEnvelope",
};

function compareCodePoint(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value).sort(compareCodePoint);
  for (const key of keys) {
    const entry = value[key];
    if (entry !== undefined) {
      sorted[key] = canonicalizeJsonValue(entry);
    }
  }
  return sorted;
}

function rewriteLocalDefsRefs(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => rewriteLocalDefsRefs(item));
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key === "$ref" && typeof entry === "string" && entry.startsWith("#/$defs/")) {
      result[key] = `#/components/schemas/${entry.slice("#/$defs/".length)}`;
    } else {
      result[key] = rewriteLocalDefsRefs(entry);
    }
  }
  return result;
}

function stripSchemaWrapperKeywords(raw: Record<string, unknown>): OpenApiJsonSchema {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === "$schema" || key === "$id" || key === "$defs") {
      continue;
    }
    cleaned[key] = value;
  }
  return canonicalizeJsonValue(rewriteLocalDefsRefs(cleaned)) as OpenApiJsonSchema;
}

function buildComponentSchemas(): Record<string, OpenApiJsonSchema> {
  // Referencia explicitamente errorEnvelopeSchema para garantir registro e emissão de ErrorEnvelope.
  const errorId = z.globalRegistry.get(errorEnvelopeSchema)?.id;
  if (errorId !== "ErrorEnvelope") {
    throw new Error("errorEnvelopeSchema deve estar registrado com id 'ErrorEnvelope'.");
  }

  const sortedRegistry = z.registry<{ id: string }>();
  const entries = [...z.globalRegistry._idmap.entries()].sort(([a], [b]) => compareCodePoint(a, b));

  for (const [id, schema] of entries) {
    sortedRegistry.add(schema, { id });
  }

  const converted = z.toJSONSchema(sortedRegistry, {
    target: "draft-2020-12",
    io: "output",
    uri: (id) => `#/components/schemas/${id}`,
  });

  if ("__shared" in converted.schemas) {
    throw new Error(
      "Schemas anônimos compartilhados (__shared) detectados no OpenAPI. Atribua .meta({ id }) aos schemas compartilhados/recursivos.",
    );
  }

  const schemas: Record<string, OpenApiJsonSchema> = {};
  const schemaNames = Object.keys(converted.schemas).sort(compareCodePoint);
  for (const name of schemaNames) {
    const raw = converted.schemas[name];
    if (!isPlainObject(raw)) continue;
    schemas[name] = stripSchemaWrapperKeywords(raw);
  }

  return schemas;
}

function convertOperationSchema(
  schema: z.ZodType,
  io: "input" | "output",
  componentSchemas: Record<string, OpenApiJsonSchema>,
): OpenApiJsonSchema {
  const registeredId = z.globalRegistry.get(schema)?.id;
  if (registeredId && registeredId in componentSchemas) {
    return { $ref: `#/components/schemas/${registeredId}` };
  }

  const raw = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io,
    metadata: z.globalRegistry,
  }) as Record<string, unknown>;

  const defs = raw["$defs"];
  if (isPlainObject(defs)) {
    const defNames = Object.keys(defs).sort(compareCodePoint);
    for (const defName of defNames) {
      if (!(defName in componentSchemas)) {
        const defValue = defs[defName];
        if (isPlainObject(defValue)) {
          componentSchemas[defName] = stripSchemaWrapperKeywords(defValue);
        }
      }
    }
  }

  return stripSchemaWrapperKeywords(raw);
}

function extractPathParameters(path: string): OpenApiParameter[] {
  const params: OpenApiParameter[] = [];
  for (const match of path.matchAll(/\{([^}]+)\}/g)) {
    const name = match[1];
    if (!name) continue;
    params.push({
      name,
      in: "path",
      required: true,
      schema: INTEGER_PATH_PARAMS.has(name) ? { type: "integer" } : { type: "string" },
    });
  }
  return params;
}

function extractQueryParameters(
  querySchema: z.ZodType | null,
  componentSchemas: Record<string, OpenApiJsonSchema>,
): OpenApiParameter[] {
  if (!querySchema) return [];

  const raw = z.toJSONSchema(querySchema, {
    target: "draft-2020-12",
    io: "input",
    metadata: z.globalRegistry,
  }) as Record<string, unknown>;

  const defs = raw["$defs"];
  if (isPlainObject(defs)) {
    for (const defName of Object.keys(defs).sort(compareCodePoint)) {
      if (!(defName in componentSchemas)) {
        const defValue = defs[defName];
        if (isPlainObject(defValue)) {
          componentSchemas[defName] = stripSchemaWrapperKeywords(defValue);
        }
      }
    }
  }

  let objectSchema: Record<string, unknown> = raw;
  const rootRef = raw["$ref"];
  if (typeof rootRef === "string" && rootRef.startsWith("#/$defs/") && isPlainObject(defs)) {
    const defKey = rootRef.slice("#/$defs/".length);
    const resolved = defs[defKey];
    if (isPlainObject(resolved)) {
      objectSchema = resolved;
    }
  }

  const properties = objectSchema["properties"];
  if (!isPlainObject(properties)) {
    return [];
  }

  const requiredSet = new Set<string>(
    Array.isArray(objectSchema["required"])
      ? objectSchema["required"].filter((item): item is string => typeof item === "string")
      : [],
  );

  const params: OpenApiParameter[] = [];
  const propNames = Object.keys(properties).sort(compareCodePoint);
  for (const propName of propNames) {
    const propRaw = properties[propName];
    if (!isPlainObject(propRaw)) continue;
    params.push({
      name: propName,
      in: "query",
      required: requiredSet.has(propName),
      schema: stripSchemaWrapperKeywords(propRaw),
    });
  }
  return params;
}

function isExpectedRevisionRequired(requestSchema: z.ZodType | null): boolean {
  if (!requestSchema) return false;
  const raw = z.toJSONSchema(requestSchema, {
    target: "draft-2020-12",
    io: "input",
    metadata: z.globalRegistry,
  }) as Record<string, unknown>;

  const required = raw["required"];
  return Array.isArray(required) && required.includes("expected_revision");
}

function isOrgHeaderRequired(route: ContractRoute): boolean {
  if (!route.orgHeader) return false;
  if (route.access === "public") return false;
  if (route.path.startsWith("/me/") || route.path === "/auth/session/renew") {
    return false;
  }
  return true;
}

function extractHeaderParameters(route: ContractRoute): OpenApiParameter[] {
  const headers: OpenApiParameter[] = [];

  if (route.orgHeader) {
    headers.push({
      name: "X-Organization-Id",
      in: "header",
      required: isOrgHeaderRequired(route),
      description: "Identificador da organização ativa nas rotas multi-tenant.",
      schema: { type: "string" },
    });
  }

  if (STATE_CHANGING_METHODS.has(route.method)) {
    headers.push({
      name: "X-CSRF-Token",
      in: "header",
      required: true,
      description: "Token anti-CSRF (double-submit cookie vt_csrf).",
      schema: { type: "string" },
    });
  }

  if (route.idempotency) {
    headers.push({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      description:
        "Chave de idempotência (16–128 caracteres em ^[A-Za-z0-9_\\-:.]+$), espelhando body.idempotency_key.",
      schema: {
        maxLength: 128,
        minLength: 16,
        pattern: "^[A-Za-z0-9_\\-:.]+$",
        type: "string",
      },
    });
  }

  if (route.ifMatch) {
    headers.push({
      name: "If-Match",
      in: "header",
      required: isExpectedRevisionRequired(route.requestSchema),
      description: 'Revisão otimista esperada no formato "<expected_revision>".',
      schema: { type: "string" },
    });
  }

  return headers;
}

function buildResponses(
  route: ContractRoute,
  componentSchemas: Record<string, OpenApiJsonSchema>,
): Record<string, OpenApiResponse> {
  const responses: Record<string, OpenApiResponse> = {};

  if (route.successStatus === 204) {
    responses["204"] = {
      description: "Operação concluída sem conteúdo.",
    };
  } else {
    responses[String(route.successStatus)] = {
      description: "Sucesso.",
      content: {
        "application/json": {
          schema: convertOperationSchema(route.responseSchema, "output", componentSchemas),
        },
      },
    };
  }

  const errorMedia = {
    "application/json": {
      schema: ERROR_ENVELOPE_REF,
    },
  };

  if (route.access !== "public") {
    responses["401"] = {
      description: "Sessão ausente ou expirada.",
      content: errorMedia,
    };
  }

  if (route.access !== "public" || STATE_CHANGING_METHODS.has(route.method)) {
    responses["403"] = {
      description: "Permissão insuficiente ou token CSRF inválido.",
      content: errorMedia,
    };
  }

  if (route.ifMatch || route.idempotency) {
    responses["409"] = {
      description: "Conflito de revisão, idempotência, dependência ou estado.",
      content: errorMedia,
    };
  }

  if (route.requestKind === "multipart") {
    responses["413"] = {
      description: "Arquivo ou pacote excede o tamanho máximo permitido.",
      content: errorMedia,
    };
    responses["415"] = {
      description: "Tipo de arquivo ou mídia não suportado.",
      content: errorMedia,
    };
  }

  if (route.requestSchema !== null || route.querySchema !== null || route.path.includes("{")) {
    responses["422"] = {
      description: "Erro de validação de entrada.",
      content: errorMedia,
    };
  }

  responses["default"] = {
    description: "Erro padronizado da API.",
    content: errorMedia,
  };

  return responses;
}

function mapVariants(variants: readonly ContractRouteVariant[]): OpenApiVariantExtension[] {
  return variants.map((variant) => ({
    name: variant.name,
    when: variant.when,
    method: variant.method,
    path: variant.path,
    success_status: variant.successStatus ?? 200,
  }));
}

function buildMultipartRequestBodySchema(
  requestSchema: z.ZodType,
  componentSchemas: Record<string, OpenApiJsonSchema>,
): OpenApiJsonSchema {
  const converted = convertOperationSchema(requestSchema, "input", componentSchemas);
  const existingProps = isPlainObject(converted["properties"]) ? converted["properties"] : {};
  const existingRequired = Array.isArray(converted["required"])
    ? converted["required"].filter((item): item is string => typeof item === "string")
    : [];

  return canonicalizeJsonValue({
    type: "object",
    additionalProperties: false,
    properties: {
      file: {
        type: "string",
        format: "binary",
      },
      ...existingProps,
    },
    required: ["file", ...existingRequired],
  }) as OpenApiJsonSchema;
}

function buildRequestBody(
  route: ContractRoute,
  componentSchemas: Record<string, OpenApiJsonSchema>,
): OpenApiRequestBody | undefined {
  if (route.requestSchema === null) return undefined;
  if (route.requestKind === "multipart") {
    return {
      required: true,
      content: {
        "multipart/form-data": {
          schema: buildMultipartRequestBodySchema(route.requestSchema, componentSchemas),
        },
      },
    };
  }
  return {
    required: true,
    content: {
      "application/json": {
        schema: convertOperationSchema(route.requestSchema, "input", componentSchemas),
      },
    },
  };
}

/**
 * Constrói o documento OpenAPI 3.1.0 da Vértice Flow de forma pura e determinística,
 * a partir de `CONTRACT_ROUTES`, `ENDPOINT_ACCESS` e dos schemas Zod registrados.
 */
export function buildOpenApiDocument(): OpenApiDocument {
  const componentSchemas = buildComponentSchemas();
  const unsortedPaths: Record<string, OpenApiPathItem> = {};

  const routeEntries = Object.entries(CONTRACT_ROUTES) as Array<[ApiEndpointMethod, ContractRoute]>;

  for (const [methodName, route] of routeEntries) {
    const access = ENDPOINT_ACCESS[methodName];
    const httpMethod = route.method.toLowerCase() as OpenApiLowerHttpMethod;

    const parameters = [
      ...extractPathParameters(route.path),
      ...extractQueryParameters(route.querySchema, componentSchemas),
      ...extractHeaderParameters(route),
    ];

    const requestBody = buildRequestBody(route, componentSchemas);

    const operation: OpenApiOperation = {
      operationId: methodName,
      tags: [DOC_SECTION_TAGS[route.docSection] ?? route.docSection],
      security: access === "public" ? [] : [{ vt_session: [] }],
      ...(parameters.length > 0 ? { parameters } : {}),
      ...(requestBody !== undefined ? { requestBody } : {}),
      responses: buildResponses(route, componentSchemas),
      "x-vertice-access": access,
      ...(route.accessRefinement
        ? {
            "x-vertice-access-refinement": {
              by: route.accessRefinement.by,
              rules: Object.fromEntries(
                Object.keys(route.accessRefinement.rules)
                  .sort(compareCodePoint)
                  .map((key) => [key, [...route.accessRefinement!.rules[key]!]]),
              ),
            },
          }
        : {}),
      ...(route.module ? { "x-vertice-module": route.module } : {}),
      "x-vertice-org-header": route.orgHeader,
      "x-vertice-idempotent": route.idempotency,
      "x-vertice-if-match": route.ifMatch,
      "x-vertice-doc-section": route.docSection,
      ...(route.variants && route.variants.length > 0
        ? { "x-vertice-variants": mapVariants(route.variants) }
        : {}),
    };

    const existingPathItem = unsortedPaths[route.path] ?? {};
    if (existingPathItem[httpMethod]) {
      throw new Error(
        `Colisão de operação OpenAPI em ${route.method} ${route.path} (${methodName}).`,
      );
    }
    existingPathItem[httpMethod] = operation;
    unsortedPaths[route.path] = existingPathItem;
  }

  const paths: Record<string, OpenApiPathItem> = {};
  for (const pathKey of Object.keys(unsortedPaths).sort(compareCodePoint)) {
    const rawItem = unsortedPaths[pathKey];
    if (!rawItem) continue;
    const orderedItem: OpenApiPathItem = {};
    for (const httpMethod of HTTP_METHOD_ORDER) {
      const op = rawItem[httpMethod];
      if (op) {
        orderedItem[httpMethod] = op;
      }
    }
    paths[pathKey] = orderedItem;
  }

  const orderedComponentSchemas: Record<string, OpenApiJsonSchema> = {};
  for (const schemaName of Object.keys(componentSchemas).sort(compareCodePoint)) {
    const schemaObj = componentSchemas[schemaName];
    if (schemaObj) {
      orderedComponentSchemas[schemaName] = schemaObj;
    }
  }

  return {
    openapi: "3.1.0",
    jsonSchemaDialect: JSON_SCHEMA_DRAFT_2020_12,
    info: {
      title: "Vértice Flow API",
      version: "1.0.0-draft",
    },
    servers: [{ url: "/api/v1" }],
    "x-vertice-permission-keys": [...ALL_PERMISSION_KEYS],
    paths,
    components: {
      securitySchemes: {
        vt_session: {
          type: "apiKey",
          in: "cookie",
          name: "vt_session",
          description:
            "Cookie de sessão autenticada (HttpOnly, Secure, SameSite=Lax, Path=/). Emitido por login, verifyMfaChallenge, acceptInvite e callback de SSO; removido por logout.",
        },
      },
      schemas: orderedComponentSchemas,
    },
  };
}

export function serializeOpenApiDocument(doc: OpenApiDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}
