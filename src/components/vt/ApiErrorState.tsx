import { useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  RefreshCw,
  ServerCrash,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { isVerticeApiError } from "@/lib/apiErrorHandler";
import { cn } from "@/lib/utils";

export interface ApiErrorStateProps {
  /** Erro capturado (normalmente `VerticeApiError` de `5xx`, timeout ou falha de rede). */
  error?: unknown;
  /** Título opcional (sobrescreve o título inferido pelo código HTTP). */
  title?: string;
  /** Descrição amigável opcional (sobrescreve a mensagem do erro). */
  description?: string;
  /** Sobrescreve o `request_id` exibido para suporte. */
  requestId?: string;
  /** Callback acionado pelo botão "Tentar novamente". */
  onRetry?: () => void;
  /** Indica se uma nova tentativa está em andamento. */
  isRetrying?: boolean;
  /** Ação secundária opcional (ex.: voltar para a Central de operações). */
  secondaryAction?: ReactNode;
  /** Layout compacto para exibição dentro de cards/seções. */
  compact?: boolean;
  className?: string;
  testId?: string;
}

interface ResolvedErrorPresentation {
  icon: LucideIcon;
  toneClass: string;
  badgeLabel: string;
  title: string;
  description: string;
  requestId: string | undefined;
}

function resolvePresentation(
  error: unknown,
  titleOverride?: string,
  descriptionOverride?: string,
  requestIdOverride?: string,
): ResolvedErrorPresentation {
  if (isVerticeApiError(error)) {
    const requestId = requestIdOverride ?? error.request_id;

    if (error.code === "NETWORK_ERROR" || error.status === 0) {
      return {
        icon: WifiOff,
        toneClass: "bg-vt-warning-bg text-vt-warning",
        badgeLabel: "Falha de conexão",
        title: titleOverride ?? "Não foi possível conectar ao servidor",
        description:
          descriptionOverride ??
          (error.message ||
            "Verifique sua conexão com a rede corporativa e tente novamente em instantes."),
        requestId,
      };
    }

    if (error.code === "TIMEOUT_ERROR" || error.status === 408) {
      return {
        icon: Clock,
        toneClass: "bg-vt-warning-bg text-vt-warning",
        badgeLabel: "Tempo limite",
        title: titleOverride ?? "A resposta demorou mais que o esperado",
        description:
          descriptionOverride ??
          (error.message ||
            "O servidor não respondeu dentro do prazo configurado. Você pode tentar novamente."),
        requestId,
      };
    }

    if (
      error.status >= 500 ||
      error.code === "INTERNAL_ERROR" ||
      error.code === "SERVICE_UNAVAILABLE"
    ) {
      return {
        icon: ServerCrash,
        toneClass: "bg-vt-danger-bg text-vt-danger",
        badgeLabel: error.status >= 500 ? `Erro ${error.status}` : "Indisponível",
        title: titleOverride ?? "Serviço temporariamente indisponível",
        description:
          descriptionOverride ??
          (error.message ||
            "Ocorreu uma instabilidade no servidor da Vértice ao processar sua solicitação."),
        requestId,
      };
    }

    return {
      icon: AlertTriangle,
      toneClass: "bg-vt-danger-bg text-vt-danger",
      badgeLabel: error.status > 0 ? `Erro ${error.status}` : "Erro",
      title: titleOverride ?? "Não foi possível carregar estas informações",
      description:
        descriptionOverride ??
        (error.message || "Ocorreu um erro ao consultar os dados desta visualização."),
      requestId,
    };
  }

  return {
    icon: AlertTriangle,
    toneClass: "bg-vt-danger-bg text-vt-danger",
    badgeLabel: "Erro inesperado",
    title: titleOverride ?? "Não foi possível carregar estas informações",
    description:
      descriptionOverride ??
      (error instanceof Error && error.message
        ? error.message
        : "Ocorreu um erro inesperado ao exibir este conteúdo. Tente novamente em instantes."),
    requestId: requestIdOverride,
  };
}

/**
 * Estado de erro padronizado (Design System v2.1.1 — 100% `OpaqueSurface` #FFFFFF)
 * para falhas `5xx`, timeout ou indisponibilidade de rede, com botão "Tentar novamente"
 * e exibição discreta do `request_id` para suporte.
 */
export function ApiErrorState({
  error,
  title,
  description,
  requestId,
  onRetry,
  isRetrying = false,
  secondaryAction,
  compact = false,
  className,
  testId = "api-error-state",
}: ApiErrorStateProps) {
  const [copied, setCopied] = useState(false);
  const resolved = resolvePresentation(error, title, description, requestId);
  const Icon = resolved.icon;

  const handleCopyRequestId = () => {
    if (!resolved.requestId || typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(resolved.requestId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1_800);
    });
  };

  return (
    <OpaqueSurface
      role="alert"
      data-testid={testId}
      className={cn(
        "flex flex-col items-center text-center",
        compact ? "gap-4 p-5 sm:p-6" : "mx-auto w-full max-w-[480px] gap-5 p-7 sm:p-9",
        className,
      )}
    >
      <div className="flex flex-col items-center gap-3">
        <span
          className={cn(
            "flex items-center justify-center rounded-card",
            compact ? "size-10" : "size-12",
            resolved.toneClass,
          )}
        >
          <Icon aria-hidden className={compact ? "size-5" : "size-6"} />
        </span>

        <span className="vt-num rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
          {resolved.badgeLabel}
        </span>
      </div>

      <div className="space-y-1.5">
        <h2
          className={cn(
            "font-brand font-bold text-vt-graphite",
            compact ? "text-lg tracking-h3" : "text-xl tracking-h2 sm:text-2xl",
          )}
        >
          {resolved.title}
        </h2>
        <p className="text-sm leading-relaxed text-vt-muted-text">{resolved.description}</p>
      </div>

      {(onRetry || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {onRetry && (
            <VtButton
              variant="primary"
              size={compact ? "sm" : "md"}
              disabled={isRetrying}
              data-testid="api-error-retry-btn"
              onClick={onRetry}
            >
              <RefreshCw aria-hidden className={cn("size-4", isRetrying && "animate-spin")} />
              {isRetrying ? "Tentando novamente…" : "Tentar novamente"}
            </VtButton>
          )}
          {secondaryAction}
        </div>
      )}

      {resolved.requestId && (
        <div
          data-testid="api-error-request-id"
          className="inline-flex items-center gap-2 rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 py-1.5 text-xs text-vt-muted-text"
        >
          <span>ID de suporte:</span>
          <code className="font-mono font-semibold text-vt-graphite">{resolved.requestId}</code>
          <button
            type="button"
            onClick={handleCopyRequestId}
            aria-label="Copiar ID de suporte"
            className="inline-flex size-6 items-center justify-center rounded-[6px] text-vt-muted-text transition-colors hover:bg-vt-surface-hover hover:text-vt-graphite"
          >
            {copied ? (
              <Check aria-hidden className="size-3.5 text-vt-success" />
            ) : (
              <Copy aria-hidden className="size-3.5" />
            )}
          </button>
        </div>
      )}
    </OpaqueSurface>
  );
}
