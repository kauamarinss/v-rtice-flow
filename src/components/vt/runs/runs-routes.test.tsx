import { QueryClient } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RunsPage } from "@/routes/runs.index";
import { RunDetailPage } from "@/routes/runs.$id";
import { AppShell } from "@/components/vt/AppShell";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";

function renderRunsApp(initialPath = "/runs", withShell = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () =>
      withShell ? (
        <AppShell>
          <Outlet />
        </AppShell>
      ) : (
        <Outlet />
      ),
  });
  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div>Central de operações</div>,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div>Automações</div>,
  });
  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div data-testid="flow-editor-stub">Editor da automação</div>,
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
      return <RunDetailPage runId={id} />;
    },
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <div>Configurações</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    settingsRoute,
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, { queryClient }),
  };
}

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Falha ao ler Blob."));
    reader.readAsText(blob);
  });
}

describe("Rotas /runs e /runs/:id — Histórico, Monitoramento e Trilha Auditável (Etapa 6)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("renders /runs with opaque KPI cards, prototype badge, filters by status/mode/search and EmptyState", async () => {
    renderRunsApp("/runs");

    // Wait for listRuns() to resolve before checking dynamic KPIs
    await screen.findByTestId("run-row-run_1040");

    expect(screen.queryByTestId("runs-prototype-badge")).not.toBeInTheDocument();
    expect(screen.getByTestId("runs-kpi-total")).toHaveTextContent("7");
    expect(screen.getByTestId("runs-kpi-reconciliation")).toHaveTextContent("1");
    expect(screen.getByTestId("runs-kpi-completion")).toHaveTextContent("14,3%");

    // Table surface must be 100% opaque (no Liquid Glass behind table)
    const tableSurface = screen.getByTestId("runs-table-surface");
    expect(tableSurface.className).toContain("vt-surface-opaque");
    expect(tableSurface.className).not.toContain("vt-glass");

    // Filter by operational status: Reconciliação
    fireEvent.click(screen.getByRole("tab", { name: /Reconciliação/i }));
    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1040")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1042")).not.toBeInTheDocument();
    });

    // Filter by operational status: Todas, then filter by Mode GlassPopover -> Produção
    fireEvent.click(screen.getByRole("tab", { name: /^Todas/i }));
    fireEvent.click(screen.getByRole("button", { name: "Filtrar por modo de execução" }));
    const prodOption = await screen.findByRole("menuitemradio", { name: /Produção/i });
    fireEvent.click(prodOption);

    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1040")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1041")).not.toBeInTheDocument();
    });

    // Clear filters and search by external reference (fornecedor)
    fireEvent.click(screen.getByRole("button", { name: /Limpar filtros/i }));
    const searchInput = screen.getByLabelText("Buscar execuções");
    fireEvent.change(searchInput, { target: { value: "Atlas Embalagens" } });

    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1042")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1040")).not.toBeInTheDocument();
    });

    // Search with no match -> clean EmptyState with Limpar filtros
    fireEvent.change(searchInput, { target: { value: "nfe-inexistente-999" } });
    expect(await screen.findByText("Nenhuma execução encontrada")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Limpar filtros/i })[0]!);
    expect(await screen.findByTestId("run-row-run_1043")).toBeInTheDocument();
  });

  it("displays newly simulated run from startRun immediately in /runs and navigates to /runs/:id via Inspecionar", async () => {
    const api = new MockVerticeApiClient(0);
    const sim = await api.startRun({
      idempotency_key: "idem-runs-route-sim-001",
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Simulação recém-criada no editor LV-05",
    });

    const { router } = renderRunsApp("/runs");

    const simRow = await screen.findByTestId(`run-row-${sim.id}`);
    expect(simRow).toHaveTextContent("Simulação recém-criada no editor LV-05");
    expect(screen.getByTestId("runs-kpi-total")).toHaveTextContent("8");
    expect(screen.getByTestId("runs-kpi-completion")).toHaveTextContent("25,0%");

    fireEvent.click(within(simRow).getByRole("button", { name: /Inspecionar/i }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/runs/${sim.id}`);
    });
    expect(await screen.findByTestId("run-detail-id")).toHaveTextContent(sim.id);
  });

  it("opens ReconciliationModal from /runs/run_1040 (without blind retry), reconciles atomically and persists across reload", async () => {
    const firstRender = renderRunsApp("/runs/run_1040", true);

    const banner = await screen.findByTestId("reconciliation-alert-banner");
    expect(banner).toHaveTextContent(/Zero Retry Cego/i);
    expect(screen.queryByRole("button", { name: /tentar novamente/i })).not.toBeInTheDocument();
    expect(await screen.findByTestId("sidebar-badge-runs")).toHaveTextContent("3");

    // Open ReconciliationModal via governed button
    fireEvent.click(within(banner).getByRole("button", { name: /Reconciliar efeito/i }));
    expect(await screen.findByText(/Escolha exatamente 1 ação governada/i)).toBeInTheDocument();

    // Choose mark_already_committed with remote_ref + note
    fireEvent.click(screen.getByRole("radio", { name: /Marcar como já efetivado/i }));
    fireEvent.change(screen.getByLabelText(/Referência remota efetivada/i), {
      target: { value: "SAP-BELNR-774120" },
    });
    fireEvent.change(screen.getByLabelText(/Nota auditada da reconciliação/i), {
      target: { value: "Lançamento confirmado no extrato MIRO pela controladoria." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar efeito já gravado/i }));

    // Updates /runs/run_1040 and Sidebar badge atomically
    await waitFor(
      () => {
        expect(screen.queryByTestId("reconciliation-alert-banner")).not.toBeInTheDocument();
        expect(screen.getByTestId("resolved-governance-summary")).toHaveTextContent(
          "SAP-BELNR-774120",
        );
        expect(screen.getByTestId("sidebar-badge-runs")).toHaveTextContent("2");
      },
      { timeout: 5_000 },
    );

    firstRender.unmount();

    // Simulate reload (F5)
    renderRunsApp("/runs/run_1040");
    expect(await screen.findByTestId("resolved-governance-summary")).toHaveTextContent(
      "SAP-BELNR-774120",
    );
    expect(screen.getByTestId("step-audit-notes")).toHaveTextContent("SAP-BELNR-774120");
  }, 30_000);

  it("opens BatchApprovalDrawer from /runs/run_1042, inspects timeline steps and exports auditable JSON with mock_prototype: true", async () => {
    const createObjectURLSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:vertice-run");
    const revokeObjectURLSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      renderRunsApp("/runs/run_1042");

      // Header links directly to /flows/wf_auto_01
      const wfLink = await screen.findByTestId("run-workflow-link");
      expect(wfLink).toHaveAttribute("href", "/flows/wf_auto_01");

      // Inspect AI Agent step in timeline -> updates Payload & Evidence Inspector
      const aiStepBtn = screen.getByTestId("timeline-step-ai_divergence");
      expect(aiStepBtn).toHaveTextContent("Agente de IA");
      fireEvent.click(aiStepBtn);

      const inspector = screen.getByTestId("step-payload-inspector");
      expect(inspector).toHaveTextContent("Analista de divergências (IA)");
      expect(screen.getByTestId("step-output-payload")).toHaveTextContent(
        "vertice-mock-fiscal-analyst",
      );

      // Click approval step -> shows idempotency key and approval badge
      const approvalStepBtn = screen.getByTestId("timeline-step-approval_ap");
      expect(approvalStepBtn).toHaveTextContent("Aprovação humana");
      fireEvent.click(approvalStepBtn);
      expect(screen.getByTestId("step-idempotency-key")).toHaveTextContent("idem_apr_501_r1");

      // Export JSON report
      fireEvent.click(screen.getByRole("button", { name: /Exportar log \(JSON\)/i }));
      expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
      const blobArg = createObjectURLSpy.mock.calls[0]?.[0] as Blob;
      const exportedText = await readBlobAsText(blobArg);
      const parsed = JSON.parse(exportedText) as {
        mock_prototype: boolean;
        run: { id: string };
        steps: unknown[];
        decisions: { approvals: Array<{ id: string }> };
      };
      expect(parsed.mock_prototype).toBe(true);
      expect(parsed.run.id).toBe("run_1042");
      expect(parsed.steps.length).toBeGreaterThanOrEqual(7);
      expect(parsed.decisions.approvals[0]?.id).toBe("apr_501");

      // Open BatchApprovalDrawer via Revisar lote and approve
      const approvalBanner = screen.getByTestId("pending-approval-banner");
      fireEvent.click(within(approvalBanner).getByRole("button", { name: /Revisar lote/i }));
      expect(await screen.findByTestId("live-approved-total")).toHaveTextContent("48.230,75");
      fireEvent.click(screen.getByRole("button", { name: /Confirmar aprovação/i }));

      await waitFor(() => {
        expect(screen.queryByTestId("pending-approval-banner")).not.toBeInTheDocument();
        expect(screen.getByTestId("resolved-governance-summary")).toHaveTextContent("apr_501");
      });
    } finally {
      createObjectURLSpy.mockRestore();
      revokeObjectURLSpy.mockRestore();
      anchorClickSpy.mockRestore();
    }
  }, 30_000);

  it("highlights Porta quarantined on /runs/run_1041 and opens QuarantineDrawer via Tratar quarentena", async () => {
    renderRunsApp("/runs/run_1041");

    const qBanner = await screen.findByTestId("open-quarantine-banner");
    expect(qBanner).toHaveTextContent(/45 de 48 linhas válidas seguiram normalmente/i);

    const normalizeStep = screen.getByTestId("timeline-step-normalize");
    expect(normalizeStep).toHaveTextContent(/Porta quarantined · 3 retida\(s\)/i);

    fireEvent.click(within(qBanner).getByRole("button", { name: /Tratar quarentena/i }));
    expect(await screen.findByText(/CNPJ com dígito verificador inválido/i)).toBeInTheDocument();
  });
});
