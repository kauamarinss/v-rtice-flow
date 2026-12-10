import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { RunsPage } from "@/routes/runs.index";

function renderRunsApp() {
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
    component: RunsPage,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Detalhe</div>,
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
    runsRoute,
    runDetailRoute,
    flowsRoute,
    flowDetailRoute,
    billingRoute,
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

describe("Execuções — Filtro por Período com VtDateRangePicker", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("filters /runs with VtDateRangePicker using presets (Todo o período / Hoje / Últimos 7 dias) and custom date ranges", async () => {
    renderRunsApp();

    // Initial state: Todo o período displays all seeded runs (Nov 27–29)
    await screen.findByTestId("run-row-run_1043", {}, { timeout: 4000 });
    expect(screen.getByTestId("run-row-run_1038")).toBeInTheDocument();
    expect(screen.getByTestId("run-row-run_1037")).toBeInTheDocument();

    const periodContainer = screen.getByTestId("runs-period-filter");
    const trigger = within(periodContainer).getByTestId("date-range-picker-trigger");
    expect(trigger).toHaveTextContent("Todo o período");

    // 1. Preset "Hoje" (anchored to latest run 2026-11-29): keeps run_1043, filters out Nov 28 & Nov 27
    fireEvent.click(trigger);
    expect(await screen.findByTestId("date-preset-all")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("date-preset-today"));

    await waitFor(() => {
      expect(within(periodContainer).getByTestId("date-range-picker-trigger")).toHaveTextContent(
        /Hoje/i,
      );
      expect(screen.getByTestId("run-row-run_1043")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1038")).not.toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1037")).not.toBeInTheDocument();
    });

    // 2. Preset "Últimos 7 dias": brings back Nov 27 & Nov 28 alongside Nov 29
    fireEvent.click(within(periodContainer).getByTestId("date-range-picker-trigger"));
    fireEvent.click(await screen.findByTestId("date-preset-7d"));

    await waitFor(() => {
      expect(within(periodContainer).getByTestId("date-range-picker-trigger")).toHaveTextContent(
        /Últimos 7 dias/i,
      );
      expect(screen.getByTestId("run-row-run_1043")).toBeInTheDocument();
      expect(screen.getByTestId("run-row-run_1038")).toBeInTheDocument();
      expect(screen.getByTestId("run-row-run_1037")).toBeInTheDocument();
    });

    // 3. Custom date range (2026-11-27 – 2026-11-28): shows only run_1038 and run_1037
    fireEvent.click(within(periodContainer).getByTestId("date-range-picker-trigger"));
    const startInput = await screen.findByTestId("date-range-start-input");
    const endInput = screen.getByTestId("date-range-end-input");
    fireEvent.change(startInput, { target: { value: "2026-11-27" } });
    fireEvent.change(endInput, { target: { value: "2026-11-28" } });
    fireEvent.click(screen.getByTestId("date-range-apply-btn"));

    await waitFor(() => {
      expect(within(periodContainer).getByTestId("date-range-picker-trigger")).toHaveTextContent(
        "27/11/2026 – 28/11/2026",
      );
      expect(screen.getByTestId("run-row-run_1038")).toBeInTheDocument();
      expect(screen.getByTestId("run-row-run_1037")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1043")).not.toBeInTheDocument();
    });

    // 4. Return to "Todo o período" via preset
    fireEvent.click(within(periodContainer).getByTestId("date-range-picker-trigger"));
    fireEvent.click(await screen.findByTestId("date-preset-all"));

    await waitFor(() => {
      expect(within(periodContainer).getByTestId("date-range-picker-trigger")).toHaveTextContent(
        "Todo o período",
      );
      expect(screen.getByTestId("run-row-run_1043")).toBeInTheDocument();
      expect(screen.getByTestId("run-row-run_1038")).toBeInTheDocument();
      expect(screen.getByTestId("run-row-run_1037")).toBeInTheDocument();
    });
  });
});
