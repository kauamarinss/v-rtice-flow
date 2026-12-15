import { describe, expect, it } from "vitest";
import {
  INVALID_APPROVAL_CEILING_MESSAGE,
  applyAgentSelection,
  applyCapabilitySelection,
  applyConnectionSelection,
  applyDirectProviderSelection,
  buildFailureModeConfigPatch,
  filterSelectableConnections,
  findCompatibleProductionConnections,
  formatCentsForInput,
  getConnectableTargetNodes,
  getOutgoingEdges,
  isDraftConnectionBlockedInPublished,
  isMcpActionNode,
  isMcpFlowBlockedByDrift,
  parseApprovalSlaHours,
  parseBrlInputToCents,
  parseLogicConditions,
  parsePositiveIntOrFallback,
  parseSwitchCases,
  resolveAvailableCapabilities,
  resolveInitialAiMode,
  resolveInspectorHeaderBrand,
  resolveLogicCombinator,
  resolveSelectedAiProvider,
  resolveSelectedMcpPolicy,
  resolveTriggerEventFilterValue,
  resolveTriggerWebhookUrl,
  validateApprovalCeilingInput,
} from "@/domain/nodeInspector";
import type {
  AgentEntity,
  AiProviderConfig,
  ConnectorCapability,
  ConnectorConnection,
  ConnectorDefinition,
  GraphEdge,
  GraphNode,
  McpToolPolicy,
} from "@/types/verticeApi";

function makeNode(overrides: Partial<GraphNode> = {}): GraphNode {
  return {
    id: "node_1",
    kind: "action",
    category: "action",
    subtype: "action_connector",
    label: "Etapa teste",
    config: {},
    position: { x: 0, y: 0 },
    ...overrides,
  };
}

const CAP_ACTION: ConnectorCapability = {
  key: "sheets_append_row",
  label: "Inserir linha",
  kind: "action",
  description: "Adiciona registro",
  source: "catalog",
  input_schema: { type: "object", properties: {} },
  risk_profile: {
    reads_external: true,
    writes_external: true,
    destructive: false,
    idempotent: false,
    declared_by: "vertice",
  },
  schema_hash: "sch_01",
  sample_output_fields: [{ key: "row_number", label: "Linha", type: "number", example: "10" }],
};

const POLICY_ENABLED: McpToolPolicy = {
  tool_key: "mcp_read",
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
  approved_schema_hash: "sha256:read_v1",
  approved_description_hash: "sha256:desc_v1",
  suspension_scope: "none",
};

const POLICY_DRIFT_SUSPENDED: McpToolPolicy = {
  ...POLICY_ENABLED,
  tool_key: "mcp_write",
  enabled: false,
  permission_mode: "propose_with_approval",
  suspension_scope: "flows_and_agents",
};

const CONN_SHEETS_DRAFT: ConnectorConnection = {
  id: "conn_draft",
  organization_id: "org_1",
  connector_slug: "google-sheets",
  account_label: "Sheets Lab",
  environment: "draft",
  status: "active",
  auth_type: "oauth2",
  masked_credential_preview: "•••",
  scopes: [],
  config_summary: {},
  last_tested_at: null,
  last_test_note: null,
  created_at: "2026-01-01T00:00:00Z",
  usage_workflow_ids: [],
  usage_agent_ids: [],
};

const CONN_SHEETS_PROD: ConnectorConnection = {
  ...CONN_SHEETS_DRAFT,
  id: "conn_prod",
  account_label: "Sheets Prod",
  environment: "production",
  status: "active",
};

const CONN_SHEETS_PROD_EXPIRED: ConnectorConnection = {
  ...CONN_SHEETS_PROD,
  id: "conn_prod_exp",
  status: "needs_reauth",
};

const CONN_MCP: ConnectorConnection = {
  ...CONN_SHEETS_PROD,
  id: "conn_mcp",
  connector_slug: "mcp-server",
  account_label: "MCP ERP",
  mcp_metadata: {
    endpoint_url: "https://mcp.internal/sse",
    transport: "streamable_http",
    auth_method: "secret_ref",
    server_name: "MCP ERP",
    server_version: "1.0.0",
    protocol_version: "2025-03-26",
    resources_count: 2,
    data_classification: "internal_business",
    allows_fiscal_pii: false,
    discovered_at: "2026-01-01T00:00:00Z",
    tool_policies: {
      mcp_read: POLICY_ENABLED,
      mcp_write: POLICY_DRIFT_SUSPENDED,
    },
  },
};

const DEF_SHEETS: ConnectorDefinition = {
  slug: "google-sheets",
  name: "Google Sheets",
  category: "google_workspace",
  availability: "available",
  icon_key: "google-sheets",
  short_description: "Planilhas",
  auth_type: "oauth2",
  scopes: [],
  config_fields: [],
  docs_notes: "",
  capabilities: [CAP_ACTION],
};

