import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  FlaskConical,
  Receipt,
  Sparkles,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { PlanComparisonModal } from "@/components/vt/billing/PlanComparisonModal";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { PageHeader } from "@/components/vt/PageHeader";
import { usePermissions } from "@/components/vt/permissions";
import { useOptionalSession } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import {
  computeUsagePercentInt,
  formatTokensCompact,
  getBudgetThresholdTone,
  type BudgetThresholdTone,
} from "@/lib/ai";
import {
  PLAN_TIER_ORDER,
  PLAN_TIER_SPECS,
  computeSimulatedRoiBreakdown,
} from "@/lib/billing";
import {
  formatCentsBRL,
  formatTenths,
  largestRemainderPercentages,
} from "@/lib/format";
import { ORGANIZATION_PLAN_LABELS } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type { OrganizationPlan } from "@/types/verticeApi";

export const Route = createFileRoute("/billing")({
  head: () => ({
    meta: [
      { title: "Consumo e plano — Vértice" },
      {
        name: "description",
        content:
          "Acompanhamento de consumo de execuções, orçamento de IA por departamento e colaborador, ROI simulado e planos corporativos.",
      },
      { property: "og:title", content: "Consumo e plano — Vértice" },
      {
        property: "og:description",
        content: "Cotas operacionais, custos estimados de IA em centavos inteiros e comparação de planos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BillingPage,
});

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
      className="col-span-12 flex flex-col justify-between gap-3 md:col-span-6 xl:col-span-3"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-vt-muted-text">
          <Icon aria-hidden className="size-4 text-vt-graphite" />
          {title}
        </span>
        <span
          className={cn(
            "vt-num inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-semibold",
            TONE_BADGE_CLASS[tone],
          )}
        >
          {tone !== "ok" && <AlertTriangle aria-hidden className="size-3" />}
          {pct}%
        </span>
      </div>

      <div>
        <p className="vt-num text-[26px] font-bold leading-tight text-vt-graphite">{usedLabel}</p>
        <p className="vt-num mt-0.5 text-xs text-vt-muted-text">de {limitLabel}</p>
        {subLabel && <p className="vt-num mt-1 text-[11px] text-vt-muted-text">{subLabel}</p>}
      </div>

      <div className="space-y-1.5">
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
          <p className="text-[11px] font-semibold text-vt-danger">
            Cota atingida ou excedida — avalie ampliar o plano.
          </p>
        ) : tone === "warning" ? (
          <p className="text-[11px] font-semibold text-vt-warning">
            Consumo acima de 80% da cota do ciclo atual.
          </p>
        ) : (
          <p className="text-[11px] text-vt-muted-text">Dentro da faixa saudável do plano.</p>
        )}
      </div>
    </OpaqueSurface>
  );
}

