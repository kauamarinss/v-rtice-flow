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
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { renderErrorPage } from "@/lib/error-page";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { DEFAULT_RBAC_CEILING_CENTS } from "@/lib/team";
import { ROLE_DEMO_META } from "@/lib/tenant";
import { CEO_DEMO_EMAIL, CEO_DEMO_NAME, CEO_DEMO_PASSCODE } from "@/services/mock/demoCredentials";
import { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID } from "@/services/mock/tenants";
import { NotFoundComponent } from "@/routes/__root";
import { AiProvidersPage } from "@/routes/ai-providers";
import { BillingPage } from "@/routes/billing";
import { FlowEditorPage } from "@/routes/flows.$id";
import { FlowsPage } from "@/routes/flows.index";
import { RunsPage } from "@/routes/runs.index";
import { getApiClient, getPrototypeTools } from "@/services/apiClient";
import { VerticeApiError } from "@/types/verticeApi";

function renderFoundationApp(initialPath = "/flows/wf_auto_01") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => (
      <AppShell>
        <Outlet />
      </AppShell>
    ),
    notFoundComponent: NotFoundComponent,
  });

  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div data-testid="inbox-stub">Central</div>,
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
    component: () => <div data-testid="run-detail-stub">Execução</div>,
  });

  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: AiProvidersPage,
  });

  const billingRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/billing",
    component: BillingPage,
  });

  const routeTree = rootRoute.addChildren([
    inboxRoute,
    flowsRoute,
    flowDetailRoute,
    runsRoute,
    runDetailRoute,
    aiProvidersRoute,
    billingRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    defaultNotFoundComponent: NotFoundComponent,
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

describe("Etapa 16 — Fundação, CEO Kauã Marins, Proteção de Rascunho, Dados Consistentes e Fix I8", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    window.localStorage.removeItem("vertice_reduce_transparency");
    window.localStorage.removeItem("vertice_sidebar_collapsed");
  });

  it("blocks leaving /flows/$id with unsaved edits via opaque dialog and supports Stay vs Discard", async () => {
    const { router } = renderFoundationApp("/flows/wf_auto_01");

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

  it("unifies Operator approval ceiling (R$ 10.000,00), AI budget between /ai-providers and /billing, and pending runs between Sidebar and /runs", async () => {
    // 1. Operator approval ceiling single source of truth
    expect(ROLE_DEMO_META.operator.approvalCeilingCents).toBe(1_000_000);
    expect(DEFAULT_RBAC_CEILING_CENTS.operator).toBe(1_000_000);

    // 2. Service-level parity across all 3 seeded organizations
    const client = getApiClient();
    for (const orgId of [DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID]) {
      await client.switchOrganization(orgId);
      const [providers, usage] = await Promise.all([
        client.listAiProviders(),
        client.getOrganizationUsage(),
      ]);
      const activeBudgetSum = providers
        .filter((p) => p.status === "active" || p.status === "degraded")
        .reduce((acc, p) => acc + p.monthly_budget_cents, 0);
      const totalSpendSum = providers.reduce((acc, p) => acc + p.estimated_spend_cents, 0);

      expect(activeBudgetSum).toBe(usage.ai_budget_cents);
      expect(totalSpendSum).toBe(usage.ai_spend_cents);
    }

    // Reset back to default Atlas org
    await client.switchOrganization(DEFAULT_ORG_ID);

    // 3. UI parity: /ai-providers vs /billing and Sidebar /runs badge vs /runs KPI
    const { router } = renderFoundationApp("/ai-providers");

    await waitFor(
      () => {
        expect(screen.getByTestId("kpi-estimated-spend-30d")).toHaveTextContent("9.885,00");
        expect(screen.getByTestId("kpi-remaining-budget")).toHaveTextContent("15.000,00");
      },
      { timeout: 5000 },
    );

    // Navigate to /billing and confirm identical spend & budget
    await act(async () => {
      await router.navigate({ to: "/billing" });
    });
    const billingAiCard = await screen.findByTestId("billing-card-ai-budget", undefined, {
      timeout: 5000,
    });
    expect(billingAiCard).toHaveTextContent("9.885,00");
    expect(billingAiCard).toHaveTextContent("15.000,00");

    // Navigate to /runs and verify Sidebar badge matches KPI card ("3")
    await act(async () => {
      await router.navigate({ to: "/runs" });
    });
    const runsKpi = await screen.findByTestId("runs-kpi-active", undefined, { timeout: 5000 });
    const sidebarRunsBadge = await screen.findByTestId("sidebar-badge-runs");
    expect(runsKpi).toHaveTextContent("Execuções pendentes");
    expect(runsKpi).toHaveTextContent("3");
    expect(sidebarRunsBadge).toHaveTextContent("3");
  }, 15_000);

  it("Fix I8: links seeded workflow nodes to real connections and dynamically derives connection usage for workflows and agents", async () => {
    const client = getApiClient();

    // AUTO-01 has real SEFAZ/SAP/WMS/Slack node bindings and NO Google Sheets
    const auto01 = await client.getWorkflow("wf_auto_01");
    const auto01ConnIds = auto01.graph.nodes
      .map((n) => n.connection_id)
      .filter((id): id is string => Boolean(id));
    expect(auto01ConnIds).toContain("conn_atlas_sefaz_01");
    expect(auto01ConnIds).toContain("conn_atlas_sap_01");
    expect(auto01ConnIds).toContain("conn_atlas_wms_01");
    expect(auto01ConnIds).toContain("conn_atlas_slack_01");
    expect(auto01ConnIds).not.toContain("conn_atlas_sheets_01");

    // AUTO-03 links its TMS node to Google Sheets
    const auto03 = await client.getWorkflow("wf_auto_03");
    const tmsNode = auto03.graph.nodes.find((n) => n.id === "src_tms");
    expect(tmsNode?.connection_id).toBe("conn_atlas_sheets_01");
    expect(tmsNode?.connector_slug).toBe("google-sheets");

    // listConnections dynamically derives workflow + agent usage
    const connections = await client.listConnections();
    const sheets = connections.find((c) => c.id === "conn_atlas_sheets_01");
    expect(sheets).toBeDefined();
    expect(sheets?.usage_workflow_ids).toContain("wf_auto_03");
    expect(sheets?.usage_workflow_ids).not.toContain("wf_auto_01");
    expect(sheets?.usage_agent_ids).toContain("agt_atlas_02");
    expect(sheets?.usage_agent_ids).toContain("agt_atlas_03");

    // listConnectionUsage never mentions AUTO-01 for Google Sheets and includes AUTO-03 + agents
    const sheetsUsage = await client.listConnectionUsage("conn_atlas_sheets_01");
    expect(sheetsUsage.items.some((u) => u.workflow_code === "AUTO-01")).toBe(false);
    expect(sheetsUsage.items.some((u) => u.workflow_code === "AUTO-03")).toBe(true);
    expect(sheetsUsage.items.some((u) => u.source_kind === "agent")).toBe(true);

    // Dynamically adding a Google Sheets node to wf_auto_01 updates derived usage immediately
    await client.patchWorkflowDraft("wf_auto_01", {
      expected_revision: auto01.revision,
      ops: [
        {
          op: "add_node",
          node: {
            id: "act_sheets_log",
            label: "Registrar auditoria em Planilha",
            kind: "action",
            category: "action",
            config: { target: "google_sheets" },
            position: { x: 1120, y: 20 },
            connection_id: "conn_atlas_sheets_01",
            connector_slug: "google-sheets",
          },
        },
      ],
    });

    const updatedConnections = await client.listConnections();
    const updatedSheets = updatedConnections.find((c) => c.id === "conn_atlas_sheets_01");
    expect(updatedSheets?.usage_workflow_ids).toContain("wf_auto_01");
    const updatedUsage = await client.listConnectionUsage("conn_atlas_sheets_01");
    expect(updatedUsage.items.some((u) => u.workflow_code === "AUTO-01")).toBe(true);
  });

  it("validates CEO unlock passcode via IPrototypeTools and invite token lifecycle via IVerticeApiClient", async () => {
    const client = getApiClient();
    const proto = getPrototypeTools();

    await expect(proto.unlockCeoTestMode("senha-errada")).rejects.toThrow(VerticeApiError);

    const ceoSession = await proto.unlockCeoTestMode(CEO_DEMO_PASSCODE);
    expect(ceoSession.authenticated).toBe(true);
    if (!ceoSession.authenticated) throw new Error("Expected authenticated CEO session");
    expect(ceoSession.ceo_session_unlocked).toBe(true);
    expect(ceoSession.user.name).toBe(CEO_DEMO_NAME);
    expect(ceoSession.user.email).toBe(CEO_DEMO_EMAIL);
    expect(ceoSession.user.platform_role).toBe("super_admin");

    // Invite token resolution covers valid, invalid, expired and used
    const validReal = await client.resolveInviteToken("atlas-camila-2026");
    expect(validReal.status).toBe("valid");
    expect(validReal.invited_email).toBe("camila.nogueira@atlasvarejo.com.br");

    expect((await client.resolveInviteToken("token-invalido-999")).status).toBe("invalid");
    expect((await client.resolveInviteToken("token-expirado")).status).toBe("expired");
    expect((await client.resolveInviteToken("token-usado")).status).toBe("used");

    // Accepting real member invite marks token as used on subsequent lookup
    const acceptedSession = await client.acceptInvite("atlas-camila-2026", {
      name: "Camila Nogueira",
      email: "camila.nogueira@atlasvarejo.com.br",
      password: "Vertice2026",
    });
    expect(acceptedSession.authenticated).toBe(true);
    if (!acceptedSession.authenticated) throw new Error("Expected authenticated invite session");
    expect(acceptedSession.user.email).toBe("camila.nogueira@atlasvarejo.com.br");
    expect((await client.resolveInviteToken("atlas-camila-2026")).status).toBe("used");
  });

  it("renders PT-BR 404 NotFoundComponent and PT-BR renderErrorPage with Vértice identity", async () => {
    renderFoundationApp("/rota-inexistente-lv16");

    const notFound = await screen.findByTestId("not-found-page", undefined, { timeout: 5000 });
    expect(notFound).toHaveTextContent("Página não encontrada");
    expect(notFound).toHaveTextContent("Voltar para a Central de operações");
    expect(within(notFound).getByAltText("Vértice")).toHaveAttribute(
      "src",
      "/brand/vertice-horizontal-fundo-claro.svg",
    );

    const html = renderErrorPage();
    expect(html).toContain('lang="pt-BR"');
    expect(html).toContain("Não foi possível carregar esta página");
    expect(html).toContain("Tentar novamente");
    expect(html).toContain("/inbox");
  });
});
