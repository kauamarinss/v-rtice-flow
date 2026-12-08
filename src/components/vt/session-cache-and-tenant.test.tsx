import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_QUERY_KEY,
  SessionProvider,
  useActiveOrgId,
  useSession,
} from "@/components/vt/session";
import { handleGlobalApiError } from "@/lib/apiErrorHandler";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getPrototypeTools } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import { buildTestSession } from "@/test/renderWithSession";
import { VerticeApiError, type SessionState } from "@/types/verticeApi";

function SessionProbe() {
  const { authenticated, logout } = useSession();
  const activeOrgId = useActiveOrgId();
  return (
    <div>
      <span data-testid="probe-authenticated">{authenticated ? "true" : "false"}</span>
      <span data-testid="probe-active-org-id">{activeOrgId ?? "null"}</span>
      <button
        type="button"
        data-testid="probe-logout-btn"
        onClick={() => {
          void logout();
        }}
      >
        Sair
      </button>
    </div>
  );
}

describe("LV-29 — Isolamento Multi-Tenant (A14), Limpeza de Cache (A13) e Dicas Demo (A03)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("clears all cached queries on logout leaving only ['session'] with { authenticated: false } (A13)", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const authSession = buildTestSession("org_admin");
    const orgId = authSession.active_organization.id;
    queryClient.setQueryData<SessionState>(SESSION_QUERY_KEY, authSession);
    queryClient.setQueryData(queryKeys.workflows.list(orgId), {
      items: [],
      next_cursor: null,
      total: 0,
    });
    queryClient.setQueryData(queryKeys.runs.list(orgId), {
      items: [],
      next_cursor: null,
      total: 0,
    });
    queryClient.setQueryData(queryKeys.billing.usage(orgId), { runs_used: 120 });
    queryClient.setQueryData(queryKeys.variables.list(orgId), []);

    expect(queryClient.getQueryCache().getAll().length).toBe(5);

    render(
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <SessionProbe />
        </SessionProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId("probe-authenticated")).toHaveTextContent("true");
    expect(screen.getByTestId("probe-active-org-id")).toHaveTextContent(orgId);

    await act(async () => {
      fireEvent.click(screen.getByTestId("probe-logout-btn"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("probe-authenticated")).toHaveTextContent("false");
      expect(screen.getByTestId("probe-active-org-id")).toHaveTextContent("null");
    });

    const remainingQueries = queryClient.getQueryCache().getAll();
    expect(remainingQueries.map((q) => q.queryKey)).toEqual([["session"]]);
    expect(queryClient.getQueryData<SessionState>(SESSION_QUERY_KEY)).toEqual({
      authenticated: false,
    });
  });

  it("removes all non-session cached queries and marks session anonymous on 401 UNAUTHORIZED (A13)", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const authSession = buildTestSession("org_admin");
    const orgId = authSession.active_organization.id;
    queryClient.setQueryData<SessionState>(SESSION_QUERY_KEY, authSession);
    queryClient.setQueryData(queryKeys.workflows.list(orgId), {
      items: [],
      next_cursor: null,
      total: 0,
    });
    queryClient.setQueryData(queryKeys.aiProviders.list(orgId), []);
    queryClient.setQueryData(queryKeys.team.members(orgId), {
      items: [],
      next_cursor: null,
      total: 0,
    });

    expect(queryClient.getQueryCache().getAll().length).toBe(4);

    const onUnauthorized = vi.fn();
    const outcome = handleGlobalApiError(
      new VerticeApiError("UNAUTHORIZED", 401, "Token expirado."),
      {
        queryClient,
        source: "query",
        getCurrentPath: () => "/inbox",
        onUnauthorized,
        notify: { error: vi.fn() },
      },
    );

    expect(outcome).toBe("unauthorized_redirected");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    const remainingQueries = queryClient.getQueryCache().getAll();
    expect(remainingQueries.map((q) => q.queryKey)).toEqual([["session"]]);
    expect(queryClient.getQueryData<SessionState>(SESSION_QUERY_KEY)).toEqual({
      authenticated: false,
    });
  });

  it("returns null from useActiveOrgId when unauthenticated without falling back to a hardcoded org (A14)", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData<SessionState>(SESSION_QUERY_KEY, { authenticated: false });

    render(
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <SessionProbe />
        </SessionProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("probe-authenticated")).toHaveTextContent("false");
    expect(screen.getByTestId("probe-active-org-id")).toHaveTextContent("null");
  });

  it("exposes demo access hints exclusively through IPrototypeTools in mock mode (A03)", async () => {
    const hints = await getPrototypeTools().getDemoAccessHints();
    expect(hints.ceoName).toBe("Kauã Marins");
    expect(hints.ceoEmail).toBe("kaua.marins@vertice.ai");
    expect(hints.ceoPasscode).toBe("vertice-ceo");
  });
});
