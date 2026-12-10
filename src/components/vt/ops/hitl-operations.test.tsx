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
import { QuarantineDrawer } from "@/components/vt/ops/QuarantineDrawer";
import { ReconciliationModal } from "@/components/vt/ops/ReconciliationModal";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { OperationsPage } from "@/routes/inbox";
import { getApiClient } from "@/services/apiClient";
import { renderWithSession } from "@/test/renderWithSession";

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

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div>Execuções</div>,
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

  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <div>Uso e cotas</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    runsRoute,
    runDetailRoute,
    flowsRoute,
    flowDetailRoute,
    billingRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/inbox"] }),
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe("Operações HITL — Quarentena, Reconciliação e Fila Operacional", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("supports audited release action in QuarantineDrawer without 'porta quarantined' jargon", async () => {
    renderWithSession(
      <QuarantineDrawer quarantineId="qtn_301" open={true} onOpenChange={() => {}} />,
    );

    const drawer = await screen.findByTestId("quarantine-drawer");
    await waitFor(() => {
      expect(drawer).toHaveTextContent(/45 de 48 linhas válidas seguiram normalmente/i);
    });
    expect(drawer.textContent?.toLowerCase()).not.toContain("porta quarantined");

    // Attempting release without justification shows validation alert
    fireEvent.click(within(drawer).getByTestId("quarantine-release-btn"));
    expect(within(drawer).getByRole("alert")).toHaveTextContent(/justificativa auditável/i);

    // Providing justification and releasing resolves quarantine as "released"
    fireEvent.change(within(drawer).getByLabelText(/Justificativa auditável/i), {
      target: { value: "CNPJ e unidade de medida corrigidos no cadastro fiscal de origem." },
    });
    fireEvent.click(within(drawer).getByTestId("quarantine-release-btn"));

    await waitFor(async () => {
      const updated = await getApiClient().getQuarantine("qtn_301");
      expect(updated.status).toBe("released");
      expect(updated.resolution_justification).toContain("corrigidos no cadastro fiscal");
    });
  });

  it("blocks authorize_single_retry in ReconciliationModal until verify_remote has been executed", async () => {
    renderWithSession(
      <ReconciliationModal externalOpOrRunId="ext_901" open={true} onOpenChange={() => {}} />,
    );

    const retryOption = await screen.findByTestId("reconcile-option-authorize_single_retry");
    expect(retryOption).toBeDisabled();
    expect(retryOption).toHaveTextContent(/Requer consulta remota prévia/i);

    // Execute verify_remote first
    fireEvent.click(screen.getByRole("button", { name: /Consultar estado remoto/i }));

    await waitFor(() => {
      expect(screen.getByTestId("remote-verification-box")).toBeInTheDocument();
      expect(screen.getByTestId("reconcile-option-authorize_single_retry")).not.toBeDisabled();
    });
  });

  it("places operational queue above the fold in /inbox with sortable SLA and moves 4 charts to 'Indicadores & Saúde' tab", async () => {
    renderInboxApp();

    // Queue is visible immediately on initial load; charts are in second tab
    expect(await screen.findByTestId("inbox-operational-queue")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-analytics-section")).not.toBeInTheDocument();

    // Sort by SLA button is present and clickable
    const slaSortBtn = screen.getByTestId("inbox-sla-sort-btn");
    fireEvent.click(slaSortBtn);
    expect(slaSortBtn).toBeInTheDocument();

    // Switch to "Indicadores & Saúde" tab -> all 4 charts are preserved
    fireEvent.click(screen.getByRole("tab", { name: /Indicadores & Saúde/i }));
    const analytics = await screen.findByTestId("inbox-analytics-section");
    expect(analytics).toHaveTextContent("Volume de execuções e intervenções");
    expect(analytics).toHaveTextContent("Saúde operacional");
    expect(analytics).toHaveTextContent("Distribuição por área");
    expect(analytics).toHaveTextContent("Atividade por horário");
  });
});
