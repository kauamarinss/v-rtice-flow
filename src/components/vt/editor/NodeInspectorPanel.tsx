import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  Braces,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  Link2,
  MousePointerClick,
  Play,
  Plug,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Unlink,
} from "lucide-react";
import { SegmentedControl, VtButton, VtSelect } from "@/components/vt/surfaces";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId } from "@/components/vt/session";
import { formatCentsBRL } from "@/lib/format";
import {
  CONNECTION_ENVIRONMENT_LABELS,
  CONNECTION_STATUS_LABELS,
  MCP_CONNECTOR_SLUG,
  MCP_INPUT_REQUIRED_LABELS,
  MCP_PERMISSION_MODE_LABELS,
  MCP_SUSPENSION_SCOPE_LABELS,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  AgentEntity,
  AiProviderConfig,
  ConnectorConnection,
  ConnectorDefinition,
  EnvironmentVariable,
  GraphEdge,
  GraphNode,
  NodeKind,
  NodeTestResult,
  WorkflowGraph,
  WorkflowStatus,
} from "@/types/verticeApi";
import {
  FAILURE_MODE_OPTIONS,
  NODE_KIND_META,
  NODE_KIND_ORDER,
  formatCentsForInput,
  formatEdgeCondition,
  getApprovalCeilingCents,
  getApprovalSlaHours,
  getFailureMode,
  getNodeConnector,
  parseBrlInputToCents,
  type FailureMode,
} from "./graphUtils";
import { NODE_CATEGORY_META, getSubtypeLabel, resolveNodeCategory } from "./nodeCatalog";
import { DataMappingPicker } from "./DataMappingPicker";
import { SchemaInputForm } from "./SchemaInputForm";

export interface NodeInspectorPanelProps {
  workflowId: string;
  workflowStatus?: WorkflowStatus;
  node: GraphNode | null;
  allNodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  connections: readonly ConnectorConnection[];
  connectors: readonly ConnectorDefinition[];
  agents: readonly AgentEntity[];
  aiProviders: readonly AiProviderConfig[];
  variables: readonly EnvironmentVariable[];
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
  onRemoveNode: (nodeId: string) => void;
  onAddEdge: (sourceId: string, targetId: string, condition?: string) => void;
  onRemoveEdge: (edgeId: string) => void;
}

interface LogicConditionRule {
  field: string;
  operator: string;
  value: string;
}

interface SwitchCaseRule {
  match: string;
  label: string;
}

const LOGIC_OPERATORS = ["==", "!=", ">", ">=", "<", "<=", "contém", "vazio"] as const;

