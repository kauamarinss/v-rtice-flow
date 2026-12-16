/**
 * Regras puras de descoberta de domínio, validação HTTPS e mapeamento de erros de SSO — Vértice (`LV-54` / `B04`).
 *
 * @migrate-to-backend A normalização de domínio e a validação de redirecionamento seguro devem ser
 * replicadas com os mesmos casos de teste no backend FastAPI junto ao callback `GET /api/v1/auth/sso/callback`.
 */

const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SsoCallbackErrorCode =
  "SSO_DOMAIN_NOT_ALLOWED" | "SSO_ASSERTION_INVALID" | "SSO_USER_NOT_PROVISIONED";

export const SSO_CALLBACK_ERROR_MESSAGES: Record<SsoCallbackErrorCode, string> = {
  SSO_DOMAIN_NOT_ALLOWED:
    "O domínio do seu e-mail não está autorizado para autenticação via SSO nesta organização.",
  SSO_ASSERTION_INVALID:
    "A resposta do provedor de identidade (SSO) é inválida ou expirou. Tente entrar novamente.",
  SSO_USER_NOT_PROVISIONED:
    "Sua conta ainda não está provisionada para acesso via SSO nesta organização. Solicite acesso ao administrador.",
};

/** Normaliza um domínio corporativo (minúsculas, sem espaços nem `@` inicial). */
export function normalizeSsoDomain(rawDomain: string): string {
  return rawDomain.trim().toLowerCase().replace(/^@+/, "");
}

/** Extrai e normaliza o domínio de um e-mail sintaticamente válido; retorna `null` se inválido. */
export function extractEmailDomain(rawEmail: string): string | null {
  const trimmed = rawEmail.trim().toLowerCase();
  if (!BASIC_EMAIL_RE.test(trimmed)) return null;
  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex === -1) return null;
  const domain = normalizeSsoDomain(trimmed.slice(atIndex + 1));
  return domain.length > 0 ? domain : null;
}

/** Valida que uma URL de redirecionamento externo utiliza estritamente o protocolo `https:`. */
export function isValidHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** Garante redirecionamento estritamente interno (evita open redirect em `/login`). */
export function resolveSafeAuthRedirect(raw: string | undefined): string {
  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.startsWith("/\\") ||
    raw.startsWith("/login")
  ) {
    return "/inbox";
  }
  return raw;
}

/** Retorna a mensagem amigável em português para códigos de `?sso_error=<código>`. */
export function getSsoCallbackErrorMessage(code: string): string {
  if (code in SSO_CALLBACK_ERROR_MESSAGES) {
    return SSO_CALLBACK_ERROR_MESSAGES[code as SsoCallbackErrorCode];
  }
  return "Não foi possível concluir a autenticação via SSO. Tente novamente ou contate o administrador.";
}
