/**
 * Mapa oficial de assets vetoriais locais em `public/brand/providers/`.
 * Zero hotlinks externos em runtime — todos os arquivos são servidos localmente de `/brand/providers/*.svg`.
 */
export const PROVIDER_SVG_ASSETS: Readonly<Record<string, string>> = {
  // Provedores de IA (5)
  openai: "/brand/providers/openai.svg",
  anthropic: "/brand/providers/anthropic.svg",
  google_gemini: "/brand/providers/google_gemini.svg",
  deepseek: "/brand/providers/deepseek.svg",
  openrouter: "/brand/providers/openrouter.svg",

  // Google Workspace (4)
  "google-sheets": "/brand/providers/google-sheets.svg",
  "google-drive": "/brand/providers/google-drive.svg",
  gmail: "/brand/providers/gmail.svg",
  "google-calendar": "/brand/providers/google-calendar.svg",

  // Comunicação (5)
  slack: "/brand/providers/slack.svg",
  "microsoft-teams": "/brand/providers/microsoft-teams.svg",
  discord: "/brand/providers/discord.svg",
  telegram: "/brand/providers/telegram.svg",
  "whatsapp-business": "/brand/providers/whatsapp-business.svg",

  // CRM (4 com SVG oficial)
  hubspot: "/brand/providers/hubspot.svg",
  salesforce: "/brand/providers/salesforce.svg",
  pipedrive: "/brand/providers/pipedrive.svg",
  "zoho-crm": "/brand/providers/zoho-crm.svg",

  // Gestão e produtividade (4)
  notion: "/brand/providers/notion.svg",
  trello: "/brand/providers/trello.svg",
  asana: "/brand/providers/asana.svg",
  monday: "/brand/providers/monday.svg",

  // Atendimento (2)
  zendesk: "/brand/providers/zendesk.svg",
  intercom: "/brand/providers/intercom.svg",

  // ERP e gestão empresarial (2 com SVG oficial)
  "sap-s4hana": "/brand/providers/sap-s4hana.svg",
  "totvs-protheus": "/brand/providers/totvs-protheus.svg",

  // Dados (4)
  postgresql: "/brand/providers/postgresql.svg",
  mysql: "/brand/providers/mysql.svg",
  supabase: "/brand/providers/supabase.svg",
  bigquery: "/brand/providers/bigquery.svg",

  // Marketing e e-commerce (5)
  shopify: "/brand/providers/shopify.svg",
  woocommerce: "/brand/providers/woocommerce.svg",
  "meta-ads": "/brand/providers/meta-ads.svg",
  "google-ads": "/brand/providers/google-ads.svg",
  mailchimp: "/brand/providers/mailchimp.svg",
};

/**
 * Marcas regionais brasileiras sem SVG oficial público nos repositórios abertos:
 * utilizam monograma tipográfico corporativo minimalista até eventual substituição por SVG oficial.
 */
export const PROVIDER_MONOGRAM_FALLBACKS: Readonly<Record<string, string>> = {
  "rd-station": "RD",
  "bling-erp": "BL",
};

export function normalizeBrandKey(brandKey: string): string {
  return brandKey.trim().toLowerCase();
}

export function getProviderLogoPath(brandKey: string): string | null {
  const key = normalizeBrandKey(brandKey);
  return PROVIDER_SVG_ASSETS[key] ?? null;
}
