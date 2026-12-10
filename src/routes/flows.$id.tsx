import { createFileRoute, Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Group, Panel, useDefaultLayout } from "react-resizable-panels";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Code2,
  Cog,
  ExternalLink,
  FlaskConical,
  History,
  Lock,
  Minimize2,
  MoreHorizontal,
  PanelLeftOpen,
  PanelRightOpen,
  Play,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { useViewportLayout } from "@/hooks/use-mobile";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { EmptyState } from "@/components/vt/EmptyState";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { usePermissions } from "@/components/vt/permissions";
import { FLOW_DEV_MODE_KEY, useOptionalPreferences } from "@/components/vt/preferences";
import { useActiveOrgId } from "@/components/vt/session";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import {
  DrawerResizeHandle,
  GlassPopover,
  OpaqueSurface,
  SegmentedControl,
  VtButton,
} from "@/components/vt/surfaces";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import {
  SAFE_LAYOUT_STORAGE,
  VtResizableSplit,
  VtResizeSeparator,
} from "@/components/vt/VtResizableSplit";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { UnsavedChangesDialog } from "@/components/vt/UnsavedChangesDialog";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { formatCentsBRL, resolveDepartmentLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  VerticeApiError,
  type BlockingDependency,
  type GraphNode,
  type RunDetail,
  type ValidationReport,
  type WorkflowDetail,
  type WorkflowGraph,
  type WorkflowStatus,
} from "@/types/verticeApi";
import { HybridGraphCanvas } from "@/components/vt/editor/HybridGraphCanvas";
import { AccessibleFlowList } from "@/components/vt/editor/AccessibleFlowList";
import { DevModePalettePanel } from "@/components/vt/editor/DevModePalettePanel";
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
        content:
          "Editor visual de automações híbridas com catálogo de nós, mapeamento visual de dados, POP, Modo Desenvolvedor e governança.",
      },
      { property: "og:title", content: "Editor de Fluxo Híbrido — Vértice" },
      {
        property: "og:description",
        content:
          "Editor visual de automações híbridas com catálogo de nós, mapeamento visual de dados, POP, Modo Desenvolvedor e governança.",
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

interface GraphHistoryState {
  past: WorkflowGraph[];
  present: WorkflowGraph;
  future: WorkflowGraph[];
}

const MAX_HISTORY_ENTRIES = 50;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function FlowEditorPage({ workflowId }: { workflowId: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const prefs = useOptionalPreferences();
  const perms = usePermissions();
  const canViewWorkflows = perms.can("workflows.view");
  const canEditWorkflows = perms.can("workflows.edit");
  const canChangeStage = canEditWorkflows || perms.can("workflows.publish");
  const { isBelowEditorSplit, isBelowCanvasMin } = useViewportLayout();

  // Fallback local quando renderizado isoladamente fora de PreferencesProvider (testes unitários)
  const [localDevMode, setLocalDevMode] = useState<boolean>(() => {
    try {
      return (
        typeof window !== "undefined" && window.localStorage.getItem(FLOW_DEV_MODE_KEY) === "1"
      );
    } catch {
      return false;
    }
  });

  const isDevMode = prefs ? prefs.flowDeveloperMode : localDevMode;

  const setDevMode = useCallback(
    (next: boolean) => {
      if (prefs) {
        prefs.setFlowDeveloperMode(next);
      } else {
        setLocalDevMode(next);
        try {
          if (typeof window !== "undefined") {
            window.localStorage.setItem(FLOW_DEV_MODE_KEY, next ? "1" : "0");
          }
        } catch {
          /* ignore */
        }
      }
    },
    [prefs],
  );

  const {
    data: fetchedWorkflow,
    isLoading,
    isError,
    error,
    refetch: refetchWorkflow,
    isFetching: isFetchingWorkflow,
  } = useQuery({
    queryKey: queryKeys.workflows.detail(activeOrgId, workflowId),
    queryFn: () => getApiClient().getWorkflow(workflowId),
    enabled: activeOrgId !== null,
  });

  const { data: connectors = [] } = useQuery({
    queryKey: queryKeys.integrations.catalog(),
    queryFn: () => getApiClient().listConnectors(),
    staleTime: STALE_TIMES.CATALOG,
  });

  const { data: connections = [] } = useQuery({
    queryKey: queryKeys.integrations.connections(activeOrgId),
    queryFn: () => getApiClient().listConnections(),
    enabled: activeOrgId !== null,
  });

  const { data: agents = [] } = useQuery({
    queryKey: queryKeys.agents.list(activeOrgId),
    queryFn: () => getApiClient().listAgents(),
    enabled: activeOrgId !== null,
  });

  const { data: aiProviders = [] } = useQuery({
    queryKey: queryKeys.aiProviders.list(activeOrgId),
    queryFn: () => getApiClient().listAiProviders(),
    enabled: activeOrgId !== null,
  });

  const { data: variables = [] } = useQuery({
    queryKey: queryKeys.variables.list(activeOrgId),
    queryFn: () => getApiClient().listVariables(),
    enabled: activeOrgId !== null,
  });

  const { data: orgDepartments = [] } = useQuery({
    queryKey: queryKeys.team.departments(activeOrgId),
    queryFn: () => getApiClient().listDepartments(),
    enabled: activeOrgId !== null,
  });

  const [savedSnapshot, setSavedSnapshot] = useState<WorkflowDetail | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [graphHistory, setGraphHistory] = useState<GraphHistoryState>({
    past: [],
    present: { nodes: [], edges: [] },
    future: [],
  });
  const [baseRevision, setBaseRevision] = useState<number>(1);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"inspector" | "assistant" | "output">("inspector");
  const [viewMode, setViewMode] = useState<"canvas" | "list">("canvas");
  const [sideDrawerOpen, setSideDrawerOpen] = useState(false);
  const inspectorDrawerResizable = useResizableDrawer({
    defaultWidth: 420,
    minWidth: 420,
    maxWidth: 1280,
    viewportPadding: 24,
  });
  const [devPaletteOpen, setDevPaletteOpen] = useState(true);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [versionsModalOpen, setVersionsModalOpen] = useState(false);
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteServerBlocking, setDeleteServerBlocking] = useState<BlockingDependency[]>([]);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [simulatedRun, setSimulatedRun] = useState<RunDetail | null>(null);
  const [fitRequestKey, setFitRequestKey] = useState(0);
  const [isReloadingLatest, setIsReloadingLatest] = useState(false);

  const hydratedWorkflowIdRef = useRef<string | null>(null);
  const bypassBlockerRef = useRef(false);
  const draftGraph = graphHistory.present;
  const canUndo = graphHistory.past.length > 0;
  const canRedo = graphHistory.future.length > 0;

  const commitGraph = useCallback((updater: (prev: WorkflowGraph) => WorkflowGraph) => {
    setGraphHistory((h) => {
      const next = updater(h.present);
      if (graphsEqual(h.present, next)) return h;
      const nextPast = [...h.past, cloneGraph(h.present)].slice(-MAX_HISTORY_ENTRIES);
      return {
        past: nextPast,
        present: next,
        future: [],
      };
    });
  }, []);

  const handleMoveNodeStart = useCallback(() => {
    setGraphHistory((h) => ({
      past: [...h.past, cloneGraph(h.present)].slice(-MAX_HISTORY_ENTRIES),
      present: h.present,
      future: [],
    }));
  }, []);

  const handleMoveNode = useCallback((nodeId: string, pos: { x: number; y: number }) => {
    setGraphHistory((h) => ({
      ...h,
      present: {
        ...h.present,
        nodes: h.present.nodes.map((n) => (n.id === nodeId ? { ...n, position: pos } : n)),
      },
    }));
  }, []);

  const handleUndo = useCallback(() => {
    setGraphHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1]!;
      return {
        past: h.past.slice(0, -1),
        present: cloneGraph(previous),
        future: [cloneGraph(h.present), ...h.future].slice(0, MAX_HISTORY_ENTRIES),
      };
    });
    setSimulatedRun(null);
  }, []);

  const handleRedo = useCallback(() => {
    setGraphHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0]!;
      return {
        past: [...h.past, cloneGraph(h.present)].slice(-MAX_HISTORY_ENTRIES),
        present: cloneGraph(next),
        future: h.future.slice(1),
      };
    });
    setSimulatedRun(null);
  }, []);

  const toggleDevMode = useCallback(() => {
    setDevMode(!isDevMode);
    setFitRequestKey((k) => k + 1);
  }, [isDevMode, setDevMode]);

  const hydrateFromWorkflow = useCallback((wf: WorkflowDetail, chooseInitialTab = false) => {
    setSavedSnapshot(wf);
    setDraftName(wf.name);
    setDraftDescription(wf.description);
    setGraphHistory({
      past: [],
      present: cloneGraph(wf.graph),
      future: [],
    });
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
      if (shouldOpenAssistant) {
        setSideDrawerOpen(true);
      }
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

  // Limpa seleção se desfazer/refazer remover o nó selecionado
  useEffect(() => {
    if (selectedNodeId && !draftGraph.nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [draftGraph.nodes, selectedNodeId]);

  // Atalhos globais do editor: Shift+D (Modo Desenvolvedor), Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z e Esc (drawer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        isBelowEditorSplit &&
        sideDrawerOpen &&
        !catalogOpen &&
        !versionsModalOpen &&
        !stageModalOpen
      ) {
        setSideDrawerOpen(false);
        return;
      }

      if (isEditableElement(e.target)) return;

      // Shift+D alterna Modo Desenvolvedor de Fluxos
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        toggleDevMode();
        return;
      }

      // Ctrl+Z / Cmd+Z (Desfazer) e Ctrl+Y / Ctrl+Shift+Z / Cmd+Shift+Z (Refazer)
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === "z" && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (key === "y" || (key === "z" && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isBelowEditorSplit,
    sideDrawerOpen,
    catalogOpen,
    versionsModalOpen,
    stageModalOpen,
    toggleDevMode,
    handleUndo,
    handleRedo,
  ]);

  const hasUnsavedChanges = useMemo(() => {
    if (!savedSnapshot) return false;
    return (
      draftName !== savedSnapshot.name ||
      draftDescription !== savedSnapshot.description ||
      !graphsEqual(draftGraph, savedSnapshot.graph)
    );
  }, [savedSnapshot, draftName, draftDescription, draftGraph]);

  const navigationBlocker = useBlocker({
    shouldBlockFn: () => hasUnsavedChanges && !bypassBlockerRef.current,
    withResolver: true,
    enableBeforeUnload: () => hasUnsavedChanges && !bypassBlockerRef.current,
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

  const outputBadgeCount = useMemo(() => {
    const issueCount = validationReport?.issues.length ?? 0;
    const simCount = simulatedRun ? 1 : 0;
    return issueCount > 0 ? issueCount : simCount > 0 ? simCount : undefined;
  }, [validationReport, simulatedRun]);

  const validateMutation = useMutation({
    mutationFn: () => getApiClient().validateWorkflow(workflowId, draftGraph),
    onSuccess: (report) => {
      setValidationReport(report);
      setRightTab("output");
      if (isBelowEditorSplit) setSideDrawerOpen(true);
      if (report.valid) {
        toast.success("Pré-checagem estrutural concluída sem erros bloqueantes (simulação local).");
      } else {
        toast.warning(
          `Pré-checagem encontrou ${report.issues.filter((i) => i.severity === "error").length} erro(s) estrutural(is).`,
        );
      }
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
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
      setRightTab("output");
      if (isBelowEditorSplit) setSideDrawerOpen(true);
      void qc.invalidateQueries({ queryKey: queryKeys.runs.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      toast.success(
        `Simulação ${run.id} concluída (${run.steps.length} etapas) e gravada em /runs.`,
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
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
      qc.setQueryData(queryKeys.workflows.detail(activeOrgId, workflowId), updated);
      void qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      hydrateFromWorkflow(updated, false);
      setStageError(null);
      toast.success(`Rascunho salvo com sucesso (revisão r${updated.revision}).`);
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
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
      qc.setQueryData(queryKeys.workflows.detail(activeOrgId, workflowId), updated);
      void qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) });
      hydrateFromWorkflow(updated, false);
      setSelectedNodeId(null);
      setSimulatedRun(null);
      setVersionsModalOpen(false);
      toast.success(`Revisão restaurada como novo rascunho (r${updated.revision}).`);
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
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
      qc.setQueryData(queryKeys.workflows.detail(activeOrgId, workflowId), updated);
      void qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      hydrateFromWorkflow(updated, false);
      setStageError(null);
      setStageModalOpen(false);
      toast.success(`Estágio atualizado para ${updated.status} (r${updated.revision}).`);
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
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

  const deleteWorkflowMutation = useMutation({
    mutationFn: () => getApiClient().deleteWorkflow(workflowId),
    onSuccess: async (result) => {
      bypassBlockerRef.current = true;
      setDeleteModalOpen(false);
      setDeleteError(null);
      setDeleteServerBlocking([]);
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) }),
        qc.invalidateQueries({ queryKey: queryKeys.inbox.counts(activeOrgId) }),
      ]);
      const actionVerb = result.deletion_mode === "soft" ? "arquivada" : "excluída";
      toast.success(
        savedSnapshot
          ? `${savedSnapshot.code} · "${savedSnapshot.name}" ${actionVerb} com sucesso${
              result.deletion_mode === "soft" ? " (histórico preservado em /runs)" : ""
            }.`
          : `Automação ${actionVerb} com sucesso.`,
      );
      void navigate({ to: "/flows" });
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError) {
        setDeleteServerBlocking(err.details?.blocking_dependencies ?? []);
        setDeleteError(err.message || "Não foi possível excluir a automação.");
      } else {
        setDeleteServerBlocking([]);
        setDeleteError(
          err instanceof Error ? err.message : "Não foi possível excluir a automação.",
        );
      }
    },
  });

  const deleteBlockingDependencies = useMemo<BlockingDependency[]>(() => {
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
    for (const dep of deleteServerBlocking) {
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    return [...map.values()];
  }, [savedSnapshot, deleteServerBlocking]);

  const handleReloadLatest = async () => {
    setIsReloadingLatest(true);
    try {
      const fresh = await getApiClient().getWorkflow(workflowId);
      qc.setQueryData(queryKeys.workflows.detail(activeOrgId, workflowId), fresh);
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
      if (isBelowEditorSplit) {
        setSideDrawerOpen(true);
      }
    }
  };

  const handleAddNode = (kind: "deterministic" | "ai_agent" | "approval") => {
    const { node, edge } = createNewNodeAndEdge(kind, draftGraph, selectedNodeId);
    commitGraph((prev) => ({
      nodes: [...prev.nodes, node],
      edges: edge ? [...prev.edges, edge] : prev.edges,
    }));
    setSelectedNodeId(node.id);
    setRightTab("inspector");
    if (isBelowEditorSplit) setSideDrawerOpen(true);
    setSimulatedRun(null);
  };

  const handleSelectCatalogTemplate = (template: CatalogNodeTemplate) => {
    const { node, edge } = createNodeFromCatalogTemplate(template, draftGraph, selectedNodeId);
    commitGraph((prev) => ({
      nodes: [...prev.nodes, node],
      edges: edge ? [...prev.edges, edge] : prev.edges,
    }));
    setSelectedNodeId(node.id);
    setRightTab("inspector");
    if (isBelowEditorSplit) setSideDrawerOpen(true);
    setSimulatedRun(null);
    setFitRequestKey((k) => k + 1);
    toast.success(`Etapa "${node.label}" inserida no rascunho.`);
  };

  const handleUpdateNode = (nodeId: string, updater: (prev: GraphNode) => GraphNode) => {
    commitGraph((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
    }));
  };

  const handleRemoveNode = (nodeId: string) => {
    commitGraph((prev) => ({
      nodes: prev.nodes.filter((n) => n.id !== nodeId),
      edges: prev.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    }));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    setSimulatedRun(null);
  };

  const handleAddEdge = (sourceId: string, targetId: string, condition?: string) => {
    const id = `${sourceId}__${targetId}`;
    commitGraph((prev) => {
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
    commitGraph((prev) => ({
      ...prev,
      edges: prev.edges.filter((e) => e.id !== edgeId),
    }));
  };

  const handleApplyAssistantProposal = (
    proposal: AssistantProposal,
    overrideMode?: "replace" | "append",
  ) => {
    const effectiveMode = overrideMode ?? proposal.mode;
    commitGraph((prev) => {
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

  const handleToggleAssistant = () => {
    if (isBelowEditorSplit) {
      if (sideDrawerOpen && rightTab === "assistant") {
        setSideDrawerOpen(false);
      } else {
        setRightTab("assistant");
        setSideDrawerOpen(true);
      }
      return;
    }
    setRightTab((prev) => (prev === "assistant" ? "inspector" : "assistant"));
  };

  const devThreePaneLayout = useDefaultLayout({
    id: "vertice_layout_flow_dev_3pane_v1",
    panelIds: ["dev-palette", "dev-canvas", "dev-side"],
    storage: SAFE_LAYOUT_STORAGE,
    onlySaveAfterUserInteractions: true,
  });

  if (!canViewWorkflows) {
    return (
      <AccessDeniedView areaLabel="Editor de automação" requiredPermissions={["workflows.view"]} />
    );
  }

  if ((isLoading && !savedSnapshot) || (!savedSnapshot && fetchedWorkflow && !isError)) {
    return <VtCardsSkeleton count={2} columnsClassName="grid-cols-1" />;
  }

  if (isError && !savedSnapshot) {
    const isNotFound = error instanceof VerticeApiError && error.code === "NOT_FOUND";
    if (!isNotFound) {
      return (
        <div className="py-6">
          <ApiErrorState
            error={error}
            title="Não foi possível carregar o fluxo"
            onRetry={() => {
              void refetchWorkflow();
            }}
            isRetrying={isFetchingWorkflow}
            testId="flow-detail-error-state"
            secondaryAction={
              <VtButton asChild variant="secondary">
                <Link to="/flows">
                  <ArrowLeft aria-hidden className="size-4" />
                  Voltar para Automações
                </Link>
              </VtButton>
            }
          />
        </div>
      );
    }

    return (
      <OpaqueSurface data-testid="flow-not-found-state">
        <EmptyState
          icon={Workflow}
          title="Fluxo não encontrado"
          description={
            error.message || "Este fluxo não existe ou não pertence à organização ativa."
          }
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/flows">
                <ArrowLeft aria-hidden className="size-4" />
                Voltar para Automações
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  if (!savedSnapshot) {
    return (
      <OpaqueSurface data-testid="flow-not-found-state">
        <EmptyState
          icon={Workflow}
          title="Fluxo não encontrado"
          description="Este fluxo não existe ou não pertence à organização ativa."
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/flows">
                <ArrowLeft aria-hidden className="size-4" />
                Voltar para Automações
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  const effectiveViewMode = isBelowCanvasMin ? "list" : viewMode;

  const canvasOrListPane =
    effectiveViewMode === "canvas" ? (
      <HybridGraphCanvas
        graph={draftGraph}
        selectedNodeId={selectedNodeId}
        onSelectNode={handleSelectNode}
        onMoveNode={handleMoveNode}
        onMoveNodeStart={handleMoveNodeStart}
        onAddNode={handleAddNode}
        onOpenCatalog={() => setCatalogOpen(true)}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        onToggleAssistant={handleToggleAssistant}
        assistantOpen={rightTab === "assistant" && (!isBelowEditorSplit || sideDrawerOpen)}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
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
        onToggleAssistant={handleToggleAssistant}
        assistantOpen={rightTab === "assistant" && (!isBelowEditorSplit || sideDrawerOpen)}
        connections={connections}
        validationIssues={validationReport?.issues ?? []}
        canSwitchToCanvas={!isBelowCanvasMin}
        {...(isBelowCanvasMin
          ? {
              viewportNotice:
                "Edição visual de grafo requer tela a partir de 1024 px. Modo Lista acessível ativado automaticamente para inspeção e edição completa.",
            }
          : {})}
      />
    );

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
              onClick={() => setValidationReport(null)}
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
              onClick={() => setSimulatedRun(null)}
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

  const sidePanelSurface = (inDrawer: boolean) => (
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
          onChange={setRightTab}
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
            onClick={() => setSideDrawerOpen(false)}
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
            workflowId={savedSnapshot.id}
            workflowStatus={savedSnapshot.status}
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
        ) : rightTab === "assistant" ? (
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
            <p className="vt-num text-xs font-bold text-vt-graphite">{draftGraph.edges.length}</p>
            <p className="text-[10px] font-medium text-vt-muted-text">Conexões</p>
          </div>
        </div>

        {savedSnapshot.budget_cap_cents !== null && (
          <p className="vt-num mt-1.5 text-center text-[11px] text-vt-muted-text">
            Teto por execução:{" "}
            <span className="font-semibold text-vt-graphite">
              {formatCentsBRL(savedSnapshot.budget_cap_cents)}
            </span>
          </p>
        )}
      </div>
    </OpaqueSurface>
  );

  return (
    <div
      data-testid="flow-editor-root"
      data-dev-mode={isDevMode ? "true" : "false"}
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-hidden",
        isDevMode ? "h-dvh w-full gap-2 bg-vt-canvas p-2.5" : "h-full gap-3",
      )}
    >
      <MobileDesktopHintBanner
        className="mb-0 shrink-0"
        message="O Editor Visual de Fluxos recomenda tela ≥ 1024 px. No celular, o modo Lista acessível segue utilizável."
      />
      {/* 1. Barra Superior do Editor — Ultracompacta (44px) no Modo Desenvolvedor ou Opaca Compacta no Modo Padrão */}
      {isDevMode ? (
        <OpaqueSurface
          data-testid="dev-mode-top-bar"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[14px] px-3 py-1.5"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <Link
              to="/flows"
              className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-vt-border bg-vt-surface-subtle px-2.5 text-xs font-semibold text-vt-graphite transition-colors hover:bg-vt-surface-hover"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              <span className="hidden sm:inline">Automações</span>
            </Link>

            {!devPaletteOpen && !isBelowEditorSplit && (
              <button
                type="button"
                onClick={() => setDevPaletteOpen(true)}
                aria-label="Abrir paleta rápida"
                title="Abrir Paleta & Árvore"
                className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-vt-border bg-vt-surface px-2 text-xs font-semibold text-vt-graphite hover:bg-vt-surface-hover"
              >
                <PanelLeftOpen aria-hidden className="size-3.5" />
                Paleta
              </button>
            )}

            <span className="inline-flex items-center gap-1 rounded-pill bg-vt-graphite px-2 py-0.5 font-mono text-[10px] font-semibold text-vt-on-accent">
              <Code2 aria-hidden className="size-3" />
              DEV
            </span>

            <span className="font-mono text-xs font-semibold text-vt-graphite">
              {savedSnapshot.code}
            </span>

            <textarea
              rows={1}
              aria-label="Nome da automação"
              readOnly={!canEditWorkflows}
              value={draftName}
              onChange={(e) => {
                if (!canEditWorkflows) return;
                setDraftName(e.target.value.replace(/\r?\n/g, " "));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              className="min-w-[160px] flex-1 resize-none overflow-hidden rounded-[8px] border border-transparent bg-transparent px-1.5 py-0.5 font-brand text-sm font-bold leading-snug text-vt-graphite transition-colors hover:border-vt-border focus:border-vt-border-control focus:bg-vt-surface"
            />

            <StatusBadge kind="workflow" value={savedSnapshot.status} />
            <span
              data-testid="editor-revision-badge"
              className="vt-num rounded-pill border border-vt-border bg-vt-surface-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-vt-muted-text"
            >
              {savedSnapshot.active_version ? `${savedSnapshot.active_version} · ` : ""}r
              {baseRevision}
            </span>
            {hasUnsavedChanges && (
              <span
                data-testid="unsaved-changes-badge"
                className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning"
              >
                <span aria-hidden className="size-1.5 rounded-full bg-vt-warning" />
                Não salvo
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <VtButton
              variant="secondary"
              size="sm"
              data-testid="open-versions-modal-btn"
              onClick={() => setVersionsModalOpen(true)}
            >
              <History aria-hidden className="size-3.5" />
              <span className="hidden xl:inline">Versões & POP</span> (r{baseRevision})
            </VtButton>

            <VtButton
              variant="secondary"
              size="sm"
              onClick={() => validateMutation.mutate()}
              disabled={validateMutation.isPending}
            >
              <ShieldCheck aria-hidden className="size-3.5" />
              Validar fluxo
            </VtButton>

            <VtButton
              variant="secondary"
              size="sm"
              onClick={() => simulateMutation.mutate()}
              disabled={simulateMutation.isPending || draftGraph.nodes.length === 0}
            >
              <Play aria-hidden className="size-3.5" />
              Simular execução
            </VtButton>

            <VtButton
              variant="secondary"
              size="sm"
              onClick={() => saveDraftMutation.mutate()}
              disabled={saveDraftMutation.isPending || !hasUnsavedChanges || !canEditWorkflows}
              title={
                canEditWorkflows
                  ? undefined
                  : `O papel ativo (${perms.roleName ?? "Sessão não autenticada"}) não possui permissão workflows.edit para salvar rascunhos.`
              }
            >
              <Save aria-hidden className="size-3.5" />
              Salvar rascunho
            </VtButton>

            <VtButton
              variant="primary"
              size="sm"
              disabled={!canChangeStage}
              title={
                canChangeStage
                  ? undefined
                  : `O papel ativo (${perms.roleName ?? "Sessão não autenticada"}) não possui permissão workflows.edit ou workflows.publish.`
              }
              onClick={() => {
                setStageError(null);
                setStageModalOpen(true);
              }}
            >
              <Rocket aria-hidden className="size-3.5" />
              Alterar estágio / Publicar
            </VtButton>

            {isBelowEditorSplit && (
              <VtButton
                variant="secondary"
                size="sm"
                data-testid="open-inspector-drawer-btn"
                onClick={() => setSideDrawerOpen(true)}
              >
                <PanelRightOpen aria-hidden className="size-3.5" />
                Inspetor
              </VtButton>
            )}

            <VtButton
              variant="secondary"
              size="sm"
              data-testid="toggle-dev-mode-btn"
              aria-pressed={true}
              title="Sair do Modo Desenvolvedor (Shift+D)"
              onClick={toggleDevMode}
            >
              <Minimize2 aria-hidden className="size-3.5" />
              Sair do Modo Desenvolvedor
            </VtButton>

            <GlassPopover
              open={moreActionsOpen}
              onOpenChange={setMoreActionsOpen}
              align="end"
              ariaLabel="Mais ações da automação"
              className="min-w-[200px]"
              trigger={
                <VtButton
                  size="icon"
                  variant="ghost"
                  data-testid="flow-editor-more-actions-btn"
                  aria-label="Mais ações da automação"
                  className="size-8 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
                >
                  <MoreHorizontal aria-hidden className="size-4" />
                </VtButton>
              }
            >
              <div role="menu" aria-label="Ações da automação" className="flex flex-col gap-0.5">
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canEditWorkflows}
                  data-testid="editor-delete-workflow-action"
                  title={
                    canEditWorkflows
                      ? undefined
                      : "Requer permissão workflows.edit para excluir automações."
                  }
                  onClick={() => {
                    setMoreActionsOpen(false);
                    setDeleteError(null);
                    setDeleteServerBlocking([]);
                    setDeleteModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg disabled:cursor-not-allowed disabled:text-vt-disabled-text disabled:hover:bg-transparent"
                >
                  <Trash2 aria-hidden className="size-3.5 shrink-0" />
                  <span>Excluir automação</span>
                </button>
              </div>
            </GlassPopover>
          </div>
        </OpaqueSurface>
      ) : (
        <OpaqueSurface data-testid="editor-top-bar" className="shrink-0 p-3.5 sm:px-5 sm:py-3.5">
          <div className="flex flex-col gap-2">
            {/* Linha superior: navegação de retorno, metadados/status e botões de ação */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <Link
                  to="/flows"
                  className="inline-flex h-8 items-center gap-1.5 rounded-control border border-vt-border bg-vt-surface-subtle px-2.5 text-xs font-semibold text-vt-graphite transition-colors hover:bg-vt-surface-hover"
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
                <span className="hidden rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-medium text-vt-muted-text md:inline">
                  {resolveDepartmentLabel(savedSnapshot.department, orgDepartments)}
                </span>
                {hasUnsavedChanges && (
                  <span
                    data-testid="unsaved-changes-badge"
                    className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning"
                  >
                    <span aria-hidden className="size-1.5 rounded-full bg-vt-warning" />
                    Alterações não salvas
                  </span>
                )}
              </div>

              {/* Ações do topo — único CTA primário #B84A1A é "Alterar estágio / Publicar" */}
              <div className="flex flex-wrap items-center gap-1.5">
                <VtButton
                  variant="secondary"
                  size="sm"
                  data-testid="toggle-dev-mode-btn"
                  aria-pressed={false}
                  title="Ativar Modo Desenvolvedor de Fluxos (Shift+D)"
                  onClick={toggleDevMode}
                >
                  <Code2 aria-hidden className="size-3.5" />
                  Modo Desenvolvedor
                </VtButton>

                <VtButton
                  variant="secondary"
                  size="sm"
                  data-testid="open-versions-modal-btn"
                  onClick={() => setVersionsModalOpen(true)}
                >
                  <History aria-hidden className="size-3.5" />
                  Versões & POP (r{baseRevision})
                </VtButton>

                <VtButton
                  variant="secondary"
                  size="sm"
                  onClick={() => validateMutation.mutate()}
                  disabled={validateMutation.isPending}
                >
                  <ShieldCheck aria-hidden className="size-3.5" />
                  Validar fluxo
                </VtButton>

                <VtButton
                  variant="secondary"
                  size="sm"
                  onClick={() => simulateMutation.mutate()}
                  disabled={simulateMutation.isPending || draftGraph.nodes.length === 0}
                >
                  <Play aria-hidden className="size-3.5" />
                  Simular execução
                </VtButton>

                <VtButton
                  variant="secondary"
                  size="sm"
                  onClick={() => saveDraftMutation.mutate()}
                  disabled={saveDraftMutation.isPending || !hasUnsavedChanges || !canEditWorkflows}
                  title={
                    canEditWorkflows
                      ? undefined
                      : `O papel ativo (${perms.roleName ?? "Sessão não autenticada"}) não possui permissão workflows.edit para salvar rascunhos.`
                  }
                >
                  <Save aria-hidden className="size-3.5" />
                  Salvar rascunho
                </VtButton>

                <VtButton
                  variant="primary"
                  size="sm"
                  disabled={!canChangeStage}
                  title={
                    canChangeStage
                      ? undefined
                      : `O papel ativo (${perms.roleName ?? "Sessão não autenticada"}) não possui permissão workflows.edit ou workflows.publish.`
                  }
                  onClick={() => {
                    setStageError(null);
                    setStageModalOpen(true);
                  }}
                >
                  <Rocket aria-hidden className="size-3.5" />
                  Alterar estágio / Publicar
                </VtButton>

                {isBelowEditorSplit && (
                  <VtButton
                    variant="secondary"
                    size="sm"
                    data-testid="open-inspector-drawer-btn"
                    onClick={() => setSideDrawerOpen(true)}
                  >
                    <PanelRightOpen aria-hidden className="size-3.5" />
                    Inspetor
                  </VtButton>
                )}

                <GlassPopover
                  open={moreActionsOpen}
                  onOpenChange={setMoreActionsOpen}
                  align="end"
                  ariaLabel="Mais ações da automação"
                  className="min-w-[200px]"
                  trigger={
                    <VtButton
                      size="icon"
                      variant="ghost"
                      data-testid="flow-editor-more-actions-btn"
                      aria-label="Mais ações da automação"
                      className="size-8 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
                    >
                      <MoreHorizontal aria-hidden className="size-4" />
                    </VtButton>
                  }
                >
                  <div
                    role="menu"
                    aria-label="Ações da automação"
                    className="flex flex-col gap-0.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!canEditWorkflows}
                      data-testid="editor-delete-workflow-action"
                      title={
                        canEditWorkflows
                          ? undefined
                          : "Requer permissão workflows.edit para excluir automações."
                      }
                      onClick={() => {
                        setMoreActionsOpen(false);
                        setDeleteError(null);
                        setDeleteServerBlocking([]);
                        setDeleteModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg disabled:cursor-not-allowed disabled:text-vt-disabled-text disabled:hover:bg-transparent"
                    >
                      <Trash2 aria-hidden className="size-3.5 shrink-0" />
                      <span>Excluir automação</span>
                    </button>
                  </div>
                </GlassPopover>
              </div>
            </div>

            {/* Linha dedicada em largura total para o nome completo da automação (sem corte horizontal) */}
            <div className="border-t border-vt-border-subtle pt-1.5">
              <div className="grid">
                <span
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1 whitespace-pre-wrap break-words rounded-[10px] border border-transparent px-1.5 py-0.5 font-brand text-[18px] font-bold leading-snug tracking-h2"
                >
                  {`${draftName || " "} `}
                </span>
                <textarea
                  rows={1}
                  aria-label="Nome da automação"
                  readOnly={!canEditWorkflows}
                  value={draftName}
                  onChange={(e) => {
                    if (!canEditWorkflows) return;
                    setDraftName(e.target.value.replace(/\r?\n/g, " "));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  className="col-start-1 row-start-1 w-full resize-none overflow-hidden rounded-[10px] border border-transparent bg-transparent px-1.5 py-0.5 font-brand text-[18px] font-bold leading-snug tracking-h2 text-vt-graphite transition-colors hover:border-vt-border focus:border-vt-border-control focus:bg-vt-surface"
                />
              </div>
            </div>
          </div>
        </OpaqueSurface>
      )}

      {/* Aviso de modo leitura quando sem workflows.edit */}
      {!canEditWorkflows && (
        <div
          role="note"
          data-testid="flow-editor-readonly-notice"
          className="flex shrink-0 items-center gap-2 rounded-control border border-vt-border bg-vt-surface px-3.5 py-2 text-xs text-vt-muted-text shadow-vt-xs"
        >
          <Lock aria-hidden className="size-3.5 shrink-0 text-vt-warning" />
          <span>
            <strong className="font-semibold text-vt-graphite">
              Modo leitura ({perms.roleName ?? "Sessão não autenticada"}):
            </strong>{" "}
            você pode inspecionar etapas e simular execuções, mas salvar rascunhos e publicar exigem{" "}
            <code className="font-mono text-[11px]">workflows.edit</code> /{" "}
            <code className="font-mono text-[11px]">workflows.publish</code>.
          </span>
        </div>
      )}

      {/* Banner de conflito otimista 409 REVISION_CONFLICT (compacto, apenas em erro) */}
      {conflictMessage && (
        <OpaqueSurface
          role="alert"
          data-testid="revision-conflict-banner"
          className="shrink-0 border-vt-danger/40 bg-vt-danger-bg p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-vt-danger">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="text-xs font-bold uppercase tracking-caps">
                  Conflito de revisão (409 REVISION_CONFLICT)
                </p>
                <p className="mt-0.5 text-xs text-vt-graphite">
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

      {/* 2 & 3. Área Principal em Altura Total (100dvh) — Split Redimensionável (>=1280px) ou Drawer Lateral (<1280px) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!isBelowEditorSplit ? (
          isDevMode && devPaletteOpen ? (
            <Group
              id="vertice_layout_flow_dev_3pane_v1"
              orientation="horizontal"
              defaultLayout={devThreePaneLayout.defaultLayout}
              onLayoutChanged={devThreePaneLayout.onLayoutChanged}
              data-testid="resizable-split-dev-3pane"
              className="flex h-full min-h-0 w-full"
            >
              <Panel
                id="dev-palette"
                defaultSize="18%"
                minSize="14%"
                maxSize="30%"
                style={{ overflow: "hidden", height: "100%" }}
                className="flex h-full min-h-0 flex-col"
              >
                <DevModePalettePanel
                  graph={draftGraph}
                  selectedNodeId={selectedNodeId}
                  simulatedNodeIds={simulatedNodeIds}
                  validationIssues={validationReport?.issues ?? []}
                  onSelectNode={(id) => handleSelectNode(id)}
                  onAddQuickNode={handleAddNode}
                  onSelectCatalogTemplate={handleSelectCatalogTemplate}
                  onOpenCatalog={() => setCatalogOpen(true)}
                  onCollapse={() => {
                    setDevPaletteOpen(false);
                    setFitRequestKey((k) => k + 1);
                  }}
                />
              </Panel>
              <VtResizeSeparator
                id="dev-sep-left"
                ariaLabel="Redimensionar paleta rápida"
                className="my-1"
              />
              <Panel
                id="dev-canvas"
                defaultSize="54%"
                minSize="35%"
                style={{ overflow: "hidden", height: "100%" }}
                className="flex h-full min-h-0 flex-col"
              >
                {canvasOrListPane}
              </Panel>
              <VtResizeSeparator
                id="dev-sep-right"
                ariaLabel="Redimensionar painel lateral"
                className="my-1"
              />
              <Panel
                id="dev-side"
                defaultSize="28%"
                minSize="22%"
                maxSize="45%"
                style={{ overflow: "hidden", height: "100%" }}
                className="flex h-full min-h-0 flex-col"
              >
                {sidePanelSurface(false)}
              </Panel>
            </Group>
          ) : (
            <VtResizableSplit
              storageId={
                isDevMode ? "vertice_layout_flow_dev_2pane_v1" : "vertice_layout_flow_editor_v1"
              }
              fullHeight
              leftId="editor-canvas"
              rightId="editor-side"
              defaultLeftSize={isDevMode ? "70%" : "68%"}
              defaultRightSize={isDevMode ? "30%" : "32%"}
              minLeftSize="45%"
              minRightSize="24%"
              maxRightSize="50%"
              left={canvasOrListPane}
              right={sidePanelSurface(false)}
            />
          )
        ) : (
          /* Entre 1024px–1279px (Canvas) e <1024px (Lista acessível): Workspace em 100% + Inspetor em Drawer sobreposto */
          <div className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
            {canvasOrListPane}

            {sideDrawerOpen && (
              <>
                <div
                  aria-hidden="true"
                  data-testid="inspector-drawer-scrim"
                  onClick={() => setSideDrawerOpen(false)}
                  className="vt-scrim fixed inset-0 z-40"
                />
                <aside
                  role="complementary"
                  aria-label="Inspetor e Assistente do fluxo"
                  data-testid="editor-inspector-drawer"
                  style={inspectorDrawerResizable.drawerStyle}
                  className={cn(
                    "fixed right-0 z-50 flex flex-col overflow-hidden",
                    inspectorDrawerResizable.canResize ? "bottom-3 top-3" : "inset-y-0 w-full",
                  )}
                >
                  {inspectorDrawerResizable.canResize && (
                    <DrawerResizeHandle
                      handleProps={inspectorDrawerResizable.handleProps}
                      isResizing={inspectorDrawerResizable.isResizing}
                    />
                  )}
                  {sidePanelSurface(true)}
                </aside>
              </>
            )}
          </div>
        )}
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
        draftGraph={draftGraph}
        connections={connections}
        hasUnsavedChanges={hasUnsavedChanges}
        isSubmitting={transitionStageMutation.isPending}
        errorMessage={stageError}
        onSaveBeforeTransition={() => saveDraftMutation.mutate()}
        onRemapConnections={(nodeToConn) => {
          const connMap = new Map(connections.map((c) => [c.id, c]));
          commitGraph((prev) => ({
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
          }));
          toast.success(
            "Conexões mapeadas para Produção no rascunho. Salve o rascunho para confirmar a publicação.",
          );
        }}
        onConfirmTransition={(targetStatus, note) =>
          transitionStageMutation.mutate({ targetStatus, note })
        }
      />

      {/* Modal 100% opaco de exclusão / arquivamento governado */}
      <ConfirmDeleteModal
        open={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setDeleteError(null);
          setDeleteServerBlocking([]);
        }}
        onConfirm={() => deleteWorkflowMutation.mutate()}
        isPending={deleteWorkflowMutation.isPending}
        mode={savedSnapshot.has_run_history ? "archive" : "delete"}
        title={savedSnapshot.has_run_history ? "Arquivar e remover automação" : "Excluir automação"}
        description={
          savedSnapshot.status === "published" || savedSnapshot.status === "shadow"
            ? "Mova a automação para rascunho (draft_only) ou arquive antes de excluir."
            : savedSnapshot.has_run_history
              ? "Esta automação possui histórico de execuções registrado. Ao confirmar, ela será arquivada (soft delete) e ocultada das listas ativas, preservando o histórico em /runs."
              : "Esta automação não possui execuções registradas e será excluída definitivamente da organização."
        }
        entityName={savedSnapshot.name}
        entityCode={savedSnapshot.code}
        blockingDependencies={deleteBlockingDependencies}
        errorMessage={deleteError}
        confirmLabel={savedSnapshot.has_run_history ? "Arquivar automação" : "Excluir automação"}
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
