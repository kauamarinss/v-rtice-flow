import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Cog,
  ExternalLink,
  FlaskConical,
  History,
  Play,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { UnsavedChangesDialog } from "@/components/vt/UnsavedChangesDialog";
import { formatCentsBRL, resolveDepartmentLabel } from "@/lib/format";
import {
  VerticeApiError,
  type GraphNode,
  type RunDetail,
  type ValidationReport,
  type WorkflowDetail,
  type WorkflowGraph,
  type WorkflowStatus,
} from "@/types/verticeApi";
import { HybridGraphCanvas } from "@/components/vt/editor/HybridGraphCanvas";
import { AccessibleFlowList } from "@/components/vt/editor/AccessibleFlowList";
import { NodeCatalogDrawer } from "@/components/vt/editor/NodeCatalogDrawer";
import { NodeInspectorPanel } from "@/components/vt/editor/NodeInspectorPanel";
import { AssistantPanel } from "@/components/vt/editor/AssistantPanel";
import { StageTransitionModal } from "@/components/vt/editor/StageTransitionModal";
import { WorkflowVersionHistoryModal } from "@/components/vt/editor/WorkflowVersionHistoryModal";
import {
  cloneGraph,
  createNewNodeAndEdge,
  diffWorkflowToPatchOps,
  graphsEqual,
  type AssistantProposal,
} from "@/components/vt/editor/graphUtils";
import {
  createNodeFromCatalogTemplate,
  type CatalogNodeTemplate,
} from "@/components/vt/editor/nodeCatalog";

