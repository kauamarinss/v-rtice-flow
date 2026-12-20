import {
  ALWAYS_ENABLED_MODULES,
  MODULE_REQUIREMENTS,
  SECURITY_SETTINGS_FIELD_MODULES,
} from "./modules";
import {
  DEFAULT_ORG_TIMEZONE,
  QUOTA_CHECK_POINTS,
  countActiveAgents,
  countActiveFlows,
  countMonthlyRunsUsed,
  evaluateActiveAgentsQuota,
  evaluateActiveFlowsQuota,
  evaluateMonthlyAiBudgetQuota,
  evaluateMonthlyRunsQuota,
  sumMonthlyAiCostCents,
  type CountableAgentRecord,
  type CountableAiCostEntry,
  type CountableRunRecord,
  type CountableWorkflowRecord,
  type QuotaCheckDecision,
} from "./quotas";
import type {
  AgentStatus,
  EnabledPlatformModule,
  RunMode,
  WorkflowStatus,
} from "@/types/verticeApi";

export interface MonthlyRunsCountFixtureCase {
  id: string;
  description: string;
  reference_at: string;
  timezone: string;
  runs: CountableRunRecord[];
  expected_used: number;
}

export interface ActiveFlowsCountFixtureCase {
  id: string;
  description: string;
  workflows: CountableWorkflowRecord[];
  expected_used: number;
}

export interface ActiveAgentsCountFixtureCase {
  id: string;
  description: string;
  agents: CountableAgentRecord[];
  expected_used: number;
}

export interface MonthlyAiCostCountFixtureCase {
  id: string;
  description: string;
  reference_at: string;
  timezone: string;
  entries: CountableAiCostEntry[];
  expected_used_cents: number;
}

export type QuotaEnforcementFixtureCase =
  | {
      id: string;
      kind: "monthly_runs";
      input: { used: number; limit: number; mode: RunMode };
      expected: QuotaCheckDecision;
    }
  | {
      id: string;
      kind: "active_flows";
      input: {
        used: number;
        limit: number;
        currentStatus: WorkflowStatus;
        targetStatus: WorkflowStatus;
      };
      expected: QuotaCheckDecision;
    }
  | {
      id: string;
      kind: "active_agents";
      input: {
        used: number;
        limit: number;
        currentStatus: AgentStatus | null;
        targetStatus: AgentStatus;
      };
      expected: QuotaCheckDecision;
    }
  | {
      id: string;
      kind: "monthly_ai_budget";
      input: { usedCents: number; limitCents: number; estimatedAdditionalCents?: number };
      expected: QuotaCheckDecision;
    };

export interface QuotasFixture {
  schema_version: "1.0.0";
  default_timezone: string;
  check_points: typeof QUOTA_CHECK_POINTS;
  module_requirements: {
    always_enabled: readonly EnabledPlatformModule[];
    methods: Record<string, EnabledPlatformModule>;
    security_settings_fields: typeof SECURITY_SETTINGS_FIELD_MODULES;
  };
  monthly_runs_count_cases: MonthlyRunsCountFixtureCase[];
  active_flows_count_cases: ActiveFlowsCountFixtureCase[];
  active_agents_count_cases: ActiveAgentsCountFixtureCase[];
  monthly_ai_cost_count_cases: MonthlyAiCostCountFixtureCase[];
  enforcement_cases: QuotaEnforcementFixtureCase[];
}

