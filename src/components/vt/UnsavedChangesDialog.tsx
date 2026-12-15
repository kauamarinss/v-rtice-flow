import { AlertTriangle } from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import { VtModal } from "@/components/vt/VtModal";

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
    <VtModal
      open={open}
      onOpenChange={(next) => {
        if (!next) onStay();
      }}
      size="sm"
      testId="unsaved-changes-dialog"
      closeAriaLabel="Fechar aviso de alterações não salvas"
      headerIcon={
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-warning-bg text-vt-warning">
          <AlertTriangle aria-hidden className="size-4" />
        </span>
      }
      title="Descartar alterações não salvas?"
      headerSubtitle={
        <p className="mt-0.5 text-xs font-medium text-vt-warning">
          Alterações pendentes no rascunho
        </p>
      }
      description={`Você possui alterações não salvas em ${entityLabel}. Se sair agora sem salvar, todo o trabalho pendente será descartado.`}
      footer={
        <>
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
        </>
      }
    />
  );
}
