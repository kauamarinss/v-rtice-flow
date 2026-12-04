import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, X } from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";

export interface UnsavedChangesDialogProps {
  open: boolean;
  entityLabel?: string;
  onStay: () => void;
  onDiscard: () => void;
}

/**
 * Diálogo 100% opaco (#FFFFFF, Design System v2.1.1) exibido ao tentar sair de um editor
 * (`/flows/$id` ou `/agents/$id`) com alterações ainda não salvas.
 */
export function UnsavedChangesDialog({
  open,
  entityLabel = "esta tela",
  onStay,
  onDiscard,
}: UnsavedChangesDialogProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onStay();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="unsaved-changes-dialog"
          aria-describedby="unsaved-changes-description"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-warning-bg text-vt-warning">
                <AlertTriangle aria-hidden className="size-4" />
              </span>
              <div>
                <Dialog.Title className="font-brand text-lg font-bold tracking-h3 text-vt-graphite">
                  Descartar alterações não salvas?
                </Dialog.Title>
                <p className="mt-0.5 text-xs font-medium text-vt-warning">
                  Alterações pendentes no rascunho
                </p>
              </div>
            </div>
            <Dialog.Close asChild>
              <VtButton
                size="icon"
                variant="ghost"
                aria-label="Fechar aviso de alterações não salvas"
                onClick={onStay}
              >
                <X className="size-4" />
              </VtButton>
            </Dialog.Close>
          </div>

          <div className="bg-vt-surface px-6 py-5">
            <Dialog.Description
              id="unsaved-changes-description"
              className="text-sm leading-relaxed text-vt-muted-text"
            >
              Você possui alterações não salvas em {entityLabel}. Se sair agora sem salvar, todo o
              trabalho pendente será descartado.
            </Dialog.Description>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
            <VtButton
              type="button"
              variant="secondary"
              data-testid="unsaved-stay-btn"
              onClick={onStay}
            >
              Continuar editando
            </VtButton>
            <VtButton
              type="button"
              variant="destructive"
              data-testid="unsaved-discard-btn"
              onClick={onDiscard}
            >
              Descartar e sair
            </VtButton>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
