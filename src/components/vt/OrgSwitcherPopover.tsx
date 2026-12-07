import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  Clock,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { GlassPopover } from "@/components/vt/surfaces";
import { useSession } from "@/components/vt/session";
import {
  ORGANIZATION_PLAN_LABELS,
  ORGANIZATION_SEGMENT_LABELS,
  ORGANIZATION_STATUS_LABELS,
} from "@/lib/tenant";
import { cn } from "@/lib/utils";
import type { OrganizationStatus } from "@/types/verticeApi";

function OrgStatusBadge({ status }: { status: OrganizationStatus }) {
  const Icon = status === "active" ? CheckCircle2 : status === "trial" ? Clock : AlertTriangle;
  const tone =
    status === "active"
      ? "bg-vt-success-bg text-vt-success"
      : status === "trial"
        ? "bg-vt-info-bg text-vt-info"
        : "bg-vt-danger-bg text-vt-danger";

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-pill px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
        tone,
      )}
    >
      <Icon aria-hidden className="size-3" />
      {ORGANIZATION_STATUS_LABELS[status]}
    </span>
  );
}

export function OrgSwitcherPopover({ collapsed }: { collapsed: boolean }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const {
    activeOrganization,
    availableOrganizations,
    isSwitchingOrganization,
    switchOrganization,
  } = useSession();
  const [open, setOpen] = useState(false);

  const handleSelectOrg = async (orgId: string, orgName: string) => {
    setOpen(false);
    if (orgId === activeOrganization?.id) return;
    try {
      await switchOrganization(orgId);
      if (pathname.startsWith("/flows/") && pathname !== "/flows/") {
        void navigate({ to: "/flows" });
      } else if (pathname.startsWith("/runs/") && pathname !== "/runs/") {
        void navigate({ to: "/runs" });
      } else if (pathname.startsWith("/agents/") && pathname !== "/agents/") {
        void navigate({ to: "/agents" });
      }
      toast.success(`Organização ativa alterada para ${orgName}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível trocar a organização.");
    }
  };

  const activeName = activeOrganization?.name ?? "Grupo Atlas Varejo";
  const activeSegment = activeOrganization
    ? ORGANIZATION_SEGMENT_LABELS[activeOrganization.segment]
    : "Varejo";
  const activeStatus: OrganizationStatus = activeOrganization?.status ?? "active";

  return (
    <div className="mt-3">
      <GlassPopover
        open={open}
        onOpenChange={setOpen}
        align="start"
        sideOffset={8}
        ariaLabel="Seletor de organização"
        className="w-[292px] p-1.5"
        trigger={
          collapsed ? (
            <button
              type="button"
              data-testid="org-switcher-trigger"
              aria-label={`Trocar organização — ${activeName}`}
              title={`${activeName} · ${activeSegment}`}
              className="mx-auto flex size-10 items-center justify-center rounded-control border border-vt-border-subtle bg-vt-surface/90 text-vt-graphite shadow-vt-xs transition-colors hover:bg-vt-surface active:scale-[0.985]"
            >
              {isSwitchingOrganization ? (
                <Loader2
                  aria-hidden
                  className="size-4 animate-spin text-vt-orange-deep motion-reduce:animate-none"
                />
              ) : (
                <Building2 aria-hidden className="size-4 text-vt-graphite" />
              )}
            </button>
          ) : (
            <button
              type="button"
              data-testid="org-switcher-trigger"
              aria-label={`Trocar organização — ${activeName}`}
              className="flex w-full items-center gap-2.5 rounded-control border border-vt-border-subtle bg-vt-surface/90 px-2.5 py-2 text-left shadow-vt-xs transition-colors hover:border-vt-border hover:bg-vt-surface active:scale-[0.985]"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
                {isSwitchingOrganization ? (
                  <Loader2
                    aria-hidden
                    className="size-4 animate-spin text-vt-orange-deep motion-reduce:animate-none"
                  />
                ) : (
                  <Building2 aria-hidden className="size-4" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  data-testid="org-switcher-active-name"
                  className="block truncate text-[13px] font-semibold leading-tight text-vt-graphite"
                >
                  {activeName}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-vt-muted-text">
                  <span className="truncate">{activeSegment}</span>
                  <span aria-hidden>·</span>
                  <span
                    className={cn(
                      "font-medium",
                      activeStatus === "active"
                        ? "text-vt-success"
                        : activeStatus === "trial"
                          ? "text-vt-info"
                          : "text-vt-danger",
                    )}
                  >
                    {ORGANIZATION_STATUS_LABELS[activeStatus]}
                  </span>
                </span>
              </span>
              <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-vt-muted-text" />
            </button>
          )
        }
      >
        <div data-testid="org-switcher-popover" className="space-y-1">
          <div className="flex items-center justify-between px-2.5 pb-1 pt-1">
            <span className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
              Organizações
            </span>
            <span className="vt-num rounded-pill bg-vt-surface-hover px-1.5 py-0.5 text-[10px] font-semibold text-vt-muted-text">
              {availableOrganizations.length}
            </span>
          </div>

          <div role="menu" aria-label="Organizações disponíveis" className="flex flex-col gap-0.5">
            {availableOrganizations.map((org) => {
              const isSelected = org.id === activeOrganization?.id;
              return (
                <button
                  key={org.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  data-testid={`org-option-${org.id}`}
                  disabled={isSwitchingOrganization}
                  onClick={() => void handleSelectOrg(org.id, org.name)}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-control px-2.5 py-2 text-left transition-colors duration-150",
                    isSelected
                      ? "bg-vt-orange-mist text-vt-orange-deep"
                      : "text-vt-graphite hover:bg-vt-surface-hover",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px]",
                      isSelected
                        ? "bg-vt-surface text-vt-orange-deep shadow-vt-xs"
                        : "bg-vt-surface-hover text-vt-muted-text",
                    )}
                  >
                    <Building2 aria-hidden className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-[13px] font-semibold leading-snug">
                        {org.name}
                      </span>
                      {isSelected && (
                        <Check aria-hidden className="size-3.5 shrink-0 text-vt-orange-deep" />
                      )}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-vt-muted-text">
                      <span>{ORGANIZATION_SEGMENT_LABELS[org.segment]}</span>
                      <span aria-hidden>·</span>
                      <span>{ORGANIZATION_PLAN_LABELS[org.plan]}</span>
                      <OrgStatusBadge status={org.status} />
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] text-vt-muted-text">
                      CNPJ {org.cnpj}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </GlassPopover>
    </div>
  );
}
