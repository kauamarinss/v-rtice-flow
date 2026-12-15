import { AlertCircle, AlertTriangle, Archive, Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { VtButton } from "@/components/vt/surfaces";
import { VtModal } from "@/components/vt/VtModal";
import { cn } from "@/lib/utils";
import type { BlockingDependency } from "@/types/verticeApi";

export interface ConfirmDeleteModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  isPending?: boolean;
  title: string;
  description: string;
  entityName: string;
  entityCode?: string | undefined;
  mode?: "delete" | "archive" | undefined;
  requireTypedConfirmation?: string | undefined;
  warnings?: string[] | undefined;
  blockingDependencies?: BlockingDependency[] | undefined;
  errorMessage?: string | null | undefined;
  confirmLabel?: string | undefined;
}

const DEPENDENCY_TYPE_LABELS: Record<string, string> = {
  workflow: "Automação",
  workflow_status: "Estágio ativo",
  agent: "Agente de IA",
  default_ai_provider: "Provedor padrão",
  self_member: "Sessão ativa",
  last_active_admin: "Último administrador",
  last_active_organization: "Última empresa ativa",
};

function formatDependencyType(type: string): string {
  return DEPENDENCY_TYPE_LABELS[type] ?? type;
}

/**
 * Modal 100% opaco (#FFFFFF, Design System v2.1.1) para exclusão ou arquivamento governado
 * com suporte a bloqueio por dependências (`409 DEPENDENCY_CONFLICT`), avisos de impacto
 * e confirmação digitada exata.
 */
export function ConfirmDeleteModal({
  open,
  onClose,
  onConfirm,
  isPending = false,
  title,
  description,
  entityName,
  entityCode,
  mode = "delete",
  requireTypedConfirmation,
  warnings,
  blockingDependencies,
  errorMessage,
  confirmLabel,
}: ConfirmDeleteModalProps) {
  const [typedValue, setTypedValue] = useState("");
  const typedInputId = useId();

  useEffect(() => {
    setTypedValue("");
  }, [open, requireTypedConfirmation]);

  const hasBlockingDependencies = Boolean(blockingDependencies && blockingDependencies.length > 0);
  const requiresTyping = Boolean(requireTypedConfirmation && requireTypedConfirmation.length > 0);
  const typedMatches = !requiresTyping || typedValue === requireTypedConfirmation;
  const isConfirmDisabled = isPending || hasBlockingDependencies || !typedMatches;

  const isArchive = mode === "archive";
  const resolvedConfirmLabel =
    confirmLabel ?? (isArchive ? "Arquivar registro" : "Excluir definitivamente");

  const handleClose = () => {
    if (isPending) return;
    setTypedValue("");
    onClose();
  };

  return (
    <VtModal
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
      size="md"
      testId="confirm-delete-modal"
      preventClose={isPending}
      closeAriaLabel="Fechar diálogo de confirmação"
      headerIcon={
        <span
          className={cn(
            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px]",
            isArchive ? "bg-vt-warning-bg text-vt-warning" : "bg-vt-danger-bg text-vt-danger",
          )}
        >
          {isArchive ? (
            <Archive aria-hidden className="size-4" />
          ) : (
            <Trash2 aria-hidden className="size-4" />
          )}
        </span>
      }
      title={title}
      headerSubtitle={
        <p
          className={cn(
            "mt-0.5 text-xs font-medium",
            isArchive ? "text-vt-warning" : "text-vt-danger",
          )}
        >
          {isArchive
            ? "Arquivamento governado · histórico preservado"
            : "Ação destrutiva governada"}
        </p>
      }
      description={description}
      bodyClassName="space-y-4"
      footer={
        <>
          <VtButton
            type="button"
            variant="secondary"
            disabled={isPending}
            data-testid="confirm-delete-cancel-btn"
            onClick={handleClose}
          >
            Cancelar
          </VtButton>
          <VtButton
            type="button"
            variant={isArchive ? "primary" : "destructive"}
            disabled={isConfirmDisabled}
            data-testid="confirm-delete-confirm-btn"
            onClick={() => {
              if (isConfirmDisabled) return;
              void onConfirm();
            }}
          >
            {isPending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {resolvedConfirmLabel}
          </VtButton>
        </>
      }
    >
      <div
        data-testid="confirm-delete-entity"
        className="flex flex-wrap items-center justify-between gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5"
      >
        <span className="text-sm font-semibold text-vt-graphite">{entityName}</span>
        {entityCode ? (
          <code className="rounded-[6px] border border-vt-border-subtle bg-vt-surface px-2 py-0.5 font-mono text-xs text-vt-muted-text">
            {entityCode}
          </code>
        ) : null}
      </div>

      {hasBlockingDependencies ? (
        <div
          role="alert"
          data-testid="confirm-delete-blocking-list"
          className="space-y-2.5 rounded-inner-card border border-vt-danger/25 bg-vt-danger-bg p-3.5 text-vt-danger"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="text-xs font-semibold">
                {isArchive
                  ? "Arquivamento bloqueado por dependências ativas"
                  : "Exclusão bloqueada por dependências ativas"}
              </p>
              <p className="text-xs leading-relaxed opacity-90">
                Resolva ou desvincule os itens abaixo antes de prosseguir:
              </p>
            </div>
          </div>
          <ul className="space-y-1.5 pl-6">
            {blockingDependencies!.map((dep) => (
              <li
                key={`${dep.type}:${dep.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-vt-danger/15 bg-vt-surface px-2.5 py-1.5 text-xs text-vt-graphite"
              >
                <span className="font-medium">{dep.label}</span>
                <span className="rounded-[6px] bg-vt-danger-bg px-1.5 py-0.5 text-[11px] font-semibold text-vt-danger">
                  {formatDependencyType(dep.type)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {warnings && warnings.length > 0 ? (
        <div
          data-testid="confirm-delete-warnings"
          className="space-y-2 rounded-inner-card border border-vt-warning/25 bg-vt-warning-bg p-3.5 text-vt-warning"
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <AlertTriangle aria-hidden className="size-4 shrink-0" />
            <span>Atenção aos impactos desta ação</span>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed">
            {warnings.map((warning, idx) => (
              <li key={`${idx}-${warning}`}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {requiresTyping ? (
        <div className="space-y-1.5">
          <label htmlFor={typedInputId} className="block text-xs font-medium text-vt-muted-text">
            Para confirmar, digite exatamente{" "}
            <code className="rounded-[6px] border border-vt-border-subtle bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-xs font-semibold text-vt-graphite">
              {requireTypedConfirmation}
            </code>
          </label>
          <input
            id={typedInputId}
            type="text"
            data-testid="confirm-delete-typed-input"
            value={typedValue}
            disabled={isPending || hasBlockingDependencies}
            autoComplete="off"
            spellCheck={false}
            placeholder={requireTypedConfirmation}
            onChange={(event) => setTypedValue(event.target.value)}
            className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite placeholder:text-vt-muted-text/60 transition-[border-color,box-shadow] duration-150 focus:border-vt-orange-deep focus:outline-none disabled:cursor-not-allowed disabled:bg-vt-disabled-bg disabled:text-vt-disabled-text"
          />
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          data-testid="confirm-delete-error"
          className="flex items-start gap-2 rounded-inner-card border border-vt-danger/25 bg-vt-danger-bg px-3.5 py-2.5 text-xs leading-relaxed text-vt-danger"
        >
          <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      ) : null}
    </VtModal>
  );
}
