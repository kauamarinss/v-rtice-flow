import * as z from "zod";
import type {
  ApiErrorCode,
  ApiErrorDetails,
  BlockingDependency,
  DeletionResult,
  EnabledPlatformModule,
  FieldValidationError,
  GovernanceBlockRule,
  JsonValue,
  PageRequest,
  PaginatedResponse,
  PlatformRole,
  QuotaMetricKey,
} from "@/types/verticeApi";

export const intCentsSchema = z.number().int();

export const decimalStringSchema = z
  .string()
  .regex(/^\d+(?:\.\d{1,4})?$/, "Valor decimal inválido (use string decimal não negativa).")
  .meta({ id: "DecimalString" });

export const isoDateTimeSchema = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Timestamp ISO-8601 inválido.",
  });

export const voidResponseSchema = z.void() satisfies z.ZodType<void>;

export const jsonValueSchema: z.ZodType<JsonValue> = z
  .lazy(() =>
    z.union([
      z.string(),
      z.number(),
      z.boolean(),
      z.null(),
      z.array(jsonValueSchema),
      z.record(z.string(), jsonValueSchema),
    ]),
  )
  .meta({ id: "JsonValue" });

export const jsonRecordSchema = z.record(z.string(), jsonValueSchema) satisfies z.ZodType<
  Record<string, JsonValue>
>;

export const pageRequestSchema = z
  .object({
    cursor: z.string().exactOptional(),
    limit: z.number().int().exactOptional(),
    search: z.string().exactOptional(),
  })
  .meta({ id: "PageRequest" }) satisfies z.ZodType<PageRequest>;

export const platformRoleSchema = z
  .enum(["super_admin", "org_admin", "manager", "operator"])
  .meta({ id: "PlatformRole" }) satisfies z.ZodType<PlatformRole>;

export const enabledPlatformModuleSchema = z
  .enum([
    "core_governance",
    "enterprise_security_sso",
    "freeze_windows_sod",
    "on_prem_gateway",
    "mcp_connectors",
  ])
  .meta({ id: "EnabledPlatformModule" }) satisfies z.ZodType<EnabledPlatformModule>;

export const quotaMetricKeySchema = z
  .enum(["monthly_runs", "active_flows", "active_agents", "monthly_ai_budget"])
  .meta({ id: "QuotaMetricKey" }) satisfies z.ZodType<QuotaMetricKey>;

export const apiErrorCodeSchema = z
  .enum([
    "UNAUTHORIZED",
    "INVALID_CREDENTIALS",
    "ACCOUNT_LOCKED",
    "MFA_INVALID_CODE",
    "MFA_CHALLENGE_EXPIRED",
    "SSO_DOMAIN_NOT_ALLOWED",
    "SSO_ASSERTION_INVALID",
    "SSO_USER_NOT_PROVISIONED",
    "FORBIDDEN",
    "MODULE_DISABLED",
    "CSRF_TOKEN_INVALID",
    "NOT_FOUND",
    "REVISION_CONFLICT",
    "GOVERNANCE_BLOCKED",
    "DEPENDENCY_CONFLICT",
    "INVALID_STATE",
    "DUPLICATE_RESOURCE",
    "IDEMPOTENCY_KEY_REUSED",
    "QUOTA_EXCEEDED",
    "PAYLOAD_TOO_LARGE",
    "UNSUPPORTED_MEDIA_TYPE",
    "VALIDATION_ERROR",
    "RATE_LIMITED",
    "INTERNAL_ERROR",
    "SERVICE_UNAVAILABLE",
    "NETWORK_ERROR",
    "TIMEOUT_ERROR",
  ])
  .meta({ id: "ApiErrorCode" }) satisfies z.ZodType<ApiErrorCode>;

export const blockingDependencySchema = z
  .object({
    id: z.string(),
    label: z.string(),
    type: z.string(),
  })
  .meta({ id: "BlockingDependency" }) satisfies z.ZodType<BlockingDependency>;

export const governanceBlockRuleSchema = z
  .enum(["approval_ceiling", "sod", "freeze_window"])
  .meta({ id: "GovernanceBlockRule" }) satisfies z.ZodType<GovernanceBlockRule>;

export const apiErrorDetailsSchema = z
  .object({
    blocking_dependencies: z.array(blockingDependencySchema).exactOptional(),
    retry_after_seconds: z.number().int().nonnegative().exactOptional(),
    rule: governanceBlockRuleSchema.exactOptional(),
    ceiling_cents: intCentsSchema.nonnegative().exactOptional(),
    freeze_window_id: z.string().exactOptional(),
    freeze_window_ends_at: isoDateTimeSchema.exactOptional(),
    quota: quotaMetricKeySchema.exactOptional(),
    limit: z.number().int().nonnegative().exactOptional(),
    used: z.number().int().nonnegative().exactOptional(),
    module: enabledPlatformModuleSchema.exactOptional(),
  })
  .meta({ id: "ApiErrorDetails" }) satisfies z.ZodType<ApiErrorDetails>;

export const fieldValidationErrorSchema = z
  .object({
    field: z.string(),
    message: z.string(),
    code: z.string().exactOptional(),
  })
  .meta({ id: "FieldValidationError" }) satisfies z.ZodType<FieldValidationError>;

export const errorEnvelopeSchema = z
  .object({
    code: apiErrorCodeSchema,
    message: z.string(),
    request_id: z.string().exactOptional(),
    field_errors: z.array(fieldValidationErrorSchema).exactOptional(),
    details: apiErrorDetailsSchema.exactOptional(),
  })
  .meta({ id: "ErrorEnvelope" });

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
  )
  .meta({ id: "DeletionResult" }) satisfies z.ZodType<DeletionResult>;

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
