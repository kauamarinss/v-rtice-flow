import {
  BarChart3,
  BookOpen,
  Boxes,
  Briefcase,
  Calendar,
  Cloud,
  Code2,
  Database,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  HardDrive,
  Headphones,
  Kanban,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Plug,
  Send,
  Server,
  ShoppingBag,
  ShoppingCart,
  Table2,
  Users,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import type {
  ConnectionEnvironment,
  ConnectionStatus,
  ConnectorAuthType,
  ConnectorAvailability,
  ConnectorCategory,
} from "@/types/verticeApi";

export const CONNECTOR_CATEGORY_ORDER: readonly ConnectorCategory[] = [
  "google_workspace",
  "communication",
  "crm",
  "productivity",
  "support",
  "erp_business",
  "data",
  "marketing_ecommerce",
  "generic_api",
];

export const CONNECTOR_CATEGORY_LABELS: Record<ConnectorCategory, string> = {
  google_workspace: "Google Workspace",
  communication: "Comunicação",
  crm: "CRM",
  productivity: "Gestão e produtividade",
  support: "Atendimento",
  erp_business: "ERP e gestão empresarial",
  data: "Dados",
  marketing_ecommerce: "Marketing e e-commerce",
  generic_api: "Integrações genéricas",
};

export const CONNECTOR_AVAILABILITY_LABELS: Record<ConnectorAvailability, string> = {
  available_demo: "Demonstrativo",
  beta_preview: "Prévia Beta",
  planned: "Planejado",
};

export const CONNECTOR_AUTH_TYPE_LABELS: Record<ConnectorAuthType, string> = {
  oauth2: "OAuth 2.0",
  api_key: "Chave de API",
  basic: "Usuário e senha (Basic)",
  webhook_secret: "Webhook + segredo",
  custom_http: "HTTP / OpenAPI personalizado",
};

export const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = {
  configured_demo: "Conectada (demo)",
  needs_reauth_demo: "Requer reconexão",
  disconnected: "Desconectada",
};

export const CONNECTION_ENVIRONMENT_LABELS: Record<ConnectionEnvironment, string> = {
  production: "Produção",
  shadow: "Modo sombra",
  draft: "Rascunho",
};

export const CUSTOM_CONNECTOR_SLUGS: readonly string[] = [
  "custom-rest-api",
  "webhooks",
  "openapi-custom",
];

const CONNECTOR_ICON_REGISTRY: Record<string, LucideIcon> = {
  spreadsheet: FileSpreadsheet,
  drive: FolderOpen,
  mail: Mail,
  calendar: Calendar,
  message_square: MessageSquare,
  users: Users,
  message_circle: MessageCircle,
  send: Send,
  briefcase: Briefcase,
  cloud: Cloud,
  book_open: BookOpen,
  kanban: Kanban,
  headphones: Headphones,
  server: Server,
  boxes: Boxes,
  database: Database,
  table: Table2,
  hard_drive: HardDrive,
  bar_chart: BarChart3,
  shopping_bag: ShoppingBag,
  shopping_cart: ShoppingCart,
  megaphone: Megaphone,
  globe: Globe,
  webhook: Webhook,
  code: Code2,
  plug: Plug,
};

export function getConnectorIcon(iconKey: string): LucideIcon {
  return CONNECTOR_ICON_REGISTRY[iconKey] ?? Plug;
}
