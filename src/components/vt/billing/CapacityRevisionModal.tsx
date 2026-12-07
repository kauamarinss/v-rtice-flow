import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, ArrowUpRight, Check, Loader2, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { useOptionalSession } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import { DEFAULT_ORG_ID, ENABLED_MODULE_LABELS, ENABLED_MODULE_ORDER } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  CapacityRevisionRequest,
  CreateCapacityRevisionRequest,
  EnabledPlatformModule,
  OrganizationEntitlements,
} from "@/types/verticeApi";

export interface CapacityRevisionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entitlements: OrganizationEntitlements;
  onCreated?: (created: CapacityRevisionRequest) => void;
}

const nf = new Intl.NumberFormat("pt-BR");

export function CapacityRevisionModal({
  open,
  onOpenChange,
  entitlements,
  onCreated,
}: CapacityRevisionModalProps) {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;

  const [runsInput, setRunsInput] = useState("");
  const [agentsInput, setAgentsInput] = useState("");
  const [flowsInput, setFlowsInput] = useState("");
  const [requestedModules, setRequestedModules] = useState<EnabledPlatformModule[]>([]);
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRunsInput(String(entitlements.monthly_run_limit));
    setAgentsInput(String(entitlements.max_active_agents));
    setFlowsInput(String(entitlements.max_active_flows));
    setRequestedModules([]);
    setNotes("");
    setFormError(null);
  }, [open, entitlements]);

  const toggleModule = (mod: EnabledPlatformModule) => {
    setRequestedModules((prev) =>
      prev.includes(mod) ? prev.filter((item) => item !== mod) : [...prev, mod],
    );
  };

  const requestMutation = useMutation({
    mutationFn: (payload: CreateCapacityRevisionRequest) =>
      getApiClient().requestCapacityRevision(payload),
    onSuccess: async (created) => {
      await qc.invalidateQueries({ queryKey: queryKeys.billing.all(activeOrgId) });
      toast.success(
        "Solicitação de ampliação registrada. Nossa equipe comercial retornará com a proposta.",
      );
      onOpenChange(false);
      onCreated?.(created);
    },
    onError: (err: Error) => {
      setFormError(err.message || "Não foi possível registrar a solicitação de capacidade.");
    },
  });

  const handleSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setFormError(null);

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length < 5) {
      setFormError("Descreva a necessidade operacional com pelo menos 5 caracteres.");
      return;
    }

    const parseOptionalPositiveInt = (
      raw: string,
      fieldLabel: string,
    ): { ok: true; value?: number } | { ok: false; error: string } => {
      const cleaned = raw.trim();
      if (!cleaned) return { ok: true };
      const parsed = Number.parseInt(cleaned.replace(/\D/g, ""), 10);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        return {
          ok: false,
          error: `Informe um número inteiro maior que zero para ${fieldLabel}.`,
        };
      }
      return { ok: true, value: parsed };
    };

    const runsRes = parseOptionalPositiveInt(runsInput, "execuções mensais");
    if (!runsRes.ok) {
      setFormError(runsRes.error);
      return;
    }
    const agentsRes = parseOptionalPositiveInt(agentsInput, "agentes de IA ativos");
    if (!agentsRes.ok) {
      setFormError(agentsRes.error);
      return;
    }
    const flowsRes = parseOptionalPositiveInt(flowsInput, "fluxos ativos");
    if (!flowsRes.ok) {
      setFormError(flowsRes.error);
      return;
    }

    requestMutation.mutate({
      ...(runsRes.value !== undefined ? { requested_monthly_runs: runsRes.value } : {}),
      ...(agentsRes.value !== undefined ? { requested_max_agents: agentsRes.value } : {}),
      ...(flowsRes.value !== undefined ? { requested_max_flows: flowsRes.value } : {}),
      ...(requestedModules.length > 0 ? { requested_modules: requestedModules } : {}),
      notes: trimmedNotes,
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="capacity-revision-modal"
          aria-describedby="capacity-revision-desc"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(640px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-orange-mist text-vt-orange-deep">
                <SlidersHorizontal aria-hidden className="size-4" />
              </span>
              <div>
                <Dialog.Title className="font-brand text-[20px] font-bold leading-snug tracking-h2 text-vt-graphite">
                  Solicitar ampliação de capacidade
                </Dialog.Title>
                <Dialog.Description
                  id="capacity-revision-desc"
                  className="mt-0.5 text-sm text-vt-muted-text"
                >
                  Informe os novos volumes operacionais ou módulos desejados. A proposta comercial é
                  elaborada externamente pelo seu executivo de contas.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <VtButton
                size="icon"
                variant="ghost"
                aria-label="Fechar modal de ampliação de capacidade"
              >
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Formulário 100% opaco */}
          <form noValidate onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
              {formError && (
                <div
                  role="alert"
                  data-testid="capacity-revision-error"
                  className="flex items-center gap-2 rounded-control border border-vt-danger/30 bg-vt-danger-bg px-3.5 py-2.5 text-xs font-semibold text-vt-danger"
                >
                  <AlertTriangle aria-hidden className="size-4 shrink-0" />
                  {formError}
                </div>
              )}

              {/* Cotas desejadas */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="cap-rev-runs"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Execuções mensais
                  </label>
                  <input
                    id="cap-rev-runs"
                    data-testid="capacity-runs-input"
                    type="number"
                    min={100}
                    step={100}
                    value={runsInput}
                    onChange={(e) => setRunsInput(e.target.value)}
                    className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                  <p className="vt-num text-xs text-vt-muted-text">
                    Atual: {nf.format(entitlements.monthly_run_limit)}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="cap-rev-agents"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Agentes de IA ativos
                  </label>
                  <input
                    id="cap-rev-agents"
                    data-testid="capacity-agents-input"
                    type="number"
                    min={1}
                    step={1}
                    value={agentsInput}
                    onChange={(e) => setAgentsInput(e.target.value)}
                    className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                  <p className="vt-num text-xs text-vt-muted-text">
                    Atual: {nf.format(entitlements.max_active_agents)}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="cap-rev-flows"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Fluxos ativos
                  </label>
                  <input
                    id="cap-rev-flows"
                    data-testid="capacity-flows-input"
                    type="number"
                    min={1}
                    step={1}
                    value={flowsInput}
                    onChange={(e) => setFlowsInput(e.target.value)}
                    className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                  />
                  <p className="vt-num text-xs text-vt-muted-text">
                    Atual: {nf.format(entitlements.max_active_flows)}
                  </p>
                </div>
              </div>

              {/* Módulos adicionais */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                  Módulos adicionais (opcional)
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ENABLED_MODULE_ORDER.map((mod) => {
                    const alreadyEnabled = entitlements.enabled_modules.includes(mod);
                    const selected = requestedModules.includes(mod);
                    return (
                      <label
                        key={mod}
                        className={cn(
                          "flex items-start gap-2.5 rounded-inner-card border p-3 text-xs transition-colors",
                          alreadyEnabled
                            ? "cursor-default border-vt-border-subtle bg-vt-surface-subtle opacity-80"
                            : selected
                              ? "cursor-pointer border-vt-orange-deep bg-vt-orange-mist/40"
                              : "cursor-pointer border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-subtle",
                        )}
                      >
                        <input
                          type="checkbox"
                          disabled={alreadyEnabled}
                          checked={alreadyEnabled || selected}
                          data-testid={`capacity-module-${mod}`}
                          onChange={() => {
                            if (!alreadyEnabled) toggleModule(mod);
                          }}
                          className="mt-0.5 size-4 shrink-0 rounded border-vt-border-control accent-vt-orange-deep"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-vt-graphite">
                            {ENABLED_MODULE_LABELS[mod]}
                          </span>
                          <span className="mt-0.5 block text-xs text-vt-muted-text">
                            {alreadyEnabled
                              ? "Já habilitado no contrato atual"
                              : "Solicitar habilitação"}
                          </span>
                        </span>
                        {alreadyEnabled && (
                          <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-vt-success" />
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Observações operacionais */}
              <div className="space-y-1.5">
                <label
                  htmlFor="cap-rev-notes"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Contexto operacional e prazo desejado *
                </label>
                <textarea
                  id="cap-rev-notes"
                  data-testid="capacity-notes-input"
                  rows={3}
                  required
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Expansão da auditoria fiscal para 12 novas filiais no próximo mês e entrada de 3 novos agentes."
                  className="w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                />
              </div>

              <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-4 py-3 text-xs leading-relaxed text-vt-muted-text">
                Nenhuma cobrança é realizada diretamente na plataforma. O pedido é encaminhado ao
                atendimento comercial da Vértice para revisão contratual e atualização das cotas.
              </div>
            </div>

            {/* Rodapé 100% opaco com CTA primário único */}
            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <VtButton
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={requestMutation.isPending}
              >
                Cancelar
              </VtButton>
              <VtButton
                type="submit"
                variant="primary"
                data-testid="capacity-revision-submit-btn"
                disabled={requestMutation.isPending}
              >
                {requestMutation.isPending ? (
                  <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                ) : (
                  <ArrowUpRight aria-hidden className="size-4" />
                )}
                Enviar solicitação
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
