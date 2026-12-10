import { useEffect, useState } from "react";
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
  Users,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PROVIDER_MONOGRAM_FALLBACKS,
  PROVIDER_SVG_ASSETS,
  normalizeBrandKey,
} from "./providerLogoRegistry";

export type ProviderLogoSize = "xs" | "sm" | "md" | "lg";

export interface ProviderLogoProps {
  /** Aceita `connector.slug` (ex.: `"google-sheets"`, `"sap-s4hana"`) ou `AiProviderKind` (ex.: `"openai"`, `"google_gemini"`). */
  brandKey: string;
  /** Nome legível do provedor ou conector (usado em metadados e acessibilidade). */
  name: string;
  /** Tamanho padronizado: xs (20px), sm (28px), md (36px), lg (44px). */
  size?: ProviderLogoSize;
  /** Moldura opaca #FFFFFF do Design System v2.1.1 (padrão: true). */
  framed?: boolean;
  /** Classes adicionais opcionais no contêiner externo. */
  className?: string;
  /** Ícone Lucide opcional para fallback caso um slug futuro não esteja catalogado. */
  fallbackIcon?: LucideIcon;
}

/**
 * Ícones Lucide elegantes para itens genéricos/técnicos e para fallback gracioso em caso de erro de carga.
 */
const BRAND_LUCIDE_FALLBACK: Readonly<Record<string, LucideIcon>> = {
  // Provedores de IA
  openai: Cpu,
  anthropic: Cpu,
  google_gemini: Cpu,
  deepseek: Cpu,
  openrouter: Cpu,
  local_self_hosted: Server,

  // Genéricos / técnicos
  "custom-rest-api": Globe,
  "api-rest": Globe,
  webhooks: Webhook,
  "openapi-custom": Code2,
  "mcp-server": Cpu,
  "erp-wms-generico": Boxes,
  "erp-generic": Boxes,

  // Fallbacks específicos por conector caso a imagem local falhe
  "google-sheets": FileSpreadsheet,
  "google-drive": FolderOpen,
  gmail: Mail,
  "google-calendar": Calendar,
  slack: MessageSquare,
  "microsoft-teams": Users,
  discord: MessageCircle,
  telegram: Send,
  "whatsapp-business": MessageCircle,
  hubspot: Briefcase,
  salesforce: Cloud,
  pipedrive: Briefcase,
  "rd-station": Megaphone,
  "zoho-crm": Briefcase,
  notion: BookOpen,
  trello: Kanban,
  asana: Kanban,
  monday: Kanban,
  zendesk: Headphones,
  intercom: Headphones,
  "sap-s4hana": Server,
  "totvs-protheus": Server,
  "bling-erp": Boxes,
  postgresql: Database,
  mysql: Database,
  supabase: HardDrive,
  bigquery: BarChart3,
  shopify: ShoppingBag,
  woocommerce: ShoppingCart,
  "meta-ads": Megaphone,
  "google-ads": BarChart3,
  mailchimp: Mail,
};

const SIZE_STYLES: Record<
  ProviderLogoSize,
  {
    box: string;
    radius: string;
    padding: string;
    icon: string;
    monogram: string;
  }
> = {
  xs: {
    box: "size-5", // 20px
    radius: "rounded-[8px]",
    padding: "p-[3px]",
    icon: "size-3",
    monogram: "text-[8px] tracking-[-0.04em]",
  },
  sm: {
    box: "size-7", // 28px
    radius: "rounded-[8px]",
    padding: "p-[4px]",
    icon: "size-3.5",
    monogram: "text-[10px] tracking-[-0.03em]",
  },
  md: {
    box: "size-9", // 36px
    radius: "rounded-[10px]",
    padding: "p-[6px]",
    icon: "size-4",
    monogram: "text-[11px] tracking-[-0.02em]",
  },
  lg: {
    box: "size-11", // 44px
    radius: "rounded-[12px]",
    padding: "p-[7px]",
    icon: "size-5",
    monogram: "text-xs tracking-[-0.02em]",
  },
};

export function ProviderLogo({
  brandKey,
  name,
  size = "md",
  framed = true,
  className,
  fallbackIcon,
}: ProviderLogoProps) {
  const normalizedKey = normalizeBrandKey(brandKey);
  const svgPath = PROVIDER_SVG_ASSETS[normalizedKey] ?? null;
  const monogram = PROVIDER_MONOGRAM_FALLBACKS[normalizedKey] ?? null;
  const FallbackIcon = fallbackIcon ?? BRAND_LUCIDE_FALLBACK[normalizedKey] ?? Plug;

  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [normalizedKey]);

  const metrics = SIZE_STYLES[size];
  const showSvg = Boolean(svgPath) && !imageFailed;
  const showMonogram = !showSvg && Boolean(monogram);
  const mode = showSvg ? "svg" : showMonogram ? "monogram" : "lucide";

  return (
    <span
      data-brand-key={normalizedKey}
      data-brand-name={name}
      data-logo-mode={mode}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center overflow-hidden",
        metrics.box,
        framed && [
          metrics.radius,
          metrics.padding,
          "border border-[rgba(34,35,33,0.08)] bg-vt-surface shadow-vt-xs",
        ],
        className,
      )}
    >
      {showSvg && svgPath ? (
        <img
          src={svgPath}
          alt=""
          aria-hidden="true"
          draggable={false}
          onError={() => setImageFailed(true)}
          className="h-full w-full object-contain"
        />
      ) : showMonogram && monogram ? (
        <span
          aria-hidden="true"
          className={cn(
            "flex h-full w-full items-center justify-center rounded-[5px] bg-vt-surface-subtle font-brand font-bold leading-none text-vt-graphite",
            metrics.monogram,
          )}
        >
          {monogram}
        </span>
      ) : (
        <FallbackIcon
          aria-hidden="true"
          className={cn("text-vt-graphite", framed ? metrics.icon : "h-full w-full")}
        />
      )}
    </span>
  );
}
