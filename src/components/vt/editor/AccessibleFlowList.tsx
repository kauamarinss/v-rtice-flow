import { useRef } from "react";
import { AlertTriangle, LayoutGrid, List, Plus, ShieldAlert, Sparkles } from "lucide-react";
import { GlassChrome, OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { EmptyState } from "@/components/vt/EmptyState";
import { cn } from "@/lib/utils";
import type { ConnectorConnection, ValidationIssue, WorkflowGraph } from "@/types/verticeApi";
import { formatEdgeCondition, hasQuarantinePort } from "./graphUtils";
import {
  NODE_CATEGORY_META,
  getNodeDependencyWarning,
  getSubtypeLabel,
  resolveNodeCategory,
} from "./nodeCatalog";

export interface AccessibleFlowListProps {
  graph: WorkflowGraph;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onOpenCatalog: () => void;
  onSwitchToCanvas: () => void;
  onToggleAssistant: () => void;
  assistantOpen: boolean;
  connections: readonly ConnectorConnection[];
  validationIssues: readonly ValidationIssue[];
  /** Aviso exibido quando a viewport é < 1024px e o modo Lista acessível é ativado automaticamente. */
  viewportNotice?: string;
  /** Quando false (< 1024px), oculta o botão de voltar ao canvas visual. */
  canSwitchToCanvas?: boolean;
}

export function AccessibleFlowList({
  graph,
  selectedNodeId,
  onSelectNode,
  onOpenCatalog,
  onSwitchToCanvas,
  onToggleAssistant,
  assistantOpen,
  connections,
  validationIssues,
  viewportNotice,
  canSwitchToCanvas = true,
}: AccessibleFlowListProps) {
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const nodeLabelById = new Map(graph.nodes.map((n) => [n.id, n.label]));

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>, index: number) => {
    const total = graph.nodes.length;
    if (total === 0) return;

    let nextIndex: number | null = null;
    if (e.key === "ArrowDown") nextIndex = (index + 1) % total;
    if (e.key === "ArrowUp") nextIndex = (index - 1 + total) % total;
    if (e.key === "Home") nextIndex = 0;
    if (e.key === "End") nextIndex = total - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      const targetNode = graph.nodes[nextIndex];
      if (targetNode) {
        onSelectNode(targetNode.id);
        rowRefs.current[nextIndex]?.focus();
      }
      return;
    }

    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const current = graph.nodes[index];
      if (current) onSelectNode(current.id);
    }
  };

  return (
    <div
      data-testid="accessible-flow-list"
      className="flex h-full min-h-0 flex-col justify-between gap-3 overflow-hidden"
    >
      {viewportNotice && (
        <div
          role="status"
          data-testid="canvas-viewport-notice"
          className="vt-surface-opaque shrink-0 rounded-inner-card border border-vt-info/30 bg-vt-info-bg/70 px-4 py-2.5 text-xs font-medium text-vt-info"
        >
          {viewportNotice}
        </div>
      )}

      <OpaqueSurface
        variant="table"
        className="vt-scrollbar-subtle flex min-h-0 flex-1 flex-col overflow-y-auto"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vt-border-subtle px-5 py-4">
          <div>
            <h2 className="font-brand text-base font-bold text-vt-graphite">
              Lista acessível de etapas ({graph.nodes.length})
            </h2>
            <p className="text-xs text-vt-muted-text">
              Navegue pelas linhas com as setas ↑ / ↓, Home / End e pressione Enter para inspecionar
              e editar cada etapa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <VtButton size="sm" variant="secondary" onClick={onOpenCatalog}>
              <Plus aria-hidden className="size-3.5" />
              Adicionar etapa
            </VtButton>
            {canSwitchToCanvas && (
              <VtButton size="sm" variant="secondary" onClick={onSwitchToCanvas}>
                <LayoutGrid aria-hidden className="size-3.5" />
                Voltar para Canvas
              </VtButton>
            )}
          </div>
        </div>

        {graph.nodes.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={List}
              title="Nenhuma etapa cadastrada"
              description="Adicione a primeira etapa pelo catálogo ou gere um rascunho no Assistente Vértice."
              action={
                <VtButton size="sm" variant="primary" onClick={onOpenCatalog}>
                  <Plus aria-hidden className="size-3.5" />
                  Adicionar etapa
                </VtButton>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-vt-border-subtle bg-vt-surface-subtle text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                  <th scope="col" className="px-4 py-3">
                    #
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Etapa
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Família / Tipo
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Entradas
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Saídas
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status / Governança
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vt-border-subtle">
                {graph.nodes.map((node, index) => {
                  const cat = resolveNodeCategory(node);
                  const catMeta = NODE_CATEGORY_META[cat];
                  const Icon = catMeta.icon;
                  const incoming = graph.edges.filter((ed) => ed.target === node.id);
                  const outgoing = graph.edges.filter((ed) => ed.source === node.id);
                  const selected = node.id === selectedNodeId;
                  const depWarning = getNodeDependencyWarning(node, connections);
                  const issue = validationIssues.find((i) => i.node_id === node.id);
                  const subtypeLabel = getSubtypeLabel(node.subtype);
                  const stepKey =
                    typeof node.config["step_key"] === "string" ? node.config["step_key"] : null;

                  return (
                    <tr
                      key={node.id}
                      ref={(el) => {
                        rowRefs.current[index] = el;
                      }}
                      tabIndex={0}
                      role="row"
                      aria-selected={selected}
                      data-testid={`accessible-row-${node.id}`}
                      onClick={() => onSelectNode(node.id)}
                      onKeyDown={(e) => handleRowKeyDown(e, index)}
                      className={cn(
                        "cursor-pointer transition-colors outline-none focus-visible:bg-vt-orange-mist/60",
                        selected
                          ? "bg-vt-orange-mist/50"
                          : "bg-vt-surface hover:bg-vt-surface-subtle",
                      )}
                    >
                      <td className="vt-num whitespace-nowrap px-4 py-3 font-mono text-[11px] text-vt-muted-text">
                        {index + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[8px]",
                              catMeta.iconBoxClass,
                            )}
                          >
                            <Icon aria-hidden className="size-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-vt-graphite">{node.label}</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-vt-muted-text">
                              <code className="font-mono">{node.id}</code>
                              {stepKey && (
                                <code className="rounded bg-vt-surface-hover px-1 py-0.5 font-mono text-[10px] text-vt-graphite">
                                  {stepKey}
                                </code>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                            catMeta.pillClass,
                          )}
                        >
                          {catMeta.label}
                        </span>
                        {subtypeLabel && (
                          <p className="mt-1 text-[11px] text-vt-muted-text">{subtypeLabel}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-vt-muted-text">
                        {incoming.length === 0 ? (
                          <span>— (origem)</span>
                        ) : (
                          <ul className="space-y-0.5">
                            {incoming.map((ed) => (
                              <li key={ed.id}>← {nodeLabelById.get(ed.source) ?? ed.source}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-4 py-3 text-vt-muted-text">
                        {outgoing.length === 0 ? (
                          <span>— (terminal)</span>
                        ) : (
                          <ul className="space-y-0.5">
                            {outgoing.map((ed) => {
                              const cond = formatEdgeCondition(ed.condition);
                              return (
                                <li key={ed.id}>
                                  → {nodeLabelById.get(ed.target) ?? ed.target}
                                  {cond ? ` (${cond})` : ""}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {hasQuarantinePort(node) && (
                            <span className="inline-flex items-center gap-1 rounded-pill bg-vt-reconciliation-bg px-2 py-0.5 text-[10px] font-semibold text-vt-reconciliation">
                              <ShieldAlert aria-hidden className="size-3" />
                              Quarentena
                            </span>
                          )}
                          {depWarning && (
                            <span className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                              <AlertTriangle aria-hidden className="size-3" />
                              {depWarning}
                            </span>
                          )}
                          {issue && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[10px] font-semibold",
                                issue.severity === "error"
                                  ? "bg-vt-danger-bg text-vt-danger"
                                  : "bg-vt-warning-bg text-vt-warning",
                              )}
                            >
                              {issue.severity === "error" ? "Erro estrutural" : "Aviso"}
                            </span>
                          )}
                          {!hasQuarantinePort(node) && !depWarning && !issue && (
                            <span className="text-[11px] text-vt-muted-text">Regular</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </OpaqueSurface>

      {/* Dock flutuante unificado para alternar rapidamente de volta ao Canvas */}
      <div className="flex shrink-0 justify-center">
        <GlassChrome
          layer="toolbar"
          role="toolbar"
          aria-label="Ferramentas do modo lista acessível"
          className="inline-flex flex-wrap items-center gap-1"
        >
          <button
            type="button"
            onClick={onOpenCatalog}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-control px-2.5 text-xs font-semibold text-vt-orange-deep transition-colors hover:bg-vt-orange-mist"
          >
            <Plus aria-hidden className="size-3.5" />
            Adicionar etapa
          </button>
          {canSwitchToCanvas && (
            <>
              <span aria-hidden className="mx-0.5 h-5 w-px bg-vt-border" />
              <button
                type="button"
                onClick={onSwitchToCanvas}
                aria-pressed={false}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-control px-2.5 text-xs font-semibold text-vt-graphite hover:bg-vt-surface-hover"
              >
                <LayoutGrid aria-hidden className="size-3.5" />
                Canvas
              </button>
            </>
          )}
          <button
            type="button"
            aria-pressed={true}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-control bg-vt-orange-mist px-2.5 text-xs font-semibold text-vt-orange-deep"
          >
            <List aria-hidden className="size-3.5" />
            Lista acessível
          </button>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-vt-border" />
          <button
            type="button"
            onClick={onToggleAssistant}
            aria-pressed={assistantOpen}
            className={cn(
              "inline-flex min-h-[34px] items-center gap-1.5 rounded-control px-2.5 text-xs font-semibold",
              assistantOpen ? "bg-vt-ai-bg text-vt-ai" : "text-vt-ai hover:bg-vt-ai-bg/75",
            )}
          >
            <Sparkles aria-hidden className="size-3.5" />
            Assistente Vértice
          </button>
        </GlassChrome>
      </div>
    </div>
  );
}
