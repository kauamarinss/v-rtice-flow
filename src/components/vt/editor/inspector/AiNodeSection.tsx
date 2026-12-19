import { Link } from "@tanstack/react-router";
import { Bot } from "lucide-react";
import { VtSelect } from "@/components/vt/surfaces";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import {
  applyAgentSelection,
  applyDirectProviderSelection,
  type AiConfigMode,
} from "@/domain/nodeInspector";
import { cn } from "@/lib/utils";
import type { AgentSummary, AiProviderConfig, GraphNode } from "@/types/verticeApi";

export interface AiNodeSectionProps {
  node: GraphNode;
  aiMode: AiConfigMode;
  onAiModeChange: (mode: AiConfigMode) => void;
  agents: readonly AgentSummary[];
  aiProviders: readonly AiProviderConfig[];
  selectedProvider?: AiProviderConfig | undefined;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
}

export function AiNodeSection({
  node,
  aiMode,
  onAiModeChange,
  agents,
  aiProviders,
  selectedProvider,
  onUpdateNode,
}: AiNodeSectionProps) {
  return (
    <div className="space-y-3 rounded-inner-card border border-vt-ai/30 bg-vt-ai-bg/45 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-ai">
          <Bot aria-hidden className="size-3.5" />
          Configuração de IA
        </p>
        <div className="flex items-center gap-2 text-[11px] font-semibold text-vt-ai">
          <Link to="/agents" className="hover:underline">
            /agents
          </Link>
          <span>·</span>
          <Link to="/ai-providers" className="hover:underline">
            /ai-providers
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-vt-ai/20 bg-vt-surface p-0.5 text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => onAiModeChange("agent")}
          className={cn(
            "rounded-[8px] py-1.5 transition-colors",
            aiMode === "agent"
              ? "bg-vt-ai-bg text-vt-ai"
              : "text-vt-muted-text hover:text-vt-graphite",
          )}
        >
          Agente (/agents)
        </button>
        <button
          type="button"
          onClick={() => onAiModeChange("direct")}
          className={cn(
            "rounded-[8px] py-1.5 transition-colors",
            aiMode === "direct"
              ? "bg-vt-ai-bg text-vt-ai"
              : "text-vt-muted-text hover:text-vt-graphite",
          )}
        >
          Provedor direto
        </button>
      </div>

      {aiMode === "agent" ? (
        <div>
          <label
            htmlFor="inspector-agent-select"
            className="flex items-center gap-1.5 text-[11px] font-semibold text-vt-graphite"
          >
            {selectedProvider && (
              <ProviderLogo
                brandKey={selectedProvider.kind}
                name={selectedProvider.display_name}
                size="xs"
              />
            )}
            <span>Agente cadastrado na empresa</span>
          </label>
          <VtSelect
            size="sm"
            id="inspector-agent-select"
            value={node.agent_id ?? ""}
            onChange={(e) => {
              const agentId = e.target.value || null;
              onUpdateNode(node.id, (prev) => applyAgentSelection(prev, agentId, agents));
            }}
            containerClassName="mt-1"
          >
            <option value="">Selecionar agente do Estúdio…</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {a.name} (
                {a.role_kind === "coordinator" ? "Coordenador" : "Especialista"})
              </option>
            ))}
          </VtSelect>
        </div>
      ) : (
        <div className="space-y-2">
          <div>
            <label
              htmlFor="inspector-ai-provider"
              className="flex items-center gap-1.5 text-[11px] font-semibold text-vt-graphite"
            >
              {selectedProvider && (
                <ProviderLogo
                  brandKey={selectedProvider.kind}
                  name={selectedProvider.display_name}
                  size="xs"
                />
              )}
              <span>Provedor de IA (/ai-providers)</span>
            </label>
            <VtSelect
              size="sm"
              id="inspector-ai-provider"
              value={node.provider_id ?? ""}
              onChange={(e) => {
                const provId = e.target.value || null;
                onUpdateNode(node.id, (prev) =>
                  applyDirectProviderSelection(prev, provId, aiProviders),
                );
              }}
              containerClassName="mt-1"
            >
              <option value="">Herdar padrão da organização</option>
              {aiProviders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name} ({p.status === "active" ? "ativo" : p.status})
                </option>
              ))}
            </VtSelect>
          </div>

          {selectedProvider && (
            <div>
              <label
                htmlFor="inspector-ai-model"
                className="block text-[11px] font-semibold text-vt-graphite"
              >
                Modelo
              </label>
              <VtSelect
                size="sm"
                id="inspector-ai-model"
                value={node.model_id ?? selectedProvider.default_model_id}
                onChange={(e) =>
                  onUpdateNode(node.id, (prev) => ({
                    ...prev,
                    model_id: e.target.value,
                  }))
                }
                containerClassName="mt-1"
              >
                {selectedProvider.available_models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </VtSelect>
            </div>
          )}
        </div>
      )}

      <div>
        <label
          htmlFor="inspector-ai-prompt"
          className="block text-[11px] font-semibold text-vt-graphite"
        >
          Instrução / Prompt da tarefa de IA
        </label>
        <textarea
          id="inspector-ai-prompt"
          rows={2}
          value={String(node.config["ai_prompt"] ?? "")}
          onChange={(e) =>
            onUpdateNode(node.id, (prev) => ({
              ...prev,
              config: { ...prev.config, ai_prompt: e.target.value },
            }))
          }
          placeholder="Ex.: Analise divergências e recomende liberação ou glosa sem efetivar escrita externa."
          className="mt-1 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 py-1.5 text-xs text-vt-graphite placeholder:text-vt-muted-text"
        />
      </div>
    </div>
  );
}
