import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthGuard } from "@/components/vt/AuthGuard";
import { SESSION_QUERY_KEY, SessionProvider } from "@/components/vt/session";
import * as apiClientModule from "@/services/apiClient";
import { buildTestSession } from "@/test/renderWithSession";
import { VerticeApiError, type SessionState } from "@/types/verticeApi";

function renderGuardedRouter(options: {
  initialPath?: string;
  initialSession?: SessionState | null;
  getSessionMock?: () => Promise<SessionState>;
}) {
  const { initialPath = "/inbox", initialSession, getSessionMock } = options;

  if (getSessionMock) {
    const baseClient = apiClientModule.createApiClient({ useMockApi: true });
    vi.spyOn(apiClientModule, "getApiClient").mockReturnValue({
      ...baseClient,
      getSession: getSessionMock,
    });
  }

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  if (initialSession !== undefined && initialSession !== null) {
    queryClient.setQueryData<SessionState>(SESSION_QUERY_KEY, initialSession);
  }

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
    component: () => <div data-testid="private-secret-content">Conteúdo privado protegido</div>,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <div data-testid="public-login-screen">Tela pública de login</div>,
  });

  const routeTree = rootRoute.addChildren([inboxRoute, loginRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("AuthGuard (blindagem fail-closed A04)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never renders private children while session is null/loading and renders clean skeleton", async () => {
    const pendingSession = new Promise<SessionState>(() => {
      // Mantém a query de sessão em estado pendente (`session === null`, `isLoading === true`)
    });

    renderGuardedRouter({
      initialPath: "/inbox",
      getSessionMock: () => pendingSession,
    });

    expect(await screen.findByTestId("auth-guard-skeleton")).toBeInTheDocument();
    expect(screen.queryByTestId("private-secret-content")).not.toBeInTheDocument();
  });

  it("never renders private children when session is { authenticated: false } and redirects to /login", async () => {
    const { router } = renderGuardedRouter({
      initialPath: "/inbox",
      initialSession: { authenticated: false },
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });

    expect(await screen.findByTestId("public-login-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("private-secret-content")).not.toBeInTheDocument();
  });

  it("never renders private children on 500 error, renders ApiErrorState and retries via refetch", async () => {
    const getSessionMock = vi
      .fn<() => Promise<SessionState>>()
      .mockRejectedValueOnce(
        new VerticeApiError(
          "INTERNAL_ERROR",
          500,
          "Falha temporária no serviço de sessão.",
          [],
          "req_500_session",
        ),
      )
      .mockResolvedValueOnce(buildTestSession("org_admin"));

    renderGuardedRouter({
      initialPath: "/inbox",
      getSessionMock,
    });

    expect(await screen.findByTestId("api-error-state")).toBeInTheDocument();
    expect(screen.getByTestId("api-error-request-id")).toHaveTextContent("req_500_session");
    expect(screen.queryByTestId("private-secret-content")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("api-error-retry-btn"));

    expect(await screen.findByTestId("private-secret-content")).toBeInTheDocument();
    expect(getSessionMock).toHaveBeenCalledTimes(2);
  });

  it("redirects to /login and never renders private children on 401 UNAUTHORIZED error", async () => {
    const getSessionMock = vi
      .fn<() => Promise<SessionState>>()
      .mockRejectedValue(
        new VerticeApiError("UNAUTHORIZED", 401, "Sessão expirada.", [], "req_401_session"),
      );

    const { router } = renderGuardedRouter({
      initialPath: "/inbox",
      getSessionMock,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });

    expect(await screen.findByTestId("public-login-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("private-secret-content")).not.toBeInTheDocument();
  });

  it("renders private children only when session.authenticated === true", async () => {
    renderGuardedRouter({
      initialPath: "/inbox",
      initialSession: buildTestSession("operator"),
    });

    expect(await screen.findByTestId("private-secret-content")).toBeInTheDocument();
    expect(screen.queryByTestId("auth-guard-skeleton")).not.toBeInTheDocument();
    expect(screen.queryByTestId("api-error-state")).not.toBeInTheDocument();
  });
});
