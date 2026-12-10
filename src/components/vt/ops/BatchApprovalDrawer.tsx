import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Eye,
  FlaskConical,
  Lock,
  MoreHorizontal,
  Send,
  Server,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { DrawerResizeHandle, GlassPopover, VtButton } from "@/components/vt/surfaces";
import { VtDataTable, type VtDataTableColumn } from "@/components/vt/VtDataTable";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId } from "@/components/vt/session";
import { useIsCompactFooter } from "@/hooks/use-mobile";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import { GroundedEvidenceBox } from "./GroundedEvidenceBox";
import {
  calculateBatchTotalsCents,
  calculateItemLineCents,
  exceedsAllowanceCeilingDecimal,
  formatCentsBRL,
  formatDateTime,
  isDifferentFromSuggested,
  maxAllowanceQty,
  normalizeDecimalQuantityInput,
  parseCanonicalDecimalScaled,
} from "@/lib/format";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { Approval, ApprovalBatchItem, DecideApprovalRequest } from "@/types/verticeApi";

const nf = new Intl.NumberFormat("pt-BR");

export interface BatchApprovalDrawerProps {
  approvalId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResolved?: (updated: Approval) => void;
}

export function BatchApprovalDrawer({
  approvalId,
  open,
  onOpenChange,
  onResolved,
}: BatchApprovalDrawerProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const perms = usePermissions();
  const isCompactFooter = useIsCompactFooter();
  const resizable = useResizableDrawer({ defaultWidth: 960, minWidth: 480, maxWidth: 1280 });
  const justificationRef = useRef<HTMLTextAreaElement | null>(null);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);

  const {
    data: approval,
    isLoading,
    error,
  } = useQuery({
    queryKey: queryKeys.runs.approval(activeOrgId, approvalId),
    queryFn: () => getApiClient().getApproval(approvalId ?? ""),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: open && activeOrgId !== null && Boolean(approvalId),
  });

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});
  const [evidenceItemId, setEvidenceItemId] = useState<string | null>(null);
  const [justification, setJustification] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const hydratedApprovalKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !approval) {
      hydratedApprovalKeyRef.current = null;
      return;
    }
    const nextKey = `${approval.id}:${approval.revision}`;
    if (hydratedApprovalKeyRef.current === nextKey) return;
    hydratedApprovalKeyRef.current = nextKey;
    setSelectedIds(new Set(approval.items.filter((i) => i.selected).map((i) => i.id)));
    const initialQty: Record<string, string> = {};
    for (const item of approval.items) {
      initialQty[item.id] = item.approved_qty_decimal || String(item.suggested_qty);
    }
    setQtyInputs(initialQty);
    setEvidenceItemId(approval.items[0]?.id ?? null);
    setJustification("");
    setFormError(null);
  }, [open, approval]);

  const rowErrors = useMemo(() => {
    const errs = new Map<string, string>();
    if (!approval) return errs;
    for (const item of approval.items) {
      if (!selectedIds.has(item.id)) continue;
      const raw = qtyInputs[item.id] ?? "";
      const canonical = normalizeDecimalQuantityInput(raw);
      if (canonical === null) {
        errs.set(item.id, `Informe uma quantidade válida para ${item.sku}.`);
        continue;
      }
      const scaled = parseCanonicalDecimalScaled(canonical);
      if (scaled === null || scaled <= 0n) {
        errs.set(
          item.id,
          `Quantidade de ${item.sku} deve ser maior que zero (ou desmarque o item).`,
        );
        continue;
      }
      if (exceedsAllowanceCeilingDecimal(canonical, item.suggested_qty)) {
        errs.set(
          item.id,
          `Quantidade de ${item.sku} ultrapassa o teto de alçada de +20% (máximo permitido: ${nf.format(maxAllowanceQty(item.suggested_qty))} ${item.unit}).`,
        );
      }
    }
    return errs;
  }, [approval, selectedIds, qtyInputs]);

  const totals = useMemo(() => {
    if (!approval) return { suggestedTotalCents: 0, approvedTotalCents: 0 };
    if (approval.items.length === 0) {
      return {
        suggestedTotalCents: approval.suggested_total_cents,
        approvedTotalCents: approval.approved_total_cents,
      };
    }
    return calculateBatchTotalsCents(approval.items, selectedIds, qtyInputs);
  }, [approval, selectedIds, qtyInputs]);

  const hasAdjustments = useMemo(() => {
    if (!approval) return false;
    return approval.items.some((item) => {
      if (!selectedIds.has(item.id)) return true;
      const canonical = normalizeDecimalQuantityInput(qtyInputs[item.id] ?? "");
      if (canonical === null) return true;
      return isDifferentFromSuggested(canonical, item.suggested_qty);
    });
  }, [approval, selectedIds, qtyInputs]);

  const decideMutation = useMutation({
    mutationFn: (req: DecideApprovalRequest) => {
      if (!approval) throw new Error("Aprovação não carregada.");
      return getApiClient().decideApproval(approval.id, req);
    },
    onSuccess: (updated) => {
      toast.success(
        `${updated.status === "approved" ? "Lote aprovado" : "Lote rejeitado"}${isMockMode ? " (simulação local)" : ""}`,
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

  const escalateMutation = useMutation({
    mutationFn: () => {
      if (!approval) throw new Error("Aprovação não carregada.");
      return getApiClient().escalateApproval(approval.id, {
        expected_revision: approval.revision,
        ...(justification.trim() ? { reason: justification.trim() } : {}),
      });
    },
    onSuccess: (updated) => {
      const targetName = updated.escalated_to_name ?? "alçada superior";
      toast.success(
        `Lote encaminhado para ${targetName} e registrado na trilha auditável${isMockMode ? " (simulação local)" : ""}.`,
      );
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.runs.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.settings.notifications(activeOrgId) });
      onResolved?.(updated);
    },
    onError: (err: Error) => {
      setFormError(err.message);
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message);
    },
  });

  const handleToggleItem = (itemId: string, checked: boolean) => {
    setFormError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  };

  const handleQtyChange = (itemId: string, val: string) => {
    setFormError(null);
    setQtyInputs((prev) => ({ ...prev, [itemId]: val }));
  };

  const handleSubmit = (decision: "approved" | "rejected") => {
    if (!approval) return;
    setFormError(null);

    const trimmedJustification = justification.trim();

    if (decision === "approved") {
      if (rowErrors.size > 0) {
        const firstErr = rowErrors.values().next().value;
        setFormError(firstErr ?? "Corrija os erros de quantidade antes de aprovar.");
        return;
      }
      if (approval.items.length > 0 && selectedIds.size === 0) {
        setFormError("Selecione ao menos um item para aprovar o lote ou utilize Rejeitar lote.");
        return;
      }
      if (hasAdjustments && !trimmedJustification) {
        setFormError(
          "Justificativa obrigatória sempre que houver item desmarcado ou quantidade ajustada.",
        );
        justificationRef.current?.focus();
        return;
      }
    } else if (!trimmedJustification) {
      setFormError("Justificativa obrigatória para rejeição total do lote.");
      justificationRef.current?.focus();
      return;
    }

    const overrides: Record<string, string> = {};
    if (decision === "approved") {
      for (const item of approval.items) {
        if (!selectedIds.has(item.id)) continue;
        const canonical = normalizeDecimalQuantityInput(
          qtyInputs[item.id] ?? String(item.suggested_qty),
        );
        if (canonical !== null && isDifferentFromSuggested(canonical, item.suggested_qty)) {
          overrides[item.id] = canonical;
        }
      }
    }

    const req: DecideApprovalRequest = {
      idempotency_key: `idem_decide_${approval.id}_r${approval.revision}_${decision}`,
      expected_preview_sha256: approval.expected_preview_sha256,
      expected_revision: approval.revision,
      decision,
      ...(approval.items.length > 0
        ? { selected_item_ids: decision === "approved" ? [...selectedIds] : [] }
        : {}),
      ...(Object.keys(overrides).length > 0 ? { item_overrides: overrides } : {}),
      ...(trimmedJustification ? { justification: trimmedJustification } : {}),
    };

    decideMutation.mutate(req);
  };

  const evidenceItem = approval?.items.find((it) => it.id === evidenceItemId) ?? null;
  const deltaCents = totals.approvedTotalCents - totals.suggestedTotalCents;
  const hasCeilingBlock = rowErrors.size > 0;
  const noItemsSelected = Boolean(approval && approval.items.length > 0 && selectedIds.size === 0);
  const canDecideApprovals = perms.can("approvals.decide");
  const approvalRestriction = perms.getApprovalRestriction(totals.approvedTotalCents);
  const hasRbacApprovalBlock = !approvalRestriction.allowed;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby={undefined}
          data-testid="batch-approval-drawer"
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
              Carregando lote para revisão…
            </div>
          ) : error || !approval ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8">
              <p className="text-sm text-vt-danger">
                Não foi possível carregar os dados desta aprovação.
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
                        {approval.workflow_code}
                      </span>
                      <StatusBadge kind="mode" value={approval.mode} />
                      {approval.escalated_at && (
                        <span
                          data-testid="approval-escalated-badge"
                          className="inline-flex items-center gap-1 rounded-pill bg-vt-info-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-info"
                        >
                          <ArrowUpRight aria-hidden className="size-3" />
                          Encaminhado para {approval.escalated_to_name ?? "alçada superior"}
                        </span>
                      )}
                      {isMockMode && (
                        <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning">
                          <FlaskConical aria-hidden className="size-3" />
                          Modo Protótipo (Mocks Locais)
                        </span>
                      )}
                    </div>
                    <Dialog.Title className="font-brand text-xl font-bold leading-snug tracking-h2 text-vt-graphite">
                      {approval.title}
                    </Dialog.Title>
                    <p className="mt-1 text-sm text-vt-muted-text">{approval.reason}</p>
                  </div>
                  <Dialog.Close asChild>
                    <VtButton size="icon" variant="ghost" aria-label="Fechar revisão de lote">
                      <X className="size-5" />
                    </VtButton>
                  </Dialog.Close>
                </div>

                {/* Metadados operacionais + Hash demonstrativo + Comparativo ao vivo */}
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 md:col-span-7">
                    <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="flex items-center gap-1 text-vt-muted-text">
                          <Server aria-hidden className="size-3.5" /> Sistema destino
                        </dt>
                        <dd className="mt-0.5 font-semibold text-vt-graphite">
                          {approval.target_system}
                        </dd>
                      </div>
                      <div>
                        <dt className="flex items-center gap-1 text-vt-muted-text">
                          <Clock aria-hidden className="size-3.5" /> Prazo SLA
                        </dt>
                        <dd className="vt-num mt-0.5 font-semibold text-vt-warning">
                          {formatDateTime(approval.sla_due_at)}
                        </dd>
                      </div>
                    </dl>
                    <details
                      data-testid="approval-technical-details"
                      className="mt-2.5 border-t border-vt-border-subtle pt-2"
                    >
                      <summary className="cursor-pointer select-none text-[11px] font-semibold text-vt-muted-text hover:text-vt-graphite">
                        Detalhes técnicos de auditoria
                      </summary>
                      <div className="mt-2 space-y-1.5 text-[11px]">
                        <p className="font-mono text-vt-muted-text">
                          IDs: <span className="text-vt-graphite">{approval.id}</span> ·{" "}
                          <span className="text-vt-graphite">{approval.run_id}</span> · rev.{" "}
                          <span className="vt-num text-vt-graphite">r{approval.revision}</span>
                        </p>
                        <p className="font-medium text-vt-muted-text">
                          Hash demonstrativo da prévia (
                          <span className="font-mono">expected_preview_sha256</span> · simulação
                          local sem assinatura criptográfica do servidor):
                        </p>
                        <p className="break-all font-mono text-vt-graphite">
                          {approval.expected_preview_sha256}
                        </p>
                      </div>
                    </details>
                  </div>

                  <div className="flex flex-col justify-between rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 md:col-span-5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-vt-muted-text">Total sugerido</span>
                      <span className="vt-num text-sm font-semibold text-vt-muted-text">
                        {formatCentsBRL(totals.suggestedTotalCents)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-vt-graphite">Total aprovado</span>
                      <span
                        data-testid="live-approved-total"
                        className="vt-num text-xl font-bold text-vt-graphite"
                      >
                        {formatCentsBRL(totals.approvedTotalCents)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-vt-border-subtle pt-2 text-[11px] text-vt-muted-text">
                      <span className="vt-num">
                        {selectedIds.size} de {approval.items.length} itens selecionados
                      </span>
                      <span
                        className={cn(
                          "vt-num font-semibold",
                          deltaCents === 0
                            ? "text-vt-muted-text"
                            : deltaCents > 0
                              ? "text-vt-warning"
                              : "text-vt-info",
                        )}
                      >
                        {deltaCents === 0
                          ? "Sem variação"
                          : `${deltaCents > 0 ? "+" : ""}${formatCentsBRL(deltaCents)}`}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Corpo rolável 100% opaco (#FFFFFF) */}
              <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-4 py-4 sm:px-6 sm:py-5">
                {approval.mode === "shadow" && (
                  <div className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-info bg-vt-info-bg px-4 py-3 text-xs text-vt-info">
                    <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <p>
                      <strong>Modo sombra ativo:</strong> esta decisão registra o gabarito de
                      governança na fila simulada, mas bloqueia fisicamente qualquer escrita externa
                      em {approval.target_system}.
                    </p>
                  </div>
                )}

                {hasRbacApprovalBlock && (
                  <div
                    role="alert"
                    data-testid="approval-rbac-restriction-banner"
                    className="flex flex-wrap items-start justify-between gap-3 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg px-4 py-3 text-xs text-vt-warning"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <div className="space-y-1">
                        <p className="font-semibold">
                          {approvalRestriction.kind === "ceiling"
                            ? "Aprovação bloqueada por teto de alçada financeira"
                            : "Aprovação bloqueada por permissão RBAC"}
                        </p>
                        <p className="leading-relaxed text-vt-graphite">
                          {approvalRestriction.reason}
                        </p>
                        <p className="text-[11px] text-vt-muted-text">
                          {approvalRestriction.kind === "ceiling"
                            ? "Reduza os itens/quantidades para ficar dentro da sua alçada ou encaminhe imediatamente para a alçada superior (Gestor / Admin da Empresa)."
                            : "Altere para um perfil com a permissão approvals.decide ou ajuste a matriz RBAC em Equipe e permissões."}
                          {isMockMode && " · Simulação visual de interface."}
                        </p>
                        {approval.escalated_at && (
                          <p
                            data-testid="approval-escalated-notice"
                            className="vt-num pt-1 text-[11px] font-semibold text-vt-info"
                          >
                            Encaminhado para {approval.escalated_to_name ?? "alçada superior"} em{" "}
                            {formatDateTime(approval.escalated_at)}.
                          </p>
                        )}
                      </div>
                    </div>
                    {approvalRestriction.kind === "ceiling" && approval.status === "pending" && (
                      <VtButton
                        size="sm"
                        variant="secondary"
                        data-testid="escalate-approval-btn"
                        disabled={escalateMutation.isPending}
                        onClick={() => escalateMutation.mutate()}
                      >
                        <Send aria-hidden className="size-3.5" />
                        {approval.escalated_at
                          ? "Reencaminhar para alçada superior"
                          : "Encaminhar para alçada superior"}
                      </VtButton>
                    )}
                  </div>
                )}

                {hasCeilingBlock && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-inner-card border border-vt-danger/30 bg-vt-danger-bg px-4 py-3 text-xs font-medium text-vt-danger"
                  >
                    <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <div className="space-y-1">
                      <p className="font-semibold">Envio bloqueado pela trava de alçada (+20%)</p>
                      {[...rowErrors.values()].map((msg) => (
                        <p key={msg}>{msg}</p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="overflow-hidden rounded-inner-card border border-vt-border-subtle bg-vt-surface">
                  <VtDataTable<ApprovalBatchItem>
                    rows={approval.items}
                    getRowKey={(item) => item.id}
                    getRowClassName={(item) =>
                      cn(
                        !selectedIds.has(item.id) && "bg-vt-surface-subtle/60 text-vt-muted-text",
                        rowErrors.has(item.id) && "bg-vt-danger-bg/40",
                      )
                    }
                    tableMinWidthClass="min-w-[740px]"
                    theadClassName="bg-vt-surface-subtle"
                    testId="batch-approval-items"
                    ariaLabel="Itens do lote para aprovação"
                    columns={
                      [
                        {
                          id: "sel",
                          header: "Sel.",
                          priority: 1,
                          headerClassName: "w-11 px-4",
                          cellClassName: "px-4 py-3 align-top",
                          renderCell: (item) => (
                            <input
                              type="checkbox"
                              checked={selectedIds.has(item.id)}
                              onChange={(ev) => handleToggleItem(item.id, ev.target.checked)}
                              aria-label={`Selecionar item ${item.sku}`}
                              className="mt-1 size-4 cursor-pointer rounded border-vt-border-control accent-vt-orange-deep"
                            />
                          ),
                        },
                        {
                          id: "sku",
                          header: "Item / SKU",
                          priority: 1,
                          headerClassName: "px-3",
                          cellClassName: "px-3 py-3 align-top",
                          renderCell: (item) => (
                            <>
                              <p className="font-mono text-xs font-semibold text-vt-graphite">
                                {item.sku}
                              </p>
                              <p className="text-xs text-vt-muted-text">{item.description}</p>
                            </>
                          ),
                        },
                        {
                          id: "suggested",
                          header: "Sugerido (teto +20%)",
                          priority: 3,
                          align: "right",
                          headerClassName: "px-3",
                          cellClassName: "vt-num px-3 py-3 text-right align-top",
                          renderCell: (item) => (
                            <>
                              <p className="font-medium text-vt-graphite">
                                {nf.format(item.suggested_qty)} {item.unit}
                              </p>
                              <p className="text-[11px] text-vt-muted-text">
                                máx. {nf.format(maxAllowanceQty(item.suggested_qty))} {item.unit}
                              </p>
                            </>
                          ),
                        },
                        {
                          id: "qty",
                          header: "Qtd. aprovada",
                          priority: 1,
                          align: "right",
                          headerClassName: "w-40 px-3",
                          cellClassName: "px-3 py-3 text-right align-top",
                          renderCell: (item) => {
                            const checked = selectedIds.has(item.id);
                            const rawQty = qtyInputs[item.id] ?? String(item.suggested_qty);
                            const rowErr = rowErrors.get(item.id);
                            return (
                              <>
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    disabled={!checked}
                                    value={checked ? rawQty : "0"}
                                    aria-label={`Quantidade aprovada de ${item.sku}`}
                                    aria-invalid={Boolean(rowErr)}
                                    onChange={(ev) => handleQtyChange(item.id, ev.target.value)}
                                    className={cn(
                                      "vt-num h-9 w-24 rounded-[10px] border bg-vt-surface px-2.5 text-right text-sm font-semibold text-vt-graphite",
                                      rowErr ? "border-vt-danger" : "border-vt-border-control",
                                      !checked && "bg-vt-disabled-bg text-vt-disabled-text",
                                    )}
                                  />
                                  <span className="text-xs text-vt-muted-text">{item.unit}</span>
                                </div>
                                {rowErr && (
                                  <p className="mt-1 text-left text-[11px] font-medium text-vt-danger">
                                    {rowErr}
                                  </p>
                                )}
                              </>
                            );
                          },
                        },
                        {
                          id: "unit_price",
                          header: "Preço unit.",
                          priority: 3,
                          align: "right",
                          headerClassName: "px-3",
                          cellClassName:
                            "vt-num px-3 py-3 text-right align-top text-xs text-vt-muted-text",
                          renderCell: (item) => formatCentsBRL(item.unit_price_cents),
                        },
                        {
                          id: "subtotal",
                          header: "Subtotal",
                          priority: 1,
                          align: "right",
                          headerClassName: "px-3",
                          cellClassName:
                            "vt-num px-3 py-3 text-right align-top font-semibold text-vt-graphite",
                          renderCell: (item) => {
                            const checked = selectedIds.has(item.id);
                            const rawQty = qtyInputs[item.id] ?? String(item.suggested_qty);
                            const canonicalQty = normalizeDecimalQuantityInput(rawQty);
                            const lineCents =
                              checked && canonicalQty !== null
                                ? calculateItemLineCents(canonicalQty, item.unit_price_cents)
                                : 0;
                            return formatCentsBRL(lineCents);
                          },
                        },
                        {
                          id: "evidence",
                          header: "Evidência",
                          priority: 1,
                          stickyAction: true,
                          align: "right",
                          headerClassName: "px-4",
                          cellClassName: "px-4 py-3 text-right align-top",
                          renderCell: (item) => {
                            const isEvidenceOpen = evidenceItemId === item.id;
                            return (
                              <VtButton
                                size="sm"
                                variant={isEvidenceOpen ? "secondary" : "ghost"}
                                aria-expanded={isEvidenceOpen}
                                onClick={() => setEvidenceItemId(isEvidenceOpen ? null : item.id)}
                              >
                                <Eye className="size-3.5" />
                                Ver evidência
                              </VtButton>
                            );
                          },
                        },
                      ] satisfies VtDataTableColumn<ApprovalBatchItem>[]
                    }
                    renderMobileCard={(item) => {
                      const checked = selectedIds.has(item.id);
                      const rawQty = qtyInputs[item.id] ?? String(item.suggested_qty);
                      const canonicalQty = normalizeDecimalQuantityInput(rawQty);
                      const rowErr = rowErrors.get(item.id);
                      const lineCents =
                        checked && canonicalQty !== null
                          ? calculateItemLineCents(canonicalQty, item.unit_price_cents)
                          : 0;
                      const isEvidenceOpen = evidenceItemId === item.id;
                      const maxQty = maxAllowanceQty(item.suggested_qty);

                      return (
                        <div className="space-y-3">
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(ev) => handleToggleItem(item.id, ev.target.checked)}
                              aria-label={`Selecionar item ${item.sku}`}
                              className="mt-1 size-4 shrink-0 cursor-pointer rounded border-vt-border-control accent-vt-orange-deep"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-mono text-xs font-semibold text-vt-graphite">
                                {item.sku}
                              </p>
                              <p className="text-xs text-vt-muted-text">{item.description}</p>
                            </div>
                            <span className="vt-num shrink-0 text-sm font-bold text-vt-graphite">
                              {formatCentsBRL(lineCents)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="vt-num text-vt-muted-text">
                              Sugerido: {nf.format(item.suggested_qty)} {item.unit} (máx.{" "}
                              {nf.format(maxQty)}) · Unit. {formatCentsBRL(item.unit_price_cents)}
                            </span>
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="text"
                                inputMode="decimal"
                                disabled={!checked}
                                value={checked ? rawQty : "0"}
                                aria-label={`Quantidade aprovada de ${item.sku}`}
                                aria-invalid={Boolean(rowErr)}
                                onChange={(ev) => handleQtyChange(item.id, ev.target.value)}
                                className={cn(
                                  "vt-num h-9 w-24 rounded-[10px] border bg-vt-surface px-2.5 text-right text-sm font-semibold text-vt-graphite",
                                  rowErr ? "border-vt-danger" : "border-vt-border-control",
                                  !checked && "bg-vt-disabled-bg text-vt-disabled-text",
                                )}
                              />
                              <span className="text-xs text-vt-muted-text">{item.unit}</span>
                            </div>
                          </div>

                          {rowErr && (
                            <p className="text-[11px] font-medium text-vt-danger">{rowErr}</p>
                          )}

                          <VtButton
                            size="sm"
                            variant={isEvidenceOpen ? "secondary" : "ghost"}
                            aria-expanded={isEvidenceOpen}
                            className="w-full justify-center"
                            onClick={() => setEvidenceItemId(isEvidenceOpen ? null : item.id)}
                          >
                            <Eye className="size-3.5" />
                            {isEvidenceOpen ? "Ocultar evidência" : "Ver evidência"}
                          </VtButton>
                        </div>
                      );
                    }}
                  />
                </div>

                {evidenceItem && (
                  <GroundedEvidenceBox
                    item={evidenceItem}
                    onClose={() => setEvidenceItemId(null)}
                  />
                )}

                <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="approval-justification"
                      className="text-sm font-semibold text-vt-graphite"
                    >
                      Justificativa auditável da decisão
                    </label>
                    <span
                      className={cn(
                        "rounded-pill px-2.5 py-0.5 text-[11px] font-semibold",
                        hasAdjustments
                          ? "bg-vt-warning-bg text-vt-warning"
                          : "bg-vt-surface-hover text-vt-muted-text",
                      )}
                    >
                      {hasAdjustments
                        ? "Obrigatória (há item desmarcado ou quantidade ajustada)"
                        : "Obrigatória em caso de ajuste parcial ou rejeição"}
                    </span>
                  </div>
                  <textarea
                    id="approval-justification"
                    ref={justificationRef}
                    rows={3}
                    value={justification}
                    onChange={(ev) => {
                      setFormError(null);
                      setJustification(ev.target.value);
                    }}
                    placeholder="Descreva o fundamento comercial, fiscal ou operacional da alçada (ex.: glosa parcial acordada com fornecedor ou rejeição por divergência de tabela)…"
                    className="mt-2 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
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

              {/* Rodapé 100% opaco: compacto (< 640px) com 1 CTA principal + Mais ações; completo (>= 640px) */}
              {isCompactFooter ? (
                <div
                  data-testid="batch-approval-mobile-footer"
                  className="flex items-center gap-2 border-t border-vt-border-subtle bg-vt-surface px-4 py-3"
                >
                  <GlassPopover
                    open={moreActionsOpen}
                    onOpenChange={setMoreActionsOpen}
                    align="start"
                    ariaLabel="Mais ações da revisão de lote"
                    className="w-[220px]"
                    trigger={
                      <VtButton
                        variant="secondary"
                        size="sm"
                        data-testid="batch-approval-more-actions-btn"
                        aria-label="Mais ações"
                      >
                        <MoreHorizontal aria-hidden className="size-4" />
                        Mais ações
                      </VtButton>
                    }
                  >
                    <div
                      role="menu"
                      aria-label="Ações secundárias"
                      className="flex flex-col gap-0.5"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="batch-approval-mobile-reject-item"
                        disabled={
                          decideMutation.isPending ||
                          approval.status !== "pending" ||
                          !canDecideApprovals
                        }
                        onClick={() => {
                          setMoreActionsOpen(false);
                          handleSubmit("rejected");
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-xs font-semibold text-vt-danger hover:bg-vt-danger-bg/60 disabled:opacity-50"
                      >
                        <XCircle aria-hidden className="size-4" />
                        Rejeitar lote
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={decideMutation.isPending}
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
                    className="flex-1 justify-center"
                    disabled={
                      decideMutation.isPending ||
                      approval.status !== "pending" ||
                      hasCeilingBlock ||
                      hasRbacApprovalBlock ||
                      noItemsSelected
                    }
                    onClick={() => handleSubmit("approved")}
                  >
                    <Check className="size-4" />
                    Confirmar aprovação
                  </VtButton>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
                  <VtButton
                    variant="ghost"
                    onClick={() => onOpenChange(false)}
                    disabled={decideMutation.isPending}
                  >
                    Cancelar
                  </VtButton>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <VtButton
                      variant="secondary"
                      className="text-vt-danger"
                      disabled={
                        decideMutation.isPending ||
                        approval.status !== "pending" ||
                        !canDecideApprovals
                      }
                      onClick={() => handleSubmit("rejected")}
                    >
                      <XCircle className="size-4" />
                      Rejeitar lote
                    </VtButton>
                    <VtButton
                      variant="primary"
                      disabled={
                        decideMutation.isPending ||
                        approval.status !== "pending" ||
                        hasCeilingBlock ||
                        hasRbacApprovalBlock ||
                        noItemsSelected
                      }
                      onClick={() => handleSubmit("approved")}
                    >
                      <Check className="size-4" />
                      Confirmar aprovação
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
