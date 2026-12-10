import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Bot,
  FlaskConical,
  Network,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/vt/EmptyState";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { formatTokensExact } from "@/lib/ai";
import { formatCentsBRL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient } from "@/services/apiClient";
import type { AgentEntity, AgentPlaygroundMessage } from "@/types/verticeApi";

export interface AgentPlaygroundPanelProps {
  agent: AgentEntity;
  resolvedModelLabel: string;
  hasUnsavedChanges: boolean;
}

function getSuggestedPromptsForAgent(agent: AgentEntity): readonly string[] {
  if (agent.role_kind === "coordinator") {
    return [
      "Avalie se há risco simultâneo de divergência fiscal na doca e ruptura Curva A hoje e delegue aos especialistas.",
      "Consolide as prioridades críticas do dia e proponha o plano de ação governado.",
    ];
  }
  const lower = `${agent.name} ${agent.department_label}`.toLowerCase();
  if (lower.includes("fiscal") || lower.includes("3-way") || lower.includes("sped")) {
    return [
      "NFe 080.412 chegou com preço +1,8% acima do pedido PO-4500198420 e recebimento integral na Doca 02. Qual a recomendação?",
      "Simule a conferência de um lote com divergência de CNPJ e NCM inválido.",
    ];
  }
  if (lower.includes("ruptura") || lower.includes("compras") || lower.includes("estoque")) {
    return [
      "SKU-RES-8801 está com 3,5 dias de cobertura e lote sugerido de R$ 264.500,00. Devemos emitir pedido?",
      "Projete risco de ruptura para itens Curva A considerando lead time de 7 dias.",
    ];
  }
  return [
    `Simule a execução completa de ${agent.name} para um caso prioritário com verificação de governança.`,
    "Explique quais ferramentas seriam consultadas e se haveria pausa para aprovação humana.",
  ];
}

