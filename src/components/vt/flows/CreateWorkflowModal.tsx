import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Bot,
  Cog,
  FileCheck2,
  FlaskConical,
  LayoutTemplate,
  MessageSquarePlus,
  PackageCheck,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { VtButton } from "@/components/vt/surfaces";
import { useActiveOrgId } from "@/components/vt/session";
import { DEPARTMENT_LABELS, DEPARTMENT_ORDER, formatCentsBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  CreateWorkflowRequest,
  Department,
  WorkflowCreationOrigin,
  WorkflowDetail,
} from "@/types/verticeApi";

export interface CreateWorkflowModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (workflow: WorkflowDetail) => void;
}

interface CreationOptionSpec {
  origin: WorkflowCreationOrigin;
  stepNumber: string;
  title: string;
  subtitle: string;
  defaultName: string;
  defaultDepartment: Department;
  icon: LucideIcon;
  deterministicCount: number;
  aiCount: number;
  highlights: string[];
  ctaLabel: string;
}

const CREATION_OPTIONS: readonly CreationOptionSpec[] = [
  {
    origin: "blank_assistant",
    stepNumber: "1",
    title: "Iniciar em branco conversando com o Assistente Vértice",
    subtitle:
      "Descreva regras fiscais, sistemas e alçadas em linguagem natural para iniciar um rascunho limpo assistido.",
    defaultName: "",
    defaultDepartment: "financeiro_fiscal",
    icon: MessageSquarePlus,
    deterministicCount: 0,
    aiCount: 0,
    highlights: ["Rascunho limpo (r1)", "Briefing registrado para o Assistente"],
    ctaLabel: "Iniciar com Assistente",
  },
  {
    origin: "template_three_way_match",
    stepNumber: "2",
    title: "Auditoria 3-Way Match NFe × Pedido × Recebimento",
    subtitle:
      "Cruza XML da NFe (parse_nfe), Pedido no ERP (fetch_po) e Conferência na Doca/WMS (fetch_receipt) com 4 desfechos.",
    defaultName: "Auditoria 3-Way Match NFe × Pedido × Recebimento",
    defaultDepartment: "financeiro_fiscal",
    icon: FileCheck2,
    deterministicCount: 11,
    aiCount: 1,
    highlights: [
      "3 fontes reais (NFe, ERP, WMS)",
      "4 ramificações terminais auditáveis",
      "SLA de aprovação de 24h",
    ],
    ctaLabel: "Instanciar 3-Way Match",
  },
  {
    origin: "template_anti_rupture_curve_a",
    stepNumber: "3",
    title: "Reposição Anti-Ruptura Curva A",
    subtitle:
      "Projeta risco de ruptura em SKUs Curva A, monta sugestão de compra e aplica trava de teto orçamentário.",
    defaultName: "Reposição Anti-Ruptura Curva A",
    defaultDepartment: "compras",
    icon: PackageCheck,
    deterministicCount: 9,
    aiCount: 1,
    highlights: [
      "Posição WMS + giro 90 dias",
      `Trava de orçamento ${formatCentsBRL(25_000_000)}`,
      "Alçada gerencial automática",
    ],
    ctaLabel: "Instanciar Anti-Ruptura Curva A",
  },
];

const ASSISTANT_SUGGESTIONS: ReadonlyArray<{
  label: string;
  prompt: string;
  suggestedName: string;
  department: Department;
}> = [
  {
    label: "Conciliação de boletos DDA × títulos ERP",
    prompt:
      "Cruzar boletos capturados via DDA bancário com pedidos aprovados no ERP, isolar divergências de CNPJ em quarentena e exigir aprovação acima de R$ 15.000,00.",
    suggestedName: "Conciliação DDA Bancário × Títulos ERP",
    department: "financeiro_fiscal",
  },
  {
    label: "Auditoria de SLA de entregas críticas",
    prompt:
      "Monitorar ocorrências de transporte no TMS a cada 2h, classificar risco de atraso com agente de IA e acionar alçada logística em cargas refrigeradas.",
    suggestedName: "Monitoramento de SLA Logístico Crítico",
    department: "operacoes",
  },
  {
    label: "Revisão de limite de crédito B2B",
    prompt:
      "Avaliar pedidos retidos por limite de crédito cruzando histórico de pontualidade 90d, parecer de IA e aprovação do comitê comercial.",
    suggestedName: "Revisão Assistida de Limite de Crédito B2B",
    department: "comercial",
  },
];

