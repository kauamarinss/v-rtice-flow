import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { OperationsPage } from "@/routes/inbox";

function renderInboxApp() {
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

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: OperationsPage,
  });

  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div>Automações</div>,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div>Editor</div>,
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div>Execuções</div>,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div>Detalhe</div>,
  });

  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <div>Uso e cotas</div>,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <div>Entrar</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    billingRoute,
    loginRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/inbox"] }),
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

describe("Operações — Cabeçalho Compacto e Restrições de Período em /inbox", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("keeps /inbox compact PageHeader subtitle free of duplicated prototype suffix while preserving global top-bar badge", async () => {
    renderInboxApp();

    const compactHeader = await screen.findByTestId("page-header-compact", {}, { timeout: 4000 });
    expect(compactHeader).not.toHaveTextContent("Modo Protótipo (Mocks Locais)");
    expect(screen.getByTestId("shell-prototype-badge")).toHaveTextContent(
      "Modo Protótipo (Mocks Locais)",
    );

    // /inbox keeps allowAllPeriod disabled by default
    fireEvent.click(within(compactHeader).getByTestId("date-range-picker-trigger"));
    expect(await screen.findByTestId("date-preset-today")).toBeInTheDocument();
    expect(screen.queryByTestId("date-preset-all")).not.toBeInTheDocument();
  });
});
