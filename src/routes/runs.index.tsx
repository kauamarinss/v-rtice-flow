import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Activity } from "lucide-react";
import { getApiClient } from "@/services/apiClient";
import { OpaqueSurface, SegmentedControl } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { formatDateTime, formatDecimalBRL } from "@/lib/format";
import type { RunMode } from "@/types/verticeApi";

export const Route = createFileRoute("/runs/")({
  head: () => ({
    meta: [
      { title: "Execuções — Vértice" },
      { name: "description", content: "Histórico de execuções em simulação, sombra e produção." },
      { property: "og:title", content: "Execuções — Vértice" },
      { property: "og:description", content: "Histórico de execuções em simulação, sombra e produção." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RunsPage,
});

function RunsPage() {
  const [mode, setMode] = useState<"all" | RunMode>("all");
  const { data = [], isLoading } = useQuery({
    queryKey: ["runs", mode],
    queryFn: () => getApiClient().listRuns(mode === "all" ? {} : { mode }),
  });
  return (
    <>
      <PageHeader
        title="Execuções"
        description="Acompanhe cada execução e seus desfechos."
        actions={
          <SegmentedControl
            ariaLabel="Filtrar por modo"
            value={mode}
            onChange={setMode}
            options={[
              { value: "all", label: "Todas" },
              { value: "simulation", label: "Simulação" },
              { value: "shadow", label: "Modo sombra" },
              { value: "production", label: "Produção" },
            ]}
          />
        }
      />
      <OpaqueSurface variant="table">
        {isLoading ? (
          <p className="p-6 text-sm text-vt-muted-text">Carregando…</p>
        ) : data.length === 0 ? (
          <EmptyState icon={Activity} title="Nenhuma execução neste modo" />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
              <tr>
                <th className="px-6 py-3 font-semibold">Execução</th>
                <th className="px-4 py-3 font-semibold">Fluxo</th>
                <th className="px-4 py-3 font-semibold">Modo</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Valor</th>
                <th className="px-6 py-3 text-right font-semibold">Início</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-vt-border-subtle">
              {data.map((r) => (
                <tr key={r.id} className="hover:bg-vt-surface-subtle">
                  <td className="px-6 py-4">
                    <Link to="/runs/$id" params={{ id: r.id }} className="font-mono text-xs font-medium hover:text-vt-orange-deep">{r.id}</Link>
                    <p className="text-xs text-vt-muted-text">{r.reference}</p>
                  </td>
                  <td className="px-4 py-4 font-mono text-xs">{r.workflow_code}</td>
                  <td className="px-4 py-4"><StatusBadge kind="mode" value={r.mode} /></td>
                  <td className="px-4 py-4"><StatusBadge kind="run" value={r.status} /></td>
                  <td className="vt-num px-4 py-4 text-right">{formatDecimalBRL(r.amount_decimal)}</td>
                  <td className="vt-num px-6 py-4 text-right text-vt-muted-text">{formatDateTime(r.started_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </OpaqueSurface>
    </>
  );
}
