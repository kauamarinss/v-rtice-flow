import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Eye,
  FlaskConical,
  Lock,
  PencilLine,
  Plug,
  Rocket,
  ShieldAlert,
  Snowflake,
  type LucideIcon,
} from "lucide-react";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { VtButton } from "@/components/vt/surfaces";
import { usePermissions } from "@/components/vt/permissions";
import { VtModal } from "@/components/vt/VtModal";
import { requiredPermissionsFor } from "@/domain/endpointAccess";
import { evaluateWorkflowTransition } from "@/domain/governance";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isMockMode } from "@/services/apiClient";
import type {
  ConnectorConnection,
  WorkflowDetail,
  WorkflowGraph,
  WorkflowStatus,
} from "@/types/verticeApi";

export interface StageTransitionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workflow: WorkflowDetail;
  draftGraph?: WorkflowGraph;
  connections?: readonly ConnectorConnection[];
  hasUnsavedChanges: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSaveBeforeTransition: () => void;
  onRemapConnections?: (nodeToConnectionMap: Record<string, string>) => void;
  onConfirmTransition: (targetStatus: WorkflowStatus, note: string) => void;
}

interface StageOption {
  status: WorkflowStatus;
  title: string;
  description: string;
  governanceNote: string;
  icon: LucideIcon;
}

const STAGE_OPTIONS: readonly StageOption[] = [
  {
    status: "draft_only",
    title: "Rascunho (draft_only)",
    description: "Edição livre em laboratório, sem execução agendada nem efeitos externos.",
    governanceNote: "Recomendado para reabrir fluxos arquivados ou revisar regras.",
    icon: PencilLine,
  },
  {
    status: "shadow",
    title: "Modo sombra (shadow)",
    description: "Observa dados reais em paralelo e bloqueia fisicamente escritas externas.",
    governanceNote: "Ideal para calibrar tolerâncias e aprovações antes de produção.",
    icon: Eye,
  },
  {
    status: "published",
    title: "Publicado em produção (published)",
    description: "Habilita execuções em produção com chaves de idempotência e reconciliação.",
    governanceNote: "Exige grafo estruturalmente válido (sem erros bloqueantes).",
    icon: Rocket,
  },
  {
    status: "archived",
    title: "Arquivado (archived)",
    description: "Desativa a automação preservando todo o histórico auditável de execuções.",
    governanceNote: "Para reativar depois, será necessário retornar primeiro para Rascunho.",
    icon: Archive,
  },
];

function isTransitionAllowed(from: WorkflowStatus, to: WorkflowStatus): boolean {
  if (from === to) return false;
  if (from === "archived") return to === "draft_only";
  return true;
}

function defaultTargetStatus(current: WorkflowStatus): WorkflowStatus {
  switch (current) {
    case "draft_only":
      return "shadow";
    case "shadow":
      return "published";
    case "published":
      return "shadow";
    case "archived":
      return "draft_only";
  }
}

const EMPTY_CONNECTIONS: readonly ConnectorConnection[] = [];

