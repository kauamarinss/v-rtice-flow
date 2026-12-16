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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { DevToolsPage } from "@/routes/dev";
import { SettingsPage } from "@/routes/settings";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";

function renderAppWithShell(initialPath = "/settings") {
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
    component: () => <div data-testid="route-inbox">Central de operações</div>,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="route-flows">Automações</div>,
  });
  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => {
      const { id } = flowDetailRoute.useParams();
      return <div data-testid="route-flow-detail">Editor {id}</div>;
    },
  });
  const runsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: () => <div data-testid="route-runs">Execuções</div>,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => {
      const { id } = runDetailRoute.useParams();
      return <div data-testid="route-run-detail">Execução {id}</div>;
    },
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: SettingsPage,
  });
  const devRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/dev",
    component: DevToolsPage,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    settingsRoute,
    devRoute,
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

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Falha ao ler Blob."));
    reader.readAsText(blob);
  });
}

describe("Etapa 7 — CommandPalette (⌘K / Ctrl+K) e Configurações (/settings)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
    document.documentElement.classList.remove("vt-reduce-transparency");
  });

  it("opens CommandPalette via Ctrl+K and ⌘K, uses selective Liquid Glass, filters workflows/runs and closes on Esc", async () => {
    const { router } = renderAppWithShell("/inbox");
    await screen.findByTestId("route-inbox");

    // 1. Open with Ctrl+K (Windows/Linux)
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = await screen.findByTestId("command-palette-dialog");
    expect(dialog.className).toContain("vt-glass-popover");
    expect(screen.getByTestId("command-palette-scrim").className).toContain("vt-scrim");

    expect(
      screen.getByRole("combobox", {
        name: /Buscar navegação, automações, execuções e ações/i,
      }),
    ).toBeInTheDocument();

    // Wait for workflows & runs to populate from IVerticeApiClient
    expect(await screen.findByTestId("command-item-wf-wf_auto_01")).toBeInTheDocument();
    expect(screen.getByTestId("command-item-run-run_1040")).toBeInTheDocument();

    // Close via Esc
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("command-palette-dialog")).not.toBeInTheDocument();
    });

    // 2. Open with ⌘K (macOS metaKey)
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    const reopened = await screen.findByTestId("command-palette-dialog");
    const searchInput = within(reopened).getByRole("combobox");

    // Filter workflows by department ("Compras") -> AUTO-02
    fireEvent.change(searchInput, { target: { value: "Compras" } });
    expect(await screen.findByTestId("command-item-wf-wf_auto_02")).toBeInTheDocument();
    expect(screen.queryByTestId("command-item-wf-wf_auto_01")).not.toBeInTheDocument();

    // Filter runs by supplier reference ("Atlas Embalagens") -> run_1042
    fireEvent.change(searchInput, { target: { value: "Atlas Embalagens" } });
    const runItem = await screen.findByTestId("command-item-run-run_1042");
    expect(runItem).toHaveAttribute("aria-selected", "true");

    // Navigate via Enter to /runs/run_1042
    fireEvent.keyDown(searchInput, { key: "Enter" });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/runs/run_1042");
    });
    expect(await screen.findByTestId("route-run-detail")).toHaveTextContent("run_1042");
  });

  it("supports keyboard navigation (ArrowDown/ArrowUp/Enter) and quick actions in CommandPalette", async () => {
    const { router } = renderAppWithShell("/inbox");
    await screen.findByTestId("route-inbox");

    // Open by clicking top bar button
    fireEvent.click(screen.getByTestId("command-palette-trigger"));
    const dialog = await screen.findByTestId("command-palette-dialog");
    const input = within(dialog).getByRole("combobox");

    // First item (/inbox) is active; ArrowDown -> /flows, ArrowDown -> /runs, ArrowUp -> /flows
    expect(screen.getByTestId("command-item-nav-/inbox")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByTestId("command-item-nav-/flows")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByTestId("command-item-nav-/runs")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getByTestId("command-item-nav-/flows")).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/flows");
    });

    // Quick action: toggle "Reduzir transparência"
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const palette2 = await screen.findByTestId("command-palette-dialog");
    const input2 = within(palette2).getByRole("combobox");
    fireEvent.change(input2, { target: { value: "transparencia" } });
    expect(await screen.findByTestId("command-item-action-reduce-transparency")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input2, { key: "Enter" });

    await waitFor(() => {
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(true);
    });
    expect(window.localStorage.getItem("vertice_reduce_transparency")).toBe("1");

    // Quick action: "Nova automação" opens CreateWorkflowModal
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const palette3 = await screen.findByTestId("command-palette-dialog");
    const input3 = within(palette3).getByRole("combobox");
    fireEvent.change(input3, { target: { value: "Nova automacao" } });
    expect(await screen.findByTestId("command-item-action-new-workflow")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.keyDown(input3, { key: "Enter" });

    expect(await screen.findByRole("heading", { name: "Nova automação" })).toBeInTheDocument();
  });

  it("organizes /settings by client sections, persists 'Reduzir transparência' across reload and keeps prototype badge only in AppShell", async () => {
    const first = renderAppWithShell("/settings");

    // Single prototype badge in AppShell header (none duplicated in /settings)
    expect(await screen.findByTestId("shell-prototype-badge")).toHaveTextContent(
      "Modo Protótipo (Mocks Locais)",
    );
    expect(screen.queryByTestId("settings-prototype-badge")).not.toBeInTheDocument();
    // Toggle moved out of sidebar footer into /settings -> Preferências & Notificações
    expect(screen.queryByTestId("sidebar-reduce-transparency-switch")).not.toBeInTheDocument();

    // Default section is Meu Perfil on OpaqueSurface (never Liquid Glass)
    const profileSection = await screen.findByTestId("settings-section-profile");
    expect(profileSection.querySelector(".vt-surface-opaque")).not.toBeNull();
    expect(profileSection.querySelector(".vt-glass-nav, .vt-glass-popover")).toBeNull();

    // Switch to Preferências & Notificações
    fireEvent.click(screen.getByTestId("settings-nav-preferences"));
    const prefSection = await screen.findByTestId("settings-section-preferences");
    expect(prefSection.querySelector(".vt-surface-opaque")).not.toBeNull();
    expect(prefSection.querySelector(".vt-glass-nav, .vt-glass-popover")).toBeNull();

    const settingsSwitch = screen.getByTestId("settings-reduce-transparency-switch");
    expect(settingsSwitch).toHaveAttribute("data-state", "unchecked");
    expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(false);

    // Toggle on in /settings -> applies class and updates status
    fireEvent.click(settingsSwitch);
    await waitFor(() => {
      expect(settingsSwitch).toHaveAttribute("data-state", "checked");
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(true);
    });
    expect(screen.getByTestId("settings-transparency-status")).toHaveTextContent(
      "Ativado · Superfícies sólidas",
    );

    // Simulate reload (F5)
    first.unmount();
    renderAppWithShell("/settings");
    fireEvent.click(await screen.findByTestId("settings-nav-preferences"));

    await waitFor(() => {
      expect(screen.getByTestId("settings-reduce-transparency-switch")).toHaveAttribute(
        "data-state",
        "checked",
      );
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(true);
    });

    // Toggle off via CommandPalette quick action -> syncs back to /settings
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const palette = await screen.findByTestId("command-palette-dialog");
    const searchInput = within(palette).getByRole("combobox");
    fireEvent.change(searchInput, { target: { value: "transparencia" } });
    fireEvent.keyDown(searchInput, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByTestId("settings-reduce-transparency-switch")).toHaveAttribute(
        "data-state",
        "unchecked",
      );
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(false);
    });
  });

  it("blocks non-CEO profiles on /dev and lets CEO Kauã Marins export JSON snapshot and reset store via opaque modal", async () => {
    const createObjectURLSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:vertice-snapshot");
    const revokeObjectURLSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      // Mutate store before rendering /dev: create workflow + reconcile run_1040
      const api = new MockVerticeApiClient(0);
      await api.createWorkflow({
        origin: "blank_assistant",
        name: "Fluxo Temporário de Teste",
        department: "operacoes",
      });
      await api.reconcileExternalOp("ext_901", {
        idempotency_key: "idem-settings-reset-reconcile-01",
        action: "mark_already_committed",
        remote_ref: "SAP-DOC-99881",
        note: "Confirmado no extrato SAP para teste de reset.",
      });

      // Enable reduce transparency before mounting so we confirm reset preserves visual preference
      window.localStorage.setItem("vertice_reduce_transparency", "1");

      // Default session is org_admin -> /dev MUST be blocked
      renderAppWithShell("/dev");
      expect(await screen.findByTestId("dev-access-restricted")).toHaveTextContent(
        /Acesso restrito ao Fundador & CEO · Vértice/i,
      );
      expect(screen.queryByTestId("export-prototype-snapshot-btn")).not.toBeInTheDocument();

      // Unlock CEO mode via sidebar popover (Kauã Marins · vertice-ceo)
      fireEvent.click(screen.getByTestId("user-session-trigger"));
      fireEvent.click(await screen.findByTestId("open-ceo-access-modal-btn"));
      const ceoModal = await screen.findByTestId("ceo-access-modal");
      fireEvent.change(within(ceoModal).getByTestId("ceo-passcode-input"), {
        target: { value: "vertice-ceo" },
      });
      fireEvent.click(within(ceoModal).getByTestId("ceo-passcode-submit-btn"));

      // /dev unlocks with all 3 opaque sections and mutated live counters
      expect(await screen.findByTestId("dev-tools-page")).toBeInTheDocument();
      for (const testId of [
        "dev-section-data",
        "dev-section-governance",
        "dev-section-readiness",
      ]) {
        const section = screen.getByTestId(testId);
        expect(section.className).toContain("vt-surface-opaque");
        expect(section.className).not.toContain("vt-glass");
      }

      await waitFor(() => {
        expect(screen.getByTestId("dev-count-workflows")).toHaveTextContent("5");
        expect(screen.getByTestId("dev-count-reconciliations")).toHaveTextContent("0");
        expect(screen.getByTestId("sidebar-badge-runs")).toHaveTextContent("2");
      });

      // 1. Export snapshot JSON
      fireEvent.click(screen.getByTestId("export-prototype-snapshot-btn"));
      await waitFor(() => {
        expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
      });
      const blobArg = createObjectURLSpy.mock.calls[0]?.[0] as Blob;
      const exportedText = await readBlobAsText(blobArg);
      const parsed = JSON.parse(exportedText) as {
        mock_prototype: boolean;
        storage_key: string;
        counts: { workflows: number; uncertain_external_ops: number };
        data: { workflows: Array<{ name: string }> };
      };
      expect(parsed.mock_prototype).toBe(true);
      expect(parsed.storage_key).toBe(MOCK_STORE_KEY);
      expect(parsed.counts.workflows).toBe(5);
      expect(parsed.counts.uncertain_external_ops).toBe(0);
      expect(parsed.data.workflows.some((w) => w.name === "Fluxo Temporário de Teste")).toBe(true);

      // 2. Open opaque confirmation modal and cancel first
      fireEvent.click(screen.getByTestId("open-reset-prototype-modal-btn"));
      const modal = await screen.findByTestId("reset-prototype-modal");
      expect(modal.className).toContain("vt-surface-opaque");
      expect(modal.className).not.toContain("vt-glass");

      fireEvent.click(within(modal).getByRole("button", { name: "Cancelar" }));
      await waitFor(() => {
        expect(screen.queryByTestId("reset-prototype-modal")).not.toBeInTheDocument();
      });
      expect(screen.getByTestId("dev-count-workflows")).toHaveTextContent("5");

      // 3. Reopen and confirm reset -> restores official seed and updates Sidebar badges immediately
      fireEvent.click(screen.getByTestId("open-reset-prototype-modal-btn"));
      const modalConfirm = await screen.findByTestId("reset-prototype-modal");
      fireEvent.click(within(modalConfirm).getByTestId("confirm-reset-prototype-btn"));

      await waitFor(() => {
        expect(screen.queryByTestId("reset-prototype-modal")).not.toBeInTheDocument();
        expect(screen.getByTestId("dev-count-workflows")).toHaveTextContent("4");
        expect(screen.getByTestId("dev-count-reconciliations")).toHaveTextContent("1");
        expect(screen.getByTestId("sidebar-badge-runs")).toHaveTextContent("3");
      });

      // Visual preference preserved
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(true);
    } finally {
      createObjectURLSpy.mockRestore();
      revokeObjectURLSpy.mockRestore();
      anchorClickSpy.mockRestore();
    }
  }, 15_000);

  it("persists personal profile, real MFA disable/enroll flow and notification preferences via IVerticeApiClient across reload (LV-30 / LV-53)", async () => {
    const first = renderAppWithShell("/settings");

    const nameInput = await screen.findByTestId("profile-name-input");
    const jobInput = await screen.findByTestId("profile-job-title-input");
    expect(await screen.findByTestId("profile-mfa-status-badge")).toHaveTextContent(
      "Ativo na conta",
    );

    fireEvent.change(nameInput, { target: { value: "Ricardo Almeida Jr." } });
    fireEvent.change(jobInput, { target: { value: "Diretoria de Operações" } });
    fireEvent.click(screen.getByTestId("save-profile-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("profile-name-input")).toHaveValue("Ricardo Almeida Jr.");
    });

    // Disable MFA via contract method (requires TOTP or recovery code)
    fireEvent.click(screen.getByTestId("mfa-open-disable-btn"));
    fireEvent.change(await screen.findByTestId("mfa-disable-code-input"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByTestId("mfa-confirm-disable-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("profile-mfa-status-badge")).toHaveTextContent("Não configurado");
    });

    // Switch to Preferências & Notificações and toggle SLA email + daily digest
    fireEvent.click(screen.getByTestId("settings-nav-preferences"));
    const slaSwitch = await screen.findByTestId("notif-sla-email-switch");
    const digestSwitch = screen.getByTestId("notif-daily-digest-switch");
    expect(slaSwitch).toHaveAttribute("data-state", "checked");
    expect(digestSwitch).toHaveAttribute("data-state", "checked");

    fireEvent.click(slaSwitch);
    await waitFor(() => {
      expect(slaSwitch).toHaveAttribute("data-state", "unchecked");
    });

    fireEvent.click(digestSwitch);
    await waitFor(() => {
      expect(digestSwitch).toHaveAttribute("data-state", "unchecked");
    });

    // Must never write legacy direct localStorage keys
    expect(window.localStorage.getItem("vertice_user_profile_prefs")).toBeNull();
    expect(window.localStorage.getItem("vertice_notification_preferences")).toBeNull();

    // Simulate reload and verify persisted values come back from IVerticeApiClient
    first.unmount();
    renderAppWithShell("/settings");

    await waitFor(() => {
      expect(screen.getByTestId("profile-name-input")).toHaveValue("Ricardo Almeida Jr.");
      expect(screen.getByTestId("profile-job-title-input")).toHaveValue("Diretoria de Operações");
      expect(screen.getByTestId("profile-mfa-status-badge")).toHaveTextContent("Não configurado");
    });

    fireEvent.click(screen.getByTestId("settings-nav-preferences"));
    await waitFor(() => {
      expect(screen.getByTestId("notif-reconciliation-switch")).toHaveAttribute(
        "data-state",
        "checked",
      );
      expect(screen.getByTestId("notif-sla-email-switch")).toHaveAttribute(
        "data-state",
        "unchecked",
      );
      expect(screen.getByTestId("notif-daily-digest-switch")).toHaveAttribute(
        "data-state",
        "unchecked",
      );
    });
  }, 15_000);
});
