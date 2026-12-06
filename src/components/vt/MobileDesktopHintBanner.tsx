import { useState } from "react";
import { Monitor, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MobileDesktopHintBannerProps {
  /** Mensagem contextualizada para a tela atual. */
  message?: string;
  className?: string;
}

/**
 * Banner discreto exibido apenas abaixo de 768 px (viewport mobile) nas telas de construção
 * e administração recomendando uso em tela >= 1024 px, mantendo a navegação acessível e sem overflow.
 */
export function MobileDesktopHintBanner({
  message = "Para a melhor experiência de construção e governança, recomendamos tela com largura mínima de 1024 px.",
  className,
}: MobileDesktopHintBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div
      role="status"
      data-testid="mobile-desktop-hint-banner"
      className={cn(
        "mb-4 flex items-start justify-between gap-2.5 rounded-inner-card border border-vt-info/30 bg-vt-info-bg/70 px-3.5 py-2.5 text-xs text-vt-info md:hidden",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        <Monitor aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p className="leading-relaxed">
          <strong className="font-semibold">Melhor em desktop (≥ 1024 px):</strong> {message}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Ocultar aviso de tela desktop"
        className="flex size-6 shrink-0 items-center justify-center rounded-md text-vt-info/80 hover:bg-vt-surface/60 hover:text-vt-info"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}
