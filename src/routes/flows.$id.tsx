import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bot,
  CircleDot,
  Cog,
  Flag,
  FlaskConical,
  GitBranch,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { EmptyState } from "@/components/vt/EmptyState";
import { DEPARTMENT_LABELS, formatCentsBRL } from "@/lib/format";
import type { NodeKind } from "@/types/verticeApi";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/flows/$id")({
  head: () => ({
    meta: [
      { title: "Detalhe da automação — Vértice" },
      { name: "description", content: "Etapas, ramificações e pré-checagem da automação." },
      { property: "og:title", content: "Detalhe da automação — Vértice" },
      { property: "og:description", content: "Etapas, ramificações e pré-checagem da automação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FlowDetail,
});

const KIND: Record<NodeKind, { label: string; icon: LucideIcon; cls: string }> = {
  source: { label: "Entrada", icon: CircleDot, cls: "text-vt-info bg-vt-info-bg" },
  deterministic: { label: "Determinística", icon: Cog, cls: "text-vt-muted-text bg-vt-surface-hover" },
  ai_agent: { label: "Agente de IA", icon: Bot, cls: "text-vt-ai bg-vt-ai-bg" },
  decision: { label: "Decisão", icon: GitBranch, cls: "text-vt-graphite bg-vt-surface-hover" },
  approval: { label: "Aprovação", icon: UserCheck, cls: "text-vt-warning bg-vt-warning-bg" },
  action: { label: "Ação externa", icon: Zap, cls: "text-vt-orange-deep bg-vt-orange-mist" },
  terminal: { label: "Desfecho", icon: Flag, cls: "text-vt-success bg-vt-success-bg" },
};

function FlowDetail() {
  const { id } = Route.useParams();
  const { data: wf, isLoading, error } = useQuery({
    queryKey: ["workflow", id],
    queryFn: () => getApiClient().getWorkflow(id),
  });
  const validate = useMutation({ mutationFn: () => getApiClient().validateWorkflow(id) });

  if (isLoading) return <p className="text-sm text-vt-muted-text">Carregando…</p>;
  if (error || !wf) return <p className="text-sm text-vt-danger">Fluxo não encontrado.</p>;

  return (
    <>
      <Link
        to="/flows"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-vt-muted-text hover:text-vt-graphite"
      >
        <ArrowLeft className="size-4" /> Automações
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-vt-muted-text">
              {wf.code} · {wf.active_version ? `${wf.active_version} · ` : ""}r{wf.revision}
            </span>
            <StatusBadge kind="workflow" value={wf.status} />
            <span className="rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-medium text-vt-graphite">
              {DEPARTMENT_LABELS[wf.department]}
            </span>
          </div>
          <h1 className="text-[28px] font-bold leading-tight tracking-h1">{wf.name}</h1>
          <p className="mt-1 text-sm text-vt-muted-text">{wf.description}</p>
        </div>
        <VtButton variant="primary" onClick={() => validate.mutate()} disabled={validate.isPending}>
          <ShieldCheck className="size-4" /> Pré-checar estrutura
        </VtButton>
      </div>

      {wf.assistant_starter_prompt && (
        <OpaqueSurface className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-ai">
              <Sparkles aria-hidden className="size-3.5" />
              Briefing inicial — Assistente Vértice
            </span>
            {isMockMode && (
              <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                <FlaskConical aria-hidden className="size-3" />
                Simulação visual de interface
              </span>
            )}
          </div>
          <p className="mt-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 text-sm text-vt-graphite">
            “{wf.assistant_starter_prompt}”
          </p>
        </OpaqueSurface>
      )}

      {validate.data && (
        <OpaqueSurface className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-caps text-vt-warning">
            Pré-checagem estrutural simulada no cliente
          </p>
          <p className="mt-1 text-sm text-vt-graphite">
            {validate.data.valid
              ? "Nenhum erro estrutural encontrado"
              : "Foram encontrados erros estruturais"}{" "}
            · {validate.data.issues.length} apontamento(s). Isto não substitui a validação do servidor.
          </p>
          {validate.data.issues.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {validate.data.issues.map((i, k) => (
                <li
                  key={k}
                  className={i.severity === "error" ? "text-vt-danger" : "text-vt-warning"}
                >
                  • {i.message}
                </li>
              ))}
            </ul>
          )}
        </OpaqueSurface>
      )}

      <div className="grid gap-[18px] lg:grid-cols-[1fr_320px]">
        <OpaqueSurface variant="chart">
          <h2 className="mb-4 text-lg font-semibold tracking-h3">Etapas</h2>
          {wf.graph.nodes.length === 0 ? (
            <EmptyState
              icon={Workflow}
              title="Rascunho em branco"
              description="Este fluxo ainda não possui nós desenhados. Utilize o editor assistido para estruturar entradas, regras determinísticas e agentes de IA."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {wf.graph.nodes.map((node) => {
                const k = KIND[node.kind];
                return (
                  <div
                    key={node.id}
                    className="flex min-h-[76px] items-start gap-3 rounded-node border border-vt-border-subtle bg-vt-surface p-3 shadow-vt-xs"
                  >
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-[9px]",
                        k.cls,
                      )}
                    >
                      <k.icon aria-hidden className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{node.label}</p>
                      <p className="text-xs text-vt-muted-text">{k.label}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </OpaqueSurface>
        <OpaqueSurface>
          <h2 className="mb-3 text-lg font-semibold tracking-h3">Resumo</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-vt-muted-text">Departamento</dt>
              <dd className="text-right font-medium">{DEPARTMENT_LABELS[wf.department]}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-vt-muted-text">Responsável</dt>
              <dd className="text-right">{wf.owner}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-vt-muted-text">Versão ativa</dt>
              <dd className="vt-num font-mono text-xs font-semibold">
                {wf.active_version ?? `Não publicada (r${wf.revision})`}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-vt-muted-text">Nós determinísticos</dt>
              <dd className="vt-num">{wf.deterministic_node_count}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-vt-muted-text">Nós de IA</dt>
              <dd className="vt-num font-semibold text-vt-ai">{wf.ai_node_count}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-vt-muted-text">Conexões</dt>
              <dd className="vt-num">{wf.graph.edges.length}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-vt-muted-text">Teto por execução</dt>
              <dd className="vt-num">{formatCentsBRL(wf.budget_cap_cents)}</dd>
            </div>
          </dl>
          <Link
            to="/runs"
            className="mt-4 inline-block text-sm font-semibold text-vt-orange-deep hover:underline"
          >
            Ver execuções
          </Link>
        </OpaqueSurface>
      </div>
    </>
  );
}
