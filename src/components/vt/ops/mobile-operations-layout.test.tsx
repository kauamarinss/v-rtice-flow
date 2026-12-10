import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { OperationsPage } from "@/routes/inbox";
import { RunsPage } from "@/routes/runs.index";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    writable: true,
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => {
      const maxMatch = /\(max-width:\s*(\d+)px\)/.exec(query);
      const minMatch = /\(min-width:\s*(\d+)px\)/.exec(query);
      let matches = false;
      if (maxMatch) {
        matches = width <= Number.parseInt(maxMatch[1]!, 10);
      } else if (minMatch) {
        matches = width >= Number.parseInt(minMatch[1]!, 10);
      }
      return {
        matches,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    },
  });
  window.dispatchEvent(new Event("resize"));
}

function renderMobileOpsRouter(initialPath: string) {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: OperationsPage,
  });

  const runsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs",
    component: RunsPage,
  });

  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div data-testid="run-detail-stub">Detalhe da execução</div>,
  });

  const flowsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="flows-stub">Automações</div>,
  });

  const flowDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows/$id",
    component: () => <div data-testid="flow-detail-stub">Editor</div>,
  });

  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <div data-testid="billing-stub">Uso e cotas</div>,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    runsIndexRoute,
    runDetailRoute,
    flowsIndexRoute,
    flowDetailRoute,
    billingRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />),
  };
}

describe("Operações — Layout Mobile de Tabelas e Drawer de Aprovação", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    setViewportWidth(1280);
  });

  afterEach(() => {
    setViewportWidth(1280);
  });

  it("renders VtDataTable in vertical cards on mobile viewport (375px) for /inbox and /runs", async () => {
    setViewportWidth(375);

    const inboxView = renderMobileOpsRouter("/inbox");
    const inboxCards = await screen.findByTestId("inbox-queue-cards");
    expect(inboxCards).toBeInTheDocument();
    expect(screen.queryByTestId("inbox-queue-table")).not.toBeInTheDocument();
    // Contentor de cartões mobile em fluxo vertical normal (flex-col), sem sobreposição/posicionamento absoluto
    expect(inboxCards.className).toContain("flex-col");
    const inboxItems = within(inboxCards).getAllByRole("listitem");
    expect(inboxItems.length).toBeGreaterThan(0);
    for (const card of inboxItems) {
      expect(card.className).toContain("relative");
      expect(card.className).toContain("h-auto");
      expect(card.className).not.toContain("absolute");
      expect(card.className).not.toContain("h-14");
    }

    // Barra de filtros mobile de /inbox em flex-wrap com botões whitespace-nowrap shrink-0
    const inboxFilterList = screen.getByRole("tablist", { name: "Filtrar fila" });
    expect(inboxFilterList.className).toContain("flex-wrap");
    for (const tab of within(inboxFilterList).getAllByRole("tab")) {
      expect(tab.className).toContain("whitespace-nowrap");
      expect(tab.className).toContain("shrink-0");
    }

    inboxView.unmount();

    renderMobileOpsRouter("/runs");
    const runsCards = await screen.findByTestId("runs-list-cards");
    expect(runsCards).toBeInTheDocument();
    expect(screen.queryByTestId("runs-list-table")).not.toBeInTheDocument();
    expect(runsCards.className).toContain("flex-col");
    const runsItems = within(runsCards).getAllByRole("listitem");
    expect(runsItems.length).toBeGreaterThan(0);
    for (const card of runsItems) {
      expect(card.className).toContain("relative");
      expect(card.className).toContain("h-auto");
      expect(card.className).not.toContain("absolute");
    }

    const runsFilterList = screen.getByRole("tablist", { name: "Filtrar por status operacional" });
    expect(runsFilterList.className).toContain("flex-wrap");
    for (const tab of within(runsFilterList).getAllByRole("tab")) {
      expect(tab.className).toContain("whitespace-nowrap");
      expect(tab.className).toContain("shrink-0");
    }
  }, 15_000);

  it("renders compact mobile footer (< 640px) and item cards inside BatchApprovalDrawer", async () => {
    setViewportWidth(375);

    renderWithSession(<BatchApprovalDrawer approvalId="apr_501" open onOpenChange={() => {}} />);

    // Itens do lote renderizados em cartões verticais (sem tabela horizontal larga)
    const itemsCards = await screen.findByTestId("batch-approval-items-cards");
    expect(itemsCards).toBeInTheDocument();
    expect(screen.queryByTestId("batch-approval-items-table")).not.toBeInTheDocument();

    // Rodapé compacto com 1 botão primário + menu "Mais ações"
    const mobileFooter = await screen.findByTestId("batch-approval-mobile-footer");
    expect(
      within(mobileFooter).getByRole("button", { name: /Confirmar aprovação/i }),
    ).toBeInTheDocument();

    // Abre menu compacto "Mais ações" e verifica opção "Rejeitar lote"
    const moreBtn = within(mobileFooter).getByTestId("batch-approval-more-actions-btn");
    fireEvent.click(moreBtn);
    expect(await screen.findByTestId("batch-approval-mobile-reject-item")).toHaveTextContent(
      /Rejeitar lote/i,
    );
  }, 15_000);
});
