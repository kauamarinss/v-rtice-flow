import { AlertTriangle, RefreshCw } from "lucide-react";
import { isVerticeApiError } from "@/lib/apiErrorHandler";
import { OpaqueSurface, VtButton } from "./surfaces";

interface QueryErrorStateProps {
  title?: string;
  error?: unknown;
  onRetry: () => void;
  testId?: string;
}

export function QueryErrorState({
  title = "Não foi possível carregar os dados",
  error,
  onRetry,
  testId = "query-error-state",
}: QueryErrorStateProps) {
  const detail =
    error instanceof Error && error.message
      ? error.message
      : "Ocorreu uma falha temporária ao consultar os dados da organização.";
  const requestId = isVerticeApiError(error) ? error.request_id : undefined;

  return (
    <OpaqueSurface
      role="alert"
      data-testid={testId}
      className="my-4 flex flex-col items-start justify-between gap-4 border-vt-danger/25 p-5 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-inner-card bg-vt-danger-bg text-vt-danger">
          <AlertTriangle aria-hidden className="size-5" />
        </span>
        <div className="space-y-1">
          <h2 className="font-brand text-sm font-semibold text-vt-graphite">{title}</h2>
          <p className="text-xs leading-relaxed text-vt-muted-text">{detail}</p>
          {requestId && (
            <p data-testid={`${testId}-request-id`} className="text-[11px] text-vt-muted-text">
              ID de suporte:{" "}
              <code className="font-mono font-semibold text-vt-graphite">{requestId}</code>
            </p>
          )}
        </div>
      </div>
      <VtButton variant="primary" size="sm" data-testid={`${testId}-retry`} onClick={onRetry}>
        <RefreshCw aria-hidden className="size-3.5" />
        Tentar novamente
      </VtButton>
    </OpaqueSurface>
  );
}
