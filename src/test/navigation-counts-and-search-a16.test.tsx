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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { AgentStudioPage } from "@/routes/agents.$id";
import { VariablesPage } from "@/routes/variables";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import type { RunDetail } from "@/types/verticeApi";

function seedStoreWithMoreThan100Runs(extraWaitingRuns = 125) {
  const bootstrapClient = new MockVerticeApiClient(0);
  // Forces initial seed persistence in localStorage
  return bootstrapClient.getSession().then(() => {
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    if (!raw) throw new Error("Mock store não inicializado no localStorage.");
    const parsed = JSON.parse(raw) as {
      runs: RunDetail[];
      session: { user: { active_organization_id: string } };
    };
    const orgId = parsed.session.user.active_organization_id;
    const baseRun = parsed.runs.find((r) => (r.organization_id ?? orgId) === orgId);
    if (!baseRun) throw new Error("Nenhuma execução seed encontrada para a organização ativa.");

    const initialAttentionCount = parsed.runs.filter(
      (r) =>
        (r.organization_id ?? orgId) === orgId &&
        (r.status === "waiting_approval" || r.status === "requires_reconciliation"),
    ).length;

    const generated: RunDetail[] = [];
    for (let i = 1; i <= extraWaitingRuns; i += 1) {
      const idx = String(i).padStart(3, "0");
      generated.push({
        ...baseRun,
        id: `run_bulk_${idx}`,
        organization_id: orgId,
        status: "waiting_approval",
        mode: "production",
        reference:
          i === extraWaitingRuns
            ? `NFe 999${idx} · Fornecedor Horizonte ${idx}`
            : `NFe 880${idx} · Lote Operacional ${idx}`,
        pending_summary: `Aprovação pendente #${idx}`,
        started_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
        finished_at: null,
        steps: [],
      });
    }

    // Coloca as execuções geradas após as originais garantindo que run_bulk_125 esteja além do 100º registro
    parsed.runs.push(...generated);
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

    return {
      expectedRunsAttention: initialAttentionCount + extraWaitingRuns,
      targetRunId: `run_bulk_${String(extraWaitingRuns).padStart(3, "0")}`,
      targetSearchTerm: `Fornecedor Horizonte ${String(extraWaitingRuns).padStart(3, "0")}`,
    };
  });
}

function renderApp(initialPath = "/inbox") {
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
    component: () => <div data-testid="route-inbox">Central de operações</div>,
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div data-testid="route-runs">Execuções</div>,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => {
      const { id } = runDetailRoute.useParams();
      return <div data-testid="route-run-detail">Execução {id}</div>;
    },
  });

  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: VariablesPage,
  });

  const agentDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents/$id",
    component: function AgentRouteView() {
      const { id } = agentDetailRoute.useParams();
      return <AgentStudioPage agentId={id} />;
    },
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => {
      const { id } = flowDetailRoute.useParams();
      return <div data-testid="route-flow-detail">Fluxo {id}</div>;
    },
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      inboxRoute,
      runsRoute,
      runDetailRoute,
      variablesRoute,
      agentDetailRoute,
      flowDetailRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe("Etapa 7 (LV-33 / A16) — Contagens de navegação, referências enriquecidas e busca remota", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetApiClientForTests();
  });

  it("exibe contagem real > 100 no badge do AppShell e encontra execução além do 100º registro na CommandPalette via busca remota", async () => {
    const { expectedRunsAttention, targetRunId, targetSearchTerm } =
      await seedStoreWithMoreThan100Runs(125);

    expect(expectedRunsAttention).toBeGreaterThan(100);

    const api = getApiClient();
    const countsSpy = vi.spyOn(api, "getNavigationCounts");
    const listRunsSpy = vi.spyOn(api, "listRuns");

    const { router } = renderApp("/inbox");
    await screen.findByTestId("route-inbox");

    // 1. Badge do AppShell exibe a contagem real > 100 obtida de getNavigationCounts()
    const runsBadge = await screen.findByTestId("sidebar-badge-runs");
    expect(runsBadge).toHaveTextContent(String(expectedRunsAttention));
    expect(Number(runsBadge.textContent)).toBeGreaterThan(100);
    expect(countsSpy).toHaveBeenCalled();

    // AppShell não deve listar 100 execuções antes da paleta abrir
    expect(listRunsSpy).not.toHaveBeenCalled();

    // 2. Abre CommandPalette (Ctrl+K) — carrega apenas limit: 10 (não 100)
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = await screen.findByTestId("command-palette-dialog");

    await waitFor(() => {
      expect(listRunsSpy).toHaveBeenCalledWith({ limit: 10 });
    });
    // O registro além do 100º não aparece na página inicial de 10 itens
    expect(within(dialog).queryByTestId(`command-item-run-${targetRunId}`)).not.toBeInTheDocument();

    // 3. Digita busca remota (debounce 300 ms) e encontra o item além do 100º registro
    const searchInput = within(dialog).getByRole("combobox");
    fireEvent.change(searchInput, { target: { value: targetSearchTerm } });

    const remoteRunItem = await within(dialog).findByTestId(
      `command-item-run-${targetRunId}`,
      {},
      { timeout: 2_000 },
    );
    expect(remoteRunItem).toBeInTheDocument();
    expect(listRunsSpy).toHaveBeenCalledWith({ search: targetSearchTerm, limit: 10 });

    // Selecionar navega corretamente para /runs/$id
    fireEvent.click(remoteRunItem);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/runs/${targetRunId}`);
    });
  });

  it("carrega referências de automações em /variables via EnvironmentVariable.used_in_workflows sem chamar listWorkflows", async () => {
    const api = getApiClient();
    const listWorkflowsSpy = vi.spyOn(api, "listWorkflows");

    const vars = await api.listVariables();
    const withWf = vars.find((v) => (v.used_in_workflows?.length ?? 0) > 0);
    expect(withWf).toBeDefined();
    expect(withWf?.used_in_workflows?.length).toBeGreaterThan(0);
    expect(withWf?.used_in_workflows?.[0]?.code).toMatch(/^AUTO-/);

    renderApp("/variables");
    const row = await screen.findByTestId(`variable-row-${withWf!.key}`);
    expect(within(row).getByText(withWf!.used_in_workflows![0]!.code)).toBeInTheDocument();
    expect(listWorkflowsSpy).not.toHaveBeenCalled();
  });

  it("carrega automações vinculadas em /agents/$id via getAgent().linked_workflows sem chamar listWorkflows", async () => {
    const api = getApiClient();
    const listWorkflowsSpy = vi.spyOn(api, "listWorkflows");

    const agent = await api.getAgent("agt_atlas_01");
    expect(agent.linked_workflows).toBeDefined();
    expect(
      agent.linked_workflows?.some((wf) => wf.id === "wf_auto_01" && wf.code === "AUTO-01"),
    ).toBe(true);

    renderApp("/agents/agt_atlas_01");
    await screen.findByTestId("agent-studio-revision");

    fireEvent.click(screen.getByTestId("studio-tab-versions"));
    expect(await screen.findByText("AUTO-01")).toBeInTheDocument();
    expect(listWorkflowsSpy).not.toHaveBeenCalled();
  });
});
