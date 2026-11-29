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
import { FlowsPage } from "@/routes/flows.index";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function renderFlowsRoute(initialPath = "/flows") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const flowsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: FlowsPage,
  });
  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div data-testid="flow-detail-stub">Editor do fluxo</div>,
  });

  const testRouteTree = rootRoute.addChildren([flowsIndexRoute, flowDetailRoute]);
  const router = createRouter({
    routeTree: testRouteTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe("Rota /flows — Biblioteca de Automações e Criação (LV-04)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("renders cards with department, StatusBadge, active version, hybrid nodes, 7d rate and switches Grid/List", async () => {
    renderFlowsRoute("/flows");

    const card01 = await screen.findByTestId("workflow-card-wf_auto_01");
    expect(within(card01).getByText("Financeiro/Fiscal")).toBeInTheDocument();
    expect(within(card01).getByText("Modo sombra")).toBeInTheDocument();
    expect(within(card01).getByText(/v1\.7-sombra · r7/)).toBeInTheDocument();
    expect(within(card01).getByText("11 determinísticos")).toBeInTheDocument();
    expect(within(card01).getByText("1 nó de IA")).toBeInTheDocument();
    expect(within(card01).getByText("94,6%")).toBeInTheDocument();
    expect(within(card01).getByRole("button", { name: /Abrir editor/i })).toBeInTheDocument();
    expect(within(card01).getByRole("button", { name: /Duplicar/i })).toBeInTheDocument();

    // Switch to List view
    fireEvent.click(screen.getByRole("tab", { name: /Lista/i }));
    expect(await screen.findByTestId("flows-list-view")).toBeInTheDocument();
    expect(screen.queryByTestId("flows-grid-view")).not.toBeInTheDocument();
  });

  it("filters by status SegmentedControl, department GlassPopover and search with clean EmptyState", async () => {
    renderFlowsRoute("/flows");
    await screen.findByTestId("workflow-card-wf_auto_01");

    // Filter by status: Modo sombra
    fireEvent.click(screen.getByRole("tab", { name: /Modo sombra/i }));
    expect(screen.getByTestId("workflow-card-wf_auto_01")).toBeInTheDocument();
    expect(screen.queryByTestId("workflow-card-wf_auto_02")).not.toBeInTheDocument();

    // Reset to Todos, then filter by Department via GlassPopover -> Compras
    fireEvent.click(screen.getByRole("tab", { name: /^Todos/i }));
    fireEvent.click(screen.getByRole("button", { name: "Filtrar por departamento" }));
    const comprasItem = await screen.findByRole("menuitemradio", { name: /Compras/i });
    fireEvent.click(comprasItem);

    await waitFor(() => {
      expect(screen.getByTestId("workflow-card-wf_auto_02")).toBeInTheDocument();
      expect(screen.queryByTestId("workflow-card-wf_auto_01")).not.toBeInTheDocument();
    });

    // Search for non-existent term -> EmptyState
    const searchInput = screen.getByLabelText("Buscar automações");
    fireEvent.change(searchInput, { target: { value: "termo-inexistente-xyz" } });
    expect(await screen.findByText("Nenhuma automação encontrada")).toBeInTheDocument();

    // Clear filters from EmptyState
    fireEvent.click(screen.getAllByRole("button", { name: /Limpar filtros/i })[0]!);
    expect(await screen.findByTestId("workflow-card-wf_auto_01")).toBeInTheDocument();
    expect(screen.getByTestId("workflow-card-wf_auto_02")).toBeInTheDocument();
  });

  it("duplicates a workflow on card action and opens + Nova automação modal with the 3 creation paths", async () => {
    const { router } = renderFlowsRoute("/flows");
    const card01 = await screen.findByTestId("workflow-card-wf_auto_01");

    // Duplicate AUTO-01
    fireEvent.click(within(card01).getByRole("button", { name: /Duplicar/i }));
    expect(
      await screen.findByText(/Auditoria 3-Way Match NFe × Pedido × Recebimento Físico \(Cópia\)/),
    ).toBeInTheDocument();

    // Open + Nova automação modal
    fireEvent.click(screen.getByRole("button", { name: "+ Nova automação" }));
    expect(await screen.findByTestId("create-option-blank_assistant")).toBeInTheDocument();
    expect(screen.getByTestId("create-option-template_three_way_match")).toBeInTheDocument();
    expect(screen.getByTestId("create-option-template_anti_rupture_curve_a")).toBeInTheDocument();

    // Instantiate Reposição Anti-Ruptura Curva A and navigate to /flows/:id
    fireEvent.click(screen.getByTestId("create-option-template_anti_rupture_curve_a"));
    fireEvent.click(screen.getByRole("button", { name: /Instanciar Anti-Ruptura Curva A/i }));

    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/flows\/wf_auto_/);
    });
  });
});