const PROVIDERS: AiProviderConfig[] = [
  {
    id: "prov_openai",
    organization_id: "org_1",
    kind: "openai",
    display_name: "OpenAI",
    status: "active",
    is_default_provider: true,
    default_model_id: "gpt-4o",
    available_models: [],
    keys: [],
    monthly_token_limit: 1_000_000,
    monthly_budget_cents: 100_000,
    estimated_tokens_30d: 0,
    estimated_spend_cents: 0,
    latency_p50_ms: 400,
  },
  {
    id: "prov_anthropic",
    organization_id: "org_1",
    kind: "anthropic",
    display_name: "Anthropic",
    status: "active",
    is_default_provider: false,
    default_model_id: "claude-sonnet-4",
    available_models: [],
    keys: [],
    monthly_token_limit: 1_000_000,
    monthly_budget_cents: 100_000,
    estimated_tokens_30d: 0,
    estimated_spend_cents: 0,
    latency_p50_ms: 450,
  },
];

const AGENTS: AgentEntity[] = [
  {
    id: "agt_1",
    organization_id: "org_1",
    code: "AGT-01",
    name: "Auditor Fiscal",
    description: "",
    role_kind: "specialist",
    status: "active",
    department_label: "Fiscal",
    tone: "analytical_direct",
    instructions: "",
    provider_id: "prov_anthropic",
    model_id: "claude-sonnet-4",
    temperature_tenths: 2,
    tool_bindings: [],
    delegated_agent_ids: [],
    memory_config: {
      short_term_window_messages: 10,
      persist_entity_context: false,
      context_sources: [],
      max_tokens_per_run: 4000,
      max_cost_per_run_cents: 100,
      require_human_approval_for_writes: true,
    },
    shared_with: "organization",
    revision: 1,
    versions: [],
    used_in_workflow_ids: [],
    updated_at: "2026-01-01T00:00:00Z",
  },
];

