import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isPublicAuthPath } from "@/components/vt/nav";
import { formatCentsBRL, formatDateTime } from "@/lib/format";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { VerticeApiError, type FieldValidationError, type SessionState } from "@/types/verticeApi";

const SESSION_KEY = queryKeys.session.all();

export interface ExtractedFieldErrors {
  /** Mapa `campo -> primeira mensagem de erro`, pronto para exibição inline em formulários. */
  byField: Record<string, string>;
  /** Lista completa de erros normalizados por campo. */
  list: FieldValidationError[];
  /** Nome do primeiro campo inválido encontrado (ou `null`). */
  firstField: string | null;
  /** Mensagem geral do erro (útil como fallback de alerta no formulário). */
  formMessage: string;
  /** Identificador de correlação retornado pelo servidor, se houver. */
  requestId: string | undefined;
}

export interface ExtractFieldErrorsOptions {
  /** Quando `true` (padrão), tenta focar automaticamente o primeiro campo inválido no DOM. */
  focusFirst?: boolean;
  /** Container DOM opcional para restringir a busca do elemento a focar. */
  container?: ParentNode | null;
}

export interface UnauthorizedRedirectPayload {
  redirect: string | undefined;
  reason: "session_expired";
  error: VerticeApiError;
}

export interface GlobalApiErrorOptions {
  queryClient: QueryClient;
  source: "query" | "mutation";
  /** Quando `true`, suprime o toast global mantendo efeitos estruturais (ex.: limpeza de cache e redirect em 401). */
  suppressGlobalToast?: boolean;
  onUnauthorized?: (payload: UnauthorizedRedirectPayload) => void;
  getCurrentPath?: () => string;
  /** Permite injetar `notify` customizado em testes; padrão: `sonner` toast. */
  notify?: {
    error: (message: string, opts?: { id?: string; description?: string }) => void;
    warning?: (message: string, opts?: { id?: string; description?: string }) => void;
  };
}

export interface VerticeQueryClientOptions {
  onUnauthorized?: (payload: UnauthorizedRedirectPayload) => void;
  getCurrentPath?: () => string;
  notify?: GlobalApiErrorOptions["notify"];
  /** Override opcional do retry padrão (em testes costuma ser `false`). */
  retry?: boolean | number | ((failureCount: number, error: unknown) => boolean);
  /** Override opcional do atraso entre retentativas. */
  retryDelay?: number | ((attemptIndex: number, error: unknown) => number);
}

export function isVerticeApiError(error: unknown): error is VerticeApiError {
  return error instanceof VerticeApiError;
}

export function isUnauthorizedError(error: unknown): boolean {
  return isVerticeApiError(error) && error.code === "UNAUTHORIZED";
}

function isCsrfTokenInvalidError(error: unknown): boolean {
  return isVerticeApiError(error) && error.code === "CSRF_TOKEN_INVALID";
}

function isForbiddenError(error: unknown): boolean {
  return (
    isVerticeApiError(error) &&
    !isCsrfTokenInvalidError(error) &&
    (error.status === 403 || error.code === "FORBIDDEN")
  );
}

export function isDependencyConflictError(error: unknown): boolean {
  return isVerticeApiError(error) && error.code === "DEPENDENCY_CONFLICT";
}

export function isRevisionConflictError(error: unknown): boolean {
  return isVerticeApiError(error) && error.code === "REVISION_CONFLICT";
}

export function isGovernanceBlockedError(
  error: unknown,
): error is VerticeApiError & { code: "GOVERNANCE_BLOCKED" } {
  return isVerticeApiError(error) && error.code === "GOVERNANCE_BLOCKED";
}

/**
 * Formata uma mensagem clara em pt-BR para erros `409 GOVERNANCE_BLOCKED`,
 * adaptando o texto conforme `details.rule` (`approval_ceiling`, `sod`, `freeze_window`).
 */
export function formatGovernanceBlockedMessage(error: VerticeApiError): string {
  const details = error.details;
  switch (details?.rule) {
    case "approval_ceiling": {
      if (typeof details.ceiling_cents === "number" && Number.isInteger(details.ceiling_cents)) {
        return `Aprovação bloqueada pelo teto de alçada financeira (${formatCentsBRL(details.ceiling_cents)}).`;
      }
      return "Aprovação bloqueada pelo teto de alçada financeira.";
    }
    case "sod":
      return "Operação bloqueada pela Segregação de Funções (SoD): outro usuário autorizado deve concluir esta ação.";
    case "freeze_window": {
      if (details.freeze_window_ends_at) {
        return `Operação bloqueada por janela de congelamento ativa até ${formatDateTime(details.freeze_window_ends_at)}.`;
      }
      return "Operação bloqueada por janela de congelamento ativa.";
    }
    default:
      return error.message || "Operação bloqueada por política de governança.";
  }
}

