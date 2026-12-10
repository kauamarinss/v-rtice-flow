import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Activity,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  MoreHorizontal,
  PencilLine,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { EmptyState } from "@/components/vt/EmptyState";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId, useOptionalSession } from "@/components/vt/session";
import { GlassPopover, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { formatDateTime } from "@/lib/format";
import { formatApprovalCeiling, getUserInitials } from "@/lib/tenant";
import { MEMBER_STATUS_LABELS } from "@/lib/team";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import {
  VerticeApiError,
  type BlockingDependency,
  type DepartmentEntity,
  type OrganizationMember,
  type OrganizationMemberStatus,
  type PlatformRole,
} from "@/types/verticeApi";

export interface MembersTableProps {
  members: readonly OrganizationMember[];
  totalMembers?: number;
  hasPrevPage?: boolean;
  hasNextPage?: boolean;
  onPrevPage?: () => void;
  onNextPage?: () => void;
  departments: readonly DepartmentEntity[];
  activePlatformRole?: PlatformRole | null;
  onEditMember: (member: OrganizationMember) => void;
  onInspectActivity?: (member: OrganizationMember) => void;
  onInviteClick: () => void;
}

type StatusFilter = "all" | OrganizationMemberStatus;
type HierarchyFilter = "all" | "org_admin" | "manager" | "operator";

const ROLE_HIERARCHY_RANK: Record<PlatformRole, number> = {
  super_admin: 3,
  org_admin: 2,
  manager: 1,
  operator: 0,
};

function canSuperviseMember(viewerRole: PlatformRole | null, targetRole: PlatformRole): boolean {
  if (!viewerRole) return false;
  if (viewerRole !== "super_admin" && viewerRole !== "org_admin") return false;
  return ROLE_HIERARCHY_RANK[viewerRole] > ROLE_HIERARCHY_RANK[targetRole];
}

export function MembersTable({
  members,
  totalMembers,
  hasPrevPage = false,
  hasNextPage = false,
  onPrevPage,
  onNextPage,
  departments,
  activePlatformRole = null,
  onEditMember,
  onInspectActivity,
  onInviteClick,
}: MembersTableProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const session = useOptionalSession();
  const perms = usePermissions();
  const canManageTeam = perms.can("team.manage");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [hierarchyFilter, setHierarchyFilter] = useState<HierarchyFilter>("all");
  const [removingMember, setRemovingMember] = useState<OrganizationMember | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removeServerBlocking, setRemoveServerBlocking] = useState<BlockingDependency[]>([]);

  const deptById = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const toggleStatusMutation = useMutation({
    mutationFn: (memberId: string) => getApiClient().toggleMemberStatus(memberId),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      toast.success(
        `${updated.name} ${updated.status === "disabled" ? "desativado(a)" : "reativado(a)"}${isMockMode ? " (simulação local)" : ""}.`,
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível alterar o status do colaborador.");
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) => getApiClient().removeTeamMember(memberId),
    onSuccess: async () => {
      const removed = removingMember;
      setRemovingMember(null);
      setRemoveError(null);
      setRemoveServerBlocking([]);
      await qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      toast.success(
        removed
          ? `Colaborador "${removed.name}" removido da organização.`
          : "Colaborador removido com sucesso.",
      );
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError) {
        setRemoveServerBlocking(err.details?.blocking_dependencies ?? []);
        setRemoveError(err.message || "Não foi possível remover o colaborador.");
      } else {
        setRemoveServerBlocking([]);
        setRemoveError(
          err instanceof Error ? err.message : "Não foi possível remover o colaborador.",
        );
      }
    },
  });

  const removeBlockingDependencies = useMemo<BlockingDependency[]>(() => {
    const map = new Map<string, BlockingDependency>();
    if (removingMember) {
      const sessionUser = session?.user ?? null;
      const sessionEmail = sessionUser?.email.trim().toLowerCase() ?? "";
      const isSelf =
        Boolean(sessionUser) &&
        (removingMember.id === sessionUser!.id ||
          removingMember.email.trim().toLowerCase() === sessionEmail);
      if (isSelf) {
        const dep: BlockingDependency = {
          id: removingMember.id,
          label: `${removingMember.name} (Usuário da sessão ativa)`,
          type: "self_member",
        };
        map.set(`${dep.type}:${dep.id}`, dep);
      }

      const isActiveAdmin =
        removingMember.status === "active" &&
        (removingMember.platform_role === "org_admin" ||
          removingMember.platform_role === "super_admin");
      if (isActiveAdmin) {
        const otherActiveAdmins = members.filter(
          (m) =>
            m.id !== removingMember.id &&
            m.status === "active" &&
            (m.platform_role === "org_admin" || m.platform_role === "super_admin"),
        );
        if (otherActiveAdmins.length === 0) {
          const dep: BlockingDependency = {
            id: removingMember.id,
            label: `${removingMember.name} (Último administrador ativo da organização)`,
            type: "last_active_admin",
          };
          map.set(`${dep.type}:${dep.id}`, dep);
        }
      }
    }
    for (const dep of removeServerBlocking) {
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    return [...map.values()];
  }, [removingMember, session?.user, members, removeServerBlocking]);

  const handleCopyInviteLink = async (member: OrganizationMember) => {
    const token = member.invite_token || `demo-${member.id}`;
    const relativePath = `/invite/${token}`;
    const fullUrl =
      typeof window !== "undefined" ? `${window.location.origin}${relativePath}` : relativePath;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      }
      toast.success(`Link de convite copiado: ${relativePath}`);
    } catch {
      toast.success(`Link de convite disponível: ${relativePath}`);
    }
  };

  const statusCounts = useMemo(() => {
    const base = members.filter((m) => {
      const matchesDept = departmentFilter === "all" || m.department_ids.includes(departmentFilter);
      const matchesRole = hierarchyFilter === "all" || m.platform_role === hierarchyFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role_name.toLowerCase().includes(q);
      return matchesDept && matchesRole && matchesQuery;
    });
    return {
      all: base.length,
      active: base.filter((m) => m.status === "active").length,
      invited: base.filter((m) => m.status === "invited").length,
      disabled: base.filter((m) => m.status === "disabled").length,
    };
  }, [members, departmentFilter, hierarchyFilter, searchQuery]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (departmentFilter !== "all" && !m.department_ids.includes(departmentFilter)) {
        return false;
      }
      if (hierarchyFilter !== "all" && m.platform_role !== hierarchyFilter) {
        return false;
      }
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !m.email.toLowerCase().includes(q) &&
        !m.role_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [members, statusFilter, departmentFilter, hierarchyFilter, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Barra de busca, departamento e status */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Buscar colaboradores"
            placeholder="Buscar por nome, e-mail ou função…"
            className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-10 pr-9 text-sm text-vt-graphite placeholder:text-vt-muted-text"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Limpar busca de colaboradores"
              className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Building2 aria-hidden className="size-4 text-vt-muted-text" />
          <select
            aria-label="Filtrar colaboradores por departamento"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-10 rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
          >
            <option value="all">Todos os departamentos</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <select
          aria-label="Filtrar colaboradores por hierarquia"
          data-testid="members-hierarchy-filter"
          value={hierarchyFilter}
          onChange={(e) => setHierarchyFilter(e.target.value as HierarchyFilter)}
          className="h-10 rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        >
          <option value="all">Todas as hierarquias</option>
          <option value="org_admin">Admin da Empresa</option>
          <option value="manager">Gestores</option>
          <option value="operator">Operadores</option>
        </select>

        <div className="ml-auto max-w-full overflow-x-auto">
          <SegmentedControl
            ariaLabel="Filtrar colaboradores por status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: "all", label: "Todos", badge: statusCounts.all },
              { value: "active", label: "Ativos", badge: statusCounts.active },
              { value: "invited", label: "Convidados", badge: statusCounts.invited },
              { value: "disabled", label: "Desativados", badge: statusCounts.disabled },
            ]}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhum colaborador encontrado"
          description="Ajuste os filtros de busca, status ou departamento, ou convide um novo colaborador."
          action={
            <VtButton variant="secondary" size="sm" onClick={onInviteClick}>
              Convidar colaborador
            </VtButton>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-inner-card border border-vt-border-subtle">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-vt-surface-subtle text-xs uppercase tracking-caps text-vt-muted-text">
              <tr>
                <th className="px-4 py-3 font-semibold">Colaborador</th>
                <th className="px-4 py-3 font-semibold">Cargo / RBAC</th>
                <th className="px-4 py-3 font-semibold">Departamentos</th>
                <th className="px-4 py-3 font-semibold">Alçada & Substituto SLA</th>
                <th className="px-4 py-3 font-semibold">Status & MFA (demo)</th>
                <th className="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
              {filtered.map((member) => {
                const delegate = member.delegate_member_id
                  ? memberById.get(member.delegate_member_id)
                  : null;
                const isToggling =
                  toggleStatusMutation.isPending && toggleStatusMutation.variables === member.id;
                const canInspect =
                  Boolean(onInspectActivity) &&
                  canSuperviseMember(activePlatformRole, member.platform_role);
                return (
                  <tr
                    key={member.id}
                    data-testid={`member-row-${member.id}`}
                    className={cn(
                      "transition-colors hover:bg-vt-surface-subtle/60",
                      member.status === "disabled" && "opacity-65",
                    )}
                  >
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-vt-orange-mist font-brand text-xs font-bold text-vt-orange-deep">
                          {getUserInitials(member.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-vt-graphite">{member.name}</p>
                          <p className="font-mono text-xs text-vt-muted-text">{member.email}</p>
                          {member.last_active_at && (
                            <p className="vt-num mt-0.5 text-[11px] text-vt-muted-text">
                              Último acesso: {formatDateTime(member.last_active_at)}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span className="inline-flex rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
                        {member.role_name}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-wrap gap-1">
                        {member.department_ids.length > 0 ? (
                          member.department_ids.map((deptId) => {
                            const dept = deptById.get(deptId);
                            return (
                              <span
                                key={deptId}
                                className="rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-medium text-vt-graphite"
                              >
                                {dept?.name ?? deptId}
                              </span>
                            );
                          })
                        ) : (
                          <span className="text-xs text-vt-muted-text">Sem departamento</span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <p className="vt-num text-xs font-semibold text-vt-graphite">
                        {formatApprovalCeiling(member.approval_ceiling_cents)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-vt-muted-text">
                        Substituto:{" "}
                        <span className="font-medium text-vt-graphite">
                          {delegate ? delegate.name : "Não definido"}
                        </span>
                      </p>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-col items-start gap-1.5">
                        <MemberStatusPill status={member.status} />
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-medium",
                            member.mfa_enabled
                              ? "bg-vt-success-bg text-vt-success"
                              : "bg-vt-disabled-bg text-vt-muted-text",
                          )}
                        >
                          {member.mfa_enabled ? (
                            <ShieldCheck aria-hidden className="size-3" />
                          ) : (
                            <ShieldOff aria-hidden className="size-3" />
                          )}
                          {member.mfa_enabled ? "MFA ativo" : "MFA pendente"}
                        </span>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {canInspect && onInspectActivity && (
                          <VtButton
                            size="sm"
                            variant="secondary"
                            data-testid={`audit-member-${member.id}`}
                            onClick={() => onInspectActivity(member)}
                          >
                            <Activity aria-hidden className="size-3.5" />
                            Auditoria &amp; Consumo
                          </VtButton>
                        )}
                        {member.status === "invited" && (
                          <VtButton
                            size="sm"
                            variant="secondary"
                            data-testid={`copy-invite-${member.id}`}
                            onClick={() => void handleCopyInviteLink(member)}
                          >
                            <Copy aria-hidden className="size-3.5" />
                            Copiar link
                          </VtButton>
                        )}
                        <VtButton
                          size="sm"
                          variant="ghost"
                          data-testid={`edit-member-${member.id}`}
                          onClick={() => onEditMember(member)}
                        >
                          <PencilLine aria-hidden className="size-3.5" />
                          Editar
                        </VtButton>
                        <VtButton
                          size="sm"
                          variant="ghost"
                          disabled={isToggling}
                          data-testid={`toggle-member-${member.id}`}
                          className={
                            member.status === "disabled" ? "text-vt-success" : "text-vt-danger"
                          }
                          onClick={() => toggleStatusMutation.mutate(member.id)}
                        >
                          {member.status === "disabled" ? (
                            <>
                              <UserCheck aria-hidden className="size-3.5" />
                              Reativar
                            </>
                          ) : (
                            <>
                              <Ban aria-hidden className="size-3.5" />
                              Desativar
                            </>
                          )}
                        </VtButton>
                        {canManageTeam && (
                          <MemberRowActionsMenu
                            member={member}
                            onRequestRemove={() => {
                              setRemoveError(null);
                              setRemoveServerBlocking([]);
                              setRemovingMember(member);
                            }}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <CursorPaginationBar
            testId="members-pagination-bar"
            shownCount={filtered.length}
            totalCount={
              searchQuery.trim() ||
              statusFilter !== "all" ||
              departmentFilter !== "all" ||
              hierarchyFilter !== "all"
                ? filtered.length
                : (totalMembers ?? members.length)
            }
            hasPrev={hasPrevPage}
            hasNext={hasNextPage}
            itemLabel="colaboradores"
            onPrev={() => onPrevPage?.()}
            onNext={() => onNextPage?.()}
          />
        </div>
      )}

      <ConfirmDeleteModal
        open={removingMember !== null}
        onClose={() => {
          setRemovingMember(null);
          setRemoveError(null);
          setRemoveServerBlocking([]);
        }}
        onConfirm={() => {
          if (!removingMember) return;
          removeMemberMutation.mutate(removingMember.id);
        }}
        isPending={removeMemberMutation.isPending}
        title="Remover membro da equipe"
        description={
          removeBlockingDependencies.length > 0
            ? "Esta remoção está bloqueada pelas regras de governança de acesso da organização."
            : "Remove o colaborador desta organização e limpa seus vínculos em equipes, chefias de departamento e substituições de SLA."
        }
        entityName={removingMember?.name ?? ""}
        entityCode={removingMember?.email}
        blockingDependencies={removeBlockingDependencies}
        errorMessage={removeError}
        confirmLabel="Remover membro"
      />
    </div>
  );
}

function MemberRowActionsMenu({
  member,
  onRequestRemove,
}: {
  member: OrganizationMember;
  onRequestRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <GlassPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      ariaLabel={`Mais ações de ${member.name}`}
      className="min-w-[184px]"
      trigger={
        <VtButton
          size="icon"
          variant="ghost"
          data-testid={`member-actions-menu-${member.id}`}
          aria-label={`Mais ações de ${member.name}`}
          className="size-8 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </VtButton>
      }
    >
      <div role="menu" aria-label={`Ações de ${member.name}`} className="flex flex-col gap-0.5">
        <button
          type="button"
          role="menuitem"
          data-testid={`remove-member-action-${member.id}`}
          onClick={() => {
            setOpen(false);
            onRequestRemove();
          }}
          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg"
        >
          <Trash2 aria-hidden className="size-3.5 shrink-0" />
          <span>Remover membro</span>
        </button>
      </div>
    </GlassPopover>
  );
}

function MemberStatusPill({ status }: { status: OrganizationMemberStatus }) {
  const Icon = status === "active" ? CheckCircle2 : status === "invited" ? Clock : Ban;
  const tone =
    status === "active"
      ? "bg-vt-success-bg text-vt-success"
      : status === "invited"
        ? "bg-vt-warning-bg text-vt-warning"
        : "bg-vt-disabled-bg text-vt-muted-text";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-semibold",
        tone,
      )}
    >
      <Icon aria-hidden className="size-3" />
      {MEMBER_STATUS_LABELS[status]}
    </span>
  );
}
