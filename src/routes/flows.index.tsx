import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Workflow } from "lucide-react";
import { getApiClient } from "@/services/apiClient";
import { OpaqueSurface } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/flows/")({
  head: () => ({
    meta: [
      { title: "Automações — Vértice" },
      { name: "description", content: "Automações híbridas desenhadas na Vértice." },
      { property: "og:title", content: "Automações — Vértice" },
      { property: "og:description", content: "Automações híbridas desenhadas na Vértice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FlowsPage,
});

function FlowsPage() {
  const { data = [], isLoading } = useQuery({ queryKey: ["workflows"], queryFn: () => getApiClient().listWorkflows() });
  return (
    <>
      <PageHeader title="Automações" description="Automações com etapas determinísticas e agentes de IA." />
      <OpaqueSurface variant="table">
        {isLoading ? (
          <p className="p-6 text-sm text-vt-muted-text">Carregando…</p>
        ) : data.length === 0 ? (
          <EmptyState icon={Workflow} title="Nenhum fluxo ainda" />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
              <tr>
                <th className="px-6 py-3 font-semibold">Código</th>
                <th className="px-4 py-3 font-semibold">Nome</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Etapas</th>
                <th className="px-4 py-3 text-right font-semibold">Revisão</th>
                <th className="px-6 py-3 text-right font-semibold">Atualizado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-vt-border-subtle">
              {data.map((f) => (
                <tr key={f.id} className="transition-colors hover:bg-vt-surface-subtle">
                  <td className="px-6 py-4 font-mono text-xs">{f.code}</td>
                  <td className="px-4 py-4">
                    <Link to="/flows/$id" params={{ id: f.id }} className="font-semibold text-vt-graphite hover:text-vt-orange-deep">{f.name}</Link>
                    <p className="text-xs text-vt-muted-text">{f.owner}</p>
                  </td>
                  <td className="px-4 py-4"><StatusBadge kind="workflow" value={f.status} /></td>
                  <td className="vt-num px-4 py-4 text-right">{f.node_count}</td>
                  <td className="vt-num px-4 py-4 text-right">r{f.revision}</td>
                  <td className="vt-num px-6 py-4 text-right text-vt-muted-text">{formatDateTime(f.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </OpaqueSurface>
    </>
  );
}
