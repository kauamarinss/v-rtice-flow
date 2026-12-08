import * as z from "zod";
import type { PaginatedResponse, PlatformRole } from "@/types/verticeApi";

export const intCentsSchema = z.number().int();

export const platformRoleSchema = z.enum([
  "super_admin",
  "org_admin",
  "manager",
  "operator",
]) satisfies z.ZodType<PlatformRole>;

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
