import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { AlertTriangle, Building2, PencilLine, Plus, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useOptionalSession } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import { DEPARTMENT_COLOR_OPTIONS, getDepartmentColorSpec, slugifyDepartment } from "@/lib/team";
import { DEFAULT_ORG_ID } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  DepartmentColorHint,
  DepartmentEntity,
  OrganizationMember,
  TeamEntity,
  UpsertDepartmentRequest,
  UpsertTeamRequest,
} from "@/types/verticeApi";

export interface DepartmentsTeamsManagerProps {
  departments: readonly DepartmentEntity[];
  teams: readonly TeamEntity[];
  members: readonly OrganizationMember[];
}

export function DepartmentsTeamsManager({
  departments,
  teams,
  members,
}: DepartmentsTeamsManagerProps) {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;

  // Estado do formulário de Departamento
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptName, setDeptName] = useState("");
  const [deptColor, setDeptColor] = useState<DepartmentColorHint>("terracotta");
  const [deptManagerId, setDeptManagerId] = useState("");
  const [deptError, setDeptError] = useState<string | null>(null);

  // Estado do formulário de Equipe
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [teamName, setTeamName] = useState("");
  const [teamDeptId, setTeamDeptId] = useState(departments[0]?.id ?? "");
  const [teamMemberIds, setTeamMemberIds] = useState<string[]>([]);
  const [teamError, setTeamError] = useState<string | null>(null);

  const memberById = new Map(members.map((m) => [m.id, m]));
  const deptById = new Map(departments.map((d) => [d.id, d]));

  const upsertDeptMutation = useMutation({
    mutationFn: (req: UpsertDepartmentRequest) => getApiClient().upsertDepartment(req),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) });
      toast.success(
        `Departamento "${saved.name}" ${editingDeptId ? "atualizado" : "criado"} — já disponível em Automações${isMockMode ? " (simulação local)" : ""}.`,
      );
      resetDeptForm();
    },
    onError: (err: Error) => {
      setDeptError(err.message);
    },
  });

  const deleteDeptMutation = useMutation({
    mutationFn: (id: string) => getApiClient().deleteDepartment(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      toast.success("Departamento removido.");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível remover o departamento.");
    },
  });

  const upsertTeamMutation = useMutation({
    mutationFn: (req: UpsertTeamRequest) => getApiClient().upsertTeam(req),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      toast.success(
        `Equipe "${saved.name}" ${editingTeamId ? "atualizada" : "criada"}${isMockMode ? " (simulação local)" : ""}.`,
      );
      resetTeamForm();
    },
    onError: (err: Error) => {
      setTeamError(err.message);
    },
  });

  const resetDeptForm = () => {
    setEditingDeptId(null);
    setDeptName("");
    setDeptColor("terracotta");
    setDeptManagerId("");
    setDeptError(null);
  };

  const resetTeamForm = () => {
    setEditingTeamId(null);
    setTeamName("");
    setTeamDeptId(departments[0]?.id ?? "");
    setTeamMemberIds([]);
    setTeamError(null);
  };

  const startEditDepartment = (dept: DepartmentEntity) => {
    setEditingDeptId(dept.id);
    setDeptName(dept.name);
    setDeptColor(dept.color_hint);
    setDeptManagerId(dept.manager_member_id ?? "");
    setDeptError(null);
  };

  const startEditTeam = (team: TeamEntity) => {
    setEditingTeamId(team.id);
    setTeamName(team.name);
    setTeamDeptId(team.department_id);
    setTeamMemberIds([...team.member_ids]);
    setTeamError(null);
  };

  const handleSubmitDepartment = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setDeptError(null);
    const trimmed = deptName.trim();
    if (trimmed.length < 2) {
      setDeptError("Informe um nome de departamento com pelo menos 2 caracteres.");
      return;
    }
    upsertDeptMutation.mutate({
      ...(editingDeptId ? { id: editingDeptId } : {}),
      name: trimmed,
      color_hint: deptColor,
      manager_member_id: deptManagerId || null,
    });
  };

  const handleSubmitTeam = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setTeamError(null);
    const trimmed = teamName.trim();
    const resolvedDeptId = teamDeptId || departments[0]?.id || "";
    if (trimmed.length < 2) {
      setTeamError("Informe um nome de equipe com pelo menos 2 caracteres.");
      return;
    }
    if (!resolvedDeptId) {
      setTeamError("Cadastre ou selecione um departamento antes de criar uma equipe.");
      return;
    }
    upsertTeamMutation.mutate({
      ...(editingTeamId ? { id: editingTeamId } : {}),
      department_id: resolvedDeptId,
      name: trimmed,
      member_ids: teamMemberIds,
    });
  };

  const toggleTeamMember = (memberId: string) => {
    setTeamMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId],
    );
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Coluna 1 — Departamentos dinâmicos da organização */}
      <div className="space-y-4 lg:col-span-6">
        <div>
          <h2 className="font-brand text-base font-bold text-vt-graphite">
            Departamentos configuráveis
          </h2>
          <p className="mt-0.5 text-xs text-vt-muted-text">
            Departamentos criados aqui alimentam automaticamente o filtro de{" "}
            <span className="font-semibold text-vt-graphite">/flows</span> e o modal de nova
            automação.
          </p>
        </div>

        <form
          onSubmit={handleSubmitDepartment}
          data-testid="department-form"
          className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              {editingDeptId ? "Editar departamento" : "Novo departamento"}
            </p>
            {editingDeptId && (
              <button
                type="button"
                onClick={resetDeptForm}
                className="inline-flex items-center gap-1 text-xs font-medium text-vt-muted-text hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
                Cancelar edição
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="dept-name-input"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Nome do departamento
              </label>
              <input
                id="dept-name-input"
                type="text"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Ex.: Prevenção de Perdas"
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
              />
              {deptName.trim().length > 0 && (
                <p className="mt-1 font-mono text-[11px] text-vt-muted-text">
                  slug: {slugifyDepartment(deptName)}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="dept-manager-select"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Gestor responsável (opcional)
              </label>
              <select
                id="dept-manager-select"
                value={deptManagerId}
                onChange={(e) => setDeptManagerId(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              >
                <option value="">Sem gestor atribuído</option>
                {members
                  .filter((m) => m.status !== "disabled")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role_name})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-vt-graphite">Cor identificadora</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {DEPARTMENT_COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDeptColor(opt.value)}
                  aria-pressed={deptColor === opt.value}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-xs font-medium transition-colors",
                    deptColor === opt.value
                      ? "border-vt-orange-deep bg-vt-orange-mist font-semibold text-vt-orange-deep"
                      : "border-vt-border bg-vt-surface text-vt-graphite hover:bg-vt-surface-hover",
                  )}
                >
                  <span aria-hidden className={cn("size-2 rounded-full", opt.dotClass)} />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {deptError && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-xs font-semibold text-vt-danger"
            >
              <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
              {deptError}
            </p>
          )}

          <div className="flex justify-end">
            <VtButton
              type="submit"
              variant="secondary"
              size="sm"
              disabled={upsertDeptMutation.isPending}
              data-testid="save-department-btn"
            >
              <Plus aria-hidden className="size-3.5" />
              {editingDeptId ? "Salvar departamento" : "Adicionar departamento"}
            </VtButton>
          </div>
        </form>

        {/* Lista de Departamentos */}
        <div className="space-y-2">
          {departments.map((dept) => {
            const colorSpec = getDepartmentColorSpec(dept.color_hint);
            const manager = dept.manager_member_id ? memberById.get(dept.manager_member_id) : null;
            const linkedTeamsCount = teams.filter((t) => t.department_id === dept.id).length;
            const linkedMembersCount = members.filter((m) =>
              m.department_ids.includes(dept.id),
            ).length;

            return (
              <div
                key={dept.id}
                data-testid={`department-card-${dept.slug}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-semibold",
                        colorSpec.pillClass,
                      )}
                    >
                      <Building2 aria-hidden className="size-3" />
                      {dept.name}
                    </span>
                    <code className="font-mono text-[11px] text-vt-muted-text">{dept.slug}</code>
                  </div>
                  <p className="vt-num mt-1 text-xs text-vt-muted-text">
                    Gestor:{" "}
                    <span className="font-medium text-vt-graphite">{manager?.name ?? "—"}</span>
                    {" · "}
                    {linkedTeamsCount} {linkedTeamsCount === 1 ? "equipe" : "equipes"}
                    {" · "}
                    {linkedMembersCount}{" "}
                    {linkedMembersCount === 1 ? "colaborador" : "colaboradores"}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <VtButton
                    size="sm"
                    variant="ghost"
                    onClick={() => startEditDepartment(dept)}
                    aria-label={`Editar departamento ${dept.name}`}
                  >
                    <PencilLine aria-hidden className="size-3.5" />
                  </VtButton>
                  <VtButton
                    size="sm"
                    variant="ghost"
                    className="text-vt-danger"
                    disabled={deleteDeptMutation.isPending}
                    onClick={() => deleteDeptMutation.mutate(dept.id)}
                    aria-label={`Remover departamento ${dept.name}`}
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                  </VtButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Coluna 2 — Equipes vinculadas aos departamentos */}
      <div className="space-y-4 lg:col-span-6">
        <div>
          <h2 className="font-brand text-base font-bold text-vt-graphite">Equipes operacionais</h2>
          <p className="mt-0.5 text-xs text-vt-muted-text">
            Agrupe colaboradores por frente de atuação dentro de cada departamento.
          </p>
        </div>

        <form
          onSubmit={handleSubmitTeam}
          data-testid="team-form"
          className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              {editingTeamId ? "Editar equipe" : "Nova equipe"}
            </p>
            {editingTeamId && (
              <button
                type="button"
                onClick={resetTeamForm}
                className="inline-flex items-center gap-1 text-xs font-medium text-vt-muted-text hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
                Cancelar edição
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="team-name-input"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Nome da equipe
              </label>
              <input
                id="team-name-input"
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Ex.: Mesa de Auditoria NFe"
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
              />
            </div>

            <div>
              <label
                htmlFor="team-dept-select"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Departamento
              </label>
              <select
                id="team-dept-select"
                value={teamDeptId || departments[0]?.id || ""}
                onChange={(e) => setTeamDeptId(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-vt-graphite">Integrantes da equipe</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {members
                .filter((m) => m.status !== "disabled")
                .map((m) => {
                  const selected = teamMemberIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleTeamMember(m.id)}
                      aria-pressed={selected}
                      className={cn(
                        "rounded-pill border px-2.5 py-1 text-xs font-medium transition-colors",
                        selected
                          ? "border-vt-orange-deep bg-vt-orange-mist font-semibold text-vt-orange-deep"
                          : "border-vt-border bg-vt-surface text-vt-graphite hover:bg-vt-surface-hover",
                      )}
                    >
                      {m.name}
                    </button>
                  );
                })}
            </div>
          </div>

          {teamError && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-xs font-semibold text-vt-danger"
            >
              <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
              {teamError}
            </p>
          )}

          <div className="flex justify-end">
            <VtButton
              type="submit"
              variant="secondary"
              size="sm"
              disabled={upsertTeamMutation.isPending}
              data-testid="save-team-btn"
            >
              <Plus aria-hidden className="size-3.5" />
              {editingTeamId ? "Salvar equipe" : "Criar equipe"}
            </VtButton>
          </div>
        </form>

        {/* Lista de Equipes */}
        <div className="space-y-2">
          {teams.map((team) => {
            const dept = deptById.get(team.department_id);
            const teamMembers = team.member_ids
              .map((id) => memberById.get(id))
              .filter((m): m is OrganizationMember => Boolean(m));

            return (
              <div
                key={team.id}
                data-testid={`team-card-${team.id}`}
                className="flex flex-wrap items-start justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-vt-graphite">
                      <Users aria-hidden className="size-4 text-vt-muted-text" />
                      {team.name}
                    </span>
                    {dept && (
                      <span className="rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-medium text-vt-muted-text">
                        {dept.name}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-vt-muted-text">
                    {teamMembers.length > 0
                      ? teamMembers.map((m) => m.name).join(" · ")
                      : "Nenhum integrante vinculado"}
                  </p>
                </div>

                <VtButton
                  size="sm"
                  variant="ghost"
                  onClick={() => startEditTeam(team)}
                  aria-label={`Editar equipe ${team.name}`}
                >
                  <PencilLine aria-hidden className="size-3.5" />
                </VtButton>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
