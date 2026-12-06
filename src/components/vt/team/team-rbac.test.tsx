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
import { FlowsPage } from "@/routes/flows.index";
import { OperationsPage } from "@/routes/inbox";
import { SettingsPage } from "@/routes/settings";
import { TeamPage } from "@/routes/team";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function renderTeamApp(initialPath = "/team") {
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
    component: () => <div data-testid="flow-detail-stub">Editor</div>,
  });
  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div data-testid="runs-stub">Execuções</div>,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Execução</div>,
  });
  const teamRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/team",
    component: TeamPage,
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: SettingsPage,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    teamRoute,
    settingsRoute,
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

describe("Etapa 13 — Equipe (/team), Departamentos Dinâmicos, RBAC, Alçadas Reais e Segurança (/settings)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("invites a new collaborator with integer ceiling and persists across reload", async () => {
    const first = renderTeamApp("/team");

    expect(await screen.findByTestId("team-page")).toBeInTheDocument();
    expect(await screen.findByText("Ricardo Almeida")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId("team-kpi-roles")).toHaveTextContent("4");
    });
    expect(screen.getByTestId("shell-prototype-badge")).toHaveTextContent(
      "Modo Protótipo (Mocks Locais)",
    );
    expect(screen.queryByTestId("team-prototype-badge")).not.toBeInTheDocument();

    // Open InviteMemberModal via single primary CTA
    fireEvent.click(screen.getByTestId("invite-member-cta"));
    const modal = await screen.findByTestId("invite-member-modal");

    fireEvent.change(within(modal).getByLabelText("Nome completo"), {
      target: { value: "Beatriz Vasconcelos" },
    });
    fireEvent.change(within(modal).getByLabelText("E-mail corporativo"), {
      target: { value: "beatriz.vasconcelos@atlasvarejo.com.br" },
    });
    fireEvent.change(within(modal).getByLabelText("Teto de alçada (R$)"), {
      target: { value: "15.000,00" },
    });

    fireEvent.click(within(modal).getByTestId("submit-member-modal-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("invite-member-modal")).not.toBeInTheDocument();
    });
    expect(await screen.findByText("Beatriz Vasconcelos")).toBeInTheDocument();
    expect(screen.getByText("beatriz.vasconcelos@atlasvarejo.com.br")).toBeInTheDocument();

    // Simulate reload (F5) -> invited collaborator remains persisted
    first.unmount();
    renderTeamApp("/team");
    expect(await screen.findByText("Beatriz Vasconcelos")).toBeInTheDocument();
  }, 15_000);

  it("creates a custom department in /team and immediately exposes it in /flows filter and CreateWorkflowModal", async () => {
    const { router } = renderTeamApp("/team");
    await screen.findByTestId("team-page");

    // Switch to "Departamentos & Equipes" tab
    fireEvent.click(screen.getByRole("tab", { name: /Departamentos & Equipes/i }));
    const deptForm = await screen.findByTestId("department-form");

    fireEvent.change(within(deptForm).getByLabelText("Nome do departamento"), {
      target: { value: "Prevenção de Perdas" },
    });
    fireEvent.click(within(deptForm).getByTestId("save-department-btn"));

    expect(
      await screen.findByTestId("department-card-prevencao_de_perdas"),
    ).toBeInTheDocument();

    // Navigate to /flows -> new department appears in the Department filter popover
    await act(async () => {
      await router.navigate({ to: "/flows" });
    });
    await screen.findByTestId("workflow-card-wf_auto_01");

    fireEvent.click(screen.getByRole("button", { name: "Filtrar por departamento" }));
    expect(
      await screen.findByRole("menuitemradio", { name: /Prevenção de Perdas/i }),
    ).toBeInTheDocument();

    // Close popover and open "+ Nova automação" modal -> new department appears in <select>
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "+ Nova automação" }));
    const deptSelect = await screen.findByLabelText("Departamento responsável");
    expect(within(deptSelect).getByRole("option", { name: "Prevenção de Perdas" })).toBeInTheDocument();
  }, 15_000);

  it("creates a custom RBAC role and toggles Segregation of Duties (SoD) in /team", async () => {
    renderTeamApp("/team");
    await screen.findByTestId("team-page");

    fireEvent.click(screen.getByRole("tab", { name: /Funções, RBAC & SoD/i }));
    const sodSwitch = await screen.findByTestId("rbac-sod-switch");
    expect(sodSwitch).toHaveAttribute("data-state", "unchecked");

    // Enable SoD
    fireEvent.click(sodSwitch);
    await waitFor(() => {
      expect(screen.getByTestId("rbac-sod-switch")).toHaveAttribute("data-state", "checked");
    });

    // Create a custom RBAC role
    fireEvent.click(screen.getByTestId("new-custom-role-btn"));
    const form = screen.getByTestId("rbac-role-editor-form");

    fireEvent.change(within(form).getByLabelText("Nome da função"), {
      target: { value: "Analista de Compliance" },
    });
    fireEvent.change(within(form).getByLabelText("Teto padrão (R$)"), {
      target: { value: "20.000,00" },
    });
    fireEvent.click(within(form).getByTestId("perm-checkbox-reconciliation.execute"));
    fireEvent.click(within(form).getByTestId("save-rbac-role-btn"));

    expect(await screen.findByText("Analista de Compliance")).toBeInTheDocument();
  }, 15_000);

  it("blocks approval in BatchApprovalDrawer and reconciliation in ReconciliationModal when switching active role to operator", async () => {
    renderTeamApp("/inbox");

    // Wait for /inbox queue to load (contains apr_501 of R$ 48.230,75 and ext_901)
    expect(await screen.findByTestId("user-session-trigger")).toBeInTheDocument();
    expect(
      await screen.findByText(/Divergência de preço unitário — Fornecedor Atlas Embalagens/i),
    ).toBeInTheDocument();

    // Unlock CEO evaluation mode to switch active role to Operador (ceiling R$ 10.000,00, without reconciliation.execute)
    fireEvent.click(screen.getByTestId("user-session-trigger"));
    fireEvent.click(await screen.findByTestId("open-ceo-access-modal-btn"));
    const ceoModal = await screen.findByTestId("ceo-access-modal");
    fireEvent.change(within(ceoModal).getByTestId("ceo-passcode-input"), {
      target: { value: "vertice-ceo" },
    });
    fireEvent.click(within(ceoModal).getByTestId("ceo-passcode-submit-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("ceo-access-modal")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("user-session-trigger"));
    const operatorOption = await screen.findByTestId("role-option-operator");
    fireEvent.click(operatorOption);

    await waitFor(() => {
      expect(screen.getByTestId("user-session-role")).toHaveTextContent("Operador");
    });

    // Open BatchApprovalDrawer for apr_501 (R$ 48.230,75 > R$ 10.000,00 ceiling)
    const reviewButtons = screen.getAllByRole("button", { name: /Revisar lote/i });
    const apr501Row = screen
      .getByText(/Divergência de preço unitário — Fornecedor Atlas Embalagens/i)
      .closest("tr");
    const reviewBtn = apr501Row
      ? within(apr501Row).getByRole("button", { name: /Revisar lote/i })
      : reviewButtons[0]!;
    fireEvent.click(reviewBtn);

    const restrictionBanner = await screen.findByTestId("approval-rbac-restriction-banner");
    expect(restrictionBanner).toHaveTextContent(/Alçada financeira insuficiente/i);
    expect(restrictionBanner).toHaveTextContent(/10\.000,00/);
    expect(restrictionBanner).toHaveTextContent(/48\.230,75/);

    const confirmApprovalBtn = screen.getByRole("button", { name: /Confirmar aprovação/i });
    expect(confirmApprovalBtn).toBeDisabled();

    // Close BatchApprovalDrawer and open ReconciliationModal
    fireEvent.click(screen.getByRole("button", { name: "Fechar revisão de lote" }));
    await waitFor(() => {
      expect(screen.queryByTestId("approval-rbac-restriction-banner")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Reconciliar efeito/i }));
    const reconcileBanner = await screen.findByTestId("reconciliation-rbac-restriction-banner");
    expect(reconcileBanner).toHaveTextContent(/reconciliation\.execute/i);
    expect(screen.getByRole("button", { name: /Consultar estado remoto/i })).toBeDisabled();
  }, 15_000);

  it("persists Org Security Settings (MFA/SSO) and Freeze Windows in /settings across section navigation", async () => {
    const first = renderTeamApp("/settings");

    // Navigate to Segurança da Organização
    fireEvent.click(await screen.findByTestId("settings-nav-security"));
    const securitySection = await screen.findByTestId("settings-section-org-security");
    expect(securitySection.className).toContain("vt-surface-opaque");

    // Configure MFA required_all + Okta SSO
    fireEvent.click(within(securitySection).getByTestId("mfa-policy-required_all"));
    fireEvent.click(within(securitySection).getByTestId("sso-enabled-switch"));
    fireEvent.change(within(securitySection).getByLabelText("Provedor SSO"), {
      target: { value: "okta" },
    });
    fireEvent.change(within(securitySection).getByLabelText(/Domínio verificado/i), {
      target: { value: "atlasvarejo.com.br" },
    });
    fireEvent.click(within(securitySection).getByTestId("save-org-security-btn"));

    // Navigate to Janelas de Congelamento and create a Freeze Window
    fireEvent.click(screen.getByTestId("settings-nav-freeze"));
    const freezeSection = await screen.findByTestId("settings-section-freeze-windows");
    expect(freezeSection.className).toContain("vt-surface-opaque");

    const freezeForm = within(freezeSection).getByTestId("freeze-window-form");
    fireEvent.change(within(freezeForm).getByLabelText("Título da janela"), {
      target: { value: "Congelamento Balanço Anual" },
    });
    fireEvent.click(within(freezeForm).getByTestId("add-freeze-window-btn"));

    expect(await screen.findByText("Congelamento Balanço Anual")).toBeInTheDocument();

    // Reload (F5) -> both security policy and Freeze Window persist
    first.unmount();
    renderTeamApp("/settings");
    fireEvent.click(await screen.findByTestId("settings-nav-freeze"));
    expect(await screen.findByText("Congelamento Balanço Anual")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("settings-nav-security"));
    await waitFor(() => {
      expect(screen.getByTestId("mfa-policy-required_all")).toHaveAttribute("aria-checked", "true");
    });
  }, 15_000);
});
