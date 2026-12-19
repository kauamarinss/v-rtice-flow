import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getApiClient } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { useViewportLayout } from "@/hooks/use-mobile";
import { useIdempotencyKey } from "@/hooks/useIdempotencyKey";
import { usePermissions } from "@/components/vt/permissions";
import { FLOW_DEV_MODE_KEY, useOptionalPreferences } from "@/components/vt/preferences";
import { useActiveOrgId } from "@/components/vt/session";
import {
  formatGovernanceBlockedMessage,
  isGovernanceBlockedError,
  isServerOrNetworkError,
} from "@/lib/apiErrorHandler";
import { requiredPermissionsFor } from "@/domain/endpointAccess";
import {
  applyAssistantProposalToGraph,
  buildWorkflowDraftPatchOps,
  canRedoGraph,
  canUndoGraph,
  checkpointGraphHistory,
  computeDraftGraphCounts,
  computeWorkflowDeleteBlockingDependencies,
  createGraphHistory,
  hasWorkflowUnsavedChanges,
  pushGraphHistory,
  redoGraphHistory,
  remapGraphNodeConnections,
  undoGraphHistory,
  updatePresentNodePosition,
  type GraphHistoryState,
} from "@/domain/workflowEditor";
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
import { createNewNodeAndEdge, type AssistantProposal } from "./graphUtils";
import { createNodeFromCatalogTemplate, type CatalogNodeTemplate } from "./nodeCatalog";

