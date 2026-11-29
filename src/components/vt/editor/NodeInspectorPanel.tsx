import { useEffect, useState } from "react";
import { Link2, MousePointerClick, ShieldAlert, Trash2, Unlink } from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import { formatCentsBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { GraphEdge, GraphNode, NodeKind } from "@/types/verticeApi";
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

export interface NodeInspectorPanelProps {
  node: GraphNode | null;
  allNodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
  onRemoveNode: (nodeId: string) => void;
  onAddEdge: (sourceId: string, targetId: string, condition?: string) => void;
  onRemoveEdge: (edgeId: string) => void;
}

export function NodeInspectorPanel({
  node,
  allNodes,
  edges,
  onUpdateNode,
  onRemoveNode,
  onAddEdge,
  onRemoveEdge,
}: NodeInspectorPanelProps) {
  const [ceilingDraft, setCeilingDraft] = useState("");
  const [ceilingError, setCeilingError] = useState<string | null>(null);
  const [targetToConnect, setTargetToConnect] = useState("");
  const [edgeCondition, setEdgeCondition] = useState("");

  useEffect(() => {
    if (!node) return;
    setCeilingDraft(formatCentsForInput(getApprovalCeilingCents(node)));
    setCeilingError(null);
    setTargetToConnect("");
    setEdgeCondition("");
  }, [node?.id]);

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
          Clique em qualquer nó do canvas para editar nome, regra, conector, política de quarentena ou teto de alçada.
        </p>
      </div>
    );
  }

  const meta = NODE_KIND_META[node.kind];
  const Icon = meta.icon;
  const failureMode = getFailureMode(node);
  const connector = getNodeConnector(node);
  const slaHours = getApprovalSlaHours(node);
  const ceilingCents = getApprovalCeilingCents(node);
  const stepKey = typeof node.config["step_key"] === "string" ? node.config["step_key"] : null;

  const outgoingEdges = edges.filter((e) => e.source === node.id);
  const connectableNodes = allNodes.filter(
    (other) =>
      other.id !== node.id &&
      !outgoingEdges.some((e) => e.target === other.id),
  );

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

  return (
    <div data-testid="node-inspector-panel" className="space-y-4">
      {/* Cabeçalho do nó selecionado */}
      <div className="flex items-start gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-[10px]",
            meta.iconBoxClass,
          )}
        >
          <Icon aria-hidden className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn("rounded-pill px-2 py-0.5 text-[11px] font-semibold", meta.pillClass)}>
              {meta.label}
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

      {/* Nome da etapa */}
      <div>
        <label htmlFor="inspector-node-label" className="block text-xs font-semibold text-vt-graphite">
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
        <label htmlFor="inspector-node-kind" className="block text-xs font-semibold text-vt-graphite">
          Classificação da etapa
        </label>
        <select
          id="inspector-node-kind"
          value={node.kind}
          onChange={(e) =>
            onUpdateNode(node.id, (prev) => ({
              ...prev,
              kind: e.target.value as NodeKind,
            }))
          }
          className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        >
          {NODE_KIND_ORDER.map((k) => (
            <option key={k} value={k}>
              {NODE_KIND_META[k].label}
            </option>
          ))}
        </select>
      </div>

      {/* Descrição / regra */}
      <div>
        <label htmlFor="inspector-node-desc" className="block text-xs font-semibold text-vt-graphite">
          Descrição / regra de negócio
        </label>
        <textarea
          id="inspector-node-desc"
          rows={3}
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
        <label htmlFor="inspector-node-connector" className="block text-xs font-semibold text-vt-graphite">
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
        <label htmlFor="inspector-node-failure" className="block text-xs font-semibold text-vt-graphite">
          Tratamento de falha / quarentena
        </label>
        <select
          id="inspector-node-failure"
          value={failureMode}
          onChange={(e) => handleFailureModeChange(e.target.value as FailureMode)}
          className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        >
          {FAILURE_MODE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {failureMode === "quarantine" && (
          <p className="mt-1.5 flex items-start gap-1.5 rounded-[10px] border border-dashed border-vt-reconciliation/40 bg-vt-reconciliation-bg px-2.5 py-2 text-[11px] leading-relaxed text-vt-reconciliation">
            <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Registros com erro são encaminhados à porta <code className="font-mono font-semibold">quarantined</code> sem travar os itens válidos do lote.
          </p>
        )}
      </div>

      {/* Campos específicos de governança para nós de aprovação humana */}
      {node.kind === "approval" && (
        <div className="space-y-3 rounded-inner-card border border-vt-warning/30 bg-vt-warning-bg/50 p-3.5">
          <p className="text-xs font-semibold text-vt-warning">
            Governança de alçada humana
          </p>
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
                <select
                  aria-label="Conectar com etapa de destino"
                  value={targetToConnect}
                  onChange={(e) => setTargetToConnect(e.target.value)}
                  className="h-9 min-w-0 flex-1 rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
                >
                  <option value="">Conectar à etapa…</option>
                  {connectableNodes.map((other) => (
                    <option key={other.id} value={other.id}>
                      {other.label}
                    </option>
                  ))}
                </select>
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
  );
}
