import { useState } from "react";
import { Link2, Unlink } from "lucide-react";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import { getConnectableTargetNodes, getOutgoingEdges } from "@/domain/nodeInspector";
import type { GraphEdge, GraphNode } from "@/types/verticeApi";
import { formatEdgeCondition } from "../graphUtils";

export interface InspectorOutgoingEdgesSectionProps {
  node: GraphNode;
  allNodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  onAddEdge: (sourceId: string, targetId: string, condition?: string) => void;
  onRemoveEdge: (edgeId: string) => void;
}

export function InspectorOutgoingEdgesSection({
  node,
  allNodes,
  edges,
  onAddEdge,
  onRemoveEdge,
}: InspectorOutgoingEdgesSectionProps) {
  const [targetToConnect, setTargetToConnect] = useState("");
  const [edgeCondition, setEdgeCondition] = useState("");

  const outgoingEdges = getOutgoingEdges(node.id, edges);
  const connectableNodes = getConnectableTargetNodes(node.id, allNodes, outgoingEdges);

  return (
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
                  {condLabel && <p className="text-[11px] text-vt-muted-text">{condLabel}</p>}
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
  );
}
