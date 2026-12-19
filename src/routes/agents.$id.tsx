import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Copy,
  Cpu,
  History,
  MoreHorizontal,
  Network,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { AgentPlaygroundPanel } from "@/components/vt/agents/AgentPlaygroundPanel";
import { AgentIdentityTab } from "@/components/vt/agents/studio/AgentIdentityTab";
import { AgentMemoryTab } from "@/components/vt/agents/studio/AgentMemoryTab";
import { AgentModelTab } from "@/components/vt/agents/studio/AgentModelTab";
import { AgentToolsTab } from "@/components/vt/agents/studio/AgentToolsTab";
import { AgentVersionsTab } from "@/components/vt/agents/studio/AgentVersionsTab";
import { useAgentStudio } from "@/components/vt/agents/useAgentStudio";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { EmptyState } from "@/components/vt/EmptyState";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { GlassPopover, OpaqueSurface, VtButton, VtSelect } from "@/components/vt/surfaces";
import { UnsavedChangesDialog } from "@/components/vt/UnsavedChangesDialog";
import { VtResponsiveSplit } from "@/components/vt/VtResizableSplit";
import type { StudioTab } from "@/domain/agentStudio";
import { AGENT_ROLE_KIND_LABELS, AGENT_STATUS_LABELS } from "@/lib/ai";
import { cn } from "@/lib/utils";
import { VerticeApiError, type AgentStatus } from "@/types/verticeApi";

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
  const studio = useAgentStudio(agentId);

  if (!studio.canManageAgents) {
    return (
      <AccessDeniedView areaLabel="Estúdio do Agente" requiredPermissions={["agents.manage"]} />
    );
  }

  if (
    (studio.isLoading && !studio.savedSnapshot) ||
    (!studio.savedSnapshot && studio.fetchedAgent && !studio.isError)
  ) {
    return <VtCardsSkeleton count={2} columnsClassName="grid-cols-1" />;
  }

  if (studio.isError && !studio.savedSnapshot) {
    const notFoundError =
      studio.error instanceof VerticeApiError && studio.error.code === "NOT_FOUND"
        ? studio.error
        : null;
    if (!notFoundError) {
      return (
        <div className="py-6">
          <ApiErrorState
            error={studio.error}
            title="Não foi possível carregar o estúdio do agente"
            onRetry={() => {
              void studio.refetchAgent();
            }}
            isRetrying={studio.isFetchingAgent}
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
            notFoundError.message ||
            "Este agente pode pertencer a outra organização ou não existir mais."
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

  if (!studio.savedSnapshot) {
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

  const { savedSnapshot, draft } = studio;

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
              {draft.role_kind === "coordinator" ? (
                <Network aria-hidden className="size-3.5" />
              ) : (
                <Bot aria-hidden className="size-3.5" />
              )}
              {AGENT_ROLE_KIND_LABELS[draft.role_kind]}
            </span>

            <span className="font-mono text-xs font-semibold text-vt-muted-text">
              {savedSnapshot.code}
            </span>

            <div className="min-w-[200px] max-w-md flex-1">
              <label htmlFor="agent-studio-name" className="sr-only">
                Nome do agente
              </label>
              <input
                id="agent-studio-name"
                data-testid="agent-studio-name-input"
                type="text"
                value={draft.name}
                onChange={(ev) => studio.updateDraft({ name: ev.target.value })}
                className="h-9 w-full rounded-[10px] border border-transparent bg-transparent px-2 font-brand text-lg font-bold tracking-h3 text-vt-graphite transition-colors hover:border-vt-border focus:border-vt-border-control focus:bg-vt-surface"
              />
            </div>

            <StatusBadge kind="agent_status" value={draft.status} />

            <span
              data-testid="agent-studio-revision"
              className="vt-num rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-0.5 font-mono text-xs font-semibold text-vt-graphite"
            >
              r{savedSnapshot.revision}
            </span>

            {studio.hasUnsavedChanges && (
              <span
                data-testid="agent-unsaved-badge"
                className="rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning"
              >
                Alterações não salvas
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="agent-stage-select" className="sr-only">
              Estágio do agente
            </label>
            <VtSelect
              id="agent-stage-select"
              data-testid="agent-stage-select"
              value={draft.status}
              onChange={(ev) => studio.updateDraft({ status: ev.target.value as AgentStatus })}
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
              disabled={studio.duplicateMutation.isPending}
              onClick={() => studio.duplicateMutation.mutate()}
            >
              <Copy aria-hidden className="size-4" />
              Duplicar
            </VtButton>

            <VtButton
              variant="primary"
              size="md"
              data-testid="studio-save-agent-btn"
              disabled={studio.saveMutation.isPending || !studio.hasUnsavedChanges}
              onClick={() => studio.saveMutation.mutate()}
            >
              <Save aria-hidden className="size-4" />
              {studio.saveMutation.isPending ? "Salvando…" : "Salvar versão"}
            </VtButton>

            <GlassPopover
              open={studio.moreActionsOpen}
              onOpenChange={studio.setMoreActionsOpen}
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
                  onClick={studio.openDeleteModal}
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
      {studio.conflictMessage && (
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
              <p className="mt-0.5 text-xs text-vt-graphite">{studio.conflictMessage}</p>
            </div>
          </div>
          <VtButton
            size="sm"
            variant="secondary"
            disabled={studio.isReloadingLatest}
            onClick={() => void studio.handleReloadLatest()}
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
          <OpaqueSurface variant="card" className="space-y-5">
            <div
              role="tablist"
              aria-label="Seções de configuração do agente"
              className="flex flex-wrap gap-1.5 border-b border-vt-border-subtle pb-4"
            >
              {STUDIO_TABS.map((tab) => {
                const Icon = tab.icon;
                const selected = studio.activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    data-testid={`studio-tab-${tab.id}`}
                    onClick={() => studio.setActiveTab(tab.id)}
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
                        {draft.tool_bindings.length}
                      </span>
                    )}
                    {tab.id === "versions" && (
                      <span className="vt-num rounded-pill bg-vt-surface px-1.5 py-0.5 text-[10px] text-vt-graphite">
                        {studio.versionsTotal ?? savedSnapshot.revision}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {studio.activeTab === "identity" && (
              <AgentIdentityTab
                draft={draft}
                versionSummary={studio.versionSummary}
                onUpdateDraft={studio.updateDraft}
                onChangeVersionSummary={studio.setVersionSummary}
              />
            )}

            {studio.activeTab === "model" && (
              <AgentModelTab
                aiProviders={studio.aiProviders}
                selectableProviders={studio.selectableProviders}
                orgDefaultProvider={studio.orgDefaultProvider}
                selectedProviderObj={studio.selectedProviderObj}
                effectiveProviderModel={studio.effectiveProviderModel}
                fallbackPolicy={studio.fallbackPolicy}
                draftProviderId={draft.provider_id}
                draftModelId={draft.model_id}
                draftTemperatureTenths={draft.temperature_tenths}
                onSelectProvider={studio.handleSelectProvider}
                onSelectModel={(modelId) => studio.updateDraft({ model_id: modelId })}
                onChangeTemperatureTenths={(tenths) =>
                  studio.updateDraft({ temperature_tenths: tenths })
                }
              />
            )}

            {studio.activeTab === "tools" && (
              <AgentToolsTab
                connections={studio.connections}
                connectors={studio.connectors}
                toolBindings={draft.tool_bindings}
                onChangeToolBindings={(next) => studio.updateDraft({ tool_bindings: next })}
                roleKind={draft.role_kind}
                availableSubAgents={studio.availableSubAgents}
                delegatedAgentIds={draft.delegated_agent_ids}
                onChangeDelegatedAgentIds={(next) =>
                  studio.updateDraft({ delegated_agent_ids: next })
                }
              />
            )}

            {studio.activeTab === "memory" && (
              <AgentMemoryTab
                memory={draft.memory_config}
                costCapInput={studio.costCapInput}
                newContextSource={studio.newContextSource}
                onUpdateMemory={studio.updateMemory}
                onChangeCostCap={studio.handleCostCapChange}
                onChangeNewContextSource={studio.setNewContextSource}
                onAddContextSource={studio.handleAddContextSource}
                onRemoveContextSource={studio.handleRemoveContextSource}
              />
            )}

            {studio.activeTab === "versions" && (
              <AgentVersionsTab
                currentRevision={savedSnapshot.revision}
                versions={studio.versions}
                totalVersions={studio.versionsTotal ?? studio.versions.length}
                isLoading={studio.isLoadingVersions}
                isError={studio.isErrorVersions}
                hasPrev={studio.versionsHasPrev}
                hasNext={studio.versionsHasNext}
                onPrev={studio.onVersionsPrev}
                onNext={studio.onVersionsNext}
                usedInWorkflows={studio.usedInWorkflows}
                isRestoring={studio.restoreVersionMutation.isPending}
                onRestoreVersion={(version) => studio.restoreVersionMutation.mutate(version)}
              />
            )}
          </OpaqueSurface>
        }
        right={
          <div className="xl:sticky xl:top-[84px]">
            <AgentPlaygroundPanel
              agent={savedSnapshot}
              resolvedModelLabel={studio.resolvedModelLabel}
              hasUnsavedChanges={studio.hasUnsavedChanges}
            />
          </div>
        }
      />

      {/* Modal 100% opaco de exclusão / arquivamento governado */}
      <ConfirmDeleteModal
        open={studio.deleteModalOpen}
        onClose={studio.closeDeleteModal}
        onConfirm={() => studio.deleteAgentMutation.mutate()}
        isPending={studio.deleteAgentMutation.isPending}
        mode={studio.deleteUsesArchive ? "archive" : "delete"}
        title={studio.deleteUsesArchive ? "Arquivar e remover agente" : "Excluir agente"}
        description={
          studio.deleteBlockingDependencies.length > 0
            ? "Remova o agente das automações vinculadas antes de excluí-lo."
            : studio.deleteUsesArchive
              ? "Este agente possui histórico de versões ou estágio ativo. Ao confirmar, ele será arquivado (soft delete) e ocultado das listas ativas."
              : "Este agente em rascunho não possui histórico operacional e será excluído definitivamente."
        }
        entityName={savedSnapshot.name}
        entityCode={savedSnapshot.code}
        blockingDependencies={studio.deleteBlockingDependencies}
        errorMessage={studio.deleteError}
        confirmLabel={studio.deleteUsesArchive ? "Arquivar agente" : "Excluir agente"}
      />

      {/* Diálogo 100% opaco contra perda acidental de alterações não salvas */}
      <UnsavedChangesDialog
        open={studio.navigationBlocker.status === "blocked"}
        entityLabel={`o agente ${savedSnapshot.code}`}
        onStay={() => studio.navigationBlocker.reset?.()}
        onDiscard={() => studio.navigationBlocker.proceed?.()}
      />
    </div>
  );
}
