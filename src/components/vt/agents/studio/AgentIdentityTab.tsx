import { Bot, Network } from "lucide-react";
import { VtSelect } from "@/components/vt/surfaces";
import type { AgentStudioDraft } from "@/domain/agentStudio";
import {
  AGENT_ROLE_KIND_DESCRIPTIONS,
  AGENT_ROLE_KIND_LABELS,
  AGENT_SHARE_SCOPE_LABELS,
  AGENT_SHARE_SCOPE_ORDER,
  AGENT_TONE_DESCRIPTIONS,
  AGENT_TONE_LABELS,
  AGENT_TONE_ORDER,
} from "@/lib/ai";
import { cn } from "@/lib/utils";
import type { AgentShareScope } from "@/types/verticeApi";

export interface AgentIdentityTabProps {
  draft: AgentStudioDraft;
  versionSummary: string;
  onUpdateDraft: (patch: Partial<AgentStudioDraft>) => void;
  onChangeVersionSummary: (value: string) => void;
}

export function AgentIdentityTab({
  draft,
  versionSummary,
  onUpdateDraft,
  onChangeVersionSummary,
}: AgentIdentityTabProps) {
  return (
    <div data-testid="studio-panel-identity" className="space-y-5">
      <div>
        <p className="mb-2 text-xs font-semibold text-vt-graphite">Tipo do agente</p>
        <div
          role="radiogroup"
          aria-label="Tipo do agente"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          {(["specialist", "coordinator"] as const).map((kind) => {
            const selected = draft.role_kind === kind;
            const Icon = kind === "coordinator" ? Network : Bot;
            return (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`identity-role-${kind}`}
                onClick={() => onUpdateDraft({ role_kind: kind })}
                className={cn(
                  "flex items-start gap-3 rounded-inner-card border p-3.5 text-left transition-colors",
                  selected
                    ? "border-vt-ai bg-vt-ai-bg/55 shadow-vt-xs"
                    : "border-vt-border-subtle bg-vt-surface hover:border-vt-border",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px]",
                    selected ? "bg-vt-ai text-vt-on-accent" : "bg-vt-ai-bg text-vt-ai",
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-vt-graphite">
                    {AGENT_ROLE_KIND_LABELS[kind]}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                    {AGENT_ROLE_KIND_DESCRIPTIONS[kind]}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="agent-department-input"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Departamento / área responsável
          </label>
          <input
            id="agent-department-input"
            type="text"
            value={draft.department_label}
            onChange={(ev) => onUpdateDraft({ department_label: ev.target.value })}
            className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
          />
        </div>

        <div>
          <label
            htmlFor="agent-share-scope"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Escopo de compartilhamento interno
          </label>
          <VtSelect
            id="agent-share-scope"
            value={draft.shared_with}
            onChange={(ev) => onUpdateDraft({ shared_with: ev.target.value as AgentShareScope })}
            containerClassName="mt-1.5"
          >
            {AGENT_SHARE_SCOPE_ORDER.map((scope) => (
              <option key={scope} value={scope}>
                {AGENT_SHARE_SCOPE_LABELS[scope]}
              </option>
            ))}
          </VtSelect>
        </div>
      </div>

      <div>
        <label
          htmlFor="agent-description-input"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Descrição executiva
        </label>
        <input
          id="agent-description-input"
          type="text"
          value={draft.description}
          onChange={(ev) => onUpdateDraft({ description: ev.target.value })}
          className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold text-vt-graphite">Tom e personalidade</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {AGENT_TONE_ORDER.map((tone) => {
            const selected = draft.tone === tone;
            return (
              <button
                key={tone}
                type="button"
                onClick={() => onUpdateDraft({ tone })}
                className={cn(
                  "rounded-inner-card border p-3 text-left transition-colors",
                  selected
                    ? "border-vt-orange-deep bg-vt-orange-mist/45"
                    : "border-vt-border-subtle bg-vt-surface hover:border-vt-border",
                )}
              >
                <p className="text-xs font-semibold text-vt-graphite">{AGENT_TONE_LABELS[tone]}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-vt-muted-text">
                  {AGENT_TONE_DESCRIPTIONS[tone]}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label
          htmlFor="agent-instructions-input"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Prompt de instruções do agente
        </label>
        <textarea
          id="agent-instructions-input"
          data-testid="agent-instructions-textarea"
          rows={6}
          value={draft.instructions}
          onChange={(ev) => onUpdateDraft({ instructions: ev.target.value })}
          className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3.5 py-2.5 text-sm leading-relaxed text-vt-graphite"
        />
      </div>

      <div>
        <label
          htmlFor="agent-structured-rules-input"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Regras de saída estruturada (JSON / contrato de resposta)
        </label>
        <textarea
          id="agent-structured-rules-input"
          rows={3}
          value={draft.structured_output_rules}
          onChange={(ev) => onUpdateDraft({ structured_output_rules: ev.target.value })}
          placeholder='Ex.: Retornar JSON com campos obrigatórios { "classification": string, "divergence_cents": integer }.'
          className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3.5 py-2 font-mono text-xs text-vt-graphite placeholder:font-sans placeholder:text-vt-muted-text"
        />
      </div>

      <div>
        <label
          htmlFor="agent-version-summary"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Nota desta versão (opcional — registrada no histórico ao salvar)
        </label>
        <input
          id="agent-version-summary"
          type="text"
          value={versionSummary}
          onChange={(ev) => onChangeVersionSummary(ev.target.value)}
          placeholder="Ex.: Refinada regra de tolerância e adicionada conferência no WMS"
          className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
        />
      </div>
    </div>
  );
}
