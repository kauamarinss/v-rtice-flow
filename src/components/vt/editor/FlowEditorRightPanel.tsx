import { Link } from "@tanstack/react-router";
import {
  Bot,
  CheckCircle2,
  Cog,
  ExternalLink,
  FlaskConical,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { isMockMode } from "@/services/apiClient";
import { OpaqueSurface, SegmentedControl } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import type { DraftGraphCounts } from "@/domain/workflowEditor";
import { formatCentsBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  AgentSummary,
  AiProviderConfig,
  ConnectorConnection,
  ConnectorDefinition,
  EnvironmentVariable,
  GraphNode,
  RunDetail,
  ValidationReport,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";
import { AssistantPanel } from "./AssistantPanel";
import type { AssistantProposal } from "./graphUtils";
import { NodeInspectorPanel } from "./NodeInspectorPanel";
import type { EditorRightTab } from "./useWorkflowEditor";

export interface FlowEditorRightPanelProps {
  inDrawer: boolean;
  rightTab: EditorRightTab;
  onRightTabChange: (tab: EditorRightTab) => void;
  onCloseDrawer: () => void;
  outputBadgeCount: number | undefined;
  workflow: WorkflowDetail;
  selectedNode: GraphNode | null;
  draftGraph: WorkflowGraph;
  draftCounts: DraftGraphCounts;
  connections: readonly ConnectorConnection[];
  connectors: readonly ConnectorDefinition[];
  agents: readonly AgentSummary[];
  aiProviders: readonly AiProviderConfig[];
  variables: readonly EnvironmentVariable[];
  validationReport: ValidationReport | null;
  onDismissValidation: () => void;
  simulatedRun: RunDetail | null;
  onDismissSimulation: () => void;
  onSelectNode: (nodeId: string | null) => void;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
  onRemoveNode: (nodeId: string) => void;
  onAddEdge: (sourceId: string, targetId: string, condition?: string) => void;
  onRemoveEdge: (edgeId: string) => void;
  onApplyAssistantProposal: (
    proposal: AssistantProposal,
    overrideMode?: "replace" | "append",
  ) => void;
}

export function FlowEditorRightPanel({
  inDrawer,
  rightTab,
  onRightTabChange,
  onCloseDrawer,
  outputBadgeCount,
  workflow,
  selectedNode,
  draftGraph,
  draftCounts,
  connections,
  connectors,
  agents,
  aiProviders,
  variables,
  validationReport,
  onDismissValidation,
  simulatedRun,
  onDismissSimulation,
  onSelectNode,
  onUpdateNode,
  onRemoveNode,
  onAddEdge,
  onRemoveEdge,
  onApplyAssistantProposal,
}: FlowEditorRightPanelProps) {
  const outputPanelContent = (
    <div data-testid="editor-output-console" className="space-y-3">
      {!validationReport && !simulatedRun ? (
        <div className="rounded-inner-card border border-dashed border-vt-border bg-vt-surface-subtle p-5 text-center">
          <Terminal aria-hidden className="mx-auto mb-2 size-5 text-vt-muted-text" />
          <p className="font-brand text-sm font-semibold text-vt-graphite">
            Console de Validação & Simulação
          </p>
          <p className="mt-1 text-xs leading-relaxed text-vt-muted-text">
            Execute <strong>Validar fluxo</strong> ou <strong>Simular execução</strong> na barra
            superior para inspecionar apontamentos estruturais e percursos simulados sem mover o
            canvas.
          </p>
        </div>
      ) : null}

      {/* Relatório da Pré-checagem Estrutural Local (UI-HONESTY-01) */}
      {validationReport && (
        <div
          data-testid="validation-report-panel"
          className="rounded-inner-card border border-vt-border bg-vt-surface-subtle p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {isMockMode ? (
                  <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                    <FlaskConical aria-hidden className="size-3 shrink-0" />
                    Pré-checagem estrutural simulada no cliente — validação oficial ocorre no
                    servidor
                  </span>
                ) : (
                  <code className="font-mono text-[10px] text-vt-muted-text">
                    source: {validationReport.validation_source}
                  </code>
                )}
              </div>
              <p className="text-xs font-semibold text-vt-graphite">
                {validationReport.valid
                  ? "Estrutura consistente na pré-checagem local"
                  : "Foram encontrados erros estruturais bloqueantes"}{" "}
                ·{" "}
                <span className="vt-num font-normal text-vt-muted-text">
                  {validationReport.issues.length} apontamento(s)
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissValidation}
              aria-label="Fechar relatório de validação"
              className="shrink-0 rounded-md p-1 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {validationReport.issues.length > 0 && (
            <ul className="mt-2.5 space-y-1.5 border-t border-vt-border-subtle pt-2.5 text-xs">
              {validationReport.issues.map((issue, idx) => (
                <li
                  key={`${issue.code}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-1.5 rounded-[8px] bg-vt-surface px-2.5 py-1.5"
                >
                  <span
                    className={
                      issue.severity === "error"
                        ? "font-medium text-vt-danger"
                        : "font-medium text-vt-warning"
                    }
                  >
                    [{issue.severity === "error" ? "Erro" : "Aviso"}] {issue.message}
                  </span>
                  {issue.node_id && (
                    <button
                      type="button"
                      onClick={() => onSelectNode(issue.node_id!)}
                      className="shrink-0 font-semibold text-vt-orange-deep hover:underline"
                    >
                      Inspecionar etapa
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Resultado da Simulação Local */}
      {simulatedRun && (
        <div
          data-testid="simulation-result-banner"
          className="rounded-inner-card border border-vt-success/35 bg-vt-success-bg/60 p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-success" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-vt-graphite">
                    Simulação gravada ({simulatedRun.id})
                  </span>
                  <StatusBadge kind="mode" value={simulatedRun.mode} />
                  <StatusBadge kind="run" value={simulatedRun.status} />
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-vt-muted-text">
                  Percurso destacado em verde no canvas ({simulatedRun.steps.length} etapas
                  percorridas · {isMockMode ? "Simulação visual de interface" : "Modo simulação"}).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissSimulation}
              aria-label="Limpar destaque da simulação"
              className="shrink-0 rounded-md p-1 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-vt-success/20 pt-2.5">
            <Link
              to="/runs/$id"
              params={{ id: simulatedRun.id }}
              className="inline-flex items-center gap-1 rounded-control border border-vt-border bg-vt-surface px-2.5 py-1 text-xs font-semibold text-vt-graphite hover:bg-vt-surface-hover"
            >
              Abrir execução
              <ExternalLink aria-hidden className="size-3" />
            </Link>
            <Link to="/runs" className="text-xs font-semibold text-vt-orange-deep hover:underline">
              Ver em /runs
            </Link>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <OpaqueSurface
      data-testid="editor-side-panel"
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden p-4",
        inDrawer && "rounded-l-card rounded-r-none border-r-0 shadow-vt-overlay",
      )}
    >
      <div className="mb-3 flex shrink-0 items-center gap-2">
        <SegmentedControl
          ariaLabel="Alternar painel lateral do editor"
          value={rightTab}
          onChange={onRightTabChange}
          className="w-full"
          options={[
            { value: "inspector", label: "Inspetor", icon: SlidersHorizontal },
            { value: "assistant", label: "Assistente", icon: Sparkles },
            {
              value: "output",
              label: "Saída",
              icon: Terminal,
              ...(outputBadgeCount !== undefined ? { badge: outputBadgeCount } : {}),
            },
          ]}
        />
        {inDrawer && (
          <button
            type="button"
            data-testid="close-inspector-drawer-btn"
            onClick={onCloseDrawer}
            aria-label="Fechar painel lateral"
            title="Fechar (Esc)"
            className="flex size-9 shrink-0 items-center justify-center rounded-control border border-vt-border bg-vt-surface text-vt-muted-text transition-colors hover:bg-vt-surface-hover hover:text-vt-graphite"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <div className="vt-scrollbar-subtle min-h-0 flex-1 overflow-y-auto pr-0.5">
        {rightTab === "inspector" ? (
          <NodeInspectorPanel
            workflowId={workflow.id}
            workflowStatus={workflow.status}
            node={selectedNode}
            allNodes={draftGraph.nodes}
            edges={draftGraph.edges}
            connections={connections}
            connectors={connectors}
            agents={agents}
            aiProviders={aiProviders}
            variables={variables}
            onUpdateNode={onUpdateNode}
            onRemoveNode={onRemoveNode}
            onAddEdge={onAddEdge}
            onRemoveEdge={onRemoveEdge}
          />
        ) : rightTab === "assistant" ? (
          <AssistantPanel
            workflowId={workflow.id}
            {...(workflow.assistant_starter_prompt
              ? { starterPrompt: workflow.assistant_starter_prompt }
              : {})}
            currentGraph={draftGraph}
            connectors={connectors}
            connections={connections}
            agents={agents}
            providers={aiProviders}
            onApplyProposal={onApplyAssistantProposal}
          />
        ) : (
          outputPanelContent
        )}
      </div>

      {/* Rodapé resumido de composição híbrida (100% opaco) */}
      <div className="mt-3 shrink-0 border-t border-vt-border-subtle pt-3">
        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-inner-card bg-vt-surface-subtle px-2 py-1.5">
            <p className="vt-num inline-flex items-center gap-1 text-xs font-bold text-vt-graphite">
              <Cog aria-hidden className="size-3 text-vt-muted-text" />
              {draftCounts.deterministic}
            </p>
            <p className="text-[10px] font-medium text-vt-muted-text">Determinísticos</p>
          </div>
          <div className="rounded-inner-card bg-vt-ai-bg/60 px-2 py-1.5">
            <p className="vt-num inline-flex items-center gap-1 text-xs font-bold text-vt-ai">
              <Bot aria-hidden className="size-3" />
              {draftCounts.ai}
            </p>
            <p className="text-[10px] font-medium text-vt-ai">Agentes IA</p>
          </div>
          <div className="rounded-inner-card bg-vt-surface-subtle px-2 py-1.5">
            <p className="vt-num text-xs font-bold text-vt-graphite">{draftCounts.edges}</p>
            <p className="text-[10px] font-medium text-vt-muted-text">Conexões</p>
          </div>
        </div>

        {workflow.budget_cap_cents !== null && (
          <p className="vt-num mt-1.5 text-center text-[11px] text-vt-muted-text">
            Teto por execução:{" "}
            <span className="font-semibold text-vt-graphite">
              {formatCentsBRL(workflow.budget_cap_cents)}
            </span>
          </p>
        )}
      </div>
    </OpaqueSurface>
  );
}
