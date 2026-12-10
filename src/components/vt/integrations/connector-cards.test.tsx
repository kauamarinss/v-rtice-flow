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
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { IntegrationsPage } from "@/routes/integrations.index";

function renderIntegrationsApp() {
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

  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: IntegrationsPage,
  });

  const integrationDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: () => <div data-testid="integration-detail-stub">Detalhe integração</div>,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <div>Entrar</div>,
  });

  const routeTree = rootRoute.addChildren([integrationsRoute, integrationDetailRoute, loginRoute]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/integrations"] }),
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

describe("Integrações — Cartões de Conectores e KPIs", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("renders category in ConnectorCard header, status (Disponível / Prévia Beta / Planejado) in footer alongside Configurar, and omits (demo) in active connections KPI", async () => {
    renderIntegrationsApp();

    // 1. Active connections KPI must not carry residual "(demo)" suffix
    const activeKpi = await screen.findByTestId("kpi-active-connections", {}, { timeout: 4000 });
    expect(activeKpi).toHaveTextContent("Contas configuradas");
    expect(activeKpi).not.toHaveTextContent("(demo)");

    // 2. ConnectorCard (available): Google Sheets
    const sheetsHeader = await screen.findByTestId("connector-card-header-google-sheets");
    const sheetsFooter = screen.getByTestId("connector-card-footer-google-sheets");
    expect(sheetsHeader).toHaveTextContent("Google Workspace");
    expect(sheetsHeader).not.toHaveTextContent("Disponível");
    expect(sheetsFooter).toHaveTextContent("Disponível");
    expect(within(sheetsFooter).getByTestId("connector-configure-google-sheets")).toHaveTextContent(
      "Configurar",
    );

    // 3. ConnectorCard (beta_preview): Google Calendar
    const calendarHeader = screen.getByTestId("connector-card-header-google-calendar");
    const calendarFooter = screen.getByTestId("connector-card-footer-google-calendar");
    expect(calendarHeader).toHaveTextContent("Google Workspace");
    expect(calendarHeader).not.toHaveTextContent("Prévia Beta");
    expect(calendarFooter).toHaveTextContent("Prévia Beta");
    expect(
      within(calendarFooter).getByTestId("connector-configure-google-calendar"),
    ).toHaveTextContent("Configurar");

    // 4. ConnectorCard (planned): BigQuery
    const bigqueryHeader = screen.getByTestId("connector-card-header-bigquery");
    const bigqueryFooter = screen.getByTestId("connector-card-footer-bigquery");
    expect(bigqueryHeader).toHaveTextContent("Dados");
    expect(bigqueryHeader).not.toHaveTextContent("Planejado");
    expect(bigqueryFooter).toHaveTextContent("Planejado");
    expect(within(bigqueryFooter).getByTestId("connector-configure-bigquery")).toHaveTextContent(
      "Configurar",
    );
  });
});