export function AgentPlaygroundPanel({
  agent,
  resolvedModelLabel,
  hasUnsavedChanges,
}: AgentPlaygroundPanelProps) {
  const [messages, setMessages] = useState<AgentPlaygroundMessage[]>([]);
  const [promptInput, setPromptInput] = useState("");

  useEffect(() => {
    setMessages([]);
    setPromptInput("");
  }, [agent.id]);

  const runMutation = useMutation({
    mutationFn: (prompt: string) => getApiClient().runAgentPlayground(agent.id, prompt),
    onSuccess: (reply) => {
      setMessages((prev) => [...prev, reply]);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Falha ao executar simulação no Playground.");
    },
  });

  const submitPrompt = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || runMutation.isPending) return;

    const userMsg: AgentPlaygroundMessage = {
      id: `pg_u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      role: "user",
      content: trimmed,
      estimated_tokens: 0,
      estimated_cost_cents: 0,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setPromptInput("");
    runMutation.mutate(trimmed);
  };

  const quickPrompts = getSuggestedPromptsForAgent(agent);

  return (
    <OpaqueSurface
      variant="card"
      data-testid="agent-playground-panel"
      className="flex h-full flex-col gap-4"
    >
      {/* Cabeçalho do Playground */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-vt-ai-bg text-vt-ai">
              <Sparkles aria-hidden className="size-4" />
            </span>
            <div>
              <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
                Playground do Agente
              </h2>
              <p className="text-[11px] text-vt-muted-text">
                {agent.code} · {resolvedModelLabel}
              </p>
            </div>
          </div>
        </div>

        {messages.length > 0 && (
          <VtButton
            size="sm"
            variant="ghost"
            data-testid="clear-playground-btn"
            onClick={() => setMessages([])}
          >
            <RotateCcw aria-hidden className="size-3.5" />
            Limpar teste
          </VtButton>
        )}
      </div>

      {/* Selo permanente obrigatório UI-HONESTY-01 */}
      <div
        data-testid="playground-honesty-badge"
        className="rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3 py-2 text-[11px] font-semibold text-vt-warning"
      >
        <span className="inline-flex items-center gap-1.5">
          <FlaskConical aria-hidden className="size-3.5 shrink-0" />
          Simulação visual de interface · sem chamada a LLM externo
        </span>
      </div>

      {hasUnsavedChanges && (
        <div className="rounded-[10px] border border-vt-info/30 bg-vt-info-bg/70 px-3 py-2 text-[11px] text-vt-info">
          Há alterações não salvas na configuração. Salve a versão antes de testar para refletir
          novas ferramentas ou instruções no trace simulado.
        </div>
      )}

      {/* Resumo compacto do estado salvo */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="vt-num inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-0.5 font-medium text-vt-graphite">
          <Wrench aria-hidden className="size-3 text-vt-muted-text" />
          {agent.tool_bindings.length} ferramenta(s)
        </span>
        {agent.role_kind === "coordinator" && (
          <span className="vt-num inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 font-semibold text-vt-ai">
            <Network aria-hidden className="size-3" />
            {agent.delegated_agent_ids.length} sub-agente(s)
          </span>
        )}
        <span className="vt-num inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-0.5 font-medium text-vt-muted-text">
          Teto {formatTokensExact(agent.memory_config.max_tokens_per_run)} tok ·{" "}
          {formatCentsBRL(agent.memory_config.max_cost_per_run_cents)}
        </span>
      </div>

      {/* Área de mensagens & trace simulado */}
      <div
        data-testid="playground-messages-list"
        className="flex min-h-[280px] max-h-[480px] flex-1 flex-col gap-3 overflow-y-auto pr-0.5"
      >
        {messages.length === 0 ? (
          <div className="my-auto">
            <EmptyState
              icon={Bot}
              title="Teste o comportamento do agente"
              description="Envie um cenário abaixo para visualizar o trace simulado de ferramentas, delegação multi-agente, pausas de aprovação e custo estimado."
            />
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              data-testid={`playground-message-${msg.role}`}
              className={cn(
                "rounded-inner-card border p-3.5 text-xs leading-relaxed",
                msg.role === "user"
                  ? "border-vt-orange-deep/20 bg-vt-orange-mist/45 text-vt-graphite"
                  : "border-vt-border-subtle bg-vt-surface-subtle text-vt-graphite",
              )}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold">
                {msg.role === "assistant" ? (
                  <span className="inline-flex items-center gap-1.5 text-vt-ai">
                    <Sparkles aria-hidden className="size-3" />
                    {agent.code} · {agent.name}
                  </span>
                ) : (
                  <span className="text-vt-orange-deep">Cenário de teste</span>
                )}
                <span className="vt-num font-normal text-vt-muted-text">
                  {formatDateTime(msg.created_at)}
                </span>
              </div>

              <p className="whitespace-pre-line">{msg.content}</p>

              {/* Bloco de delegação multi-agente simulada */}
              {msg.simulated_delegation && msg.simulated_delegation.length > 0 && (
                <div
                  data-testid="playground-trace-delegation"
                  className="mt-3 space-y-1.5 rounded-[10px] border border-vt-ai/25 bg-vt-ai-bg/55 p-2.5"
                >
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-vt-ai">
                    <Network aria-hidden className="size-3.5" />
                    Delegação multi-agente simulada ({msg.simulated_delegation.length})
                  </p>
                  <ul className="space-y-1">
                    {msg.simulated_delegation.map((entry) => (
                      <li key={entry} className="text-[11px] text-vt-graphite">
                        • {entry}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Bloco de ferramentas consultadas */}
              {msg.simulated_tool_calls && msg.simulated_tool_calls.length > 0 && (
                <div
                  data-testid="playground-trace-tools"
                  className="mt-3 space-y-1.5 rounded-[10px] border border-vt-border-subtle bg-vt-surface p-2.5"
                >
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-vt-graphite">
                    <Wrench aria-hidden className="size-3.5 text-vt-muted-text" />
                    Trace simulado de ferramentas ({msg.simulated_tool_calls.length})
                  </p>
                  <ul className="space-y-1.5">
                    {msg.simulated_tool_calls.map((call, idx) => (
                      <li
                        key={`${call.tool_label}-${idx}`}
                        className="rounded-md border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-semibold text-vt-graphite">{call.tool_label}</span>
                          <span className="rounded-pill bg-vt-surface px-2 py-0.5 text-[10px] font-semibold text-vt-muted-text border border-vt-border-subtle">
                            {call.permission_mode}
                          </span>
                        </div>
                        <p className="mt-0.5 text-vt-muted-text">{call.summary}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Alerta de pausa para aprovação humana */}
              {msg.would_pause_for_approval && (
                <div
                  data-testid="playground-trace-approval-pause"
                  className="mt-3 flex items-start gap-2 rounded-[10px] border border-vt-warning/35 bg-vt-warning-bg px-2.5 py-2 text-[11px] font-medium text-vt-warning"
                >
                  <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    Pausaria na fila de <strong>Aprovação humana</strong> antes de efetivar escritas
                    externas.
                  </span>
                </div>
              )}

              {/* Rodapé de tokens e custo estimado (inteiros exatos) */}
              {msg.role === "assistant" && (
                <div
                  data-testid="playground-trace-metrics"
                  className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle pt-2 text-[11px] text-vt-muted-text"
                >
                  <span className="vt-num">
                    Tokens estimados:{" "}
                    <strong className="text-vt-graphite">
                      {formatTokensExact(msg.estimated_tokens)}
                    </strong>
                  </span>
                  <span className="vt-num">
                    Custo estimado:{" "}
                    <strong className="text-vt-graphite">
                      {formatCentsBRL(msg.estimated_cost_cents)}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Sugestões rápidas de teste */}
      <div className="flex flex-wrap gap-1.5">
        {quickPrompts.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={runMutation.isPending}
            onClick={() => submitPrompt(sample)}
            className="rounded-pill border border-vt-border bg-vt-surface px-2.5 py-1 text-left text-[11px] font-medium text-vt-muted-text transition-colors hover:border-vt-ai/40 hover:bg-vt-ai-bg/50 hover:text-vt-graphite"
          >
            {sample.length > 56 ? `${sample.slice(0, 54)}…` : sample}
          </button>
        ))}
      </div>

      {/* Formulário de envio */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitPrompt(promptInput);
        }}
        className="space-y-2 border-t border-vt-border-subtle pt-3"
      >
        <label htmlFor="playground-prompt-input" className="sr-only">
          Cenário de teste no Playground
        </label>
        <textarea
          id="playground-prompt-input"
          data-testid="playground-prompt-input"
          rows={2}
          value={promptInput}
          onChange={(ev) => setPromptInput(ev.target.value)}
          placeholder="Descreva um cenário ou documento para simular a resposta do agente…"
          className="w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-xs text-vt-graphite placeholder:text-vt-muted-text"
        />
        <VtButton
          type="submit"
          size="sm"
          variant="secondary"
          data-testid="playground-submit-btn"
          disabled={!promptInput.trim() || runMutation.isPending}
          className="w-full"
        >
          <Play aria-hidden className="size-3.5" />
          {runMutation.isPending ? "Simulando execução…" : "Simular no Playground"}
        </VtButton>
      </form>
    </OpaqueSurface>
  );
}
