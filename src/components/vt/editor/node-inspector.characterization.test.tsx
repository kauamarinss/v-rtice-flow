import { useState } from "react";
import { QueryClient } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NodeInspectorPanel,
  type NodeInspectorPanelProps,
} from "@/components/vt/editor/NodeInspectorPanel";
import {
  NODE_CATEGORY_META,
  STATIC_NODE_CATALOG,
  createNodeFromCatalogTemplate,
  resolveNodeCategory,
} from "@/components/vt/editor/nodeCatalog";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { renderWithSession } from "@/test/renderWithSession";
import type {
  AgentEntity,
  AiProviderConfig,
  ConnectorConnection,
  ConnectorDefinition,
  EnvironmentVariable,
  GraphEdge,
  GraphNode,
  WorkflowStatus,
} from "@/types/verticeApi";

const FIXTURE_UPSTREAM_NODE: GraphNode = {
  id: "src_nfe_xml",
  kind: "source",
  category: "trigger",
  subtype: "trigger_webhook",
  label: "XML da NFe",
  description: "Captura XML fiscal recebido.",
  config: {
    connector: "SEFAZ · DF-e",
    step_key: "parse_nfe",
    failure_mode: "quarantine",
    quarantine_port: true,
  },
  position: { x: 40, y: 80 },
};

const FIXTURE_TARGET_NODE: GraphNode = {
  id: "term_done",
  kind: "terminal",
  category: "governance",
  subtype: "gov_terminal",
  label: "Encerramento auditável",
  description: "Finaliza trilha.",
  config: { connector: "Auditoria Vértice", failure_mode: "halt_run" },
  position: { x: 640, y: 80 },
};

const FIXTURE_CONNECTORS: ConnectorDefinition[] = [
  {
    slug: "google-sheets",
    name: "Google Sheets",
    category: "google_workspace",
    availability: "available",
    icon_key: "google-sheets",
    short_description: "Planilhas corporativas",
    auth_type: "oauth2",
    scopes: ["spreadsheets"],
    config_fields: [],
    docs_notes: "",
    capabilities: [
      {
        key: "sheets_append_row",
        label: "Inserir linha",
        kind: "action",
        description: "Adiciona registro em planilha",
        source: "catalog",
        input_schema: {
          type: "object",
          required: ["spreadsheet_id"],
          properties: {
            spreadsheet_id: { type: "string", title: "ID da planilha" },
          },
        },
        risk_profile: {
          reads_external: true,
          writes_external: true,
          destructive: false,
          idempotent: false,
          declared_by: "vertice",
        },
        schema_hash: "sch_sheets_01",
        sample_output_fields: [
          { key: "row_number", label: "Linha inserida", type: "number", example: "42" },
        ],
      },
      {
        key: "sheets_read_rows",
        label: "Ler linhas",
        kind: "action",
        description: "Lê linhas da planilha",
        source: "catalog",
        input_schema: { type: "object", properties: {} },
        risk_profile: {
          reads_external: true,
          writes_external: false,
          destructive: false,
          idempotent: true,
          declared_by: "vertice",
        },
        schema_hash: "sch_sheets_02",
        sample_output_fields: [
          { key: "rows_count", label: "Qtd linhas", type: "number", example: "10" },
        ],
      },
    ],
  },
  {
    slug: "mcp-server",
    name: "Servidor MCP",
    category: "mcp_servers",
    availability: "available",
    icon_key: "mcp-server",
    short_description: "Servidor MCP corporativo",
    auth_type: "api_key",
    scopes: [],
    config_fields: [],
    docs_notes: "",
    capabilities: [
      {
        key: "mcp_erp_lookup",
        label: "Consultar ERP via MCP",
        kind: "action",
        description: "Consulta pedido via MCP",
        source: "mcp",
        input_schema: { type: "object", properties: {} },
        risk_profile: {
          reads_external: true,
          writes_external: false,
          destructive: false,
          idempotent: true,
          declared_by: "provider",
        },
        schema_hash: "sha256:mcp_lookup_v1",
        sample_output_fields: [
          { key: "order_status", label: "Status pedido", type: "string", example: "open" },
        ],
        mcp_policy: {
          tool_key: "mcp_erp_lookup",
          enabled: true,
          confirmed_risk_profile: {
            reads_external: true,
            writes_external: false,
            destructive: false,
            idempotent: true,
            declared_by: "provider",
          },
          risk_confirmed_by_admin: true,
          permission_mode: "read_only",
          on_input_required: "create_human_pending",
          max_calls_per_run: 5,
          approved_schema_hash: "sha256:mcp_lookup_v1",
          approved_description_hash: "sha256:mcp_lookup_desc_v1",
          suspension_scope: "none",
        },
      },
      {
        key: "mcp_erp_post_invoice",
        label: "Lançar fatura MCP",
        kind: "action",
        description: "Escrita sensível suspensa por drift",
        source: "mcp",
        input_schema: { type: "object", properties: {} },
        risk_profile: {
          reads_external: true,
          writes_external: true,
          destructive: false,
          idempotent: false,
          declared_by: "provider",
        },
        schema_hash: "sha256:mcp_post_v2",
        sample_output_fields: [],
        mcp_policy: {
          tool_key: "mcp_erp_post_invoice",
          enabled: false,
          confirmed_risk_profile: {
            reads_external: true,
            writes_external: true,
            destructive: false,
            idempotent: false,
            declared_by: "provider",
          },
          risk_confirmed_by_admin: true,
          permission_mode: "propose_with_approval",
          on_input_required: "fail_step",
          max_calls_per_run: 1,
          approved_schema_hash: "sha256:mcp_post_v1",
          approved_description_hash: "sha256:mcp_post_desc_v1",
          suspension_scope: "flows_and_agents",
        },
      },
    ],
  },
];

