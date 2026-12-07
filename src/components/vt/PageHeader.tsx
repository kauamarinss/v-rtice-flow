import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { useInsideAppShell } from "./shellContext";

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  /**
   * Exibe o título da entidade abaixo da barra superior.
   * Use apenas em páginas de detalhe cujo título visual difere do breadcrumb (ex.: `/runs/$id`, `/integrations/$slug`).
   */
  showTitle?: boolean;
  /**
   * Oculta o ícone informativo discreto à esquerda do subtítulo no modo compacto.
   */
  hideSubtitleIcon?: boolean;
  className?: string;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  showTitle = false,
  hideSubtitleIcon = false,
  className,
}: PageHeaderProps) {
  const insideAppShell = useInsideAppShell();

  if (showTitle) {
    return (
      <div className={cn("mb-4 flex flex-wrap items-end justify-between gap-3", className)}>
        <div className="min-w-0 flex-1">
          {eyebrow && <div className="mb-1.5 flex flex-wrap items-center gap-2">{eyebrow}</div>}
          <h1 className="font-brand text-[20px] font-bold leading-snug tracking-h2 text-vt-graphite sm:text-[22px]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-vt-muted-text">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 pr-0">{actions}</div>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="page-header-compact"
      className={cn(
        "mb-4 flex flex-col gap-3 sm:min-h-10 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      {!insideAppShell && <h1 className="sr-only">{title}</h1>}
      <div
        data-testid="page-header-subtitle-block"
        className="flex min-w-0 flex-1 flex-col justify-center pl-3.5 sm:pl-4"
      >
        {eyebrow && <div className="mb-1 flex flex-wrap items-center gap-2">{eyebrow}</div>}
        {description && (
          <div className="flex min-w-0 items-start gap-2 sm:items-center">
            {!hideSubtitleIcon && (
              <Info
                aria-hidden="true"
                data-testid="page-header-subtitle-icon"
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-vt-muted-text sm:mt-0"
              />
            )}
            <p className="min-w-0 max-w-3xl text-[13px] leading-snug text-vt-muted-text">
              {description}
            </p>
          </div>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 pr-0">{actions}</div>}
    </div>
  );
}
