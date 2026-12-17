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
import { AppShell } from "@/components/vt/AppShell";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";
import type { SessionState } from "@/types/verticeApi";

function renderEditorRoute(workflowId: string, withShell = false, session?: SessionState | null) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () =>
      withShell ? (
        <AppShell>
          <Outlet />
        </AppShell>
      ) : (
        <Outlet />
      ),
  });
  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div>Inbox</div>,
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
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <div>Settings</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    settingsRoute,
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/flows/${workflowId}`] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, {
      queryClient,
      ...(session !== undefined ? { session } : {}),
    }),
  };
}

describe("Editor Visual de Fluxos Híbridos (/flows/:id) e Sidebar expandida", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("renders expanded sidebar label 'Central de operações' without truncation class alongside numeric badge", async () => {
    renderEditorRoute("wf_auto_01", true);

    const navLabel = await screen.findByText("Central de operações");
    expect(navLabel).toBeInTheDocument();
    expect(navLabel.className).not.toContain("truncate");
    expect(navLabel.className).toContain("whitespace-nowrap");
    expect(await screen.findByTestId("sidebar-badge-inbox")).toHaveTextContent("4");
  });

  it("displays AUTO-01 with its 3 real sources (parse_nfe, fetch_po, fetch_receipt), 4 terminal branches and quarantine ports", async () => {
    renderEditorRoute("wf_auto_01");

    const nameField = await screen.findByLabelText("Nome da automação");
    expect(nameField).toHaveValue("Auditoria 3-Way Match NFe × Pedido × Recebimento Físico");
    expect(nameField.tagName).toBe("TEXTAREA");
    expect(nameField.className).not.toContain("truncate");

    const canvas = await screen.findByTestId("hybrid-graph-canvas");
    expect(within(canvas).getByTestId("graph-node-src_nfe_xml")).toHaveTextContent("parse_nfe");
    expect(within(canvas).getByTestId("graph-node-src_po_erp")).toHaveTextContent("fetch_po");
    expect(within(canvas).getByTestId("graph-node-src_dock_wms")).toHaveTextContent(
      "fetch_receipt",
    );

    expect(within(canvas).getByTestId("graph-node-t_clean_match")).toBeInTheDocument();
    expect(within(canvas).getByTestId("graph-node-t_release_erp")).toBeInTheDocument();
    expect(within(canvas).getByTestId("graph-node-t_reject_glosa")).toBeInTheDocument();
    expect(within(canvas).getByTestId("graph-node-t_sla_escalation")).toBeInTheDocument();

    // Quarantine port indicator visible without blocking flow
    expect(within(canvas).getByTestId("quarantine-port-normalize")).toHaveTextContent(
      /Porta quarantined/i,
    );

    // Floating dock with Liquid Glass class
    const dock = within(canvas).getByTestId("canvas-floating-dock");
    expect(dock.className).toContain("vt-glass-toolbar");
  });

  it("edits a node in Inspector, saves with valid expected_revision (r7 -> r8) and persists across reload", async () => {
    const firstRender = renderEditorRoute("wf_auto_01");

    const approvalNode = await screen.findByTestId("graph-node-approval_ap");
    fireEvent.click(approvalNode);

    const inspector = await screen.findByTestId("node-inspector-panel");
    const labelInput = within(inspector).getByLabelText("Nome da etapa");
    fireEvent.change(labelInput, { target: { value: "Aprovação do comprador sênior" } });

    const ceilingInput = within(inspector).getByLabelText("Teto de alçada (R$)");
    fireEvent.change(ceilingInput, { target: { value: "75000,00" } });

    expect(screen.getByTestId("unsaved-changes-badge")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Salvar rascunho/i }));

    await waitFor(() => {
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
    });
    expect(screen.queryByTestId("unsaved-changes-badge")).not.toBeInTheDocument();

    firstRender.unmount();

    // Simulate reload (F5) by mounting fresh editor reading from localStorage
    renderEditorRoute("wf_auto_01");
    expect(await screen.findByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
    expect(screen.getByTestId("graph-node-approval_ap")).toHaveTextContent(
      "Aprovação do comprador sênior",
    );
  });

  it("displays 409 REVISION_CONFLICT banner when revision diverges and reloads latest revision cleanly", async () => {
    renderEditorRoute("wf_auto_01");
    await screen.findByTestId("graph-node-normalize");

    // Edit locally in editor (which still holds expected_revision = 7)
    fireEvent.change(screen.getByLabelText("Nome da automação"), {
      target: { value: "Edição local atrasada" },
    });

    // Simulate concurrent edit from another session advancing revision 7 -> 8
    const externalClient = new MockVerticeApiClient(0);
    await externalClient.patchWorkflowDraft("wf_auto_01", {
      expected_revision: 7,
      ops: [{ op: "update_metadata", changes: { name: "Nome atualizado por outra sessão" } }],
    });

    // Attempt to save stale draft -> must show 409 REVISION_CONFLICT banner
    fireEvent.click(screen.getByRole("button", { name: /Salvar rascunho/i }));

    const conflictBanner = await screen.findByTestId("revision-conflict-banner");
    expect(conflictBanner).toHaveTextContent(/409 REVISION_CONFLICT/i);

    // Click reload latest revision
    fireEvent.click(
      within(conflictBanner).getByRole("button", { name: /Recarregar revisão mais recente/i }),
    );

    await waitFor(() => {
      expect(screen.queryByTestId("revision-conflict-banner")).not.toBeInTheDocument();
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
      expect(screen.getByLabelText("Nome da automação")).toHaveValue(
        "Nome atualizado por outra sessão",
      );
    });
  });

  it("runs local validation (isMockMode), simulation (persisted to localStorage) and stage transition modal", async () => {
    renderEditorRoute("wf_auto_01");
    await screen.findByTestId("graph-node-src_nfe_xml");

    // 1. Validate workflow
    fireEvent.click(screen.getByRole("button", { name: /Validar fluxo/i }));
    const valReport = await screen.findByTestId("validation-report-panel");
    expect(valReport).toHaveTextContent(
      /Pré-checagem estrutural simulada no cliente — validação oficial ocorre no servidor/i,
    );
    expect(valReport).not.toHaveTextContent(/source:\s*server_compiler/i);

    // 2. Simulate execution -> highlights traversed nodes and persists run in localStorage
    fireEvent.click(screen.getByRole("button", { name: /Simular execução/i }));
    const simBanner = await screen.findByTestId("simulation-result-banner");
    expect(simBanner).toHaveTextContent(/Simulação gravada/i);
    expect(screen.getByTestId("graph-node-src_nfe_xml")).toHaveAttribute("data-simulated", "true");
    expect(screen.getByTestId("sim-step-badge-src_nfe_xml")).toHaveTextContent("#1");

    const reloadedApi = new MockVerticeApiClient(0);
    const runsAfterSim = await reloadedApi.listRuns({ mode: "simulation" });
    expect(runsAfterSim.items.some((r) => r.workflow_id === "wf_auto_01")).toBe(true);

    // 3. Change stage via modal (shadow -> published)
    fireEvent.click(screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }));
    const modal = await screen.findByTestId("stage-transition-modal");
    expect(modal).toHaveTextContent(/Modo Protótipo \(Mocks Locais\)/i);

    fireEvent.click(within(modal).getByTestId("stage-option-published"));
    fireEvent.click(within(modal).getByTestId("confirm-stage-transition"));

    await waitFor(() => {
      expect(screen.queryByTestId("stage-transition-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r8/);
    });

    const persistedWf = await reloadedApi.getWorkflow("wf_auto_01");
    expect(persistedWf.status).toBe("published");
  }, 30_000);

  it("auto-loads initial briefing in Assistant for blank_assistant workflow and applies proposal to the canvas", async () => {
    const api = new MockVerticeApiClient(0);
    const created = await api.createWorkflow({
      origin: "blank_assistant",
      department: "financeiro_fiscal",
      assistant_prompt:
        "Cruzar boletos DDA com pedidos no ERP, isolar divergências em quarentena e aprovar acima de R$ 15.000,00.",
    });

    renderEditorRoute(created.id);

    const assistantPanel = await screen.findByTestId("assistant-panel");
    expect(assistantPanel).toHaveTextContent(
      /Simulação visual de interface · sem chamada a LLM externo/i,
    );
    expect(assistantPanel).toHaveTextContent(/Cruzar boletos DDA/i);

    // Apply initial proposal directly onto the blank canvas
    fireEvent.click(
      within(assistantPanel).getByRole("button", { name: /Aplicar sugestão no grafo/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("unsaved-changes-badge")).toBeInTheDocument();
      expect(
        within(screen.getByTestId("hybrid-graph-canvas")).getByText(
          /Captura de documentos \/ DDA/i,
        ),
      ).toBeInTheDocument();
    });

    // Save the generated draft and verify persistence
    fireEvent.click(screen.getByRole("button", { name: /Salvar rascunho/i }));
    await waitFor(() => {
      expect(screen.getByTestId("editor-revision-badge")).toHaveTextContent(/r2/);
    });

    const persisted = await new MockVerticeApiClient(0).getWorkflow(created.id);
    expect(persisted.graph.nodes.length).toBeGreaterThanOrEqual(5);
    expect(persisted.revision).toBe(2);
  });

  it("LV-58 — desabilita confirmar publicação sem workflows.publish e habilita com workflows.publish mesmo sem workflows.edit", async () => {
    const adminApi = new MockVerticeApiClient(0);
    const hints = await adminApi.getDemoAccessHints();
    await adminApi.switchDemoRole("org_admin");

    const editOnlyRole = await adminApi.upsertRole({
      name: "Somente Editor UI",
      base_role: "operator",
      permissions: ["workflows.view", "workflows.edit", "runs.view"],
      default_approval_ceiling_cents: 0,
    });
    const publishOnlyRole = await adminApi.upsertRole({
      name: "Somente Publicador UI",
      base_role: "operator",
      permissions: ["workflows.view", "workflows.publish", "runs.view"],
      default_approval_ceiling_cents: 0,
    });

    const editorMember = await adminApi.inviteMember({
      name: "Erick Editor UI",
      email: "erick.editor.ui@atlasvarejo.com.br",
      role_id: editOnlyRole.id,
      department_ids: ["dept_atlas_fin"],
      approval_ceiling_cents: 0,
    });
    const publisherMember = await adminApi.inviteMember({
      name: "Patricia Publicadora UI",
      email: "patricia.pub.ui@atlasvarejo.com.br",
      role_id: publishOnlyRole.id,
      department_ids: ["dept_atlas_fin"],
      approval_ceiling_cents: 0,
    });

    // 1. Sessão só com workflows.edit (sem workflows.publish)
    await adminApi.logout();
    const editorSession = await adminApi.acceptInvite(editorMember.invite_token!, {
      name: editorMember.name,
      email: editorMember.email,
      password: hints.demoUserPassword,
    });

    const editRender = renderEditorRoute("wf_auto_01", false, editorSession);
    await screen.findByTestId("graph-node-src_nfe_xml");

    // Simular continua habilitado com workflows.edit
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Simular execução/i })).not.toBeDisabled();
    });

    // Abrir modal -> destino padrão de shadow é published -> confirmar deve ficar desabilitado sem workflows.publish
    fireEvent.click(screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }));
    const editModal = await screen.findByTestId("stage-transition-modal");
    expect(await within(editModal).findByTestId("stage-publish-rbac-banner")).toHaveTextContent(
      /workflows\.publish/,
    );
    expect(within(editModal).getByTestId("confirm-stage-transition")).toBeDisabled();

    // Selecionar draft_only (requer workflows.edit) -> habilita confirmar
    fireEvent.click(within(editModal).getByTestId("stage-option-draft_only"));
    expect(within(editModal).getByTestId("confirm-stage-transition")).not.toBeDisabled();
    editRender.unmount();

    // 2. Sessão só com workflows.publish (sem workflows.edit)
    await adminApi.logout();
    const publisherSession = await adminApi.acceptInvite(publisherMember.invite_token!, {
      name: publisherMember.name,
      email: publisherMember.email,
      password: hints.demoUserPassword,
    });

    const pubRender = renderEditorRoute("wf_auto_01", false, publisherSession);
    await screen.findByTestId("graph-node-src_nfe_xml");

    await waitFor(() => {
      // Sem workflows.edit: simular e salvar rascunho desabilitados, mas Alterar estágio / Publicar habilitado
      expect(screen.getByRole("button", { name: /Simular execução/i })).toBeDisabled();
      expect(screen.getByRole("button", { name: /Salvar rascunho/i })).toBeDisabled();
      expect(
        screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }),
      ).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole("button", { name: /Alterar estágio \/ Publicar/i }));
    const pubModal = await screen.findByTestId("stage-transition-modal");

    // Destino published -> botão de confirmar habilitado mesmo sem workflows.edit
    await waitFor(() => {
      expect(within(pubModal).getByTestId("confirm-stage-transition")).not.toBeDisabled();
    });
    expect(within(pubModal).queryByTestId("stage-publish-rbac-banner")).not.toBeInTheDocument();

    // Destino draft_only -> desabilitado por falta de workflows.edit
    fireEvent.click(within(pubModal).getByTestId("stage-option-draft_only"));
    expect(within(pubModal).getByTestId("stage-publish-rbac-banner")).toHaveTextContent(
      /workflows\.edit/,
    );
    expect(within(pubModal).getByTestId("confirm-stage-transition")).toBeDisabled();

    // Volta para published e publica com sucesso
    fireEvent.click(within(pubModal).getByTestId("stage-option-published"));
    expect(within(pubModal).getByTestId("confirm-stage-transition")).not.toBeDisabled();
    fireEvent.click(within(pubModal).getByTestId("confirm-stage-transition"));

    await waitFor(() => {
      expect(screen.queryByTestId("stage-transition-modal")).not.toBeInTheDocument();
    });
    const afterPublish = await adminApi.getWorkflow("wf_auto_01");
    expect(afterPublish.status).toBe("published");
    pubRender.unmount();
  }, 30_000);
});
