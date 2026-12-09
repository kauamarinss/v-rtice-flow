import { useState } from "react";
import { ArrowUpRight, FlaskConical, PencilLine, RefreshCw, Unplug } from "lucide-react";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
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

      {/* Modal 100% opaco de confirmação de desconexão (ConfirmDeleteModal) */}
      <ConfirmDeleteModal
        open={confirmDisconnectOpen}
        onClose={() => setConfirmDisconnectOpen(false)}
        onConfirm={() => {
          setConfirmDisconnectOpen(false);
          onDisconnect();
        }}
        isPending={isBusy}
        title="Desconectar conta?"
        description={`A conta "${connection.account_label}" será marcada como Desconectada para esta organização. Você poderá reconectá-la posteriormente sem perder o histórico de utilização.`}
        entityName={connection.account_label}
        entityCode={connection.connector_slug}
        confirmLabel="Confirmar desconexão"
        warnings={
          connection.usage_workflow_ids.length > 0
            ? [
                `Esta conta está vinculada a ${connection.usage_workflow_ids.length} ${
                  connection.usage_workflow_ids.length === 1 ? "automação" : "automações"
                } na organização ativa (${connection.usage_workflow_ids.join(", ")}).`,
              ]
            : undefined
        }
      />
    </>
  );
}
