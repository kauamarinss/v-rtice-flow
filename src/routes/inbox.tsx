import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { AlertTriangle, ClipboardCheck, Inbox, Scale, ShieldAlert } from "lucide-react";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { useOptionalSession } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { ActivityHeatmap, DepartmentDonut, Gauge, Sparkline, VolumeChart } from "@/components/vt/ops/charts";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { QuarantineDrawer } from "@/components/vt/ops/QuarantineDrawer";
import { ReconciliationModal } from "@/components/vt/ops/ReconciliationModal";
import { formatCentsBRL, formatDateTime, formatDecimalBRL, formatTenths } from "@/lib/format";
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

type QueueFilter = "all" | QueueKind;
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
    <OpaqueSurface className="col-span-12 flex flex-col gap-3 md:col-span-6 xl:col-span-3">
      <p className="text-sm font-medium text-vt-muted-text">{title}</p>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="vt-num text-[30px] font-semibold leading-none text-vt-graphite xl:text-[32px]">{value}</p>
          {sub && <p className="vt-num mt-1.5 text-xs text-vt-muted-text">{sub}</p>}
        </div>
        <Sparkline data={spark} />
      </div>
      {foot && <div className="border-t border-vt-border-subtle pt-3 text-xs">{foot}</div>}
    </OpaqueSurface>
  );
}

function delta(cur: number, prev: number) {
  if (!prev) return "sem base anterior";
  const d = Math.round(((cur - prev) / prev) * 100);
  return `${d >= 0 ? "+" : ""}${d}% vs. anterior`;
}

export function OperationsPage() {
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";
  const [period, setPeriod] = useState<OverviewPeriod>("7d");
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [activeApprovalId, setActiveApprovalId] = useState<string | null>(null);
  const [activeQuarantineId, setActiveQuarantineId] = useState<string | null>(null);
  const [activeReconcileId, setActiveReconcileId] = useState<string | null>(null);

  const { data: o, isLoading } = useQuery({
    queryKey: ["overview", period, activeOrgId],
    queryFn: () => getApiClient().getOperationsOverview(period),
    placeholderData: (prev) => prev,
  });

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
  if (isLoading || !o) return <>{header}<p className="text-sm text-vt-muted-text">Carregando…</p></>;

  const counts = { approval: 0, quarantine: 0, reconciliation: 0 };
  o.queue.forEach((q) => counts[q.kind]++);
  const queue = filter === "all" ? o.queue : o.queue.filter((q) => q.kind === filter);
  const firstReconciliationId = queue.find((q) => q.kind === "reconciliation")?.id ?? null;

  return (
    <>
      {header}
      <div className="grid grid-cols-12 gap-4">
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
                Estimativa simulada (12 min/execução). Não é economia homologada.
              </span>
              <Link
                to="/billing"
                data-testid="inbox-billing-link"
                className="font-semibold text-vt-orange-deep hover:underline"
              >
                Ver consumo e plano →
              </Link>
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

        <OpaqueSurface variant="table" className="col-span-12">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vt-border-subtle px-6 py-4">
            <h2 className="text-base font-semibold">Fila operacional priorizada</h2>
            <SegmentedControl
              ariaLabel="Filtrar fila"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "Todas", badge: o.queue.length },
                { value: "approval", label: "Aprovações por alçada", badge: counts.approval },
                { value: "quarantine", label: "Quarentena de dados", badge: counts.quarantine },
                { value: "reconciliation", label: "Requer reconciliação", badge: counts.reconciliation },
              ]}
            />
          </div>
          {queue.length === 0 ? (
            <EmptyState
              icon={Inbox}
              title="Nada aguardando você"
              description="Quando uma automação pedir intervenção, ela aparece aqui."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="text-left text-xs text-vt-muted-text">
                  <tr className="h-10">
                    <th className="px-6 font-medium">Item</th>
                    <th className="font-medium">Tipo</th>
                    <th className="font-medium">Modo</th>
                    <th className="font-medium">Status</th>
                    <th className="pr-4 text-right font-medium">Impacto</th>
                    <th className="px-6 text-right font-medium">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((q) => (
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

function ChartTitle({ title, legend }: { title: string; legend?: [string, "solid" | "dashed" | "interventions"][] }) {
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
  const Icon = q.kind === "approval" ? ClipboardCheck : q.kind === "quarantine" ? ShieldAlert : Scale;
  return (
    <tr className="h-14 border-t border-vt-border-subtle bg-vt-surface transition-colors hover:bg-vt-surface-subtle/60">
      <td className="px-6 py-2.5">
        <p className="font-semibold text-vt-graphite">{q.title}</p>
        <p className="text-xs text-vt-muted-text">
          <span className="font-mono">{q.workflow_code}</span> ·{" "}
          <Link to="/runs/$id" params={{ id: q.run_id }} className="font-mono hover:text-vt-orange-deep">
            {q.run_id}
          </Link>
          {q.due_at && (
            <>
              {" "}
              · <span className={q.sla_near ? "font-semibold text-vt-warning" : ""}>SLA {formatDateTime(q.due_at)}</span>
            </>
          )}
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
