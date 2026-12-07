import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  Bot,
  ClipboardCheck,
  Coins,
  FlaskConical,
  Scale,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useOptionalSession } from "@/components/vt/session";
import { DrawerResizeHandle, VtButton } from "@/components/vt/surfaces";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import { formatTokensCompact, formatTokensExact } from "@/lib/ai";
import { formatCentsBRL, formatDateTime } from "@/lib/format";
import {
  DEFAULT_ORG_ID,
  formatApprovalCeiling,
  getUserInitials,
  PLATFORM_ROLE_LABELS,
} from "@/lib/tenant";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { MemberActivityEvent, OrganizationMember } from "@/types/verticeApi";

const nf = new Intl.NumberFormat("pt-BR");

export interface MemberActivityDrawerProps {
  member: OrganizationMember | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EVENT_KIND_META: Record<
  MemberActivityEvent["kind"],
  { label: string; icon: typeof Activity; badgeClass: string }
> = {
  run_triggered: {
    label: "Execução",
    icon: Activity,
    badgeClass: "bg-vt-surface-hover text-vt-graphite",
  },
  approval_decided: {
    label: "Aprovação",
    icon: ClipboardCheck,
    badgeClass: "bg-vt-success-bg text-vt-success",
  },
  approval_escalated: {
    label: "Encaminhamento",
    icon: ArrowUpRight,
    badgeClass: "bg-vt-warning-bg text-vt-warning",
  },
  quarantine_resolved: {
    label: "Quarentena",
    icon: ShieldAlert,
    badgeClass: "bg-vt-warning-bg text-vt-warning",
  },
  reconciliation_executed: {
    label: "Reconciliação",
    icon: Scale,
    badgeClass: "bg-vt-reconciliation-bg text-vt-reconciliation",
  },
};

export function MemberActivityDrawer({ member, open, onOpenChange }: MemberActivityDrawerProps) {
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;
  const resizable = useResizableDrawer({ defaultWidth: 720, minWidth: 420, maxWidth: 1280 });
  const {
    data: summary,
    isLoading,
    error,
  } = useQuery({
    queryKey: queryKeys.team.activity(activeOrgId, member?.id ?? null),
    queryFn: () => getApiClient().getMemberActivitySummary(member?.id ?? ""),
    enabled: open && Boolean(member?.id),
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby={undefined}
          data-testid="member-activity-drawer"
          style={resizable.drawerStyle}
          className="vt-drawer-panel fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {resizable.canResize && (
            <DrawerResizeHandle
              handleProps={resizable.handleProps}
              isResizing={resizable.isResizing}
            />
          )}
          {!member ? null : (
            <>
              {/* Cabeçalho 100% opaco (#FFFFFF) */}
              <div className="border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-vt-orange-mist font-brand text-sm font-bold text-vt-orange-deep">
                      {getUserInitials(member.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-vt-graphite">
                          {member.role_name} · {PLATFORM_ROLE_LABELS[member.platform_role]}
                        </span>
                        {isMockMode && (
                          <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                            <FlaskConical aria-hidden className="size-3" />
                            Modo Protótipo (Mocks Locais)
                          </span>
                        )}
                      </div>
                      <Dialog.Title className="mt-1 font-brand text-xl font-bold leading-snug tracking-h2 text-vt-graphite">
                        Auditoria &amp; Consumo do Colaborador
                      </Dialog.Title>
                      <p className="mt-0.5 text-sm font-semibold text-vt-graphite">
                        {member.name}{" "}
                        <span className="font-mono text-xs font-normal text-vt-muted-text">
                          ({member.email})
                        </span>
                      </p>
                      <p className="vt-num mt-0.5 text-xs text-vt-muted-text">
                        Alçada financeira:{" "}
                        <strong className="font-semibold text-vt-graphite">
                          {formatApprovalCeiling(member.approval_ceiling_cents)}
                        </strong>
                        {member.last_active_at && (
                          <> · Último acesso: {formatDateTime(member.last_active_at)}</>
                        )}
                      </p>
                    </div>
                  </div>
                  <Dialog.Close asChild>
                    <VtButton
                      size="icon"
                      variant="ghost"
                      aria-label="Fechar auditoria do colaborador"
                    >
                      <X className="size-5" />
                    </VtButton>
                  </Dialog.Close>
                </div>

                {/* Banner de governança: transparência gerencial sem personificação */}
                <div
                  data-testid="member-supervision-policy-banner"
                  className="mt-4 flex items-start gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5 text-xs text-vt-muted-text"
                >
                  <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-success" />
                  <p className="leading-relaxed">
                    <strong className="font-semibold text-vt-graphite">
                      Supervisão gerencial sem personificação:
                    </strong>{" "}
                    você visualiza integralmente execuções, decisões humanas e consumo técnico de IA
                    deste colaborador sem acesso à sua sessão ou credenciais individuais.
                  </p>
                </div>
              </div>

              {/* Corpo rolável 100% opaco (#FFFFFF) */}
              <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
                {isLoading ? (
                  <p className="text-sm text-vt-muted-text">
                    Carregando auditoria e consumo do colaborador…
                  </p>
                ) : error || !summary ? (
                  <p className="text-sm text-vt-danger">
                    Não foi possível carregar os dados de supervisão deste colaborador.
                  </p>
                ) : (
                  <>
                    {/* 4 cards quantitativos opacos (.vt-num, centavos inteiros) */}
                    <section
                      aria-label="Resumo quantitativo do colaborador"
                      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                      <div
                        data-testid="member-activity-runs"
                        className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                      >
                        <div className="flex items-center justify-between text-xs text-vt-muted-text">
                          <span>Execuções disparadas (ciclo)</span>
                          <Activity aria-hidden className="size-4 text-vt-graphite" />
                        </div>
                        <p className="vt-num mt-1.5 text-2xl font-bold text-vt-graphite">
                          {nf.format(summary.runs_triggered)}
                        </p>
                        <p className="mt-1 text-[11px] text-vt-muted-text">
                          Atribuídas ao ciclo operacional da organização
                        </p>
                      </div>

                      <div
                        data-testid="member-activity-decisions"
                        className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                      >
                        <div className="flex items-center justify-between text-xs text-vt-muted-text">
                          <span>Decisões HITL registradas</span>
                          <ClipboardCheck aria-hidden className="size-4 text-vt-graphite" />
                        </div>
                        <p className="vt-num mt-1.5 text-2xl font-bold text-vt-graphite">
                          {nf.format(
                            summary.approvals_decided +
                              summary.quarantines_resolved +
                              summary.reconciliations_executed,
                          )}
                        </p>
                        <p className="vt-num mt-1 text-[11px] text-vt-muted-text">
                          {nf.format(summary.approvals_decided)} aprov. ·{" "}
                          {nf.format(summary.quarantines_resolved)} quarent. ·{" "}
                          {nf.format(summary.reconciliations_executed)} reconc.
                        </p>
                      </div>

                      <div
                        data-testid="member-activity-tokens"
                        className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                      >
                        <div className="flex items-center justify-between text-xs text-vt-muted-text">
                          <span>Consumo técnico de IA (tokens)</span>
                          <Bot aria-hidden className="size-4 text-vt-ai" />
                        </div>
                        <p className="vt-num mt-1.5 text-2xl font-bold text-vt-graphite">
                          {formatTokensCompact(summary.ai_tokens_used)}
                        </p>
                        <p className="vt-num mt-1 text-[11px] text-vt-muted-text">
                          {formatTokensExact(summary.ai_tokens_used)} tokens atribuídos (demo)
                        </p>
                      </div>

                      <div
                        data-testid="member-activity-spend"
                        className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                      >
                        <div className="flex items-center justify-between text-xs text-vt-muted-text">
                          <span>Custo técnico BYOK estimado</span>
                          <Coins aria-hidden className="size-4 text-vt-orange-deep" />
                        </div>
                        <p className="vt-num mt-1.5 text-2xl font-bold text-vt-graphite">
                          {formatCentsBRL(summary.ai_spend_cents)}
                        </p>
                        <p className="mt-1 text-[11px] text-vt-muted-text">
                          Cálculo exato em centavos inteiros (BYOK)
                        </p>
                      </div>
                    </section>

                    {/* Trilha recente de ações */}
                    <section aria-label="Trilha recente de ações" className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-brand text-sm font-bold text-vt-graphite">
                          Trilha recente de ações e intervenções
                        </h3>
                        <span className="vt-num rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-semibold text-vt-muted-text">
                          {summary.recent_events.length} registro(s)
                        </span>
                      </div>

                      {summary.recent_events.length === 0 ? (
                        <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-5 text-center text-xs text-vt-muted-text">
                          Nenhuma atividade operacional registrada ainda para este colaborador.
                        </div>
                      ) : (
                        <ol data-testid="member-activity-timeline" className="space-y-2.5">
                          {summary.recent_events.map((evt) => {
                            const meta = EVENT_KIND_META[evt.kind];
                            const Icon = meta.icon;
                            return (
                              <li
                                key={evt.id}
                                className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-3.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                                    >
                                      <Icon aria-hidden className="size-3" />
                                      {meta.label}
                                    </span>
                                    {evt.workflow_code && (
                                      <span className="font-mono text-xs font-semibold text-vt-muted-text">
                                        {evt.workflow_code}
                                      </span>
                                    )}
                                  </div>
                                  <span className="vt-num text-[11px] text-vt-muted-text">
                                    {formatDateTime(evt.at)}
                                  </span>
                                </div>
                                <p className="mt-1.5 text-sm font-semibold text-vt-graphite">
                                  {evt.title}
                                </p>
                                <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                                  {evt.detail}
                                </p>
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle pt-2 text-xs">
                                  <span className="vt-num font-semibold text-vt-graphite">
                                    {evt.amount_cents !== undefined && evt.amount_cents !== null
                                      ? `Impacto: ${formatCentsBRL(evt.amount_cents)}`
                                      : "Sem impacto monetário direto"}
                                  </span>
                                  {evt.run_id && (
                                    <Link
                                      to="/runs/$id"
                                      params={{ id: evt.run_id }}
                                      onClick={() => onOpenChange(false)}
                                      className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-vt-orange-deep hover:underline"
                                    >
                                      Inspecionar {evt.run_id}
                                      <ArrowUpRight aria-hidden className="size-3.5" />
                                    </Link>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </section>
                  </>
                )}
              </div>

              {/* Rodapé 100% opaco */}
              <div className="flex items-center justify-end border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
                <VtButton variant="secondary" onClick={() => onOpenChange(false)}>
                  Fechar auditoria
                </VtButton>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