describe("nodeInspector domain rules", () => {
  describe("BRL monetary & approval governance rules", () => {
    it("converte strings BRL para centavos inteiros exatos sem float", () => {
      expect(parseBrlInputToCents("50000,00")).toBe(5_000_000);
      expect(parseBrlInputToCents("R$ 15.000,50")).toBe(1_500_050);
      expect(parseBrlInputToCents("15.000")).toBe(1_500_000);
      expect(parseBrlInputToCents("1500.25")).toBe(150_025);
      expect(parseBrlInputToCents("   ")).toBeNull();
      expect(parseBrlInputToCents("abc")).toBeNull();
      expect(parseBrlInputToCents("10,123")).toBeNull();
    });

    it("formata centavos inteiros para entrada editável pt-BR", () => {
      expect(formatCentsForInput(5_000_000)).toBe("50000,00");
      expect(formatCentsForInput(0)).toBe("0,00");
      expect(formatCentsForInput(-125)).toBe("-1,25");
      expect(formatCentsForInput(null)).toBe("");
      expect(formatCentsForInput(12.34)).toBe("");
    });

    it("valida teto de alçada humana (vazio -> null, válido -> centavos, inválido -> erro)", () => {
      expect(validateApprovalCeilingInput("")).toEqual({ ok: true, cents: null });
      expect(validateApprovalCeilingInput("   ")).toEqual({ ok: true, cents: null });
      expect(validateApprovalCeilingInput("50.000,00")).toEqual({ ok: true, cents: 5_000_000 });
      expect(validateApprovalCeilingInput("valor-invalido")).toEqual({
        ok: false,
        error: INVALID_APPROVAL_CEILING_MESSAGE,
      });
    });

    it("interpreta SLA de aprovação e inteiros positivos com fallback", () => {
      expect(parseApprovalSlaHours("48")).toBe(48);
      expect(parseApprovalSlaHours("0")).toBeNull();
      expect(parseApprovalSlaHours("-4")).toBeNull();
      expect(parseApprovalSlaHours("")).toBeNull();

      expect(parsePositiveIntOrFallback("30", 1)).toBe(30);
      expect(parsePositiveIntOrFallback("0", 1)).toBe(1);
      expect(parsePositiveIntOrFallback("-5", 100)).toBe(100);
      expect(parsePositiveIntOrFallback("abc", 100)).toBe(100);
    });

    it("sincroniza failure_mode e quarantine_port no config do nó", () => {
      expect(buildFailureModeConfigPatch({ connector: "ERP" }, "quarantine")).toEqual({
        connector: "ERP",
        failure_mode: "quarantine",
        quarantine_port: true,
      });
      expect(buildFailureModeConfigPatch({ quarantine_port: true }, "halt_run")).toEqual({
        failure_mode: "halt_run",
        quarantine_port: false,
      });
    });
  });

  describe("Logic node rules", () => {
    it("desserializa logic_conditions_json com saneamento e fallback", () => {
      expect(parseLogicConditions(undefined)).toEqual([{ field: "", operator: "==", value: "" }]);
      expect(parseLogicConditions("{invalid")).toEqual([{ field: "", operator: "==", value: "" }]);
      expect(parseLogicConditions("[]")).toEqual([{ field: "", operator: "==", value: "" }]);
      expect(
        parseLogicConditions(
          JSON.stringify([{ field: "{{a.b}}", operator: ">=", value: "10" }, { field: 123 }]),
        ),
      ).toEqual([
        { field: "{{a.b}}", operator: ">=", value: "10" },
        { field: "", operator: "==", value: "" },
      ]);
    });

    it("desserializa switch_cases_json com saneamento e fallback", () => {
      expect(parseSwitchCases(null)).toEqual([{ match: "caso_1", label: "Ramo 1" }]);
      expect(parseSwitchCases("{bad")).toEqual([{ match: "caso_1", label: "Ramo 1" }]);
      expect(
        parseSwitchCases(JSON.stringify([{ match: "SP", label: "São Paulo" }, { match: 42 }])),
      ).toEqual([
        { match: "SP", label: "São Paulo" },
        { match: "", label: "" },
      ]);
    });

    it("resolve combinador lógico AND/OR", () => {
      expect(resolveLogicCombinator("OR")).toBe("OR");
      expect(resolveLogicCombinator("AND")).toBe("AND");
      expect(resolveLogicCombinator(undefined)).toBe("AND");
    });
  });

  describe("Action, Integration & MCP governance rules", () => {
    it("identifica nós MCP e filtra conexões elegíveis", () => {
      const mcpNode = makeNode({ subtype: "action_mcp_tool" });
      const normalNode = makeNode({ subtype: "action_connector" });

      expect(isMcpActionNode(mcpNode, null)).toBe(true);
      expect(isMcpActionNode(normalNode, "mcp-server")).toBe(true);
      expect(isMcpActionNode(normalNode, "google-sheets")).toBe(false);

      const allConns = [CONN_SHEETS_DRAFT, CONN_SHEETS_PROD, CONN_MCP];
      expect(filterSelectableConnections(allConns, true).map((c) => c.id)).toEqual(["conn_mcp"]);
      expect(filterSelectableConnections(allConns, false)).toHaveLength(3);
    });

    it("filtra capacidades MCP habilitadas preservando a ferramenta atualmente selecionada", () => {
      const mcpCaps: ConnectorCapability[] = [
        { ...CAP_ACTION, key: "mcp_read", source: "mcp" },
        { ...CAP_ACTION, key: "mcp_write", source: "mcp" },
      ];

      const withoutCurrent = resolveAvailableCapabilities({
        isMcpNode: true,
        perConnectionCapabilities: mcpCaps,
        selectedConnection: CONN_MCP,
        currentCapabilityKey: null,
      });
      expect(withoutCurrent.map((c) => c.key)).toEqual(["mcp_read"]);

      const withSuspendedCurrent = resolveAvailableCapabilities({
        isMcpNode: true,
        perConnectionCapabilities: mcpCaps,
        selectedConnection: CONN_MCP,
        currentCapabilityKey: "mcp_write",
      });
      expect(withSuspendedCurrent.map((c) => c.key)).toEqual(["mcp_read", "mcp_write"]);

      const nonMcpFallback = resolveAvailableCapabilities({
        isMcpNode: false,
        connectorDef: DEF_SHEETS,
        selectedConnection: CONN_SHEETS_PROD,
      });
      expect(nonMcpFallback.map((c) => c.key)).toEqual(["sheets_append_row"]);
    });

    it("resolve política MCP e detecta suspensão por drift", () => {
      const capWithoutInline: ConnectorCapability = {
        ...CAP_ACTION,
        key: "mcp_write",
        source: "mcp",
      };
      const resolved = resolveSelectedMcpPolicy(capWithoutInline, CONN_MCP);
      expect(resolved?.suspension_scope).toBe("flows_and_agents");
      expect(isMcpFlowBlockedByDrift(resolved)).toBe(true);
      expect(isMcpFlowBlockedByDrift(POLICY_ENABLED)).toBe(false);
      expect(resolveSelectedMcpPolicy(null, CONN_MCP)).toBeUndefined();
    });

    it("detecta bloqueio de conexão draft em fluxo published e encontra produção compatível", () => {
      expect(isDraftConnectionBlockedInPublished("published", CONN_SHEETS_DRAFT)).toBe(true);
      expect(isDraftConnectionBlockedInPublished("draft_only", CONN_SHEETS_DRAFT)).toBe(false);
      expect(isDraftConnectionBlockedInPublished("published", CONN_SHEETS_PROD)).toBe(false);

      const compat = findCompatibleProductionConnections(
        [CONN_SHEETS_DRAFT, CONN_SHEETS_PROD, CONN_SHEETS_PROD_EXPIRED, CONN_MCP],
        CONN_SHEETS_DRAFT,
      );
      expect(compat.map((c) => c.id)).toEqual(["conn_prod"]);
      expect(findCompatibleProductionConnections([CONN_SHEETS_PROD], null)).toEqual([]);
    });

    it("aplica seleção de conexão e capacidade ao nó", () => {
      const base = makeNode();
      const updated = applyConnectionSelection(base, "conn_prod", [CONN_SHEETS_PROD], [DEF_SHEETS]);
      expect(updated.connection_id).toBe("conn_prod");
      expect(updated.connector_slug).toBe("google-sheets");
      expect(updated.capability_key).toBe("sheets_append_row");
      expect(updated.output_schema?.[0]?.key).toBe("row_number");
      expect(updated.config["connector"]).toBe("Sheets Prod");

      const cleared = applyCapabilitySelection(updated, null, [CAP_ACTION]);
      expect(cleared.capability_key).toBeNull();
    });
  });

  describe("AI, header brand, triggers & edges helpers", () => {
    it("resolve modo inicial de IA, provedor efetivo e atualizações de agente/provedor", () => {
      expect(resolveInitialAiMode(makeNode({ agent_id: "agt_1" }))).toBe("agent");
      expect(resolveInitialAiMode(makeNode({ agent_id: null, provider_id: "prov_openai" }))).toBe(
        "direct",
      );
      expect(resolveInitialAiMode(makeNode({ agent_id: null, provider_id: null }))).toBe("agent");

      const aiNode = makeNode({ kind: "ai_agent", category: "ai" });
      expect(resolveSelectedAiProvider(aiNode, null, PROVIDERS)?.id).toBe("prov_openai");
      expect(resolveSelectedAiProvider(aiNode, AGENTS[0]!, PROVIDERS)?.id).toBe("prov_anthropic");

      const withAgent = applyAgentSelection(aiNode, "agt_1", AGENTS);
      expect(withAgent.agent_id).toBe("agt_1");
      expect(withAgent.provider_id).toBe("prov_anthropic");
      expect(withAgent.model_id).toBe("claude-sonnet-4");
      expect(withAgent.config["connector"]).toBe("AGT-01 · Auditor Fiscal");

      const withDirect = applyDirectProviderSelection(withAgent, "prov_openai", PROVIDERS);
      expect(withDirect.agent_id).toBeNull();
      expect(withDirect.provider_id).toBe("prov_openai");
      expect(withDirect.model_id).toBe("gpt-4o");
    });

    it("resolve marca do cabeçalho do inspetor", () => {
      expect(
        resolveInspectorHeaderBrand({
          category: "action",
          nodeKind: "action",
          selectedConnectorSlug: "google-sheets",
          selectedConnectorDef: DEF_SHEETS,
          selectedConnection: CONN_SHEETS_PROD,
        }),
      ).toEqual({ key: "google-sheets", name: "Google Sheets" });

      expect(
        resolveInspectorHeaderBrand({
          category: "ai",
          nodeKind: "ai_agent",
          selectedConnectorSlug: null,
          selectedConnection: null,
          selectedProvider: PROVIDERS[0],
        }),
      ).toEqual({ key: "openai", name: "OpenAI" });

      expect(
        resolveInspectorHeaderBrand({
          category: "logic",
          nodeKind: "decision",
          selectedConnectorSlug: null,
          selectedConnection: null,
        }),
      ).toBeNull();
    });

    it("resolve campos de gatilho e arestas conectáveis", () => {
      expect(resolveTriggerEventFilterValue({ mailbox_filter: "INBOX/NFe" })).toBe("INBOX/NFe");
      expect(resolveTriggerEventFilterValue({})).toBe("");
      expect(resolveTriggerWebhookUrl(makeNode({ id: "wh_1", config: {} }))).toBe(
        "https://hooks.vertice.demo/v1/wh_wh_1",
      );

      const n1 = makeNode({ id: "n1" });
      const n2 = makeNode({ id: "n2" });
      const n3 = makeNode({ id: "n3" });
      const edges: GraphEdge[] = [{ id: "e1", source: "n1", target: "n2" }];
      const out = getOutgoingEdges("n1", edges);
      expect(out).toHaveLength(1);
      expect(getConnectableTargetNodes("n1", [n1, n2, n3], out).map((n) => n.id)).toEqual(["n3"]);
    });
  });
});
