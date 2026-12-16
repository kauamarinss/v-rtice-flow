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
    component: () => {
      const { id } = runDetailRoute.useParams();
      return <div data-testid="run-detail-stub">Execução {id}</div>;
    },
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

  const routeTree = rootRoute.addChildren([runsRoute, runDetailRoute, flowsRoute, flowDetailRoute]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/runs"] }),
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe("Execuções — Filtros por Texto, Automação e Período", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("filters /runs by text search, workflow and period", async () => {
    renderRunsApp();

    await screen.findByTestId("run-row-run_1040", {}, { timeout: 4000 });

    // Filter by workflow AUTO-02
    const wfSelect = screen.getByTestId("runs-workflow-filter");
    fireEvent.change(wfSelect, { target: { value: "wf_auto_02" } });

    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1043")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1040")).not.toBeInTheDocument();
    });

    // Clear and filter by period "Hoje" via standardized VtDateRangePicker
    fireEvent.click(screen.getByRole("button", { name: /Limpar filtros/i }));
    const periodGroup = screen.getByTestId("runs-period-filter");
    fireEvent.click(within(periodGroup).getByTestId("date-range-picker-trigger"));
    fireEvent.click(await screen.findByTestId("date-preset-today"));

    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1042")).toBeInTheDocument();
    });

    // Search by run ID
    const searchInput = screen.getByLabelText("Buscar execuções");
    fireEvent.change(searchInput, { target: { value: "run_1040" } });
    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1040")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1042")).not.toBeInTheDocument();
    });
  });
});
