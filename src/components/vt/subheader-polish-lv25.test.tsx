import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { PageHeader } from "@/components/vt/PageHeader";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { AiProvidersPage } from "@/routes/ai-providers";
import { OperationsPage } from "@/routes/inbox";
import { RunsPage } from "@/routes/runs.index";

function renderApp(initialPath: "/inbox" | "/runs" | "/ai-providers") {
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
    component: OperationsPage,
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: RunsPage,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div>Detalhe execução</div>,
  });

  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: AiProvidersPage,
  });

  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div>Automações</div>,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div>Editor</div>,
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
    aiProvidersRoute,
    flowsRoute,
    flowDetailRoute,
    billingRoute,
    loginRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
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

describe("PROMPT-LV-25 — Micro-polimento Global da Faixa de Sub-header (PageHeader + AppShell)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("renders leading Info icon (aria-hidden), centered vertical alignment (sm:items-center), standardized left inset and symmetric pt-4/mb-4 spacing in compact PageHeader", async () => {
    renderApp("/runs");

    const compactHeader = await screen.findByTestId("page-header-compact", {}, { timeout: 4000 });
    expect(compactHeader.className).toContain("sm:items-center");
    expect(compactHeader.className).toContain("sm:min-h-10");
    expect(compactHeader.className).toContain("mb-4");
    expect(compactHeader.className).not.toContain("mb-0");

    const subtitleBlock = within(compactHeader).getByTestId("page-header-subtitle-block");
    expect(subtitleBlock.className).toContain("pl-3.5");
    expect(subtitleBlock.className).toContain("sm:pl-4");

    const leadingIcon = within(compactHeader).getByTestId("page-header-subtitle-icon");
    expect(leadingIcon).toHaveAttribute("aria-hidden", "true");

    // AppShell <main> uses symmetric pt-4 (16px) matching PageHeader mb-4 (16px)
    const main = document.querySelector("main");
    expect(main?.className).toContain("pt-4");
    expect(main?.className).not.toContain("sm:pt-5");
  });

  it("supports hideSubtitleIcon prop on compact PageHeader when opted out", () => {
    render(
      <PageHeader
        title="Execuções"
        description="Resumo compacto sem ícone."
        hideSubtitleIcon
      />,
    );

    const compactHeader = screen.getByTestId("page-header-compact");
    expect(within(compactHeader).queryByTestId("page-header-subtitle-icon")).not.toBeInTheDocument();
    expect(compactHeader).toHaveTextContent("Resumo compacto sem ícone.");
  });

  it("removes residual (demo) suffix from 'Provedores ativos' KPI and preserves symmetric sub-header spacing in /ai-providers", async () => {
    renderApp("/ai-providers");

    const activeProvidersKpi = await screen.findByTestId(
      "kpi-active-ai-providers",
      {},
      { timeout: 4000 },
    );
    expect(activeProvidersKpi).toHaveTextContent("Provedores ativos");
    expect(activeProvidersKpi).not.toHaveTextContent("(demo)");

    const compactHeader = screen.getByTestId("page-header-compact");
    expect(compactHeader.className).toContain("mb-4");
    expect(compactHeader.className).not.toContain("mb-0");
    expect(compactHeader.className).toContain("sm:items-center");
    expect(within(compactHeader).getByTestId("page-header-subtitle-icon")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("matches sticky Ação header/cell opaque backgrounds and hover states with thead/tr in /inbox and /runs without desktop shadow (PROMPT-LV-25B)", async () => {
    const inboxView = renderApp("/inbox");
    const inboxTable = await screen.findByTestId("inbox-queue-table", {}, { timeout: 4000 });
    const inboxThead = inboxTable.querySelector("thead");
    const inboxActionTh = within(inboxTable).getByRole("columnheader", { name: "Ação" });
    expect(inboxThead?.className).toContain("bg-vt-surface");
    expect(inboxThead?.className).not.toContain("bg-vt-surface-subtle");
    expect(inboxActionTh.className).toContain("bg-vt-surface");
    expect(inboxActionTh.className).not.toContain("bg-vt-surface-subtle");
    expect(inboxActionTh.className).toContain("lg:static");
    expect(inboxActionTh.className).toContain("lg:shadow-none");

    const inboxRow = inboxTable.querySelector("tbody tr");
    const inboxActionTd = inboxRow?.querySelector("td:last-child");
    expect(inboxRow?.className).toContain("group");
    expect(inboxRow?.className).toContain("hover:bg-vt-surface-subtle");
    expect(inboxActionTd?.className).toContain("bg-vt-surface");
    expect(inboxActionTd?.className).toContain("group-hover:bg-vt-surface-subtle");
    expect(inboxActionTd?.className).toContain("lg:static");
    expect(inboxActionTd?.className).toContain("lg:shadow-none");

    inboxView.unmount();

    renderApp("/runs");
    const runsTable = await screen.findByTestId("runs-list-table", {}, { timeout: 4000 });
    const runsThead = runsTable.querySelector("thead");
    const runsActionTh = within(runsTable).getByRole("columnheader", { name: "Ação" });
    expect(runsThead?.className).toContain("bg-vt-surface-subtle");
    expect(runsActionTh.className).toContain("bg-vt-surface-subtle");
    expect(runsActionTh.className).toContain("lg:static");
    expect(runsActionTh.className).toContain("lg:shadow-none");
  });
});
