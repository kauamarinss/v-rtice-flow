import { Link } from "@tanstack/react-router";
import { AlertTriangle, ExternalLink, Plug, ShieldAlert } from "lucide-react";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import {
  HTTP_METHOD_OPTIONS,
  applyCapabilitySelection,
  applyConnectionSelection,
  filterSelectableConnections,
  findCompatibleProductionConnections,
  isDraftConnectionBlockedInPublished,
  isMcpActionNode,
  isMcpFlowBlockedByDrift,
  resolveAvailableCapabilities,
  resolveSelectedMcpPolicy,
} from "@/domain/nodeInspector";
import {
  CONNECTION_ENVIRONMENT_LABELS,
  CONNECTION_STATUS_LABELS,
  MCP_CONNECTOR_SLUG,
  MCP_INPUT_REQUIRED_LABELS,
  MCP_PERMISSION_MODE_LABELS,
  MCP_SUSPENSION_SCOPE_LABELS,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import type {
  ConnectorCapability,
  ConnectorConnection,
  ConnectorDefinition,
  EnvironmentVariable,
  GraphEdge,
  GraphNode,
  WorkflowStatus,
} from "@/types/verticeApi";
import { SchemaInputForm } from "../SchemaInputForm";

export interface ActionNodeSectionProps {
  node: GraphNode;
  workflowStatus?: WorkflowStatus | undefined;
  allNodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  connections: readonly ConnectorConnection[];
  connectors: readonly ConnectorDefinition[];
  variables: readonly EnvironmentVariable[];
  perConnectionCapabilities?: readonly ConnectorCapability[] | undefined;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
}

export function ActionNodeSection({
  node,
  workflowStatus,
  allNodes,
  edges,
  connections,
  connectors,
  variables,
  perConnectionCapabilities,
  onUpdateNode,
}: ActionNodeSectionProps) {
  const selectedConnection = connections.find((c) => c.id === node.connection_id) ?? null;
  const selectedConnectorSlug = selectedConnection?.connector_slug ?? node.connector_slug ?? null;
  const isMcpNode = isMcpActionNode(node, selectedConnectorSlug);
  const selectableConnections = filterSelectableConnections(connections, isMcpNode);
  const selectedConnectorDef = connectors.find((c) => c.slug === selectedConnectorSlug);
  const availableCapabilities = resolveAvailableCapabilities({
    isMcpNode,
    perConnectionCapabilities,
    connectorDef: selectedConnectorDef,
    selectedConnection,
    currentCapabilityKey: node.capability_key,
  });
  const selectedCapability =
    availableCapabilities.find((cap) => cap.key === node.capability_key) ?? null;
  const selectedMcpPolicy = resolveSelectedMcpPolicy(selectedCapability, selectedConnection);
  const mcpFlowBlockedByDrift = isMcpFlowBlockedByDrift(selectedMcpPolicy);
  const draftConnBlockedInPublished = isDraftConnectionBlockedInPublished(
    workflowStatus,
    selectedConnection,
  );
  const compatibleProdConnections = findCompatibleProductionConnections(
    connections,
    selectedConnection,
  );

  return (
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
              {HTTP_METHOD_OPTIONS.map((m) => (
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
              <span>{isMcpNode ? "Servidor MCP conectado" : "Conexão ativa da empresa"}</span>
            </label>
            <VtSelect
              size="sm"
              id="inspector-connection-select"
              value={node.connection_id ?? ""}
              onChange={(e) => {
                const connId = e.target.value || null;
                onUpdateNode(node.id, (prev) =>
                  applyConnectionSelection(prev, connId, connections, connectors),
                );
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
                  onUpdateNode(node.id, (prev) =>
                    applyCapabilitySelection(prev, capKey, availableCapabilities),
                  );
                }}
                containerClassName="mt-1"
              >
                <option value="">
                  {isMcpNode ? "Selecionar ferramenta MCP…" : "Selecionar capacidade…"}
                </option>
                {availableCapabilities.map((cap) => {
                  const pol =
                    cap.mcp_policy ?? selectedConnection?.mcp_metadata?.tool_policies?.[cap.key];
                  const suspendedSuffix =
                    pol && pol.suspension_scope === "flows_and_agents" ? " · [SUSPENSA]" : "";
                  return (
                    <option key={cap.key} value={cap.key}>
                      {cap.label} ({cap.key}){suspendedSuffix}
                    </option>
                  );
                })}
              </VtSelect>
            </div>
          )}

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
                  Política MCP · {MCP_PERMISSION_MODE_LABELS[selectedMcpPolicy.permission_mode]}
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
                  {MCP_SUSPENSION_SCOPE_LABELS[selectedMcpPolicy.suspension_scope]} — revise e
                  aprove a alteração em /integrations/mcp-server.
                </p>
              )}
            </div>
          )}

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
                    A conta <strong>{selectedConnection.account_label}</strong> está no ambiente
                    Rascunho e não pode operar em fluxos publicados. Troque para uma conexão de
                    Produção.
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
  );
}
