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
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import {
  FLOW_DEV_MODE_KEY,
  PreferencesProvider,
  SIDEBAR_COLLAPSED_KEY,
} from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { FlowEditorPage } from "@/routes/flows.$id";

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

describe("Shell Responsivo — Sidebar, Breakpoints e Sincronização com Editor", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem(SIDEBAR_COLLAPSED_KEY);
    window.localStorage.removeItem(FLOW_DEV_MODE_KEY);
    mockViewportWidth(1536);
  });

  afterEach(() => {
    mockViewportWidth(1536);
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
});
