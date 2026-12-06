import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Check, Loader2, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { SESSION_QUERY_KEY } from "@/components/vt/session";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import { formatCentsForInput, parseBrlInputToCents } from "@/lib/format";
import {
  AI_BILLING_MODE_LABELS,
  ENABLED_MODULE_LABELS,
  ENABLED_MODULE_ORDER,
  ORGANIZATION_SEGMENT_LABELS,
} from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type {
  AiBillingMode,
  EnabledPlatformModule,
  OrganizationStatus,
  OrganizationSummary,
} from "@/types/verticeApi";

export interface EditOrgLimitsModalProps {
  organization: OrganizationSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STATUS_OPTIONS: readonly { value: OrganizationStatus; label: string }[] = [
  { value: "active", label: "Ativa" },
  { value: "trial", label: "Avaliação" },
  { value: "suspended", label: "Suspensa" },
];

const AI_MODE_OPTIONS: readonly AiBillingMode[] = ["byok", "managed_quota"];

export function EditOrgLimitsModal({
  organization,
  open,
  onOpenChange,
}: EditOrgLimitsModalProps) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<OrganizationStatus>("active");
  const [contractLabel, setContractLabel] = useState("");
  const [externalContractRef, setExternalContractRef] = useState("");
  const [monthlyRunLimit, setMonthlyRunLimit] = useState("10000");
  const [maxActiveAgents, setMaxActiveAgents] = useState("10");
  const [maxActiveFlows, setMaxActiveFlows] = useState("20");
  const [aiBillingMode, setAiBillingMode] = useState<AiBillingMode>("byok");
  const [aiBudgetInput, setAiBudgetInput] = useState("6.000,00");
  const [enabledModules, setEnabledModules] = useState<EnabledPlatformModule[]>([
    "core_governance",
  ]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !organization) return;
    const ent = organization.entitlements;
    setStatus(organization.status);
    setContractLabel(
      ent?.contract_label ??
        `Personalizado · ${ORGANIZATION_SEGMENT_LABELS[organization.segment]}`,
    );
    setExternalContractRef(ent?.external_contract_ref ?? "");
    setMonthlyRunLimit(String(ent?.monthly_run_limit ?? organization.monthly_run_limit));
    setMaxActiveAgents(String(ent?.max_active_agents ?? 10));
    setMaxActiveFlows(String(ent?.max_active_flows ?? 20));
    setAiBillingMode(ent?.ai_billing_mode ?? "byok");
    setAiBudgetInput(
      formatCentsForInput(ent?.monthly_ai_budget_cents ?? organization.monthly_ai_budget_cents),
    );
    setEnabledModules(
      ent?.enabled_modules && ent.enabled_modules.length > 0
        ? [...ent.enabled_modules]
        : ["core_governance"],
    );
    setErrorMessage(null);
  }, [open, organization]);

  const toggleModule = (mod: EnabledPlatformModule) => {
    setEnabledModules((prev) =>
      prev.includes(mod) ? prev.filter((item) => item !== mod) : [...prev, mod],
    );
  };

  const updateMutation = useMutation({
    mutationFn: async (payload: {
      orgId: string;
      statusChanged: boolean;
      status: OrganizationStatus;
      contract_label: string;
      external_contract_ref: string;
      monthly_run_limit: number;
      max_active_agents: number;
      max_active_flows: number;
      ai_billing_mode: AiBillingMode;
      monthly_ai_budget_cents: number;
      enabled_modules: EnabledPlatformModule[];
    }) => {
      const api = getApiClient();
      if (payload.statusChanged) {
        await api.updateOrganizationAdmin(payload.orgId, { status: payload.status });
      }
      return api.updateOrganizationEntitlements(payload.orgId, {
        contract_label: payload.contract_label,
        external_contract_ref: payload.external_contract_ref,
        monthly_run_limit: payload.monthly_run_limit,
        max_active_agents: payload.max_active_agents,
        max_active_flows: payload.max_active_flows,
        ai_billing_mode: payload.ai_billing_mode,
        monthly_ai_budget_cents: payload.monthly_ai_budget_cents,
        enabled_modules: payload.enabled_modules,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY }),
        qc.invalidateQueries({ queryKey: ["admin-overview"] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
        qc.invalidateQueries({ queryKey: ["admin-organizations"] }),
        qc.invalidateQueries({ queryKey: ["billing-usage"] }),
        qc.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
      toast.success(`Cotas e módulos de "${organization?.name ?? "organização"}" atualizados.`);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setErrorMessage(err.message || "Não foi possível atualizar as cotas da organização.");
    },
  });

  if (!organization) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const parsedRuns = Number.parseInt(monthlyRunLimit.replace(/\D/g, ""), 10);
    if (!Number.isInteger(parsedRuns) || parsedRuns <= 0) {
      setErrorMessage("Informe um limite mensal de execuções inteiro maior que zero.");
      return;
    }

    const parsedAgents = Number.parseInt(maxActiveAgents.replace(/\D/g, ""), 10);
    if (!Number.isInteger(parsedAgents) || parsedAgents <= 0) {
      setErrorMessage("Informe um limite de agentes ativos inteiro maior que zero.");
      return;
    }

    const parsedFlows = Number.parseInt(maxActiveFlows.replace(/\D/g, ""), 10);
    if (!Number.isInteger(parsedFlows) || parsedFlows <= 0) {
      setErrorMessage("Informe um limite de fluxos ativos inteiro maior que zero.");
      return;
    }

    const parsedBudgetCents = parseBrlInputToCents(aiBudgetInput);
    if (parsedBudgetCents === null) {
      setErrorMessage("Informe um teto mensal de alerta de IA válido em reais (ex.: 15.000,00).");
      return;
    }

    updateMutation.mutate({
      orgId: organization.id,
      statusChanged: status !== organization.status,
      status,
      contract_label:
        contractLabel.trim() ||
        `Personalizado · ${ORGANIZATION_SEGMENT_LABELS[organization.segment]}`,
      external_contract_ref: externalContractRef.trim(),
      monthly_run_limit: parsedRuns,
      max_active_agents: parsedAgents,
      max_active_flows: parsedFlows,
      ai_billing_mode: aiBillingMode,
      monthly_ai_budget_cents: parsedBudgetCents,
      enabled_modules: enabledModules.length > 0 ? enabledModules : ["core_governance"],
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="edit-org-limits-modal"
          aria-describedby="edit-org-limits-desc"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(640px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <span className="font-mono text-xs font-semibold text-vt-muted-text">
                {organization.slug}
              </span>
              <Dialog.Title className="mt-1 font-brand text-[20px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Editar cotas e módulos — {organization.name}
              </Dialog.Title>
              <Dialog.Description
                id="edit-org-limits-desc"
                className="mt-0.5 text-sm text-vt-muted-text"
              >
                Ajuste status da organização, limites operacionais, controle técnico de IA e
                módulos habilitados no ambiente.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de edição de cotas">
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
                  <VtSelect
                    id="edit-org-status"
                    data-testid="edit-org-status-select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as OrganizationStatus)}
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </VtSelect>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-org-contract-label"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Rótulo do contrato
                  </label>
                  <input
                    id="edit-org-contract-label"
                    data-testid="edit-org-contract-label-input"
                    type="text"
                    required
                    value={contractLabel}
                    onChange={(e) => setContractLabel(e.target.value)}
                    placeholder="Ex.: Personalizado · Varejo"
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-org-run-limit"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Execuções mensais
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
                    htmlFor="edit-org-max-agents"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Agentes ativos
                  </label>
                  <input
                    id="edit-org-max-agents"
                    data-testid="edit-org-max-agents-input"
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={maxActiveAgents}
                    onChange={(e) => setMaxActiveAgents(e.target.value)}
                    className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-org-max-flows"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Fluxos ativos
                  </label>
                  <input
                    id="edit-org-max-flows"
                    data-testid="edit-org-max-flows-input"
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={maxActiveFlows}
                    onChange={(e) => setMaxActiveFlows(e.target.value)}
                    className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="space-y-1.5 sm:col-span-5">
                  <label
                    htmlFor="edit-org-ai-mode"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Modo de IA
                  </label>
                  <VtSelect
                    id="edit-org-ai-mode"
                    data-testid="edit-org-ai-mode-select"
                    value={aiBillingMode}
                    onChange={(e) => setAiBillingMode(e.target.value as AiBillingMode)}
                  >
                    {AI_MODE_OPTIONS.map((mode) => (
                      <option key={mode} value={mode}>
                        {AI_BILLING_MODE_LABELS[mode]}
                      </option>
                    ))}
                  </VtSelect>
                </div>

                <div className="space-y-1.5 sm:col-span-4">
                  <label
                    htmlFor="edit-org-ai-budget"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Teto de alerta IA (R$)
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

                <div className="space-y-1.5 sm:col-span-3">
                  <label
                    htmlFor="edit-org-ext-ref"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Ref. contrato externo
                  </label>
                  <input
                    id="edit-org-ext-ref"
                    data-testid="edit-org-ext-ref-input"
                    type="text"
                    value={externalContractRef}
                    onChange={(e) => setExternalContractRef(e.target.value)}
                    placeholder="Opcional"
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite placeholder:font-sans placeholder:text-vt-muted-text"
                  />
                </div>
              </div>

              {/* Módulos habilitados */}
              <div className="space-y-2 border-t border-vt-border-subtle pt-3">
                <p className="text-xs font-semibold text-vt-graphite">Módulos habilitados</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ENABLED_MODULE_ORDER.map((mod) => {
                    const checked = enabledModules.includes(mod);
                    return (
                      <label
                        key={mod}
                        className={cn(
                          "flex cursor-pointer items-start gap-2.5 rounded-inner-card border p-2.5 text-xs transition-colors",
                          checked
                            ? "border-vt-orange-deep/40 bg-vt-orange-mist/35"
                            : "border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-subtle",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          data-testid={`edit-org-module-${mod}`}
                          onChange={() => toggleModule(mod)}
                          className="mt-0.5 size-4 shrink-0 rounded border-vt-border-control accent-vt-orange-deep"
                        />
                        <span className="font-medium text-vt-graphite">
                          {ENABLED_MODULE_LABELS[mod]}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {isMockMode && (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-graphite"
                >
                  <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
                  <p className="leading-relaxed">
                    Alterações de cotas e módulos refletem imediatamente em Uso e cotas da
                    organização e no banner operacional de status.
                  </p>
                </div>
              )}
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
                Salvar cotas e módulos
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
