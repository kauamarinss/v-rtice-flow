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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlowEditorPage } from "@/routes/flows.$id";
import { FLOW_DEV_MODE_KEY } from "@/components/vt/preferences";
import { diffWorkflowToPatchOps } from "@/components/vt/editor/graphUtils";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
import { renderWithSession, type RenderWithSessionOptions } from "@/test/renderWithSession";
import { VerticeApiError, type WorkflowDetail } from "@/types/verticeApi";

function mockViewportWidth(width: number) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => {
      const maxMatch = /\(max-width:\s*(\d+)px\)/.exec(query);
      const minMatch = /\(min-width:\s*(\d+)px\)/.exec(query);
      let matches = false;
      if (maxMatch?.[1]) {
        matches = width <= Number.parseInt(maxMatch[1], 10);
      } else if (minMatch?.[1]) {
        matches = width >= Number.parseInt(minMatch[1], 10);
      }
      return {
        matches,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => {},
      };
    },
  });
}

function renderFlowEditor(workflowId: string, options?: RenderWithSessionOptions) {
  const queryClient =
    options?.queryClient ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-list-stub">Automações</div>,
  });
  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: function FlowDetailWrapper() {
      const { id } = flowDetailRoute.useParams();
      return <FlowEditorPage workflowId={id} />;
    },
  });
  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div data-testid="runs-list-stub">Execuções</div>,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Detalhe Execução</div>,
  });
  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div>Integrações</div>,
  });
  const integrationDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: () => <div>Detalhe Integração</div>,
  });
  const agentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: () => <div>Agentes</div>,
  });
  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: () => <div>Provedores IA</div>,
  });
  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: () => <div>Variáveis</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      flowsRoute,
      flowDetailRoute,
      runsRoute,
      runDetailRoute,
      integrationsRoute,
      integrationDetailRoute,
      agentsRoute,
      aiProvidersRoute,
      variablesRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [`/flows/${workflowId}`] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, { ...options, queryClient }),
  };
}

