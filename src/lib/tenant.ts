import type {
  AiBillingMode,
  DepartmentColorHint,
  EnabledPlatformModule,
  OrganizationPlan,
  OrganizationSegment,
  OrganizationStatus,
  PlatformRole,
} from "@/types/verticeApi";
import { formatCentsBRL } from "./format";

export const DEFAULT_ORG_ID = "org_atlas_varejo";
export const PRISMA_ORG_ID = "org_prisma_contabil";
export const VANGUARDA_ORG_ID = "org_vanguarda_comercial";

export const CEO_DEMO_NAME = "Kauã Marins";
export const CEO_DEMO_EMAIL = "kaua.marins@vertice.ai";
/** Senha demonstrativa de ambiente de teste para desbloquear o modo multi-perfil do CEO (UI-HONESTY-01). */
export const CEO_DEMO_PASSCODE = "vertice-ceo";

export interface DefaultDepartmentTemplate {
  slug: string;
  name: string;
  color_hint: DepartmentColorHint;
}

export const SEGMENT_DEFAULT_DEPARTMENTS: Record<
  OrganizationSegment,
  readonly DefaultDepartmentTemplate[]
> = {
  varejo: [
    { slug: "compras", name: "Compras", color_hint: "amber" },
    { slug: "prevencao_de_perdas", name: "Prevenção de Perdas", color_hint: "terracotta" },
    { slug: "operacoes", name: "Operações", color_hint: "green" },
  ],
  contabil: [
    { slug: "fiscal", name: "Fiscal", color_hint: "terracotta" },
    { slug: "contabil", name: "Contábil", color_hint: "amber" },
    { slug: "folha", name: "Folha", color_hint: "green" },
  ],
  comercial: [
    { slug: "comercial", name: "Comercial", color_hint: "terracotta" },
    { slug: "pre_vendas", name: "Pré-vendas", color_hint: "amber" },
    { slug: "sucesso_do_cliente", name: "Sucesso do Cliente", color_hint: "green" },
  ],
  financeiro: [
    { slug: "financeiro", name: "Financeiro", color_hint: "terracotta" },
    { slug: "controladoria", name: "Controladoria", color_hint: "amber" },
    { slug: "tesouraria", name: "Tesouraria", color_hint: "green" },
  ],
  servicos: [
    { slug: "operacoes", name: "Operações", color_hint: "green" },
    { slug: "atendimento", name: "Atendimento", color_hint: "terracotta" },
    { slug: "faturamento", name: "Faturamento", color_hint: "amber" },
  ],
};

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  super_admin: "Fundador & CEO · Vértice",
  org_admin: "Admin da Empresa",
  manager: "Gestor",
  operator: "Operador",
};

export const PLATFORM_ROLE_ORDER: readonly PlatformRole[] = [
  "super_admin",
  "org_admin",
  "manager",
  "operator",
];

export interface RoleDemoMeta {
  role: PlatformRole;
  label: string;
  shortLabel: string;
  description: string;
  /** Teto de alçada em centavos inteiros exatos (ou `null` para ilimitado). */
  approvalCeilingCents: number | null;
  demoEmail: string;
  demoName: string;
}

export const ROLE_DEMO_META: Record<PlatformRole, RoleDemoMeta> = {
  super_admin: {
    role: "super_admin",
    label: "Fundador & CEO · Vértice",
    shortLabel: "CEO · Vértice",
    description:
      "Painel executivo global da Vértice, gestão de todas as empresas clientes e avaliação multi-perfil com alçada ilimitada.",
    approvalCeilingCents: null,
    demoEmail: CEO_DEMO_EMAIL,
    demoName: CEO_DEMO_NAME,
  },
  org_admin: {
    role: "org_admin",
    label: "Admin da Empresa",
    shortLabel: "Admin",
    description: "Administração completa da organização ativa com alçada ilimitada.",
    approvalCeilingCents: null,
    demoEmail: "ricardo.almeida@atlasvarejo.com.br",
    demoName: "Ricardo Almeida",
  },
  manager: {
    role: "manager",
    label: "Gestor",
    shortLabel: "Gestor",
    description: "Gestão operacional e aprovação de lotes até R$ 250.000,00.",
    approvalCeilingCents: 25_000_000,
    demoEmail: "mariana.costa@atlasvarejo.com.br",
    demoName: "Mariana Costa",
  },
  operator: {
    role: "operator",
    label: "Operador",
    shortLabel: "Operador",
    description: "Execução, acompanhamento e aprovação de lotes até R$ 10.000,00.",
    approvalCeilingCents: 1_000_000,
    demoEmail: "lucas.ferreira@atlasvarejo.com.br",
    demoName: "Lucas Ferreira",
  },
};

export const ORGANIZATION_SEGMENT_LABELS: Record<OrganizationSegment, string> = {
  varejo: "Varejo",
  contabil: "Contábil",
  comercial: "Comercial B2B",
  financeiro: "Financeiro",
  servicos: "Serviços",
};

export const ORGANIZATION_STATUS_LABELS: Record<OrganizationStatus, string> = {
  active: "Ativa",
  trial: "Avaliação",
  suspended: "Suspensa",
};

export const ORGANIZATION_PLAN_LABELS: Record<OrganizationPlan, string> = {
  starter: "Starter",
  growth: "Growth",
  enterprise: "Enterprise",
};

export const ENABLED_MODULE_ORDER: readonly EnabledPlatformModule[] = [
  "core_governance",
  "enterprise_security_sso",
  "freeze_windows_sod",
  "on_prem_gateway",
  "mcp_connectors",
];

export const ENABLED_MODULE_LABELS: Record<EnabledPlatformModule, string> = {
  core_governance: "Governança Core (Alçadas, Quarentena e Reconciliação)",
  enterprise_security_sso: "Segurança Enterprise (SSO / SAML & MFA)",
  freeze_windows_sod: "Janelas de Congelamento & SoD",
  on_prem_gateway: "Gateway On-Premises / mTLS",
  mcp_connectors: "Conectores MCP & Ferramentas Dinâmicas",
};

export const AI_BILLING_MODE_LABELS: Record<AiBillingMode, string> = {
  byok: "BYOK (Chave própria da organização)",
  managed_quota: "Cota gerenciada (teto técnico)",
};

export function formatApprovalCeiling(cents: number | null): string {
  if (cents === null) return "Ilimitada";
  return `Até ${formatCentsBRL(cents)}`;
}

export function getUserInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return "VT";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}
