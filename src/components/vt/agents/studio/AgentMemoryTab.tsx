import { FlaskConical, Plus, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { VtButton } from "@/components/vt/surfaces";
import { clampMaxTokensPerRun, clampMemoryWindow } from "@/domain/agentStudio";
import { isMockMode } from "@/services/apiClient";
import type { AgentMemoryConfig } from "@/types/verticeApi";

export interface AgentMemoryTabProps {
  memory: AgentMemoryConfig;
  costCapInput: string;
  newContextSource: string;
  onUpdateMemory: (updater: (prev: AgentMemoryConfig) => AgentMemoryConfig) => void;
  onChangeCostCap: (rawValue: string) => void;
  onChangeNewContextSource: (value: string) => void;
  onAddContextSource: () => void;
  onRemoveContextSource: (source: string) => void;
}

export function AgentMemoryTab({
  memory,
  costCapInput,
  newContextSource,
  onUpdateMemory,
  onChangeCostCap,
  onChangeNewContextSource,
  onAddContextSource,
  onRemoveContextSource,
}: AgentMemoryTabProps) {
  return (
    <div data-testid="studio-panel-memory" className="space-y-5">
      <div>
        <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
          Memória, Limites de Execução &amp; Governança
        </h2>
        <p className="mt-0.5 text-xs text-vt-muted-text">
          Defina retenção de contexto, tetos exatos de tokens/custo em centavos inteiros e travas
          humanas obrigatórias.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label
            htmlFor="memory-window-input"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Janela de memória (mensagens)
          </label>
          <input
            id="memory-window-input"
            type="number"
            min={0}
            max={100}
            step={1}
            value={memory.short_term_window_messages}
            onChange={(ev) =>
              onUpdateMemory((prev) => ({
                ...prev,
                short_term_window_messages: clampMemoryWindow(ev.target.value),
              }))
            }
            className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
          />
        </div>

        <div>
          <label
            htmlFor="memory-max-tokens-input"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Teto de tokens por execução
          </label>
          <input
            id="memory-max-tokens-input"
            type="number"
            min={256}
            step={500}
            value={memory.max_tokens_per_run}
            onChange={(ev) =>
              onUpdateMemory((prev) => ({
                ...prev,
                max_tokens_per_run: clampMaxTokensPerRun(ev.target.value),
              }))
            }
            className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
          />
        </div>

        <div>
          <label
            htmlFor="memory-max-cost-input"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Teto de custo por execução (R$)
          </label>
          <input
            id="memory-max-cost-input"
            type="text"
            value={costCapInput}
            onChange={(ev) => onChangeCostCap(ev.target.value)}
            placeholder="1,50"
            className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
          />
          <p className="vt-num mt-1 text-[11px] text-vt-muted-text">
            Armazenado como {memory.max_cost_per_run_cents} centavos inteiros.
          </p>
        </div>
      </div>

      {/* Travas booleanas */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
          <div>
            <p className="text-xs font-semibold text-vt-graphite">
              Persistir contexto por entidade
            </p>
            <p className="mt-0.5 text-[11px] text-vt-muted-text">
              Mantém histórico resumido por CNPJ, SKU ou conta comercial entre execuções da mesma
              organização.
            </p>
          </div>
          <Switch
            checked={memory.persist_entity_context}
            onCheckedChange={(checked) =>
              onUpdateMemory((prev) => ({ ...prev, persist_entity_context: checked }))
            }
            aria-label="Persistir contexto por entidade"
          />
        </div>

        <div className="flex items-center justify-between gap-4 rounded-inner-card border border-vt-warning/35 bg-vt-warning-bg/55 p-4">
          <div>
            <p className="text-xs font-semibold text-vt-graphite">
              Exigir aprovação humana em escritas externas
            </p>
            <p className="mt-0.5 text-[11px] text-vt-muted-text">
              Bloqueia qualquer escrita em ERP, CRM ou mensageria até que um aprovador autorize na
              Central de operações.
            </p>
          </div>
          <Switch
            data-testid="require-approval-writes-switch"
            checked={memory.require_human_approval_for_writes}
            onCheckedChange={(checked) =>
              onUpdateMemory((prev) => ({
                ...prev,
                require_human_approval_for_writes: checked,
              }))
            }
            aria-label="Exigir aprovação humana em escritas externas"
          />
        </div>
      </div>

      {/* Fontes de contexto */}
      <div className="space-y-2.5">
        <p className="text-xs font-semibold text-vt-graphite">Fontes de contexto autorizadas</p>
        <div className="flex gap-2">
          <input
            type="text"
            value={newContextSource}
            onChange={(ev) => onChangeNewContextSource(ev.target.value)}
            placeholder="Ex.: Política de descontos Q4 ou tabela NCM homologada…"
            className="h-10 flex-1 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite placeholder:text-vt-muted-text"
          />
          <VtButton
            size="md"
            variant="secondary"
            disabled={!newContextSource.trim()}
            onClick={onAddContextSource}
          >
            <Plus aria-hidden className="size-3.5" />
            Adicionar
          </VtButton>
        </div>

        {memory.context_sources.length === 0 ? (
          <p className="text-xs text-vt-muted-text">
            Nenhuma fonte adicional cadastrada — o agente usará apenas o payload da execução.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {memory.context_sources.map((src) => (
              <li
                key={src}
                className="inline-flex items-center gap-1.5 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-3 py-1 text-xs font-medium text-vt-graphite"
              >
                <span>{src}</span>
                <button
                  type="button"
                  aria-label={`Remover fonte ${src}`}
                  onClick={() => onRemoveContextSource(src)}
                  className="rounded-full p-0.5 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
                >
                  <X aria-hidden className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {isMockMode && (
        <div className="flex items-center gap-2 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3.5 py-2 text-[11px] font-medium text-vt-warning">
          <FlaskConical aria-hidden className="size-3.5 shrink-0" />
          Modo Protótipo (Mocks Locais): limites e travas são aplicados localmente na simulação; a
          aplicação em produção ocorrerá no motor FastAPI.
        </div>
      )}
    </div>
  );
}
