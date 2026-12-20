/**
 * @migrate-to-backend
 * Regras puras de apuração de uso e aplicação de cotas contratadas (`OrganizationEntitlements`).
 *
 * Pontos de verificação canônicos:
 * - `active_flows`: ao publicar ou ativar automação (`transitionWorkflowStatus` para `shadow` ou `published`).
 * - `active_agents`: ao criar, duplicar ou ativar agente (`createAgent`, `duplicateAgent`, `updateAgent` saindo de `archived`).
 * - `monthly_runs`: em `startRun`, `retryRun` e gatilhos (webhook e agenda) quando `mode` é `shadow` ou `production`
 *   (nunca conta nem bloqueia `simulation`). Contagem no mês civil do fuso da organização (`America/Sao_Paulo` padrão).
 * - `monthly_ai_budget`: antes de cada chamada de IA (`ai_*` em execução ou playground governado),
 *   somando centavos inteiros no mês civil da organização (zero float).
 *
 * Qualquer violação retorna HTTP `409 QUOTA_EXCEEDED` com `details: { quota, limit, used }`.
 */

import type { AgentStatus, QuotaMetricKey, RunMode, WorkflowStatus } from "@/types/verticeApi";

export const DEFAULT_ORG_TIMEZONE = "America/Sao_Paulo" as const;

export interface QuotaCheckPointSpec {
  quota: QuotaMetricKey;
  checked_at: readonly string[];
  counting_rule: string;
  unit: "runs" | "flows" | "agents" | "cents";
}

export const QUOTA_CHECK_POINTS: Readonly<Record<QuotaMetricKey, QuotaCheckPointSpec>> = {
  monthly_runs: {
    quota: "monthly_runs",
    checked_at: ["startRun", "retryRun", "trigger_webhook", "trigger_schedule"],
    counting_rule:
      "Total de execuções com mode em {shadow, production} cujo started_at pertence ao mês civil atual no fuso horário IANA da organização (padrão America/Sao_Paulo). Execuções em mode=simulation nunca são contadas nem bloqueadas.",
    unit: "runs",
  },
  active_flows: {
    quota: "active_flows",
    checked_at: ["transitionWorkflowStatus(shadow|published)"],
    counting_rule:
      "Total de automações da organização com deleted_at == null e status em {shadow, published}. Promover uma automação já ativa de shadow para published não consome novo slot.",
    unit: "flows",
  },
  active_agents: {
    quota: "active_agents",
    checked_at: ["createAgent", "duplicateAgent", "updateAgent(status!=archived)"],
    counting_rule:
      "Total de agentes da organização com deleted_at == null e status != archived (inclui draft, shadow e active). Editar um agente já ativo sem mudar de archived não consome novo slot.",
    unit: "agents",
  },
  monthly_ai_budget: {
    quota: "monthly_ai_budget",
    checked_at: ["before_ai_call"],
    counting_rule:
      "Soma em centavos inteiros exatos do custo de IA das execuções elegíveis (excluindo simulation) no mês civil atual no fuso horário da organização. Bloqueado quando used + estimated_additional_cents > limit (ou used >= limit quando estimativa é 0).",
    unit: "cents",
  },
};

export interface CivilYearMonth {
  year: number;
  month: number;
}

/**
 * Extrai `{ year, month }` (1..12) de um timestamp ISO-8601 no fuso horário IANA informado.
 * Usa `Intl.DateTimeFormat` sem aritmética de offset fixo, respeitando DST e viradas de mês.
 */
export function getCivilYearMonthInTimeZone(
  isoDateTime: string,
  timeZone: string = DEFAULT_ORG_TIMEZONE,
): CivilYearMonth | null {
  const ms = Date.parse(isoDateTime);
  if (Number.isNaN(ms)) return null;

  let resolvedTz = timeZone.trim() || DEFAULT_ORG_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: resolvedTz }).format(new Date(ms));
  } catch {
    resolvedTz = DEFAULT_ORG_TIMEZONE;
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: resolvedTz,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(ms));

  const yearRaw = parts.find((p) => p.type === "year")?.value;
  const monthRaw = parts.find((p) => p.type === "month")?.value;
  if (!yearRaw || !monthRaw) return null;

  const year = Number.parseInt(yearRaw, 10);
  const month = Number.parseInt(monthRaw, 10);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  return { year, month };
}

export function isSameCivilMonth(
  isoDateTime: string,
  referenceAtIso: string,
  timeZone: string = DEFAULT_ORG_TIMEZONE,
): boolean {
  const target = getCivilYearMonthInTimeZone(isoDateTime, timeZone);
  const ref = getCivilYearMonthInTimeZone(referenceAtIso, timeZone);
  if (!target || !ref) return false;
  return target.year === ref.year && target.month === ref.month;
}

export interface CountableRunRecord {
  mode: RunMode;
  started_at: string;
}

