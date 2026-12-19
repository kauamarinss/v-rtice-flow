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
import { IntegrationsPage } from "@/routes/integrations.index";
import { IntegrationDetailPage } from "@/routes/integrations.$slug";
import { IntegrationsOAuthCallbackPage } from "@/routes/integrations.oauth.callback";
import { getApiClient } from "@/services/apiClient";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";

function renderIntegrationsRoute(initialPath = "/integrations") {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const integrationsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: IntegrationsPage,
  });

  const integrationDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: () => {
      const { slug } = integrationDetailRoute.useParams();
      return <IntegrationDetailPage slug={slug} />;
    },
  });

  const oauthCallbackRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/oauth/callback",
    component: IntegrationsOAuthCallbackPage,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div data-testid="flow-detail-stub">Editor</div>,
  });

  const testRouteTree = rootRoute.addChildren([
    integrationsIndexRoute,
    integrationDetailRoute,
    oauthCallbackRoute,
    flowDetailRoute,
  ]);
  const router = createRouter({
    routeTree: testRouteTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />),
  };
}

describe("Central de Integrações (/integrations e /integrations/$slug — PROMPT-LV-09)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("renders KPIs, searches and filters by category via GlassPopover, switches tabs/views and shows clean EmptyState", async () => {
    renderIntegrationsRoute("/integrations");

    // Wait for catalog & KPIs (no duplicate header badge, no mono slug on primary cards)
    const sapCard = await screen.findByTestId("connector-card-sap-s4hana");
    expect(sapCard).toBeInTheDocument();
    expect(sapCard).not.toHaveTextContent("sap-s4hana");
    expect(screen.queryByTestId("integrations-prototype-badge")).not.toBeInTheDocument();
    expect(screen.getByTestId("kpi-catalog-total")).toHaveTextContent("37");
    expect(screen.getByTestId("kpi-active-connections")).toHaveTextContent("5");
    expect(screen.getByTestId("kpi-needs-reauth")).toHaveTextContent("1");

    // Filter by category via GlassPopover -> ERP e gestão empresarial
    fireEvent.click(screen.getByTestId("integrations-category-filter"));
    const erpOption = await screen.findByRole("menuitemradio", {
      name: /ERP e gestão empresarial/i,
    });
    fireEvent.click(erpOption);

    await waitFor(() => {
      expect(screen.getByTestId("connector-card-sap-s4hana")).toBeInTheDocument();
      expect(screen.getByTestId("connector-card-bling-erp")).toBeInTheDocument();
      expect(screen.queryByTestId("connector-card-google-sheets")).not.toBeInTheDocument();
    });

    // Switch to List view
    fireEvent.click(screen.getByRole("tab", { name: /Lista/i }));
    expect(await screen.findByTestId("integrations-list-view")).toBeInTheDocument();

    // Search for non-existent term -> EmptyState -> Limpar filtros
    const searchInput = screen.getByLabelText("Buscar integrações");
    fireEvent.change(searchInput, { target: { value: "conector-que-nao-existe-999" } });
    expect(await screen.findByText("Nenhum conector encontrado")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Limpar filtros/i })[0]!);
    expect(await screen.findByTestId("connector-list-row-google-sheets")).toBeInTheDocument();

    // Switch to Minhas conexões tab -> opaque table with seeded Atlas connections
    fireEvent.click(screen.getByRole("tab", { name: /Minhas conexões/i }));
    const table = await screen.findByTestId("my-connections-table");
    expect(table.className).toContain("vt-surface-opaque");
    expect(within(table).getByText("SAP S/4HANA · Matriz SP")).toBeInTheDocument();
    expect(within(table).getByText("Slack · Alertas Controladoria")).toBeInTheDocument();

    // Switch to Planejados tab -> shows planned connectors like BigQuery
    fireEvent.click(screen.getByRole("tab", { name: /Planejados/i }));
    expect(await screen.findByTestId("connector-list-row-bigquery")).toBeInTheDocument();
    expect(screen.queryByTestId("connector-list-row-sap-s4hana")).not.toBeInTheDocument();
  });

  it("creates a new account via ConnectAccountModal with validation, runs demo test, disconnects and persists across reload", async () => {
    const first = renderIntegrationsRoute("/integrations/google-sheets");

    expect(await screen.findByTestId("integration-detail-header")).toHaveTextContent(
      "Google Sheets",
    );
    expect(await screen.findByText("Google Sheets · Auditoria Fiscal")).toBeInTheDocument();

    // Open ConnectAccountModal to add a second Google Sheets account
    fireEvent.click(screen.getByTestId("connect-new-account-btn"));
    const modal = await screen.findByTestId("connect-account-modal");
    expect(modal.className).toContain("vt-surface-opaque");
    expect(within(modal).getByTestId("connect-modal-honesty-notice")).toHaveTextContent(
      /Conexão registrada apenas localmente para demonstração/i,
    );

    // Inline validation when submitting empty label
    fireEvent.click(within(modal).getByTestId("connect-account-submit"));
    expect(
      await within(modal).findByText(/Informe um rótulo para diferenciar esta conta/i),
    ).toBeInTheDocument();

    // Fill label and workspace domain, test before save, and submit (Step 1 OAuth)
    fireEvent.change(within(modal).getByLabelText(/Rótulo da conta/i), {
      target: { value: "Google Sheets · Financeiro" },
    });
    fireEvent.change(within(modal).getByLabelText(/Domínio Google Workspace/i), {
      target: { value: "financeiro.atlasvarejo.com.br" },
    });

    // Testar conexão antes de salvar exibe resultado estruturado
    fireEvent.click(within(modal).getByTestId("connect-account-test-before-save"));
    const testResultBox = await within(modal).findByTestId("connect-modal-test-result");
    expect(testResultBox).toHaveTextContent(/HTTP 200/i);
    expect(testResultBox).toHaveTextContent(/Teste aprovado/i);

    fireEvent.click(within(modal).getByTestId("connect-account-submit"));

    // OAuth Step 2: complete simulated callback
    const oauthPanel = await within(modal).findByTestId("oauth-step-2-panel");
    expect(oauthPanel).toHaveTextContent(/pending_authorization/i);
    fireEvent.click(within(oauthPanel).getByTestId("oauth-complete-callback-btn"));

    // New account appears alongside the existing account
    await waitFor(() => {
      expect(screen.queryByTestId("connect-account-modal")).not.toBeInTheDocument();
      expect(screen.getByText("Google Sheets · Financeiro")).toBeInTheDocument();
      expect(screen.getByText("Google Sheets · Auditoria Fiscal")).toBeInTheDocument();
    });

    // Find the newly created account card and run test
    const finHeading = screen.getByText("Google Sheets · Financeiro");
    const finCard = finHeading.closest("[data-testid^='account-card-']") as HTMLElement;
    expect(finCard).toBeTruthy();
    const finConnId = finCard.getAttribute("data-testid")!.replace("account-card-", "");

    fireEvent.click(within(finCard).getByTestId(`connection-test-${finConnId}`));
    await waitFor(() => {
      expect(within(finCard).getByTestId(`account-test-note-${finConnId}`)).toHaveTextContent(
        /Simulação local concluída com sucesso/i,
      );
    });

    // Disconnect via opaque ConfirmDeleteModal
    fireEvent.click(within(finCard).getByTestId(`connection-disconnect-${finConnId}`));
    const confirmModal = await screen.findByTestId("confirm-delete-modal");
    expect(confirmModal.className).toContain("vt-surface-opaque");
    fireEvent.click(within(confirmModal).getByTestId("confirm-delete-confirm-btn"));

    await waitFor(() => {
      expect(within(finCard).getByText("Desativada")).toBeInTheDocument();
    });

    // Inspect capabilities and usage tabs
    fireEvent.click(screen.getByRole("tab", { name: /Gatilhos e ações disponíveis/i }));
    expect(await screen.findByTestId("capability-card-sheets_row_added")).toBeInTheDocument();
    expect(screen.getByTestId("capability-card-sheets_append_row")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Histórico de utilização/i }));
    const usageTable = await screen.findByTestId("connection-usage-table");
    // Derived dynamically from real graph nodes & agent bindings (AUTO-03 uses Google Sheets, AUTO-01 does NOT)
    expect(within(usageTable).getByText("AUTO-03")).toBeInTheDocument();
    expect(within(usageTable).queryByText("AUTO-01")).not.toBeInTheDocument();

    // Simulate reload (F5): unmount and remount fresh router + QueryClient
    first.unmount();
    renderIntegrationsRoute("/integrations/google-sheets");

    expect(await screen.findByText("Google Sheets · Financeiro")).toBeInTheDocument();
    const persistedCard = screen
      .getByText("Google Sheets · Financeiro")
      .closest("[data-testid^='account-card-']") as HTMLElement;
    expect(within(persistedCard).getByText("Desativada")).toBeInTheDocument();
  }, 15_000);

  it("disables connecting accounts and shows planned banner on planned connectors", async () => {
    renderIntegrationsRoute("/integrations/bigquery");

    expect(await screen.findByTestId("integration-detail-header")).toHaveTextContent("BigQuery");
    expect(screen.getByTestId("planned-connector-banner")).toHaveTextContent(
      "Conector planejado para integração futura",
    );
    expect(screen.getByTestId("connect-new-account-btn")).toBeDisabled();
  });

  it("LV-61: não dispara N+1 em listConnectionUsage e consulta uso apenas da conexão selecionada sob demanda", async () => {
    const api = getApiClient();
    // Cria segunda conexão de Google Sheets para garantir múltiplas conexões no mesmo conector
    await api.createConnection({
      connector_slug: "google-sheets",
      account_label: "Google Sheets · Filial Sul",
      environment: "production",
    });

    const usageSpy = vi.spyOn(api, "listConnectionUsage");
    renderIntegrationsRoute("/integrations/google-sheets");

    expect(await screen.findByText("Google Sheets · Auditoria Fiscal")).toBeInTheDocument();
    expect(screen.getByText("Google Sheets · Filial Sul")).toBeInTheDocument();

    // Na aba Contas conectadas, listConnectionUsage não deve ser chamado
    expect(usageSpy).not.toHaveBeenCalled();

    // Ao abrir a aba Histórico de utilização, chama apenas 1 vez (para a conexão selecionada), sem N+1
    fireEvent.click(screen.getByRole("tab", { name: /Histórico de utilização/i }));
    await screen.findByTestId("connection-usage-table");
    expect(usageSpy).toHaveBeenCalledTimes(1);

    usageSpy.mockRestore();
  });
});
