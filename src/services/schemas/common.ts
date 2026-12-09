import * as z from "zod";
import type { DeletionResult, PaginatedResponse, PlatformRole } from "@/types/verticeApi";

export const intCentsSchema = z.number().int();

export const platformRoleSchema = z.enum([
  "super_admin",
  "org_admin",
  "manager",
  "operator",
]) satisfies z.ZodType<PlatformRole>;

export const deletionResultSchema = z
  .object({
    id: z.string(),
    deletion_mode: z.enum(["hard", "soft"]),
    deleted_at: z.string().nullable(),
  })
  .refine(
    (val) =>
      (val.deletion_mode === "hard" && val.deleted_at === null) ||
      (val.deletion_mode === "soft" &&
        typeof val.deleted_at === "string" &&
        val.deleted_at.length > 0),
    {
      message: "deleted_at deve ser null em hard delete e string ISO em soft delete.",
    },
  ) satisfies z.ZodType<DeletionResult>;

export function paginatedResponseSchema<T>(
  itemSchema: z.ZodType<T>,
): z.ZodType<PaginatedResponse<T>> {
  return z.object({
    items: z.array(itemSchema),
    next_cursor: z.string().nullable(),
    total: z.number().int(),
    status_counts: z.record(z.string(), z.number().int()).exactOptional(),
  }) satisfies z.ZodType<PaginatedResponse<T>>;
}
