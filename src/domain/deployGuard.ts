export interface MockDeployGuardInput {
  isProduction: boolean;
  isMockMode: boolean;
  allowMockInProduction: boolean;
}

/**
 * Determina se o modo mock deve ser bloqueado no ambiente atual.
 * Retorna `true` exclusivamente em builds de produção rodando em modo mock
 * sem autorização explícita via `VITE_ALLOW_MOCK_IN_PRODUCTION=true`.
 */
export function isMockBlocked({
  isProduction,
  isMockMode,
  allowMockInProduction,
}: MockDeployGuardInput): boolean {
  return isProduction && isMockMode && !allowMockInProduction;
}
