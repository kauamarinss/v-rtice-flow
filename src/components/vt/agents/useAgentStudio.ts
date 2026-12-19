import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId } from "@/components/vt/session";
import {
  addContextSource,
  agentToStudioDraft,
  buildAgentUpdatePayload,
  computeAgentDeleteBlockingDependencies,
  createInitialAgentDraft,
  getAvailableSubAgents,
  getSelectableAiProviders,
  hasAgentDraftChanges,
  removeContextSource,
  resolveAgentModelLabel,
  resolveEffectiveProviderModel,
  resolveOrgDefaultProvider,
  shouldArchiveAgentOnDelete,
  type AgentStudioDraft,
  type StudioTab,
} from "@/domain/agentStudio";
import { centsToBrlInput, parseBrlToCents } from "@/lib/ai";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import {
  VerticeApiError,
  type AgentEntity,
  type AgentMemoryConfig,
  type BlockingDependency,
} from "@/types/verticeApi";

interface DeleteDialogState {
  open: boolean;
  error: string | null;
  serverBlocking: BlockingDependency[];
}

const INITIAL_DELETE_STATE: DeleteDialogState = { open: false, error: null, serverBlocking: [] };

export function useAgentStudio(agentId: string) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const perms = usePermissions();
  const canManageAgents = perms.can("agents.manage");
  const activeOrgId = useActiveOrgId();
  const hasOrg = activeOrgId !== null;

  const agentQuery = useQuery({
    queryKey: queryKeys.agents.detail(activeOrgId, agentId),
    queryFn: () => getApiClient().getAgent(agentId),
    enabled: hasOrg,
  });
  const { data: allOrgAgentsPage } = useQuery({
    queryKey: queryKeys.agents.list(activeOrgId, { limit: 50 }),
    queryFn: () => getApiClient().listAgents({ limit: 50 }),
    enabled: hasOrg,
  });
  const allOrgAgents = useMemo(() => allOrgAgentsPage?.items ?? [], [allOrgAgentsPage?.items]);
  const { data: aiProviders = [] } = useQuery({
    queryKey: queryKeys.aiProviders.list(activeOrgId),
    queryFn: () => getApiClient().listAiProviders(),
    enabled: hasOrg,
  });
  const { data: fallbackPolicy } = useQuery({
    queryKey: queryKeys.aiProviders.fallbackPolicy(activeOrgId),
    queryFn: () => getApiClient().getAiFallbackPolicy(),
    enabled: hasOrg,
  });
  const { data: connections = [] } = useQuery({
    queryKey: queryKeys.integrations.connections(activeOrgId),
    queryFn: () => getApiClient().listConnections(),
    enabled: hasOrg,
  });
  const { data: connectors = [] } = useQuery({
    queryKey: queryKeys.integrations.catalog(),
    queryFn: () => getApiClient().listConnectors(),
    staleTime: STALE_TIMES.CATALOG,
  });

  const [savedSnapshot, setSavedSnapshot] = useState<AgentEntity | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>("identity");
  const [versionsPaginationState, setVersionsPaginationState] = useState<{
    agentId: string;
    history: Array<string | undefined>;
  }>({ agentId, history: [undefined] });
  const versionsCursorHistory =
    versionsPaginationState.agentId === agentId ? versionsPaginationState.history : [undefined];
  const currentVersionsCursor = versionsCursorHistory[versionsCursorHistory.length - 1];
  const versionsPageParams = useMemo(
    () => ({
      limit: 25,
      ...(currentVersionsCursor ? { cursor: currentVersionsCursor } : {}),
    }),
    [currentVersionsCursor],
  );
  const versionsQuery = useQuery({
    queryKey: queryKeys.agents.versions(activeOrgId, agentId, versionsPageParams),
    queryFn: () => getApiClient().listAgentVersions(agentId, versionsPageParams),
    enabled: hasOrg && activeTab === "versions",
    placeholderData: (prev) => prev,
  });
  const versions = useMemo(() => versionsQuery.data?.items ?? [], [versionsQuery.data?.items]);
  const versionsTotal = versionsQuery.data?.total ?? null;
  const nextVersionsCursor = versionsQuery.data?.next_cursor ?? null;
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [isReloadingLatest, setIsReloadingLatest] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState<DeleteDialogState>(INITIAL_DELETE_STATE);

  const [draft, setDraft] = useState<AgentStudioDraft>(() => createInitialAgentDraft());
  const [costCapInput, setCostCapInput] = useState("1,50");
  const [newContextSource, setNewContextSource] = useState("");
  const [versionSummary, setVersionSummary] = useState("");

  const hydratedIdRef = useRef<string | null>(null);
  const bypassBlockerRef = useRef(false);

  const hydrateFromAgent = useCallback((agt: AgentEntity) => {
    setSavedSnapshot(agt);
    setDraft(agentToStudioDraft(agt));
    setCostCapInput(centsToBrlInput(agt.memory_config.max_cost_per_run_cents));
    setVersionSummary("");
    setConflictMessage(null);
  }, []);

  useEffect(() => {
    if (!agentQuery.data) return;
    if (hydratedIdRef.current !== agentQuery.data.id) {
      hydratedIdRef.current = agentQuery.data.id;
      hydrateFromAgent(agentQuery.data);
    }
  }, [agentQuery.data, hydrateFromAgent]);

  const updateDraft = useCallback((patch: Partial<AgentStudioDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateMemory = useCallback((updater: (prev: AgentMemoryConfig) => AgentMemoryConfig) => {
    setDraft((prev) => ({ ...prev, memory_config: updater(prev.memory_config) }));
  }, []);

  const hasUnsavedChanges = useMemo(
    () => hasAgentDraftChanges(draft, savedSnapshot),
    [draft, savedSnapshot],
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

  const selectableProviders = useMemo(() => getSelectableAiProviders(aiProviders), [aiProviders]);
  const orgDefaultProvider = useMemo(() => resolveOrgDefaultProvider(aiProviders), [aiProviders]);
  const selectedProviderObj = useMemo(
    () =>
      draft.provider_id ? (aiProviders.find((p) => p.id === draft.provider_id) ?? null) : null,
    [aiProviders, draft.provider_id],
  );
  const effectiveProviderModel = useMemo(
    () => resolveEffectiveProviderModel(draft.provider_id, draft.model_id, aiProviders),
    [draft.provider_id, draft.model_id, aiProviders],
  );
  const resolvedModelLabel = useMemo(
    () => resolveAgentModelLabel(savedSnapshot, aiProviders),
    [savedSnapshot, aiProviders],
  );
  const availableSubAgents = useMemo(
    () => getAvailableSubAgents(allOrgAgents, agentId),
    [allOrgAgents, agentId],
  );
  const usedInWorkflows = useMemo(
    () => savedSnapshot?.linked_workflows ?? agentQuery.data?.linked_workflows ?? [],
    [savedSnapshot, agentQuery.data],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!savedSnapshot) throw new Error("Agente ainda não carregado.");
      const built = buildAgentUpdatePayload({
        snapshot: savedSnapshot,
        draft,
        costCapInput,
        versionSummary,
      });
      if (!built.ok) {
        throw new VerticeApiError("VALIDATION_ERROR", 422, built.errorMessage);
      }
      return getApiClient().updateAgent(savedSnapshot.id, built.payload);
    },
    onSuccess: (updated) => {
      hydrateFromAgent(updated);
      qc.setQueryData(queryKeys.agents.detail(activeOrgId, updated.id), updated);
      void qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      toast.success(
        `${updated.code} salvo na revisão r${updated.revision}${isMockMode ? " (simulação local)" : ""}`,
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError && err.code === "REVISION_CONFLICT") {
        setConflictMessage(err.message);
        toast.error("Conflito de revisão (409) detectado ao salvar o agente.");
      } else {
        toast.error(err.message || "Não foi possível salvar o agente.");
      }
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: () => getApiClient().duplicateAgent(agentId),
    onSuccess: (duplicated) => {
      void qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      toast.success(
        `${duplicated.code} · "${duplicated.name}" criado por duplicação${isMockMode ? " (simulação local)" : ""}`,
      );
      void navigate({ to: "/agents/$id", params: { id: duplicated.id } });
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível duplicar o agente.");
    },
  });

  const restoreVersionMutation = useMutation({
    mutationFn: (version: number) => getApiClient().restoreAgentVersion(agentId, version),
    onSuccess: (restored, version) => {
      hydrateFromAgent(restored);
      qc.setQueryData(queryKeys.agents.detail(activeOrgId, restored.id), restored);
      void qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      toast.success(`Versão v${version} restaurada — nova revisão ativa r${restored.revision}.`);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível restaurar a versão.");
    },
  });

  const deleteAgentMutation = useMutation({
    mutationFn: () => getApiClient().deleteAgent(agentId),
    onSuccess: async (result) => {
      bypassBlockerRef.current = true;
      setDeleteDialog(INITIAL_DELETE_STATE);
      await qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      const actionVerb = result.deletion_mode === "soft" ? "arquivado" : "excluído";
      toast.success(
        savedSnapshot
          ? `${savedSnapshot.code} · "${savedSnapshot.name}" ${actionVerb} com sucesso.`
          : `Agente ${actionVerb} com sucesso.`,
      );
      void navigate({ to: "/agents" });
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError) {
        setDeleteDialog((prev) => ({
          ...prev,
          serverBlocking: err.details?.blocking_dependencies ?? [],
          error: err.message || "Não foi possível excluir o agente.",
        }));
      } else {
        setDeleteDialog((prev) => ({
          ...prev,
          serverBlocking: [],
          error: err instanceof Error ? err.message : "Não foi possível excluir o agente.",
        }));
      }
    },
  });

  const deleteBlockingDependencies = useMemo<BlockingDependency[]>(
    () =>
      computeAgentDeleteBlockingDependencies({
        linkedWorkflows: usedInWorkflows,
        serverBlocking: deleteDialog.serverBlocking,
      }),
    [usedInWorkflows, deleteDialog.serverBlocking],
  );

  const deleteUsesArchive = useMemo(
    () => shouldArchiveAgentOnDelete(savedSnapshot),
    [savedSnapshot],
  );

  const handleReloadLatest = useCallback(async () => {
    setIsReloadingLatest(true);
    try {
      const latest = await getApiClient().getAgent(agentId);
      hydrateFromAgent(latest);
      qc.setQueryData(queryKeys.agents.detail(activeOrgId, latest.id), latest);
      toast.success(`Versão mais recente (r${latest.revision}) recarregada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao recarregar agente.");
    } finally {
      setIsReloadingLatest(false);
    }
  }, [agentId, activeOrgId, hydrateFromAgent, qc]);

  const handleSelectProvider = useCallback(
    (nextValue: string) => {
      if (nextValue === "org_default") {
        updateDraft({ provider_id: null, model_id: null });
        return;
      }
      const prov = selectableProviders.find((p) => p.id === nextValue);
      if (!prov) return;
      updateDraft({ provider_id: prov.id, model_id: prov.default_model_id });
    },
    [selectableProviders, updateDraft],
  );

  const handleCostCapChange = useCallback(
    (rawValue: string) => {
      setCostCapInput(rawValue);
      const parsed = parseBrlToCents(rawValue);
      if (parsed !== null) {
        updateMemory((prev) => ({ ...prev, max_cost_per_run_cents: parsed }));
      }
    },
    [updateMemory],
  );

  const handleAddContextSource = useCallback(() => {
    const trimmed = newContextSource.trim();
    if (!trimmed) return;
    updateMemory((prev) => ({
      ...prev,
      context_sources: addContextSource(prev.context_sources, trimmed),
    }));
    setNewContextSource("");
  }, [newContextSource, updateMemory]);

  const handleRemoveContextSource = useCallback(
    (source: string) => {
      updateMemory((prev) => ({
        ...prev,
        context_sources: removeContextSource(prev.context_sources, source),
      }));
    },
    [updateMemory],
  );

  const openDeleteModal = useCallback(() => {
    setMoreActionsOpen(false);
    setDeleteDialog({ open: true, error: null, serverBlocking: [] });
  }, []);

  const closeDeleteModal = useCallback(() => {
    setDeleteDialog(INITIAL_DELETE_STATE);
  }, []);

  return {
    canManageAgents,
    fetchedAgent: agentQuery.data,
    isLoading: agentQuery.isLoading,
    isError: agentQuery.isError,
    error: agentQuery.error,
    refetchAgent: agentQuery.refetch,
    isFetchingAgent: agentQuery.isFetching,
    aiProviders,
    fallbackPolicy,
    connections,
    connectors,
    savedSnapshot,
    activeTab,
    setActiveTab,
    conflictMessage,
    isReloadingLatest,
    moreActionsOpen,
    setMoreActionsOpen,
    deleteModalOpen: deleteDialog.open,
    deleteError: deleteDialog.error,
    draft,
    updateDraft,
    updateMemory,
    costCapInput,
    handleCostCapChange,
    newContextSource,
    setNewContextSource,
    versionSummary,
    setVersionSummary,
    hasUnsavedChanges,
    navigationBlocker,
    selectableProviders,
    orgDefaultProvider,
    selectedProviderObj,
    effectiveProviderModel,
    resolvedModelLabel,
    availableSubAgents,
    usedInWorkflows,
    versions,
    versionsTotal,
    isLoadingVersions: versionsQuery.isLoading,
    isErrorVersions: versionsQuery.isError,
    versionsHasPrev: versionsCursorHistory.length > 1,
    versionsHasNext: Boolean(nextVersionsCursor),
    onVersionsPrev: () =>
      setVersionsPaginationState({
        agentId,
        history: versionsCursorHistory.slice(0, -1),
      }),
    onVersionsNext: () => {
      if (!nextVersionsCursor) return;
      setVersionsPaginationState({
        agentId,
        history: [...versionsCursorHistory, nextVersionsCursor],
      });
    },
    saveMutation,
    duplicateMutation,
    restoreVersionMutation,
    deleteAgentMutation,
    deleteBlockingDependencies,
    deleteUsesArchive,
    handleReloadLatest,
    handleSelectProvider,
    handleAddContextSource,
    handleRemoveContextSource,
    openDeleteModal,
    closeDeleteModal,
  };
}
