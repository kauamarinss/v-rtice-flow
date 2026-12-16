import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthGuard } from "@/components/vt/AuthGuard";
import { SESSION_QUERY_KEY, SessionProvider } from "@/components/vt/session";
import { SessionExpiryWatcher } from "@/components/vt/SessionExpiryWatcher";
import * as apiClientModule from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import { buildTestSession } from "@/test/renderWithSession";
import type { AuthenticatedSession, SessionState } from "@/types/verticeApi";

function renderWatcherHarness(options: {
  initialSession: AuthenticatedSession;
  renewSessionMock?: () => Promise<AuthenticatedSession>;
  logoutMock?: () => Promise<SessionState>;
  initialPath?: string;
}) {
  const { initialSession, renewSessionMock, logoutMock, initialPath = "/inbox" } = options;

  const baseClient = apiClientModule.createApiClient({ useMockApi: true });
  vi.spyOn(apiClientModule, "getApiClient").mockReturnValue({
    ...baseClient,
    getSession: vi.fn().mockResolvedValue(initialSession),
    renewSession:
      renewSessionMock ??
      vi.fn().mockResolvedValue({
        ...initialSession,
        expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
      }),
    logout: logoutMock ?? vi.fn().mockResolvedValue({ authenticated: false }),
  });

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  queryClient.setQueryData<SessionState>(SESSION_QUERY_KEY, initialSession);
  queryClient.setQueryData(queryKeys.workflows.list(initialSession.active_organization.id), {
    items: [],
    next_cursor: null,
    total: 0,
  });

  const rootRoute = createRootRoute({
    component: () => (
      <AuthGuard>
        <Outlet />
      </AuthGuard>
    ),
  });

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => (
      <div data-testid="private-inbox">
        <span>Central de operações</span>
        <SessionExpiryWatcher />
      </div>
    ),
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    validateSearch: (search: Record<string, unknown>): { redirect?: string; reason?: string } => ({
      ...(typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {}),
      ...(typeof search["reason"] === "string" ? { reason: search["reason"] } : {}),
    }),
    component: () => <div data-testid="login-screen">Tela de login</div>,
  });

  const routeTree = rootRoute.addChildren([inboxRoute, loginRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <RouterProvider router={router} />
      </SessionProvider>
    </QueryClientProvider>,
  );

  return {
    router,
    queryClient,
    ...rendered,
  };
}

describe("LV-52 (B02) — SessionExpiryWatcher (UI)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T14:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("exibe o modal de aviso exatamente a 120 s do fim, faz contagem regressiva e 'Continuar conectado' estende expires_at", async () => {
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    const initialSession: AuthenticatedSession = {
      ...buildTestSession("org_admin"),
      // 15 minutos a partir de 14:00:00 -> expira às 14:15:00; aviso começa às 14:13:00 (120 s antes)
      expires_at: "2026-12-16T14:15:00.000Z",
    };

    const renewedExpiresAt = "2026-12-16T14:28:05.000Z";
    const renewSessionMock = vi.fn<() => Promise<AuthenticatedSession>>().mockResolvedValue({
      ...initialSession,
      expires_at: renewedExpiresAt,
    });

    const { queryClient } = renderWatcherHarness({
      initialSession,
      renewSessionMock,
    });

    // Aguarda roteador montar /inbox
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("private-inbox")).toBeInTheDocument();
    expect(screen.queryByTestId("session-expiry-modal")).not.toBeInTheDocument();
    // Sem setInterval antes da janela de aviso
    expect(setIntervalSpy).not.toHaveBeenCalled();

    // Avança 12 min (faltam 3 min): ainda sem aviso e sem intervalo
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12 * 60_000);
    });
    expect(screen.queryByTestId("session-expiry-modal")).not.toBeInTheDocument();
    expect(setIntervalSpy).not.toHaveBeenCalled();

    // Avança mais 1 min (faltam exatamente 120 s): aviso abre com "Sua sessão expira em 02:00"
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByTestId("session-expiry-modal")).toBeInTheDocument();
    expect(screen.getByText("Sua sessão expira em 02:00")).toBeInTheDocument();
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    // Avança 5 s: contagem atualiza para 01:55
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(screen.getByText("Sua sessão expira em 01:55")).toBeInTheDocument();

    // Clica em "Continuar conectado" -> chama renewSession, atualiza cache e fecha o modal
    await act(async () => {
      fireEvent.click(screen.getByTestId("session-expiry-renew-btn"));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(renewSessionMock).toHaveBeenCalledTimes(1);
    const updatedSession = queryClient.getQueryData<SessionState>(SESSION_QUERY_KEY);
    expect(updatedSession?.authenticated).toBe(true);
    if (!updatedSession?.authenticated) throw new Error("Expected renewed session");
    expect(updatedSession.expires_at).toBe(renewedExpiresAt);
    expect(screen.queryByTestId("session-expiry-modal")).not.toBeInTheDocument();
  });

  it("ao expirar sem renovação, limpa cache multi-tenant e redireciona para /login?reason=session_expired", async () => {
    const initialSession: AuthenticatedSession = {
      ...buildTestSession("org_admin"),
      // Já dentro da janela de aviso (10 s restantes)
      expires_at: "2026-12-16T14:00:10.000Z",
    };

    const { router, queryClient } = renderWatcherHarness({
      initialSession,
      initialPath: "/inbox",
    });

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("session-expiry-modal")).toBeInTheDocument();
    expect(screen.getByText("Sua sessão expira em 00:10")).toBeInTheDocument();

    // Avança 10 s até vencer o prazo
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
      await Promise.resolve();
    });

    // Cache não-sessão limpo e sessão marcada como anônima
    expect(queryClient.getQueryData<SessionState>(SESSION_QUERY_KEY)).toEqual({
      authenticated: false,
    });
    expect(
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey),
    ).toEqual([["session"]]);

    // Redirecionamento preserva reason=session_expired
    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.search).toMatchObject({
      reason: "session_expired",
      redirect: "/inbox",
    });
    expect(screen.getByTestId("login-screen")).toBeInTheDocument();
  });

  it("permite encerrar a sessão pelo botão 'Sair' e limpa timers no desmonte", async () => {
    const clearIntervalSpy = vi.spyOn(window, "clearInterval");
    const logoutMock = vi.fn<() => Promise<SessionState>>().mockResolvedValue({
      authenticated: false,
    });
    const initialSession: AuthenticatedSession = {
      ...buildTestSession("org_admin"),
      expires_at: "2026-12-16T14:01:00.000Z",
    };

    const { unmount } = renderWatcherHarness({
      initialSession,
      logoutMock,
    });

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("session-expiry-modal")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId("session-expiry-logout-btn"));
      await Promise.resolve();
    });

    expect(logoutMock).toHaveBeenCalledTimes(1);
    unmount();
    expect(clearIntervalSpy).toHaveBeenCalled();
  });
});
