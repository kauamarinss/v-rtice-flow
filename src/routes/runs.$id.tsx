import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, ClipboardCheck, KeyRound, Scale, ShieldAlert } from "lucide-react";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { QuarantineDrawer } from "@/components/vt/ops/QuarantineDrawer";
import { ReconciliationModal } from "@/components/vt/ops/ReconciliationModal";
import { formatDateTime, formatDecimalBRL } from "@/lib/format";
import { VerticeApiError } from "@/types/verticeApi";

export const Route = createFileRoute("/runs/$id")({
  head: () => ({
    meta: [
      { title: "Detalhe da execução — Vértice" },
      { name: "description", content: "Linha do tempo e reconciliação de uma execução." },
      { property: "og:title", content: "Detalhe da execução — Vértice" },
      { property: "og:description", content: "Linha do tempo e reconciliação de uma execução." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RunDetailPage,
});

function RunDetailPage() {
  const { id } = Route.useParams();
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [quarantineOpen, setQuarantineOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);

  const { data: run, isLoading, error } = useQuery({
    queryKey: ["run", id],
    queryFn: () => getApiClient().getRun(id),
  });

  const { data: externalOp } = useQuery({
    queryKey: ["external-op-run", id],
    queryFn: async () => {
      try {
        return await getApiClient().getExternalOp(id);
      } catch (err) {
        if (err instanceof VerticeApiError && err.code === "NOT_FOUND") return null;
        throw err;
      }
    },
  });

  const { data: overview } = useQuery({
    queryKey: ["overview", "7d"],
    queryFn: () => getApiClient().getOperationsOverview("7d"),
  });

  if (isLoading) return <p className="text-sm text-vt-muted-text">Carregando…</p>;
  if (error || !run) return <p className="text-sm text-vt-danger">Execução não encontrada.</p>;

  const pendingApprovalQueue = overview?.queue.find(
    (q) => q.run_id === run.id && q.kind === "approval",
  );
  const pendingQuarantineQueue = overview?.queue.find(
    (q) => q.run_id === run.id && q.kind === "quarantine",
  );

  return (
    <>
      <Link
        to="/runs"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-vt-muted-text hover:text-vt-graphite"
      >
        <ArrowLeft className="size-4" /> Execuções
      </Link>
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-vt-muted-text">
            {run.id} · {run.workflow_code}
          </span>
          <StatusBadge kind="mode" value={run.mode} />
          <StatusBadge kind="run" value={run.status} />
        </div>
        <h1 className="text-[28px] font-bold leading-tight tracking-h1">{run.workflow_name}</h1>
        <p className="mt-1 text-sm text-vt-muted-text">
          {run.reference} · <span className="vt-num font-semibold text-vt-graphite">{formatDecimalBRL(run.amount_decimal)}</span>
        </p>
      </div>

      {run.status === "requires_reconciliation" && (
        <OpaqueSurface className="mb-6 overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-vt-reconciliation/20 bg-vt-reconciliation-bg px-6 py-4 text-vt-reconciliation">
            <div className="flex items-start gap-3">
              <Scale aria-hidden className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-xs font-bold uppercase tracking-caps">
                  Requer reconciliação · Política Zero Retry Cego
                </p>
                <p className="mt-0.5 text-sm font-semibold text-vt-graphite">
                  {externalOp?.operation_label ?? "Efeito externo sem confirmação de commit"}
                </p>
              </div>
            </div>
            <VtButton variant="primary" size="sm" onClick={() => setReconcileOpen(true)}>
              <Scale className="size-4" />
              Reconciliar efeito
            </VtButton>
          </div>
          <div className="space-y-3 p-6 text-sm">
            <p className="text-vt-muted-text">
              {externalOp?.failure_reason ??
                "Não há confirmação de efetivação no sistema externo. Reenvios automáticos ou às cegas são bloqueados para evitar duplicidade."}
              {isMockMode ? " (Simulação visual de interface · Modo Protótipo)." : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2 rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2 text-xs">
              <KeyRound aria-hidden className="size-3.5 text-vt-reconciliation" />
              <span className="text-vt-muted-text">idempotency_key:</span>
              <code className="font-mono font-semibold text-vt-graphite">
                {externalOp?.idempotency_key ?? run.idempotency_key}
              </code>
            </div>
          </div>
        </OpaqueSurface>
      )}

      {externalOp && externalOp.status !== "uncertain" && (
        <OpaqueSurface className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-vt-graphite">
              Trilha de reconciliação externa ({externalOp.status})
            </p>
            {externalOp.remote_ref && (
              <span className="rounded-pill bg-vt-success-bg px-2.5 py-0.5 font-mono text-xs font-semibold text-vt-success">
                remote_ref: {externalOp.remote_ref}
              </span>
            )}
          </div>
          {externalOp.audit_log.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-vt-border-subtle pt-3 text-xs text-vt-muted-text">
              {externalOp.audit_log.map((entry, idx) => (
                <li key={idx} className="flex flex-wrap items-center gap-2">
                  <span className="vt-num">{formatDateTime(entry.at)}</span>
                  <span className="font-mono font-semibold text-vt-graphite">{entry.action}</span>
                  {entry.remote_ref && <span className="font-mono">({entry.remote_ref})</span>}
                  {entry.note && <span>— {entry.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </OpaqueSurface>
      )}

      {pendingApprovalQueue && (
        <OpaqueSurface className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-vt-graphite">{pendingApprovalQueue.title}</p>
            <p className="mt-0.5 text-xs text-vt-muted-text">{pendingApprovalQueue.detail}</p>
          </div>
          <VtButton
            size="sm"
            variant={run.status === "requires_reconciliation" ? "secondary" : "primary"}
            onClick={() => setApprovalOpen(true)}
          >
            <ClipboardCheck className="size-4" />
            Revisar lote
          </VtButton>
        </OpaqueSurface>
      )}

      {pendingQuarantineQueue && (
        <OpaqueSurface className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-vt-graphite">{pendingQuarantineQueue.title}</p>
            <p className="mt-0.5 text-xs text-vt-muted-text">{pendingQuarantineQueue.detail}</p>
          </div>
          <VtButton size="sm" variant="secondary" onClick={() => setQuarantineOpen(true)}>
            <ShieldAlert className="size-4" />
            Tratar quarentena
          </VtButton>
        </OpaqueSurface>
      )}

      <OpaqueSurface variant="table">
        <ol className="divide-y divide-vt-border-subtle">
          {run.steps.length === 0 && (
            <li className="px-6 py-6 text-sm text-vt-muted-text">Sem etapas registradas ainda.</li>
          )}
          {run.steps.map((s) => (
            <li key={s.node_id} className="flex flex-wrap items-center gap-4 px-6 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-vt-graphite">{s.label}</p>
                {s.output_summary && (
                  <p className="mt-0.5 text-xs text-vt-muted-text">{s.output_summary}</p>
                )}
              </div>
              <span className="vt-num text-xs text-vt-muted-text">{formatDateTime(s.started_at)}</span>
              <StatusBadge kind="run" value={s.status} />
            </li>
          ))}
        </ol>
        <p className="border-t border-vt-border-subtle px-6 py-3 font-mono text-[11px] text-vt-muted-text">
          idempotency_key: {run.idempotency_key}
        </p>
      </OpaqueSurface>

      <BatchApprovalDrawer
        approvalId={pendingApprovalQueue?.ref_id ?? null}
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
      />

      <QuarantineDrawer
        quarantineId={pendingQuarantineQueue?.ref_id ?? null}
        open={quarantineOpen}
        onOpenChange={setQuarantineOpen}
      />

      <ReconciliationModal
        externalOpOrRunId={externalOp?.id ?? id}
        open={reconcileOpen}
        onOpenChange={setReconcileOpen}
      />
    </>
  );
}
