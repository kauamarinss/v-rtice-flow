import type {
  BlockingDependency,
  ConnectorConnection,
  GraphEdge,
  GraphNode,
  PatchOp,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";

export const MAX_HISTORY_ENTRIES = 50;

export interface GraphHistoryState {
  past: WorkflowGraph[];
  present: WorkflowGraph;
  future: WorkflowGraph[];
}

export interface WorkflowDraftFields {
  name: string;
  description: string;
  graph: WorkflowGraph;
}

export interface DraftGraphCounts {
  total: number;
  ai: number;
  deterministic: number;
  edges: number;
}

export function cloneGraph(graph: WorkflowGraph): WorkflowGraph {
  return JSON.parse(JSON.stringify(graph)) as WorkflowGraph;
}

export function graphsEqual(a: WorkflowGraph, b: WorkflowGraph): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function createGraphHistory(
  initialGraph: WorkflowGraph = { nodes: [], edges: [] },
): GraphHistoryState {
  return {
    past: [],
    present: cloneGraph(initialGraph),
    future: [],
  };
}

/**
 * Empilha um novo estado de grafo no histórico de desfazer/refazer, ignorando no-ops.
 */
export function pushGraphHistory(
  history: GraphHistoryState,
  nextGraph: WorkflowGraph,
  maxEntries: number = MAX_HISTORY_ENTRIES,
): GraphHistoryState {
  if (graphsEqual(history.present, nextGraph)) return history;
  const nextPast = [...history.past, cloneGraph(history.present)].slice(-maxEntries);
  return {
    past: nextPast,
    present: cloneGraph(nextGraph),
    future: [],
  };
}

/**
 * Registra um ponto de restauração antes de um arraste contínuo de nó no canvas.
 */
export function checkpointGraphHistory(
  history: GraphHistoryState,
  maxEntries: number = MAX_HISTORY_ENTRIES,
): GraphHistoryState {
  return {
    past: [...history.past, cloneGraph(history.present)].slice(-maxEntries),
    present: history.present,
    future: [],
  };
}

/**
 * Atualiza a posição de um nó no grafo atual sem gerar novo item no histórico.
 */
export function updatePresentNodePosition(
  history: GraphHistoryState,
  nodeId: string,
  pos: { x: number; y: number },
): GraphHistoryState {
  return {
    ...history,
    present: {
      ...history.present,
      nodes: history.present.nodes.map((node) =>
        node.id === nodeId ? { ...node, position: pos } : node,
      ),
    },
  };
}

/**
 * Desfaz a última alteração do histórico do grafo.
 */
export function undoGraphHistory(
  history: GraphHistoryState,
  maxEntries: number = MAX_HISTORY_ENTRIES,
): GraphHistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1]!;
  return {
    past: history.past.slice(0, -1),
    present: cloneGraph(previous),
    future: [cloneGraph(history.present), ...history.future].slice(0, maxEntries),
  };
}

/**
 * Refaz a próxima alteração previamente desfeita do histórico do grafo.
 */
export function redoGraphHistory(
  history: GraphHistoryState,
  maxEntries: number = MAX_HISTORY_ENTRIES,
): GraphHistoryState {
  if (history.future.length === 0) return history;
  const next = history.future[0]!;
  return {
    past: [...history.past, cloneGraph(history.present)].slice(-maxEntries),
    present: cloneGraph(next),
    future: history.future.slice(1),
  };
}

export function canUndoGraph(history: GraphHistoryState): boolean {
  return history.past.length > 0;
}

export function canRedoGraph(history: GraphHistoryState): boolean {
  return history.future.length > 0;
}

/**
 * Detecta se o rascunho local diverge do snapshot persistido do workflow.
 */
export function hasWorkflowUnsavedChanges(
  savedSnapshot: Pick<WorkflowDetail, "name" | "description" | "graph"> | null,
  draft: WorkflowDraftFields,
): boolean {
  if (!savedSnapshot) return false;
  return (
    draft.name !== savedSnapshot.name ||
    draft.description !== savedSnapshot.description ||
    !graphsEqual(draft.graph, savedSnapshot.graph)
  );
}

/**
 * Gera lista canônica de PatchOp entre o workflow persistido e o rascunho local.
 *
 * @migrate-to-backend A aplicação atômica de `PatchOp[]`, normalização estrutural e
 * verificação de controle otimista (`expected_revision` / `409 REVISION_CONFLICT`)
 * devem ser executadas no backend FastAPI em `PATCH /api/v1/workflows/{id}/draft`.
 */
