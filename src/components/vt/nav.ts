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
import type { PlatformRole } from "@/types/verticeApi";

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
      { to: "/inbox", label: "Central de operações", icon: Inbox },
      { to: "/flows", label: "Automações", icon: Workflow },
      { to: "/runs", label: "Execuções", icon: Activity },
    ],
  },
  {
    id: "ecosystem",
    label: "Construção & Ecossistema",
    items: [
      { to: "/agents", label: "Agentes de IA", icon: Bot },
      { to: "/templates", label: "Templates", icon: LayoutTemplate },
      { to: "/integrations", label: "Integrações", icon: Plug },
    ],
  },
  {
    id: "organization",
    label: "Organização & Governança",
    items: [
      { to: "/ai-providers", label: "Provedores de IA", icon: Cpu },
      { to: "/variables", label: "Variáveis e segredos", icon: KeyRound },
      { to: "/team", label: "Equipe e permissões", icon: Users },
      { to: "/billing", label: "Consumo e plano", icon: CreditCard },
      { to: "/settings", label: "Configurações", icon: Settings },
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

export function getVisibleNavSections(role?: PlatformRole | null): readonly NavSection[] {
  return NAV_SECTIONS.filter(
    (section) => !section.requiredRole || section.requiredRole === role,
  );
}

export function getVisibleNavItems(role?: PlatformRole | null): NavItem[] {
  return getVisibleNavSections(role).flatMap((section) => [...section.items]);
}

export function isPublicAuthPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/reset-password" ||
    pathname === "/invite" ||
    pathname.startsWith("/invite/")
  );
}
