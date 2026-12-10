import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Bot, Cpu, FlaskConical, Network, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { useActiveOrgId } from "@/components/vt/session";
import {
  AGENT_ROLE_KIND_DESCRIPTIONS,
  AGENT_ROLE_KIND_LABELS,
  AGENT_TONE_LABELS,
  AGENT_TONE_ORDER,
} from "@/lib/ai";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { AgentEntity, AgentRoleKind, AgentTone, CreateAgentRequest } from "@/types/verticeApi";

export interface CreateAgentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (agent: AgentEntity) => void;
}

type CreationMode = "natural_language" | "scratch";

const NL_SUGGESTIONS: ReadonlyArray<{
  label: string;
  segment: string;
  prompt: string;
  roleHint?: AgentRoleKind;
}> = [
  {
    label: "Auditor fiscal de divergências NFe",
    segment: "Fiscal / Varejo",
    prompt:
      "Criar agente especialista para auditar divergências de preço e quantidade em XMLs de NFe contra pedidos no SAP e conferência física no WMS, exigindo aprovação humana antes de qualquer lançamento ou glosa.",
    roleHint: "specialist",
  },
  {
    label: "Classificador SPED e conciliação OFX",
    segment: "Contabilidade",
    prompt:
      "Agente especialista para classificar lançamentos bancários OFX no plano de contas, consultar histórico no PostgreSQL fiscal e sinalizar exceções para revisão do contador.",
    roleHint: "specialist",
  },
  {
    label: "Qualificador de propostas B2B",
    segment: "Comercial",
    prompt:
      "Especialista comercial para avaliar aderência ICP de leads no HubSpot, revisar descontos acima de 12% e propor mensagem inicial governada para WhatsApp Business.",
    roleHint: "specialist",
  },
  {
    label: "Coordenador multi-agente de suprimentos",
    segment: "Orquestração",
    prompt:
      "Criar agente coordenador para orquestrar especialistas de auditoria fiscal e projeção de ruptura de estoque, consolidando prioridades diárias e notificando o time no Slack.",
    roleHint: "coordinator",
  },
];

