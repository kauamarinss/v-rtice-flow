import { AlertTriangle, RefreshCw } from "lucide-react";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";

export interface RevisionConflictBannerProps {
  message: string;
  isReloading: boolean;
  onReloadLatest: () => void;
}

export function RevisionConflictBanner({
  message,
  isReloading,
  onReloadLatest,
}: RevisionConflictBannerProps) {
  return (
    <OpaqueSurface
      role="alert"
      data-testid="revision-conflict-banner"
      className="shrink-0 border-vt-danger/40 bg-vt-danger-bg p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 text-vt-danger">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="text-xs font-bold uppercase tracking-caps">
              Conflito de revisão (409 REVISION_CONFLICT)
            </p>
            <p className="mt-0.5 text-xs text-vt-graphite">
              {message} Outra sessão atualizou este fluxo antes do seu salvamento.
            </p>
          </div>
        </div>
        <VtButton size="sm" variant="secondary" onClick={onReloadLatest} disabled={isReloading}>
          <RefreshCw aria-hidden className="size-3.5" />
          Recarregar revisão mais recente
        </VtButton>
      </div>
    </OpaqueSurface>
  );
}
