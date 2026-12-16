import type { MfaPolicy, PlatformRole } from "@/types/verticeApi";

/**
 * Regras puras de validação e política de MFA (TOTP e códigos de recuperação) — Vértice (`LV-53` / `B03`).
 *
 * @migrate-to-backend Estas regras devem ser replicadas com os mesmos casos de teste no backend
 * FastAPI (onde ocorrerá a verificação TOTP criptográfica real e o armazenamento exclusivo do hash
 * dos códigos de recuperação).
 */

export const MFA_CHALLENGE_TTL_MS = 5 * 60_000;
export const MFA_RECOVERY_CODES_COUNT = 10;

const TOTP_CODE_RE = /^\d{6}$/;
const RECOVERY_CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** Valida se o valor informado corresponde exatamente a um código TOTP de 6 dígitos (`^\d{6}$`). */
export function isTotpCode(code: string): boolean {
  return TOTP_CODE_RE.test(code);
}

/** Valida se o valor informado corresponde exatamente a um código de recuperação (`^[A-Z0-9]{4}-[A-Z0-9]{4}$`). */
export function isRecoveryCode(code: string): boolean {
  return RECOVERY_CODE_RE.test(code);
}

/**
 * Avalia se a política de MFA da organização exige que um usuário com determinado `PlatformRole`
 * esteja inscrito no segundo fator.
 * - `required_all`: exige inscrição de todos os usuários.
 * - `admins_only`: exige inscrição de `org_admin` e `super_admin`.
 * - `optional`: não exige inscrição obrigatória.
 */
export function isMfaRequiredByPolicy(policy: MfaPolicy, role: PlatformRole): boolean {
  if (policy === "required_all") return true;
  if (policy === "admins_only") {
    return role === "org_admin" || role === "super_admin";
  }
  return false;
}
