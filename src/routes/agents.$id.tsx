import { createFileRoute, Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Bot,
  Copy,
  Cpu,
  FlaskConical,
  History,
  MoreHorizontal,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { AgentPlaygroundPanel } from "@/components/vt/agents/AgentPlaygroundPanel";
import { AgentToolsBinding } from "@/components/vt/agents/AgentToolsBinding";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { EmptyState } from "@/components/vt/EmptyState";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { usePermissions } from "@/components/vt/permissions";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId } from "@/components/vt/session";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { GlassPopover, OpaqueSurface, VtButton, VtSelect } from "@/components/vt/surfaces";
import { VtResponsiveSplit } from "@/components/vt/VtResizableSplit";
import { UnsavedChangesDialog } from "@/components/vt/UnsavedChangesDialog";
import { Switch } from "@/components/ui/switch";
import {
  AGENT_ROLE_KIND_DESCRIPTIONS,
  AGENT_ROLE_KIND_LABELS,
  AGENT_SHARE_SCOPE_LABELS,
  AGENT_SHARE_SCOPE_ORDER,
  AGENT_STATUS_LABELS,
  AGENT_TONE_DESCRIPTIONS,
  AGENT_TONE_LABELS,
  AGENT_TONE_ORDER,
  AI_FALLBACK_TRIGGER_LABELS,
  centsToBrlInput,
  formatTemperatureTenths,
  formatTokensCompact,
  parseBrlToCents,
} from "@/lib/ai";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { formatCentsBRL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import {
  VerticeApiError,
  type AgentEntity,
  type AgentMemoryConfig,
  type AgentRoleKind,
  type AgentShareScope,
  type AgentStatus,
  type AgentTone,
  type AgentToolBinding,
  type BlockingDependency,
} from "@/types/verticeApi";

export const Route = createFileRoute("/agents/$id")({
  head: () => ({
    meta: [
      { title: "Estúdio do Agente — Vértice" },
      {
        name: "description",
        content:
          "Configure instruções, modelo BYOK, ferramentas conectadas, orquestração multi-agente, memória e teste no Playground simulado.",
      },
      { property: "og:title", content: "Estúdio do Agente — Vértice" },
      {
        property: "og:description",
        content:
          "Configure instruções, modelo BYOK, ferramentas conectadas, orquestração multi-agente, memória e teste no Playground simulado.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgentStudioRoute,
});

function AgentStudioRoute() {
  const { id } = Route.useParams();
  return <AgentStudioPage agentId={id} />;
}

type StudioTab = "identity" | "model" | "tools" | "memory" | "versions";

const STUDIO_TABS: ReadonlyArray<{
  id: StudioTab;
  label: string;
  icon: typeof Bot;
}> = [
  { id: "identity", label: "Identidade & Instruções", icon: Sparkles },
  { id: "model", label: "Modelo & Provedor", icon: Cpu },
  { id: "tools", label: "Ferramentas & Integrações", icon: Wrench },
  { id: "memory", label: "Memória & Governança", icon: ShieldCheck },
  { id: "versions", label: "Histórico & Versões", icon: History },
];

export function AgentStudioPage({ agentId }: { agentId: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const perms = usePermissions();
  const canManageAgents = perms.can("agents.manage");
  const activeOrgId = useActiveOrgId();

  const {
    data: fetchedAgent,
    isLoading,
    isError,
    error,
    refetch: refetchAgent,
    isFetching: isFetchingAgent,
  } = useQuery({
    queryKey: queryKeys.agents.detail(activeOrgId, agentId),
    queryFn: () => getApiClient().getAgent(agentId),
    enabled: activeOrgId !== null,
  });

  const { data: allOrgAgents = [] } = useQuery({
    queryKey: queryKeys.agents.list(activeOrgId),
    queryFn: () => getApiClient().listAgents(),
    enabled: activeOrgId !== null,
  });

  const { data: aiProviders = [] } = useQuery({
    queryKey: queryKeys.aiProviders.list(activeOrgId),
    queryFn: () => getApiClient().listAiProviders(),
    enabled: activeOrgId !== null,
  });

  const { data: fallbackPolicy } = useQuery({
    queryKey: queryKeys.aiProviders.fallbackPolicy(activeOrgId),
    queryFn: () => getApiClient().getAiFallbackPolicy(),
    enabled: activeOrgId !== null,
  });

  const { data: connections = [] } = useQuery({
    queryKey: queryKeys.integrations.connections(activeOrgId),
    queryFn: () => getApiClient().listConnections(),
    enabled: activeOrgId !== null,
  });

  const { data: connectors = [] } = useQuery({
    queryKey: queryKeys.integrations.catalog(),
    queryFn: () => getApiClient().listConnectors(),
    staleTime: STALE_TIMES.CATALOG,
  });

  const [savedSnapshot, setSavedSnapshot] = useState<AgentEntity | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>("identity");
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [isReloadingLatest, setIsReloadingLatest] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteServerBlocking, setDeleteServerBlocking] = useState<BlockingDependency[]>([]);

  // Draft form state
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftRoleKind, setDraftRoleKind] = useState<AgentRoleKind>("specialist");
  const [draftStatus, setDraftStatus] = useState<AgentStatus>("draft");
  const [draftDepartment, setDraftDepartment] = useState("Operações");
  const [draftTone, setDraftTone] = useState<AgentTone>("analytical_direct");
  const [draftInstructions, setDraftInstructions] = useState("");
  const [draftStructuredRules, setDraftStructuredRules] = useState("");
  const [draftSharedWith, setDraftSharedWith] = useState<AgentShareScope>("organization");
  const [draftProviderId, setDraftProviderId] = useState<string | null>(null);
  const [draftModelId, setDraftModelId] = useState<string | null>(null);
  const [draftTemperatureTenths, setDraftTemperatureTenths] = useState<number>(2);
  const [draftToolBindings, setDraftToolBindings] = useState<AgentToolBinding[]>([]);
  const [draftDelegatedIds, setDraftDelegatedIds] = useState<string[]>([]);
  const [draftMemory, setDraftMemory] = useState<AgentMemoryConfig>({
    short_term_window_messages: 12,
    persist_entity_context: true,
    context_sources: [],
    max_tokens_per_run: 8_000,
    max_cost_per_run_cents: 150,
    require_human_approval_for_writes: true,
  });
  const [costCapInput, setCostCapInput] = useState("1,50");
  const [newContextSource, setNewContextSource] = useState("");
  const [versionSummary, setVersionSummary] = useState("");

  const hydratedIdRef = useRef<string | null>(null);
  const bypassBlockerRef = useRef(false);

  const hydrateFromAgent = useCallback((agt: AgentEntity) => {
    setSavedSnapshot(agt);
    setDraftName(agt.name);
    setDraftDescription(agt.description);
    setDraftRoleKind(agt.role_kind);
    setDraftStatus(agt.status);
    setDraftDepartment(agt.department_label);
    setDraftTone(agt.tone);
    setDraftInstructions(agt.instructions);
    setDraftStructuredRules(agt.structured_output_rules ?? "");
    setDraftSharedWith(agt.shared_with);
    setDraftProviderId(agt.provider_id);
    setDraftModelId(agt.model_id);
    setDraftTemperatureTenths(agt.temperature_tenths);
    setDraftToolBindings(agt.tool_bindings.map((b) => ({ ...b })));
    setDraftDelegatedIds([...agt.delegated_agent_ids]);
    setDraftMemory({
      ...agt.memory_config,
      context_sources: [...agt.memory_config.context_sources],
    });
    setCostCapInput(centsToBrlInput(agt.memory_config.max_cost_per_run_cents));
    setVersionSummary("");
    setConflictMessage(null);
  }, []);

  useEffect(() => {
    if (!fetchedAgent) return;
    if (hydratedIdRef.current !== fetchedAgent.id) {
      hydratedIdRef.current = fetchedAgent.id;
      hydrateFromAgent(fetchedAgent);
    }
  }, [fetchedAgent, hydrateFromAgent]);

  const hasUnsavedChanges = useMemo(() => {
    if (!savedSnapshot) return false;
    return (
      draftName !== savedSnapshot.name ||
      draftDescription !== savedSnapshot.description ||
      draftRoleKind !== savedSnapshot.role_kind ||
      draftStatus !== savedSnapshot.status ||
      draftDepartment !== savedSnapshot.department_label ||
      draftTone !== savedSnapshot.tone ||
      draftInstructions !== savedSnapshot.instructions ||
      draftStructuredRules !== (savedSnapshot.structured_output_rules ?? "") ||
      draftSharedWith !== savedSnapshot.shared_with ||
      draftProviderId !== savedSnapshot.provider_id ||
      draftModelId !== savedSnapshot.model_id ||
      draftTemperatureTenths !== savedSnapshot.temperature_tenths ||
      JSON.stringify(draftToolBindings) !== JSON.stringify(savedSnapshot.tool_bindings) ||
      JSON.stringify(draftDelegatedIds) !== JSON.stringify(savedSnapshot.delegated_agent_ids) ||
      JSON.stringify(draftMemory) !== JSON.stringify(savedSnapshot.memory_config)
    );
  }, [
    savedSnapshot,
    draftName,
    draftDescription,
    draftRoleKind,
    draftStatus,
    draftDepartment,
    draftTone,
    draftInstructions,
    draftStructuredRules,
    draftSharedWith,
    draftProviderId,
    draftModelId,
    draftTemperatureTenths,
    draftToolBindings,
    draftDelegatedIds,
    draftMemory,
  ]);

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

  const selectableProviders = useMemo(
    () => aiProviders.filter((p) => p.status !== "planned_local" && p.status !== "disabled"),
    [aiProviders],
  );

  const orgDefaultProvider = useMemo(
    () => aiProviders.find((p) => p.is_default_provider) ?? selectableProviders[0] ?? null,
    [aiProviders, selectableProviders],
  );

  const selectedProviderObj = useMemo(
    () => (draftProviderId ? (aiProviders.find((p) => p.id === draftProviderId) ?? null) : null),
    [aiProviders, draftProviderId],
  );

  const resolvedModelLabel = useMemo(() => {
    if (!savedSnapshot) return "Padrão da organização";
    if (!savedSnapshot.provider_id && !savedSnapshot.model_id) {
      return orgDefaultProvider
        ? `Padrão da org (${orgDefaultProvider.display_name} · ${orgDefaultProvider.default_model_id})`
        : "Padrão da organização";
    }
    const prov = aiProviders.find((p) => p.id === savedSnapshot.provider_id);
    if (prov) {
      return `${prov.display_name} · ${savedSnapshot.model_id ?? prov.default_model_id}`;
    }
    return savedSnapshot.model_id ?? "Padrão da organização";
  }, [savedSnapshot, aiProviders, orgDefaultProvider]);

  const availableSubAgents = useMemo(
    () =>
      allOrgAgents.filter(
        (a) => a.id !== agentId && a.role_kind === "specialist" && a.status !== "archived",
      ),
    [allOrgAgents, agentId],
  );

  const usedInWorkflows = useMemo(
    () => savedSnapshot?.linked_workflows ?? fetchedAgent?.linked_workflows ?? [],
    [savedSnapshot, fetchedAgent],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!savedSnapshot) throw new Error("Agente ainda não carregado.");
      const parsedCostCents = parseBrlToCents(costCapInput);
      if (parsedCostCents === null) {
        throw new VerticeApiError(
          "VALIDATION_FAILED",
          422,
          "Informe um valor válido em reais para o teto de custo por execução (ex.: 1,50).",
        );
      }
      return getApiClient().updateAgent(savedSnapshot.id, {
        expected_revision: savedSnapshot.revision,
        ...(versionSummary.trim() ? { version_summary: versionSummary.trim() } : {}),
        name: draftName,
        description: draftDescription,
        role_kind: draftRoleKind,
        status: draftStatus,
        department_label: draftDepartment,
        tone: draftTone,
        instructions: draftInstructions,
        structured_output_rules: draftStructuredRules,
        provider_id: draftProviderId,
        model_id: draftModelId,
        temperature_tenths: draftTemperatureTenths,
        tool_bindings: draftToolBindings,
        delegated_agent_ids: draftRoleKind === "coordinator" ? draftDelegatedIds : [],
        memory_config: {
          ...draftMemory,
          max_cost_per_run_cents: parsedCostCents,
        },
        shared_with: draftSharedWith,
      });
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
      setDeleteModalOpen(false);
      setDeleteError(null);
      setDeleteServerBlocking([]);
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
        setDeleteServerBlocking(err.details?.blocking_dependencies ?? []);
        setDeleteError(err.message || "Não foi possível excluir o agente.");
      } else {
        setDeleteServerBlocking([]);
        setDeleteError(err instanceof Error ? err.message : "Não foi possível excluir o agente.");
      }
    },
  });

  const deleteBlockingDependencies = useMemo<BlockingDependency[]>(() => {
    const map = new Map<string, BlockingDependency>();
    for (const wf of usedInWorkflows) {
      const dep: BlockingDependency = {
        id: wf.id,
        label: `${wf.code} · ${wf.name}`,
        type: "workflow",
      };
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    if (
      usedInWorkflows.length === 0 &&
      savedSnapshot &&
      savedSnapshot.used_in_workflow_ids.length > 0
    ) {
      for (const wfId of savedSnapshot.used_in_workflow_ids) {
        const dep: BlockingDependency = {
          id: wfId,
          label: wfId,
          type: "workflow",
        };
        map.set(`${dep.type}:${dep.id}`, dep);
      }
    }
    for (const dep of deleteServerBlocking) {
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    return [...map.values()];
  }, [usedInWorkflows, savedSnapshot, deleteServerBlocking]);

  const deleteUsesArchive = Boolean(
    savedSnapshot && (savedSnapshot.versions.length > 1 || savedSnapshot.status !== "draft"),
  );

  const handleReloadLatest = async () => {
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
  };

  const handleSelectProvider = (nextValue: string) => {
    if (nextValue === "org_default") {
      setDraftProviderId(null);
      setDraftModelId(null);
      return;
    }
    const prov = selectableProviders.find((p) => p.id === nextValue);
    if (!prov) return;
    setDraftProviderId(prov.id);
    setDraftModelId(prov.default_model_id);
  };

  const handleAddContextSource = () => {
    const trimmed = newContextSource.trim();
    if (!trimmed) return;
    if (!draftMemory.context_sources.includes(trimmed)) {
      setDraftMemory((prev) => ({
        ...prev,
        context_sources: [...prev.context_sources, trimmed],
      }));
    }
    setNewContextSource("");
  };

  if (!canManageAgents) {
    return (
      <AccessDeniedView areaLabel="Estúdio do Agente" requiredPermissions={["agents.manage"]} />
    );
  }

  if ((isLoading && !savedSnapshot) || (!savedSnapshot && fetchedAgent && !isError)) {
    return <VtCardsSkeleton count={2} columnsClassName="grid-cols-1" />;
  }

  if (isError && !savedSnapshot) {
    const isNotFound = error instanceof VerticeApiError && error.code === "NOT_FOUND";
    if (!isNotFound) {
      return (
        <div className="py-6">
          <ApiErrorState
            error={error}
            title="Não foi possível carregar o estúdio do agente"
            onRetry={() => {
              void refetchAgent();
            }}
            isRetrying={isFetchingAgent}
            testId="agent-detail-error-state"
            secondaryAction={
              <VtButton asChild variant="secondary">
                <Link to="/agents">
                  <ArrowLeft aria-hidden className="size-4" />
                  Voltar para Agentes de IA
                </Link>
              </VtButton>
            }
          />
        </div>
      );
    }

    return (
      <OpaqueSurface data-testid="agent-not-found-state">
        <EmptyState
          icon={Bot}
          title="Agente não encontrado nesta organização"
          description={
            error.message || "Este agente pode pertencer a outra organização ou não existir mais."
          }
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/agents">
                <ArrowLeft aria-hidden className="size-3.5" />
                Voltar para Agentes de IA
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  if (!savedSnapshot) {
    return (
      <OpaqueSurface data-testid="agent-not-found-state">
        <EmptyState
          icon={Bot}
          title="Agente não encontrado nesta organização"
          description="Este agente pode pertencer a outra organização ou não existir mais."
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/agents">
                <ArrowLeft aria-hidden className="size-3.5" />
                Voltar para Agentes de IA
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  return (
    <div className="space-y-5">
      <MobileDesktopHintBanner message="O Estúdio do Agente e o Playground lado a lado são otimizados para tela ≥ 1024 px." />
      {/* Barra superior 100% opaca */}
      <OpaqueSurface variant="card" className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            <Link
              to="/agents"
              aria-label="Voltar para biblioteca de Agentes de IA"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-vt-border bg-vt-surface px-3 text-xs font-semibold text-vt-graphite transition-colors hover:bg-vt-surface-hover"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              Agentes
            </Link>

            <span className="inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-xs font-semibold text-vt-ai">
              {draftRoleKind === "coordinator" ? (
                <Network aria-hidden className="size-3.5" />
              ) : (
                <Bot aria-hidden className="size-3.5" />
              )}
              {AGENT_ROLE_KIND_LABELS[draftRoleKind]}
            </span>

            <span className="font-mono text-xs font-semibold text-vt-muted-text">
              {savedSnapshot.code}
            </span>

            <div className="min-w-[200px] flex-1 max-w-md">
              <label htmlFor="agent-studio-name" className="sr-only">
                Nome do agente
              </label>
              <input
                id="agent-studio-name"
                data-testid="agent-studio-name-input"
                type="text"
                value={draftName}
                onChange={(ev) => setDraftName(ev.target.value)}
                className="h-9 w-full rounded-[10px] border border-transparent bg-transparent px-2 font-brand text-lg font-bold tracking-h3 text-vt-graphite transition-colors hover:border-vt-border focus:border-vt-border-control focus:bg-vt-surface"
              />
            </div>

            <StatusBadge kind="agent_status" value={draftStatus} />

            <span
              data-testid="agent-studio-revision"
              className="vt-num rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-0.5 font-mono text-xs font-semibold text-vt-graphite"
            >
              r{savedSnapshot.revision}
            </span>

            {hasUnsavedChanges && (
              <span
                data-testid="agent-unsaved-badge"
                className="rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning"
              >
                Alterações não salvas
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Controle de estágio */}
            <label htmlFor="agent-stage-select" className="sr-only">
              Estágio do agente
            </label>
            <VtSelect
              id="agent-stage-select"
              data-testid="agent-stage-select"
              value={draftStatus}
              onChange={(ev) => setDraftStatus(ev.target.value as AgentStatus)}
              containerClassName="w-auto min-w-[144px]"
              className="text-xs font-semibold"
            >
              {(["draft", "shadow", "active", "archived"] as const).map((st) => (
                <option key={st} value={st}>
                  {AGENT_STATUS_LABELS[st]}
                </option>
              ))}
            </VtSelect>

            <VtButton
              variant="secondary"
              size="md"
              data-testid="studio-duplicate-agent-btn"
              disabled={duplicateMutation.isPending}
              onClick={() => duplicateMutation.mutate()}
            >
              <Copy aria-hidden className="size-4" />
              Duplicar
            </VtButton>

            <VtButton
              variant="primary"
              size="md"
              data-testid="studio-save-agent-btn"
              disabled={saveMutation.isPending || !hasUnsavedChanges}
              onClick={() => saveMutation.mutate()}
            >
              <Save aria-hidden className="size-4" />
              {saveMutation.isPending ? "Salvando…" : "Salvar versão"}
            </VtButton>

            <GlassPopover
              open={moreActionsOpen}
              onOpenChange={setMoreActionsOpen}
              align="end"
              ariaLabel="Mais ações do agente"
              className="min-w-[188px]"
              trigger={
                <VtButton
                  size="icon"
                  variant="ghost"
                  data-testid="studio-agent-more-actions-btn"
                  aria-label="Mais ações do agente"
                  className="text-vt-muted-text hover:text-vt-graphite"
                >
                  <MoreHorizontal aria-hidden className="size-4" />
                </VtButton>
              }
            >
              <div role="menu" aria-label="Ações do agente" className="flex flex-col gap-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="studio-delete-agent-action"
                  onClick={() => {
                    setMoreActionsOpen(false);
                    setDeleteError(null);
                    setDeleteServerBlocking([]);
                    setDeleteModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg"
                >
                  <Trash2 aria-hidden className="size-3.5 shrink-0" />
                  <span>Excluir agente</span>
                </button>
              </div>
            </GlassPopover>
          </div>
        </div>
      </OpaqueSurface>

      {/* Banner de conflito 409 REVISION_CONFLICT */}
      {conflictMessage && (
        <div
          role="alert"
          data-testid="agent-revision-conflict-banner"
          className="vt-surface-opaque flex flex-wrap items-center justify-between gap-3 rounded-card border border-vt-danger/40 bg-vt-danger-bg/80 px-5 py-4 text-sm text-vt-graphite shadow-vt-xs"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-vt-danger" />
            <div>
              <p className="font-brand font-bold text-vt-danger">
                Conflito de revisão (409 REVISION_CONFLICT)
              </p>
              <p className="mt-0.5 text-xs text-vt-graphite">{conflictMessage}</p>
            </div>
          </div>
          <VtButton
            size="sm"
            variant="secondary"
            disabled={isReloadingLatest}
            onClick={() => void handleReloadLatest()}
          >
            <RefreshCw aria-hidden className="size-3.5" />
            Recarregar versão atual
          </VtButton>
        </div>
      )}

      {/* Layout em 2 colunas redimensionáveis (>= 1280px) ou empilhado (< 1280px) */}
      <VtResponsiveSplit
        storageId="vertice_layout_agent_studio_v1"
        leftId="agent-config"
        rightId="agent-playground"
        defaultLeftSize="64%"
        defaultRightSize="36%"
        minLeftSize="46%"
        minRightSize="26%"
        maxRightSize="48%"
        left={
          /* Coluna esquerda: Configuração em abas 100% opacas */
          <OpaqueSurface variant="card" className="space-y-5">
            {/* Abas internas */}
            <div
              role="tablist"
              aria-label="Seções de configuração do agente"
              className="flex flex-wrap gap-1.5 border-b border-vt-border-subtle pb-4"
            >
              {STUDIO_TABS.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`studio-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold transition-colors",
                      selected
                        ? "bg-vt-orange-mist text-vt-orange-deep shadow-vt-xs"
                        : "text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite",
                    )}
                  >
                    <Icon aria-hidden className="size-3.5" />
                    {tab.label}
                    {tab.id === "tools" && (
                      <span className="vt-num rounded-pill bg-vt-surface px-1.5 py-0.5 text-[10px] text-vt-graphite">
                        {draftToolBindings.length}
                      </span>
                    )}
                    {tab.id === "versions" && (
                      <span className="vt-num rounded-pill bg-vt-surface px-1.5 py-0.5 text-[10px] text-vt-graphite">
                        {savedSnapshot.versions.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Aba 1: Identidade & Instruções */}
            {activeTab === "identity" && (
              <div data-testid="studio-panel-identity" className="space-y-5">
                <div>
                  <p className="mb-2 text-xs font-semibold text-vt-graphite">Tipo do agente</p>
                  <div
                    role="radiogroup"
                    aria-label="Tipo do agente"
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                  >
                    {(["specialist", "coordinator"] as const).map((kind) => {
                      const selected = draftRoleKind === kind;
                      const Icon = kind === "coordinator" ? Network : Bot;
                      return (
                        <button
                          key={kind}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          data-testid={`identity-role-${kind}`}
                          onClick={() => setDraftRoleKind(kind)}
                          className={cn(
                            "flex items-start gap-3 rounded-inner-card border p-3.5 text-left transition-colors",
                            selected
                              ? "border-vt-ai bg-vt-ai-bg/55 shadow-vt-xs"
                              : "border-vt-border-subtle bg-vt-surface hover:border-vt-border",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px]",
                              selected ? "bg-vt-ai text-vt-on-accent" : "bg-vt-ai-bg text-vt-ai",
                            )}
                          >
                            <Icon aria-hidden className="size-4" />
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-vt-graphite">
                              {AGENT_ROLE_KIND_LABELS[kind]}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                              {AGENT_ROLE_KIND_DESCRIPTIONS[kind]}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="agent-department-input"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Departamento / área responsável
                    </label>
                    <input
                      id="agent-department-input"
                      type="text"
                      value={draftDepartment}
                      onChange={(ev) => setDraftDepartment(ev.target.value)}
                      className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="agent-share-scope"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Escopo de compartilhamento interno
                    </label>
                    <VtSelect
                      id="agent-share-scope"
                      value={draftSharedWith}
                      onChange={(ev) => setDraftSharedWith(ev.target.value as AgentShareScope)}
                      containerClassName="mt-1.5"
                    >
                      {AGENT_SHARE_SCOPE_ORDER.map((scope) => (
                        <option key={scope} value={scope}>
                          {AGENT_SHARE_SCOPE_LABELS[scope]}
                        </option>
                      ))}
                    </VtSelect>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="agent-description-input"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Descrição executiva
                  </label>
                  <input
                    id="agent-description-input"
                    type="text"
                    value={draftDescription}
                    onChange={(ev) => setDraftDescription(ev.target.value)}
                    className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-vt-graphite">Tom e personalidade</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {AGENT_TONE_ORDER.map((tone) => {
                      const selected = draftTone === tone;
                      return (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setDraftTone(tone)}
                          className={cn(
                            "rounded-inner-card border p-3 text-left transition-colors",
                            selected
                              ? "border-vt-orange-deep bg-vt-orange-mist/45"
                              : "border-vt-border-subtle bg-vt-surface hover:border-vt-border",
                          )}
                        >
                          <p className="text-xs font-semibold text-vt-graphite">
                            {AGENT_TONE_LABELS[tone]}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-vt-muted-text">
                            {AGENT_TONE_DESCRIPTIONS[tone]}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="agent-instructions-input"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Prompt de instruções do agente
                  </label>
                  <textarea
                    id="agent-instructions-input"
                    data-testid="agent-instructions-textarea"
                    rows={6}
                    value={draftInstructions}
                    onChange={(ev) => setDraftInstructions(ev.target.value)}
                    className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3.5 py-2.5 text-sm leading-relaxed text-vt-graphite"
                  />
                </div>

                <div>
                  <label
                    htmlFor="agent-structured-rules-input"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Regras de saída estruturada (JSON / contrato de resposta)
                  </label>
                  <textarea
                    id="agent-structured-rules-input"
                    rows={3}
                    value={draftStructuredRules}
                    onChange={(ev) => setDraftStructuredRules(ev.target.value)}
                    placeholder='Ex.: Retornar JSON com campos obrigatórios { "classification": string, "divergence_cents": integer }.'
                    className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3.5 py-2 font-mono text-xs text-vt-graphite placeholder:font-sans placeholder:text-vt-muted-text"
                  />
                </div>

                <div>
                  <label
                    htmlFor="agent-version-summary"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Nota desta versão (opcional — registrada no histórico ao salvar)
                  </label>
                  <input
                    id="agent-version-summary"
                    type="text"
                    value={versionSummary}
                    onChange={(ev) => setVersionSummary(ev.target.value)}
                    placeholder="Ex.: Refinada regra de tolerância e adicionada conferência no WMS"
                    className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                  />
                </div>
              </div>
            )}

            {/* Aba 2: Modelo & Provedor */}
            {activeTab === "model" && (
              <div data-testid="studio-panel-model" className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
                      Provedor BYOK &amp; Modelo de IA
                    </h2>
                    <p className="mt-0.5 text-xs text-vt-muted-text">
                      Alimentado diretamente pelos provedores ativos configurados em Provedores de
                      IA para esta organização.
                    </p>
                  </div>
                  <Link
                    to="/ai-providers"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-vt-orange-deep hover:underline"
                  >
                    Configurar em Provedores de IA
                    <ArrowUpRight aria-hidden className="size-3.5" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="agent-provider-select"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Provedor de IA
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      {(selectedProviderObj ?? orgDefaultProvider) && (
                        <ProviderLogo
                          brandKey={(selectedProviderObj ?? orgDefaultProvider)!.kind}
                          name={(selectedProviderObj ?? orgDefaultProvider)!.display_name}
                          size="md"
                        />
                      )}
                      <VtSelect
                        id="agent-provider-select"
                        data-testid="agent-provider-select"
                        value={draftProviderId ?? "org_default"}
                        onChange={(ev) => handleSelectProvider(ev.target.value)}
                        containerClassName="min-w-0 flex-1"
                      >
                        <option value="org_default">
                          Herdar padrão da organização
                          {orgDefaultProvider ? ` (${orgDefaultProvider.display_name})` : ""}
                        </option>
                        {selectableProviders.map((prov) => (
                          <option key={prov.id} value={prov.id}>
                            {prov.display_name} ({prov.default_model_id})
                          </option>
                        ))}
                      </VtSelect>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="agent-model-select"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Modelo específico
                    </label>
                    {selectedProviderObj ? (
                      <VtSelect
                        id="agent-model-select"
                        data-testid="agent-model-select"
                        value={draftModelId ?? selectedProviderObj.default_model_id}
                        onChange={(ev) => setDraftModelId(ev.target.value)}
                        containerClassName="mt-1.5"
                      >
                        {selectedProviderObj.available_models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} · {formatTokensCompact(m.context_window_tokens)} ctx
                          </option>
                        ))}
                      </VtSelect>
                    ) : (
                      <div className="mt-1.5 flex h-10 items-center rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 text-xs text-vt-muted-text">
                        Herdado:{" "}
                        <strong className="ml-1 font-mono text-vt-graphite">
                          {orgDefaultProvider?.default_model_id ?? "padrão"}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Detalhes de custo por 1M tokens do modelo efetivo (centavos inteiros) */}
                {(() => {
                  const effProv = selectedProviderObj ?? orgDefaultProvider;
                  const effModelId = draftModelId ?? effProv?.default_model_id;
                  const effModel = effProv?.available_models.find((m) => m.id === effModelId);
                  if (!effProv || !effModel) return null;
                  return (
                    <div className="grid grid-cols-1 gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 sm:grid-cols-3">
                      <div>
                        <p className="text-[11px] text-vt-muted-text">Janela de contexto</p>
                        <p className="vt-num mt-0.5 text-sm font-semibold text-vt-graphite">
                          {formatTokensCompact(effModel.context_window_tokens)} tokens
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-vt-muted-text">Entrada / 1M tokens (demo)</p>
                        <p className="vt-num mt-0.5 text-sm font-semibold text-vt-graphite">
                          {formatCentsBRL(effModel.input_cost_per_1m_cents)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-vt-muted-text">Saída / 1M tokens (demo)</p>
                        <p className="vt-num mt-0.5 text-sm font-semibold text-vt-graphite">
                          {formatCentsBRL(effModel.output_cost_per_1m_cents)}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* Temperatura em décimos inteiros (0..10 -> 0,0 a 1,0, zero float) */}
                <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label
                        htmlFor="agent-temperature-range"
                        className="text-xs font-semibold text-vt-graphite"
                      >
                        Temperatura (precisão vs. criatividade)
                      </label>
                      <p className="text-[11px] text-vt-muted-text">
                        Escala inteira em décimos (0,0 = determinístico para auditoria; 1,0 =
                        exploratório).
                      </p>
                    </div>
                    <span
                      data-testid="agent-temperature-display"
                      className="vt-num rounded-pill border border-vt-border-subtle bg-vt-surface px-3 py-1 font-mono text-sm font-bold text-vt-graphite"
                    >
                      {formatTemperatureTenths(draftTemperatureTenths)}
                    </span>
                  </div>
                  <input
                    id="agent-temperature-range"
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={draftTemperatureTenths}
                    onChange={(ev) =>
                      setDraftTemperatureTenths(Number.parseInt(ev.target.value, 10))
                    }
                    className="mt-3 w-full accent-vt-orange-deep"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-vt-muted-text">
                    <span>0,0 · Auditoria estrita</span>
                    <span>0,5 · Equilibrado</span>
                    <span>1,0 · Criativo</span>
                  </div>
                </div>

                {/* Visualização do fallback ativo da organização */}
                <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-vt-graphite">
                        Política de Fallback da organização
                      </p>
                      <p className="mt-0.5 text-[11px] text-vt-muted-text">
                        {fallbackPolicy?.enabled
                          ? `Ativa nos gatilhos: ${fallbackPolicy.trigger_on.map((t) => AI_FALLBACK_TRIGGER_LABELS[t]).join(", ")}.`
                          : "Desativada para esta organização — configure em Provedores de IA."}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "rounded-pill px-2.5 py-0.5 text-[11px] font-semibold",
                        fallbackPolicy?.enabled
                          ? "bg-vt-success-bg text-vt-success"
                          : "bg-vt-disabled-bg text-vt-muted-text",
                      )}
                    >
                      {fallbackPolicy?.enabled ? "Fallback ativo" : "Fallback inativo"}
                    </span>
                  </div>

                  {fallbackPolicy && fallbackPolicy.ordered_chain.length > 0 && (
                    <ol className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      {fallbackPolicy.ordered_chain.map((step, idx) => {
                        const prov = aiProviders.find((p) => p.id === step.provider_id);
                        return (
                          <li
                            key={`${step.provider_id}-${step.model_id}-${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-[10px] border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 text-[11px]"
                          >
                            <span className="vt-num font-mono font-semibold text-vt-orange-deep">
                              #{idx + 1}
                            </span>
                            {prov && (
                              <ProviderLogo
                                brandKey={prov.kind}
                                name={prov.display_name}
                                size="xs"
                              />
                            )}
                            <span className="font-medium text-vt-graphite">
                              {prov?.display_name ?? step.provider_id}
                            </span>
                            <span className="font-mono text-vt-muted-text">{step.model_id}</span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              </div>
            )}

            {/* Aba 3: Ferramentas & Integrações (+ Orquestração de Sub-Agentes se Coordenador) */}
            {activeTab === "tools" && (
              <div data-testid="studio-panel-tools">
                <AgentToolsBinding
                  connections={connections}
                  connectors={connectors}
                  toolBindings={draftToolBindings}
                  onChangeToolBindings={setDraftToolBindings}
                  roleKind={draftRoleKind}
                  availableSubAgents={availableSubAgents}
                  delegatedAgentIds={draftDelegatedIds}
                  onChangeDelegatedAgentIds={setDraftDelegatedIds}
                />
              </div>
            )}

            {/* Aba 4: Memória, Limites & Governança */}
            {activeTab === "memory" && (
              <div data-testid="studio-panel-memory" className="space-y-5">
                <div>
                  <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
                    Memória, Limites de Execução &amp; Governança
                  </h2>
                  <p className="mt-0.5 text-xs text-vt-muted-text">
                    Defina retenção de contexto, tetos exatos de tokens/custo em centavos inteiros e
                    travas humanas obrigatórias.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="memory-window-input"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Janela de memória (mensagens)
                    </label>
                    <input
                      id="memory-window-input"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={draftMemory.short_term_window_messages}
                      onChange={(ev) =>
                        setDraftMemory((prev) => ({
                          ...prev,
                          short_term_window_messages: Math.max(
                            0,
                            Number.parseInt(ev.target.value || "0", 10),
                          ),
                        }))
                      }
                      className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="memory-max-tokens-input"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Teto de tokens por execução
                    </label>
                    <input
                      id="memory-max-tokens-input"
                      type="number"
                      min={256}
                      step={500}
                      value={draftMemory.max_tokens_per_run}
                      onChange={(ev) =>
                        setDraftMemory((prev) => ({
                          ...prev,
                          max_tokens_per_run: Math.max(
                            256,
                            Number.parseInt(ev.target.value || "256", 10),
                          ),
                        }))
                      }
                      className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="memory-max-cost-input"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Teto de custo por execução (R$)
                    </label>
                    <input
                      id="memory-max-cost-input"
                      type="text"
                      value={costCapInput}
                      onChange={(ev) => {
                        const val = ev.target.value;
                        setCostCapInput(val);
                        const parsed = parseBrlToCents(val);
                        if (parsed !== null) {
                          setDraftMemory((prev) => ({
                            ...prev,
                            max_cost_per_run_cents: parsed,
                          }));
                        }
                      }}
                      placeholder="1,50"
                      className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                    <p className="vt-num mt-1 text-[11px] text-vt-muted-text">
                      Armazenado como {draftMemory.max_cost_per_run_cents} centavos inteiros.
                    </p>
                  </div>
                </div>

                {/* Travas booleanas */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                    <div>
                      <p className="text-xs font-semibold text-vt-graphite">
                        Persistir contexto por entidade
                      </p>
                      <p className="mt-0.5 text-[11px] text-vt-muted-text">
                        Mantém histórico resumido por CNPJ, SKU ou conta comercial entre execuções
                        da mesma organização.
                      </p>
                    </div>
                    <Switch
                      checked={draftMemory.persist_entity_context}
                      onCheckedChange={(checked) =>
                        setDraftMemory((prev) => ({ ...prev, persist_entity_context: checked }))
                      }
                      aria-label="Persistir contexto por entidade"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 rounded-inner-card border border-vt-warning/35 bg-vt-warning-bg/55 p-4">
                    <div>
                      <p className="text-xs font-semibold text-vt-graphite">
                        Exigir aprovação humana em escritas externas
                      </p>
                      <p className="mt-0.5 text-[11px] text-vt-muted-text">
                        Bloqueia qualquer escrita em ERP, CRM ou mensageria até que um aprovador
                        autorize na Central de operações.
                      </p>
                    </div>
                    <Switch
                      data-testid="require-approval-writes-switch"
                      checked={draftMemory.require_human_approval_for_writes}
                      onCheckedChange={(checked) =>
                        setDraftMemory((prev) => ({
                          ...prev,
                          require_human_approval_for_writes: checked,
                        }))
                      }
                      aria-label="Exigir aprovação humana em escritas externas"
                    />
                  </div>
                </div>

                {/* Fontes de contexto */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-vt-graphite">
                    Fontes de contexto autorizadas
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newContextSource}
                      onChange={(ev) => setNewContextSource(ev.target.value)}
                      placeholder="Ex.: Política de descontos Q4 ou tabela NCM homologada…"
                      className="h-10 flex-1 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite placeholder:text-vt-muted-text"
                    />
                    <VtButton
                      size="md"
                      variant="secondary"
                      disabled={!newContextSource.trim()}
                      onClick={handleAddContextSource}
                    >
                      <Plus aria-hidden className="size-3.5" />
                      Adicionar
                    </VtButton>
                  </div>

                  {draftMemory.context_sources.length === 0 ? (
                    <p className="text-xs text-vt-muted-text">
                      Nenhuma fonte adicional cadastrada — o agente usará apenas o payload da
                      execução.
                    </p>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {draftMemory.context_sources.map((src) => (
                        <li
                          key={src}
                          className="inline-flex items-center gap-1.5 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-3 py-1 text-xs font-medium text-vt-graphite"
                        >
                          <span>{src}</span>
                          <button
                            type="button"
                            aria-label={`Remover fonte ${src}`}
                            onClick={() =>
                              setDraftMemory((prev) => ({
                                ...prev,
                                context_sources: prev.context_sources.filter((x) => x !== src),
                              }))
                            }
                            className="rounded-full p-0.5 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
                          >
                            <X aria-hidden className="size-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {isMockMode && (
                  <div className="flex items-center gap-2 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3.5 py-2 text-[11px] font-medium text-vt-warning">
                    <FlaskConical aria-hidden className="size-3.5 shrink-0" />
                    Modo Protótipo (Mocks Locais): limites e travas são aplicados localmente na
                    simulação; a aplicação em produção ocorrerá no motor FastAPI.
                  </div>
                )}
              </div>
            )}

            {/* Aba 5: Histórico & Versões + Automações em uso */}
            {activeTab === "versions" && (
              <div data-testid="studio-panel-versions" className="space-y-6">
                <section className="space-y-3">
                  <div>
                    <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
                      Histórico de versões ({savedSnapshot.versions.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-vt-muted-text">
                      Cada salvamento registra instruções e modelo em um snapshot auditável.
                      Restaurar uma versão cria uma nova revisão (rN+1).
                    </p>
                  </div>

                  <ol className="space-y-2.5">
                    {[...savedSnapshot.versions].reverse().map((snap) => {
                      const isCurrent = snap.version === savedSnapshot.revision;
                      return (
                        <li
                          key={snap.version}
                          data-testid={`agent-version-v${snap.version}`}
                          className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="vt-num rounded-pill bg-vt-surface px-2.5 py-0.5 font-mono text-xs font-bold text-vt-graphite border border-vt-border-subtle">
                                  v{snap.version}
                                </span>
                                {isCurrent && (
                                  <span className="rounded-pill bg-vt-success-bg px-2 py-0.5 text-[11px] font-semibold text-vt-success">
                                    Atual
                                  </span>
                                )}
                                <span className="font-mono text-[11px] text-vt-muted-text">
                                  {snap.model_id === "org_default"
                                    ? "Padrão da organização"
                                    : snap.model_id}
                                </span>
                                <span className="vt-num text-[11px] text-vt-muted-text">
                                  · {formatDateTime(snap.created_at)}
                                </span>
                              </div>
                              <p className="mt-1.5 text-xs font-medium text-vt-graphite">
                                {snap.summary}
                              </p>
                              <p className="mt-1 line-clamp-2 font-mono text-[11px] text-vt-muted-text">
                                {snap.instructions}
                              </p>
                            </div>

                            {!isCurrent && (
                              <VtButton
                                size="sm"
                                variant="secondary"
                                data-testid={`restore-version-btn-${snap.version}`}
                                disabled={restoreVersionMutation.isPending}
                                onClick={() => restoreVersionMutation.mutate(snap.version)}
                              >
                                <RotateCcw aria-hidden className="size-3.5" />
                                Restaurar versão
                              </VtButton>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>

                <section className="space-y-3 border-t border-vt-border-subtle pt-5">
                  <h3 className="font-brand text-sm font-bold tracking-h3 text-vt-graphite">
                    Automações onde este agente está em uso ({usedInWorkflows.length})
                  </h3>
                  {usedInWorkflows.length === 0 ? (
                    <p className="text-xs text-vt-muted-text">
                      Este agente ainda não está acoplado a nenhuma automação desta organização.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {usedInWorkflows.map((wf) => (
                        <li
                          key={wf.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface px-4 py-3"
                        >
                          <div className="flex items-center gap-2.5">
                            <Workflow aria-hidden className="size-4 text-vt-muted-text" />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-vt-muted-text">
                                  {wf.code}
                                </span>
                                <span className="text-xs font-semibold text-vt-graphite">
                                  {wf.name}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge kind="workflow" value={wf.status} />
                            <Link
                              to="/flows/$id"
                              params={{ id: wf.id }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-vt-orange-deep hover:underline"
                            >
                              Abrir fluxo
                              <ArrowUpRight aria-hidden className="size-3.5" />
                            </Link>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </OpaqueSurface>
        }
        right={
          <div className="xl:sticky xl:top-[84px]">
            <AgentPlaygroundPanel
              agent={savedSnapshot}
              resolvedModelLabel={resolvedModelLabel}
              hasUnsavedChanges={hasUnsavedChanges}
            />
          </div>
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
        onConfirm={() => deleteAgentMutation.mutate()}
        isPending={deleteAgentMutation.isPending}
        mode={deleteUsesArchive ? "archive" : "delete"}
        title={deleteUsesArchive ? "Arquivar e remover agente" : "Excluir agente"}
        description={
          deleteBlockingDependencies.length > 0
            ? "Remova o agente das automações vinculadas antes de excluí-lo."
            : deleteUsesArchive
              ? "Este agente possui histórico de versões ou estágio ativo. Ao confirmar, ele será arquivado (soft delete) e ocultado das listas ativas."
              : "Este agente em rascunho não possui histórico operacional e será excluído definitivamente."
        }
        entityName={savedSnapshot.name}
        entityCode={savedSnapshot.code}
        blockingDependencies={deleteBlockingDependencies}
        errorMessage={deleteError}
        confirmLabel={deleteUsesArchive ? "Arquivar agente" : "Excluir agente"}
      />

      {/* Diálogo 100% opaco contra perda acidental de alterações não salvas */}
      <UnsavedChangesDialog
        open={navigationBlocker.status === "blocked"}
        entityLabel={`o agente ${savedSnapshot.code}`}
        onStay={() => navigationBlocker.reset?.()}
        onDiscard={() => navigationBlocker.proceed?.()}
      />
    </div>
  );
}
