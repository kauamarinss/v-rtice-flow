import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Braces, Play, SlidersHorizontal, Trash2 } from "lucide-react";
import { SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { useActiveOrgId } from "@/components/vt/session";
import {
  resolveInitialAiMode,
  resolveInspectorHeaderBrand,
  resolveSelectedAiProvider,
  type AiConfigMode,
} from "@/domain/nodeInspector";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  AgentSummary,
  AiProviderConfig,
  ConnectorConnection,
  ConnectorDefinition,
  EnvironmentVariable,
  GraphEdge,
  GraphNode,
  NodeTestResult,
  WorkflowGraph,
  WorkflowStatus,
} from "@/types/verticeApi";
import { resolveNodeCategory } from "./nodeCatalog";
import { DataMappingPicker } from "./DataMappingPicker";
import { ActionNodeSection } from "./inspector/ActionNodeSection";
import { AiNodeSection } from "./inspector/AiNodeSection";
import { ApprovalGovernanceSection } from "./inspector/ApprovalGovernanceSection";
import {
  InspectorNodeFooterFields,
  InspectorNodeIdentityFields,
} from "./inspector/InspectorCommonFields";
import { InspectorEmptyState, InspectorHeader } from "./inspector/InspectorHeader";
import { InspectorOutgoingEdgesSection } from "./inspector/InspectorOutgoingEdgesSection";
import { InspectorTestTab } from "./inspector/InspectorTestTab";
import { LogicNodeSection } from "./inspector/LogicNodeSection";
import { TriggerNodeSection } from "./inspector/TriggerNodeSection";

export interface NodeInspectorPanelProps {
  workflowId: string;
  workflowStatus?: WorkflowStatus;
  node: GraphNode | null;
  allNodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  connections: readonly ConnectorConnection[];
  connectors: readonly ConnectorDefinition[];
  agents: readonly AgentSummary[];
  aiProviders: readonly AiProviderConfig[];
  variables: readonly EnvironmentVariable[];
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
  onRemoveNode: (nodeId: string) => void;
  onAddEdge: (sourceId: string, targetId: string, condition?: string) => void;
  onRemoveEdge: (edgeId: string) => void;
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
  const [aiModeState, setAiModeState] = useState<{ nodeId: string; mode: AiConfigMode } | null>(
    null,
  );
  const [lastTestState, setLastTestState] = useState<{
    nodeId: string;
    result: NodeTestResult;
  } | null>(null);
  const [testErrorState, setTestErrorState] = useState<{
    nodeId: string;
    message: string;
  } | null>(null);

  const activeOrgId = useActiveOrgId();
  const selectedConnIdForQuery = node?.connection_id ?? null;
  const { data: perConnectionCapabilities } = useQuery({
    queryKey: queryKeys.integrations.capabilities(activeOrgId, selectedConnIdForQuery),
    queryFn: () => getApiClient().listConnectionCapabilities(selectedConnIdForQuery!),
    enabled: activeOrgId !== null && Boolean(selectedConnIdForQuery),
  });

  const draftGraphForTest = useMemo<WorkflowGraph>(
    () => ({
      nodes: [...allNodes],
      edges: [...edges],
    }),
    [allNodes, edges],
  );

  const testNodeMutation = useMutation({
    mutationFn: async (targetNodeId: string) => {
      return getApiClient().testWorkflowNode(workflowId, targetNodeId, draftGraphForTest);
    },
    onMutate: () => {
      setTestErrorState(null);
    },
    onSuccess: (res, targetNodeId) => {
      setLastTestState({ nodeId: targetNodeId, result: res });
    },
    onError: (err, targetNodeId) => {
      setTestErrorState({
        nodeId: targetNodeId,
        message: err instanceof Error ? err.message : "Falha ao simular etapa.",
      });
    },
  });

  if (!node) {
    return <InspectorEmptyState />;
  }

  const category = resolveNodeCategory(node);
  const selectedConnection = connections.find((c) => c.id === node.connection_id) ?? null;
  const selectedConnectorSlug = selectedConnection?.connector_slug ?? node.connector_slug ?? null;
  const selectedConnectorDef = connectors.find((c) => c.slug === selectedConnectorSlug);
  const selectedAgent = node.agent_id ? (agents.find((a) => a.id === node.agent_id) ?? null) : null;
  const selectedProvider = resolveSelectedAiProvider(node, selectedAgent, aiProviders);

  const headerBrand = resolveInspectorHeaderBrand({
    category,
    nodeKind: node.kind,
    selectedConnectorSlug,
    selectedConnectorDef,
    selectedConnection,
    selectedProvider,
  });

  const aiMode =
    aiModeState && aiModeState.nodeId === node.id ? aiModeState.mode : resolveInitialAiMode(node);
  const activeTestResult = lastTestState?.nodeId === node.id ? lastTestState.result : null;
  const activeTestError = testErrorState?.nodeId === node.id ? testErrorState.message : null;

  return (
    <div data-testid="node-inspector-panel" className="space-y-4">
      <InspectorHeader node={node} headerBrand={headerBrand} />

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
        <InspectorTestTab
          isPending={testNodeMutation.isPending}
          errorMessage={activeTestError}
          lastTestResult={activeTestResult}
          onRunTest={() => testNodeMutation.mutate(node.id)}
        />
      )}

      {inspectorTab === "config" && (
        <div className="space-y-4">
          <InspectorNodeIdentityFields node={node} onUpdateNode={onUpdateNode} />

          {category === "trigger" && <TriggerNodeSection node={node} onUpdateNode={onUpdateNode} />}

          {category === "logic" && <LogicNodeSection node={node} onUpdateNode={onUpdateNode} />}

          {category === "action" && (
            <ActionNodeSection
              node={node}
              workflowStatus={workflowStatus}
              allNodes={allNodes}
              edges={edges}
              connections={connections}
              connectors={connectors}
              variables={variables}
              perConnectionCapabilities={perConnectionCapabilities}
              onUpdateNode={onUpdateNode}
            />
          )}

          {category === "ai" && (
            <AiNodeSection
              node={node}
              aiMode={aiMode}
              onAiModeChange={(mode) => setAiModeState({ nodeId: node.id, mode })}
              agents={agents}
              aiProviders={aiProviders}
              selectedProvider={selectedProvider}
              onUpdateNode={onUpdateNode}
            />
          )}

          <InspectorNodeFooterFields node={node} onUpdateNode={onUpdateNode} />

          {node.kind === "approval" && (
            <ApprovalGovernanceSection
              key={`approval-${node.id}`}
              node={node}
              onUpdateNode={onUpdateNode}
            />
          )}

          {node.kind !== "terminal" && (
            <InspectorOutgoingEdgesSection
              key={`edges-${node.id}`}
              node={node}
              allNodes={allNodes}
              edges={edges}
              onAddEdge={onAddEdge}
              onRemoveEdge={onRemoveEdge}
            />
          )}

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
