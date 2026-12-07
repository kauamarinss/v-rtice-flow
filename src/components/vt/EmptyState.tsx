import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-6 py-14 text-center",
        className,
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-inner-card bg-vt-surface-hover text-vt-muted-text">
        <Icon aria-hidden className="size-5" />
      </div>
      <div className="space-y-1">
        <p className="font-brand text-base font-semibold tracking-h3 text-vt-graphite">{title}</p>
        {description && (
          <p className="mx-auto max-w-sm text-sm text-vt-muted-text">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
