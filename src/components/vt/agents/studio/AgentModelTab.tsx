import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { VtSelect } from "@/components/vt/surfaces";
import type { EffectiveProviderModel } from "@/domain/agentStudio";
import { AI_FALLBACK_TRIGGER_LABELS, formatTemperatureTenths, formatTokensCompact } from "@/lib/ai";
import { formatCentsBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AiFallbackPolicy, AiProviderConfig } from "@/types/verticeApi";

export interface AgentModelTabProps {
  aiProviders: AiProviderConfig[];
  selectableProviders: AiProviderConfig[];
  orgDefaultProvider: AiProviderConfig | null;
  selectedProviderObj: AiProviderConfig | null;
  effectiveProviderModel: EffectiveProviderModel | null;
  fallbackPolicy: AiFallbackPolicy | undefined;
  draftProviderId: string | null;
  draftModelId: string | null;
  draftTemperatureTenths: number;
  onSelectProvider: (nextValue: string) => void;
  onSelectModel: (modelId: string) => void;
  onChangeTemperatureTenths: (tenths: number) => void;
}

export function AgentModelTab({
  aiProviders,
  selectableProviders,
  orgDefaultProvider,
  selectedProviderObj,
  effectiveProviderModel,
  fallbackPolicy,
  draftProviderId,
  draftModelId,
  draftTemperatureTenths,
  onSelectProvider,
  onSelectModel,
  onChangeTemperatureTenths,
}: AgentModelTabProps) {
  const logoProvider = selectedProviderObj ?? orgDefaultProvider;

  return (
    <div data-testid="studio-panel-model" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
            Provedor BYOK &amp; Modelo de IA
          </h2>
          <p className="mt-0.5 text-xs text-vt-muted-text">
            Alimentado diretamente pelos provedores ativos configurados em Provedores de IA para
            esta organização.
          </p>
        </div>
        <Link
          to="/ai-providers"
          className="inline-flex items-center gap-1 text-xs font-semibold text-vt-orange-deep hover:underline"
        >
          Configurar em Provedores de IA
          <ArrowUpRight aria-hidden className="size-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="agent-provider-select"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Provedor de IA
          </label>
          <div className="mt-1.5 flex items-center gap-2">
            {logoProvider && (
              <ProviderLogo
                brandKey={logoProvider.kind}
                name={logoProvider.display_name}
                size="md"
              />
            )}
            <VtSelect
              id="agent-provider-select"
              data-testid="agent-provider-select"
              value={draftProviderId ?? "org_default"}
              onChange={(ev) => onSelectProvider(ev.target.value)}
              containerClassName="min-w-0 flex-1"
            >
              <option value="org_default">
                Herdar padrão da organização
                {orgDefaultProvider ? ` (${orgDefaultProvider.display_name})` : ""}
              </option>
              {selectableProviders.map((prov) => (
                <option key={prov.id} value={prov.id}>
                  {prov.display_name} ({prov.default_model_id})
                </option>
              ))}
            </VtSelect>
          </div>
        </div>

        <div>
          <label
            htmlFor="agent-model-select"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Modelo específico
          </label>
          {selectedProviderObj ? (
            <VtSelect
              id="agent-model-select"
              data-testid="agent-model-select"
              value={draftModelId ?? selectedProviderObj.default_model_id}
              onChange={(ev) => onSelectModel(ev.target.value)}
              containerClassName="mt-1.5"
            >
              {selectedProviderObj.available_models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} · {formatTokensCompact(m.context_window_tokens)} ctx
                </option>
              ))}
            </VtSelect>
          ) : (
            <div className="mt-1.5 flex h-10 items-center rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 text-xs text-vt-muted-text">
              Herdado:{" "}
              <strong className="ml-1 font-mono text-vt-graphite">
                {orgDefaultProvider?.default_model_id ?? "padrão"}
              </strong>
            </div>
          )}
        </div>
      </div>

      {/* Detalhes de custo por 1M tokens do modelo efetivo (centavos inteiros) */}
      {effectiveProviderModel && (
        <div className="grid grid-cols-1 gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 sm:grid-cols-3">
          <div>
            <p className="text-[11px] text-vt-muted-text">Janela de contexto</p>
            <p className="vt-num mt-0.5 text-sm font-semibold text-vt-graphite">
              {formatTokensCompact(effectiveProviderModel.model.context_window_tokens)} tokens
            </p>
          </div>
          <div>
            <p className="text-[11px] text-vt-muted-text">Entrada / 1M tokens (demo)</p>
            <p className="vt-num mt-0.5 text-sm font-semibold text-vt-graphite">
              {formatCentsBRL(effectiveProviderModel.model.input_cost_per_1m_cents)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-vt-muted-text">Saída / 1M tokens (demo)</p>
            <p className="vt-num mt-0.5 text-sm font-semibold text-vt-graphite">
              {formatCentsBRL(effectiveProviderModel.model.output_cost_per_1m_cents)}
            </p>
          </div>
        </div>
      )}

      {/* Temperatura em décimos inteiros (0..10 -> 0,0 a 1,0, zero float) */}
      <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <label
              htmlFor="agent-temperature-range"
              className="text-xs font-semibold text-vt-graphite"
            >
              Temperatura (precisão vs. criatividade)
            </label>
            <p className="text-[11px] text-vt-muted-text">
              Escala inteira em décimos (0,0 = determinístico para auditoria; 1,0 = exploratório).
            </p>
          </div>
          <span
            data-testid="agent-temperature-display"
            className="vt-num rounded-pill border border-vt-border-subtle bg-vt-surface px-3 py-1 font-mono text-sm font-bold text-vt-graphite"
          >
            {formatTemperatureTenths(draftTemperatureTenths)}
          </span>
        </div>
        <input
          id="agent-temperature-range"
          type="range"
          min={0}
          max={10}
          step={1}
          value={draftTemperatureTenths}
          onChange={(ev) => onChangeTemperatureTenths(Number.parseInt(ev.target.value, 10))}
          className="mt-3 w-full accent-vt-orange-deep"
        />
        <div className="mt-1 flex justify-between font-mono text-[10px] text-vt-muted-text">
          <span>0,0 · Auditoria estrita</span>
          <span>0,5 · Equilibrado</span>
          <span>1,0 · Criativo</span>
        </div>
      </div>

      {/* Visualização do fallback ativo da organização */}
      <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-vt-graphite">
              Política de Fallback da organização
            </p>
            <p className="mt-0.5 text-[11px] text-vt-muted-text">
              {fallbackPolicy?.enabled
                ? `Ativa nos gatilhos: ${fallbackPolicy.trigger_on.map((t) => AI_FALLBACK_TRIGGER_LABELS[t]).join(", ")}.`
                : "Desativada para esta organização — configure em Provedores de IA."}
            </p>
          </div>
          <span
            className={cn(
              "rounded-pill px-2.5 py-0.5 text-[11px] font-semibold",
              fallbackPolicy?.enabled
                ? "bg-vt-success-bg text-vt-success"
                : "bg-vt-disabled-bg text-vt-muted-text",
            )}
          >
            {fallbackPolicy?.enabled ? "Fallback ativo" : "Fallback inativo"}
          </span>
        </div>

        {fallbackPolicy && fallbackPolicy.ordered_chain.length > 0 && (
          <ol className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {fallbackPolicy.ordered_chain.map((step, idx) => {
              const prov = aiProviders.find((p) => p.id === step.provider_id);
              return (
                <li
                  key={`${step.provider_id}-${step.model_id}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-[10px] border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 text-[11px]"
                >
                  <span className="vt-num font-mono font-semibold text-vt-orange-deep">
                    #{idx + 1}
                  </span>
                  {prov && <ProviderLogo brandKey={prov.kind} name={prov.display_name} size="xs" />}
                  <span className="font-medium text-vt-graphite">
                    {prov?.display_name ?? step.provider_id}
                  </span>
                  <span className="font-mono text-vt-muted-text">{step.model_id}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
