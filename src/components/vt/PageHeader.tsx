import type { ReactNode } from "react";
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
  className?: string;
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  showTitle = false,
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
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    );
  }

  return (
    <div
      data-testid="page-header-compact"
      className={cn(
        "mb-4 flex min-h-[36px] flex-wrap items-center justify-between gap-x-4 gap-y-2",
        className,
      )}
    >
      {!insideAppShell && <h1 className="sr-only">{title}</h1>}
      <div className="min-w-0 flex-1">
        {eyebrow && <div className="mb-1 flex flex-wrap items-center gap-2">{eyebrow}</div>}
        {description && (
          <p className="max-w-3xl text-[13px] leading-snug text-vt-muted-text">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
