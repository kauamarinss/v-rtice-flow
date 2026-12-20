import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cog,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  Flag,
  GitBranch,
  KeyRound,
  Scale,
  Send,
  ShieldAlert,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId } from "@/components/vt/session";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { VtResponsiveSplit } from "@/components/vt/VtResizableSplit";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { QuarantineDrawer } from "@/components/vt/ops/QuarantineDrawer";
import { ReconciliationModal } from "@/components/vt/ops/ReconciliationModal";
import { buildAuditableRunExportReport } from "@/components/vt/runs/runUtils";
import { formatCentsBRL, formatDateTime, formatDecimalBRL, formatDurationMs } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  VerticeApiError,
  type NodeKind,
  type RunStep,
  type StepAuditNote,
} from "@/types/verticeApi";

export const Route = createFileRoute("/runs/$id")({
  head: () => ({
    meta: [
      { title: "Detalhe da execução — Vértice" },
      {
        name: "description",
        content: "Linha do tempo de etapas, inspetor de payload e governança auditável.",
      },
      { property: "og:title", content: "Detalhe da execução — Vértice" },
      {
        property: "og:description",
        content: "Linha do tempo de etapas, inspetor de payload e governança auditável.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RunDetailRoute,
});

function RunDetailRoute() {
  const { id } = Route.useParams();
  return <RunDetailPage runId={id} />;
}

interface StepKindMeta {
  label: string;
  icon: LucideIcon;
  badgeClass: string;
  markerClass: string;
}

const STEP_KIND_META: Record<NodeKind, StepKindMeta> = {
  source: {
    label: "Fonte determinística",
    icon: Database,
    badgeClass: "bg-vt-surface-hover text-vt-graphite",
    markerClass: "border-vt-border bg-vt-surface text-vt-graphite",
  },
  deterministic: {
    label: "Etapa determinística",
    icon: Cog,
    badgeClass: "bg-vt-surface-hover text-vt-graphite",
    markerClass: "border-vt-border bg-vt-surface text-vt-graphite",
  },
  ai_agent: {
    label: "Agente de IA",
    icon: Bot,
    badgeClass: "bg-vt-ai-bg text-vt-ai",
    markerClass: "border-vt-ai/35 bg-vt-ai-bg text-vt-ai",
  },
  decision: {
    label: "Decisão determinística",
    icon: GitBranch,
    badgeClass: "bg-vt-surface-hover text-vt-graphite",
    markerClass: "border-vt-border bg-vt-surface text-vt-graphite",
  },
  approval: {
    label: "Aprovação humana",
    icon: ClipboardCheck,
    badgeClass: "bg-vt-warning-bg text-vt-warning",
    markerClass: "border-vt-warning/35 bg-vt-warning-bg text-vt-warning",
  },
  action: {
    label: "Ação externa",
    icon: Send,
    badgeClass: "bg-vt-info-bg text-vt-info",
    markerClass: "border-vt-info/35 bg-vt-info-bg text-vt-info",
  },
  terminal: {
    label: "Desfecho",
    icon: Flag,
    badgeClass: "bg-vt-surface-hover text-vt-graphite",
    markerClass: "border-vt-border bg-vt-surface text-vt-graphite",
  },
};

function pickInitialStepId(steps: readonly RunStep[]): string | null {
  if (steps.length === 0) return null;
  const priority =
    steps.find((s) => s.status === "requires_reconciliation") ??
    steps.find((s) => s.status === "waiting_approval") ??
    steps.find((s) => s.status === "failed" || s.status === "expired") ??
    steps.find((s) => (s.quarantined_rows_count ?? 0) > 0) ??
    steps[steps.length - 1];
  return priority?.node_id ?? null;
}

export function RunDetailPage({ runId }: { runId: string }) {
  const activeOrgId = useActiveOrgId();
  const perms = usePermissions();
  const canViewRuns = perms.can("runs.view");
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [quarantineOpen, setQuarantineOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  const {
    data: run,
    isLoading,
    isError,
    error,
    refetch: refetchRun,
    isFetching: isFetchingRun,
  } = useQuery({
    queryKey: queryKeys.runs.detail(activeOrgId, runId),
    queryFn: () => getApiClient().getRun(runId),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null,
  });

  const { data: externalOp = null } = useQuery({
    queryKey: queryKeys.runs.externalOp(activeOrgId, runId),
    queryFn: async () => {
      try {
        return await getApiClient().getExternalOp(runId);
      } catch (err) {
        if (err instanceof VerticeApiError && err.code === "NOT_FOUND") return null;
        throw err;
      }
    },
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null,
  });

  const { data: approvalsPage } = useQuery({
    queryKey: queryKeys.runs.approvals(activeOrgId, { run_id: runId, limit: 25 }),
    queryFn: () => getApiClient().listApprovals({ run_id: runId, limit: 25 }),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null,
  });

  const { data: quarantinesPage } = useQuery({
    queryKey: queryKeys.runs.quarantines(activeOrgId, { run_id: runId, limit: 25 }),
    queryFn: () => getApiClient().listQuarantines({ run_id: runId, limit: 25 }),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null,
  });

  const runApprovals = useMemo(() => approvalsPage?.items ?? [], [approvalsPage?.items]);
  const runQuarantines = useMemo(() => quarantinesPage?.items ?? [], [quarantinesPage?.items]);

  const pendingApproval = useMemo(
    () => runApprovals.find((a) => a.status === "pending") ?? null,
    [runApprovals],
  );

  const openQuarantine = useMemo(
    () => runQuarantines.find((q) => q.status === "open") ?? null,
    [runQuarantines],
  );

  useEffect(() => {
    if (!run) return;
    setSelectedStepId((current) => {
      if (current && run.steps.some((s) => s.node_id === current)) return current;
      return pickInitialStepId(run.steps);
    });
  }, [run]);

  const selectedStep = useMemo(() => {
    if (!run || run.steps.length === 0) return null;
    return run.steps.find((s) => s.node_id === selectedStepId) ?? run.steps[0] ?? null;
  }, [run, selectedStepId]);

  const selectedStepAuditNotes = useMemo((): StepAuditNote[] => {
    if (!selectedStep) return [];
    const base = [...(selectedStep.audit_notes ?? [])];
    const hasNoteAt = (at: string, summary: string) =>
      base.some((n) => n.at === at && n.summary === summary);

    if (
      externalOp &&
      (selectedStep.status === "requires_reconciliation" ||
        selectedStep.idempotency_key === externalOp.idempotency_key)
    ) {
      for (const entry of externalOp.audit_log) {
        const summary = `Reconciliação (${entry.action})`;
        if (
          !hasNoteAt(entry.at, summary) &&
          !base.some((n) => n.at === entry.at && n.kind === "reconciliation")
        ) {
          base.push({
            at: entry.at,
            kind: "reconciliation",
            actor: "Operador (Reconciliação)",
            summary,
            ...(entry.remote_ref ? { remote_ref: entry.remote_ref } : {}),
            ...(entry.note ? { justification: entry.note } : {}),
          });
        }
      }
    }

    if (selectedStep.node_kind === "approval") {
      for (const apr of runApprovals) {
        if (apr.decided_at && !base.some((n) => n.at === apr.decided_at && n.kind === "approval")) {
          base.push({
            at: apr.decided_at,
            kind: "approval",
            actor: "Alçada Aprovadora",
            summary: `Decisão de alçada: ${apr.status} (${apr.id}).`,
            ...(apr.justification ? { justification: apr.justification } : {}),
          });
        }
      }
    }

    if (selectedStep.quarantine_port || (selectedStep.quarantined_rows_count ?? 0) > 0) {
      for (const q of runQuarantines) {
        if (q.resolved_at && !base.some((n) => n.at === q.resolved_at && n.kind === "quarantine")) {
          base.push({
            at: q.resolved_at,
            kind: "quarantine",
            actor: "Operador (Quarentena)",
            summary: `Quarentena ${q.id} resolvida (${q.status}).`,
            ...(q.discard_justification ? { justification: q.discard_justification } : {}),
          });
        }
      }
    }

    return base;
  }, [selectedStep, externalOp, runApprovals, runQuarantines]);

  const handleExportJson = () => {
    if (!run) return;
    const payload = buildAuditableRunExportReport({
      run,
      approvals: runApprovals,
      quarantines: runQuarantines,
      externalOp,
      isMockMode,
    });
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `vertice_run_${run.id}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    toast.success(
      `Log auditável ${run.id} exportado em JSON${isMockMode ? " (mock_prototype: true)" : ""}.`,
    );
  };

  if (!canViewRuns) {
    return <AccessDeniedView areaLabel="Detalhe da execução" requiredPermissions={["runs.view"]} />;
  }

  if (isLoading) {
    return <VtCardsSkeleton count={2} columnsClassName="grid-cols-1" />;
  }

  if (isError) {
    const isNotFound = error instanceof VerticeApiError && error.code === "NOT_FOUND";
    if (!isNotFound) {
      return (
        <div className="py-6">
          <ApiErrorState
            error={error}
            title="Não foi possível carregar os detalhes da execução"
            onRetry={() => {
              void refetchRun();
            }}
            isRetrying={isFetchingRun}
            testId="run-detail-error-state"
            secondaryAction={
              <VtButton asChild variant="secondary">
                <Link to="/runs">
                  <ArrowLeft aria-hidden className="size-4" />
                  Voltar para Execuções
                </Link>
              </VtButton>
            }
          />
        </div>
      );
    }

    return (
      <OpaqueSurface data-testid="run-not-found-state">
        <EmptyState
          icon={Activity}
          title="Execução não encontrada"
          description={
            error.message || "Esta execução não existe ou não pertence à organização ativa."
          }
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/runs">
                <ArrowLeft aria-hidden className="size-4" />
                Voltar para Execuções
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  if (!run) {
    return (
      <OpaqueSurface data-testid="run-not-found-state">
        <EmptyState
          icon={Activity}
          title="Execução não encontrada"
          description="Esta execução não existe ou não pertence à organização ativa."
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/runs">
                <ArrowLeft aria-hidden className="size-4" />
                Voltar para Execuções
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  const requiresProductionReconciliation =
    run.status === "requires_reconciliation" && run.mode === "production";

  const resolvedApprovals = runApprovals.filter((a) => a.status !== "pending");
  const resolvedQuarantines = runQuarantines.filter((q) => q.status !== "open");

  return (
    <div className="space-y-5">
      <PageHeader
        showTitle
        eyebrow={
          <>
            <Link
              to="/runs"
              className="inline-flex h-8 items-center gap-1.5 rounded-control border border-vt-border bg-vt-surface px-2.5 text-xs font-semibold text-vt-graphite transition-colors hover:bg-vt-surface-hover"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              Execuções
            </Link>
            <span
              data-testid="run-detail-id"
              className="rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 font-mono text-xs font-semibold text-vt-graphite"
            >
              {run.id}
            </span>
            <StatusBadge kind="run" value={run.status} />
            <StatusBadge kind="mode" value={run.mode} />
          </>
        }
        title={
          <Link
            to="/flows/$id"
            params={{ id: run.workflow_id }}
            data-testid="run-workflow-link"
            className="inline-flex items-center gap-2 transition-colors hover:text-vt-orange-deep"
          >
            <span>{run.workflow_name}</span>
            <ExternalLink aria-hidden className="size-5 shrink-0 text-vt-muted-text" />
          </Link>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-vt-graphite">{run.workflow_code}</span>
            {run.workflow_version && (
              <>
                <span>·</span>
                <span className="vt-num font-mono">Versão {run.workflow_version}</span>
              </>
            )}
            <span>·</span>
            <span>{run.reference}</span>
          </span>
        }
        actions={
          <VtButton variant="secondary" size="sm" onClick={handleExportJson}>
            <Download aria-hidden className="size-4" />
            Exportar log (JSON)
          </VtButton>
        }
      />

      {/* 1. Metadados cronológicos e custo/tempo em superfície 100% opaca */}
      <OpaqueSurface data-testid="run-detail-header" className="p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
            <p className="text-[11px] font-medium text-vt-muted-text">Início e término</p>
            <p className="vt-num mt-1 text-xs font-semibold text-vt-graphite">
              Início: {formatDateTime(run.started_at)}
            </p>
            <p className="vt-num mt-0.5 text-xs text-vt-muted-text">
              Término: {run.finished_at ? formatDateTime(run.finished_at) : "Em andamento"}
            </p>
          </div>

          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
            <p className="text-[11px] font-medium text-vt-muted-text">
              Valor operacional envolvido
            </p>
            <p className="vt-num mt-1 text-lg font-bold leading-tight text-vt-graphite">
              {formatDecimalBRL(run.amount_decimal)}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-vt-muted-text" title={run.reference}>
              {run.reference}
            </p>
          </div>

          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
            <p className="flex items-center gap-1 text-[11px] font-medium text-vt-muted-text">
              <Sparkles aria-hidden className="size-3 text-vt-ai" />
              Tempo & Custo IA simulado
            </p>
            <div className="vt-num mt-1 flex items-baseline gap-2">
              <span className="text-sm font-bold text-vt-graphite">
                {formatDurationMs(run.duration_ms, run.finished_at ? "—" : "Em curso")}
              </span>
              <span className="text-xs text-vt-muted-text">·</span>
              <span className="text-sm font-semibold text-vt-ai">
                {formatCentsBRL(run.estimated_ai_cost_cents ?? 0)}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-vt-muted-text">
              {isMockMode ? "Estimativa simulada · sem cobrança real" : "Métricas de execução"}
            </p>
          </div>

          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
            <p className="flex items-center gap-1 text-[11px] font-medium text-vt-muted-text">
              <KeyRound aria-hidden className="size-3 text-vt-muted-text" />
              Chave de idempotência
            </p>
            <p className="mt-1 break-all font-mono text-xs font-semibold text-vt-graphite">
              {externalOp?.idempotency_key ?? run.idempotency_key}
            </p>
            <p className="vt-num mt-0.5 text-[11px] text-vt-muted-text">
              {run.steps.length} etapa(s) registrada(s)
            </p>
          </div>
        </div>
      </OpaqueSurface>

      {/* 2. Faixas e Cards de Governança Contextual (reutilizando exatamente LV-03) */}
      {requiresProductionReconciliation && (
        <OpaqueSurface
          data-testid="reconciliation-alert-banner"
          className="overflow-hidden border-vt-reconciliation/30 p-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-vt-reconciliation/20 bg-vt-reconciliation-bg px-6 py-4 text-vt-reconciliation">
            <div className="flex items-start gap-3">
              <Scale aria-hidden className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-xs font-bold uppercase tracking-caps">
                  Requer reconciliação · Política Zero Retry Cego
                </p>
                <p className="mt-0.5 text-sm font-semibold text-vt-graphite">
                  {externalOp?.operation_label ??
                    "Efeito externo em produção sem confirmação de commit"}
                </p>
              </div>
            </div>
            <VtButton variant="primary" size="sm" onClick={() => setReconcileOpen(true)}>
              <Scale aria-hidden className="size-4" />
              Reconciliar efeito
            </VtButton>
          </div>
          <div className="space-y-3 p-5 sm:px-6 text-sm">
            <p className="text-vt-muted-text">
              {externalOp?.failure_reason ??
                "Não há confirmação de efetivação no sistema externo. Reenvios automáticos ou às cegas são bloqueados para evitar duplicidade."}
              {isMockMode ? " (Simulação visual de interface · Modo Protótipo)." : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2 rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2 text-xs">
              <KeyRound aria-hidden className="size-3.5 text-vt-reconciliation" />
              <span className="text-vt-muted-text">idempotency_key:</span>
              <code className="font-mono font-semibold text-vt-graphite">
                {externalOp?.idempotency_key ?? run.idempotency_key}
              </code>
            </div>
          </div>
        </OpaqueSurface>
      )}

      {pendingApproval && (
        <OpaqueSurface
          data-testid="pending-approval-banner"
          className="flex flex-wrap items-center justify-between gap-4 p-5 sm:px-6"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-inner-card bg-vt-warning-bg text-vt-warning">
              <ClipboardCheck aria-hidden className="size-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-caps text-vt-warning">
                  Aprovação humana pendente ({pendingApproval.id})
                </span>
                <span className="vt-num text-xs text-vt-muted-text">
                  SLA até {formatDateTime(pendingApproval.sla_due_at)}
                </span>
              </div>
              <p className="mt-0.5 text-sm font-semibold text-vt-graphite">
                {pendingApproval.title}
              </p>
              <p className="mt-0.5 text-xs text-vt-muted-text">
                {pendingApproval.reason} ·{" "}
                <span className="vt-num font-semibold text-vt-graphite">
                  {formatCentsBRL(pendingApproval.suggested_total_cents)}
                </span>
              </p>
            </div>
          </div>
          <VtButton
            size="sm"
            variant={requiresProductionReconciliation ? "secondary" : "primary"}
            onClick={() => setApprovalOpen(true)}
          >
            <ClipboardCheck aria-hidden className="size-4" />
            Revisar lote
          </VtButton>
        </OpaqueSurface>
      )}

      {openQuarantine && (
        <OpaqueSurface
          data-testid="open-quarantine-banner"
          className="flex flex-wrap items-center justify-between gap-4 p-5 sm:px-6"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-inner-card bg-vt-warning-bg text-vt-warning">
              <ShieldAlert aria-hidden className="size-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-caps text-vt-warning">
                  Porta quarantined aberta ({openQuarantine.id})
                </span>
                <span className="vt-num text-xs text-vt-success font-medium">
                  {openQuarantine.valid_rows_forwarded} de {openQuarantine.total_rows_ingested}{" "}
                  linhas válidas seguiram normalmente
                </span>
              </div>
              <p className="mt-0.5 text-sm font-semibold text-vt-graphite">
                {openQuarantine.title}
              </p>
              <p className="mt-0.5 text-xs text-vt-muted-text">
                {openQuarantine.rows.length} linha(s) retida(s) · Impacto:{" "}
                <span className="vt-num font-semibold text-vt-graphite">
                  {formatDecimalBRL(openQuarantine.amount_decimal)}
                </span>
              </p>
            </div>
          </div>
          <VtButton
            size="sm"
            variant={requiresProductionReconciliation || pendingApproval ? "secondary" : "primary"}
            onClick={() => setQuarantineOpen(true)}
          >
            <ShieldAlert aria-hidden className="size-4" />
            Tratar quarentena
          </VtButton>
        </OpaqueSurface>
      )}

      {/* Resumo auditável de decisões já concluídas nesta execução */}
      {(externalOp && externalOp.status !== "uncertain") ||
      resolvedApprovals.length > 0 ||
      resolvedQuarantines.length > 0 ? (
        <OpaqueSurface data-testid="resolved-governance-summary" className="space-y-3 p-5 sm:px-6">
          <h2 className="text-sm font-semibold text-vt-graphite">
            Decisões de governança registradas nesta execução
          </h2>

          {externalOp && externalOp.status !== "uncertain" && (
            <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite">
                  <Scale aria-hidden className="size-3.5 text-vt-reconciliation" />
                  Reconciliação externa ({externalOp.id}) · status:{" "}
                  <span className="font-mono">{externalOp.status}</span>
                </span>
                {externalOp.remote_ref && (
                  <span className="rounded-pill bg-vt-success-bg px-2.5 py-0.5 font-mono text-[11px] font-semibold text-vt-success">
                    remote_ref: {externalOp.remote_ref}
                  </span>
                )}
              </div>
              {externalOp.audit_log.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-vt-border-subtle pt-2 text-vt-muted-text">
                  {externalOp.audit_log.map((entry, idx) => (
                    <li key={idx} className="flex flex-wrap items-center gap-2">
                      <span className="vt-num">{formatDateTime(entry.at)}</span>
                      <span className="font-mono font-semibold text-vt-graphite">
                        {entry.action}
                      </span>
                      {entry.remote_ref && (
                        <span className="font-mono text-vt-graphite">({entry.remote_ref})</span>
                      )}
                      {entry.note && <span>— {entry.note}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {resolvedApprovals.map((apr) => (
            <div
              key={apr.id}
              className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite">
                  <CheckCircle2 aria-hidden className="size-3.5 text-vt-success" />
                  Alçada {apr.id} · status: <span className="font-mono">{apr.status}</span>
                </span>
                <span className="vt-num font-semibold text-vt-graphite">
                  Aprovado: {formatCentsBRL(apr.approved_total_cents)}
                </span>
              </div>
              {apr.justification && (
                <p className="mt-1.5 text-vt-muted-text">Justificativa: {apr.justification}</p>
              )}
              {apr.decision_idempotency_key && (
                <p className="mt-1 font-mono text-[11px] text-vt-muted-text">
                  idempotency_key: {apr.decision_idempotency_key}
                </p>
              )}
            </div>
          ))}

          {resolvedQuarantines.map((q) => (
            <div
              key={q.id}
              className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite">
                  <ShieldAlert aria-hidden className="size-3.5 text-vt-warning" />
                  Quarentena {q.id} · status: <span className="font-mono">{q.status}</span>
                </span>
                {q.resolved_at && (
                  <span className="vt-num text-vt-muted-text">
                    Resolvido em {formatDateTime(q.resolved_at)}
                  </span>
                )}
              </div>
              {q.discard_justification && (
                <p className="mt-1.5 text-vt-muted-text">
                  Justificativa: {q.discard_justification}
                </p>
              )}
            </div>
          ))}
        </OpaqueSurface>
      ) : null}

      {/* 3. Timeline Passo a Passo + Inspetor de Payload & Evidência (redimensionáveis >= 1280px) */}
      <VtResponsiveSplit
        storageId="vertice_layout_run_detail_v1"
        leftId="run-timeline"
        rightId="run-inspector"
        defaultLeftSize="58%"
        defaultRightSize="42%"
        minLeftSize="42%"
        minRightSize="28%"
        maxRightSize="55%"
        stackGapClass="gap-4"
        left={
          /* Timeline cronológica das etapas */
          <OpaqueSurface data-testid="run-steps-timeline" className="min-w-0 p-4 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle pb-3">
              <div>
                <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
                  Timeline de etapas percorridas
                </h2>
                <p className="text-xs text-vt-muted-text">
                  Clique em qualquer etapa para inspecionar payloads de entrada, saída e trilha de
                  auditoria.
                </p>
              </div>
              <span className="vt-num rounded-pill bg-vt-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-vt-muted-text">
                {run.steps.length} etapa(s)
              </span>
            </div>

            {run.steps.length === 0 ? (
              <p className="py-6 text-sm text-vt-muted-text">
                Sem etapas registradas ainda para esta execução.
              </p>
            ) : (
              <ol className="relative space-y-2.5">
                {run.steps.map((step, index) => {
                  const kind = step.node_kind ?? "deterministic";
                  const meta = STEP_KIND_META[kind];
                  const StepIcon = meta.icon;
                  const isSelected = selectedStep?.node_id === step.node_id;
                  const quarantinedCount = step.quarantined_rows_count ?? 0;

                  return (
                    <li key={`${step.node_id}-${index}`} className="relative">
                      {index < run.steps.length - 1 && (
                        <span
                          aria-hidden
                          className="pointer-events-none absolute left-[21px] top-11 bottom-[-12px] w-px bg-vt-border"
                        />
                      )}
                      <button
                        type="button"
                        data-testid={`timeline-step-${step.node_id}`}
                        aria-expanded={isSelected}
                        onClick={() => setSelectedStepId(step.node_id)}
                        className={cn(
                          "flex w-full items-start gap-3.5 rounded-inner-card border p-3.5 text-left transition-colors",
                          isSelected
                            ? "border-vt-orange-deep bg-vt-orange-mist/40"
                            : "border-vt-border-subtle bg-vt-surface hover:border-vt-border hover:bg-vt-surface-subtle/70",
                        )}
                      >
                        <div
                          className={cn(
                            "relative z-10 flex size-9 shrink-0 items-center justify-center rounded-control border",
                            meta.markerClass,
                          )}
                        >
                          <StepIcon aria-hidden className="size-4" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="vt-num font-mono text-[11px] font-semibold text-vt-muted-text">
                                #{index + 1}
                              </span>
                              <span className="text-sm font-semibold text-vt-graphite">
                                {step.label}
                              </span>
                            </div>
                            <StatusBadge kind="step" value={step.status} />
                          </div>

                          {/* Selos de diferenciação: Determinístico vs. Agente de IA vs. Aprovação vs. Porta quarantined */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                                meta.badgeClass,
                              )}
                            >
                              <StepIcon aria-hidden className="size-3" />
                              {meta.label}
                            </span>

                            {(step.quarantine_port || quarantinedCount > 0) && (
                              <span
                                className={cn(
                                  "vt-num inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                                  quarantinedCount > 0
                                    ? "bg-vt-warning-bg text-vt-warning"
                                    : "border border-vt-border-subtle bg-vt-surface-subtle text-vt-muted-text",
                                )}
                              >
                                <ShieldAlert aria-hidden className="size-3" />
                                {quarantinedCount > 0
                                  ? `Porta quarantined · ${quarantinedCount} retida(s)`
                                  : "Porta quarantined"}
                              </span>
                            )}

                            {step.idempotency_key && (
                              <span className="inline-flex items-center gap-1 rounded-pill bg-vt-surface-subtle px-2 py-0.5 font-mono text-[10px] text-vt-muted-text">
                                <KeyRound aria-hidden className="size-3" />
                                idempotente
                              </span>
                            )}
                          </div>

                          {step.output_summary && (
                            <p className="text-xs leading-relaxed text-vt-muted-text">
                              {step.output_summary}
                            </p>
                          )}

                          <div className="vt-num flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-vt-muted-text">
                            <span className="inline-flex items-center gap-1">
                              <Clock aria-hidden className="size-3" />
                              {formatDateTime(step.started_at)}
                            </span>
                            <span>
                              Duração:{" "}
                              <strong className="font-semibold text-vt-graphite">
                                {formatDurationMs(
                                  step.duration_ms,
                                  step.finished_at ? "—" : "Em curso",
                                )}
                              </strong>
                            </span>
                            <span className="font-mono text-[10px]">{step.node_id}</span>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </OpaqueSurface>
        }
        right={
          /* Inspetor de Payload & Evidência (100% Opaco #FFFFFF) */
          <OpaqueSurface
            data-testid="step-payload-inspector"
            className="flex min-w-0 flex-col gap-4 p-4 sm:p-6 xl:sticky xl:top-[84px] xl:self-start"
          >
            <div className="flex items-start justify-between gap-2 border-b border-vt-border-subtle pb-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-caps text-vt-muted-text">
                  <FileCode2 aria-hidden className="size-3.5" />
                  Inspetor de Payload & Evidência
                </p>
                <h2 className="mt-1 font-brand text-base font-bold tracking-h3 text-vt-graphite">
                  {selectedStep ? selectedStep.label : "Selecione uma etapa"}
                </h2>
              </div>
              {selectedStep && <StatusBadge kind="step" value={selectedStep.status} />}
            </div>

            {!selectedStep ? (
              <p className="text-xs text-vt-muted-text">
                Clique em uma etapa da timeline para inspecionar sua entrada, saída, duração e
                trilha de auditoria.
              </p>
            ) : (
              <div className="space-y-4">
                {/* Metadados da etapa selecionada */}
                <div className="grid grid-cols-1 gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3 text-xs sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] text-vt-muted-text">Identificador do nó</p>
                    <p className="mt-0.5 font-mono font-semibold text-vt-graphite">
                      {selectedStep.node_id}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-vt-muted-text">Duração</p>
                    <p className="vt-num mt-0.5 font-semibold text-vt-graphite">
                      {formatDurationMs(
                        selectedStep.duration_ms,
                        selectedStep.finished_at ? "—" : "Em curso",
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-vt-muted-text">Início</p>
                    <p className="vt-num mt-0.5 font-medium text-vt-graphite">
                      {formatDateTime(selectedStep.started_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-vt-muted-text">Término</p>
                    <p className="vt-num mt-0.5 font-medium text-vt-graphite">
                      {selectedStep.finished_at
                        ? formatDateTime(selectedStep.finished_at)
                        : "Em curso"}
                    </p>
                  </div>
                </div>

                {/* Chave de idempotência quando houver */}
                {selectedStep.idempotency_key && (
                  <div
                    data-testid="step-idempotency-key"
                    className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5"
                  >
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold text-vt-muted-text">
                      <KeyRound aria-hidden className="size-3.5 text-vt-reconciliation" />
                      Chave de idempotência da etapa
                    </p>
                    <code className="mt-1 block break-all font-mono text-xs font-semibold text-vt-graphite">
                      {selectedStep.idempotency_key}
                    </code>
                  </div>
                )}

                {/* Entrada (JetBrains Mono em bloco opaco) */}
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-vt-graphite">
                    Entrada (input_payload)
                  </p>
                  <pre
                    data-testid="step-input-payload"
                    className="max-h-48 overflow-auto rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3 font-mono text-[11px] leading-relaxed text-vt-graphite"
                  >
                    {JSON.stringify(
                      selectedStep.input_payload ?? {
                        node_id: selectedStep.node_id,
                        workflow_code: run.workflow_code,
                        reference: run.reference,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>

                {/* Saída (JetBrains Mono em bloco opaco) */}
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-vt-graphite">
                    Saída (output_payload)
                  </p>
                  <pre
                    data-testid="step-output-payload"
                    className="max-h-56 overflow-auto rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3 font-mono text-[11px] leading-relaxed text-vt-graphite"
                  >
                    {JSON.stringify(
                      selectedStep.output_payload ?? {
                        status: selectedStep.status,
                        output_summary: selectedStep.output_summary ?? null,
                        mock_prototype: isMockMode,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>

                {/* Trilha de auditoria da etapa */}
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-vt-graphite">
                    Trilha de auditoria & evidências
                  </p>
                  {selectedStepAuditNotes.length === 0 ? (
                    <p className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3 text-xs text-vt-muted-text">
                      Nenhuma intervenção manual ou anotação de reconciliação registrada nesta
                      etapa.
                    </p>
                  ) : (
                    <ul
                      data-testid="step-audit-notes"
                      className="space-y-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3 text-xs"
                    >
                      {selectedStepAuditNotes.map((entry, idx) => (
                        <li
                          key={`${entry.at}-${idx}`}
                          className={cn(
                            "space-y-1",
                            idx > 0 && "border-t border-vt-border-subtle pt-2",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-semibold text-vt-graphite">{entry.actor}</span>
                            <span className="vt-num text-[11px] text-vt-muted-text">
                              {formatDateTime(entry.at)}
                            </span>
                          </div>
                          <p className="text-vt-graphite">{entry.summary}</p>
                          {entry.remote_ref && (
                            <p className="font-mono text-[11px] font-semibold text-vt-success">
                              remote_ref: {entry.remote_ref}
                            </p>
                          )}
                          {entry.justification && (
                            <p className="rounded-[8px] border border-vt-border-subtle bg-vt-surface px-2.5 py-1.5 text-[11px] text-vt-muted-text">
                              <strong className="text-vt-graphite">Nota auditada:</strong>{" "}
                              {entry.justification}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </OpaqueSurface>
        }
      />

      {/* Drawers e Modais governados reutilizados exatamente do LV-03 */}
      <BatchApprovalDrawer
        approvalId={pendingApproval?.id ?? null}
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
      />

      <QuarantineDrawer
        quarantineId={openQuarantine?.id ?? null}
        open={quarantineOpen}
        onOpenChange={setQuarantineOpen}
      />

      <ReconciliationModal
        externalOpOrRunId={externalOp?.id ?? run.id}
        open={reconcileOpen}
        onOpenChange={setReconcileOpen}
      />
    </div>
  );
}
