import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import type { SessionState } from "@/types/verticeApi";
import { isPublicAuthPath } from "./nav";
import { SESSION_QUERY_KEY, useSession } from "./session";

/**
 * Guarda de autenticação para rotas privadas:
 * quando o usuário encerra a sessão (`authenticated === false`), qualquer tentativa de
 * acessar uma rota privada redireciona imediatamente para `/login?redirect=<rota_atual>`.
 * Mantém compatibilidade com a primeira carga fria do protótipo (onde o seed nasce autenticado).
 */
export function AuthGuard({ children }: { children: ReactNode }) {
  const { session, isLoading } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useRouterState({ select: (s) => s.location });
  const isPublic = isPublicAuthPath(location.pathname);

  const effectiveSession = qc.getQueryData<SessionState>(SESSION_QUERY_KEY) ?? session;
  const isLoggedOutOnPrivateRoute =
    !isPublic && !isLoading && effectiveSession !== null && !effectiveSession.authenticated;

  useEffect(() => {
    if (!isLoggedOutOnPrivateRoute) return;
    const searchStr = typeof location.searchStr === "string" ? location.searchStr : "";
    const target = `${location.pathname}${searchStr}`;
    void navigate({
      to: "/login",
      search: target && target !== "/" ? { redirect: target } : {},
      replace: true,
    });
  }, [isLoggedOutOnPrivateRoute, location.pathname, location.searchStr, navigate]);

  if (isLoggedOutOnPrivateRoute) {
    return null;
  }

  return <>{children}</>;
}