export const Route = createFileRoute("/flows/$id")({
  head: () => ({
    meta: [
      { title: "Editor de Fluxo Híbrido — Vértice" },
      {
        name: "description",
        content: "Editor visual de automações híbridas com catálogo de nós, mapeamento visual de dados, POP e governança.",
      },
      { property: "og:title", content: "Editor de Fluxo Híbrido — Vértice" },
      {
        property: "og:description",
        content: "Editor visual de automações híbridas com catálogo de nós, mapeamento visual de dados, POP e governança.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FlowEditorRoute,
});

function FlowEditorRoute() {
  const { id } = Route.useParams();
  return <FlowEditorPage workflowId={id} />;
}

export function FlowEditorPage({ workflowId }: { workflowId: string }) {
  const qc = useQueryClient();

  const {
    data: fetchedWorkflow,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["workflow", workflowId],
    queryFn: () => getApiClient().getWorkflow(workflowId),
  });

  const { data: connectors = [] } = useQuery({
    queryKey: ["connectors"],
    queryFn: () => getApiClient().listConnectors(),
  });

  const { data: connections = [] } = useQuery({
    queryKey: ["connections"],
    queryFn: () => getApiClient().listConnections(),
  });

  const { data: agents = [] } = useQuery({
    queryKey: ["agents"],
    queryFn: () => getApiClient().listAgents(),
  });

  const { data: aiProviders = [] } = useQuery({
    queryKey: ["ai-providers"],
    queryFn: () => getApiClient().listAiProviders(),
  });

  const { data: variables = [] } = useQuery({
    queryKey: ["variables"],
    queryFn: () => getApiClient().listVariables(),
  });

  const { data: orgDepartments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: () => getApiClient().listDepartments(),
  });

  const [savedSnapshot, setSavedSnapshot] = useState<WorkflowDetail | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftGraph, setDraftGraph] = useState<WorkflowGraph>({ nodes: [], edges: [] });
  const [baseRevision, setBaseRevision] = useState<number>(1);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"inspector" | "assistant">("inspector");
  const [viewMode, setViewMode] = useState<"canvas" | "list">("canvas");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [versionsModalOpen, setVersionsModalOpen] = useState(false);
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [simulatedRun, setSimulatedRun] = useState<RunDetail | null>(null);
  const [fitRequestKey, setFitRequestKey] = useState(0);
  const [isReloadingLatest, setIsReloadingLatest] = useState(false);

  const hydratedWorkflowIdRef = useRef<string | null>(null);

  const hydrateFromWorkflow = useCallback((wf: WorkflowDetail, chooseInitialTab = false) => {
    setSavedSnapshot(wf);
    setDraftName(wf.name);
    setDraftDescription(wf.description);
    setDraftGraph(cloneGraph(wf.graph));
    setBaseRevision(wf.revision);
    setConflictMessage(null);
    setFitRequestKey((k) => k + 1);
    if (chooseInitialTab) {
      const shouldOpenAssistant =
        wf.created_from === "blank_assistant" ||
        Boolean(wf.assistant_starter_prompt) ||
        wf.graph.nodes.length === 0;
      setRightTab(shouldOpenAssistant ? "assistant" : "inspector");
      setSelectedNodeId(null);
    }
  }, []);

  useEffect(() => {
    if (!fetchedWorkflow) return;
    if (hydratedWorkflowIdRef.current !== fetchedWorkflow.id) {
      hydratedWorkflowIdRef.current = fetchedWorkflow.id;
      hydrateFromWorkflow(fetchedWorkflow, true);
      setValidationReport(null);
      setSimulatedRun(null);
    }
  }, [fetchedWorkflow, hydrateFromWorkflow]);

  const hasUnsavedChanges = useMemo(() => {
    if (!savedSnapshot) return false;
    return (
      draftName !== savedSnapshot.name ||
      draftDescription !== savedSnapshot.description ||
      !graphsEqual(draftGraph, savedSnapshot.graph)
    );
  }, [savedSnapshot, draftName, draftDescription, draftGraph]);

  const navigationBlocker = useBlocker({
    shouldBlockFn: () => hasUnsavedChanges,
    withResolver: true,
    enableBeforeUnload: () => hasUnsavedChanges,
  });

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const selectedNode = useMemo(
    () => draftGraph.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [draftGraph.nodes, selectedNodeId],
  );

  const simulatedNodeIds = useMemo(
    () => (simulatedRun ? simulatedRun.steps.map((s) => s.node_id) : []),
    [simulatedRun],
  );

  const draftCounts = useMemo(() => {
    const total = draftGraph.nodes.length;
    const ai = draftGraph.nodes.filter((n) => n.kind === "ai_agent").length;
    return { total, ai, deterministic: total - ai };
  }, [draftGraph.nodes]);

  const validateMutation = useMutation({
    mutationFn: () => getApiClient().validateWorkflow(workflowId, draftGraph),
    onSuccess: (report) => {
      setValidationReport(report);
      if (report.valid) {
        toast.success("Pré-checagem estrutural concluída sem erros bloqueantes (simulação local).");
      } else {
        toast.warning(
          `Pré-checagem encontrou ${report.issues.filter((i) => i.severity === "error").length} erro(s) estrutural(is).`,
        );
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || "Falha ao executar pré-checagem.");
    },
  });

  const simulateMutation = useMutation({
    mutationFn: () =>
      getApiClient().startRun({
        workflow_id: workflowId,
        mode: "simulation",
        draft_graph: draftGraph,
        reference: `Simulação no editor (r${baseRevision} · Mocks Locais)`,
      }),
    onSuccess: (run) => {
      setSimulatedRun(run);
      void qc.invalidateQueries({ queryKey: ["runs"] });
      void qc.invalidateQueries({ queryKey: ["overview"] });
      toast.success(
        `Simulação ${run.id} concluída (${run.steps.length} etapas) e gravada em /runs.`,
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível simular a execução.");
    },
  });

  const saveDraftMutation = useMutation({
    mutationFn: async () => {
      if (!savedSnapshot) throw new Error("Fluxo ainda não carregado.");
      const ops = diffWorkflowToPatchOps(
        savedSnapshot,
        draftName.trim() || savedSnapshot.name,
        draftDescription,
        draftGraph,
      );
      return getApiClient().patchWorkflowDraft(workflowId, {
        expected_revision: baseRevision,
        ops,
      });
    },
    onSuccess: (updated) => {
      qc.setQueryData(["workflow", workflowId], updated);
      void qc.invalidateQueries({ queryKey: ["workflows"] });
      void qc.invalidateQueries({ queryKey: ["overview"] });
      hydrateFromWorkflow(updated, false);
      setStageError(null);
      toast.success(`Rascunho salvo com sucesso (revisão r${updated.revision}).`);
    },
    onError: (err: unknown) => {
      if (err instanceof VerticeApiError && err.code === "REVISION_CONFLICT") {
        setConflictMessage(err.message);
        toast.error("Conflito de revisão (409 REVISION_CONFLICT).");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Erro ao salvar rascunho.");
    },
  });

  const restoreVersionMutation = useMutation({
    mutationFn: (targetRevision: number) =>
      getApiClient().restoreWorkflowVersion(workflowId, targetRevision, baseRevision),
    onSuccess: (updated) => {
      qc.setQueryData(["workflow", workflowId], updated);
      void qc.invalidateQueries({ queryKey: ["workflows"] });
      hydrateFromWorkflow(updated, false);
      setSelectedNodeId(null);
      setSimulatedRun(null);
      setVersionsModalOpen(false);
      toast.success(`Revisão restaurada como novo rascunho (r${updated.revision}).`);
    },
    onError: (err: unknown) => {
      if (err instanceof VerticeApiError && err.code === "REVISION_CONFLICT") {
        setVersionsModalOpen(false);
        setConflictMessage(err.message);
        toast.error("Conflito de revisão (409 REVISION_CONFLICT) ao restaurar versão.");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível restaurar a revisão.");
    },
  });

  const transitionStageMutation = useMutation({
    mutationFn: ({ targetStatus, note }: { targetStatus: WorkflowStatus; note: string }) =>
      getApiClient().transitionWorkflowStatus(workflowId, {
        target_status: targetStatus,
        expected_revision: baseRevision,
        ...(note ? { note } : {}),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(["workflow", workflowId], updated);
      void qc.invalidateQueries({ queryKey: ["workflows"] });
      void qc.invalidateQueries({ queryKey: ["overview"] });
      hydrateFromWorkflow(updated, false);
      setStageError(null);
      setStageModalOpen(false);
      toast.success(`Estágio atualizado para ${updated.status} (r${updated.revision}).`);
    },
    onError: (err: unknown) => {
      if (err instanceof VerticeApiError && err.code === "REVISION_CONFLICT") {
        setStageModalOpen(false);
        setConflictMessage(err.message);
        toast.error("Conflito de revisão (409 REVISION_CONFLICT) ao alterar estágio.");
        return;
      }
      const message = err instanceof Error ? err.message : "Não foi possível alterar o estágio.";
      setStageError(message);
    },
  });

  const handleReloadLatest = async () => {
    setIsReloadingLatest(true);
    try {
      const fresh = await getApiClient().getWorkflow(workflowId);
      qc.setQueryData(["workflow", workflowId], fresh);
      hydrateFromWorkflow(fresh, false);
      setValidationReport(null);
      setSimulatedRun(null);
      setSelectedNodeId(null);
      toast.success(`Revisão mais recente (r${fresh.revision}) recarregada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao recarregar revisão.");
    } finally {
      setIsReloadingLatest(false);
    }
  };

  const handleSelectNode = (nodeId: string | null) => {
    setSelectedNodeId(nodeId);
    if (nodeId) {
      setRightTab("inspector");
    }
  };

  const handleMoveNode = (nodeId: string, pos: { x: number; y: number }) => {
    setDraftGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, position: pos } : n)),
    }));
  };

  const handleAddNode = (kind: "deterministic" | "ai_agent" | "approval") => {
    const { node, edge } = createNewNodeAndEdge(kind, draftGraph, selectedNodeId);
    setDraftGraph((prev) => ({
      nodes: [...prev.nodes, node],
      edges: edge ? [...prev.edges, edge] : prev.edges,
    }));
    setSelectedNodeId(node.id);
    setRightTab("inspector");
    setSimulatedRun(null);
  };

  const handleSelectCatalogTemplate = (template: CatalogNodeTemplate) => {
    const { node, edge } = createNodeFromCatalogTemplate(template, draftGraph, selectedNodeId);
    setDraftGraph((prev) => ({
      nodes: [...prev.nodes, node],
      edges: edge ? [...prev.edges, edge] : prev.edges,
    }));
    setSelectedNodeId(node.id);
    setRightTab("inspector");
    setSimulatedRun(null);
    setFitRequestKey((k) => k + 1);
    toast.success(`Etapa "${node.label}" inserida no rascunho.`);
  };

  const handleUpdateNode = (nodeId: string, updater: (prev: GraphNode) => GraphNode) => {
    setDraftGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    }));
  };

  const handleRemoveNode = (nodeId: string) => {
    setDraftGraph((prev) => ({
      nodes: prev.nodes.filter((n) => n.id !== nodeId),
      edges: prev.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    }));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    setSimulatedRun(null);
  };

  const handleAddEdge = (sourceId: string, targetId: string, condition?: string) => {
    const id = `${sourceId}__${targetId}`;
    setDraftGraph((prev) => {
      if (prev.edges.some((e) => e.source === sourceId && e.target === targetId)) {
        return prev;
      }
      return {
        ...prev,
        edges: [
          ...prev.edges,
          { id, source: sourceId, target: targetId, ...(condition ? { condition } : {}) },
        ],
      };
    });
  };

  const handleRemoveEdge = (edgeId: string) => {
    setDraftGraph((prev) => ({
      ...prev,
      edges: prev.edges.filter((e) => e.id !== edgeId),
    }));
  };

  const handleApplyAssistantProposal = (
    proposal: AssistantProposal,
    overrideMode?: "replace" | "append",
  ) => {
    const effectiveMode = overrideMode ?? proposal.mode;
    setDraftGraph((prev) => {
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
    });
    setSimulatedRun(null);
    setFitRequestKey((k) => k + 1);
    toast.success(
      `${proposal.nodes.length} etapa(s) aplicadas no rascunho. Salve para registrar a nova revisão.`,
    );
  };

  if (isLoading && !savedSnapshot) {
    return <p className="text-sm text-vt-muted-text">Carregando editor de fluxo…</p>;
  }

  if (error || !savedSnapshot) {
    return (
      <OpaqueSurface>
        <p className="text-sm font-medium text-vt-danger">Fluxo não encontrado.</p>
        <Link
          to="/flows"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-vt-orange-deep hover:underline"
        >
          <ArrowLeft className="size-4" /> Voltar para Automações
        </Link>
      </OpaqueSurface>
    );
  }

  return (
    <div className="space-y-4">
      {/* 1. Barra Superior do Editor (100% Opaca — OpaqueSurface) */}
      <OpaqueSurface data-testid="editor-top-bar" className="p-4 sm:p-5">
        <div className="flex flex-col gap-3">
          {/* Linha superior: navegação de retorno, metadados/status e botões de ação */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/flows"
                className="inline-flex h-9 items-center gap-1.5 rounded-control border border-vt-border bg-vt-surface-subtle px-3 text-xs font-semibold text-vt-graphite transition-colors hover:bg-vt-surface-hover"
              >
                <ArrowLeft aria-hidden className="size-3.5" />
                Automações
              </Link>

              <span className="font-mono text-xs font-semibold text-vt-graphite">
                {savedSnapshot.code}
              </span>
              <StatusBadge kind="workflow" value={savedSnapshot.status} />
              <span
                data-testid="editor-revision-badge"
                className="vt-num rounded-pill border border-vt-border bg-vt-surface-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-vt-muted-text"
              >
                {savedSnapshot.active_version ? `${savedSnapshot.active_version} · ` : ""}r
                {baseRevision}
              </span>
              <span className="rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-medium text-vt-muted-text">
                {resolveDepartmentLabel(savedSnapshot.department, orgDepartments)}
              </span>
              {hasUnsavedChanges && (
                <span
                  data-testid="unsaved-changes-badge"
                  className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning"
                >
                  <span aria-hidden className="size-1.5 rounded-full bg-vt-warning" />
                  Alterações não salvas
                </span>
              )}
            </div>

            {/* Ações do topo — único CTA primário #B84A1A é "Alterar estágio / Publicar" */}
            <div className="flex flex-wrap items-center gap-2">
              <VtButton
                variant="secondary"
                size="sm"
                data-testid="open-versions-modal-btn"
                onClick={() => setVersionsModalOpen(true)}
              >
                <History aria-hidden className="size-4" />
                Versões & POP (r{baseRevision})
              </VtButton>

              <VtButton
                variant="secondary"
                size="sm"
                onClick={() => validateMutation.mutate()}
                disabled={validateMutation.isPending}
              >
                <ShieldCheck aria-hidden className="size-4" />
                Validar fluxo
              </VtButton>

              <VtButton
                variant="secondary"
                size="sm"
                onClick={() => simulateMutation.mutate()}
                disabled={simulateMutation.isPending || draftGraph.nodes.length === 0}
              >
                <Play aria-hidden className="size-4" />
                Simular execução
              </VtButton>

              <VtButton
                variant="secondary"
                size="sm"
                onClick={() => saveDraftMutation.mutate()}
                disabled={saveDraftMutation.isPending || !hasUnsavedChanges}
              >
                <Save aria-hidden className="size-4" />
                Salvar rascunho
              </VtButton>

              <VtButton
                variant="primary"
                size="sm"
                onClick={() => {
                  setStageError(null);
                  setStageModalOpen(true);
                }}
              >
                <Rocket aria-hidden className="size-4" />
                Alterar estágio / Publicar
              </VtButton>
            </div>
          </div>

          {/* Linha dedicada em largura total para o nome completo da automação (sem corte horizontal) */}
          <div className="border-t border-vt-border-subtle pt-2.5">
            <div className="grid">
              <span
                aria-hidden="true"
                className="invisible col-start-1 row-start-1 whitespace-pre-wrap break-words rounded-[10px] border border-transparent px-1.5 py-0.5 font-brand text-[20px] font-bold leading-snug tracking-h2"
              >
                {`${draftName || " "} `}
              </span>
              <textarea
                rows={1}
                aria-label="Nome da automação"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value.replace(/\r?\n/g, " "))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                className="col-start-1 row-start-1 w-full resize-none overflow-hidden rounded-[10px] border border-transparent bg-transparent px-1.5 py-0.5 font-brand text-[20px] font-bold leading-snug tracking-h2 text-vt-graphite transition-colors hover:border-vt-border focus:border-vt-border-control focus:bg-vt-surface"
              />
            </div>
          </div>
        </div>
      </OpaqueSurface>

      {/* Banner de conflito otimista 409 REVISION_CONFLICT */}
      {conflictMessage && (
        <OpaqueSurface
          role="alert"
          data-testid="revision-conflict-banner"
          className="border-vt-danger/40 bg-vt-danger-bg p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-vt-danger">
              <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-xs font-bold uppercase tracking-caps">
                  Conflito de revisão (409 REVISION_CONFLICT)
                </p>
                <p className="mt-0.5 text-sm text-vt-graphite">
                  {conflictMessage} Outra sessão atualizou este fluxo antes do seu salvamento.
                </p>
              </div>
            </div>
            <VtButton
              size="sm"
              variant="secondary"
              onClick={() => void handleReloadLatest()}
              disabled={isReloadingLatest}
            >
              <RefreshCw aria-hidden className="size-3.5" />
              Recarregar revisão mais recente
            </VtButton>
          </div>
        </OpaqueSurface>
      )}

      {/* Relatório da Pré-checagem Estrutural Local (UI-HONESTY-01) */}
      {validationReport && (
        <OpaqueSurface data-testid="validation-report-panel" className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning">
                  <FlaskConical aria-hidden className="size-3" />
                  Pré-checagem estrutural simulada no cliente — validação oficial ocorre no servidor
                </span>
                <code className="font-mono text-[11px] text-vt-muted-text">
                  source: {validationReport.validation_source}
                </code>
              </div>
              <p className="text-sm font-semibold text-vt-graphite">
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
              onClick={() => setValidationReport(null)}
              aria-label="Fechar relatório de validação"
              className="rounded-md p-1 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
            >
              <X className="size-4" />
            </button>
          </div>

          {validationReport.issues.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-vt-border-subtle pt-3 text-xs">
              {validationReport.issues.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`} className="flex items-center justify-between gap-2">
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
                      onClick={() => handleSelectNode(issue.node_id!)}
                      className="shrink-0 font-semibold text-vt-orange-deep hover:underline"
                    >
                      Inspecionar etapa
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </OpaqueSurface>
      )}

      {/* Banner de resultado da Simulação Local */}
      {simulatedRun && (
        <OpaqueSurface
          data-testid="simulation-result-banner"
          className="border-vt-success/35 bg-vt-success-bg/60 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-vt-success" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-vt-graphite">
                    Simulação gravada ({simulatedRun.id})
                  </span>
                  <StatusBadge kind="mode" value={simulatedRun.mode} />
                  <StatusBadge kind="run" value={simulatedRun.status} />
                </div>
                <p className="mt-0.5 text-xs text-vt-muted-text">
                  Percurso destacado em verde no canvas ({simulatedRun.steps.length} etapas percorridas ·{" "}
                  {isMockMode ? "Simulação visual de interface em localStorage" : "Modo simulação"}).
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/runs/$id"
                params={{ id: simulatedRun.id }}
                className="inline-flex items-center gap-1 rounded-control border border-vt-border bg-vt-surface px-3 py-1.5 text-xs font-semibold text-vt-graphite hover:bg-vt-surface-hover"
              >
                Abrir execução
                <ExternalLink aria-hidden className="size-3" />
              </Link>
              <Link
                to="/runs"
                className="text-xs font-semibold text-vt-orange-deep hover:underline"
              >
                Ver em /runs
              </Link>
              <button
                type="button"
                onClick={() => setSimulatedRun(null)}
                aria-label="Limpar destaque da simulação"
                className="rounded-md p-1 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        </OpaqueSurface>
      )}

      {/* 2 & 3. Área Principal: Canvas Híbrido (ou Lista acessível) + Painel Lateral 100% Opaco (#FFFFFF, raio 22px) */}
      <div className="grid grid-cols-1 gap-[18px] xl:grid-cols-[minmax(0,1fr)_384px]">
        {viewMode === "canvas" ? (
          <HybridGraphCanvas
            graph={draftGraph}
            selectedNodeId={selectedNodeId}
            onSelectNode={handleSelectNode}
            onMoveNode={handleMoveNode}
            onAddNode={handleAddNode}
            onOpenCatalog={() => setCatalogOpen(true)}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onToggleAssistant={() =>
              setRightTab((prev) => (prev === "assistant" ? "inspector" : "assistant"))
            }
            assistantOpen={rightTab === "assistant"}
            connections={connections}
            connectors={connectors}
            agents={agents}
            aiProviders={aiProviders}
            simulatedNodeIds={simulatedNodeIds}
            validationIssues={validationReport?.issues ?? []}
            fitRequestKey={fitRequestKey}
          />
        ) : (
          <AccessibleFlowList
            graph={draftGraph}
            selectedNodeId={selectedNodeId}
            onSelectNode={(id) => handleSelectNode(id)}
            onOpenCatalog={() => setCatalogOpen(true)}
            onSwitchToCanvas={() => setViewMode("canvas")}
            onToggleAssistant={() =>
              setRightTab((prev) => (prev === "assistant" ? "inspector" : "assistant"))
            }
            assistantOpen={rightTab === "assistant"}
            connections={connections}
            validationIssues={validationReport?.issues ?? []}
          />
        )}

        {/* Painel Lateral Direito — 100% Branco Opaco (#FFFFFF, rounded-card 22px, zero blur) */}
        <OpaqueSurface
          data-testid="editor-side-panel"
          className="flex flex-col p-5"
        >
          <SegmentedControl
            ariaLabel="Alternar painel lateral do editor"
            value={rightTab}
            onChange={setRightTab}
            className="mb-4 w-full"
            options={[
              { value: "inspector", label: "Inspetor", icon: SlidersHorizontal },
              { value: "assistant", label: "Assistente", icon: Sparkles },
            ]}
          />

          <div className="flex-1">
            {rightTab === "inspector" ? (
              <NodeInspectorPanel
                workflowId={savedSnapshot.id}
                node={selectedNode}
                allNodes={draftGraph.nodes}
                edges={draftGraph.edges}
                connections={connections}
                connectors={connectors}
                agents={agents}
                aiProviders={aiProviders}
                variables={variables}
                onUpdateNode={handleUpdateNode}
                onRemoveNode={handleRemoveNode}
                onAddEdge={handleAddEdge}
                onRemoveEdge={handleRemoveEdge}
              />
            ) : (
              <AssistantPanel
                workflowId={savedSnapshot.id}
                {...(savedSnapshot.assistant_starter_prompt
                  ? { starterPrompt: savedSnapshot.assistant_starter_prompt }
                  : {})}
                currentGraph={draftGraph}
                connectors={connectors}
                connections={connections}
                agents={agents}
                providers={aiProviders}
                onApplyProposal={handleApplyAssistantProposal}
              />
            )}
          </div>

          {/* Rodapé resumido de composição híbrida (100% opaco) */}
          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-vt-border-subtle pt-4 text-center">
            <div className="rounded-inner-card bg-vt-surface-subtle p-2">
              <p className="vt-num inline-flex items-center gap-1 text-sm font-bold text-vt-graphite">
                <Cog aria-hidden className="size-3.5 text-vt-muted-text" />
                {draftCounts.deterministic}
              </p>
              <p className="text-[10px] font-medium text-vt-muted-text">Determinísticos</p>
            </div>
            <div className="rounded-inner-card bg-vt-ai-bg/60 p-2">
              <p className="vt-num inline-flex items-center gap-1 text-sm font-bold text-vt-ai">
                <Bot aria-hidden className="size-3.5" />
                {draftCounts.ai}
              </p>
              <p className="text-[10px] font-medium text-vt-ai">Agentes IA</p>
            </div>
            <div className="rounded-inner-card bg-vt-surface-subtle p-2">
              <p className="vt-num text-sm font-bold text-vt-graphite">
                {draftGraph.edges.length}
              </p>
              <p className="text-[10px] font-medium text-vt-muted-text">Conexões</p>
            </div>
          </div>

          {savedSnapshot.budget_cap_cents !== null && (
            <p className="vt-num mt-2 text-center text-[11px] text-vt-muted-text">
              Teto por execução:{" "}
              <span className="font-semibold text-vt-graphite">
                {formatCentsBRL(savedSnapshot.budget_cap_cents)}
              </span>
            </p>
          )}
        </OpaqueSurface>
      </div>

      {/* Paleta Categorizada de Nós (100% Opaca #FFFFFF) */}
      <NodeCatalogDrawer
        open={catalogOpen}
        onOpenChange={setCatalogOpen}
        connections={connections}
        connectors={connectors}
        agents={agents}
        aiProviders={aiProviders}
        onSelectTemplate={handleSelectCatalogTemplate}
      />

      {/* Modal 100% Opaco de Histórico de Versões & POP Operacional (Flow-to-SOP) */}
      <WorkflowVersionHistoryModal
        open={versionsModalOpen}
        onOpenChange={setVersionsModalOpen}
        workflow={savedSnapshot}
        draftName={draftName}
        draftDescription={draftDescription}
        draftGraph={draftGraph}
        baseRevision={baseRevision}
        hasUnsavedChanges={hasUnsavedChanges}
        isRestoring={restoreVersionMutation.isPending}
        connections={connections}
        connectors={connectors}
        agents={agents}
        onRestoreVersion={(rev) => restoreVersionMutation.mutate(rev)}
      />

      {/* Modal 100% Opaco de Alteração de Estágio / Publicação */}
      <StageTransitionModal
        open={stageModalOpen}
        onOpenChange={(open) => {
          setStageModalOpen(open);
          if (!open) setStageError(null);
        }}
        workflow={{ ...savedSnapshot, revision: baseRevision }}
        hasUnsavedChanges={hasUnsavedChanges}
        isSubmitting={transitionStageMutation.isPending}
        errorMessage={stageError}
        onSaveBeforeTransition={() => saveDraftMutation.mutate()}
        onConfirmTransition={(targetStatus, note) =>
          transitionStageMutation.mutate({ targetStatus, note })
        }
      />

      {/* Diálogo 100% opaco contra perda acidental de alterações não salvas */}
      <UnsavedChangesDialog
        open={navigationBlocker.status === "blocked"}
        entityLabel={`a automação ${savedSnapshot.code}`}
        onStay={() => navigationBlocker.reset?.()}
        onDiscard={() => navigationBlocker.proceed?.()}
      />
    </div>
  );
}
