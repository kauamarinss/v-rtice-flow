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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { RunsPage } from "@/routes/runs.index";
import { getApiClient } from "@/services/apiClient";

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

    // Filter by workflow AUTO-02 via remote-search combobox
    fireEvent.click(screen.getByTestId("runs-workflow-filter"));
    const wfOption = await screen.findByTestId("runs-workflow-option-wf_auto_02");
    fireEvent.click(wfOption);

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

  it("LV-61: combobox remoto encontra automação além da centésima via busca paginada (limit: 20)", async () => {
    const api = getApiClient();
    await api.listWorkflows({ limit: 1 });
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    expect(raw).toBeTruthy();

    const parsed = JSON.parse(raw!) as {
      workflows: Array<Record<string, unknown>>;
      runs: Array<Record<string, unknown>>;
    };
    const templateWf = parsed.workflows.find((w) => w["organization_id"] === "org_atlas_varejo")!;
    const templateRun = parsed.runs.find((r) => r["organization_id"] === "org_atlas_varejo")!;

    // Semeia 105 automações adicionais com timestamps recentes para empurrar a #105 além da posição 100
    for (let idx = 1; idx <= 105; idx += 1) {
      const padded = String(idx).padStart(3, "0");
      const isTarget = idx === 105;
      // #105 recebe timestamp mais antigo para ficar garantidamente além da 100ª posição na ordenação padrão
      const updatedAt = isTarget
        ? "2025-01-01T00:00:00Z"
        : new Date(Date.UTC(2026, 11, 1, 0, idx, 0)).toISOString();
      parsed.workflows.push({
        ...templateWf,
        id: `wf_scale_${padded}`,
        code: `AUTO-${100 + idx}`,
        name: isTarget ? "Conciliação Ultracentésima Especial" : `Automação Escala Lote ${padded}`,
        updated_at: updatedAt,
      });
    }

    parsed.runs.push({
      ...templateRun,
      id: "run_scale_105",
      workflow_id: "wf_scale_105",
      workflow_code: "AUTO-205",
      workflow_name: "Conciliação Ultracentésima Especial",
      status: "succeeded",
      started_at: "2026-12-05T12:00:00Z",
      reference: "REF-ULTRACENTESIMA-105",
      has_pending_approval: false,
      has_open_quarantine: false,
      has_uncertain_external_op: false,
    });
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

    const listWorkflowsSpy = vi.spyOn(api, "listWorkflows");
    renderRunsApp();

    await screen.findByTestId("run-row-run_scale_105", {}, { timeout: 4000 });

    // Abre o combobox remoto: primeira página traz apenas 20 itens (não tem a 105ª)
    fireEvent.click(screen.getByTestId("runs-workflow-filter"));
    const searchInput = await screen.findByTestId("runs-workflow-filter-search");
    await waitFor(() => {
      expect(listWorkflowsSpy).toHaveBeenCalledWith({ limit: 20 });
    });
    expect(screen.queryByTestId("runs-workflow-option-wf_scale_105")).not.toBeInTheDocument();

    // Digita busca para localizar a automação além da 100ª (debounce 300ms)
    fireEvent.change(searchInput, { target: { value: "Ultracentésima" } });

    const targetOption = await screen.findByTestId(
      "runs-workflow-option-wf_scale_105",
      {},
      { timeout: 3000 },
    );
    expect(targetOption).toHaveTextContent("AUTO-205");
    expect(listWorkflowsSpy).toHaveBeenCalledWith({ search: "Ultracentésima", limit: 20 });

    // Seleciona a automação encontrada e confirma filtragem das execuções
    fireEvent.click(targetOption);
    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_scale_105")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1040")).not.toBeInTheDocument();
    });

    listWorkflowsSpy.mockRestore();
  });
});
