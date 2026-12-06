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
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { useOptionalSession } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { ActivityHeatmap, DepartmentDonut, Gauge, Sparkline, VolumeChart } from "@/components/vt/ops/charts";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { QuarantineDrawer } from "@/components/vt/ops/QuarantineDrawer";
import { ReconciliationModal } from "@/components/vt/ops/ReconciliationModal";
import { formatCentsBRL, formatDateTime, formatDecimalBRL, formatTenths } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OperationalQueueItem, OverviewPeriod, QueueKind } from "@/types/verticeApi";

export const Route = createFileRoute("/inbox")({
  head: () => ({
    meta: [
      { title: "Central de operações — Vértice" },
      { name: "description", content: "Indicadores, saúde operacional e fila priorizada das automações Vértice." },
      { property: "og:title", content: "Central de operações — Vértice" },
      { property: "og:description", content: "Indicadores, saúde operacional e fila priorizada das automações Vértice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OperationsPage,
});

const PERIOD_LABEL: Record<OverviewPeriod, string> = {
  today: "Comparado às 24 horas anteriores",
  "7d": "Comparado aos 7 dias anteriores",
  "30d": "Comparado aos 30 dias anteriores",
};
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
    <OpaqueSurface className="col-span-12 flex flex-col gap-2 p-4 sm:p-4 md:col-span-6 xl:col-span-3">
      <p className="text-xs font-medium text-vt-muted-text">{title}</p>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="vt-num text-[26px] font-semibold leading-none text-vt-graphite xl:text-[28px]">
            {value}
          </p>
          {sub && <p className="vt-num mt-1 text-[11px] text-vt-muted-text">{sub}</p>}
        </div>
        <Sparkline data={spark} />
      </div>
      {foot && <div className="border-t border-vt-border-subtle pt-2 text-[11px]">{foot}</div>}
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

export function OperationsPage() {
  const session = useOptionalSession();
  const perms = usePermissions();
  const canViewInbox = perms.can("inbox.view");
  const canViewBilling = perms.can("billing.view");
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";

  const [period, setPeriod] = useState<OverviewPeriod>("7d");
  const [mainTab, setMainTab] = useState<InboxMainTab>("queue");
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [slaSort, setSlaSort] = useState<SlaSortOrder>("default");
  const [activeApprovalId, setActiveApprovalId] = useState<string | null>(null);
  const [activeQuarantineId, setActiveQuarantineId] = useState<string | null>(null);
  const [activeReconcileId, setActiveReconcileId] = useState<string | null>(null);

  const {
    data: o,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["overview", period, activeOrgId],
    queryFn: () => getApiClient().getOperationsOverview(period),
    enabled: canViewInbox,
    placeholderData: (prev) => prev,
  });

  const sortedQueue = useMemo(() => {
    if (!o) return [];
    const base = filter === "all" ? o.queue : o.queue.filter((q) => q.kind === filter);
    if (slaSort === "default") return base;
    return [...base].sort((a, b) => {
      const diff = slaSortKey(a) - slaSortKey(b);
      return slaSort === "asc" ? diff : -diff;
    });
  }, [o, filter, slaSort]);

  if (!canViewInbox) {
    return (
      <AccessDeniedView
        areaLabel="Central de operações"
        requiredPermissions={["inbox.view"]}
      />
    );
  }

  const header = (
    <PageHeader
      title="Central de operações"
      description={`${PERIOD_LABEL[period]} · dados demonstrativos${isMockMode ? " · Modo Protótipo (Mocks Locais)" : ""}`}
      actions={
        <SegmentedControl
          ariaLabel="Período"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "today", label: "Hoje" },
            { value: "7d", label: "7 dias" },
            { value: "30d", label: "30 dias" },
          ]}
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
              <span className="text-vt-muted-text">
                Estimativa simulada (12 min/execução).
              </span>
              {canViewBilling && (
                <Link
                  to="/billing"
                  data-testid="inbox-billing-link"
                  className="font-semibold text-vt-orange-deep hover:underline"
                >
                  Ver consumo e plano →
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
          <OpaqueSurface variant="table" data-testid="inbox-operational-queue" className="col-span-12">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vt-border-subtle px-6 py-3.5">
              <h2 className="text-base font-semibold">Fila operacional priorizada</h2>
              <SegmentedControl
                ariaLabel="Filtrar fila"
                value={filter}
                onChange={setFilter}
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
            {sortedQueue.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="Nada aguardando você"
                description="Quando uma automação pedir intervenção, ela aparece aqui."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[940px] text-sm">
                  <thead className="text-left text-xs text-vt-muted-text">
                    <tr className="h-10">
                      <th className="px-6 font-medium">Item</th>
                      <th className="font-medium">Tipo</th>
                      <th className="font-medium">Modo</th>
                      <th className="font-medium">Status</th>
                      <th className="font-medium">
                        <button
                          type="button"
                          data-testid="inbox-sla-sort-btn"
                          onClick={toggleSlaSort}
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
                      </th>
                      <th className="pr-4 text-right font-medium">Impacto</th>
                      <th className="px-6 text-right font-medium">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedQueue.map((q) => (
                      <QueueRow
                        key={q.id}
                        q={q}
                        isPrimaryCta={q.id === firstReconciliationId}
                        onOpenApproval={() => setActiveApprovalId(q.ref_id)}
                        onOpenQuarantine={() => setActiveQuarantineId(q.ref_id)}
                        onOpenReconcile={() => setActiveReconcileId(q.ref_id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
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

function QueueRow({
  q,
  isPrimaryCta,
  onOpenApproval,
  onOpenQuarantine,
  onOpenReconcile,
}: {
  q: OperationalQueueItem;
  isPrimaryCta: boolean;
  onOpenApproval: () => void;
  onOpenQuarantine: () => void;
  onOpenReconcile: () => void;
}) {
  const Icon =
    q.kind === "approval" ? ClipboardCheck : q.kind === "quarantine" ? ShieldAlert : Scale;
  return (
    <tr
      data-testid={`inbox-queue-row-${q.ref_id}`}
      className="h-14 border-t border-vt-border-subtle bg-vt-surface transition-colors hover:bg-vt-surface-subtle/60"
    >
      <td className="px-6 py-2.5">
        <p className="font-semibold text-vt-graphite">{q.title}</p>
        <p className="text-xs text-vt-muted-text">
          <span className="font-mono">{q.workflow_code}</span> ·{" "}
          <Link to="/runs/$id" params={{ id: q.run_id }} className="font-mono hover:text-vt-orange-deep">
            {q.run_id}
          </Link>
        </p>
      </td>
      <td>
        <span className="inline-flex items-center gap-1.5 text-xs">
          <Icon className="size-3.5 text-vt-muted-text" />
          {KIND_LABEL[q.kind]}
        </span>
      </td>
      <td>
        <StatusBadge kind="mode" value={q.mode} />
      </td>
      <td>
        <StatusBadge kind="run" value={q.run_status} />
      </td>
      <td className="vt-num whitespace-nowrap pr-3 text-xs">
        {q.due_at ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-medium",
              q.sla_near
                ? "bg-vt-warning-bg font-semibold text-vt-warning"
                : "bg-vt-surface-subtle text-vt-graphite",
            )}
          >
            <Clock aria-hidden className="size-3" />
            {formatDateTime(q.due_at)}
          </span>
        ) : q.kind === "reconciliation" ? (
          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-reconciliation-bg px-2 py-0.5 font-semibold text-vt-reconciliation">
            Imediato
          </span>
        ) : (
          <span className="text-vt-muted-text">Sem prazo SLA</span>
        )}
      </td>
      <td className="vt-num pr-4 text-right font-semibold">{formatDecimalBRL(q.amount_decimal)}</td>
      <td className="whitespace-nowrap px-6 text-right [&_button]:whitespace-nowrap">
        {q.kind === "reconciliation" ? (
          <VtButton size="sm" variant={isPrimaryCta ? "primary" : "secondary"} onClick={onOpenReconcile}>
            <Scale className="size-4" />
            Reconciliar efeito
          </VtButton>
        ) : q.kind === "approval" ? (
          <VtButton size="sm" variant="secondary" onClick={onOpenApproval}>
            <ClipboardCheck className="size-4" />
            Revisar lote
          </VtButton>
        ) : (
          <VtButton size="sm" variant="secondary" onClick={onOpenQuarantine}>
            <ShieldAlert className="size-4" />
            Tratar quarentena
          </VtButton>
        )}
      </td>
    </tr>
  );
}
