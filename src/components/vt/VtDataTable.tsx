import type { ReactNode } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

export type VtDataTableColumnPriority = 1 | 2 | 3;

export interface VtDataTableColumn<T> {
  id: string;
  header: ReactNode;
  /** Prioridade responsiva em 640–1023 px: 1 sempre visível, 2 visível em md+, 3 visível em lg+. */
  priority?: VtDataTableColumnPriority;
  /** Mantém a coluna fixa à direita (ex.: coluna Ação) quando houver rolagem em tablets. */
  stickyAction?: boolean;
  align?: "left" | "right" | "center";
  headerClassName?: string;
  cellClassName?: string;
  /** Rótulo exibido no layout automático de cartões em < 768 px (quando `renderMobileCard` não é passado). */
  mobileLabel?: string;
  hideOnMobileCard?: boolean;
  renderCell: (row: T) => ReactNode;
}

export interface VtDataTableProps<T> {
  rows: readonly T[];
  columns: readonly VtDataTableColumn<T>[];
  getRowKey: (row: T) => string;
  getRowTestId?: (row: T) => string;
  getRowClassName?: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Renderizador customizado de cartão vertical limpo para viewports < 768 px. */
  renderMobileCard?: (row: T) => ReactNode;
  /** Largura mínima da tabela em viewports >= 768 px. */
  tableMinWidthClass?: string;
  tableClassName?: string;
  theadClassName?: string;
  tbodyClassName?: string;
  testId?: string;
  ariaLabel?: string;
}

function getPriorityVisibilityClass(priority: VtDataTableColumnPriority = 1): string {
  if (priority === 3) return "hidden lg:table-cell";
  if (priority === 2) return "hidden md:table-cell";
  return "";
}

function getAlignClass(align: "left" | "right" | "center" = "left"): string {
  if (align === "right") return "text-right";
  if (align === "center") return "text-center";
  return "text-left";
}

function resolveOpaqueHeaderBgClass(theadClassName?: string): string {
  if (!theadClassName) return "bg-vt-surface";
  let matched: string | null = null;
  for (const token of theadClassName.trim().split(/\s+/)) {
    if (/^bg-[a-zA-Z0-9_-]+$/.test(token)) {
      matched = token;
    }
  }
  return matched ?? "bg-vt-surface";
}

/**
 * Tabela operacional 100% opaca (#FFFFFF) do Kit Móvel Vértice:
 * - Em `< 768 px`: renderiza automaticamente em cartões verticais limpos (zero rolagem horizontal).
 * - Em `768–1023 px`: oculta colunas prioridade 3 e mantém a coluna de ação `sticky right-0`.
 * - Em `>= 1024 px`: exibe todas as colunas com tipografia tabular (`.vt-num`).
 */
export function VtDataTable<T>({
  rows,
  columns,
  getRowKey,
  getRowTestId,
  getRowClassName,
  onRowClick,
  renderMobileCard,
  tableMinWidthClass = "min-w-[680px]",
  tableClassName,
  theadClassName,
  tbodyClassName,
  testId,
  ariaLabel,
}: VtDataTableProps<T>) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div
        role="list"
        aria-label={ariaLabel}
        data-testid={testId ? `${testId}-cards` : "vt-datatable-cards"}
        className="flex flex-col gap-3 bg-vt-surface p-3"
      >
        {rows.map((row) => {
          const key = getRowKey(row);
          const rowTestId = getRowTestId?.(row);
          const rowClass = getRowClassName?.(row);

          if (renderMobileCard) {
            return (
              <div
                key={key}
                role="listitem"
                data-testid={rowTestId}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4 shadow-vt-xs transition-colors",
                  onRowClick && "cursor-pointer hover:bg-vt-surface-subtle/70",
                  rowClass,
                  "relative h-auto min-h-0 max-h-none",
                )}
              >
                {renderMobileCard(row)}
              </div>
            );
          }

          return (
            <div
              key={key}
              role="listitem"
              data-testid={rowTestId}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                "space-y-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4 text-xs shadow-vt-xs transition-colors",
                onRowClick && "cursor-pointer hover:bg-vt-surface-subtle/70",
                rowClass,
                "relative h-auto min-h-0 max-h-none",
              )}
            >
              {columns
                .filter((col) => !col.hideOnMobileCard)
                .map((col) => (
                  <div
                    key={col.id}
                    className="flex flex-wrap items-start justify-between gap-2"
                  >
                    {col.mobileLabel && (
                      <span className="shrink-0 font-medium text-vt-muted-text">
                        {col.mobileLabel}
                      </span>
                    )}
                    <div className={cn("min-w-0 flex-1", col.mobileLabel && "text-right")}>
                      {col.renderCell(row)}
                    </div>
                  </div>
                ))}
            </div>
          );
        })}
      </div>
    );
  }

  const stickyHeaderBgClass = resolveOpaqueHeaderBgClass(theadClassName);

  return (
    <div
      data-testid={testId ? `${testId}-table` : "vt-datatable-table"}
      className="overflow-x-auto"
    >
      <table
        aria-label={ariaLabel}
        className={cn("w-full text-sm", tableMinWidthClass, tableClassName)}
      >
        <thead className={cn("bg-vt-surface text-left text-xs text-vt-muted-text", theadClassName)}>
          <tr className="h-10 border-b border-vt-border-subtle">
            {columns.map((col) => (
              <th
                key={col.id}
                className={cn(
                  "font-medium",
                  getAlignClass(col.align),
                  getPriorityVisibilityClass(col.priority),
                  col.stickyAction &&
                    cn(
                      "sticky right-0 z-10 shadow-[-6px_0_12px_-10px_rgba(34,35,33,0.18)] lg:static lg:shadow-none",
                      stickyHeaderBgClass,
                    ),
                  col.headerClassName,
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn("divide-y divide-vt-border-subtle bg-vt-surface", tbodyClassName)}>
          {rows.map((row) => {
            const key = getRowKey(row);
            const rowTestId = getRowTestId?.(row);
            const rowClass = getRowClassName?.(row);

            return (
              <tr
                key={key}
                data-testid={rowTestId}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "group bg-vt-surface transition-colors hover:bg-vt-surface-subtle",
                  onRowClick && "cursor-pointer",
                  rowClass,
                )}
              >
                {columns.map((col) => (
                  <td
                    key={col.id}
                    className={cn(
                      getAlignClass(col.align),
                      getPriorityVisibilityClass(col.priority),
                      col.stickyAction &&
                        "sticky right-0 z-10 bg-vt-surface transition-colors group-hover:bg-vt-surface-subtle shadow-[-6px_0_12px_-10px_rgba(34,35,33,0.16)] lg:static lg:bg-transparent lg:shadow-none lg:group-hover:bg-transparent",
                      col.cellClassName,
                    )}
                  >
                    {col.renderCell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