describe("Caracterização — Editor de Fluxo Híbrido (src/routes/flows.$id.tsx)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem(FLOW_DEV_MODE_KEY);
    resetApiClientForTests();
    mockViewportWidth(1536);
  });

  afterEach(async () => {
    await getPrototypeTools()?.setMockFailureMode(null);
    vi.restoreAllMocks();
    mockViewportWidth(1536);
  });

  it("1. exibe skeleton de carregamento, estado 404 (NOT_FOUND), erro 5xx com retry e aviso de modo leitura para operador", async () => {
    // 1a. Estado de carregamento enquanto getWorkflow está pendente
    const api = getApiClient();
    let resolveWorkflow!: (wf: WorkflowDetail) => void;
    const realWorkflow = await api.getWorkflow("wf_auto_01");
    const getWorkflowSpy = vi.spyOn(api, "getWorkflow").mockImplementationOnce(
      () =>
        new Promise<WorkflowDetail>((resolve) => {
          resolveWorkflow = resolve;
        }),
    );

    const loadingRender = renderFlowEditor("wf_auto_01");
    expect(await screen.findByLabelText("Carregando cartões")).toBeInTheDocument();
    resolveWorkflow(realWorkflow);
    expect(await screen.findByTestId("hybrid-graph-canvas")).toBeInTheDocument();
    getWorkflowSpy.mockRestore();
    loadingRender.unmount();

    // 1b. Erro 404 (NOT_FOUND)
    const notFoundRender = renderFlowEditor("wf_inexistente_404");
    const notFoundState = await screen.findByTestId("flow-not-found-state");
    expect(notFoundState).toHaveTextContent(/Fluxo não encontrado/i);
    notFoundRender.unmount();

    // 1c. Erro 5xx via setMockFailureMode + retry bem-sucedido
    await getPrototypeTools()?.setMockFailureMode({
      method: "getWorkflow",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Erro interno simulado 500",
    });
    const errRender = renderFlowEditor("wf_auto_01");
    const errState = await screen.findByTestId("flow-detail-error-state");
    expect(errState).toHaveTextContent(/Não foi possível carregar o fluxo/i);

    await getPrototypeTools()?.setMockFailureMode(null);
    fireEvent.click(within(errState).getByRole("button", { name: /Tentar novamente/i }));
    expect(await screen.findByTestId("hybrid-graph-canvas")).toBeInTheDocument();
    errRender.unmount();

    // 1d. Papel operator (tem workflows.view, mas não workflows.edit) -> modo leitura
    const readOnlyRender = renderFlowEditor("wf_auto_01", { role: "operator" });
    expect(await screen.findByTestId("flow-editor-readonly-notice")).toHaveTextContent(
      /Modo leitura/i,
    );
    expect(screen.getByRole("button", { name: /Salvar rascunho/i })).toBeDisabled();
    expect(screen.getByLabelText("Nome da automação")).toHaveAttribute("readonly");
    readOnlyRender.unmount();
  });

  it("2. adiciona nós, conecta e desconecta arestas, remove nó e executa desfazer/refazer no histórico do grafo", async () => {
    renderFlowEditor("wf_auto_01");

    const canvas = await screen.findByTestId("hybrid-graph-canvas");
    const initialNodesCount = within(canvas).getAllByTestId(/^graph-node-/).length;

    // Adiciona nó determinístico rápido via dock
    fireEvent.click(within(canvas).getByRole("button", { name: "Adicionar etapa determinística" }));
    await waitFor(() => {
      expect(within(canvas).getAllByTestId(/^graph-node-/)).toHaveLength(initialNodesCount + 1);
    });
    const addedNameInput = screen.getByLabelText("Nome da etapa") as HTMLInputElement;
    expect(addedNameInput.value).toMatch(/^Nova etapa determinística/);

    // Conecta o novo nó ao nó terminal t_clean_match com condição opcional
    const inspector = screen.getByTestId("node-inspector-panel");
    fireEvent.change(within(inspector).getByLabelText("Conectar com etapa de destino"), {
      target: { value: "t_clean_match" },
    });
    fireEvent.change(within(inspector).getByPlaceholderText(/Condição opcional/i), {
      target: { value: "validado" },
    });
    fireEvent.click(within(inspector).getByRole("button", { name: /^Conectar$/i }));

    await waitFor(() => {
      expect(within(inspector).getByText(/Conexões de saída \(1\)/i)).toBeInTheDocument();
    });

    // Remove a conexão recém-criada
    fireEvent.click(within(inspector).getByRole("button", { name: /Remover conexão para/i }));
    await waitFor(() => {
      expect(within(inspector).getByText(/Conexões de saída \(0\)/i)).toBeInTheDocument();
    });

    // Desfaz remoção de aresta (Ctrl+Z) -> conexão volta
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(within(inspector).getByText(/Conexões de saída \(1\)/i)).toBeInTheDocument();
    });

    // Remove o nó criado
    fireEvent.click(within(inspector).getByRole("button", { name: /Remover etapa/i }));
    await waitFor(() => {
      expect(within(canvas).getAllByTestId(/^graph-node-/)).toHaveLength(initialNodesCount);
      expect(screen.getByTestId("inspector-empty")).toBeInTheDocument();
    });

    // Desfaz remoção do nó -> nó reaparece; Refaz (Ctrl+Y) -> nó some de novo
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(within(canvas).getAllByTestId(/^graph-node-/)).toHaveLength(initialNodesCount + 1);
    });
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    await waitFor(() => {
      expect(within(canvas).getAllByTestId(/^graph-node-/)).toHaveLength(initialNodesCount);
    });
  });

  it("3. envia exatamente as ops do diffWorkflowToPatchOps ao salvar rascunho e atualiza a revisão", async () => {
    const api = getApiClient();
    const beforeWf = await api.getWorkflow("wf_auto_01");
    const patchSpy = vi.spyOn(api, "patchWorkflowDraft");

    renderFlowEditor("wf_auto_01");
    const canvas = await screen.findByTestId("hybrid-graph-canvas");

    // Edita nome da automação e pressiona Enter (dispara blur sem quebrar linha)
    const nameInput = screen.getByLabelText("Nome da automação");
    fireEvent.change(nameInput, {
      target: { value: "Auditoria 3-Way Match — Caracterização\nExtra" },
    });
    expect(nameInput).toHaveValue("Auditoria 3-Way Match — Caracterização Extra");
    fireEvent.keyDown(nameInput, { key: "Enter" });

    // Seleciona nó e altera rótulo
    fireEvent.click(within(canvas).getByTestId("graph-node-normalize"));
    fireEvent.change(screen.getByLabelText("Nome da etapa"), {
      target: { value: "Normalização Fiscal Atualizada" },
    });

    // Salva rascunho
    fireEvent.click(screen.getByRole("button", { name: /Salvar rascunho/i }));

    await waitFor(() => {
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
    });
    expect(screen.queryByTestId("unsaved-changes-badge")).not.toBeInTheDocument();

    expect(patchSpy).toHaveBeenCalledTimes(1);
    const [calledId, payload] = patchSpy.mock.calls[0]!;
    expect(calledId).toBe("wf_auto_01");
    expect(payload.expected_revision).toBe(beforeWf.revision);

    const expectedGraph = {
      ...beforeWf.graph,
      nodes: beforeWf.graph.nodes.map((n) =>
        n.id === "normalize" ? { ...n, label: "Normalização Fiscal Atualizada" } : n,
      ),
    };
    const expectedOps = diffWorkflowToPatchOps(
      beforeWf,
      "Auditoria 3-Way Match — Caracterização Extra",
      beforeWf.description,
      expectedGraph,
    );
    expect(payload.ops).toEqual(expectedOps);
  });

  it("4. trata conflito de revisão 409 REVISION_CONFLICT no salvamento, na restauração e na transição de estágio", async () => {
    const api = getApiClient();
    renderFlowEditor("wf_auto_01");
    await screen.findByTestId("hybrid-graph-canvas");

    // 4a. Conflito no salvamento
    fireEvent.change(screen.getByLabelText("Nome da automação"), {
      target: { value: "Edição local com revisão antiga" },
    });
    await api.patchWorkflowDraft("wf_auto_01", {
      expected_revision: 7,
      ops: [{ op: "update_metadata", changes: { name: "Alteração concorrente r8" } }],
    });

    fireEvent.click(screen.getByRole("button", { name: /Salvar rascunho/i }));
    const banner = await screen.findByTestId("revision-conflict-banner");
    expect(banner).toHaveTextContent(/409 REVISION_CONFLICT/i);

    // Erro ao recarregar revisão (toast de erro tratado sem quebrar)
    const getSpy = vi
      .spyOn(api, "getWorkflow")
      .mockRejectedValueOnce(new Error("Falha temporária de recarga"));
    fireEvent.click(
      within(banner).getByRole("button", { name: /Recarregar revisão mais recente/i }),
    );
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(1);
    });
    getSpy.mockRestore();

    // Recarrega de verdade -> limpa banner e atualiza para r8
    fireEvent.click(
      within(banner).getByRole("button", { name: /Recarregar revisão mais recente/i }),
    );
    await waitFor(() => {
      expect(screen.queryByTestId("revision-conflict-banner")).not.toBeInTheDocument();
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
      expect(screen.getByLabelText("Nome da automação")).toHaveValue("Alteração concorrente r8");
    });

    // 4b. Conflito 409 ao restaurar versão
    await api.patchWorkflowDraft("wf_auto_01", {
      expected_revision: 8,
      ops: [{ op: "update_metadata", changes: { name: "Alteração concorrente r9" } }],
    });
    fireEvent.click(screen.getByTestId("open-versions-modal-btn"));
    const versionsModal = await screen.findByTestId("workflow-versions-modal");
    fireEvent.click(await within(versionsModal).findByTestId("restore-version-r6"));

    await waitFor(() => {
      expect(screen.queryByTestId("workflow-versions-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("revision-conflict-banner")).toBeInTheDocument();
    });

    // 4c. Conflito 409 ao alterar estágio (editor ainda em r8, servidor em r9)
    fireEvent.click(screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }));
    const stageModal = await screen.findByTestId("stage-transition-modal");
    fireEvent.click(within(stageModal).getByTestId("stage-option-draft_only"));
    fireEvent.click(within(stageModal).getByTestId("confirm-stage-transition"));

    await waitFor(() => {
      expect(screen.queryByTestId("stage-transition-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("revision-conflict-banner")).toBeInTheDocument();
    });
  });

  it("4d. LV-50 (A29): erros 409 DEPENDENCY_CONFLICT e INVALID_STATE NÃO abrem o banner de revisão", async () => {
    renderFlowEditor("wf_auto_01");
    await screen.findByTestId("hybrid-graph-canvas");

    const api = getApiClient();
    const patchSpy = vi
      .spyOn(api, "patchWorkflowDraft")
      .mockRejectedValueOnce(
        new VerticeApiError(
          "DEPENDENCY_CONFLICT",
          409,
          "Dependência bloqueando gravação.",
          [],
          undefined,
          {
            blocking_dependencies: [{ id: "conn_1", label: "SAP", type: "connection" }],
          },
        ),
      )
      .mockRejectedValueOnce(
        new VerticeApiError("INVALID_STATE", 409, "Operação bloqueada por Freeze Window."),
      );

    // Faz edição para habilitar o botão Salvar
    fireEvent.change(screen.getByLabelText("Nome da automação"), {
      target: { value: "AUTO-01 Teste Não-Revisão" },
    });

    // 1. DEPENDENCY_CONFLICT (409) não deve abrir revision-conflict-banner
    fireEvent.click(screen.getByRole("button", { name: /Salvar rascunho/i }));
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId("revision-conflict-banner")).not.toBeInTheDocument();

    // 2. INVALID_STATE (409) não deve abrir revision-conflict-banner
    fireEvent.click(screen.getByRole("button", { name: /Salvar rascunho/i }));
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByTestId("revision-conflict-banner")).not.toBeInTheDocument();

    patchSpy.mockRestore();
  });

  it("5. realiza transição de estágio, restauração de versão, bloqueio de navegação (Ficar/Descartar) e beforeunload", async () => {
    const { router } = renderFlowEditor("wf_auto_01");
    await screen.findByTestId("hybrid-graph-canvas");

    // 5a. Transição de estágio (shadow -> draft_only) com nota e tratamento de erro de domínio
    const api = getApiClient();
    const transitionSpy = vi
      .spyOn(api, "transitionWorkflowStatus")
      .mockRejectedValueOnce(
        new VerticeApiError("VALIDATION_ERROR", 422, "Grafo com erro bloqueante"),
      );

    fireEvent.click(screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }));
    const stageModal = await screen.findByTestId("stage-transition-modal");
    fireEvent.click(within(stageModal).getByTestId("stage-option-draft_only"));
    fireEvent.click(within(stageModal).getByTestId("confirm-stage-transition"));
    expect(await within(stageModal).findByText(/Grafo com erro bloqueante/i)).toBeInTheDocument();

    // Fecha modal pelo botão Cancelar e reabre limpando erro
    fireEvent.click(within(stageModal).getByRole("button", { name: /Cancelar/i }));
    await waitFor(() => {
      expect(screen.queryByTestId("stage-transition-modal")).not.toBeInTheDocument();
    });
    transitionSpy.mockRestore();

    fireEvent.click(screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }));
    const stageModal2 = await screen.findByTestId("stage-transition-modal");
    fireEvent.click(within(stageModal2).getByTestId("stage-option-draft_only"));
    fireEvent.click(within(stageModal2).getByTestId("confirm-stage-transition"));
    await waitFor(() => {
      expect(screen.queryByTestId("stage-transition-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
    });

    // 5b. Restauração de versão (r6 -> r9)
    fireEvent.click(screen.getByTestId("open-versions-modal-btn"));
    const versionsModal = await screen.findByTestId("workflow-versions-modal");
    fireEvent.click(await within(versionsModal).findByTestId("restore-version-r6"));
    await waitFor(() => {
      expect(screen.queryByTestId("workflow-versions-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r9/);
    });

    // 5c. Bloqueio de navegação + evento beforeunload com alterações não salvas
    fireEvent.change(screen.getByLabelText("Nome da automação"), {
      target: { value: "Edição pendente antes de sair" },
    });
    expect(screen.getByTestId("unsaved-changes-badge")).toBeInTheDocument();

    const beforeUnloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnloadEvent);
    expect(beforeUnloadEvent.defaultPrevented).toBe(true);

    // Tenta voltar clicando no link Automações
    fireEvent.click(screen.getByRole("link", { name: /Automações/i }));
    const dialog = await screen.findByTestId("unsaved-changes-dialog");
    fireEvent.click(within(dialog).getByTestId("unsaved-stay-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("unsaved-changes-dialog")).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/flows/wf_auto_01");
    });

    fireEvent.click(screen.getByRole("link", { name: /Automações/i }));
    const dialog2 = await screen.findByTestId("unsaved-changes-dialog");
    fireEvent.click(within(dialog2).getByTestId("unsaved-discard-btn"));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/flows");
    });
  });

  it("6. executa exclusão governada no editor: bloqueia fluxo ativo (shadow) e exclui rascunho livre navegando para /flows", async () => {
    // 6a. Fluxo em Modo sombra (wf_auto_01) -> bloqueio no ConfirmDeleteModal
    const shadowRender = renderFlowEditor("wf_auto_01");
    await screen.findByTestId("hybrid-graph-canvas");

    fireEvent.click(screen.getByTestId("flow-editor-more-actions-btn"));
    fireEvent.click(await screen.findByTestId("editor-delete-workflow-action"));

    const blockModal = await screen.findByTestId("confirm-delete-modal");
    expect(within(blockModal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /Ativa em modo sombra/i,
    );
    expect(within(blockModal).getByTestId("confirm-delete-confirm-btn")).toBeDisabled();
    fireEvent.click(within(blockModal).getByTestId("confirm-delete-cancel-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });
    shadowRender.unmount();

    // 6b. Fluxo rascunho livre (hard delete) + erro 409 tratado + exclusão com sucesso mesmo com rascunho sujo
    const api = getApiClient();
    const draftWf = await api.createWorkflow({
      origin: "blank_assistant",
      name: "Fluxo Rascunho Exclusão Caracterização",
    });

    const { router, unmount } = renderFlowEditor(draftWf.id);
    await screen.findByTestId("hybrid-graph-canvas");

    // Cria alteração não salva para caracterizar que exclusão ignora blocker de saída
    fireEvent.change(screen.getByLabelText("Nome da automação"), {
      target: { value: "Fluxo Rascunho Editado Antes de Excluir" },
    });

    const deleteSpy = vi.spyOn(api, "deleteWorkflow").mockRejectedValueOnce(
      new VerticeApiError(
        "DEPENDENCY_CONFLICT",
        409,
        "Conflito simulado de dependência",
        [],
        undefined,
        {
          blocking_dependencies: [{ id: "dep_1", label: "Dependência ativa", type: "run" }],
        },
      ),
    );

    fireEvent.click(screen.getByTestId("flow-editor-more-actions-btn"));
    fireEvent.click(await screen.findByTestId("editor-delete-workflow-action"));
    const delModal = await screen.findByTestId("confirm-delete-modal");
    fireEvent.click(within(delModal).getByTestId("confirm-delete-confirm-btn"));

    expect(
      await within(delModal).findByText(/Conflito simulado de dependência/i),
    ).toBeInTheDocument();
    expect(within(delModal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /Dependência ativa/i,
    );

    // Fecha e reabre para limpar o bloqueio simulado e confirmar exclusão real
    deleteSpy.mockRestore();
    fireEvent.click(within(delModal).getByTestId("confirm-delete-cancel-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("flow-editor-more-actions-btn"));
    fireEvent.click(await screen.findByTestId("editor-delete-workflow-action"));
    const delModal2 = await screen.findByTestId("confirm-delete-modal");
    fireEvent.click(within(delModal2).getByTestId("confirm-delete-confirm-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/flows");
    });
    unmount();
  });

  it("7. cobre console de Saída (validação com apontamento clicável e simulação), Assistente em modo append, Modo Desenvolvedor local e drawer responsivo", async () => {
    // 7a. Modo Desenvolvedor sem PreferencesProvider (fallback localDevMode + paleta recolhível + ações do topo DEV)
    const devRender = renderFlowEditor("wf_auto_01");
    await screen.findByTestId("hybrid-graph-canvas");

    fireEvent.click(screen.getByTestId("toggle-dev-mode-btn"));
    expect(await screen.findByTestId("dev-mode-top-bar")).toBeInTheDocument();
    expect(window.localStorage.getItem(FLOW_DEV_MODE_KEY)).toBe("1");

    // Recolhe paleta DEV e reabre pela barra superior DEV
    const devLeftPanel = screen.getByTestId("dev-mode-left-panel");
    fireEvent.click(within(devLeftPanel).getByRole("button", { name: /Recolher paleta/i }));
    const reopenPaletteBtn = await screen.findByRole("button", { name: /Abrir paleta rápida/i });
    fireEvent.click(reopenPaletteBtn);
    expect(await screen.findByTestId("dev-mode-left-panel")).toBeInTheDocument();

    // Edita nome no modo DEV e testa Enter + botões do topo DEV (Validar, Simular, Versões, Estágio, Mais ações)
    const devNameInput = screen.getByLabelText("Nome da automação");
    fireEvent.change(devNameInput, { target: { value: "AUTO-01 Modo DEV" } });
    fireEvent.keyDown(devNameInput, { key: "Enter" });

    // Validação com issue clicável ("Inspecionar etapa") e fechamento do relatório
    const api = getApiClient();
    const validateSpy = vi.spyOn(api, "validateWorkflow").mockResolvedValueOnce({
      workflow_id: "wf_auto_01",
      revision: 7,
      valid: false,
      validation_source: "server_compiler",
      checked_at: "2026-11-29T14:00:00Z",
      issues: [
        {
          code: "CONNECTION_REQUIRED",
          severity: "error",
          message: "Etapa sem conexão validada",
          node_id: "normalize",
        },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: /Validar fluxo/i }));
    const valReport = await screen.findByTestId("validation-report-panel");
    expect(valReport).toHaveTextContent(/Etapa sem conexão validada/i);
    fireEvent.click(within(valReport).getByRole("button", { name: /Inspecionar etapa/i }));
    expect(await screen.findByTestId("node-inspector-panel")).toHaveTextContent("id: normalize");

    // Volta para Saída e fecha o relatório de validação
    const sideTablist = screen.getByRole("tablist", { name: "Alternar painel lateral do editor" });
    fireEvent.click(within(sideTablist).getByRole("tab", { name: /Saída/i }));
    fireEvent.click(screen.getByRole("button", { name: /Fechar relatório de validação/i }));
    expect(screen.queryByTestId("validation-report-panel")).not.toBeInTheDocument();
    validateSpy.mockRestore();

    // Executa simulação e limpa destaque da simulação
    fireEvent.click(screen.getByRole("button", { name: /Simular execução/i }));
    const simBanner = await screen.findByTestId("simulation-result-banner");
    fireEvent.click(
      within(simBanner).getByRole("button", { name: /Limpar destaque da simulação/i }),
    );
    expect(screen.queryByTestId("simulation-result-banner")).not.toBeInTheDocument();

    // Alterna Assistente via dock e aplica proposta em modo append (sobre grafo existente)
    const canvas = screen.getByTestId("hybrid-graph-canvas");
    fireEvent.click(within(canvas).getByRole("button", { name: "Assistente Vértice" }));
    const assistant = await screen.findByTestId("assistant-panel");
    fireEvent.change(within(assistant).getByLabelText(/Enviar instrução ao Assistente Vértice/i), {
      target: { value: "Adicionar etapa de revisão fiscal e aprovação acima de R$ 20.000" },
    });
    fireEvent.click(within(assistant).getByRole("button", { name: /Gerar proposta de etapas/i }));
    const appendBtn = await within(assistant).findByRole("button", {
      name: /Adicionar ao fluxo atual/i,
    });
    fireEvent.click(appendBtn);
    await waitFor(() => {
      expect(within(canvas).getAllByTestId(/^graph-node-/).length).toBeGreaterThan(8);
    });

    // Sai do modo DEV
    fireEvent.click(screen.getByTestId("toggle-dev-mode-btn"));
    expect(await screen.findByTestId("editor-top-bar")).toBeInTheDocument();
    devRender.unmount();

    // 7b. Layout estreito (< 1024px): força Lista acessível e usa drawer lateral + scrim + Esc
    mockViewportWidth(900);
    const mobileRender = renderFlowEditor("wf_auto_01");
    expect(await screen.findByTestId("accessible-flow-list")).toBeInTheDocument();

    // Abre drawer pelo botão do topo e fecha pelo botão X
    fireEvent.click(screen.getByTestId("open-inspector-drawer-btn"));
    expect(await screen.findByTestId("editor-inspector-drawer")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("close-inspector-drawer-btn"));
    expect(screen.queryByTestId("editor-inspector-drawer")).not.toBeInTheDocument();

    // Reabre clicando no botão do Assistente e fecha com Escape e depois via scrim
    fireEvent.click(screen.getByTestId("open-inspector-drawer-btn"));
    expect(await screen.findByTestId("editor-inspector-drawer")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("editor-inspector-drawer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("open-inspector-drawer-btn"));
    fireEvent.click(await screen.findByTestId("inspector-drawer-scrim"));
    expect(screen.queryByTestId("editor-inspector-drawer")).not.toBeInTheDocument();
    mobileRender.unmount();
  }, 30_000);
});
