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
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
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

describe("Shell Layout — Top Bar, Perfil, Breadcrumb e Largura Principal", () => {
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
});
