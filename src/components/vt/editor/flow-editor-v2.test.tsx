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
import { beforeEach, describe, expect, it } from "vitest";
import { FlowEditorPage } from "@/routes/flows.$id";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";

function renderEditorV2(workflowId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div>Flows</div>,
  });
  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => {
      const { id } = flowDetailRoute.useParams();
      return <FlowEditorPage workflowId={id} />;
    },
  });
  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div>Runs</div>,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div>Run Detail</div>,
  });
  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div>Integrations</div>,
  });
  const agentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: () => <div>Agents</div>,
  });
  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: () => <div>AI Providers</div>,
  });
  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: () => <div>Variables</div>,
  });

  const routeTree = rootRoute.addChildren([
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    integrationsRoute,
    agentsRoute,
    aiProvidersRoute,
    variablesRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/flows/${workflowId}`] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, { queryClient }),
  };
}

describe("Construtor Visual v2 (PROMPT-LV-12) — Catálogo, Lista Acessível, Data Mapper, Depuração, POP e Assistente NL", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("opens NodeCatalogDrawer with 6 categories, inserts an action node and switches Canvas | Lista acessível via keyboard", async () => {
    renderEditorV2("wf_auto_01");

    const canvas = await screen.findByTestId("hybrid-graph-canvas");
    expect(within(canvas).getByTestId("graph-node-src_nfe_xml")).toBeInTheDocument();

    // Open catalog drawer via floating dock button
    fireEvent.click(within(canvas).getByTestId("dock-open-catalog"));

    const drawer = await screen.findByTestId("node-catalog-drawer");
    expect(within(drawer).getByTestId("catalog-tab-trigger")).toBeInTheDocument();
    expect(within(drawer).getByTestId("catalog-tab-logic")).toBeInTheDocument();
    expect(within(drawer).getByTestId("catalog-tab-data")).toBeInTheDocument();
    expect(within(drawer).getByTestId("catalog-tab-action")).toBeInTheDocument();
    expect(within(drawer).getByTestId("catalog-tab-ai")).toBeInTheDocument();
    expect(within(drawer).getByTestId("catalog-tab-governance")).toBeInTheDocument();

    // Filter to Logic and insert Condição Se / Senão
    fireEvent.click(within(drawer).getByTestId("catalog-tab-logic"));
    fireEvent.click(within(drawer).getByTestId("catalog-item-logic_if_else"));

    await waitFor(() => {
      expect(screen.queryByTestId("node-catalog-drawer")).not.toBeInTheDocument();
      expect(screen.getByTestId("unsaved-changes-badge")).toBeInTheDocument();
      expect(screen.getByLabelText("Nome da etapa")).toHaveValue("Condição Se / Senão");
    });

    // Switch to Lista acessível and navigate with keyboard
    fireEvent.click(screen.getByTestId("view-mode-list"));

    const listView = await screen.findByTestId("accessible-flow-list");
    const firstRow = within(listView).getByTestId("accessible-row-src_nfe_xml");
    fireEvent.click(firstRow);
    expect(screen.getByLabelText("Nome da etapa")).toHaveValue("XML da NFe");

    // ArrowDown moves selection to second node (src_po_erp)
    fireEvent.keyDown(firstRow, { key: "ArrowDown" });
    await waitFor(() => {
      expect(screen.getByLabelText("Nome da etapa")).toHaveValue("Pedido de Compra no ERP");
    });
  });

  it("maps dynamic expressions via DataMappingPicker and runs testWorkflowNodeDemo with JSON preview", async () => {
    renderEditorV2("wf_auto_01");

    const normalizeNode = await screen.findByTestId("graph-node-normalize");
    fireEvent.click(normalizeNode);

    const inspector = await screen.findByTestId("node-inspector-panel");

    // Switch to Entradas & Saídas sub-tab
    fireEvent.click(within(inspector).getByRole("tab", { name: /Entradas & Saídas/i }));

    const mapper = await within(inspector).findByTestId("data-mapping-picker");
    // Click upstream pill {{src_nfe_xml.total_cents}}
    fireEvent.click(within(mapper).getByTestId("mapper-pill-src_nfe_xml-total_cents"));

    const exprInput = within(mapper).getByLabelText("Expressão de entrada 1");
    expect(exprInput).toHaveValue("{{src_nfe_xml.total_cents}}");
    expect(within(mapper).getByTestId("mapping-preview-0")).toHaveTextContent("4823075");

    // Add a second field and insert env variable {{env.EMAIL_CONTROLADORIA}}
    fireEvent.click(within(mapper).getByRole("button", { name: /Novo campo/i }));
    const envPill = await within(mapper).findByTestId("mapper-env-pill-EMAIL_CONTROLADORIA");
    fireEvent.click(envPill);
    expect(within(mapper).getByLabelText("Expressão de entrada 2")).toHaveValue(
      "{{env.EMAIL_CONTROLADORIA}}",
    );
    expect(within(mapper).getByTestId("mapping-preview-1")).toHaveTextContent(
      "controladoria@atlasvarejo.com.br",
    );

    // Switch to Testar sub-tab and run testWorkflowNodeDemo
    fireEvent.click(within(inspector).getByRole("tab", { name: /Testar/i }));
    const testTab = await within(inspector).findByTestId("inspector-test-tab");
    expect(testTab).toHaveTextContent(
      /Teste local com dados demonstrativos — sem efeito em sistemas externos/i,
    );

    fireEvent.click(within(testTab).getByTestId("run-node-demo-test"));

    const resultBox = await within(testTab).findByTestId("node-test-result");
    expect(within(resultBox).getByTestId("node-test-input-json")).toHaveTextContent("4823075");
    expect(within(resultBox).getByTestId("node-test-input-json")).toHaveTextContent(
      "controladoria@atlasvarejo.com.br",
    );
    expect(within(resultBox).getByTestId("node-test-output-json")).toHaveTextContent(
      '"node_id": "normalize"',
    );
  });

  it("detects integrations and dependency status in Assistant NL v2 and applies proposal onto canvas", async () => {
    renderEditorV2("wf_auto_01");
    await screen.findByTestId("graph-node-src_nfe_xml");

    // Switch right side panel to Assistente
    const sidePanel = screen.getByTestId("editor-side-panel");
    fireEvent.click(within(sidePanel).getByRole("tab", { name: /Assistente/i }));

    const assistant = await screen.findByTestId("assistant-panel");

    // Wait for org connections to be loaded before submitting prompt
    await waitFor(async () => {
      const api = new MockVerticeApiClient(0);
      const conns = await api.listConnections();
      expect(conns.some((c) => c.connector_slug === "google-sheets")).toBe(true);
    });

    fireEvent.change(within(assistant).getByLabelText(/Enviar instrução ao Assistente Vértice/i), {
      target: {
        value:
          "Quando uma nova linha for adicionada no Google Sheets, consulte o cliente no HubSpot, analise com IA, atualize o cadastro e envie mensagem no Slack",
      },
    });
    fireEvent.click(within(assistant).getByRole("button", { name: /Gerar proposta de etapas/i }));

    const proposal = await within(assistant).findByTestId("assistant-proposal-prop_s1");
    // Atlas has Google Sheets connected, HubSpot missing, Slack needs_reauth
    expect(within(proposal).getByTestId("proposal-dep-google-sheets")).toHaveTextContent(
      /Conectada na empresa/i,
    );
    expect(within(proposal).getByTestId("proposal-dep-hubspot")).toHaveTextContent(
      /Requer conexão em \/integrations/i,
    );
    expect(within(proposal).getByTestId("proposal-dep-slack")).toHaveTextContent(
      /Requer reconexão em \/integrations/i,
    );

    // Apply via "Aplicar no canvas (substituir rascunho)"
    fireEvent.click(
      within(proposal).getByRole("button", { name: /Aplicar no canvas \(substituir rascunho\)/i }),
    );

    await waitFor(() => {
      const canvas = screen.getByTestId("hybrid-graph-canvas");
      expect(within(canvas).getByText("Nova linha no Google Sheets")).toBeInTheDocument();
      expect(within(canvas).getByText("Consultar cliente no HubSpot")).toBeInTheDocument();
    });
  });

  it("generates deterministic Flow-to-SOP Markdown and restores an earlier revision with expected_revision", async () => {
    renderEditorV2("wf_auto_01");
    await screen.findByTestId("graph-node-src_nfe_xml");

    // Open Versões & POP modal
    fireEvent.click(screen.getByTestId("open-versions-modal-btn"));
    const modal = await screen.findByTestId("workflow-versions-modal");

    // Switch to POP Operacional (Flow-to-SOP) tab
    fireEvent.click(within(modal).getByRole("tab", { name: /POP Operacional/i }));
    const sopOutput = await within(modal).findByTestId("sop-markdown-output");
    expect(sopOutput).toHaveTextContent("# POP Operacional — AUTO-01:");
    expect(sopOutput).toHaveTextContent("parse_nfe");
    expect(sopOutput).toHaveTextContent("fetch_po");
    expect(sopOutput).toHaveTextContent("fetch_receipt");
    expect(sopOutput).toHaveTextContent("Aprovação do comprador");

    // Switch back to Histórico de Revisões and restore r6 -> bumps to r8
    fireEvent.click(within(modal).getByRole("tab", { name: /Histórico de Revisões/i }));
    const restoreBtn = await within(modal).findByTestId("restore-version-r6");
    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("workflow-versions-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
    });

    const mockClient = new MockVerticeApiClient(0);
    const persisted = await mockClient.getWorkflow("wf_auto_01");
    expect(persisted.revision).toBe(8);
    const persistedVersions = await mockClient.listWorkflowVersions("wf_auto_01");
    expect(persistedVersions.items.some((v) => v.revision === 8 && v.summary.includes("r6"))).toBe(
      true,
    );
  });
});
