import {
  Activity,
  Bot,
  Cpu,
  CreditCard,
  Inbox,
  KeyRound,
  LayoutTemplate,
  Plug,
  Settings,
  ShieldCheck,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import type { PermissionKey, PlatformRole } from "@/types/verticeApi";
import { ALL_PERMISSION_KEYS, DEFAULT_ROLE_PERMISSIONS } from "@/lib/team";

export type NavRoutePath =
  | "/inbox"
  | "/flows"
  | "/runs"
  | "/agents"
  | "/templates"
  | "/integrations"
  | "/ai-providers"
  | "/variables"
  | "/team"
  | "/billing"
  | "/settings"
  | "/admin";

export interface NavItem {
  to: NavRoutePath;
  label: string;
  icon: LucideIcon;
  /** Se presente, basta o perfil possuir ao menos uma das permissões listadas. */
  requiredPermissions?: readonly PermissionKey[];
}

export interface NavSection {
  id: "operation" | "ecosystem" | "organization" | "platform";
  label: string;
  requiredRole?: PlatformRole;
  items: readonly NavItem[];
}

export const NAV_SECTIONS: readonly NavSection[] = [
  {
    id: "operation",
    label: "Operação",
    items: [
      {
        to: "/inbox",
        label: "Central de operações",
        icon: Inbox,
        requiredPermissions: ["inbox.view"],
      },
      {
        to: "/flows",
        label: "Automações",
        icon: Workflow,
        requiredPermissions: ["workflows.view"],
      },
      { to: "/runs", label: "Execuções", icon: Activity, requiredPermissions: ["runs.view"] },
    ],
  },
  {
    id: "ecosystem",
    label: "Construção & Ecossistema",
    items: [
      { to: "/agents", label: "Agentes de IA", icon: Bot, requiredPermissions: ["agents.manage"] },
      {
        to: "/templates",
        label: "Templates",
        icon: LayoutTemplate,
        requiredPermissions: ["workflows.edit", "agents.manage"],
      },
      {
        to: "/integrations",
        label: "Integrações",
        icon: Plug,
        requiredPermissions: ["integrations.manage"],
      },
    ],
  },
  {
    id: "organization",
    label: "Organização & Governança",
    items: [
      {
        to: "/ai-providers",
        label: "Provedores de IA",
        icon: Cpu,
        requiredPermissions: ["ai_providers.manage"],
      },
      {
        to: "/variables",
        label: "Variáveis e segredos",
        icon: KeyRound,
        requiredPermissions: ["settings.manage", "integrations.manage"],
      },
      {
        to: "/team",
        label: "Equipe e permissões",
        icon: Users,
        requiredPermissions: ["team.manage"],
      },
      {
        to: "/billing",
        label: "Uso e cotas",
        icon: CreditCard,
        requiredPermissions: ["billing.view"],
      },
      {
        to: "/settings",
        label: "Configurações",
        icon: Settings,
        requiredPermissions: ["settings.manage"],
      },
    ],
  },
  {
    id: "platform",
    label: "Plataforma Vértice",
    requiredRole: "super_admin",
    items: [{ to: "/admin", label: "Painel Executivo Vértice", icon: ShieldCheck }],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => [...section.items]);

function resolvePermissionSet(
  role?: PlatformRole | null,
  permissions?: ReadonlySet<PermissionKey>,
): ReadonlySet<PermissionKey> {
  if (permissions) return permissions;
  if (role) return new Set<PermissionKey>(DEFAULT_ROLE_PERMISSIONS[role]);
  return new Set<PermissionKey>(ALL_PERMISSION_KEYS);
}

export function getVisibleNavSections(
  role?: PlatformRole | null,
  permissions?: ReadonlySet<PermissionKey>,
): readonly NavSection[] {
  const permSet = resolvePermissionSet(role, permissions);
  return NAV_SECTIONS.filter((section) => !section.requiredRole || section.requiredRole === role)
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) =>
          !item.requiredPermissions ||
          item.requiredPermissions.length === 0 ||
          item.requiredPermissions.some((key) => permSet.has(key)),
      ),
    }))
    .filter((section) => section.items.length > 0);
}

export function getVisibleNavItems(
  role?: PlatformRole | null,
  permissions?: ReadonlySet<PermissionKey>,
): NavItem[] {
  return getVisibleNavSections(role, permissions).flatMap((section) => [...section.items]);
}

export function isPublicAuthPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/reset-password" ||
    pathname === "/invite" ||
    pathname.startsWith("/invite/")
  );
}
