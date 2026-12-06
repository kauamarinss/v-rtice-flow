import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CreditCard,
  FlaskConical,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { SESSION_QUERY_KEY } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import { PLAN_TIER_ORDER, PLAN_TIER_SPECS } from "@/lib/billing";
import { formatCentsBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getPrototypeTools, isMockMode } from "@/services/apiClient";
import type { OrganizationPlan, OrganizationSummary } from "@/types/verticeApi";

export interface PlanComparisonModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentPlan: OrganizationPlan;
  initialTargetPlan?: OrganizationPlan | null;
  onPlanChanged?: (updatedOrg: OrganizationSummary) => void;
}

const nf = new Intl.NumberFormat("pt-BR");

export function PlanComparisonModal({
  open,
  onOpenChange,
  currentPlan,
  initialTargetPlan,
  onPlanChanged,
}: PlanComparisonModalProps) {
  const qc = useQueryClient();
  const [selectedPlan, setSelectedPlan] = useState<OrganizationPlan>(
    initialTargetPlan ?? currentPlan,
  );

  useEffect(() => {
    if (!open) return;
    if (initialTargetPlan) {
      setSelectedPlan(initialTargetPlan);
    } else {
      const nextFallback = PLAN_TIER_ORDER.find((p) => p !== currentPlan) ?? currentPlan;
      setSelectedPlan(nextFallback);
    }
  }, [open, initialTargetPlan, currentPlan]);

  const changePlanMutation = useMutation({
    mutationFn: (plan: OrganizationPlan) => getPrototypeTools().requestPlanChangeDemo(plan),
    onSuccess: (updatedOrg) => {
      void qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: ["billing-usage"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(
        `Plano simulado alterado para ${PLAN_TIER_SPECS[updatedOrg.plan].name} — limites atualizados localmente (sem cobrança real).`,
      );
      onOpenChange(false);
      onPlanChanged?.(updatedOrg);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível simular a troca de plano.");
    },
  });

  const currentSpec = PLAN_TIER_SPECS[currentPlan];
  const targetSpec = PLAN_TIER_SPECS[selectedPlan];
  const isSamePlan = selectedPlan === currentPlan;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="plan-comparison-modal"
          aria-describedby="plan-comparison-description"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(740px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                  Planos e assinatura
                </span>
                {isMockMode && (
                  <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                    <FlaskConical aria-hidden className="size-3" />
                    Simulação visual de interface
                  </span>
                )}
              </div>
              <Dialog.Title className="mt-1 font-brand text-[21px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Simular troca de plano
              </Dialog.Title>
              <Dialog.Description
                id="plan-comparison-description"
                className="mt-0.5 text-sm text-vt-muted-text"
              >
                Compare os limites operacionais entre planos e simule a atualização de cotas para
                esta organização.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de troca de plano">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Corpo 100% opaco */}
          <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
            {/* Seletor de planos */}
            <div
              role="radiogroup"
              aria-label="Selecionar plano para simulação"
              className="grid grid-cols-1 gap-3 sm:grid-cols-3"
            >
              {PLAN_TIER_ORDER.map((planKey) => {
                const spec = PLAN_TIER_SPECS[planKey];
                const selected = selectedPlan === planKey;
                const isCurrent = currentPlan === planKey;
                return (
                  <button
                    key={planKey}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-testid={`modal-plan-option-${planKey}`}
                    onClick={() => setSelectedPlan(planKey)}
                    className={cn(
                      "flex flex-col justify-between rounded-inner-card border p-4 text-left transition-colors duration-150",
                      selected
                        ? "border-vt-orange-deep bg-vt-orange-mist/45 shadow-vt-xs"
                        : "border-vt-border-subtle bg-vt-surface hover:border-vt-border hover:bg-vt-surface-subtle",
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-brand text-base font-bold text-vt-graphite">
                          {spec.name}
                        </span>
                        {isCurrent && (
                          <span className="rounded-pill bg-vt-success-bg px-2 py-0.5 text-[10px] font-semibold text-vt-success">
                            Atual
                          </span>
                        )}
                      </div>
                      <p className="vt-num mt-1.5 text-lg font-bold text-vt-graphite">
                        {formatCentsBRL(spec.monthlyPriceCents)}
                        <span className="text-xs font-normal text-vt-muted-text">/mês</span>
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-vt-muted-text">
                        {nf.format(spec.monthlyRunLimit)} execuções ·{" "}
                        {formatCentsBRL(spec.monthlyAiBudgetCents)} IA
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Comparativo antes vs depois */}
            <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
              <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                Impacto simulado nas cotas da organização
              </p>
              <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <QuotaDiffRow
                  label="Execuções mensais"
                  before={nf.format(currentSpec.monthlyRunLimit)}
                  after={nf.format(targetSpec.monthlyRunLimit)}
                />
                <QuotaDiffRow
                  label="Orçamento de IA"
                  before={formatCentsBRL(currentSpec.monthlyAiBudgetCents)}
                  after={formatCentsBRL(targetSpec.monthlyAiBudgetCents)}
                />
                <QuotaDiffRow
                  label="Colaboradores ativos"
                  before={`Até ${currentSpec.membersLimit}`}
                  after={`Até ${targetSpec.membersLimit}`}
                />
                <QuotaDiffRow
                  label="Automações ativas"
                  before={`Até ${currentSpec.workflowsLimit}`}
                  after={`Até ${targetSpec.workflowsLimit}`}
                />
              </dl>
            </div>

            {/* Aviso honesto UI-HONESTY-01 */}
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-graphite"
            >
              <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
              <p className="leading-relaxed">
                <strong className="font-semibold">Sem cobrança real (UI-HONESTY-01):</strong> esta
                ação atualiza apenas os limites locais no navegador (Modo Protótipo / Mocks Locais)
                para testar alertas de cota e capacidade. Nenhum gateway de pagamento ou fatura real
                é acionado.
              </p>
            </div>
          </div>

          {/* Rodapé 100% opaco com único CTA primário */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
            <span className="inline-flex items-center gap-1.5 text-xs text-vt-muted-text">
              <CreditCard aria-hidden className="size-3.5" />
              Referência demonstrativa: {formatCentsBRL(targetSpec.monthlyPriceCents)}/mês
            </span>
            <div className="flex items-center gap-2">
              <VtButton
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={changePlanMutation.isPending}
              >
                Cancelar
              </VtButton>
              <VtButton
                variant="primary"
                data-testid="confirm-plan-change-btn"
                disabled={isSamePlan || changePlanMutation.isPending}
                onClick={() => changePlanMutation.mutate(selectedPlan)}
              >
                {changePlanMutation.isPending ? (
                  <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Check aria-hidden className="size-4" />
                )}
                {isSamePlan
                  ? `Plano ${targetSpec.name} já ativo`
                  : `Confirmar simulação (${targetSpec.name})`}
              </VtButton>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function QuotaDiffRow({
  label,
  before,
  after,
}: {
  label: string;
  before: string;
  after: string;
}) {
  const changed = before !== after;
  return (
    <div className="rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2.5">
      <dt className="text-[11px] font-medium text-vt-muted-text">{label}</dt>
      <dd className="vt-num mt-1 flex items-center gap-2 text-xs font-semibold text-vt-graphite">
        <span className={changed ? "text-vt-muted-text line-through" : ""}>{before}</span>
        {changed && (
          <>
            <ArrowRight aria-hidden className="size-3.5 text-vt-orange-deep" />
            <span className="text-vt-orange-deep">{after}</span>
          </>
        )}
      </dd>
    </div>
  );
}
