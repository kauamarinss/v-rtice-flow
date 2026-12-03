import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Eye,
  FlaskConical,
  Lock,
  PencilLine,
  Rocket,
  ShieldAlert,
  Snowflake,
  X,
  type LucideIcon,
} from "lucide-react";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { VtButton } from "@/components/vt/surfaces";
import { usePermissions } from "@/components/vt/permissions";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isMockMode } from "@/services/apiClient";
import type { WorkflowDetail, WorkflowStatus } from "@/types/verticeApi";

export interface StageTransitionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workflow: WorkflowDetail;
  hasUnsavedChanges: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSaveBeforeTransition: () => void;
  onConfirmTransition: (targetStatus: WorkflowStatus, note: string) => void;
}

interface StageOption {
  status: WorkflowStatus;
  title: string;
  description: string;
  governanceNote: string;
  icon: LucideIcon;
}

const STAGE_OPTIONS: readonly StageOption[] = [
  {
    status: "draft_only",
    title: "Rascunho (draft_only)",
    description: "Edição livre em laboratório, sem execução agendada nem efeitos externos.",
    governanceNote: "Recomendado para reabrir fluxos arquivados ou revisar regras.",
    icon: PencilLine,
  },
  {
    status: "shadow",
    title: "Modo sombra (shadow)",
    description: "Observa dados reais em paralelo e bloqueia fisicamente escritas externas.",
    governanceNote: "Ideal para calibrar tolerâncias e aprovações antes de produção.",
    icon: Eye,
  },
  {
    status: "published",
    title: "Publicado em produção (published)",
    description: "Habilita execuções em produção com chaves de idempotência e reconciliação.",
    governanceNote: "Exige grafo estruturalmente válido (sem erros bloqueantes).",
    icon: Rocket,
  },
  {
    status: "archived",
    title: "Arquivado (archived)",
    description: "Desativa a automação preservando todo o histórico auditável de execuções.",
    governanceNote: "Para reativar depois, será necessário retornar primeiro para Rascunho.",
    icon: Archive,
  },
];

function isTransitionAllowed(from: WorkflowStatus, to: WorkflowStatus): boolean {
  if (from === to) return false;
  if (from === "archived") return to === "draft_only";
  return true;
}

function defaultTargetStatus(current: WorkflowStatus): WorkflowStatus {
  switch (current) {
    case "draft_only":
      return "shadow";
    case "shadow":
      return "published";
    case "published":
      return "shadow";
    case "archived":
      return "draft_only";
  }
}

