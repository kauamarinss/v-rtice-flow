export interface BuildSecurityHeadersOptions {
  apiBaseUrl: string;
  frameAncestors: string;
}

const DEFAULT_FRAME_ANCESTORS = "'none'";

function hasForbiddenHeaderChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x3b || code === 0x2c) {
      return true;
    }
  }
  return false;
}

function extractApiOrigin(apiBaseUrl: string): string | null {
  const trimmed = apiBaseUrl.trim();
  if (!trimmed || hasForbiddenHeaderChar(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.origin || parsed.origin === "null") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function sanitizeHttpsOrigin(token: string): string | null {
  if (!token.toLowerCase().startsWith("https://")) {
    return null;
  }

  try {
    const parsed = new URL(token);
    if (parsed.protocol !== "https:") {
      return null;
    }
    if (
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.pathname !== "/" ||
      parsed.search !== "" ||
      parsed.hash !== "" ||
      token.endsWith("/")
    ) {
      return null;
    }
    if (!parsed.origin || parsed.origin === "null" || /[*?<>'"\\]/.test(parsed.hostname)) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function sanitizeFrameAncestors(rawFrameAncestors: string): string {
  if (typeof rawFrameAncestors !== "string") {
    return DEFAULT_FRAME_ANCESTORS;
  }
  if (hasForbiddenHeaderChar(rawFrameAncestors)) {
    return DEFAULT_FRAME_ANCESTORS;
  }

  const trimmed = rawFrameAncestors.trim();
  if (!trimmed) {
    return DEFAULT_FRAME_ANCESTORS;
  }

  const tokens = trimmed.split(/ +/);
  if (tokens.length === 1 && tokens[0] === DEFAULT_FRAME_ANCESTORS) {
    return DEFAULT_FRAME_ANCESTORS;
  }

  const validated: string[] = [];
  for (const token of tokens) {
    if (token === "'self'") {
      validated.push("'self'");
      continue;
    }

    const origin = sanitizeHttpsOrigin(token);
    if (!origin) {
      return DEFAULT_FRAME_ANCESTORS;
    }
    validated.push(origin);
  }

  return validated.length > 0 ? validated.join(" ") : DEFAULT_FRAME_ANCESTORS;
}

/**
 * Monta os cabeçalhos HTTP de segurança aplicados às respostas SSR em produção.
 *
 * - `'unsafe-inline'` em `script-src`: exigido pelos scripts inline de scroll/hidratação
 *   emitidos pelo TanStack Start no HTML SSR (remoção depende de nonce por requisição).
 * - `'unsafe-inline'` em `style-src`: exigido por atributos `style` do React.
 * - `X-Frame-Options: DENY`: emitido apenas quando `frame-ancestors` é `'none'`.
 */
export function buildSecurityHeaders({
  apiBaseUrl,
  frameAncestors,
}: BuildSecurityHeadersOptions): Record<string, string> {
  const apiOrigin = extractApiOrigin(apiBaseUrl);
  const safeFrameAncestors = sanitizeFrameAncestors(frameAncestors);
  const connectSrc = apiOrigin ? `'self' ${apiOrigin}` : "'self'";

  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connectSrc}`,
    `frame-ancestors ${safeFrameAncestors}`,
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

  const headers: Record<string, string> = {
    "Content-Security-Policy": csp,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  };

  if (safeFrameAncestors === DEFAULT_FRAME_ANCESTORS) {
    headers["X-Frame-Options"] = "DENY";
  }

  return headers;
}
