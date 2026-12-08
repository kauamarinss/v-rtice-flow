import { countPendingAttentionRuns } from "@/domain/runs";
import type {
  Department,
  NavigationCounts,
  OperationalQueueItem,
  OperationsOverview,
  OverviewFilter,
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
const DAY_MINUTES = 1440;

const PERIOD: Record<OverviewPeriod, { buckets: number; size: number; label: string }> = {
  today: { buckets: 24, size: 60, label: "Comparado às 24 horas anteriores" },
  "7d": { buckets: 7, size: DAY_MINUTES, label: "Comparado aos 7 dias anteriores" },
  "30d": { buckets: 30, size: DAY_MINUTES, label: "Comparado aos 30 dias anteriores" },
};

interface IsoDateParts {
  year: number;
  month: number;
  day: number;
}

function parseIsoDateParts(iso?: string): IsoDateParts | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function formatPartsBr(parts: IsoDateParts): string {
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month).padStart(2, "0")}/${parts.year}`;
}

function resolveTzOffsetMinutes(tz: string | undefined, referenceMs: number): number {
  if (!tz || !tz.trim()) return BRT_OFFSET_MIN;
  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz.trim(),
      timeZoneName: "shortOffset",
    });
    const part = fmt.formatToParts(new Date(referenceMs)).find((p) => p.type === "timeZoneName");
    const raw = part?.value ?? "";
    if (raw === "GMT" || raw === "UTC") return 0;
    const match = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(raw);
    if (match) {
      const sign = match[1] === "-" ? -1 : 1;
      const hours = Number.parseInt(match[2]!, 10);
      const mins = match[3] ? Number.parseInt(match[3], 10) : 0;
      return sign * (hours * 60 + mins);
    }
  } catch {
    // Fallback para horário de Brasília quando a timezone não é reconhecida.
  }
  return BRT_OFFSET_MIN;
}

function bucketLabel(startMin: number, hourly: boolean, tzOffsetMin: number): string {
  const d = new Date((startMin + tzOffsetMin) * 60000);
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

interface DayTemplateBucket {
  runs: number;
  inter: number;
  ai: number;
  succeeded: number;
  dept: [number, number, number, number];
  heat: number[][];
}

function buildDailyTemplate(
  activity: ReadonlyArray<[number, number, number]>,
  refEndMin: number,
  tzOffsetMin: number,
  daysCount = 60,
): DayTemplateBucket[] {
  const startMin = refEndMin - daysCount * DAY_MINUTES;
  const template: DayTemplateBucket[] = Array.from({ length: daysCount }, () => ({
    runs: 0,
    inter: 0,
    ai: 0,
    succeeded: 0,
    dept: [0, 0, 0, 0],
    heat: Array.from({ length: 7 }, () => [0, 0, 0, 0]),
  }));

  for (const [m, d, o] of activity) {
    if (m < startMin || m >= refEndMin) continue;
    const idx = Math.floor((m - startMin) / DAY_MINUTES);
    const day = template[idx];
    if (!day) continue;
    day.runs += 1;
    if (o === 2) day.inter += 1;
    if (d <= 1) day.ai += 1;
    if (o === 0) day.succeeded += 1;
    if (d >= 0 && d < 4) day.dept[d] = (day.dept[d] ?? 0) + 1;
    const local = new Date((m + tzOffsetMin) * 60000);
    const row = day.heat[(local.getUTCDay() + 6) % 7];
    if (row) row[Math.floor(local.getUTCHours() / 6)]! += 1;
  }

  return template;
}

export function computeNavigationCounts(store: ScopedOrgStore): NavigationCounts {
  return {
    inbox_pending: buildQueue(store).length,
    runs_attention: countPendingAttentionRuns(store.runs),
  };
}

export function computeOverview(
  store: ScopedOrgStore,
  filter: OverviewFilter = {},
): OperationsOverview {
  const refMs = Date.parse(store.reference_at);
  const refEnd = Math.floor(refMs / 60000);
  const tzOffsetMin = resolveTzOffsetMinutes(filter.tz, refMs);

  const fromParts = parseIsoDateParts(filter.from);
  const toParts = parseIsoDateParts(filter.to);
  const fromUtcMs = fromParts ? Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day) : null;
  const toUtcMs = toParts ? Date.UTC(toParts.year, toParts.month - 1, toParts.day) : null;
  const hasValidRange =
    fromParts !== null &&
    toParts !== null &&
    fromUtcMs !== null &&
    toUtcMs !== null &&
    fromUtcMs <= toUtcMs;

  let period: OverviewPeriod;
  let buckets: number;
  let size: number;
  let hourly: boolean;
  let displayStart: number;
  let rangeLabel: string;

  if (hasValidRange) {
    const days = Math.max(1, Math.round((toUtcMs - fromUtcMs) / 86_400_000) + 1);
    period = filter.period ?? (days <= 1 ? "today" : days <= 10 ? "7d" : "30d");
    hourly = days === 1;
    buckets = hourly ? 24 : days;
    size = hourly ? 60 : DAY_MINUTES;
    displayStart = Math.floor(fromUtcMs / 60000) - tzOffsetMin;
    rangeLabel =
      days === 1
        ? `Período personalizado (${formatPartsBr(fromParts)} · 1 dia)`
        : `Período personalizado (${formatPartsBr(fromParts)} – ${formatPartsBr(toParts)} · ${days} dias)`;
  } else {
    period = filter.period ?? "7d";
    const presetConfig = PERIOD[period];
    buckets = presetConfig.buckets;
    size = presetConfig.size;
    hourly = period === "today";
    displayStart = refEnd - buckets * size;
    rangeLabel = presetConfig.label;
  }

  const span = buckets * size;
  const displayEnd = displayStart + span;
  const cur = Array.from({ length: buckets }, () => ({ runs: 0, inter: 0, ai: 0 }));
  const prev = Array.from({ length: buckets }, () => ({ runs: 0, inter: 0 }));
  const dept = [0, 0, 0, 0];
  const heat = Array.from({ length: 7 }, () => [0, 0, 0, 0]);
  let succeeded = 0;
  let total = 0;

  const useDirectActivityWindow =
    !hasValidRange ||
    (buckets <= 30 && store.activity.some(([m]) => m >= displayStart && m < displayEnd));

  if (useDirectActivityWindow) {
    const start = displayStart;
    const end = displayEnd;
    const prevStart = start - span;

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
        const local = new Date((m + tzOffsetMin) * 60000);
        const row = heat[(local.getUTCDay() + 6) % 7];
        if (row) row[Math.floor(local.getUTCHours() / 6)]! += 1;
      } else if (m >= prevStart && m < start) {
        const b = prev[Math.floor((m - prevStart) / size)];
        if (!b) continue;
        b.runs++;
        if (o === 2) b.inter++;
      }
    }
  } else if (store.activity.length > 0) {
    if (hourly) {
      // Janela de 1 dia fora do seed: projeta as últimas 24h de referência mantendo rótulos de [from..to]
      const start = refEnd - span;
      const end = refEnd;
      const prevStart = start - span;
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
          const local = new Date((m + tzOffsetMin) * 60000);
          const row = heat[(local.getUTCDay() + 6) % 7];
          if (row) row[Math.floor(local.getUTCHours() / 6)]! += 1;
        } else if (m >= prevStart && m < start) {
          const b = prev[Math.floor((m - prevStart) / size)];
          if (!b) continue;
          b.runs++;
          if (o === 2) b.inter++;
        }
      }
    } else {
      // Janela multi-dia fora do seed ou > 30 dias: projeta proporcionalmente ao número exato de dias
      const template = buildDailyTemplate(store.activity, refEnd, tzOffsetMin, 60);
      for (let i = 0; i < buckets; i++) {
        const curDayIdx = buckets <= 30 ? 60 - buckets + i : 30 + (i % 30);
        const prevDayIdx = buckets <= 30 ? 60 - 2 * buckets + i : i % 30;
        const srcCur = template[curDayIdx];
        const srcPrev = template[prevDayIdx];
        const dstCur = cur[i];
        const dstPrev = prev[i];
        if (srcCur && dstCur) {
          dstCur.runs = srcCur.runs;
          dstCur.inter = srcCur.inter;
          dstCur.ai = srcCur.ai;
          total += srcCur.runs;
          succeeded += srcCur.succeeded;
          for (let dIdx = 0; dIdx < 4; dIdx++) {
            dept[dIdx] = (dept[dIdx] ?? 0) + (srcCur.dept[dIdx] ?? 0);
          }
          for (let wd = 0; wd < 7; wd++) {
            for (let band = 0; band < 4; band++) {
              heat[wd]![band]! += srcCur.heat[wd]?.[band] ?? 0;
            }
          }
        }
        if (srcPrev && dstPrev) {
          dstPrev.runs = srcPrev.runs;
          dstPrev.inter = srcPrev.inter;
        }
      }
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
    ...(hasValidRange && filter.from ? { from: filter.from.trim() } : {}),
    ...(hasValidRange && filter.to ? { to: filter.to.trim() } : {}),
    ...(filter.tz?.trim() ? { tz: filter.tz.trim() } : {}),
    range_label: rangeLabel,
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
      label: bucketLabel(displayStart + i * size, hourly, tzOffsetMin),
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
