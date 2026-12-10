import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, FlaskConical, Mail, ShieldCheck, UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useActiveOrgId } from "@/components/vt/session";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import { formatCentsBRL, formatCentsForInput, parseBrlInputToCents } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  CustomRoleEntity,
  DepartmentEntity,
  InviteMemberRequest,
  OrganizationMember,
  TeamEntity,
  UpdateMemberRequest,
} from "@/types/verticeApi";

export interface InviteMemberModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Quando informado, abre em modo edição de permissões/alçada do colaborador. */
  editingMember?: OrganizationMember | null;
  roles: readonly CustomRoleEntity[];
  departments: readonly DepartmentEntity[];
  teams: readonly TeamEntity[];
  members: readonly OrganizationMember[];
  onSaved?: (member: OrganizationMember) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function InviteMemberModal({
  open,
  onOpenChange,
  editingMember = null,
  roles,
  departments,
  teams,
  members,
  onSaved,
}: InviteMemberModalProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const isEditing = Boolean(editingMember);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [unlimitedCeiling, setUnlimitedCeiling] = useState(false);
  const [ceilingInput, setCeilingInput] = useState("");
  const [delegateMemberId, setDelegateMemberId] = useState("");
  const [mfaEnabledDemo, setMfaEnabledDemo] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const hydratedModalKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      hydratedModalKeyRef.current = null;
      return;
    }
    const nextKey = editingMember ? `edit:${editingMember.id}` : "create";
    if (hydratedModalKeyRef.current === nextKey) return;
    hydratedModalKeyRef.current = nextKey;
    setFormError(null);
    if (editingMember) {
      setName(editingMember.name);
      setEmail(editingMember.email);
      setRoleId(editingMember.role_id);
      setSelectedDeptIds([...editingMember.department_ids]);
      setSelectedTeamIds([...editingMember.team_ids]);
      setUnlimitedCeiling(editingMember.approval_ceiling_cents === null);
      setCeilingInput(formatCentsForInput(editingMember.approval_ceiling_cents));
      setDelegateMemberId(editingMember.delegate_member_id ?? "");
      setMfaEnabledDemo(editingMember.mfa_enabled);
    } else {
      const defaultRole = roles.find((r) => r.base_role === "operator") ?? roles[0];
      setName("");
      setEmail("");
      setRoleId(defaultRole?.id ?? "");
      setSelectedDeptIds(departments[0] ? [departments[0].id] : []);
      setSelectedTeamIds([]);
      const defaultCents = defaultRole?.default_approval_ceiling_cents ?? 1_000_000;
      setUnlimitedCeiling(defaultCents === null);
      setCeilingInput(formatCentsForInput(defaultCents));
      setDelegateMemberId("");
      setMfaEnabledDemo(false);
    }
  }, [open, editingMember, roles, departments]);

  useEffect(() => {
    if (!open || editingMember) return;
    if (!roleId && roles.length > 0) {
      const defaultRole = roles.find((r) => r.base_role === "operator") ?? roles[0];
      if (defaultRole) setRoleId(defaultRole.id);
    }
    if (selectedDeptIds.length === 0 && departments.length > 0 && departments[0]) {
      setSelectedDeptIds([departments[0].id]);
    }
  }, [open, editingMember, roleId, roles, selectedDeptIds.length, departments]);

  const handleRoleChange = (nextRoleId: string) => {
    setRoleId(nextRoleId);
    const chosen = roles.find((r) => r.id === nextRoleId);
    if (chosen && !isEditing) {
      setUnlimitedCeiling(chosen.default_approval_ceiling_cents === null);
      setCeilingInput(formatCentsForInput(chosen.default_approval_ceiling_cents));
    }
  };

  const toggleDept = (deptId: string) => {
    setSelectedDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
    );
  };

  const toggleTeam = (teamId: string) => {
    setSelectedTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId],
    );
  };

  const inviteMutation = useMutation({
    mutationFn: (req: InviteMemberRequest) => getApiClient().inviteMember(req),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      toast.success(
        `Convite criado para ${created.name} (/invite/${created.invite_token ?? "demo"})${isMockMode ? " · simulação local" : ""}`,
      );
      onSaved?.(created);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, req }: { id: string; req: UpdateMemberRequest }) =>
      getApiClient().updateMember(id, req),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      toast.success(
        `Permissões e alçada de ${updated.name} atualizadas${isMockMode ? " (simulação local)" : ""}.`,
      );
      onSaved?.(updated);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const effectiveRoleId =
    roleId || roles.find((r) => r.base_role === "operator")?.id || roles[0]?.id || "";

  const isPending = inviteMutation.isPending || updateMutation.isPending;

  const handleSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 3) {
      setFormError("Informe o nome completo do colaborador (mínimo 3 caracteres).");
      return;
    }
    if (!isEditing && !EMAIL_RE.test(trimmedEmail)) {
      setFormError("Informe um endereço de e-mail corporativo válido.");
      return;
    }
    if (!effectiveRoleId) {
      setFormError("Selecione uma função RBAC para o colaborador.");
      return;
    }

    let ceilingCents: number | null = null;
    if (!unlimitedCeiling) {
      const parsed = parseBrlInputToCents(ceilingInput);
      if (parsed === null) {
        setFormError(
          "Informe um teto de alçada válido em reais (ex.: 10.000,00) ou marque Alçada ilimitada.",
        );
        return;
      }
      ceilingCents = parsed;
    }

    if (editingMember) {
      updateMutation.mutate({
        id: editingMember.id,
        req: {
          name: trimmedName,
          role_id: effectiveRoleId,
          department_ids: selectedDeptIds,
          team_ids: selectedTeamIds,
          approval_ceiling_cents: ceilingCents,
          delegate_member_id: delegateMemberId || null,
          mfa_enabled: mfaEnabledDemo,
        },
      });
      return;
    }

    inviteMutation.mutate({
      name: trimmedName,
      email: trimmedEmail,
      role_id: effectiveRoleId,
      department_ids: selectedDeptIds,
      team_ids: selectedTeamIds,
      approval_ceiling_cents: ceilingCents,
      delegate_member_id: delegateMemberId || null,
    });
  };

  const eligibleDelegates = members.filter(
    (m) => m.id !== editingMember?.id && m.status !== "disabled",
  );
  const selectedRole = roles.find((r) => r.id === effectiveRoleId);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="invite-member-desc"
          data-testid="invite-member-modal"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(640px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          <form
            onSubmit={handleSubmit}
            className="flex max-h-[calc(100vh-32px)] flex-col overflow-hidden"
          >
            {/* Cabeçalho 100% opaco */}
            <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                    <Users aria-hidden className="size-3.5" />
                    Equipe & Alçadas
                  </span>
                  {isMockMode && (
                    <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                      <FlaskConical aria-hidden className="size-3" />
                      Modo Protótipo (Mocks Locais)
                    </span>
                  )}
                </div>
                <Dialog.Title className="mt-1 font-brand text-[21px] font-bold leading-snug tracking-h2 text-vt-graphite">
                  {isEditing
                    ? `Editar permissões — ${editingMember?.name}`
                    : "Convidar colaborador"}
                </Dialog.Title>
                <Dialog.Description
                  id="invite-member-desc"
                  className="mt-0.5 text-sm text-vt-muted-text"
                >
                  {isEditing
                    ? "Ajuste função RBAC, departamentos, teto de alçada financeira e substituto de férias/SLA."
                    : "Gera convite organizacional com link copiável /invite/<token>, função RBAC e teto de alçada."}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <VtButton size="icon" variant="ghost" aria-label="Fechar modal de colaborador">
                  <X className="size-5" />
                </VtButton>
              </Dialog.Close>
            </div>

            {/* Corpo rolável 100% opaco (#FFFFFF) */}
            <div className="flex-1 space-y-4 overflow-y-auto bg-vt-surface px-6 py-5">
              {!isEditing && isMockMode && (
                <div className="rounded-inner-card border border-dashed border-vt-warning/60 bg-vt-warning-bg/50 px-3.5 py-2.5 text-xs text-vt-warning">
                  <p className="inline-flex items-center gap-1.5 font-semibold">
                    <Mail aria-hidden className="size-3.5 shrink-0" />
                    Nenhum e-mail real é enviado (Simulação visual de interface)
                  </p>
                  <p className="mt-0.5 text-vt-graphite">
                    O convite fica registrado no ambiente demonstrativo com um link{" "}
                    <code className="font-mono text-xs">/invite/&lt;token&gt;</code> pronto para
                    cópia e teste.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="member-name"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Nome completo
                  </label>
                  <input
                    id="member-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Beatriz Vasconcelos"
                    className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                  />
                </div>
                <div>
                  <label
                    htmlFor="member-email"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    E-mail corporativo
                  </label>
                  <input
                    id="member-email"
                    type="email"
                    disabled={isEditing}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome.sobrenome@empresa.com.br"
                    className={cn(
                      "mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text",
                      isEditing && "bg-vt-disabled-bg text-vt-disabled-text",
                    )}
                  />
                </div>
              </div>

              {/* Função RBAC + Alçada financeira em centavos inteiros */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="member-role"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Cargo / Função RBAC
                  </label>
                  <VtSelect
                    id="member-role"
                    value={effectiveRoleId}
                    onChange={(e) => handleRoleChange(e.target.value)}
                    containerClassName="mt-1.5"
                  >
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.permissions.length} permissões)
                      </option>
                    ))}
                  </VtSelect>
                  {selectedRole && (
                    <p className="mt-1 text-xs text-vt-muted-text">
                      Teto padrão do cargo:{" "}
                      <span className="vt-num font-semibold text-vt-graphite">
                        {selectedRole.default_approval_ceiling_cents === null
                          ? "Ilimitada"
                          : formatCentsBRL(selectedRole.default_approval_ceiling_cents)}
                      </span>
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="member-ceiling"
                      className="text-xs font-semibold text-vt-graphite"
                    >
                      Teto de alçada (R$)
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-vt-muted-text">
                      <input
                        type="checkbox"
                        checked={unlimitedCeiling}
                        onChange={(e) => setUnlimitedCeiling(e.target.checked)}
                        className="size-3.5 rounded border-vt-border-control accent-vt-orange-deep"
                      />
                      Ilimitada
                    </label>
                  </div>
                  <input
                    id="member-ceiling"
                    type="text"
                    inputMode="decimal"
                    disabled={unlimitedCeiling}
                    value={unlimitedCeiling ? "Ilimitada" : ceilingInput}
                    onChange={(e) => setCeilingInput(e.target.value)}
                    placeholder="Ex.: 10.000,00"
                    className={cn(
                      "vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm font-medium text-vt-graphite placeholder:text-vt-muted-text",
                      unlimitedCeiling && "bg-vt-disabled-bg text-vt-disabled-text",
                    )}
                  />
                  <p className="mt-1 text-[11px] text-vt-muted-text">
                    Armazenado em centavos inteiros exatos (zero float).
                  </p>
                </div>
              </div>

              {/* Departamentos vinculados */}
              <div>
                <p className="text-xs font-semibold text-vt-graphite">Departamentos vinculados</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {departments.map((dept) => {
                    const active = selectedDeptIds.includes(dept.id);
                    return (
                      <button
                        key={dept.id}
                        type="button"
                        onClick={() => toggleDept(dept.id)}
                        aria-pressed={active}
                        className={cn(
                          "rounded-pill border px-3 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-vt-orange-deep bg-vt-orange-mist font-semibold text-vt-orange-deep"
                            : "border-vt-border bg-vt-surface text-vt-graphite hover:bg-vt-surface-hover",
                        )}
                      >
                        {dept.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Equipes vinculadas */}
              {teams.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-vt-graphite">Equipes (opcional)</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {teams.map((team) => {
                      const active = selectedTeamIds.includes(team.id);
                      return (
                        <button
                          key={team.id}
                          type="button"
                          onClick={() => toggleTeam(team.id)}
                          aria-pressed={active}
                          className={cn(
                            "rounded-pill border px-3 py-1 text-xs font-medium transition-colors",
                            active
                              ? "border-vt-orange-deep bg-vt-orange-mist font-semibold text-vt-orange-deep"
                              : "border-vt-border bg-vt-surface-subtle text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite",
                          )}
                        >
                          {team.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Substituto de férias / escalonamento SLA */}
              <div>
                <label
                  htmlFor="member-delegate"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Substituto de férias / Escalonamento de SLA
                </label>
                <VtSelect
                  id="member-delegate"
                  value={delegateMemberId}
                  onChange={(e) => setDelegateMemberId(e.target.value)}
                  containerClassName="mt-1.5"
                >
                  <option value="">Sem substituto definido</option>
                  {eligibleDelegates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role_name})
                    </option>
                  ))}
                </VtSelect>
                <p className="mt-1 text-xs text-vt-muted-text">
                  Recebe aprovações delegadas durante férias ou vencimento de SLA operacional.
                </p>
              </div>

              {isEditing && (
                <div className="flex items-center justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck aria-hidden className="mt-0.5 size-4 text-vt-success" />
                    <div>
                      <p className="text-xs font-semibold text-vt-graphite">
                        MFA ativo (estado demonstrativo)
                      </p>
                      <p className="text-[11px] text-vt-muted-text">
                        Simulação visual de segundo fator — sem geração real de segredo TOTP.
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={mfaEnabledDemo}
                    onCheckedChange={setMfaEnabledDemo}
                    aria-label="MFA ativo (demo)"
                  />
                </div>
              )}

              {formError && (
                <p
                  role="alert"
                  className="flex items-center gap-1.5 rounded-inner-card border border-vt-danger/30 bg-vt-danger-bg px-3.5 py-2.5 text-xs font-semibold text-vt-danger"
                >
                  <AlertTriangle aria-hidden className="size-4 shrink-0" />
                  {formError}
                </p>
              )}
            </div>

            {/* Rodapé 100% opaco com único CTA primário #B84A1A */}
            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <VtButton variant="ghost" disabled={isPending} onClick={() => onOpenChange(false)}>
                Cancelar
              </VtButton>
              <VtButton
                type="submit"
                variant="primary"
                disabled={isPending}
                data-testid="submit-member-modal-btn"
              >
                <UserPlus aria-hidden className="size-4" />
                {isEditing ? "Salvar alterações" : "Enviar convite (demo)"}
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
