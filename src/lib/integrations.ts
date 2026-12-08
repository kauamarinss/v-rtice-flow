import {
  BarChart3,
  BookOpen,
  Boxes,
  Briefcase,
  Calendar,
  Cloud,
  Code2,
  Cpu,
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

export {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_AVAILABILITY_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  CONNECTOR_CATEGORY_ORDER,
  CONNECTION_ENVIRONMENT_LABELS,
  CONNECTION_STATUS_LABELS,
  CUSTOM_CONNECTOR_SLUGS,
  MCP_AUTH_METHOD_LABELS,
  MCP_CONNECTOR_SLUG,
  MCP_DATA_CLASSIFICATION_LABELS,
  MCP_INPUT_REQUIRED_LABELS,
  MCP_PERMISSION_MODE_LABELS,
  MCP_SUSPENSION_SCOPE_LABELS,
  MCP_TRANSPORT_LABELS,
  connectionNeedsReauth,
  getCredentialDaysRemaining,
  inferOutputSchemaFromJsonSample,
  isConnectionActive,
  isConnectionDisabled,
} from "./integrationsDomain";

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
  cpu: Cpu,
  plug: Plug,
};

export function getConnectorIcon(iconKey: string): LucideIcon {
  return CONNECTOR_ICON_REGISTRY[iconKey] ?? Plug;
}

/** Valida que uma URL de autorização OAuth externa utiliza estritamente HTTPS. */
export function isValidHttpsOAuthUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}
