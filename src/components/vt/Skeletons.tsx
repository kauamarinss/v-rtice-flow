import { OpaqueSurface } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";

export interface VtTableSkeletonProps {
  rows?: number;
  columns?: number;
  className?: string;
  /** Quando `true`, renderiza apenas o bloco interno sem encapsular em `OpaqueSurface`. */
  embedded?: boolean;
}

export function VtTableSkeleton({
  rows = 5,
  columns = 5,
  className,
  embedded = false,
}: VtTableSkeletonProps) {
  const safeRows = Math.max(1, rows);
  const safeCols = Math.max(2, columns);

  const content = (
    <div
      role="status"
      aria-busy="true"
      aria-label="Carregando dados da tabela"
      data-testid="vt-table-skeleton"
      className={cn("w-full animate-pulse motion-reduce:animate-none", className)}
    >
      <div className="flex items-center gap-4 border-b border-vt-border-subtle bg-vt-surface-subtle px-6 py-3.5">
        {Array.from({ length: safeCols }).map((_, colIdx) => (
          <div
            key={`th-${colIdx}`}
            className={cn(
              "h-3 rounded-pill bg-vt-surface-hover",
              colIdx === 0 ? "w-36" : colIdx === safeCols - 1 ? "ml-auto w-20" : "w-24",
            )}
          />
        ))}
      </div>
      <div className="divide-y divide-vt-border-subtle bg-vt-surface">
        {Array.from({ length: safeRows }).map((_, rowIdx) => (
          <div key={`tr-${rowIdx}`} className="flex items-center gap-4 px-6 py-4">
            {Array.from({ length: safeCols }).map((_, colIdx) => (
              <div
                key={`td-${rowIdx}-${colIdx}`}
                className={cn(
                  "h-3.5 rounded-pill bg-vt-surface-hover",
                  colIdx === 0
                    ? "w-44"
                    : colIdx === safeCols - 1
                      ? "ml-auto w-20"
                      : rowIdx % 2 === 0
                        ? "w-28"
                        : "w-20",
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );

  if (embedded) return content;

  return <OpaqueSurface variant="table">{content}</OpaqueSurface>;
}

export interface VtCardsSkeletonProps {
  count?: number;
  columnsClassName?: string;
  className?: string;
}

export function VtCardsSkeleton({
  count = 6,
  columnsClassName = "grid-cols-1 md:grid-cols-2 xl:grid-cols-3",
  className,
}: VtCardsSkeletonProps) {
  const safeCount = Math.max(1, count);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Carregando cartões"
      data-testid="vt-cards-skeleton"
      className={cn("grid gap-4", columnsClassName, className)}
    >
      {Array.from({ length: safeCount }).map((_, idx) => (
        <OpaqueSurface
          key={`card-sk-${idx}`}
          className="animate-pulse space-y-4 motion-reduce:animate-none"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="size-9 rounded-control bg-vt-surface-hover" />
              <div className="h-4 w-24 rounded-pill bg-vt-surface-hover" />
            </div>
            <div className="h-5 w-16 rounded-pill bg-vt-surface-hover" />
          </div>
          <div className="space-y-2">
            <div className="h-5 w-3/4 rounded-pill bg-vt-surface-hover" />
            <div className="h-3.5 w-full rounded-pill bg-vt-surface-hover" />
            <div className="h-3.5 w-2/3 rounded-pill bg-vt-surface-hover" />
          </div>
          <div className="flex items-center justify-between border-t border-vt-border-subtle pt-3">
            <div className="h-3.5 w-24 rounded-pill bg-vt-surface-hover" />
            <div className="h-8 w-24 rounded-[10px] bg-vt-surface-hover" />
          </div>
        </OpaqueSurface>
      ))}
    </div>
  );
}
