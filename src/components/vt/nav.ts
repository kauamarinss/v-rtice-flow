import { Inbox, Settings, Workflow, Activity, type LucideIcon } from "lucide-react";

export type NavRoutePath = "/inbox" | "/flows" | "/runs" | "/settings";

export interface NavItem {
  to: NavRoutePath;
  label: string;
  icon: LucideIcon;
}

export interface NavSection {
  id: "operation" | "organization";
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
    id: "organization",
    label: "Organização",
    items: [{ to: "/settings", label: "Configurações", icon: Settings }],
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
