import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Copy,
  Cpu,
  LayoutGrid,
  List,
  MoreHorizontal,
  Network,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { CreateAgentModal } from "@/components/vt/agents/CreateAgentModal";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { GlassPopover, OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  AGENT_ROLE_KIND_LABELS,
  AGENT_SHARE_SCOPE_LABELS,
  formatTemperatureTenths,
} from "@/lib/ai";
import { formatDateTime } from "@/lib/format";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import {
  VerticeApiError,
  type AgentFilter as ApiAgentFilter,
  type AgentSummary,
  type AiProviderConfig,
  type BlockingDependency,
} from "@/types/verticeApi";

export const Route = createFileRoute("/agents/")({
  head: () => ({
    meta: [
      { title: "Agentes de IA — Vértice" },
      {
        name: "description",
        content:
          "Estúdio corporativo de agentes especialistas, coordenadores multi-agente, ferramentas e playground simulado.",
      },
      { property: "og:title", content: "Agentes de IA — Vértice" },
      {
        property: "og:description",
        content:
          "Estúdio corporativo de agentes especialistas, coordenadores multi-agente, ferramentas e playground simulado.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AgentsRoute,
});

function AgentsRoute() {
  return <AgentsPage />;
}

type AgentViewFilter = "all" | "specialist" | "coordinator" | "active" | "draft";
type ViewMode = "grid" | "list";

function resolveAgentProvider(
  agent: AgentSummary,
  providers: readonly AiProviderConfig[],
): AiProviderConfig | null {
  if (agent.provider_id) {
    return providers.find((p) => p.id === agent.provider_id) ?? null;
  }
  return providers.find((p) => p.is_default_provider) ?? providers[0] ?? null;
}

function resolveAgentModelLabel(
  agent: AgentSummary,
  providers: readonly AiProviderConfig[],
): string {
  if (!agent.provider_id && !agent.model_id) {
    const def = providers.find((p) => p.is_default_provider);
    return def
      ? `Padrão da org (${def.display_name} · ${def.default_model_id})`
      : "Padrão da organização";
  }
  const prov = providers.find((p) => p.id === agent.provider_id);
  const modelObj = prov?.available_models.find((m) => m.id === agent.model_id);
  if (prov) {
    return `${prov.display_name} · ${modelObj?.label ?? agent.model_id ?? prov.default_model_id}`;
  }
  return agent.model_id ?? "Padrão da organização";
}

export function AgentsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const perms = usePermissions();
  const canManageAgents = perms.can("agents.manage");
  const activeOrgId = useActiveOrgId();

  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 300).trim();
  const [filter, setFilter] = useState<AgentViewFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AgentSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteServerBlocking, setDeleteServerBlocking] = useState<BlockingDependency[]>([]);

  const apiStatusFilter = filter === "active" || filter === "draft" ? filter : undefined;
  const filterSignature = `${activeOrgId ?? ""}|${debouncedSearch}|${apiStatusFilter ?? "all"}`;
  const [paginationState, setPaginationState] = useState<{
    signature: string;
    history: Array<string | undefined>;
  }>({ signature: filterSignature, history: [undefined] });
  const cursorHistory =
    paginationState.signature === filterSignature ? paginationState.history : [undefined];
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const apiFilter = useMemo<ApiAgentFilter>(
    () => ({
      limit: 25,
      ...(currentCursor ? { cursor: currentCursor } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(apiStatusFilter ? { status: apiStatusFilter } : {}),
    }),
    [currentCursor, debouncedSearch, apiStatusFilter],
  );

  const {
    data: agentsPage,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.agents.list(activeOrgId, apiFilter),
    queryFn: () => getApiClient().listAgents(apiFilter),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });
  const agents = useMemo(() => agentsPage?.items ?? [], [agentsPage?.items]);
  const totalAgents = agentsPage?.total ?? agents.length;
  const nextAgentsCursor = agentsPage?.next_cursor ?? null;

  const { data: aiProviders = [] } = useQuery({
    queryKey: queryKeys.aiProviders.list(activeOrgId),
    queryFn: () => getApiClient().listAiProviders(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const duplicateMutation = useMutation({
    mutationFn: (agentId: string) => getApiClient().duplicateAgent(agentId),
    onSuccess: (duplicated) => {
      void qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      toast.success(
        `${duplicated.code} · "${duplicated.name}" duplicado em rascunho${isMockMode ? " (simulação local)" : ""}`,
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível duplicar o agente.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (agentId: string) => getApiClient().deleteAgent(agentId),
    onSuccess: async (result) => {
      const removed = deleteTarget;
      setDeleteTarget(null);
      setDeleteError(null);
      setDeleteServerBlocking([]);
      await qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      const actionVerb = result.deletion_mode === "soft" ? "arquivado" : "excluído";
      toast.success(
        removed
          ? `${removed.code} · "${removed.name}" ${actionVerb} com sucesso.`
          : `Agente ${actionVerb} com sucesso.`,
      );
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

  const openDeleteModal = (agent: AgentSummary) => {
    setDeleteError(null);
    setDeleteServerBlocking([]);
    setDeleteTarget(agent);
  };

  const deleteBlockingDependencies = useMemo<BlockingDependency[]>(() => {
    const map = new Map<string, BlockingDependency>();
    if (deleteTarget) {
      const linked = deleteTarget.linked_workflows ?? [];
      for (const wf of linked) {
        const dep: BlockingDependency = {
          id: wf.id,
          label: `${wf.code} · ${wf.name}`,
          type: "workflow",
        };
        map.set(`${dep.type}:${dep.id}`, dep);
      }
    }
    for (const dep of deleteServerBlocking) {
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    return [...map.values()];
  }, [deleteTarget, deleteServerBlocking]);

  const deleteTargetUsesArchive = Boolean(
    deleteTarget && (deleteTarget.revision > 1 || deleteTarget.status !== "draft"),
  );

  const visibleAgents = useMemo(() => agents.filter((a) => a.status !== "archived"), [agents]);

  const apiStatusCounts = agentsPage?.status_counts;
  const filterCounts = useMemo(() => {
    const nonArchivedTotal =
      apiStatusCounts !== undefined
        ? Math.max(0, (apiStatusCounts["all"] ?? 0) - (apiStatusCounts["archived"] ?? 0))
        : visibleAgents.length;
    return {
      all: nonArchivedTotal,
      specialist: visibleAgents.filter((a) => a.role_kind === "specialist").length,
      coordinator: visibleAgents.filter((a) => a.role_kind === "coordinator").length,
      active:
        apiStatusCounts?.["active"] ?? visibleAgents.filter((a) => a.status === "active").length,
      draft: apiStatusCounts?.["draft"] ?? visibleAgents.filter((a) => a.status === "draft").length,
    };
  }, [apiStatusCounts, visibleAgents]);

  const filteredAgents = useMemo(
    () =>
      visibleAgents.filter((a) => {
        if (filter === "specialist") return a.role_kind === "specialist";
        if (filter === "coordinator") return a.role_kind === "coordinator";
        if (filter === "active") return a.status === "active";
        if (filter === "draft") return a.status === "draft";
        return true;
      }),
    [visibleAgents, filter],
  );

  const hasActiveFilters = searchQuery.trim() !== "" || filter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setFilter("all");
  };

  const openStudio = (agentId: string) => {
    void navigate({ to: "/agents/$id", params: { id: agentId } });
  };

  if (!canManageAgents) {
    return <AccessDeniedView areaLabel="Agentes de IA" requiredPermissions={["agents.manage"]} />;
  }

  return (
    <>
      <PageHeader
        title="Agentes de IA"
        description="Crie agentes especialistas e coordenadores multi-agente com provedores BYOK, ferramentas governadas e Playground simulado."
        actions={
          <VtButton
            variant="primary"
            data-testid="new-agent-btn"
            onClick={() => setCreateModalOpen(true)}
          >
            + Novo agente
          </VtButton>
        }
      />

      {isError && (
        <QueryErrorState
          title="Não foi possível carregar os agentes de IA"
          error={error}
          onRetry={() => {
            void refetch();
          }}
          testId="agents-error-state"
        />
      )}

      {/* Filtros compactos e alternador Grade | Lista */}
      <section aria-label="Filtros de agentes de IA" className="mb-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 basis-[240px] sm:max-w-xs lg:max-w-sm">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(ev) => setSearchQuery(ev.target.value)}
              aria-label="Buscar agentes de IA"
              placeholder="Buscar por nome, código, área ou instrução…"
              className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-10 pr-9 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar busca de agentes"
                className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>

          <div className="max-w-full shrink-0 overflow-x-auto">
            <SegmentedControl
              ariaLabel="Filtrar agentes por tipo ou status"
              value={filter}
              onChange={setFilter}
              mobileWrap
              className="shrink-0 [&_span]:whitespace-nowrap"
              options={[
                { value: "all", label: "Todos", badge: filterCounts.all },
                { value: "specialist", label: "Especialistas", badge: filterCounts.specialist },
                { value: "coordinator", label: "Coordenadores", badge: filterCounts.coordinator },
                { value: "active", label: "Ativos", badge: filterCounts.active },
                { value: "draft", label: "Rascunhos", badge: filterCounts.draft },
              ]}
            />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {hasActiveFilters && (
              <VtButton variant="ghost" size="sm" onClick={clearFilters}>
                <RotateCcw aria-hidden className="size-3.5" />
                Limpar filtros
              </VtButton>
            )}
            <SegmentedControl
              ariaLabel="Alternar visualização de agentes"
              value={viewMode}
              onChange={setViewMode}
              className="shrink-0 [&_span]:whitespace-nowrap"
              options={[
                { value: "grid", label: "Grade", icon: LayoutGrid },
                { value: "list", label: "Lista", icon: List },
              ]}
            />
          </div>
        </div>
      </section>

      {isLoading ? (
        <VtCardsSkeleton count={6} />
      ) : filteredAgents.length === 0 ? (
        <OpaqueSurface>
          <EmptyState
            icon={Bot}
            title="Nenhum agente encontrado"
            description={
              hasActiveFilters
                ? "Nenhum agente corresponde aos filtros ou termo de busca aplicados."
                : "Crie seu primeiro agente especialista ou coordenador multi-agente para esta organização."
            }
            action={
              hasActiveFilters ? (
                <VtButton variant="secondary" size="sm" onClick={clearFilters}>
                  Limpar filtros
                </VtButton>
              ) : (
                <VtButton variant="secondary" size="sm" onClick={() => setCreateModalOpen(true)}>
                  Criar primeiro agente
                </VtButton>
              )
            }
          />
        </OpaqueSurface>
      ) : viewMode === "grid" ? (
        <div className="space-y-4">
          <div
            data-testid="agents-grid-view"
            className="grid grid-cols-1 gap-[18px] md:grid-cols-2 xl:grid-cols-3"
          >
            {filteredAgents.map((agent) => (
              <AgentCard
                key={agent.id}
                agent={agent}
                provider={resolveAgentProvider(agent, aiProviders)}
                modelLabel={resolveAgentModelLabel(agent, aiProviders)}
                isDuplicating={
                  duplicateMutation.isPending && duplicateMutation.variables === agent.id
                }
                onOpenStudio={() => openStudio(agent.id)}
                onDuplicate={() => duplicateMutation.mutate(agent.id)}
                onRequestDelete={() => openDeleteModal(agent)}
              />
            ))}
          </div>

          <OpaqueSurface variant="table">
            <CursorPaginationBar
              shownCount={filteredAgents.length}
              totalCount={
                filter === "specialist" || filter === "coordinator"
                  ? filteredAgents.length
                  : totalAgents
              }
              hasPrev={cursorHistory.length > 1}
              hasNext={Boolean(nextAgentsCursor)}
              onPrev={() =>
                setPaginationState({
                  signature: filterSignature,
                  history: cursorHistory.slice(0, -1),
                })
              }
              onNext={() => {
                if (!nextAgentsCursor) return;
                setPaginationState({
                  signature: filterSignature,
                  history: [...cursorHistory, nextAgentsCursor],
                });
              }}
              itemLabel="agentes"
              testId="agents-pagination"
            />
          </OpaqueSurface>
        </div>
      ) : (
        <OpaqueSurface variant="table" data-testid="agents-list-view">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[940px] text-sm">
              <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
                <tr>
                  <th className="px-6 py-3 font-semibold">Agente</th>
                  <th className="px-4 py-3 font-semibold">Papel</th>
                  <th className="px-4 py-3 font-semibold">Status &amp; Rev.</th>
                  <th className="px-4 py-3 font-semibold">Provedor / Modelo</th>
                  <th className="px-4 py-3 font-semibold">Vínculos</th>
                  <th className="px-6 py-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                {filteredAgents.map((agent) => (
                  <AgentListRow
                    key={agent.id}
                    agent={agent}
                    provider={resolveAgentProvider(agent, aiProviders)}
                    modelLabel={resolveAgentModelLabel(agent, aiProviders)}
                    isDuplicating={
                      duplicateMutation.isPending && duplicateMutation.variables === agent.id
                    }
                    onOpenStudio={() => openStudio(agent.id)}
                    onDuplicate={() => duplicateMutation.mutate(agent.id)}
                    onRequestDelete={() => openDeleteModal(agent)}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <CursorPaginationBar
            shownCount={filteredAgents.length}
            totalCount={
              filter === "specialist" || filter === "coordinator"
                ? filteredAgents.length
                : totalAgents
            }
            hasPrev={cursorHistory.length > 1}
            hasNext={Boolean(nextAgentsCursor)}
            onPrev={() =>
              setPaginationState({
                signature: filterSignature,
                history: cursorHistory.slice(0, -1),
              })
            }
            onNext={() => {
              if (!nextAgentsCursor) return;
              setPaginationState({
                signature: filterSignature,
                history: [...cursorHistory, nextAgentsCursor],
              });
            }}
            itemLabel="agentes"
            testId="agents-pagination"
          />
        </OpaqueSurface>
      )}

      <CreateAgentModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        onCreated={(created) => openStudio(created.id)}
      />

      <ConfirmDeleteModal
        open={deleteTarget !== null}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
          setDeleteServerBlocking([]);
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id);
        }}
        isPending={deleteMutation.isPending}
        mode={deleteTargetUsesArchive ? "archive" : "delete"}
        title={deleteTargetUsesArchive ? "Arquivar e remover agente" : "Excluir agente"}
        description={
          deleteBlockingDependencies.length > 0
            ? "Remova o agente das automações vinculadas antes de excluí-lo."
            : deleteTargetUsesArchive
              ? "Este agente possui histórico de versões ou estágio ativo. Ao confirmar, ele será arquivado (soft delete) e ocultado das listas ativas."
              : "Este agente em rascunho não possui histórico operacional e será excluído definitivamente."
        }
        entityName={deleteTarget?.name ?? ""}
        entityCode={deleteTarget?.code}
        blockingDependencies={deleteBlockingDependencies}
        errorMessage={deleteError}
        confirmLabel={deleteTargetUsesArchive ? "Arquivar agente" : "Excluir agente"}
      />
    </>
  );
}

function AgentRoleBadge({ roleKind }: { roleKind: AgentSummary["role_kind"] }) {
  const Icon = roleKind === "coordinator" ? Network : Bot;
  return (
    <span className="inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-xs font-semibold text-vt-ai">
      <Icon aria-hidden className="size-3.5" />
      {AGENT_ROLE_KIND_LABELS[roleKind]}
    </span>
  );
}

function AgentActionsMenu({
  agent,
  onRequestDelete,
}: {
  agent: AgentSummary;
  onRequestDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <GlassPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      ariaLabel={`Mais ações do agente ${agent.name}`}
      className="min-w-[184px]"
      trigger={
        <VtButton
          size="icon"
          variant="ghost"
          data-testid={`agent-actions-menu-${agent.id}`}
          aria-label={`Mais ações de ${agent.name}`}
          className="size-8 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </VtButton>
      }
    >
      <div role="menu" aria-label={`Ações de ${agent.name}`} className="flex flex-col gap-0.5">
        <button
          type="button"
          role="menuitem"
          data-testid={`delete-agent-action-${agent.id}`}
          onClick={() => {
            setOpen(false);
            onRequestDelete();
          }}
          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg"
        >
          <Trash2 aria-hidden className="size-3.5 shrink-0" />
          <span>Excluir agente</span>
        </button>
      </div>
    </GlassPopover>
  );
}

function AgentCard({
  agent,
  provider,
  modelLabel,
  isDuplicating,
  onOpenStudio,
  onDuplicate,
  onRequestDelete,
}: {
  agent: AgentSummary;
  provider: AiProviderConfig | null;
  modelLabel: string;
  isDuplicating: boolean;
  onOpenStudio: () => void;
  onDuplicate: () => void;
  onRequestDelete: () => void;
}) {
  const linkedCount = agent.linked_workflows?.length ?? 0;

  return (
    <OpaqueSurface
      variant="card"
      interactive
      data-testid={`agent-card-${agent.id}`}
      className="flex h-full flex-col justify-between gap-4"
    >
      <div className="space-y-3">
        {/* Topo: badge semântico IA (#6941A5 / #F3EEFB) + código mono + StatusBadge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <AgentRoleBadge roleKind={agent.role_kind} />
            <span className="font-mono text-xs font-medium text-vt-muted-text">{agent.code}</span>
          </div>
          <StatusBadge kind="agent_status" value={agent.status} />
        </div>

        {/* Título, descrição e metadados */}
        <div>
          <h2 className="font-brand text-[17px] font-bold leading-snug tracking-h3 text-vt-graphite">
            <Link
              to="/agents/$id"
              params={{ id: agent.id }}
              className="transition-colors hover:text-vt-orange-deep"
            >
              {agent.name}
            </Link>
          </h2>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-vt-muted-text">
            {agent.description}
          </p>
          <p className="mt-1.5 text-[11px] text-vt-muted-text">
            {agent.department_label} · r{agent.revision} · Atualizado em{" "}
            <span className="vt-num">{formatDateTime(agent.updated_at)}</span>
          </p>
        </div>

        {/* Bloco interno concêntrico (14px): provedor/modelo + vínculos + sub-agentes */}
        <div className="space-y-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex shrink-0 items-center gap-1.5 text-vt-muted-text">
              {provider ? (
                <ProviderLogo brandKey={provider.kind} name={provider.display_name} size="xs" />
              ) : (
                <Cpu aria-hidden className="size-3.5 shrink-0" />
              )}
              Modelo
            </span>
            <span className="truncate font-medium text-vt-graphite" title={modelLabel}>
              {modelLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {agent.role_kind === "coordinator" && (
              <span className="vt-num inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-ai">
                <Network aria-hidden className="size-3" />
                {agent.delegated_agent_ids.length}{" "}
                {agent.delegated_agent_ids.length === 1 ? "sub-agente" : "sub-agentes"}
              </span>
            )}

            <span className="vt-num inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 text-[11px] font-medium text-vt-muted-text">
              <Workflow aria-hidden className="size-3" />
              {linkedCount} {linkedCount === 1 ? "fluxo" : "fluxos"}
            </span>
          </div>
        </div>
      </div>

      {/* Compartilhamento + ações */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 text-[11px] text-vt-muted-text">
          <span className="inline-flex items-center gap-1">
            <Share2 aria-hidden className="size-3" />
            {AGENT_SHARE_SCOPE_LABELS[agent.shared_with]}
          </span>
          <span className="vt-num font-mono">
            Temp. {formatTemperatureTenths(agent.temperature_tenths)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-vt-border-subtle pt-3">
          <VtButton size="sm" variant="ghost" onClick={onDuplicate} disabled={isDuplicating}>
            <Copy aria-hidden className="size-3.5" />
            Duplicar
          </VtButton>
          <div className="flex items-center gap-1">
            <VtButton size="sm" variant="secondary" onClick={onOpenStudio}>
              Abrir estúdio
              <ArrowUpRight aria-hidden className="size-3.5" />
            </VtButton>
            <AgentActionsMenu agent={agent} onRequestDelete={onRequestDelete} />
          </div>
        </div>
      </div>
    </OpaqueSurface>
  );
}

function AgentListRow({
  agent,
  provider,
  modelLabel,
  isDuplicating,
  onOpenStudio,
  onDuplicate,
  onRequestDelete,
}: {
  agent: AgentSummary;
  provider: AiProviderConfig | null;
  modelLabel: string;
  isDuplicating: boolean;
  onOpenStudio: () => void;
  onDuplicate: () => void;
  onRequestDelete: () => void;
}) {
  const linkedCount = agent.linked_workflows?.length ?? 0;

  return (
    <tr className="transition-colors hover:bg-vt-surface-subtle/70">
      <td className="px-6 py-4">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium text-vt-muted-text">{agent.code}</span>
          <span className="text-xs text-vt-muted-text">· {agent.department_label}</span>
        </div>
        <Link
          to="/agents/$id"
          params={{ id: agent.id }}
          className="mt-0.5 inline-block font-semibold text-vt-graphite hover:text-vt-orange-deep"
        >
          {agent.name}
        </Link>
        <p className="text-[11px] text-vt-muted-text">
          {AGENT_SHARE_SCOPE_LABELS[agent.shared_with]}
        </p>
      </td>
      <td className="px-4 py-4">
        <AgentRoleBadge roleKind={agent.role_kind} />
      </td>
      <td className="px-4 py-4">
        <div className="flex flex-col items-start gap-1">
          <StatusBadge kind="agent_status" value={agent.status} />
          <span className="vt-num font-mono text-[11px] text-vt-muted-text">r{agent.revision}</span>
        </div>
      </td>
      <td className="px-4 py-4 text-xs text-vt-graphite">
        <div className="flex items-center gap-2">
          {provider && (
            <ProviderLogo brandKey={provider.kind} name={provider.display_name} size="sm" />
          )}
          <div className="min-w-0">
            <p className="truncate font-medium">{modelLabel}</p>
            <p className="vt-num font-mono text-[11px] text-vt-muted-text">
              Temp. {formatTemperatureTenths(agent.temperature_tenths)}
            </p>
          </div>
        </div>
      </td>
      <td className="px-4 py-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="vt-num inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 text-[11px] font-semibold text-vt-graphite">
            <Workflow aria-hidden className="size-3 text-vt-muted-text" />
            {linkedCount} {linkedCount === 1 ? "fluxo" : "fluxos"}
          </span>
          {agent.role_kind === "coordinator" && (
            <span className="vt-num inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-ai">
              <Network aria-hidden className="size-3" />
              {agent.delegated_agent_ids.length} sub
            </span>
          )}
        </div>
      </td>
      <td className="whitespace-nowrap px-6 py-4 text-right">
        <div className="inline-flex items-center gap-1.5">
          <VtButton size="sm" variant="ghost" onClick={onDuplicate} disabled={isDuplicating}>
            <Copy aria-hidden className="size-3.5" />
            Duplicar
          </VtButton>
          <VtButton size="sm" variant="secondary" onClick={onOpenStudio}>
            Abrir estúdio
            <ArrowUpRight aria-hidden className="size-3.5" />
          </VtButton>
          <AgentActionsMenu agent={agent} onRequestDelete={onRequestDelete} />
        </div>
      </td>
    </tr>
  );
}
