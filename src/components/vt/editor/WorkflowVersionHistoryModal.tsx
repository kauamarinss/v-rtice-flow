import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  FlaskConical,
  History,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { useActiveOrgId } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { VtModal } from "@/components/vt/VtModal";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  AgentSummary,
  ConnectorConnection,
  ConnectorDefinition,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";
import { generateFlowSopMarkdown } from "./nodeCatalog";

export interface WorkflowVersionHistoryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workflow: WorkflowDetail;
  draftName: string;
  draftDescription: string;
  draftGraph: WorkflowGraph;
  baseRevision: number;
  hasUnsavedChanges: boolean;
  isRestoring: boolean;
  connections: readonly ConnectorConnection[];
  connectors: readonly ConnectorDefinition[];
  agents: readonly AgentSummary[];
  onRestoreVersion: (revision: number) => void;
}

function formatDateTimePtBr(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function WorkflowVersionHistoryModal({
  open,
  onOpenChange,
  workflow,
  draftName,
  draftDescription,
  draftGraph,
  baseRevision,
  hasUnsavedChanges,
  isRestoring,
  connections,
  connectors,
  agents,
  onRestoreVersion,
}: WorkflowVersionHistoryModalProps) {
  const activeOrgId = useActiveOrgId();
  const [tab, setTab] = useState<"history" | "sop">("history");
  const [copied, setCopied] = useState(false);
  const [expandedRevision, setExpandedRevision] = useState<number | null>(null);
  const [paginationState, setPaginationState] = useState<{
    workflowId: string;
    history: Array<string | undefined>;
  }>({ workflowId: workflow.id, history: [undefined] });

  const cursorHistory =
    paginationState.workflowId === workflow.id ? paginationState.history : [undefined];
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const pageParams = useMemo(
    () => ({
      limit: 25,
      ...(currentCursor ? { cursor: currentCursor } : {}),
    }),
    [currentCursor],
  );

  const {
    data: versionsPage,
    isLoading: isLoadingVersions,
    isError: isVersionsError,
  } = useQuery({
    queryKey: queryKeys.workflows.versions(activeOrgId, workflow.id, pageParams),
    queryFn: () => getApiClient().listWorkflowVersions(workflow.id, pageParams),
    enabled: open && tab === "history" && activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const { data: expandedVersionDetail, isLoading: isLoadingExpandedVersion } = useQuery({
    queryKey: queryKeys.workflows.version(activeOrgId, workflow.id, expandedRevision),
    queryFn: () => getApiClient().getWorkflowVersion(workflow.id, expandedRevision!),
    enabled: open && tab === "history" && activeOrgId !== null && expandedRevision !== null,
  });

  const versions = useMemo(() => versionsPage?.items ?? [], [versionsPage?.items]);
  const totalVersions = versionsPage?.total ?? versions.length;
  const nextCursor = versionsPage?.next_cursor ?? null;

  const sopMarkdown = useMemo(
    () =>
      generateFlowSopMarkdown({
        workflow,
        draftName,
        draftDescription,
        draftGraph,
        revision: baseRevision,
        connections,
        connectors,
        agents,
      }),
    [
      workflow,
      draftName,
      draftDescription,
      draftGraph,
      baseRevision,
      connections,
      connectors,
      agents,
    ],
  );

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(sopMarkdown);
      setCopied(true);
      toast.success("POP em Markdown copiado para a área de transferência.");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível acessar a área de transferência neste navegador.");
    }
  };

  const handleDownloadSop = () => {
    const blob = new Blob([sopMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `POP-${workflow.code}-r${baseRevision}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Arquivo POP-${workflow.code}-r${baseRevision}.md baixado.`);
  };

  return (
    <VtModal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      testId="workflow-versions-modal"
      closeAriaLabel="Fechar modal de versões e POP"
      headerEyebrow={
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold text-vt-muted-text">
            {workflow.code} · revisão atual r{baseRevision}
          </span>
          <StatusBadge kind="workflow" value={workflow.status} />
        </div>
      }
      title="Histórico de Versões & POP Operacional"
      description="Restaure revisões anteriores com proteção otimista ou exporte o Procedimento Operacional Padrão (Flow-to-SOP)."
      headerExtra={
        <div className="border-b border-vt-border-subtle bg-vt-surface px-6 py-3.5">
          <SegmentedControl
            ariaLabel="Alternar entre Histórico de Revisões e POP Operacional"
            value={tab}
            onChange={setTab}
            className="w-full"
            options={[
              {
                value: "history",
                label: "Histórico de Revisões",
                ...(totalVersions > 0 ? { badge: totalVersions } : {}),
                icon: History,
              },
              {
                value: "sop",
                label: "POP Operacional (Flow-to-SOP)",
                icon: FileText,
              },
            ]}
          />
        </div>
      }
    >
      {isMockMode && (
        <div className="mb-4 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3.5 py-2.5 text-xs text-vt-warning">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <FlaskConical aria-hidden className="size-3.5 shrink-0" />
            Modo Protótipo (Mocks Locais) — histórico persistido localmente em localStorage; POP
            gerado deterministicamente no cliente.
          </span>
        </div>
      )}

      {tab === "history" ? (
        <div data-testid="versions-history-tab" className="space-y-3">
          {hasUnsavedChanges && (
            <p className="rounded-inner-card border border-vt-warning/35 bg-vt-warning-bg/70 px-3.5 py-2.5 text-xs text-vt-warning">
              Atenção: existem alterações não salvas no canvas. Restaurar uma revisão anterior
              substituirá o rascunho atual gerando a revisão r{baseRevision + 1}.
            </p>
          )}

          {isLoadingVersions && versions.length === 0 ? (
            <p className="text-sm text-vt-muted-text">Carregando histórico de revisões…</p>
          ) : isVersionsError ? (
            <p className="text-sm text-vt-danger">
              Não foi possível carregar o histórico de revisões desta automação.
            </p>
          ) : versions.length === 0 ? (
            <p className="text-sm text-vt-muted-text">
              Nenhuma revisão registrada para esta automação.
            </p>
          ) : (
            <>
              <ol className="space-y-2.5">
                {versions.map((ver) => {
                  const isLatest = ver.revision === baseRevision;
                  const isExpanded = expandedRevision === ver.revision;

                  return (
                    <li
                      key={ver.revision}
                      data-testid={`version-record-r${ver.revision}`}
                      className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="vt-num rounded-pill bg-vt-surface px-2 py-0.5 font-mono text-xs font-bold text-vt-graphite">
                              r{ver.revision}
                            </span>
                            <StatusBadge kind="workflow" value={ver.status} />
                            {isLatest && (
                              <span className="rounded-pill bg-vt-orange-mist px-2 py-0.5 text-[11px] font-semibold text-vt-orange-deep">
                                Revisão atual
                              </span>
                            )}
                            <span className="vt-num text-[11px] text-vt-muted-text">
                              {formatDateTimePtBr(ver.saved_at)}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-vt-graphite">{ver.summary}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <VtButton
                            size="sm"
                            variant="ghost"
                            data-testid={`inspect-version-r${ver.revision}`}
                            onClick={() =>
                              setExpandedRevision((prev) =>
                                prev === ver.revision ? null : ver.revision,
                              )
                            }
                          >
                            {isExpanded ? (
                              <ChevronUp aria-hidden className="size-3.5" />
                            ) : (
                              <ChevronDown aria-hidden className="size-3.5" />
                            )}
                            {isExpanded ? "Ocultar grafo" : "Ver etapas"}
                          </VtButton>

                          <VtButton
                            size="sm"
                            variant="secondary"
                            disabled={isRestoring || (isLatest && !hasUnsavedChanges)}
                            data-testid={`restore-version-r${ver.revision}`}
                            onClick={() => onRestoreVersion(ver.revision)}
                          >
                            <RotateCcw aria-hidden className="size-3.5" />
                            Restaurar como novo rascunho
                          </VtButton>
                        </div>
                      </div>

                      {isExpanded && (
                        <div
                          data-testid={`version-detail-r${ver.revision}`}
                          className="mt-3 rounded-[10px] border border-vt-border-subtle bg-vt-surface px-3.5 py-2.5 text-xs"
                        >
                          {isLoadingExpandedVersion || !expandedVersionDetail ? (
                            <p className="text-vt-muted-text">Carregando etapas da revisão…</p>
                          ) : (
                            <div className="space-y-1.5">
                              <p className="vt-num font-semibold text-vt-graphite">
                                {expandedVersionDetail.graph.nodes.length} etapa(s) ·{" "}
                                {expandedVersionDetail.graph.edges.length} conexão(ões)
                              </p>
                              <ul className="flex flex-wrap gap-1.5">
                                {expandedVersionDetail.graph.nodes.map((node) => (
                                  <li
                                    key={node.id}
                                    className="rounded-md border border-vt-border-subtle bg-vt-surface-subtle px-2 py-0.5 text-[11px] text-vt-graphite"
                                  >
                                    {node.label}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              {(cursorHistory.length > 1 || Boolean(nextCursor)) && (
                <CursorPaginationBar
                  shownCount={versions.length}
                  totalCount={totalVersions}
                  hasPrev={cursorHistory.length > 1}
                  hasNext={Boolean(nextCursor)}
                  onPrev={() =>
                    setPaginationState({
                      workflowId: workflow.id,
                      history: cursorHistory.slice(0, -1),
                    })
                  }
                  onNext={() => {
                    if (!nextCursor) return;
                    setPaginationState({
                      workflowId: workflow.id,
                      history: [...cursorHistory, nextCursor],
                    });
                  }}
                  itemLabel="revisões"
                  testId="workflow-versions-pagination"
                />
              )}
            </>
          )}
        </div>
      ) : (
        <div data-testid="sop-preview-tab" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-vt-muted-text">
              Gerado a partir do rascunho atual ({draftGraph.nodes.length} etapas,{" "}
              {draftGraph.edges.length} conexões).
            </p>
            <div className="flex items-center gap-2">
              <VtButton size="sm" variant="secondary" onClick={() => void handleCopyMarkdown()}>
                {copied ? (
                  <>
                    <Check aria-hidden className="size-3.5 text-vt-success" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy aria-hidden className="size-3.5" />
                    Copiar Markdown
                  </>
                )}
              </VtButton>
              <VtButton size="sm" variant="primary" onClick={handleDownloadSop}>
                <Download aria-hidden className="size-3.5" />
                Baixar POP (.md)
              </VtButton>
            </div>
          </div>

          <pre
            data-testid="sop-markdown-output"
            className="max-h-[380px] overflow-auto whitespace-pre-wrap rounded-inner-card border border-vt-border bg-vt-surface-subtle p-4 font-mono text-xs leading-relaxed text-vt-graphite"
          >
            {sopMarkdown}
          </pre>
        </div>
      )}
    </VtModal>
  );
}
