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

export const PLAN_TIER_ORDER: readonly OrganizationPlan[] = [
  "starter",
  "growth",
  "enterprise",
];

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
    tagline: "Governança corporativa avançada com SoD, SSO SAML, janelas de congelamento e alta volumetria.",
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

export interface SimulatedRoiBreakdown {
  /** Baseline manual total em décimos de hora inteiros (ex.: 142 = 14,2 h). */
  manualBaselineHoursTenths: number;
  /** Tempo humano residual de governança/revisão em décimos de hora inteiros. */
  residualHumanHoursTenths: number;
  /** Horas líquidas estimadas liberadas em décimos de hora inteiros. */
  netHoursTenths: number;
  /** Valor de hora técnica assumido na simulação em centavos inteiros (R$ 85,00/h = 8.500 cents). */
  assumedHourlyRateCents: number;
  /** Ganho bruto simulado (horas líquidas × valor/hora) em centavos inteiros. */
  simulatedGrossValueCents: number;
  /** Saldo simulado após deduzir o gasto de IA em centavos inteiros. */
  simulatedNetBalanceCents: number;
}

/**
 * Calcula decomposição demonstrativa de ROI usando estritamente BigInt/inteiros (zero float).
 * Separa explicitamente baseline manual (12 min/execução) e tempo humano residual
 * de governança (20% + 4 min por aprovação decidida) conforme UI-HONESTY-01.
 */
export function computeSimulatedRoiBreakdown(
  runsUsed: number,
  approvalsDecided: number,
  aiSpendCents: number,
): SimulatedRoiBreakdown {
  const safeRuns = BigInt(Math.max(0, Math.trunc(runsUsed)));
  const safeApprovals = BigInt(Math.max(0, Math.trunc(approvalsDecided)));
  const safeAiSpend = BigInt(Math.max(0, Math.trunc(aiSpendCents)));

  // Baseline manual: 12 min/execução -> em minutos inteiros
  const manualMinutes = safeRuns * 12n;
  // Tempo humano residual: 20% de supervisão/auditoria (arredondado para cima) + 4 min/aprovação
  const supervisionMinutes = (manualMinutes * 20n + 99n) / 100n;
  const approvalMinutes = safeApprovals * 4n;
  const rawResidualMinutes = supervisionMinutes + approvalMinutes;
  const residualMinutes = rawResidualMinutes > manualMinutes ? manualMinutes : rawResidualMinutes;
  const netMinutes = manualMinutes - residualMinutes;

  // Converter minutos para décimos de hora: (minutos * 10 + 30) / 60
  const manualBaselineHoursTenths = Number((manualMinutes * 10n + 30n) / 60n);
  const residualHumanHoursTenths = Number((residualMinutes * 10n + 30n) / 60n);
  const netHoursTenths = Math.max(0, manualBaselineHoursTenths - residualHumanHoursTenths);

  // Premissa demonstrativa de hora técnica: R$ 85,00/h = 8.500 centavos inteiros
  const assumedHourlyRateCents = 8_500;
  // (netHoursTenths / 10) * assumedHourlyRateCents usando inteiros
  const simulatedGrossValue = (BigInt(netHoursTenths) * BigInt(assumedHourlyRateCents)) / 10n;
  const simulatedNetBalance = simulatedGrossValue - safeAiSpend;

  return {
    manualBaselineHoursTenths,
    residualHumanHoursTenths,
    netHoursTenths,
    assumedHourlyRateCents,
    simulatedGrossValueCents: Number(simulatedGrossValue),
    simulatedNetBalanceCents: Number(simulatedNetBalance),
  };
}