export function BillingPage() {
  const session = useOptionalSession();
  const perms = usePermissions();
  const canViewBilling = perms.can("billing.view");
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planModalTarget, setPlanModalTarget] = useState<OrganizationPlan | null>(null);

  const { data: usage, isLoading } = useQuery({
    queryKey: ["billing-usage", activeOrgId],
    queryFn: () => getApiClient().getOrganizationUsage(),
    enabled: canViewBilling,
    placeholderData: (prev) => prev,
  });

  const openPlanModal = (target: OrganizationPlan | null = null) => {
    setPlanModalTarget(target);
    setPlanModalOpen(true);
  };

  const deptPercentages = useMemo(() => {
    if (!usage) return [];
    return largestRemainderPercentages(usage.by_department.map((d) => d.runs));
  }, [usage]);

  const roi = useMemo(() => {
    if (!usage) return null;
    const totalApprovalsDecided = usage.by_user.reduce((acc, u) => acc + u.approvals_decided, 0);
    return computeSimulatedRoiBreakdown(
      usage.runs_used,
      totalApprovalsDecided,
      usage.ai_spend_cents,
    );
  }, [usage]);

  const activePlanLabel = usage ? ORGANIZATION_PLAN_LABELS[usage.plan] : "—";

  if (!canViewBilling) {
    return (
      <AccessDeniedView
        areaLabel="Consumo e plano"
        requiredPermissions={["billing.view"]}
      />
    );
  }

  return (
    <div data-testid="billing-page" className="space-y-6">
      <PageHeader
        title="Consumo e plano"
        description={
          usage
            ? `Ciclo demonstrativo ${usage.billing_cycle_label} · limites, custos de IA e assinatura da organização.`
            : "Acompanhamento de consumo de execuções, custos estimados de IA e limites do plano."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {usage && (
              <span
                data-testid="billing-active-plan-badge"
                className="inline-flex items-center gap-1.5 rounded-pill bg-vt-orange-mist px-3 py-1 text-xs font-bold text-vt-orange-deep"
              >
                <Sparkles aria-hidden className="size-3.5" />
                Plano {activePlanLabel}
              </span>
            )}
            {isMockMode && (
              <span
                data-testid="billing-prototype-badge"
                className="inline-flex items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-3 py-1 text-xs font-semibold text-vt-warning"
              >
                <FlaskConical aria-hidden className="size-3.5" />
                Modo Protótipo (Mocks Locais)
              </span>
            )}
            <VtButton
              variant="primary"
              data-testid="open-plan-modal-cta"
              onClick={() => openPlanModal(null)}
              disabled={!usage}
            >
              <CreditCard aria-hidden className="size-4" />
              Simular troca de plano
            </VtButton>
          </div>
        }
      />

      {isLoading || !usage || !roi ? (
        <p className="text-sm text-vt-muted-text">Carregando consumo e assinatura…</p>
      ) : (
        <>
          {/* 4 Cards Opacos com Barras de Progresso */}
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
              testId="billing-card-ai-budget"
              title="Orçamento de IA estimado"
              icon={Bot}
              usedLabel={formatCentsBRL(usage.ai_spend_cents)}
              limitLabel={formatCentsBRL(usage.ai_budget_cents)}
              subLabel={`${formatTokensCompact(usage.ai_tokens_used)} tokens estimados`}
              used={usage.ai_spend_cents}
              limit={usage.ai_budget_cents}
            />
            <QuotaProgressCard
              testId="billing-card-members"
              title="Colaboradores ativos"
              icon={Users}
              usedLabel={nf.format(usage.active_members)}
              limitLabel={`${nf.format(usage.members_limit)} assentos`}
              subLabel="Usuários com acesso ativo"
              used={usage.active_members}
              limit={usage.members_limit}
            />
            <QuotaProgressCard
              testId="billing-card-workflows"
              title="Automações ativas"
              icon={Workflow}
              usedLabel={nf.format(usage.active_workflows)}
              limitLabel={`${nf.format(usage.workflows_limit)} automações`}
              subLabel="Em Modo sombra ou Publicadas"
              used={usage.active_workflows}
              limit={usage.workflows_limit}
            />
          </div>

          {/* Consumo por Departamento + ROI Simulado */}
          <div className="grid grid-cols-12 gap-4">
            {/* Consumo por departamento */}
            <OpaqueSurface
              data-testid="billing-by-department"
              className="col-span-12 space-y-4 xl:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 aria-hidden className="size-4 text-vt-muted-text" />
                  <h2 className="font-brand text-base font-bold text-vt-graphite">
                    Consumo por departamento
                  </h2>
                </div>
                <span className="vt-num text-xs text-vt-muted-text">
                  Total IA: {formatCentsBRL(usage.ai_spend_cents)}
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

            {/* Resumo explicativo de ROI simulado (UI-HONESTY-01) */}
            <OpaqueSurface
              data-testid="billing-simulated-roi"
              className="col-span-12 flex flex-col justify-between gap-4 xl:col-span-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock aria-hidden className="size-4 text-vt-orange-deep" />
                    <h2 className="font-brand text-base font-bold text-vt-graphite">
                      ROI operacional simulado
                    </h2>
                  </div>
                  <span className="rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                    Simulação
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-vt-muted-text">
                  Decomposição transparente que separa o{" "}
                  <strong className="font-semibold text-vt-graphite">baseline manual</strong> do{" "}
                  <strong className="font-semibold text-vt-graphite">
                    tempo humano residual de governança
                  </strong>{" "}
                  (supervisão, aprovações e auditorias).
                </p>

                <dl className="space-y-2.5 pt-1 text-xs">
                  <div className="flex items-center justify-between rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2">
                    <dt className="text-vt-muted-text">Baseline manual (12 min/execução)</dt>
                    <dd className="vt-num font-semibold text-vt-graphite">
                      {formatTenths(roi.manualBaselineHoursTenths)} h
                    </dd>
                  </div>
                  <div className="flex items-center justify-between rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2">
                    <dt className="text-vt-muted-text">
                      Tempo humano residual (supervisão + aprovações)
                    </dt>
                    <dd className="vt-num font-semibold text-vt-warning">
                      −{formatTenths(roi.residualHumanHoursTenths)} h
                    </dd>
                  </div>
                  <div className="flex items-center justify-between rounded-control border border-vt-border-subtle bg-vt-orange-mist/40 px-3 py-2.5">
                    <dt className="font-semibold text-vt-graphite">
                      Horas líquidas estimadas liberadas
                    </dt>
                    <dd className="vt-num text-sm font-bold text-vt-orange-deep">
                      {formatTenths(roi.netHoursTenths)} h
                    </dd>
                  </div>
                  <div className="flex items-center justify-between px-1 pt-1">
                    <dt className="text-vt-muted-text">
                      Valor simulado ({formatCentsBRL(roi.assumedHourlyRateCents)}/h) menos IA
                    </dt>
                    <dd className="vt-num font-bold text-vt-success">
                      {formatCentsBRL(roi.simulatedNetBalanceCents)}
                    </dd>
                  </div>
                </dl>
              </div>

              <p className="rounded-control border border-dashed border-vt-border bg-vt-surface-subtle px-3 py-2 text-[11px] leading-relaxed text-vt-muted-text">
                Premissas demonstrativas locais ({formatCentsBRL(roi.assumedHourlyRateCents)}/h
                técnica, 12 min/execução e reserva de governança). Não constitui economia contábil
                homologada pelo servidor.
              </p>
            </OpaqueSurface>
          </div>

          {/* Consumo e decisões por colaborador */}
          <OpaqueSurface variant="table" data-testid="billing-by-user">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle px-6 py-4">
              <div>
                <h2 className="font-brand text-base font-bold text-vt-graphite">
                  Consumo e decisões por colaborador
                </h2>
                <p className="mt-0.5 text-xs text-vt-muted-text">
                  Distribuição demonstrativa de execuções disparadas, aprovações decididas e custo
                  de IA atribuído em centavos inteiros.
                </p>
              </div>
              <span className="vt-num rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
                {usage.by_user.length} colaboradores
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-vt-muted-text">
                  <tr className="h-10 border-b border-vt-border-subtle">
                    <th className="px-6 font-medium">Colaborador</th>
                    <th className="text-right font-medium">Execuções acionadas</th>
                    <th className="text-right font-medium">Aprovações decididas</th>
                    <th className="px-6 text-right font-medium">Custo IA estimado</th>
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

          {/* Planos e assinatura */}
          <section data-testid="billing-plans-section" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-brand text-lg font-bold text-vt-graphite">
                  Planos e assinatura
                </h2>
                <p className="text-xs text-vt-muted-text">
                  Compare Starter, Growth e Enterprise e simule a troca de plano sem cobrança real.
                </p>
              </div>
              <span className="text-xs text-vt-muted-text">
                Valores referenciais · Simulação visual de interface
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {PLAN_TIER_ORDER.map((planKey) => {
                const spec = PLAN_TIER_SPECS[planKey];
                const isActive = usage.plan === planKey;
                return (
                  <OpaqueSurface
                    key={planKey}
                    data-testid={`plan-card-${planKey}`}
                    className={cn(
                      "flex flex-col justify-between gap-4",
                      isActive && "border-vt-orange-deep ring-1 ring-vt-orange-deep/20",
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-brand text-lg font-bold text-vt-graphite">
                          {spec.name}
                        </h3>
                        {isActive ? (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-success-bg px-2.5 py-0.5 text-xs font-semibold text-vt-success">
                            <CheckCircle2 aria-hidden className="size-3.5" />
                            Plano ativo
                          </span>
                        ) : spec.recommended ? (
                          <span className="rounded-pill bg-vt-orange-mist px-2.5 py-0.5 text-xs font-semibold text-vt-orange-deep">
                            Popular
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs leading-relaxed text-vt-muted-text">{spec.tagline}</p>

                      <p className="vt-num text-2xl font-bold text-vt-graphite">
                        {formatCentsBRL(spec.monthlyPriceCents)}
                        <span className="text-xs font-normal text-vt-muted-text"> /mês</span>
                      </p>

                      <ul className="space-y-2 border-t border-vt-border-subtle pt-3 text-xs text-vt-graphite">
                        {spec.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check
                              aria-hidden
                              className="mt-0.5 size-3.5 shrink-0 text-vt-orange-deep"
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <VtButton
                      variant="secondary"
                      size="sm"
                      data-testid={`select-plan-btn-${planKey}`}
                      disabled={isActive}
                      onClick={() => openPlanModal(planKey)}
                      className="w-full"
                    >
                      {isActive ? (
                        "Plano atual da organização"
                      ) : (
                        <>
                          Simular troca para {spec.name}
                          <ArrowUpRight aria-hidden className="size-3.5" />
                        </>
                      )}
                    </VtButton>
                  </OpaqueSurface>
                );
              })}
            </div>
          </section>

          {/* Histórico demonstrativo de faturas */}
          <OpaqueSurface variant="table" data-testid="billing-invoices-table">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle px-6 py-4">
              <div className="flex items-center gap-2">
                <Receipt aria-hidden className="size-4 text-vt-muted-text" />
                <div>
                  <h2 className="font-brand text-base font-bold text-vt-graphite">
                    Histórico demonstrativo de faturas
                  </h2>
                  <p className="text-xs text-vt-muted-text">
                    Registros ilustrativos para visualização do portal financeiro — nenhuma cobrança
                    real é emitida no Modo Protótipo.
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs text-vt-muted-text">
                  <tr className="h-10 border-b border-vt-border-subtle">
                    <th className="px-6 font-medium">Referência</th>
                    <th className="font-medium">Competência</th>
                    <th className="text-right font-medium">Valor demonstrativo</th>
                    <th className="px-6 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="vt-num">
                  {usage.invoices_demo.map((inv) => (
                    <tr
                      key={inv.id}
                      className="h-12 border-t border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-subtle/60"
                    >
                      <td className="px-6 font-mono text-xs text-vt-muted-text">{inv.id}</td>
                      <td className="font-medium text-vt-graphite">{inv.month_label}</td>
                      <td className="text-right font-semibold text-vt-graphite">
                        {formatCentsBRL(inv.amount_cents)}
                      </td>
                      <td className="px-6 text-right">
                        {inv.status === "paid_demo" ? (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-success-bg px-2.5 py-0.5 text-xs font-semibold text-vt-success">
                            <CheckCircle2 aria-hidden className="size-3.5" />
                            Pago (demo)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-info-bg px-2.5 py-0.5 text-xs font-semibold text-vt-info">
                            <Clock aria-hidden className="size-3.5" />
                            Em aberto (demo)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </OpaqueSurface>

          <PlanComparisonModal
            open={planModalOpen}
            onOpenChange={setPlanModalOpen}
            currentPlan={usage.plan}
            initialTargetPlan={planModalTarget}
          />
        </>
      )}
    </div>
  );
}