export function diffWorkflowToPatchOps(
  saved: WorkflowDetail,
  draftName: string,
  draftDescription: string,
  draftGraph: WorkflowGraph,
): PatchOp[] {
  const ops: PatchOp[] = [];

  const metaChanges: { name?: string; description?: string } = {};
  if (draftName !== saved.name) metaChanges.name = draftName;
  if (draftDescription !== saved.description) metaChanges.description = draftDescription;
  if (metaChanges.name !== undefined || metaChanges.description !== undefined) {
    ops.push({ op: "update_metadata", changes: metaChanges });
  }

  const savedNodeMap = new Map(saved.graph.nodes.map((node) => [node.id, node]));
  const draftNodeMap = new Map(draftGraph.nodes.map((node) => [node.id, node]));

  const savedEdgeMap = new Map(saved.graph.edges.map((edge) => [edge.id, edge]));
  const draftEdgeMap = new Map(draftGraph.edges.map((edge) => [edge.id, edge]));

  for (const edge of saved.graph.edges) {
    if (!draftEdgeMap.has(edge.id)) {
      ops.push({ op: "remove_edge", edge_id: edge.id });
    }
  }

  for (const node of saved.graph.nodes) {
    if (!draftNodeMap.has(node.id)) {
      ops.push({ op: "remove_node", node_id: node.id });
    }
  }

  for (const node of draftGraph.nodes) {
    const prev = savedNodeMap.get(node.id);
    if (!prev) {
      ops.push({ op: "add_node", node });
    } else if (JSON.stringify(prev) !== JSON.stringify(node)) {
      const { id: _ignored, ...rest } = node;
      ops.push({ op: "update_node", node_id: node.id, changes: rest });
    }
  }

  for (const edge of draftGraph.edges) {
    const prev = savedEdgeMap.get(edge.id);
    if (!prev) {
      ops.push({ op: "add_edge", edge });
    } else if (JSON.stringify(prev) !== JSON.stringify(edge)) {
      ops.push({ op: "remove_edge", edge_id: edge.id });
      ops.push({ op: "add_edge", edge });
    }
  }

  return ops;
}

/**
 * Monta as operações de patch do rascunho preservando o nome atual caso o campo fique vazio.
 *
 * @migrate-to-backend A validação final de nome não vazio deve ocorrer também no schema FastAPI.
 */
export function buildWorkflowDraftPatchOps(
  saved: WorkflowDetail,
  draft: WorkflowDraftFields,
): PatchOp[] {
  return diffWorkflowToPatchOps(
    saved,
    draft.name.trim() || saved.name,
    draft.description,
    draft.graph,
  );
}

/**
 * Consolida dependências bloqueantes de exclusão do workflow (status ativo + bloqueios do servidor).
 *
 * @migrate-to-backend O bloqueio definitivo de exclusão de fluxos `published`/`shadow` ou com
 * dependências ativas deve ser garantido no endpoint `DELETE /api/v1/workflows/{id}` (`409 DEPENDENCY_CONFLICT`).
 */
export function computeWorkflowDeleteBlockingDependencies(
  savedSnapshot: Pick<WorkflowDetail, "id" | "code" | "name" | "status"> | null,
  serverBlocking: readonly BlockingDependency[],
): BlockingDependency[] {
  const map = new Map<string, BlockingDependency>();
  if (
    savedSnapshot &&
    (savedSnapshot.status === "published" || savedSnapshot.status === "shadow")
  ) {
    const statusLabel =
      savedSnapshot.status === "published" ? "Publicada em produção" : "Ativa em modo sombra";
    const dep: BlockingDependency = {
      id: savedSnapshot.id,
      label: `${savedSnapshot.code} · ${savedSnapshot.name} (${statusLabel})`,
      type: "workflow_status",
    };
    map.set(`${dep.type}:${dep.id}`, dep);
  }
  for (const dep of serverBlocking) {
    map.set(`${dep.type}:${dep.id}`, dep);
  }
  return [...map.values()];
}

export function computeDraftGraphCounts(graph: WorkflowGraph): DraftGraphCounts {
  const total = graph.nodes.length;
  const ai = graph.nodes.filter((node) => node.kind === "ai_agent").length;
  return {
    total,
    ai,
    deterministic: total - ai,
    edges: graph.edges.length,
  };
}

export function applyAssistantProposalToGraph(
  prev: WorkflowGraph,
  proposal: { mode: "replace" | "append"; nodes: GraphNode[]; edges: GraphEdge[] },
  overrideMode?: "replace" | "append",
): WorkflowGraph {
  const effectiveMode = overrideMode ?? proposal.mode;
  if (effectiveMode === "replace" || prev.nodes.length === 0) {
    return {
      nodes: proposal.nodes,
      edges: proposal.edges,
    };
  }
  const existingNodeIds = new Set(prev.nodes.map((n) => n.id));
  const existingEdgeIds = new Set(prev.edges.map((e) => e.id));
  return {
    nodes: [...prev.nodes, ...proposal.nodes.filter((n) => !existingNodeIds.has(n.id))],
    edges: [...prev.edges, ...proposal.edges.filter((e) => !existingEdgeIds.has(e.id))],
  };
}

export function remapGraphNodeConnections(
  prev: WorkflowGraph,
  nodeToConn: Record<string, string>,
  connections: readonly ConnectorConnection[],
): WorkflowGraph {
  const connMap = new Map(connections.map((c) => [c.id, c]));
  return {
    ...prev,
    nodes: prev.nodes.map((node) => {
      const targetConnId = nodeToConn[node.id];
      if (!targetConnId) return node;
      const targetConn = connMap.get(targetConnId);
      return {
        ...node,
        connection_id: targetConnId,
        config: {
          ...node.config,
          connector: targetConn?.account_label ?? node.config["connector"] ?? "",
        },
      };
    }),
  };
}
