import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  ClipboardCheck,
  Clock,
  Inbox,
  ListChecks,
  Scale,
  ShieldAlert,
} from "lucide-react";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { VtDataTable, type VtDataTableColumn } from "@/components/vt/VtDataTable";
import { VtDateRangePicker } from "@/components/vt/VtDateRangePicker";
import {
  createPresetDateRange,
  formatDateRangeComparisonLabel,
  mapDateRangeToOverviewPeriod,
  type VtDateRangeValue,
} from "@/components/vt/dateRange";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  ActivityHeatmap,
  DepartmentDonut,
  Gauge,
  Sparkline,
  VolumeChart,
} from "@/components/vt/ops/charts";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { QuarantineDrawer } from "@/components/vt/ops/QuarantineDrawer";
import { ReconciliationModal } from "@/components/vt/ops/ReconciliationModal";
import { formatCentsBRL, formatDateTime, formatDecimalBRL, formatTenths } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  Approval,
  OperationalQueueItem,
  OverviewFilter,
  QuarantineRecord,
  QueueKind,
} from "@/types/verticeApi";

export const Route = createFileRoute("/inbox")({
  head: () => ({
    meta: [
      { title: "Central de operações — Vértice" },
      {
        name: "description",
        content: "Indicadores, saúde operacional e fila priorizada das automações Vértice.",
      },
      { property: "og:title", content: "Central de operações — Vértice" },
      {
        property: "og:description",
        content: "Indicadores, saúde operacional e fila priorizada das automações Vértice.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OperationsRoute,
});

function OperationsRoute() {
  return <OperationsPage />;
}

const nf = new Intl.NumberFormat("pt-BR");

type InboxMainTab = "queue" | "analytics";
type QueueFilter = "all" | QueueKind;
type SlaSortOrder = "default" | "asc" | "desc";

const KIND_LABEL: Record<QueueKind, string> = {
  approval: "Aprovação por alçada",
  quarantine: "Quarentena de dados",
  reconciliation: "Requer reconciliação",
};

function MetricCard({
  title,
  value,
  sub,
  spark,
  foot,
}: {
  title: string;
  value: ReactNode;
  sub?: ReactNode;
  spark: number[];
  foot?: ReactNode;
}) {
  return (
    <OpaqueSurface className="col-span-6 flex min-w-0 flex-col gap-1.5 p-3.5 sm:gap-2 sm:p-4 xl:col-span-3">
      <p className="text-[11px] font-medium leading-tight text-vt-muted-text sm:text-xs">{title}</p>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="vt-num text-[22px] font-semibold leading-none text-vt-graphite sm:text-[26px] xl:text-[28px]">
            {value}
          </p>
          {sub && <p className="vt-num mt-1 line-clamp-2 text-[11px] text-vt-muted-text">{sub}</p>}
        </div>
        <div className="hidden shrink-0 sm:block">
          <Sparkline data={spark} />
        </div>
      </div>
      {foot && (
        <div className="mt-auto border-t border-vt-border-subtle pt-2 text-[11px]">{foot}</div>
      )}
    </OpaqueSurface>
  );
}

function delta(cur: number, prev: number) {
  if (!prev) return "sem base anterior";
  const d = Math.round(((cur - prev) / prev) * 100);
  return `${d >= 0 ? "+" : ""}${d}% vs. anterior`;
}

function slaSortKey(item: OperationalQueueItem): number {
  if (item.due_at) {
    const parsed = Date.parse(item.due_at);
    if (!Number.isNaN(parsed)) return parsed;
  }
  // Reconciliações exigem ação imediata mesmo sem prazo fixo; quarentenas ficam após prazos explícitos
  return item.kind === "reconciliation" ? 0 : Number.MAX_SAFE_INTEGER;
}

function approvalToQueueItem(apr: Approval, referenceAtMs: number): OperationalQueueItem {
  const dueMs = Date.parse(apr.sla_due_at);
  const slaNear = !Number.isNaN(dueMs) && dueMs - referenceAtMs <= 4 * 3_600_000;
  return {
    id: `q_apr_${apr.id}`,
    kind: "approval",
    ref_id: apr.id,
    run_id: apr.run_id,
    workflow_code: apr.workflow_code,
    title: apr.title,
    detail: apr.reason,
    mode: apr.mode,
    run_status: "waiting_approval",
    amount_decimal: apr.amount_decimal,
    due_at: apr.sla_due_at,
    sla_near: slaNear,
    revision: apr.revision,
  };
}

function quarantineToQueueItem(q: QuarantineRecord): OperationalQueueItem {
  return {
    id: `q_quar_${q.id}`,
    kind: "quarantine",
    ref_id: q.id,
    run_id: q.run_id,
    workflow_code: q.workflow_code,
    title: q.title,
    detail: q.reason,
    mode: "production",
    run_status: "waiting_approval",
    amount_decimal: q.amount_decimal,
    due_at: null,
    sla_near: false,
    revision: q.revision,
  };
}

export function OperationsPage() {
  const perms = usePermissions();
  const isMobile = useIsMobile();
  const canViewInbox = perms.can("inbox.view");
  const canViewBilling = perms.can("billing.view");
  const activeOrgId = useActiveOrgId();

  const [dateRange, setDateRange] = useState<VtDateRangeValue>(() => createPresetDateRange("7d"));
  const apiPeriod = mapDateRangeToOverviewPeriod(dateRange);
  const clientTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
    } catch {
      return "America/Sao_Paulo";
    }
  }, []);
  const overviewFilter = useMemo<OverviewFilter>(
    () => ({
      period: apiPeriod,
      ...(dateRange.startDate ? { from: dateRange.startDate } : {}),
      ...(dateRange.endDate ? { to: dateRange.endDate } : {}),
      tz: clientTz,
    }),
    [apiPeriod, dateRange.startDate, dateRange.endDate, clientTz],
  );
  const [mainTab, setMainTab] = useState<InboxMainTab>("queue");
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [slaSort, setSlaSort] = useState<SlaSortOrder>("default");
  const [activeApprovalId, setActiveApprovalId] = useState<string | null>(null);
  const [activeQuarantineId, setActiveQuarantineId] = useState<string | null>(null);
  const [activeReconcileId, setActiveReconcileId] = useState<string | null>(null);

  const [approvalCursorState, setApprovalCursorState] = useState<{
    orgId: string | null;
    history: Array<string | undefined>;
  }>({ orgId: activeOrgId, history: [undefined] });
  const approvalCursorHistory =
    approvalCursorState.orgId === activeOrgId ? approvalCursorState.history : [undefined];
  const currentApprovalCursor = approvalCursorHistory[approvalCursorHistory.length - 1];

  const [quarantineCursorState, setQuarantineCursorState] = useState<{
    orgId: string | null;
    history: Array<string | undefined>;
  }>({ orgId: activeOrgId, history: [undefined] });
  const quarantineCursorHistory =
    quarantineCursorState.orgId === activeOrgId ? quarantineCursorState.history : [undefined];
  const currentQuarantineCursor = quarantineCursorHistory[quarantineCursorHistory.length - 1];

  const {
    data: o,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.inbox.overview(activeOrgId, overviewFilter),
    queryFn: () => getApiClient().getOperationsOverview(overviewFilter),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null && canViewInbox,
    placeholderData: (prev) => prev,
  });

  const approvalFilterParams = useMemo(
    () => ({
      status: "pending" as const,
      limit: 25,
      ...(currentApprovalCursor ? { cursor: currentApprovalCursor } : {}),
    }),
    [currentApprovalCursor],
  );
  const { data: paginatedApprovals } = useQuery({
    queryKey: queryKeys.runs.approvals(activeOrgId, approvalFilterParams),
    queryFn: () => getApiClient().listApprovals(approvalFilterParams),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null && canViewInbox && filter === "approval",
    placeholderData: (prev) => prev,
  });

  const quarantineFilterParams = useMemo(
    () => ({
      status: "open" as const,
      limit: 25,
      ...(currentQuarantineCursor ? { cursor: currentQuarantineCursor } : {}),
    }),
    [currentQuarantineCursor],
  );
  const { data: paginatedQuarantines } = useQuery({
    queryKey: queryKeys.runs.quarantines(activeOrgId, quarantineFilterParams),
    queryFn: () => getApiClient().listQuarantines(quarantineFilterParams),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null && canViewInbox && filter === "quarantine",
    placeholderData: (prev) => prev,
  });

  const sortedQueue = useMemo(() => {
    if (!o) return [];
    const referenceMs = Date.parse(o.reference_at) || Date.now();
    let base: OperationalQueueItem[];
    if (filter === "approval" && paginatedApprovals) {
      base = paginatedApprovals.items.map((apr) => approvalToQueueItem(apr, referenceMs));
    } else if (filter === "quarantine" && paginatedQuarantines) {
      base = paginatedQuarantines.items.map((q) => quarantineToQueueItem(q));
    } else if (filter === "all") {
      base = o.queue;
    } else {
      base = o.queue.filter((q) => q.kind === filter);
    }
    if (slaSort === "default") return base;
    return [...base].sort((a, b) => {
      const diff = slaSortKey(a) - slaSortKey(b);
      return slaSort === "asc" ? diff : -diff;
    });
  }, [o, filter, slaSort, paginatedApprovals, paginatedQuarantines]);

  if (!canViewInbox) {
    return (
      <AccessDeniedView areaLabel="Central de operações" requiredPermissions={["inbox.view"]} />
    );
  }

  const showDemoNotice = isMockMode && getApiClient().isMockMode;
  const header = (
    <PageHeader
      title="Central de operações"
      description={
        showDemoNotice
          ? `${formatDateRangeComparisonLabel(dateRange)} · dados demonstrativos`
          : formatDateRangeComparisonLabel(dateRange)
      }
      actions={
        <VtDateRangePicker
          ariaLabel="Período da Central de operações"
          value={dateRange}
          onChange={setDateRange}
        />
      }
    />
  );
  if (isError && !o) {
    return (
      <>
        {header}
        <QueryErrorState
          title="Não foi possível carregar a Central de operações"
          error={error}
          onRetry={() => {
            void refetch();
          }}
          testId="inbox-error-state"
        />
      </>
    );
  }
  if (isLoading || !o) {
    return (
      <>
        {header}
        <p className="text-sm text-vt-muted-text">Carregando…</p>
      </>
    );
  }

  const counts = { approval: 0, quarantine: 0, reconciliation: 0 };
  o.queue.forEach((q) => counts[q.kind]++);
  const firstReconciliationId = sortedQueue.find((q) => q.kind === "reconciliation")?.id ?? null;

  const toggleSlaSort = () => {
    setSlaSort((prev) => (prev === "default" ? "asc" : prev === "asc" ? "desc" : "default"));
  };

  return (
    <>
      {header}
      <div className="grid grid-cols-12 gap-3.5">
        {/* 4 KPIs compactos no topo (fila operacional aparece imediatamente acima da dobra) */}
        <MetricCard
          title="Automações ativas"
          value={nf.format(o.active_automations.value)}
          sub={`de ${o.active_automations.total} automações (sombra ou publicadas)`}
          spark={o.eligible_runs.spark}
        />
        <MetricCard
          title="Execuções elegíveis"
          value={nf.format(o.eligible_runs.value)}
          sub={`${delta(o.eligible_runs.value, o.eligible_runs.previous)} (${nf.format(o.eligible_runs.previous)})`}
          spark={o.eligible_runs.spark}
        />
        <MetricCard
          title="Horas estimadas em simulação"
          value={<>{formatTenths(o.simulated_hours.value_tenths)} h</>}
          sub={<>Custo IA estimado {formatCentsBRL(o.simulated_hours.ai_cost_cents)}</>}
          spark={o.simulated_hours.spark}
          foot={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-vt-muted-text">Estimativa simulada (12 min/execução).</span>
              {canViewBilling && (
                <Link
                  to="/billing"
                  data-testid="inbox-billing-link"
                  className="font-semibold text-vt-orange-deep hover:underline"
                >
                  Ver uso e cotas →
                </Link>
              )}
            </div>
          }
        />
        <MetricCard
          title="Pendências humanas"
          value={nf.format(o.human_pending.value)}
          sub="itens na fila operacional"
          spark={o.human_pending.spark}
          foot={
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 font-semibold text-vt-warning">
                <AlertTriangle className="size-3.5" />
                {o.human_pending.sla_near} com SLA próximo
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-vt-reconciliation">
                <Scale className="size-3.5" />
                {o.human_pending.reconciliation} em reconciliação
              </span>
            </div>
          }
        />

        {/* Alternador principal: Fila operacional (acima da dobra) vs. Indicadores & Saúde */}
        <div className="col-span-12 flex flex-wrap items-center justify-between gap-3 pt-0.5">
          <SegmentedControl<InboxMainTab>
            ariaLabel="Visualização da Central de operações"
            value={mainTab}
            onChange={setMainTab}
            mobileWrap
            options={[
              {
                value: "queue",
                label: "Fila operacional",
                icon: ListChecks,
                badge: o.queue.length,
              },
              {
                value: "analytics",
                label: "Indicadores & Saúde",
                icon: BarChart3,
              },
            ]}
          />
          {mainTab === "queue" && (
            <p className="text-xs text-vt-muted-text">
              Priorização operacional · clique em <strong>SLA</strong> para ordenar por prazo
            </p>
          )}
        </div>

        {mainTab === "queue" ? (
          <OpaqueSurface
            variant="table"
            data-testid="inbox-operational-queue"
            className="col-span-12"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vt-border-subtle px-4 py-3.5 sm:px-6">
              <div className="flex items-center justify-between gap-2 max-sm:w-full">
                <h2 className="text-base font-semibold">Fila operacional priorizada</h2>
                {isMobile && sortedQueue.length > 0 && (
                  <button
                    type="button"
                    data-testid="inbox-sla-sort-btn"
                    onClick={toggleSlaSort}
                    aria-label="Ordenar fila por SLA"
                    className={cn(
                      "inline-flex items-center gap-1 rounded-pill border px-2.5 py-1 text-xs font-medium transition-colors",
                      slaSort !== "default"
                        ? "border-vt-orange-deep bg-vt-orange-mist/60 font-semibold text-vt-orange-deep"
                        : "border-vt-border bg-vt-surface text-vt-muted-text",
                    )}
                  >
                    <Clock aria-hidden className="size-3" />
                    SLA
                    {slaSort === "asc" ? (
                      <ArrowUp aria-hidden className="size-3" />
                    ) : slaSort === "desc" ? (
                      <ArrowDown aria-hidden className="size-3" />
                    ) : (
                      <ArrowUpDown aria-hidden className="size-3" />
                    )}
                  </button>
                )}
              </div>
              <div className={cn("max-w-full", isMobile ? "w-full" : "overflow-x-auto")}>
                <SegmentedControl
                  ariaLabel="Filtrar fila"
                  value={filter}
                  onChange={setFilter}
                  mobileWrap
                  options={[
                    { value: "all", label: "Todas", badge: o.queue.length },
                    { value: "approval", label: "Aprovações por alçada", badge: counts.approval },
                    { value: "quarantine", label: "Quarentena de dados", badge: counts.quarantine },
                    {
                      value: "reconciliation",
                      label: "Requer reconciliação",
                      badge: counts.reconciliation,
                    },
                  ]}
                />
              </div>
            </div>
            {sortedQueue.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="Nada aguardando você"
                description="Quando uma automação pedir intervenção, ela aparece aqui."
              />
            ) : (
              <>
                <QueueDataTable
                  items={sortedQueue}
                  firstReconciliationId={firstReconciliationId}
                  slaSort={slaSort}
                  onToggleSlaSort={toggleSlaSort}
                  onOpenApproval={(refId) => setActiveApprovalId(refId)}
                  onOpenQuarantine={(refId) => setActiveQuarantineId(refId)}
                  onOpenReconcile={(refId) => setActiveReconcileId(refId)}
                />
                {filter === "approval" && paginatedApprovals && (
                  <CursorPaginationBar
                    shownCount={paginatedApprovals.items.length}
                    totalCount={paginatedApprovals.total}
                    hasPrev={approvalCursorHistory.length > 1}
                    hasNext={Boolean(paginatedApprovals.next_cursor)}
                    onPrev={() =>
                      setApprovalCursorState({
                        orgId: activeOrgId,
                        history: approvalCursorHistory.slice(0, -1),
                      })
                    }
                    onNext={() => {
                      if (!paginatedApprovals.next_cursor) return;
                      setApprovalCursorState({
                        orgId: activeOrgId,
                        history: [...approvalCursorHistory, paginatedApprovals.next_cursor],
                      });
                    }}
                    itemLabel="aprovações pendentes"
                    testId="inbox-approvals-pagination"
                  />
                )}
                {filter === "quarantine" && paginatedQuarantines && (
                  <CursorPaginationBar
                    shownCount={paginatedQuarantines.items.length}
                    totalCount={paginatedQuarantines.total}
                    hasPrev={quarantineCursorHistory.length > 1}
                    hasNext={Boolean(paginatedQuarantines.next_cursor)}
                    onPrev={() =>
                      setQuarantineCursorState({
                        orgId: activeOrgId,
                        history: quarantineCursorHistory.slice(0, -1),
                      })
                    }
                    onNext={() => {
                      if (!paginatedQuarantines.next_cursor) return;
                      setQuarantineCursorState({
                        orgId: activeOrgId,
                        history: [...quarantineCursorHistory, paginatedQuarantines.next_cursor],
                      });
                    }}
                    itemLabel="quarentenas abertas"
                    testId="inbox-quarantines-pagination"
                  />
                )}
              </>
            )}
          </OpaqueSurface>
        ) : (
          <div
            data-testid="inbox-analytics-section"
            className="col-span-12 grid grid-cols-12 gap-4"
          >
            <OpaqueSurface variant="chart" className="col-span-12 xl:col-span-8">
              <ChartTitle
                title="Volume de execuções e intervenções"
                legend={[
                  ["Período atual", "solid"],
                  ["Período anterior", "dashed"],
                  ["Intervenções", "interventions"],
                ]}
              />
              <VolumeChart series={o.series} />
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer rounded-control font-medium text-vt-muted-text hover:text-vt-graphite">
                  Ver dados em tabela
                </summary>
                <div className="mt-2 max-h-60 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="text-left text-vt-muted-text">
                      <tr>
                        <th className="py-1">Intervalo</th>
                        <th className="text-right">Execuções</th>
                        <th className="text-right">Anterior</th>
                        <th className="text-right">Intervenções</th>
                      </tr>
                    </thead>
                    <tbody className="vt-num">
                      {o.series.map((p, i) => (
                        <tr key={i} className="border-t border-vt-border-subtle">
                          <td className="py-1">{p.label}</td>
                          <td className="text-right">{p.current_runs}</td>
                          <td className="text-right">{p.previous_runs}</td>
                          <td className="text-right">{p.current_interventions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </OpaqueSurface>
            <OpaqueSurface variant="chart" className="col-span-12 flex flex-col xl:col-span-4">
              <ChartTitle title="Saúde operacional" />
              <div className="flex flex-1 items-center justify-center">
                <Gauge succeeded={o.health.succeeded} total={o.health.total} />
              </div>
            </OpaqueSurface>

            <OpaqueSurface variant="chart" className="col-span-12 md:col-span-5 xl:col-span-4">
              <ChartTitle title="Distribuição por área" />
              <DepartmentDonut data={o.by_department} />
            </OpaqueSurface>
            <OpaqueSurface variant="chart" className="col-span-12 md:col-span-7 xl:col-span-8">
              <ChartTitle title="Atividade por horário" />
              <ActivityHeatmap data={o.heatmap} />
            </OpaqueSurface>
          </div>
        )}
      </div>

      <BatchApprovalDrawer
        approvalId={activeApprovalId}
        open={activeApprovalId !== null}
        onOpenChange={(open) => {
          if (!open) setActiveApprovalId(null);
        }}
      />

      <QuarantineDrawer
        quarantineId={activeQuarantineId}
        open={activeQuarantineId !== null}
        onOpenChange={(open) => {
          if (!open) setActiveQuarantineId(null);
        }}
      />

      <ReconciliationModal
        externalOpOrRunId={activeReconcileId}
        open={activeReconcileId !== null}
        onOpenChange={(open) => {
          if (!open) setActiveReconcileId(null);
        }}
      />
    </>
  );
}

function ChartTitle({
  title,
  legend,
}: {
  title: string;
  legend?: [string, "solid" | "dashed" | "interventions"][];
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-semibold">{title}</h2>
      {legend && (
        <div className="flex flex-wrap gap-4 text-xs text-vt-muted-text">
          {legend.map(([l, s]) => (
            <span key={l} className="inline-flex items-center gap-1.5">
              {s === "solid" ? (
                <span className="h-[2.5px] w-4 rounded-full bg-vt-chart-primary" />
              ) : s === "dashed" ? (
                <span className="w-4 border-t-2 border-dashed border-vt-chart-neutral" />
              ) : (
                <span className="relative inline-flex w-4 items-center justify-center">
                  <span className="h-[1.5px] w-4 rounded-full bg-vt-orange-deep" />
                  <span className="absolute size-1.5 rounded-full bg-vt-orange-deep" />
                </span>
              )}
              {l}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function renderQueueSlaPill(q: OperationalQueueItem) {
  if (q.due_at) {
    return (
      <span
        className={cn(
          "vt-num inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-xs font-medium",
          q.sla_near
            ? "bg-vt-warning-bg font-semibold text-vt-warning"
            : "bg-vt-surface-subtle text-vt-graphite",
        )}
      >
        <Clock aria-hidden className="size-3" />
        {formatDateTime(q.due_at)}
      </span>
    );
  }
  if (q.kind === "reconciliation") {
    return (
      <span className="inline-flex items-center gap-1 rounded-pill bg-vt-reconciliation-bg px-2 py-0.5 text-xs font-semibold text-vt-reconciliation">
        Imediato
      </span>
    );
  }
  return <span className="text-xs text-vt-muted-text">Sem prazo SLA</span>;
}

function renderQueueActionButton(
  q: OperationalQueueItem,
  isPrimaryCta: boolean,
  handlers: {
    onOpenApproval: (refId: string) => void;
    onOpenQuarantine: (refId: string) => void;
    onOpenReconcile: (refId: string) => void;
  },
  fullWidth = false,
) {
  const cls = fullWidth ? "w-full justify-center" : undefined;
  if (q.kind === "reconciliation") {
    return (
      <VtButton
        size="sm"
        variant={isPrimaryCta ? "primary" : "secondary"}
        className={cls}
        onClick={() => handlers.onOpenReconcile(q.ref_id)}
      >
        <Scale className="size-4" />
        Reconciliar efeito
      </VtButton>
    );
  }
  if (q.kind === "approval") {
    return (
      <VtButton
        size="sm"
        variant="secondary"
        className={cls}
        onClick={() => handlers.onOpenApproval(q.ref_id)}
      >
        <ClipboardCheck className="size-4" />
        Revisar lote
      </VtButton>
    );
  }
  return (
    <VtButton
      size="sm"
      variant="secondary"
      className={cls}
      onClick={() => handlers.onOpenQuarantine(q.ref_id)}
    >
      <ShieldAlert className="size-4" />
      Tratar quarentena
    </VtButton>
  );
}

function QueueDataTable({
  items,
  firstReconciliationId,
  slaSort,
  onToggleSlaSort,
  onOpenApproval,
  onOpenQuarantine,
  onOpenReconcile,
}: {
  items: readonly OperationalQueueItem[];
  firstReconciliationId: string | null;
  slaSort: SlaSortOrder;
  onToggleSlaSort: () => void;
  onOpenApproval: (refId: string) => void;
  onOpenQuarantine: (refId: string) => void;
  onOpenReconcile: (refId: string) => void;
}) {
  const handlers = { onOpenApproval, onOpenQuarantine, onOpenReconcile };

  const columns: VtDataTableColumn<OperationalQueueItem>[] = [
    {
      id: "item",
      header: "Item",
      priority: 1,
      headerClassName: "px-6",
      cellClassName: "px-6 py-2.5",
      renderCell: (q) => (
        <>
          <p className="font-semibold text-vt-graphite">{q.title}</p>
          <p className="text-xs text-vt-muted-text">
            <span className="font-mono">{q.workflow_code}</span> ·{" "}
            <Link
              to="/runs/$id"
              params={{ id: q.run_id }}
              className="font-mono hover:text-vt-orange-deep"
            >
              {q.run_id}
            </Link>
          </p>
        </>
      ),
    },
    {
      id: "kind",
      header: "Tipo",
      priority: 3,
      cellClassName: "py-2.5 pr-3",
      renderCell: (q) => {
        const Icon =
          q.kind === "approval" ? ClipboardCheck : q.kind === "quarantine" ? ShieldAlert : Scale;
        return (
          <span className="inline-flex items-center gap-1.5 text-xs">
            <Icon className="size-3.5 text-vt-muted-text" />
            {KIND_LABEL[q.kind]}
          </span>
        );
      },
    },
    {
      id: "mode",
      header: "Modo",
      priority: 3,
      cellClassName: "py-2.5 pr-3",
      renderCell: (q) => <StatusBadge kind="mode" value={q.mode} />,
    },
    {
      id: "status",
      header: "Status",
      priority: 1,
      cellClassName: "py-2.5 pr-3",
      renderCell: (q) => <StatusBadge kind="run" value={q.run_status} />,
    },
    {
      id: "sla",
      header: (
        <button
          type="button"
          data-testid="inbox-sla-sort-btn"
          onClick={onToggleSlaSort}
          aria-label="Ordenar fila por SLA"
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium transition-colors hover:bg-vt-surface-hover hover:text-vt-graphite",
            slaSort !== "default" && "font-semibold text-vt-orange-deep",
          )}
        >
          <Clock aria-hidden className="size-3.5" />
          SLA
          {slaSort === "asc" ? (
            <ArrowUp aria-hidden className="size-3" />
          ) : slaSort === "desc" ? (
            <ArrowDown aria-hidden className="size-3" />
          ) : (
            <ArrowUpDown aria-hidden className="size-3" />
          )}
        </button>
      ),
      priority: 2,
      cellClassName: "vt-num whitespace-nowrap py-2.5 pr-3 text-xs",
      renderCell: (q) => renderQueueSlaPill(q),
    },
    {
      id: "impact",
      header: "Impacto",
      priority: 1,
      align: "right",
      headerClassName: "pr-4",
      cellClassName: "vt-num py-2.5 pr-4 text-right font-semibold",
      renderCell: (q) => formatDecimalBRL(q.amount_decimal),
    },
    {
      id: "action",
      header: "Ação",
      priority: 1,
      stickyAction: true,
      align: "right",
      headerClassName: "px-6",
      cellClassName: "whitespace-nowrap px-6 py-2.5 text-right [&_button]:whitespace-nowrap",
      renderCell: (q) => renderQueueActionButton(q, q.id === firstReconciliationId, handlers),
    },
  ];

  return (
    <VtDataTable
      rows={items}
      columns={columns}
      getRowKey={(q) => q.id}
      getRowTestId={(q) => `inbox-queue-row-${q.ref_id}`}
      tbodyClassName="[&_tr]:h-14"
      tableMinWidthClass="min-w-[760px]"
      testId="inbox-queue"
      ariaLabel="Fila operacional priorizada"
      renderMobileCard={(q) => {
        const Icon =
          q.kind === "approval" ? ClipboardCheck : q.kind === "quarantine" ? ShieldAlert : Scale;
        return (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold leading-snug text-vt-graphite">
                  {q.title}
                </p>
                <p className="mt-0.5 text-xs text-vt-muted-text">
                  <span className="font-mono">{q.workflow_code}</span> ·{" "}
                  <Link
                    to="/runs/$id"
                    params={{ id: q.run_id }}
                    className="font-mono hover:text-vt-orange-deep"
                  >
                    {q.run_id}
                  </Link>
                </p>
              </div>
              <span className="vt-num shrink-0 text-sm font-bold text-vt-graphite">
                {formatDecimalBRL(q.amount_decimal)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge kind="run" value={q.run_status} />
              <StatusBadge kind="mode" value={q.mode} />
              <span className="inline-flex items-center gap-1 rounded-pill bg-vt-surface-subtle px-2 py-0.5 text-[11px] font-medium text-vt-muted-text">
                <Icon aria-hidden className="size-3" />
                {KIND_LABEL[q.kind]}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-vt-muted-text">Prazo SLA</span>
              {renderQueueSlaPill(q)}
            </div>

            {renderQueueActionButton(q, q.id === firstReconciliationId, handlers, true)}
          </div>
        );
      }}
    />
  );
}
