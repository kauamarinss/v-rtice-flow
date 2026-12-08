import * as PopoverPrimitive from "@radix-ui/react-popover";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronsUpDown,
  FlaskConical,
  KeyRound,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { CeoAccessModal } from "@/components/vt/CeoAccessModal";
import { usePermissions } from "@/components/vt/permissions";
import { useSession } from "@/components/vt/session";
import { DEFAULT_RBAC_CEILING_CENTS } from "@/lib/team";
import {
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLE_ORDER,
  ROLE_DEMO_META,
  formatApprovalCeiling,
  getUserInitials,
} from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { isMockMode } from "@/services/apiClient";
import type { PlatformRole } from "@/types/verticeApi";

export interface UserSessionPopoverProps {
  placement?: "header" | "sidebar";
  collapsed?: boolean;
}

export function UserSessionPopover({
  placement = "header",
  collapsed = false,
}: UserSessionPopoverProps) {
  const navigate = useNavigate();
  const { user, ceoUnlocked, isSwitchingRole, switchDemoRole, logout } = useSession();
  const perms = usePermissions();
  const [open, setOpen] = useState(false);
  const [ceoModalOpen, setCeoModalOpen] = useState(false);

  const displayName = user?.name ?? "Sessão não autenticada";
  const displayEmail = user?.email ?? "";
  const activeRole: PlatformRole | null = user?.platform_role ?? null;
  const activeRoleLabel =
    perms.roleName ?? (activeRole ? PLATFORM_ROLE_LABELS[activeRole] : "Sessão não autenticada");
  const shortRoleLabel =
    activeRole === "super_admin" ? ROLE_DEMO_META.super_admin.shortLabel : activeRoleLabel;
  const activeCeiling = formatApprovalCeiling(perms.approvalCeilingCents);
  const initials = getUserInitials(displayName);

  const handleSelectRole = async (role: PlatformRole) => {
    if (role === activeRole) {
      setOpen(false);
      return;
    }
    try {
      await switchDemoRole(role);
      setOpen(false);
      toast.success(
        `Visualização alternada para ${PLATFORM_ROLE_LABELS[role]} (Modo de avaliação CEO).`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alternar o papel.");
    }
  };

  const handleReturnToExecutivePanel = async () => {
    setOpen(false);
    try {
      if (activeRole !== "super_admin") {
        await switchDemoRole("super_admin");
      }
      void navigate({ to: "/admin" });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Não foi possível retornar ao Painel Executivo Vértice.",
      );
    }
  };

  const handleLogout = async () => {
    setOpen(false);
    try {
      await logout();
      void navigate({ to: "/login", search: {} });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Não foi possível encerrar a sessão visual.",
      );
    }
  };

  const isHeader = placement === "header";

  return (
    <>
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        <PopoverPrimitive.Trigger asChild>
          {isHeader ? (
            <button
              type="button"
              data-testid="user-session-trigger"
              aria-label={`Perfil ativo — ${displayName} (${activeRoleLabel})`}
              title={`${displayName} · ${shortRoleLabel}`}
              className="flex h-9 shrink-0 items-center gap-2 rounded-control border border-vt-border bg-vt-surface/80 px-1.5 text-left shadow-vt-xs transition-colors hover:bg-vt-surface active:scale-[0.985] lg:px-2"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-vt-orange-mist font-brand text-[11px] font-bold text-vt-orange-deep">
                {initials}
              </span>
              <span className="hidden min-w-0 max-w-[144px] flex-col justify-center gap-0.5 lg:flex">
                <span
                  data-testid="user-session-name"
                  className="truncate text-xs font-semibold leading-none text-vt-graphite"
                >
                  {displayName}
                </span>
                <span
                  data-testid="user-session-role"
                  className="truncate text-[10px] font-medium leading-none text-vt-muted-text"
                >
                  {shortRoleLabel}
                </span>
              </span>
              <ChevronDown
                aria-hidden
                className="hidden size-3.5 shrink-0 text-vt-muted-text lg:block"
              />
            </button>
          ) : collapsed ? (
            <button
              type="button"
              data-testid="user-session-trigger"
              aria-label={`Perfil ativo — ${displayName} (${activeRoleLabel})`}
              title={`${displayName} · ${activeRoleLabel}`}
              className="mx-auto flex size-10 items-center justify-center rounded-control border border-vt-border-subtle bg-vt-surface/90 text-xs font-bold text-vt-graphite shadow-vt-xs transition-colors hover:bg-vt-surface active:scale-[0.985]"
            >
              {initials}
            </button>
          ) : (
            <button
              type="button"
              data-testid="user-session-trigger"
              aria-label={`Perfil ativo — ${displayName} (${activeRoleLabel})`}
              className="flex w-full items-center gap-2.5 rounded-control border border-vt-border-subtle bg-vt-surface/90 px-2.5 py-2 text-left shadow-vt-xs transition-colors hover:border-vt-border hover:bg-vt-surface active:scale-[0.985]"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-vt-orange-mist font-brand text-xs font-bold text-vt-orange-deep">
                {initials}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  data-testid="user-session-name"
                  className="block truncate text-[13px] font-semibold leading-tight text-vt-graphite"
                >
                  {displayName}
                </span>
                <span
                  data-testid="user-session-role"
                  className="mt-0.5 block truncate text-[11px] font-medium text-vt-muted-text"
                >
                  {shortRoleLabel}
                </span>
              </span>
              <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-vt-muted-text" />
            </button>
          )}
        </PopoverPrimitive.Trigger>

        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            side="bottom"
            align={isHeader ? "end" : "start"}
            sideOffset={8}
            collisionPadding={12}
            aria-label="Perfil de sessão"
            className="vt-surface-opaque z-50 w-[300px] max-w-[calc(100vw-24px)] rounded-popover border border-vt-border bg-vt-surface p-1.5 text-vt-graphite shadow-vt-overlay outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
          >
            <div data-testid="user-session-popover" className="space-y-1.5">
              {/* Cabeçalho do perfil ativo */}
              <div className="rounded-control bg-vt-surface-subtle/90 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold text-vt-graphite">
                    {displayName}
                  </span>
                  {activeRole === "super_admin" ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-vt-orange-mist px-2 py-0.5 text-[10px] font-bold text-vt-orange-deep">
                      CEO · Vértice
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                      <FlaskConical aria-hidden className="size-2.5" />
                      Simulação visual
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono text-[11px] text-vt-muted-text">
                  {displayEmail}
                </p>
                <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-vt-border-subtle pt-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-vt-muted-text">
                    <ShieldCheck aria-hidden className="size-3 text-vt-graphite" />
                    Alçada do papel
                  </span>
                  <span
                    data-testid="user-session-ceiling"
                    className="vt-num font-semibold text-vt-graphite"
                  >
                    {activeCeiling}
                  </span>
                </div>
              </div>

              {/* Switcher multi-perfil: RESTRITO à sessão CEO autenticada (Kauã Marins) */}
              {ceoUnlocked ? (
                <div data-testid="ceo-evaluation-switcher" className="space-y-1">
                  <button
                    type="button"
                    data-testid="ceo-return-executive-panel-btn"
                    onClick={() => void handleReturnToExecutivePanel()}
                    className="flex w-full items-center justify-between gap-2 rounded-control bg-vt-orange-mist/75 px-2.5 py-2 text-left text-xs font-semibold text-vt-orange-deep transition-colors hover:bg-vt-orange-mist"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck aria-hidden className="size-3.5 shrink-0" />
                      Painel Executivo Vértice
                    </span>
                    <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
                  </button>

                  <p className="px-2.5 pb-0.5 pt-1 text-[10px] font-semibold uppercase tracking-caps text-vt-muted-text">
                    Avaliação multi-perfil · {ROLE_DEMO_META.super_admin.demoName}
                  </p>
                  <div
                    role="menu"
                    aria-label="Avaliação de perfis (CEO)"
                    className="flex flex-col gap-0.5"
                  >
                    {PLATFORM_ROLE_ORDER.map((role) => {
                      const meta = ROLE_DEMO_META[role];
                      const selected = role === activeRole;
                      return (
                        <button
                          key={role}
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          disabled={isSwitchingRole}
                          data-testid={`role-option-${role}`}
                          onClick={() => void handleSelectRole(role)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-control px-2.5 py-1.5 text-left transition-colors duration-150",
                            selected
                              ? "bg-vt-orange-mist font-semibold text-vt-orange-deep"
                              : "text-vt-graphite hover:bg-vt-surface-hover",
                          )}
                        >
                          <span className="min-w-0">
                            <span className="block text-[13px] leading-snug">{meta.label}</span>
                            <span
                              className={cn(
                                "vt-num block text-[11px]",
                                selected ? "text-vt-orange-deep/80" : "text-vt-muted-text",
                              )}
                            >
                              Alçada: {formatApprovalCeiling(DEFAULT_RBAC_CEILING_CENTS[role])}
                            </span>
                          </span>
                          {selected && (
                            <Check aria-hidden className="size-3.5 shrink-0 text-vt-orange-deep" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                isMockMode && (
                  <button
                    type="button"
                    data-testid="open-ceo-access-modal-btn"
                    onClick={() => {
                      setOpen(false);
                      setCeoModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs font-medium text-vt-muted-text transition-colors hover:bg-vt-surface-hover hover:text-vt-graphite"
                  >
                    <KeyRound aria-hidden className="size-3.5 shrink-0" />
                    <span>Acesso de teste (CEO)</span>
                  </button>
                )
              )}

              <div className="h-px bg-vt-border-subtle" />

              {/* Ação de sair */}
              <button
                type="button"
                data-testid="user-session-logout-btn"
                onClick={() => void handleLogout()}
                className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors hover:bg-vt-danger-bg"
              >
                <LogOut aria-hidden className="size-4 shrink-0" />
                <span>Sair (ver tela de Login)</span>
              </button>
            </div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>

      <CeoAccessModal open={ceoModalOpen} onOpenChange={setCeoModalOpen} />
    </>
  );
}
