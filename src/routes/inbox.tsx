import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Check, Inbox, X } from "lucide-react";
import { toast } from "sonner";
import { getApiClient } from "@/services/apiClient";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { formatDateTime, formatDecimalBRL } from "@/lib/format";
import type { Approval, ApprovalStatus } from "@/types/verticeApi";

export const Route = createFileRoute("/inbox")({
  head: () => ({
    meta: [
      { title: "Caixa de entrada — Vértice" },
      { name: "description", content: "Aprovações pendentes das automações Vértice." },
      { property: "og:title", content: "Caixa de entrada — Vértice" },
      { property: "og:description", content: "Aprovações pendentes das automações Vértice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InboxPage,
});

const LABEL: Record<ApprovalStatus, string> = {
  pending: "Pendente", approved: "Aprovado", rejected: "Rejeitado", expired: "Expirado", cancelled: "Cancelado",
};

function InboxPage() {
  const [tab, setTab] = useState<"pending" | "all">("pending");
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ["approvals"], queryFn: () => getApiClient().listApprovals() });
  const decide = useMutation({
    mutationFn: (v: { a: Approval; decision: "approved" | "rejected" }) =>
      getApiClient().decideApproval(v.a.id, { decision: v.decision, expected_revision: v.a.revision }),
    onSuccess: (a) => {
      toast.success(a.status === "approved" ? "Aprovado (simulação local)" : "Rejeitado (simulação local)");
      void qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const pending = data.filter((a) => a.status === "pending");
  const list = tab === "pending" ? pending : data;

  return (
    <>
      <PageHeader
        title="Caixa de entrada"
        description="Decisões humanas solicitadas pelas automações."
        actions={
          <SegmentedControl
            ariaLabel="Filtrar aprovações"
            value={tab}
            onChange={setTab}
            options={[{ value: "pending", label: "Pendentes", badge: pending.length }, { value: "all", label: "Todas" }]}
          />
        }
      />
      <OpaqueSurface variant="table">
        {isLoading ? (
          <p className="p-6 text-sm text-vt-muted-text">Carregando…</p>
        ) : list.length === 0 ? (
          <EmptyState icon={Inbox} title="Nada aguardando você" description="Quando um fluxo pedir aprovação, ela aparece aqui." />
        ) : (
          <ul className="divide-y divide-vt-border-subtle">
            {list.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-4 px-6 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-vt-muted-text">
                    <span className="font-mono">{a.workflow_code}</span>·
                    <Link to="/runs/$id" params={{ id: a.run_id }} className="font-mono hover:text-vt-orange-deep">{a.run_id}</Link>·
                    <span>{LABEL[a.status]}</span>
                  </div>
                  <p className="mt-0.5 font-semibold text-vt-graphite">{a.title}</p>
                  <p className="text-sm text-vt-muted-text">{a.reason}</p>
                </div>
                <div className="text-right">
                  <p className="vt-num font-semibold text-vt-graphite">{formatDecimalBRL(a.amount_decimal)}</p>
                  <p className="vt-num text-xs text-vt-muted-text">SLA {formatDateTime(a.sla_due_at)}</p>
                </div>
                {a.status === "pending" && (
                  <div className="flex gap-2">
                    <VtButton size="sm" onClick={() => decide.mutate({ a, decision: "rejected" })} disabled={decide.isPending}>
                      <X className="size-4" /> Rejeitar
                    </VtButton>
                    <VtButton size="sm" variant="primary" onClick={() => decide.mutate({ a, decision: "approved" })} disabled={decide.isPending}>
                      <Check className="size-4" /> Aprovar
                    </VtButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </OpaqueSurface>
    </>
  );
}