export function buildQuotasFixture(): QuotasFixture {
  const monthlyRunsCasesInput: Array<Omit<MonthlyRunsCountFixtureCase, "expected_used">> = [
    {
      id: "runs_exclude_simulation_and_other_month",
      description:
        "Exclui execuções simulation e execuções fora do mês civil atual em America/Sao_Paulo.",
      reference_at: "2026-11-29T15:00:00Z",
      timezone: DEFAULT_ORG_TIMEZONE,
      runs: [
        { mode: "production", started_at: "2026-11-01T03:00:00Z" },
        { mode: "shadow", started_at: "2026-11-15T12:00:00Z" },
        { mode: "simulation", started_at: "2026-11-20T12:00:00Z" },
        { mode: "production", started_at: "2026-10-31T20:00:00Z" },
      ],
    },
    {
      id: "runs_timezone_boundary_sao_paulo_november",
      description:
        "2026-12-01T01:30:00Z é 2026-11-30 22:30 em America/Sao_Paulo (conta em novembro); 2026-11-01T02:59:59Z é 2026-10-31 23:59 em SP (fica em outubro).",
      reference_at: "2026-11-30T23:00:00Z",
      timezone: "America/Sao_Paulo",
      runs: [
        { mode: "production", started_at: "2026-11-01T02:59:59Z" },
        { mode: "production", started_at: "2026-11-01T03:00:00Z" },
        { mode: "shadow", started_at: "2026-12-01T01:30:00Z" },
        { mode: "production", started_at: "2026-12-01T03:00:00Z" },
      ],
    },
    {
      id: "runs_timezone_boundary_utc",
      description:
        "No fuso UTC, 2026-11-01T02:59:59Z já pertence a novembro e 2026-12-01T01:30:00Z a dezembro.",
      reference_at: "2026-11-15T10:00:00Z",
      timezone: "UTC",
      runs: [
        { mode: "production", started_at: "2026-11-01T02:59:59Z" },
        { mode: "shadow", started_at: "2026-12-01T01:30:00Z" },
      ],
    },
  ];

  const activeFlowsCasesInput: Array<Omit<ActiveFlowsCountFixtureCase, "expected_used">> = [
    {
      id: "flows_count_shadow_and_published_excluding_deleted",
      description: "Conta somente shadow e published com deleted_at == null.",
      workflows: [
        { status: "published", deleted_at: null },
        { status: "shadow", deleted_at: null },
        { status: "draft_only", deleted_at: null },
        { status: "archived", deleted_at: null },
        { status: "published", deleted_at: "2026-11-20T00:00:00Z" },
      ],
    },
  ];

  const activeAgentsCasesInput: Array<Omit<ActiveAgentsCountFixtureCase, "expected_used">> = [
    {
      id: "agents_count_non_archived_and_non_deleted",
      description:
        "Conta draft, shadow e active com deleted_at == null; exclui archived e soft-deleted.",
      agents: [
        { status: "active", deleted_at: null },
        { status: "shadow", deleted_at: null },
        { status: "draft", deleted_at: null },
        { status: "archived", deleted_at: null },
        { status: "active", deleted_at: "2026-11-25T10:00:00Z" },
      ],
    },
  ];

  const monthlyAiCostCasesInput: Array<Omit<MonthlyAiCostCountFixtureCase, "expected_used_cents">> =
    [
      {
        id: "ai_cost_sums_integer_cents_in_civil_month_excluding_simulation",
        description:
          "Soma centavos inteiros no mês civil em America/Sao_Paulo, excluindo simulation.",
        reference_at: "2026-11-29T15:00:00Z",
        timezone: "America/Sao_Paulo",
        entries: [
          { at: "2026-11-05T10:00:00Z", cost_cents: 12_500, mode: "production" },
          { at: "2026-11-18T14:00:00Z", cost_cents: 3_750, mode: "shadow" },
          { at: "2026-11-22T18:00:00Z", cost_cents: 9_999, mode: "simulation" },
          { at: "2026-10-31T10:00:00Z", cost_cents: 50_000, mode: "production" },
          { at: "2026-12-01T01:00:00Z", cost_cents: 1_250, mode: "production" },
        ],
      },
    ];

  const enforcementCases: QuotaEnforcementFixtureCase[] = [
    {
      id: "monthly_runs_allowed_below_limit",
      kind: "monthly_runs",
      input: { used: 2_999, limit: 3_000, mode: "production" },
      expected: evaluateMonthlyRunsQuota({ used: 2_999, limit: 3_000, mode: "production" }),
    },
    {
      id: "monthly_runs_blocked_at_limit_in_production",
      kind: "monthly_runs",
      input: { used: 3_000, limit: 3_000, mode: "production" },
      expected: evaluateMonthlyRunsQuota({ used: 3_000, limit: 3_000, mode: "production" }),
    },
    {
      id: "monthly_runs_blocked_at_limit_in_shadow",
      kind: "monthly_runs",
      input: { used: 3_000, limit: 3_000, mode: "shadow" },
      expected: evaluateMonthlyRunsQuota({ used: 3_000, limit: 3_000, mode: "shadow" }),
    },
    {
      id: "monthly_runs_simulation_never_blocked",
      kind: "monthly_runs",
      input: { used: 99_999, limit: 3_000, mode: "simulation" },
      expected: evaluateMonthlyRunsQuota({ used: 99_999, limit: 3_000, mode: "simulation" }),
    },
    {
      id: "active_flows_blocked_activating_draft_at_limit",
      kind: "active_flows",
      input: { used: 8, limit: 8, currentStatus: "draft_only", targetStatus: "shadow" },
      expected: evaluateActiveFlowsQuota({
        used: 8,
        limit: 8,
        currentStatus: "draft_only",
        targetStatus: "shadow",
      }),
    },
    {
      id: "active_flows_allowed_promoting_shadow_to_published_at_limit",
      kind: "active_flows",
      input: { used: 8, limit: 8, currentStatus: "shadow", targetStatus: "published" },
      expected: evaluateActiveFlowsQuota({
        used: 8,
        limit: 8,
        currentStatus: "shadow",
        targetStatus: "published",
      }),
    },
    {
      id: "active_agents_blocked_creating_at_limit",
      kind: "active_agents",
      input: { used: 3, limit: 3, currentStatus: null, targetStatus: "draft" },
      expected: evaluateActiveAgentsQuota({
        used: 3,
        limit: 3,
        currentStatus: null,
        targetStatus: "draft",
      }),
    },
    {
      id: "active_agents_blocked_reactivating_archived_at_limit",
      kind: "active_agents",
      input: { used: 3, limit: 3, currentStatus: "archived", targetStatus: "active" },
      expected: evaluateActiveAgentsQuota({
        used: 3,
        limit: 3,
        currentStatus: "archived",
        targetStatus: "active",
      }),
    },
    {
      id: "active_agents_allowed_updating_existing_active_at_limit",
      kind: "active_agents",
      input: { used: 3, limit: 3, currentStatus: "draft", targetStatus: "active" },
      expected: evaluateActiveAgentsQuota({
        used: 3,
        limit: 3,
        currentStatus: "draft",
        targetStatus: "active",
      }),
    },
    {
      id: "monthly_ai_budget_allowed_exact_limit",
      kind: "monthly_ai_budget",
      input: { usedCents: 240_000, limitCents: 250_000, estimatedAdditionalCents: 10_000 },
      expected: evaluateMonthlyAiBudgetQuota({
        usedCents: 240_000,
        limitCents: 250_000,
        estimatedAdditionalCents: 10_000,
      }),
    },
    {
      id: "monthly_ai_budget_blocked_when_additional_exceeds_limit",
      kind: "monthly_ai_budget",
      input: { usedCents: 245_000, limitCents: 250_000, estimatedAdditionalCents: 10_000 },
      expected: evaluateMonthlyAiBudgetQuota({
        usedCents: 245_000,
        limitCents: 250_000,
        estimatedAdditionalCents: 10_000,
      }),
    },
  ];

  const sortedMethods: Record<string, EnabledPlatformModule> = {};
  for (const key of Object.keys(MODULE_REQUIREMENTS).sort()) {
    const mod = MODULE_REQUIREMENTS[key as keyof typeof MODULE_REQUIREMENTS];
    if (mod) {
      sortedMethods[key] = mod;
    }
  }

  return {
    schema_version: "1.0.0",
    default_timezone: DEFAULT_ORG_TIMEZONE,
    check_points: QUOTA_CHECK_POINTS,
    module_requirements: {
      always_enabled: [...ALWAYS_ENABLED_MODULES],
      methods: sortedMethods,
      security_settings_fields: { ...SECURITY_SETTINGS_FIELD_MODULES },
    },
    monthly_runs_count_cases: monthlyRunsCasesInput.map((c) => ({
      ...c,
      expected_used: countMonthlyRunsUsed(c.runs, c.reference_at, c.timezone),
    })),
    active_flows_count_cases: activeFlowsCasesInput.map((c) => ({
      ...c,
      expected_used: countActiveFlows(c.workflows),
    })),
    active_agents_count_cases: activeAgentsCasesInput.map((c) => ({
      ...c,
      expected_used: countActiveAgents(c.agents),
    })),
    monthly_ai_cost_count_cases: monthlyAiCostCasesInput.map((c) => ({
      ...c,
      expected_used_cents: sumMonthlyAiCostCents(c.entries, c.reference_at, c.timezone),
    })),
    enforcement_cases: enforcementCases,
  };
}

export function serializeQuotasFixture(fixture: QuotasFixture): string {
  return `${JSON.stringify(fixture, null, 2)}\n`;
}