function parseLogicConditions(raw: unknown): LogicConditionRule[] {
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

function parseSwitchCases(raw: unknown): SwitchCaseRule[] {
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

export function NodeInspectorPanel({
  workflowId,
  workflowStatus,
  node,
  allNodes,
  edges,
  connections,
  connectors,
  agents,
  aiProviders,
  variables,
  onUpdateNode,
  onRemoveNode,
  onAddEdge,
  onRemoveEdge,
}: NodeInspectorPanelProps) {
  const [inspectorTab, setInspectorTab] = useState<"config" | "io" | "test">("config");
  const [ceilingDraft, setCeilingDraft] = useState("");
  const [ceilingError, setCeilingError] = useState<string | null>(null);
  const [targetToConnect, setTargetToConnect] = useState("");
  const [edgeCondition, setEdgeCondition] = useState("");
  const [aiMode, setAiMode] = useState<"agent" | "direct">("agent");
  const [lastTestResult, setLastTestResult] = useState<NodeTestResult | null>(null);

  const activeOrgId = useActiveOrgId();
  const selectedConnIdForQuery = node?.connection_id ?? null;
  const { data: perConnectionCapabilities } = useQuery({
    queryKey: queryKeys.integrations.capabilities(activeOrgId, selectedConnIdForQuery),
    queryFn: () => getApiClient().listConnectionCapabilities(selectedConnIdForQuery!),
    enabled: activeOrgId !== null && Boolean(selectedConnIdForQuery),
  });

  const hydratedNodeIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!node) {
      hydratedNodeIdRef.current = null;
      return;
    }
    if (hydratedNodeIdRef.current === node.id) return;
    hydratedNodeIdRef.current = node.id;
    setCeilingDraft(formatCentsForInput(getApprovalCeilingCents(node)));
    setCeilingError(null);
    setTargetToConnect("");
    setEdgeCondition("");
    setAiMode(node.agent_id ? "agent" : node.provider_id ? "direct" : "agent");
    setLastTestResult(null);
  }, [node]);

  const draftGraphForTest = useMemo<WorkflowGraph>(
    () => ({
      nodes: [...allNodes],
      edges: [...edges],
    }),
    [allNodes, edges],
  );

  const testNodeMutation = useMutation({
    mutationFn: async () => {
      if (!node) throw new Error("Nenhuma etapa selecionada.");
      return getApiClient().testWorkflowNode(workflowId, node.id, draftGraphForTest);
    },
    onSuccess: (res) => {
      setLastTestResult(res);
    },
  });

  if (!node) {
    return (
      <div
        data-testid="inspector-empty"
        className="flex flex-col items-center justify-center py-10 text-center"
      >
        <span className="mb-3 flex size-11 items-center justify-center rounded-inner-card bg-vt-surface-hover text-vt-muted-text">
          <MousePointerClick aria-hidden className="size-5" />
        </span>
        <p className="font-brand text-[15px] font-semibold text-vt-graphite">
          Selecione uma etapa no grafo
        </p>
        <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-vt-muted-text">
          Clique em qualquer nó do canvas ou linha da lista acessível para editar configuração,
          mapear dados e testar a etapa isoladamente.
        </p>
      </div>
    );
  }

  const meta = NODE_KIND_META[node.kind];
  const category = resolveNodeCategory(node);
  const catMeta = NODE_CATEGORY_META[category];
  const Icon = catMeta.icon;
  const subtypeLabel = getSubtypeLabel(node.subtype);
  const failureMode = getFailureMode(node);
  const connector = getNodeConnector(node);
  const slaHours = getApprovalSlaHours(node);
  const ceilingCents = getApprovalCeilingCents(node);
  const stepKey = typeof node.config["step_key"] === "string" ? node.config["step_key"] : null;

  const outgoingEdges = edges.filter((e) => e.source === node.id);
  const connectableNodes = allNodes.filter(
    (other) => other.id !== node.id && !outgoingEdges.some((e) => e.target === other.id),
  );

  const selectedConnection = connections.find((c) => c.id === node.connection_id) ?? null;
  const selectedConnectorSlug = selectedConnection?.connector_slug ?? node.connector_slug ?? null;
  const isMcpNode =
    node.subtype === "action_mcp_tool" || selectedConnectorSlug === MCP_CONNECTOR_SLUG;
  const selectableConnections = isMcpNode
    ? connections.filter((c) => c.connector_slug === MCP_CONNECTOR_SLUG)
    : connections;
  const selectedConnectorDef = connectors.find((c) => c.slug === selectedConnectorSlug);
  const rawCapabilities =
    perConnectionCapabilities && perConnectionCapabilities.length > 0
      ? perConnectionCapabilities
      : (selectedConnectorDef?.capabilities ?? []);
  const availableCapabilities = isMcpNode
    ? rawCapabilities.filter((cap) => {
        const pol = cap.mcp_policy ?? selectedConnection?.mcp_metadata?.tool_policies?.[cap.key];
        return !pol || pol.enabled || cap.key === node.capability_key;
      })
    : rawCapabilities;
  const selectedCapability =
    availableCapabilities.find((cap) => cap.key === node.capability_key) ?? null;
  const selectedMcpPolicy =
    selectedCapability?.mcp_policy ??
    (selectedCapability
      ? selectedConnection?.mcp_metadata?.tool_policies?.[selectedCapability.key]
      : undefined);
  const mcpFlowBlockedByDrift =
    Boolean(selectedMcpPolicy) && selectedMcpPolicy?.suspension_scope === "flows_and_agents";
  const draftConnBlockedInPublished =
    workflowStatus === "published" && selectedConnection?.environment === "draft";
  const compatibleProdConnections = selectedConnection
    ? connections.filter(
        (c) =>
          c.connector_slug === selectedConnection.connector_slug &&
          c.environment === "production" &&
          c.status === "active",
      )
    : [];

  const selectedAgent = node.agent_id ? (agents.find((a) => a.id === node.agent_id) ?? null) : null;
  const selectedProvider =
    aiProviders.find((p) => p.id === (node.provider_id ?? selectedAgent?.provider_id)) ??
    aiProviders.find((p) => p.is_default_provider) ??
    aiProviders[0];

  const headerBrand: { key: string; name: string } | null = selectedConnectorSlug
    ? {
        key: selectedConnectorSlug,
        name:
          selectedConnectorDef?.name ?? selectedConnection?.account_label ?? selectedConnectorSlug,
      }
    : (category === "ai" || node.kind === "ai_agent") && selectedProvider
      ? { key: selectedProvider.kind, name: selectedProvider.display_name }
      : null;

  const handleFailureModeChange = (nextMode: FailureMode) => {
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: {
        ...prev.config,
        failure_mode: nextMode,
        quarantine_port: nextMode === "quarantine",
      },
    }));
  };

  const handleCeilingChange = (raw: string) => {
    setCeilingDraft(raw);
    if (!raw.trim()) {
      setCeilingError(null);
      onUpdateNode(node.id, (prev) => ({
        ...prev,
        config: { ...prev.config, approval_ceiling_cents: null },
      }));
      return;
    }
    const cents = parseBrlInputToCents(raw);
    if (cents === null) {
      setCeilingError("Informe valor válido em reais (ex.: 50000,00).");
      return;
    }
    setCeilingError(null);
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: { ...prev.config, approval_ceiling_cents: cents },
    }));
  };

  const logicConditions = parseLogicConditions(node.config["logic_conditions_json"]);
  const logicCombinator = node.config["logic_combinator"] === "OR" ? "OR" : "AND";
  const switchCases = parseSwitchCases(node.config["switch_cases_json"]);

  const saveLogicConditions = (next: LogicConditionRule[]) => {
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: { ...prev.config, logic_conditions_json: JSON.stringify(next) },
    }));
  };

  const saveSwitchCases = (next: SwitchCaseRule[]) => {
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: { ...prev.config, switch_cases_json: JSON.stringify(next) },
    }));
  };

  return (
    <div data-testid="node-inspector-panel" className="space-y-4">
      {/* Cabeçalho do nó selecionado */}
      <div className="flex items-start gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-[10px]",
            catMeta.iconBoxClass,
          )}
        >
          {headerBrand ? (
            <ProviderLogo brandKey={headerBrand.key} name={headerBrand.name} size="xs" />
          ) : (
            <Icon aria-hidden className="size-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                catMeta.pillClass,
              )}
            >
              {catMeta.shortLabel}
            </span>
            <span
              className={cn("rounded-pill px-2 py-0.5 text-[10px] font-medium", meta.pillClass)}
            >
              {subtypeLabel ?? meta.label}
            </span>
            {stepKey && (
              <code className="rounded bg-vt-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-vt-graphite">
                {stepKey}
              </code>
            )}
          </div>
          <p className="mt-1 truncate font-mono text-[11px] text-vt-muted-text">id: {node.id}</p>
        </div>
      </div>

      {/* 3 Sub-abas do Inspetor Avançado — rótulos compactos para zero sobreposição */}
      <SegmentedControl
        ariaLabel="Sub-abas do inspetor de etapa"
        value={inspectorTab}
        onChange={setInspectorTab}
        className="w-full"
        options={[
          {
            value: "config",
            label: "Config.",
            ariaLabel: "Configuração",
            title: "Configuração",
            icon: SlidersHorizontal,
          },
          {
            value: "io",
            label: "Dados I/O",
            ariaLabel: "Entradas & Saídas",
            title: "Entradas & Saídas",
            ...(node.input_mappings && node.input_mappings.length > 0
              ? { badge: node.input_mappings.length }
              : {}),
            icon: Braces,
          },
          {
            value: "test",
            label: "Testar",
            ariaLabel: "Testar etapa",
            title: "Testar etapa",
            icon: Play,
          },
        ]}
      />

      {inspectorTab === "io" && (
        <DataMappingPicker
          node={node}
          allNodes={allNodes}
          edges={edges}
          variables={variables}
          onUpdateNode={onUpdateNode}
        />
      )}

      {inspectorTab === "test" && (
        <div data-testid="inspector-test-tab" className="space-y-3">
          <div className="rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3 py-2 text-[11px] font-semibold text-vt-warning">
            <span className="inline-flex items-center gap-1.5">
              <FlaskConical aria-hidden className="size-3.5 shrink-0" />
              Teste local com dados demonstrativos — sem efeito em sistemas externos
            </span>
          </div>

          <VtButton
            variant="primary"
            size="sm"
            className="w-full"
            disabled={testNodeMutation.isPending}
            data-testid="run-node-demo-test"
            onClick={() => testNodeMutation.mutate()}
          >
            <Play aria-hidden className="size-3.5" />
            {testNodeMutation.isPending ? "Simulando etapa…" : "Testar esta etapa (simulação)"}
          </VtButton>

          {testNodeMutation.isError && (
            <p
              role="alert"
              className="rounded-inner-card bg-vt-danger-bg p-3 text-xs text-vt-danger"
            >
              {testNodeMutation.error instanceof Error
                ? testNodeMutation.error.message
                : "Falha ao simular etapa."}
            </p>
          )}

          {lastTestResult && (
            <div data-testid="node-test-result" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-semibold",
                    lastTestResult.status === "succeeded" ? "text-vt-success" : "text-vt-warning",
                  )}
                >
                  {lastTestResult.status === "succeeded" ? (
                    <CheckCircle2 aria-hidden className="size-3.5" />
                  ) : (
                    <AlertTriangle aria-hidden className="size-3.5" />
                  )}
                  {lastTestResult.status === "succeeded"
                    ? "Simulação concluída"
                    : "Concluída com avisos"}
                </span>
                <span className="vt-num font-mono text-[11px] text-vt-muted-text">
                  {lastTestResult.duration_ms} ms (simulado)
                </span>
              </div>

              {lastTestResult.warnings.length > 0 && (
                <ul className="space-y-1 rounded-inner-card border border-vt-warning/30 bg-vt-warning-bg/60 p-2.5 text-[11px] text-vt-warning">
                  {lastTestResult.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              )}

              <div>
                <p className="mb-1 text-[11px] font-semibold text-vt-muted-text">
                  Entrada resolvida (JSON)
                </p>
                <pre
                  data-testid="node-test-input-json"
                  className="max-h-[140px] overflow-auto rounded-[10px] border border-vt-border bg-vt-surface-subtle p-2.5 font-mono text-[11px] leading-relaxed text-vt-graphite"
                >
                  {JSON.stringify(lastTestResult.resolved_input, null, 2)}
                </pre>
              </div>

              <div>
                <p className="mb-1 text-[11px] font-semibold text-vt-muted-text">
                  Saída simulada (JSON)
                </p>
                <pre
                  data-testid="node-test-output-json"
                  className="max-h-[180px] overflow-auto rounded-[10px] border border-vt-border bg-vt-surface-subtle p-2.5 font-mono text-[11px] leading-relaxed text-vt-graphite"
                >
                  {JSON.stringify(lastTestResult.output_payload, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {inspectorTab === "config" && (
        <div className="space-y-4">
          {/* Nome da etapa */}
          <div>
            <label
              htmlFor="inspector-node-label"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Nome da etapa
            </label>
            <input
              id="inspector-node-label"
              type="text"
              value={node.label}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  label: e.target.value,
                }))
              }
              className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
            />
          </div>

          {/* Tipo de etapa */}
          <div>
            <label
              htmlFor="inspector-node-kind"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Classificação da etapa
            </label>
            <VtSelect
              id="inspector-node-kind"
              value={node.kind}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  kind: e.target.value as NodeKind,
                }))
              }
              containerClassName="mt-1.5"
            >
              {NODE_KIND_ORDER.map((k) => (
                <option key={k} value={k}>
                  {NODE_KIND_META[k].label}
                </option>
              ))}
            </VtSelect>
          </div>

          {/* ── Campos Contextuais: GATILHO ── */}
          {category === "trigger" && (
            <div className="space-y-2.5 rounded-inner-card border border-vt-info/25 bg-vt-info-bg/35 p-3">
              <p className="text-xs font-semibold text-vt-info">Configuração do Gatilho</p>
              {(node.subtype === "trigger_schedule" ||
                typeof node.config["cron_expression"] === "string") && (
                <div>
                  <label
                    htmlFor="inspector-trigger-cron"
                    className="block text-[11px] font-semibold text-vt-graphite"
                  >
                    Expressão Cron / Horário
                  </label>
                  <input
                    id="inspector-trigger-cron"
                    type="text"
                    value={String(node.config["cron_expression"] ?? "0 8 * * 1-5")}
                    onChange={(e) =>
                      onUpdateNode(node.id, (prev) => ({
                        ...prev,
                        config: { ...prev.config, cron_expression: e.target.value },
                      }))
                    }
                    placeholder="0 8 * * 1-5"
                    className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
                  />
                </div>
              )}

              {(node.subtype === "trigger_webhook" ||
                typeof node.config["webhook_url_demo"] === "string") && (
                <div>
                  <label
                    htmlFor="inspector-trigger-webhook"
                    className="block text-[11px] font-semibold text-vt-graphite"
                  >
                    URL demonstrativa de Webhook
                  </label>
                  <input
                    id="inspector-trigger-webhook"
                    type="text"
                    value={String(
                      node.config["webhook_url_demo"] ??
                        `https://hooks.vertice.demo/v1/wh_${node.id}`,
                    )}
                    onChange={(e) =>
                      onUpdateNode(node.id, (prev) => ({
                        ...prev,
                        config: { ...prev.config, webhook_url_demo: e.target.value },
                      }))
                    }
                    className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-[11px] text-vt-graphite"
                  />
                </div>
              )}

              {node.subtype === "trigger_subworkflow" && (
                <div>
                  <label
                    htmlFor="inspector-trigger-subwf"
                    className="block text-[11px] font-semibold text-vt-graphite"
                  >
                    Código do fluxo chamador
                  </label>
                  <input
                    id="inspector-trigger-subwf"
                    type="text"
                    value={String(node.config["parent_workflow_code"] ?? "")}
                    onChange={(e) =>
                      onUpdateNode(node.id, (prev) => ({
                        ...prev,
                        config: { ...prev.config, parent_workflow_code: e.target.value },
                      }))
                    }
                    placeholder="Ex.: AUTO-01"
                    className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
                  />
                </div>
              )}

              {node.subtype !== "trigger_schedule" &&
                node.subtype !== "trigger_webhook" &&
                node.subtype !== "trigger_subworkflow" && (
                  <div>
                    <label
                      htmlFor="inspector-trigger-event"
                      className="block text-[11px] font-semibold text-vt-graphite"
                    >
                      Evento / filtro monitorado
                    </label>
                    <input
                      id="inspector-trigger-event"
                      type="text"
                      value={String(
                        node.config["event_topic"] ??
                          node.config["event_entity"] ??
                          node.config["mailbox_filter"] ??
                          node.config["watched_field"] ??
                          "",
                      )}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, event_topic: e.target.value },
                        }))
                      }
                      placeholder="Ex.: nova_linha, INBOX/NFe, erp.invoice.received"
                      className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
                    />
                  </div>
                )}
            </div>
          )}

          {/* ── Campos Contextuais: LÓGICA ── */}
          {category === "logic" && (
            <div className="space-y-2.5 rounded-inner-card border border-vt-border bg-vt-surface-subtle p-3">
              <p className="text-xs font-semibold text-vt-graphite">Construtor visual de lógica</p>

              {node.subtype === "logic_wait" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="inspector-wait-dur"
                      className="block text-[11px] font-semibold text-vt-graphite"
                    >
                      Duração
                    </label>
                    <input
                      id="inspector-wait-dur"
                      type="number"
                      min={1}
                      value={
                        typeof node.config["wait_duration"] === "number"
                          ? node.config["wait_duration"]
                          : 15
                      }
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: {
                            ...prev.config,
                            wait_duration: Number.isInteger(parsed) && parsed > 0 ? parsed : 1,
                          },
                        }));
                      }}
                      className="vt-num mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inspector-wait-unit"
                      className="block text-[11px] font-semibold text-vt-graphite"
                    >
                      Unidade
                    </label>
                    <VtSelect
                      size="sm"
                      id="inspector-wait-unit"
                      value={String(node.config["wait_unit"] ?? "minutos")}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, wait_unit: e.target.value },
                        }))
                      }
                      containerClassName="mt-1"
                    >
                      <option value="minutos">Minutos</option>
                      <option value="horas">Horas</option>
                      <option value="dias">Dias úteis</option>
                    </VtSelect>
                  </div>
                </div>
              ) : node.subtype === "logic_loop" ? (
                <div className="space-y-2">
                  <div>
                    <label
                      htmlFor="inspector-loop-expr"
                      className="block text-[11px] font-semibold text-vt-graphite"
                    >
                      Lista a iterar
                    </label>
                    <input
                      id="inspector-loop-expr"
                      type="text"
                      value={String(node.config["loop_collection_expr"] ?? "{{etapa.itens}}")}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, loop_collection_expr: e.target.value },
                        }))
                      }
                      className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="inspector-loop-max"
                      className="block text-[11px] font-semibold text-vt-graphite"
                    >
                      Limite máximo de iterações
                    </label>
                    <input
                      id="inspector-loop-max"
                      type="number"
                      min={1}
                      max={10000}
                      value={
                        typeof node.config["max_iterations"] === "number"
                          ? node.config["max_iterations"]
                          : 200
                      }
                      onChange={(e) => {
                        const parsed = Number.parseInt(e.target.value, 10);
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: {
                            ...prev.config,
                            max_iterations: Number.isInteger(parsed) && parsed > 0 ? parsed : 100,
                          },
                        }));
                      }}
                      className="vt-num mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
                    />
                  </div>
                </div>
              ) : node.subtype === "logic_switch" ? (
                <div className="space-y-2">
                  <div>
                    <label
                      htmlFor="inspector-switch-field"
                      className="block text-[11px] font-semibold text-vt-graphite"
                    >
                      Campo avaliado pelo Switch
                    </label>
                    <input
                      id="inspector-switch-field"
                      type="text"
                      value={String(node.config["switch_field"] ?? "{{etapa.categoria}}")}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, switch_field: e.target.value },
                        }))
                      }
                      className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
                    />
                  </div>
                  <div className="space-y-1.5">
                    {switchCases.map((c, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          aria-label={`Caso ${idx + 1}`}
                          value={c.match}
                          onChange={(e) => {
                            const next = switchCases.map((item, i) =>
                              i === idx ? { ...item, match: e.target.value } : item,
                            );
                            saveSwitchCases(next);
                          }}
                          placeholder="valor"
                          className="h-8 min-w-0 flex-1 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 font-mono text-xs"
                        />
                        <input
                          type="text"
                          aria-label={`Rótulo do caso ${idx + 1}`}
                          value={c.label}
                          onChange={(e) => {
                            const next = switchCases.map((item, i) =>
                              i === idx ? { ...item, label: e.target.value } : item,
                            );
                            saveSwitchCases(next);
                          }}
                          placeholder="Ramo destino"
                          className="h-8 min-w-0 flex-1 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 text-xs"
                        />
                      </div>
                    ))}
                    <VtButton
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        saveSwitchCases([
                          ...switchCases,
                          {
                            match: `caso_${switchCases.length + 1}`,
                            label: `Ramo ${switchCases.length + 1}`,
                          },
                        ])
                      }
                    >
                      <Plus aria-hidden className="size-3.5" />
                      Adicionar caso
                    </VtButton>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-vt-muted-text">Combinador:</span>
                    <div className="inline-flex rounded-[9px] border border-vt-border bg-vt-surface p-0.5 text-[11px] font-semibold">
                      {(["AND", "OR"] as const).map((op) => (
                        <button
                          key={op}
                          type="button"
                          onClick={() =>
                            onUpdateNode(node.id, (prev) => ({
                              ...prev,
                              config: { ...prev.config, logic_combinator: op },
                            }))
                          }
                          className={cn(
                            "rounded-[7px] px-2.5 py-0.5 transition-colors",
                            logicCombinator === op
                              ? "bg-vt-orange-mist text-vt-orange-deep"
                              : "text-vt-muted-text hover:text-vt-graphite",
                          )}
                        >
                          {op}
                        </button>
                      ))}
                    </div>
                  </div>
                  {logicConditions.map((rule, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1fr)] gap-1"
                    >
                      <input
                        type="text"
                        aria-label={`Campo da condição ${idx + 1}`}
                        value={rule.field}
                        onChange={(e) =>
                          saveLogicConditions(
                            logicConditions.map((r, i) =>
                              i === idx ? { ...r, field: e.target.value } : r,
                            ),
                          )
                        }
                        placeholder="{{etapa.campo}}"
                        className="h-8 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 font-mono text-[11px]"
                      />
                      <select
                        aria-label={`Operador da condição ${idx + 1}`}
                        value={rule.operator}
                        onChange={(e) =>
                          saveLogicConditions(
                            logicConditions.map((r, i) =>
                              i === idx ? { ...r, operator: e.target.value } : r,
                            ),
                          )
                        }
                        className="h-8 rounded-[8px] border border-vt-border-control bg-vt-surface px-1 font-mono text-[11px]"
                      >
                        {LOGIC_OPERATORS.map((op) => (
                          <option key={op} value={op}>
                            {op}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        aria-label={`Valor da condição ${idx + 1}`}
                        value={rule.value}
                        onChange={(e) =>
                          saveLogicConditions(
                            logicConditions.map((r, i) =>
                              i === idx ? { ...r, value: e.target.value } : r,
                            ),
                          )
                        }
                        placeholder="valor"
                        className="h-8 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 font-mono text-[11px]"
                      />
                    </div>
                  ))}
                  <VtButton
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      saveLogicConditions([
                        ...logicConditions,
                        { field: "", operator: "==", value: "" },
                      ])
                    }
                  >
                    <Plus aria-hidden className="size-3.5" />
                    Adicionar condição
                  </VtButton>
                </div>
              )}
            </div>
          )}

          {/* ── Campos Contextuais: AÇÃO / INTEGRAÇÃO (/integrations) ── */}
          {category === "action" && (
            <div className="space-y-3 rounded-inner-card border border-vt-orange-deep/25 bg-vt-orange-mist/30 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-orange-deep">
                  <Plug aria-hidden className="size-3.5" />
                  {isMcpNode ? "Ferramenta MCP Governada" : "Integração & Ação"}
                </p>
                {isMcpNode ? (
                  <Link
                    to="/integrations/$slug"
                    params={{ slug: MCP_CONNECTOR_SLUG }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-vt-orange-deep hover:underline"
                  >
                    /integrations/mcp-server
                    <ExternalLink aria-hidden className="size-3" />
                  </Link>
                ) : (
                  <Link
                    to="/integrations"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-vt-orange-deep hover:underline"
                  >
                    /integrations
                    <ExternalLink aria-hidden className="size-3" />
                  </Link>
                )}
              </div>

              {node.subtype === "action_http" ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-1.5">
                    <VtSelect
                      size="sm"
                      aria-label="Método HTTP"
                      value={String(node.config["http_method"] ?? "POST")}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, http_method: e.target.value },
                        }))
                      }
                      className="font-mono font-semibold"
                    >
                      {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </VtSelect>
                    <input
                      type="url"
                      aria-label="URL da requisição HTTP"
                      value={String(node.config["http_url"] ?? "")}
                      onChange={(e) =>
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          config: { ...prev.config, http_url: e.target.value },
                        }))
                      }
                      placeholder="https://api.empresa.interno/v1/..."
                      className="h-9 rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="inspector-connection-select"
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-vt-graphite"
                    >
                      {selectedConnectorSlug && (
                        <ProviderLogo
                          brandKey={selectedConnectorSlug}
                          name={
                            selectedConnectorDef?.name ??
                            selectedConnection?.account_label ??
                            selectedConnectorSlug
                          }
                          size="xs"
                        />
                      )}
                      <span>
                        {isMcpNode ? "Servidor MCP conectado" : "Conexão ativa da empresa"}
                      </span>
                    </label>
                    <VtSelect
                      size="sm"
                      id="inspector-connection-select"
                      value={node.connection_id ?? ""}
                      onChange={(e) => {
                        const connId = e.target.value || null;
                        const found = connections.find((c) => c.id === connId);
                        const def = found
                          ? connectors.find((d) => d.slug === found.connector_slug)
                          : undefined;
                        const defaultCap =
                          def?.capabilities.find((cap) => cap.kind === "action") ??
                          def?.capabilities[0];
                        onUpdateNode(node.id, (prev) => ({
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
                            connector: found
                              ? found.account_label
                              : (prev.config["connector"] ?? ""),
                          },
                        }));
                      }}
                      containerClassName="mt-1"
                    >
                      <option value="">
                        {isMcpNode
                          ? "Selecionar servidor MCP em /integrations/mcp-server…"
                          : "Selecionar conexão em /integrations…"}
                      </option>
                      {selectableConnections.map((conn) => (
                        <option key={conn.id} value={conn.id}>
                          {conn.account_label} ({CONNECTION_ENVIRONMENT_LABELS[conn.environment]} ·{" "}
                          {CONNECTION_STATUS_LABELS[conn.status]})
                        </option>
                      ))}
                    </VtSelect>
                  </div>

                  {availableCapabilities.length > 0 && (
                    <div>
                      <label
                        htmlFor="inspector-capability-select"
                        className="block text-[11px] font-semibold text-vt-graphite"
                      >
                        {isMcpNode ? "Ferramenta MCP descoberta" : "Ação / Gatilho do conector"}
                      </label>
                      <VtSelect
                        size="sm"
                        id="inspector-capability-select"
                        value={node.capability_key ?? ""}
                        onChange={(e) => {
                          const capKey = e.target.value || null;
                          const cap = availableCapabilities.find((c) => c.key === capKey);
                          onUpdateNode(node.id, (prev) => ({
                            ...prev,
                            capability_key: capKey,
                            ...(cap?.sample_output_fields?.length
                              ? { output_schema: cap.sample_output_fields.map((f) => ({ ...f })) }
                              : {}),
                          }));
                        }}
                        containerClassName="mt-1"
                      >
                        <option value="">
                          {isMcpNode ? "Selecionar ferramenta MCP…" : "Selecionar capacidade…"}
                        </option>
                        {availableCapabilities.map((cap) => {
                          const pol =
                            cap.mcp_policy ??
                            selectedConnection?.mcp_metadata?.tool_policies?.[cap.key];
                          const suspendedSuffix =
                            pol && pol.suspension_scope === "flows_and_agents"
                              ? " · [SUSPENSA]"
                              : "";
                          return (
                            <option key={cap.key} value={cap.key}>
                              {cap.label} ({cap.key}){suspendedSuffix}
                            </option>
                          );
                        })}
                      </VtSelect>
                    </div>
                  )}

                  {/* Governança MCP da ferramenta selecionada */}
                  {isMcpNode && selectedMcpPolicy && (
                    <div
                      data-testid="inspector-mcp-policy-summary"
                      className={cn(
                        "space-y-1.5 rounded-[10px] border px-3 py-2 text-[11px]",
                        mcpFlowBlockedByDrift
                          ? "border-vt-danger/45 bg-vt-danger-bg text-vt-danger"
                          : "border-vt-border-subtle bg-vt-surface text-vt-muted-text",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-semibold text-vt-graphite">
                          Política MCP ·{" "}
                          {MCP_PERMISSION_MODE_LABELS[selectedMcpPolicy.permission_mode]}
                        </span>
                        <code className="font-mono text-[10px]">
                          {selectedMcpPolicy.approved_schema_hash}
                        </code>
                      </div>
                      <p className="vt-num">
                        Em <code className="font-mono">input_required</code>:{" "}
                        <strong className="text-vt-graphite">
                          {MCP_INPUT_REQUIRED_LABELS[selectedMcpPolicy.on_input_required]}
                        </strong>{" "}
                        · Máx. {selectedMcpPolicy.max_calls_per_run} chamada(s)/exec.
                      </p>
                      {selectedMcpPolicy.suspension_scope !== "none" && (
                        <p className="font-semibold text-vt-danger">
                          {MCP_SUSPENSION_SCOPE_LABELS[selectedMcpPolicy.suspension_scope]} — revise
                          e aprove a alteração em /integrations/mcp-server.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Bloqueio explícito de conexão draft em fluxo published */}
                  {draftConnBlockedInPublished && selectedConnection && (
                    <div
                      role="alert"
                      data-testid="inspector-draft-connection-blocked"
                      className="space-y-2 rounded-[10px] border border-vt-danger/45 bg-vt-danger-bg px-3 py-2.5 text-[11px] text-vt-danger"
                    >
                      <div className="flex items-start gap-2">
                        <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                        <div>
                          <p className="font-semibold">
                            Conexão em Rascunho (draft) bloqueada em fluxo publicado
                          </p>
                          <p className="mt-0.5 text-vt-graphite">
                            A conta <strong>{selectedConnection.account_label}</strong> está no
                            ambiente Rascunho e não pode operar em fluxos publicados. Troque para
                            uma conexão de Produção.
                          </p>
                        </div>
                      </div>
                      {compatibleProdConnections.length > 0 && (
                        <VtButton
                          size="sm"
                          variant="secondary"
                          data-testid="inspector-quick-switch-prod-btn"
                          onClick={() => {
                            const prodConn = compatibleProdConnections[0]!;
                            onUpdateNode(node.id, (prev) => ({
                              ...prev,
                              connection_id: prodConn.id,
                              config: { ...prev.config, connector: prodConn.account_label },
                            }));
                          }}
                        >
                          Trocar para {compatibleProdConnections[0]!.account_label} (Produção)
                        </VtButton>
                      )}
                    </div>
                  )}

                  {/* Formulário dinâmico gerado a partir do input_schema da capacidade */}
                  {selectedCapability && selectedCapability.input_schema && (
                    <SchemaInputForm
                      node={node}
                      allNodes={allNodes}
                      edges={edges}
                      variables={variables}
                      schema={selectedCapability.input_schema}
                      riskProfile={selectedCapability.risk_profile}
                      capabilityLabel={selectedCapability.label}
                      onUpdateNode={onUpdateNode}
                    />
                  )}

                  {(!selectedConnection || selectedConnection.status !== "active") && (
                    <div
                      data-testid="inspector-missing-connection-alert"
                      className="flex items-start gap-2 rounded-[10px] border border-vt-warning/40 bg-vt-warning-bg px-2.5 py-2 text-[11px] text-vt-warning"
                    >
                      <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                      <div>
                        <p className="font-semibold">
                          {!selectedConnection
                            ? "Conexão corporativa ainda não vinculada"
                            : `Conexão selecionada requer atenção (${CONNECTION_STATUS_LABELS[selectedConnection.status]})`}
                        </p>
                        <Link
                          to="/integrations"
                          className="mt-0.5 inline-flex items-center gap-1 font-semibold underline"
                        >
                          Configurar ou reautorizar em /integrations
                          <ExternalLink aria-hidden className="size-3" />
                        </Link>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Campos Contextuais: INTELIGÊNCIA ARTIFICIAL (/agents & /ai-providers) ── */}
          {category === "ai" && (
            <div className="space-y-3 rounded-inner-card border border-vt-ai/30 bg-vt-ai-bg/45 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-ai">
                  <Bot aria-hidden className="size-3.5" />
                  Configuração de IA
                </p>
                <div className="flex items-center gap-2 text-[11px] font-semibold text-vt-ai">
                  <Link to="/agents" className="hover:underline">
                    /agents
                  </Link>
                  <span>·</span>
                  <Link to="/ai-providers" className="hover:underline">
                    /ai-providers
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-vt-ai/20 bg-vt-surface p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setAiMode("agent")}
                  className={cn(
                    "rounded-[8px] py-1.5 transition-colors",
                    aiMode === "agent"
                      ? "bg-vt-ai-bg text-vt-ai"
                      : "text-vt-muted-text hover:text-vt-graphite",
                  )}
                >
                  Agente (/agents)
                </button>
                <button
                  type="button"
                  onClick={() => setAiMode("direct")}
                  className={cn(
                    "rounded-[8px] py-1.5 transition-colors",
                    aiMode === "direct"
                      ? "bg-vt-ai-bg text-vt-ai"
                      : "text-vt-muted-text hover:text-vt-graphite",
                  )}
                >
                  Provedor direto
                </button>
              </div>

              {aiMode === "agent" ? (
                <div>
                  <label
                    htmlFor="inspector-agent-select"
                    className="flex items-center gap-1.5 text-[11px] font-semibold text-vt-graphite"
                  >
                    {selectedProvider && (
                      <ProviderLogo
                        brandKey={selectedProvider.kind}
                        name={selectedProvider.display_name}
                        size="xs"
                      />
                    )}
                    <span>Agente cadastrado na empresa</span>
                  </label>
                  <VtSelect
                    size="sm"
                    id="inspector-agent-select"
                    value={node.agent_id ?? ""}
                    onChange={(e) => {
                      const agentId = e.target.value || null;
                      const found = agents.find((a) => a.id === agentId);
                      onUpdateNode(node.id, (prev) => ({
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
                      }));
                    }}
                    containerClassName="mt-1"
                  >
                    <option value="">Selecionar agente do Estúdio…</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name} (
                        {a.role_kind === "coordinator" ? "Coordenador" : "Especialista"})
                      </option>
                    ))}
                  </VtSelect>
                </div>
              ) : (
                <div className="space-y-2">
                  <div>
                    <label
                      htmlFor="inspector-ai-provider"
                      className="flex items-center gap-1.5 text-[11px] font-semibold text-vt-graphite"
                    >
                      {selectedProvider && (
                        <ProviderLogo
                          brandKey={selectedProvider.kind}
                          name={selectedProvider.display_name}
                          size="xs"
                        />
                      )}
                      <span>Provedor de IA (/ai-providers)</span>
                    </label>
                    <VtSelect
                      size="sm"
                      id="inspector-ai-provider"
                      value={node.provider_id ?? ""}
                      onChange={(e) => {
                        const provId = e.target.value || null;
                        const found = aiProviders.find((p) => p.id === provId);
                        onUpdateNode(node.id, (prev) => ({
                          ...prev,
                          agent_id: null,
                          provider_id: provId,
                          model_id: found?.default_model_id ?? null,
                        }));
                      }}
                      containerClassName="mt-1"
                    >
                      <option value="">Herdar padrão da organização</option>
                      {aiProviders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.display_name} ({p.status === "active" ? "ativo" : p.status})
                        </option>
                      ))}
                    </VtSelect>
                  </div>

                  {selectedProvider && (
                    <div>
                      <label
                        htmlFor="inspector-ai-model"
                        className="block text-[11px] font-semibold text-vt-graphite"
                      >
                        Modelo
                      </label>
                      <VtSelect
                        size="sm"
                        id="inspector-ai-model"
                        value={node.model_id ?? selectedProvider.default_model_id}
                        onChange={(e) =>
                          onUpdateNode(node.id, (prev) => ({
                            ...prev,
                            model_id: e.target.value,
                          }))
                        }
                        containerClassName="mt-1"
                      >
                        {selectedProvider.available_models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </VtSelect>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="inspector-ai-prompt"
                  className="block text-[11px] font-semibold text-vt-graphite"
                >
                  Instrução / Prompt da tarefa de IA
                </label>
                <textarea
                  id="inspector-ai-prompt"
                  rows={2}
                  value={String(node.config["ai_prompt"] ?? "")}
                  onChange={(e) =>
                    onUpdateNode(node.id, (prev) => ({
                      ...prev,
                      config: { ...prev.config, ai_prompt: e.target.value },
                    }))
                  }
                  placeholder="Ex.: Analise divergências e recomende liberação ou glosa sem efetivar escrita externa."
                  className="mt-1 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 py-1.5 text-xs text-vt-graphite placeholder:text-vt-muted-text"
                />
              </div>
            </div>
          )}

          {/* Descrição / regra */}
          <div>
            <label
              htmlFor="inspector-node-desc"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Descrição / regra de negócio
            </label>
            <textarea
              id="inspector-node-desc"
              rows={2}
              value={node.description ?? ""}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  description: e.target.value,
                }))
              }
              placeholder="Descreva a tolerância, política fiscal ou instrução operacional desta etapa…"
              className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
            />
          </div>

          {/* Sistema conectado / conector */}
          <div>
            <label
              htmlFor="inspector-node-connector"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Sistema conectado / conector
            </label>
            <input
              id="inspector-node-connector"
              type="text"
              value={connector}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  config: {
                    ...prev.config,
                    connector: e.target.value,
                  },
                }))
              }
              placeholder="Ex.: SAP S/4HANA · MM, WMS, SEFAZ…"
              className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
            />
          </div>

          {/* Política de falha / Porta de quarentena */}
          <div>
            <label
              htmlFor="inspector-node-failure"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Tratamento de falha / quarentena
            </label>
            <VtSelect
              id="inspector-node-failure"
              value={failureMode}
              onChange={(e) => handleFailureModeChange(e.target.value as FailureMode)}
              containerClassName="mt-1.5"
            >
              {FAILURE_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </VtSelect>
            {failureMode === "quarantine" && (
              <p className="mt-1.5 flex items-start gap-1.5 rounded-[10px] border border-dashed border-vt-reconciliation/40 bg-vt-reconciliation-bg px-2.5 py-2 text-[11px] leading-relaxed text-vt-reconciliation">
                <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                Registros com erro são encaminhados à porta{" "}
                <code className="font-mono font-semibold">quarantined</code> sem travar os itens
                válidos do lote.
              </p>
            )}
          </div>

          {/* Campos específicos de governança para nós de aprovação humana */}
          {node.kind === "approval" && (
            <div className="space-y-3 rounded-inner-card border border-vt-warning/30 bg-vt-warning-bg/50 p-3.5">
              <p className="text-xs font-semibold text-vt-warning">Governança de alçada humana</p>
              <div>
                <label
                  htmlFor="inspector-approval-ceiling"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Teto de alçada (R$)
                </label>
                <input
                  id="inspector-approval-ceiling"
                  type="text"
                  inputMode="decimal"
                  value={ceilingDraft}
                  onChange={(e) => handleCeilingChange(e.target.value)}
                  placeholder="Ex.: 50000,00"
                  className="vt-num mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                />
                {ceilingError ? (
                  <p className="mt-1 text-[11px] font-medium text-vt-danger">{ceilingError}</p>
                ) : (
                  <p className="vt-num mt-1 text-[11px] text-vt-muted-text">
                    Valor exato salvo em centavos: {formatCentsBRL(ceilingCents)}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="inspector-approval-sla"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  SLA de aprovação (horas úteis)
                </label>
                <input
                  id="inspector-approval-sla"
                  type="number"
                  min={1}
                  max={720}
                  value={slaHours ?? ""}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    onUpdateNode(node.id, (prev) => ({
                      ...prev,
                      config: {
                        ...prev.config,
                        sla_hours: Number.isInteger(parsed) && parsed > 0 ? parsed : null,
                      },
                    }));
                  }}
                  className="vt-num mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                />
              </div>
            </div>
          )}

          {/* Conexões de saída */}
          {node.kind !== "terminal" && (
            <div className="space-y-2 border-t border-vt-border-subtle pt-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite">
                <Link2 aria-hidden className="size-3.5 text-vt-muted-text" />
                Conexões de saída ({outgoingEdges.length})
              </p>
              {outgoingEdges.length > 0 && (
                <ul className="space-y-1.5">
                  {outgoingEdges.map((edge) => {
                    const targetNode = allNodes.find((n) => n.id === edge.target);
                    const condLabel = formatEdgeCondition(edge.condition);
                    return (
                      <li
                        key={edge.id}
                        className="flex items-center justify-between gap-2 rounded-[10px] border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-vt-graphite">
                            → {targetNode?.label ?? edge.target}
                          </p>
                          {condLabel && (
                            <p className="text-[11px] text-vt-muted-text">{condLabel}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveEdge(edge.id)}
                          aria-label={`Remover conexão para ${targetNode?.label ?? edge.target}`}
                          className="rounded-md p-1 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-danger"
                        >
                          <Unlink className="size-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {connectableNodes.length > 0 && (
                <div className="flex flex-col gap-2 pt-1">
                  <div className="flex gap-1.5">
                    <VtSelect
                      size="sm"
                      aria-label="Conectar com etapa de destino"
                      value={targetToConnect}
                      onChange={(e) => setTargetToConnect(e.target.value)}
                      containerClassName="min-w-0 flex-1"
                    >
                      <option value="">Conectar à etapa…</option>
                      {connectableNodes.map((other) => (
                        <option key={other.id} value={other.id}>
                          {other.label}
                        </option>
                      ))}
                    </VtSelect>
                    <VtButton
                      size="sm"
                      variant="secondary"
                      disabled={!targetToConnect}
                      onClick={() => {
                        if (!targetToConnect) return;
                        onAddEdge(node.id, targetToConnect, edgeCondition.trim() || undefined);
                        setTargetToConnect("");
                        setEdgeCondition("");
                      }}
                    >
                      Conectar
                    </VtButton>
                  </div>
                  {targetToConnect && (
                    <input
                      type="text"
                      value={edgeCondition}
                      onChange={(e) => setEdgeCondition(e.target.value)}
                      placeholder="Condição opcional (ex.: approved, divergente)"
                      className="h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite placeholder:text-vt-muted-text"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Ação de remoção */}
          <div className="border-t border-vt-border-subtle pt-3.5">
            <VtButton
              variant="destructive"
              size="sm"
              className="w-full"
              onClick={() => onRemoveNode(node.id)}
            >
              <Trash2 aria-hidden className="size-3.5" />
              Remover etapa
            </VtButton>
          </div>
        </div>
      )}
    </div>
  );
}