export function StageTransitionModal({
  open,
  onOpenChange,
  workflow,
  hasUnsavedChanges,
  isSubmitting,
  errorMessage,
  onSaveBeforeTransition,
  onConfirmTransition,
}: StageTransitionModalProps) {
  const perms = usePermissions();
  const [target, setTarget] = useState<WorkflowStatus>(() => defaultTargetStatus(workflow.status));
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    setTarget(defaultTargetStatus(workflow.status));
    setNote("");
  }, [open, workflow.status]);

  const isPublishTarget = target === "published";
  const publishPermissionBlocked = isPublishTarget && !perms.can("workflows.publish");
  const sodBlocked =
    isPublishTarget &&
    perms.isSodEnforced &&
    Boolean(
      workflow.last_edited_by_email &&
        perms.userEmail &&
        workflow.last_edited_by_email.toLowerCase() === perms.userEmail.toLowerCase(),
    );
  const activeFreezeBlock = isPublishTarget
    ? perms.getPublishFreezeBlock(workflow.department)
    : null;

  const canConfirm =
    !hasUnsavedChanges &&
    !isSubmitting &&
    isTransitionAllowed(workflow.status, target) &&
    !publishPermissionBlocked &&
    !sodBlocked &&
    !activeFreezeBlock;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="stage-transition-desc"
          data-testid="stage-transition-modal"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(640px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho 100% opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-vt-muted-text">
                  {workflow.code} · expected_revision: r{workflow.revision}
                </span>
                <StatusBadge kind="workflow" value={workflow.status} />
              </div>
              <Dialog.Title className="mt-1.5 font-brand text-[21px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Alterar estágio / Publicar
              </Dialog.Title>
              <Dialog.Description
                id="stage-transition-desc"
                className="mt-0.5 text-sm text-vt-muted-text"
              >
                Transição controlada de ciclo de vida com proteção otimista de revisão.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de alteração de estágio">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Corpo 100% opaco (#FFFFFF) */}
          <div className="flex-1 space-y-4 overflow-y-auto bg-vt-surface px-6 py-5">
            {isMockMode && (
              <div className="rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3.5 py-2.5 text-xs text-vt-warning">
                <p className="inline-flex items-center gap-1.5 font-semibold">
                  <FlaskConical aria-hidden className="size-3.5 shrink-0" />
                  Modo Protótipo (Mocks Locais) — Simulação visual de interface
                </p>
                <p className="mt-0.5 leading-relaxed">
                  Esta transição é gravada localmente no navegador (<code className="font-mono">localStorage</code>) e não ativa agendamentos nem integrações externas reais. Homologação oficial ocorre no servidor.
                </p>
              </div>
            )}

            {hasUnsavedChanges && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-warning">
                <div className="flex items-start gap-2">
                  <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <p className="leading-relaxed">
                    Há alterações não salvas no canvas. Salve o rascunho antes de alterar o estágio para garantir integridade da revisão.
                  </p>
                </div>
                <VtButton size="sm" variant="secondary" onClick={onSaveBeforeTransition}>
                  Salvar rascunho agora
                </VtButton>
              </div>
            )}

            {publishPermissionBlocked && (
              <div
                role="alert"
                data-testid="stage-publish-rbac-banner"
                className="flex items-start gap-2.5 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg px-4 py-3 text-xs text-vt-warning"
              >
                <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold">Publicação em produção bloqueada por permissão RBAC</p>
                  <p className="leading-relaxed text-vt-graphite">
                    O papel ativo (<strong>{perms.roleName}</strong>) não possui a permissão{" "}
                    <code className="font-mono text-[11px]">workflows.publish</code>. Solicite a
                    publicação a um Gestor ou Admin da Empresa.
                  </p>
                </div>
              </div>
            )}

            {sodBlocked && (
              <div
                role="alert"
                data-testid="stage-publish-sod-banner"
                className="flex items-start gap-2.5 rounded-inner-card border border-vt-danger/35 bg-vt-danger-bg px-4 py-3 text-xs text-vt-danger"
              >
                <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Segregação de Funções (SoD) ativa — auto-publicação bloqueada
                  </p>
                  <p className="leading-relaxed text-vt-graphite">
                    Você é o autor da última alteração deste rascunho ({workflow.last_edited_by_email}).
                    Com SoD habilitado, outro aprovador autorizado deve revisar e publicar em produção.
                    {isMockMode && " (Demonstração visual · UI-HONESTY-01.)"}
                  </p>
                </div>
              </div>
            )}

            {activeFreezeBlock && (
              <div
                role="alert"
                data-testid="stage-publish-freeze-banner"
                className="flex items-start gap-2.5 rounded-inner-card border border-vt-info/40 bg-vt-info-bg px-4 py-3 text-xs text-vt-info"
              >
                <Snowflake aria-hidden className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Janela de Congelamento ativa — {activeFreezeBlock.title}
                  </p>
                  <p className="leading-relaxed text-vt-graphite">
                    Publicações em produção estão congeladas até{" "}
                    <span className="vt-num font-semibold">
                      {formatDateTime(activeFreezeBlock.ends_at)}
                    </span>
                    . Motivo: {activeFreezeBlock.reason}
                  </p>
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-inner-card border border-vt-danger/30 bg-vt-danger-bg px-4 py-3 text-xs font-medium text-vt-danger"
              >
                {errorMessage}
              </div>
            )}

            <div role="radiogroup" aria-label="Selecionar estágio de destino" className="space-y-2">
              {STAGE_OPTIONS.map((opt) => {
                const allowed = isTransitionAllowed(workflow.status, opt.status);
                const isCurrent = workflow.status === opt.status;
                const selected = target === opt.status && allowed;
                const Icon = opt.icon;

                return (
                  <button
                    key={opt.status}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!allowed}
                    data-testid={`stage-option-${opt.status}`}
                    onClick={() => setTarget(opt.status)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-inner-card border p-3.5 text-left transition-[border-color,background-color] duration-150",
                      !allowed
                        ? "cursor-not-allowed border-vt-border-subtle bg-vt-surface-subtle opacity-60"
                        : selected
                          ? "border-vt-orange-deep bg-vt-orange-mist/45 shadow-vt-xs"
                          : "border-vt-border-subtle bg-vt-surface hover:border-vt-border hover:bg-vt-surface-subtle",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[9px]",
                        selected
                          ? "bg-vt-orange-deep text-vt-on-accent"
                          : "bg-vt-surface-hover text-vt-graphite",
                      )}
                    >
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-vt-graphite">
                          {opt.title}
                        </span>
                        {isCurrent && (
                          <span className="rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-semibold text-vt-muted-text">
                            Estágio atual
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-vt-muted-text">{opt.description}</p>
                      <p className="mt-1 text-[11px] font-medium text-vt-graphite/80">
                        {opt.governanceNote}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div>
              <label htmlFor="stage-transition-note" className="block text-xs font-semibold text-vt-graphite">
                Nota de governança (opcional)
              </label>
              <input
                id="stage-transition-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: Aprovado pela controladoria após 7 dias em modo sombra."
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
              />
            </div>
          </div>

          {/* Rodapé 100% opaco com único CTA primário #B84A1A */}
          <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
            <VtButton variant="ghost" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              Cancelar
            </VtButton>
            <VtButton
              variant="primary"
              disabled={!canConfirm}
              onClick={() => onConfirmTransition(target, note.trim())}
              data-testid="confirm-stage-transition"
            >
              Confirmar alteração de estágio
            </VtButton>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
