import { useMutation } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { createVerticeQueryClient } from "@/lib/apiErrorHandler";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { ErrorComponent, NotFoundComponent } from "@/routes/__root";
import { SuperAdminPage } from "@/routes/admin";
import { AgentStudioPage } from "@/routes/agents.$id";
import { DevToolsPage } from "@/routes/dev";
import { FlowEditorPage } from "@/routes/flows.$id";
import { FlowsPage } from "@/routes/flows.index";
import { IntegrationDetailPage } from "@/routes/integrations.$slug";
import { InviteAcceptPage } from "@/routes/invite.$token";
import { RunDetailPage } from "@/routes/runs.$id";
import { RunsPage } from "@/routes/runs.index";
import { TeamPage } from "@/routes/team";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
import { renderWithSession, type RenderWithSessionOptions } from "@/test/renderWithSession";
import { VerticeApiError } from "@/types/verticeApi";

function renderAppRoute(initialPath: string, options?: RenderWithSessionOptions) {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div data-testid="stub-inbox">Inbox</div>,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <div data-testid="stub-login">Login</div>,
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: RunsPage,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: function RunDetailWrapper() {
      const { id } = runDetailRoute.useParams();
      return <RunDetailPage runId={id} />;
    },
  });

  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: FlowsPage,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: function FlowDetailWrapper() {
      const { id } = flowDetailRoute.useParams();
      return <FlowEditorPage workflowId={id} />;
    },
  });

  const agentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: () => <div data-testid="stub-agents">Agents</div>,
  });

  const agentDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents/$id",
    component: function AgentDetailWrapper() {
      const { id } = agentDetailRoute.useParams();
      return <AgentStudioPage agentId={id} />;
    },
  });

  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div data-testid="stub-integrations">Integrations</div>,
  });

  const integrationDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: function IntegrationDetailWrapper() {
      const { slug } = integrationDetailRoute.useParams();
      return <IntegrationDetailPage slug={slug} />;
    },
  });

  const teamRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/team",
    component: TeamPage,
  });

  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: SuperAdminPage,
  });

  const devRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/dev",
    component: DevToolsPage,
  });

  const inviteRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/invite/$token",
    component: function InviteWrapper() {
      const { token } = inviteRoute.useParams();
      return <InviteAcceptPage token={token} />;
    },
  });

  const notFoundRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/not-found-preview",
    component: NotFoundComponent,
  });

  const errorPreviewRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/error-preview",
    component: () => (
      <ErrorComponent
        error={new VerticeApiError("INTERNAL_ERROR", 500, "Falha de teste", [], "req_lv35_preview")}
        reset={() => {}}
      />
    ),
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      inboxRoute,
      loginRoute,
      runsRoute,
      runDetailRoute,
      flowsRoute,
      flowDetailRoute,
      agentsRoute,
      agentDetailRoute,
      integrationsRoute,
      integrationDetailRoute,
      teamRoute,
      adminRoute,
      devRoute,
      inviteRoute,
      notFoundRoute,
      errorPreviewRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, options),
  };
}

