/**
 * Leitura segura de cookies no navegador (compatível com SSR).
 * Utilizada para ler o cookie `vt_csrf` no padrão double-submit CSRF.
 */
export function readCookie(name: string): string | null {
  if (typeof document === "undefined" || typeof document.cookie !== "string") {
    return null;
  }
  const target = name.trim();
  if (!target || !document.cookie) {
    return null;
  }

  const pairs = document.cookie.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex === -1) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (key !== target) continue;
    const rawValue = pair.slice(eqIndex + 1).trim();
    if (!rawValue) return null;
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}
