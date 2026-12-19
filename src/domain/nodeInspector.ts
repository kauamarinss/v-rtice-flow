import { decimalToCents } from "@/lib/format";
import { MCP_CONNECTOR_SLUG } from "@/lib/integrations";
import type {
  AgentSummary,
  AiProviderConfig,
  ConnectorCapability,
  ConnectorConnection,
  ConnectorDefinition,
  GraphEdge,
  GraphNode,
  McpToolPolicy,
  NodeCategory,
  NodeKind,
  WorkflowStatus,
} from "@/types/verticeApi";

export type NodeFailureMode = "halt_run" | "quarantine" | "retry_once" | "escalate";

export type AiConfigMode = "agent" | "direct";

export interface LogicConditionRule {
  field: string;
  operator: string;
  value: string;
}

export interface SwitchCaseRule {
  match: string;
  label: string;
}

export interface InspectorHeaderBrand {
  key: string;
  name: string;
}

export type ApprovalCeilingValidationResult =
  { ok: true; cents: number | null } | { ok: false; error: string };

export const LOGIC_OPERATORS = ["==", "!=", ">", ">=", "<", "<=", "contém", "vazio"] as const;

export const HTTP_METHOD_OPTIONS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

export const INVALID_APPROVAL_CEILING_MESSAGE = "Informe valor válido em reais (ex.: 50000,00).";

/**
 * Converte entrada BRL (ex.: "15.000,00" ou "15000") para centavos inteiros exatos sem float.
 *
 * @migrate-to-backend A validação e normalização de valores monetários de alçada
 * deve ser aplicada no backend FastAPI usando inteiros exatos / Decimal.
 */
export function parseBrlInputToCents(raw: string): number | null {
  const trimmed = raw.trim().replace(/^R\$\s*/i, "");
  if (!trimmed) return null;
  let canonical = trimmed;
  if (trimmed.includes(",")) {
    canonical = trimmed.replace(/\./g, "").replace(",", ".");
  } else if (trimmed.includes(".")) {
    const parts = trimmed.split(".");
    const last = parts[parts.length - 1] ?? "";
    canonical = last.length === 3 ? trimmed.replace(/\./g, "") : trimmed;
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(canonical)) return null;
  return decimalToCents(canonical);
}

/**
 * Formata centavos inteiros como string editável pt-BR ("50000,00") sem float.
 */
