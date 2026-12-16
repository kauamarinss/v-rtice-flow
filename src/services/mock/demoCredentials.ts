import type { DemoAccessHints } from "@/types/verticeApi";

/**
 * Credenciais demonstrativas exclusivas do Modo Protótipo local (`VITE_USE_MOCK_API !== "false"`).
 * Nunca importe este módulo fora de `src/services/mock/*` ou testes automatizados.
 * A exposição para a UI ocorre exclusivamente via `IPrototypeTools.getDemoAccessHints()`.
 */
export const CEO_DEMO_NAME = "Kauã Marins";
export const CEO_DEMO_EMAIL = "kaua.marins@vertice.ai";
/** Senha demonstrativa de ambiente de teste para desbloquear o modo multi-perfil do CEO (UI-HONESTY-01). */
export const CEO_DEMO_PASSCODE = "vertice-ceo";
/** Senha demonstrativa única para login de contas corporativas no Modo Protótipo local (UI-HONESTY-01). */
export const DEMO_USER_PASSWORD = "Vertice2026";

export function getDemoAccessHintsOp(): DemoAccessHints {
  return {
    ceoName: CEO_DEMO_NAME,
    ceoEmail: CEO_DEMO_EMAIL,
    ceoPasscode: CEO_DEMO_PASSCODE,
    demoUserPassword: DEMO_USER_PASSWORD,
  };
}
