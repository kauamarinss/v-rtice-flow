import type {
  OrganizationPlan,
  OrganizationSegment,
  OrganizationStatus,
  PlatformRole,
} from "@/types/verticeApi";
import { formatCentsBRL } from "./format";

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  super_admin: "Super Admin",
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
  approvalCeilingCents: number | null;
  demoEmail: string;
  demoName: string;
}

export const ROLE_DEMO_META: Record<PlatformRole, RoleDemoMeta> = {
  super_admin: {
    role: "super_admin",
    label: "Super Admin",
    shortLabel: "Super Admin",
    description: "Acesso global entre organizações demonstrativas e alçada ilimitada.",
    approvalCeilingCents: null,
    demoEmail: "helena.moraes@verticeflow.com.br",
    demoName: "Helena Moraes",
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
    description: "Execução, acompanhamento e aprovação de lotes até R$ 50.000,00.",
    approvalCeilingCents: 5_000_000,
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
