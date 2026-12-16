import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Lock,
  RotateCcw,
  Scale,
  SearchCheck,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { VtButton } from "@/components/vt/surfaces";
import { VtModal } from "@/components/vt/VtModal";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId } from "@/components/vt/session";
import { useIdempotencyKey } from "@/hooks/useIdempotencyKey";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { formatCentsBRL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { ExternalOp, ReconcileAction, ReconcileExternalOpRequest } from "@/types/verticeApi";

export interface ReconciliationModalProps {
  externalOpOrRunId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResolved?: (updated: ExternalOp) => void;
}

interface ActionOption {
  action: ReconcileAction;
  title: string;
  description: string;
  ctaLabel: string;
  icon: LucideIcon;
  requiresNote: boolean;
  requiresRemoteRef: boolean;
}

const RECONCILE_OPTIONS: readonly ActionOption[] = [
  {
    action: "verify_remote",
    title: "Verificar no sistema remoto",
    description:
      "Consulta o estado remoto pela chave de idempotência antes de decidir qualquer mutação.",
    ctaLabel: "Consultar estado remoto",
    icon: SearchCheck,
    requiresNote: false,
    requiresRemoteRef: false,
  },
  {
    action: "mark_already_committed",
    title: "Marcar como já efetivado",
    description:
      "Vincula o comprovante remoto já gravado (sem reenviar payload) e conclui a execução.",
    ctaLabel: "Confirmar efeito já gravado",
    icon: CheckCircle2,
    requiresNote: true,
    requiresRemoteRef: true,
  },
  {
    action: "authorize_single_retry",
    title: "Autorizar 1 única tentativa",
    description:
      "Libera exatamente 1 reenvio sob a mesma chave de idempotência após confirmar ausência remota.",
    ctaLabel: "Autorizar 1 única tentativa",
    icon: RotateCcw,
    requiresNote: true,
    requiresRemoteRef: false,
  },
  {
    action: "abort",
    title: "Abortar operação externa",
    description: "Cancela definitivamente a escrita incerta sem nenhum reenvio ao sistema destino.",
    ctaLabel: "Abortar operação",
    icon: Ban,
    requiresNote: true,
    requiresRemoteRef: false,
  },
];

export function ReconciliationModal({
  externalOpOrRunId,
  open,
  onOpenChange,
  onResolved,
}: ReconciliationModalProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const perms = usePermissions();
  const canExecuteReconciliation = perms.can("reconciliation.execute");
  const remoteRefInputRef = useRef<HTMLInputElement | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);

  const {
    data: op,
    isLoading,
    error,
  } = useQuery({
    queryKey: queryKeys.runs.externalOp(activeOrgId, externalOpOrRunId),
    queryFn: () => getApiClient().getExternalOp(externalOpOrRunId ?? ""),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: open && activeOrgId !== null && Boolean(externalOpOrRunId),
  });

  const { key: getReconcileIdempotencyKey, reset: resetReconcileIdempotencyKey } =
    useIdempotencyKey();
  const [selectedAction, setSelectedAction] = useState<ReconcileAction>("verify_remote");
  const [remoteRef, setRemoteRef] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    resetReconcileIdempotencyKey();
  }, [open, externalOpOrRunId, resetReconcileIdempotencyKey]);

  const hydratedOpIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !op) {
      hydratedOpIdRef.current = null;
      return;
    }
    if (hydratedOpIdRef.current === op.id) return;
    hydratedOpIdRef.current = op.id;
    setSelectedAction(op.last_verification ? "authorize_single_retry" : "verify_remote");
    setRemoteRef(op.last_verification?.suggested_remote_ref ?? "");
    setNote("");
    setFormError(null);
  }, [open, op]);

  const reconcileMutation = useMutation({
    mutationFn: (req: ReconcileExternalOpRequest) => {
      if (!op) throw new Error("Operação externa não carregada.");
      return getApiClient().reconcileExternalOp(op.id, req);
    },
    onSuccess: (updated, variables) => {
      resetReconcileIdempotencyKey();
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.runs.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.settings.notifications(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.platform.all() });
      if (variables.action === "verify_remote") {
        toast.success(`Estado remoto consultado${isMockMode ? " (simulação local)" : ""}`);
        setNote("");
        setFormError(null);
        return;
      }
      toast.success(
        `Reconciliação concluída (${variables.action})${isMockMode ? " · simulação local" : ""}`,
      );
      onResolved?.(updated);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setFormError(err.message);
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message);
    },
  });

  const activeSpec =
    RECONCILE_OPTIONS.find((item) => item.action === selectedAction) ?? RECONCILE_OPTIONS[0]!;

  const hasRemoteVerification = Boolean(op?.last_verification);
  const isRetryBlockedWithoutVerification =
    selectedAction === "authorize_single_retry" && !hasRemoteVerification;

  const handleSubmit = () => {
    if (!op) return;
    setFormError(null);

    if (selectedAction === "authorize_single_retry" && !op.last_verification) {
      setFormError(
        'Política Zero Retry Cego: execute primeiro "Verificar no sistema remoto" antes de autorizar 1 única tentativa.',
      );
      return;
    }

    const trimmedRemoteRef = remoteRef.trim();
    const trimmedNote = note.trim();

    if (activeSpec.requiresRemoteRef && !trimmedRemoteRef) {
      setFormError(
        "Informe a referência remota (remote_ref) comprovando o documento já efetivado no sistema destino.",
      );
      remoteRefInputRef.current?.focus();
      return;
    }
    if (activeSpec.requiresNote && !trimmedNote) {
      setFormError(`Nota auditada obrigatória para a ação "${activeSpec.title}".`);
      noteInputRef.current?.focus();
      return;
    }

    reconcileMutation.mutate({
      idempotency_key: getReconcileIdempotencyKey(),
      action: selectedAction,
      expected_revision: op.revision,
      ...(trimmedRemoteRef ? { remote_ref: trimmedRemoteRef } : {}),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    });
  };

  const hasOpContent = !isLoading && !error && Boolean(op);

  return (
    <VtModal
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      className="w-[min(720px,calc(100vw-32px))]"
      hideHeader={!hasOpContent}
      title={op?.operation_label ?? "Reconciliação de operação externa"}
      closeAriaLabel="Fechar reconciliação"
      headerClassName="border-vt-reconciliation/20 bg-vt-reconciliation-bg py-4 text-vt-reconciliation"
      headerIcon={<Scale aria-hidden className="mt-0.5 size-5 shrink-0" />}
      headerEyebrow={
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-caps">
            Requer reconciliação · Zero Retry Cego
          </span>
          {isMockMode && (
            <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-reconciliation/40 bg-vt-surface px-2 py-0.5 text-[11px] font-semibold text-vt-reconciliation">
              <FlaskConical aria-hidden className="size-3" />
              Simulação visual de interface
            </span>
          )}
        </div>
      }
      bodyClassName={
        hasOpContent ? "space-y-4" : "flex flex-col items-center gap-3 p-8 text-center"
      }
      footerClassName="flex-wrap justify-between gap-3"
      footer={
        hasOpContent && op ? (
          <>
            <VtButton
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={reconcileMutation.isPending}
            >
              Cancelar
            </VtButton>
            <VtButton
              variant={selectedAction === "abort" ? "destructive" : "primary"}
              disabled={
                reconcileMutation.isPending ||
                op.status !== "uncertain" ||
                !canExecuteReconciliation ||
                isRetryBlockedWithoutVerification
              }
              onClick={handleSubmit}
            >
              <activeSpec.icon className="size-4" />
              {activeSpec.ctaLabel}
            </VtButton>
          </>
        ) : undefined
      }
    >
      {isLoading ? (
        <p className="text-sm text-vt-muted-text">
          Carregando operação externa para reconciliação…
        </p>
      ) : error || !op ? (
        <>
          <p className="text-sm text-vt-danger">Operação externa não encontrada.</p>
          <VtButton size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </VtButton>
        </>
      ) : (
        <>
          {!canExecuteReconciliation && (
            <div
              role="alert"
              data-testid="reconciliation-rbac-restriction-banner"
              className="flex items-start gap-2.5 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg px-4 py-3 text-xs text-vt-warning"
            >
              <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Reconciliação bloqueada por permissão RBAC</p>
                <p className="leading-relaxed text-vt-graphite">
                  O papel ativo (<strong>{perms.roleName ?? "Sessão não autenticada"}</strong>) não
                  possui a permissão{" "}
                  <code className="font-mono text-[11px]">reconciliation.execute</code> para
                  consultar ou reconciliar operações externas incertas.
                </p>
                <p className="text-[11px] text-vt-muted-text">
                  Solicite a ação a um Gestor ou Admin da Empresa, ou ajuste a matriz RBAC em Equipe
                  e permissões.
                  {isMockMode && " · Simulação visual de interface."}
                </p>
              </div>
            </div>
          )}

          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <span className="text-vt-muted-text">Sistema destino (Produção)</span>
                <p className="mt-0.5 font-semibold text-vt-graphite">{op.target_system}</p>
              </div>
              <div>
                <span className="text-vt-muted-text">Valor envolvido</span>
                <p className="vt-num mt-0.5 font-semibold text-vt-graphite">
                  {formatCentsBRL(op.amount_cents)}
                </p>
              </div>
              <div>
                <span className="text-vt-muted-text">Disparo original</span>
                <p className="vt-num mt-0.5 font-semibold text-vt-graphite">
                  {formatDateTime(op.dispatched_at)}
                </p>
              </div>
            </div>

            <p className="mt-3 text-xs text-vt-muted-text">{op.failure_reason}</p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-vt-border bg-vt-surface px-3 py-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-vt-muted-text">
                <KeyRound aria-hidden className="size-3.5 text-vt-reconciliation" />
                idempotency_key
              </span>
              <code className="font-mono text-xs font-semibold text-vt-graphite">
                {op.idempotency_key}
              </code>
            </div>
          </div>

          {op.last_verification && (
            <div
              data-testid="remote-verification-box"
              className="rounded-inner-card border border-vt-info/25 bg-vt-info-bg p-3.5 text-xs text-vt-graphite"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-vt-info">
                  Resultado da consulta remota ({op.last_verification.remote_status})
                </span>
                <span className="vt-num text-[11px] text-vt-muted-text">
                  {formatDateTime(op.last_verification.checked_at)}
                </span>
              </div>
              <p className="mt-1.5 text-vt-graphite">{op.last_verification.summary}</p>
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Escolha exatamente 1 ação governada (ReconcileAction)
            </p>
            <div
              role="radiogroup"
              aria-label="Ações de reconciliação"
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
            >
              {RECONCILE_OPTIONS.map((opt) => {
                const active = selectedAction === opt.action;
                const isDisabledOption =
                  opt.action === "authorize_single_retry" && !hasRemoteVerification;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.action}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={isDisabledOption}
                    data-testid={`reconcile-option-${opt.action}`}
                    title={
                      isDisabledOption
                        ? "Execute primeiro 'Verificar no sistema remoto' para desbloquear esta opção."
                        : undefined
                    }
                    onClick={() => {
                      if (isDisabledOption) return;
                      setFormError(null);
                      setSelectedAction(opt.action);
                    }}
                    className={cn(
                      "flex flex-col items-start rounded-inner-card border p-3.5 text-left transition-colors",
                      isDisabledOption
                        ? "cursor-not-allowed border-vt-border-subtle bg-vt-disabled-bg/70 opacity-65"
                        : active
                          ? "border-vt-orange-deep bg-vt-orange-mist/60"
                          : "border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-hover",
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-vt-graphite">
                        <Icon
                          aria-hidden
                          className={cn(
                            "size-4",
                            active ? "text-vt-orange-deep" : "text-vt-muted-text",
                          )}
                        />
                        {opt.title}
                      </span>
                      <span className="font-mono text-[10px] text-vt-muted-text">{opt.action}</span>
                    </div>
                    <p className="mt-1 text-xs text-vt-muted-text">{opt.description}</p>
                    {isDisabledOption && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-vt-warning">
                        <Lock aria-hidden className="size-3 shrink-0" />
                        Requer consulta remota prévia (verify_remote)
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {activeSpec.requiresRemoteRef && (
            <div>
              <label
                htmlFor="reconcile-remote-ref"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Referência remota efetivada (<span className="font-mono">remote_ref</span> ·
                obrigatória)
              </label>
              <input
                id="reconcile-remote-ref"
                ref={remoteRefInputRef}
                type="text"
                value={remoteRef}
                onChange={(ev) => {
                  setFormError(null);
                  setRemoteRef(ev.target.value);
                }}
                placeholder="Ex.: SAP-BELNR-5105609921"
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite placeholder:font-sans placeholder:text-vt-muted-text"
              />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="reconcile-audit-note"
                className="text-xs font-semibold text-vt-graphite"
              >
                Nota auditada da reconciliação
              </label>
              <span
                className={cn(
                  "rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                  activeSpec.requiresNote
                    ? "bg-vt-warning-bg text-vt-warning"
                    : "bg-vt-surface-hover text-vt-muted-text",
                )}
              >
                {activeSpec.requiresNote ? "Obrigatória" : "Opcional para consulta"}
              </span>
            </div>
            <textarea
              id="reconcile-audit-note"
              ref={noteInputRef}
              rows={2}
              value={note}
              onChange={(ev) => {
                setFormError(null);
                setNote(ev.target.value);
              }}
              placeholder="Registre a evidência verificada junto ao sistema destino ou controladoria…"
              className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
            />
          </div>

          {formError && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-xs font-semibold text-vt-danger"
            >
              <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
              {formError}
            </p>
          )}
        </>
      )}
    </VtModal>
  );
}