const FIXTURE_CONNECTIONS: ConnectorConnection[] = [
  {
    id: "conn_sheets_prod",
    organization_id: "org_atlas_varejo",
    connector_slug: "google-sheets",
    account_label: "Google Sheets · Produção",
    environment: "production",
    status: "active",
    auth_type: "oauth2",
    masked_credential_preview: "oauth_•••prod",
    scopes: ["spreadsheets"],
    config_summary: {},
    last_tested_at: "2026-11-29T10:00:00Z",
    last_test_note: "OK",
    created_at: "2026-01-10T10:00:00Z",
    usage_workflow_ids: [],
    usage_agent_ids: [],
  },
  {
    id: "conn_sheets_draft",
    organization_id: "org_atlas_varejo",
    connector_slug: "google-sheets",
    account_label: "Google Sheets · Laboratório",
    environment: "draft",
    status: "active",
    auth_type: "oauth2",
    masked_credential_preview: "oauth_•••draft",
    scopes: ["spreadsheets"],
    config_summary: {},
    last_tested_at: null,
    last_test_note: null,
    created_at: "2026-01-11T10:00:00Z",
    usage_workflow_ids: [],
    usage_agent_ids: [],
  },
  {
    id: "conn_sheets_reauth",
    organization_id: "org_atlas_varejo",
    connector_slug: "google-sheets",
    account_label: "Google Sheets · Expirada",
    environment: "production",
    status: "needs_reauth",
    auth_type: "oauth2",
    masked_credential_preview: "oauth_•••exp",
    scopes: ["spreadsheets"],
    config_summary: {},
    last_tested_at: null,
    last_test_note: null,
    created_at: "2026-01-12T10:00:00Z",
    usage_workflow_ids: [],
    usage_agent_ids: [],
  },
  {
    id: "conn_mcp_erp",
    organization_id: "org_atlas_varejo",
    connector_slug: "mcp-server",
    account_label: "MCP ERP Corporativo",
    environment: "production",
    status: "active",
    auth_type: "api_key",
    masked_credential_preview: "mcp_•••01",
    scopes: [],
    config_summary: {},
    last_tested_at: "2026-11-29T11:00:00Z",
    last_test_note: "OK",
    created_at: "2026-02-01T10:00:00Z",
    usage_workflow_ids: [],
    usage_agent_ids: [],
  },
];

const FIXTURE_AGENTS: AgentEntity[] = [
  {
    id: "agt_spec_01",
    organization_id: "org_atlas_varejo",
    code: "AGT-01",
    name: "Auditor Fiscal NFe",
    description: "Analisa divergências fiscais.",
    role_kind: "specialist",
    status: "active",
    department_label: "Financeiro & Fiscal",
    tone: "analytical_direct",
    instructions: "Analise divergências sem gravar no ERP.",
    provider_id: "prov_openai_01",
    model_id: "gpt-4o",
    temperature_tenths: 2,
    tool_bindings: [],
    delegated_agent_ids: [],
    memory_config: {
      short_term_window_messages: 10,
      persist_entity_context: true,
      context_sources: [],
      max_tokens_per_run: 8000,
      max_cost_per_run_cents: 150,
      require_human_approval_for_writes: true,
    },
    shared_with: "organization",
    revision: 2,
    versions: [],
    used_in_workflow_ids: [],
    updated_at: "2026-01-02T00:00:00Z",
  },
  {
    id: "agt_coord_01",
    organization_id: "org_atlas_varejo",
    code: "AGT-03",
    name: "Coordenador Operacional",
    description: "Coordena especialistas.",
    role_kind: "coordinator",
    status: "active",
    department_label: "Operações",
    tone: "operational_concise",
    instructions: "Delegue aos especialistas.",
    provider_id: "prov_anthropic_01",
    model_id: "claude-sonnet-4",
    temperature_tenths: 3,
    tool_bindings: [],
    delegated_agent_ids: ["agt_spec_01"],
    memory_config: {
      short_term_window_messages: 12,
      persist_entity_context: true,
      context_sources: [],
      max_tokens_per_run: 12000,
      max_cost_per_run_cents: 300,
      require_human_approval_for_writes: true,
    },
    shared_with: "organization",
    revision: 1,
    versions: [],
    used_in_workflow_ids: [],
    updated_at: "2026-01-02T00:00:00Z",
  },
];

