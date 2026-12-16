import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { isPublicAuthPath } from "@/components/vt/nav";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { FlowsPage } from "@/routes/flows.index";
import { OperationsPage } from "@/routes/inbox";
import { InviteAcceptPage } from "@/routes/invite.$token";
import { LoginPage } from "@/routes/login";
import { ResetPasswordPage } from "@/routes/reset-password";
import { RunsPage } from "@/routes/runs.index";
import { SettingsPage } from "@/routes/settings";
import { getPrototypeTools } from "@/services/apiClient";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function TestRootShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (isPublicAuthPath(pathname)) {
    return <Outlet />;
  }
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function renderMultiTenantApp(initialPath = "/flows") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: TestRootShell,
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
    component: RunsPage,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Detalhe da execução</div>,
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: SettingsPage,
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: LoginPage,
  });
  const resetPasswordRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/reset-password",
    component: ResetPasswordPage,
  });
  const inviteRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/invite/$token",
    component: () => {
      const { token } = inviteRoute.useParams();
      return <InviteAcceptPage token={token} />;
    },
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    settingsRoute,
    loginRoute,
    resetPasswordRoute,
    inviteRoute,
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
        <PreferencesProvider>
          <SessionProvider>
            <RouterProvider router={router} />
          </SessionProvider>
        </PreferencesProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("Etapa 8 — Multi-Tenant (Seletor de Organização), Sessão Visual e Telas de Acesso", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("switches organization via Sidebar OrgSwitcher, updates /flows, /runs, /inbox empty state and Sidebar badges", async () => {
    const { router } = renderMultiTenantApp("/flows");

    // Initially on Grupo Atlas Varejo
    expect(
      await screen.findByTestId("workflow-card-wf_auto_01", undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      await screen.findByTestId("sidebar-badge-inbox", undefined, { timeout: 5000 }),
    ).toHaveTextContent("4");
    expect(screen.getByTestId("org-switcher-active-name")).toHaveTextContent("Grupo Atlas Varejo");

    // Open OrgSwitcherPopover and select Contabilidade Prisma Ltda.
    fireEvent.click(screen.getByTestId("org-switcher-trigger"));
    const prismaOption = await screen.findByTestId("org-option-org_prisma_contabil");
    fireEvent.click(prismaOption);

    // Workflows and Sidebar badge update strictly to Contabilidade Prisma
    await waitFor(
      () => {
        expect(screen.getByTestId("org-switcher-active-name")).toHaveTextContent(
          "Contabilidade Prisma Ltda.",
        );
        expect(screen.getByTestId("workflow-card-wf_prisma_01")).toBeInTheDocument();
        expect(screen.queryByTestId("workflow-card-wf_auto_01")).not.toBeInTheDocument();
        expect(screen.getByTestId("sidebar-badge-inbox")).toHaveTextContent("1");
      },
      { timeout: 5000 },
    );

    // Navigate to /runs -> shows only Prisma runs
    await act(async () => {
      await router.navigate({ to: "/runs" });
    });
    expect(
      await screen.findByTestId("run-row-run_prisma_202", undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("run-row-run_prisma_201")).toBeInTheDocument();
    expect(screen.queryByTestId("run-row-run_1040")).not.toBeInTheDocument();

    // Switch to Vanguarda Comercial B2B via CommandPalette (Ctrl+K)
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const palette = await screen.findByTestId("command-palette-dialog");
    const vanguardaCmd = await within(palette).findByTestId(
      "command-item-org-org_vanguarda_comercial",
    );
    fireEvent.click(vanguardaCmd);

    await waitFor(
      () => {
        expect(screen.getByTestId("org-switcher-active-name")).toHaveTextContent(
          "Vanguarda Comercial B2B",
        );
        expect(screen.getByTestId("run-row-run_vanguarda_301")).toBeInTheDocument();
        expect(screen.queryByTestId("run-row-run_prisma_202")).not.toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    // Navigate to /inbox -> Vanguarda has 0 pending items -> clean EmptyState
    await act(async () => {
      await router.navigate({ to: "/inbox" });
    });
    expect(
      await screen.findByText("Nada aguardando você", undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
  }, 15_000);

  it("restricts role switching to CEO session, blocks /inbox after logout (redirecting to /login), validates login form and restores session", async () => {
    const { router } = renderMultiTenantApp("/inbox");
    expect(await screen.findByTestId("user-session-trigger")).toBeInTheDocument();

    // Client org_admin must NOT see free role switcher; must unlock CEO test mode with passcode
    fireEvent.click(screen.getByTestId("user-session-trigger"));
    expect(screen.queryByTestId("role-option-manager")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByTestId("open-ceo-access-modal-btn"));
    const ceoModal = await screen.findByTestId("ceo-access-modal");
    fireEvent.change(within(ceoModal).getByTestId("ceo-passcode-input"), {
      target: { value: "vertice-ceo" },
    });
    fireEvent.click(within(ceoModal).getByTestId("ceo-passcode-submit-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("ceo-access-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("user-session-name")).toHaveTextContent("Kauã Marins");
    });

    // Now CEO can switch evaluation role to Gestor via UserSessionPopover
    fireEvent.click(screen.getByTestId("user-session-trigger"));
    const managerRole = await screen.findByTestId("role-option-manager");
    fireEvent.click(managerRole);

    await waitFor(() => {
      expect(screen.getByTestId("user-session-role")).toHaveTextContent("Gestor");
    });

    // Open UserSessionPopover again and click Logout -> navigates to /login outside AppShell
    fireEvent.click(screen.getByTestId("user-session-trigger"));
    const logoutBtn = await screen.findByTestId("user-session-logout-btn");
    fireEvent.click(logoutBtn);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();

    // Attempting to navigate directly to /inbox after logout must redirect back to /login
    await act(async () => {
      await router.navigate({ to: "/inbox" });
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/login");
    });
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();

    // Sidebar must NOT render on /login
    expect(screen.queryByLabelText("Navegação principal")).not.toBeInTheDocument();

    // Official horizontal logo used (never app-icon.svg) and UI-HONESTY-01 present
    const logoImg = screen.getByAltText("Vértice");
    expect(logoImg).toHaveAttribute("src", "/brand/vertice-horizontal-fundo-claro.svg");
    expect(screen.getByTestId("auth-honesty-notice")).toHaveTextContent(
      /Autenticação simulada localmente/i,
    );

    // Operator demo hint displays unified R$ 10.000,00 ceiling
    expect(screen.getByTestId("demo-account-hint-operator")).toHaveTextContent("10.000,00");

    // Empty submit triggers accessible validation errors
    fireEvent.click(screen.getByTestId("login-submit-btn"));
    expect(await screen.findByText("Informe seu e-mail corporativo.")).toBeInTheDocument();
    expect(screen.getByText("Informe sua senha para continuar.")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail corporativo")).toHaveAttribute("aria-invalid", "true");

    // Demo password hint visible in mock mode
    const demoHints = await getPrototypeTools().getDemoAccessHints();
    expect(await screen.findByTestId("login-demo-password-hint")).toHaveTextContent(
      demoHints.demoUserPassword,
    );

    // Wrong password displays "E-mail ou senha incorretos." and does NOT show session-expired banner
    fireEvent.change(screen.getByLabelText("E-mail corporativo"), {
      target: { value: "ricardo.almeida@atlasvarejo.com.br" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-incorreta" },
    });
    fireEvent.click(screen.getByTestId("login-submit-btn"));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeInTheDocument();
    expect(screen.queryByTestId("login-session-expired-banner")).not.toBeInTheDocument();
    expect(screen.queryByText(/Sua sessão expirou/i)).not.toBeInTheDocument();

    // Valid corporate login (user with MFA enrolled) enters 2nd step and completes with demo TOTP code
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: demoHints.demoUserPassword },
    });
    fireEvent.click(screen.getByTestId("login-submit-btn"));

    const mfaInput = await screen.findByTestId("login-mfa-code-input");
    fireEvent.change(mfaInput, { target: { value: demoHints.demoMfaCode } });
    fireEvent.click(screen.getByTestId("login-mfa-submit-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
    expect(await screen.findByLabelText("Navegação principal")).toBeInTheDocument();
    expect(screen.getByTestId("user-session-role")).toHaveTextContent("Admin da Empresa");
  }, 15_000);

  it("shows lockout message with remaining time after 5 failed logins without triggering session-expired flow", async () => {
    renderMultiTenantApp("/login");
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("E-mail corporativo"), {
      target: { value: "bloqueio.teste@atlasvarejo.com.br" },
    });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      fireEvent.change(screen.getByLabelText("Senha"), {
        target: { value: `senha-errada-${attempt}` },
      });
      fireEvent.click(screen.getByTestId("login-submit-btn"));
      expect(await screen.findByText("E-mail ou senha incorretos.")).toBeInTheDocument();
      expect(screen.queryByText(/Sua sessão expirou/i)).not.toBeInTheDocument();
    }

    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-errada-5" },
    });
    fireEvent.click(screen.getByTestId("login-submit-btn"));

    expect(
      await screen.findByText(/Conta temporariamente bloqueada.*15 minutos/i),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("login-session-expired-banner")).not.toBeInTheDocument();
    expect(screen.queryByText(/Sua sessão expirou/i)).not.toBeInTheDocument();
  }, 15_000);

  it("renders /reset-password outside AppShell, validates email, transitions to stage 2 (new password strength) and completes", async () => {
    renderMultiTenantApp("/reset-password");

    expect(await screen.findByTestId("reset-password-page")).toBeInTheDocument();
    expect(screen.queryByLabelText("Navegação principal")).not.toBeInTheDocument();
    expect(screen.getByTestId("auth-honesty-notice")).toHaveTextContent(
      /nenhum e-mail real é enviado/i,
    );

    // Invalid email triggers alert
    const emailInput = screen.getByLabelText("E-mail corporativo");
    fireEvent.change(emailInput, { target: { value: "nao-e-um-email" } });
    fireEvent.click(screen.getByTestId("reset-password-submit-btn"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/endereço de e-mail válido/i);
    expect(emailInput).toHaveAttribute("aria-invalid", "true");

    // Valid email transitions to confirmation state
    fireEvent.change(emailInput, { target: { value: "financeiro@atlasvarejo.com.br" } });
    fireEvent.click(screen.getByTestId("reset-password-submit-btn"));

    const confirmation = await screen.findByTestId("reset-password-confirmation");
    expect(confirmation).toHaveTextContent("financeiro@atlasvarejo.com.br");
    expect(confirmation).toHaveTextContent(/Nenhum envio real foi realizado/i);

    // Proceed to Stage 2 (new password creation + strength validation)
    fireEvent.click(screen.getByTestId("reset-password-proceed-step2-btn"));
    expect(await screen.findByTestId("reset-password-step2-form")).toBeInTheDocument();

    // Weak password rejected
    fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: "abc" } });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), { target: { value: "abc" } });
    fireEvent.click(screen.getByTestId("reset-password-confirm-btn"));
    expect(await screen.findByText(/mínimo 8 caracteres/i)).toBeInTheDocument();

    // Mismatch rejected
    fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: "Vertice2026" } });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "Outra2026" },
    });
    fireEvent.click(screen.getByTestId("reset-password-confirm-btn"));
    expect(await screen.findByText(/não coincide/i)).toBeInTheDocument();

    // Matching strong password succeeds
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "Vertice2026" },
    });
    fireEvent.click(screen.getByTestId("reset-password-confirm-btn"));
    expect(await screen.findByTestId("reset-password-success")).toBeInTheDocument();
  });

  it("renders /invite/demo-token outside AppShell with inviting org, assigned role, validation and entry flow", async () => {
    const { router } = renderMultiTenantApp("/invite/demo-token");

    expect(await screen.findByTestId("invite-page")).toBeInTheDocument();
    expect(screen.queryByLabelText("Navegação principal")).not.toBeInTheDocument();
    expect(await screen.findByTestId("invite-org-summary")).toHaveTextContent("Grupo Atlas Varejo");
    expect(screen.getByTestId("invite-assigned-role")).toHaveTextContent("Gestor");
    expect(screen.getByTestId("invite-token-value")).toHaveTextContent("demo-token");
    expect(screen.getByTestId("auth-honesty-notice")).toHaveTextContent(
      /Aceite de convite simulado localmente/i,
    );

    // Submit empty name/password triggers validation
    fireEvent.click(screen.getByTestId("invite-submit-btn"));
    expect(await screen.findByText(/Informe seu nome completo/i)).toBeInTheDocument();

    // Fill valid invite acceptance form and enter
    fireEvent.change(screen.getByLabelText("Nome completo"), {
      target: { value: "Camila Nogueira" },
    });
    fireEvent.change(screen.getByLabelText("Criar senha"), {
      target: { value: "vertice123" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar senha"), {
      target: { value: "vertice123" },
    });
    fireEvent.click(screen.getByTestId("invite-submit-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
    expect(await screen.findByLabelText("Navegação principal")).toBeInTheDocument();
  }, 15_000);

  it("renders dedicated invalid, expired and used states on /invite/$token", async () => {
    const inv = renderMultiTenantApp("/invite/token-invalido");
    expect(await screen.findByTestId("invite-state-invalid")).toHaveTextContent("Convite inválido");
    inv.unmount();

    const exp = renderMultiTenantApp("/invite/expirado");
    expect(await screen.findByTestId("invite-state-expired")).toHaveTextContent("Convite expirado");
    exp.unmount();

    const used = renderMultiTenantApp("/invite/usado");
    expect(await screen.findByTestId("invite-state-used")).toHaveTextContent("Convite já aceito");
    used.unmount();
  });

  it("shows 'Link inválido ou expirado' on /reset-password?step=confirm without token and rejects unknown tokens via API (LV-30)", async () => {
    const noToken = renderMultiTenantApp("/reset-password?step=confirm");
    const invalidBlock = await screen.findByTestId("reset-password-invalid-link");
    expect(invalidBlock).toHaveTextContent("Link inválido ou expirado");
    expect(screen.queryByTestId("reset-password-step2-form")).not.toBeInTheDocument();

    // Clicking the link returns to step 1 so user can request a fresh reset link
    fireEvent.click(screen.getByTestId("reset-password-request-new-link"));
    expect(await screen.findByTestId("reset-password-submit-btn")).toBeInTheDocument();
    noToken.unmount();

    // Unknown token in URL is rejected by confirmPasswordReset API with 422
    const badToken = renderMultiTenantApp("/reset-password?step=confirm&token=token-invalido-xyz");
    expect(await screen.findByTestId("reset-password-step2-form")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: "Vertice2026" } });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "Vertice2026" },
    });
    fireEvent.click(screen.getByTestId("reset-password-confirm-btn"));
    expect(await screen.findByTestId("reset-password-invalid-link")).toHaveTextContent(
      "Link inválido ou expirado",
    );
    badToken.unmount();
  });

  it("blocks weak or mismatched passwords on /invite/$token using evaluatePasswordStrength and accepts strong password (LV-30)", async () => {
    const { router } = renderMultiTenantApp("/invite/demo-token");
    expect(await screen.findByTestId("invite-org-summary")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nome completo"), {
      target: { value: "Camila Nogueira" },
    });

    // Weak password (only letters, no digit) is blocked
    fireEvent.change(screen.getByLabelText("Criar senha"), {
      target: { value: "apenasletras" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar senha"), {
      target: { value: "apenasletras" },
    });
    fireEvent.click(screen.getByTestId("invite-submit-btn"));
    expect(
      await screen.findByText(/mínimo 8 caracteres, contendo letras e números/i),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/invite/demo-token");

    // Strong password with mismatched confirmation is blocked
    fireEvent.change(screen.getByLabelText("Criar senha"), {
      target: { value: "Vertice2026" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar senha"), {
      target: { value: "Diferente2026" },
    });
    fireEvent.click(screen.getByTestId("invite-submit-btn"));
    expect(await screen.findByText(/confirmação de senha não coincide/i)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/invite/demo-token");

    // Matching strong password succeeds
    fireEvent.change(screen.getByLabelText("Confirmar senha"), {
      target: { value: "Vertice2026" },
    });
    fireEvent.click(screen.getByTestId("invite-submit-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
  }, 15_000);

  it("displays an informative banner at the top of main content when the active organization is suspended", async () => {
    // Seed store first, then mark active org as suspended to validate banner behavior
    const first = renderMultiTenantApp("/flows");
    await screen.findByTestId("workflow-card-wf_auto_01");
    first.unmount();

    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as {
      organizations: Array<{ id: string; status: string }>;
    };
    const atlas = parsed.organizations.find((o) => o.id === "org_atlas_varejo");
    expect(atlas).toBeTruthy();
    atlas!.status = "suspended";
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

    renderMultiTenantApp("/flows");
    const banner = await screen.findByTestId("suspended-org-banner");
    expect(banner).toHaveTextContent(/Organização suspensa — Grupo Atlas Varejo/i);
  });
});
