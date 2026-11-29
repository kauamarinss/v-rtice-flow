import { useEffect, useRef, useState } from "react";
import { Check, FlaskConical, Send, Sparkles, Wand2 } from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";
import type { WorkflowGraph } from "@/types/verticeApi";
import {
  NODE_KIND_META,
  buildAssistantProposal,
  hasQuarantinePort,
  type AssistantProposal,
} from "./graphUtils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  proposal?: AssistantProposal;
  applied?: boolean;
}

export interface AssistantPanelProps {
  workflowId: string;
  starterPrompt?: string;
  currentGraph: WorkflowGraph;
  onApplyProposal: (proposal: AssistantProposal) => void;
}

const TEST_PROMPTS = [
  "Adicionar validação cadastral com porta de quarentena e aprovação acima de R$ 15.000,00",
  "Incluir agente de IA para análise de divergências antes da alçada humana",
  "Estruturar conciliação DDA bancário × títulos ERP com aprovação financeira",
];

export function AssistantPanel({
  workflowId,
  starterPrompt,
  currentGraph,
  onApplyProposal,
}: AssistantPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const proposalCounterRef = useRef(1);
  const initializedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (initializedForRef.current === workflowId) return;
    initializedForRef.current = workflowId;
    proposalCounterRef.current = 1;

    if (starterPrompt?.trim()) {
      const initialProposal = buildAssistantProposal(starterPrompt, currentGraph, 1);
      proposalCounterRef.current = 2;
      setMessages([
        {
          id: "msg_starter_user",
          role: "user",
          text: starterPrompt.trim(),
        },
        {
          id: "msg_starter_assistant",
          role: "assistant",
          text: initialProposal.summary,
          proposal: initialProposal,
          applied: false,
        },
      ]);
    } else {
      setMessages([
        {
          id: "msg_welcome",
          role: "assistant",
          text: "Descreva uma regra de negócio, exceção ou alçada que deseja incluir. Gero uma proposta estruturada de etapas pronta para aplicar no grafo.",
        },
      ]);
    }
  }, [workflowId, starterPrompt, currentGraph]);

  const submitPrompt = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const seq = proposalCounterRef.current++;
    const proposal = buildAssistantProposal(trimmed, currentGraph, seq);

    setMessages((prev) => [
      ...prev,
      {
        id: `msg_u_${seq}`,
        role: "user",
        text: trimmed,
      },
      {
        id: `msg_a_${seq}`,
        role: "assistant",
        text: proposal.summary,
        proposal,
        applied: false,
      },
    ]);
    setInput("");
  };

  const handleApply = (msgId: string, proposal: AssistantProposal) => {
    onApplyProposal(proposal);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, applied: true } : m)),
    );
  };

  return (
    <div data-testid="assistant-panel" className="flex h-full flex-col gap-3">
      {/* Selo explícito UI-HONESTY-01 */}
      <div className="rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3 py-2 text-[11px] font-semibold text-vt-warning">
        <span className="inline-flex items-center gap-1.5">
          <FlaskConical aria-hidden className="size-3.5 shrink-0" />
          Simulação visual de interface · sem chamada a LLM externo
        </span>
      </div>

      {/* Histórico da conversa */}
      <div className="flex max-h-[360px] flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              "rounded-inner-card border p-3 text-xs leading-relaxed",
              msg.role === "user"
                ? "border-vt-orange-deep/20 bg-vt-orange-mist/45 text-vt-graphite"
                : "border-vt-border-subtle bg-vt-surface-subtle text-vt-graphite",
            )}
          >
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold">
              {msg.role === "assistant" ? (
                <>
                  <Sparkles aria-hidden className="size-3 text-vt-ai" />
                  <span className="text-vt-ai">Assistente Vértice</span>
                </>
              ) : (
                <span className="text-vt-orange-deep">Seu briefing</span>
              )}
            </div>
            <p>{msg.text}</p>

            {msg.proposal && (
              <div
                data-testid={`assistant-proposal-${msg.proposal.id}`}
                className="mt-2.5 space-y-2 rounded-[10px] border border-vt-border-subtle bg-vt-surface p-2.5"
              >
                <p className="text-[11px] font-semibold text-vt-muted-text">
                  Proposta estruturada ({msg.proposal.nodes.length} etapa(s) ·{" "}
                  {msg.proposal.mode === "replace" ? "estrutura inicial" : "acréscimo ao grafo"}):
                </p>
                <ul className="space-y-1">
                  {msg.proposal.nodes.map((node) => {
                    const meta = NODE_KIND_META[node.kind];
                    const Icon = meta.icon;
                    return (
                      <li
                        key={node.id}
                        className="flex items-center gap-2 text-[11px] text-vt-graphite"
                      >
                        <span
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-md",
                            meta.iconBoxClass,
                          )}
                        >
                          <Icon aria-hidden className="size-3" />
                        </span>
                        <span className="truncate font-medium">{node.label}</span>
                        {hasQuarantinePort(node) && (
                          <span className="ml-auto shrink-0 rounded-pill bg-vt-reconciliation-bg px-1.5 py-0.5 text-[10px] font-semibold text-vt-reconciliation">
                            quarentena
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <VtButton
                  size="sm"
                  variant="secondary"
                  disabled={msg.applied}
                  onClick={() => handleApply(msg.id, msg.proposal!)}
                  className="mt-1 w-full"
                >
                  {msg.applied ? (
                    <>
                      <Check aria-hidden className="size-3.5 text-vt-success" />
                      Sugestão aplicada no grafo
                    </>
                  ) : (
                    <>
                      <Wand2 aria-hidden className="size-3.5 text-vt-ai" />
                      Aplicar sugestão no grafo
                    </>
                  )}
                </VtButton>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Sugestões rápidas */}
      <div className="flex flex-wrap gap-1.5">
        {TEST_PROMPTS.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => submitPrompt(sample)}
            className="rounded-pill border border-vt-border bg-vt-surface px-2.5 py-1 text-left text-[11px] font-medium text-vt-muted-text transition-colors hover:border-vt-ai/40 hover:bg-vt-ai-bg/50 hover:text-vt-graphite"
          >
            {sample.length > 52 ? `${sample.slice(0, 50)}…` : sample}
          </button>
        ))}
      </div>

      {/* Caixa de prompt */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitPrompt(input);
        }}
        className="flex flex-col gap-2 border-t border-vt-border-subtle pt-3"
      >
        <label htmlFor="assistant-prompt-input" className="sr-only">
          Enviar instrução ao Assistente Vértice
        </label>
        <textarea
          id="assistant-prompt-input"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Descreva uma etapa, regra ou alçada para propor no grafo…"
          className="w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-xs text-vt-graphite placeholder:text-vt-muted-text"
        />
        <VtButton
          type="submit"
          size="sm"
          variant="secondary"
          disabled={!input.trim()}
          className="w-full"
        >
          <Send aria-hidden className="size-3.5" />
          Gerar proposta de etapas
        </VtButton>
      </form>
    </div>
  );
}
