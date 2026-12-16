import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { buildSecurityHeaders } from "./lib/securityHeaders";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

const productionSecurityHeaders = import.meta.env.PROD
  ? buildSecurityHeaders({
      apiBaseUrl:
        typeof import.meta.env["VITE_API_BASE_URL"] === "string"
          ? import.meta.env["VITE_API_BASE_URL"]
          : "",
      frameAncestors:
        typeof import.meta.env["VITE_CSP_FRAME_ANCESTORS"] === "string"
          ? import.meta.env["VITE_CSP_FRAME_ANCESTORS"]
          : "'none'",
    })
  : null;

const securityHeadersMiddleware = createMiddleware().server(async ({ next }) => {
  const result = await next();
  if (productionSecurityHeaders) {
    for (const [name, value] of Object.entries(productionSecurityHeaders)) {
      result.response.headers.set(name, value);
    }
  }
  return result;
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.
export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware, csrfMiddleware, securityHeadersMiddleware],
}));
