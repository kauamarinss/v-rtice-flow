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
import { AgentsPage } from "@/routes/agents.index";
import { AgentStudioPage } from "@/routes/agents.$id";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function renderAgentsApp(initialPath = "/agents") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const agentsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: AgentsPage,
  });

  const agentStudioRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents/$id",
    component: function AgentStudioWrapper() {
      const { id } = agentStudioRoute.useParams();
      return <AgentStudioPage agentId={id} />;
    },
  });

  const integrationsStubRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div>Integrações Stub</div>,
  });

  const aiProvidersStubRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: () => <div>Provedores Stub</div>,
  });

  const flowsStubRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div>Fluxo Stub</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      agentsIndexRoute,
      agentStudioRoute,
      integrationsStubRoute,
      aiProvidersStubRoute,
      flowsStubRoute,
    ]),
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

describe("Estúdio de Agentes de IA (/agents e /agents/$id) — PROMPT-LV-11", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("creates a coordinator agent via natural language, binds a tool and sub-agent, runs Playground with UI-HONESTY-01, and persists across reload", async () => {
    const first = renderAgentsApp("/agents");

    // 1. Directory loads seeded Atlas agents on opaque cards + prototype badge
    expect(await screen.findByTestId("agent-card-agt_atlas_01")).toBeInTheDocument();
    expect(screen.getByTestId("agent-card-agt_atlas_02")).toBeInTheDocument();
    expect(screen.getByTestId("agent-card-agt_atlas_03")).toBeInTheDocument();
    expect(screen.getByTestId("agents-prototype-badge")).toHaveTextContent(
      "Modo Protótipo (Mocks Locais)",
    );

    // 2. Open CreateAgentModal and create via natural language
    fireEvent.click(screen.getByTestId("new-agent-btn"));
    const modal = await screen.findByTestId("create-agent-modal");
    expect(within(modal).getByTestId("create-agent-nl-honesty")).toHaveTextContent(
      /Simulação visual de interface/i,
    );

    fireEvent.change(within(modal).getByTestId("agent-nl-prompt-input"), {
      target: {
        value:
          "Criar coordenador multi-agente para orquestrar divergências fiscais de NFe e alertas de suprimentos no Slack.",
      },
    });
    fireEvent.click(within(modal).getByTestId("submit-create-agent-btn"));

    // 3. Navigates to /agents/$id pre-filled with generated instructions and revision r1
    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r1");
    expect(
      (screen.getByTestId("agent-instructions-textarea") as HTMLTextAreaElement).value,
    ).toContain("Criar coordenador multi-agente");

    const createdPath = first.router.state.location.pathname;
    expect(createdPath).toMatch(/^\/agents\/agt_/);

    // 4. Switch to "Ferramentas & Integrações" tab -> bind an additional tool and toggle a sub-agent
    fireEvent.click(screen.getByTestId("studio-tab-tools"));
    expect(await screen.findByTestId("coordinator-subagents-section")).toBeInTheDocument();

    // Select Google Sheets connection & sheets_append_row capability, then bind it
    const connSelect = screen.getByTestId("tool-binding-connection-select");
    fireEvent.change(connSelect, { target: { value: "conn_atlas_sheets_01" } });

    await waitFor(() => {
      const capSelect = screen.getByTestId("tool-binding-capability-select") as HTMLSelectElement;
      expect(Array.from(capSelect.options).some((o) => o.value === "sheets_append_row")).toBe(true);
    });
    fireEvent.change(screen.getByTestId("tool-binding-capability-select"), {
      target: { value: "sheets_append_row" },
    });
    fireEvent.change(screen.getByTestId("tool-binding-permission-select"), {
      target: { value: "propose_with_approval" },
    });
    fireEvent.click(screen.getByTestId("add-tool-binding-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("bound-tool-sheets_append_row")).toBeInTheDocument();
    });

    // Ensure sub-agent agt_atlas_01 is linked (toggle if unchecked, or verify checked)
    const subBtn = screen.getByTestId("toggle-subagent-agt_atlas_01");
    if (subBtn.getAttribute("aria-checked") !== "true") {
      fireEvent.click(subBtn);
    }
    expect(subBtn).toHaveAttribute("aria-checked", "true");

    // 5. Save version -> increments r1 -> r2
    expect(screen.getByTestId("agent-unsaved-badge")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("studio-save-agent-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("agent-studio-revision")).toHaveTextContent("r2");
    });

    // 6. Execute Playground prompt -> verifies permanent UI-HONESTY-01 banner, delegation & tool trace
    const playground = screen.getByTestId("agent-playground-panel");
    expect(playground.className).toContain("vt-surface-opaque");
    expect(within(playground).getByTestId("playground-honesty-badge")).toHaveTextContent(
      /Simulação visual de interface · sem chamada a LLM externo/i,
    );

    fireEvent.change(within(playground).getByTestId("playground-prompt-input"), {
      target: {
        value: "Simule a coordenação de uma NFe divergente com registro na planilha de auditoria.",
      },
    });
    fireEvent.click(within(playground).getByTestId("playground-submit-btn"));

    await waitFor(() => {
      expect(within(playground).getByTestId("playground-message-assistant")).toBeInTheDocument();
    });
    expect(within(playground).getByTestId("playground-trace-delegation")).toHaveTextContent(
      /AGT-01/,
    );
    expect(within(playground).getByTestId("playground-trace-tools")).toHaveTextContent(
      /Google Sheets/i,
    );
    expect(within(playground).getByTestId("playground-trace-approval-pause")).toBeInTheDocument();
    expect(within(playground).getByTestId("playground-trace-metrics")).toHaveTextContent(
      /Tokens estimados/i,
    );

    // 7. Unmount and remount fresh app instance (simulates browser F5 reload) -> confirms persistence
    first.unmount();

    const reloaded = renderAgentsApp(createdPath);
    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r2");
    fireEvent.click(screen.getByTestId("studio-tab-tools"));
    expect(await screen.findByTestId("bound-tool-sheets_append_row")).toBeInTheDocument();
    expect(screen.getByTestId("toggle-subagent-agt_atlas_01")).toHaveAttribute(
      "aria-checked",
      "true",
    );

    reloaded.unmount();
  });

  it("filters directory by role/view mode and restores an earlier version from Histórico & Versões", async () => {
    const app = renderAgentsApp("/agents");

    expect(await screen.findByTestId("agent-card-agt_atlas_01")).toBeInTheDocument();

    // Filter to Coordenadores -> only AGT-03 remains visible
    fireEvent.click(screen.getByRole("tab", { name: /Coordenadores/i }));
    await waitFor(() => {
      expect(screen.queryByTestId("agent-card-agt_atlas_01")).not.toBeInTheDocument();
      expect(screen.getByTestId("agent-card-agt_atlas_03")).toBeInTheDocument();
    });

    // Switch to List view
    fireEvent.click(screen.getByRole("tab", { name: /^Lista$/i }));
    expect(await screen.findByTestId("agents-list-view")).toBeInTheDocument();

    app.unmount();

    // Open AGT-01 studio (has v1 and v2 seeded) and restore v1 -> creates r3
    const studio = renderAgentsApp("/agents/agt_atlas_01");
    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r2");

    fireEvent.click(screen.getByTestId("studio-tab-versions"));
    expect(await screen.findByTestId("agent-version-v1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("restore-version-btn-1"));

    await waitFor(() => {
      expect(screen.getByTestId("agent-studio-revision")).toHaveTextContent("r3");
    });

    studio.unmount();
  });

  it("disables 'Salvar versão' until an edit is made and blocks navigation with unsaved changes dialog", async () => {
    const { router, unmount } = renderAgentsApp("/agents/agt_atlas_01");

    expect(await screen.findByTestId("agent-studio-revision")).toHaveTextContent("r2");

    // Save button MUST start disabled when there are no edits (prevents empty r2 -> r3 revisions)
    const saveBtn = screen.getByTestId("studio-save-agent-btn");
    expect(saveBtn).toBeDisabled();

    // Edit agent name -> save button becomes enabled
    fireEvent.change(screen.getByTestId("agent-studio-name-input"), {
      target: { value: "Analista de Divergências Fiscais (Editado)" },
    });
    expect(saveBtn).not.toBeDisabled();

    // Attempting to navigate back to /agents triggers the opaque unsaved changes dialog
    fireEvent.click(screen.getByLabelText("Voltar para biblioteca de Agentes de IA"));
    const dialog = await screen.findByTestId("unsaved-changes-dialog");
    expect(dialog).toHaveTextContent("Descartar alterações não salvas?");

    // Stay editing keeps us on /agents/agt_atlas_01
    fireEvent.click(within(dialog).getByTestId("unsaved-stay-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("unsaved-changes-dialog")).not.toBeInTheDocument();
    });
    expect(router.state.location.pathname).toBe("/agents/agt_atlas_01");

    // Discard and leave navigates cleanly to /agents
    fireEvent.click(screen.getByLabelText("Voltar para biblioteca de Agentes de IA"));
    const dialog2 = await screen.findByTestId("unsaved-changes-dialog");
    fireEvent.click(within(dialog2).getByTestId("unsaved-discard-btn"));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/agents");
    });

    unmount();
  });
});
