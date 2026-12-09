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
import { SuperAdminPage } from "@/routes/admin";
import { AgentsPage } from "@/routes/agents.index";
import { AgentStudioPage } from "@/routes/agents.$id";
import { AiProvidersPage } from "@/routes/ai-providers";
import { FlowsPage } from "@/routes/flows.index";
import { FlowEditorPage } from "@/routes/flows.$id";
import { IntegrationDetailPage } from "@/routes/integrations.$slug";
import { TeamPage } from "@/routes/team";
import { VariablesPage } from "@/routes/variables";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
import { renderWithSession, type RenderWithSessionOptions } from "@/test/renderWithSession";

function renderAppRoute(initialPath: string, options?: RenderWithSessionOptions) {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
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
    component: AgentsPage,
  });

  const agentDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents/$id",
    component: function AgentDetailWrapper() {
      const { id } = agentDetailRoute.useParams();
      return <AgentStudioPage agentId={id} />;
    },
  });

  const integrationDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: function IntegrationDetailWrapper() {
      const { slug } = integrationDetailRoute.useParams();
      return <IntegrationDetailPage slug={slug} />;
    },
  });

  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: AiProvidersPage,
  });

  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: VariablesPage,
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

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      flowsRoute,
      flowDetailRoute,
      agentsRoute,
      agentDetailRoute,
      integrationDetailRoute,
      aiProvidersRoute,
      variablesRoute,
      teamRoute,
      adminRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, options),
  };
}

