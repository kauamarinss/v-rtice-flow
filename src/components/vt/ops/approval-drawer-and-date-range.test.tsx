import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { OperationsPage } from "@/routes/inbox";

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

function renderInboxShell() {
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
    component: () => <div>Execuções</div>,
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
    loginRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/inbox"] }),
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <SessionProvider>
          <RouterProvider router={router} />
        </SessionProvider>
      </PreferencesProvider>
    </QueryClientProvider>,
  );
}

describe("Operações — Drawer Redimensionável e Seletor de Período em /inbox", () => {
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
    renderInboxShell();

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
});
