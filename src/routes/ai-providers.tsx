import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Coins,
  Cpu,
  Gauge,
  GitBranch,
  KeyRound,
  MoreHorizontal,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { EmptyState } from "@/components/vt/EmptyState";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { GlassPopover, OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { useActiveOrgId, useOptionalSession } from "@/components/vt/session";
import { AddProviderModal } from "@/components/vt/ai/AddProviderModal";
import { FallbackPolicyCard } from "@/components/vt/ai/FallbackPolicyCard";
import { ProviderConfigDrawer } from "@/components/vt/ai/ProviderConfigDrawer";
import {
  AI_PROVIDER_KIND_SUBTITLES,
  computeUsagePercentInt,
  formatTokensCompact,
  formatTokensExact,
  getBudgetThresholdTone,
} from "@/lib/ai";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { formatCentsBRL, formatDurationMs } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import {
  VerticeApiError,
  type AiProviderConfig,
  type BlockingDependency,
} from "@/types/verticeApi";

export const Route = createFileRoute("/ai-providers")({
  head: () => ({
    meta: [
      { title: "Provedores de IA — Vértice" },
      {
        name: "description",
        content:
          "Central BYOK de provedores de IA, chaves mascaradas, modelo padrão, política de fallback e tetos financeiros por organização.",
      },
      { property: "og:title", content: "Provedores de IA — Vértice" },
      {
        property: "og:description",
        content:
          "Central BYOK de provedores de IA, chaves mascaradas, modelo padrão, política de fallback e tetos financeiros por organização.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AiProvidersRoute,
});

function AiProvidersRoute() {
  return <AiProvidersPage />;
}

export function AiProvidersPage() {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const perms = usePermissions();
  const canManageAiProviders = perms.can("ai_providers.manage");
  const activeOrgId = useActiveOrgId();

  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [deletingProvider, setDeletingProvider] = useState<AiProviderConfig | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteServerBlocking, setDeleteServerBlocking] = useState<BlockingDependency[]>([]);

  const {
    data: providers = [],
    isLoading: loadingProviders,
    isError: isErrorProviders,
    error: providersError,
    refetch: refetchProviders,
  } = useQuery({
    queryKey: queryKeys.aiProviders.list(activeOrgId),
    queryFn: () => getApiClient().listAiProviders(),
    enabled: activeOrgId !== null && canManageAiProviders,
    placeholderData: (prev) => prev,
  });

  const {
    data: fallbackPolicy,
    isLoading: loadingPolicy,
    isError: isErrorPolicy,
    error: policyError,
    refetch: refetchPolicy,
  } = useQuery({
    queryKey: queryKeys.aiProviders.fallbackPolicy(activeOrgId),
    queryFn: () => getApiClient().getAiFallbackPolicy(),
    enabled: activeOrgId !== null && canManageAiProviders,
    placeholderData: (prev) => prev,
  });

  const {
    data: orgUsage,
    isError: isErrorUsage,
    error: usageError,
    refetch: refetchUsage,
  } = useQuery({
    queryKey: queryKeys.billing.usage(activeOrgId),
    queryFn: () => getApiClient().getOrganizationUsage(),
    enabled: activeOrgId !== null && canManageAiProviders,
    placeholderData: (prev) => prev,
  });

  const hasAiProvidersError = isErrorProviders || isErrorPolicy || isErrorUsage;
  const aiProvidersError = providersError ?? policyError ?? usageError;
  const handleRetryAiProviders = () => {
    void refetchProviders();
    void refetchPolicy();
    void refetchUsage();
  };

  const selectedProvider = useMemo(
    () => providers.find((p) => p.id === selectedProviderId) ?? null,
    [providers, selectedProviderId],
  );

  const deleteProviderMutation = useMutation({
    mutationFn: (providerId: string) => getApiClient().deleteAiProvider(providerId),
    onSuccess: async () => {
      const removed = deletingProvider;
      setDeletingProvider(null);
      setDeleteError(null);
      setDeleteServerBlocking([]);
      if (removed && selectedProviderId === removed.id) {
        setSelectedProviderId(null);
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.aiProviders.all(activeOrgId) }),
        qc.invalidateQueries({ queryKey: queryKeys.billing.usage(activeOrgId) }),
      ]);
      toast.success(
        removed
          ? `Provedor "${removed.display_name}" removido da organização.`
          : "Provedor removido com sucesso.",
      );
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError) {
        setDeleteServerBlocking(err.details?.blocking_dependencies ?? []);
        setDeleteError(err.message || "Não foi possível remover o provedor de IA.");
      } else {
        setDeleteServerBlocking([]);
        setDeleteError(
          err instanceof Error ? err.message : "Não foi possível remover o provedor de IA.",
        );
      }
    },
  });

  const deleteBlockingDependencies = useMemo<BlockingDependency[]>(() => {
    const map = new Map<string, BlockingDependency>();
    if (deletingProvider?.is_default_provider) {
      const dep: BlockingDependency = {
        id: deletingProvider.id,
        label: `${deletingProvider.display_name} (Provedor padrão da organização)`,
        type: "default_ai_provider",
      };
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    for (const dep of deleteServerBlocking) {
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    return [...map.values()];
  }, [deletingProvider, deleteServerBlocking]);

  const defaultProvider = useMemo(
    () =>
      providers.find((p) => p.is_default_provider) ??
      providers.find((p) => p.status === "active") ??
      null,
    [providers],
  );

  const defaultModelOption = useMemo(() => {
    if (!defaultProvider) return null;
    return (
      defaultProvider.available_models.find((m) => m.id === defaultProvider.default_model_id) ??
      null
    );
  }, [defaultProvider]);

  const providerById = useMemo(() => new Map(providers.map((p) => [p.id, p])), [providers]);

  // KPIs agregados estritamente em inteiros / centavos inteiros (zero float)
  // Orçamento e gasto da organização usam a fonte única de verdade (`getOrganizationUsage`)
  // garantindo 100% de consistência entre `/ai-providers` e `/billing`.
  const summary = useMemo(() => {
    let activeProviders = 0;
    let totalTokens = 0;
    let providersSpendCents = 0;
    let providersBudgetCents = 0;

    for (const p of providers) {
      if (p.status === "active" || p.status === "degraded") {
        activeProviders += 1;
      }
      totalTokens += Math.trunc(p.estimated_tokens_30d);
      providersSpendCents += Math.trunc(p.estimated_spend_cents);
      if (p.status !== "planned_local" && p.status !== "disabled") {
        providersBudgetCents += Math.trunc(p.monthly_budget_cents);
      }
    }

    const totalSpendCents =
      orgUsage !== undefined ? Math.trunc(orgUsage.ai_cost_cents_month) : providersSpendCents;
    const totalBudgetCents =
      orgUsage !== undefined
        ? Math.trunc(orgUsage.ai_budget_cents)
        : session?.activeOrganization
          ? Math.trunc(session.activeOrganization.monthly_ai_budget_cents)
          : providersBudgetCents;

    const remainingBudgetCents = totalBudgetCents - totalSpendCents;
    const budgetTone = getBudgetThresholdTone(totalSpendCents, totalBudgetCents);
    const budgetUsagePct = computeUsagePercentInt(totalSpendCents, totalBudgetCents);

    return {
      activeProviders,
      totalTokens,
      totalSpendCents,
      totalBudgetCents,
      remainingBudgetCents,
      budgetTone,
      budgetUsagePct,
    };
  }, [providers, orgUsage, session?.activeOrganization]);

  const fallbackChainPreview = useMemo(() => {
    if (!fallbackPolicy || fallbackPolicy.ordered_chain.length === 0) return "Sem cadeia definida";
    return fallbackPolicy.ordered_chain
      .map((entry) => {
        const prov = providerById.get(entry.provider_id);
        return prov ? `${prov.display_name} (${entry.model_id})` : entry.model_id;
      })
      .join(" → ");
  }, [fallbackPolicy, providerById]);

  if (!canManageAiProviders) {
    return (
      <AccessDeniedView
        areaLabel="Provedores de IA"
        requiredPermissions={["ai_providers.manage"]}
      />
    );
  }

  return (
    <div className="space-y-5">
      <MobileDesktopHintBanner message="A Central BYOK de Provedores de IA e a cadeia de fallback são otimizadas para tela ≥ 1024 px." />
      <PageHeader
        title="Provedores de IA"
        description={
          session?.activeOrganization
            ? `Governança BYOK de modelos, chaves mascaradas, fallback e tetos financeiros para ${session.activeOrganization.name}.`
            : "Governança BYOK de modelos de IA, múltiplas chaves mascaradas, fallback e limites financeiros por organização."
        }
        actions={
          <VtButton
            variant="primary"
            data-testid="open-configure-provider-btn"
            onClick={() => setAddModalOpen(true)}
          >
            <Plus aria-hidden className="size-4" />
            Configurar provedor
          </VtButton>
        }
      />

      {hasAiProvidersError && (
        <QueryErrorState
          title="Não foi possível carregar os provedores de IA"
          error={aiProvidersError}
          onRetry={handleRetryAiProviders}
          testId="ai-providers-error-state"
        />
      )}

      {/* Banner semântico suave com destaque #6941A5 / #F3EEFB (100% opaco) */}
      <OpaqueSurface
        variant="card"
        data-testid="ai-org-summary-banner"
        className="border-vt-ai/25 bg-vt-surface"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3.5">
            {defaultProvider ? (
              <ProviderLogo
                brandKey={defaultProvider.kind}
                name={defaultProvider.display_name}
                size="lg"
                className="mt-0.5"
              />
            ) : (
              <span className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-vt-ai-bg text-vt-ai">
                <Sparkles aria-hidden className="size-5" />
              </span>
            )}
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-ai">
                  Modelo Padrão da Organização
                </span>
                <span className="text-xs text-vt-muted-text">
                  Métricas e roteamento simulados localmente
                </span>
              </div>
              <p
                data-testid="org-default-model-summary"
                className="font-brand text-lg font-bold tracking-h3 text-vt-graphite"
              >
                {loadingProviders ? (
                  "Carregando modelo padrão…"
                ) : defaultProvider ? (
                  <>
                    {defaultProvider.display_name} ·{" "}
                    <span>{defaultModelOption?.label ?? defaultProvider.default_model_id}</span>
                    <code className="ml-2 rounded-md bg-vt-surface-subtle px-2 py-0.5 font-mono text-xs font-medium text-vt-muted-text">
                      {defaultProvider.default_model_id}
                    </code>
                  </>
                ) : (
                  "Nenhum modelo padrão ativo"
                )}
              </p>
              <p
                data-testid="org-fallback-summary"
                className="flex flex-wrap items-center gap-1.5 text-xs text-vt-muted-text"
              >
                <GitBranch aria-hidden className="size-3.5 text-vt-ai" />
                <strong className="text-vt-graphite">Fallback:</strong>
                {fallbackPolicy?.enabled ? (
                  <span>Ativo · {fallbackChainPreview}</span>
                ) : (
                  <span>Desativado (somente provedor principal)</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 rounded-inner-card border border-vt-ai/20 bg-vt-ai-bg/55 px-4 py-3">
            <div>
              <span className="block text-[11px] font-medium text-vt-ai">
                Consumo estimado (30d · simulado)
              </span>
              <p className="vt-num font-brand text-base font-bold text-vt-graphite">
                {formatTokensCompact(summary.totalTokens)} tokens ·{" "}
                {formatCentsBRL(summary.totalSpendCents)}
              </p>
            </div>
          </div>
        </div>
      </OpaqueSurface>

      {/* 4 Cards KPI 100% opacos (.vt-num) */}
      <section
        aria-label="Indicadores de provedores de IA"
        className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 xl:grid-cols-4"
      >
        <SummaryKpiCard
          testId="kpi-active-ai-providers"
          label="Provedores ativos"
          value={String(summary.activeProviders)}
          caption={`de ${providers.length} provedores catalogados`}
          icon={Cpu}
        />
        <SummaryKpiCard
          testId="kpi-estimated-tokens-30d"
          label="Tokens estimados (30d)"
          value={formatTokensCompact(summary.totalTokens)}
          caption={`${formatTokensExact(summary.totalTokens)} tokens (simulação)`}
          icon={Gauge}
        />
        <SummaryKpiCard
          testId="kpi-estimated-spend-30d"
          label="Custo estimado (30d)"
          value={formatCentsBRL(summary.totalSpendCents)}
          caption="Métricas simuladas em centavos inteiros"
          icon={Coins}
          tone={summary.budgetTone}
        />
        <SummaryKpiCard
          testId="kpi-remaining-budget"
          label="Orçamento mensal restante"
          value={formatCentsBRL(summary.remainingBudgetCents)}
          caption={
            summary.totalBudgetCents > 0
              ? `${summary.budgetUsagePct}% utilizado de ${formatCentsBRL(summary.totalBudgetCents)}`
              : "Defina tetos nos provedores ativos"
          }
          icon={Wallet}
          tone={summary.budgetTone}
        />
      </section>

      {/* Grade de provedores em OpaqueSurface */}
      <section aria-label="Provedores de modelos configuráveis" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
              Provedores de modelos (BYOK)
            </h2>
            <p className="text-xs text-vt-muted-text">
              Gerencie múltiplas chaves mascaradas, modelo padrão e teto financeiro mensal por
              provedor.
            </p>
          </div>
        </div>

        {loadingProviders ? (
          <VtCardsSkeleton count={6} />
        ) : isErrorProviders && providers.length === 0 ? null : providers.length === 0 ? (
          <OpaqueSurface>
            <EmptyState
              icon={Cpu}
              title="Nenhum provedor de IA configurado"
              description="Configure um provedor BYOK para habilitar agentes de IA e políticas de fallback na organização."
              action={
                <VtButton variant="primary" size="sm" onClick={() => setAddModalOpen(true)}>
                  <Plus aria-hidden className="size-3.5" />
                  Configurar provedor
                </VtButton>
              }
            />
          </OpaqueSurface>
        ) : (
          <div
            data-testid="ai-providers-grid"
            className="grid grid-cols-1 gap-[18px] md:grid-cols-2 xl:grid-cols-3"
          >
            {providers.map((provider) => (
              <ProviderCard
                key={provider.id}
                provider={provider}
                onManage={() => setSelectedProviderId(provider.id)}
                onRequestDelete={() => {
                  setDeleteError(null);
                  setDeleteServerBlocking([]);
                  setDeletingProvider(provider);
                }}
              />
            ))}
          </div>
        )}
      </section>

      {/* Política de Fallback & Roteamento */}
      {!loadingPolicy && fallbackPolicy && providers.length > 0 && (
        <FallbackPolicyCard providers={providers} policy={fallbackPolicy} />
      )}

      {/* Drawer lateral 100% opaco para chaves, modelos e limites */}
      <ProviderConfigDrawer
        open={selectedProvider !== null}
        onOpenChange={(next) => {
          if (!next) setSelectedProviderId(null);
        }}
        provider={selectedProvider}
      />

      {/* Modal "+ Configurar provedor" */}
      <AddProviderModal
        open={addModalOpen}
        onOpenChange={setAddModalOpen}
        existingProviders={providers}
        onConfigured={(saved) => setSelectedProviderId(saved.id)}
      />

      {/* Modal 100% opaco de remoção governada de provedor de IA */}
      <ConfirmDeleteModal
        open={deletingProvider !== null}
        onClose={() => {
          setDeletingProvider(null);
          setDeleteError(null);
          setDeleteServerBlocking([]);
        }}
        onConfirm={() => {
          if (!deletingProvider) return;
          deleteProviderMutation.mutate(deletingProvider.id);
        }}
        isPending={deleteProviderMutation.isPending}
        title="Remover provedor de IA"
        description={
          deletingProvider?.is_default_provider
            ? "Defina outro provedor padrão da organização antes de remover este provedor de IA."
            : "Remove este provedor BYOK, suas chaves mascaradas e eventuais referências na cadeia de fallback da organização."
        }
        entityName={deletingProvider?.display_name ?? ""}
        entityCode={deletingProvider?.default_model_id}
        blockingDependencies={deleteBlockingDependencies}
        errorMessage={deleteError}
        confirmLabel="Remover provedor"
      />
    </div>
  );
}

function SummaryKpiCard({
  testId,
  label,
  value,
  caption,
  icon: Icon,
  tone = "ok",
}: {
  testId: string;
  label: string;
  value: string;
  caption: string;
  icon: typeof Cpu;
  tone?: "ok" | "warning" | "danger";
}) {
  return (
    <OpaqueSurface
      variant="card"
      data-testid={testId}
      className={cn(
        "flex flex-col px-4 py-3.5 sm:px-5 sm:py-4",
        tone === "danger"
          ? "border-vt-danger/35"
          : tone === "warning"
            ? "border-vt-warning/35"
            : undefined,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold leading-snug text-vt-muted-text">{label}</span>
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]",
            tone === "danger"
              ? "bg-vt-danger-bg text-vt-danger"
              : tone === "warning"
                ? "bg-vt-warning-bg text-vt-warning"
                : "bg-vt-surface-hover text-vt-muted-text",
          )}
        >
          <Icon aria-hidden className="size-4" />
        </span>
      </div>
      <p
        className={cn(
          "vt-num mt-2 font-brand text-[26px] font-bold leading-none tracking-metric",
          tone === "danger"
            ? "text-vt-danger"
            : tone === "warning"
              ? "text-vt-warning"
              : "text-vt-graphite",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-vt-muted-text">{caption}</p>
    </OpaqueSurface>
  );
}

function ProviderCard({
  provider,
  onManage,
  onRequestDelete,
}: {
  provider: AiProviderConfig;
  onManage: () => void;
  onRequestDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isPlanned = provider.status === "planned_local" || provider.kind === "local_self_hosted";
  const activeKeys = provider.keys.filter((k) => k.status === "active").length;
  const revokedKeys = provider.keys.filter((k) => k.status === "revoked").length;
  const defaultModel = provider.available_models.find((m) => m.id === provider.default_model_id);
  const spendPct = computeUsagePercentInt(
    provider.estimated_spend_cents,
    provider.monthly_budget_cents,
  );
  const budgetTone = getBudgetThresholdTone(
    provider.estimated_spend_cents,
    provider.monthly_budget_cents,
  );

  return (
    <OpaqueSurface
      variant="card"
      interactive
      data-testid={`ai-provider-card-${provider.kind}`}
      className={cn(
        "flex flex-col justify-between gap-4",
        provider.is_default_provider && "border-vt-ai/35",
      )}
    >
      <div className="space-y-3.5">
        {/* Topo: logotipo do provedor + nome + subtítulo */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <ProviderLogo
              brandKey={provider.kind}
              name={provider.display_name}
              size="md"
              className="mt-0.5"
            />
            <div className="min-w-0">
              <h3 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
                {provider.display_name}
              </h3>
              <p className="mt-0.5 line-clamp-2 text-xs text-vt-muted-text">
                {AI_PROVIDER_KIND_SUBTITLES[provider.kind]}
              </p>
            </div>
          </div>
          <GlassPopover
            open={menuOpen}
            onOpenChange={setMenuOpen}
            align="end"
            ariaLabel={`Mais ações de ${provider.display_name}`}
            className="min-w-[192px]"
            trigger={
              <VtButton
                size="icon"
                variant="ghost"
                data-testid={`provider-actions-menu-${provider.kind}`}
                aria-label={`Mais ações de ${provider.display_name}`}
                className="size-8 shrink-0 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
              >
                <MoreHorizontal aria-hidden className="size-4" />
              </VtButton>
            }
          >
            <div
              role="menu"
              aria-label={`Ações de ${provider.display_name}`}
              className="flex flex-col gap-0.5"
            >
              <button
                type="button"
                role="menuitem"
                data-testid={`delete-provider-action-${provider.kind}`}
                onClick={() => {
                  setMenuOpen(false);
                  onRequestDelete();
                }}
                className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg"
              >
                <Trash2 aria-hidden className="size-3.5 shrink-0" />
                <span>Remover provedor</span>
              </button>
            </div>
          </GlassPopover>
        </div>

        {/* Status e Padrão da organização */}
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge kind="ai_provider_status" value={provider.status} />
          {provider.is_default_provider && (
            <span
              data-testid={`provider-default-badge-${provider.kind}`}
              className="inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-xs font-semibold text-vt-ai"
            >
              <Sparkles aria-hidden className="size-3" />
              Padrão da org
            </span>
          )}
        </div>

        {/* Modelo padrão e latência */}
        <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-vt-muted-text">Modelo selecionado</span>
            {provider.latency_p50_ms !== null && (
              <span className="vt-num inline-flex items-center gap-1 text-[11px] text-vt-muted-text">
                <Clock aria-hidden className="size-3" />
                P50 {formatDurationMs(provider.latency_p50_ms)}
              </span>
            )}
          </div>
          <p className="mt-1 truncate font-semibold text-vt-graphite">
            {defaultModel?.label ?? provider.default_model_id}{" "}
            <code className="font-mono text-[11px] font-normal text-vt-muted-text">
              ({provider.default_model_id})
            </code>
          </p>
        </div>

        {/* Barra de consumo vs teto mensal OU banner self-hosted */}
        {isPlanned ? (
          <div
            data-testid="local-provider-planned-banner"
            className="rounded-inner-card border border-dashed border-vt-border-control bg-vt-surface-subtle px-3.5 py-3 text-xs text-vt-muted-text"
          >
            <p className="font-semibold text-vt-graphite">
              Suporte planejado · Self-hosted (vLLM / Ollama)
            </p>
            <p className="mt-0.5 leading-relaxed">
              Inferência privada em rede interna do cliente sem saída de dados para nuvem pública.
              Compatível com a API OpenAI na fase de backend.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-vt-muted-text">Consumo vs. teto mensal</span>
              <span
                className={cn(
                  "vt-num font-semibold",
                  budgetTone === "danger"
                    ? "text-vt-danger"
                    : budgetTone === "warning"
                      ? "text-vt-warning"
                      : "text-vt-graphite",
                )}
              >
                {formatCentsBRL(provider.estimated_spend_cents)} /{" "}
                {formatCentsBRL(provider.monthly_budget_cents)} ({spendPct}%)
              </span>
            </div>

            <div className="h-2 overflow-hidden rounded-pill bg-vt-surface-hover">
              <div
                className={cn(
                  "h-full rounded-pill transition-[width] duration-300",
                  budgetTone === "danger"
                    ? "bg-vt-danger"
                    : budgetTone === "warning"
                      ? "bg-vt-warning"
                      : "bg-vt-graphite",
                )}
                style={{ width: `${Math.min(100, spendPct)}%` }}
              />
            </div>

            {budgetTone !== "ok" && (
              <div
                data-testid={`provider-budget-alert-${provider.kind}`}
                className={cn(
                  "flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-[11px] font-semibold",
                  budgetTone === "danger"
                    ? "bg-vt-danger-bg text-vt-danger"
                    : "bg-vt-warning-bg text-vt-warning",
                )}
              >
                <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
                {budgetTone === "danger"
                  ? "Teto mensal atingido (100%)"
                  : `Alerta de orçamento (${spendPct}% do teto mensal)`}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rodapé: chaves ativas + botão gerenciar */}
      <div className="flex items-center justify-between gap-2 border-t border-vt-border-subtle pt-3.5">
        <div className="flex items-center gap-1.5 text-xs text-vt-muted-text">
          <KeyRound aria-hidden className="size-3.5" />
          <span className="vt-num font-medium text-vt-graphite">
            {isPlanned
              ? "Sem chave necessária"
              : `${activeKeys} ${activeKeys === 1 ? "chave ativa" : "chaves ativas"}`}
          </span>
          {revokedKeys > 0 && (
            <span className="vt-num text-[11px] text-vt-muted-text">
              · {revokedKeys} revogada{revokedKeys > 1 ? "s" : ""}
            </span>
          )}
        </div>

        <VtButton
          size="sm"
          variant="secondary"
          data-testid={`manage-provider-btn-${provider.kind}`}
          onClick={onManage}
        >
          <SlidersHorizontal aria-hidden className="size-3.5" />
          Gerenciar chaves e modelos
        </VtButton>
      </div>
    </OpaqueSurface>
  );
}
