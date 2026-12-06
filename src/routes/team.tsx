import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Building2,
  FlaskConical,
  MailCheck,
  ShieldCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { usePermissions } from "@/components/vt/permissions";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { useOptionalSession } from "@/components/vt/session";
import { DepartmentsTeamsManager } from "@/components/vt/team/DepartmentsTeamsManager";
import { InviteMemberModal } from "@/components/vt/team/InviteMemberModal";
import { MemberActivityDrawer } from "@/components/vt/team/MemberActivityDrawer";
import { MembersTable } from "@/components/vt/team/MembersTable";
import { RbacMatrixEditor } from "@/components/vt/team/RbacMatrixEditor";
import { getApiClient, isMockMode } from "@/services/apiClient";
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
  component: TeamPage,
});

type TeamTab = "members" | "departments" | "rbac";

const nf = new Intl.NumberFormat("pt-BR");

export function TeamPage() {
  const session = useOptionalSession();
  const perms = usePermissions();
  const canManageTeam = perms.can("team.manage");
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";

  const [activeTab, setActiveTab] = useState<TeamTab>("members");
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<OrganizationMember | null>(null);
  const [auditingMember, setAuditingMember] = useState<OrganizationMember | null>(null);
  const [memberCursors, setMemberCursors] = useState<Array<string | undefined>>([undefined]);
  const currentMemberCursor = memberCursors[memberCursors.length - 1];

  const { data: membersPage, isLoading: loadingMembers } = useQuery({
    queryKey: ["members", activeOrgId, currentMemberCursor],
    queryFn: () =>
      getApiClient().listMembers({
        limit: 25,
        ...(currentMemberCursor ? { cursor: currentMemberCursor } : {}),
      }),
    enabled: canManageTeam,
    placeholderData: (prev) => prev,
  });
  const members = membersPage?.items ?? [];
  const totalMembers = membersPage?.total ?? members.length;
  const nextMemberCursor = membersPage?.next_cursor ?? null;

  const { data: departments = [] } = useQuery({
    queryKey: ["departments", activeOrgId],
    queryFn: () => getApiClient().listDepartments(),
    enabled: canManageTeam,
    placeholderData: (prev) => prev,
  });

  const { data: teams = [] } = useQuery({
    queryKey: ["teams", activeOrgId],
    queryFn: () => getApiClient().listTeams(),
    enabled: canManageTeam,
    placeholderData: (prev) => prev,
  });

  const { data: roles = [] } = useQuery({
    queryKey: ["roles", activeOrgId],
    queryFn: () => getApiClient().listRoles(),
    enabled: canManageTeam,
    placeholderData: (prev) => prev,
  });

  const { data: securitySettings = null } = useQuery({
    queryKey: ["org-security-settings", activeOrgId],
    queryFn: () => getApiClient().getOrgSecuritySettings(),
    enabled: canManageTeam,
    placeholderData: (prev) => prev,
  });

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
      <AccessDeniedView
        areaLabel="Equipe e permissões"
        requiredPermissions={["team.manage"]}
      />
    );
  }

  return (
    <div className="space-y-6" data-testid="team-page">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-tight tracking-h1 text-vt-graphite">
            Equipe e permissões
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-vt-muted-text">
            <span>
              Colaboradores, departamentos dinâmicos, equipes, matriz RBAC, SoD e alçadas financeiras.
            </span>
            {isMockMode && (
              <span
                data-testid="team-prototype-badge"
                className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning"
              >
                <FlaskConical aria-hidden className="size-3" />
                Modo Protótipo (Mocks Locais)
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <VtButton
            variant="primary"
            data-testid="invite-member-cta"
            onClick={openInviteModal}
          >
            <UserPlus aria-hidden className="size-4" />
            + Convidar colaborador
          </VtButton>
        </div>
      </div>

      {/* 4 KPI cards 100% opacos (.vt-num) */}
      <section
        aria-label="Indicadores de equipe e governança"
        className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 xl:grid-cols-4"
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
            securitySettings?.sod_enforced_demo
              ? "SoD ativo (simulação visual)"
              : "SoD desativado"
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
          <p className="text-sm text-vt-muted-text">Carregando estrutura organizacional…</p>
        ) : activeTab === "members" ? (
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
          <DepartmentsTeamsManager
            departments={departments}
            teams={teams}
            members={members}
          />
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
    <OpaqueSurface data-testid={testId} className="flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-vt-muted-text">{label}</span>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-subtle text-vt-graphite">
          <Icon aria-hidden className="size-4" />
        </span>
      </div>
      <div>
        <p className="vt-num text-[28px] font-semibold leading-none tracking-metric text-vt-graphite">
          {value}
        </p>
        <p className="mt-1.5 text-xs text-vt-muted-text">{detail}</p>
      </div>
    </OpaqueSurface>
  );
}
