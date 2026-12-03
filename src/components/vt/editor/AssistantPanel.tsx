import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  Plus,
  Send,
  Sparkles,
  Wand2,
} from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { cn } from "@/lib/utils";
import type {
  AgentEntity,
  AiProviderConfig,
  ConnectorConnection,
  ConnectorDefinition,
  WorkflowGraph,
} from "@/types/verticeApi";
import {
  NODE_KIND_META,
  buildAssistantProposal,
  formatEdgeCondition,
  hasQuarantinePort,
  type AssistantProposal,
} from "./graphUtils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  proposal?: AssistantProposal;
  appliedMode?: "replace" | "append";
}

export interface AssistantPanelProps {
  workflowId: string;
  starterPrompt?: string;
  currentGraph: WorkflowGraph;
  connectors?: readonly ConnectorDefinition[];
  connections?: readonly ConnectorConnection[];
  agents?: readonly AgentEntity[];
  providers?: readonly AiProviderConfig[];
  onApplyProposal: (proposal: AssistantProposal, overrideMode?: "replace" | "append") => void;
}

const TEST_PROMPTS = [
  "Quando uma nova linha for adicionada no Google Sheets, consulte o cliente no HubSpot, analise com IA, atualize o cadastro e envie mensagem no Slack",
  "Adicionar validação cadastral com porta de quarentena e aprovação acima de R$ 15.000,00",
  "Estruturar conciliação DDA bancário × títulos ERP com aprovação financeira",
];

