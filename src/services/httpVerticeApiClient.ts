import type * as z from "zod";
import { ALL_API_ERROR_CODES } from "@/domain/errorCatalog";
import { isValidIdempotencyKey } from "@/domain/idempotency";
import { isValidHttpsUrl } from "@/domain/sso";
import { readCookie } from "@/lib/cookies";
import {
  VerticeApiError,
  type AcceptInviteRequest,
  type AddAiProviderKeyRequest,
  type AgentEntity,
  type AgentFilter,
  type AgentPlaygroundMessage,
  type AgentSummary,
  type AgentVersionSnapshot,
  type AiFallbackPolicy,
  type AiKeyFormatValidationResult,
  type AiProviderConfig,
  type ApiErrorCode,
  type ApiErrorDetails,
  type Approval,
  type ApprovalFilter,
  type ApproveMcpToolChangeRequest,
  type AuditEvent,
  type AuditEventFilter,
  type AuthenticatedSession,
  type BlockingDependency,
  type CancelRunRequest,
  type CapacityRevisionRequest,
  type CompleteConnectionOAuthRequest,
  type ConfirmMfaEnrollmentRequest,
  type ConfirmMfaEnrollmentResult,
  type ConnectionTestResult,
  type ConnectionUsageLog,
  type ConnectorAvailability,
  type ConnectorCapability,
  type ConnectorConnection,
  type ConnectorDefinition,
  type CreateAgentRequest,
  type CreateCapacityRevisionRequest,
  type CreateConnectionRequest,
  type CreateMcpConnectionRequest,
  type CreateOrganizationRequest,
  type CreateWorkflowRequest,
  type CustomRoleEntity,
  type DecideApprovalRequest,
  type DeletionResult,
  type DepartmentEntity,
  type DisableMfaRequest,
  type DiscoverMcpServerRequest,
  type DiscoverSsoRequest,
  type EnabledPlatformModule,
  type EnvironmentVariable,
  type EscalateApprovalRequest,
  type ExternalOp,
  type FieldValidationError,
  type FileRef,
  type FreezeWindowEntity,
  type GovernanceBlockRule,
  type IVerticeApiClient,
  type InstalledTemplateResult,
  type InviteMemberRequest,
  type InviteTokenResolution,
  type LoginResult,
  type McpDomainAllowlistRule,
  type McpServerDiscoveryResult,
  type MemberActivitySummary,
  type MfaEnrollment,
  type NavigationCounts,
  type NodeTestResult,
  type NotificationItem,
  type NotificationPreferences,
  type OAuthInitiationResult,
  type OrgSecuritySettings,
  type OrganizationEntitlements,
  type OrganizationMember,
  type OrganizationSummary,
  type OrganizationUsageSummary,
  type OperationsOverview,
  type OverviewFilter,
  type PageRequest,
  type PaginatedResponse,
  type PatchDraftRequest,
  type PlatformAdminDetails,
  type PlatformOverviewMetrics,
  type QuarantineFilter,
  type QuarantineRecord,
  type QuotaMetricKey,
  type ReconcileExternalOpRequest,
  type ReconcileRequest,
  type ResolveQuarantineRequest,
  type RetryRunRequest,
  type RotateWebhookSecretRequest,
  type RotatedWebhookSecret,
  type RunDetail,
  type RunEvent,
  type RunFilter,
  type RunSummary,
  type SaveAiFallbackPolicyRequest,
  type SaveOrgSecuritySettingsRequest,
  type SessionState,
  type SsoDiscoveryResult,
  type StartRunRequest,
  type StartSsoRequest,
  type StartSsoResult,
  type SupportTicket,
  type TeamEntity,
  type TemplateItem,
  type TemplateKind,
  type TemplateSegment,
  type TestConnectionRequest,
  type TransitionWorkflowStatusRequest,
  type UpdateAgentRequest,
  type UpdateConnectionRequest,
  type UpdateMcpToolPoliciesRequest,
  type UpdateMemberRequest,
  type UpdateMyProfileRequest,
  type UpdateOrganizationAdminRequest,
  type UpdateOrganizationEntitlementsRequest,
  type UploadFileRequest,
  type UpsertAiProviderRequest,
  type UpsertCustomHttpOperationRequest,
  type UpsertDepartmentRequest,
  type UpsertFreezeWindowRequest,
  type UpsertMcpDomainRuleRequest,
  type UpsertRoleRequest,
  type UpsertTeamRequest,
  type UpsertVariableRequest,
  type UserProfile,
  type ValidationReport,
  type VariableEnvironment,
  type VerifyMfaChallengeRequest,
  type WorkflowDetail,
  type WorkflowFilter,
  type WorkflowGraph,
  type WorkflowSummary,
  type WorkflowTriggers,
  type WorkflowVersionRecord,
  type WorkflowVersionSummary,
} from "@/types/verticeApi";
import { CONTRACT_ROUTES } from "./contractRoutes";

const DEFAULT_HTTP_TIMEOUT_MS = 30_000;
const API_V1_PREFIX = "/api/v1";
const CSRF_COOKIE_NAME = "vt_csrf";

export interface HttpVerticeApiClientOptions {
  /** URL base do backend FastAPI (ex.: `http://localhost:8000`). Vazio = mesma origem. */
  baseUrl?: string;
  /** Timeout padrão por requisição em milissegundos (padrão: 30_000 ms). */
  timeoutMs?: number;
  /** Implementação de `fetch` injetável (padrão: `globalThis.fetch`). */
  fetchImpl?: typeof fetch;
  /** Provedor dinâmico do `X-Organization-Id` ativo (opcional; o cliente também rastreia pela sessão). */
  getOrganizationId?: () => string | null | undefined;
}

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

type QueryParamValue = string | number | boolean | null | undefined;

interface HttpRequestOptions<T = unknown> {
  method: HttpMethod;
  path: string;
  query?: Record<string, QueryParamValue>;
  body?: unknown;
  /** Envia `X-Organization-Id` quando conhecido (padrão: `true`). */
  includeOrgHeader?: boolean;
  /** Exige chave de idempotência explícita e válida proveniente do DTO (falha 422 antes do `fetch`). */
  enforceIdempotency?: boolean;
  /** Chave de idempotência explícita proveniente do DTO (espelhada no header `Idempotency-Key`). */
  idempotencyKey?: string;
  /** Revisão esperada para cabeçalho `If-Match` (controle otimista). */
  expectedRevision?: number;
  /** Sinal externo opcional para cancelamento explícito. */
  signal?: AbortSignal;
  /** Override de timeout para a requisição atual. */
  timeoutMs?: number;
  /** Indica resposta sem corpo esperado (ex.: 204 No Content). */
  expectVoid?: boolean;
  /** Schema Zod opcional para validação em runtime dos parâmetros de query em DEV/test. */
  querySchema?: z.ZodType;
  /** Schema Zod opcional para validação em runtime do payload de requisição em DEV/test. */
  requestSchema?: z.ZodType;
  /** Payload alternativo validado contra `requestSchema` quando `body` é `FormData` (multipart). */
  requestValidationPayload?: unknown;
  /** Schema Zod opcional para validação em runtime da resposta JSON. */
  schema?: z.ZodType<T>;
}

const STATE_CHANGING_METHODS: ReadonlySet<HttpMethod> = new Set<HttpMethod>([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

const KNOWN_ERROR_CODES: ReadonlySet<ApiErrorCode> = new Set<ApiErrorCode>(ALL_API_ERROR_CODES);

/**
 * Tolerância documentada (LV-60): caso o servidor envie o código legado `"VALIDATION_FAILED"`,
 * o cliente HTTP o normaliza para o código canônico `"VALIDATION_ERROR"`.
 */
const LEGACY_ERROR_CODE_ALIASES: Readonly<Record<string, ApiErrorCode>> = {
  VALIDATION_FAILED: "VALIDATION_ERROR",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeBaseUrl(raw?: string): string {
  if (!raw) return "";
  return raw.trim().replace(/\/+$/, "");
}

function encodeSegment(segment: string): string {
  return encodeURIComponent(segment);
}

function buildPageQuery(page?: PageRequest): Record<string, QueryParamValue> {
  if (!page) return {};
  return {
    cursor: page.cursor,
    limit: page.limit,
    search: page.search,
  };
}

function stripUndefinedQueryParams(
  query: Record<string, QueryParamValue> | undefined,
): Record<string, Exclude<QueryParamValue, undefined>> {
  if (!query) return {};
  const cleaned: Record<string, Exclude<QueryParamValue, undefined>> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function mapStatusToErrorCode(status: number): ApiErrorCode {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 408) return "TIMEOUT_ERROR";
  if (status === 409) return "INVALID_STATE";
  if (status === 413) return "PAYLOAD_TOO_LARGE";
  if (status === 415) return "UNSUPPORTED_MEDIA_TYPE";
  if (status === 422) return "VALIDATION_ERROR";
  if (status === 423) return "ACCOUNT_LOCKED";
  if (status === 429) return "RATE_LIMITED";
  if (status === 503) return "SERVICE_UNAVAILABLE";
  if (status >= 500) return "INTERNAL_ERROR";
  return "INVALID_STATE";
}

function defaultMessageForStatus(status: number): string {
  if (status === 401) return "Sua sessão expirou. Faça login novamente para continuar.";
  if (status === 403) return "Você não tem permissão para executar esta operação.";
  if (status === 404) return "Recurso não encontrado na organização ativa.";
  if (status === 408) return "A requisição excedeu o tempo limite. Tente novamente.";
  if (status === 409) return "A operação não pôde ser concluída no estado atual do recurso.";
  if (status === 413) return "O arquivo ou payload excede o tamanho máximo permitido.";
  if (status === 415) return "Tipo de arquivo ou formato de conteúdo não suportado.";
  if (status === 422) return "Alguns campos precisam de correção antes de continuar.";
  if (status === 423)
    return "Conta temporariamente bloqueada devido a múltiplas tentativas inválidas.";
  if (status === 429) return "Muitas requisições em sequência. Aguarde alguns instantes.";
  if (status === 503) return "Serviço temporariamente indisponível. Tente novamente em instantes.";
  if (status >= 500) return "Erro interno ao processar a solicitação no servidor da Vértice.";
  return `Falha na requisição HTTP (${status}).`;
}

function parseFieldValidationErrors(raw: unknown): FieldValidationError[] {
  if (!Array.isArray(raw)) return [];
  const parsed: FieldValidationError[] = [];

  for (const item of raw) {
    if (!isRecord(item)) continue;

    // Formato canônico Vértice: { field, message, code? }
    if (typeof item["field"] === "string" && typeof item["message"] === "string") {
      const entry: FieldValidationError = {
        field: item["field"],
        message: item["message"],
        ...(typeof item["code"] === "string" ? { code: item["code"] } : {}),
      };
      parsed.push(entry);
      continue;
    }

    // Formato nativo FastAPI / Pydantic v2: { loc: ["body", "campo"], msg: "...", type: "..." }
    if (Array.isArray(item["loc"]) && typeof item["msg"] === "string") {
      const locParts = item["loc"]
        .map((part) => String(part))
        .filter(
          (part, idx) => !(idx === 0 && (part === "body" || part === "query" || part === "path")),
        );
      const field = locParts.length > 0 ? locParts.join(".") : "form";
      const entry: FieldValidationError = {
        field,
        message: item["msg"],
        ...(typeof item["type"] === "string" ? { code: item["type"] } : {}),
      };
      parsed.push(entry);
    }
  }

  return parsed;
}

function parseBlockingDependencies(raw: unknown): BlockingDependency[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parsed: BlockingDependency[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item["id"] === "string" &&
      typeof item["label"] === "string" &&
      typeof item["type"] === "string"
    ) {
      parsed.push({
        id: item["id"],
        label: item["label"],
        type: item["type"],
      });
    }
  }
  return parsed;
}

function parseRetryAfterSeconds(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedMs)) {
    const diffSeconds = Math.ceil((parsedMs - Date.now()) / 1000);
    return Math.max(0, diffSeconds);
  }

  return undefined;
}

