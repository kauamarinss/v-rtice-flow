import { useEffect, useState } from "react";

/**
 * Retorna o valor após `delayMs` milissegundos sem novas alterações.
 * Quando o valor é limpo para string vazia, aplica imediatamente para não atrasar resets explícitos.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    if (value === "" || delayMs <= 0) {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => {
      clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debounced;
}
