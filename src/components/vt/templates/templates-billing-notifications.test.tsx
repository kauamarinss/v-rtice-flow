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
import { BillingPage } from "@/routes/billing";
import { OperationsPage } from "@/routes/inbox";
import { TemplatesPage } from "@/routes/templates";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function renderStage14App(initialPath = "/templates") {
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
  const templatesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/templates",
    component: TemplatesPage,
  });
  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: BillingPage,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-stub">Automações</div>,
  });
  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => {
      const { id } = flowDetailRoute.useParams();
      return <div data-testid="flow-detail-stub">Fluxo {id}</div>;
    },
  });
  const agentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: () => <div data-testid="agents-stub">Agentes</div>,
  });
  const agentDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents/$id",
    component: () => {
      const { id } = agentDetailRoute.useParams();
      return <div data-testid="agent-detail-stub">Agente {id}</div>;
    },
  });
  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div data-testid="runs-stub">Execuções</div>,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => {
      const { id } = runDetailRoute.useParams();
      return <div data-testid="run-detail-stub">Execução {id}</div>;
    },
  });
  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div data-testid="integrations-stub">Integrações</div>,
  });
  const integrationSlugRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: () => {
      const { slug } = integrationSlugRoute.useParams();
      return <div data-testid="integration-detail-stub">Conector {slug}</div>;
    },
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    templatesRoute,
    billingRoute,
    flowsRoute,
    flowDetailRoute,
    agentsRoute,
    agentDetailRoute,
    runsRoute,
    runDetailRoute,
    integrationsRoute,
    integrationSlugRoute,
  ]);

  const router = createRouter({
    routeTree,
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

describe("Etapa 14 — Hub de Templates (/templates), Central de Notificações e Consumo/Plano (/billing)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("filters templates by segment, inspects connector dependencies in TemplatePreviewModal and installs in 1 click", async () => {
    const { router } = renderStage14App("/templates");

    expect(await screen.findByTestId("templates-page")).toBeInTheDocument();
    expect(await screen.findByTestId("template-card-tpl_varejo_3way_match")).toBeInTheDocument();
    expect(screen.getByTestId("template-card-tpl_contabil_triagem_nfe")).toBeInTheDocument();

    // Filter by segment: Contábil
    fireEvent.click(screen.getByTestId("segment-filter-contabil"));
    expect(screen.getByTestId("template-card-tpl_contabil_triagem_nfe")).toBeInTheDocument();
    expect(screen.getByTestId("template-card-tpl_contabil_agente_fiscal")).toBeInTheDocument();
    expect(screen.queryByTestId("template-card-tpl_varejo_3way_match")).not.toBeInTheDocument();

    // Reset to Varejo and open TemplatePreviewModal for 3-Way Match (Atlas already has SAP, WMS, custom-rest-api)
    fireEvent.click(screen.getByTestId("segment-filter-varejo"));
    fireEvent.click(screen.getByTestId("use-template-btn-tpl_varejo_3way_match"));

    const modal = await screen.findByTestId("template-preview-modal");
    expect(within(modal).getByTestId("template-dependencies-summary")).toHaveTextContent(
      "3 de 3 conectados",
    );
    expect(within(modal).getByTestId("template-dep-sap-s4hana")).toHaveAttribute(
      "data-status",
      "connected",
    );

    // Install workflow in 1 click -> navigates directly to /flows/:id
    fireEvent.click(within(modal).getByTestId("install-template-confirm-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toMatch(/^\/flows\/wf_auto_/);
    });
    expect(await screen.findByTestId("flow-detail-stub")).toBeInTheDocument();
  }, 15_000);

  it("opens NotificationCenterPopover in Header, navigates contextually and marks all notifications read with persistence", async () => {
    const first = renderStage14App("/inbox");
    await screen.findByTestId("inbox-billing-link");

    // Unread badge appears in Header
    const badge = await screen.findByTestId("notifications-unread-badge");
    const initialCount = Number.parseInt(badge.textContent ?? "0", 10);
    expect(initialCount).toBeGreaterThanOrEqual(4);

    // Open NotificationCenterPopover
    fireEvent.click(screen.getByTestId("notifications-trigger"));
    const popover = await screen.findByTestId("notifications-popover");
    expect(
      within(popover).getByTestId("notification-item-notif_reconcile_run_1040"),
    ).toBeInTheDocument();

    // Mark all as read -> badge disappears and empty state appears on "Não lidas" tab
    fireEvent.click(within(popover).getByTestId("mark-all-notifications-read-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("notifications-unread-badge")).not.toBeInTheDocument();
    });

    fireEvent.click(within(popover).getByRole("tab", { name: /Não lidas/i }));
    expect(await within(popover).findByText("Nenhuma notificação não lida")).toBeInTheDocument();

    // Simulate reload (F5) -> read state persists
    first.unmount();
    renderStage14App("/inbox");
    await screen.findByTestId("inbox-billing-link");
    await waitFor(() => {
      expect(screen.queryByTestId("notifications-unread-badge")).not.toBeInTheDocument();
    });
  }, 15_000);

  it("renders redesigned /billing ('Uso e cotas') without commercial plan cards or invoices, and submits CapacityRevisionModal", async () => {
    const first = renderStage14App("/billing");

    expect(await screen.findByTestId("billing-page")).toBeInTheDocument();
    // Single prototype badge lives in AppShell header, not duplicated inside /billing
    expect(screen.getByTestId("shell-prototype-badge")).toHaveTextContent(
      "Modo Protótipo (Mocks Locais)",
    );
    expect(screen.queryByTestId("billing-prototype-badge")).not.toBeInTheDocument();

    // Block 1: Read-only contract summary & unlimited users badge (no commercial pricing cards/invoices)
    expect(await screen.findByTestId("billing-contract-summary")).toBeInTheDocument();
    expect(screen.getByTestId("billing-contract-label")).toBeInTheDocument();
    expect(screen.getByTestId("billing-unlimited-users-badge")).toHaveTextContent(
      /Usuários ilimitados/i,
    );
    expect(screen.queryByTestId("select-plan-btn-starter")).not.toBeInTheDocument();
    expect(screen.queryByTestId("billing-invoices-table")).not.toBeInTheDocument();

    // Block 2: 4 operational capacity cards
    expect(screen.getByTestId("billing-card-runs")).toHaveAttribute(
      "data-threshold-tone",
      "warning",
    );
    expect(screen.getByTestId("billing-card-agents")).toBeInTheDocument();
    expect(screen.getByTestId("billing-card-workflows")).toBeInTheDocument();
    expect(screen.getByTestId("billing-card-ai-budget")).toBeInTheDocument();

    // Block 3: Consumption by department and collaborator
    expect(screen.getByTestId("billing-by-department")).toHaveTextContent("Financeiro/Fiscal");
    expect(screen.getByTestId("billing-by-user")).toHaveTextContent("Ricardo Almeida");

    // Block 4: Open CapacityRevisionModal and request expansion
    fireEvent.click(screen.getByTestId("open-capacity-revision-cta"));
    const modal = await screen.findByTestId("capacity-revision-modal");
    expect(modal.className).toContain("vt-surface-opaque");

    fireEvent.change(within(modal).getByTestId("capacity-runs-input"), {
      target: { value: "50000" },
    });
    fireEvent.change(within(modal).getByTestId("capacity-agents-input"), {
      target: { value: "15" },
    });
    fireEvent.change(within(modal).getByTestId("capacity-flows-input"), {
      target: { value: "30" },
    });
    fireEvent.change(within(modal).getByTestId("capacity-notes-input"), {
      target: { value: "Expansão da auditoria fiscal para 12 novas filiais no Q1." },
    });
    fireEvent.click(within(modal).getByTestId("capacity-revision-submit-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("capacity-revision-modal")).not.toBeInTheDocument();
    });
    const requestsSection = await screen.findByTestId("billing-capacity-requests");
    expect(requestsSection).toHaveTextContent(
      "Expansão da auditoria fiscal para 12 novas filiais no Q1.",
    );
    expect(requestsSection).toHaveTextContent("Solicitado");

    // Simulate reload (F5) -> capacity revision request persists
    first.unmount();
    renderStage14App("/billing");
    const persistedRequests = await screen.findByTestId("billing-capacity-requests");
    expect(persistedRequests).toHaveTextContent(
      "Expansão da auditoria fiscal para 12 novas filiais no Q1.",
    );
  }, 15_000);
});