export type EditorRightTab = "inspector" | "assistant" | "output";
export type EditorViewMode = "canvas" | "list";

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function useWorkflowEditor(workflowId: string) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const prefs = useOptionalPreferences();
  const perms = usePermissions();
  const canViewWorkflows = perms.can("workflows.view");
  const canEditWorkflows = perms.can("workflows.edit");
  const canSimulateWorkflow = requiredPermissionsFor("startRun", { mode: "simulation" }).every(
    (perm) => perms.can(perm),
  );
  const canPublishWorkflow = requiredPermissionsFor("transitionWorkflowStatus", {
    target_status: "published",
  }).every((perm) => perms.can(perm));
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

  const { data: agentsPage } = useQuery({
    queryKey: queryKeys.agents.list(activeOrgId, { limit: 50 }),
    queryFn: () => getApiClient().listAgents({ limit: 50 }),
    enabled: activeOrgId !== null,
  });
  const agents = useMemo(() => agentsPage?.items ?? [], [agentsPage?.items]);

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
  const allowedStageTargets = useMemo<readonly WorkflowStatus[]>(() => {
    if (!savedSnapshot) {
      return ["draft_only", "shadow", "published", "archived"];
    }
    if (savedSnapshot.status === "archived") {
      return ["draft_only"];
    }
    return (["draft_only", "shadow", "published", "archived"] as const).filter(
      (status) => status !== savedSnapshot.status,
    );
  }, [savedSnapshot]);

  const canChangeStage = useMemo(
    () =>
      allowedStageTargets.some((targetStatus) =>
        requiredPermissionsFor("transitionWorkflowStatus", {
          target_status: targetStatus,
        }).every((perm) => perms.can(perm)),
      ),
    [allowedStageTargets, perms],
  );
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [graphHistory, setGraphHistory] = useState<GraphHistoryState>(() => createGraphHistory());
  const [baseRevision, setBaseRevision] = useState<number>(1);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<EditorRightTab>("inspector");
  const [viewMode, setViewMode] = useState<EditorViewMode>("canvas");
  const [sideDrawerOpen, setSideDrawerOpen] = useState(false);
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
  const canUndo = canUndoGraph(graphHistory);
  const canRedo = canRedoGraph(graphHistory);

  const requestFit = useCallback(() => {
    setFitRequestKey((k) => k + 1);
  }, []);

  const commitGraph = useCallback((updater: (prev: WorkflowGraph) => WorkflowGraph) => {
    setGraphHistory((h) => pushGraphHistory(h, updater(h.present)));
  }, []);

  const handleMoveNodeStart = useCallback(() => {
    setGraphHistory((h) => checkpointGraphHistory(h));
  }, []);

  const handleMoveNode = useCallback((nodeId: string, pos: { x: number; y: number }) => {
    setGraphHistory((h) => updatePresentNodePosition(h, nodeId, pos));
  }, []);

  const handleUndo = useCallback(() => {
    setGraphHistory((h) => undoGraphHistory(h));
    setSimulatedRun(null);
  }, []);

  const handleRedo = useCallback(() => {
    setGraphHistory((h) => redoGraphHistory(h));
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
    setGraphHistory(createGraphHistory(wf.graph));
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

  const hasUnsavedChanges = useMemo(
    () =>
      hasWorkflowUnsavedChanges(savedSnapshot, {
        name: draftName,
        description: draftDescription,
        graph: draftGraph,
      }),
    [savedSnapshot, draftName, draftDescription, draftGraph],
  );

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

  const draftCounts = useMemo(() => computeDraftGraphCounts(draftGraph), [draftGraph]);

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

  const { key: getSimulateIdempotencyKey, reset: resetSimulateIdempotencyKey } =
    useIdempotencyKey();

  useEffect(() => {
    resetSimulateIdempotencyKey();
  }, [workflowId, resetSimulateIdempotencyKey]);

  const simulateMutation = useMutation({
    mutationFn: () =>
      getApiClient().startRun({
        idempotency_key: getSimulateIdempotencyKey(),
        workflow_id: workflowId,
        mode: "simulation",
        draft_graph: draftGraph,
        reference: `Simulação no editor (r${baseRevision} · Mocks Locais)`,
      }),
    onSuccess: (run) => {
      resetSimulateIdempotencyKey();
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
      const ops = buildWorkflowDraftPatchOps(savedSnapshot, {
        name: draftName,
        description: draftDescription,
        graph: draftGraph,
      });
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
      if (isGovernanceBlockedError(err)) {
        setStageError(formatGovernanceBlockedMessage(err));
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

  const deleteBlockingDependencies = useMemo(
    () => computeWorkflowDeleteBlockingDependencies(savedSnapshot, deleteServerBlocking),
    [savedSnapshot, deleteServerBlocking],
  );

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
    commitGraph((prev) => applyAssistantProposalToGraph(prev, proposal, overrideMode));
    setSimulatedRun(null);
    setFitRequestKey((k) => k + 1);
    toast.success(
      `${proposal.nodes.length} etapa(s) aplicadas no rascunho. Salve para registrar a nova revisão.`,
    );
  };

  const handleRemapConnections = (nodeToConn: Record<string, string>) => {
    commitGraph((prev) => remapGraphNodeConnections(prev, nodeToConn, connections));
    toast.success(
      "Conexões mapeadas para Produção no rascunho. Salve o rascunho para confirmar a publicação.",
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

  const handleOpenStageModal = () => {
    setStageError(null);
    setStageModalOpen(true);
  };

  const handleStageModalOpenChange = (open: boolean) => {
    setStageModalOpen(open);
    if (!open) setStageError(null);
  };

  const handleOpenDeleteModal = () => {
    setMoreActionsOpen(false);
    setDeleteError(null);
    setDeleteServerBlocking([]);
    setDeleteModalOpen(true);
  };

  const handleCloseDeleteModal = () => {
    setDeleteModalOpen(false);
    setDeleteError(null);
    setDeleteServerBlocking([]);
  };

  return {
    // Permissões & layout
    canViewWorkflows,
    canEditWorkflows,
    canSimulateWorkflow,
    canPublishWorkflow,
    canChangeStage,
    roleName: perms.roleName,
    isBelowEditorSplit,
    isBelowCanvasMin,
    isDevMode,
    toggleDevMode,

    // Dados carregados
    fetchedWorkflow,
    isLoading,
    isError,
    error,
    refetchWorkflow,
    isFetchingWorkflow,
    connectors,
    connections,
    agents,
    aiProviders,
    variables,
    orgDepartments,

    // Estado de rascunho e histórico
    savedSnapshot,
    draftName,
    setDraftName,
    draftDescription,
    draftGraph,
    baseRevision,
    canUndo,
    canRedo,
    hasUnsavedChanges,
    draftCounts,
    selectedNodeId,
    selectedNode,
    simulatedNodeIds,
    outputBadgeCount,
    fitRequestKey,
    requestFit,

    // Estado de painéis, modais e saída
    rightTab,
    setRightTab,
    viewMode,
    setViewMode,
    sideDrawerOpen,
    setSideDrawerOpen,
    devPaletteOpen,
    setDevPaletteOpen,
    catalogOpen,
    setCatalogOpen,
    versionsModalOpen,
    setVersionsModalOpen,
    stageModalOpen,
    stageError,
    moreActionsOpen,
    setMoreActionsOpen,
    deleteModalOpen,
    deleteError,
    deleteBlockingDependencies,
    conflictMessage,
    validationReport,
    setValidationReport,
    simulatedRun,
    setSimulatedRun,
    isReloadingLatest,
    navigationBlocker,

    // Mutações
    validateMutation,
    simulateMutation,
    saveDraftMutation,
    restoreVersionMutation,
    transitionStageMutation,
    deleteWorkflowMutation,

    // Handlers
    handleMoveNodeStart,
    handleMoveNode,
    handleUndo,
    handleRedo,
    handleReloadLatest,
    handleSelectNode,
    handleAddNode,
    handleSelectCatalogTemplate,
    handleUpdateNode,
    handleRemoveNode,
    handleAddEdge,
    handleRemoveEdge,
    handleApplyAssistantProposal,
    handleRemapConnections,
    handleToggleAssistant,
    handleOpenStageModal,
    handleStageModalOpenChange,
    handleOpenDeleteModal,
    handleCloseDeleteModal,
  };
}
