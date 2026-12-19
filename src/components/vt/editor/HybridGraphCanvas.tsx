import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cog,
  LayoutGrid,
  List,
  Maximize2,
  Plus,
  Redo2,
  ShieldAlert,
  Sparkles,
  Undo2,
  UserCheck,
  Workflow,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { GlassChrome } from "@/components/vt/surfaces";
import { EmptyState } from "@/components/vt/EmptyState";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { cn } from "@/lib/utils";
import type {
  AgentSummary,
  AiProviderConfig,
  ConnectorConnection,
  ConnectorDefinition,
  GraphNode,
  ValidationIssue,
  WorkflowGraph,
} from "@/types/verticeApi";
import {
  NODE_HEIGHT,
  NODE_KIND_META,
  NODE_WIDTH,
  formatEdgeCondition,
  hasQuarantinePort,
} from "./graphUtils";
import { NODE_CATEGORY_META, getNodeDependencyWarning, resolveNodeCategory } from "./nodeCatalog";

export interface HybridGraphCanvasProps {
  graph: WorkflowGraph;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onMoveNode: (nodeId: string, pos: { x: number; y: number }) => void;
  onMoveNodeStart?: () => void;
  onAddNode: (kind: "deterministic" | "ai_agent" | "approval") => void;
  onOpenCatalog: () => void;
  viewMode: "canvas" | "list";
  onViewModeChange: (next: "canvas" | "list") => void;
  onToggleAssistant: () => void;
  assistantOpen: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  connections?: readonly ConnectorConnection[];
  connectors?: readonly ConnectorDefinition[];
  agents?: readonly AgentSummary[];
  aiProviders?: readonly AiProviderConfig[];
  simulatedNodeIds: readonly string[];
  validationIssues: readonly ValidationIssue[];
  fitRequestKey: number;
}

const MIN_ZOOM = 0.45;
const MIN_FIT_ZOOM = 0.52;
const MAX_ZOOM = 1.45;
const ZOOM_STEP = 0.12;

