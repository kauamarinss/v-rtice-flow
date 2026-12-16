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
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { SuperAdminPage } from "@/routes/admin";
import { AgentsPage } from "@/routes/agents.index";
import { AiProvidersPage } from "@/routes/ai-providers";
import { BillingPage } from "@/routes/billing";
import { FlowEditorPage } from "@/routes/flows.$id";
import { FlowsPage } from "@/routes/flows.index";
import { OperationsPage } from "@/routes/inbox";
import { IntegrationsPage } from "@/routes/integrations.index";
import { RunsPage } from "@/routes/runs.index";
import { SettingsPage } from "@/routes/settings";
import { TeamPage } from "@/routes/team";
import { TemplatesPage } from "@/routes/templates";
import { VariablesPage } from "@/routes/variables";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient, getPrototypeTools } from "@/services/apiClient";

function renderRbacApp(initialPath = "/inbox") {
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
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: FlowsPage,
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
    component: RunsPage,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => {
      const { id } = runDetailRoute.useParams();
      return <div data-testid="run-detail-stub">Execução {id}</div>;
    },
  });
  const agentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: AgentsPage,
  });
  const templatesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/templates",
    component: TemplatesPage,
  });
  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: IntegrationsPage,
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
  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: BillingPage,
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: SettingsPage,
  });
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: SuperAdminPage,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    agentsRoute,
    templatesRoute,
    integrationsRoute,
    aiProvidersRoute,
    variablesRoute,
    teamRoute,
    billingRoute,
    settingsRoute,
    adminRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe("RBAC e Aprovações — Permissões, Supervisão sem Personificação, Alçadas e Modo Suporte CEO", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("hides administrative sidebar entries and blocks /billing, /team, /ai-providers, /variables, /settings for operator, while keeping /flows read-only", async () => {
    // Log in directly as Operator (Lucas Ferreira)
    const hints = await getPrototypeTools().getDemoAccessHints();
    await getApiClient().login("lucas.ferreira@atlasvarejo.com.br", hints.demoUserPassword);

    const { router } = renderRbacApp("/inbox");
    expect(
      await screen.findByTestId("inbox-operational-queue", undefined, { timeout: 5000 }),
    ).toBeInTheDocument();

    // Sidebar for Operator must show ONLY Operation group items
    const sidebar = screen.getByTestId("app-sidebar");
    expect(within(sidebar).getByTestId("sidebar-nav-inbox")).toBeInTheDocument();
    expect(within(sidebar).getByTestId("sidebar-nav-flows")).toBeInTheDocument();
    expect(within(sidebar).getByTestId("sidebar-nav-runs")).toBeInTheDocument();

    expect(within(sidebar).queryByTestId("sidebar-nav-agents")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-templates")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-integrations")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-ai-providers")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-variables")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-team")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-billing")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-settings")).not.toBeInTheDocument();
    expect(within(sidebar).queryByTestId("sidebar-nav-admin")).not.toBeInTheDocument();

    // Direct URL access to restricted areas must show clean AccessDeniedView
    for (const restrictedPath of ["/billing", "/team", "/ai-providers", "/variables"] as const) {
      await act(async () => {
        await router.navigate({ to: restrictedPath });
      });
      const denied = await screen.findByTestId("access-denied-view");
      expect(denied).toHaveTextContent("Permissão insuficiente para esta área");
    }

    // /settings allows personal sections (Meu Perfil / Preferências) for operator,
    // while restricting organization security and freeze windows to settings.manage
    await act(async () => {
      await router.navigate({ to: "/settings" });
    });
    expect(await screen.findByTestId("settings-section-profile")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("settings-nav-security"));
    expect(await screen.findByTestId("access-denied-view")).toHaveTextContent(
      "Permissão insuficiente para esta área",
    );
    fireEvent.click(screen.getByTestId("settings-nav-freeze"));
    expect(await screen.findByTestId("access-denied-view")).toHaveTextContent(
      "Permissão insuficiente para esta área",
    );

    // /flows is accessible in read-only mode (workflows.view without workflows.edit)
    await act(async () => {
      await router.navigate({ to: "/flows" });
    });
    expect(await screen.findByTestId("flows-readonly-notice")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Nova automação" })).toBeDisabled();
    const firstCard = await screen.findByTestId("workflow-card-wf_auto_01");
    expect(within(firstCard).getByRole("button", { name: /Duplicar/i })).toBeDisabled();
  }, 15_000);

  it("enables MemberActivityDrawer supervision in /team for org_admin without any impersonation option", async () => {
    renderRbacApp("/team");
    expect(await screen.findByTestId("team-page")).toBeInTheDocument();

    // Admin must NEVER see any impersonation button
    expect(
      screen.queryByRole("button", { name: /entrar como|acessar conta|personificar/i }),
    ).not.toBeInTheDocument();

    // Admin can audit subordinate (Operator Lucas Ferreira, mem_atlas_003), but not equal rank (mem_atlas_001)
    expect(screen.queryByTestId("audit-member-mem_atlas_001")).not.toBeInTheDocument();
    const auditBtn = await screen.findByTestId("audit-member-mem_atlas_003");
    fireEvent.click(auditBtn);

    const drawer = await screen.findByTestId("member-activity-drawer");
    expect(drawer).toHaveTextContent("Auditoria & Consumo do Colaborador");
    expect(drawer).toHaveTextContent("Lucas Ferreira");
    expect(within(drawer).getByTestId("member-supervision-policy-banner")).toHaveTextContent(
      /sem personificação/i,
    );
    expect(await within(drawer).findByTestId("member-activity-runs")).toBeInTheDocument();
    expect(within(drawer).getByTestId("member-activity-spend")).toHaveTextContent("R$");
    expect(within(drawer).getByTestId("member-activity-tokens")).toBeInTheDocument();
    expect(
      within(drawer).queryByRole("button", { name: /entrar como|acessar conta/i }),
    ).not.toBeInTheDocument();
  }, 15_000);

  it("allows Operator to escalate above-ceiling approval in BatchApprovalDrawer and keeps technical hash in collapsible details", async () => {
    const hints = await getPrototypeTools().getDemoAccessHints();
    await getApiClient().login("lucas.ferreira@atlasvarejo.com.br", hints.demoUserPassword);
    renderRbacApp("/inbox");

    await screen.findByTestId("inbox-operational-queue");
    const aprRow = screen.getByTestId("inbox-queue-row-apr_501");
    fireEvent.click(within(aprRow).getByRole("button", { name: /Revisar lote/i }));

    const restrictionBanner = await screen.findByTestId("approval-rbac-restriction-banner");
    expect(restrictionBanner).toHaveTextContent(/Alçada financeira insuficiente/i);

    // Technical details collapsible block exists and is collapsed by default
    const techDetails = screen.getByTestId("approval-technical-details");
    expect(techDetails).not.toHaveAttribute("open");
    expect(techDetails).toHaveTextContent("Detalhes técnicos de auditoria");

    // Escalate to superior authority in 1 click
    const escalateBtn = within(restrictionBanner).getByTestId("escalate-approval-btn");
    fireEvent.click(escalateBtn);

    expect(await screen.findByTestId("approval-escalated-badge")).toHaveTextContent(
      /Encaminhado para/i,
    );
    const updated = await getApiClient().getApproval("apr_501");
    expect(updated.escalated_to_role).toBe("manager");
    expect(updated.escalated_by_name).toBe("Lucas Ferreira");
  }, 15_000);

  it("enforces CEO support mode justification modal in /admin, shows persistent banner in AppShell, and logs start/end on exit", async () => {
    await getPrototypeTools().unlockCeoTestMode("vertice-ceo");
    const { router } = renderRbacApp("/admin");

    expect(await screen.findByTestId("super-admin-page")).toBeInTheDocument();

    // Click "Acessar ambiente" on Contabilidade Prisma -> opens justification modal
    fireEvent.click(await screen.findByTestId("admin-access-org-org_prisma_contabil"));
    const modal = await screen.findByTestId("ceo-support-mode-modal");

    // Short justification (< 5 chars) is rejected
    fireEvent.change(within(modal).getByTestId("ceo-support-reason-input"), {
      target: { value: "ok" },
    });
    fireEvent.click(within(modal).getByTestId("ceo-support-confirm-btn"));
    expect(await within(modal).findByTestId("ceo-support-reason-error")).toHaveTextContent(
      /pelo menos 5 caracteres/i,
    );

    // Valid justification starts CEO support mode and shows persistent banner in AppShell
    fireEvent.change(within(modal).getByTestId("ceo-support-reason-input"), {
      target: { value: "Auditoria do conector Omie ERP chamado tkt_902" },
    });
    fireEvent.click(within(modal).getByTestId("ceo-support-confirm-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });

    const banner = await screen.findByTestId("ceo-support-mode-banner");
    expect(banner).toHaveTextContent("Modo Suporte Executivo");
    expect(banner).toHaveTextContent("Kauã Marins");
    expect(banner).toHaveTextContent("Contabilidade Prisma Ltda.");
    expect(banner).toHaveTextContent("Auditoria do conector Omie ERP chamado tkt_902");

    // Exit support mode -> returns to /admin and records both start & end in audit trail
    fireEvent.click(within(banner).getByTestId("exit-ceo-support-mode-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/admin");
      expect(screen.queryByTestId("ceo-support-mode-banner")).not.toBeInTheDocument();
    });

    const details = await getApiClient().getPlatformAdminDetails();
    expect(details.audit_logs.some((e) => e.action_kind === "support_mode_started")).toBe(true);
    expect(details.audit_logs.some((e) => e.action_kind === "support_mode_ended")).toBe(true);
  }, 15_000);
});
