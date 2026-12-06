import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  FlaskConical,
  PencilLine,
  RefreshCw,
  Unplug,
  X,
} from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import type { ConnectorConnection } from "@/types/verticeApi";

export interface ConnectionActionsBarProps {
  connection: ConnectorConnection;
  isBusy?: boolean;
  onTest: () => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onEdit?: () => void;
  onDetails?: () => void;
  compact?: boolean;
}

export function ConnectionActionsBar({
  connection,
  isBusy = false,
  onTest,
  onReconnect,
  onDisconnect,
  onEdit,
  onDetails,
  compact = false,
}: ConnectionActionsBarProps) {
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);

  const isDisconnected = connection.status === "disabled";
  const canReauthorize =
    connection.status === "needs_reauth" ||
    connection.status === "expired" ||
    connection.status === "pending_authorization" ||
    connection.status === "error" ||
    connection.status === "disabled";

  const reauthLabel =
    connection.status === "pending_authorization"
      ? "Concluir autorização"
      : connection.status === "disabled"
        ? "Reativar"
        : "Reautorizar";

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        <VtButton
          size="sm"
          variant="secondary"
          disabled={isBusy || isDisconnected}
          data-testid={`connection-test-${connection.id}`}
          onClick={onTest}
          title={
            isDisconnected
              ? "Reative a conta antes de testar"
              : "Executar teste estruturado de conexão"
          }
        >
          <FlaskConical aria-hidden className="size-3.5" />
          {compact ? "Testar" : "Testar conexão"}
        </VtButton>

        {onEdit && (
          <VtButton
            size="sm"
            variant="ghost"
            disabled={isBusy}
            data-testid={`connection-edit-${connection.id}`}
            onClick={onEdit}
          >
            <PencilLine aria-hidden className="size-3.5" />
            Editar
          </VtButton>
        )}

        {canReauthorize && (
          <VtButton
            size="sm"
            variant="secondary"
            disabled={isBusy}
            data-testid={`connection-reconnect-${connection.id}`}
            onClick={onReconnect}
          >
            <RefreshCw aria-hidden className="size-3.5" />
            {reauthLabel}
          </VtButton>
        )}

        {!isDisconnected && (
          <VtButton
            size="sm"
            variant="ghost"
            disabled={isBusy}
            data-testid={`connection-disconnect-${connection.id}`}
            onClick={() => setConfirmDisconnectOpen(true)}
            className="text-vt-danger hover:bg-vt-danger-bg/60 hover:text-vt-danger"
          >
            <Unplug aria-hidden className="size-3.5" />
            Desconectar
          </VtButton>
        )}

        {onDetails && (
          <VtButton
            size="sm"
            variant="ghost"
            data-testid={`connection-details-${connection.id}`}
            onClick={onDetails}
          >
            Detalhes
            <ArrowUpRight aria-hidden className="size-3.5" />
          </VtButton>
        )}
      </div>

      {/* Modal 100% opaco de confirmação de desconexão */}
      <Dialog.Root open={confirmDisconnectOpen} onOpenChange={setConfirmDisconnectOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
          <Dialog.Content
            data-testid={`disconnect-confirm-modal-${connection.id}`}
            aria-describedby={`disconnect-desc-${connection.id}`}
            className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
          >
            <div className="flex items-start justify-between gap-3 border-b border-vt-border-subtle px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-danger-bg text-vt-danger">
                  <AlertTriangle aria-hidden className="size-4" />
                </span>
                <div>
                  <Dialog.Title className="font-brand text-base font-bold text-vt-graphite">
                    Desconectar conta?
                  </Dialog.Title>
                  <p className="text-xs text-vt-muted-text">{connection.account_label}</p>
                </div>
              </div>
              <Dialog.Close asChild>
                <VtButton size="icon" variant="ghost" aria-label="Fechar confirmação">
                  <X className="size-4" />
                </VtButton>
              </Dialog.Close>
            </div>

            <div className="space-y-3 bg-vt-surface px-6 py-4">
              <Dialog.Description
                id={`disconnect-desc-${connection.id}`}
                className="text-sm leading-relaxed text-vt-graphite"
              >
                A conta <span className="font-semibold">{connection.account_label}</span> será
                marcada como <span className="font-semibold">Desconectada</span> para esta
                organização. Você poderá reconectá-la posteriormente sem perder o histórico de
                utilização.
              </Dialog.Description>
              {connection.usage_workflow_ids.length > 0 && (
                <p className="rounded-inner-card border border-vt-warning/30 bg-vt-warning-bg/70 px-3.5 py-2.5 text-xs text-vt-warning">
                  Esta conta está vinculada a{" "}
                  <span className="vt-num font-semibold">
                    {connection.usage_workflow_ids.length}
                  </span>{" "}
                  {connection.usage_workflow_ids.length === 1 ? "automação" : "automações"} na
                  organização ativa.
                </p>
              )}
              <p className="text-xs text-vt-muted-text">
                Simulação visual de interface (Modo Protótipo): nenhuma credencial externa real é
                revogada.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-3.5">
              <VtButton
                size="sm"
                variant="ghost"
                onClick={() => setConfirmDisconnectOpen(false)}
              >
                Cancelar
              </VtButton>
              <VtButton
                size="sm"
                variant="destructive"
                data-testid={`confirm-disconnect-${connection.id}`}
                onClick={() => {
                  setConfirmDisconnectOpen(false);
                  onDisconnect();
                }}
              >
                <Unplug aria-hidden className="size-3.5" />
                Confirmar desconexão
              </VtButton>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
