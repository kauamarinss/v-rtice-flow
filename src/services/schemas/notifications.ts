import * as z from "zod";
import type {
  NotificationItem,
  NotificationKind,
  NotificationSeverity,
  PaginatedResponse,
} from "@/types/verticeApi";
import { paginatedResponseSchema } from "./common";

export const notificationSeveritySchema = z
  .enum(["critical", "warning", "info"])
  .meta({ id: "NotificationSeverity" }) satisfies z.ZodType<NotificationSeverity>;

export const notificationKindSchema = z
  .enum(["reconciliation", "approval_sla", "quarantine", "quota_alert", "system"])
  .meta({ id: "NotificationKind" }) satisfies z.ZodType<NotificationKind>;

export const notificationItemSchema = z
  .object({
    id: z.string(),
    organization_id: z.string(),
    severity: notificationSeveritySchema,
    kind: notificationKindSchema,
    title: z.string(),
    description: z.string(),
    target_route: z.string(),
    read: z.boolean(),
    created_at: z.string(),
  })
  .meta({ id: "NotificationItem" }) satisfies z.ZodType<NotificationItem>;

export const notificationItemListSchema = z.array(notificationItemSchema) satisfies z.ZodType<
  NotificationItem[]
>;

export const paginatedNotificationsSchema = paginatedResponseSchema(
  notificationItemSchema,
) satisfies z.ZodType<PaginatedResponse<NotificationItem>>;