const VALID_GOVERNANCE_RULES: ReadonlySet<GovernanceBlockRule> = new Set<GovernanceBlockRule>([
  "approval_ceiling",
  "sod",
  "freeze_window",
]);

const VALID_QUOTA_KEYS: ReadonlySet<QuotaMetricKey> = new Set<QuotaMetricKey>([
  "monthly_runs",
  "active_flows",
  "active_agents",
  "monthly_ai_budget",
]);

const VALID_PLATFORM_MODULES: ReadonlySet<EnabledPlatformModule> = new Set<EnabledPlatformModule>([
  "core_governance",
  "enterprise_security_sso",
  "freeze_windows_sod",
  "on_prem_gateway",
  "mcp_connectors",
]);

function parseGovernanceRule(raw: unknown): GovernanceBlockRule | undefined {
  if (typeof raw === "string" && VALID_GOVERNANCE_RULES.has(raw as GovernanceBlockRule)) {
    return raw as GovernanceBlockRule;
  }
  return undefined;
}

function parseQuotaKey(raw: unknown): QuotaMetricKey | undefined {
  if (typeof raw === "string" && VALID_QUOTA_KEYS.has(raw as QuotaMetricKey)) {
    return raw as QuotaMetricKey;
  }
  return undefined;
}

function parsePlatformModule(raw: unknown): EnabledPlatformModule | undefined {
  if (typeof raw === "string" && VALID_PLATFORM_MODULES.has(raw as EnabledPlatformModule)) {
    return raw as EnabledPlatformModule;
  }
  return undefined;
}

function parseErrorDetails(raw: unknown): ApiErrorDetails | undefined {
  if (!isRecord(raw)) return undefined;
  const blockingDependencies = parseBlockingDependencies(raw["blocking_dependencies"]);
  const rawRetryAfter = raw["retry_after_seconds"];
  const retryAfterSeconds =
    typeof rawRetryAfter === "number" && Number.isFinite(rawRetryAfter) && rawRetryAfter >= 0
      ? Math.ceil(rawRetryAfter)
      : undefined;
  const rule = parseGovernanceRule(raw["rule"]);
  const rawCeiling = raw["ceiling_cents"];
  const ceilingCents =
    typeof rawCeiling === "number" && Number.isInteger(rawCeiling) && rawCeiling >= 0
      ? rawCeiling
      : undefined;
  const rawFreezeWindowId = raw["freeze_window_id"];
  const freezeWindowId =
    typeof rawFreezeWindowId === "string" && rawFreezeWindowId.trim()
      ? rawFreezeWindowId.trim()
      : undefined;
  const rawFreezeWindowEndsAt = raw["freeze_window_ends_at"];
  const freezeWindowEndsAt =
    typeof rawFreezeWindowEndsAt === "string" && rawFreezeWindowEndsAt.trim()
      ? rawFreezeWindowEndsAt.trim()
      : undefined;
  const quota = parseQuotaKey(raw["quota"]);
  const rawLimit = raw["limit"];
  const limit =
    typeof rawLimit === "number" && Number.isInteger(rawLimit) && rawLimit >= 0
      ? rawLimit
      : undefined;
  const rawUsed = raw["used"];
  const used =
    typeof rawUsed === "number" && Number.isInteger(rawUsed) && rawUsed >= 0 ? rawUsed : undefined;
  const moduleName = parsePlatformModule(raw["module"]);

  if (
    blockingDependencies === undefined &&
    retryAfterSeconds === undefined &&
    rule === undefined &&
    ceilingCents === undefined &&
    freezeWindowId === undefined &&
    freezeWindowEndsAt === undefined &&
    quota === undefined &&
    limit === undefined &&
    used === undefined &&
    moduleName === undefined
  ) {
    return undefined;
  }

  return {
    ...(blockingDependencies !== undefined ? { blocking_dependencies: blockingDependencies } : {}),
    ...(retryAfterSeconds !== undefined ? { retry_after_seconds: retryAfterSeconds } : {}),
    ...(rule !== undefined ? { rule } : {}),
    ...(ceilingCents !== undefined ? { ceiling_cents: ceilingCents } : {}),
    ...(freezeWindowId !== undefined ? { freeze_window_id: freezeWindowId } : {}),
    ...(freezeWindowEndsAt !== undefined ? { freeze_window_ends_at: freezeWindowEndsAt } : {}),
    ...(quota !== undefined ? { quota } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(used !== undefined ? { used } : {}),
    ...(moduleName !== undefined ? { module: moduleName } : {}),
  };
}

function parseErrorCode(candidate: unknown, status: number): ApiErrorCode {
  if (typeof candidate === "string") {
    const upper = candidate.trim().toUpperCase();
    const aliased = LEGACY_ERROR_CODE_ALIASES[upper];
    if (aliased !== undefined) {
      return aliased;
    }
    if (KNOWN_ERROR_CODES.has(upper as ApiErrorCode)) {
      return upper as ApiErrorCode;
    }
  }
  return mapStatusToErrorCode(status);
}

/**
 * Converte uma resposta HTTP não-2xx do backend FastAPI em `VerticeApiError` normalizado
 * com `status`, `code`, `message`, `request_id` e `field_errors` / `fieldErrors`.
 */
export async function normalizeHttpErrorResponse(response: Response): Promise<VerticeApiError> {
  const status = response.status;
  const headerRequestId =
    response.headers.get("x-request-id") ?? response.headers.get("X-Request-Id") ?? undefined;

  let rawBody: unknown = null;
  let plainText = "";

  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      rawBody = (await response.json()) as unknown;
    } else {
      plainText = (await response.text()).trim();
      if (plainText.startsWith("{") || plainText.startsWith("[")) {
        try {
          rawBody = JSON.parse(plainText) as unknown;
        } catch {
          // Mantém plainText como fallback textual
        }
      }
    }
  } catch {
    // Corpo vazio ou ilegível; cai no fallback de status
  }

  let codeCandidate: unknown;
  let messageCandidate: string | undefined;
  let requestId: string | undefined = headerRequestId;
  let fieldErrors: FieldValidationError[] = [];
  let errorDetails: ApiErrorDetails | undefined;

  if (isRecord(rawBody)) {
    const detail = rawBody["detail"];
    const source = isRecord(detail) ? detail : rawBody;

    codeCandidate = source["code"] ?? rawBody["code"];

    if (typeof source["message"] === "string" && source["message"].trim()) {
      messageCandidate = source["message"].trim();
    } else if (typeof rawBody["message"] === "string" && rawBody["message"].trim()) {
      messageCandidate = rawBody["message"].trim();
    } else if (typeof detail === "string" && detail.trim()) {
      messageCandidate = detail.trim();
    }

    if (typeof source["request_id"] === "string" && source["request_id"].trim()) {
      requestId = source["request_id"].trim();
    } else if (typeof rawBody["request_id"] === "string" && rawBody["request_id"].trim()) {
      requestId = rawBody["request_id"].trim();
    }

    const rawFieldErrors =
      source["field_errors"] ??
      source["fieldErrors"] ??
      rawBody["field_errors"] ??
      rawBody["fieldErrors"] ??
      (Array.isArray(detail) ? detail : undefined);

    fieldErrors = parseFieldValidationErrors(rawFieldErrors);
    errorDetails = parseErrorDetails(source["details"] ?? rawBody["details"]);
  } else if (plainText) {
    messageCandidate = plainText;
  }

  if (status === 423 || status === 429 || status === 503) {
    const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get("retry-after"));
    if (retryAfterSeconds !== undefined) {
      errorDetails = {
        ...(errorDetails ?? {}),
        retry_after_seconds: retryAfterSeconds,
      };
    }
  }

  const code = parseErrorCode(codeCandidate, status);
  const message = messageCandidate ?? defaultMessageForStatus(status);

  return new VerticeApiError(code, status, message, fieldErrors, requestId, errorDetails);
}

/**
 * Adaptador HTTP tipado de produção para o backend FastAPI da Vértice (`IVerticeApiClient`).
 * - Utiliza exclusivamente `fetch` nativo (zero bibliotecas HTTP adicionais, zero `any`).
 * - Autenticação via cookies `HttpOnly` (`credentials: 'include'`).
 * - Isolamento multi-tenant automático via cabeçalho `X-Organization-Id`.
 * - Idempotência explícita (`Idempotency-Key` vinda do DTO) em mutações críticas e `If-Match` em revisões otimistas.
 */
