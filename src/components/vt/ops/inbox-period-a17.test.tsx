import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OperationsPage } from "@/routes/inbox";
import * as apiClientModule from "@/services/apiClient";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";
import type { IVerticeApiClient, OverviewFilter } from "@/types/verticeApi";

function renderInboxRoute() {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: OperationsPage,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div>Detalhe execução</div>,
  });
  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: () => <div>Uso e cotas</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([inboxRoute, runDetailRoute, billingRoute]),
    history: createMemoryHistory({ initialEntries: ["/inbox"] }),
  });

  return renderWithSession(<RouterProvider router={router} />);
}

describe("Período real em /inbox e honestidade condicional (A17)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("computeOverview calcula série temporal, KPIs e rótulo proporcionalmente ao intervalo [from..to]", async () => {
    const api = new MockVerticeApiClient(0);

    const range5d = await api.getOperationsOverview({
      from: "2026-11-10",
      to: "2026-11-14",
      tz: "America/Sao_Paulo",
    });
    const range15d = await api.getOperationsOverview({
      from: "2026-11-01",
      to: "2026-11-15",
      tz: "America/Sao_Paulo",
    });
    const range1d = await api.getOperationsOverview({
      from: "2026-11-15",
      to: "2026-11-15",
      tz: "America/Sao_Paulo",
    });

    expect(range5d.series).toHaveLength(5);
    expect(range5d.series[0]?.label).toBe("10/11");
    expect(range5d.series[4]?.label).toBe("14/11");
    expect(range5d.from).toBe("2026-11-10");
    expect(range5d.to).toBe("2026-11-14");
    expect(range5d.tz).toBe("America/Sao_Paulo");
    expect(range5d.range_label).toContain("5 dias");

    expect(range15d.series).toHaveLength(15);
    expect(range15d.series[0]?.label).toBe("01/11");
    expect(range15d.series[14]?.label).toBe("15/11");
    expect(range15d.range_label).toContain("15 dias");
    expect(range15d.eligible_runs.value).toBe(
      range15d.series.reduce((sum, pt) => sum + pt.current_runs, 0),
    );
    expect(range15d.eligible_runs.value).toBeGreaterThan(range5d.eligible_runs.value);
    expect(range15d.simulated_hours.value_tenths).toBeGreaterThan(
      range5d.simulated_hours.value_tenths,
    );

    expect(range1d.series).toHaveLength(24);
    expect(range1d.series[0]?.label).toBe("00h");
    expect(range1d.range_label).toContain("1 dia");
  });

  it("intervalo customizado em /inbox envia from/to/tz reais para getOperationsOverview e exibe dados demonstrativos em mock mode", async () => {
    const api = apiClientModule.getApiClient();
    const overviewSpy = vi.spyOn(api, "getOperationsOverview");

    renderInboxRoute();

    const trigger = await screen.findByTestId("date-range-picker-trigger");
    expect(screen.getByText(/dados demonstrativos/i)).toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.change(await screen.findByTestId("date-range-start-input"), {
      target: { value: "2026-11-01" },
    });
    fireEvent.change(screen.getByTestId("date-range-end-input"), {
      target: { value: "2026-11-15" },
    });
    fireEvent.click(screen.getByTestId("date-range-apply-btn"));

    await waitFor(() => {
      const matchingCall = overviewSpy.mock.calls.find(
        ([filter]: [OverviewFilter]) => filter.from === "2026-11-01" && filter.to === "2026-11-15",
      );
      expect(matchingCall).toBeDefined();
      expect(matchingCall?.[0].tz).toBeTruthy();
    });
  });

  it("não exibe 'dados demonstrativos' em /inbox quando isMockMode === false", async () => {
    const realMock = new MockVerticeApiClient(0);
    const nonMockProxy: IVerticeApiClient = new Proxy(realMock, {
      get(target, prop, receiver) {
        if (prop === "isMockMode") return false;
        const value = Reflect.get(target, prop, receiver);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    vi.spyOn(apiClientModule, "getApiClient").mockReturnValue(nonMockProxy);

    renderInboxRoute();

    await screen.findByTestId("date-range-picker-trigger");
    expect(screen.getByText(/Comparado aos 7 dias anteriores/i)).toBeInTheDocument();
    expect(screen.queryByText(/dados demonstrativos/i)).not.toBeInTheDocument();
  });
});