function isRateLimitedError(error: unknown): boolean {
  return isVerticeApiError(error) && (error.code === "RATE_LIMITED" || error.status === 429);
}

function isValidationError(error: unknown): boolean {
  return (
    isVerticeApiError(error) &&
    (error.status === 422 ||
      error.code === "VALIDATION_ERROR" ||
      error.code === "VALIDATION_FAILED")
  );
}

export function isServerOrNetworkError(error: unknown): boolean {
  return (
    isVerticeApiError(error) &&
    (error.status === 0 ||
      error.status === 408 ||
      error.status >= 500 ||
      error.code === "NETWORK_ERROR" ||
      error.code === "TIMEOUT_ERROR" ||
      error.code === "INTERNAL_ERROR" ||
      error.code === "SERVICE_UNAVAILABLE")
  );
}

function escapeCssIdentifier(value: string): string {
  if (typeof globalThis.CSS !== "undefined" && typeof globalThis.CSS.escape === "function") {
    return globalThis.CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

/**
 * Localiza e foca o primeiro controle de formulário correspondente ao nome do campo inválido.
 * Aceita seletores por `name`, `id`, `data-field` e sufixo `-<campo>` (incluindo campos aninhados `a.b`).
 */
function focusFirstInvalidField(fieldName: string, container?: ParentNode | null): boolean {
  if (typeof document === "undefined") return false;
  const root: ParentNode = container ?? document;
  const trimmed = fieldName.trim();
  if (!trimmed) return false;

  const candidates = [trimmed];
  if (trimmed.includes(".")) {
    const lastSegment = trimmed.split(".").pop();
    if (lastSegment) candidates.push(lastSegment);
  }

  for (const candidate of candidates) {
    const escaped = escapeCssIdentifier(candidate);
    const selectors = [
      `[name="${escaped}"]`,
      `#${escaped}`,
      `[data-field="${escaped}"]`,
      `[id$="-${escaped}"]`,
    ];

    for (const selector of selectors) {
      const element = root.querySelector(selector);
      if (element instanceof HTMLElement && typeof element.focus === "function") {
        element.focus();
        return true;
      }
    }
  }

  return false;
}

/**
 * Helper reutilizável para erros `422 VALIDATION_ERROR` / `VALIDATION_FAILED`:
 * extrai mapa `campo -> mensagem`, lista completa de `field_errors` e foca automaticamente
 * o primeiro campo inválido no DOM (desativável via `focusFirst: false`).
 */
export function extractFieldErrors(
  error: unknown,
  options: ExtractFieldErrorsOptions = {},
): ExtractedFieldErrors {
  const focusFirst = options.focusFirst ?? true;

  if (!isVerticeApiError(error)) {
    return {
      byField: {},
      list: [],
      firstField: null,
      formMessage:
        error instanceof Error && error.message
          ? error.message
          : "Não foi possível validar os dados informados.",
      requestId: undefined,
    };
  }

  const list = error.field_errors.length > 0 ? error.field_errors : error.fieldErrors;
  const byField: Record<string, string> = {};
  let firstField: string | null = null;

  for (const item of list) {
    if (!item.field) continue;
    if (firstField === null) {
      firstField = item.field;
    }
    if (byField[item.field] === undefined) {
      byField[item.field] = item.message;
    }
  }

  if (focusFirst && firstField !== null) {
    focusFirstInvalidField(firstField, options.container);
  }

  return {
    byField,
    list: [...list],
    firstField,
    formMessage: error.message || "Alguns campos precisam de correção antes de continuar.",
    requestId: error.request_id,
  };
}

function resolveCurrentLocationPath(getCurrentPath?: () => string): string {
  if (getCurrentPath) return getCurrentPath();
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname}${window.location.search}`;
}

function buildLoginRedirectUrl(redirect: string | undefined): string {
  const params = new URLSearchParams();
  if (
    redirect &&
    redirect.startsWith("/") &&
    !redirect.startsWith("//") &&
    !isPublicAuthPath(redirect)
  ) {
    params.set("redirect", redirect);
  }
  params.set("reason", "session_expired");
  return `/login?${params.toString()}`;
}

export type GlobalErrorHandlingOutcome =
  | "unauthorized_redirected"
  | "csrf_refreshed"
  | "forbidden_notified"
  | "conflict_propagated"
  | "governance_blocked_notified"
  | "validation_propagated"
  | "rate_limited_notified"
  | "server_or_network_handled"
  | "ignored";

const UNAUTHORIZED_COOLDOWN_MS = 1_500;
const unauthorizedTimestampByClient = new WeakMap<QueryClient, number>();

/**
 * Indica se este `QueryClient` já iniciou um redirecionamento de `401 UNAUTHORIZED`
 * / sessão expirada nos últimos instantes (evita sobrescrever `/login?reason=session_expired`).
 */
export function hasRecentUnauthorizedRedirect(queryClient: QueryClient): boolean {
  const lastHandled = unauthorizedTimestampByClient.get(queryClient);
  if (lastHandled === undefined) return false;
  return Date.now() - lastHandled < UNAUTHORIZED_COOLDOWN_MS;
}

/**
 * Interceptador central de `VerticeApiError` para `QueryCache` e `MutationCache`:
 * - `401 UNAUTHORIZED`: invalida sessão autenticada e redireciona para `/login?redirect=...&reason=session_expired` com toast.
 * - `403 FORBIDDEN`: exibe toast claro de permissão negada sem quebrar a tela.
 * - `409 REVISION_CONFLICT`: preserva propagação para o banner de conflito otimista nos editores.
 * - `422 VALIDATION_ERROR`: preserva propagação para tratamento por campo com `extractFieldErrors`.
 * - `5xx` / rede / timeout: preserva para `<ApiErrorState>` em queries e notifica com `request_id` em mutações.
 */
export function handleGlobalApiError(
  error: unknown,
  options: GlobalApiErrorOptions,
): GlobalErrorHandlingOutcome {
  if (!isVerticeApiError(error)) {
    return "ignored";
  }

  const isBrowser = typeof window !== "undefined";
  const notifier = options.suppressGlobalToast
    ? undefined
    : (options.notify ?? (isBrowser ? toast : undefined));

  // 1. 401 UNAUTHORIZED — limpa cache multi-tenant, invalida sessão e redireciona
  if (isUnauthorizedError(error)) {
    void options.queryClient.cancelQueries();
    options.queryClient.removeQueries({
      predicate: (q) => q.queryKey[0] !== "session",
    });
    const anonymousSession: SessionState = { authenticated: false };
    options.queryClient.setQueryData<SessionState>(SESSION_KEY, anonymousSession);

    const now = Date.now();
    const lastHandled = unauthorizedTimestampByClient.get(options.queryClient) ?? 0;
    if (now - lastHandled < UNAUTHORIZED_COOLDOWN_MS) {
      return "unauthorized_redirected";
    }
    unauthorizedTimestampByClient.set(options.queryClient, now);

    const currentPath = resolveCurrentLocationPath(options.getCurrentPath);
    const pathnameOnly = currentPath.split("?")[0] ?? "/";

    notifier?.error("Sua sessão expirou. Faça login novamente para continuar.", {
      id: "vt-api-401",
    });

    if (!isPublicAuthPath(pathnameOnly)) {
      const safeRedirect = currentPath !== "/" ? currentPath : undefined;
      if (options.onUnauthorized) {
        options.onUnauthorized({
          redirect: safeRedirect,
          reason: "session_expired",
          error,
        });
      } else if (isBrowser) {
        window.location.assign(buildLoginRedirectUrl(safeRedirect));
      }
    }

    return "unauthorized_redirected";
  }

  // 2a. 403 CSRF_TOKEN_INVALID — renova cookie vt_csrf via GET /session sem tratar como FORBIDDEN genérico
  if (isCsrfTokenInvalidError(error)) {
    void options.queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    notifier?.error("Sua sessão de segurança foi renovada. Tente a ação novamente.", {
      id: "vt-api-csrf",
      ...(error.request_id ? { description: `ID de suporte: ${error.request_id}` } : {}),
    });
    return "csrf_refreshed";
  }

  // 2b. 403 FORBIDDEN — toast claro sem quebrar a tela
  if (isForbiddenError(error)) {
    notifier?.error(error.message || "Você não tem permissão para executar esta operação.", {
      id: "vt-api-403",
      ...(error.request_id ? { description: `ID de suporte: ${error.request_id}` } : {}),
    });
    return "forbidden_notified";
  }

  // 3. 409 REVISION_CONFLICT — preserva propagação para o banner de conflito otimista
  if (isRevisionConflictError(error)) {
    return "conflict_propagated";
  }

  // 3b. 409 GOVERNANCE_BLOCKED — não abre banner de revisão; notifica conforme details.rule
  if (isGovernanceBlockedError(error)) {
    notifier?.error(formatGovernanceBlockedMessage(error), {
      id: "vt-api-governance-blocked",
      ...(error.request_id ? { description: `ID de suporte: ${error.request_id}` } : {}),
    });
    return "governance_blocked_notified";
  }

  // 4. 422 VALIDATION_ERROR — preserva propagação para `extractFieldErrors` nos formulários
  if (isValidationError(error)) {
    return "validation_propagated";
  }

  // 5. 429 RATE_LIMITED — notifica mutações respeitando Retry-After quando informado
  if (isRateLimitedError(error)) {
    if (options.source === "mutation") {
      const retryAfterSeconds = error.details?.retry_after_seconds;
      const message =
        typeof retryAfterSeconds === "number" &&
        Number.isFinite(retryAfterSeconds) &&
        retryAfterSeconds > 0
          ? `Muitas requisições. Tente novamente em ${Math.ceil(retryAfterSeconds)} s.`
          : "Muitas requisições. Tente novamente em instantes.";
      notifier?.error(message, {
        id: "vt-api-429",
        ...(error.request_id ? { description: `ID de suporte: ${error.request_id}` } : {}),
      });
    }
    return "rate_limited_notified";
  }

  // 6. 5xx / falha de rede / timeout — preserva para `<ApiErrorState>` em queries e notifica em mutações
  if (isServerOrNetworkError(error)) {
    if (options.source === "mutation") {
      notifier?.error(error.message || "Não foi possível concluir a operação no servidor.", {
        id: "vt-api-5xx",
        ...(error.request_id ? { description: `ID de suporte: ${error.request_id}` } : {}),
      });
    }
    return "server_or_network_handled";
  }

  return "ignored";
}

const MAX_RETRY_AFTER_DELAY_MS = 60_000;

export function defaultQueryRetryDelay(attemptIndex: number, error: unknown): number {
  if (isVerticeApiError(error)) {
    const retryAfterSeconds = error.details?.retry_after_seconds;
    if (
      typeof retryAfterSeconds === "number" &&
      Number.isFinite(retryAfterSeconds) &&
      retryAfterSeconds >= 0
    ) {
      return Math.min(Math.round(retryAfterSeconds * 1000), MAX_RETRY_AFTER_DELAY_MS);
    }
  }
  return Math.min(1000 * 2 ** attemptIndex, 30_000);
}

function defaultQueryRetry(failureCount: number, error: unknown): boolean {
  if (import.meta.env.MODE === "test") return false;
  if (isVerticeApiError(error)) {
    // Nunca refaz automaticamente erros semânticos/autenticação/validação/conflito
    if (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
      return false;
    }
  }
  return failureCount < 1;
}

/**
 * Fábrica oficial do `QueryClient` da Vértice com interceptação global de erros HTTP
 * conectada simultaneamente em `QueryCache` e `MutationCache`.
 */
export function createVerticeQueryClient(options: VerticeQueryClientOptions = {}): QueryClient {
  let queryClientRef: QueryClient | null = null;

  const queryCache = new QueryCache({
    onError: (error) => {
      if (!queryClientRef) return;
      handleGlobalApiError(error, {
        queryClient: queryClientRef,
        source: "query",
        ...(options.onUnauthorized ? { onUnauthorized: options.onUnauthorized } : {}),
        ...(options.getCurrentPath ? { getCurrentPath: options.getCurrentPath } : {}),
        ...(options.notify ? { notify: options.notify } : {}),
      });
    },
  });

  const mutationCache = new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (!queryClientRef) return;
      const suppressGlobalToast = mutation.meta?.["suppressGlobalToast"] === true;
      handleGlobalApiError(error, {
        queryClient: queryClientRef,
        source: "mutation",
        ...(suppressGlobalToast ? { suppressGlobalToast: true } : {}),
        ...(options.onUnauthorized ? { onUnauthorized: options.onUnauthorized } : {}),
        ...(options.getCurrentPath ? { getCurrentPath: options.getCurrentPath } : {}),
        ...(options.notify ? { notify: options.notify } : {}),
      });
    },
  });

  const queryClient = new QueryClient({
    queryCache,
    mutationCache,
    defaultOptions: {
      queries: {
        staleTime: STALE_TIMES.DEFAULT,
        retry: options.retry ?? defaultQueryRetry,
        retryDelay: options.retryDelay ?? defaultQueryRetryDelay,
      },
    },
  });

  queryClientRef = queryClient;
  return queryClient;
}
