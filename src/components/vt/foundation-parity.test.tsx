import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { renderErrorPage } from "@/lib/error-page";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { DEFAULT_RBAC_CEILING_CENTS } from "@/lib/team";
import { ROLE_DEMO_META } from "@/lib/tenant";
import { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID } from "@/services/mock/tenants";
import { NotFoundComponent } from "@/routes/__root";
import { AiProvidersPage } from "@/routes/ai-providers";
import { BillingPage } from "@/routes/billing";
import { RunsPage } from "@/routes/runs.index";
import { getApiClient } from "@/services/apiClient";

function renderFoundationApp(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => (
      <AppShell>
        <Outlet />
      </AppShell>
    ),
    notFoundComponent: NotFoundComponent,
  });

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div data-testid="inbox-stub">Central</div>,
  });

  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: RunsPage,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Execução</div>,
  });

  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: AiProvidersPage,
  });

  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: BillingPage,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    runsRoute,
    runDetailRoute,
    aiProvidersRoute,
    billingRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    defaultNotFoundComponent: NotFoundComponent,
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

describe("Paridade Cross-Domínio — Alçadas, Orçamento de IA, Badges e Páginas de Erro", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
  });

  it("unifies Operator approval ceiling (R$ 10.000,00), AI budget between /ai-providers and /billing, and pending runs between Sidebar and /runs", async () => {
    // 1. Operator approval ceiling single source of truth
    expect(ROLE_DEMO_META.operator.approvalCeilingCents).toBe(1_000_000);
    expect(DEFAULT_RBAC_CEILING_CENTS.operator).toBe(1_000_000);

    // 2. Service-level parity across all 3 seeded organizations
    const client = getApiClient();
    for (const orgId of [DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID]) {
      await client.switchOrganization(orgId);
      const [providers, usage] = await Promise.all([
        client.listAiProviders(),
        client.getOrganizationUsage(),
      ]);
      const activeBudgetSum = providers
        .filter((p) => p.status === "active" || p.status === "degraded")
        .reduce((acc, p) => acc + p.monthly_budget_cents, 0);
      const totalSpendSum = providers.reduce((acc, p) => acc + p.estimated_spend_cents, 0);

      expect(activeBudgetSum).toBe(usage.ai_budget_cents);
      expect(totalSpendSum).toBe(usage.ai_cost_cents_month);
    }

    // Reset back to default Atlas org
    await client.switchOrganization(DEFAULT_ORG_ID);

    // 3. UI parity: /ai-providers vs /billing and Sidebar /runs badge vs /runs KPI
    const { router } = renderFoundationApp("/ai-providers");

    await waitFor(
      () => {
        expect(screen.getByTestId("kpi-estimated-spend-30d")).toHaveTextContent("9.885,00");
        expect(screen.getByTestId("kpi-remaining-budget")).toHaveTextContent("15.000,00");
      },
      { timeout: 5000 },
    );

    // Navigate to /billing and confirm identical spend & budget
    await act(async () => {
      await router.navigate({ to: "/billing" });
    });
    const billingAiCard = await screen.findByTestId("billing-card-ai-budget", undefined, {
      timeout: 5000,
    });
    expect(billingAiCard).toHaveTextContent("9.885,00");
    expect(billingAiCard).toHaveTextContent("15.000,00");

    // Navigate to /runs and verify Sidebar badge matches KPI card ("3")
    await act(async () => {
      await router.navigate({ to: "/runs" });
    });
    const runsKpi = await screen.findByTestId("runs-kpi-active", undefined, { timeout: 5000 });
    const sidebarRunsBadge = await screen.findByTestId("sidebar-badge-runs");
    expect(runsKpi).toHaveTextContent("Execuções pendentes");
    expect(runsKpi).toHaveTextContent("3");
    expect(sidebarRunsBadge).toHaveTextContent("3");
  }, 15_000);

  it("renders PT-BR 404 NotFoundComponent and PT-BR renderErrorPage with Vértice identity", async () => {
    renderFoundationApp("/rota-inexistente-lv16");

    const notFound = await screen.findByTestId("not-found-page", undefined, { timeout: 5000 });
    expect(notFound).toHaveTextContent("Página não encontrada");
    expect(notFound).toHaveTextContent("Voltar para a Central de operações");
    expect(within(notFound).getByAltText("Vértice")).toHaveAttribute(
      "src",
      "/brand/vertice-horizontal-fundo-claro.svg",
    );

    const html = renderErrorPage();
    expect(html).toContain('lang="pt-BR"');
    expect(html).toContain("Não foi possível carregar esta página");
    expect(html).toContain("Tentar novamente");
    expect(html).toContain("/inbox");
  });
});
