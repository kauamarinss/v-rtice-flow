import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Loader2,
  MoreHorizontal,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { usePermissions } from "@/components/vt/permissions";
import { SESSION_QUERY_KEY } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { GlassPopover, OpaqueSurface, VtButton, VtSelect } from "@/components/vt/surfaces";
import { computeUsagePercentInt, getBudgetThresholdTone } from "@/lib/ai";
import { formatCentsBRL } from "@/lib/format";
import { ORGANIZATION_SEGMENT_LABELS } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import {
  VerticeApiError,
  type BlockingDependency,
  type OrganizationAdminUsageRow,
  type OrganizationSegment,
  type OrganizationStatus,
  type OrganizationSummary,
} from "@/types/verticeApi";

export interface AdminOrganizationsTableProps {
  organizations: readonly OrganizationSummary[];
  usageRows: readonly OrganizationAdminUsageRow[];
  activeOrgId: string | null;
  onAccessEnvironment: (org: OrganizationSummary, reason: string) => Promise<void>;
  onEditLimits: (org: OrganizationSummary) => void;
}

const nf = new Intl.NumberFormat("pt-BR");

const BAR_CLASS = {
  ok: "bg-vt-chart-primary",
  warning: "bg-vt-warning",
  danger: "bg-vt-danger",
} as const;

