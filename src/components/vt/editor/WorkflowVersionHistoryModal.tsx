import * as Dialog from "@radix-ui/react-dialog";
import { useMemo, useState } from "react";
import { Check, Copy, Download, FileText, FlaskConical, History, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { isMockMode } from "@/services/apiClient";
import type {
  AgentEntity,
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
  agents: readonly AgentEntity[];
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
  const [tab, setTab] = useState<"history" | "sop">("history");
  const [copied, setCopied] = useState(false);

  const versions = useMemo(() => {
    const list = workflow.versions ?? [];
    return [...list].sort((a, b) => b.revision - a.revision);
  }, [workflow.versions]);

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
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="version-history-desc"
          data-testid="workflow-versions-modal"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(780px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho 100% opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-vt-muted-text">
                  {workflow.code} · revisão atual r{baseRevision}
                </span>
                <StatusBadge kind="workflow" value={workflow.status} />
              </div>
              <Dialog.Title className="mt-1 font-brand text-[21px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Histórico de Versões & POP Operacional
              </Dialog.Title>
              <Dialog.Description
                id="version-history-desc"
                className="mt-0.5 text-sm text-vt-muted-text"
              >
                Restaure revisões anteriores com proteção otimista ou exporte o Procedimento
                Operacional Padrão (Flow-to-SOP).
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de versões e POP">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Controle de abas */}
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
                  badge: versions.length,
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

          {/* Corpo 100% opaco */}
          <div className="flex-1 overflow-y-auto bg-vt-surface px-6 py-5">
            {isMockMode && (
              <div className="mb-4 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3.5 py-2.5 text-xs text-vt-warning">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <FlaskConical aria-hidden className="size-3.5 shrink-0" />
                  Modo Protótipo (Mocks Locais) — histórico persistido localmente em localStorage;
                  POP gerado deterministicamente no cliente.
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

                {versions.length === 0 ? (
                  <p className="text-sm text-vt-muted-text">
                    Nenhuma revisão registrada para esta automação.
                  </p>
                ) : (
                  <ol className="space-y-2.5">
                    {versions.map((ver, idx) => {
                      const prev = versions[idx + 1];
                      const nodeDelta = prev
                        ? ver.graph.nodes.length - prev.graph.nodes.length
                        : null;
                      const edgeDelta = prev
                        ? ver.graph.edges.length - prev.graph.edges.length
                        : null;
                      const isLatest = ver.revision === baseRevision;

                      return (
                        <li
                          key={ver.revision}
                          data-testid={`version-record-r${ver.revision}`}
                          className="flex flex-wrap items-start justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                        >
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
                            <p className="vt-num text-xs text-vt-muted-text">
                              {ver.graph.nodes.length} etapa(s) · {ver.graph.edges.length}{" "}
                              conexão(ões)
                              {nodeDelta !== null && (
                                <span className="ml-2 font-mono text-[11px]">
                                  (Δ etapas: {nodeDelta >= 0 ? `+${nodeDelta}` : nodeDelta} · Δ
                                  conexões:{" "}
                                  {edgeDelta !== null && edgeDelta >= 0
                                    ? `+${edgeDelta}`
                                    : edgeDelta}
                                  )
                                </span>
                              )}
                            </p>
                          </div>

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
                        </li>
                      );
                    })}
                  </ol>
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
                    <VtButton
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleCopyMarkdown()}
                    >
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
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
