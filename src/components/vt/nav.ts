import { Inbox, Settings, Workflow, Activity, type LucideIcon } from "lucide-react";
export interface NavItem { to: "/inbox" | "/flows" | "/runs" | "/settings"; label: string; icon: LucideIcon }
export const NAV_ITEMS: NavItem[] = [
  { to: "/inbox", label: "Caixa de entrada", icon: Inbox },
  { to: "/flows", label: "Fluxos", icon: Workflow },
  { to: "/runs", label: "Execuções", icon: Activity },
  { to: "/settings", label: "Configurações", icon: Settings },
];
