import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cog,
  GitBranch,
  Layers,
  PanelLeftClose,
  Plus,
  UserCheck,
  Zap,
} from "lucide-react";
import { OpaqueSurface } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";
import type { ValidationIssue, WorkflowGraph } from "@/types/verticeApi";
import {
  NODE_CATEGORY_META,
  STATIC_NODE_CATALOG,
  resolveNodeCategory,
  type CatalogNodeTemplate,
} from "./nodeCatalog";

export interface DevModePalettePanelProps {
  graph: WorkflowGraph;
  selectedNodeId: string | null;
  simulatedNodeIds: readonly string[];
  validationIssues: readonly ValidationIssue[];
  onSelectNode: (nodeId: string) => void;
  onAddQuickNode: (kind: "deterministic" | "ai_agent" | "approval") => void;
  onSelectCatalogTemplate: (template: CatalogNodeTemplate) => void;
  onOpenCatalog: () => void;
  onCollapse: () => void;
}

const QUICK_TEMPLATE_SUBTYPES = ["trigger_webhook", "logic_if_else", "data_transform"] as const;

export function DevModePalettePanel({
  graph,
  selectedNodeId,
  simulatedNodeIds,
  validationIssues,
  onSelectNode,
  onAddQuickNode,
  onSelectCatalogTemplate,
  onOpenCatalog,
  onCollapse,
}: DevModePalettePanelProps) {
  const quickTemplates = QUICK_TEMPLATE_SUBTYPES.map((st) =>
    STATIC_NODE_CATALOG.find((item) => item.subtype === st),
  ).filter((item): item is CatalogNodeTemplate => Boolean(item));

  const issueByNode = new Map<string, ValidationIssue>();
  for (const issue of validationIssues) {
    if (!issue.node_id) continue;
    const prev = issueByNode.get(issue.node_id);
    if (!prev || (prev.severity === "warning" && issue.severity === "error")) {
      issueByNode.set(issue.node_id, issue);
    }
  }

  const simOrderByNode = new Map<string, number>();
  simulatedNodeIds.forEach((id, idx) => simOrderByNode.set(id, idx + 1));

  return (
    <OpaqueSurface
      data-testid="dev-mode-left-panel"
      className="flex h-full min-h-0 flex-col overflow-hidden p-3.5"
    >
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-vt-border-subtle pb-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <Layers aria-hidden className="size-4 shrink-0 text-vt-orange-deep" />
          <p className="truncate font-brand text-xs font-bold uppercase tracking-caps text-vt-graphite">
            Paleta & Árvore
          </p>
        </div>
        <button
          type="button"
          onClick={onCollapse}
          aria-label="Recolher paleta rápida"
          title="Recolher paleta"
          className="flex size-7 items-center justify-center rounded-sm text-vt-muted-text transition-colors hover:bg-vt-surface-hover hover:text-vt-graphite"
        >
          <PanelLeftClose aria-hidden className="size-3.5" />
        </button>
      </div>

      {/* Paleta Rápida de Inserção */}
      <div className="shrink-0 space-y-1.5 border-b border-vt-border-subtle pb-3">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold text-vt-muted-text">Paleta rápida</p>
          <button
            type="button"
            onClick={onOpenCatalog}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-vt-orange-deep hover:underline"
          >
            <Plus aria-hidden className="size-3" />
            Catálogo
          </button>
        </div>

        <div className="grid grid-cols-1 gap-1">
          {quickTemplates.map((tpl) => {
            const Icon = tpl.icon;
            return (
              <button
                key={tpl.subtype}
                type="button"
                onClick={() => onSelectCatalogTemplate(tpl)}
                className="flex items-center gap-2 rounded-[10px] border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1.5 text-left text-xs font-medium text-vt-graphite transition-colors hover:border-vt-orange-deep/45 hover:bg-vt-orange-mist/40"
              >
                <Icon aria-hidden className="size-3.5 shrink-0 text-vt-muted-text" />
                <span className="truncate">{tpl.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onAddQuickNode("deterministic")}
            className="flex items-center gap-2 rounded-[10px] border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1.5 text-left text-xs font-medium text-vt-graphite transition-colors hover:border-vt-border-control hover:bg-vt-surface-hover"
          >
            <Cog aria-hidden className="size-3.5 shrink-0 text-vt-muted-text" />
            <span className="truncate">+ Etapa determinística</span>
          </button>

          <button
            type="button"
            onClick={() => onAddQuickNode("ai_agent")}
            className="flex items-center gap-2 rounded-[10px] border border-vt-ai/25 bg-vt-ai-bg/45 px-2.5 py-1.5 text-left text-xs font-semibold text-vt-ai transition-colors hover:bg-vt-ai-bg/80"
          >
            <Bot aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">+ Agente de IA</span>
          </button>

          <button
            type="button"
            onClick={() => onAddQuickNode("approval")}
            className="flex items-center gap-2 rounded-[10px] border border-vt-warning/30 bg-vt-warning-bg/50 px-2.5 py-1.5 text-left text-xs font-semibold text-vt-warning transition-colors hover:bg-vt-warning-bg"
          >
            <UserCheck aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">+ Aprovação humana</span>
          </button>
        </div>
      </div>

      {/* Árvore de Nós do Fluxo */}
      <div className="mt-3 flex min-h-0 flex-1 flex-col">
        <div className="mb-1.5 flex shrink-0 items-center justify-between">
          <p className="text-[11px] font-semibold text-vt-muted-text">
            Árvore de nós ({graph.nodes.length})
          </p>
          <span className="vt-num inline-flex items-center gap-1 font-mono text-[10px] text-vt-muted-text">
            <GitBranch aria-hidden className="size-3" />
            {graph.edges.length}
          </span>
        </div>

        <ul
          role="listbox"
          aria-label="Árvore de nós do fluxo"
          className="vt-scrollbar-subtle min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5"
        >
          {graph.nodes.length === 0 ? (
            <li className="rounded-[10px] border border-dashed border-vt-border bg-vt-surface-subtle p-3 text-center text-[11px] text-vt-muted-text">
              Nenhum nó ainda. Use a paleta rápida acima para inserir a primeira etapa.
            </li>
          ) : (
            graph.nodes.map((node, idx) => {
              const cat = resolveNodeCategory(node);
              const catMeta = NODE_CATEGORY_META[cat];
              const Icon = catMeta.icon ?? Zap;
              const selected = node.id === selectedNodeId;
              const issue = issueByNode.get(node.id);
              const simStep = simOrderByNode.get(node.id);

              return (
                <li key={node.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    data-testid={`dev-tree-node-${node.id}`}
                    onClick={() => onSelectNode(node.id)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-[10px] border px-2 py-1.5 text-left transition-colors",
                      selected
                        ? "border-vt-orange-deep bg-vt-orange-mist/60 text-vt-graphite"
                        : "border-transparent bg-vt-surface hover:border-vt-border-subtle hover:bg-vt-surface-subtle",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[7px]",
                        catMeta.iconBoxClass,
                      )}
                    >
                      <Icon aria-hidden className="size-3" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="vt-num font-mono text-[10px] text-vt-muted-text">
                          {idx + 1}.
                        </span>
                        <span className="truncate text-xs font-semibold text-vt-graphite">
                          {node.label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <code className="truncate font-mono text-[10px] text-vt-muted-text">
                          {node.id}
                        </code>
                        {simStep !== undefined && (
                          <span className="vt-num inline-flex items-center gap-0.5 rounded-pill bg-vt-success-bg px-1 py-0.5 text-[9px] font-bold text-vt-success">
                            <CheckCircle2 aria-hidden className="size-2.5" />#{simStep}
                          </span>
                        )}
                        {issue && (
                          <span
                            title={issue.message}
                            className={cn(
                              "inline-flex items-center rounded-pill px-1 py-0.5 text-[9px] font-bold",
                              issue.severity === "error"
                                ? "bg-vt-danger-bg text-vt-danger"
                                : "bg-vt-warning-bg text-vt-warning",
                            )}
                          >
                            <AlertTriangle aria-hidden className="size-2.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </OpaqueSurface>
  );
}
