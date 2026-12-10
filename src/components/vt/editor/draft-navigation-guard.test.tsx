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
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { FlowEditorPage } from "@/routes/flows.$id";
import { FlowsPage } from "@/routes/flows.index";

function renderFlowEditorGuardApp(initialPath = "/flows/wf_auto_01") {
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

  const routeTree = rootRoute.addChildren([flowsRoute, flowDetailRoute]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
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

describe("Editor de Fluxos — Proteção contra Saída com Rascunho Não Salvo", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
  });

  it("blocks leaving /flows/$id with unsaved edits via opaque dialog and supports Stay vs Discard", async () => {
    const { router } = renderFlowEditorGuardApp("/flows/wf_auto_01");

    const canvas = await screen.findByTestId("hybrid-graph-canvas", undefined, { timeout: 5000 });
    fireEvent.click(within(canvas).getByTestId("graph-node-src_nfe_xml"));
    const stepNameInput = await screen.findByLabelText("Nome da etapa");
    fireEvent.change(stepNameInput, {
      target: { value: "Ler XML NF-e — Edição não salva" },
    });
    expect(await screen.findByTestId("unsaved-changes-badge")).toBeInTheDocument();

    // Attempt to leave by clicking Automações in the sidebar
    const flowsNavLink = screen.getByTestId("sidebar-nav-flows");
    fireEvent.click(flowsNavLink);

    const dialog = await screen.findByTestId("unsaved-changes-dialog");
    expect(dialog).toHaveTextContent("Descartar alterações não salvas?");

    // Stay on editor
    fireEvent.click(screen.getByTestId("unsaved-stay-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("unsaved-changes-dialog")).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/flows/wf_auto_01");
    });

    // Attempt again and discard
    fireEvent.click(flowsNavLink);
    expect(await screen.findByTestId("unsaved-changes-dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("unsaved-discard-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/flows");
    });
  }, 15_000);
});
