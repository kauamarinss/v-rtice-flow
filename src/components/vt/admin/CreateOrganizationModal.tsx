import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Building2, Loader2, Plus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { SESSION_QUERY_KEY } from "@/components/vt/session";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import { formatCentsForInput, parseBrlInputToCents } from "@/lib/format";
import {
  AI_BILLING_MODE_LABELS,
  ENABLED_MODULE_LABELS,
  ENABLED_MODULE_ORDER,
  ORGANIZATION_SEGMENT_LABELS,
  SEGMENT_DEFAULT_DEPARTMENTS,
} from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type {
  AiBillingMode,
  EnabledPlatformModule,
  OrganizationSegment,
  OrganizationSummary,
} from "@/types/verticeApi";

export interface CreateOrganizationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (org: OrganizationSummary) => void;
}

const SEGMENT_OPTIONS: readonly OrganizationSegment[] = [
  "varejo",
  "contabil",
  "comercial",
  "financeiro",
  "servicos",
];

const AI_MODE_OPTIONS: readonly AiBillingMode[] = ["byok", "managed_quota"];

const DEFAULT_MODULES: readonly EnabledPlatformModule[] = [
  "core_governance",
  "freeze_windows_sod",
  "mcp_connectors",
];

function buildSlugPreview(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function CreateOrganizationModal({
  open,
  onOpenChange,
  onCreated,
}: CreateOrganizationModalProps) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [segment, setSegment] = useState<OrganizationSegment>("varejo");
  const [cnpj, setCnpj] = useState("");
  const [contractLabel, setContractLabel] = useState("Personalizado · Varejo");
  const [contractLabelTouched, setContractLabelTouched] = useState(false);
  const [externalContractRef, setExternalContractRef] = useState("");
  const [monthlyRunLimit, setMonthlyRunLimit] = useState("10000");
  const [maxActiveAgents, setMaxActiveAgents] = useState("10");
  const [maxActiveFlows, setMaxActiveFlows] = useState("20");
  const [aiBillingMode, setAiBillingMode] = useState<AiBillingMode>("byok");
  const [aiBudgetInput, setAiBudgetInput] = useState(formatCentsForInput(600_000));
  const [enabledModules, setEnabledModules] = useState<EnabledPlatformModule[]>([
    ...DEFAULT_MODULES,
  ]);
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setSlug("");
    setSlugTouched(false);
    setSegment("varejo");
    setCnpj("");
    setContractLabel("Personalizado · Varejo");
    setContractLabelTouched(false);
    setExternalContractRef("");
    setMonthlyRunLimit("10000");
    setMaxActiveAgents("10");
    setMaxActiveFlows("20");
    setAiBillingMode("byok");
    setAiBudgetInput(formatCentsForInput(600_000));
    setEnabledModules([...DEFAULT_MODULES]);
    setAdminName("");
    setAdminEmail("");
    setErrorMessage(null);
  }, [open]);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(buildSlugPreview(value));
    }
  };

  const handleSegmentChange = (nextSeg: OrganizationSegment) => {
    setSegment(nextSeg);
    if (!contractLabelTouched) {
      setContractLabel(`Personalizado · ${ORGANIZATION_SEGMENT_LABELS[nextSeg]}`);
    }
  };

  const toggleModule = (mod: EnabledPlatformModule) => {
    setEnabledModules((prev) =>
      prev.includes(mod) ? prev.filter((item) => item !== mod) : [...prev, mod],
    );
  };

  const defaultDepts = useMemo(() => SEGMENT_DEFAULT_DEPARTMENTS[segment], [segment]);

  const createMutation = useMutation({
    mutationFn: async (payload: {
      name: string;
      slug: string;
      segment: OrganizationSegment;
      cnpj: string;
      admin_name: string;
      admin_email: string;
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
      const created = await api.createOrganization({
        name: payload.name,
        slug: payload.slug,
        segment: payload.segment,
        cnpj: payload.cnpj,
        plan: "enterprise",
        admin_name: payload.admin_name,
        admin_email: payload.admin_email,
        monthly_run_limit: payload.monthly_run_limit,
        monthly_ai_budget_cents: payload.monthly_ai_budget_cents,
      });
      const entitlements = await api.updateOrganizationEntitlements(created.id, {
        contract_label: payload.contract_label,
        ...(payload.external_contract_ref
          ? { external_contract_ref: payload.external_contract_ref }
          : {}),
        monthly_run_limit: payload.monthly_run_limit,
        max_active_agents: payload.max_active_agents,
        max_active_flows: payload.max_active_flows,
        ai_billing_mode: payload.ai_billing_mode,
        monthly_ai_budget_cents: payload.monthly_ai_budget_cents,
        enabled_modules: payload.enabled_modules,
      });
      return { ...created, entitlements };
    },
    onSuccess: async (created) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY }),
        qc.invalidateQueries({ queryKey: ["admin-overview"] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
        qc.invalidateQueries({ queryKey: ["admin-organizations"] }),
      ]);
      toast.success(
        `Empresa "${created.name}" cadastrada com cotas e módulos habilitados.`,
      );
      onOpenChange(false);
      onCreated?.(created);
    },
    onError: (err: Error) => {
      setErrorMessage(err.message || "Não foi possível cadastrar a empresa cliente.");
    },
  });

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
      setErrorMessage(
        "Informe um teto mensal de alerta de IA válido em reais (ex.: 6.000,00).",
      );
      return;
    }

    createMutation.mutate({
      name: name.trim(),
      slug: (slug.trim() || buildSlugPreview(name)).trim(),
      segment,
      cnpj: cnpj.trim(),
      admin_name: adminName.trim(),
      admin_email: adminEmail.trim(),
      contract_label:
        contractLabel.trim() || `Personalizado · ${ORGANIZATION_SEGMENT_LABELS[segment]}`,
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
          data-testid="create-org-modal"
          aria-describedby="create-org-description"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(700px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                Onboarding multi-tenant
              </span>
              <Dialog.Title className="mt-1 font-brand text-[21px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Nova empresa cliente
              </Dialog.Title>
              <Dialog.Description
                id="create-org-description"
                className="mt-0.5 text-sm text-vt-muted-text"
              >
                Provisione um novo ambiente com departamentos padrão do segmento, cotas
                operacionais, módulos habilitados e administrador inicial.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de nova empresa">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Formulário 100% opaco */}
          <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
              {errorMessage && (
                <div
                  role="alert"
                  data-testid="create-org-error"
                  className="rounded-control border border-vt-danger/30 bg-vt-danger-bg px-3.5 py-2.5 text-xs font-medium text-vt-danger"
                >
                  {errorMessage}
                </div>
              )}

              {/* Dados institucionais */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="create-org-name"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Nome da empresa
                  </label>
                  <input
                    id="create-org-name"
                    data-testid="create-org-name-input"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="Ex.: Supermercados Horizonte"
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-org-slug"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Identificador (slug)
                  </label>
                  <input
                    id="create-org-slug"
                    data-testid="create-org-slug-input"
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(e.target.value);
                    }}
                    placeholder="supermercados-horizonte"
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite placeholder:text-vt-muted-text"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-org-cnpj"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    CNPJ
                  </label>
                  <input
                    id="create-org-cnpj"
                    data-testid="create-org-cnpj-input"
                    type="text"
                    required
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="12.345.678/0001-90"
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite placeholder:text-vt-muted-text"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-org-segment"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Segmento operacional
                  </label>
                  <VtSelect
                    id="create-org-segment"
                    data-testid="create-org-segment-select"
                    value={segment}
                    onChange={(e) => handleSegmentChange(e.target.value as OrganizationSegment)}
                  >
                    {SEGMENT_OPTIONS.map((seg) => (
                      <option key={seg} value={seg}>
                        {ORGANIZATION_SEGMENT_LABELS[seg]}
                      </option>
                    ))}
                  </VtSelect>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-org-contract-label"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Rótulo do contrato
                  </label>
                  <input
                    id="create-org-contract-label"
                    data-testid="create-org-contract-label-input"
                    type="text"
                    required
                    value={contractLabel}
                    onChange={(e) => {
                      setContractLabelTouched(true);
                      setContractLabel(e.target.value);
                    }}
                    placeholder="Ex.: Personalizado · Varejo"
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                  />
                </div>
              </div>

              {/* Prévia dos departamentos padrão criados automaticamente */}
              <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-4 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-vt-graphite">
                  <Building2 aria-hidden className="size-3.5 text-vt-orange-deep" />
                  Departamentos inicializados automaticamente ({ORGANIZATION_SEGMENT_LABELS[segment]})
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {defaultDepts.map((dept) => (
                    <span
                      key={dept.slug}
                      className="rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 text-xs font-medium text-vt-graphite"
                    >
                      {dept.name}
                    </span>
                  ))}
                </div>
              </div>

              {/* Cotas operacionais e controle técnico de IA (sem precificação comercial) */}
              <div className="space-y-3 border-t border-vt-border-subtle pt-4">
                <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                  Cotas operacionais &amp; controle técnico de IA
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="create-org-run-limit"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Execuções mensais
                    </label>
                    <input
                      id="create-org-run-limit"
                      data-testid="create-org-run-limit-input"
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
                      htmlFor="create-org-max-agents"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Agentes ativos
                    </label>
                    <input
                      id="create-org-max-agents"
                      data-testid="create-org-max-agents-input"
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
                      htmlFor="create-org-max-flows"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Fluxos ativos
                    </label>
                    <input
                      id="create-org-max-flows"
                      data-testid="create-org-max-flows-input"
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
                      htmlFor="create-org-ai-mode"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Modo de IA
                    </label>
                    <VtSelect
                      id="create-org-ai-mode"
                      data-testid="create-org-ai-mode-select"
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
                      htmlFor="create-org-ai-budget"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Teto mensal de alerta IA (R$)
                    </label>
                    <input
                      id="create-org-ai-budget"
                      data-testid="create-org-ai-budget-input"
                      type="text"
                      required
                      value={aiBudgetInput}
                      onChange={(e) => setAiBudgetInput(e.target.value)}
                      placeholder="6.000,00"
                      className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-3">
                    <label
                      htmlFor="create-org-ext-ref"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Ref. contrato externo
                    </label>
                    <input
                      id="create-org-ext-ref"
                      data-testid="create-org-ext-ref-input"
                      type="text"
                      value={externalContractRef}
                      onChange={(e) => setExternalContractRef(e.target.value)}
                      placeholder="CTR-2026-042"
                      className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite placeholder:font-sans placeholder:text-vt-muted-text"
                    />
                  </div>
                </div>

                {/* Módulos habilitados */}
                <div className="space-y-2 pt-1">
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
                            data-testid={`create-org-module-${mod}`}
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
              </div>

              {/* Administrador inicial da empresa */}
              <div className="space-y-3 border-t border-vt-border-subtle pt-4">
                <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                  Administrador inicial da organização (Admin da Empresa)
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="create-org-admin-name"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Nome do administrador
                    </label>
                    <input
                      id="create-org-admin-name"
                      data-testid="create-org-admin-name-input"
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Ex.: Carlos Eduardo Silva"
                      className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="create-org-admin-email"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      E-mail corporativo
                    </label>
                    <input
                      id="create-org-admin-email"
                      data-testid="create-org-admin-email-input"
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="carlos@horizonte.com.br"
                      className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                    />
                  </div>
                </div>
              </div>

              {isMockMode && (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-graphite"
                >
                  <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
                  <p className="leading-relaxed">
                    <strong className="font-semibold">Provisionamento simulado:</strong> a nova
                    organização é criada no ambiente demonstrativo atual, sem provisionamento real
                    de infraestrutura ou cobrança comercial.
                  </p>
                </div>
              )}
            </div>

            {/* Rodapé 100% opaco */}
            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <VtButton
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={createMutation.isPending}
              >
                Cancelar
              </VtButton>
              <VtButton
                type="submit"
                variant="primary"
                data-testid="create-org-submit-btn"
                disabled={createMutation.isPending}
              >
                {createMutation.isPending ? (
                  <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Plus aria-hidden className="size-4" />
                )}
                Cadastrar empresa cliente
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
