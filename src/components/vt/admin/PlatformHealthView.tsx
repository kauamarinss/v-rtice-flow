import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Scale,
  Server,
} from "lucide-react";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { formatCentsBRL, formatDateTime, formatTenths } from "@/lib/format";
import { ORGANIZATION_SEGMENT_LABELS } from "@/lib/tenant";
import type {
  GlobalReconciliationSummary,
  OrganizationAdminUsageRow,
  OrganizationSummary,
} from "@/types/verticeApi";

export interface PlatformHealthViewProps {
  organizations: readonly OrganizationSummary[];
  usageRows: readonly OrganizationAdminUsageRow[];
  openReconciliations: readonly GlobalReconciliationSummary[];
  onInspectReconciliation: (item: GlobalReconciliationSummary) => Promise<void>;
}

const nf = new Intl.NumberFormat("pt-BR");

const SIMULATED_WORKERS = [
  {
    id: "wrk-deterministic-01",
    name: "Workers Determinísticos (3-Way Match / Fiscal)",
    status: "Saudável (simulado)",
    queueDepth: 4,
    p95Ms: 280,
    saturationPct: 32,
  },
  {
    id: "wrk-ai-orchestrator-01",
    name: "Orquestrador de Agentes de IA (BYOK)",
    status: "Saudável (simulado)",
    queueDepth: 2,
    p95Ms: 1_940,
    saturationPct: 41,
  },
  {
    id: "wrk-external-egress-01",
    name: "Gateway de Escrita Externa (Idempotente)",
    status: "Atenção · 1 reconciliação aberta",
    queueDepth: 1,
    p95Ms: 820,
    saturationPct: 18,
  },
] as const;