export function AdminOrganizationsTable({
  organizations,
  usageRows,
  activeOrgId,
  onAccessEnvironment,
  onEditLimits,
}: AdminOrganizationsTableProps) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const isSuperAdmin = perms.platformRole === "super_admin";
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrganizationStatus | "all">("all");
  const [segmentFilter, setSegmentFilter] = useState<OrganizationSegment | "all">("all");
  const [confirmToggleOrg, setConfirmToggleOrg] = useState<OrganizationSummary | null>(null);
  const [deletingOrg, setDeletingOrg] = useState<OrganizationSummary | null>(null);
  const [deleteOrgError, setDeleteOrgError] = useState<string | null>(null);
  const [deleteOrgServerBlocking, setDeleteOrgServerBlocking] = useState<BlockingDependency[]>([]);
  const [supportTargetOrg, setSupportTargetOrg] = useState<OrganizationSummary | null>(null);
  const [supportReason, setSupportReason] = useState("");
  const [supportReasonError, setSupportReasonError] = useState<string | null>(null);
  const [switchingOrgId, setSwitchingOrgId] = useState<string | null>(null);

  const usageByOrgId = useMemo(
    () => new Map(usageRows.map((u) => [u.organization_id, u])),
    [usageRows],
  );

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return organizations.filter((org) => {
      if (statusFilter !== "all" && org.status !== statusFilter) return false;
      if (segmentFilter !== "all" && org.segment !== segmentFilter) return false;
      if (!q) return true;
      const seg = ORGANIZATION_SEGMENT_LABELS[org.segment].toLowerCase();
      const contractLabel = org.entitlements?.contract_label?.toLowerCase() ?? "";
      return (
        org.name.toLowerCase().includes(q) ||
        org.slug.toLowerCase().includes(q) ||
        org.cnpj.toLowerCase().includes(q) ||
        seg.includes(q) ||
        contractLabel.includes(q)
      );
    });
  }, [organizations, search, statusFilter, segmentFilter]);

  const toggleStatusMutation = useMutation({
    mutationFn: ({ orgId, nextStatus }: { orgId: string; nextStatus: OrganizationStatus }) =>
      getApiClient().updateOrganizationAdmin(orgId, { status: nextStatus }),
    onSuccess: async (updated) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY }),
        qc.invalidateQueries({ queryKey: queryKeys.platform.all() }),
      ]);
      toast.success(
        updated.status === "suspended"
          ? `Organização "${updated.name}" suspensa. Banner operacional ativo ao acessar este ambiente.`
          : `Organização "${updated.name}" reativada com sucesso.`,
      );
      setConfirmToggleOrg(null);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível alterar o status da organização.");
    },
  });

  const deleteOrgMutation = useMutation({
    mutationFn: (orgId: string) => getApiClient().deleteOrganization(orgId),
    onSuccess: async () => {
      const removed = deletingOrg;
      setDeletingOrg(null);
      setDeleteOrgError(null);
      setDeleteOrgServerBlocking([]);
      await Promise.all([
        qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY }),
        qc.invalidateQueries({ queryKey: queryKeys.platform.all() }),
      ]);
      toast.success(
        removed
          ? `Empresa "${removed.name}" arquivada (soft delete) com trilha auditável preservada.`
          : "Empresa arquivada com sucesso.",
      );
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError) {
        setDeleteOrgServerBlocking(err.details?.blocking_dependencies ?? []);
        setDeleteOrgError(err.message || "Não foi possível excluir a empresa.");
      } else {
        setDeleteOrgServerBlocking([]);
        setDeleteOrgError(
          err instanceof Error ? err.message : "Não foi possível excluir a empresa.",
        );
      }
    },
  });

  const deleteOrgBlockingDependencies = useMemo<BlockingDependency[]>(() => {
    const map = new Map<string, BlockingDependency>();
    if (deletingOrg) {
      const remaining = organizations.filter((o) => o.id !== deletingOrg.id);
      const hasAnotherActive = remaining.some((o) => o.status === "active");
      if (remaining.length === 0 || (deletingOrg.status === "active" && !hasAnotherActive)) {
        const dep: BlockingDependency = {
          id: deletingOrg.id,
          label: `${deletingOrg.name} (Última empresa ativa da plataforma)`,
          type: "last_active_organization",
        };
        map.set(`${dep.type}:${dep.id}`, dep);
      }
    }
    for (const dep of deleteOrgServerBlocking) {
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    return [...map.values()];
  }, [deletingOrg, organizations, deleteOrgServerBlocking]);

  const openSupportModal = (org: OrganizationSummary) => {
    setSupportTargetOrg(org);
    setSupportReason("");
    setSupportReasonError(null);
  };

  const handleConfirmSupportAccess = async () => {
    if (!supportTargetOrg) return;
    const trimmed = supportReason.trim();
    if (trimmed.length < 5) {
      setSupportReasonError(
        "Informe uma justificativa curta de suporte com pelo menos 5 caracteres.",
      );
      return;
    }
    setSupportReasonError(null);
    setSwitchingOrgId(supportTargetOrg.id);
    try {
      await onAccessEnvironment(supportTargetOrg, trimmed);
      setSupportTargetOrg(null);
      setSupportReason("");
    } finally {
      setSwitchingOrgId(null);
    }
  };

  return (
    <div data-testid="admin-organizations-section" className="space-y-4">
      {/* Filtros e busca (superfície opaca) */}
      <OpaqueSurface className="flex flex-wrap items-center gap-3 p-4 sm:p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
          />
          <input
            type="text"
            data-testid="admin-orgs-search"
            aria-label="Buscar empresas por nome, CNPJ ou segmento"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar empresa por nome, slug, CNPJ ou segmento…"
            className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-9 pr-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
          />
        </div>

        <VtSelect
          aria-label="Filtrar por status"
          data-testid="admin-orgs-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as OrganizationStatus | "all")}
          containerClassName="w-auto min-w-[168px]"
        >
          <option value="all">Todos os status</option>
          <option value="active">Ativa</option>
          <option value="trial">Avaliação</option>
          <option value="suspended">Suspensa</option>
        </VtSelect>

        <VtSelect
          aria-label="Filtrar por segmento"
          data-testid="admin-orgs-segment-filter"
          value={segmentFilter}
          onChange={(e) => setSegmentFilter(e.target.value as OrganizationSegment | "all")}
          containerClassName="w-auto min-w-[180px]"
        >
          <option value="all">Todos os segmentos</option>
          {(Object.keys(ORGANIZATION_SEGMENT_LABELS) as OrganizationSegment[]).map((seg) => (
            <option key={seg} value={seg}>
              {ORGANIZATION_SEGMENT_LABELS[seg]}
            </option>
          ))}
        </VtSelect>

        <span className="vt-num rounded-pill bg-vt-surface-hover px-2.5 py-1 text-xs font-semibold text-vt-graphite">
          {filteredOrgs.length} de {organizations.length} empresas
        </span>
      </OpaqueSurface>

      {/* Tabela 100% opaca de empresas */}
      <OpaqueSurface variant="table">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="text-left text-xs text-vt-muted-text">
              <tr className="h-11 border-b border-vt-border-subtle">
                <th className="px-5 font-medium">Empresa</th>
                <th className="px-3 font-medium">Segmento</th>
                <th className="px-3 font-medium">CNPJ</th>
                <th className="px-3 font-medium">Perfil &amp; Módulos</th>
                <th className="px-3 font-medium">Execuções (30d)</th>
                <th className="px-3 font-medium">Teto IA (BYOK)</th>
                <th className="px-3 font-medium">Status</th>
                <th className="px-5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrgs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-vt-muted-text">
                    Nenhuma empresa corresponde aos filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredOrgs.map((org) => {
                  const usage = usageByOrgId.get(org.id);
                  const runsUsed = usage?.runs_30d ?? 0;
                  const runsPct = computeUsagePercentInt(runsUsed, org.monthly_run_limit);
                  const runsTone = getBudgetThresholdTone(runsUsed, org.monthly_run_limit);

                  const aiSpend = usage?.ai_spend_cents ?? 0;
                  const aiPct = computeUsagePercentInt(aiSpend, org.monthly_ai_budget_cents);
                  const aiTone = getBudgetThresholdTone(aiSpend, org.monthly_ai_budget_cents);

                  const isCurrent = org.id === activeOrgId;
                  const isSuspended = org.status === "suspended";

                  return (
                    <tr
                      key={org.id}
                      data-testid={`admin-org-row-${org.id}`}
                      className="border-t border-vt-border-subtle bg-vt-surface align-middle hover:bg-vt-surface-subtle/60"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-vt-graphite">{org.name}</span>
                          {isCurrent && (
                            <span className="rounded-pill bg-vt-orange-mist px-2 py-0.5 text-[10px] font-semibold text-vt-orange-deep">
                              Sessão atual
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-vt-muted-text">
                          {org.slug}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 text-xs font-medium text-vt-graphite">
                        {ORGANIZATION_SEGMENT_LABELS[org.segment]}
                      </td>
                      <td className="px-3 py-3.5 font-mono text-xs text-vt-muted-text">
                        {org.cnpj}
                      </td>
                      <td className="px-3 py-3.5">
                        <p className="text-xs font-semibold text-vt-graphite">
                          {org.entitlements?.contract_label ??
                            `Personalizado · ${ORGANIZATION_SEGMENT_LABELS[org.segment]}`}
                        </p>
                        <p className="vt-num mt-0.5 text-xs text-vt-muted-text">
                          {org.entitlements?.enabled_modules.length ?? 1} módulo(s) ·{" "}
                          {org.entitlements?.max_active_agents ?? 10} agentes ·{" "}
                          {org.entitlements?.max_active_flows ?? 20} fluxos
                        </p>
                      </td>
                      <td className="vt-num px-3 py-3.5">
                        <div className="w-[148px] space-y-1">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="font-semibold text-vt-graphite">
                              {nf.format(runsUsed)}
                            </span>
                            <span className="text-[11px] text-vt-muted-text">
                              / {nf.format(org.monthly_run_limit)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-pill bg-vt-surface-hover">
                            <div
                              className={cn("h-full rounded-pill", BAR_CLASS[runsTone])}
                              style={{ width: `${Math.min(100, runsPct)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="vt-num px-3 py-3.5">
                        <div className="w-[158px] space-y-1">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="font-semibold text-vt-graphite">
                              {formatCentsBRL(aiSpend)}
                            </span>
                            <span className="text-[11px] text-vt-muted-text">
                              / {formatCentsBRL(org.monthly_ai_budget_cents)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-pill bg-vt-surface-hover">
                            <div
                              className={cn("h-full rounded-pill", BAR_CLASS[aiTone])}
                              style={{ width: `${Math.min(100, aiPct)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <StatusBadge kind="organization_status" value={org.status} />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <VtButton
                            size="sm"
                            variant="secondary"
                            data-testid={`admin-access-org-${org.id}`}
                            disabled={switchingOrgId === org.id}
                            onClick={() => openSupportModal(org)}
                          >
                            {switchingOrgId === org.id ? (
                              <Loader2
                                aria-hidden
                                className="size-3.5 animate-spin motion-reduce:animate-none"
                              />
                            ) : (
                              <ArrowUpRight aria-hidden className="size-3.5" />
                            )}
                            Acessar ambiente
                          </VtButton>
                          <VtButton
                            size="sm"
                            variant="ghost"
                            data-testid={`admin-edit-org-${org.id}`}
                            onClick={() => onEditLimits(org)}
                          >
                            <SlidersHorizontal aria-hidden className="size-3.5" />
                            Editar
                          </VtButton>
                          <VtButton
                            size="sm"
                            variant="ghost"
                            data-testid={`admin-toggle-status-org-${org.id}`}
                            onClick={() => setConfirmToggleOrg(org)}
                            className={
                              isSuspended
                                ? "text-vt-success hover:bg-vt-success-bg/60"
                                : "text-vt-danger hover:bg-vt-danger-bg/60"
                            }
                          >
                            {isSuspended ? (
                              <>
                                <CheckCircle2 aria-hidden className="size-3.5" />
                                Reativar
                              </>
                            ) : (
                              <>
                                <Ban aria-hidden className="size-3.5" />
                                Suspender
                              </>
                            )}
                          </VtButton>
                          {isSuperAdmin && (
                            <AdminOrgActionsMenu
                              org={org}
                              onRequestDelete={() => {
                                setDeleteOrgError(null);
                                setDeleteOrgServerBlocking([]);
                                setDeletingOrg(org);
                              }}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </OpaqueSurface>

      {/* Modal compacto de justificativa de Modo Suporte Executivo (CEO) */}
      <Dialog.Root
        open={supportTargetOrg !== null}
        onOpenChange={(v) => {
          if (!v && !switchingOrgId) {
            setSupportTargetOrg(null);
            setSupportReason("");
            setSupportReasonError(null);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
          <Dialog.Content
            data-testid="ceo-support-mode-modal"
            className="vt-modal-panel fixed left-1/2 top-1/2 z-50 w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-modal border border-vt-border bg-vt-surface p-6 text-vt-graphite shadow-vt-overlay outline-none"
          >
            {supportTargetOrg && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleConfirmSupportAccess();
                }}
                className="space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-control bg-vt-orange-mist text-vt-orange-deep">
                      <ShieldCheck aria-hidden className="size-5" />
                    </span>
                    <div>
                      <Dialog.Title className="font-brand text-lg font-bold text-vt-graphite">
                        Iniciar Modo Suporte Executivo
                      </Dialog.Title>
                      <Dialog.Description className="mt-1 text-xs leading-relaxed text-vt-muted-text">
                        Você está acessando o ambiente de{" "}
                        <strong className="font-semibold text-vt-graphite">
                          {supportTargetOrg.name}
                        </strong>
                        . O motivo será registrado na trilha administrativa e exibido em banner fixo
                        enquanto durar o atendimento.
                      </Dialog.Description>
                    </div>
                  </div>
                  <Dialog.Close asChild>
                    <VtButton size="icon" variant="ghost" aria-label="Fechar modo suporte">
                      <X className="size-4" />
                    </VtButton>
                  </Dialog.Close>
                </div>

                <div>
                  <label
                    htmlFor="ceo-support-reason"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Justificativa curta de suporte (mín. 5 caracteres)
                  </label>
                  <textarea
                    id="ceo-support-reason"
                    data-testid="ceo-support-reason-input"
                    rows={3}
                    value={supportReason}
                    onChange={(e) => {
                      setSupportReasonError(null);
                      setSupportReason(e.target.value);
                    }}
                    placeholder="Ex.: Investigação do chamado tkt_901 sobre timeout no gateway SAP MIRO."
                    className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                  />
                  {supportReasonError && (
                    <p
                      role="alert"
                      data-testid="ceo-support-reason-error"
                      className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-vt-danger"
                    >
                      <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
                      {supportReasonError}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <VtButton
                    type="button"
                    variant="ghost"
                    disabled={switchingOrgId !== null}
                    onClick={() => {
                      setSupportTargetOrg(null);
                      setSupportReason("");
                      setSupportReasonError(null);
                    }}
                  >
                    Cancelar
                  </VtButton>
                  <VtButton
                    type="submit"
                    variant="primary"
                    data-testid="ceo-support-confirm-btn"
                    disabled={switchingOrgId !== null}
                  >
                    {switchingOrgId !== null && (
                      <Loader2
                        aria-hidden
                        className="size-4 animate-spin motion-reduce:animate-none"
                      />
                    )}
                    Acessar em modo suporte
                  </VtButton>
                </div>
              </form>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Modal de confirmação para Suspender / Reativar */}
      <Dialog.Root
        open={confirmToggleOrg !== null}
        onOpenChange={(v) => {
          if (!v) setConfirmToggleOrg(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
          <Dialog.Content
            data-testid="confirm-org-status-modal"
            className="vt-modal-panel fixed left-1/2 top-1/2 z-50 w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-modal border border-vt-border bg-vt-surface p-6 text-vt-graphite shadow-vt-overlay outline-none"
          >
            {confirmToggleOrg && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-control",
                        confirmToggleOrg.status === "suspended"
                          ? "bg-vt-success-bg text-vt-success"
                          : "bg-vt-danger-bg text-vt-danger",
                      )}
                    >
                      {confirmToggleOrg.status === "suspended" ? (
                        <CheckCircle2 aria-hidden className="size-5" />
                      ) : (
                        <AlertTriangle aria-hidden className="size-5" />
                      )}
                    </span>
                    <div>
                      <Dialog.Title className="font-brand text-lg font-bold text-vt-graphite">
                        {confirmToggleOrg.status === "suspended"
                          ? `Reativar ${confirmToggleOrg.name}?`
                          : `Suspender ${confirmToggleOrg.name}?`}
                      </Dialog.Title>
                      <Dialog.Description className="mt-1 text-xs leading-relaxed text-vt-muted-text">
                        {confirmToggleOrg.status === "suspended"
                          ? "A organização voltará ao status Ativa e o banner de suspensão deixará de ser exibido ao acessar o ambiente."
                          : "Ao suspender esta empresa cliente, um banner de organização suspensa será exibido imediatamente ao acessar o ambiente e disparos externos serão bloqueados no servidor."}
                      </Dialog.Description>
                    </div>
                  </div>
                  <Dialog.Close asChild>
                    <VtButton size="icon" variant="ghost" aria-label="Fechar confirmação">
                      <X className="size-4" />
                    </VtButton>
                  </Dialog.Close>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <VtButton
                    variant="ghost"
                    onClick={() => setConfirmToggleOrg(null)}
                    disabled={toggleStatusMutation.isPending}
                  >
                    Cancelar
                  </VtButton>
                  <VtButton
                    variant={confirmToggleOrg.status === "suspended" ? "primary" : "destructive"}
                    data-testid="confirm-org-status-btn"
                    disabled={toggleStatusMutation.isPending}
                    onClick={() =>
                      toggleStatusMutation.mutate({
                        orgId: confirmToggleOrg.id,
                        nextStatus:
                          confirmToggleOrg.status === "suspended" ? "active" : "suspended",
                      })
                    }
                  >
                    {toggleStatusMutation.isPending && (
                      <Loader2
                        aria-hidden
                        className="size-4 animate-spin motion-reduce:animate-none"
                      />
                    )}
                    {confirmToggleOrg.status === "suspended"
                      ? "Confirmar reativação"
                      : "Confirmar suspensão"}
                  </VtButton>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Modal 100% opaco de exclusão governada (soft delete) de empresa cliente — exclusivo CEO */}
      <ConfirmDeleteModal
        open={deletingOrg !== null}
        onClose={() => {
          setDeletingOrg(null);
          setDeleteOrgError(null);
          setDeleteOrgServerBlocking([]);
        }}
        onConfirm={() => {
          if (!deletingOrg) return;
          deleteOrgMutation.mutate(deletingOrg.id);
        }}
        isPending={deleteOrgMutation.isPending}
        mode="archive"
        requireTypedConfirmation={deletingOrg?.slug}
        title="Excluir empresa cliente"
        description="Esta empresa será arquivada (soft delete) e removida das listagens ativas da plataforma, preservando o histórico operacional e a trilha de auditoria."
        entityName={deletingOrg?.name ?? ""}
        entityCode={deletingOrg?.slug}
        warnings={
          deletingOrg?.id === activeOrgId
            ? [
                "Esta empresa está selecionada na sua sessão atual. Após a confirmação, a sessão será alternada automaticamente para outra organização ativa.",
              ]
            : undefined
        }
        blockingDependencies={deleteOrgBlockingDependencies}
        errorMessage={deleteOrgError}
        confirmLabel="Excluir empresa"
      />
    </div>
  );
}

function AdminOrgActionsMenu({
  org,
  onRequestDelete,
}: {
  org: OrganizationSummary;
  onRequestDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <GlassPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      ariaLabel={`Mais ações da empresa ${org.name}`}
      className="min-w-[184px]"
      trigger={
        <VtButton
          size="icon"
          variant="ghost"
          data-testid={`admin-org-more-actions-${org.id}`}
          aria-label={`Mais ações de ${org.name}`}
          className="size-8 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </VtButton>
      }
    >
      <div role="menu" aria-label={`Ações de ${org.name}`} className="flex flex-col gap-0.5">
        <button
          type="button"
          role="menuitem"
          data-testid={`admin-delete-org-${org.id}`}
          onClick={() => {
            setOpen(false);
            onRequestDelete();
          }}
          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg"
        >
          <Trash2 aria-hidden className="size-3.5 shrink-0" />
          <span>Excluir empresa</span>
        </button>
      </div>
    </GlassPopover>
  );
}
