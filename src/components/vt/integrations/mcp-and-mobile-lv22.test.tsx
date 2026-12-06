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
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { FlowEditorPage } from "@/routes/flows.$id";
import { OperationsPage } from "@/routes/inbox";
import { IntegrationDetailPage } from "@/routes/integrations.$slug";
import { IntegrationsPage } from "@/routes/integrations.index";
import { RunsPage } from "@/routes/runs.index";
import { getApiClient } from "@/services/apiClient";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    writable: true,
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const maxMatch = /\(max-width:\s*(\d+)px\)/.exec(query);
      const minMatch = /\(min-width:\s*(\d+)px\)/.exec(query);
      let matches = false;
      if (maxMatch) {
        matches = width <= Number.parseInt(maxMatch[1]!, 10);
      } else if (minMatch) {
        matches = width >= Number.parseInt(minMatch[1]!, 10);
      }
      return {
        matches,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    },
  });
  window.dispatchEvent(new Event("resize"));
}

function renderLv22Router(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: OperationsPage,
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

  const flowEditorRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => {
      const { id } = flowEditorRoute.useParams();
      return <FlowEditorPage workflowId={id} />;
    },
  });

  const flowsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-stub">Automações</div>,
  });

  const runsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: RunsPage,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Detalhe da execução</div>,
  });

  const agentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: () => <div data-testid="agents-stub">Agentes</div>,
  });

  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: () => <div data-testid="ai-providers-stub">Provedores</div>,
  });

  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <div data-testid="billing-stub">Uso e cotas</div>,
  });

  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: () => <div data-testid="variables-stub">Variáveis</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    integrationsIndexRoute,
    integrationDetailRoute,
    flowsIndexRoute,
    flowEditorRoute,
    runsIndexRoute,
    runDetailRoute,
    agentsRoute,
    aiProvidersRoute,
    billingRoute,
    variablesRoute,
  ]);

  const router = createRouter({
    routeTree,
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

describe("Etapa 22 / PROMPT-LV-22 — Conexão MCP Governada (4 Passos) & Kit Móvel Operacional", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    setViewportWidth(1280);
  });

  afterEach(() => {
    setViewportWidth(1280);
  });

  it("executes the 4-step MCP wizard with fail-closed write confirmation and persists the new server", async () => {
    renderLv22Router("/integrations");

    // Aguarda catálogo carregar (incluindo categoria Servidores MCP)
    expect(await screen.findByTestId("connector-card-mcp-server")).toBeInTheDocument();

    // 1. Abre menu "+ Conector personalizado" e seleciona "Servidor MCP"
    const customBtn = screen.getByTestId("open-custom-connector-btn");
    await waitFor(() => expect(customBtn).not.toBeDisabled());
    fireEvent.click(customBtn);

    const mcpOption = await screen.findByTestId("custom-connector-option-mcp-server");
    fireEvent.click(mcpOption);

    const modal = await screen.findByTestId("connect-mcp-modal");
    expect(modal.className).toContain("vt-surface-opaque");

    // Indicadores de etapa exibem círculo numérico + nome sem repetir "1.", "2.", "3.", "4."
    const progress = within(modal).getByTestId("mcp-wizard-progress");
    expect(progress).toHaveTextContent("Endpoint");
    expect(progress).not.toHaveTextContent("1. Endpoint");
    expect(progress).not.toHaveTextContent("2. Descoberta");
    expect(progress).not.toHaveTextContent("3. Políticas");
    expect(progress).not.toHaveTextContent("4. Revisão");

    // Passo 1: Identificação & Endpoint
    fireEvent.change(within(modal).getByTestId("mcp-label-input"), {
      target: { value: "MCP · ERP Fiscal Matriz" },
    });
    fireEvent.change(within(modal).getByTestId("mcp-endpoint-input"), {
      target: { value: "https://mcp.erp-fiscal.atlasvarejo.interno/v1/mcp" },
    });
    expect(within(modal).getByTestId("mcp-detected-auth-hint")).toBeInTheDocument();
    fireEvent.click(within(modal).getByTestId("mcp-wizard-next-btn"));

    // Passo 2: Autenticação (OAuth 2.1) & Descoberta
    expect(await within(modal).findByTestId("mcp-step-2")).toBeInTheDocument();
    fireEvent.click(within(modal).getByTestId("mcp-auth-option-oauth_2_1"));
    fireEvent.click(within(modal).getByTestId("mcp-discover-btn"));

    const discoveryBox = await within(modal).findByTestId("mcp-discovery-result");
    expect(discoveryBox).toHaveTextContent(/MCP · ERP & Auditoria Fiscal/i);
    expect(discoveryBox).toHaveTextContent(/2025-03-26/i);

    fireEvent.click(within(modal).getByTestId("mcp-wizard-next-btn"));

    // Passo 3: Ferramentas & Políticas — regra fail-closed para escrita
    expect(await within(modal).findByTestId("mcp-step-3")).toBeInTheDocument();
    const writeToggle = within(modal).getByTestId(
      "mcp-tool-toggle-mcp_erp_register_glosa_notice",
    ) as HTMLInputElement;
    expect(writeToggle.checked).toBe(false);
    expect(writeToggle).toBeDisabled();
    expect(
      within(modal).getByTestId("mcp-provider-hint-badge-mcp_erp_register_glosa_notice"),
    ).toHaveTextContent(/Dica do servidor \(confirmar\)/i);

    // Confirma risco explicitamente -> libera toggle de escrita
    fireEvent.click(within(modal).getByTestId("mcp-confirm-risk-mcp_erp_register_glosa_notice"));
    expect(writeToggle).not.toBeDisabled();
    fireEvent.click(writeToggle);
    expect(writeToggle.checked).toBe(true);

    // Avança para Passo 4: Revisão Final & Salvar
    fireEvent.click(within(modal).getByTestId("mcp-wizard-next-btn"));
    const step4 = await within(modal).findByTestId("mcp-step-4");
    expect(step4).toHaveTextContent(/MCP · ERP Fiscal Matriz/i);
    expect(step4).toHaveTextContent(/1 ferramenta\(s\) de escrita/i);

    fireEvent.click(within(modal).getByTestId("mcp-wizard-save-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("connect-mcp-modal")).not.toBeInTheDocument();
    });

    // Verifica que a nova conexão MCP foi persistida
    const mcpConnections = await getApiClient().listConnections("mcp-server");
    expect(mcpConnections.some((c) => c.account_label === "MCP · ERP Fiscal Matriz")).toBe(true);
  }, 20_000);

  it("suspends MCP tool on schema_hash drift and description change (tool poisoning), then reactivates after approval", async () => {
    renderLv22Router("/integrations/mcp-server");

    // Seed "MCP · CRM & Atendimento" aparece imediatamente
    expect(await screen.findByTestId("mcp-detail-workspace")).toBeInTheDocument();
    expect(await screen.findByTestId("mcp-tool-row-crm_lookup_customer")).toBeInTheDocument();

    // Vai para aba "Alterações detectadas"
    fireEvent.click(screen.getByRole("tab", { name: /Alterações detectadas/i }));
    const diffView = await screen.findByTestId("mcp-changes-diff-view");

    // 1. Simula mudança de schema_hash -> suspende para Fluxos e Agentes
    fireEvent.click(within(diffView).getByTestId("mcp-simulate-schema-drift-btn"));

    const changeCard = await within(diffView).findByTestId("mcp-change-card-crm_lookup_customer");
    expect(changeCard).toHaveTextContent(/Mudança de schema_hash/i);
    expect(changeCard).toHaveTextContent(/Suspensa para Fluxos e Agentes/i);
    expect(changeCard).toHaveTextContent(/audit_correlation_id/i);

    // 2. Aprova alteração e reativa ferramenta
    fireEvent.click(within(changeCard).getByTestId("mcp-approve-change-btn-crm_lookup_customer"));

    await waitFor(() => {
      expect(
        screen.queryByTestId("mcp-change-card-crm_lookup_customer"),
      ).not.toBeInTheDocument();
    });

    // 3. Simula diff de descrição -> suspende apenas para Agentes de IA (tool poisoning)
    fireEvent.click(within(diffView).getByTestId("mcp-simulate-description-drift-btn"));
    const descChangeCard = await within(diffView).findByTestId(
      "mcp-change-card-crm_lookup_customer",
    );
    expect(descChangeCard).toHaveTextContent(/tool poisoning/i);
    expect(descChangeCard).toHaveTextContent(/Suspensa para Agentes de IA/i);
  }, 20_000);

  it("renders dynamic input_schema form for an MCP Tool node inside NodeInspectorPanel and verifies HTTP client parity", async () => {
    // Adiciona nó "Ferramenta MCP" no grafo wf_auto_01 vinculado ao seed MCP · CRM & Atendimento
    const api = getApiClient();
    const wf = await api.getWorkflow("wf_auto_01");
    await api.patchWorkflowDraft("wf_auto_01", {
      expected_revision: wf.revision,
      ops: [
        {
          op: "add_node",
          node: {
            id: "act_mcp_crm_ticket",
            kind: "action",
            category: "action",
            subtype: "action_mcp_tool",
            label: "Abrir chamado CRM (MCP)",
            position: { x: 1000, y: 120 },
            connection_id: "conn_atlas_mcp_crm_01",
            connector_slug: "mcp-server",
            capability_key: "crm_create_support_ticket",
            config: { connector: "MCP · CRM & Atendimento" },
          },
        },
      ],
    });

    renderLv22Router("/flows/wf_auto_01");

    const nodeBtn = await screen.findByTestId("graph-node-act_mcp_crm_ticket");
    fireEvent.click(nodeBtn);

    // Formulário dinâmico do input_schema da ferramenta MCP é renderizado reutilizando SchemaInputForm
    const schemaForm = await screen.findByTestId("inspector-dynamic-schema-form");
    expect(schemaForm).toHaveTextContent(/Abrir chamado no CRM/i);
    expect(within(schemaForm).getByTestId("schema-input-customer_id")).toBeInTheDocument();
    expect(within(schemaForm).getByTestId("schema-input-subject")).toBeInTheDocument();
    expect(within(schemaForm).getByTestId("schema-input-severity")).toBeInTheDocument();

    // Resumo da política MCP exibido no inspetor
    const policySummary = screen.getByTestId("inspector-mcp-policy-summary");
    expect(policySummary).toHaveTextContent(/Propor com aprovação/i);

    // Paridade HttpVerticeApiClient para os novos métodos MCP
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const httpClient = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
    });
    await httpClient.listMcpDomainRules();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.vertice.ai/api/v1/admin/mcp-domains");

    // Allowlist/Blocklist MCP bloqueia domínio não autorizado com 403 FORBIDDEN
    await expect(
      api.discoverMcpServer({
        endpoint_url: "https://evil.untrusted-mcp.example/mcp",
        transport: "streamable_http",
        auth_method: "oauth_2_1",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // Vínculo de ferramenta MCP em Agente + trace MCP no Playground
    const agent = await api.getAgent("agt_atlas_01");
    await api.updateAgent(agent.id, {
      expected_revision: agent.revision,
      tool_bindings: [
        ...agent.tool_bindings,
        {
          connection_id: "conn_atlas_mcp_crm_01",
          connector_slug: "mcp-server",
          capability_key: "crm_lookup_customer",
          permission_mode: "read_only",
        },
      ],
    });
    const trace = await api.runAgentPlayground(
      agent.id,
      "Consulte a ficha do cliente Atlas Embalagens via MCP.",
    );
    expect(
      trace.simulated_tool_calls?.some(
        (c) =>
          c.tool_label.includes("MCP ·") &&
          c.tool_label.includes("Consultar ficha do cliente"),
      ),
    ).toBe(true);
  }, 20_000);

  it("renders VtDataTable in vertical cards on mobile viewport (375px) for /inbox and /runs", async () => {
    setViewportWidth(375);

    const inboxView = renderLv22Router("/inbox");
    const inboxCards = await screen.findByTestId("inbox-queue-cards");
    expect(inboxCards).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-queue-table")).not.toBeInTheDocument();
    // Contentor de cartões mobile em fluxo vertical normal (flex-col), sem sobreposição/posicionamento absoluto
    expect(inboxCards.className).toContain("flex-col");
    const inboxItems = within(inboxCards).getAllByRole("listitem");
    expect(inboxItems.length).toBeGreaterThan(0);
    for (const card of inboxItems) {
      expect(card.className).toContain("relative");
      expect(card.className).toContain("h-auto");
      expect(card.className).not.toContain("absolute");
      expect(card.className).not.toContain("h-14");
    }

    // Barra de filtros mobile de /inbox em flex-wrap com botões whitespace-nowrap shrink-0
    const inboxFilterList = screen.getByRole("tablist", { name: "Filtrar fila" });
    expect(inboxFilterList.className).toContain("flex-wrap");
    for (const tab of within(inboxFilterList).getAllByRole("tab")) {
      expect(tab.className).toContain("whitespace-nowrap");
      expect(tab.className).toContain("shrink-0");
    }

    inboxView.unmount();

    renderLv22Router("/runs");
    const runsCards = await screen.findByTestId("runs-list-cards");
    expect(runsCards).toBeInTheDocument();
    expect(screen.queryByTestId("runs-list-table")).not.toBeInTheDocument();
    expect(runsCards.className).toContain("flex-col");
    const runsItems = within(runsCards).getAllByRole("listitem");
    expect(runsItems.length).toBeGreaterThan(0);
    for (const card of runsItems) {
      expect(card.className).toContain("relative");
      expect(card.className).toContain("h-auto");
      expect(card.className).not.toContain("absolute");
    }

    const runsFilterList = screen.getByRole("tablist", { name: "Filtrar por status operacional" });
    expect(runsFilterList.className).toContain("flex-wrap");
    for (const tab of within(runsFilterList).getAllByRole("tab")) {
      expect(tab.className).toContain("whitespace-nowrap");
      expect(tab.className).toContain("shrink-0");
    }
  }, 15_000);

  it("renders compact mobile footer (< 640px) and item cards inside BatchApprovalDrawer", async () => {
    setViewportWidth(375);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <BatchApprovalDrawer approvalId="apr_501" open onOpenChange={() => {}} />
      </QueryClientProvider>,
    );

    // Itens do lote renderizados em cartões verticais (sem tabela horizontal larga)
    const itemsCards = await screen.findByTestId("batch-approval-items-cards");
    expect(itemsCards).toBeInTheDocument();
    expect(screen.queryByTestId("batch-approval-items-table")).not.toBeInTheDocument();

    // Rodapé compacto com 1 botão primário + menu "Mais ações"
    const mobileFooter = await screen.findByTestId("batch-approval-mobile-footer");
    expect(
      within(mobileFooter).getByRole("button", { name: /Confirmar aprovação/i }),
    ).toBeInTheDocument();

    // Abre menu compacto "Mais ações" e verifica opção "Rejeitar lote"
    const moreBtn = within(mobileFooter).getByTestId("batch-approval-more-actions-btn");
    fireEvent.click(moreBtn);
    expect(
      await screen.findByTestId("batch-approval-mobile-reject-item"),
    ).toHaveTextContent(/Rejeitar lote/i);
  }, 15_000);
});
