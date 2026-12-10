import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import {
  FLOW_DEV_MODE_KEY,
  PreferencesProvider,
  SIDEBAR_COLLAPSED_KEY,
} from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { SegmentedControl } from "@/components/vt/surfaces";
import { NodeCatalogDrawer } from "@/components/vt/editor/NodeCatalogDrawer";
import { formatCatalogConnectionLabel } from "@/components/vt/editor/nodeCatalog";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { FlowEditorPage } from "@/routes/flows.$id";
import type { ConnectorConnection, ConnectorDefinition } from "@/types/verticeApi";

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

function renderShellWithEditor(initialPath = "/inbox") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => (
      <AppShell>
        <Outlet />
      </AppShell>
    ),
  });

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div data-testid="inbox-page-stub">Central de operações</div>,
  });

  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-page-stub">Automações</div>,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => {
      const { id } = flowDetailRoute.useParams();
      return <FlowEditorPage workflowId={id} />;
    },
  });

  const agentsDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents/$id",
    component: () => <div data-testid="agent-studio-stub">Estúdio do Agente</div>,
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div>Execuções</div>,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div>Detalhe Execução</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    agentsDetailRoute,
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
        <PreferencesProvider>
          <SessionProvider>
            <RouterProvider router={router} />
          </SessionProvider>
        </PreferencesProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("Etapa 17 (PROMPT-LV-17) — Shell Responsivo, Modo Desenvolvedor, Histórico Ctrl+Z/Ctrl+Y e Polimentos", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem(SIDEBAR_COLLAPSED_KEY);
    window.localStorage.removeItem(FLOW_DEV_MODE_KEY);
    mockViewportWidth(1536);
  });

  afterEach(() => {
    mockViewportWidth(1536);
  });

  it("toggles Flow Developer Mode via button and Shift+D, hides global shell, persists state and restores normal shell without losing edits", async () => {
    renderShellWithEditor("/flows/wf_auto_01");

    await screen.findByTestId("hybrid-graph-canvas", undefined, { timeout: 5000 });
    expect(screen.getByTestId("flow-editor-root")).toHaveAttribute("data-dev-mode", "false");
    expect(screen.getByTestId("app-sidebar")).toBeInTheDocument();

    // Edit workflow title before entering Developer Mode to confirm edits survive mode switch
    const titleField = screen.getByLabelText("Nome da automação");
    fireEvent.change(titleField, { target: { value: "Auditoria 3-Way Match — Dev Mode" } });
    expect(screen.getByTestId("unsaved-changes-badge")).toBeInTheDocument();

    // Activate Developer Mode via button
    fireEvent.click(screen.getByTestId("toggle-dev-mode-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("flow-editor-root")).toHaveAttribute("data-dev-mode", "true");
      expect(screen.getByTestId("app-shell-dev-mode")).toBeInTheDocument();
      expect(screen.queryByTestId("app-sidebar")).not.toBeInTheDocument();
      expect(screen.getByTestId("dev-mode-top-bar")).toBeInTheDocument();
      expect(screen.getByTestId("dev-mode-left-panel")).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(FLOW_DEV_MODE_KEY)).toBe("1");
    expect(screen.getByLabelText("Nome da automação")).toHaveValue(
      "Auditoria 3-Way Match — Dev Mode",
    );

    // Exit Developer Mode via keyboard shortcut Shift+D
    fireEvent.keyDown(window, { key: "D", shiftKey: true });

    await waitFor(() => {
      expect(screen.getByTestId("flow-editor-root")).toHaveAttribute("data-dev-mode", "false");
      expect(screen.getByTestId("app-sidebar")).toBeInTheDocument();
    });
    expect(window.localStorage.getItem(FLOW_DEV_MODE_KEY)).toBe("0");
    // Unsaved edit still intact
    expect(screen.getByLabelText("Nome da automação")).toHaveValue(
      "Auditoria 3-Way Match — Dev Mode",
    );
    expect(screen.getByTestId("unsaved-changes-badge")).toBeInTheDocument();
  });

  it("keeps sidebar collapsed (68px) and synchronized with content padding when exiting Developer Mode in /flows/wf_auto_01 (PROMPT-LV-19C)", async () => {
    mockViewportWidth(1536);
    const desktopView = renderShellWithEditor("/flows/wf_auto_01");

    await screen.findByTestId("hybrid-graph-canvas", undefined, { timeout: 5000 });

    // Initial state on desktop workspace route: sidebar collapsed (68px) and content offset synced
    const initialSidebar = screen.getByTestId("app-sidebar");
    const content = screen.getByTestId("app-shell-content");
    expect(initialSidebar).toHaveAttribute("data-sidebar-collapsed", "true");
    expect(initialSidebar).toHaveAttribute("data-sidebar-overlay", "false");
    expect(initialSidebar.className).toContain("w-[68px]");
    expect(content.className).toContain("pl-[calc(68px+26px)]");

    // Expanding sidebar via toggle button on desktop /flows/$id pushes content in sync (no overlap)
    fireEvent.click(screen.getByTestId("sidebar-collapse-toggle"));
    await waitFor(() => {
      const expandedSidebar = screen.getByTestId("app-sidebar");
      expect(expandedSidebar).toHaveAttribute("data-sidebar-collapsed", "false");
      expect(expandedSidebar).toHaveAttribute("data-sidebar-overlay", "false");
      expect(expandedSidebar.className).toContain("w-[256px]");
      expect(screen.getByTestId("app-shell-content").className).toContain("pl-[calc(256px+26px)]");
    });
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();

    // Enter Developer Mode while sidebar was expanded, then click "Sair do Modo Desenvolvedor"
    fireEvent.click(screen.getByTestId("toggle-dev-mode-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("app-shell-dev-mode")).toBeInTheDocument();
      expect(screen.queryByTestId("app-sidebar")).not.toBeInTheDocument();
      expect(screen.getByTestId("app-shell-content").className).toContain("pl-0");
    });

    fireEvent.click(screen.getByTestId("toggle-dev-mode-btn"));
    await waitFor(() => {
      const restoredSidebar = screen.getByTestId("app-sidebar");
      expect(screen.getByTestId("flow-editor-root")).toHaveAttribute("data-dev-mode", "false");
      expect(restoredSidebar).toHaveAttribute("data-sidebar-collapsed", "true");
      expect(restoredSidebar).toHaveAttribute("data-sidebar-overlay", "false");
      expect(restoredSidebar.className).toContain("w-[68px]");
      expect(restoredSidebar.className).not.toContain("w-[256px]");
      expect(screen.getByTestId("app-shell-content").className).toContain("pl-[calc(68px+26px)]");
    });

    desktopView.unmount();

    // Compact shell (1280px): temporary hover/overlay expansion must also reset on exiting Dev Mode
    mockViewportWidth(1280);
    window.localStorage.removeItem(FLOW_DEV_MODE_KEY);
    renderShellWithEditor("/flows/wf_auto_01");

    await screen.findByTestId("hybrid-graph-canvas", undefined, { timeout: 5000 });
    fireEvent.mouseEnter(screen.getByTestId("app-sidebar"));
    await waitFor(() => {
      expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-sidebar-overlay", "true");
      expect(screen.getByTestId("compact-sidebar-backdrop")).toBeInTheDocument();
    });

    // Enter Dev Mode via Shift+D while compact overlay is open (unmounts sidebar without mouseLeave)
    fireEvent.keyDown(window, { key: "D", shiftKey: true });
    await waitFor(() => {
      expect(screen.getByTestId("app-shell-dev-mode")).toBeInTheDocument();
      expect(screen.queryByTestId("compact-sidebar-backdrop")).not.toBeInTheDocument();
    });

    // Exit Dev Mode via button -> sidebar returns collapsed (68px), no stale overlay
    fireEvent.click(screen.getByTestId("toggle-dev-mode-btn"));
    await waitFor(() => {
      const restoredCompactSidebar = screen.getByTestId("app-sidebar");
      expect(restoredCompactSidebar).toHaveAttribute("data-sidebar-collapsed", "true");
      expect(restoredCompactSidebar).toHaveAttribute("data-sidebar-overlay", "false");
      expect(restoredCompactSidebar.className).toContain("w-[68px]");
      expect(screen.queryByTestId("compact-sidebar-backdrop")).not.toBeInTheDocument();
      expect(screen.getByTestId("app-shell-content").className).toContain("pl-[calc(68px+26px)]");
    });
  });

  it("supports local graph Undo/Redo via Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z and dock controls", async () => {
    renderShellWithEditor("/flows/wf_auto_01");

    const canvas = await screen.findByTestId("hybrid-graph-canvas");
    const undoBtn = within(canvas).getByTestId("dock-undo-btn");
    const redoBtn = within(canvas).getByTestId("dock-redo-btn");

    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    // Add a new deterministic node via dock quick button
    fireEvent.click(within(canvas).getByRole("button", { name: "Adicionar etapa determinística" }));

    await waitFor(() => {
      expect(screen.getByTestId("unsaved-changes-badge")).toBeInTheDocument();
      expect(within(canvas).getByText(/Nova etapa determinística/i)).toBeInTheDocument();
    });
    expect(undoBtn).not.toBeDisabled();

    // Ctrl+Z undoes node addition immediately
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => {
      expect(within(canvas).queryByText(/Nova etapa determinística/i)).not.toBeInTheDocument();
    });
    expect(redoBtn).not.toBeDisabled();

    // Ctrl+Y redoes node addition
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    await waitFor(() => {
      expect(within(canvas).getByText(/Nova etapa determinística/i)).toBeInTheDocument();
    });

    // Undo via dock button, then Redo via Ctrl+Shift+Z
    fireEvent.click(undoBtn);
    await waitFor(() => {
      expect(within(canvas).queryByText(/Nova etapa determinística/i)).not.toBeInTheDocument();
    });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    await waitFor(() => {
      expect(within(canvas).getByText(/Nova etapa determinística/i)).toBeInTheDocument();
    });

    // Collapsible dock toggles cleanly
    fireEvent.click(within(canvas).getByTestId("dock-collapse-toggle"));
    expect(within(canvas).getByTestId("canvas-floating-dock")).toHaveAttribute(
      "data-dock-collapsed",
      "true",
    );
    fireEvent.click(within(canvas).getByTestId("dock-collapse-toggle"));
    expect(within(canvas).getByTestId("canvas-floating-dock")).toHaveAttribute(
      "data-dock-collapsed",
      "false",
    );
  });

  it("auto-collapses sidebar in /flows/$id and /agents/$id without overwriting global sidebarCollapsed preference on return to /inbox", async () => {
    mockViewportWidth(1536);
    const { router } = renderShellWithEditor("/inbox");

    await screen.findByTestId("inbox-page-stub");
    // Wide desktop starts expanded
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-sidebar-collapsed", "false");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();

    // Enter /flows/wf_auto_01 -> contextually collapsed without changing localStorage preference
    await act(async () => {
      await router.navigate({ to: "/flows/$id", params: { id: "wf_auto_01" } });
    });
    await screen.findByTestId("hybrid-graph-canvas");
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-sidebar-collapsed", "true");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();

    // Return to /inbox -> restores original expanded state automatically
    await act(async () => {
      await router.navigate({ to: "/inbox" });
    });
    await screen.findByTestId("inbox-page-stub");
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-sidebar-collapsed", "false");

    // Enter /agents/agt_atlas_01 -> also auto-collapses without mutating global preference
    await act(async () => {
      await router.navigate({ to: "/agents/$id", params: { id: "agt_atlas_01" } });
    });
    await screen.findByTestId("agent-studio-stub");
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-sidebar-collapsed", "true");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBeNull();

    // Return to /inbox again -> expanded restored
    await act(async () => {
      await router.navigate({ to: "/inbox" });
    });
    await screen.findByTestId("inbox-page-stub");
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-sidebar-collapsed", "false");
  });

  it("handles compact laptop (1152px) inspector drawer with Esc close and mobile (<1024px) drawer + auto AccessibleFlowList", async () => {
    // 1. Compact laptop 1152px (1024-1279px): sidebar collapsed + inspector opens as overlay drawer
    mockViewportWidth(1152);
    const compactView = renderShellWithEditor("/flows/wf_auto_01");

    const canvas = await screen.findByTestId("hybrid-graph-canvas");
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-shell-breakpoint", "compact");
    expect(screen.getByTestId("app-sidebar")).toHaveAttribute("data-sidebar-collapsed", "true");
    expect(screen.queryByTestId("editor-inspector-drawer")).not.toBeInTheDocument();

    // Clicking a node opens the right inspector drawer
    fireEvent.click(within(canvas).getByTestId("graph-node-src_nfe_xml"));
    expect(await screen.findByTestId("editor-inspector-drawer")).toBeInTheDocument();

    // Esc closes the inspector drawer cleanly
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-inspector-drawer")).not.toBeInTheDocument();
    });
    compactView.unmount();

    // 2. Tablet / Mobile (< 1024px): zero left padding, menu button drawer, and auto AccessibleFlowList
    mockViewportWidth(768);
    renderShellWithEditor("/flows/wf_auto_01");

    expect(await screen.findByTestId("accessible-flow-list")).toBeInTheDocument();
    expect(screen.getByTestId("canvas-viewport-notice")).toHaveTextContent(/1024 px/i);
    expect(screen.getByTestId("app-shell-content").className).toContain("pl-0");
    expect(screen.queryByTestId("app-sidebar")).not.toBeInTheDocument();

    // Open mobile sidebar drawer via header menu button
    fireEvent.click(screen.getByTestId("mobile-sidebar-toggle"));
    expect(await screen.findByTestId("app-sidebar")).toHaveAttribute("data-sidebar-drawer", "true");

    // Close via close button
    fireEvent.click(screen.getByTestId("mobile-sidebar-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("app-sidebar")).not.toBeInTheDocument();
    });
  });

  it("eliminates duplicated connector prefix in NodeCatalogDrawer and avoids truncation in SegmentedControl", async () => {
    expect(formatCatalogConnectionLabel("Google Sheets", "Google Sheets · Compras")).toBe(
      "Google Sheets · Compras",
    );
    expect(formatCatalogConnectionLabel("Google Sheets", "google sheets - Financeiro")).toBe(
      "google sheets - Financeiro",
    );
    expect(formatCatalogConnectionLabel("SAP S/4HANA", "Produção Matriz")).toBe(
      "SAP S/4HANA · Produção Matriz",
    );

    const connectors: ConnectorDefinition[] = [
      {
        slug: "google-sheets",
        name: "Google Sheets",
        category: "google_workspace",
        availability: "available",
        icon_key: "google-sheets",
        short_description: "Planilhas colaborativas",
        auth_type: "oauth2",
        scopes: [],
        config_fields: [],
        docs_notes: "",
        capabilities: [
          {
            key: "sheets_append_row",
            label: "Inserir linha",
            kind: "action",
            description: "Adiciona linha na planilha",
            source: "catalog",
            input_schema: { type: "object", properties: {} },
            risk_profile: {
              reads_external: true,
              writes_external: true,
              destructive: false,
              idempotent: false,
              declared_by: "vertice",
            },
            schema_hash: "sch_test_01",
            sample_output_fields: [],
          },
        ],
      },
    ];
    const connections: ConnectorConnection[] = [
      {
        id: "conn_sheets_dup_test",
        organization_id: "org_atlas_varejo",
        connector_slug: "google-sheets",
        account_label: "Google Sheets · Compras",
        environment: "production",
        status: "active",
        auth_type: "oauth2",
        masked_credential_preview: "oauth_demo_•••42",
        scopes: [],
        config_summary: {},
        last_tested_at: null,
        last_test_note: null,
        created_at: "2026-01-01T00:00:00Z",
        usage_workflow_ids: [],
        usage_agent_ids: [],
      },
    ];

    const rootRoute = createRootRoute({
      component: () => (
        <NodeCatalogDrawer
          open={true}
          onOpenChange={() => {}}
          connections={connections}
          connectors={connectors}
          agents={[]}
          onSelectTemplate={vi.fn()}
        />
      ),
    });
    const integrationsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/integrations",
      component: () => <div />,
    });
    const agentsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/agents",
      component: () => <div />,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([integrationsRoute, agentsRoute]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });

    render(<RouterProvider router={router} />);

    const catalogItem = await screen.findByTestId(
      "catalog-item-action_connector-conn_sheets_dup_test",
    );
    expect(catalogItem).toHaveTextContent("Google Sheets · Compras");
    expect(catalogItem).not.toHaveTextContent("Google Sheets · Google Sheets");

    // Verify SegmentedControl renders "Modo sombra" without truncation classes
    render(
      <SegmentedControl
        ariaLabel="Ambiente da conexão"
        value="shadow"
        onChange={() => {}}
        options={[
          { value: "production", label: "Produção" },
          { value: "shadow", label: "Modo sombra" },
          { value: "draft", label: "Rascunho" },
        ]}
      />,
    );
    const shadowLabel = screen.getByText("Modo sombra");
    expect(shadowLabel.className).not.toContain("truncate");
    expect(shadowLabel.className).not.toContain("whitespace-nowrap");
  });
});
