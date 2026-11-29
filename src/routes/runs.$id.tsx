import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { getApiClient } from "@/services/apiClient";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { formatDateTime, formatDecimalBRL } from "@/lib/format";
import type { ReconcileAction } from "@/types/verticeApi";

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

const ACTIONS: { action: ReconcileAction; label: string }[] = [
  { action: "verify_remote", label: "Verificar no sistema remoto" },
  { action: "mark_already_committed", label: "Marcar como já efetivado" },
  { action: "authorize_single_retry", label: "Autorizar 1 nova tentativa" },
  { action: "abort", label: "Abortar" },
];

function RunDetailPage() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { data: run, isLoading, error } = useQuery({ queryKey: ["run", id], queryFn: () => getApiClient().getRun(id) });
  const reconcile = useMutation({
    mutationFn: (action: ReconcileAction) => getApiClient().reconcileRun(id, { action }),
    onSuccess: () => {
      toast.success("Ação registrada (simulação local)");
      void qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <p className="text-sm text-vt-muted-text">Carregando…</p>;
  if (error || !run) return <p className="text-sm text-vt-danger">Execução não encontrada.</p>;

  return (
    <>
      <Link to="/runs" className="mb-4 inline-flex items-center gap-1.5 text-sm text-vt-muted-text hover:text-vt-graphite">
        <ArrowLeft className="size-4" /> Execuções
      </Link>
      <div className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-vt-muted-text">{run.id} · {run.workflow_code}</span>
          <StatusBadge kind="mode" value={run.mode} />
          <StatusBadge kind="run" value={run.status} />
        </div>
        <h1 className="text-[28px] font-bold leading-tight tracking-h1">{run.workflow_name}</h1>
        <p className="mt-1 text-sm text-vt-muted-text">{run.reference} · <span className="vt-num">{formatDecimalBRL(run.amount_decimal)}</span></p>
      </div>

      {run.status === "requires_reconciliation" && (
        <OpaqueSurface className="mb-6">
          <p className="font-semibold text-vt-reconciliation">Esta execução precisa de reconciliação</p>
          <p className="mt-1 text-sm text-vt-muted-text">Não sabemos se a ação externa foi efetivada. Escolha como prosseguir (simulação visual de interface).</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {ACTIONS.map((a) => (
              <VtButton key={a.action} size="sm" variant={a.action === "abort" ? "destructive" : "secondary"} disabled={reconcile.isPending} onClick={() => reconcile.mutate(a.action)}>
                {a.label}
              </VtButton>
            ))}
          </div>
        </OpaqueSurface>
      )}

      <OpaqueSurface variant="table">
        <ol className="divide-y divide-vt-border-subtle">
          {run.steps.length === 0 && <li className="px-6 py-6 text-sm text-vt-muted-text">Sem etapas registradas ainda.</li>}
          {run.steps.map((s) => (
            <li key={s.node_id} className="flex items-center gap-4 px-6 py-3.5">
              <span className="flex-1 text-sm font-medium">{s.label}</span>
              <span className="vt-num text-xs text-vt-muted-text">{formatDateTime(s.started_at)}</span>
              <StatusBadge kind="run" value={s.status} />
            </li>
          ))}
        </ol>
        <p className="border-t border-vt-border-subtle px-6 py-3 font-mono text-[11px] text-vt-muted-text">idempotency_key: {run.idempotency_key}</p>
      </OpaqueSurface>
    </>
  );
}
