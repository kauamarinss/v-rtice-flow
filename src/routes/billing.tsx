import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  FileCheck2,
  ShieldCheck,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { CapacityRevisionModal } from "@/components/vt/billing/CapacityRevisionModal";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId, useOptionalSession } from "@/components/vt/session";
import { VtCardsSkeleton, VtTableSkeleton } from "@/components/vt/Skeletons";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import {
  computeUsagePercentInt,
  formatTokensCompact,
  getBudgetThresholdTone,
  type BudgetThresholdTone,
} from "@/lib/ai";
import { formatCentsBRL, formatDateTime, largestRemainderPercentages } from "@/lib/format";
import { AI_BILLING_MODE_LABELS, ENABLED_MODULE_LABELS } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { CapacityRevisionRequestStatus, OrganizationEntitlements } from "@/types/verticeApi";

export const Route = createFileRoute("/billing")({
  head: () => ({
    meta: [
      { title: "Uso e cotas — Vértice" },
      {
        name: "description",
        content:
          "Telemetria de consumo operacional, cotas contratadas, controle técnico de IA (BYOK) e solicitações de ampliação de capacidade.",
      },
      { property: "og:title", content: "Uso e cotas — Vértice" },
      {
        property: "og:description",
        content:
          "Acompanhamento de execuções, agentes ativos, fluxos ativos, consumo técnico de IA e módulos habilitados.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BillingRoute,
});

function BillingRoute() {
  return <BillingPage />;
}

const nf = new Intl.NumberFormat("pt-BR");

const BAR_FILL_CLASS: Record<BudgetThresholdTone, string> = {
  ok: "bg-vt-chart-primary",
  warning: "bg-vt-warning",
  danger: "bg-vt-danger",
};

const TONE_BADGE_CLASS: Record<BudgetThresholdTone, string> = {
  ok: "bg-vt-surface-hover text-vt-graphite",
  warning: "bg-vt-warning-bg text-vt-warning",
  danger: "bg-vt-danger-bg text-vt-danger",
};

const REVISION_STATUS_META: Record<
  CapacityRevisionRequestStatus,
  { label: string; badgeClass: string; icon: LucideIcon }
> = {
  requested: {
    label: "Solicitado",
    badgeClass: "bg-vt-info-bg text-vt-info",
    icon: Clock,
  },
  in_review: {
    label: "Em análise",
    badgeClass: "bg-vt-warning-bg text-vt-warning",
    icon: Clock,
  },
  applied: {
    label: "Aplicado",
    badgeClass: "bg-vt-success-bg text-vt-success",
    icon: CheckCircle2,
  },
};

function QuotaProgressCard({
  testId,
  title,
  icon: Icon,
  usedLabel,
  limitLabel,
  subLabel,
  used,
  limit,
}: {
  testId: string;
  title: string;
  icon: LucideIcon;
  usedLabel: string;
  limitLabel: string;
  subLabel?: string;
  used: number;
  limit: number;
}) {
  const pct = computeUsagePercentInt(used, limit);
  const clampedPct = Math.min(100, pct);
  const tone = getBudgetThresholdTone(used, limit);

  return (
    <OpaqueSurface
      data-testid={testId}
      data-threshold-tone={tone}
      className="col-span-12 flex flex-col px-4 py-3.5 sm:px-5 sm:py-4 md:col-span-6 xl:col-span-3"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold leading-snug text-vt-muted-text">
          <Icon aria-hidden className="size-4 shrink-0 text-vt-graphite" />
          {title}
        </span>
        <span
          className={cn(
            "vt-num inline-flex shrink-0 items-center gap-1 rounded-pill px-2 py-0.5 text-xs font-semibold",
            TONE_BADGE_CLASS[tone],
          )}
        >
          {tone !== "ok" && <AlertTriangle aria-hidden className="size-3" />}
          {pct}%
        </span>
      </div>

      <p className="vt-num mt-2 text-[26px] font-bold leading-none text-vt-graphite">{usedLabel}</p>
      <p className="vt-num mt-1 text-xs text-vt-muted-text">de {limitLabel}</p>
      {subLabel && <p className="vt-num mt-0.5 text-xs text-vt-muted-text">{subLabel}</p>}

      <div className="mt-auto space-y-1.5 pt-3">
        <div
          role="progressbar"
          aria-label={title}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-pill bg-vt-surface-hover"
        >
          <div
            className={cn(
              "h-full rounded-pill transition-[width] duration-300 ease-vt-fluid",
              BAR_FILL_CLASS[tone],
            )}
            style={{ width: `${clampedPct}%` }}
          />
        </div>
        {tone === "danger" ? (
          <p className="text-xs font-semibold text-vt-danger">
            Limite atingido — solicite ampliação de capacidade.
          </p>
        ) : tone === "warning" ? (
          <p className="text-xs font-semibold text-vt-warning">
            Consumo acima de 80% da cota do ciclo atual.
          </p>
        ) : (
          <p className="text-xs text-vt-muted-text">Dentro da faixa saudável contratada.</p>
        )}
      </div>
    </OpaqueSurface>
  );
}

export function BillingPage() {
  const session = useOptionalSession();
  const perms = usePermissions();
  const canViewBilling = perms.can("billing.view");
  const activeOrgId = useActiveOrgId();
  const [revisionModalOpen, setRevisionModalOpen] = useState(false);

  const {
    data: usage,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.billing.usage(activeOrgId),
    queryFn: () => getApiClient().getOrganizationUsage(),
    enabled: activeOrgId !== null && canViewBilling,
    placeholderData: (prev) => prev,
  });

  const deptPercentages = useMemo(() => {
    if (!usage) return [];
    return largestRemainderPercentages(usage.by_department.map((d) => d.runs));
  }, [usage]);

  const effectiveEntitlements: OrganizationEntitlements | null = useMemo(() => {
    if (!usage) return null;
    if (usage.entitlements) return usage.entitlements;
    return {
      contract_label: "Operação Personalizada",
      monthly_run_limit: usage.runs_limit,
      max_active_agents: usage.agents_limit ?? 10,
      max_active_flows: usage.workflows_limit,
      ai_billing_mode: "byok",
      monthly_ai_budget_cents: usage.ai_budget_cents,
      enabled_modules: ["core_governance"],
      updated_at: new Date().toISOString(),
    };
  }, [usage]);

  const capacityRequests = usage?.capacity_revision_requests ?? [];

  if (!canViewBilling) {
    return <AccessDeniedView areaLabel="Uso e cotas" requiredPermissions={["billing.view"]} />;
  }

  return (
    <div data-testid="billing-page" className="space-y-5">
      <MobileDesktopHintBanner message="Os painéis de cotas, consumo por departamento e módulos contratados são otimizados para tela ≥ 1024 px." />
      <PageHeader
        title="Uso e cotas"
        description={
          usage
            ? `Ciclo ${usage.billing_cycle_label} · Telemetria de consumo operacional, módulos habilitados e controle técnico de IA.`
            : "Acompanhamento de consumo operacional, cotas contratadas e controle técnico de IA."
        }
      />

      {isError && usage && (
        <QueryErrorState
          title="Não foi possível atualizar os dados de uso e cotas"
          error={error}
          onRetry={() => {
            void refetch();
          }}
          testId="billing-error-state"
        />
      )}

      {isLoading && !usage ? (
        <div className="space-y-6">
          <VtCardsSkeleton count={4} columnsClassName="grid-cols-1 md:grid-cols-2 xl:grid-cols-4" />
          <VtTableSkeleton rows={4} columns={4} />
        </div>
      ) : isError && !usage ? (
        <QueryErrorState
          title="Não foi possível carregar os dados de uso e cotas"
          error={error}
          onRetry={() => {
            void refetch();
          }}
          testId="billing-error-state"
        />
      ) : !usage || !effectiveEntitlements ? (
        <OpaqueSurface>
          <EmptyState
            icon={Activity}
            title="Nenhum dado de consumo disponível"
            description="Ainda não há telemetria registrada para o ciclo atual desta organização."
          />
        </OpaqueSurface>
      ) : (
        <>
          {/* Bloco 1 — Resumo do Contrato Ativo (Somente Leitura) + Único CTA Primário */}
          <OpaqueSurface data-testid="billing-contract-summary" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="billing-contract-label"
                    className="inline-flex items-center gap-1.5 rounded-pill bg-vt-orange-mist px-3 py-1 text-xs font-bold text-vt-orange-deep"
                  >
                    <ShieldCheck aria-hidden className="size-3.5" />
                    {effectiveEntitlements.contract_label}
                  </span>
                  {effectiveEntitlements.external_contract_ref && (
                    <span
                      data-testid="billing-contract-ref"
                      className="rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 font-mono text-xs font-medium text-vt-muted-text"
                    >
                      Ref. {effectiveEntitlements.external_contract_ref}
                    </span>
                  )}
                  <span
                    data-testid="billing-unlimited-users-badge"
                    className="inline-flex items-center gap-1.5 rounded-pill bg-vt-success-bg px-3 py-1 text-xs font-semibold text-vt-success"
                  >
                    <Users aria-hidden className="size-3.5" />
                    Usuários ilimitados · Sem licença por assento
                  </span>
                </div>

                <p className="text-sm text-vt-muted-text">
                  As condições comerciais são gerenciadas externamente pelo seu executivo de contas.
                  Aqui você acompanha os limites técnicos habilitados para{" "}
                  <strong className="font-semibold text-vt-graphite">
                    {session?.activeOrganization?.name ?? "sua organização"}
                  </strong>{" "}
                  ({nf.format(usage.active_members)} colaboradores ativos no momento).
                </p>
              </div>

              <VtButton
                variant="primary"
                data-testid="open-capacity-revision-cta"
                onClick={() => setRevisionModalOpen(true)}
              >
                Solicitar ampliação de capacidade
                <ArrowUpRight aria-hidden className="size-4" />
              </VtButton>
            </div>

            <div className="border-t border-vt-border-subtle pt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                Módulos habilitados no ambiente ({effectiveEntitlements.enabled_modules.length})
              </p>
              <div
                data-testid="billing-enabled-modules"
                className="flex flex-wrap items-center gap-2"
              >
                {effectiveEntitlements.enabled_modules.map((mod) => (
                  <span
                    key={mod}
                    data-testid={`billing-module-badge-${mod}`}
                    className="inline-flex items-center gap-1.5 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-3 py-1 text-xs font-medium text-vt-graphite"
                  >
                    <CheckCircle2 aria-hidden className="size-3.5 text-vt-success" />
                    {ENABLED_MODULE_LABELS[mod]}
                  </span>
                ))}
              </div>
            </div>
          </OpaqueSurface>

          {/* Bloco 2 — Medidores de Capacidade no Ciclo (4 KPIs .vt-num) */}
          <div className="grid grid-cols-12 gap-4">
            <QuotaProgressCard
              testId="billing-card-runs"
              title="Execuções no ciclo"
              icon={Activity}
              usedLabel={nf.format(usage.runs_used)}
              limitLabel={`${nf.format(usage.runs_limit)} execuções`}
              subLabel={`Ciclo ${usage.billing_cycle_label}`}
              used={usage.runs_used}
              limit={usage.runs_limit}
            />
            <QuotaProgressCard
              testId="billing-card-agents"
              title="Agentes de IA ativos"
              icon={Bot}
              usedLabel={nf.format(usage.active_agents ?? 0)}
              limitLabel={`${nf.format(usage.agents_limit ?? effectiveEntitlements.max_active_agents)} agentes`}
              subLabel="Especialistas e coordenadores"
              used={usage.active_agents ?? 0}
              limit={usage.agents_limit ?? effectiveEntitlements.max_active_agents}
            />
            <QuotaProgressCard
              testId="billing-card-workflows"
              title="Fluxos ativos"
              icon={Workflow}
              usedLabel={nf.format(usage.active_workflows)}
              limitLabel={`${nf.format(usage.workflows_limit)} fluxos`}
              subLabel="Em Modo sombra ou Publicados"
              used={usage.active_workflows}
              limit={usage.workflows_limit}
            />
            <QuotaProgressCard
              testId="billing-card-ai-budget"
              title="Orçamento técnico de IA"
              icon={Cpu}
              usedLabel={formatCentsBRL(usage.ai_spend_cents)}
              limitLabel={formatCentsBRL(usage.ai_budget_cents)}
              subLabel={`${formatTokensCompact(usage.ai_tokens_used)} tokens · ${AI_BILLING_MODE_LABELS[effectiveEntitlements.ai_billing_mode]}`}
              used={usage.ai_spend_cents}
              limit={usage.ai_budget_cents}
            />
          </div>

          {/* Bloco 3 — Consumo por Departamento e por Colaborador */}
          <div className="grid grid-cols-12 gap-4">
            {/* Consumo por departamento */}
            <OpaqueSurface
              data-testid="billing-by-department"
              className="col-span-12 space-y-4 xl:col-span-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 aria-hidden className="size-4 text-vt-muted-text" />
                  <h2 className="font-brand text-base font-bold text-vt-graphite">
                    Consumo por departamento
                  </h2>
                </div>
                <span className="vt-num text-xs text-vt-muted-text">
                  IA técnica: {formatCentsBRL(usage.ai_spend_cents)}
                </span>
              </div>

              <div className="space-y-3">
                {usage.by_department.map((dept, idx) => {
                  const pct = deptPercentages[idx] ?? 0;
                  return (
                    <div
                      key={dept.department_name}
                      className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-vt-graphite">
                          {dept.department_name}
                        </span>
                        <div className="vt-num flex items-center gap-3 text-xs">
                          <span className="text-vt-muted-text">
                            {nf.format(dept.runs)} execuções ({pct}%)
                          </span>
                          <span className="font-semibold text-vt-graphite">
                            {formatCentsBRL(dept.ai_spend_cents)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-pill bg-vt-surface-hover">
                        <div
                          className="h-full rounded-pill bg-vt-chart-primary"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </OpaqueSurface>

            {/* Consumo e decisões por colaborador */}
            <OpaqueSurface
              variant="table"
              data-testid="billing-by-user"
              className="col-span-12 xl:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle px-6 py-4">
                <div>
                  <h2 className="font-brand text-base font-bold text-vt-graphite">
                    Consumo e decisões por colaborador
                  </h2>
                  <p className="mt-0.5 text-xs text-vt-muted-text">
                    Execuções disparadas, decisões humanas registradas e consumo técnico de IA
                    (BYOK) atribuído no ciclo.
                  </p>
                </div>
                <span className="vt-num rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
                  {usage.by_user.length} colaboradores
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="text-left text-xs text-vt-muted-text">
                    <tr className="h-10 border-b border-vt-border-subtle">
                      <th className="px-6 font-medium">Colaborador</th>
                      <th className="text-right font-medium">Execuções disparadas</th>
                      <th className="text-right font-medium">Decisões humanas</th>
                      <th className="px-6 text-right font-medium">Consumo técnico IA</th>
                    </tr>
                  </thead>
                  <tbody className="vt-num">
                    {usage.by_user.map((row) => (
                      <tr
                        key={row.member_name}
                        className="h-12 border-t border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-subtle/60"
                      >
                        <td className="px-6 font-semibold text-vt-graphite">{row.member_name}</td>
                        <td className="text-right text-vt-graphite">
                          {nf.format(row.runs_triggered)}
                        </td>
                        <td className="text-right text-vt-graphite">
                          {nf.format(row.approvals_decided)}
                        </td>
                        <td className="px-6 text-right font-semibold text-vt-graphite">
                          {formatCentsBRL(row.ai_spend_cents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </OpaqueSurface>
          </div>

          {/* Bloco 4 — Histórico de Solicitações de Capacidade */}
          <OpaqueSurface variant="table" data-testid="billing-capacity-requests">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle px-6 py-4">
              <div className="flex items-center gap-2">
                <FileCheck2 aria-hidden className="size-4 text-vt-muted-text" />
                <div>
                  <h2 className="font-brand text-base font-bold text-vt-graphite">
                    Histórico de solicitações de capacidade
                  </h2>
                  <p className="text-xs text-vt-muted-text">
                    Acompanhe pedidos de ampliação de execuções, agentes, fluxos ou módulos
                    encaminhados ao atendimento comercial.
                  </p>
                </div>
              </div>
              <span className="vt-num rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
                {capacityRequests.length}{" "}
                {capacityRequests.length === 1 ? "solicitação" : "solicitações"}
              </span>
            </div>

            {capacityRequests.length === 0 ? (
              <EmptyState
                icon={FileCheck2}
                title="Nenhuma solicitação de ampliação registrada"
                description="Quando sua operação precisar de mais execuções, agentes, fluxos ou módulos avançados, envie um pedido pelo botão acima."
                action={
                  <VtButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setRevisionModalOpen(true)}
                  >
                    Solicitar ampliação de capacidade
                  </VtButton>
                }
              />
            ) : (
              <div className="divide-y divide-vt-border-subtle bg-vt-surface">
                {capacityRequests.map((req) => {
                  const statusMeta = REVISION_STATUS_META[req.status];
                  const StatusIcon = statusMeta.icon;
                  return (
                    <div
                      key={req.id}
                      data-testid={`capacity-request-row-${req.id}`}
                      className="flex flex-wrap items-start justify-between gap-4 px-6 py-4 hover:bg-vt-surface-subtle/50"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-vt-muted-text">
                            {req.id}
                          </span>
                          <span className="vt-num text-xs text-vt-muted-text">
                            {formatDateTime(req.created_at)}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-vt-graphite">{req.notes}</p>
                        <div className="vt-num flex flex-wrap items-center gap-2 text-xs text-vt-muted-text">
                          {req.requested_monthly_runs !== undefined && (
                            <span className="rounded-md bg-vt-surface-subtle px-2 py-0.5 font-medium text-vt-graphite">
                              Execuções: {nf.format(req.requested_monthly_runs)}/mês
                            </span>
                          )}
                          {req.requested_max_agents !== undefined && (
                            <span className="rounded-md bg-vt-surface-subtle px-2 py-0.5 font-medium text-vt-graphite">
                              Agentes: {nf.format(req.requested_max_agents)}
                            </span>
                          )}
                          {req.requested_max_flows !== undefined && (
                            <span className="rounded-md bg-vt-surface-subtle px-2 py-0.5 font-medium text-vt-graphite">
                              Fluxos: {nf.format(req.requested_max_flows)}
                            </span>
                          )}
                          {req.requested_modules?.map((mod) => (
                            <span
                              key={mod}
                              className="rounded-md bg-vt-orange-mist/60 px-2 py-0.5 font-medium text-vt-orange-deep"
                            >
                              + {ENABLED_MODULE_LABELS[mod]}
                            </span>
                          ))}
                        </div>
                      </div>

                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-semibold",
                          statusMeta.badgeClass,
                        )}
                      >
                        <StatusIcon aria-hidden className="size-3.5" />
                        {statusMeta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </OpaqueSurface>

          <CapacityRevisionModal
            open={revisionModalOpen}
            onOpenChange={setRevisionModalOpen}
            entitlements={effectiveEntitlements}
          />
        </>
      )}
    </div>
  );
}