export class HttpVerticeApiClient implements IVerticeApiClient {
  public readonly isMockMode = false;

  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly getOrganizationIdFn: (() => string | null | undefined) | undefined;
  private activeOrganizationId: string | null = null;

  constructor(options: HttpVerticeApiClientOptions = {}) {
    const envBaseUrl =
      typeof import.meta.env["VITE_API_BASE_URL"] === "string"
        ? import.meta.env["VITE_API_BASE_URL"]
        : "";
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? envBaseUrl);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.getOrganizationIdFn = options.getOrganizationId;
  }

  /** Atualiza manualmente o `X-Organization-Id` ativo enviado nas requisições subsequentes. */
  public setActiveOrganizationId(orgId: string | null): void {
    this.activeOrganizationId = orgId && orgId.trim() ? orgId.trim() : null;
  }

  /** Retorna o `X-Organization-Id` atualmente resolvido pelo adaptador. */
  public getActiveOrganizationId(): string | null {
    const dynamicOrg = this.getOrganizationIdFn?.();
    if (dynamicOrg && dynamicOrg.trim()) return dynamicOrg.trim();
    return this.activeOrganizationId;
  }

  private syncOrgFromSession<T extends SessionState>(session: T): T {
    if (session.authenticated && session.active_organization?.id) {
      this.activeOrganizationId = session.active_organization.id;
    } else if (!session.authenticated) {
      this.activeOrganizationId = null;
    }
    return session;
  }

  private buildUrl(path: string, query?: Record<string, QueryParamValue>): string {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const fullPath = `${this.baseUrl}${API_V1_PREFIX}${normalizedPath}`;
    if (!query) return fullPath;

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      params.set(key, String(value));
    }

    const qs = params.toString();
    return qs ? `${fullPath}?${qs}` : fullPath;
  }

  private async request<T>(options: HttpRequestOptions<T>): Promise<T> {
    const url = this.buildUrl(options.path, options.query);
    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    if (options.body !== undefined && !isFormData) {
      headers["Content-Type"] = "application/json";
    }

    if (options.includeOrgHeader !== false) {
      const orgId = this.getActiveOrganizationId();
      if (orgId) {
        headers["X-Organization-Id"] = orgId;
      }
    }

    if (STATE_CHANGING_METHODS.has(options.method)) {
      const csrfToken = readCookie(CSRF_COOKIE_NAME);
      if (csrfToken) {
        headers["X-CSRF-Token"] = csrfToken;
      }
    }

    if (options.enforceIdempotency || options.idempotencyKey !== undefined) {
      const rawKey = typeof options.idempotencyKey === "string" ? options.idempotencyKey : "";
      if (!isValidIdempotencyKey(rawKey)) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
          422,
          "Chave de idempotência (idempotency_key) ausente ou em formato inválido.",
          [
            {
              field: "idempotency_key",
              message:
                "Informe uma chave de idempotência válida (16 a 128 caracteres em [A-Za-z0-9_-:.]).",
              code: "INVALID_IDEMPOTENCY_KEY",
            },
          ],
        );
      }
      headers["Idempotency-Key"] = rawKey;
    }

    if (options.expectedRevision !== undefined) {
      headers["If-Match"] = `"${options.expectedRevision}"`;
    }

    if (import.meta.env.DEV || import.meta.env.MODE === "test") {
      if (options.querySchema) {
        const cleanedQuery = stripUndefinedQueryParams(options.query);
        const parsedQuery = options.querySchema.safeParse(cleanedQuery);
        if (!parsedQuery.success) {
          console.error("[HttpVerticeApiClient] Parâmetros de query fora do contrato:", {
            method: options.method,
            path: options.path,
            issues: parsedQuery.error.issues,
          });
          throw new VerticeApiError(
            "VALIDATION_ERROR",
            422,
            "Parâmetros de query fora do contrato.",
          );
        }
      }

      if (options.requestSchema) {
        const payloadToValidate =
          options.requestValidationPayload !== undefined
            ? options.requestValidationPayload
            : options.body;
        const parsedRequest = options.requestSchema.safeParse(payloadToValidate);
        if (!parsedRequest.success) {
          console.error("[HttpVerticeApiClient] Payload de requisição fora do contrato:", {
            method: options.method,
            path: options.path,
            issues: parsedRequest.error.issues,
          });
          throw new VerticeApiError(
            "VALIDATION_ERROR",
            422,
            "Payload de requisição fora do contrato.",
          );
        }
      }
    }

    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? this.timeoutMs;
    let timedOut = false;

    const onExternalAbort = () => {
      controller.abort();
    };

    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    const timeoutHandle =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

    const init: RequestInit = {
      method: options.method,
      credentials: "include",
      headers,
      signal: controller.signal,
      ...(options.body !== undefined
        ? { body: isFormData ? (options.body as FormData) : JSON.stringify(options.body) }
        : {}),
    };

    try {
      const response = await this.fetchImpl(url, init);

      if (!response.ok) {
        throw await normalizeHttpErrorResponse(response);
      }

      if (options.expectVoid || response.status === 204 || response.status === 205) {
        return undefined as T;
      }

      const text = await response.text();
      if (!text.trim()) {
        if (options.schema) {
          const emptyParsed = options.schema.safeParse(undefined);
          if (!emptyParsed.success) {
            if (!import.meta.env.PROD) {
              console.error("[HttpVerticeApiClient] Resposta vazia fora do contrato:", {
                method: options.method,
                path: options.path,
                issues: emptyParsed.error.issues,
              });
            }
            throw new VerticeApiError("INTERNAL_ERROR", 502, "Resposta da API fora do contrato.");
          }
          return emptyParsed.data;
        }
        return undefined as T;
      }

      const payload = JSON.parse(text) as unknown;
      if (options.schema) {
        const parsed = options.schema.safeParse(payload);
        if (!parsed.success) {
          if (!import.meta.env.PROD) {
            console.error("[HttpVerticeApiClient] Resposta da API fora do contrato:", {
              method: options.method,
              path: options.path,
              issues: parsed.error.issues,
            });
          }
          throw new VerticeApiError("INTERNAL_ERROR", 502, "Resposta da API fora do contrato.");
        }
        return parsed.data;
      }

      return payload as T;
    } catch (error: unknown) {
      if (error instanceof VerticeApiError) {
        throw error;
      }

      if (timedOut) {
        throw new VerticeApiError(
          "TIMEOUT_ERROR",
          408,
          "A requisição excedeu o tempo limite. Tente novamente.",
        );
      }

      if (error instanceof DOMException && error.name === "AbortError") {
        throw new VerticeApiError(
          "TIMEOUT_ERROR",
          408,
          "A requisição foi cancelada antes de concluir.",
        );
      }

      throw new VerticeApiError(
        "NETWORK_ERROR",
        0,
        "Não foi possível conectar ao servidor da Vértice. Verifique sua conexão e tente novamente.",
      );
    } finally {
      if (timeoutHandle !== null) {
        clearTimeout(timeoutHandle);
      }
      if (options.signal) {
        options.signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }

  /* ── Sessão, Conta Pessoal, MFA, SSO & Multi-Tenant (22 endpoints) ─────── */

  async getSession(): Promise<SessionState> {
    const session = await this.request<SessionState>({
      method: "GET",
      path: "/session",
      schema: CONTRACT_ROUTES.getSession.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  async renewSession(): Promise<AuthenticatedSession> {
    const session = await this.request<AuthenticatedSession>({
      method: "POST",
      path: "/auth/session/renew",
      schema: CONTRACT_ROUTES.renewSession.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  async switchOrganization(orgId: string): Promise<SessionState> {
    const session = await this.request<SessionState>({
      method: "POST",
      path: "/session/organization",
      body: { organization_id: orgId },
      requestSchema: CONTRACT_ROUTES.switchOrganization.requestSchema,
      schema: CONTRACT_ROUTES.switchOrganization.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  async enterCeoSupportMode(orgId: string, reason: string): Promise<SessionState> {
    const session = await this.request<SessionState>({
      method: "POST",
      path: "/session/support-mode",
      body: { organization_id: orgId, reason },
      requestSchema: CONTRACT_ROUTES.enterCeoSupportMode.requestSchema,
      schema: CONTRACT_ROUTES.enterCeoSupportMode.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  async exitCeoSupportMode(): Promise<SessionState> {
    const session = await this.request<SessionState>({
      method: "DELETE",
      path: "/session/support-mode",
      schema: CONTRACT_ROUTES.exitCeoSupportMode.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  async login(email: string, password: string): Promise<LoginResult> {
    const result = await this.request<LoginResult>({
      method: "POST",
      path: "/auth/login",
      includeOrgHeader: false,
      body: { email, password },
      requestSchema: CONTRACT_ROUTES.login.requestSchema,
      schema: CONTRACT_ROUTES.login.responseSchema,
    });
    if (result.status === "authenticated" || result.status === "mfa_enrollment_required") {
      this.syncOrgFromSession(result.session);
    }
    return result;
  }

  async verifyMfaChallenge(req: VerifyMfaChallengeRequest): Promise<AuthenticatedSession> {
    const session = await this.request<AuthenticatedSession>({
      method: "POST",
      path: "/auth/mfa/verify",
      includeOrgHeader: false,
      body: { challenge_id: req.challenge_id, code: req.code },
      requestSchema: CONTRACT_ROUTES.verifyMfaChallenge.requestSchema,
      schema: CONTRACT_ROUTES.verifyMfaChallenge.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  async discoverSso(req: DiscoverSsoRequest): Promise<SsoDiscoveryResult> {
    return this.request<SsoDiscoveryResult>({
      method: "POST",
      path: "/auth/sso/discover",
      includeOrgHeader: false,
      body: { email: req.email },
      requestSchema: CONTRACT_ROUTES.discoverSso.requestSchema,
      schema: CONTRACT_ROUTES.discoverSso.responseSchema,
    });
  }

  async startSso(req: StartSsoRequest): Promise<StartSsoResult> {
    const body: { email: string; redirect?: string } = { email: req.email };
    if (req.redirect !== undefined) {
      body.redirect = req.redirect;
    }
    const result = await this.request<StartSsoResult>({
      method: "POST",
      path: "/auth/sso/start",
      includeOrgHeader: false,
      body,
      requestSchema: CONTRACT_ROUTES.startSso.requestSchema,
      schema: CONTRACT_ROUTES.startSso.responseSchema,
    });
    if (!isValidHttpsUrl(result.authorization_url)) {
      throw new VerticeApiError(
        "INTERNAL_ERROR",
        502,
        "URL de autorização SSO inválida: somente endereços HTTPS são permitidos.",
      );
    }
    return result;
  }

  async logout(): Promise<SessionState> {
    const session = await this.request<SessionState>({
      method: "POST",
      path: "/auth/logout",
      schema: CONTRACT_ROUTES.logout.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  requestPasswordReset(email: string): Promise<void> {
    return this.request<void>({
      method: "POST",
      path: "/auth/password-reset",
      includeOrgHeader: false,
      expectVoid: true,
      body: { email },
      requestSchema: CONTRACT_ROUTES.requestPasswordReset.requestSchema,
      schema: CONTRACT_ROUTES.requestPasswordReset.responseSchema,
    });
  }

  confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    return this.request<void>({
      method: "POST",
      path: "/auth/password-reset/confirm",
      includeOrgHeader: false,
      expectVoid: true,
      body: { token, new_password: newPassword },
      requestSchema: CONTRACT_ROUTES.confirmPasswordReset.requestSchema,
      schema: CONTRACT_ROUTES.confirmPasswordReset.responseSchema,
    });
  }

  resolveInviteToken(token: string): Promise<InviteTokenResolution> {
    return this.request<InviteTokenResolution>({
      method: "GET",
      path: `/auth/invites/${encodeSegment(token)}`,
      includeOrgHeader: false,
      schema: CONTRACT_ROUTES.resolveInviteToken.responseSchema,
    });
  }

  async acceptInvite(token: string, req: AcceptInviteRequest): Promise<SessionState> {
    const session = await this.request<SessionState>({
      method: "POST",
      path: `/auth/invites/${encodeSegment(token)}/accept`,
      includeOrgHeader: false,
      body: req,
      requestSchema: CONTRACT_ROUTES.acceptInvite.requestSchema,
      schema: CONTRACT_ROUTES.acceptInvite.responseSchema,
    });
    return this.syncOrgFromSession(session);
  }

  getMyProfile(): Promise<UserProfile> {
    return this.request<UserProfile>({
      method: "GET",
      path: "/me/profile",
      schema: CONTRACT_ROUTES.getMyProfile.responseSchema,
    });
  }

  updateMyProfile(req: UpdateMyProfileRequest): Promise<UserProfile> {
    return this.request<UserProfile>({
      method: "PATCH",
      path: "/me/profile",
      body: req,
      requestSchema: CONTRACT_ROUTES.updateMyProfile.requestSchema,
      schema: CONTRACT_ROUTES.updateMyProfile.responseSchema,
    });
  }

  startMfaEnrollment(): Promise<MfaEnrollment> {
    return this.request<MfaEnrollment>({
      method: "POST",
      path: "/me/mfa/enrollment",
      schema: CONTRACT_ROUTES.startMfaEnrollment.responseSchema,
    });
  }

  confirmMfaEnrollment(req: ConfirmMfaEnrollmentRequest): Promise<ConfirmMfaEnrollmentResult> {
    return this.request<ConfirmMfaEnrollmentResult>({
      method: "POST",
      path: "/me/mfa/enrollment/confirm",
      body: { code: req.code },
      requestSchema: CONTRACT_ROUTES.confirmMfaEnrollment.requestSchema,
      schema: CONTRACT_ROUTES.confirmMfaEnrollment.responseSchema,
    });
  }

  disableMfa(req: DisableMfaRequest): Promise<UserProfile> {
    return this.request<UserProfile>({
      method: "POST",
      path: "/me/mfa/disable",
      body: { code: req.code },
      requestSchema: CONTRACT_ROUTES.disableMfa.requestSchema,
      schema: CONTRACT_ROUTES.disableMfa.responseSchema,
    });
  }

  getNotificationPreferences(): Promise<NotificationPreferences> {
    return this.request<NotificationPreferences>({
      method: "GET",
      path: "/me/notification-preferences",
      schema: CONTRACT_ROUTES.getNotificationPreferences.responseSchema,
    });
  }

  updateNotificationPreferences(req: NotificationPreferences): Promise<NotificationPreferences> {
    return this.request<NotificationPreferences>({
      method: "PUT",
      path: "/me/notification-preferences",
      body: req,
      requestSchema: CONTRACT_ROUTES.updateNotificationPreferences.requestSchema,
      schema: CONTRACT_ROUTES.updateNotificationPreferences.responseSchema,
    });
  }

  listOrganizations(): Promise<OrganizationSummary[]> {
    return this.request<OrganizationSummary[]>({
      method: "GET",
      path: "/organizations",
      schema: CONTRACT_ROUTES.listOrganizations.responseSchema,
    });
  }

  /* ── Automações / Workflows (10 endpoints) ─────────────────────────────── */

  listWorkflows(filter?: WorkflowFilter): Promise<PaginatedResponse<WorkflowSummary>> {
    return this.request<PaginatedResponse<WorkflowSummary>>({
      method: "GET",
      path: "/workflows",
      query: {
        ...buildPageQuery(filter),
        status: filter?.status,
        department: filter?.department,
      },
      querySchema: CONTRACT_ROUTES.listWorkflows.querySchema,
      schema: CONTRACT_ROUTES.listWorkflows.responseSchema,
    });
  }

  getWorkflow(id: string): Promise<WorkflowDetail> {
    return this.request<WorkflowDetail>({
      method: "GET",
      path: `/workflows/${encodeSegment(id)}`,
      schema: CONTRACT_ROUTES.getWorkflow.responseSchema,
    });
  }

  createWorkflow(req: CreateWorkflowRequest): Promise<WorkflowDetail> {
    return this.request<WorkflowDetail>({
      method: "POST",
      path: "/workflows",
      body: req,
      requestSchema: CONTRACT_ROUTES.createWorkflow.requestSchema,
      schema: CONTRACT_ROUTES.createWorkflow.responseSchema,
    });
  }

  duplicateWorkflow(id: string): Promise<WorkflowDetail> {
    return this.request<WorkflowDetail>({
      method: "POST",
      path: `/workflows/${encodeSegment(id)}/duplicate`,
      schema: CONTRACT_ROUTES.duplicateWorkflow.responseSchema,
    });
  }

  patchWorkflowDraft(id: string, req: PatchDraftRequest): Promise<WorkflowDetail> {
    return this.request<WorkflowDetail>({
      method: "PATCH",
      path: `/workflows/${encodeSegment(id)}/draft`,
      expectedRevision: req.expected_revision,
      body: req,
      requestSchema: CONTRACT_ROUTES.patchWorkflowDraft.requestSchema,
      schema: CONTRACT_ROUTES.patchWorkflowDraft.responseSchema,
    });
  }

  transitionWorkflowStatus(
    id: string,
    req: TransitionWorkflowStatusRequest,
  ): Promise<WorkflowDetail> {
    return this.request<WorkflowDetail>({
      method: "POST",
      path: `/workflows/${encodeSegment(id)}/status`,
      expectedRevision: req.expected_revision,
      body: req,
      requestSchema: CONTRACT_ROUTES.transitionWorkflowStatus.requestSchema,
      schema: CONTRACT_ROUTES.transitionWorkflowStatus.responseSchema,
    });
  }

  validateWorkflow(id: string, draftGraph?: WorkflowGraph): Promise<ValidationReport> {
    return this.request<ValidationReport>({
      method: "POST",
      path: `/workflows/${encodeSegment(id)}/validate`,
      body: draftGraph ? { draft_graph: draftGraph } : {},
      requestSchema: CONTRACT_ROUTES.validateWorkflow.requestSchema,
      schema: CONTRACT_ROUTES.validateWorkflow.responseSchema,
    });
  }

  listWorkflowVersions(
    id: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<WorkflowVersionSummary>> {
    return this.request<PaginatedResponse<WorkflowVersionSummary>>({
      method: "GET",
      path: `/workflows/${encodeSegment(id)}/versions`,
      query: buildPageQuery(page),
      querySchema: CONTRACT_ROUTES.listWorkflowVersions.querySchema,
      schema: CONTRACT_ROUTES.listWorkflowVersions.responseSchema,
    });
  }

  getWorkflowVersion(id: string, revision: number): Promise<WorkflowVersionRecord> {
    return this.request<WorkflowVersionRecord>({
      method: "GET",
      path: `/workflows/${encodeSegment(id)}/versions/${revision}`,
      schema: CONTRACT_ROUTES.getWorkflowVersion.responseSchema,
    });
  }

  restoreWorkflowVersion(
    id: string,
    revision: number,
    expectedRevision: number,
  ): Promise<WorkflowDetail> {
    return this.request<WorkflowDetail>({
      method: "POST",
      path: `/workflows/${encodeSegment(id)}/versions/${revision}/restore`,
      expectedRevision,
      body: { expected_revision: expectedRevision },
      requestSchema: CONTRACT_ROUTES.restoreWorkflowVersion.requestSchema,
      schema: CONTRACT_ROUTES.restoreWorkflowVersion.responseSchema,
    });
  }

  testWorkflowNode(
    workflowId: string,
    nodeId: string,
    draftGraph: WorkflowGraph,
  ): Promise<NodeTestResult> {
    return this.request<NodeTestResult>({
      method: "POST",
      path: `/workflows/${encodeSegment(workflowId)}/nodes/${encodeSegment(nodeId)}/test`,
      body: { draft_graph: draftGraph },
      requestSchema: CONTRACT_ROUTES.testWorkflowNode.requestSchema,
      schema: CONTRACT_ROUTES.testWorkflowNode.responseSchema,
    });
  }

  getWorkflowTriggers(id: string): Promise<WorkflowTriggers> {
    return this.request<WorkflowTriggers>({
      method: "GET",
      path: `/workflows/${encodeSegment(id)}/triggers`,
      schema: CONTRACT_ROUTES.getWorkflowTriggers.responseSchema,
    });
  }

  rotateWebhookSecret(id: string, req: RotateWebhookSecretRequest): Promise<RotatedWebhookSecret> {
    return this.request<RotatedWebhookSecret>({
      method: "POST",
      path: `/workflows/${encodeSegment(id)}/triggers/webhook/rotate-secret`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.rotateWebhookSecret.requestSchema,
      schema: CONTRACT_ROUTES.rotateWebhookSecret.responseSchema,
    });
  }

  deleteWorkflow(workflowId: string): Promise<DeletionResult> {
    return this.request<DeletionResult>({
      method: "DELETE",
      path: `/workflows/${encodeSegment(workflowId)}`,
      schema: CONTRACT_ROUTES.deleteWorkflow.responseSchema,
    });
  }

  /* ── Execuções, Aprovações, Quarentena e Reconciliação (15 endpoints) ──── */

  listRuns(filter?: RunFilter): Promise<PaginatedResponse<RunSummary>> {
    return this.request<PaginatedResponse<RunSummary>>({
      method: "GET",
      path: "/runs",
      query: {
        ...buildPageQuery(filter),
        workflow_id: filter?.workflow_id,
        status: filter?.status,
        mode: filter?.mode,
        from: filter?.from,
        to: filter?.to,
      },
      querySchema: CONTRACT_ROUTES.listRuns.querySchema,
      schema: CONTRACT_ROUTES.listRuns.responseSchema,
    });
  }

  getRun(id: string): Promise<RunDetail> {
    return this.request<RunDetail>({
      method: "GET",
      path: `/runs/${encodeSegment(id)}`,
      schema: CONTRACT_ROUTES.getRun.responseSchema,
    });
  }

  startRun(req: StartRunRequest): Promise<RunDetail> {
    return this.request<RunDetail>({
      method: "POST",
      path: "/runs",
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.startRun.requestSchema,
      schema: CONTRACT_ROUTES.startRun.responseSchema,
    });
  }

  cancelRun(id: string, req: CancelRunRequest): Promise<RunDetail> {
    return this.request<RunDetail>({
      method: "POST",
      path: `/runs/${encodeSegment(id)}/cancel`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.cancelRun.requestSchema,
      schema: CONTRACT_ROUTES.cancelRun.responseSchema,
    });
  }

  retryRun(id: string, req: RetryRunRequest): Promise<RunDetail> {
    return this.request<RunDetail>({
      method: "POST",
      path: `/runs/${encodeSegment(id)}/retry`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.retryRun.requestSchema,
      schema: CONTRACT_ROUTES.retryRun.responseSchema,
    });
  }

  listRunEvents(runId: string, page?: PageRequest): Promise<PaginatedResponse<RunEvent>> {
    return this.request<PaginatedResponse<RunEvent>>({
      method: "GET",
      path: `/runs/${encodeSegment(runId)}/events`,
      query: buildPageQuery(page),
      querySchema: CONTRACT_ROUTES.listRunEvents.querySchema,
      schema: CONTRACT_ROUTES.listRunEvents.responseSchema,
    });
  }

  uploadFile(file: Blob, req: UploadFileRequest): Promise<FileRef> {
    const formData = new FormData();
    const fileName =
      typeof File !== "undefined" && file instanceof File && file.name ? file.name : "upload.bin";
    formData.append("file", file, fileName);
    formData.append("purpose", req.purpose);
    return this.request<FileRef>({
      method: "POST",
      path: "/files",
      body: formData,
      requestValidationPayload: req,
      requestSchema: CONTRACT_ROUTES.uploadFile.requestSchema,
      schema: CONTRACT_ROUTES.uploadFile.responseSchema,
    });
  }

  reconcileRun(id: string, req: ReconcileRequest): Promise<RunDetail> {
    return this.request<RunDetail>({
      method: "POST",
      path: `/runs/${encodeSegment(id)}/reconcile`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.reconcileRun.requestSchema,
      schema: CONTRACT_ROUTES.reconcileRun.responseSchema,
    });
  }

  getExternalOp(idOrRunId: string): Promise<ExternalOp> {
    return this.request<ExternalOp>({
      method: "GET",
      path: `/external-ops/${encodeSegment(idOrRunId)}`,
      schema: CONTRACT_ROUTES.getExternalOp.responseSchema,
    });
  }

  reconcileExternalOp(idOrRunId: string, req: ReconcileExternalOpRequest): Promise<ExternalOp> {
    return this.request<ExternalOp>({
      method: "POST",
      path: `/external-ops/${encodeSegment(idOrRunId)}/reconcile`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      ...(req.expected_revision !== undefined ? { expectedRevision: req.expected_revision } : {}),
      body: req,
      requestSchema: CONTRACT_ROUTES.reconcileExternalOp.requestSchema,
      schema: CONTRACT_ROUTES.reconcileExternalOp.responseSchema,
    });
  }

  listApprovals(filter?: ApprovalFilter): Promise<PaginatedResponse<Approval>> {
    return this.request<PaginatedResponse<Approval>>({
      method: "GET",
      path: "/approvals",
      query: {
        ...buildPageQuery(filter),
        status: filter?.status,
        run_id: filter?.run_id,
        workflow_id: filter?.workflow_id,
        from: filter?.from,
        to: filter?.to,
      },
      querySchema: CONTRACT_ROUTES.listApprovals.querySchema,
      schema: CONTRACT_ROUTES.listApprovals.responseSchema,
    });
  }

  getApproval(id: string): Promise<Approval> {
    return this.request<Approval>({
      method: "GET",
      path: `/approvals/${encodeSegment(id)}`,
      schema: CONTRACT_ROUTES.getApproval.responseSchema,
    });
  }

  decideApproval(id: string, req: DecideApprovalRequest): Promise<Approval> {
    return this.request<Approval>({
      method: "POST",
      path: `/approvals/${encodeSegment(id)}/decide`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      ...(req.expected_revision !== undefined ? { expectedRevision: req.expected_revision } : {}),
      body: req,
      requestSchema: CONTRACT_ROUTES.decideApproval.requestSchema,
      schema: CONTRACT_ROUTES.decideApproval.responseSchema,
    });
  }

  escalateApproval(id: string, req?: EscalateApprovalRequest): Promise<Approval> {
    return this.request<Approval>({
      method: "POST",
      path: `/approvals/${encodeSegment(id)}/escalate`,
      ...(req?.expected_revision !== undefined ? { expectedRevision: req.expected_revision } : {}),
      body: req ?? {},
      requestSchema: CONTRACT_ROUTES.escalateApproval.requestSchema,
      schema: CONTRACT_ROUTES.escalateApproval.responseSchema,
    });
  }

  listQuarantines(filter?: QuarantineFilter): Promise<PaginatedResponse<QuarantineRecord>> {
    return this.request<PaginatedResponse<QuarantineRecord>>({
      method: "GET",
      path: "/quarantines",
      query: {
        ...buildPageQuery(filter),
        status: filter?.status,
        run_id: filter?.run_id,
      },
      querySchema: CONTRACT_ROUTES.listQuarantines.querySchema,
      schema: CONTRACT_ROUTES.listQuarantines.responseSchema,
    });
  }

  getQuarantine(id: string): Promise<QuarantineRecord> {
    return this.request<QuarantineRecord>({
      method: "GET",
      path: `/quarantines/${encodeSegment(id)}`,
      schema: CONTRACT_ROUTES.getQuarantine.responseSchema,
    });
  }

  resolveQuarantine(id: string, req: ResolveQuarantineRequest): Promise<QuarantineRecord> {
    return this.request<QuarantineRecord>({
      method: "POST",
      path: `/quarantines/${encodeSegment(id)}/resolve`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      expectedRevision: req.expected_revision,
      body: req,
      requestSchema: CONTRACT_ROUTES.resolveQuarantine.requestSchema,
      schema: CONTRACT_ROUTES.resolveQuarantine.responseSchema,
    });
  }

  getOperationsOverview(filter: OverviewFilter): Promise<OperationsOverview> {
    return this.request<OperationsOverview>({
      method: "GET",
      path: "/operations/overview",
      query: {
        period: filter.period,
        from: filter.from,
        to: filter.to,
        tz: filter.tz,
      },
      querySchema: CONTRACT_ROUTES.getOperationsOverview.querySchema,
      schema: CONTRACT_ROUTES.getOperationsOverview.responseSchema,
    });
  }

  getNavigationCounts(): Promise<NavigationCounts> {
    return this.request<NavigationCounts>({
      method: "GET",
      path: "/navigation/counts",
      schema: CONTRACT_ROUTES.getNavigationCounts.responseSchema,
    });
  }

  /* ── Central de Integrações v2 & Variáveis (17 endpoints) ──────────────── */

  listConnectors(): Promise<ConnectorDefinition[]> {
    return this.request<ConnectorDefinition[]>({
      method: "GET",
      path: "/connectors",
      schema: CONTRACT_ROUTES.listConnectors.responseSchema,
    });
  }

  getConnector(slug: string): Promise<ConnectorDefinition> {
    return this.request<ConnectorDefinition>({
      method: "GET",
      path: `/connectors/${encodeSegment(slug)}`,
      schema: CONTRACT_ROUTES.getConnector.responseSchema,
    });
  }

  listConnections(connectorSlug?: string): Promise<ConnectorConnection[]> {
    return this.request<ConnectorConnection[]>({
      method: "GET",
      path: "/connections",
      query: { connector_slug: connectorSlug },
      querySchema: CONTRACT_ROUTES.listConnections.querySchema,
      schema: CONTRACT_ROUTES.listConnections.responseSchema,
    });
  }

  createConnection(req: CreateConnectionRequest): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "POST",
      path: "/connections",
      body: req,
      requestSchema: CONTRACT_ROUTES.createConnection.requestSchema,
      schema: CONTRACT_ROUTES.createConnection.responseSchema,
    });
  }

  updateConnection(id: string, req: UpdateConnectionRequest): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "PATCH",
      path: `/connections/${encodeSegment(id)}`,
      body: req,
      requestSchema: CONTRACT_ROUTES.updateConnection.requestSchema,
      schema: CONTRACT_ROUTES.updateConnection.responseSchema,
    });
  }

  testConnection(reqOrId: string | TestConnectionRequest): Promise<ConnectionTestResult> {
    if (typeof reqOrId === "string") {
      return this.request<ConnectionTestResult>({
        method: "POST",
        path: `/connections/${encodeSegment(reqOrId)}/test`,
        body: {},
        schema: CONTRACT_ROUTES.testConnection.responseSchema,
      });
    }
    return this.request<ConnectionTestResult>({
      method: "POST",
      path: "/connections/test",
      body: reqOrId,
      requestSchema: CONTRACT_ROUTES.testConnection.requestSchema,
      schema: CONTRACT_ROUTES.testConnection.responseSchema,
    });
  }

  disconnectConnection(id: string): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "POST",
      path: `/connections/${encodeSegment(id)}/disconnect`,
      schema: CONTRACT_ROUTES.disconnectConnection.responseSchema,
    });
  }

  initiateConnectionOAuth(connectionId: string): Promise<OAuthInitiationResult> {
    return this.request<OAuthInitiationResult>({
      method: "POST",
      path: `/connections/${encodeSegment(connectionId)}/oauth/start`,
      schema: CONTRACT_ROUTES.initiateConnectionOAuth.responseSchema,
    });
  }

  completeConnectionOAuth(req: CompleteConnectionOAuthRequest): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "POST",
      path: "/connections/oauth/complete",
      body: req,
      requestSchema: CONTRACT_ROUTES.completeConnectionOAuth.requestSchema,
      schema: CONTRACT_ROUTES.completeConnectionOAuth.responseSchema,
    });
  }

  reauthorizeConnection(connectionId: string): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "POST",
      path: `/connections/${encodeSegment(connectionId)}/reauthorize`,
      schema: CONTRACT_ROUTES.reauthorizeConnection.responseSchema,
    });
  }

  listConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]> {
    return this.request<ConnectorCapability[]>({
      method: "GET",
      path: `/connections/${encodeSegment(connectionId)}/capabilities`,
      schema: CONTRACT_ROUTES.listConnectionCapabilities.responseSchema,
    });
  }

  refreshConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]> {
    return this.request<ConnectorCapability[]>({
      method: "POST",
      path: `/connections/${encodeSegment(connectionId)}/capabilities/refresh`,
      schema: CONTRACT_ROUTES.refreshConnectionCapabilities.responseSchema,
    });
  }

  upsertCustomHttpOperation(
    connectionId: string,
    op: UpsertCustomHttpOperationRequest,
  ): Promise<ConnectorCapability> {
    return this.request<ConnectorCapability>({
      method: "POST",
      path: `/connections/${encodeSegment(connectionId)}/operations`,
      body: op,
      requestSchema: CONTRACT_ROUTES.upsertCustomHttpOperation.requestSchema,
      schema: CONTRACT_ROUTES.upsertCustomHttpOperation.responseSchema,
    });
  }

  listConnectionUsage(
    connectionId: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<ConnectionUsageLog>> {
    return this.request<PaginatedResponse<ConnectionUsageLog>>({
      method: "GET",
      path: `/connections/${encodeSegment(connectionId)}/usage`,
      query: buildPageQuery(page),
      querySchema: CONTRACT_ROUTES.listConnectionUsage.querySchema,
      schema: CONTRACT_ROUTES.listConnectionUsage.responseSchema,
    });
  }

  listVariables(env?: VariableEnvironment): Promise<EnvironmentVariable[]> {
    return this.request<EnvironmentVariable[]>({
      method: "GET",
      path: "/variables",
      query: { environment: env },
      querySchema: CONTRACT_ROUTES.listVariables.querySchema,
      schema: CONTRACT_ROUTES.listVariables.responseSchema,
    });
  }

  upsertVariable(req: UpsertVariableRequest): Promise<EnvironmentVariable> {
    if (req.id) {
      return this.request<EnvironmentVariable>({
        method: "PUT",
        path: `/variables/${encodeSegment(req.id)}`,
        body: req,
        requestSchema: CONTRACT_ROUTES.upsertVariable.requestSchema,
        schema: CONTRACT_ROUTES.upsertVariable.responseSchema,
      });
    }
    return this.request<EnvironmentVariable>({
      method: "POST",
      path: "/variables",
      body: req,
      requestSchema: CONTRACT_ROUTES.upsertVariable.requestSchema,
      schema: CONTRACT_ROUTES.upsertVariable.responseSchema,
    });
  }

  deleteVariable(id: string): Promise<void> {
    return this.request<void>({
      method: "DELETE",
      path: `/variables/${encodeSegment(id)}`,
      expectVoid: true,
      schema: CONTRACT_ROUTES.deleteVariable.responseSchema,
    });
  }

  /* ── Servidores MCP Governados (9 endpoints — Etapa 22) ────────────────── */

  discoverMcpServer(req: DiscoverMcpServerRequest): Promise<McpServerDiscoveryResult> {
    return this.request<McpServerDiscoveryResult>({
      method: "POST",
      path: "/mcp/discover",
      body: req,
      requestSchema: CONTRACT_ROUTES.discoverMcpServer.requestSchema,
      schema: CONTRACT_ROUTES.discoverMcpServer.responseSchema,
    });
  }

  createMcpConnection(req: CreateMcpConnectionRequest): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "POST",
      path: "/mcp/connections",
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.createMcpConnection.requestSchema,
      schema: CONTRACT_ROUTES.createMcpConnection.responseSchema,
    });
  }

  updateMcpToolPolicies(
    connectionId: string,
    req: UpdateMcpToolPoliciesRequest,
  ): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "PUT",
      path: `/mcp/connections/${encodeSegment(connectionId)}/policies`,
      body: req,
      requestSchema: CONTRACT_ROUTES.updateMcpToolPolicies.requestSchema,
      schema: CONTRACT_ROUTES.updateMcpToolPolicies.responseSchema,
    });
  }

  approveMcpToolChange(
    connectionId: string,
    toolKey: string,
    req: ApproveMcpToolChangeRequest,
  ): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "POST",
      path: `/mcp/connections/${encodeSegment(connectionId)}/tools/${encodeSegment(toolKey)}/approve-change`,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.approveMcpToolChange.requestSchema,
      schema: CONTRACT_ROUTES.approveMcpToolChange.responseSchema,
    });
  }

  checkMcpServerChanges(connectionId: string): Promise<ConnectorConnection> {
    return this.request<ConnectorConnection>({
      method: "POST",
      path: `/mcp/connections/${encodeSegment(connectionId)}/check-changes`,
      body: {},
      schema: CONTRACT_ROUTES.checkMcpServerChanges.responseSchema,
    });
  }

  deleteMcpServer(connectionId: string): Promise<DeletionResult> {
    return this.request<DeletionResult>({
      method: "DELETE",
      path: `/mcp/connections/${encodeSegment(connectionId)}`,
      schema: CONTRACT_ROUTES.deleteMcpServer.responseSchema,
    });
  }

  listMcpDomainRules(): Promise<McpDomainAllowlistRule[]> {
    return this.request<McpDomainAllowlistRule[]>({
      method: "GET",
      path: "/admin/mcp-domains",
      includeOrgHeader: false,
      schema: CONTRACT_ROUTES.listMcpDomainRules.responseSchema,
    });
  }

  upsertMcpDomainRule(req: UpsertMcpDomainRuleRequest): Promise<McpDomainAllowlistRule> {
    if (req.id) {
      return this.request<McpDomainAllowlistRule>({
        method: "PUT",
        path: `/admin/mcp-domains/${encodeSegment(req.id)}`,
        includeOrgHeader: false,
        body: req,
        requestSchema: CONTRACT_ROUTES.upsertMcpDomainRule.requestSchema,
        schema: CONTRACT_ROUTES.upsertMcpDomainRule.responseSchema,
      });
    }
    return this.request<McpDomainAllowlistRule>({
      method: "POST",
      path: "/admin/mcp-domains",
      includeOrgHeader: false,
      body: req,
      requestSchema: CONTRACT_ROUTES.upsertMcpDomainRule.requestSchema,
      schema: CONTRACT_ROUTES.upsertMcpDomainRule.responseSchema,
    });
  }

  deleteMcpDomainRule(id: string): Promise<void> {
    return this.request<void>({
      method: "DELETE",
      path: `/admin/mcp-domains/${encodeSegment(id)}`,
      includeOrgHeader: false,
      expectVoid: true,
      schema: CONTRACT_ROUTES.deleteMcpDomainRule.responseSchema,
    });
  }

  /* ── Provedores de IA (BYOK) & Agentes (17 endpoints) ──────────────────── */

  listAiProviders(): Promise<AiProviderConfig[]> {
    return this.request<AiProviderConfig[]>({
      method: "GET",
      path: "/ai/providers",
      schema: CONTRACT_ROUTES.listAiProviders.responseSchema,
    });
  }

  upsertAiProvider(req: UpsertAiProviderRequest): Promise<AiProviderConfig> {
    if (req.id) {
      return this.request<AiProviderConfig>({
        method: "PUT",
        path: `/ai/providers/${encodeSegment(req.id)}`,
        body: req,
        requestSchema: CONTRACT_ROUTES.upsertAiProvider.requestSchema,
        schema: CONTRACT_ROUTES.upsertAiProvider.responseSchema,
      });
    }
    return this.request<AiProviderConfig>({
      method: "POST",
      path: "/ai/providers",
      body: req,
      requestSchema: CONTRACT_ROUTES.upsertAiProvider.requestSchema,
      schema: CONTRACT_ROUTES.upsertAiProvider.responseSchema,
    });
  }

  addAiProviderKey(providerId: string, req: AddAiProviderKeyRequest): Promise<AiProviderConfig> {
    return this.request<AiProviderConfig>({
      method: "POST",
      path: `/ai/providers/${encodeSegment(providerId)}/keys`,
      body: req,
      requestSchema: CONTRACT_ROUTES.addAiProviderKey.requestSchema,
      schema: CONTRACT_ROUTES.addAiProviderKey.responseSchema,
    });
  }

  revokeAiProviderKey(providerId: string, keyId: string): Promise<AiProviderConfig> {
    return this.request<AiProviderConfig>({
      method: "DELETE",
      path: `/ai/providers/${encodeSegment(providerId)}/keys/${encodeSegment(keyId)}`,
      schema: CONTRACT_ROUTES.revokeAiProviderKey.responseSchema,
    });
  }

  validateAiKeyFormat(providerId: string, keyId: string): Promise<AiKeyFormatValidationResult> {
    return this.request<AiKeyFormatValidationResult>({
      method: "POST",
      path: `/ai/providers/${encodeSegment(providerId)}/keys/${encodeSegment(keyId)}/validate`,
      schema: CONTRACT_ROUTES.validateAiKeyFormat.responseSchema,
    });
  }

  setDefaultAiModel(providerId: string, modelId: string): Promise<AiProviderConfig> {
    return this.request<AiProviderConfig>({
      method: "PUT",
      path: `/ai/providers/${encodeSegment(providerId)}/default-model`,
      body: { model_id: modelId },
      requestSchema: CONTRACT_ROUTES.setDefaultAiModel.requestSchema,
      schema: CONTRACT_ROUTES.setDefaultAiModel.responseSchema,
    });
  }

  getAiFallbackPolicy(): Promise<AiFallbackPolicy> {
    return this.request<AiFallbackPolicy>({
      method: "GET",
      path: "/ai/fallback-policy",
      schema: CONTRACT_ROUTES.getAiFallbackPolicy.responseSchema,
    });
  }

  saveAiFallbackPolicy(policy: SaveAiFallbackPolicyRequest): Promise<AiFallbackPolicy> {
    return this.request<AiFallbackPolicy>({
      method: "PUT",
      path: "/ai/fallback-policy",
      body: policy,
      requestSchema: CONTRACT_ROUTES.saveAiFallbackPolicy.requestSchema,
      schema: CONTRACT_ROUTES.saveAiFallbackPolicy.responseSchema,
    });
  }

  deleteAiProvider(providerId: string): Promise<DeletionResult> {
    return this.request<DeletionResult>({
      method: "DELETE",
      path: `/ai/providers/${encodeSegment(providerId)}`,
      schema: CONTRACT_ROUTES.deleteAiProvider.responseSchema,
    });
  }

  listAgents(filter?: AgentFilter): Promise<PaginatedResponse<AgentSummary>> {
    return this.request<PaginatedResponse<AgentSummary>>({
      method: "GET",
      path: "/agents",
      query: {
        ...buildPageQuery(filter),
        status: filter?.status,
      },
      querySchema: CONTRACT_ROUTES.listAgents.querySchema,
      schema: CONTRACT_ROUTES.listAgents.responseSchema,
    });
  }

  getAgent(id: string): Promise<AgentEntity> {
    return this.request<AgentEntity>({
      method: "GET",
      path: `/agents/${encodeSegment(id)}`,
      schema: CONTRACT_ROUTES.getAgent.responseSchema,
    });
  }

  listAgentVersions(
    id: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<AgentVersionSnapshot>> {
    return this.request<PaginatedResponse<AgentVersionSnapshot>>({
      method: "GET",
      path: `/agents/${encodeSegment(id)}/versions`,
      query: buildPageQuery(page),
      querySchema: CONTRACT_ROUTES.listAgentVersions.querySchema,
      schema: CONTRACT_ROUTES.listAgentVersions.responseSchema,
    });
  }

  createAgent(req: CreateAgentRequest): Promise<AgentEntity> {
    return this.request<AgentEntity>({
      method: "POST",
      path: "/agents",
      body: req,
      requestSchema: CONTRACT_ROUTES.createAgent.requestSchema,
      schema: CONTRACT_ROUTES.createAgent.responseSchema,
    });
  }

  updateAgent(id: string, req: UpdateAgentRequest): Promise<AgentEntity> {
    return this.request<AgentEntity>({
      method: "PATCH",
      path: `/agents/${encodeSegment(id)}`,
      expectedRevision: req.expected_revision,
      body: req,
      requestSchema: CONTRACT_ROUTES.updateAgent.requestSchema,
      schema: CONTRACT_ROUTES.updateAgent.responseSchema,
    });
  }

  duplicateAgent(id: string): Promise<AgentEntity> {
    return this.request<AgentEntity>({
      method: "POST",
      path: `/agents/${encodeSegment(id)}/duplicate`,
      schema: CONTRACT_ROUTES.duplicateAgent.responseSchema,
    });
  }

  restoreAgentVersion(id: string, version: number): Promise<AgentEntity> {
    return this.request<AgentEntity>({
      method: "POST",
      path: `/agents/${encodeSegment(id)}/versions/${version}/restore`,
      schema: CONTRACT_ROUTES.restoreAgentVersion.responseSchema,
    });
  }

  runAgentPlayground(id: string, prompt: string): Promise<AgentPlaygroundMessage> {
    return this.request<AgentPlaygroundMessage>({
      method: "POST",
      path: `/agents/${encodeSegment(id)}/playground`,
      body: { prompt },
      requestSchema: CONTRACT_ROUTES.runAgentPlayground.requestSchema,
      schema: CONTRACT_ROUTES.runAgentPlayground.responseSchema,
    });
  }

  deleteAgent(agentId: string): Promise<DeletionResult> {
    return this.request<DeletionResult>({
      method: "DELETE",
      path: `/agents/${encodeSegment(agentId)}`,
      schema: CONTRACT_ROUTES.deleteAgent.responseSchema,
    });
  }

  /* ── Equipe, Governança, Notificações & Cotas/Telemetria (26 endpoints) ── */

  listDepartments(): Promise<DepartmentEntity[]> {
    return this.request<DepartmentEntity[]>({
      method: "GET",
      path: "/departments",
      schema: CONTRACT_ROUTES.listDepartments.responseSchema,
    });
  }

  upsertDepartment(req: UpsertDepartmentRequest): Promise<DepartmentEntity> {
    if (req.id) {
      return this.request<DepartmentEntity>({
        method: "PUT",
        path: `/departments/${encodeSegment(req.id)}`,
        body: req,
        requestSchema: CONTRACT_ROUTES.upsertDepartment.requestSchema,
        schema: CONTRACT_ROUTES.upsertDepartment.responseSchema,
      });
    }
    return this.request<DepartmentEntity>({
      method: "POST",
      path: "/departments",
      body: req,
      requestSchema: CONTRACT_ROUTES.upsertDepartment.requestSchema,
      schema: CONTRACT_ROUTES.upsertDepartment.responseSchema,
    });
  }

  deleteDepartment(id: string): Promise<void> {
    return this.request<void>({
      method: "DELETE",
      path: `/departments/${encodeSegment(id)}`,
      expectVoid: true,
      schema: CONTRACT_ROUTES.deleteDepartment.responseSchema,
    });
  }

  listTeams(): Promise<TeamEntity[]> {
    return this.request<TeamEntity[]>({
      method: "GET",
      path: "/teams",
      schema: CONTRACT_ROUTES.listTeams.responseSchema,
    });
  }

  upsertTeam(req: UpsertTeamRequest): Promise<TeamEntity> {
    if (req.id) {
      return this.request<TeamEntity>({
        method: "PUT",
        path: `/teams/${encodeSegment(req.id)}`,
        body: req,
        requestSchema: CONTRACT_ROUTES.upsertTeam.requestSchema,
        schema: CONTRACT_ROUTES.upsertTeam.responseSchema,
      });
    }
    return this.request<TeamEntity>({
      method: "POST",
      path: "/teams",
      body: req,
      requestSchema: CONTRACT_ROUTES.upsertTeam.requestSchema,
      schema: CONTRACT_ROUTES.upsertTeam.responseSchema,
    });
  }

  listRoles(): Promise<CustomRoleEntity[]> {
    return this.request<CustomRoleEntity[]>({
      method: "GET",
      path: "/roles",
      schema: CONTRACT_ROUTES.listRoles.responseSchema,
    });
  }

  upsertRole(req: UpsertRoleRequest): Promise<CustomRoleEntity> {
    if (req.id) {
      return this.request<CustomRoleEntity>({
        method: "PUT",
        path: `/roles/${encodeSegment(req.id)}`,
        body: req,
        requestSchema: CONTRACT_ROUTES.upsertRole.requestSchema,
        schema: CONTRACT_ROUTES.upsertRole.responseSchema,
      });
    }
    return this.request<CustomRoleEntity>({
      method: "POST",
      path: "/roles",
      body: req,
      requestSchema: CONTRACT_ROUTES.upsertRole.requestSchema,
      schema: CONTRACT_ROUTES.upsertRole.responseSchema,
    });
  }

  listMembers(page?: PageRequest): Promise<PaginatedResponse<OrganizationMember>> {
    return this.request<PaginatedResponse<OrganizationMember>>({
      method: "GET",
      path: "/members",
      query: buildPageQuery(page),
      querySchema: CONTRACT_ROUTES.listMembers.querySchema,
      schema: CONTRACT_ROUTES.listMembers.responseSchema,
    });
  }

  getMemberActivitySummary(memberId: string): Promise<MemberActivitySummary> {
    return this.request<MemberActivitySummary>({
      method: "GET",
      path: `/members/${encodeSegment(memberId)}/activity`,
      schema: CONTRACT_ROUTES.getMemberActivitySummary.responseSchema,
    });
  }

  inviteMember(req: InviteMemberRequest): Promise<OrganizationMember> {
    return this.request<OrganizationMember>({
      method: "POST",
      path: "/members/invite",
      body: req,
      requestSchema: CONTRACT_ROUTES.inviteMember.requestSchema,
      schema: CONTRACT_ROUTES.inviteMember.responseSchema,
    });
  }

  updateMember(id: string, req: UpdateMemberRequest): Promise<OrganizationMember> {
    return this.request<OrganizationMember>({
      method: "PATCH",
      path: `/members/${encodeSegment(id)}`,
      body: req,
      requestSchema: CONTRACT_ROUTES.updateMember.requestSchema,
      schema: CONTRACT_ROUTES.updateMember.responseSchema,
    });
  }

  toggleMemberStatus(id: string): Promise<OrganizationMember> {
    return this.request<OrganizationMember>({
      method: "POST",
      path: `/members/${encodeSegment(id)}/toggle-status`,
      schema: CONTRACT_ROUTES.toggleMemberStatus.responseSchema,
    });
  }

  removeTeamMember(memberId: string): Promise<DeletionResult> {
    return this.request<DeletionResult>({
      method: "DELETE",
      path: `/members/${encodeSegment(memberId)}`,
      schema: CONTRACT_ROUTES.removeTeamMember.responseSchema,
    });
  }

  listFreezeWindows(): Promise<FreezeWindowEntity[]> {
    return this.request<FreezeWindowEntity[]>({
      method: "GET",
      path: "/governance/freeze-windows",
      schema: CONTRACT_ROUTES.listFreezeWindows.responseSchema,
    });
  }

  upsertFreezeWindow(req: UpsertFreezeWindowRequest): Promise<FreezeWindowEntity> {
    if (req.id) {
      return this.request<FreezeWindowEntity>({
        method: "PUT",
        path: `/governance/freeze-windows/${encodeSegment(req.id)}`,
        body: req,
        requestSchema: CONTRACT_ROUTES.upsertFreezeWindow.requestSchema,
        schema: CONTRACT_ROUTES.upsertFreezeWindow.responseSchema,
      });
    }
    return this.request<FreezeWindowEntity>({
      method: "POST",
      path: "/governance/freeze-windows",
      body: req,
      requestSchema: CONTRACT_ROUTES.upsertFreezeWindow.requestSchema,
      schema: CONTRACT_ROUTES.upsertFreezeWindow.responseSchema,
    });
  }

  deleteFreezeWindow(id: string): Promise<void> {
    return this.request<void>({
      method: "DELETE",
      path: `/governance/freeze-windows/${encodeSegment(id)}`,
      expectVoid: true,
      schema: CONTRACT_ROUTES.deleteFreezeWindow.responseSchema,
    });
  }

  getOrgSecuritySettings(): Promise<OrgSecuritySettings> {
    return this.request<OrgSecuritySettings>({
      method: "GET",
      path: "/governance/security-settings",
      schema: CONTRACT_ROUTES.getOrgSecuritySettings.responseSchema,
    });
  }

  saveOrgSecuritySettings(req: SaveOrgSecuritySettingsRequest): Promise<OrgSecuritySettings> {
    return this.request<OrgSecuritySettings>({
      method: "PUT",
      path: "/governance/security-settings",
      body: req,
      requestSchema: CONTRACT_ROUTES.saveOrgSecuritySettings.requestSchema,
      schema: CONTRACT_ROUTES.saveOrgSecuritySettings.responseSchema,
    });
  }

  listAuditEvents(filter?: AuditEventFilter): Promise<PaginatedResponse<AuditEvent>> {
    return this.request<PaginatedResponse<AuditEvent>>({
      method: "GET",
      path: "/audit-events",
      query: {
        ...buildPageQuery(filter),
        from: filter?.from,
        to: filter?.to,
        actor_user_id: filter?.actor_user_id,
        entity_type: filter?.entity_type,
        entity_id: filter?.entity_id,
        action: filter?.action,
      },
      querySchema: CONTRACT_ROUTES.listAuditEvents.querySchema,
      schema: CONTRACT_ROUTES.listAuditEvents.responseSchema,
    });
  }

  listTemplates(kind?: TemplateKind, segment?: TemplateSegment): Promise<TemplateItem[]> {
    return this.request<TemplateItem[]>({
      method: "GET",
      path: "/templates",
      query: { kind, segment },
      querySchema: CONTRACT_ROUTES.listTemplates.querySchema,
      schema: CONTRACT_ROUTES.listTemplates.responseSchema,
    });
  }

  installTemplate(templateId: string): Promise<InstalledTemplateResult> {
    return this.request<InstalledTemplateResult>({
      method: "POST",
      path: `/templates/${encodeSegment(templateId)}/install`,
      schema: CONTRACT_ROUTES.installTemplate.responseSchema,
    });
  }

  listNotifications(page?: PageRequest): Promise<PaginatedResponse<NotificationItem>> {
    return this.request<PaginatedResponse<NotificationItem>>({
      method: "GET",
      path: "/notifications",
      query: buildPageQuery(page),
      querySchema: CONTRACT_ROUTES.listNotifications.querySchema,
      schema: CONTRACT_ROUTES.listNotifications.responseSchema,
    });
  }

  markNotificationRead(id: string): Promise<NotificationItem> {
    return this.request<NotificationItem>({
      method: "POST",
      path: `/notifications/${encodeSegment(id)}/read`,
      schema: CONTRACT_ROUTES.markNotificationRead.responseSchema,
    });
  }

  markAllNotificationsRead(): Promise<NotificationItem[]> {
    return this.request<NotificationItem[]>({
      method: "POST",
      path: "/notifications/read-all",
      schema: CONTRACT_ROUTES.markAllNotificationsRead.responseSchema,
    });
  }

  getOrganizationUsage(): Promise<OrganizationUsageSummary> {
    return this.request<OrganizationUsageSummary>({
      method: "GET",
      path: "/usage",
      schema: CONTRACT_ROUTES.getOrganizationUsage.responseSchema,
    });
  }

  requestCapacityRevision(req: CreateCapacityRevisionRequest): Promise<CapacityRevisionRequest> {
    return this.request<CapacityRevisionRequest>({
      method: "POST",
      path: "/capacity-revisions",
      body: req,
      requestSchema: CONTRACT_ROUTES.requestCapacityRevision.requestSchema,
      schema: CONTRACT_ROUTES.requestCapacityRevision.responseSchema,
    });
  }

  listCapacityRevisionRequests(orgId?: string): Promise<CapacityRevisionRequest[]> {
    return this.request<CapacityRevisionRequest[]>({
      method: "GET",
      path: "/capacity-revisions",
      query: { organization_id: orgId },
      querySchema: CONTRACT_ROUTES.listCapacityRevisionRequests.querySchema,
      schema: CONTRACT_ROUTES.listCapacityRevisionRequests.responseSchema,
    });
  }

  updateOrganizationEntitlements(
    orgId: string,
    req: UpdateOrganizationEntitlementsRequest,
  ): Promise<OrganizationEntitlements> {
    return this.request<OrganizationEntitlements>({
      method: "PUT",
      path: `/admin/organizations/${encodeSegment(orgId)}/entitlements`,
      includeOrgHeader: false,
      body: req,
      requestSchema: CONTRACT_ROUTES.updateOrganizationEntitlements.requestSchema,
      schema: CONTRACT_ROUTES.updateOrganizationEntitlements.responseSchema,
    });
  }

  /* ── Painel Executivo Vértice (CEO) (9 endpoints /admin/*) ─────────────── */

  getPlatformOverview(): Promise<PlatformOverviewMetrics> {
    return this.request<PlatformOverviewMetrics>({
      method: "GET",
      path: "/admin/overview",
      includeOrgHeader: false,
      schema: CONTRACT_ROUTES.getPlatformOverview.responseSchema,
    });
  }

  getPlatformAdminDetails(): Promise<PlatformAdminDetails> {
    return this.request<PlatformAdminDetails>({
      method: "GET",
      path: "/admin/details",
      includeOrgHeader: false,
      schema: CONTRACT_ROUTES.getPlatformAdminDetails.responseSchema,
    });
  }

  createOrganization(req: CreateOrganizationRequest): Promise<OrganizationSummary> {
    return this.request<OrganizationSummary>({
      method: "POST",
      path: "/admin/organizations",
      includeOrgHeader: false,
      enforceIdempotency: true,
      idempotencyKey: req.idempotency_key,
      body: req,
      requestSchema: CONTRACT_ROUTES.createOrganization.requestSchema,
      schema: CONTRACT_ROUTES.createOrganization.responseSchema,
    });
  }

  updateOrganizationAdmin(
    orgId: string,
    req: UpdateOrganizationAdminRequest,
  ): Promise<OrganizationSummary> {
    return this.request<OrganizationSummary>({
      method: "PATCH",
      path: `/admin/organizations/${encodeSegment(orgId)}`,
      includeOrgHeader: false,
      body: req,
      requestSchema: CONTRACT_ROUTES.updateOrganizationAdmin.requestSchema,
      schema: CONTRACT_ROUTES.updateOrganizationAdmin.responseSchema,
    });
  }

  deleteOrganization(organizationId: string): Promise<DeletionResult> {
    return this.request<DeletionResult>({
      method: "DELETE",
      path: `/admin/organizations/${encodeSegment(organizationId)}`,
      includeOrgHeader: false,
      schema: CONTRACT_ROUTES.deleteOrganization.responseSchema,
    });
  }

  updateGlobalConnectorAvailability(
    slug: string,
    availability: ConnectorAvailability,
  ): Promise<ConnectorDefinition> {
    return this.request<ConnectorDefinition>({
      method: "PATCH",
      path: `/admin/connectors/${encodeSegment(slug)}/availability`,
      includeOrgHeader: false,
      body: { availability },
      requestSchema: CONTRACT_ROUTES.updateGlobalConnectorAvailability.requestSchema,
      schema: CONTRACT_ROUTES.updateGlobalConnectorAvailability.responseSchema,
    });
  }

  listGlobalSupportTickets(): Promise<SupportTicket[]> {
    return this.request<SupportTicket[]>({
      method: "GET",
      path: "/admin/support-tickets",
      includeOrgHeader: false,
      schema: CONTRACT_ROUTES.listGlobalSupportTickets.responseSchema,
    });
  }

  resolveSupportTicket(
    ticketId: string,
    nextStatus?: "in_progress" | "resolved",
  ): Promise<SupportTicket> {
    return this.request<SupportTicket>({
      method: "PATCH",
      path: `/admin/support-tickets/${encodeSegment(ticketId)}`,
      includeOrgHeader: false,
      body: nextStatus !== undefined ? { status: nextStatus } : {},
      requestSchema: CONTRACT_ROUTES.resolveSupportTicket.requestSchema,
      schema: CONTRACT_ROUTES.resolveSupportTicket.responseSchema,
    });
  }
}
