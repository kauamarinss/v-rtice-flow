import { useCallback, useRef } from "react";
import { createIdempotencyKey } from "@/domain/idempotency";

export interface IdempotencyKeyController {
  /**
   * Retorna a chave da intenção atual.
   * É criada na primeira submissão e mantida igual em novas tentativas
   * (inclusive após timeout ou erro de rede) até `reset()` ser chamado.
   */
  key: () => string;
  /**
   * Descarta a chave da intenção atual (chamar em sucesso ou ao fechar o modal/drawer).
   */
  reset: () => void;
}

/**
 * Controla uma `Idempotency-Key` vinculada à intenção do usuário na UI (`A02` / `LV-51`).
 */
export function useIdempotencyKey(): IdempotencyKeyController {
  const keyRef = useRef<string | null>(null);

  const key = useCallback((): string => {
    keyRef.current ??= createIdempotencyKey();
    return keyRef.current;
  }, []);

  const reset = useCallback((): void => {
    keyRef.current = null;
  }, []);

  return { key, reset };
}
