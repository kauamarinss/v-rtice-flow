import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  ClipboardCheck,
  FlaskConical,
  Hourglass,
  Layers,
  Rocket,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  Workflow,
  X,
} from "lucide-react";
import { getApiClient } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { PageHeader } from "@/components/vt/PageHeader";
import { VtTableSkeleton } from "@/components/vt/Skeletons";
import {
  GlassPopover,
  OpaqueSurface,
  SegmentedControl,
  VtButton,
  VtSelect,
} from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { EmptyState } from "@/components/vt/EmptyState";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { VtDataTable, type VtDataTableColumn } from "@/components/vt/VtDataTable";
import {
  VtDateRangePicker,
  createPresetDateRange,
  type VtDateRangeValue,
} from "@/components/vt/VtDateRangePicker";
import { usePermissions } from "@/components/vt/permissions";
import { useOptionalSession } from "@/components/vt/session";
import { formatDateTime, formatDecimalBRL, formatDurationMs, formatTenths } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  RUN_MODE_FILTER_LABELS,
  computeRunsMetrics,
  matchesRunDateRange,
  matchesRunSearch,
  matchesRunStatusFilter,
  type RunModeFilter,
  type RunStatusFilter,
} from "@/components/vt/runs/runUtils";
import type { RunMode, RunSummary } from "@/types/verticeApi";

