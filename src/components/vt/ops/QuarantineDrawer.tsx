import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FlaskConical,
  Lock,
  MoreHorizontal,
  RotateCcw,
  Server,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { DrawerResizeHandle, GlassPopover, VtButton } from "@/components/vt/surfaces";
import { VtDataTable, type VtDataTableColumn } from "@/components/vt/VtDataTable";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId } from "@/components/vt/session";
import { useIsCompactFooter } from "@/hooks/use-mobile";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { buildQuarantineCsv, formatCentsBRL, formatDateTime, formatDecimalBRL } from "@/lib/format";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { QuarantineRecord, QuarantineRow } from "@/types/verticeApi";

const nf = new Intl.NumberFormat("pt-BR");

export interface QuarantineDrawerProps {
  quarantineId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResolved?: (updated: QuarantineRecord) => void;
}

export function QuarantineDrawer({
  quarantineId,
  open,
  onOpenChange,
  onResolved,
}: QuarantineDrawerProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const perms = usePermissions();
  const isCompactFooter = useIsCompactFooter();
  const resizable = useResizableDrawer({ defaultWidth: 920, minWidth: 480, maxWidth: 1280 });
  const canResolveQuarantine = perms.can("quarantine.resolve");
  const justificationRef = useRef<HTMLTextAreaElement | null>(null);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);

  const {
    data: record,
    isLoading,
    error,
  } = useQuery({
    queryKey: queryKeys.runs.quarantine(activeOrgId, quarantineId),
    queryFn: () => getApiClient().getQuarantine(quarantineId ?? ""),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: open && activeOrgId !== null && Boolean(quarantineId),
  });

  const [justification, setJustification] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const hydratedRecordKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !record) {
      hydratedRecordKeyRef.current = null;
      return;
    }
    const nextKey = `${record.id}:${record.revision}`;
    if (hydratedRecordKeyRef.current === nextKey) return;
    hydratedRecordKeyRef.current = nextKey;
    setJustification("");
    setFormError(null);
  }, [open, record]);

  const resolveMutation = useMutation({
    mutationFn: ({ action, text }: { action: "release" | "discard"; text: string }) => {
      if (!record) throw new Error("Quarentena não carregada.");
      return getApiClient().resolveQuarantine(record.id, {
        action,
        justification: text,
        expected_revision: record.revision,
      });
    },
    onSuccess: (updated, variables) => {
      toast.success(
        variables.action === "release"
          ? `Linhas da Quarentena liberadas para reprocessamento${isMockMode ? " (simulação local)" : ""}`
          : `Linhas em Quarentena descartadas${isMockMode ? " (simulação local)" : ""}`,
      );
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.runs.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.settings.notifications(activeOrgId) });
      onResolved?.(updated);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setFormError(err.message);
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message);
    },
  });

  const handleExportCsv = () => {
    if (!record) return;
    const csvContent = buildQuarantineCsv(record);
    const blob = new Blob(["\uFEFF", csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `quarentena_${record.id}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    toast.success("CSV das linhas retidas exportado com proteção contra fórmulas");
  };

  const handleResolve = (action: "release" | "discard") => {
    if (!record || !canResolveQuarantine) return;
    const trimmed = justification.trim();
    if (!trimmed) {
      setFormError(
        action === "release"
          ? "Informe uma justificativa auditável confirmando a correção na origem para liberar para reprocessamento."
          : "Informe uma justificativa auditável para descartar as linhas retidas na Quarentena.",
      );
      justificationRef.current?.focus();
      return;
    }
    setFormError(null);
    resolveMutation.mutate({ action, text: trimmed });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby={undefined}
          data-testid="quarantine-drawer"
          style={resizable.drawerStyle}
          className="vt-drawer-panel fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {resizable.canResize && (
            <DrawerResizeHandle
              handleProps={resizable.handleProps}
              isResizing={resizable.isResizing}
            />
          )}
          {isLoading ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-vt-muted-text">
              Carregando registros em Quarentena…
            </div>
          ) : error || !record ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8">
              <p className="text-sm text-vt-danger">
                Não foi possível carregar este lote em Quarentena.
              </p>
              <VtButton size="sm" onClick={() => onOpenChange(false)}>
                Fechar
              </VtButton>
            </div>
          ) : (
            <>
              {/* Cabeçalho 100% opaco */}
              <div className="border-b border-vt-border-subtle bg-vt-surface px-4 py-4 sm:px-6 sm:py-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-vt-muted-text">
                        {record.workflow_code} · {record.run_id} · {record.id}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning">
                        <ShieldAlert aria-hidden className="size-3.5" />
                        Quarentena
                      </span>
                      {isMockMode && (
                        <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning">
                          <FlaskConical aria-hidden className="size-3" />
                          Modo Protótipo (Mocks Locais)
                        </span>
                      )}
                    </div>
                    <Dialog.Title className="font-brand text-xl font-bold leading-snug tracking-h2 text-vt-graphite">
                      {record.title.replace(/porta\s+quarantined/gi, "Quarentena")}
                    </Dialog.Title>
                    <p className="mt-1 text-sm text-vt-muted-text">{record.reason}</p>
                  </div>
                  <Dialog.Close asChild>
                    <VtButton
                      size="icon"
                      variant="ghost"
                      aria-label="Fechar tratamento de Quarentena"
                    >
                      <X className="size-5" />
                    </VtButton>
                  </Dialog.Close>
                </div>

                {/* Banner explícito de isolamento sem interrupção das linhas válidas */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-inner-card border border-vt-success/25 bg-vt-success-bg p-3.5 text-vt-success sm:col-span-2">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <div>
                        <p className="vt-num text-sm font-semibold">
                          {nf.format(record.valid_rows_forwarded)} de{" "}
                          {nf.format(record.total_rows_ingested)} linhas válidas seguiram
                          normalmente
                        </p>
                        <p className="mt-0.5 text-xs">
                          O isolamento seletivo na Quarentena preservou o processamento contínuo do
                          lote válido sem interromper a execução principal.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
                    <div className="flex items-center justify-between text-xs text-vt-muted-text">
                      <span className="inline-flex items-center gap-1">
                        <Server aria-hidden className="size-3.5" /> Destino
                      </span>
                      <span className="vt-num">{formatDateTime(record.detected_at)}</span>
                    </div>
                    <p className="mt-1 truncate text-xs font-semibold text-vt-graphite">
                      {record.target_system}
                    </p>
                    <div className="mt-2 flex items-baseline justify-between border-t border-vt-border-subtle pt-2">
                      <span className="text-xs text-vt-muted-text">
                        Impacto retido ({record.rows.length} linhas)
                      </span>
                      <span className="vt-num text-base font-bold text-vt-graphite">
                        {formatDecimalBRL(record.amount_decimal)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Corpo rolável 100% opaco (#FFFFFF) */}
              <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-4 py-4 sm:px-6 sm:py-5">
                {!canResolveQuarantine && (
                  <div
                    role="alert"
                    data-testid="quarantine-rbac-restriction-banner"
                    className="flex items-start gap-2.5 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg px-4 py-3 text-xs text-vt-warning"
                  >
                    <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <div className="space-y-1">
                      <p className="font-semibold">
                        Resolução de Quarentena bloqueada por permissão RBAC
                      </p>
                      <p className="leading-relaxed text-vt-graphite">
                        O papel ativo (<strong>{perms.roleName ?? "Sessão não autenticada"}</strong>
                        ) não possui a permissão{" "}
                        <code className="font-mono text-[11px]">quarantine.resolve</code> para
                        liberar ou descartar linhas retidas.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-vt-graphite">
                    Linhas retidas na Quarentena ({record.rows.length})
                  </h3>
                  <VtButton size="sm" variant="secondary" onClick={handleExportCsv}>
                    <Download className="size-4" />
                    Exportar CSV das rejeitadas
                  </VtButton>
                </div>

                <div className="overflow-hidden rounded-inner-card border border-vt-border-subtle bg-vt-surface">
                  <VtDataTable<QuarantineRow>
                    rows={record.rows}
                    getRowKey={(row) => row.id}
                    tableMinWidthClass="min-w-[680px]"
                    theadClassName="bg-vt-surface-subtle"
                    testId="quarantine-rows"
                    ariaLabel="Linhas retidas na Quarentena"
                    columns={
                      [
                        {
                          id: "line",
                          header: "Linha / Origem",
                          priority: 1,
                          headerClassName: "px-4",
                          cellClassName: "px-4 py-3 align-top",
                          renderCell: (row) => (
                            <>
                              <p className="vt-num font-mono text-xs font-semibold text-vt-graphite">
                                Linha #{row.line_number}
                              </p>
                              <p className="text-xs text-vt-muted-text">{row.source_ref}</p>
                            </>
                          ),
                        },
                        {
                          id: "sku",
                          header: "SKU",
                          priority: 1,
                          headerClassName: "px-3",
                          cellClassName:
                            "px-3 py-3 align-top font-mono text-xs font-semibold text-vt-graphite",
                          renderCell: (row) => row.sku,
                        },
                        {
                          id: "field",
                          header: "Campo & Valor recebido",
                          priority: 2,
                          headerClassName: "px-3",
                          cellClassName: "px-3 py-3 align-top",
                          renderCell: (row) => (
                            <>
                              <p className="font-mono text-xs text-vt-graphite">{row.field}</p>
                              <p className="mt-0.5 inline-block rounded-sm bg-vt-danger-bg px-1.5 py-0.5 font-mono text-[11px] font-medium text-vt-danger">
                                {row.raw_value}
                              </p>
                            </>
                          ),
                        },
                        {
                          id: "anomaly",
                          header: "Anomalia detectada",
                          priority: 1,
                          headerClassName: "px-3",
                          cellClassName: "px-3 py-3 align-top",
                          renderCell: (row) => (
                            <>
                              <p className="text-xs font-semibold text-vt-graphite">{row.reason}</p>
                              <p className="mt-0.5 text-[11px] text-vt-muted-text">
                                <span className="font-mono">{row.error_code}</span> ·{" "}
                                {row.expected_rule}
                              </p>
                            </>
                          ),
                        },
                        {
                          id: "impact",
                          header: "Impacto",
                          priority: 1,
                          align: "right",
                          headerClassName: "px-4",
                          cellClassName:
                            "vt-num px-4 py-3 text-right align-top font-semibold text-vt-graphite",
                          renderCell: (row) => formatCentsBRL(row.amount_cents),
                        },
                      ] satisfies VtDataTableColumn<QuarantineRow>[]
                    }
                    renderMobileCard={(row) => (
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="vt-num font-mono text-xs font-semibold text-vt-graphite">
                              Linha #{row.line_number} · {row.sku}
                            </p>
                            <p className="text-[11px] text-vt-muted-text">{row.source_ref}</p>
                          </div>
                          <span className="vt-num shrink-0 text-sm font-bold text-vt-graphite">
                            {formatCentsBRL(row.amount_cents)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <code className="font-mono text-vt-muted-text">{row.field}:</code>
                          <code className="break-all rounded-sm bg-vt-danger-bg px-1.5 py-0.5 font-mono text-[11px] font-medium text-vt-danger">
                            {row.raw_value}
                          </code>
                        </div>
                        <p className="text-xs font-semibold text-vt-graphite">{row.reason}</p>
                        <p className="text-[11px] text-vt-muted-text">
                          <span className="font-mono">{row.error_code}</span> · {row.expected_rule}
                        </p>
                      </div>
                    )}
                  />
                </div>

                <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="quarantine-justification"
                      className="text-sm font-semibold text-vt-graphite"
                    >
                      Justificativa auditável da tratativa
                    </label>
                    <span className="rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning">
                      Obrigatória para liberar ou descartar linhas retidas
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-vt-muted-text">
                    Escolha <strong>Liberar para reprocessamento</strong> quando o
                    cadastro/documento já tiver sido corrigido na origem, ou{" "}
                    <strong>Descartar linhas justificadamente</strong> para encerrar definitivamente
                    as linhas retidas.
                  </p>
                  <textarea
                    id="quarantine-justification"
                    ref={justificationRef}
                    rows={3}
                    value={justification}
                    disabled={!canResolveQuarantine}
                    onChange={(ev) => {
                      setFormError(null);
                      setJustification(ev.target.value);
                    }}
                    placeholder="Ex.: Cadastro fiscal corrigido no ERP de origem — liberando para reprocessamento; ou fornecedor notificado para emissão de carta de correção…"
                    className="mt-2 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text disabled:bg-vt-disabled-bg disabled:text-vt-disabled-text"
                  />
                  {formError && (
                    <p
                      role="alert"
                      className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-vt-danger"
                    >
                      <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
                      {formError}
                    </p>
                  )}
                </div>
              </div>

              {/* Rodapé 100% opaco: enxuto (< 640px) ou completo (>= 640px) */}
              {isCompactFooter ? (
                <div
                  data-testid="quarantine-mobile-footer"
                  className="flex items-center gap-2 border-t border-vt-border-subtle bg-vt-surface px-4 py-3"
                >
                  <GlassPopover
                    open={moreActionsOpen}
                    onOpenChange={setMoreActionsOpen}
                    align="start"
                    ariaLabel="Mais ações da quarentena"
                    className="w-[244px]"
                    trigger={
                      <VtButton
                        variant="secondary"
                        size="sm"
                        data-testid="quarantine-more-actions-btn"
                        aria-label="Mais ações"
                      >
                        <MoreHorizontal aria-hidden className="size-4" />
                        Mais ações
                      </VtButton>
                    }
                  >
                    <div
                      role="menu"
                      aria-label="Ações secundárias de quarentena"
                      className="flex flex-col gap-0.5"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="quarantine-discard-btn"
                        disabled={
                          resolveMutation.isPending ||
                          record.status !== "open" ||
                          !canResolveQuarantine
                        }
                        onClick={() => {
                          setMoreActionsOpen(false);
                          handleResolve("discard");
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-xs font-semibold text-vt-danger hover:bg-vt-danger-bg/60 disabled:opacity-50"
                      >
                        <Trash2 aria-hidden className="size-4" />
                        Descartar linhas justificadamente
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={resolveMutation.isPending}
                        onClick={() => {
                          setMoreActionsOpen(false);
                          onOpenChange(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-xs font-medium text-vt-graphite hover:bg-vt-surface-hover"
                      >
                        <X aria-hidden className="size-4" />
                        Cancelar
                      </button>
                    </div>
                  </GlassPopover>

                  <VtButton
                    variant="primary"
                    data-testid="quarantine-release-btn"
                    className="flex-1 justify-center"
                    disabled={
                      resolveMutation.isPending || record.status !== "open" || !canResolveQuarantine
                    }
                    onClick={() => handleResolve("release")}
                  >
                    <RotateCcw className="size-4" />
                    Liberar linhas
                  </VtButton>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
                  <VtButton
                    variant="ghost"
                    onClick={() => onOpenChange(false)}
                    disabled={resolveMutation.isPending}
                  >
                    Cancelar
                  </VtButton>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <VtButton
                      variant="secondary"
                      data-testid="quarantine-discard-btn"
                      className="text-vt-danger"
                      disabled={
                        resolveMutation.isPending ||
                        record.status !== "open" ||
                        !canResolveQuarantine
                      }
                      onClick={() => handleResolve("discard")}
                    >
                      <Trash2 className="size-4" />
                      Descartar linhas justificadamente
                    </VtButton>
                    <VtButton
                      variant="primary"
                      data-testid="quarantine-release-btn"
                      title="Liberar para reprocessamento após correção na origem"
                      disabled={
                        resolveMutation.isPending ||
                        record.status !== "open" ||
                        !canResolveQuarantine
                      }
                      onClick={() => handleResolve("release")}
                    >
                      <RotateCcw className="size-4" />
                      Liberar para reprocessamento
                    </VtButton>
                  </div>
                </div>
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
