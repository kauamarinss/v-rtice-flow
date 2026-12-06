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
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { AI_BILLING_MODE_LABELS } from "@/lib/tenant";
import { OperationsPage } from "@/routes/inbox";
import { RunsPage } from "@/routes/runs.index";
import { getApiClient } from "@/services/apiClient";

const ORIGINAL_INNER_WIDTH = window.innerWidth;
const ORIGINAL_MATCH_MEDIA = window.matchMedia;

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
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
  window.dispatchEvent(new Event("resize"));
}

function renderFullShell(initialPath = "/inbox") {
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
    component: () => <OperationsPage />,
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <RunsPage />,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Detalhe Execução</div>,
  });

  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-stub">Automações</div>,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div data-testid="flow-detail-stub">Editor</div>,
  });

  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <div>Uso e cotas</div>,
  });

  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: () => <div>Painel Executivo</div>,
  });

  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: () => <div>Entrar</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    runsRoute,
    runDetailRoute,
    flowsRoute,
    flowDetailRoute,
    billingRoute,
    adminRoute,
    loginRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </PreferencesProvider>
    </QueryClientProvider>,
  );

  return { ...rendered, router };
}

describe("PROMPT-LV-23 — Polimento Final de UI/UX", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    setViewportWidth(1440);
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: ORIGINAL_INNER_WIDTH,
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: ORIGINAL_MATCH_MEDIA,
    });
  });

  it("places user profile dropdown in top bar (absent from sidebar footer), centers sidebar logo, uses single H1 and widens main to max-w-[1600px]", async () => {
    const { router } = renderFullShell("/inbox");

    const header = await screen.findByTestId("app-header", {}, { timeout: 4000 });
    const sidebar = await screen.findByTestId("app-sidebar", {}, { timeout: 4000 });

    // 1. User profile trigger is in the top bar and NOT in the sidebar
    const profileTrigger = within(header).getByTestId("user-session-trigger");
    expect(profileTrigger).toBeInTheDocument();
    expect(within(sidebar).queryByTestId("user-session-trigger")).not.toBeInTheDocument();

    // Opens opaque dropdown popover aligned downward
    fireEvent.click(profileTrigger);
    const popover = await screen.findByTestId("user-session-popover");
    expect(popover).toBeInTheDocument();
    expect(within(popover).getByTestId("user-session-logout-btn")).toBeInTheDocument();

    // 2. Sidebar logo wrapper is horizontally centered
    const logoLink = within(sidebar).getByRole("link", { name: "Vértice — início" });
    expect(logoLink.parentElement?.className).toContain("justify-center");

    // 3. Single accessible H1 anchored in top bar breadcrumb (no duplicated giant PageHeader H1)
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Central de operações");
    expect(within(header).getByTestId("header-page-title")).toHaveTextContent(
      "Central de operações",
    );
    expect(await screen.findByTestId("page-header-compact")).toBeInTheDocument();

    // 4. Main container uses max-w-[1600px] on standard pages and max-w-none on /flows/$id
    const main = document.querySelector("main");
    expect(main?.className).toContain("max-w-[1600px]");

    // Navigate to /flows/wf_auto_01 -> friendly code AUTO-01 in breadcrumb & max-w-none
    await router.navigate({ to: "/flows/$id", params: { id: "wf_auto_01" } });
    await waitFor(() => {
      expect(screen.getByTestId("header-breadcrumb")).toHaveTextContent("AUTO-01");
    });
    expect(screen.getByTestId("header-breadcrumb")).not.toHaveTextContent("wf_auto_01");
    expect(document.querySelector("main")?.className).toContain("max-w-none");
  });

  it("resizes right-side drawer via role=separator within min/max bounds, resets on double-click, and disables on mobile", async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <PreferencesProvider>
          <SessionProvider>
            <BatchApprovalDrawer approvalId="apr_501" open={true} onOpenChange={() => {}} />
          </SessionProvider>
        </PreferencesProvider>
      </QueryClientProvider>,
    );

    const drawer = await screen.findByTestId("batch-approval-drawer");
    const separator = await screen.findByRole("separator");
    expect(separator).toHaveAttribute("aria-orientation", "vertical");
    expect(drawer).toHaveStyle({ width: "960px" });

    const firePointer = (
      target: Window | Document | Node | Element,
      type: string,
      clientX: number,
    ) => {
      fireEvent(
        target,
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX,
        }),
      );
    };

    // Drag right by +700px (tries to shrink to 260px -> clamped to minWidth 480px)
    firePointer(separator, "pointerdown", 480);
    firePointer(window, "pointermove", 1180);
    firePointer(window, "pointerup", 1180);
    expect(drawer).toHaveStyle({ width: "480px" });
    expect(separator).toHaveAttribute("aria-valuenow", "480");

    // Drag left by -1000px (tries to grow to 1480px -> clamped to maxWidth 1280px on 1440px viewport)
    firePointer(separator, "pointerdown", 960);
    firePointer(window, "pointermove", -40);
    firePointer(window, "pointerup", -40);
    expect(drawer).toHaveStyle({ width: "1280px" });
    expect(separator).toHaveAttribute("aria-valuenow", "1280");

    // Double-click restores default width (960px)
    fireEvent.doubleClick(separator);
    expect(drawer).toHaveStyle({ width: "960px" });
    expect(separator).toHaveAttribute("aria-valuenow", "960");

    // On mobile (< 768px), resize handle is disabled automatically
    setViewportWidth(375);
    rerender(
      <QueryClientProvider client={qc}>
        <PreferencesProvider>
          <SessionProvider>
            <BatchApprovalDrawer approvalId="apr_501" open={true} onOpenChange={() => {}} />
          </SessionProvider>
        </PreferencesProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    });
  });

  it("supports VtDateRangePicker quick presets and validated custom date ranges in /inbox", async () => {
    renderFullShell("/inbox");

    const trigger = await screen.findByTestId("date-range-picker-trigger", {}, { timeout: 4000 });
    expect(trigger).toHaveTextContent(/Últimos 7 dias/i);
    expect(screen.getByText(/Comparado aos 7 dias anteriores/i)).toBeInTheDocument();

    // 1. Switch quick preset to "Hoje"
    fireEvent.click(trigger);
    const presetToday = await screen.findByTestId("date-preset-today");
    fireEvent.click(presetToday);

    await waitFor(() => {
      expect(screen.getByTestId("date-range-picker-trigger")).toHaveTextContent(/Hoje/i);
      expect(screen.getByText(/Comparado às 24 horas anteriores/i)).toBeInTheDocument();
    });

    // 2. Open popover and try invalid custom range (start > end)
    fireEvent.click(screen.getByTestId("date-range-picker-trigger"));
    const startInput = await screen.findByTestId("date-range-start-input");
    const endInput = screen.getByTestId("date-range-end-input");
    fireEvent.change(startInput, { target: { value: "2026-11-20" } });
    fireEvent.change(endInput, { target: { value: "2026-11-10" } });
    fireEvent.click(screen.getByTestId("date-range-apply-btn"));

    expect(await screen.findByTestId("date-range-error")).toHaveTextContent(
      /anterior ou igual à data final/i,
    );

    // 3. Apply valid custom range (01/11/2026 – 15/11/2026)
    fireEvent.change(startInput, { target: { value: "2026-11-01" } });
    fireEvent.change(endInput, { target: { value: "2026-11-15" } });
    fireEvent.click(screen.getByTestId("date-range-apply-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("date-range-picker-trigger")).toHaveTextContent(
        "01/11/2026 – 15/11/2026",
      );
      expect(
        screen.getByText(/Período personalizado \(01\/11\/2026 – 15\/11\/2026 · 15 dias\)/i),
      ).toBeInTheDocument();
    });
  });

  it("truncates AUTOMAÇÃO & VERSÃO column with full title hover tooltip in /runs and cleans residual internal codes", async () => {
    renderFullShell("/runs");

    const runsTable = await screen.findByTestId("runs-list-table", {}, { timeout: 4000 });
    const workflowNameCellText = within(runsTable).getAllByTestId(/^run-workflow-name-/)[0];
    expect(workflowNameCellText).toBeDefined();
    expect(workflowNameCellText!.className).toContain("truncate");
    expect(workflowNameCellText!.className).toContain("overflow-hidden");
    expect(workflowNameCellText!.className).toContain("text-ellipsis");
    expect(workflowNameCellText!.className).toContain("whitespace-nowrap");
    expect(workflowNameCellText).toHaveAttribute("title");
    expect(workflowNameCellText!.getAttribute("title")!.length).toBeGreaterThan(5);

    const td = workflowNameCellText!.closest("td");
    expect(td?.className).toContain("max-w-[220px]");

    // Surgical polish checks: concise AI billing mode labels & no visible UI-HONESTY-01 code
    expect(AI_BILLING_MODE_LABELS.byok).toBe("BYOK (Chave própria)");
    expect(AI_BILLING_MODE_LABELS.managed_quota).toBe("Cota gerenciada");

    const mcpConnector = await getApiClient().getConnector("mcp-server");
    expect(mcpConnector.docs_notes).not.toContain("UI-HONESTY-01");

    const discovery = await getApiClient().discoverMcpServer({
      endpoint_url: "https://mcp.erp-fiscal.atlasvarejo.interno/v1/mcp",
      transport: "streamable_http",
      auth_method: "oauth_2_1",
      allows_fiscal_pii: false,
    });
    expect(discovery.notice).not.toContain("UI-HONESTY-01");
  });
});