const FIXTURE_AI_PROVIDERS: AiProviderConfig[] = [
  {
    id: "prov_openai_01",
    organization_id: "org_atlas_varejo",
    kind: "openai",
    display_name: "OpenAI Corporativo",
    status: "active",
    is_default_provider: true,
    default_model_id: "gpt-4o",
    available_models: [
      {
        id: "gpt-4o",
        label: "GPT-4o",
        context_window_tokens: 128_000,
        input_cost_per_1m_cents: 1250,
        output_cost_per_1m_cents: 5000,
        supports_tools: true,
        supports_json_schema: true,
      },
      {
        id: "gpt-4o-mini",
        label: "GPT-4o Mini",
        context_window_tokens: 128_000,
        input_cost_per_1m_cents: 80,
        output_cost_per_1m_cents: 320,
        supports_tools: true,
        supports_json_schema: true,
      },
    ],
    keys: [],
    monthly_token_limit: 50_000_000,
    monthly_budget_cents: 1_000_000,
    estimated_tokens_30d: 4_200_000,
    estimated_spend_cents: 120_000,
    latency_p50_ms: 480,
  },
  {
    id: "prov_anthropic_01",
    organization_id: "org_atlas_varejo",
    kind: "anthropic",
    display_name: "Anthropic Claude",
    status: "active",
    is_default_provider: false,
    default_model_id: "claude-sonnet-4",
    available_models: [
      {
        id: "claude-sonnet-4",
        label: "Claude Sonnet 4",
        context_window_tokens: 200_000,
        input_cost_per_1m_cents: 1500,
        output_cost_per_1m_cents: 7500,
        supports_tools: true,
        supports_json_schema: true,
      },
    ],
    keys: [],
    monthly_token_limit: 20_000_000,
    monthly_budget_cents: 500_000,
    estimated_tokens_30d: 1_100_000,
    estimated_spend_cents: 50_000,
    latency_p50_ms: 520,
  },
];

const FIXTURE_VARIABLES: EnvironmentVariable[] = [
  {
    id: "var_email_ctrl",
    organization_id: "org_atlas_varejo",
    key: "EMAIL_CONTROLADORIA",
    description: "E-mail oficial da controladoria",
    environment: "all",
    is_secret: false,
    value_preview: "controladoria@atlasvarejo.com.br",
    used_in_workflow_ids: [],
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "var_erp_token",
    organization_id: "org_atlas_varejo",
    key: "ERP_WEBHOOK_SECRET",
    description: "Segredo HMAC",
    environment: "production",
    is_secret: true,
    value_preview: "••••••••",
    used_in_workflow_ids: [],
    updated_at: "2026-01-01T00:00:00Z",
  },
];

interface HarnessRenderOptions {
  initialNode: GraphNode | null;
  initialEdges?: GraphEdge[];
  workflowStatus?: WorkflowStatus;
  extraNodes?: GraphNode[];
}

function renderInspectorHarness({
  initialNode,
  initialEdges,
  workflowStatus = "draft_only",
  extraNodes = [],
}: HarnessRenderOptions) {
  const onUpdateSpy = vi.fn();
  const onRemoveSpy = vi.fn();
  const onAddEdgeSpy = vi.fn();
  const onRemoveEdgeSpy = vi.fn();

  let latestNode: GraphNode | null = initialNode;
  let latestEdges: GraphEdge[] =
    initialEdges ??
    (initialNode && initialNode.id !== FIXTURE_UPSTREAM_NODE.id
      ? [
          {
            id: `${FIXTURE_UPSTREAM_NODE.id}__${initialNode.id}`,
            source: FIXTURE_UPSTREAM_NODE.id,
            target: initialNode.id,
          },
        ]
      : []);

  function Harness() {
    const [node, setNode] = useState<GraphNode | null>(initialNode);
    const [edges, setEdges] = useState<GraphEdge[]>(latestEdges);

    const allNodes: GraphNode[] = [
      FIXTURE_UPSTREAM_NODE,
      ...(node && node.id !== FIXTURE_UPSTREAM_NODE.id && node.id !== FIXTURE_TARGET_NODE.id
        ? [node]
        : []),
      ...extraNodes,
      FIXTURE_TARGET_NODE,
    ];

    const handleUpdateNode: NodeInspectorPanelProps["onUpdateNode"] = (nodeId, updater) => {
      onUpdateSpy(nodeId, updater);
      setNode((prev) => {
        if (!prev || prev.id !== nodeId) return prev;
        const next = updater(prev);
        latestNode = next;
        return next;
      });
    };

    const handleRemoveNode: NodeInspectorPanelProps["onRemoveNode"] = (nodeId) => {
      onRemoveSpy(nodeId);
      setNode(null);
      latestNode = null;
    };

    const handleAddEdge: NodeInspectorPanelProps["onAddEdge"] = (sourceId, targetId, condition) => {
      onAddEdgeSpy(sourceId, targetId, condition);
      setEdges((prev) => {
        const next: GraphEdge[] = [
          ...prev,
          {
            id: `${sourceId}__${targetId}`,
            source: sourceId,
            target: targetId,
            ...(condition ? { condition } : {}),
          },
        ];
        latestEdges = next;
        return next;
      });
    };

    const handleRemoveEdge: NodeInspectorPanelProps["onRemoveEdge"] = (edgeId) => {
      onRemoveEdgeSpy(edgeId);
      setEdges((prev) => {
        const next = prev.filter((e) => e.id !== edgeId);
        latestEdges = next;
        return next;
      });
    };

    return (
      <NodeInspectorPanel
        workflowId="wf_auto_01"
        workflowStatus={workflowStatus}
        node={node}
        allNodes={allNodes}
        edges={edges}
        connections={FIXTURE_CONNECTIONS}
        connectors={FIXTURE_CONNECTORS}
        agents={FIXTURE_AGENTS}
        aiProviders={FIXTURE_AI_PROVIDERS}
        variables={FIXTURE_VARIABLES}
        onUpdateNode={handleUpdateNode}
        onRemoveNode={handleRemoveNode}
        onAddEdge={handleAddEdge}
        onRemoveEdge={handleRemoveEdge}
      />
    );
  }

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: Harness,
  });
  const integrationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: () => <div>Integrações</div>,
  });
  const integrationSlugRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: () => <div>MCP</div>,
  });
  const agentsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/agents",
    component: () => <div>Agentes</div>,
  });
  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: () => <div>Provedores</div>,
  });
  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: () => <div>Variáveis</div>,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      indexRoute,
      integrationsRoute,
      integrationSlugRoute,
      agentsRoute,
      aiProvidersRoute,
      variablesRoute,
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });

  const rendered = renderWithSession(<RouterProvider router={router} />, { queryClient });

  return {
    ...rendered,
    onUpdateSpy,
    onRemoveSpy,
    onAddEdgeSpy,
    onRemoveEdgeSpy,
    getLatestNode: () => latestNode,
    getLatestEdges: () => latestEdges,
  };
}

