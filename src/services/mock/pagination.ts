import type { PageRequest, PaginatedResponse } from "@/types/verticeApi";

const CURSOR_PREFIX = "cur_";

function decodeCursorOffset(cursor?: string): number {
  if (!cursor) return 0;
  if (cursor.startsWith(CURSOR_PREFIX)) {
    const parsed = Number.parseInt(cursor.slice(CURSOR_PREFIX.length), 10);
    if (Number.isInteger(parsed) && parsed >= 0) return parsed;
  }
  const parsed = Number.parseInt(cursor, 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function encodeCursorOffset(offset: number): string {
  return `${CURSOR_PREFIX}${Math.max(0, Math.trunc(offset))}`;
}

/**
 * Paginação determinística por cursor opaco para coleções do cliente mock.
 * Mantém compatibilidade com o contrato FastAPI `PageRequest` / `PaginatedResponse<T>`.
 */
export function paginateItems<T>(
  allItems: readonly T[],
  page?: PageRequest,
  options?: {
    defaultLimit?: number;
    maxLimit?: number;
    searchMatcher?: (item: T, normalizedQuery: string) => boolean;
  },
): PaginatedResponse<T> {
  const defaultLimit = options?.defaultLimit ?? 50;
  const maxLimit = options?.maxLimit ?? 200;

  const q = page?.search?.trim().toLowerCase() ?? "";
  const filtered =
    q && options?.searchMatcher
      ? allItems.filter((item) => options.searchMatcher!(item, q))
      : [...allItems];

  const total = filtered.length;
  const rawLimit =
    typeof page?.limit === "number" && Number.isInteger(page.limit) && page.limit > 0
      ? page.limit
      : defaultLimit;
  const limit = Math.min(maxLimit, Math.max(1, rawLimit));
  const offset = decodeCursorOffset(page?.cursor);

  const slice = filtered.slice(offset, offset + limit);
  const nextOffset = offset + slice.length;
  const next_cursor = nextOffset < total ? encodeCursorOffset(nextOffset) : null;

  return {
    items: slice,
    next_cursor,
    total,
  };
}
