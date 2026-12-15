import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Building2, MailCheck, ShieldCheck, UserPlus, Users, type LucideIcon } from "lucide-react";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { VtTableSkeleton } from "@/components/vt/Skeletons";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { useActiveOrgId } from "@/components/vt/session";
import { DepartmentsTeamsManager } from "@/components/vt/team/DepartmentsTeamsManager";
import { InviteMemberModal } from "@/components/vt/team/InviteMemberModal";
import { MemberActivityDrawer } from "@/components/vt/team/MemberActivityDrawer";
import { MembersTable } from "@/components/vt/team/MembersTable";
import { RbacMatrixEditor } from "@/components/vt/team/RbacMatrixEditor";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { OrganizationMember } from "@/types/verticeApi";

export const Route = createFileRoute("/team")({
  head: () => ({
    meta: [
      { title: "Equipe e permissões — Vértice" },
      {
        name: "description",
        content:
          "Gestão de colaboradores, departamentos dinâmicos, equipes, matriz RBAC, SoD e alçadas financeiras.",
      },
      { property: "og:title", content: "Equipe e permissões — Vértice" },
      {
        property: "og:description",
        content:
          "Gestão de colaboradores, departamentos dinâmicos, equipes, matriz RBAC, SoD e alçadas financeiras.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TeamRoute,
});

function TeamRoute() {
  return <TeamPage />;
}

type TeamTab = "members" | "departments" | "rbac";

const nf = new Intl.NumberFormat("pt-BR");

export function TeamPage() {
  const perms = usePermissions();
  const canManageTeam = perms.can("team.manage");
  const activeOrgId = useActiveOrgId();

  const [activeTab, setActiveTab] = useState<TeamTab>("members");
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<OrganizationMember | null>(null);
  const [auditingMember, setAuditingMember] = useState<OrganizationMember | null>(null);
  const [memberCursors, setMemberCursors] = useState<Array<string | undefined>>([undefined]);
  const currentMemberCursor = memberCursors[memberCursors.length - 1];

  const {
    data: membersPage,
    isLoading: loadingMembers,
    isError: isErrorMembers,
    error: membersError,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: queryKeys.team.members(activeOrgId, {
      limit: 25,
      ...(currentMemberCursor ? { cursor: currentMemberCursor } : {}),
    }),
    queryFn: () =>
      getApiClient().listMembers({
        limit: 25,
        ...(currentMemberCursor ? { cursor: currentMemberCursor } : {}),
      }),
    enabled: activeOrgId !== null && canManageTeam,
    placeholderData: (prev) => prev,
  });
  const members = membersPage?.items ?? [];
  const totalMembers = membersPage?.total ?? members.length;
  const nextMemberCursor = membersPage?.next_cursor ?? null;

  const {
    data: departments = [],
    isError: isErrorDepartments,
    error: departmentsError,
    refetch: refetchDepartments,
  } = useQuery({
    queryKey: queryKeys.team.departments(activeOrgId),
    queryFn: () => getApiClient().listDepartments(),
    enabled: activeOrgId !== null && canManageTeam,
    placeholderData: (prev) => prev,
  });

  const {
    data: teams = [],
    isError: isErrorTeams,
    error: teamsError,
    refetch: refetchTeams,
  } = useQuery({
    queryKey: queryKeys.team.teams(activeOrgId),
    queryFn: () => getApiClient().listTeams(),
    enabled: activeOrgId !== null && canManageTeam,
    placeholderData: (prev) => prev,
  });

  const {
    data: roles = [],
    isError: isErrorRoles,
    error: rolesError,
    refetch: refetchRoles,
  } = useQuery({
    queryKey: queryKeys.team.roles(activeOrgId),
    queryFn: () => getApiClient().listRoles(),
    enabled: activeOrgId !== null && canManageTeam,
    placeholderData: (prev) => prev,
  });

  const {
    data: securitySettings = null,
    isError: isErrorSecurity,
    error: securityError,
    refetch: refetchSecurity,
  } = useQuery({
    queryKey: queryKeys.settings.security(activeOrgId),
    queryFn: () => getApiClient().getOrgSecuritySettings(),
    enabled: activeOrgId !== null && canManageTeam,
    placeholderData: (prev) => prev,
  });

  const hasTeamError =
    isErrorMembers || isErrorDepartments || isErrorTeams || isErrorRoles || isErrorSecurity;
  const teamError = membersError ?? departmentsError ?? teamsError ?? rolesError ?? securityError;
  const handleRetryTeam = () => {
    void refetchMembers();
    void refetchDepartments();
    void refetchTeams();
    void refetchRoles();
    void refetchSecurity();
  };

  const activeMembersCount = members.filter((m) => m.status === "active").length;
  const invitedMembersCount = members.filter((m) => m.status === "invited").length;

  const openInviteModal = () => {
    setEditingMember(null);
    setInviteModalOpen(true);
  };

  const openEditModal = (member: OrganizationMember) => {
    setEditingMember(member);
    setInviteModalOpen(true);
  };

  if (!canManageTeam) {
    return (
      <AccessDeniedView areaLabel="Equipe e permissões" requiredPermissions={["team.manage"]} />
    );
  }

  return (
    <div className="space-y-5" data-testid="team-page">
      <MobileDesktopHintBanner message="A matriz RBAC, alçadas financeiras e gestão de equipe oferecem melhor leitura em tela ≥ 1024 px." />
      <PageHeader
        title="Equipe e permissões"
        description="Colaboradores, departamentos dinâmicos, equipes, matriz RBAC, SoD e alçadas financeiras."
        actions={
          <VtButton variant="primary" data-testid="invite-member-cta" onClick={openInviteModal}>
            <UserPlus aria-hidden className="size-4" />+ Convidar colaborador
          </VtButton>
        }
      />

      {hasTeamError && (
        <QueryErrorState
          title="Não foi possível carregar os dados da equipe"
          error={teamError}
          onRetry={handleRetryTeam}
          testId="team-error-state"
        />
      )}

      {/* 4 KPI cards 100% opacos (.vt-num) */}
      <section
        aria-label="Indicadores de equipe e governança"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <TeamKpiCard
          testId="team-kpi-active-members"
          icon={Users}
          label="Colaboradores ativos"
          value={nf.format(activeMembersCount)}
          detail={`${nf.format(members.length)} cadastrados na organização`}
        />
        <TeamKpiCard
          testId="team-kpi-invited"
          icon={MailCheck}
          label="Convites pendentes"
          value={nf.format(invitedMembersCount)}
          detail="Links /invite/<token> copiáveis"
        />
        <TeamKpiCard
          testId="team-kpi-departments"
          icon={Building2}
          label="Departamentos & Equipes"
          value={`${nf.format(departments.length)} / ${nf.format(teams.length)}`}
          detail="Integrados ao catálogo de /flows"
        />
        <TeamKpiCard
          testId="team-kpi-roles"
          icon={ShieldCheck}
          label="Perfis RBAC configurados"
          value={nf.format(roles.length)}
          detail={
            securitySettings?.sod_enforced ? "SoD ativo (simulação visual)" : "SoD desativado"
          }
        />
      </section>

      {/* Superfície operacional 100% opaca com SegmentedControl de 3 abas */}
      <OpaqueSurface className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vt-border-subtle pb-4">
          <div className="max-w-full overflow-x-auto">
            <SegmentedControl
              ariaLabel="Seções de gestão de equipe e permissões"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                {
                  value: "members",
                  label: "Colaboradores & Convites",
                  icon: Users,
                  badge: members.length,
                },
                {
                  value: "departments",
                  label: "Departamentos & Equipes",
                  icon: Building2,
                  badge: departments.length,
                },
                {
                  value: "rbac",
                  label: "Funções, RBAC & SoD",
                  icon: ShieldCheck,
                  badge: roles.length,
                },
              ]}
            />
          </div>
        </div>

        {loadingMembers && members.length === 0 ? (
          <VtTableSkeleton embedded rows={4} columns={5} />
        ) : isErrorMembers && members.length === 0 && activeTab === "members" ? null : activeTab ===
          "members" ? (
          <MembersTable
            members={members}
            totalMembers={totalMembers}
            hasPrevPage={memberCursors.length > 1}
            hasNextPage={Boolean(nextMemberCursor)}
            onPrevPage={() =>
              setMemberCursors((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
            }
            onNextPage={() => {
              if (nextMemberCursor) setMemberCursors((prev) => [...prev, nextMemberCursor]);
            }}
            departments={departments}
            activePlatformRole={perms.platformRole}
            onEditMember={openEditModal}
            onInspectActivity={(member) => setAuditingMember(member)}
            onInviteClick={openInviteModal}
          />
        ) : activeTab === "departments" ? (
          <DepartmentsTeamsManager departments={departments} teams={teams} members={members} />
        ) : (
          <RbacMatrixEditor roles={roles} securitySettings={securitySettings} />
        )}
      </OpaqueSurface>

      <InviteMemberModal
        open={inviteModalOpen}
        onOpenChange={(open) => {
          setInviteModalOpen(open);
          if (!open) setEditingMember(null);
        }}
        editingMember={editingMember}
        roles={roles}
        departments={departments}
        teams={teams}
        members={members}
      />

      <MemberActivityDrawer
        member={auditingMember}
        open={auditingMember !== null}
        onOpenChange={(open) => {
          if (!open) setAuditingMember(null);
        }}
      />
    </div>
  );
}

function TeamKpiCard({
  testId,
  icon: Icon,
  label,
  value,
  detail,
}: {
  testId: string;
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <OpaqueSurface data-testid={testId} className="flex flex-col px-4 py-3.5 sm:px-5 sm:py-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold leading-snug text-vt-muted-text">{label}</span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-subtle text-vt-graphite">
          <Icon aria-hidden className="size-4" />
        </span>
      </div>
      <p className="vt-num mt-2 text-[28px] font-semibold leading-none tracking-metric text-vt-graphite">
        {value}
      </p>
      <p className="mt-1 text-xs text-vt-muted-text">{detail}</p>
    </OpaqueSurface>
  );
}