describe("LV-35 — Resiliência de Erros (A11), Toasts Únicos 5xx (A28), Hooks (A20) e A11y (A31)", () => {
  beforeEach(async () => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
    await getPrototypeTools().setMockFailureMode(null);
  });

  afterEach(async () => {
    await getPrototypeTools().setMockFailureMode(null);
    vi.restoreAllMocks();
  });

  it("A11: erro 500 em /runs exibe QueryErrorState com retry, suporta request_id e recupera ao retentar", async () => {
    await getPrototypeTools().setMockFailureMode({
      method: "listRuns",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Falha interna simulada em listRuns.",
    });

    const view = renderAppRoute("/runs");

    const errorBox = await screen.findByTestId("runs-error-state");
    expect(errorBox).toHaveTextContent(/Falha interna simulada em listRuns/i);

    await getPrototypeTools().setMockFailureMode(null);
    fireEvent.click(screen.getByTestId("runs-error-state-retry"));

    await waitFor(() => {
      expect(screen.queryByTestId("runs-error-state")).not.toBeInTheDocument();
    });
    expect(await screen.findByTestId("runs-table-surface")).toBeInTheDocument();
    view.unmount();

    // Confirma exibição de request_id em QueryErrorState quando fornecido pelo servidor
    const errWithReqId = new VerticeApiError(
      "INTERNAL_ERROR",
      500,
      "Erro 500 com rastreamento.",
      [],
      "req_lv35_runs_500",
    );
    const { unmount } = render(
      <QueryErrorState error={errWithReqId} onRetry={() => {}} testId="runs-request-id-check" />,
    );
    expect(screen.getByTestId("runs-request-id-check-request-id")).toHaveTextContent(
      "req_lv35_runs_500",
    );
    unmount();
  });

  it("A11: erro 500 em /team exibe QueryErrorState com retry e recupera ao retentar", async () => {
    await getPrototypeTools().setMockFailureMode({
      method: "listMembers",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Falha interna simulada em listMembers.",
    });

    renderAppRoute("/team");

    const errorBox = await screen.findByTestId("team-error-state");
    expect(errorBox).toHaveTextContent(/Falha interna simulada em listMembers/i);

    await getPrototypeTools().setMockFailureMode(null);
    fireEvent.click(screen.getByTestId("team-error-state-retry"));

    await waitFor(() => {
      expect(screen.queryByTestId("team-error-state")).not.toBeInTheDocument();
    });
  });

  it("A11: erro 500 em /admin exibe QueryErrorState com retry e recupera ao retentar", async () => {
    await getPrototypeTools().unlockCeoTestMode("vertice-ceo");
    await getPrototypeTools().setMockFailureMode({
      method: "getPlatformOverview",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Falha interna simulada no Painel Executivo.",
    });

    renderAppRoute("/admin", { role: "super_admin" });

    const errorBox = await screen.findByTestId("admin-error-state");
    expect(errorBox).toHaveTextContent(/Falha interna simulada no Painel Executivo/i);

    await getPrototypeTools().setMockFailureMode(null);
    fireEvent.click(screen.getByTestId("admin-error-state-retry"));

    await waitFor(() => {
      expect(screen.queryByTestId("admin-error-state")).not.toBeInTheDocument();
    });
  });

  it("A11: /flows/$id separa 500 (ApiErrorState com retry) de 404 NOT_FOUND (não encontrado)", async () => {
    await getPrototypeTools().setMockFailureMode({
      method: "getWorkflow",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Erro 500 ao carregar fluxo.",
    });

    const first = renderAppRoute("/flows/wf_auto_01");
    const apiErr = await screen.findByTestId("flow-detail-error-state");
    expect(apiErr).toHaveTextContent(/Erro 500 ao carregar fluxo/i);
    expect(within(apiErr).getByTestId("api-error-retry-btn")).toBeInTheDocument();

    await getPrototypeTools().setMockFailureMode(null);
    fireEvent.click(within(apiErr).getByTestId("api-error-retry-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("flow-detail-error-state")).not.toBeInTheDocument();
    });
    first.unmount();

    renderAppRoute("/flows/wf_inexistente_lv35");
    const notFound = await screen.findByTestId("flow-not-found-state");
    expect(notFound).toHaveTextContent(/não encontrado/i);
    expect(screen.queryByTestId("flow-detail-error-state")).not.toBeInTheDocument();
  });

  it("A11: /invite/$token separa erro 500 (ApiErrorState) de token inválido", async () => {
    await getPrototypeTools().setMockFailureMode({
      method: "resolveInviteToken",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Falha temporária ao validar convite.",
    });

    const first = renderAppRoute("/invite/tok_desconhecido_lv35");
    const errState = await screen.findByTestId("invite-error-state");
    expect(errState).toHaveTextContent(/Falha temporária ao validar convite/i);

    await getPrototypeTools().setMockFailureMode(null);
    fireEvent.click(within(errState).getByTestId("api-error-retry-btn"));

    expect(await screen.findByTestId("invite-state-invalid")).toBeInTheDocument();
    first.unmount();
  });

  it("A28: erro 500 em mutação dispara toast.error exatamente 1 vez e respeita meta.suppressGlobalToast", async () => {
    const errorSpy = vi.spyOn(toast, "error").mockImplementation(() => "toast-id");
    const queryClient = createVerticeQueryClient({ retry: false });

    await getPrototypeTools().setMockFailureMode({
      method: "duplicateWorkflow",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Erro 500 ao duplicar automação.",
    });

    const view = renderAppRoute("/flows", { queryClient });

    const duplicateButtons = await screen.findAllByRole("button", { name: /Duplicar/i });
    expect(duplicateButtons.length).toBeGreaterThan(0);
    fireEvent.click(duplicateButtons[0]!);

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledTimes(1);
    });
    // Aguarda um ciclo adicional para garantir que nenhum segundo toast tardio seja emitido
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(errorSpy).toHaveBeenCalledTimes(1);
    view.unmount();

    // Verifica que meta: { suppressGlobalToast: true } suprime o toast global no MutationCache
    errorSpy.mockClear();

    function SuppressedMutationProbe() {
      const mutation = useMutation({
        meta: { suppressGlobalToast: true },
        mutationFn: () => getApiClient().duplicateWorkflow("wf_auto_01"),
      });
      return (
        <div>
          <button
            type="button"
            data-testid="trigger-suppressed-500"
            onClick={() => mutation.mutate()}
          >
            Disparar
          </button>
          {mutation.isError && <span data-testid="suppressed-error-settled">falhou</span>}
        </div>
      );
    }

    const qcSuppressed = createVerticeQueryClient({ retry: false });
    renderWithSession(<SuppressedMutationProbe />, { queryClient: qcSuppressed });
    fireEvent.click(screen.getByTestId("trigger-suppressed-500"));

    expect(await screen.findByTestId("suppressed-error-settled")).toBeInTheDocument();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("A20: trocar approvalId em BatchApprovalDrawer atualiza estado e limpa justificativa para o novo item", async () => {
    const [apr501, apr502] = await Promise.all([
      getApiClient().getApproval("apr_501"),
      getApiClient().getApproval("apr_502"),
    ]);

    function DrawerSwitchHarness() {
      const [currentId, setCurrentId] = useState<string>("apr_501");
      return (
        <div>
          <button
            type="button"
            data-testid="switch-approval-btn"
            onClick={() => setCurrentId("apr_502")}
          >
            Trocar lote
          </button>
          <BatchApprovalDrawer approvalId={currentId} open={true} onOpenChange={() => {}} />
        </div>
      );
    }

    renderWithSession(<DrawerSwitchHarness />);

    expect(await screen.findByText(apr501.title)).toBeInTheDocument();
    const justificationInput = screen.getByLabelText(
      /Justificativa auditável da decisão/i,
    ) as HTMLTextAreaElement;
    fireEvent.change(justificationInput, {
      target: { value: "Justificativa temporária do lote apr_501" },
    });
    expect(justificationInput.value).toBe("Justificativa temporária do lote apr_501");

    // Troca para o segundo lote mantendo o drawer aberto
    fireEvent.click(screen.getByTestId("switch-approval-btn"));

    expect(await screen.findByText(apr502.title)).toBeInTheDocument();
    await waitFor(() => {
      const updatedInput = screen.getByLabelText(
        /Justificativa auditável da decisão/i,
      ) as HTMLTextAreaElement;
      expect(updatedInput.value).toBe("");
    });
  });

  it("A31: não existe nenhum <button> dentro de <a> nem <a> dentro de <button> nas rotas e estados de erro", async () => {
    await getPrototypeTools().unlockCeoTestMode("vertice-ceo");

    const paths: Array<{ path: string; readyTestId: string; role?: "super_admin" | "org_admin" }> =
      [
        { path: "/not-found-preview", readyTestId: "not-found-page" },
        { path: "/error-preview", readyTestId: "error-boundary-page" },
        { path: "/invite/tok_invalido_a31", readyTestId: "invite-state-invalid" },
        { path: "/flows/wf_inexistente_a31", readyTestId: "flow-not-found-state" },
        { path: "/runs/run_inexistente_a31", readyTestId: "run-not-found-state" },
        { path: "/agents/agt_inexistente_a31", readyTestId: "agent-not-found-state" },
        { path: "/integrations/slug-inexistente-a31", readyTestId: "integration-not-found-state" },
        { path: "/dev", readyTestId: "dev-tools-page", role: "super_admin" },
      ];

    for (const entry of paths) {
      const view = renderAppRoute(entry.path, { role: entry.role ?? "org_admin" });
      await screen.findByTestId(entry.readyTestId);
      expect(document.querySelectorAll("a button, button a").length).toBe(0);
      view.unmount();
    }
  });
});
