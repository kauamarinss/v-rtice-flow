import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  Check,
  ChevronsUpDown,
  FlaskConical,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { GlassPopover } from "@/components/vt/surfaces";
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
import type { PlatformRole } from "@/types/verticeApi";

export function UserSessionPopover({ collapsed }: { collapsed: boolean }) {
  const navigate = useNavigate();
  const { user, isSwitchingRole, switchDemoRole, logout } = useSession();
  const perms = usePermissions();
  const [open, setOpen] = useState(false);

  const displayName = user?.name ?? "Ricardo Almeida";
  const displayEmail = user?.email ?? "ricardo.almeida@atlasvarejo.com.br";
  const activeRole: PlatformRole = user?.platform_role ?? "org_admin";
  const activeRoleLabel = perms.roleName || PLATFORM_ROLE_LABELS[activeRole];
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
      toast.success(`Perfil visual alternado para ${PLATFORM_ROLE_LABELS[role]} (Simulação visual).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alternar o papel.");
    }
  };

  const handleLogout = async () => {
    setOpen(false);
    try {
      await logout();
      void navigate({ to: "/login" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível encerrar a sessão visual.");
    }
  };

  return (
    <GlassPopover
      open={open}
      onOpenChange={setOpen}
      align="start"
      sideOffset={8}
      ariaLabel="Perfil de sessão e papéis demonstrativos"
      className="w-[292px] p-1.5"
      trigger={
        collapsed ? (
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
                {activeRoleLabel}
              </span>
            </span>
            <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-vt-muted-text" />
          </button>
        )
      }
    >
      <div data-testid="user-session-popover" className="space-y-1.5">
        {/* Cabeçalho do perfil ativo */}
        <div className="rounded-control bg-vt-surface-subtle/90 px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[13px] font-semibold text-vt-graphite">
              {displayName}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
              <FlaskConical aria-hidden className="size-2.5" />
              Simulação visual
            </span>
          </div>
          <p className="mt-0.5 truncate font-mono text-[11px] text-vt-muted-text">
            {displayEmail}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-vt-border-subtle pt-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 text-vt-muted-text">
              <ShieldCheck aria-hidden className="size-3 text-vt-graphite" />
              Alçada do papel
            </span>
            <span data-testid="user-session-ceiling" className="vt-num font-semibold text-vt-graphite">
              {activeCeiling}
            </span>
          </div>
        </div>

        {/* Alternador rápido de papel de demonstração */}
        <div>
          <p className="px-2.5 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
            Alternar papel demonstrativo
          </p>
          <div role="menu" aria-label="Papéis de demonstração" className="flex flex-col gap-0.5">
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
    </GlassPopover>
  );
}
