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
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { QuarantineDrawer } from "@/components/vt/ops/QuarantineDrawer";
import { ReconciliationModal } from "@/components/vt/ops/ReconciliationModal";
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

function renderLv18App(initialPath = "/inbox") {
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

describe("Etapa 18 — RBAC Completo (14 Permissões), Supervisão sem Personificação, Modo Suporte CEO & Fluxos HITL", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("hides administrative sidebar entries and blocks /billing, /team, /ai-providers, /variables, /settings for operator, while keeping /flows read-only", async () => {
    // Log in directly as Operator (Lucas Ferreira)
    await getApiClient().login("lucas.ferreira@atlasvarejo.com.br");

    const { router } = renderLv18App("/inbox");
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
    for (const restrictedPath of [
      "/billing",
      "/team",
      "/ai-providers",
      "/variables",
    ] as const) {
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
    renderLv18App("/team");
    expect(await screen.findByTestId("team-page")).toBeInTheDocument();

    // Admin must NEVER see any impersonation button
    expect(screen.queryByRole("button", { name: /entrar como|acessar conta|personificar/i })).not.toBeInTheDocument();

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
    expect(within(drawer).queryByRole("button", { name: /entrar como|acessar conta/i })).not.toBeInTheDocument();
  }, 15_000);

  it("supports audited release action in QuarantineDrawer without 'porta quarantined' jargon", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <QuarantineDrawer quarantineId="qtn_301" open={true} onOpenChange={() => {}} />
      </QueryClientProvider>,
    );

    const drawer = await screen.findByTestId("quarantine-drawer");
    await waitFor(() => {
      expect(drawer).toHaveTextContent(/45 de 48 linhas válidas seguiram normalmente/i);
    });
    expect(drawer.textContent?.toLowerCase()).not.toContain("porta quarantined");

    // Attempting release without justification shows validation alert
    fireEvent.click(within(drawer).getByTestId("quarantine-release-btn"));
    expect(within(drawer).getByRole("alert")).toHaveTextContent(/justificativa auditável/i);

    // Providing justification and releasing resolves quarantine as "released"
    fireEvent.change(within(drawer).getByLabelText(/Justificativa auditável/i), {
      target: { value: "CNPJ e unidade de medida corrigidos no cadastro fiscal de origem." },
    });
    fireEvent.click(within(drawer).getByTestId("quarantine-release-btn"));

    await waitFor(async () => {
      const updated = await getApiClient().getQuarantine("qtn_301");
      expect(updated.status).toBe("released");
      expect(updated.resolution_justification).toContain("corrigidos no cadastro fiscal");
    });
  });

  it("allows Operator to escalate above-ceiling approval in BatchApprovalDrawer and keeps technical hash in collapsible details", async () => {
    await getApiClient().login("lucas.ferreira@atlasvarejo.com.br");
    renderLv18App("/inbox");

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

  it("blocks authorize_single_retry in ReconciliationModal until verify_remote has been executed", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ReconciliationModal externalOpOrRunId="ext_901" open={true} onOpenChange={() => {}} />
      </QueryClientProvider>,
    );

    const retryOption = await screen.findByTestId("reconcile-option-authorize_single_retry");
    expect(retryOption).toBeDisabled();
    expect(retryOption).toHaveTextContent(/Requer consulta remota prévia/i);

    // Execute verify_remote first
    fireEvent.click(screen.getByRole("button", { name: /Consultar estado remoto/i }));

    await waitFor(() => {
      expect(screen.getByTestId("remote-verification-box")).toBeInTheDocument();
      expect(screen.getByTestId("reconcile-option-authorize_single_retry")).not.toBeDisabled();
    });
  });

  it("places operational queue above the fold in /inbox with sortable SLA and moves 4 charts to 'Indicadores & Saúde' tab", async () => {
    renderLv18App("/inbox");

    // Queue is visible immediately on initial load; charts are in second tab
    expect(await screen.findByTestId("inbox-operational-queue")).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-analytics-section")).not.toBeInTheDocument();

    // Sort by SLA button is present and clickable
    const slaSortBtn = screen.getByTestId("inbox-sla-sort-btn");
    fireEvent.click(slaSortBtn);
    expect(slaSortBtn).toBeInTheDocument();

    // Switch to "Indicadores & Saúde" tab -> all 4 charts are preserved
    fireEvent.click(screen.getByRole("tab", { name: /Indicadores & Saúde/i }));
    const analytics = await screen.findByTestId("inbox-analytics-section");
    expect(analytics).toHaveTextContent("Volume de execuções e intervenções");
    expect(analytics).toHaveTextContent("Saúde operacional");
    expect(analytics).toHaveTextContent("Distribuição por área");
    expect(analytics).toHaveTextContent("Atividade por horário");
  });

  it("filters /runs by text search, workflow and period", async () => {
    renderLv18App("/runs");

    await screen.findByTestId("run-row-run_1040");

    // Filter by workflow AUTO-02
    const wfSelect = screen.getByTestId("runs-workflow-filter");
    fireEvent.change(wfSelect, { target: { value: "wf_auto_02" } });

    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1043")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1040")).not.toBeInTheDocument();
    });

    // Clear and filter by period "Hoje" via standardized VtDateRangePicker
    fireEvent.click(screen.getByRole("button", { name: /Limpar filtros/i }));
    const periodGroup = screen.getByTestId("runs-period-filter");
    fireEvent.click(within(periodGroup).getByTestId("date-range-picker-trigger"));
    fireEvent.click(await screen.findByTestId("date-preset-today"));

    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1042")).toBeInTheDocument();
    });

    // Search by run ID
    const searchInput = screen.getByLabelText("Buscar execuções");
    fireEvent.change(searchInput, { target: { value: "run_1040" } });
    await waitFor(() => {
      expect(screen.getByTestId("run-row-run_1040")).toBeInTheDocument();
      expect(screen.queryByTestId("run-row-run_1042")).not.toBeInTheDocument();
    });
  });

  it("enforces CEO support mode justification modal in /admin, shows persistent banner in AppShell, and logs start/end on exit", async () => {
    await getPrototypeTools().unlockCeoTestMode("vertice-ceo");
    const { router } = renderLv18App("/admin");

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