export function AssistantPanel({
  workflowId,
  starterPrompt,
  currentGraph,
  connectors = [],
  connections = [],
  agents = [],
  providers = [],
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
      const initialProposal = buildAssistantProposal(starterPrompt, currentGraph, 1, {
        connectors,
        connections,
        agents,
        providers,
      });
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
        },
      ]);
    } else {
      setMessages([
        {
          id: "msg_welcome",
          role: "assistant",
          text: "Descreva seu processo em linguagem natural (ex.: Google Sheets, HubSpot, Slack, ERP, IA e alçadas). Detecto integrações da empresa, valido dependências e gero uma proposta pronta para aplicar.",
        },
      ]);
    }
  }, [workflowId, starterPrompt, currentGraph, connectors, connections, agents, providers]);

  const submitPrompt = (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const seq = proposalCounterRef.current++;
    const proposal = buildAssistantProposal(trimmed, currentGraph, seq, {
      connectors,
      connections,
      agents,
      providers,
    });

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
      },
    ]);
    setInput("");
  };

  const handleApply = (
    msgId: string,
    proposal: AssistantProposal,
    overrideMode: "replace" | "append",
  ) => {
    onApplyProposal(proposal, overrideMode);
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, appliedMode: overrideMode } : m)),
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
      <div className="flex max-h-[390px] flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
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
                className="mt-2.5 space-y-2.5 rounded-[10px] border border-vt-border-subtle bg-vt-surface p-2.5"
              >
                {/* 1. Integrações identificadas + Validação de Dependências */}
                {msg.proposal.detectedIntegrations.length > 0 && (
                  <div
                    data-testid={`proposal-integrations-${msg.proposal.id}`}
                    className="space-y-1.5 border-b border-vt-border-subtle pb-2"
                  >
                    <p className="text-[11px] font-semibold text-vt-graphite">
                      Integrações identificadas & dependências
                    </p>
                    <ul className="space-y-1">
                      {msg.proposal.detectedIntegrations.map((dep) => {
                        const ok = dep.status === "connected";
                        return (
                          <li
                            key={dep.connectorSlug}
                            data-testid={`proposal-dep-${dep.connectorSlug}`}
                            className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]"
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium text-vt-graphite">
                              <ProviderLogo
                                brandKey={dep.connectorSlug}
                                name={dep.connectorName}
                                size="xs"
                              />
                              {dep.connectorName}
                            </span>
                            {ok ? (
                              <span className="inline-flex items-center gap-1 rounded-pill bg-vt-success-bg px-2 py-0.5 text-[10px] font-semibold text-vt-success">
                                <CheckCircle2 aria-hidden className="size-3" />
                                Conectada na empresa
                              </span>
                            ) : (
                              <Link
                                to="/integrations"
                                className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning hover:underline"
                              >
                                <AlertTriangle aria-hidden className="size-3" />
                                {dep.status === "needs_reauth"
                                  ? "Requer reconexão em /integrations"
                                  : "Requer conexão em /integrations"}
                                <ExternalLink aria-hidden className="size-2.5" />
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* 2. Agentes / modelos sugeridos */}
                {msg.proposal.suggestedAgents.length > 0 && (
                  <div className="space-y-1 border-b border-vt-border-subtle pb-2">
                    <p className="text-[11px] font-semibold text-vt-graphite">
                      Agente / modelo sugerido
                    </p>
                    {msg.proposal.suggestedAgents.map((ag, i) => {
                      const matchedAgent = ag.agentId
                        ? agents.find((a) => a.id === ag.agentId)
                        : undefined;
                      const matchedProvider =
                        providers.find((p) => p.id === matchedAgent?.provider_id) ??
                        providers.find((p) => p.is_default_provider) ??
                        providers.find((p) => p.status === "configured_demo");

                      return (
                        <div
                          key={i}
                          className="flex items-center justify-between gap-1.5 text-[11px]"
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-vt-ai">
                            {matchedProvider ? (
                              <ProviderLogo
                                brandKey={matchedProvider.kind}
                                name={matchedProvider.display_name}
                                size="xs"
                              />
                            ) : (
                              <Bot aria-hidden className="size-3 shrink-0" />
                            )}
                            <span className="truncate">{ag.name}</span>
                          </span>
                          <span className="shrink-0 rounded-pill bg-vt-ai-bg px-1.5 py-0.5 text-[10px] font-medium text-vt-ai">
                            {ag.modelLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 3. Prévia visual das etapas e ramificações */}
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-vt-muted-text">
                    Prévia das etapas ({msg.proposal.nodes.length}) e ramificações (
                    {msg.proposal.edges.length}):
                  </p>
                  <ul className="space-y-1">
                    {msg.proposal.nodes.map((node) => {
                      const meta = NODE_KIND_META[node.kind];
                      const Icon = meta.icon;
                      const branchConds = msg.proposal!.edges
                        .filter((ed) => ed.source === node.id && ed.condition)
                        .map((ed) => formatEdgeCondition(ed.condition))
                        .filter(Boolean);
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
                          {branchConds.length > 0 && (
                            <span className="ml-auto shrink-0 rounded-pill bg-vt-surface-hover px-1.5 py-0.5 text-[9px] font-semibold text-vt-muted-text">
                              {branchConds.join(" / ")}
                            </span>
                          )}
                          {hasQuarantinePort(node) && (
                            <span className="ml-auto shrink-0 rounded-pill bg-vt-reconciliation-bg px-1.5 py-0.5 text-[10px] font-semibold text-vt-reconciliation">
                              quarentena
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* 4. Ações explícitas: Substituir rascunho ou Adicionar ao fluxo atual */}
                <div className="flex flex-col gap-1.5 pt-1">
                  <VtButton
                    size="sm"
                    variant="secondary"
                    disabled={Boolean(msg.appliedMode)}
                    aria-label="Aplicar no canvas (substituir rascunho) — Aplicar sugestão no grafo"
                    onClick={() => handleApply(msg.id, msg.proposal!, "replace")}
                    className="w-full"
                  >
                    {msg.appliedMode === "replace" ? (
                      <>
                        <Check aria-hidden className="size-3.5 text-vt-success" />
                        Aplicado no canvas (rascunho substituído)
                      </>
                    ) : (
                      <>
                        <Wand2 aria-hidden className="size-3.5 text-vt-ai" />
                        Aplicar no canvas (substituir rascunho)
                      </>
                    )}
                  </VtButton>

                  <VtButton
                    size="sm"
                    variant="ghost"
                    disabled={Boolean(msg.appliedMode)}
                    onClick={() => handleApply(msg.id, msg.proposal!, "append")}
                    className="w-full border border-vt-border-subtle"
                  >
                    {msg.appliedMode === "append" ? (
                      <>
                        <Check aria-hidden className="size-3.5 text-vt-success" />
                        Etapas adicionadas ao fluxo atual
                      </>
                    ) : (
                      <>
                        <Plus aria-hidden className="size-3.5 text-vt-graphite" />
                        Adicionar ao fluxo atual
                      </>
                    )}
                  </VtButton>
                </div>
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
          placeholder="Ex.: Quando nova linha no Google Sheets, consulte HubSpot, analise com IA e avise no Slack…"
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