export function StageTransitionModal({
  open,
  onOpenChange,
  workflow,
  draftGraph,
  connections = EMPTY_CONNECTIONS,
  hasUnsavedChanges,
  isSubmitting,
  errorMessage,
  onSaveBeforeTransition,
  onRemapConnections,
  onConfirmTransition,
}: StageTransitionModalProps) {
  const perms = usePermissions();
  const [target, setTarget] = useState<WorkflowStatus>(() => defaultTargetStatus(workflow.status));
  const [note, setNote] = useState("");
  const [remappings, setRemappings] = useState<Record<string, string>>({});

  const activeGraph = draftGraph ?? workflow.graph;
  const connById = useMemo(() => new Map(connections.map((c) => [c.id, c])), [connections]);

  const draftConnectionViolations = useMemo(() => {
    const violations: Array<{
      nodeId: string;
      nodeLabel: string;
      draftConn: ConnectorConnection;
      prodCandidates: ConnectorConnection[];
    }> = [];
    for (const node of activeGraph.nodes) {
      if (!node.connection_id) continue;
      const conn = connById.get(node.connection_id);
      if (conn && conn.environment === "draft") {
        const prodCandidates = connections.filter(
          (c) =>
            c.connector_slug === conn.connector_slug &&
            c.environment === "production" &&
            c.status !== "disabled",
        );
        violations.push({
          nodeId: node.id,
          nodeLabel: node.label,
          draftConn: conn,
          prodCandidates,
        });
      }
    }
    return violations;
  }, [activeGraph.nodes, connById, connections]);

  useEffect(() => {
    if (!open) return;
    setTarget(defaultTargetStatus(workflow.status));
    setNote("");
    const defaults: Record<string, string> = {};
    for (const v of draftConnectionViolations) {
      if (v.prodCandidates[0]) {
        defaults[v.nodeId] = v.prodCandidates[0].id;
      }
    }
    setRemappings(defaults);
  }, [open, workflow.status, draftConnectionViolations]);

  const isPublishTarget = target === "published";
  const isPromotionTarget = target === "published" || target === "shadow";
  const requiredTargetPermissions = requiredPermissionsFor("transitionWorkflowStatus", {
    target_status: target,
  });
  const missingTargetPermissions = requiredTargetPermissions.filter((perm) => !perms.can(perm));
  const targetPermissionBlocked = missingTargetPermissions.length > 0;
  const governanceCheck = useMemo(
    () =>
      evaluateWorkflowTransition({
        targetStatus: target,
        actorUserId: perms.userId ?? "",
        lastEditedByUserId: workflow.last_edited_by_user_id,
        sodEnforced: perms.isSodEnforced,
        activeFreezeWindows: perms.activeFreezeWindows,
        workflowDepartment: workflow.department,
      }),
    [
      target,
      perms.userId,
      workflow.last_edited_by_user_id,
      perms.isSodEnforced,
      perms.activeFreezeWindows,
      workflow.department,
    ],
  );
  const sodBlocked = !governanceCheck.allowed && governanceCheck.rule === "sod";
  const freezeBlocked = !governanceCheck.allowed && governanceCheck.rule === "freeze_window";
  const blockingFreezeDetails = freezeBlocked ? governanceCheck.details : null;
  const activeFreezeBlock = blockingFreezeDetails
    ? (perms.activeFreezeWindows.find((fw) => fw.id === blockingFreezeDetails.freeze_window_id) ??
      null)
    : null;
  const draftConnBlocked = isPublishTarget && draftConnectionViolations.length > 0;

  const canConfirm =
    !hasUnsavedChanges &&
    !isSubmitting &&
    isTransitionAllowed(workflow.status, target) &&
    !targetPermissionBlocked &&
    governanceCheck.allowed &&
    !draftConnBlocked;

  const canApplyRemap =
    Boolean(onRemapConnections) &&
    draftConnectionViolations.length > 0 &&
    draftConnectionViolations.every((v) => Boolean(remappings[v.nodeId]));

  return (
    <VtModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      testId="stage-transition-modal"
      closeAriaLabel="Fechar modal de alteração de estágio"
      headerEyebrow={
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold text-vt-muted-text">
            {workflow.code} · expected_revision: r{workflow.revision}
          </span>
          <StatusBadge kind="workflow" value={workflow.status} />
        </div>
      }
      title="Alterar estágio / Publicar"
      description="Transição controlada de ciclo de vida com proteção otimista de revisão."
      bodyClassName="space-y-4"
      footer={
        <>
          <VtButton variant="ghost" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
            Cancelar
          </VtButton>
          <VtButton
            variant="primary"
            disabled={!canConfirm}
            onClick={() => onConfirmTransition(target, note.trim())}
            data-testid="confirm-stage-transition"
          >
            Confirmar alteração de estágio
          </VtButton>
        </>
      }
    >
      {isMockMode && (
        <div className="rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3.5 py-2.5 text-xs text-vt-warning">
          <p className="inline-flex items-center gap-1.5 font-semibold">
            <FlaskConical aria-hidden className="size-3.5 shrink-0" />
            Modo Protótipo (Mocks Locais) — Simulação visual de interface
          </p>
          <p className="mt-0.5 leading-relaxed">
            Esta transição é gravada no ambiente demonstrativo e não ativa agendamentos nem
            integrações externas reais. A homologação oficial ocorre no servidor.
          </p>
        </div>
      )}

      {hasUnsavedChanges && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-warning">
          <div className="flex items-start gap-2">
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p className="leading-relaxed">
              Há alterações não salvas no canvas. Salve o rascunho antes de alterar o estágio para
              garantir integridade da revisão.
            </p>
          </div>
          <VtButton size="sm" variant="secondary" onClick={onSaveBeforeTransition}>
            Salvar rascunho agora
          </VtButton>
        </div>
      )}

      {targetPermissionBlocked && (
        <div
          role="alert"
          data-testid="stage-publish-rbac-banner"
          className="flex items-start gap-2.5 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg px-4 py-3 text-xs text-vt-warning"
        >
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              {isPromotionTarget
                ? target === "published"
                  ? "Publicação em produção bloqueada por permissão RBAC"
                  : "Promoção para Modo sombra bloqueada por permissão RBAC"
                : "Alteração de estágio bloqueada por permissão RBAC"}
            </p>
            <p className="leading-relaxed text-vt-graphite">
              O papel ativo (<strong>{perms.roleName ?? "Sessão não autenticada"}</strong>) não
              possui a permissão{" "}
              <code className="font-mono text-[11px]">{missingTargetPermissions.join(", ")}</code>.{" "}
              {isPromotionTarget
                ? "Solicite a promoção a um Gestor ou Admin da Empresa."
                : "Solicite a alteração a um editor autorizado."}
            </p>
          </div>
        </div>
      )}

      {sodBlocked && !governanceCheck.allowed && (
        <div
          role="alert"
          data-testid="stage-publish-sod-banner"
          className="flex items-start gap-2.5 rounded-inner-card border border-vt-danger/35 bg-vt-danger-bg px-4 py-3 text-xs text-vt-danger"
        >
          <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Segregação de Funções (SoD) ativa — auto-promoção bloqueada
            </p>
            <p className="leading-relaxed text-vt-graphite">
              {governanceCheck.message}
              {isMockMode && " (Modo Protótipo.)"}
            </p>
          </div>
        </div>
      )}

      {blockingFreezeDetails && (
        <div
          role="alert"
          data-testid="stage-publish-freeze-banner"
          className="flex items-start gap-2.5 rounded-inner-card border border-vt-info/40 bg-vt-info-bg px-4 py-3 text-xs text-vt-info"
        >
          <Snowflake aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-semibold">
              Janela de Congelamento ativa
              {activeFreezeBlock ? ` — ${activeFreezeBlock.title}` : ""}
            </p>
            <p className="leading-relaxed text-vt-graphite">
              {isPublishTarget ? "Publicações em produção" : "Promoções para Modo sombra"} estão
              congeladas até{" "}
              <span className="vt-num font-semibold">
                {formatDateTime(blockingFreezeDetails.freeze_window_ends_at)}
              </span>
              {activeFreezeBlock ? `. Motivo: ${activeFreezeBlock.reason}` : "."}
            </p>
          </div>
        </div>
      )}

      {draftConnBlocked && (
        <div
          role="alert"
          data-testid="stage-draft-connection-block"
          className="space-y-3 rounded-inner-card border border-vt-danger/45 bg-vt-danger-bg/75 px-4 py-3.5 text-xs text-vt-danger"
        >
          <div className="flex items-start gap-2.5">
            <Plug aria-hidden className="mt-0.5 size-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Conexão em Rascunho (draft) detectada — publicação bloqueada
              </p>
              <p className="leading-relaxed text-vt-graphite">
                Fluxos publicados não podem utilizar conexões de ambiente{" "}
                <code className="font-mono font-semibold">draft</code>. Mapeie abaixo para uma conta
                de <strong>Produção</strong> antes de publicar.
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-[10px] border border-vt-border-subtle bg-vt-surface p-3 text-vt-graphite">
            {draftConnectionViolations.map((v) => (
              <div
                key={v.nodeId}
                className="flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold">{v.nodeLabel}</p>
                  <p className="text-[11px] text-vt-muted-text">
                    Atual:{" "}
                    <span className="font-mono text-vt-danger">
                      {v.draftConn.account_label} (draft)
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <ArrowRight aria-hidden className="size-3.5 text-vt-muted-text" />
                  {v.prodCandidates.length > 0 ? (
                    <select
                      aria-label={`Substituir conexão da etapa ${v.nodeLabel}`}
                      data-testid={`stage-remap-select-${v.nodeId}`}
                      value={remappings[v.nodeId] ?? ""}
                      onChange={(ev) =>
                        setRemappings((prev) => ({
                          ...prev,
                          [v.nodeId]: ev.target.value,
                        }))
                      }
                      className="h-8 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 text-xs text-vt-graphite"
                    >
                      {v.prodCandidates.map((cand) => (
                        <option key={cand.id} value={cand.id}>
                          {cand.account_label} (Produção)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[11px] font-medium text-vt-danger">
                      Sem conta de Produção disponível em /integrations
                    </span>
                  )}
                </div>
              </div>
            ))}
            {canApplyRemap && (
              <div className="flex justify-end pt-1">
                <VtButton
                  size="sm"
                  variant="secondary"
                  data-testid="stage-apply-remap-btn"
                  onClick={() => onRemapConnections?.(remappings)}
                >
                  Aplicar mapeamento de produção
                </VtButton>
              </div>
            )}
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-inner-card border border-vt-danger/30 bg-vt-danger-bg px-4 py-3 text-xs font-medium text-vt-danger"
        >
          {errorMessage}
        </div>
      )}

      <div role="radiogroup" aria-label="Selecionar estágio de destino" className="space-y-2">
        {STAGE_OPTIONS.map((opt) => {
          const allowed = isTransitionAllowed(workflow.status, opt.status);
          const isCurrent = workflow.status === opt.status;
          const selected = target === opt.status && allowed;
          const Icon = opt.icon;

          return (
            <button
              key={opt.status}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!allowed}
              data-testid={`stage-option-${opt.status}`}
              onClick={() => setTarget(opt.status)}
              className={cn(
                "flex w-full items-start gap-3 rounded-inner-card border p-3.5 text-left transition-[border-color,background-color] duration-150",
                !allowed
                  ? "cursor-not-allowed border-vt-border-subtle bg-vt-surface-subtle opacity-60"
                  : selected
                    ? "border-vt-orange-deep bg-vt-orange-mist/45 shadow-vt-xs"
                    : "border-vt-border-subtle bg-vt-surface hover:border-vt-border hover:bg-vt-surface-subtle",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[9px]",
                  selected
                    ? "bg-vt-orange-deep text-vt-on-accent"
                    : "bg-vt-surface-hover text-vt-graphite",
                )}
              >
                <Icon aria-hidden className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-vt-graphite">{opt.title}</span>
                  {isCurrent && (
                    <span className="rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-semibold text-vt-muted-text">
                      Estágio atual
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-vt-muted-text">{opt.description}</p>
                <p className="mt-1 text-[11px] font-medium text-vt-graphite/80">
                  {opt.governanceNote}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      <div>
        <label
          htmlFor="stage-transition-note"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Nota de governança (opcional)
        </label>
        <input
          id="stage-transition-note"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex.: Aprovado pela controladoria após 7 dias em modo sombra."
          className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
        />
      </div>
    </VtModal>
  );
}