export function CreateAgentModal({ open, onOpenChange, onCreated }: CreateAgentModalProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();

  const [mode, setMode] = useState<CreationMode>("natural_language");
  const [nlPrompt, setNlPrompt] = useState("");
  const [roleKind, setRoleKind] = useState<AgentRoleKind>("specialist");
  const [name, setName] = useState("");
  const [departmentLabel, setDepartmentLabel] = useState("Operações");
  const [tone, setTone] = useState<AgentTone>("analytical_direct");
  const [modelSelection, setModelSelection] = useState<string>("org_default");

  const { data: providers = [] } = useQuery({
    queryKey: queryKeys.aiProviders.list(activeOrgId),
    queryFn: () => getApiClient().listAiProviders(),
    enabled: open && activeOrgId !== null,
  });

  const selectableProviders = useMemo(
    () => providers.filter((p) => p.status !== "planned_local" && p.status !== "disabled"),
    [providers],
  );

  const defaultProvider = useMemo(
    () => providers.find((p) => p.is_default_provider) ?? selectableProviders[0],
    [providers, selectableProviders],
  );

  useEffect(() => {
    if (!open) return;
    setMode("natural_language");
    setNlPrompt("");
    setRoleKind("specialist");
    setName("");
    setDepartmentLabel("Operações");
    setTone("analytical_direct");
    setModelSelection("org_default");
  }, [open]);

  const createMutation = useMutation({
    mutationFn: (req: CreateAgentRequest) => getApiClient().createAgent(req),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      toast.success(
        `${created.code} · "${created.name}" criado em rascunho${isMockMode ? " (simulação local)" : ""}`,
      );
      onOpenChange(false);
      onCreated?.(created);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível criar o agente.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === "natural_language") {
      const trimmedPrompt = nlPrompt.trim();
      if (!trimmedPrompt) {
        toast.error("Descreva o comportamento desejado para gerar o rascunho do agente.");
        return;
      }
      const trimmedName = name.trim();
      createMutation.mutate({
        natural_language_prompt: trimmedPrompt,
        ...(trimmedName ? { name: trimmedName } : {}),
      });
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("Informe o nome do agente para continuar.");
      return;
    }

    let providerId: string | null = null;
    let modelId: string | null = null;
    if (modelSelection !== "org_default") {
      const [pId, mId] = modelSelection.split("::");
      if (pId && mId) {
        providerId = pId;
        modelId = mId;
      }
    }

    createMutation.mutate({
      role_kind: roleKind,
      name: trimmedName,
      department_label: departmentLabel.trim() || "Operações",
      tone,
      provider_id: providerId,
      model_id: modelId,
    });
  };

  const canSubmit =
    !createMutation.isPending &&
    (mode === "natural_language" ? nlPrompt.trim().length > 0 : name.trim().length > 0);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="create-agent-modal"
          aria-describedby="create-agent-description"
          className="vt-modal-panel vt-surface-opaque fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(740px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          <form
            onSubmit={handleSubmit}
            className="flex max-h-[calc(100vh-32px)] flex-col overflow-hidden"
          >
            {/* Cabeçalho 100% opaco */}
            <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                    Estúdio de Agentes de IA
                  </span>
                  {isMockMode && (
                    <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                      <FlaskConical aria-hidden className="size-3" />
                      Modo Protótipo (Mocks Locais)
                    </span>
                  )}
                </div>
                <Dialog.Title className="mt-1 font-brand text-[22px] font-bold leading-snug tracking-h2 text-vt-graphite">
                  Novo agente de IA
                </Dialog.Title>
                <Dialog.Description
                  id="create-agent-description"
                  className="mt-0.5 text-sm text-vt-muted-text"
                >
                  Crie um especialista ou coordenador multi-agente descrevendo o objetivo em
                  linguagem natural ou configurando do zero.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <VtButton size="icon" variant="ghost" aria-label="Fechar modal de novo agente">
                  <X className="size-5" />
                </VtButton>
              </Dialog.Close>
            </div>

            {/* Corpo rolável 100% opaco */}
            <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
              <div className="flex justify-start">
                <SegmentedControl
                  ariaLabel="Modo de criação do agente"
                  value={mode}
                  onChange={setMode}
                  options={[
                    {
                      value: "natural_language",
                      label: "Descrever em linguagem natural",
                      icon: Sparkles,
                    },
                    {
                      value: "scratch",
                      label: "Configurar do zero",
                      icon: SlidersHorizontal,
                    },
                  ]}
                />
              </div>

              {mode === "natural_language" ? (
                <div className="space-y-4">
                  {/* Aviso obrigatório UI-HONESTY-01 */}
                  <div
                    data-testid="create-agent-nl-honesty"
                    className="rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3.5 py-2.5 text-xs font-medium text-vt-warning"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <FlaskConical aria-hidden className="size-3.5 shrink-0" />
                      Simulação visual de interface · sem chamada a LLM externo
                    </span>
                    <p className="mt-1 text-[11px] leading-relaxed">
                      A partir da sua descrição, o protótipo gera localmente um rascunho coerente de
                      nome, instruções, tom e sugestão de ferramentas compatíveis com as conexões da
                      organização ativa.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="agent-nl-prompt"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Descreva o papel, as regras e os sistemas do agente
                    </label>
                    <textarea
                      id="agent-nl-prompt"
                      data-testid="agent-nl-prompt-input"
                      rows={4}
                      value={nlPrompt}
                      onChange={(ev) => setNlPrompt(ev.target.value)}
                      placeholder="Ex.: Auditar divergências entre XML da NFe, pedido no SAP e conferência na doca WMS, propondo liberação ou glosa para aprovação humana…"
                      className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3.5 py-2.5 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                    />
                  </div>

                  {/* Sugestões rápidas multi-segmento */}
                  <div className="space-y-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                      Sugestões rápidas multi-segmento
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {NL_SUGGESTIONS.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => setNlPrompt(s.prompt)}
                          className="flex flex-col items-start gap-1 rounded-[10px] border border-vt-border-subtle bg-vt-surface px-3 py-2 text-left transition-colors hover:border-vt-ai/40 hover:bg-vt-ai-bg/35"
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-vt-graphite">
                              {s.label}
                            </span>
                            <span className="rounded-pill bg-vt-surface-hover px-1.5 py-0.5 text-[10px] font-medium text-vt-muted-text">
                              {s.segment}
                            </span>
                          </div>
                          <p className="line-clamp-2 text-[11px] leading-snug text-vt-muted-text">
                            {s.prompt}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="agent-nl-custom-name"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Nome personalizado (opcional)
                    </label>
                    <input
                      id="agent-nl-custom-name"
                      type="text"
                      value={name}
                      onChange={(ev) => setName(ev.target.value)}
                      placeholder="Se vazio, será sugerido automaticamente a partir da descrição"
                      className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Escolha Especialista vs. Coordenador */}
                  <div>
                    <p className="mb-2 text-xs font-semibold text-vt-graphite">
                      Papel na arquitetura multi-agente
                    </p>
                    <div
                      role="radiogroup"
                      aria-label="Papel do agente"
                      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                    >
                      {(["specialist", "coordinator"] as const).map((kind) => {
                        const selected = roleKind === kind;
                        const Icon = kind === "coordinator" ? Network : Bot;
                        return (
                          <button
                            key={kind}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-testid={`scratch-role-${kind}`}
                            onClick={() => setRoleKind(kind)}
                            className={cn(
                              "flex items-start gap-3 rounded-inner-card border p-3.5 text-left transition-colors",
                              selected
                                ? "border-vt-ai bg-vt-ai-bg/60 shadow-vt-xs"
                                : "border-vt-border-subtle bg-vt-surface hover:border-vt-border hover:bg-vt-surface-subtle",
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
                            <div className="min-w-0">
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

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="agent-scratch-name"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Nome do agente
                      </label>
                      <input
                        id="agent-scratch-name"
                        data-testid="agent-scratch-name-input"
                        type="text"
                        value={name}
                        onChange={(ev) => setName(ev.target.value)}
                        placeholder="Ex.: Analista de Crédito B2B"
                        className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="agent-scratch-department"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Departamento / área
                      </label>
                      <input
                        id="agent-scratch-department"
                        type="text"
                        value={departmentLabel}
                        onChange={(ev) => setDepartmentLabel(ev.target.value)}
                        placeholder="Ex.: Financeiro/Fiscal, Compras, Comercial…"
                        className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="agent-scratch-model"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-graphite"
                      >
                        <Cpu aria-hidden className="size-3.5 text-vt-muted-text" />
                        Provedor e modelo
                      </label>
                      <select
                        id="agent-scratch-model"
                        value={modelSelection}
                        onChange={(ev) => setModelSelection(ev.target.value)}
                        className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                      >
                        <option value="org_default">
                          Herdar padrão da organização
                          {defaultProvider
                            ? ` (${defaultProvider.display_name} · ${defaultProvider.default_model_id})`
                            : ""}
                        </option>
                        {selectableProviders.map((prov) => (
                          <optgroup key={prov.id} label={prov.display_name}>
                            {prov.available_models.map((m) => (
                              <option key={`${prov.id}::${m.id}`} value={`${prov.id}::${m.id}`}>
                                {prov.display_name} · {m.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="agent-scratch-tone"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Tom e personalidade
                      </label>
                      <select
                        id="agent-scratch-tone"
                        value={tone}
                        onChange={(ev) => setTone(ev.target.value as AgentTone)}
                        className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                      >
                        {AGENT_TONE_ORDER.map((t) => (
                          <option key={t} value={t}>
                            {AGENT_TONE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé 100% opaco com único CTA primário #B84A1A */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <p className="text-xs text-vt-muted-text">
                Criado sempre em{" "}
                <span className="font-semibold text-vt-graphite">Rascunho (r1)</span> com governança
                de escrita ativa.
              </p>
              <div className="flex items-center gap-2">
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
                  data-testid="submit-create-agent-btn"
                  disabled={!canSubmit}
                >
                  {mode === "natural_language" ? (
                    <>
                      <Sparkles aria-hidden className="size-4" />
                      Gerar rascunho e abrir estúdio
                    </>
                  ) : (
                    <>
                      <Bot aria-hidden className="size-4" />
                      Criar e abrir estúdio
                    </>
                  )}
                </VtButton>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