export function CreateWorkflowModal({ open, onOpenChange, onCreated }: CreateWorkflowModalProps) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const [origin, setOrigin] = useState<WorkflowCreationOrigin>("blank_assistant");
  const [customName, setCustomName] = useState("");
  const [department, setDepartment] = useState<Department>("financeiro_fiscal");
  const [assistantPrompt, setAssistantPrompt] = useState("");

  const { data: orgDepartments = [] } = useQuery({
    queryKey: queryKeys.team.departments(activeOrgId),
    queryFn: () => getApiClient().listDepartments(),
    enabled: open && activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const departmentOptions = useMemo(() => {
    if (orgDepartments.length > 0) {
      return orgDepartments.map((d) => ({ slug: d.slug as Department, name: d.name }));
    }
    return DEPARTMENT_ORDER.map((slug) => ({
      slug: slug as Department,
      name: DEPARTMENT_LABELS[slug],
    }));
  }, [orgDepartments]);

  useEffect(() => {
    if (!open) return;
    setOrigin("blank_assistant");
    setCustomName("");
    setDepartment("financeiro_fiscal");
    setAssistantPrompt("");
  }, [open]);

  useEffect(() => {
    if (!open || departmentOptions.length === 0) return;
    if (!departmentOptions.some((opt) => opt.slug === department)) {
      setDepartment(departmentOptions[0]!.slug);
    }
  }, [open, departmentOptions, department]);

  const handleSelectOrigin = (nextOrigin: WorkflowCreationOrigin) => {
    const spec = CREATION_OPTIONS.find((o) => o.origin === nextOrigin) ?? CREATION_OPTIONS[0]!;
    setOrigin(nextOrigin);
    setDepartment(spec.defaultDepartment);
    setCustomName(spec.defaultName);
  };

  const createMutation = useMutation({
    mutationFn: (req: CreateWorkflowRequest) => getApiClient().createWorkflow(req),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      toast.success(
        `${created.code} · "${created.name}" criada como rascunho${isMockMode ? " (simulação local)" : ""}`,
      );
      onOpenChange(false);
      onCreated?.(created);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível criar a automação.");
    },
  });

  const activeSpec =
    CREATION_OPTIONS.find((item) => item.origin === origin) ?? CREATION_OPTIONS[0]!;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = customName.trim();
    const trimmedPrompt = assistantPrompt.trim();
    createMutation.mutate({
      origin,
      department,
      ...(trimmedName ? { name: trimmedName } : {}),
      ...(origin === "blank_assistant" && trimmedPrompt ? { assistant_prompt: trimmedPrompt } : {}),
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="create-workflow-description"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(760px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          <form
            onSubmit={handleSubmit}
            className="flex max-h-[calc(100vh-32px)] flex-col overflow-hidden"
          >
            {/* Cabeçalho opaco */}
            <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                    Biblioteca de automações
                  </span>
                  {isMockMode && (
                    <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                      <FlaskConical aria-hidden className="size-3" />
                      Modo Protótipo (Mocks Locais)
                    </span>
                  )}
                </div>
                <Dialog.Title className="mt-1 font-brand text-[22px] font-bold leading-snug tracking-h2 text-vt-graphite">
                  Nova automação
                </Dialog.Title>
                <Dialog.Description
                  id="create-workflow-description"
                  className="mt-0.5 text-sm text-vt-muted-text"
                >
                  Inicie em branco conversando com o Assistente Vértice ou instancie um template
                  corporativo auditável.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <VtButton size="icon" variant="ghost" aria-label="Fechar modal de nova automação">
                  <X className="size-5" />
                </VtButton>
              </Dialog.Close>
            </div>

            {/* Corpo rolável 100% opaco (#FFFFFF) */}
            <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                    Ponto de partida
                  </p>
                  <button
                    type="button"
                    data-testid="open-full-templates-library-btn"
                    onClick={() => {
                      onOpenChange(false);
                      void navigate({ to: "/templates" });
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-orange-deep hover:underline"
                  >
                    <LayoutTemplate aria-hidden className="size-3.5" />
                    Ver biblioteca completa de templates
                    <ArrowRight aria-hidden className="size-3.5" />
                  </button>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Modo de criação da automação"
                  className="grid grid-cols-1 gap-2.5"
                >
                  {CREATION_OPTIONS.map((opt) => {
                    const selected = origin === opt.origin;
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.origin}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`create-option-${opt.origin}`}
                        onClick={() => handleSelectOrigin(opt.origin)}
                        className={cn(
                          "flex w-full items-start gap-3.5 rounded-inner-card border p-4 text-left transition-[border-color,background-color,box-shadow] duration-150 ease-vt-fluid",
                          selected
                            ? "border-vt-orange-deep bg-vt-orange-mist/45 shadow-vt-xs"
                            : "border-vt-border-subtle bg-vt-surface hover:border-vt-border hover:bg-vt-surface-subtle",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px]",
                            opt.origin === "blank_assistant"
                              ? "bg-vt-ai-bg text-vt-ai"
                              : selected
                                ? "bg-vt-orange-deep text-vt-on-accent"
                                : "bg-vt-surface-hover text-vt-graphite",
                          )}
                        >
                          <Icon aria-hidden className="size-4" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-brand text-[15px] font-semibold text-vt-graphite">
                              {opt.title}
                            </span>
                            {opt.origin === "blank_assistant" ? (
                              <span className="inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-xs font-semibold text-vt-ai">
                                <Sparkles aria-hidden className="size-3" />
                                Conversa assistida
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="vt-num inline-flex items-center gap-1 rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-semibold text-vt-graphite">
                                  <Cog aria-hidden className="size-3 text-vt-muted-text" />
                                  {opt.deterministicCount} determinísticos
                                </span>
                                <span className="vt-num inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2 py-0.5 text-[11px] font-semibold text-vt-ai">
                                  <Bot aria-hidden className="size-3" />
                                  {opt.aiCount} IA
                                </span>
                              </div>
                            )}
                          </div>

                          <p className="mt-1 text-xs leading-relaxed text-vt-muted-text">
                            {opt.subtitle}
                          </p>

                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {opt.highlights.map((h) => (
                              <span
                                key={h}
                                className="rounded-md border border-vt-border-subtle bg-vt-surface px-2 py-0.5 text-[11px] font-medium text-vt-muted-text"
                              >
                                {h}
                              </span>
                            ))}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Painel contextual de configuração inicial (100% opaco, raio interno 14px) */}
              <div className="space-y-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                {origin === "blank_assistant" && (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="assistant-initial-prompt"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-graphite"
                      >
                        <Bot aria-hidden className="size-3.5 text-vt-ai" />
                        Conversa inicial com o Assistente Vértice
                      </label>
                      {isMockMode && (
                        <span className="text-[11px] text-vt-muted-text">
                          Simulação visual de interface · sem chamada a LLM externo
                        </span>
                      )}
                    </div>
                    <textarea
                      id="assistant-initial-prompt"
                      rows={3}
                      value={assistantPrompt}
                      onChange={(ev) => setAssistantPrompt(ev.target.value)}
                      placeholder="Ex.: Receber o XML de notas de serviço, conferir retenções fiscais (ISS, PIS/COFINS) contra o contrato no ERP e pedir aprovação financeira quando houver divergência…"
                      className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-vt-muted-text">Sugestões:</span>
                      {ASSISTANT_SUGGESTIONS.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => {
                            setAssistantPrompt(s.prompt);
                            if (!customName.trim()) setCustomName(s.suggestedName);
                            setDepartment(s.department);
                          }}
                          className="rounded-pill border border-vt-border bg-vt-surface px-2.5 py-1 text-[11px] font-medium text-vt-graphite transition-colors hover:border-vt-orange-deep hover:bg-vt-orange-mist/50"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="workflow-create-name"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Nome da automação
                    </label>
                    <input
                      id="workflow-create-name"
                      type="text"
                      value={customName}
                      onChange={(ev) => setCustomName(ev.target.value)}
                      placeholder={
                        origin === "blank_assistant"
                          ? "Opcional — gerado a partir da conversa se vazio"
                          : activeSpec.defaultName
                      }
                      className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="workflow-create-department"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Departamento responsável
                    </label>
                    <select
                      id="workflow-create-department"
                      value={department}
                      onChange={(ev) => setDepartment(ev.target.value as Department)}
                      className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    >
                      {departmentOptions.map((dept) => (
                        <option key={dept.slug} value={dept.slug}>
                          {dept.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Rodapé 100% opaco com único CTA primário #B84A1A */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <p className="text-xs text-vt-muted-text">
                Criado sempre em{" "}
                <span className="font-semibold text-vt-graphite">Rascunho (draft_only)</span> sem
                efeito externo.
              </p>
              <div className="flex items-center gap-2">
                <VtButton
                  variant="ghost"
                  onClick={() => onOpenChange(false)}
                  disabled={createMutation.isPending}
                >
                  Cancelar
                </VtButton>
                <VtButton type="submit" variant="primary" disabled={createMutation.isPending}>
                  <activeSpec.icon aria-hidden className="size-4" />
                  {activeSpec.ctaLabel}
                </VtButton>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
