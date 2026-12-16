import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { Bell, Lock, ShieldEllipsis, Snowflake, User, type LucideIcon } from "lucide-react";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { PageHeader } from "@/components/vt/PageHeader";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId, useOptionalSession } from "@/components/vt/session";
import { FreezeWindowsSection } from "@/components/vt/settings/FreezeWindowsSection";
import { NotificationsPreferencesSection } from "@/components/vt/settings/NotificationsPreferencesSection";
import { OrgSecuritySection } from "@/components/vt/settings/OrgSecuritySection";
import { ProfileSettingsSection } from "@/components/vt/settings/ProfileSettingsSection";
import { OpaqueSurface } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { mfa_required?: string } => ({
    ...(search["mfa_required"] === "1" || search["mfa_required"] === true
      ? { mfa_required: "1" }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: "Configurações — Vértice" },
      {
        name: "description",
        content:
          "Meu perfil, preferências de notificação, acessibilidade visual, segurança da organização e janelas de congelamento.",
      },
      { property: "og:title", content: "Configurações — Vértice" },
      {
        property: "og:description",
        content:
          "Gerencie sua conta, notificações, políticas de segurança (MFA, SSO, SoD) e janelas de congelamento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsRoute,
});

function SettingsRoute() {
  return <SettingsPage />;
}

type SettingsSectionId = "profile" | "preferences" | "security" | "freeze";

interface SettingsNavSpec {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: LucideIcon;
  requiresManage?: boolean;
}

const SETTINGS_SECTIONS: readonly SettingsNavSpec[] = [
  {
    id: "profile",
    label: "Meu Perfil",
    description: "Nome, e-mail, cargo, senha e MFA pessoal",
    icon: User,
  },
  {
    id: "preferences",
    label: "Preferências & Notificações",
    description: "Alertas de SLA, fuso horário e acessibilidade",
    icon: Bell,
  },
  {
    id: "security",
    label: "Segurança da Organização",
    description: "MFA corporativo, SSO e Segregação de Funções",
    icon: ShieldEllipsis,
    requiresManage: true,
  },
  {
    id: "freeze",
    label: "Janelas de Congelamento",
    description: "Bloqueios programados de publicação em produção",
    icon: Snowflake,
    requiresManage: true,
  },
];

export function SettingsPage() {
  const session = useOptionalSession();
  const perms = usePermissions();
  const canManageSettings = perms.can("settings.manage");
  const activeOrgId = useActiveOrgId();
  const mfaRequired = useRouterState({
    select: (s) => {
      const searchObj = s.location.search as Record<string, unknown>;
      return searchObj["mfa_required"] === "1" || searchObj["mfa_required"] === true;
    },
  });
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("profile");

  return (
    <div data-testid="settings-page" className="space-y-5">
      <PageHeader
        title="Configurações"
        description={
          session?.activeOrganization
            ? `Perfil, preferências pessoais e governança de ${session.activeOrganization.name}.`
            : "Gerencie seu perfil, preferências de notificação e políticas de segurança da organização."
        }
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
        {/* Navegação lateral por seções */}
        <OpaqueSurface variant="card" className="p-2.5 sm:p-3 lg:sticky lg:top-[84px]">
          <nav aria-label="Seções de configurações" className="flex flex-col gap-1">
            {SETTINGS_SECTIONS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              const isLocked = Boolean(item.requiresManage && !canManageSettings);

              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`settings-nav-${item.id}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setActiveSection(item.id)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-inner-card px-3 py-2.5 text-left transition-colors duration-150",
                    isActive
                      ? "bg-vt-orange-mist text-vt-orange-deep"
                      : "text-vt-graphite hover:bg-vt-surface-hover",
                  )}
                >
                  <Icon
                    aria-hidden
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      isActive ? "text-vt-orange-deep" : "text-vt-muted-text",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <span className="truncate">{item.label}</span>
                      {isLocked && (
                        <Lock
                          aria-label="Restrito a administradores"
                          className="size-3 shrink-0 text-vt-muted-text"
                        />
                      )}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 block text-xs leading-snug",
                        isActive ? "text-vt-orange-deep/85" : "text-vt-muted-text",
                      )}
                    >
                      {item.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </OpaqueSurface>

        {/* Conteúdo da seção selecionada */}
        <div className="min-w-0">
          {activeSection === "profile" && (
            <ProfileSettingsSection mfaEnrollmentRequired={mfaRequired} />
          )}

          {activeSection === "preferences" && <NotificationsPreferencesSection />}

          {activeSection === "security" &&
            (canManageSettings ? (
              <OrgSecuritySection activeOrgId={activeOrgId} />
            ) : (
              <AccessDeniedView
                areaLabel="Segurança da Organização"
                requiredPermissions={["settings.manage"]}
              />
            ))}

          {activeSection === "freeze" &&
            (canManageSettings ? (
              <FreezeWindowsSection activeOrgId={activeOrgId} />
            ) : (
              <AccessDeniedView
                areaLabel="Janelas de Congelamento"
                requiredPermissions={["settings.manage"]}
              />
            ))}
        </div>
      </div>
    </div>
  );
}