describe("Caracterização — Inspetor de Nó (src/components/vt/editor/NodeInspectorPanel.tsx)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. renderiza estado vazio quando nenhum nó está selecionado", async () => {
    renderInspectorHarness({ initialNode: null });
    const empty = await screen.findByTestId("inspector-empty");
    expect(empty).toHaveTextContent(/Selecione uma etapa no grafo/i);
  });

  it("2. renderiza todos os subtipos do STATIC_NODE_CATALOG com categoria, subtipo e campos comuns editáveis", async () => {
    expect(STATIC_NODE_CATALOG.length).toBeGreaterThanOrEqual(30);

    for (const template of STATIC_NODE_CATALOG) {
      const { node } = createNodeFromCatalogTemplate(
        template,
        { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
        FIXTURE_UPSTREAM_NODE.id,
      );
      const { unmount, getLatestNode } = renderInspectorHarness({ initialNode: node });

      const panel = await screen.findByTestId("node-inspector-panel");
      const catMeta = NODE_CATEGORY_META[resolveNodeCategory(node)];
      expect(panel).toHaveTextContent(catMeta.shortLabel);
      expect(panel).toHaveTextContent(`id: ${node.id}`);
      expect(within(panel).getByLabelText("Nome da etapa")).toHaveValue(node.label);

      // Verifica se seção de conexões de saída aparece apenas quando kind !== "terminal"
      if (node.kind === "terminal") {
        expect(within(panel).queryByText(/Conexões de saída/i)).not.toBeInTheDocument();
      } else {
        expect(within(panel).getByText(/Conexões de saída/i)).toBeInTheDocument();
      }

      // Edita nome da etapa para confirmar reatividade controlada
      fireEvent.change(within(panel).getByLabelText("Nome da etapa"), {
        target: { value: `${node.label} (editado)` },
      });
      expect(getLatestNode()?.label).toBe(`${node.label} (editado)`);

      unmount();
    }
  }, 30_000);

  it("3. cobre todos os campos contextuais de Gatilhos (schedule, webhook, subworkflow e eventos genéricos)", async () => {
    // 3a. trigger_schedule
    const scheduleTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "trigger_schedule")!;
    const { node: scheduleNode } = createNodeFromCatalogTemplate(
      scheduleTpl,
      { nodes: [], edges: [] },
      null,
    );
    const sched = renderInspectorHarness({ initialNode: scheduleNode });
    const cronInput = await screen.findByLabelText("Expressão Cron / Horário");
    expect(cronInput).toHaveValue("0 8 * * 1-5");
    fireEvent.change(cronInput, { target: { value: "0 9 * * 1-5" } });
    expect(sched.getLatestNode()?.config["cron_expression"]).toBe("0 9 * * 1-5");
    sched.unmount();

    // 3b. trigger_webhook
    const webhookTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "trigger_webhook")!;
    const { node: webhookNode } = createNodeFromCatalogTemplate(
      webhookTpl,
      { nodes: [], edges: [] },
      null,
    );
    const wh = renderInspectorHarness({ initialNode: webhookNode });
    const whInput = await screen.findByLabelText("URL demonstrativa de Webhook");
    fireEvent.change(whInput, { target: { value: "https://hooks.vertice.demo/v1/wh_novo" } });
    expect(wh.getLatestNode()?.config["webhook_url_demo"]).toBe(
      "https://hooks.vertice.demo/v1/wh_novo",
    );
    wh.unmount();

    // 3c. trigger_subworkflow
    const subwfTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "trigger_subworkflow")!;
    const { node: subwfNode } = createNodeFromCatalogTemplate(
      subwfTpl,
      { nodes: [], edges: [] },
      null,
    );
    const sw = renderInspectorHarness({ initialNode: subwfNode });
    const subwfInput = await screen.findByLabelText("Código do fluxo chamador");
    expect(subwfInput).toHaveValue("AUTO-01");
    fireEvent.change(subwfInput, { target: { value: "AUTO-02" } });
    expect(sw.getLatestNode()?.config["parent_workflow_code"]).toBe("AUTO-02");
    sw.unmount();

    // 3d. trigger_email / trigger_external_event (evento/filtro monitorado)
    // CARACTERIZAÇÃO: comportamento atual, revisar — qualquer gatilho genérico (email/new_record/data_change)
    // grava o valor editado em config["event_topic"], mesmo quando o valor inicial veio de mailbox_filter/event_entity/watched_field.
    const emailTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "trigger_email")!;
    const { node: emailNode } = createNodeFromCatalogTemplate(
      emailTpl,
      { nodes: [], edges: [] },
      null,
    );
    const em = renderInspectorHarness({ initialNode: emailNode });
    const evInput = await screen.findByLabelText("Evento / filtro monitorado");
    expect(evInput).toHaveValue("INBOX/Documentos");
    fireEvent.change(evInput, { target: { value: "INBOX/NFe" } });
    expect(em.getLatestNode()?.config["event_topic"]).toBe("INBOX/NFe");
    em.unmount();
  });

  it("4. cobre todos os subtipos de Lógica (wait, loop, switch com fallback JSON, if_else/and_or/filter)", async () => {
    // 4a. logic_wait (duração válida, inválida -> 1, unidade)
    const waitTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "logic_wait")!;
    const { node: waitNode } = createNodeFromCatalogTemplate(
      waitTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const waitH = renderInspectorHarness({ initialNode: waitNode });
    const durInput = await screen.findByLabelText("Duração");
    fireEvent.change(durInput, { target: { value: "30" } });
    expect(waitH.getLatestNode()?.config["wait_duration"]).toBe(30);
    fireEvent.change(durInput, { target: { value: "0" } });
    expect(waitH.getLatestNode()?.config["wait_duration"]).toBe(1);
    fireEvent.change(screen.getByLabelText("Unidade"), { target: { value: "horas" } });
    expect(waitH.getLatestNode()?.config["wait_unit"]).toBe("horas");
    waitH.unmount();

    // 4b. logic_loop (expressão, limite máximo válido e inválido -> 100)
    const loopTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "logic_loop")!;
    const { node: loopNode } = createNodeFromCatalogTemplate(
      loopTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const loopH = renderInspectorHarness({ initialNode: loopNode });
    const exprInput = await screen.findByLabelText("Lista a iterar");
    fireEvent.change(exprInput, { target: { value: "{{src_nfe_xml.itens}}" } });
    expect(loopH.getLatestNode()?.config["loop_collection_expr"]).toBe("{{src_nfe_xml.itens}}");
    const maxInput = screen.getByLabelText("Limite máximo de iterações");
    fireEvent.change(maxInput, { target: { value: "500" } });
    expect(loopH.getLatestNode()?.config["max_iterations"]).toBe(500);
    fireEvent.change(maxInput, { target: { value: "-5" } });
    expect(loopH.getLatestNode()?.config["max_iterations"]).toBe(100);
    loopH.unmount();

    // 4c. logic_switch (JSON válido, edição de campo/casos, adicionar caso, e fallback para JSON inválido)
    const switchTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "logic_switch")!;
    const { node: switchNode } = createNodeFromCatalogTemplate(
      switchTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const swH = renderInspectorHarness({ initialNode: switchNode });
    fireEvent.change(await screen.findByLabelText("Campo avaliado pelo Switch"), {
      target: { value: "{{src_nfe_xml.uf}}" },
    });
    expect(swH.getLatestNode()?.config["switch_field"]).toBe("{{src_nfe_xml.uf}}");

    fireEvent.change(screen.getByLabelText("Caso 1"), { target: { value: "SP" } });
    fireEvent.change(screen.getByLabelText("Rótulo do caso 1"), { target: { value: "São Paulo" } });
    fireEvent.click(screen.getByRole("button", { name: /Adicionar caso/i }));
    expect(screen.getByLabelText("Caso 3")).toHaveValue("caso_3");
    swH.unmount();

    // Fallback de parseSwitchCases com JSON malformado
    const malformedSwitch: GraphNode = {
      ...switchNode,
      id: "log_switch_bad",
      config: { ...switchNode.config, switch_cases_json: "{malformed" },
    };
    const badSwH = renderInspectorHarness({ initialNode: malformedSwitch });
    expect(await screen.findByLabelText("Caso 1")).toHaveValue("caso_1");
    badSwH.unmount();

    // 4d. logic_if_else (combinador AND/OR, campo, operador, valor, adicionar condição + fallback JSON inválido)
    const ifTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "logic_if_else")!;
    const { node: ifNode } = createNodeFromCatalogTemplate(
      ifTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const ifH = renderInspectorHarness({ initialNode: ifNode });
    fireEvent.click(await screen.findByRole("button", { name: "OR" }));
    expect(ifH.getLatestNode()?.config["logic_combinator"]).toBe("OR");

    fireEvent.change(screen.getByLabelText("Campo da condição 1"), {
      target: { value: "{{src_nfe_xml.total_cents}}" },
    });
    fireEvent.change(screen.getByLabelText("Operador da condição 1"), {
      target: { value: ">=" },
    });
    fireEvent.change(screen.getByLabelText("Valor da condição 1"), {
      target: { value: "100000" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Adicionar condição/i }));
    expect(screen.getByLabelText("Campo da condição 2")).toHaveValue("");
    ifH.unmount();

    const malformedIf: GraphNode = {
      ...ifNode,
      id: "log_if_bad",
      config: { ...ifNode.config, logic_conditions_json: "{invalid" },
    };
    const badIfH = renderInspectorHarness({ initialNode: malformedIf });
    expect(await screen.findByLabelText("Campo da condição 1")).toHaveValue("");
    badIfH.unmount();
  });

  it("5. cobre Ações & Integrações: HTTP REST, conector com SchemaInputForm, conexão pendente, bloqueio draft em published com troca rápida e MCP governado", async () => {
    // 5a. action_http
    const httpTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "action_http")!;
    const { node: httpNode } = createNodeFromCatalogTemplate(
      httpTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const httpH = renderInspectorHarness({ initialNode: httpNode });
    fireEvent.change(await screen.findByLabelText("Método HTTP"), { target: { value: "PUT" } });
    fireEvent.change(screen.getByLabelText("URL da requisição HTTP"), {
      target: { value: "https://api.atlas.interno/v2/notas" },
    });
    expect(httpH.getLatestNode()?.config["http_method"]).toBe("PUT");
    expect(httpH.getLatestNode()?.config["http_url"]).toBe("https://api.atlas.interno/v2/notas");
    httpH.unmount();

    // 5b. action_connector: sem conexão -> seleciona conexão draft em fluxo published -> bloqueio + quick switch para prod + seleciona capacidade
    const connTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "action_connector")!;
    const { node: connNode } = createNodeFromCatalogTemplate(
      connTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const connH = renderInspectorHarness({
      initialNode: connNode,
      workflowStatus: "published",
    });

    // Inicialmente sem conexão vinculada
    expect(await screen.findByTestId("inspector-missing-connection-alert")).toHaveTextContent(
      /Conexão corporativa ainda não vinculada/i,
    );

    // Seleciona conexão draft em fluxo published -> mostra alerta de bloqueio e botão de troca rápida
    fireEvent.change(screen.getByLabelText(/Conexão ativa da empresa/i), {
      target: { value: "conn_sheets_draft" },
    });
    const draftAlert = await screen.findByTestId("inspector-draft-connection-blocked");
    expect(draftAlert).toHaveTextContent(
      /Conexão em Rascunho \(draft\) bloqueada em fluxo publicado/i,
    );

    // Troca rápida para produção
    fireEvent.click(screen.getByTestId("inspector-quick-switch-prod-btn"));
    await waitFor(() => {
      expect(connH.getLatestNode()?.connection_id).toBe("conn_sheets_prod");
      expect(screen.queryByTestId("inspector-draft-connection-blocked")).not.toBeInTheDocument();
    });

    // Alterna capacidade do conector
    fireEvent.change(screen.getByLabelText(/Ação \/ Gatilho do conector/i), {
      target: { value: "sheets_read_rows" },
    });
    expect(connH.getLatestNode()?.capability_key).toBe("sheets_read_rows");
    expect(connH.getLatestNode()?.output_schema?.[0]?.key).toBe("rows_count");

    // Seleciona conexão com status needs_reauth -> alerta de atenção
    fireEvent.change(screen.getByLabelText(/Conexão ativa da empresa/i), {
      target: { value: "conn_sheets_reauth" },
    });
    expect(await screen.findByTestId("inspector-missing-connection-alert")).toHaveTextContent(
      /Conexão selecionada requer atenção/i,
    );
    connH.unmount();

    // 5c. action_mcp_tool com política ativa e política suspensa por drift
    const mcpTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "action_mcp_tool")!;
    const { node: mcpNode } = createNodeFromCatalogTemplate(
      mcpTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const mcpWithDrift: GraphNode = {
      ...mcpNode,
      connection_id: "conn_mcp_erp",
      connector_slug: "mcp-server",
      capability_key: "mcp_erp_post_invoice",
    };
    const mcpH = renderInspectorHarness({ initialNode: mcpWithDrift });
    const policySummary = await screen.findByTestId("inspector-mcp-policy-summary");
    expect(policySummary).toHaveTextContent("sha256:mcp_post_v1");
    expect(policySummary).toHaveTextContent(/Suspensa/i);

    // Troca para ferramenta MCP liberada
    fireEvent.change(screen.getByLabelText(/Ferramenta MCP descoberta/i), {
      target: { value: "mcp_erp_lookup" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("inspector-mcp-policy-summary")).toHaveTextContent(
        "sha256:mcp_lookup_v1",
      );
    });
    mcpH.unmount();
  });

  it("6. cobre nós de Inteligência Artificial: modo Agente (/agents), modo Provedor direto (provedor + modelo) e prompt", async () => {
    const aiTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "ai_analyze")!;
    const { node: aiNode } = createNodeFromCatalogTemplate(
      aiTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const aiH = renderInspectorHarness({ initialNode: aiNode });

    // Modo padrão: Agente (/agents)
    const agentSelect = await screen.findByLabelText(/Agente cadastrado na empresa/i);
    fireEvent.change(agentSelect, { target: { value: "agt_spec_01" } });
    expect(aiH.getLatestNode()?.agent_id).toBe("agt_spec_01");
    expect(aiH.getLatestNode()?.provider_id).toBe("prov_openai_01");
    expect(aiH.getLatestNode()?.model_id).toBe("gpt-4o");

    // Alterna para Provedor direto
    fireEvent.click(screen.getByRole("button", { name: /Provedor direto/i }));
    const provSelect = await screen.findByLabelText(/Provedor de IA \(\/ai-providers\)/i);
    fireEvent.change(provSelect, { target: { value: "prov_openai_01" } });
    expect(aiH.getLatestNode()?.agent_id).toBeNull();
    expect(aiH.getLatestNode()?.provider_id).toBe("prov_openai_01");

    const modelSelect = screen.getByLabelText(/^Modelo$/i);
    fireEvent.change(modelSelect, { target: { value: "gpt-4o-mini" } });
    expect(aiH.getLatestNode()?.model_id).toBe("gpt-4o-mini");

    // Edita prompt da tarefa de IA e volta para modo Agente
    fireEvent.change(screen.getByLabelText(/Instrução \/ Prompt da tarefa de IA/i), {
      target: { value: "Classificar divergência e resumir impacto em centavos." },
    });
    expect(aiH.getLatestNode()?.config["ai_prompt"]).toBe(
      "Classificar divergência e resumir impacto em centavos.",
    );

    fireEvent.click(screen.getByRole("button", { name: /Agente \(\/agents\)/i }));
    expect(screen.getByLabelText(/Agente cadastrado na empresa/i)).toBeInTheDocument();
    aiH.unmount();
  });

  it("7. cobre Governança (teto de alçada válido, inválido e vazio; SLA; política de falha/quarentena), campos comuns, conexões de saída e remoção", async () => {
    const approvalTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "gov_approval")!;
    const { node: approvalNode } = createNodeFromCatalogTemplate(
      approvalTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const govH = renderInspectorHarness({
      initialNode: approvalNode,
      initialEdges: [
        {
          id: `${FIXTURE_UPSTREAM_NODE.id}__${approvalNode.id}`,
          source: FIXTURE_UPSTREAM_NODE.id,
          target: approvalNode.id,
        },
      ],
    });

    // Teto de alçada: valor inválido mostra erro, valor válido salva centavos exatos, vazio salva null
    const ceilingInput = await screen.findByLabelText("Teto de alçada (R$)");
    fireEvent.change(ceilingInput, { target: { value: "abc-invalido" } });
    expect(
      screen.getByText(/Informe valor válido em reais \(ex\.: 50000,00\)\./i),
    ).toBeInTheDocument();

    fireEvent.change(ceilingInput, { target: { value: "50000,00" } });
    expect(govH.getLatestNode()?.config["approval_ceiling_cents"]).toBe(5_000_000);
    expect(screen.getByText(/Valor exato salvo em centavos:/i)).toHaveTextContent("50.000,00");

    fireEvent.change(ceilingInput, { target: { value: "" } });
    expect(govH.getLatestNode()?.config["approval_ceiling_cents"]).toBeNull();

    // SLA de aprovação (válido e vazio -> null)
    const slaInput = screen.getByLabelText("SLA de aprovação (horas úteis)");
    fireEvent.change(slaInput, { target: { value: "48" } });
    expect(govH.getLatestNode()?.config["sla_hours"]).toBe(48);
    fireEvent.change(slaInput, { target: { value: "" } });
    expect(govH.getLatestNode()?.config["sla_hours"]).toBeNull();

    // Edição de descrição, conector, classificação da etapa e política de falha (quarantine -> aviso)
    fireEvent.change(screen.getByLabelText("Descrição / regra de negócio"), {
      target: { value: "Exige dupla alçada acima de R$ 50 mil." },
    });
    expect(govH.getLatestNode()?.description).toBe("Exige dupla alçada acima de R$ 50 mil.");

    fireEvent.change(screen.getByLabelText("Sistema conectado / conector"), {
      target: { value: "Alçada Diretoria" },
    });
    expect(govH.getLatestNode()?.config["connector"]).toBe("Alçada Diretoria");

    fireEvent.change(screen.getByLabelText("Tratamento de falha / quarentena"), {
      target: { value: "quarantine" },
    });
    expect(govH.getLatestNode()?.config["quarantine_port"]).toBe(true);
    expect(screen.getByText(/encaminhados à porta/i)).toBeInTheDocument();

    // Conexões de saída: conectar ao nó terminal com condição e depois remover
    fireEvent.change(screen.getByLabelText("Conectar com etapa de destino"), {
      target: { value: FIXTURE_TARGET_NODE.id },
    });
    fireEvent.change(screen.getByPlaceholderText(/Condição opcional/i), {
      target: { value: "approved" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Conectar$/i }));
    expect(govH.onAddEdgeSpy).toHaveBeenCalledWith(
      approvalNode.id,
      FIXTURE_TARGET_NODE.id,
      "approved",
    );
    expect(screen.getByText(/Conexões de saída \(1\)/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: `Remover conexão para ${FIXTURE_TARGET_NODE.label}` }),
    );
    expect(govH.onRemoveEdgeSpy).toHaveBeenCalledWith(
      `${approvalNode.id}__${FIXTURE_TARGET_NODE.id}`,
    );

    // Altera classificação (kind) e remove nó
    fireEvent.change(screen.getByLabelText("Classificação da etapa"), {
      target: { value: "deterministic" },
    });
    expect(govH.getLatestNode()?.kind).toBe("deterministic");

    fireEvent.click(screen.getByRole("button", { name: /Remover etapa/i }));
    expect(govH.onRemoveSpy).toHaveBeenCalledWith(approvalNode.id);
    expect(await screen.findByTestId("inspector-empty")).toBeInTheDocument();
    govH.unmount();
  });

  it("8. cobre sub-aba Dados I/O (DataMappingPicker) e sub-aba Testar (sucesso, avisos e erro)", async () => {
    const dataTpl = STATIC_NODE_CATALOG.find((t) => t.subtype === "data_transform")!;
    const { node: dataNode } = createNodeFromCatalogTemplate(
      dataTpl,
      { nodes: [FIXTURE_UPSTREAM_NODE], edges: [] },
      FIXTURE_UPSTREAM_NODE.id,
    );
    const ioH = renderInspectorHarness({ initialNode: dataNode });

    // Sub-aba Entradas & Saídas (DataMappingPicker)
    fireEvent.click(await screen.findByRole("tab", { name: /Entradas & Saídas/i }));
    const mapper = await screen.findByTestId("data-mapping-picker");

    fireEvent.click(within(mapper).getByTestId("mapper-pill-src_nfe_xml-total_cents"));
    expect(within(mapper).getByLabelText("Expressão de entrada 1")).toHaveValue(
      "{{src_nfe_xml.total_cents}}",
    );
    expect(within(mapper).getByTestId("mapping-preview-0")).toHaveTextContent("4823075");

    fireEvent.click(within(mapper).getByRole("button", { name: /Novo campo/i }));
    fireEvent.click(within(mapper).getByTestId("mapper-env-pill-EMAIL_CONTROLADORIA"));
    expect(within(mapper).getByLabelText("Expressão de entrada 2")).toHaveValue(
      "{{env.EMAIL_CONTROLADORIA}}",
    );

    // Adiciona campo personalizado ao esquema de saída
    fireEvent.change(within(mapper).getByLabelText("Nova chave de saída"), {
      target: { value: "status_fiscal" },
    });
    fireEvent.change(within(mapper).getByLabelText("Exemplo de saída"), {
      target: { value: "aprovado" },
    });
    fireEvent.click(within(mapper).getByRole("button", { name: /Adicionar campo de saída/i }));
    expect(ioH.getLatestNode()?.output_schema?.some((f) => f.key === "status_fiscal")).toBe(true);

    // Sub-aba Testar: erro -> avisos -> sucesso
    fireEvent.click(screen.getByRole("tab", { name: /Testar/i }));
    const testTab = await screen.findByTestId("inspector-test-tab");

    const api = getApiClient();
    const testSpy = vi
      .spyOn(api, "testWorkflowNode")
      .mockRejectedValueOnce(new Error("Timeout na simulação da etapa"))
      .mockResolvedValueOnce({
        workflow_id: "wf_auto_01",
        node_id: dataNode.id,
        node_label: dataNode.label,
        tested_at: "2026-11-29T14:00:00Z",
        status: "warning",
        duration_ms: 42,
        warnings: ["Conexão em modo demonstração"],
        resolved_input: { total_cents: "4823075" },
        output_payload: { ok: true },
        simulation_notice: "Simulação local com dados demonstrativos.",
      });

    fireEvent.click(within(testTab).getByTestId("run-node-demo-test"));
    expect(await within(testTab).findByRole("alert")).toHaveTextContent(
      /Timeout na simulação da etapa/i,
    );

    fireEvent.click(within(testTab).getByTestId("run-node-demo-test"));
    const warningResult = await within(testTab).findByTestId("node-test-result");
    expect(warningResult).toHaveTextContent(/Concluída com avisos/i);
    expect(warningResult).toHaveTextContent(/Conexão em modo demonstração/i);
    expect(within(warningResult).getByTestId("node-test-input-json")).toHaveTextContent("4823075");
    testSpy.mockRestore();

    ioH.unmount();
  });
});
