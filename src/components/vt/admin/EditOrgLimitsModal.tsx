import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Check, FlaskConical, Loader2, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { SESSION_QUERY_KEY } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import { PLAN_TIER_ORDER, PLAN_TIER_SPECS } from "@/lib/billing";
import { formatCentsBRL, formatCentsForInput, parseBrlInputToCents } from "@/lib/format";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type {
  OrganizationPlan,
  OrganizationStatus,
  OrganizationSummary,
  UpdateOrganizationAdminRequest,
} from "@/types/verticeApi";

export interface EditOrgLimitsModalProps {
  organization: OrganizationSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STATUS_OPTIONS: readonly { value: OrganizationStatus; label: string }[] = [
  { value: "active", label: "Ativa" },
  { value: "trial", label: "Trial" },
  { value: "suspended", label: "Suspensa" },
];

export function EditOrgLimitsModal({
  organization,
  open,
  onOpenChange,
}: EditOrgLimitsModalProps) {
  const qc = useQueryClient();
  const [plan, setPlan] = useState<OrganizationPlan>("growth");
  const [status, setStatus] = useState<OrganizationStatus>("active");
  const [monthlyRunLimit, setMonthlyRunLimit] = useState("10000");
  const [aiBudgetInput, setAiBudgetInput] = useState("6.000,00");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !organization) return;
    setPlan(organization.plan);
    setStatus(organization.status);
    setMonthlyRunLimit(String(organization.monthly_run_limit));
    setAiBudgetInput(formatCentsForInput(organization.monthly_ai_budget_cents));
    setErrorMessage(null);
  }, [open, organization]);

  const updateMutation = useMutation({
    mutationFn: ({
      orgId,
      req,
    }: {
      orgId: string;
      req: UpdateOrganizationAdminRequest;
    }) => getApiClient().updateOrganizationAdmin(orgId, req),
    onSuccess: async (updated) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY }),
        qc.invalidateQueries({ queryKey: ["admin-overview"] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
        qc.invalidateQueries({ queryKey: ["admin-organizations"] }),
        qc.invalidateQueries({ queryKey: ["billing-usage"] }),
        qc.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
      toast.success(`Limites e plano de "${updated.name}" atualizados.`);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setErrorMessage(err.message || "Não foi possível atualizar a organização.");
    },
  });

  if (!organization) return null;

  const applyPlanDefaults = (nextPlan: OrganizationPlan) => {
    const spec = PLAN_TIER_SPECS[nextPlan];
    setMonthlyRunLimit(String(spec.monthlyRunLimit));
    setAiBudgetInput(formatCentsForInput(spec.monthlyAiBudgetCents));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsedRuns = Number.parseInt(monthlyRunLimit.replace(/\D/g, ""), 10);
    if (!Number.isInteger(parsedRuns) || parsedRuns <= 0) {
      setErrorMessage("Informe um limite mensal de execuções inteiro maior que zero.");
      return;
    }

    const parsedBudgetCents = parseBrlInputToCents(aiBudgetInput);
    if (parsedBudgetCents === null) {
      setErrorMessage("Informe um orçamento mensal de IA válido em reais (ex.: 15.000,00).");
      return;
    }

    updateMutation.mutate({
      orgId: organization.id,
      req: {
        plan,
        status,
        monthly_run_limit: parsedRuns,
        monthly_ai_budget_cents: parsedBudgetCents,
      },
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="edit-org-limits-modal"
          aria-describedby="edit-org-limits-desc"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-vt-muted-text">
                  {organization.slug}
                </span>
                {isMockMode && (
                  <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                    <FlaskConical aria-hidden className="size-3" />
                    Simulação local
                  </span>
                )}
              </div>
              <Dialog.Title className="mt-1 font-brand text-[20px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Editar plano e limites — {organization.name}
              </Dialog.Title>
              <Dialog.Description
                id="edit-org-limits-desc"
                className="mt-0.5 text-sm text-vt-muted-text"
              >
                Ajuste status contratual, plano e cotas mensais de execuções e orçamento de IA.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de edição de limites">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto bg-vt-surface px-6 py-5">
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-control border border-vt-danger/30 bg-vt-danger-bg px-3.5 py-2.5 text-xs font-medium text-vt-danger"
                >
                  {errorMessage}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-org-status"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Status da organização
                  </label>
                  <select
                    id="edit-org-status"
                    data-testid="edit-org-status-select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as OrganizationStatus)}
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-org-plan"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Plano
                  </label>
                  <select
                    id="edit-org-plan"
                    data-testid="edit-org-plan-select"
                    value={plan}
                    onChange={(e) => setPlan(e.target.value as OrganizationPlan)}
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  >
                    {PLAN_TIER_ORDER.map((p) => (
                      <option key={p} value={p}>
                        {PLAN_TIER_SPECS[p].name} ({formatCentsBRL(PLAN_TIER_SPECS[p].monthlyPriceCents)}/mês)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5 text-xs">
                <span className="text-vt-muted-text">
                  Padrão do plano {PLAN_TIER_SPECS[plan].name}:{" "}
                  <strong className="vt-num font-semibold text-vt-graphite">
                    {PLAN_TIER_SPECS[plan].monthlyRunLimit.toLocaleString("pt-BR")} execuções
                  </strong>{" "}
                  ·{" "}
                  <strong className="vt-num font-semibold text-vt-graphite">
                    {formatCentsBRL(PLAN_TIER_SPECS[plan].monthlyAiBudgetCents)}
                  </strong>
                </span>
                <VtButton
                  size="sm"
                  variant="ghost"
                  onClick={() => applyPlanDefaults(plan)}
                >
                  Aplicar padrão
                </VtButton>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-org-run-limit"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Limite mensal de execuções
                  </label>
                  <input
                    id="edit-org-run-limit"
                    data-testid="edit-org-run-limit-input"
                    type="number"
                    min={100}
                    step={100}
                    required
                    value={monthlyRunLimit}
                    onChange={(e) => setMonthlyRunLimit(e.target.value)}
                    className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-org-ai-budget"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Orçamento mensal de IA (R$)
                  </label>
                  <input
                    id="edit-org-ai-budget"
                    data-testid="edit-org-ai-budget-input"
                    type="text"
                    required
                    value={aiBudgetInput}
                    onChange={(e) => setAiBudgetInput(e.target.value)}
                    className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                </div>
              </div>

              <div
                role="note"
                className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-graphite"
              >
                <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
                <p className="leading-relaxed">
                  Alterações são persistidas localmente no Modo Protótipo e refletem imediatamente
                  em Consumo e plano (`/billing`) e no banner de status da organização.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <VtButton
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={updateMutation.isPending}
              >
                Cancelar
              </VtButton>
              <VtButton
                type="submit"
                variant="primary"
                data-testid="edit-org-save-btn"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? (
                  <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Check aria-hidden className="size-4" />
                )}
                Salvar alterações
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
