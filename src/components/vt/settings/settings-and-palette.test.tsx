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

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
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

    const input = screen.getByRole("combobox", {
      name: /Buscar navegação, automações, execuções e ações/i,
    });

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
    expect(
      await screen.findByTestId("command-item-action-reduce-transparency"),
    ).toHaveAttribute("aria-selected", "true");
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
    expect(
      await screen.findByTestId("command-item-action-new-workflow"),
    ).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input3, { key: "Enter" });

    expect(
      await screen.findByRole("heading", { name: "Nova automação" }),
    ).toBeInTheDocument();
  });

  it("synchronizes 'Reduzir transparência' toggle between /settings and Sidebar and persists across reload", async () => {
    const first = renderAppWithShell("/settings");

    expect(await screen.findByTestId("settings-prototype-badge")).toHaveTextContent(
      "Modo Protótipo (Mocks Locais)",
    );

    // Verify all 4 sections use OpaqueSurface (never Liquid Glass)
    for (const testId of [
      "settings-section-appearance",
      "settings-section-governance",
      "settings-section-data",
      "settings-section-readiness",
    ]) {
      const section = screen.getByTestId(testId);
      expect(section.className).toContain("vt-surface-opaque");
      expect(section.className).not.toContain("vt-glass");
    }

    const settingsSwitch = screen.getByTestId("settings-reduce-transparency-switch");
    const sidebarSwitch = screen.getByTestId("sidebar-reduce-transparency-switch");

    expect(settingsSwitch).toHaveAttribute("data-state", "unchecked");
    expect(sidebarSwitch).toHaveAttribute("data-state", "unchecked");
    expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(false);

    // Toggle on in /settings -> syncs with Sidebar and HTML class
    fireEvent.click(settingsSwitch);
    await waitFor(() => {
      expect(settingsSwitch).toHaveAttribute("data-state", "checked");
      expect(sidebarSwitch).toHaveAttribute("data-state", "checked");
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(true);
    });
    expect(screen.getByTestId("settings-transparency-status")).toHaveTextContent(
      "Ativado · Superfícies sólidas",
    );

    // Simulate reload (F5)
    first.unmount();
    renderAppWithShell("/settings");

    await waitFor(() => {
      expect(screen.getByTestId("settings-reduce-transparency-switch")).toHaveAttribute(
        "data-state",
        "checked",
      );
      expect(screen.getByTestId("sidebar-reduce-transparency-switch")).toHaveAttribute(
        "data-state",
        "checked",
      );
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(true);
    });

    // Toggle off from Sidebar -> syncs back to /settings
    fireEvent.click(screen.getByTestId("sidebar-reduce-transparency-switch"));
    await waitFor(() => {
      expect(screen.getByTestId("settings-reduce-transparency-switch")).toHaveAttribute(
        "data-state",
        "unchecked",
      );
      expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(false);
    });
  });

  it("exports prototype JSON snapshot with mock_prototype: true and resets store via opaque confirmation modal", async () => {
    const createObjectURLSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:vertice-snapshot");
    const revokeObjectURLSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      // Mutate store before rendering /settings: create workflow + reconcile run_1040
      const api = new MockVerticeApiClient(0);
      await api.createWorkflow({
        origin: "blank_assistant",
        name: "Fluxo Temporário de Teste",
        department: "operacoes",
      });
      await api.reconcileExternalOp("ext_901", {
        action: "mark_already_committed",
        remote_ref: "SAP-DOC-99881",
        note: "Confirmado no extrato SAP para teste de reset.",
      });

      renderAppWithShell("/settings");

      // Wait for mutated live counters & Sidebar badges
      await waitFor(() => {
        expect(screen.getByTestId("settings-count-workflows")).toHaveTextContent("5");
        expect(screen.getByTestId("settings-count-reconciliations")).toHaveTextContent("0");
        expect(screen.getByTestId("sidebar-badge-runs")).toHaveTextContent("2");
      });

      // Enable reduce transparency to confirm reset preserves visual preference
      fireEvent.click(screen.getByTestId("settings-reduce-transparency-switch"));
      await waitFor(() => {
        expect(document.documentElement.classList.contains("vt-reduce-transparency")).toBe(true);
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
      expect(screen.getByTestId("settings-count-workflows")).toHaveTextContent("5");

      // 3. Reopen and confirm reset -> restores official seed and updates Sidebar badges immediately
      fireEvent.click(screen.getByTestId("open-reset-prototype-modal-btn"));
      const modalConfirm = await screen.findByTestId("reset-prototype-modal");
      fireEvent.click(within(modalConfirm).getByTestId("confirm-reset-prototype-btn"));

      await waitFor(() => {
        expect(screen.queryByTestId("reset-prototype-modal")).not.toBeInTheDocument();
        expect(screen.getByTestId("settings-count-workflows")).toHaveTextContent("4");
        expect(screen.getByTestId("settings-count-reconciliations")).toHaveTextContent("1");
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
});