export function HybridGraphCanvas({
  graph,
  selectedNodeId,
  onSelectNode,
  onMoveNode,
  onMoveNodeStart,
  onAddNode,
  onOpenCatalog,
  viewMode,
  onViewModeChange,
  onToggleAssistant,
  assistantOpen,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  connections = [],
  connectors = [],
  agents = [],
  aiProviders = [],
  simulatedNodeIds,
  validationIssues,
  fitRequestKey,
}: HybridGraphCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(0.86);
  const [pan, setPan] = useState({ x: 28, y: 48 });
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const panDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const nodeDragRef = useRef<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const simulatedIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    simulatedNodeIds.forEach((id, idx) => map.set(id, idx + 1));
    return map;
  }, [simulatedNodeIds]);

  const issueByNodeId = useMemo(() => {
    const map = new Map<string, ValidationIssue>();
    for (const issue of validationIssues) {
      if (!issue.node_id) continue;
      const existing = map.get(issue.node_id);
      if (!existing || (existing.severity === "warning" && issue.severity === "error")) {
        map.set(issue.node_id, issue);
      }
    }
    return map;
  }, [validationIssues]);

  const fitView = useCallback(() => {
    const el = viewportRef.current;
    if (graph.nodes.length === 0) {
      setZoom(1);
      setPan({ x: 24, y: 44 });
      return;
    }

    const minX = Math.min(...graph.nodes.map((n) => n.position.x));
    const minY = Math.min(...graph.nodes.map((n) => n.position.y));
    const maxX = Math.max(...graph.nodes.map((n) => n.position.x + NODE_WIDTH));
    const maxY = Math.max(
      ...graph.nodes.map((n) => {
        const extraBadges =
          (hasQuarantinePort(n) ? 30 : 0) + (getNodeDependencyWarning(n, connections) ? 28 : 0);
        return n.position.y + NODE_HEIGHT + extraBadges;
      }),
    );

    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);

    const rect = el?.getBoundingClientRect();
    const viewW = rect && rect.width > 0 ? rect.width : el?.clientWidth || 880;
    const viewH = rect && rect.height > 0 ? rect.height : el?.clientHeight || 540;

    // Reserva faixa superior da legenda e faixa inferior do dock horizontal compacto
    const topSafe = 44;
    const bottomSafe = dockCollapsed ? 48 : 64;
    const usableH = Math.max(160, viewH - topSafe - bottomSafe);
    const padX = 36;
    const padY = 24;

    const scaleX = (viewW - padX * 2) / contentW;
    const scaleY = (usableH - padY * 2) / contentH;
    const rawZoom = Math.min(scaleX, scaleY);
    const nextZoom = Math.min(1.05, Math.max(MIN_FIT_ZOOM, rawZoom));
    const clampedZoom = Math.round(nextZoom * 100) / 100;

    const centeredX = Math.round((viewW - contentW * clampedZoom) / 2 - minX * clampedZoom);
    const centeredY = Math.round(
      topSafe + (usableH - contentH * clampedZoom) / 2 - minY * clampedZoom,
    );

    setZoom(clampedZoom);
    setPan({ x: centeredX, y: centeredY });
  }, [graph.nodes, connections, dockCollapsed]);

  // Ref para chamar fitView após pintura real do container sem re-enquadrar durante drag de nó
  const fitViewRef = useRef(fitView);
  fitViewRef.current = fitView;

  useEffect(() => {
    const rafId =
      typeof window !== "undefined" && typeof window.requestAnimationFrame === "function"
        ? window.requestAnimationFrame(() => fitViewRef.current())
        : null;
    if (rafId === null) {
      fitViewRef.current();
    }
    return () => {
      if (rafId !== null && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [fitRequestKey]);

  const handleZoomIn = () =>
    setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100));
  const handleZoomOut = () =>
    setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100));

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-graph-node], [data-canvas-dock]")) return;
    onSelectNode(null);
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handleNodePointerDown = (e: React.PointerEvent<HTMLButtonElement>, node: GraphNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    nodeDragRef.current = {
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: node.position.x,
      originY: node.position.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (nodeDragRef.current) {
      const dx = (e.clientX - nodeDragRef.current.startClientX) / zoom;
      const dy = (e.clientY - nodeDragRef.current.startClientY) / zoom;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        if (!nodeDragRef.current.moved) {
          nodeDragRef.current.moved = true;
          onMoveNodeStart?.();
        }
        onMoveNode(nodeDragRef.current.nodeId, {
          x: Math.round(nodeDragRef.current.originX + dx),
          y: Math.round(nodeDragRef.current.originY + dy),
        });
      }
      return;
    }

    if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      setPan({
        x: Math.round(panDragRef.current.originX + dx),
        y: Math.round(panDragRef.current.originY + dy),
      });
    }
  };

  const handlePointerUp = () => {
    panDragRef.current = null;
    nodeDragRef.current = null;
  };

  const nodeMap = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes]);

  const stageBounds = useMemo(() => {
    if (graph.nodes.length === 0) return { width: 1200, height: 600 };
    const maxX = Math.max(...graph.nodes.map((n) => n.position.x + NODE_WIDTH + 160), 1200);
    const maxY = Math.max(...graph.nodes.map((n) => n.position.y + NODE_HEIGHT + 160), 600);
    return { width: maxX, height: maxY };
  }, [graph.nodes]);

  const zoomPercent = Math.round(zoom * 100);

  return (
    <div
      ref={viewportRef}
      data-testid="hybrid-graph-canvas"
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="relative isolate h-full min-h-[360px] w-full overflow-hidden rounded-chart border border-vt-border-subtle bg-vt-canvas select-none"
      style={{
        backgroundImage: "radial-gradient(rgba(34, 35, 33, 0.14) 1px, transparent 1px)",
        backgroundSize: `${Math.max(12, Math.round(20 * zoom))}px ${Math.max(12, Math.round(20 * zoom))}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      {/* Legenda discreta em linha única no topo esquerdo do canvas */}
      <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex max-w-[calc(100%-24px)] flex-wrap items-center gap-1.5 text-[10px] font-medium text-vt-muted-text">
        <span className="inline-flex items-center gap-1 rounded-pill border border-vt-info/25 bg-vt-surface/95 px-2 py-0.5 text-vt-info shadow-vt-xs">
          Gatilho
        </span>
        <span className="inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface/95 px-2 py-0.5 text-vt-graphite shadow-vt-xs">
          <Cog aria-hidden className="size-3 text-vt-muted-text" />
          Lógica / Dados
        </span>
        <span className="inline-flex items-center gap-1 rounded-pill border border-vt-orange-deep/25 bg-vt-surface/95 px-2 py-0.5 text-vt-orange-deep shadow-vt-xs">
          Ação / Integração
        </span>
        <span className="inline-flex items-center gap-1 rounded-pill border border-vt-ai/25 bg-vt-surface/95 px-2 py-0.5 text-vt-ai shadow-vt-xs">
          <Bot aria-hidden className="size-3" />
          Agente de IA
        </span>
        <span className="inline-flex items-center gap-1 rounded-pill border border-vt-warning/30 bg-vt-surface/95 px-2 py-0.5 text-vt-warning shadow-vt-xs">
          <UserCheck aria-hidden className="size-3" />
          Governança
        </span>
        <span className="hidden items-center gap-1 rounded-pill border border-dashed border-vt-reconciliation/40 bg-vt-surface/95 px-2 py-0.5 text-vt-reconciliation shadow-vt-xs sm:inline-flex">
          <ShieldAlert aria-hidden className="size-3" />
          Porta quarantined
        </span>
      </div>

      {graph.nodes.length === 0 ? (
        <div className="flex h-full items-center justify-center px-6 pb-14">
          <div className="max-w-md rounded-card border border-vt-border-subtle bg-vt-surface p-2 shadow-vt-xs">
            <EmptyState
              icon={Workflow}
              title="Canvas pronto para desenhar"
              description="Abra o catálogo (+ Adicionar etapa) no dock abaixo ou peça ao Assistente Vértice para estruturar o primeiro rascunho no grafo."
            />
          </div>
        </div>
      ) : (
        <div
          data-testid="graph-stage"
          data-zoom={zoom.toFixed(2)}
          data-pan-x={pan.x}
          data-pan-y={pan.y}
          style={{
            width: `${stageBounds.width}px`,
            height: `${stageBounds.height}px`,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "0 0",
          }}
          className="relative z-0"
        >
          {/* Camada SVG de conexões */}
          <svg
            aria-hidden="true"
            width={stageBounds.width}
            height={stageBounds.height}
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            <defs>
              <marker
                id="vt-arrow-default"
                markerWidth="8"
                markerHeight="8"
                refX="7"
                refY="4"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#A6A8A2" />
              </marker>
              <marker
                id="vt-arrow-sim"
                markerWidth="8"
                markerHeight="8"
                refX="7"
                refY="4"
                orient="auto"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="#177245" />
              </marker>
            </defs>

            {graph.edges.map((edge) => {
              const src = nodeMap.get(edge.source);
              const tgt = nodeMap.get(edge.target);
              if (!src || !tgt) return null;

              const x1 = src.position.x + NODE_WIDTH;
              const y1 = src.position.y + NODE_HEIGHT / 2;
              const x2 = tgt.position.x;
              const y2 = tgt.position.y + NODE_HEIGHT / 2;
              const dx = Math.max(52, Math.abs(x2 - x1) * 0.48);

              const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
              const isSimEdge =
                simulatedIndexMap.has(edge.source) && simulatedIndexMap.has(edge.target);
              const label = formatEdgeCondition(edge.condition);
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;

              return (
                <g key={edge.id}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isSimEdge ? "#177245" : "#B8BAB4"}
                    strokeWidth={isSimEdge ? 2.5 : 1.75}
                    markerEnd={isSimEdge ? "url(#vt-arrow-sim)" : "url(#vt-arrow-default)"}
                  />
                  {label && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-Math.max(44, label.length * 3.5 + 12)}
                        y={-10}
                        width={Math.max(88, label.length * 7 + 24)}
                        height={20}
                        rx={10}
                        fill="#FFFFFF"
                        stroke={isSimEdge ? "#177245" : "#E5E5E1"}
                        strokeWidth={1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={isSimEdge ? "#177245" : "#62645F"}
                        fontSize={10.5}
                        fontWeight={600}
                      >
                        {label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Camada HTML de Nós 100% Opacos (#FFFFFF, raio 12px, zero backdrop-filter) */}
          {graph.nodes.map((node) => {
            const meta = NODE_KIND_META[node.kind];
            const category = resolveNodeCategory(node);
            const catMeta = NODE_CATEGORY_META[category];
            const Icon = node.category ? catMeta.icon : meta.icon;
            const iconBoxClass = node.category ? catMeta.iconBoxClass : meta.iconBoxClass;
            const pillClass = node.category ? catMeta.pillClass : meta.pillClass;
            const pillText = node.category ? catMeta.shortLabel : meta.shortLabel;
            const accentBorderClass = node.category
              ? catMeta.accentBorderClass
              : meta.accentBorderClass;

            const selected = node.id === selectedNodeId;
            const simOrder = simulatedIndexMap.get(node.id);
            const issue = issueByNodeId.get(node.id);
            const quarantine = hasQuarantinePort(node);
            const depWarning = getNodeDependencyWarning(node, connections);
            const stepKey =
              typeof node.config["step_key"] === "string" ? node.config["step_key"] : null;

            const boundConn = node.connection_id
              ? connections.find((c) => c.id === node.connection_id)
              : undefined;
            const resolvedConnectorSlug = node.connector_slug ?? boundConn?.connector_slug ?? null;
            const resolvedConnectorDef = resolvedConnectorSlug
              ? connectors.find((c) => c.slug === resolvedConnectorSlug)
              : undefined;
            const boundAgent = node.agent_id
              ? agents.find((a) => a.id === node.agent_id)
              : undefined;
            const resolvedProviderId = node.provider_id ?? boundAgent?.provider_id ?? null;
            const resolvedProvider = resolvedProviderId
              ? aiProviders.find((p) => p.id === resolvedProviderId)
              : undefined;
            const nodeBrand: { key: string; name: string } | null = resolvedConnectorSlug
              ? {
                  key: resolvedConnectorSlug,
                  name:
                    resolvedConnectorDef?.name ?? boundConn?.account_label ?? resolvedConnectorSlug,
                }
              : resolvedProvider
                ? { key: resolvedProvider.kind, name: resolvedProvider.display_name }
                : null;

            return (
              <div
                key={node.id}
                data-graph-node={node.id}
                style={{
                  left: `${node.position.x}px`,
                  top: `${node.position.y}px`,
                  width: `${NODE_WIDTH}px`,
                }}
                className="absolute"
              >
                <button
                  type="button"
                  data-testid={`graph-node-${node.id}`}
                  data-simulated={simOrder ? "true" : "false"}
                  aria-pressed={selected}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectNode(node.id);
                  }}
                  style={{ minHeight: `${NODE_HEIGHT}px` }}
                  className={cn(
                    // 100% branco opaco (#FFFFFF), raio 12px (rounded-node), ZERO backdrop-filter
                    "group relative flex w-full flex-col justify-between rounded-node border bg-vt-surface p-3 text-left shadow-vt-xs transition-[border-color,box-shadow] duration-150 ease-vt-fluid",
                    selected
                      ? "border-vt-orange-deep ring-2 ring-vt-orange-deep/25 shadow-vt-md"
                      : simOrder
                        ? "border-vt-success ring-2 ring-vt-success/20 shadow-vt-sm"
                        : cn(
                            accentBorderClass,
                            "hover:border-vt-border-control hover:shadow-vt-sm",
                          ),
                  )}
                >
                  {/* Conector de entrada/saída visual */}
                  {node.kind !== "source" && (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute -left-[5px] top-1/2 size-2.5 -translate-y-1/2 rounded-full border bg-vt-surface",
                        simOrder ? "border-vt-success bg-vt-success" : "border-vt-border-control",
                      )}
                    />
                  )}
                  {node.kind !== "terminal" && (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute -right-[5px] top-1/2 size-2.5 -translate-y-1/2 rounded-full border bg-vt-surface",
                        simOrder ? "border-vt-success bg-vt-success" : "border-vt-border-control",
                      )}
                    />
                  )}

                  {/* Selo de ordem da simulação */}
                  {simOrder !== undefined && (
                    <span
                      data-testid={`sim-step-badge-${node.id}`}
                      className="vt-num absolute -right-2 -top-2 inline-flex items-center gap-0.5 rounded-pill bg-vt-success px-1.5 py-0.5 text-[10px] font-bold text-vt-on-accent shadow-vt-xs"
                    >
                      <CheckCircle2 aria-hidden className="size-2.5" />#{simOrder}
                    </span>
                  )}

                  {/* Indicador de apontamento da pré-checagem */}
                  {issue && (
                    <span
                      title={issue.message}
                      className={cn(
                        "absolute -left-2 -top-2 inline-flex size-5 items-center justify-center rounded-full shadow-vt-xs",
                        issue.severity === "error"
                          ? "bg-vt-danger text-vt-on-accent"
                          : "bg-vt-warning text-vt-on-accent",
                      )}
                    >
                      <AlertTriangle aria-hidden className="size-3" />
                    </span>
                  )}

                  <div className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[9px]",
                        iconBoxClass,
                      )}
                    >
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-vt-graphite">
                        {node.label}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {nodeBrand && (
                          <ProviderLogo brandKey={nodeBrand.key} name={nodeBrand.name} size="xs" />
                        )}
                        <span
                          className={cn(
                            "rounded-pill px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                            pillClass,
                          )}
                        >
                          {pillText}
                        </span>
                        {stepKey && (
                          <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-vt-graphite">
                            {stepKey}
                          </code>
                        )}
                      </div>
                    </div>
                  </div>
                </button>

                {/* Badge de dependência pendente em ações sem conexão ativa */}
                {depWarning && (
                  <div
                    data-testid={`dep-warning-${node.id}`}
                    className="mt-1.5 flex items-center gap-1 rounded-[9px] border border-vt-warning/40 bg-vt-warning-bg px-2 py-1 text-[10px] font-semibold text-vt-warning"
                  >
                    <AlertTriangle aria-hidden className="size-3 shrink-0" />
                    <span className="truncate">{depWarning}</span>
                  </div>
                )}

                {/* Porta de Quarentena / Exceção lateral — indica isolamento sem travar fluxo principal */}
                {quarantine && (
                  <div
                    data-testid={`quarantine-port-${node.id}`}
                    className="mt-1.5 flex items-center justify-between gap-1.5 rounded-[9px] border border-dashed border-vt-reconciliation/45 bg-vt-reconciliation-bg px-2 py-1 text-[10px] font-semibold text-vt-reconciliation"
                    title="Isola registros inválidos na porta quarantined sem travar o fluxo principal."
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <ShieldAlert aria-hidden className="size-3 shrink-0" />
                      Porta quarantined
                    </span>
                    <span className="shrink-0 font-normal opacity-80">isola falhas</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Dock Horizontal Compacto e Recolhível — Liquid Glass Seletivo (.vt-glass-toolbar, raio 16px, botões 12px) */}
      <GlassChrome
        layer="toolbar"
        data-canvas-dock="true"
        data-testid="canvas-floating-dock"
        data-dock-collapsed={dockCollapsed ? "true" : "false"}
        role="toolbar"
        aria-label="Ferramentas do editor de fluxo"
        className="vt-scrollbar-subtle absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-nowrap items-center gap-0.5 overflow-x-auto"
      >
        {dockCollapsed ? (
          <>
            <DockButton
              onClick={onOpenCatalog}
              ariaLabel="Adicionar etapa do catálogo"
              tone="orange"
              testId="dock-open-catalog"
              compact
            >
              <Plus aria-hidden className="size-3.5" />
              <span>Etapa</span>
            </DockButton>
            <DockButton
              onClick={fitView}
              ariaLabel="Centralizar"
              title="Centralizar grafo (Fit)"
              compact
            >
              <Maximize2 aria-hidden className="size-3.5" />
              <span className="sr-only">Centralizar</span>
            </DockButton>
            <DockButton
              onClick={() => setDockCollapsed(false)}
              ariaLabel="Expandir barra de ferramentas do canvas"
              title="Expandir ferramentas"
              testId="dock-collapse-toggle"
              compact
            >
              <ChevronUp aria-hidden className="size-3.5" />
              <span>Ferramentas</span>
            </DockButton>
          </>
        ) : (
          <>
            <DockButton
              onClick={onOpenCatalog}
              ariaLabel="Adicionar etapa do catálogo"
              tone="orange"
              testId="dock-open-catalog"
              compact
            >
              <Plus aria-hidden className="size-3.5" />
              <span>Adicionar etapa</span>
            </DockButton>

            <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-vt-border" />

            <DockButton
              onClick={() => onAddNode("deterministic")}
              ariaLabel="Adicionar etapa determinística"
              title="Adicionar etapa determinística"
              compact
            >
              <Cog aria-hidden className="size-3.5 text-vt-muted-text" />
              <span className="hidden 2xl:inline">+ Det.</span>
            </DockButton>

            <DockButton
              onClick={() => onAddNode("ai_agent")}
              ariaLabel="Adicionar agente de IA"
              title="Adicionar agente de IA"
              tone="ai"
              compact
            >
              <Bot aria-hidden className="size-3.5" />
              <span className="hidden 2xl:inline">+ IA</span>
            </DockButton>

            <DockButton
              onClick={() => onAddNode("approval")}
              ariaLabel="Adicionar aprovação humana"
              title="Adicionar aprovação humana"
              tone="warning"
              compact
            >
              <UserCheck aria-hidden className="size-3.5" />
              <span className="hidden 2xl:inline">+ Aprov.</span>
            </DockButton>

            {onUndo && onRedo && (
              <>
                <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-vt-border" />
                <DockButton
                  onClick={onUndo}
                  disabled={!canUndo}
                  ariaLabel="Desfazer (Ctrl+Z)"
                  title="Desfazer (Ctrl+Z)"
                  testId="dock-undo-btn"
                  compact
                >
                  <Undo2 aria-hidden className="size-3.5" />
                  <span className="sr-only">Desfazer</span>
                </DockButton>
                <DockButton
                  onClick={onRedo}
                  disabled={!canRedo}
                  ariaLabel="Refazer (Ctrl+Y)"
                  title="Refazer (Ctrl+Y / Ctrl+Shift+Z)"
                  testId="dock-redo-btn"
                  compact
                >
                  <Redo2 aria-hidden className="size-3.5" />
                  <span className="sr-only">Refazer</span>
                </DockButton>
              </>
            )}

            <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-vt-border" />

            {/* Alternador Canvas | Lista acessível */}
            <DockButton
              onClick={() => onViewModeChange("canvas")}
              ariaLabel="Modo Canvas"
              title="Modo Canvas"
              active={viewMode === "canvas"}
              testId="view-mode-canvas"
              compact
            >
              <LayoutGrid aria-hidden className="size-3.5" />
              <span className="hidden lg:inline">Canvas</span>
            </DockButton>

            <DockButton
              onClick={() => onViewModeChange("list")}
              ariaLabel="Modo Lista acessível"
              title="Modo Lista acessível"
              active={viewMode === "list"}
              testId="view-mode-list"
              compact
            >
              <List aria-hidden className="size-3.5" />
              <span className="hidden lg:inline">Lista</span>
            </DockButton>

            <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-vt-border" />

            <DockButton onClick={handleZoomOut} ariaLabel="Zoom -" title="Diminuir zoom" compact>
              <ZoomOut aria-hidden className="size-3.5" />
              <span className="sr-only">Zoom -</span>
            </DockButton>

            <span
              data-testid="canvas-zoom-level"
              className="vt-num min-w-[36px] shrink-0 px-0.5 text-center font-mono text-[11px] font-semibold text-vt-muted-text"
            >
              {zoomPercent}%
            </span>

            <DockButton onClick={handleZoomIn} ariaLabel="Zoom +" title="Aumentar zoom" compact>
              <ZoomIn aria-hidden className="size-3.5" />
              <span className="sr-only">Zoom +</span>
            </DockButton>

            <DockButton
              onClick={fitView}
              ariaLabel="Centralizar"
              title="Centralizar grafo (Fit)"
              testId="dock-fit-view-btn"
              compact
            >
              <Maximize2 aria-hidden className="size-3.5" />
              <span className="sr-only">Centralizar</span>
            </DockButton>

            <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-vt-border" />

            <DockButton
              onClick={onToggleAssistant}
              ariaLabel="Assistente Vértice"
              title="Assistente Vértice"
              active={assistantOpen}
              tone="ai"
              compact
            >
              <Sparkles aria-hidden className="size-3.5" />
              <span className="hidden xl:inline">Assistente</span>
            </DockButton>

            <DockButton
              onClick={() => setDockCollapsed(true)}
              ariaLabel="Recolher barra de ferramentas do canvas"
              title="Recolher barra de ferramentas"
              testId="dock-collapse-toggle"
              compact
            >
              <ChevronDown aria-hidden className="size-3.5 text-vt-muted-text" />
              <span className="sr-only">Recolher dock</span>
            </DockButton>
          </>
        )}
      </GlassChrome>
    </div>
  );
}

function DockButton({
  children,
  onClick,
  ariaLabel,
  title,
  active = false,
  disabled = false,
  tone = "neutral",
  testId,
  compact = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  ariaLabel: string;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  tone?: "neutral" | "ai" | "warning" | "orange";
  testId?: string;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={active || undefined}
      title={title ?? ariaLabel}
      className={cn(
        // Raio interno 12px (rounded-control) dentro de toolbar 16px (p-1 = 4px) -> geometria concêntrica exata!
        "inline-flex shrink-0 items-center gap-1 rounded-control text-xs font-semibold whitespace-nowrap transition-[background-color,color,transform,opacity] duration-150 ease-vt-fluid active:scale-[0.985] disabled:pointer-events-none disabled:opacity-40",
        compact ? "min-h-[30px] px-2" : "min-h-[34px] px-2.5",
        active
          ? tone === "ai"
            ? "bg-vt-ai-bg text-vt-ai"
            : "bg-vt-orange-mist text-vt-orange-deep"
          : tone === "orange"
            ? "bg-vt-orange-mist/80 text-vt-orange-deep hover:bg-vt-orange-mist"
            : tone === "ai"
              ? "text-vt-ai hover:bg-vt-ai-bg/75"
              : tone === "warning"
                ? "text-vt-warning hover:bg-vt-warning-bg/80"
                : "text-vt-graphite hover:bg-vt-surface-hover",
      )}
    >
      {children}
    </button>
  );
}
