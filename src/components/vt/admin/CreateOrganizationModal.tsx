import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Building2, FlaskConical, Loader2, Plus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { SESSION_QUERY_KEY } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import { PLAN_TIER_ORDER, PLAN_TIER_SPECS } from "@/lib/billing";
import { formatCentsBRL, formatCentsForInput, parseBrlInputToCents } from "@/lib/format";
import { ORGANIZATION_SEGMENT_LABELS } from "@/lib/tenant";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { SEGMENT_DEFAULT_DEPARTMENTS } from "@/services/mock/tenants";
import type {
  CreateOrganizationRequest,
  OrganizationPlan,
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
  const [plan, setPlan] = useState<OrganizationPlan>("growth");
  const [monthlyRunLimit, setMonthlyRunLimit] = useState(
    String(PLAN_TIER_SPECS.growth.monthlyRunLimit),
  );
  const [aiBudgetInput, setAiBudgetInput] = useState(
    formatCentsForInput(PLAN_TIER_SPECS.growth.monthlyAiBudgetCents),
  );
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
    setPlan("growth");
    setMonthlyRunLimit(String(PLAN_TIER_SPECS.growth.monthlyRunLimit));
    setAiBudgetInput(formatCentsForInput(PLAN_TIER_SPECS.growth.monthlyAiBudgetCents));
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

  const handlePlanChange = (nextPlan: OrganizationPlan) => {
    setPlan(nextPlan);
    const spec = PLAN_TIER_SPECS[nextPlan];
    setMonthlyRunLimit(String(spec.monthlyRunLimit));
    setAiBudgetInput(formatCentsForInput(spec.monthlyAiBudgetCents));
  };

  const defaultDepts = useMemo(() => SEGMENT_DEFAULT_DEPARTMENTS[segment], [segment]);

  const createMutation = useMutation({
    mutationFn: (req: CreateOrganizationRequest) => getApiClient().createOrganization(req),
    onSuccess: async (created) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY }),
        qc.invalidateQueries({ queryKey: ["admin-overview"] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
        qc.invalidateQueries({ queryKey: ["admin-organizations"] }),
      ]);
      toast.success(
        `Empresa "${created.name}" cadastrada e disponível no seletor de organização.`,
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

    const parsedBudgetCents = parseBrlInputToCents(aiBudgetInput);
    if (parsedBudgetCents === null) {
      setErrorMessage(
        "Informe um orçamento mensal de IA válido em reais (ex.: 6.000,00 ou 6000).",
      );
      return;
    }

    createMutation.mutate({
      name: name.trim(),
      slug: (slug.trim() || buildSlugPreview(name)).trim(),
      segment,
      cnpj: cnpj.trim(),
      plan,
      admin_name: adminName.trim(),
      admin_email: adminEmail.trim(),
      monthly_run_limit: parsedRuns,
      monthly_ai_budget_cents: parsedBudgetCents,
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="create-org-modal"
          aria-describedby="create-org-description"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(680px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                  Onboarding multi-tenant
                </span>
                {isMockMode && (
                  <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                    <FlaskConical aria-hidden className="size-3" />
                    Modo Protótipo (Mocks Locais)
                  </span>
                )}
              </div>
              <Dialog.Title className="mt-1 font-brand text-[21px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Nova empresa cliente
              </Dialog.Title>
              <Dialog.Description
                id="create-org-description"
                className="mt-0.5 text-sm text-vt-muted-text"
              >
                Cadastre um novo tenant com departamentos padrão do segmento, papéis RBAC e
                administrador inicial.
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
                  <select
                    id="create-org-segment"
                    data-testid="create-org-segment-select"
                    value={segment}
                    onChange={(e) => setSegment(e.target.value as OrganizationSegment)}
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  >
                    {SEGMENT_OPTIONS.map((seg) => (
                      <option key={seg} value={seg}>
                        {ORGANIZATION_SEGMENT_LABELS[seg]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="create-org-plan"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Plano contratado
                  </label>
                  <select
                    id="create-org-plan"
                    data-testid="create-org-plan-select"
                    value={plan}
                    onChange={(e) => handlePlanChange(e.target.value as OrganizationPlan)}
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

              {/* Limites mensais em inteiros / centavos */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="create-org-run-limit"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Limite mensal de execuções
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
                    htmlFor="create-org-ai-budget"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Orçamento mensal de IA (R$)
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

              {/* Aviso UI-HONESTY-01 */}
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-graphite"
              >
                <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
                <p className="leading-relaxed">
                  <strong className="font-semibold">Provisionamento simulado (UI-HONESTY-01):</strong>{" "}
                  a nova organização é criada apenas no store local do navegador (Modo Protótipo /
                  Mocks Locais), sem provisionamento real de banco de dados ou cobrança.
                </p>
              </div>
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