export const Route = createFileRoute("/runs/")({
  head: () => ({
    meta: [
      { title: "Execuções — Vértice" },
      {
        name: "description",
        content: "Histórico e monitoramento de execuções em simulação, modo sombra e produção.",
      },
      { property: "og:title", content: "Execuções — Vértice" },
      {
        property: "og:description",
        content: "Histórico e monitoramento de execuções em simulação, modo sombra e produção.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RunsPage,
});

const nf = new Intl.NumberFormat("pt-BR");
const RUN_MODE_ORDER: readonly RunMode[] = ["production", "shadow", "simulation"];

export function RunsPage() {
  const navigate = useNavigate();
  const session = useOptionalSession();
  const perms = usePermissions();
  const canViewRuns = perms.can("runs.view");
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<RunStatusFilter>("all");
  const [modeFilter, setModeFilter] = useState<RunModeFilter>("all");
  const [workflowFilter, setWorkflowFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<VtDateRangeValue>(() => createPresetDateRange("all"));
  const [modePopoverOpen, setModePopoverOpen] = useState(false);
  const [cursorHistory, setCursorHistory] = useState<Array<string | undefined>>([undefined]);
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const { data: runsPage, isLoading } = useQuery({
    queryKey: queryKeys.runs.list(activeOrgId, {
      limit: 25,
      ...(currentCursor ? { cursor: currentCursor } : {}),
    }),
    queryFn: () =>
      getApiClient().listRuns({
        limit: 25,
        ...(currentCursor ? { cursor: currentCursor } : {}),
      }),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: canViewRuns,
    placeholderData: (prev) => prev,
  });
  const runs = runsPage?.items ?? [];
  const totalRuns = runsPage?.total ?? runs.length;
  const nextCursor = runsPage?.next_cursor ?? null;

  const referenceDate = useMemo(() => {
    let latest = 0;
    for (const r of runs) {
      const t = Date.parse(r.started_at);
      if (!Number.isNaN(t) && t > latest) latest = t;
    }
    return new Date(latest > 0 ? latest : Date.now());
  }, [runs]);

  const workflowOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const r of runs) {
      if (!map.has(r.workflow_id)) {
        map.set(r.workflow_id, {
          id: r.workflow_id,
          code: r.workflow_code,
          name: r.workflow_name,
        });
      }
    }
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [runs]);

  const metrics = useMemo(() => computeRunsMetrics(runs), [runs]);

  const statusCounts = useMemo(() => {
    const base = runs.filter(
      (r) =>
        (modeFilter === "all" || r.mode === modeFilter) &&
        (workflowFilter === "all" || r.workflow_id === workflowFilter) &&
        matchesRunDateRange(r, dateRange) &&
        matchesRunSearch(r, searchQuery),
    );
    return {
      all: base.length,
      waiting_action: base.filter((r) => matchesRunStatusFilter(r, "waiting_action")).length,
      reconciliation: base.filter((r) => matchesRunStatusFilter(r, "reconciliation")).length,
      succeeded: base.filter((r) => matchesRunStatusFilter(r, "succeeded")).length,
      failed_other: base.filter((r) => matchesRunStatusFilter(r, "failed_other")).length,
    };
  }, [runs, modeFilter, workflowFilter, dateRange, searchQuery]);

  const modeCounts = useMemo(() => {
    const base = runs.filter(
      (r) =>
        matchesRunStatusFilter(r, statusFilter) &&
        (workflowFilter === "all" || r.workflow_id === workflowFilter) &&
        matchesRunDateRange(r, dateRange) &&
        matchesRunSearch(r, searchQuery),
    );
    return {
      all: base.length,
      production: base.filter((r) => r.mode === "production").length,
      shadow: base.filter((r) => r.mode === "shadow").length,
      simulation: base.filter((r) => r.mode === "simulation").length,
    };
  }, [runs, statusFilter, workflowFilter, dateRange, searchQuery]);

  const filteredRuns = useMemo(
    () =>
      runs.filter(
        (r) =>
          (modeFilter === "all" || r.mode === modeFilter) &&
          (workflowFilter === "all" || r.workflow_id === workflowFilter) &&
          matchesRunDateRange(r, dateRange) &&
          matchesRunStatusFilter(r, statusFilter) &&
          matchesRunSearch(r, searchQuery),
      ),
    [runs, modeFilter, workflowFilter, dateRange, statusFilter, searchQuery],
  );

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "all" ||
    modeFilter !== "all" ||
    workflowFilter !== "all" ||
    dateRange.preset !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setModeFilter("all");
    setWorkflowFilter("all");
    setDateRange(createPresetDateRange("all"));
  };

  const inspectRun = (runId: string) => {
    void navigate({ to: "/runs/$id", params: { id: runId } });
  };

  if (!canViewRuns) {
    return <AccessDeniedView areaLabel="Execuções" requiredPermissions={["runs.view"]} />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Execuções"
        description="Histórico operacional, simulações do editor e trilha auditável de governança."
      />

      {/* Resumo compacto em 4 cards 100% opacos (#FFFFFF, .vt-num, zero float) */}
      <section
        aria-label="Resumo operacional das execuções"
        className="grid grid-cols-2 gap-3 sm:gap-3.5 xl:grid-cols-4"
      >
        <OpaqueSurface
          data-testid="runs-kpi-total"
          className="flex flex-col px-4 py-3.5 sm:px-5 sm:py-4"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Total de execuções
            </p>
            <Activity aria-hidden className="size-4 shrink-0 text-vt-muted-text" />
          </div>
          <p className="vt-num mt-2 text-[28px] font-semibold leading-none text-vt-graphite">
            {nf.format(metrics.total)}
          </p>
          <p className="vt-num mt-1 text-xs text-vt-muted-text">
            {metrics.byMode.production} prod · {metrics.byMode.shadow} sombra ·{" "}
            {metrics.byMode.simulation} simulação
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="runs-kpi-active"
          className="flex flex-col px-4 py-3.5 sm:px-5 sm:py-4"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Execuções pendentes
            </p>
            <Hourglass aria-hidden className="size-4 shrink-0 text-vt-warning" />
          </div>
          <p className="vt-num mt-2 text-[28px] font-semibold leading-none text-vt-graphite">
            {nf.format(metrics.pendingAttention)}
          </p>
          <p className="vt-num mt-1 text-xs text-vt-muted-text">
            {metrics.waitingApproval} aprovação · {metrics.reconciliation} reconciliação
            {metrics.runningOrQueued > 0 ? ` · ${metrics.runningOrQueued} em curso` : ""}
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="runs-kpi-reconciliation"
          className={cn(
            "flex flex-col px-4 py-3.5 sm:px-5 sm:py-4",
            metrics.reconciliation > 0 && "border-vt-reconciliation/25",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Requer reconciliação
            </p>
            <Scale
              aria-hidden
              className={cn(
                "size-4 shrink-0",
                metrics.reconciliation > 0 ? "text-vt-reconciliation" : "text-vt-muted-text",
              )}
            />
          </div>
          <p
            className={cn(
              "vt-num mt-2 text-[28px] font-semibold leading-none",
              metrics.reconciliation > 0 ? "text-vt-reconciliation" : "text-vt-graphite",
            )}
          >
            {nf.format(metrics.reconciliation)}
          </p>
          <p className="mt-1 text-xs text-vt-muted-text">
            {metrics.reconciliation > 0
              ? "Somente produção · Política Zero Retry Cego"
              : "Nenhum efeito externo incerto aberto"}
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="runs-kpi-completion"
          className="flex flex-col px-4 py-3.5 sm:px-5 sm:py-4"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Taxa de conclusão
            </p>
            <CheckCircle2 aria-hidden className="size-4 shrink-0 text-vt-success" />
          </div>
          <p className="vt-num mt-2 text-[28px] font-semibold leading-none text-vt-graphite">
            {metrics.completionRateTenths !== null
              ? `${formatTenths(metrics.completionRateTenths)}%`
              : "—"}
          </p>
          <p className="vt-num mt-1 text-xs text-vt-muted-text">
            {nf.format(metrics.succeeded)} de {nf.format(metrics.total)} execuções concluídas
          </p>
        </OpaqueSurface>
      </section>

      {/* Barra compacta de filtros em até 2 linhas alinhadas no desktop */}
      <section aria-label="Filtros de execuções" className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm lg:max-w-md">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(ev) => setSearchQuery(ev.target.value)}
              aria-label="Buscar execuções"
              placeholder="Buscar por ID (run_1042), automação (AUTO-01), NFe ou fornecedor…"
              className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-10 pr-9 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar termo de busca"
                className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>

          {/* Filtro de modo em GlassPopover (respeita .vt-reduce-transparency) */}
          <GlassPopover
            open={modePopoverOpen}
            onOpenChange={setModePopoverOpen}
            align="start"
            ariaLabel="Filtrar por modo de execução"
            className="w-[248px]"
            trigger={
              <VtButton
                variant="secondary"
                aria-label="Filtrar por modo de execução"
                className={cn(
                  "h-10 shrink-0",
                  modeFilter !== "all" && "border-vt-orange-deep bg-vt-orange-mist/40",
                )}
              >
                <Layers
                  aria-hidden
                  className={cn(
                    "size-4",
                    modeFilter !== "all" ? "text-vt-orange-deep" : "text-vt-muted-text",
                  )}
                />
                <span>{RUN_MODE_FILTER_LABELS[modeFilter]}</span>
                <ChevronDown aria-hidden className="size-4 text-vt-muted-text" />
              </VtButton>
            }
          >
            <div role="menu" aria-label="Modos de execução" className="flex flex-col gap-0.5">
              <ModeMenuItem
                label={RUN_MODE_FILTER_LABELS.all}
                count={modeCounts.all}
                selected={modeFilter === "all"}
                onSelect={() => {
                  setModeFilter("all");
                  setModePopoverOpen(false);
                }}
              />
              <div className="my-1 h-px bg-vt-border-subtle" />
              {RUN_MODE_ORDER.map((m) => (
                <ModeMenuItem
                  key={m}
                  mode={m}
                  label={RUN_MODE_FILTER_LABELS[m]}
                  count={modeCounts[m]}
                  selected={modeFilter === m}
                  onSelect={() => {
                    setModeFilter(m);
                    setModePopoverOpen(false);
                  }}
                />
              ))}
            </div>
          </GlassPopover>

          {/* Filtro por automação */}
          <div className="flex h-10 items-center gap-1.5">
            <Workflow aria-hidden className="size-4 shrink-0 text-vt-muted-text" />
            <VtSelect
              aria-label="Filtrar por automação"
              data-testid="runs-workflow-filter"
              value={workflowFilter}
              onChange={(ev) => setWorkflowFilter(ev.target.value)}
              containerClassName="w-auto max-w-[220px]"
            >
              <option value="all">Todas as automações</option>
              {workflowOptions.map((wf) => (
                <option key={wf.id} value={wf.id}>
                  {wf.code} — {wf.name}
                </option>
              ))}
            </VtSelect>
          </div>

          {/* Filtro por período padronizado com VtDateRangePicker */}
          <div data-testid="runs-period-filter" className="max-w-full shrink-0 lg:ml-auto">
            <VtDateRangePicker
              ariaLabel="Filtrar execuções por período"
              value={dateRange}
              onChange={setDateRange}
              allowAllPeriod
              referenceDate={referenceDate}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="w-full max-w-full md:w-auto md:overflow-x-auto">
            <SegmentedControl
              ariaLabel="Filtrar por status operacional"
              value={statusFilter}
              onChange={setStatusFilter}
              mobileWrap
              className="shrink-0 [&_span]:whitespace-nowrap"
              options={[
                { value: "all", label: "Todas", badge: statusCounts.all },
                {
                  value: "waiting_action",
                  label: "Aguardando ação",
                  badge: statusCounts.waiting_action,
                },
                {
                  value: "reconciliation",
                  label: "Reconciliação",
                  badge: statusCounts.reconciliation,
                },
                { value: "succeeded", label: "Concluídas", badge: statusCounts.succeeded },
                { value: "failed_other", label: "Falhas/Outras", badge: statusCounts.failed_other },
              ]}
            />
          </div>

          {hasActiveFilters && (
            <VtButton variant="ghost" size="sm" onClick={clearFilters}>
              <RotateCcw aria-hidden className="size-3.5" />
              Limpar filtros
            </VtButton>
          )}
        </div>
      </section>

      {/* Tabela corporativa 100% opaca (#FFFFFF, zero vidro fosco atrás da tabela) */}
      <OpaqueSurface variant="table" data-testid="runs-table-surface">
        {isLoading ? (
          <VtTableSkeleton embedded rows={6} columns={6} />
        ) : filteredRuns.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="Nenhuma execução encontrada"
            description={
              hasActiveFilters
                ? "Nenhuma execução corresponde à combinação atual de busca, status operacional e modo."
                : "Simule uma automação no editor ou dispare uma execução para acompanhar aqui."
            }
            action={
              hasActiveFilters ? (
                <VtButton variant="secondary" size="sm" onClick={clearFilters}>
                  Limpar filtros
                </VtButton>
              ) : undefined
            }
          />
        ) : (
          <RunsDataTable runs={filteredRuns} onInspect={inspectRun} />
        )}
        <CursorPaginationBar
          testId="runs-pagination-bar"
          shownCount={filteredRuns.length}
          totalCount={hasActiveFilters ? filteredRuns.length : totalRuns}
          hasPrev={cursorHistory.length > 1}
          hasNext={Boolean(nextCursor)}
          itemLabel="execuções"
          onPrev={() => setCursorHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))}
          onNext={() => {
            if (nextCursor) setCursorHistory((prev) => [...prev, nextCursor]);
          }}
        />
      </OpaqueSurface>
    </div>
  );
}

function ModeMenuItem({
  mode,
  label,
  count,
  selected,
  onSelect,
}: {
  mode?: RunMode;
  label: string;
  count: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const Icon =
    mode === "production"
      ? Rocket
      : mode === "shadow"
        ? CircleDashed
        : mode === "simulation"
          ? FlaskConical
          : Layers;

  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded-control px-3 py-2 text-left text-[13px] transition-colors duration-150",
        selected
          ? "bg-vt-orange-mist font-semibold text-vt-orange-deep"
          : "font-medium text-vt-graphite hover:bg-vt-surface-hover",
      )}
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <Icon
          aria-hidden
          className={cn(
            "size-3.5 shrink-0",
            selected ? "text-vt-orange-deep" : "text-vt-muted-text",
          )}
        />
        <span className="truncate">{label}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className={cn(
            "vt-num rounded-pill px-1.5 py-0.5 text-[11px]",
            selected
              ? "bg-vt-surface text-vt-orange-deep"
              : "bg-vt-surface-hover text-vt-muted-text",
          )}
        >
          {count}
        </span>
        {selected && <Check aria-hidden className="size-3.5 shrink-0 text-vt-orange-deep" />}
      </span>
    </button>
  );
}