export function formatCentsForInput(cents: number | null): string {
  if (cents === null || !Number.isInteger(cents)) return "";
  const neg = cents < 0;
  const abs = BigInt(neg ? -cents : cents);
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${whole.toString()},${frac}`;
}

/**
 * Valida entrada de teto de alçada humana em reais e converte para centavos inteiros exatos.
 *
 * @migrate-to-backend A validação de teto de alçada em nós de aprovação deve ser
 * reforçada no compilador de workflows do backend FastAPI.
 */
export function validateApprovalCeilingInput(raw: string): ApprovalCeilingValidationResult {
  if (!raw.trim()) {
    return { ok: true, cents: null };
  }
  const cents = parseBrlInputToCents(raw);
  if (cents === null) {
    return { ok: false, error: INVALID_APPROVAL_CEILING_MESSAGE };
  }
  return { ok: true, cents };
}

/**
 * Interpreta SLA de aprovação em horas úteis (inteiro positivo ou null).
 *
 * @migrate-to-backend O SLA de aprovação humana deve ser validado no backend FastAPI.
 */
export function parseApprovalSlaHours(raw: string): number | null {
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Interpreta inteiro positivo para parâmetros numéricos de lógica (espera, limite de iterações)
 * com fallback determinístico quando a entrada é inválida ou não positiva.
 */
export function parsePositiveIntOrFallback(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Desserializa regras de condição lógica do campo `logic_conditions_json` com fallback seguro.
 */
export function parseLogicConditions(raw: unknown): LogicConditionRule[] {
  if (typeof raw !== "string" || !raw.trim()) {
    return [{ field: "", operator: "==", value: "" }];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((item) => {
        const rec = item as Partial<LogicConditionRule>;
        return {
          field: typeof rec.field === "string" ? rec.field : "",
          operator: typeof rec.operator === "string" ? rec.operator : "==",
          value: typeof rec.value === "string" ? rec.value : "",
        };
      });
    }
  } catch {
    /* fallback below */
  }
  return [{ field: "", operator: "==", value: "" }];
}

/**
 * Desserializa casos do roteador Switch (`switch_cases_json`) com fallback seguro.
 */
export function parseSwitchCases(raw: unknown): SwitchCaseRule[] {
  if (typeof raw !== "string" || !raw.trim()) {
    return [{ match: "caso_1", label: "Ramo 1" }];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((item) => {
        const rec = item as Partial<SwitchCaseRule>;
        return {
          match: typeof rec.match === "string" ? rec.match : "",
          label: typeof rec.label === "string" ? rec.label : "",
        };
      });
    }
  } catch {
    /* fallback below */
  }
  return [{ match: "caso_1", label: "Ramo 1" }];
}

export function resolveLogicCombinator(raw: unknown): "AND" | "OR" {
  return raw === "OR" ? "OR" : "AND";
}

/**
 * Monta o novo `config` ao alterar a política de tratamento de falhas do nó,
 * sincronizando a flag `quarantine_port`.
 *
 * @migrate-to-backend A consistência entre `failure_mode` e `quarantine_port`
 * deve ser validada no backend FastAPI ao salvar/compilar o grafo.
 */
export function buildFailureModeConfigPatch(
  prevConfig: GraphNode["config"],
  nextMode: NodeFailureMode,
): GraphNode["config"] {
  return {
    ...prevConfig,
    failure_mode: nextMode,
    quarantine_port: nextMode === "quarantine",
  };
}

/**
 * Determina se a etapa opera sobre uma ferramenta de Servidor MCP.
 */
export function isMcpActionNode(node: GraphNode, selectedConnectorSlug: string | null): boolean {
  return node.subtype === "action_mcp_tool" || selectedConnectorSlug === MCP_CONNECTOR_SLUG;
}

/**
 * Filtra as conexões elegíveis para a etapa (servidores MCP quando nó MCP; todas caso contrário).
 */
export function filterSelectableConnections(
  connections: readonly ConnectorConnection[],
  isMcpNode: boolean,
): ConnectorConnection[] {
  return isMcpNode
    ? connections.filter((c) => c.connector_slug === MCP_CONNECTOR_SLUG)
    : [...connections];
}

/**
 * Resolve as capacidades disponíveis para a conexão/conector selecionado,
 * aplicando o filtro fail-closed de ferramentas MCP habilitadas (preservando a atual se vinculada).
 *
 * @migrate-to-backend A elegibilidade de capacidades/ferramentas MCP por conexão
 * deve ser imposta no backend FastAPI.
 */
export function resolveAvailableCapabilities(params: {
  isMcpNode: boolean;
  perConnectionCapabilities?: readonly ConnectorCapability[] | undefined;
  connectorDef?: ConnectorDefinition | undefined;
  selectedConnection: ConnectorConnection | null;
  currentCapabilityKey?: string | null | undefined;
}): ConnectorCapability[] {
  const {
    isMcpNode,
    perConnectionCapabilities,
    connectorDef,
    selectedConnection,
    currentCapabilityKey,
  } = params;
  const rawCapabilities =
    perConnectionCapabilities && perConnectionCapabilities.length > 0
      ? [...perConnectionCapabilities]
      : [...(connectorDef?.capabilities ?? [])];

  if (!isMcpNode) return rawCapabilities;

  return rawCapabilities.filter((cap) => {
    const pol = cap.mcp_policy ?? selectedConnection?.mcp_metadata?.tool_policies?.[cap.key];
    return !pol || pol.enabled || cap.key === currentCapabilityKey;
  });
}

/**
 * Resolve a política de governança MCP aplicável à capacidade selecionada.
 *
 * @migrate-to-backend A política efetiva de ferramenta MCP deve ser servida
 * e validada pelo backend FastAPI.
 */
export function resolveSelectedMcpPolicy(
  selectedCapability: ConnectorCapability | null,
  selectedConnection: ConnectorConnection | null,
): McpToolPolicy | undefined {
  if (!selectedCapability) return undefined;
  return (
    selectedCapability.mcp_policy ??
    selectedConnection?.mcp_metadata?.tool_policies?.[selectedCapability.key]
  );
}

/**
 * Indica se a ferramenta MCP está suspensa para fluxos e agentes por drift de schema/descrição.
 *
 * @migrate-to-backend O bloqueio por drift MCP (`flows_and_agents`) é regra crítica
 * de governança fail-closed no backend FastAPI.
 */
export function isMcpFlowBlockedByDrift(policy?: McpToolPolicy): boolean {
  return Boolean(policy) && policy?.suspension_scope === "flows_and_agents";
}

/**
 * Indica se uma conexão em ambiente `draft` está bloqueada por pertencer a um fluxo `published`.
 *
 * @migrate-to-backend O bloqueio de conexões `draft` em workflows `published`
 * deve ser aplicado no backend FastAPI na validação e execução.
 */
export function isDraftConnectionBlockedInPublished(
  workflowStatus: WorkflowStatus | undefined,
  selectedConnection: ConnectorConnection | null,
): boolean {
  return workflowStatus === "published" && selectedConnection?.environment === "draft";
}

/**
 * Localiza conexões ativas de produção compatíveis com o mesmo conector para troca rápida.
 *
 * @migrate-to-backend A resolução de conexões compatíveis por ambiente deve ser
 * validada pelo backend FastAPI.
 */
export function findCompatibleProductionConnections(
  connections: readonly ConnectorConnection[],
  selectedConnection: ConnectorConnection | null,
): ConnectorConnection[] {
  if (!selectedConnection) return [];
  return connections.filter(
    (c) =>
      c.connector_slug === selectedConnection.connector_slug &&
      c.environment === "production" &&
      c.status === "active",
  );
}

/**
 * Aplica a seleção de conexão corporativa ao nó, preenchendo conector, capacidade padrão e output_schema.
 */
export function applyConnectionSelection(
  prev: GraphNode,
  connId: string | null,
  connections: readonly ConnectorConnection[],
  connectors: readonly ConnectorDefinition[],
): GraphNode {
  const found = connections.find((c) => c.id === connId);
  const def = found ? connectors.find((d) => d.slug === found.connector_slug) : undefined;
  const defaultCap = def?.capabilities.find((cap) => cap.kind === "action") ?? def?.capabilities[0];

  return {
    ...prev,
    connection_id: connId,
    connector_slug: found?.connector_slug ?? prev.connector_slug ?? null,
    capability_key: defaultCap?.key ?? null,
    ...(defaultCap?.sample_output_fields?.length
      ? {
          output_schema: defaultCap.sample_output_fields.map((f) => ({
            ...f,
          })),
        }
      : {}),
    config: {
      ...prev.config,
      connector: found ? found.account_label : (prev.config["connector"] ?? ""),
    },
  };
}

/**
 * Aplica a seleção de capacidade ao nó, atualizando `capability_key` e `output_schema` se disponível.
 */
export function applyCapabilitySelection(
  prev: GraphNode,
  capKey: string | null,
  availableCapabilities: readonly ConnectorCapability[],
): GraphNode {
  const cap = availableCapabilities.find((c) => c.key === capKey);
  return {
    ...prev,
    capability_key: capKey,
    ...(cap?.sample_output_fields?.length
      ? { output_schema: cap.sample_output_fields.map((f) => ({ ...f })) }
      : {}),
  };
}

/**
 * Define o modo inicial de configuração de IA com base nos vínculos atuais do nó.
 */
export function resolveInitialAiMode(node: GraphNode): AiConfigMode {
  return node.agent_id ? "agent" : node.provider_id ? "direct" : "agent";
}

/**
 * Resolve o provedor de IA efetivo para o nó (explícito, herdado do agente, padrão da org ou primeiro).
 */
export function resolveSelectedAiProvider(
  node: GraphNode,
  selectedAgent: AgentSummary | null,
  aiProviders: readonly AiProviderConfig[],
): AiProviderConfig | undefined {
  return (
    aiProviders.find((p) => p.id === (node.provider_id ?? selectedAgent?.provider_id)) ??
    aiProviders.find((p) => p.is_default_provider) ??
    aiProviders[0]
  );
}

/**
 * Aplica a seleção de agente do Estúdio ao nó de IA, sincronizando provedor, modelo e rótulo do conector.
 */
export function applyAgentSelection(
  prev: GraphNode,
  agentId: string | null,
  agents: readonly AgentSummary[],
): GraphNode {
  const found = agents.find((a) => a.id === agentId);
  return {
    ...prev,
    agent_id: agentId,
    provider_id: found?.provider_id ?? prev.provider_id ?? null,
    model_id: found?.model_id ?? prev.model_id ?? null,
    config: {
      ...prev.config,
      connector: found
        ? `${found.code} · ${found.name}`
        : (prev.config["connector"] ?? "Agente Vértice (IA)"),
    },
  };
}

/**
 * Aplica a seleção de provedor direto BYOK ao nó de IA, limpando `agent_id` e atribuindo modelo padrão.
 */
export function applyDirectProviderSelection(
  prev: GraphNode,
  providerId: string | null,
  aiProviders: readonly AiProviderConfig[],
): GraphNode {
  const found = aiProviders.find((p) => p.id === providerId);
  return {
    ...prev,
    agent_id: null,
    provider_id: providerId,
    model_id: found?.default_model_id ?? null,
  };
}

/**
 * Resolve a marca (logo e nome) exibida no cabeçalho do inspetor para conectores ou provedores de IA.
 */
export function resolveInspectorHeaderBrand(params: {
  category: NodeCategory;
  nodeKind: NodeKind;
  selectedConnectorSlug: string | null;
  selectedConnectorDef?: ConnectorDefinition | undefined;
  selectedConnection: ConnectorConnection | null;
  selectedProvider?: AiProviderConfig | undefined;
}): InspectorHeaderBrand | null {
  const {
    category,
    nodeKind,
    selectedConnectorSlug,
    selectedConnectorDef,
    selectedConnection,
    selectedProvider,
  } = params;

  if (selectedConnectorSlug) {
    return {
      key: selectedConnectorSlug,
      name:
        selectedConnectorDef?.name ?? selectedConnection?.account_label ?? selectedConnectorSlug,
    };
  }
  if ((category === "ai" || nodeKind === "ai_agent") && selectedProvider) {
    return {
      key: selectedProvider.kind,
      name: selectedProvider.display_name,
    };
  }
  return null;
}

/**
 * Resolve o valor exibido no campo genérico de evento/filtro monitorado em nós de gatilho.
 */
export function resolveTriggerEventFilterValue(config: GraphNode["config"]): string {
  return String(
    config["event_topic"] ??
      config["event_entity"] ??
      config["mailbox_filter"] ??
      config["watched_field"] ??
      "",
  );
}

/**
 * Resolve a URL demonstrativa de webhook para um nó de gatilho.
 */
export function resolveTriggerWebhookUrl(node: GraphNode): string {
  return String(node.config["webhook_url_demo"] ?? `https://hooks.vertice.demo/v1/wh_${node.id}`);
}

/**
 * Retorna as arestas de saída de um nó e os nós candidatos ainda não conectados a ele.
 */
export function getOutgoingEdges(nodeId: string, edges: readonly GraphEdge[]): GraphEdge[] {
  return edges.filter((e) => e.source === nodeId);
}

export function getConnectableTargetNodes(
  nodeId: string,
  allNodes: readonly GraphNode[],
  outgoingEdges: readonly GraphEdge[],
): GraphNode[] {
  return allNodes.filter(
    (other) => other.id !== nodeId && !outgoingEdges.some((e) => e.target === other.id),
  );
}
