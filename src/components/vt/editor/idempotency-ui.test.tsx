import { QueryClient } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidIdempotencyKey } from "@/domain/idempotency";
import { useIdempotencyKey } from "@/hooks/useIdempotencyKey";
import { FlowEditorPage } from "@/routes/flows.$id";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";

function renderEditorRoute(workflowId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div>Flows</div>,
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
    component: () => <div>Runs</div>,
  });
  const runDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/runs/$id",
    component: () => <div>Run Detail</div>,
  });

  const routeTree = rootRoute.addChildren([flowsRoute, flowDetailRoute, runsRoute, runDetailRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/flows/${workflowId}`] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />, { queryClient }),
  };
}

describe("useIdempotencyKey e idempotência por intenção na UI (LV-51 / A02)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  afterEach(async () => {
    await getPrototypeTools().setMockFailureMode(null);
    vi.restoreAllMocks();
    resetApiClientForTests();
  });

  it("useIdempotencyKey cria chave na primeira submissão, mantém em retries e descarta em reset()", () => {
    const { result } = renderHook(() => useIdempotencyKey());

    const k1 = result.current.key();
    const k2 = result.current.key();
    expect(isValidIdempotencyKey(k1)).toBe(true);
    expect(k2).toBe(k1);

    act(() => {
      result.current.reset();
    });

    const k3 = result.current.key();
    expect(isValidIdempotencyKey(k3)).toBe(true);
    expect(k3).not.toBe(k1);
  });

  it("clique duplo em 'Simular execução' gera apenas 1 execução no mock", async () => {
    const api = getApiClient();
    const before = await api.listRuns();
    const startRunSpy = vi.spyOn(api, "startRun");

    renderEditorRoute("wf_auto_01");
    await screen.findByTestId("graph-node-src_nfe_xml");

    const simulateBtn = screen.getByRole("button", { name: /Simular execução/i });
    // Clique duplo síncrono antes do re-render desabilitar o botão
    fireEvent.click(simulateBtn);
    fireEvent.click(simulateBtn);

    await screen.findByTestId("simulation-result-banner");

    await waitFor(async () => {
      const after = await api.listRuns();
      expect(after.total).toBe(before.total + 1);
    });

    // Se duas chamadas chegaram ao adaptador, ambas carregaram exatamente a mesma chave
    expect(startRunSpy.mock.calls.length).toBeGreaterThanOrEqual(1);
    const keysUsed = new Set(startRunSpy.mock.calls.map(([req]) => req.idempotency_key));
    expect(keysUsed.size).toBe(1);
  });

  it("nova tentativa após falha 500 injetada reaproveita a mesma chave e gera nova chave após sucesso", async () => {
    const api = getApiClient();
    const before = await api.listRuns();
    const startRunSpy = vi.spyOn(api, "startRun");

    renderEditorRoute("wf_auto_01");
    await screen.findByTestId("graph-node-src_nfe_xml");

    const simulateBtn = screen.getByRole("button", { name: /Simular execução/i });

    // 1. Injeta falha 500 antes da primeira tentativa
    await getPrototypeTools().setMockFailureMode({
      method: "startRun",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Falha 500 transitória",
    });

    fireEvent.click(simulateBtn);

    await waitFor(() => {
      expect(startRunSpy).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(simulateBtn).not.toBeDisabled();
    });
    expect(screen.queryByTestId("simulation-result-banner")).not.toBeInTheDocument();

    const firstAttemptKey = startRunSpy.mock.calls[0]![0].idempotency_key;
    expect(isValidIdempotencyKey(firstAttemptKey)).toBe(true);

    // 2. Remove falha e tenta novamente -> DEVE reutilizar a mesma chave
    await getPrototypeTools().setMockFailureMode(null);
    fireEvent.click(simulateBtn);

    await screen.findByTestId("simulation-result-banner");
    await waitFor(() => {
      expect(startRunSpy).toHaveBeenCalledTimes(2);
    });

    const retryKey = startRunSpy.mock.calls[1]![0].idempotency_key;
    expect(retryKey).toBe(firstAttemptKey);
    expect((await api.listRuns()).total).toBe(before.total + 1);

    // 3. Nova submissão após sucesso -> DEVE gerar uma nova chave e criar 2ª execução
    fireEvent.click(simulateBtn);

    await waitFor(() => {
      expect(startRunSpy).toHaveBeenCalledTimes(3);
    });
    await waitFor(async () => {
      expect((await api.listRuns()).total).toBe(before.total + 2);
    });

    const nextIntentKey = startRunSpy.mock.calls[2]![0].idempotency_key;
    expect(isValidIdempotencyKey(nextIntentKey)).toBe(true);
    expect(nextIntentKey).not.toBe(firstAttemptKey);
  });
});
