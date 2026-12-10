import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock,
  Info,
  Scale,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/vt/EmptyState";
import { useActiveOrgId } from "@/components/vt/session";
import { GlassPopover, SegmentedControl } from "@/components/vt/surfaces";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { NotificationItem, NotificationKind, NotificationSeverity } from "@/types/verticeApi";

type NotificationFilter = "all" | "unread";

const KIND_ICON: Record<NotificationKind, LucideIcon> = {
  reconciliation: Scale,
  approval_sla: Clock,
  quarantine: ShieldAlert,
  quota_alert: AlertTriangle,
  system: Info,
};

const SEVERITY_ICON_TONE: Record<NotificationSeverity, string> = {
  critical: "bg-vt-danger-bg text-vt-danger",
  warning: "bg-vt-warning-bg text-vt-warning",
  info: "bg-vt-info-bg text-vt-info",
};

const SEVERITY_LABEL: Record<NotificationSeverity, string> = {
  critical: "Crítico",
  warning: "Atenção",
  info: "Informativo",
};

const EMPTY_NOTIFICATIONS: readonly NotificationItem[] = [];

export function NotificationCenterPopover() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>("all");

  const { data: notificationsPage } = useQuery({
    queryKey: queryKeys.settings.notifications(activeOrgId),
    queryFn: () => getApiClient().listNotifications({ limit: 50 }),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });
  const notifications = notificationsPage?.items ?? EMPTY_NOTIFICATIONS;

  const markReadMutation = useMutation({
    mutationFn: (id: string) => getApiClient().markNotificationRead(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.settings.notifications(activeOrgId) });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => getApiClient().markAllNotificationsRead(),
    onSuccess: (updated) => {
      qc.setQueryData(queryKeys.settings.notifications(activeOrgId), {
        items: updated,
        next_cursor: null,
        total: updated.length,
      });
      void qc.invalidateQueries({ queryKey: queryKeys.settings.notifications(activeOrgId) });
    },
  });

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const visibleNotifications = useMemo(
    () => (filter === "unread" ? notifications.filter((n) => !n.read) : notifications),
    [notifications, filter],
  );

  const handleOpenNotification = (item: NotificationItem) => {
    if (!item.read) {
      markReadMutation.mutate(item.id);
    }
    setOpen(false);
    void navigate({ to: item.target_route as "/" });
  };

  return (
    <GlassPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      sideOffset={8}
      ariaLabel="Central de notificações"
      className="w-[min(400px,calc(100vw-24px))] p-2"
      trigger={
        <button
          type="button"
          data-testid="notifications-trigger"
          aria-label={
            unreadCount > 0
              ? `Central de notificações (${unreadCount} não lidas)`
              : "Central de notificações"
          }
          className="relative flex size-9 shrink-0 items-center justify-center rounded-control border border-vt-border bg-vt-surface/80 text-vt-graphite shadow-vt-xs transition-colors hover:bg-vt-surface active:scale-[0.985]"
        >
          <Bell aria-hidden className="size-4" />
          {unreadCount > 0 && (
            <span
              data-testid="notifications-unread-badge"
              className="vt-num absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-pill bg-vt-orange-deep px-1 text-[10px] font-bold leading-4 text-vt-on-accent shadow-vt-xs"
            >
              {unreadCount}
            </span>
          )}
        </button>
      }
    >
      <div data-testid="notifications-popover" className="flex flex-col gap-2.5">
        {/* Topo do popover */}
        <div className="flex items-center justify-between gap-2 px-1.5 pt-1">
          <div className="flex items-center gap-2">
            <h2 className="font-brand text-sm font-bold text-vt-graphite">Notificações</h2>
            {unreadCount > 0 && (
              <span className="vt-num rounded-pill bg-vt-orange-mist px-2 py-0.5 text-[11px] font-semibold text-vt-orange-deep">
                {unreadCount} {unreadCount === 1 ? "não lida" : "não lidas"}
              </span>
            )}
          </div>
          <button
            type="button"
            data-testid="mark-all-notifications-read-btn"
            disabled={unreadCount === 0 || markAllReadMutation.isPending}
            onClick={() => markAllReadMutation.mutate()}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-vt-orange-deep transition-colors hover:bg-vt-orange-mist/60 disabled:pointer-events-none disabled:opacity-45"
          >
            <CheckCheck aria-hidden className="size-3.5" />
            Marcar todas como lidas
          </button>
        </div>

        {/* Filtro Todas | Não lidas */}
        <div className="px-1">
          <SegmentedControl<NotificationFilter>
            ariaLabel="Filtrar notificações"
            value={filter}
            onChange={setFilter}
            className="w-full"
            options={[
              { value: "all", label: "Todas", badge: notifications.length },
              { value: "unread", label: "Não lidas", badge: unreadCount },
            ]}
          />
        </div>

        {/* Lista de alertas */}
        <div className="max-h-[360px] space-y-1 overflow-y-auto px-0.5 pb-1">
          {visibleNotifications.length === 0 ? (
            <EmptyState
              icon={Bell}
              title={
                filter === "unread"
                  ? "Nenhuma notificação não lida"
                  : "Tudo em dia nesta organização"
              }
              description={
                filter === "unread"
                  ? "Você já revisou todos os alertas operacionais ativos."
                  : "Alertas de reconciliação, SLA de aprovações, quarentena e cotas aparecerão aqui."
              }
            />
          ) : (
            visibleNotifications.map((item) => {
              const Icon = KIND_ICON[item.kind];
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`notification-item-${item.id}`}
                  data-read={item.read ? "true" : "false"}
                  onClick={() => handleOpenNotification(item)}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-control px-2.5 py-2.5 text-left transition-colors duration-150",
                    item.read
                      ? "bg-transparent text-vt-muted-text hover:bg-vt-surface-hover/80"
                      : "bg-vt-surface/95 text-vt-graphite shadow-vt-xs ring-1 ring-vt-border-subtle hover:bg-vt-orange-mist/40",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px]",
                      SEVERITY_ICON_TONE[item.severity],
                    )}
                    title={SEVERITY_LABEL[item.severity]}
                  >
                    <Icon aria-hidden className="size-3.5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={cn(
                          "text-xs leading-snug",
                          item.read
                            ? "font-medium text-vt-muted-text"
                            : "font-semibold text-vt-graphite",
                        )}
                      >
                        {item.title}
                      </p>
                      {!item.read && (
                        <span
                          aria-label="Não lida"
                          className="mt-1 size-2 shrink-0 rounded-full bg-vt-orange-deep"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-vt-muted-text">
                      {item.description}
                    </p>
                    <p className="vt-num mt-1 text-[10px] text-vt-muted-text">
                      {formatDateTime(item.created_at)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </GlassPopover>
  );
}
