/**
 * Regras puras de expiração deslizante e janela de aviso de sessão — Vértice (`LV-52` / `B02`).
 *
 * @migrate-to-backend Estas regras devem ser replicadas com os mesmos casos de teste no backend
 * FastAPI para controle de expiração deslizante baseada em `OrgSecuritySettings.session_timeout_minutes`.
 */

export const DEFAULT_SESSION_WARNING_SECONDS = 120;
export const DEFAULT_SESSION_TIMEOUT_MINUTES = 480;

export type SessionExpiryStatus = "active" | "warning" | "expired";

export interface SessionExpiryState {
  status: SessionExpiryStatus;
  secondsLeft: number;
}

/**
 * Avalia o estado atual da sessão comparando `expiresAtIso` (ISO-8601 UTC) com `nowMs`.
 *
 * Política fail-closed:
 * - Timestamp inválido ou vencido (`expiresAtMs <= nowMs`) → `{ status: "expired", secondsLeft: 0 }`.
 * - Tempo restante dentro da janela de aviso (`secondsLeft <= warningSeconds`) → `"warning"`.
 * - Acima da janela de aviso → `"active"`.
 */
export function computeSessionExpiryState(
  expiresAtIso: string,
  nowMs: number,
  warningSeconds = DEFAULT_SESSION_WARNING_SECONDS,
): SessionExpiryState {
  const expiresAtMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresAtMs) || !Number.isFinite(nowMs)) {
    return { status: "expired", secondsLeft: 0 };
  }

  const remainingMs = expiresAtMs - nowMs;
  if (remainingMs <= 0) {
    return { status: "expired", secondsLeft: 0 };
  }

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const safeWarningSeconds =
    Number.isFinite(warningSeconds) && warningSeconds > 0 ? warningSeconds : 0;

  if (safeWarningSeconds > 0 && secondsLeft <= safeWarningSeconds) {
    return { status: "warning", secondsLeft };
  }

  return { status: "active", secondsLeft };
}

/**
 * Calcula o próximo timestamp ISO-8601 UTC de expiração deslizante a partir de `nowMs`
 * e `timeoutMinutes` configurado na organização.
 */
export function computeSessionExpiresAt(
  nowMs: number,
  timeoutMinutes = DEFAULT_SESSION_TIMEOUT_MINUTES,
): string {
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeMinutes =
    Number.isFinite(timeoutMinutes) && timeoutMinutes > 0
      ? timeoutMinutes
      : DEFAULT_SESSION_TIMEOUT_MINUTES;
  return new Date(safeNowMs + safeMinutes * 60_000).toISOString();
}

/** Formata segundos restantes no padrão `mm:ss` para exibição no aviso de expiração. */
export function formatSessionCountdown(secondsLeft: number): string {
  const clamped = Number.isFinite(secondsLeft) && secondsLeft > 0 ? Math.floor(secondsLeft) : 0;
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
