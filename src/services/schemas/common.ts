import * as z from "zod";
import type {
  ApiErrorCode,
  ApiErrorDetails,
  BlockingDependency,
  DeletionResult,
  PaginatedResponse,
  PlatformRole,
} from "@/types/verticeApi";

export const intCentsSchema = z.number().int();

export const platformRoleSchema = z.enum([
  "super_admin",
  "org_admin",
  "manager",
  "operator",
]) satisfies z.ZodType<PlatformRole>;

export const apiErrorCodeSchema = z.enum([
  "UNAUTHORIZED",
  "INVALID_CREDENTIALS",
  "ACCOUNT_LOCKED",
  "MFA_INVALID_CODE",
  "MFA_CHALLENGE_EXPIRED",
  "SSO_DOMAIN_NOT_ALLOWED",
  "SSO_ASSERTION_INVALID",
  "SSO_USER_NOT_PROVISIONED",
  "FORBIDDEN",
  "CSRF_TOKEN_INVALID",
  "NOT_FOUND",
  "REVISION_CONFLICT",
  "DEPENDENCY_CONFLICT",
  "INVALID_STATE",
  "DUPLICATE_RESOURCE",
  "IDEMPOTENCY_KEY_REUSED",
  "VALIDATION_FAILED",
  "VALIDATION_ERROR",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
  "NETWORK_ERROR",
  "TIMEOUT_ERROR",
]) satisfies z.ZodType<ApiErrorCode>;

export const blockingDependencySchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.string(),
}) satisfies z.ZodType<BlockingDependency>;

export const apiErrorDetailsSchema = z.object({
  blocking_dependencies: z.array(blockingDependencySchema).exactOptional(),
  retry_after_seconds: z.number().int().nonnegative().exactOptional(),
}) satisfies z.ZodType<ApiErrorDetails>;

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
