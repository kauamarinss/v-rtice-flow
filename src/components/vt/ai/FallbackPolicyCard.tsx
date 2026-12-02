import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  GitBranch,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import {
  AI_FALLBACK_TRIGGER_DESCRIPTIONS,
  AI_FALLBACK_TRIGGER_LABELS,
} from "@/lib/ai";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import type {
  AiFallbackChainEntry,
  AiFallbackPolicy,
  AiFallbackTrigger,
  AiProviderConfig,
} from "@/types/verticeApi";

export interface FallbackPolicyCardProps {
  providers: AiProviderConfig[];
  policy: AiFallbackPolicy;
}

const ALL_TRIGGERS: readonly AiFallbackTrigger[] = [
  "rate_limit_429",
  "timeout",
  "provider_5xx",
];

const POSITION_LABELS = ["1º Primário", "2º Secundário", "3º Terciário", "4º Contingência"];

export function FallbackPolicyCard({ providers, policy }: FallbackPolicyCardProps) {
  const qc = useQueryClient();
  const eligibleProviders = useMemo(
    () => providers.filter((p) => p.status !== "planned_local"),
    [providers],
  );
  const providerById = useMemo(
    () => new Map(eligibleProviders.map((p) => [p.id, p])),
    [eligibleProviders],
  );

  const [enabled, setEnabled] = useState(policy.enabled);
  const [triggers, setTriggers] = useState<AiFallbackTrigger[]>(policy.trigger_on);
  const [chain, setChain] = useState<AiFallbackChainEntry[]>(policy.ordered_chain);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setEnabled(policy.enabled);
    setTriggers(policy.trigger_on);
    setChain(policy.ordered_chain);
    setFormError(null);
  }, [policy]);

  const saveMutation = useMutation({
    mutationFn: () =>
      getApiClient().saveAiFallbackPolicy({
        enabled,
        trigger_on: triggers,
        ordered_chain: chain,
      }),
    onSuccess: async () => {
      setFormError(null);
      await qc.invalidateQueries({ queryKey: ["ai-fallback-policy"] });
      toast.success("Política de fallback e roteamento salva localmente.");
    },
    onError: (err: Error) => {
      setFormError(err.message || "Não foi possível salvar a política de fallback.");
    },
  });

  const toggleTrigger = (trigger: AiFallbackTrigger) => {
    setTriggers((prev) =>
      prev.includes(trigger) ? prev.filter((t) => t !== trigger) : [...prev, trigger],
    );
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= chain.length) return;
    setChain((prev) => {
      const next = [...prev];
      const current = next[index];
      const swapped = next[target];
      if (!current || !swapped) return prev;
      next[index] = swapped;
      next[target] = current;
      return next;
    });
  };

  const updateStepProvider = (index: number, providerId: string) => {
    const prov = providerById.get(providerId);
    if (!prov) return;
    setChain((prev) =>
      prev.map((entry, idx) =>
        idx === index ? { provider_id: prov.id, model_id: prov.default_model_id } : entry,
      ),
    );
  };

  const updateStepModel = (index: number, modelId: string) => {
    setChain((prev) =>
      prev.map((entry, idx) => (idx === index ? { ...entry, model_id: modelId } : entry)),
    );
  };

  const removeStep = (index: number) => {
    setChain((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addStep = () => {
    const usedIds = new Set(chain.map((c) => c.provider_id));
    const nextCandidate =
      eligibleProviders.find((p) => !usedIds.has(p.id)) ?? eligibleProviders[0];
    if (!nextCandidate) return;
    setChain((prev) => [
      ...prev,
      { provider_id: nextCandidate.id, model_id: nextCandidate.default_model_id },
    ]);
  };

  return (
    <OpaqueSurface
      variant="card"
      data-testid="fallback-policy-card"
      className="space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-ai-bg text-vt-ai">
            <GitBranch aria-hidden className="size-4" />
          </span>
          <div>
            <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
              Política de Fallback & Roteamento
            </h2>
            <p className="mt-0.5 text-sm text-vt-muted-text">
              Defina a ordem de contingência automática entre provedores em caso de limite de taxa,
              latência excessiva ou indisponibilidade.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2 text-xs font-semibold text-vt-graphite">
          <span>{enabled ? "Fallback ativo" : "Fallback desativado"}</span>
          <Switch
            data-testid="fallback-enabled-switch"
            checked={enabled}
            onCheckedChange={setEnabled}
            aria-label="Ativar fallback automático entre provedores"
          />
        </label>
      </div>

      {/* Gatilhos de acionamento */}
      <div className="space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
          Gatilhos de acionamento
        </p>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {ALL_TRIGGERS.map((trigger) => {
            const checked = triggers.includes(trigger);
            return (
              <label
                key={trigger}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-inner-card border p-3.5 transition-colors",
                  checked
                    ? "border-vt-orange-deep/40 bg-vt-orange-mist/40"
                    : "border-vt-border-subtle bg-vt-surface-subtle hover:bg-vt-surface-hover/60",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTrigger(trigger)}
                  data-testid={`fallback-trigger-${trigger}`}
                  className="mt-0.5 size-4 rounded border-vt-border-control accent-vt-orange-deep"
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-vt-graphite">
                    {AI_FALLBACK_TRIGGER_LABELS[trigger]}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-vt-muted-text">
                    {AI_FALLBACK_TRIGGER_DESCRIPTIONS[trigger]}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Cadeia ordenada primário -> secundário -> terciário */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
            Cadeia ordenada de roteamento
          </p>
          <VtButton
            size="sm"
            variant="secondary"
            data-testid="fallback-add-step-btn"
            disabled={eligibleProviders.length === 0 || chain.length >= 5}
            onClick={addStep}
          >
            <Plus aria-hidden className="size-3.5" />
            Adicionar etapa
          </VtButton>
        </div>

        <div className="space-y-2.5">
          {chain.map((entry, idx) => {
            const prov = providerById.get(entry.provider_id);
            const models = prov?.available_models ?? [];
            const posLabel = POSITION_LABELS[idx] ?? `${idx + 1}º Contingência`;

            return (
              <div
                key={`${entry.provider_id}-${idx}`}
                data-testid={`fallback-step-${idx}`}
                className="flex flex-wrap items-center gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5"
              >
                <span
                  className={cn(
                    "vt-num inline-flex min-w-[104px] items-center justify-center rounded-pill px-2.5 py-1 text-xs font-semibold",
                    idx === 0
                      ? "bg-vt-ai-bg text-vt-ai"
                      : "border border-vt-border-subtle bg-vt-surface text-vt-graphite",
                  )}
                >
                  {posLabel}
                </span>

                {prov && (
                  <ProviderLogo
                    brandKey={prov.kind}
                    name={prov.display_name}
                    size="sm"
                  />
                )}

                <div className="grid min-w-[240px] flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label={`Provedor da etapa ${idx + 1}`}
                    value={entry.provider_id}
                    onChange={(e) => updateStepProvider(idx, e.target.value)}
                    className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-2.5 text-xs font-medium text-vt-graphite"
                  >
                    {eligibleProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.display_name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`Modelo da etapa ${idx + 1}`}
                    value={entry.model_id}
                    onChange={(e) => updateStepModel(idx, e.target.value)}
                    className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
                  >
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1">
                  <VtButton
                    size="sm"
                    variant="ghost"
                    aria-label={`Mover etapa ${idx + 1} para cima`}
                    data-testid={`fallback-move-up-${idx}`}
                    disabled={idx === 0}
                    onClick={() => moveStep(idx, -1)}
                    className="px-2"
                  >
                    <ArrowUp aria-hidden className="size-3.5" />
                  </VtButton>
                  <VtButton
                    size="sm"
                    variant="ghost"
                    aria-label={`Mover etapa ${idx + 1} para baixo`}
                    data-testid={`fallback-move-down-${idx}`}
                    disabled={idx === chain.length - 1}
                    onClick={() => moveStep(idx, 1)}
                    className="px-2"
                  >
                    <ArrowDown aria-hidden className="size-3.5" />
                  </VtButton>
                  <VtButton
                    size="sm"
                    variant="ghost"
                    aria-label={`Remover etapa ${idx + 1}`}
                    data-testid={`fallback-remove-${idx}`}
                    disabled={chain.length <= 1}
                    onClick={() => removeStep(idx)}
                    className="px-2 text-vt-danger hover:bg-vt-danger-bg hover:text-vt-danger"
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                  </VtButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {formError && (
        <p
          role="alert"
          className="rounded-control bg-vt-danger-bg px-3 py-2 text-xs font-medium text-vt-danger"
        >
          {formError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle pt-4">
        <p className="text-xs text-vt-muted-text">
          Política aplicada em simulação visual local; o roteamento real entre APIs de IA será
          executado pelo orquestrador FastAPI.
        </p>
        <VtButton
          variant="secondary"
          disabled={saveMutation.isPending}
          data-testid="save-fallback-policy-btn"
          onClick={() => saveMutation.mutate()}
        >
          <Save aria-hidden className="size-4" />
          Salvar política de fallback
        </VtButton>
      </div>
    </OpaqueSurface>
  );
}
