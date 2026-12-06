import { ChevronLeft, ChevronRight } from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";

export interface CursorPaginationBarProps {
  shownCount: number;
  totalCount: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  itemLabel?: string;
  testId?: string;
}

export function CursorPaginationBar({
  shownCount,
  totalCount,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  itemLabel = "registros",
  testId = "cursor-pagination-bar",
}: CursorPaginationBarProps) {
  if (totalCount === 0) return null;

  return (
    <div
      data-testid={testId}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle bg-vt-surface-subtle/60 px-4 py-3 text-xs text-vt-muted-text"
    >
      <span className="vt-num">
        Exibindo <strong className="font-semibold text-vt-graphite">{shownCount}</strong> de{" "}
        <strong className="font-semibold text-vt-graphite">{totalCount}</strong> {itemLabel}
      </span>

      {(hasPrev || hasNext) && (
        <div className="flex items-center gap-1.5">
          <VtButton
            size="sm"
            variant="secondary"
            disabled={!hasPrev}
            data-testid={`${testId}-prev`}
            onClick={onPrev}
          >
            <ChevronLeft aria-hidden className="size-3.5" />
            Anterior
          </VtButton>
          <VtButton
            size="sm"
            variant="secondary"
            disabled={!hasNext}
            data-testid={`${testId}-next`}
            onClick={onNext}
          >
            Próxima
            <ChevronRight aria-hidden className="size-3.5" />
          </VtButton>
        </div>
      )}
    </div>
  );
}
