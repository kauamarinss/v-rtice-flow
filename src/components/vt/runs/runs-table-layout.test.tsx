import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { AI_BILLING_MODE_LABELS } from "@/lib/tenant";
import { RunsPage } from "@/routes/runs.index";
import { getApiClient } from "@/services/apiClient";

const ORIGINAL_INNER_WIDTH = window.innerWidth;
const ORIGINAL_MATCH_MEDIA = window.matchMedia;

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => {
      const maxMatch = /\(max-width:\s*(\d+)px\)/.exec(query);
      const minMatch = /\(min-width:\s*(\d+)px\)/.exec(query);
      let matches = false;
      if (maxMatch?.[1]) {
        matches = width <= Number.parseInt(maxMatch[1], 10);
      } else if (minMatch?.[1]) {
        matches = width >= Number.parseInt(minMatch[1], 10);
      }
      return {
        matches,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => {},
      };
    },
  });
  window.dispatchEvent(new Event("resize"));
}

function renderRunsShell() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => (
      <AppShell>
        <Outlet />
      </AppShell>
    ),
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <RunsPage />,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Detalhe Execução</div>,
  });

  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-stub">Automações</div>,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div data-testid="flow-detail-stub">Editor</div>,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <div>Entrar</div>,
  });

  const routeTree = rootRoute.addChildren([
    runsRoute,
    runDetailRoute,
    flowsRoute,
    flowDetailRoute,
    loginRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/runs"] }),
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </PreferencesProvider>
    </QueryClientProvider>,
  );
}

describe("Execuções — Truncamento de Tabela e Rótulos Limpos", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    setViewportWidth(1440);
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: ORIGINAL_INNER_WIDTH,
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: ORIGINAL_MATCH_MEDIA,
    });
  });

  it("truncates AUTOMAÇÃO & VERSÃO column with full title hover tooltip in /runs and cleans residual internal codes", async () => {
    renderRunsShell();

    const runsTable = await screen.findByTestId("runs-list-table", {}, { timeout: 4000 });
    const workflowNameCellText = within(runsTable).getAllByTestId(/^run-workflow-name-/)[0];
    expect(workflowNameCellText).toBeDefined();
    expect(workflowNameCellText!.className).toContain("truncate");
    expect(workflowNameCellText!.className).toContain("overflow-hidden");
    expect(workflowNameCellText!.className).toContain("text-ellipsis");
    expect(workflowNameCellText!.className).toContain("whitespace-nowrap");
    expect(workflowNameCellText).toHaveAttribute("title");
    expect(workflowNameCellText!.getAttribute("title")!.length).toBeGreaterThan(5);

    const td = workflowNameCellText!.closest("td");
    expect(td?.className).toContain("max-w-[220px]");

    // Surgical polish checks: concise AI billing mode labels & no visible UI-HONESTY-01 code
    expect(AI_BILLING_MODE_LABELS.byok).toBe("BYOK (Chave própria)");
    expect(AI_BILLING_MODE_LABELS.managed_quota).toBe("Cota gerenciada");

    const mcpConnector = await getApiClient().getConnector("mcp-server");
    expect(mcpConnector.docs_notes).not.toContain("UI-HONESTY-01");

    const discovery = await getApiClient().discoverMcpServer({
      endpoint_url: "https://mcp.erp-fiscal.atlasvarejo.interno/v1/mcp",
      transport: "streamable_http",
      auth_method: "oauth_2_1",
      allows_fiscal_pii: false,
    });
    expect(discovery.notice).not.toContain("UI-HONESTY-01");
  });
});
