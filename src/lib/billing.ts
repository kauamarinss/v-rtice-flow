import type { OrganizationPlan } from "@/types/verticeApi";

export interface PlanTierSpec {
  plan: OrganizationPlan;
  name: string;
  tagline: string;
  /** Valor mensal demonstrativo em centavos inteiros (zero float). */
  monthlyPriceCents: number;
  monthlyRunLimit: number;
  /** Teto mensal de IA em centavos inteiros (zero float). */
  monthlyAiBudgetCents: number;
  membersLimit: number;
  workflowsLimit: number;
  recommended?: boolean;
  features: readonly string[];
}

export const PLAN_TIER_SPECS: Record<OrganizationPlan, PlanTierSpec> = {
  starter: {
    plan: "starter",
    name: "Starter",
    tagline: "Ideal para automatizar os primeiros fluxos críticos com governança humana.",
    monthlyPriceCents: 149_000,
    monthlyRunLimit: 3_000,
    monthlyAiBudgetCents: 250_000,
    membersLimit: 5,
    workflowsLimit: 5,
    features: [
      "Até 3.000 execuções/mês",
      "Orçamento de IA de até R$ 2.500,00/mês",
      "Até 5 colaboradores ativos e 5 automações ativas",
      "Modo sombra e fila de aprovação por alçada",
    ],
  },
  growth: {
    plan: "growth",
    name: "Growth",
    tagline: "Escala multi-departamento com BYOK, agentes especialistas e RBAC customizável.",
    monthlyPriceCents: 399_000,
    monthlyRunLimit: 10_000,
    monthlyAiBudgetCents: 600_000,
    membersLimit: 15,
    workflowsLimit: 20,
    recommended: true,
    features: [
      "Até 10.000 execuções/mês",
      "Orçamento de IA de até R$ 6.000,00/mês",
      "Até 15 colaboradores ativos e 20 automações ativas",
      "BYOK multi-provedor, fallback automático e departamentos dinâmicos",
    ],
  },
  enterprise: {
    plan: "enterprise",
    name: "Enterprise",
    tagline:
      "Governança corporativa avançada com SoD, SSO SAML, janelas de congelamento e alta volumetria.",
    monthlyPriceCents: 899_000,
    monthlyRunLimit: 25_000,
    monthlyAiBudgetCents: 1_500_000,
    membersLimit: 50,
    workflowsLimit: 100,
    features: [
      "Até 25.000 execuções/mês",
      "Orçamento de IA de até R$ 15.000,00/mês",
      "Até 50 colaboradores ativos e 100 automações ativas",
      "Segregação de Funções (SoD), Freeze Windows e SSO corporativo",
    ],
  },
};
