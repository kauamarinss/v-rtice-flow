import type {
  Department,
  OperationalQueueItem,
  OperationsOverview,
  OverviewPeriod,
} from "@/types/verticeApi";
import type { ScopedOrgStore } from "./mock/store";

const DEPTS: { department: Department; label: string }[] = [
  { department: "financeiro_fiscal", label: "Financeiro/Fiscal" },
  { department: "compras", label: "Compras" },
  { department: "operacoes", label: "Operações" },
  { department: "comercial", label: "Comercial" },
];

/** Premissas demonstrativas — não são economia homologada. */
export const MINUTES_PER_RUN_ESTIMATE = 12;
export const AI_COST_CENTS_PER_AI_RUN = 38;
const SLA_NEAR_MINUTES = 24 * 60;
const BRT_OFFSET_MIN = -180;

const PERIOD: Record<OverviewPeriod, { buckets: number; size: number }> = {
  today: { buckets: 24, size: 60 },
  "7d": { buckets: 7, size: 1440 },
  "30d": { buckets: 30, size: 1440 },
};

function bucketLabel(startMin: number, hourly: boolean) {
  const d = new Date((startMin + BRT_OFFSET_MIN) * 60000);
  if (hourly) return `${String(d.getUTCHours()).padStart(2, "0")}h`;
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function buildQueue(store: ScopedOrgStore): OperationalQueueItem[] {
  const ref = Date.parse(store.reference_at);
  const runById = new Map(store.runs.map((r) => [r.id, r]));
  const items: OperationalQueueItem[] = [];
  for (const a of store.approvals.filter((x) => x.status === "pending")) {
    const run = runById.get(a.run_id);
    items.push({
      id: `approval:${a.id}`,
      kind: "approval",
      ref_id: a.id,
      run_id: a.run_id,
      workflow_code: a.workflow_code,
      title: a.title,
      detail: a.reason,
      mode: run?.mode ?? a.mode ?? "shadow",
      run_status: run?.status ?? "waiting_approval",
      amount_decimal: a.amount_decimal,
      due_at: a.sla_due_at,
      sla_near: Date.parse(a.sla_due_at) - ref <= SLA_NEAR_MINUTES * 60000,
      revision: a.revision,
    });
  }
  for (const q of store.quarantine.filter((x) => x.status === "open")) {
    const run = runById.get(q.run_id);
    items.push({
      id: `quarantine:${q.id}`,
      kind: "quarantine",
      ref_id: q.id,
      run_id: q.run_id,
      workflow_code: q.workflow_code,
      title: q.title,
      detail: q.reason,
      mode: run?.mode ?? "shadow",
      run_status: run?.status ?? "succeeded",
      amount_decimal: q.amount_decimal,
      due_at: null,
      sla_near: false,
      revision: q.revision,
    });
  }
  for (const r of store.runs.filter((x) => x.status === "requires_reconciliation")) {
    const extOp = store.external_ops.find((op) => op.run_id === r.id);
    items.push({
      id: `reconciliation:${r.id}`,
      kind: "reconciliation",
      ref_id: extOp?.id ?? r.id,
      run_id: r.id,
      workflow_code: r.workflow_code,
      title: `Efeito externo incerto — ${r.reference}`,
      detail:
        extOp?.failure_reason ??
        "Escrita no sistema externo sem confirmação; verifique antes de repetir.",
      mode: r.mode,
      run_status: r.status,
      amount_decimal: r.amount_decimal,
      due_at: null,
      sla_near: false,
      revision: extOp?.revision ?? 0,
    });
  }
  const order = { reconciliation: 0, approval: 1, quarantine: 2 } as const;
  return items.sort((a, b) => order[a.kind] - order[b.kind]);
}

export function computeOverview(store: ScopedOrgStore, period: OverviewPeriod): OperationsOverview {
  const { buckets, size } = PERIOD[period];
  const end = Math.floor(Date.parse(store.reference_at) / 60000);
  const span = buckets * size;
  const start = end - span;
  const prevStart = start - span;

  const cur = Array.from({ length: buckets }, () => ({ runs: 0, inter: 0, ai: 0 }));
  const prev = Array.from({ length: buckets }, () => ({ runs: 0, inter: 0 }));
  const dept = [0, 0, 0, 0];
  const heat = Array.from({ length: 7 }, () => [0, 0, 0, 0]);
  let succeeded = 0;
  let total = 0;

  for (const [m, d, o] of store.activity) {
    if (m >= start && m < end) {
      const b = cur[Math.floor((m - start) / size)];
      if (!b) continue;
      b.runs++;
      if (o === 2) b.inter++;
      if (d <= 1) b.ai++;
      dept[d] = (dept[d] ?? 0) + 1;
      total++;
      if (o === 0) succeeded++;
      const local = new Date((m + BRT_OFFSET_MIN) * 60000);
      const row = heat[(local.getUTCDay() + 6) % 7];
      if (row) row[Math.floor(local.getUTCHours() / 6)]! += 1;
    } else if (m >= prevStart && m < start) {
      const b = prev[Math.floor((m - prevStart) / size)];
      if (!b) continue;
      b.runs++;
      if (o === 2) b.inter++;
    }
  }

  const queue = buildQueue(store);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const runs = cur.map((b) => b.runs);
  const sparkOf = (xs: number[]) => {
    const n = 12;
    const step = xs.length / n;
    return xs.length <= n
      ? xs
      : Array.from({ length: n }, (_, i) =>
          sum(xs.slice(Math.floor(i * step), Math.floor((i + 1) * step))),
        );
  };

  return {
    period,
    reference_at: store.reference_at,
    active_automations: {
      value: store.workflows.filter((w) => w.status === "shadow" || w.status === "published")
        .length,
      total: store.workflows.filter((w) => w.status !== "archived").length,
    },
    eligible_runs: { value: total, previous: sum(prev.map((b) => b.runs)), spark: sparkOf(runs) },
    simulated_hours: {
      value_tenths: Math.round((total * MINUTES_PER_RUN_ESTIMATE) / 6),
      ai_cost_cents: sum(cur.map((b) => b.ai)) * AI_COST_CENTS_PER_AI_RUN,
      spark: sparkOf(runs),
    },
    human_pending: {
      value: queue.length,
      sla_near: queue.filter((q) => q.sla_near).length,
      reconciliation: queue.filter((q) => q.kind === "reconciliation").length,
      spark: sparkOf(cur.map((b) => b.inter)),
    },
    series: cur.map((b, i) => ({
      label: bucketLabel(start + i * size, period === "today"),
      current_runs: b.runs,
      previous_runs: prev[i]?.runs ?? 0,
      current_interventions: b.inter,
      previous_interventions: prev[i]?.inter ?? 0,
    })),
    health: { succeeded, total },
    by_department: DEPTS.map((x, i) => ({ ...x, count: dept[i] ?? 0 })),
    heatmap: heat,
    queue,
  };
}
