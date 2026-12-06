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
import { FlowEditorPage } from "@/routes/flows.$id";
import { IntegrationDetailPage } from "@/routes/integrations.$slug";
import { getApiClient } from "@/services/apiClient";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function renderLv19Router(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const integrationsDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: () => {
      const { slug } = integrationsDetailRoute.useParams();
      return <IntegrationDetailPage slug={slug} />;
    },
  });

  const integrationsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div data-testid="integrations-index-stub">Integrações</div>,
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
    component: () => <div data-testid="flows-index-stub">Automações</div>,
  });

  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: () => <div data-testid="variables-stub">Variáveis</div>,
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

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div data-testid="runs-stub">Execuções</div>,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Execução</div>,
  });

  const routeTree = rootRoute.addChildren([
    integrationsIndexRoute,
    integrationsDetailRoute,
    flowsIndexRoute,
    flowEditorRoute,
    variablesRoute,
    agentsRoute,
    aiProvidersRoute,
    runsRoute,
    runDetailRoute,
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

describe("Etapa 19 / PROMPT-LV-19 — Integrações Dinâmicas, Formulário por input_schema & Bloqueio Draft", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("shows A1 certificate expiry warning and creates a named REST operation in /integrations/custom-rest-api that renders dynamic input_schema fields in NodeInspectorPanel", async () => {
    const view = renderLv19Router("/integrations/custom-rest-api");

    // 1. Seeded SEFAZ connection shows A1 certificate expiring <= 30 days alert
    expect(await screen.findByTestId("cert-expiry-alert-conn_atlas_sefaz_01")).toHaveTextContent(
      /Certificado A1/i,
    );

    // 2. Switch to Capabilities tab and register a named REST operation
    fireEvent.click(screen.getByRole("tab", { name: /Gatilhos e ações disponíveis/i }));
    const builder = await screen.findByTestId("custom-rest-operations-builder");

    fireEvent.change(within(builder).getByTestId("custom-op-label-input"), {
      target: { value: "Consultar NF-e por chave" },
    });
    fireEvent.change(within(builder).getByTestId("custom-op-path-input"), {
      target: { value: "/v1/nfe/{chave_nfe}" },
    });
    fireEvent.click(within(builder).getByTestId("save-custom-http-op-btn"));

    // Operation appears immediately in capabilities list
    expect(
      await screen.findByTestId("capability-card-consultar_nf_e_por_chave"),
    ).toBeInTheDocument();

    // 3. Open Flow Editor and select an action node -> assign SEFAZ connection + named operation
    view.unmount();

    // Add an action node using conn_atlas_sefaz_01 and the new named operation onto wf_auto_01
    const api = getApiClient();
    const wf = await api.getWorkflow("wf_auto_01");
    await api.patchWorkflowDraft("wf_auto_01", {
      expected_revision: wf.revision,
      ops: [
        {
          op: "add_node",
          node: {
            id: "act_sefaz_lookup",
            kind: "action",
            category: "action",
            subtype: "action_connector",
            label: "Consultar NF-e SEFAZ",
            position: { x: 980, y: 80 },
            connection_id: "conn_atlas_sefaz_01",
            connector_slug: "custom-rest-api",
            capability_key: "consultar_nf_e_por_chave",
            config: { connector: "SEFAZ DistDFe · API REST Fiscal" },
          },
        },
      ],
    });

    renderLv19Router("/flows/wf_auto_01");

    // Select the action node in canvas
    const nodeBtn = await screen.findByTestId("graph-node-act_sefaz_lookup");
    fireEvent.click(nodeBtn);

    // Dynamic schema form renders the input_schema field `chave_nfe`
    const schemaForm = await screen.findByTestId("inspector-dynamic-schema-form");
    expect(schemaForm).toHaveTextContent(/Consultar NF-e por chave/i);
    const chaveInput = within(schemaForm).getByTestId("schema-input-chave_nfe") as HTMLInputElement;
    expect(chaveInput).toBeInTheDocument();

    // Inline DataMappingPicker pill injection works inside generated field
    fireEvent.click(within(schemaForm).getByTestId("schema-field-mapper-toggle-chave_nfe"));
    const popover = await within(schemaForm).findByTestId("schema-field-mapper-popover-chave_nfe");
    const envPill = within(popover).getByTestId("schema-insert-env-chave_nfe-EMAIL_CONTROLADORIA");
    fireEvent.click(envPill);

    await waitFor(() => {
      expect(chaveInput.value).toContain("{{env.EMAIL_CONTROLADORIA}}");
    });
  }, 20_000);

  it("blocks promoting a workflow to published when a node uses a draft connection and allows inline remapping to production inside StageTransitionModal", async () => {
    const api = getApiClient();

    // Create a draft SAP connection in Atlas
    const draftSap = await api.createConnection({
      connector_slug: "sap-s4hana",
      account_label: "SAP · Sandbox Rascunho",
      environment: "draft",
      config_values: {
        base_url: "https://sap-draft.atlasvarejo.interno/odata",
        sap_client: "100",
        service_user: "SVC_DRAFT",
        service_password: "draft_secret_value",
      },
    });

    // Point src_po_erp node on wf_auto_01 (currently shadow) to the draft connection
    const wf = await api.getWorkflow("wf_auto_01");
    await api.patchWorkflowDraft("wf_auto_01", {
      expected_revision: wf.revision,
      ops: [
        {
          op: "update_node",
          node_id: "src_po_erp",
          changes: { connection_id: draftSap.id },
        },
      ],
    });

    renderLv19Router("/flows/wf_auto_01");
    expect(await screen.findByTestId("graph-node-src_po_erp")).toBeInTheDocument();

    // Open StageTransitionModal -> default target for shadow is published
    fireEvent.click(screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }));
    const modal = await screen.findByTestId("stage-transition-modal");

    // Draft connection block alert is visible and Confirm button is disabled
    const blockBanner = await within(modal).findByTestId("stage-draft-connection-block");
    expect(blockBanner).toHaveTextContent(/SAP · Sandbox Rascunho/i);
    expect(within(modal).getByTestId("confirm-stage-transition")).toBeDisabled();

    // Apply inline production remapping inside the modal
    fireEvent.click(within(modal).getByTestId("stage-apply-remap-btn"));

    await waitFor(() => {
      expect(within(modal).queryByTestId("stage-draft-connection-block")).not.toBeInTheDocument();
    });

    // Save draft from modal banner, then confirm transition to published succeeds
    fireEvent.click(within(modal).getByRole("button", { name: /Salvar rascunho agora/i }));
    await waitFor(() => {
      expect(within(modal).getByTestId("confirm-stage-transition")).not.toBeDisabled();
    });
    fireEvent.click(within(modal).getByTestId("confirm-stage-transition"));

    await waitFor(async () => {
      const promoted = await api.getWorkflow("wf_auto_01");
      expect(promoted.status).toBe("published");
      const poNode = promoted.graph.nodes.find((n) => n.id === "src_po_erp");
      expect(poNode?.connection_id).toBe("conn_atlas_sap_01");
    });
  }, 20_000);
});
