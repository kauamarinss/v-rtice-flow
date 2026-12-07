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
import { beforeEach, describe, expect, it } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { SuperAdminPage } from "@/routes/admin";
import { OperationsPage } from "@/routes/inbox";
import { TeamPage } from "@/routes/team";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function renderSuperAdminApp(initialPath = "/admin") {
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

  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin",
    component: SuperAdminPage,
  });
  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: OperationsPage,
  });
  const teamRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/team",
    component: TeamPage,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-stub">Automações</div>,
  });
  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div data-testid="runs-stub">Execuções</div>,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => {
      const { id } = runDetailRoute.useParams();
      return <div data-testid="run-detail-stub">Execução {id}</div>;
    },
  });
  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div data-testid="integrations-stub">Integrações</div>,
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <div data-testid="settings-stub">Configurações</div>,
  });

  const routeTree = rootRoute.addChildren([
    adminRoute,
    inboxRoute,
    teamRoute,
    flowsRoute,
    runsRoute,
    runDetailRoute,
    integrationsRoute,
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

async function unlockCeoViaSidebar() {
  fireEvent.click(await screen.findByTestId("user-session-trigger"));
  const ceoBtn = await screen.findByTestId("open-ceo-access-modal-btn");
  fireEvent.click(ceoBtn);
  const ceoModal = await screen.findByTestId("ceo-access-modal");
  fireEvent.change(within(ceoModal).getByTestId("ceo-passcode-input"), {
    target: { value: "vertice-ceo" },
  });
  fireEvent.click(within(ceoModal).getByTestId("ceo-passcode-submit-btn"));
  await waitFor(() => {
    expect(screen.queryByTestId("ceo-access-modal")).not.toBeInTheDocument();
  });
}

describe("Etapa 15/16 — Painel Executivo Vértice Multi-Tenant (/admin)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("blocks /admin visually for org_admin without privilege escalation button, validates CEO passcode, and unlocks Painel Executivo Vértice", async () => {
    renderSuperAdminApp("/admin");

    // Default seeded role is org_admin -> restricted access screen shown WITHOUT escalation CTA
    const restricted = await screen.findByTestId("admin-access-restricted");
    expect(restricted).toHaveTextContent("Acesso restrito ao Fundador & CEO · Vértice");
    expect(restricted).toHaveTextContent("Admin da Empresa");
    expect(screen.queryByTestId("admin-switch-super-admin-btn")).not.toBeInTheDocument();

    // Sidebar must NOT show Plataforma Vértice / Painel Executivo Vértice for org_admin
    expect(screen.queryByTestId("sidebar-nav-admin")).not.toBeInTheDocument();

    // CommandPalette must NOT index /admin for org_admin
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const paletteOrgAdmin = await screen.findByTestId("command-palette-dialog");
    expect(
      within(paletteOrgAdmin).queryByTestId("command-item-nav-/admin"),
    ).not.toBeInTheDocument();
    fireEvent.keyDown(paletteOrgAdmin, { key: "Escape" });

    // Open CEO access modal from UserSessionPopover and verify invalid passcode is rejected
    fireEvent.click(screen.getByTestId("user-session-trigger"));
    expect(screen.queryByTestId("role-option-super_admin")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByTestId("open-ceo-access-modal-btn"));
    const ceoModal = await screen.findByTestId("ceo-access-modal");
    fireEvent.change(within(ceoModal).getByTestId("ceo-passcode-input"), {
      target: { value: "senha-incorreta" },
    });
    fireEvent.click(within(ceoModal).getByTestId("ceo-passcode-submit-btn"));
    expect(await within(ceoModal).findByTestId("ceo-passcode-error")).toHaveTextContent(
      /Senha demonstrativa do CEO inválida/i,
    );

    // Valid CEO passcode unlocks Kauã Marins (Fundador & CEO · Vértice)
    fireEvent.change(within(ceoModal).getByTestId("ceo-passcode-input"), {
      target: { value: "vertice-ceo" },
    });
    fireEvent.click(within(ceoModal).getByTestId("ceo-passcode-submit-btn"));

    // Painel Executivo Vértice unlocks and Sidebar exposes /admin
    expect(await screen.findByTestId("super-admin-page")).toBeInTheDocument();
    expect(await screen.findByTestId("sidebar-nav-admin")).toBeInTheDocument();
    expect(screen.getByTestId("user-session-name")).toHaveTextContent("Kauã Marins");
    expect(screen.getByTestId("user-session-role")).toHaveTextContent("CEO · Vértice");
    expect(screen.getByTestId("shell-prototype-badge")).toHaveTextContent(
      "Modo Protótipo (Mocks Locais)",
    );
    expect(screen.queryByTestId("admin-prototype-badge")).not.toBeInTheDocument();
    expect(screen.getByTestId("admin-dev-tools-link")).toBeInTheDocument();
    expect(screen.getByTestId("admin-kpi-orgs")).toHaveTextContent("3");

    // CommandPalette now indexes /admin for CEO
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const paletteSuperAdmin = await screen.findByTestId("command-palette-dialog");
    expect(
      await within(paletteSuperAdmin).findByTestId("command-item-nav-/admin"),
    ).toBeInTheDocument();
  }, 15_000);

  it("creates a new client organization (Varejo), updates OrgSwitcher immediately, and accesses its clean environment with Varejo departments", async () => {
    const { router } = renderSuperAdminApp("/admin");

    // Unlock CEO mode via passcode modal
    await unlockCeoViaSidebar();
    expect(await screen.findByTestId("super-admin-page")).toBeInTheDocument();

    // Open "+ Nova empresa cliente" modal
    fireEvent.click(screen.getByTestId("admin-new-org-cta"));
    const modal = await screen.findByTestId("create-org-modal");

    fireEvent.change(within(modal).getByTestId("create-org-name-input"), {
      target: { value: "Supermercados Horizonte" },
    });
    fireEvent.change(within(modal).getByTestId("create-org-cnpj-input"), {
      target: { value: "12.345.678/0001-90" },
    });
    fireEvent.change(within(modal).getByTestId("create-org-segment-select"), {
      target: { value: "varejo" },
    });
    fireEvent.change(within(modal).getByTestId("create-org-admin-name-input"), {
      target: { value: "Carlos Eduardo Silva" },
    });
    fireEvent.change(within(modal).getByTestId("create-org-admin-email-input"), {
      target: { value: "carlos@horizonte.com.br" },
    });

    fireEvent.click(within(modal).getByTestId("create-org-submit-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("create-org-modal")).not.toBeInTheDocument();
    });

    // Appears immediately in Organizations table
    const newRow = await screen.findByTestId("admin-org-row-org_supermercados_horizonte");
    expect(newRow).toHaveTextContent("Supermercados Horizonte");
    expect(newRow).toHaveTextContent("12.345.678/0001-90");
    expect(screen.getByTestId("admin-kpi-orgs")).toHaveTextContent("4");

    // Appears immediately in Sidebar OrgSwitcherPopover
    fireEvent.click(screen.getByTestId("org-switcher-trigger"));
    expect(await screen.findByTestId("org-option-org_supermercados_horizonte")).toBeInTheDocument();
    // Close popover
    fireEvent.keyDown(window, { key: "Escape" });

    // Click "Acessar ambiente" -> opens CEO support justification modal -> switches org and navigates to /inbox
    fireEvent.click(screen.getByTestId("admin-access-org-org_supermercados_horizonte"));
    const supportModal = await screen.findByTestId("ceo-support-mode-modal");
    fireEvent.change(within(supportModal).getByTestId("ceo-support-reason-input"), {
      target: { value: "Validação inicial de onboarding Varejo" },
    });
    fireEvent.click(within(supportModal).getByTestId("ceo-support-confirm-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
    await waitFor(() => {
      expect(screen.getByTestId("org-switcher-active-name")).toHaveTextContent(
        "Supermercados Horizonte",
      );
    });
    expect(await screen.findByTestId("ceo-support-mode-banner")).toHaveTextContent(
      "Validação inicial de onboarding Varejo",
    );

    // Navigate to /team -> verify Varejo default departments are ready
    await router.navigate({ to: "/team" });
    fireEvent.click(await screen.findByRole("tab", { name: /Departamentos/i }));
    expect((await screen.findAllByText("Prevenção de Perdas")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Compras").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Operações").length).toBeGreaterThanOrEqual(1);
  }, 15_000);

  it("edits organization limits, suspends an organization (persisting suspended banner), toggles global connector availability and resolves support tickets", async () => {
    const { router } = renderSuperAdminApp("/admin");

    await unlockCeoViaSidebar();
    expect(await screen.findByTestId("super-admin-page")).toBeInTheDocument();

    // 1. Edit Vanguarda entitlements & enabled modules via EditOrgLimitsModal (no commercial pricing)
    fireEvent.click(await screen.findByTestId("admin-edit-org-org_vanguarda_comercial"));
    const editModal = await screen.findByTestId("edit-org-limits-modal");
    expect(within(editModal).queryByTestId("edit-org-plan-select")).not.toBeInTheDocument();
    fireEvent.change(within(editModal).getByTestId("edit-org-run-limit-input"), {
      target: { value: "9000" },
    });
    fireEvent.change(within(editModal).getByTestId("edit-org-max-agents-input"), {
      target: { value: "12" },
    });
    fireEvent.change(within(editModal).getByTestId("edit-org-max-flows-input"), {
      target: { value: "25" },
    });
    fireEvent.click(within(editModal).getByTestId("edit-org-module-on_prem_gateway"));
    fireEvent.click(within(editModal).getByTestId("edit-org-save-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("edit-org-limits-modal")).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("admin-org-row-org_vanguarda_comercial")).toHaveTextContent(
        "9.000",
      );
    });

    // 2. Suspend Vanguarda via confirmation dialog
    fireEvent.click(screen.getByTestId("admin-toggle-status-org-org_vanguarda_comercial"));
    const confirmModal = await screen.findByTestId("confirm-org-status-modal");
    fireEvent.click(within(confirmModal).getByTestId("confirm-org-status-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("confirm-org-status-modal")).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("admin-org-row-org_vanguarda_comercial")).toHaveTextContent(
        "Suspensa",
      );
    });

    // 3. Global Connectors tab -> change bigquery to beta_preview
    fireEvent.click(screen.getByRole("tab", { name: /Catálogo Global/i }));
    const bqSelect = await screen.findByTestId("admin-connector-select-bigquery");
    expect(bqSelect).toHaveValue("planned");
    fireEvent.change(bqSelect, { target: { value: "beta_preview" } });
    await waitFor(() => {
      expect(screen.getByTestId("admin-connector-row-bigquery")).toHaveTextContent("Prévia Beta");
    });

    // 4. Platform Health tab -> verify UI-HONESTY-01 simulated telemetry notice
    fireEvent.click(screen.getByRole("tab", { name: /Monitoramento/i }));
    expect(await screen.findByTestId("admin-health-honesty-banner")).toHaveTextContent(
      /Telemetria simulada no cliente/i,
    );

    // 5. Support & Audit tab -> resolve ticket tkt_901 (button must be secondary, not primary orange) and check audit trail
    fireEvent.click(screen.getByRole("tab", { name: /Suporte & Auditoria/i }));
    const resolveBtn = await screen.findByTestId("admin-ticket-resolve-tkt_901");
    expect(resolveBtn.className).not.toContain("bg-vt-orange-deep");
    fireEvent.click(resolveBtn);
    await waitFor(() => {
      expect(screen.getByTestId("admin-ticket-row-tkt_901")).toHaveTextContent("Resolvido");
    });
    expect(screen.getByTestId("admin-audit-trail")).toHaveTextContent("tkt_901");

    // 6. Access suspended Vanguarda -> support justification modal -> suspended-org-banner appears
    fireEvent.click(screen.getByRole("tab", { name: /Empresas & Cotas/i }));
    fireEvent.click(await screen.findByTestId("admin-access-org-org_vanguarda_comercial"));
    const supportModal = await screen.findByTestId("ceo-support-mode-modal");
    fireEvent.change(within(supportModal).getByTestId("ceo-support-reason-input"), {
      target: { value: "Verificação do banner de organização suspensa" },
    });
    fireEvent.click(within(supportModal).getByTestId("ceo-support-confirm-btn"));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
    expect(await screen.findByTestId("suspended-org-banner")).toHaveTextContent(
      /Organização suspensa — Vanguarda Comercial B2B/i,
    );
  }, 15_000);
});
