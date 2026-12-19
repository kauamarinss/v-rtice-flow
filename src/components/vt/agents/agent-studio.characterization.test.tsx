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
import { AgentStudioPage } from "@/routes/agents.$id";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
import { renderWithSession, type RenderWithSessionOptions } from "@/test/renderWithSession";
import { VerticeApiError, type AgentEntity } from "@/types/verticeApi";

function renderAgentStudio(agentId: string, options?: RenderWithSessionOptions) {
  const queryClient =
    options?.queryClient ??
    new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const agentsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: () => <div data-testid="agents-list-stub">Biblioteca de Agentes</div>,
  });

  const agentStudioRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents/$id",
    component: function AgentStudioWrapper() {
      const { id } = agentStudioRoute.useParams();
      return <AgentStudioPage agentId={id} />;
    },
  });

  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div>Integrações</div>,
  });

  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: () => <div>Provedores IA</div>,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div data-testid="flow-detail-stub">Fluxo Detalhe</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      agentsIndexRoute,
      agentStudioRoute,
      integrationsRoute,
      aiProvidersRoute,
      flowDetailRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [`/agents/${agentId}`] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, { ...options, queryClient }),
  };
}

describe("Caracterização — Estúdio do Agente (src/routes/agents.$id.tsx)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  afterEach(async () => {
    await getPrototypeTools()?.setMockFailureMode(null);
    vi.restoreAllMocks();
  });

  it("1. exibe acesso negado (operator), skeleton de carregamento, erro 404 e erro 5xx com retry", async () => {
    // 1a. Papel operator não possui permissão agents.manage -> AccessDeniedView
    const denied = renderAgentStudio("agt_atlas_01", { role: "operator" });
    const deniedView = await screen.findByTestId("access-denied-view");
    expect(deniedView).toHaveTextContent(/Permissão insuficiente para esta área/i);
    expect(deniedView).toHaveTextContent(/agents\.manage/i);
    denied.unmount();

    // 1b. Skeleton enquanto getAgent está pendente
    const api = getApiClient();
    const realAgent = await api.getAgent("agt_atlas_01");
    let resolveAgent!: (agt: AgentEntity) => void;
    const getSpy = vi.spyOn(api, "getAgent").mockImplementationOnce(
      () =>
        new Promise<AgentEntity>((resolve) => {
          resolveAgent = resolve;
        }),
    );

    const loadingRender = renderAgentStudio("agt_atlas_01");
    expect(await screen.findByLabelText("Carregando cartões")).toBeInTheDocument();
    resolveAgent(realAgent);
    expect(await screen.findByTestId("studio-panel-identity")).toBeInTheDocument();
    getSpy.mockRestore();
    loadingRender.unmount();

    // 1c. Erro 404 (NOT_FOUND)
    const notFoundRender = renderAgentStudio("agt_inexistente_404");
    expect(await screen.findByTestId("agent-not-found-state")).toHaveTextContent(
      /Agente não encontrado nesta organização/i,
    );
    notFoundRender.unmount();

    // 1d. Erro 5xx via setMockFailureMode + retry bem-sucedido
    await getPrototypeTools()?.setMockFailureMode({
      method: "getAgent",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Erro interno simulado 500 no estúdio",
    });
    const errRender = renderAgentStudio("agt_atlas_01");
    const errState = await screen.findByTestId("agent-detail-error-state");
    expect(errState).toHaveTextContent(/Não foi possível carregar o estúdio do agente/i);

    await getPrototypeTools()?.setMockFailureMode(null);
    fireEvent.click(within(errState).getByRole("button", { name: /Tentar novamente/i }));
    expect(await screen.findByTestId("studio-panel-identity")).toBeInTheDocument();
    errRender.unmount();
  });

  it("2. cobre todas as abas do estúdio (Identidade, Modelo BYOK, Ferramentas, Memória & Governança, Versões + linked_workflows) e o Playground", async () => {
    renderAgentStudio("agt_atlas_01");
    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r2");

    // 2a. Aba Identidade & Instruções — edita todos os campos e estágio
    fireEvent.click(screen.getByTestId("identity-role-coordinator"));
    expect(screen.getByTestId("identity-role-coordinator")).toHaveAttribute("aria-checked", "true");

    fireEvent.change(screen.getByLabelText("Departamento / área responsável"), {
      target: { value: "Controladoria & Fiscal" },
    });
    fireEvent.change(screen.getByLabelText("Escopo de compartilhamento interno"), {
      target: { value: "department_only" },
    });
    fireEvent.change(screen.getByLabelText("Descrição executiva"), {
      target: { value: "Auditoria fiscal aprofundada com alçada." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Executivo/i }));
    fireEvent.change(screen.getByTestId("agent-instructions-textarea"), {
      target: {
        value: "Instruções atualizadas para auditoria de NFe com verificação em centavos.",
      },
    });
    fireEvent.change(
      screen.getByLabelText("Regras de saída estruturada (JSON / contrato de resposta)"),
      { target: { value: '{ "status": "ok", "divergence_cents": 0 }' } },
    );
    fireEvent.change(
      screen.getByLabelText("Nota desta versão (opcional — registrada no histórico ao salvar)"),
      { target: { value: "Ajuste completo de instruções e governança" } },
    );
    fireEvent.change(screen.getByTestId("agent-stage-select"), {
      target: { value: "shadow" },
    });

    // Evento beforeunload quando há alterações não salvas
    const beforeUnloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnloadEvent);
    expect(beforeUnloadEvent.defaultPrevented).toBe(true);

    // 2b. Aba Modelo & Provedor BYOK — herdar padrão vs provedor específico, modelo, temperatura e fallback
    fireEvent.click(screen.getByTestId("studio-tab-model"));
    const modelPanel = await screen.findByTestId("studio-panel-model");

    const providerSelect = within(modelPanel).getByTestId(
      "agent-provider-select",
    ) as HTMLSelectElement;
    // Primeiro seleciona org_default (herdar padrão da organização)
    fireEvent.change(providerSelect, { target: { value: "org_default" } });
    expect(modelPanel).toHaveTextContent(/Herdado:/i);

    // Depois seleciona primeiro provedor específico disponível
    const specificProviderOption = Array.from(providerSelect.options).find(
      (opt) => opt.value !== "org_default",
    );
    expect(specificProviderOption).toBeDefined();
    fireEvent.change(providerSelect, { target: { value: specificProviderOption!.value } });

    const modelSelect = (await within(modelPanel).findByTestId(
      "agent-model-select",
    )) as HTMLSelectElement;
    if (modelSelect.options.length > 1) {
      fireEvent.change(modelSelect, { target: { value: modelSelect.options[1]!.value } });
    }

    // Temperatura em décimos inteiros
    fireEvent.change(within(modelPanel).getByLabelText(/Temperatura/i), {
      target: { value: "6" },
    });
    expect(within(modelPanel).getByTestId("agent-temperature-display")).toHaveTextContent("0,6");

    // Política de fallback visível
    expect(modelPanel).toHaveTextContent(/Política de Fallback da organização/i);

    // 2c. Aba Ferramentas & Integrações (incluindo sub-agentes por estar em modo coordinator)
    fireEvent.click(screen.getByTestId("studio-tab-tools"));
    const toolsPanel = await screen.findByTestId("studio-panel-tools");
    expect(within(toolsPanel).getByTestId("coordinator-subagents-section")).toBeInTheDocument();

    // 2d. Aba Memória & Governança — janela, tokens, custo inválido/válido, switches, fontes de contexto
    fireEvent.click(screen.getByTestId("studio-tab-memory"));
    const memoryPanel = await screen.findByTestId("studio-panel-memory");

    fireEvent.change(within(memoryPanel).getByLabelText("Janela de memória (mensagens)"), {
      target: { value: "20" },
    });
    fireEvent.change(within(memoryPanel).getByLabelText("Teto de tokens por execução"), {
      target: { value: "10000" },
    });

    // Tenta salvar com custo inválido -> valida erro 422 sem avançar revisão
    const costInput = within(memoryPanel).getByLabelText("Teto de custo por execução (R$)");
    fireEvent.change(costInput, { target: { value: "valor-invalido" } });
    fireEvent.click(screen.getByTestId("studio-save-agent-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("agent-studio-revision")).toHaveTextContent("r2");
    });

    // Corrige custo para valor válido em reais
    fireEvent.change(costInput, { target: { value: "2,75" } });
    expect(memoryPanel).toHaveTextContent("275 centavos inteiros");

    // Switches de governança
    fireEvent.click(within(memoryPanel).getByLabelText("Persistir contexto por entidade"));
    fireEvent.click(within(memoryPanel).getByTestId("require-approval-writes-switch"));

    // Adiciona e remove fonte de contexto autorizada
    const sourceInput = within(memoryPanel).getByPlaceholderText(/Política de descontos Q4/i);
    fireEvent.change(sourceInput, { target: { value: "Tabela NCM Homologada 2026" } });
    fireEvent.click(within(memoryPanel).getByRole("button", { name: /Adicionar/i }));
    expect(within(memoryPanel).getByText("Tabela NCM Homologada 2026")).toBeInTheDocument();
    fireEvent.click(
      within(memoryPanel).getByRole("button", {
        name: "Remover fonte Tabela NCM Homologada 2026",
      }),
    );
    expect(within(memoryPanel).queryByText("Tabela NCM Homologada 2026")).not.toBeInTheDocument();

    // Re-adiciona fonte para salvar
    fireEvent.change(sourceInput, { target: { value: "Manual Fiscal Atlas" } });
    fireEvent.click(within(memoryPanel).getByRole("button", { name: /Adicionar/i }));

    // Salva versão -> r2 -> r3
    fireEvent.click(screen.getByTestId("studio-save-agent-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("agent-studio-revision")).toHaveTextContent("r3");
    });
    expect(screen.queryByTestId("agent-unsaved-badge")).not.toBeInTheDocument();

    // 2e. Aba Histórico & Versões — exibe histórico (sob demanda via listAgentVersions) + linked_workflows (LV-33/LV-61)
    fireEvent.click(screen.getByTestId("studio-tab-versions"));
    const versionsPanel = await screen.findByTestId("studio-panel-versions");
    expect(await within(versionsPanel).findByTestId("agent-version-v3")).toHaveTextContent(
      /Ajuste completo de instruções e governança/i,
    );
    expect(
      within(versionsPanel).getByText(/Automações onde este agente está em uso/i),
    ).toBeInTheDocument();
    expect(within(versionsPanel).getByText("AUTO-01")).toBeInTheDocument();
    expect(within(versionsPanel).getByRole("link", { name: /Abrir fluxo/i })).toBeInTheDocument();

    // 2f. Playground lateral com banner UI-HONESTY-01
    const playground = screen.getByTestId("agent-playground-panel");
    fireEvent.change(within(playground).getByTestId("playground-prompt-input"), {
      target: { value: "Avalie divergência fiscal de NFe em centavos." },
    });
    fireEvent.click(within(playground).getByTestId("playground-submit-btn"));
    expect(
      await within(playground).findByTestId("playground-message-assistant"),
    ).toBeInTheDocument();
  });

  it("3. trata conflito de revisão 409 REVISION_CONFLICT ao salvar, recarrega versão atual e restaura versão anterior (com erro e sucesso)", async () => {
    const api = getApiClient();
    renderAgentStudio("agt_atlas_01");
    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r2");

    // Altera localmente sem salvar (mantendo expected_revision = 2)
    fireEvent.change(screen.getByTestId("agent-studio-name-input"), {
      target: { value: "Nome Local Desatualizado" },
    });

    // Atualiza concorrentemente no backend (r2 -> r3)
    const latest = await api.getAgent("agt_atlas_01");
    await api.updateAgent("agt_atlas_01", {
      expected_revision: latest.revision,
      name: "Nome Atualizado Por Outra Sessão",
      description: latest.description,
      role_kind: latest.role_kind,
      status: latest.status,
      department_label: latest.department_label,
      tone: latest.tone,
      instructions: latest.instructions,
      structured_output_rules: latest.structured_output_rules ?? "",
      provider_id: latest.provider_id,
      model_id: latest.model_id,
      temperature_tenths: latest.temperature_tenths,
      tool_bindings: latest.tool_bindings,
      delegated_agent_ids: latest.delegated_agent_ids,
      memory_config: latest.memory_config,
      shared_with: latest.shared_with,
    });

    // Salvar dispara 409 REVISION_CONFLICT
    fireEvent.click(screen.getByTestId("studio-save-agent-btn"));
    const conflictBanner = await screen.findByTestId("agent-revision-conflict-banner");
    expect(conflictBanner).toHaveTextContent(/409 REVISION_CONFLICT/i);

    // Erro ao recarregar é tratado sem quebrar
    const getSpy = vi
      .spyOn(api, "getAgent")
      .mockRejectedValueOnce(new Error("Falha ao recarregar"));
    fireEvent.click(
      within(conflictBanner).getByRole("button", { name: /Recarregar versão atual/i }),
    );
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(1);
    });
    getSpy.mockRestore();

    // Recarrega de verdade -> limpa banner e atualiza para r3
    fireEvent.click(
      within(conflictBanner).getByRole("button", { name: /Recarregar versão atual/i }),
    );
    await waitFor(() => {
      expect(screen.queryByTestId("agent-revision-conflict-banner")).not.toBeInTheDocument();
      expect(screen.getByTestId("agent-studio-revision")).toHaveTextContent("r3");
      expect(screen.getByTestId("agent-studio-name-input")).toHaveValue(
        "Nome Atualizado Por Outra Sessão",
      );
    });

    // Aba versões: erro ao restaurar seguido de restauração bem-sucedida (r3 -> r4)
    fireEvent.click(screen.getByTestId("studio-tab-versions"));
    const restoreSpy = vi
      .spyOn(api, "restoreAgentVersion")
      .mockRejectedValueOnce(new Error("Falha ao restaurar versão"));
    fireEvent.click(await screen.findByTestId("restore-version-btn-1"));
    await waitFor(() => {
      expect(restoreSpy).toHaveBeenCalledTimes(1);
    });
    restoreSpy.mockRestore();

    fireEvent.click(screen.getByTestId("restore-version-btn-1"));
    await waitFor(() => {
      expect(screen.getByTestId("agent-studio-revision")).toHaveTextContent("r4");
    });
  });

  it("4. duplica agente e executa exclusão governada (bloqueio por linked_workflows vs exclusão livre com navegação para /agents)", async () => {
    const api = getApiClient();

    // 4a. Agente vinculado a workflow (agt_atlas_01 -> AUTO-01): modal bloqueia exclusão
    const linkedRender = renderAgentStudio("agt_atlas_01");
    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r2");

    fireEvent.click(screen.getByTestId("studio-agent-more-actions-btn"));
    fireEvent.click(await screen.findByTestId("studio-delete-agent-action"));
    const blockModal = await screen.findByTestId("confirm-delete-modal");
    expect(within(blockModal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /AUTO-01/i,
    );
    expect(within(blockModal).getByTestId("confirm-delete-confirm-btn")).toBeDisabled();
    fireEvent.click(within(blockModal).getByTestId("confirm-delete-cancel-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    // Duplicação com erro tratado e depois com sucesso (navega para novo /agents/$id)
    const dupSpy = vi
      .spyOn(api, "duplicateAgent")
      .mockRejectedValueOnce(new Error("Erro ao duplicar"));
    fireEvent.click(screen.getByTestId("studio-duplicate-agent-btn"));
    await waitFor(() => {
      expect(dupSpy).toHaveBeenCalledTimes(1);
    });
    dupSpy.mockRestore();

    fireEvent.click(screen.getByTestId("studio-duplicate-agent-btn"));
    await waitFor(() => {
      expect(linkedRender.router.state.location.pathname).not.toBe("/agents/agt_atlas_01");
      expect(linkedRender.router.state.location.pathname).toMatch(/^\/agents\/agt_/);
    });
    linkedRender.unmount();

    // 4b. Cria agente rascunho livre (sem linked_workflows), valida erro 409 do servidor e depois exclui navegando para /agents
    const created = await api.createAgent({
      name: "Agente Rascunho Exclusão Caracterização",
      description: "Sem vínculos em fluxos",
      role_kind: "specialist",
      department_label: "Operações",
      tone: "analytical_direct",
      instructions: "Apenas teste de exclusão.",
    });

    const freeRender = renderAgentStudio(created.id);
    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r1");

    // Verifica que linked_workflows está vazio na aba Versões
    fireEvent.click(screen.getByTestId("studio-tab-versions"));
    expect(
      await screen.findByText(/ainda não está acoplado a nenhuma automação/i),
    ).toBeInTheDocument();

    // Erro 409 DEPENDENCY_CONFLICT simulado na exclusão
    const delSpy = vi.spyOn(api, "deleteAgent").mockRejectedValueOnce(
      new VerticeApiError("DEPENDENCY_CONFLICT", 409, "Agente em uso concorrente", [], undefined, {
        blocking_dependencies: [
          { id: "wf_conc", label: "AUTO-99 · Fluxo Concorrente", type: "workflow" },
        ],
      }),
    );

    fireEvent.click(screen.getByTestId("studio-agent-more-actions-btn"));
    fireEvent.click(await screen.findByTestId("studio-delete-agent-action"));
    const delModal = await screen.findByTestId("confirm-delete-modal");
    fireEvent.click(within(delModal).getByTestId("confirm-delete-confirm-btn"));

    expect(await within(delModal).findByText(/Agente em uso concorrente/i)).toBeInTheDocument();
    expect(within(delModal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /AUTO-99/i,
    );
    delSpy.mockRestore();

    fireEvent.click(within(delModal).getByTestId("confirm-delete-cancel-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    // Edita nome antes de excluir para confirmar bypass do UnsavedChangesDialog na exclusão
    fireEvent.change(screen.getByTestId("agent-studio-name-input"), {
      target: { value: "Agente Editado Antes de Excluir" },
    });

    fireEvent.click(screen.getByTestId("studio-agent-more-actions-btn"));
    fireEvent.click(await screen.findByTestId("studio-delete-agent-action"));
    const delModal2 = await screen.findByTestId("confirm-delete-modal");
    fireEvent.click(within(delModal2).getByTestId("confirm-delete-confirm-btn"));

    await waitFor(() => {
      expect(freeRender.router.state.location.pathname).toBe("/agents");
    });
    freeRender.unmount();
  });
});
