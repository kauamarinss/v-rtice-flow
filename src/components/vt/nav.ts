import {
  Activity,
  Bot,
  Cpu,
  Inbox,
  KeyRound,
  Plug,
  Settings,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export type NavRoutePath =
  | "/inbox"
  | "/flows"
  | "/runs"
  | "/agents"
  | "/integrations"
  | "/ai-providers"
  | "/variables"
  | "/settings";

export interface NavItem {
  to: NavRoutePath;
  label: string;
  icon: LucideIcon;
}

export interface NavSection {
  id: "operation" | "ecosystem" | "organization";
  label: string;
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
      { to: "/integrations", label: "Integrações", icon: Plug },
    ],
  },
  {
    id: "organization",
    label: "Organização & Governança",
    items: [
      { to: "/ai-providers", label: "Provedores de IA", icon: Cpu },
      { to: "/variables", label: "Variáveis e segredos", icon: KeyRound },
      { to: "/settings", label: "Configurações", icon: Settings },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((section) => [...section.items]);

export function isPublicAuthPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/reset-password" ||
    pathname === "/invite" ||
    pathname.startsWith("/invite/")
  );
}
