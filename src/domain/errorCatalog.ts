/**
 * @migrate-to-backend
 * Catálogo canônico de códigos de erro da API Vértice ↔ FastAPI.
 *
 * Fonte única de verdade para o mapeamento código → status HTTP e mensagem padrão
 * (exportada para o backend em `docs/contract-fixtures/errors.json`).
 * Códigos de escopo `"client_only"` (`NETWORK_ERROR`, `TIMEOUT_ERROR`) são gerados
 * apenas no adaptador HTTP do navegador e não são emitidos pelo servidor FastAPI.
 */

import type { ApiErrorCode } from "@/types/verticeApi";

export type ErrorCodeScope = "server" | "client_only";

export interface ErrorCatalogEntry {
  status: number;
  default_message: string;
  scope: ErrorCodeScope;
}

export interface ErrorsFixture {
  schema_version: "1.0.0";
  errors: Record<ApiErrorCode, ErrorCatalogEntry>;
}

/**
 * Mapa canônico `ApiErrorCode -> HTTP status`.
 * Cada código tem exatamente um status HTTP canônico (0 para `NETWORK_ERROR` sem resposta).
 */
export const ERROR_STATUS: Readonly<Record<ApiErrorCode, number>> = {
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  MFA_INVALID_CODE: 401,
  MFA_CHALLENGE_EXPIRED: 401,
  SSO_ASSERTION_INVALID: 401,

  FORBIDDEN: 403,
  MODULE_DISABLED: 403,
  CSRF_TOKEN_INVALID: 403,
  SSO_DOMAIN_NOT_ALLOWED: 403,
  SSO_USER_NOT_PROVISIONED: 403,

  NOT_FOUND: 404,

  REVISION_CONFLICT: 409,
  DEPENDENCY_CONFLICT: 409,
  INVALID_STATE: 409,
  DUPLICATE_RESOURCE: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  GOVERNANCE_BLOCKED: 409,
  QUOTA_EXCEEDED: 409,

  PAYLOAD_TOO_LARGE: 413,

  UNSUPPORTED_MEDIA_TYPE: 415,

  VALIDATION_ERROR: 422,

  ACCOUNT_LOCKED: 423,

  RATE_LIMITED: 429,

  INTERNAL_ERROR: 500,

  SERVICE_UNAVAILABLE: 503,

  // Códigos exclusivos do cliente HTTP (não emitidos pelo backend FastAPI)
  TIMEOUT_ERROR: 408,
  NETWORK_ERROR: 0,
};

export const ERROR_DEFAULT_MESSAGES: Readonly<Record<ApiErrorCode, string>> = {
  UNAUTHORIZED: "Sua sessão expirou. Faça login novamente para continuar.",
  INVALID_CREDENTIALS: "E-mail ou senha incorretos.",
  MFA_INVALID_CODE: "Código de verificação inválido.",
  MFA_CHALLENGE_EXPIRED: "Desafio de verificação expirado. Inicie o fluxo novamente.",
  SSO_ASSERTION_INVALID: "Asserção ou token de autenticação SSO inválido ou expirado.",

  FORBIDDEN: "Você não tem permissão para executar esta operação.",
  MODULE_DISABLED: "Este módulo não está habilitado no plano atual da organização.",
  CSRF_TOKEN_INVALID: "Token de segurança CSRF inválido ou expirado.",
  SSO_DOMAIN_NOT_ALLOWED: "Domínio de e-mail não autorizado para login via SSO nesta organização.",
  SSO_USER_NOT_PROVISIONED: "Usuário não provisionado ou desativado nesta organização.",

  NOT_FOUND: "Recurso não encontrado na organização ativa.",

  REVISION_CONFLICT: "O recurso foi alterado por outra pessoa. Recarregue a versão atual.",
  DEPENDENCY_CONFLICT: "Operação bloqueada por dependências ativas vinculadas a este recurso.",
  INVALID_STATE: "A operação não é permitida no estado atual do recurso.",
  DUPLICATE_RESOURCE: "Já existe um registro com este identificador na organização.",
  IDEMPOTENCY_KEY_REUSED: "Chave de idempotência já utilizada com payload diferente.",
  GOVERNANCE_BLOCKED: "Operação bloqueada por política de governança da organização.",
  QUOTA_EXCEEDED: "Limite contratado da organização atingido. Solicite ampliação de capacidade.",

  PAYLOAD_TOO_LARGE: "O arquivo ou payload excede o tamanho máximo permitido.",

  UNSUPPORTED_MEDIA_TYPE: "Tipo de arquivo ou formato de conteúdo não suportado.",

  VALIDATION_ERROR: "Alguns campos precisam de correção antes de continuar.",

  ACCOUNT_LOCKED: "Conta temporariamente bloqueada devido a múltiplas tentativas inválidas.",

  RATE_LIMITED: "Muitas requisições em sequência. Aguarde alguns instantes.",

  INTERNAL_ERROR: "Erro interno ao processar a solicitação no servidor da Vértice.",

  SERVICE_UNAVAILABLE: "Serviço temporariamente indisponível. Tente novamente em instantes.",

  TIMEOUT_ERROR: "A requisição excedeu o tempo limite. Tente novamente.",
  NETWORK_ERROR: "Não foi possível conectar ao servidor. Verifique sua conexão.",
};

export const CLIENT_ONLY_ERROR_CODES: readonly ApiErrorCode[] = ["TIMEOUT_ERROR", "NETWORK_ERROR"];

const CLIENT_ONLY_SET: ReadonlySet<ApiErrorCode> = new Set(CLIENT_ONLY_ERROR_CODES);

export const ALL_API_ERROR_CODES: readonly ApiErrorCode[] = Object.keys(
  ERROR_STATUS,
) as ApiErrorCode[];

export const SERVER_ERROR_CODES: readonly ApiErrorCode[] = ALL_API_ERROR_CODES.filter(
  (code) => !CLIENT_ONLY_SET.has(code),
);

export function isClientOnlyErrorCode(code: ApiErrorCode): boolean {
  return CLIENT_ONLY_SET.has(code);
}

/**
 * Gera de forma pura e determinística o catálogo de erros exportado em
 * `docs/contract-fixtures/errors.json` para consumo do backend FastAPI (BE-03).
 */
export function buildErrorsFixture(): ErrorsFixture {
  const errors = {} as Record<ApiErrorCode, ErrorCatalogEntry>;
  for (const code of ALL_API_ERROR_CODES) {
    errors[code] = {
      status: ERROR_STATUS[code],
      default_message: ERROR_DEFAULT_MESSAGES[code],
      scope: CLIENT_ONLY_SET.has(code) ? "client_only" : "server",
    };
  }
  return {
    schema_version: "1.0.0",
    errors,
  };
}

export function serializeErrorsFixture(fixture: ErrorsFixture): string {
  return `${JSON.stringify(fixture, null, 2)}\n`;
}
