import { Link } from "@tanstack/react-router";
import { ArrowUpRight, RotateCcw, Workflow } from "lucide-react";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { VtButton } from "@/components/vt/surfaces";
import { formatDateTime } from "@/lib/format";
import type { AgentLinkedWorkflow, AgentVersionSnapshot } from "@/types/verticeApi";

export interface AgentVersionsTabProps {
  currentRevision: number;
  versions: AgentVersionSnapshot[];
  totalVersions?: number;
  isLoading?: boolean;
  isError?: boolean;
  hasPrev?: boolean;
  hasNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  usedInWorkflows: AgentLinkedWorkflow[];
  isRestoring: boolean;
  onRestoreVersion: (version: number) => void;
}

export function AgentVersionsTab({
  currentRevision,
  versions,
  totalVersions,
  isLoading = false,
  isError = false,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  usedInWorkflows,
  isRestoring,
  onRestoreVersion,
}: AgentVersionsTabProps) {
  const displayTotal = totalVersions ?? versions.length;

  return (
    <div data-testid="studio-panel-versions" className="space-y-6">
      <section className="space-y-3">
        <div>
          <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
            Histórico de versões ({displayTotal})
          </h2>
          <p className="mt-0.5 text-xs text-vt-muted-text">
            Cada salvamento registra instruções e modelo em um snapshot auditável. Restaurar uma
            versão cria uma nova revisão (rN+1).
          </p>
        </div>

        {isLoading && versions.length === 0 ? (
          <p className="text-xs text-vt-muted-text">Carregando histórico de versões…</p>
        ) : isError ? (
          <p className="text-xs text-vt-danger">
            Não foi possível carregar o histórico de versões deste agente.
          </p>
        ) : versions.length === 0 ? (
          <p className="text-xs text-vt-muted-text">Nenhuma versão registrada para este agente.</p>
        ) : (
          <>
            <ol className="space-y-2.5">
              {versions.map((snap) => {
                const isCurrent = snap.version === currentRevision;
                return (
                  <li
                    key={snap.version}
                    data-testid={`agent-version-v${snap.version}`}
                    className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="vt-num rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 font-mono text-xs font-bold text-vt-graphite">
                            v{snap.version}
                          </span>
                          {isCurrent && (
                            <span className="rounded-pill bg-vt-success-bg px-2 py-0.5 text-[11px] font-semibold text-vt-success">
                              Atual
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-vt-muted-text">
                            {snap.model_id === "org_default"
                              ? "Padrão da organização"
                              : snap.model_id}
                          </span>
                          <span className="vt-num text-[11px] text-vt-muted-text">
                            · {formatDateTime(snap.created_at)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs font-medium text-vt-graphite">
                          {snap.summary}
                        </p>
                        <p className="mt-1 line-clamp-2 font-mono text-[11px] text-vt-muted-text">
                          {snap.instructions}
                        </p>
                      </div>

                      {!isCurrent && (
                        <VtButton
                          size="sm"
                          variant="secondary"
                          data-testid={`restore-version-btn-${snap.version}`}
                          disabled={isRestoring}
                          onClick={() => onRestoreVersion(snap.version)}
                        >
                          <RotateCcw aria-hidden className="size-3.5" />
                          Restaurar versão
                        </VtButton>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            {(hasPrev || hasNext) && onPrev && onNext && (
              <CursorPaginationBar
                shownCount={versions.length}
                totalCount={displayTotal}
                hasPrev={hasPrev}
                hasNext={hasNext}
                onPrev={onPrev}
                onNext={onNext}
                itemLabel="versões"
                testId="agent-versions-pagination"
              />
            )}
          </>
        )}
      </section>

      <section className="space-y-3 border-t border-vt-border-subtle pt-5">
        <h3 className="font-brand text-sm font-bold tracking-h3 text-vt-graphite">
          Automações onde este agente está em uso ({usedInWorkflows.length})
        </h3>
        {usedInWorkflows.length === 0 ? (
          <p className="text-xs text-vt-muted-text">
            Este agente ainda não está acoplado a nenhuma automação desta organização.
          </p>
        ) : (
          <ul className="space-y-2">
            {usedInWorkflows.map((wf) => (
              <li
                key={wf.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface px-4 py-3"
              >
                <div className="flex items-center gap-2.5">
                  <Workflow aria-hidden className="size-4 text-vt-muted-text" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-vt-muted-text">
                        {wf.code}
                      </span>
                      <span className="text-xs font-semibold text-vt-graphite">{wf.name}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge kind="workflow" value={wf.status} />
                  <Link
                    to="/flows/$id"
                    params={{ id: wf.id }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-vt-orange-deep hover:underline"
                  >
                    Abrir fluxo
                    <ArrowUpRight aria-hidden className="size-3.5" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