export function PlatformHealthView({
  organizations,
  usageRows,
  openReconciliations,
  onInspectReconciliation,
}: PlatformHealthViewProps) {
  const usageByOrgId = new Map(usageRows.map((u) => [u.organization_id, u]));

  return (
    <div data-testid="admin-health-section" className="space-y-5">
      {/* Aviso explícito UI-HONESTY-01 */}
      <div
        role="note"
        data-testid="admin-health-honesty-banner"
        className="vt-surface-opaque flex items-start gap-3 rounded-card border border-dashed border-vt-warning bg-vt-warning-bg/75 px-5 py-3.5 text-xs text-vt-graphite"
      >
        <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
        <p className="leading-relaxed">
          <strong className="font-semibold">
            Telemetria simulada no cliente (UI-HONESTY-01):
          </strong>{" "}
          os indicadores de workers, filas e taxas de erro abaixo são derivados dos mocks locais no
          navegador (<span className="font-medium">Modo Protótipo</span>) e não representam
          monitoramento real de infraestrutura FastAPI/Kubernetes.
        </p>
      </div>

      {/* Saúde demonstrativa dos workers e filas */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {SIMULATED_WORKERS.map((worker) => (
          <OpaqueSurface key={worker.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
                  {worker.id.includes("ai") ? (
                    <Cpu aria-hidden className="size-4" />
                  ) : (
                    <Server aria-hidden className="size-4" />
                  )}
                </span>
                <div>
                  <p className="text-sm font-semibold text-vt-graphite">{worker.name}</p>
                  <p className="font-mono text-[11px] text-vt-muted-text">{worker.id}</p>
                </div>
              </div>
              <span className="rounded-pill border border-dashed border-vt-border bg-vt-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-vt-muted-text">
                Simulado
              </span>
            </div>

            <div className="vt-num grid grid-cols-3 gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3 text-xs">
              <div>
                <p className="text-[11px] text-vt-muted-text">Fila</p>
                <p className="mt-0.5 font-bold text-vt-graphite">{worker.queueDepth} jobs</p>
              </div>
              <div>
                <p className="text-[11px] text-vt-muted-text">Latência p95</p>
                <p className="mt-0.5 font-bold text-vt-graphite">
                  {nf.format(worker.p95Ms)} ms
                </p>
              </div>
              <div>
                <p className="text-[11px] text-vt-muted-text">Uso</p>
                <p className="mt-0.5 font-bold text-vt-graphite">{worker.saturationPct}%</p>
              </div>
            </div>

            <p className="text-xs font-medium text-vt-muted-text">{worker.status}</p>
          </OpaqueSurface>
        ))}
      </div>

      {/* Reconciliações pendentes cross-tenant */}
      <OpaqueSurface variant="table" data-testid="admin-global-reconciliations">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle px-6 py-4">
          <div className="flex items-center gap-2">
            <Scale aria-hidden className="size-4 text-vt-reconciliation" />
            <div>
              <h2 className="font-brand text-base font-bold text-vt-graphite">
                Reconciliações pendentes (visão cross-tenant)
              </h2>
              <p className="text-xs text-vt-muted-text">
                Apenas execuções em produção podem gerar efeito externo incerto; reconciliação
                exige verificação explícita (zero retry cego).
              </p>
            </div>
          </div>
          <span className="vt-num rounded-pill bg-vt-reconciliation-bg px-2.5 py-0.5 text-xs font-semibold text-vt-reconciliation">
            {openReconciliations.length} aberta(s)
          </span>
        </div>

        {openReconciliations.length === 0 ? (
          <div className="flex items-center gap-3 px-6 py-8 text-sm text-vt-muted-text">
            <CheckCircle2 aria-hidden className="size-5 text-vt-success" />
            Nenhuma reconciliação pendente entre as organizações monitoradas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-sm">
              <thead className="text-left text-xs text-vt-muted-text">
                <tr className="h-10 border-b border-vt-border-subtle">
                  <th className="px-6 font-medium">Organização</th>
                  <th className="px-3 font-medium">Execução / Fluxo</th>
                  <th className="px-3 font-medium">Sistema alvo</th>
                  <th className="px-3 text-right font-medium">Valor</th>
                  <th className="px-3 font-medium">Disparada em</th>
                  <th className="px-6 text-right font-medium">Ação</th>
                </tr>
              </thead>
              <tbody className="vt-num">
                {openReconciliations.map((item) => (
                  <tr
                    key={item.external_op_id}
                    className="border-t border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-subtle/60"
                  >
                    <td className="px-6 py-3.5 font-semibold text-vt-graphite">
                      {item.organization_name}
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="font-mono text-xs font-semibold text-vt-graphite">
                        {item.run_id} · {item.workflow_code}
                      </p>
                      <p className="mt-0.5 max-w-[300px] truncate text-xs text-vt-muted-text">
                        {item.failure_reason}
                      </p>
                    </td>
                    <td className="px-3 py-3.5 text-xs text-vt-graphite">
                      {item.target_system}
                    </td>
                    <td className="px-3 py-3.5 text-right font-semibold text-vt-graphite">
                      {formatCentsBRL(item.amount_cents)}
                    </td>
                    <td className="px-3 py-3.5 text-xs text-vt-muted-text">
                      {formatDateTime(item.dispatched_at)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <VtButton
                        size="sm"
                        variant="secondary"
                        onClick={() => void onInspectReconciliation(item)}
                      >
                        Abrir execução
                        <ArrowUpRight aria-hidden className="size-3.5" />
                      </VtButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </OpaqueSurface>

      {/* Taxas de erro e saúde por organização */}
      <OpaqueSurface variant="table" data-testid="admin-org-error-rates">
        <div className="flex items-center gap-2 border-b border-vt-border-subtle px-6 py-4">
          <Activity aria-hidden className="size-4 text-vt-muted-text" />
          <div>
            <h2 className="font-brand text-base font-bold text-vt-graphite">
              Saúde operacional e taxa de incidentes por organização
            </h2>
            <p className="text-xs text-vt-muted-text">
              Consolidado de execuções registradas, falhas/reconciliações e automações ativas por
              tenant.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-sm">
            <thead className="text-left text-xs text-vt-muted-text">
              <tr className="h-10 border-b border-vt-border-subtle">
                <th className="px-6 font-medium">Empresa</th>
                <th className="px-3 font-medium">Status</th>
                <th className="px-3 text-right font-medium">Automações ativas</th>
                <th className="px-3 text-right font-medium">Execuções (amostra)</th>
                <th className="px-3 text-right font-medium">Incidentes / falhas</th>
                <th className="px-3 text-right font-medium">Taxa de erro</th>
                <th className="px-6 text-right font-medium">Reconciliações</th>
              </tr>
            </thead>
            <tbody className="vt-num">
              {organizations.map((org) => {
                const row = usageByOrgId.get(org.id);
                const errorTenths = row?.error_rate_tenths ?? 0;
                return (
                  <tr
                    key={org.id}
                    className="h-12 border-t border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-subtle/60"
                  >
                    <td className="px-6">
                      <p className="font-semibold text-vt-graphite">{org.name}</p>
                      <p className="text-[11px] text-vt-muted-text">
                        {ORGANIZATION_SEGMENT_LABELS[org.segment]}
                      </p>
                    </td>
                    <td className="px-3">
                      <StatusBadge kind="organization_status" value={org.status} />
                    </td>
                    <td className="px-3 text-right text-vt-graphite">
                      {nf.format(row?.active_workflows ?? 0)}
                    </td>
                    <td className="px-3 text-right text-vt-graphite">
                      {nf.format(row?.total_runs ?? 0)}
                    </td>
                    <td className="px-3 text-right text-vt-graphite">
                      {nf.format(row?.failed_runs ?? 0)}
                    </td>
                    <td className="px-3 text-right font-semibold text-vt-graphite">
                      <span className={errorTenths >= 100 ? "text-vt-danger" : "text-vt-graphite"}>
                        {formatTenths(errorTenths)}%
                      </span>
                    </td>
                    <td className="px-6 text-right font-semibold text-vt-graphite">
                      {nf.format(row?.open_reconciliations ?? 0)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </OpaqueSurface>
    </div>
  );
}