describe("LV-26B — Exclusão Governada nas 7 Telas com ConfirmDeleteModal", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  it("1. /flows: bloqueia exclusão de fluxo em Modo sombra/Publicada e exclui rascunho livre", async () => {
    // Cria um rascunho novo sem histórico de execução para validar hard delete na lista
    const createdDraft = await getApiClient().createWorkflow({
      origin: "blank_assistant",
      name: "Fluxo Rascunho Temporário LV26B",
    });

    renderAppRoute("/flows");

    // 1a. Fluxo em Modo sombra (wf_auto_01) -> abre modal com bloqueio e botão desabilitado
    const shadowMenuBtn = await screen.findByTestId("workflow-actions-menu-wf_auto_01");
    fireEvent.click(shadowMenuBtn);
    const deleteShadowAction = await screen.findByTestId("delete-workflow-action-wf_auto_01");
    fireEvent.click(deleteShadowAction);

    const shadowModal = await screen.findByTestId("confirm-delete-modal");
    expect(shadowModal.className).toContain("vt-surface-opaque");
    expect(within(shadowModal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /AUTO-01/i,
    );
    expect(within(shadowModal).getByTestId("confirm-delete-confirm-btn")).toBeDisabled();
    fireEvent.click(within(shadowModal).getByTestId("confirm-delete-cancel-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    // 1b. Fluxo Publicado (wf_auto_03) -> também bloqueado
    fireEvent.click(screen.getByTestId("workflow-actions-menu-wf_auto_03"));
    fireEvent.click(await screen.findByTestId("delete-workflow-action-wf_auto_03"));
    const publishedModal = await screen.findByTestId("confirm-delete-modal");
    expect(within(publishedModal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /AUTO-03/i,
    );
    expect(within(publishedModal).getByTestId("confirm-delete-confirm-btn")).toBeDisabled();
    fireEvent.click(within(publishedModal).getByTestId("confirm-delete-cancel-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    // 1c. Rascunho sem histórico -> exclusão permitida e remove card da grade
    expect(screen.getByTestId(`workflow-card-${createdDraft.id}`)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`workflow-actions-menu-${createdDraft.id}`));
    fireEvent.click(await screen.findByTestId(`delete-workflow-action-${createdDraft.id}`));

    const draftModal = await screen.findByTestId("confirm-delete-modal");
    expect(
      within(draftModal).queryByTestId("confirm-delete-blocking-list"),
    ).not.toBeInTheDocument();
    const confirmBtn = within(draftModal).getByTestId("confirm-delete-confirm-btn");
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
      expect(screen.queryByTestId(`workflow-card-${createdDraft.id}`)).not.toBeInTheDocument();
    });
  }, 15_000);

  it("2. /agents: bloqueia exclusão de agente vinculado a fluxo ativo e exclui agente livre", async () => {
    const freeAgent = await getApiClient().createAgent({
      name: "Agente Livre LV26B",
      role_kind: "specialist",
      department_label: "Operações",
      description: "Sem vínculos em fluxos para validação de exclusão.",
    });

    renderAppRoute("/agents");

    // 2a. Agente vinculado a fluxo ativo (agt_atlas_01 -> AUTO-01) -> bloqueado
    const linkedMenuBtn = await screen.findByTestId("agent-actions-menu-agt_atlas_01");
    fireEvent.click(linkedMenuBtn);
    fireEvent.click(await screen.findByTestId("delete-agent-action-agt_atlas_01"));

    const blockedModal = await screen.findByTestId("confirm-delete-modal");
    expect(within(blockedModal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /AUTO-01/i,
    );
    expect(within(blockedModal).getByTestId("confirm-delete-confirm-btn")).toBeDisabled();
    fireEvent.click(within(blockedModal).getByTestId("confirm-delete-cancel-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    // 2b. Agente livre -> exclusão concluída com sucesso
    expect(screen.getByTestId(`agent-card-${freeAgent.id}`)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`agent-actions-menu-${freeAgent.id}`));
    fireEvent.click(await screen.findByTestId(`delete-agent-action-${freeAgent.id}`));

    const freeModal = await screen.findByTestId("confirm-delete-modal");
    expect(within(freeModal).queryByTestId("confirm-delete-blocking-list")).not.toBeInTheDocument();
    const confirmBtn = within(freeModal).getByTestId("confirm-delete-confirm-btn");
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
      expect(screen.queryByTestId(`agent-card-${freeAgent.id}`)).not.toBeInTheDocument();
    });
  }, 15_000);

  it("3. /integrations/mcp-server: remove servidor MCP ativo via ConfirmDeleteModal", async () => {
    renderAppRoute("/integrations/mcp-server");

    const selector = (await screen.findByTestId("mcp-server-selector")) as HTMLSelectElement;
    expect(selector.value).toBeTruthy();
    const initialOptionCount = selector.options.length;
    const removedConnId = selector.value;

    const removeBtn = screen.getByTestId("mcp-remove-server-btn");
    fireEvent.click(removeBtn);

    const modal = await screen.findByTestId("confirm-delete-modal");
    expect(modal.className).toContain("vt-surface-opaque");
    const confirmBtn = within(modal).getByTestId("confirm-delete-confirm-btn");
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    await waitFor(() => {
      if (initialOptionCount <= 1) {
        expect(screen.queryByTestId("mcp-server-selector")).not.toBeInTheDocument();
        expect(screen.getByText(/Nenhum servidor MCP conectado/i)).toBeInTheDocument();
      } else {
        const updatedSelector = screen.getByTestId("mcp-server-selector") as HTMLSelectElement;
        expect(updatedSelector.options.length).toBe(initialOptionCount - 1);
        expect(Array.from(updatedSelector.options).some((opt) => opt.value === removedConnId)).toBe(
          false,
        );
      }
    });
  }, 15_000);

  it("4. /ai-providers: bloqueia remoção do provedor padrão da organização", async () => {
    renderAppRoute("/ai-providers");

    // OpenAI é o provedor padrão no seed da organização Atlas
    const menuBtn = await screen.findByTestId("provider-actions-menu-openai");
    fireEvent.click(menuBtn);
    fireEvent.click(await screen.findByTestId("delete-provider-action-openai"));

    const modal = await screen.findByTestId("confirm-delete-modal");
    expect(within(modal).getByTestId("confirm-delete-blocking-list")).toHaveTextContent(
      /Provedor padrão/i,
    );
    expect(within(modal).getByTestId("confirm-delete-confirm-btn")).toBeDisabled();
  }, 15_000);

  it("5. /variables: exibe warnings com automações vinculadas no ConfirmDeleteModal", async () => {
    renderAppRoute("/variables");

    // EMAIL_CONTROLADORIA está vinculada a AUTO-01 e AUTO-03 no seed
    const deleteBtn = await screen.findByTestId("delete-var-btn-EMAIL_CONTROLADORIA");
    fireEvent.click(deleteBtn);

    const modal = await screen.findByTestId("confirm-delete-modal");
    expect(modal.className).toContain("vt-surface-opaque");

    const warningsBox = within(modal).getByTestId("confirm-delete-warnings");
    expect(warningsBox).toHaveTextContent(/AUTO-01/i);
    expect(warningsBox).toHaveTextContent(/AUTO-03/i);

    const confirmBtn = within(modal).getByTestId("confirm-delete-confirm-btn");
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
      expect(screen.queryByTestId("variable-row-EMAIL_CONTROLADORIA")).not.toBeInTheDocument();
    });
  }, 15_000);

  it("6. /admin: exige digitação exata do slug no ConfirmDeleteModal (mode='archive') para excluir empresa", async () => {
    const ceoSession = await getPrototypeTools().unlockCeoTestMode("vertice-ceo");

    renderAppRoute("/admin", { session: ceoSession });

    const targetRow = await screen.findByTestId("admin-org-row-org_vanguarda_comercial");
    expect(targetRow).toBeInTheDocument();

    // Preserva o botão Suspender/Reativar existente
    expect(
      within(targetRow).getByTestId("admin-toggle-status-org-org_vanguarda_comercial"),
    ).toBeInTheDocument();

    fireEvent.click(
      within(targetRow).getByTestId("admin-org-more-actions-org_vanguarda_comercial"),
    );
    fireEvent.click(await screen.findByTestId("admin-delete-org-org_vanguarda_comercial"));

    const modal = await screen.findByTestId("confirm-delete-modal");
    expect(modal.className).toContain("vt-surface-opaque");
    expect(within(modal).getByText(/Arquivamento governado/i)).toBeInTheDocument();

    const typedInput = within(modal).getByTestId("confirm-delete-typed-input") as HTMLInputElement;
    const confirmBtn = within(modal).getByTestId("confirm-delete-confirm-btn");

    // Desabilitado até digitar exatamente o slug "vanguarda-comercial"
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(typedInput, { target: { value: "vanguarda" } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(typedInput, { target: { value: "VANGUARDA-COMERCIAL" } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(typedInput, { target: { value: "vanguarda-comercial" } });
    expect(confirmBtn).not.toBeDisabled();

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
      expect(screen.queryByTestId("admin-org-row-org_vanguarda_comercial")).not.toBeInTheDocument();
    });
  }, 15_000);

  it("7. /team: bloqueia auto-remoção/último admin e permite remover membro operacional", async () => {
    renderAppRoute("/team");

    // mem_atlas_001 é Ricardo Almeida (sessão ativa + único admin ativo no seed) -> bloqueado
    const selfMenuBtn = await screen.findByTestId("member-actions-menu-mem_atlas_001");
    fireEvent.click(selfMenuBtn);
    fireEvent.click(await screen.findByTestId("remove-member-action-mem_atlas_001"));

    const blockedModal = await screen.findByTestId("confirm-delete-modal");
    const blockingList = within(blockedModal).getByTestId("confirm-delete-blocking-list");
    expect(blockingList).toHaveTextContent(/Sessão ativa/i);
    expect(blockingList).toHaveTextContent(/Último administrador/i);
    expect(within(blockedModal).getByTestId("confirm-delete-confirm-btn")).toBeDisabled();
    fireEvent.click(within(blockedModal).getByTestId("confirm-delete-cancel-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
    });

    // mem_atlas_004 é membro operacional -> remoção permitida
    expect(screen.getByTestId("member-row-mem_atlas_004")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("member-actions-menu-mem_atlas_004"));
    fireEvent.click(await screen.findByTestId("remove-member-action-mem_atlas_004"));

    const removeModal = await screen.findByTestId("confirm-delete-modal");
    expect(
      within(removeModal).queryByTestId("confirm-delete-blocking-list"),
    ).not.toBeInTheDocument();
    const confirmBtn = within(removeModal).getByTestId("confirm-delete-confirm-btn");
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-delete-modal")).not.toBeInTheDocument();
      expect(screen.queryByTestId("member-row-mem_atlas_004")).not.toBeInTheDocument();
    });
  }, 15_000);
});
