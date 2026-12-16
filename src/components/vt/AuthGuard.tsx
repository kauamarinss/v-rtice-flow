import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { hasRecentUnauthorizedRedirect, isUnauthorizedError } from "@/lib/apiErrorHandler";
import type { SessionState } from "@/types/verticeApi";
import { ApiErrorState } from "./ApiErrorState";
import { isPublicAuthPath } from "./nav";
import { SESSION_QUERY_KEY, useSession } from "./session";
import { OpaqueSurface } from "./surfaces";

function AuthGuardSkeleton() {
  return (
    <div
      data-testid="auth-guard-skeleton"
      role="status"
      aria-busy="true"
      aria-label="Verificando sessão..."
      className="flex min-h-screen items-center justify-center bg-vt-canvas px-4 py-10"
    >
      <OpaqueSurface className="w-full max-w-[440px] space-y-5 p-7 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="size-9 animate-pulse rounded-control bg-vt-surface-hover" />
          <div className="space-y-2">
            <div className="h-3.5 w-32 animate-pulse rounded-md bg-vt-surface-hover" />
            <div className="h-3 w-48 animate-pulse rounded-md bg-vt-surface-subtle" />
          </div>
        </div>
        <div className="space-y-2.5 pt-1">
          <div className="h-10 w-full animate-pulse rounded-control bg-vt-surface-subtle" />
          <div className="h-10 w-5/6 animate-pulse rounded-control bg-vt-surface-subtle" />
        </div>
      </OpaqueSurface>
    </div>
  );
}

/**
 * Guarda de autenticação *fail-closed* para rotas privadas:
 * - Em rotas públicas (`/login`, `/reset-password`, `/invite/*`), renderiza `children` diretamente.
 * - Em rotas privadas, nunca renderiza `children` quando `!session || !session.authenticated`:
 *   1. Sessão anônima (`authenticated === false`) ou erro `401` → redireciona para `/login`.
 *   2. Erro diferente de `401` (ex.: `500`, timeout, rede) → exibe `ApiErrorState` com botão **Tentar novamente**.
 *   3. Carregando ou sem sessão resolvida → exibe skeleton limpo.
 *   4. Somente com `session.authenticated === true` → renderiza `children`.
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { session, isFetching, isError, error, refetchSession } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });
  const isPublic = isPublicAuthPath(location.pathname);

  const effectiveSession = qc.getQueryData<SessionState>(SESSION_QUERY_KEY) ?? session;
  const isAuthenticated = effectiveSession?.authenticated === true;
  const isUnauthorizedFailure = isError && isUnauthorizedError(error);
  const shouldRedirectToLogin =
    !isPublic &&
    !isAuthenticated &&
    (effectiveSession?.authenticated === false || isUnauthorizedFailure);

  useEffect(() => {
    if (!shouldRedirectToLogin) return;
    if (hasRecentUnauthorizedRedirect(qc)) return;
    const searchStr = typeof location.searchStr === "string" ? location.searchStr : "";
    const target = `${location.pathname}${searchStr}`;
    void navigate({
      to: "/login",
      search: target && target !== "/" ? { redirect: target } : {},
      replace: true,
    });
  }, [shouldRedirectToLogin, location.pathname, location.searchStr, navigate, qc]);

  if (isPublic) {
    return <>{children}</>;
  }

  if (isAuthenticated) {
    return <>{children}</>;
  }

  if (shouldRedirectToLogin) {
    return null;
  }

  if (isError) {
    return (
      <div
        data-testid="auth-guard-error"
        className="flex min-h-screen flex-col items-center justify-center gap-6 bg-vt-canvas px-4 py-10 text-vt-graphite"
      >
        <img src="/brand/vertice-horizontal-fundo-claro.svg" alt="Vértice" className="h-7 w-auto" />
        <ApiErrorState
          error={error}
          onRetry={() => void refetchSession()}
          isRetrying={isFetching}
        />
      </div>
    );
  }

  return <AuthGuardSkeleton />;
}