export function countMonthlyRunsUsed(
  runs: readonly CountableRunRecord[],
  referenceAtIso: string,
  timeZone: string = DEFAULT_ORG_TIMEZONE,
): number {
  let count = 0;
  for (const run of runs) {
    if (run.mode === "simulation") continue;
    if (isSameCivilMonth(run.started_at, referenceAtIso, timeZone)) {
      count += 1;
    }
  }
  return count;
}

export interface CountableWorkflowRecord {
  status: WorkflowStatus;
  deleted_at?: string | null;
}

export function isActiveWorkflowStatus(status: WorkflowStatus): boolean {
  return status === "shadow" || status === "published";
}

export function countActiveFlows(workflows: readonly CountableWorkflowRecord[]): number {
  let count = 0;
  for (const wf of workflows) {
    if (wf.deleted_at != null) continue;
    if (isActiveWorkflowStatus(wf.status)) {
      count += 1;
    }
  }
  return count;
}

export interface CountableAgentRecord {
  status: AgentStatus;
  deleted_at?: string | null;
}

export function isActiveAgentStatus(status: AgentStatus): boolean {
  return status !== "archived";
}

export function countActiveAgents(agents: readonly CountableAgentRecord[]): number {
  let count = 0;
  for (const agent of agents) {
    if (agent.deleted_at != null) continue;
    if (isActiveAgentStatus(agent.status)) {
      count += 1;
    }
  }
  return count;
}

export interface CountableAiCostEntry {
  at: string;
  cost_cents: number;
  mode?: RunMode;
}

export function sumMonthlyAiCostCents(
  entries: readonly CountableAiCostEntry[],
  referenceAtIso: string,
  timeZone: string = DEFAULT_ORG_TIMEZONE,
): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.mode === "simulation") continue;
    if (!Number.isInteger(entry.cost_cents) || entry.cost_cents <= 0) continue;
    if (isSameCivilMonth(entry.at, referenceAtIso, timeZone)) {
      total += entry.cost_cents;
    }
  }
  return total;
}

export type QuotaCheckDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: "QUOTA_EXCEEDED";
      status: 409;
      message: string;
      details: {
        quota: QuotaMetricKey;
        limit: number;
        used: number;
      };
    };

function quotaExceeded(
  quota: QuotaMetricKey,
  limit: number,
  used: number,
  message: string,
): QuotaCheckDecision {
  return {
    allowed: false,
    code: "QUOTA_EXCEEDED",
    status: 409,
    message,
    details: {
      quota,
      limit: Math.trunc(limit),
      used: Math.trunc(used),
    },
  };
}

export function evaluateMonthlyRunsQuota(params: {
  used: number;
  limit: number;
  mode: RunMode;
}): QuotaCheckDecision {
  if (params.mode === "simulation") {
    return { allowed: true };
  }
  if (params.used >= params.limit) {
    return quotaExceeded(
      "monthly_runs",
      params.limit,
      params.used,
      `Limite mensal de execuções atingido (${params.used}/${params.limit}). Solicite ampliação de capacidade.`,
    );
  }
  return { allowed: true };
}

export function evaluateActiveFlowsQuota(params: {
  used: number;
  limit: number;
  currentStatus: WorkflowStatus;
  targetStatus: WorkflowStatus;
}): QuotaCheckDecision {
  const enteringActive =
    !isActiveWorkflowStatus(params.currentStatus) && isActiveWorkflowStatus(params.targetStatus);
  if (!enteringActive) {
    return { allowed: true };
  }
  if (params.used >= params.limit) {
    return quotaExceeded(
      "active_flows",
      params.limit,
      params.used,
      `Limite de automações ativas atingido (${params.used}/${params.limit}). Arquive outra automação ou solicite ampliação.`,
    );
  }
  return { allowed: true };
}

export function evaluateActiveAgentsQuota(params: {
  used: number;
  limit: number;
  currentStatus: AgentStatus | null;
  targetStatus: AgentStatus;
}): QuotaCheckDecision {
  const alreadyActive = params.currentStatus !== null && isActiveAgentStatus(params.currentStatus);
  const enteringActive = !alreadyActive && isActiveAgentStatus(params.targetStatus);
  if (!enteringActive) {
    return { allowed: true };
  }
  if (params.used >= params.limit) {
    return quotaExceeded(
      "active_agents",
      params.limit,
      params.used,
      `Limite de agentes ativos atingido (${params.used}/${params.limit}). Arquive outro agente ou solicite ampliação.`,
    );
  }
  return { allowed: true };
}

export function evaluateMonthlyAiBudgetQuota(params: {
  usedCents: number;
  limitCents: number;
  estimatedAdditionalCents?: number;
}): QuotaCheckDecision {
  const additional = Math.max(0, Math.trunc(params.estimatedAdditionalCents ?? 0));
  const exceeds =
    additional > 0
      ? params.usedCents + additional > params.limitCents
      : params.usedCents >= params.limitCents;
  if (exceeds) {
    return quotaExceeded(
      "monthly_ai_budget",
      params.limitCents,
      params.usedCents,
      "Orçamento técnico mensal de IA atingido. Ajuste o teto ou solicite ampliação de capacidade.",
    );
  }
  return { allowed: true };
}