function RunsDataTable({
  runs,
  onInspect,
}: {
  runs: readonly RunSummary[];
  onInspect: (runId: string) => void;
}) {
  const columns: VtDataTableColumn<RunSummary>[] = [
    {
      id: "run",
      header: "Execução",
      priority: 1,
      headerClassName: "max-w-[165px] py-3 pl-4 pr-3 font-semibold",
      cellClassName: "max-w-[165px] overflow-hidden py-3.5 pl-4 pr-3 align-top",
      renderCell: (run) => (
        <div className="min-w-0 max-w-[150px]">
          <Link
            to="/runs/$id"
            params={{ id: run.id }}
            onClick={(ev) => ev.stopPropagation()}
            title={run.id}
            className="block truncate font-mono text-xs font-semibold text-vt-graphite hover:text-vt-orange-deep"
          >
            {run.id}
          </Link>
          <p
            className="mt-0.5 overflow-hidden text-ellipsis whitespace-nowrap text-xs text-vt-muted-text"
            title={run.reference}
          >
            {run.reference}
          </p>
        </div>
      ),
    },
    {
      id: "workflow",
      header: "Automação & Versão",
      priority: 2,
      headerClassName: "max-w-[220px] px-3 py-3 font-semibold",
      cellClassName: "max-w-[220px] overflow-hidden px-3 py-3.5 align-top",
      renderCell: (run) => (
        <div className="min-w-0 max-w-[210px]">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="shrink-0 font-mono text-xs font-semibold text-vt-graphite">
              {run.workflow_code}
            </span>
            {run.workflow_version && (
              <span
                title={run.workflow_version}
                className="vt-num min-w-0 truncate rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-vt-muted-text"
              >
                {run.workflow_version}
              </span>
            )}
          </div>
          <p
            data-testid={`run-workflow-name-${run.id}`}
            className="mt-0.5 truncate overflow-hidden text-ellipsis whitespace-nowrap text-xs text-vt-muted-text"
            title={run.workflow_name}
          >
            {run.workflow_name}
          </p>
        </div>
      ),
    },
    {
      id: "status",
      header: "Status",
      priority: 1,
      headerClassName: "whitespace-nowrap px-3 py-3 font-semibold",
      cellClassName: "whitespace-nowrap px-3 py-3.5 align-top",
      renderCell: (run) => (
        <StatusBadge kind="run" value={run.status} className="px-2 text-[11px]" />
      ),
    },
    {
      id: "mode",
      header: "Modo",
      priority: 3,
      headerClassName: "whitespace-nowrap px-3 py-3 font-semibold",
      cellClassName: "whitespace-nowrap px-3 py-3.5 align-top",
      renderCell: (run) => (
        <StatusBadge kind="mode" value={run.mode} className="px-2 text-[11px]" />
      ),
    },
    {
      id: "started",
      header: "Início / Duração",
      priority: 3,
      headerClassName: "whitespace-nowrap px-3 py-3 font-semibold",
      cellClassName: "vt-num whitespace-nowrap px-3 py-3.5 align-top",
      renderCell: (run) => (
        <>
          <p className="whitespace-nowrap text-xs font-medium text-vt-graphite">
            {formatDateTime(run.started_at)}
          </p>
          <p className="mt-0.5 truncate text-xs text-vt-muted-text">
            {formatDurationMs(run.duration_ms, run.finished_at ? "—" : "Em curso")}
          </p>
        </>
      ),
    },
    {
      id: "impact",
      header: "Impacto / Pendência",
      priority: 1,
      align: "right",
      headerClassName: "max-w-[180px] whitespace-nowrap px-3 py-3 font-semibold",
      cellClassName: "max-w-[180px] overflow-hidden px-3 py-3.5 text-right align-top",
      renderCell: (run) => (
        <div className="ml-auto min-w-0 max-w-[168px]">
          <p className="vt-num whitespace-nowrap text-[13px] font-semibold text-vt-graphite">
            {formatDecimalBRL(run.amount_decimal)}
          </p>
          {run.pending_summary ? (
            <p
              title={run.pending_summary}
              className={cn(
                "mt-0.5 flex min-w-0 items-center justify-end gap-1 text-xs font-semibold",
                run.has_uncertain_external_op ? "text-vt-reconciliation" : "text-vt-warning",
              )}
            >
              {run.has_uncertain_external_op ? (
                <Scale aria-hidden className="size-3 shrink-0" />
              ) : run.has_pending_approval ? (
                <ClipboardCheck aria-hidden className="size-3 shrink-0" />
              ) : (
                <ShieldAlert aria-hidden className="size-3 shrink-0" />
              )}
              <span className="truncate">{run.pending_summary}</span>
            </p>
          ) : (
            <p
              className="mt-0.5 truncate text-xs text-vt-muted-text"
              title="Sem pendências abertas"
            >
              Sem pendências abertas
            </p>
          )}
        </div>
      ),
    },
    {
      id: "action",
      header: "Ação",
      priority: 1,
      stickyAction: true,
      align: "right",
      headerClassName: "whitespace-nowrap py-3 pl-2 pr-4 font-semibold",
      cellClassName: "whitespace-nowrap py-3.5 pl-2 pr-4 text-right align-top",
      renderCell: (run) => (
        <VtButton
          size="sm"
          variant="secondary"
          className="gap-1 px-2.5 text-xs"
          onClick={(ev) => {
            ev.stopPropagation();
            onInspect(run.id);
          }}
        >
          Inspecionar
          <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
        </VtButton>
      ),
    },
  ];

  return (
    <VtDataTable
      rows={runs}
      columns={columns}
      getRowKey={(run) => run.id}
      getRowTestId={(run) => `run-row-${run.id}`}
      onRowClick={(run) => onInspect(run.id)}
      tableMinWidthClass="min-w-[740px] xl:min-w-0"
      theadClassName="bg-vt-surface-subtle text-[11px] uppercase tracking-caps"
      testId="runs-list"
      ariaLabel="Lista de execuções"
      renderMobileCard={(run) => (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  to="/runs/$id"
                  params={{ id: run.id }}
                  onClick={(ev) => ev.stopPropagation()}
                  className="font-mono text-xs font-bold text-vt-graphite hover:text-vt-orange-deep"
                >
                  {run.id}
                </Link>
                <span className="font-mono text-[11px] font-semibold text-vt-muted-text">
                  {run.workflow_code}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-vt-graphite">{run.workflow_name}</p>
              <p className="mt-0.5 truncate text-[11px] text-vt-muted-text">{run.reference}</p>
            </div>
            <span className="vt-num shrink-0 text-sm font-bold text-vt-graphite">
              {formatDecimalBRL(run.amount_decimal)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge kind="run" value={run.status} className="px-2 text-[11px]" />
            <StatusBadge kind="mode" value={run.mode} className="px-2 text-[11px]" />
          </div>

          <div className="vt-num flex flex-wrap items-center justify-between gap-2 text-[11px] text-vt-muted-text">
            <span>
              {formatDateTime(run.started_at)} ·{" "}
              {formatDurationMs(run.duration_ms, run.finished_at ? "—" : "Em curso")}
            </span>
            {run.pending_summary && (
              <span
                className={cn(
                  "font-semibold",
                  run.has_uncertain_external_op ? "text-vt-reconciliation" : "text-vt-warning",
                )}
              >
                {run.pending_summary}
              </span>
            )}
          </div>

          <VtButton
            size="sm"
            variant="secondary"
            className="w-full justify-center gap-1 text-xs"
            onClick={(ev) => {
              ev.stopPropagation();
              onInspect(run.id);
            }}
          >
            Inspecionar execução
            <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
          </VtButton>
        </div>
      )}
    />
  );
}
