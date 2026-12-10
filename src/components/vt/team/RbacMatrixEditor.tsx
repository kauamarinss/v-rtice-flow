import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  FlaskConical,
  Lock,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useActiveOrgId } from "@/components/vt/session";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { formatCentsBRL, formatCentsForInput, parseBrlInputToCents } from "@/lib/format";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_CATALOG, PERMISSION_GROUPS } from "@/lib/team";
import { PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  CustomRoleEntity,
  OrgSecuritySettings,
  PermissionKey,
  PlatformRole,
  SaveOrgSecuritySettingsRequest,
  UpsertRoleRequest,
} from "@/types/verticeApi";

export interface RbacMatrixEditorProps {
  roles: readonly CustomRoleEntity[];
  securitySettings: OrgSecuritySettings | null;
}

export function RbacMatrixEditor({ roles, securitySettings }: RbacMatrixEditorProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();

  const [selectedRoleId, setSelectedRoleId] = useState<string>(roles[0]?.id ?? "");
  const [isCreatingCustom, setIsCreatingCustom] = useState(false);

  const [roleName, setRoleName] = useState("");
  const [baseRole, setBaseRole] = useState<PlatformRole>("operator");
  const [selectedPermissions, setSelectedPermissions] = useState<PermissionKey[]>([]);
  const [unlimitedCeiling, setUnlimitedCeiling] = useState(false);
  const [ceilingInput, setCeilingInput] = useState("10.000,00");
  const [formError, setFormError] = useState<string | null>(null);

  const activeRole = isCreatingCustom
    ? null
    : (roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null);

  const hydratedRoleKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (isCreatingCustom || !activeRole) {
      hydratedRoleKeyRef.current = null;
      return;
    }
    const nextKey = `${activeRole.id}|${activeRole.name}|${activeRole.base_role}|${activeRole.permissions.join(",")}|${String(activeRole.default_approval_ceiling_cents)}`;
    if (hydratedRoleKeyRef.current === nextKey) return;
    hydratedRoleKeyRef.current = nextKey;
    setSelectedRoleId(activeRole.id);
    setRoleName(activeRole.name);
    setBaseRole(activeRole.base_role);
    setSelectedPermissions([...activeRole.permissions]);
    setUnlimitedCeiling(activeRole.default_approval_ceiling_cents === null);
    setCeilingInput(formatCentsForInput(activeRole.default_approval_ceiling_cents));
    setFormError(null);
  }, [activeRole, isCreatingCustom]);

  const upsertRoleMutation = useMutation({
    mutationFn: (req: UpsertRoleRequest) => getApiClient().upsertRole(req),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: queryKeys.team.all(activeOrgId) });
      setIsCreatingCustom(false);
      setSelectedRoleId(saved.id);
      toast.success(
        `Função "${saved.name}" salva na matriz RBAC${isMockMode ? " (simulação local)" : ""}.`,
      );
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const toggleSodMutation = useMutation({
    mutationFn: (nextSod: boolean) => {
      const current = securitySettings;
      const req: SaveOrgSecuritySettingsRequest = {
        sod_enforced: nextSod,
        mfa_policy: current?.mfa_policy ?? "admins_only",
        sso_enabled: current?.sso_enabled ?? false,
        sso_provider: current?.sso_provider ?? "none",
        sso_domain: current?.sso_domain ?? "",
        session_timeout_minutes: current?.session_timeout_minutes ?? 480,
      };
      return getApiClient().saveOrgSecuritySettings(req);
    },
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: queryKeys.settings.all(activeOrgId) });
      toast.success(
        saved.sod_enforced
          ? `Segregação de Funções (SoD) ativada${isMockMode ? " (demonstração visual)" : ""}.`
          : "Segregação de Funções (SoD) desativada.",
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível atualizar a política de SoD.");
    },
  });

  const handleStartNewCustomRole = () => {
    setIsCreatingCustom(true);
    setRoleName("");
    setBaseRole("operator");
    setSelectedPermissions([...DEFAULT_ROLE_PERMISSIONS.operator]);
    setUnlimitedCeiling(false);
    setCeilingInput("25.000,00");
    setFormError(null);
  };

  const handleSelectExistingRole = (id: string) => {
    setIsCreatingCustom(false);
    setSelectedRoleId(id);
  };

  const togglePermission = (perm: PermissionKey) => {
    setSelectedPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleSubmitRole = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setFormError(null);

    const trimmedName = roleName.trim();
    if (trimmedName.length < 2) {
      setFormError("Informe um nome para a função RBAC (mínimo 2 caracteres).");
      return;
    }
    if (selectedPermissions.length === 0) {
      setFormError("Marque pelo menos uma permissão na matriz.");
      return;
    }

    let ceilingCents: number | null = null;
    if (!unlimitedCeiling) {
      const parsed = parseBrlInputToCents(ceilingInput);
      if (parsed === null) {
        setFormError(
          "Informe um teto padrão válido em reais (ex.: 10.000,00) ou marque Alçada ilimitada.",
        );
        return;
      }
      ceilingCents = parsed;
    }

    upsertRoleMutation.mutate({
      ...(!isCreatingCustom && activeRole ? { id: activeRole.id } : {}),
      name: trimmedName,
      base_role: baseRole,
      permissions: selectedPermissions,
      default_approval_ceiling_cents: ceilingCents,
    });
  };

  const isSystemRole = Boolean(!isCreatingCustom && activeRole?.is_system);

  return (
    <div className="space-y-6">
      {/* Bloco de Segregação de Funções (SoD) com UI-HONESTY-01 */}
      <div
        data-testid="rbac-sod-card"
        className="flex flex-wrap items-start justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-warning-bg text-vt-warning">
            <ShieldAlert aria-hidden className="size-4" />
          </span>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-brand text-[15px] font-bold text-vt-graphite">
                Segregação de Funções (SoD — Segregation of Duties)
              </h3>
              {isMockMode && (
                <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                  <FlaskConical aria-hidden className="size-2.5" />
                  Simulação visual
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-vt-muted-text">
              Quando ativado, impede visualmente que o autor da última alteração de um rascunho de
              automação aprove a própria publicação em produção (
              <code className="font-mono text-[11px]">published</code>). A aplicação definitiva de
              SoD criptográfica e auditada é homologada no servidor FastAPI.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold text-vt-graphite">
            {securitySettings?.sod_enforced
              ? isMockMode
                ? "Ativo (demo)"
                : "Ativo"
              : "Desativado"}
          </span>
          <Switch
            data-testid="rbac-sod-switch"
            checked={Boolean(securitySettings?.sod_enforced)}
            disabled={toggleSodMutation.isPending}
            onCheckedChange={(checked) => toggleSodMutation.mutate(checked)}
            aria-label="Ativar Segregação de Funções (SoD)"
          />
        </div>
      </div>

      {/* Grid principal: Lista de funções à esquerda + Editor da Matriz RBAC à direita */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Perfis configurados ({roles.length})
            </p>
            <VtButton
              size="sm"
              variant="secondary"
              data-testid="new-custom-role-btn"
              onClick={handleStartNewCustomRole}
            >
              <Plus aria-hidden className="size-3.5" />
              Função personalizada
            </VtButton>
          </div>

          <div className="space-y-1.5">
            {roles.map((role) => {
              const selected = !isCreatingCustom && activeRole?.id === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  data-testid={`rbac-role-item-${role.id}`}
                  onClick={() => handleSelectExistingRole(role.id)}
                  className={cn(
                    "flex w-full flex-col gap-1 rounded-inner-card border p-3 text-left transition-colors",
                    selected
                      ? "border-vt-orange-deep bg-vt-orange-mist/45"
                      : "border-vt-border-subtle bg-vt-surface hover:bg-vt-surface-subtle",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-vt-graphite">{role.name}</span>
                    <span
                      className={cn(
                        "rounded-pill px-2 py-0.5 text-[10px] font-semibold",
                        role.is_system
                          ? "bg-vt-surface-hover text-vt-muted-text"
                          : "bg-vt-ai-bg text-vt-ai",
                      )}
                    >
                      {role.is_system ? "Sistema" : "Personalizada"}
                    </span>
                  </div>
                  <div className="vt-num flex items-center justify-between gap-2 text-[11px] text-vt-muted-text">
                    <span>{role.permissions.length} permissões</span>
                    <span className="font-medium text-vt-graphite">
                      Alçada:{" "}
                      {role.default_approval_ceiling_cents === null
                        ? "Ilimitada"
                        : formatCentsBRL(role.default_approval_ceiling_cents)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Editor da Matriz */}
        <form
          onSubmit={handleSubmitRole}
          data-testid="rbac-role-editor-form"
          className="space-y-5 rounded-inner-card border border-vt-border-subtle bg-vt-surface p-5 lg:col-span-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-vt-border-subtle pb-4">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-vt-surface-subtle text-vt-graphite">
                <ShieldCheck aria-hidden className="size-4" />
              </span>
              <div>
                <h3 className="font-brand text-base font-bold text-vt-graphite">
                  {isCreatingCustom
                    ? "Nova função personalizada"
                    : `Matriz RBAC — ${activeRole?.name ?? ""}`}
                </h3>
                <p className="text-xs text-vt-muted-text">
                  {isSystemRole
                    ? "Cargo pré-definido: ajuste permissões granulares e teto padrão de alçada em centavos inteiros."
                    : "Defina nome, papel base, permissões granulares e teto padrão de alçada."}
                </p>
              </div>
            </div>
            <span className="vt-num rounded-pill bg-vt-surface-subtle px-2.5 py-1 text-xs font-semibold text-vt-graphite">
              {selectedPermissions.length} / {PERMISSION_CATALOG.length} ativas
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="rbac-role-name"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Nome da função
              </label>
              <input
                id="rbac-role-name"
                type="text"
                disabled={isSystemRole}
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="Ex.: Analista Fiscal Sênior"
                className={cn(
                  "mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite",
                  isSystemRole && "bg-vt-disabled-bg text-vt-disabled-text",
                )}
              />
            </div>

            <div>
              <label
                htmlFor="rbac-base-role"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Papel base
              </label>
              <VtSelect
                id="rbac-base-role"
                disabled={isSystemRole}
                value={baseRole}
                onChange={(e) => setBaseRole(e.target.value as PlatformRole)}
                containerClassName="mt-1.5"
              >
                <option value="org_admin">{PLATFORM_ROLE_LABELS.org_admin}</option>
                <option value="manager">{PLATFORM_ROLE_LABELS.manager}</option>
                <option value="operator">{PLATFORM_ROLE_LABELS.operator}</option>
              </VtSelect>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="rbac-ceiling" className="text-xs font-semibold text-vt-graphite">
                  Teto padrão (R$)
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-vt-muted-text">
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
                id="rbac-ceiling"
                type="text"
                inputMode="decimal"
                disabled={unlimitedCeiling}
                value={unlimitedCeiling ? "Ilimitada" : ceilingInput}
                onChange={(e) => setCeilingInput(e.target.value)}
                placeholder="10.000,00"
                className={cn(
                  "vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm font-medium text-vt-graphite",
                  unlimitedCeiling && "bg-vt-disabled-bg text-vt-disabled-text",
                )}
              />
            </div>
          </div>

          {/* Matriz por grupo */}
          <div className="space-y-4">
            {PERMISSION_GROUPS.map((group) => {
              const items = PERMISSION_CATALOG.filter((p) => p.group === group);
              return (
                <div key={group} className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                    {group}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {items.map((perm) => {
                      const checked = selectedPermissions.includes(perm.key);
                      const lockedAdminPerm =
                        isSystemRole &&
                        activeRole?.base_role === "org_admin" &&
                        (perm.key === "team.manage" || perm.key === "settings.manage");
                      return (
                        <label
                          key={perm.key}
                          className={cn(
                            "flex cursor-pointer items-start gap-2.5 rounded-control border p-3 transition-colors",
                            checked
                              ? "border-vt-orange-deep/40 bg-vt-orange-mist/30"
                              : "border-vt-border-subtle bg-vt-surface-subtle hover:bg-vt-surface-hover",
                            lockedAdminPerm && "cursor-not-allowed opacity-85",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={lockedAdminPerm}
                            data-testid={`perm-checkbox-${perm.key}`}
                            onChange={() => togglePermission(perm.key)}
                            className="mt-0.5 size-4 shrink-0 rounded border-vt-border-control accent-vt-orange-deep"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite">
                              {perm.label}
                              {lockedAdminPerm && (
                                <Lock aria-hidden className="size-3 text-vt-muted-text" />
                              )}
                            </span>
                            <span className="mt-0.5 block font-mono text-[10px] text-vt-muted-text">
                              {perm.key}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-vt-muted-text">
                              {perm.description}
                            </span>
                          </span>
                          {checked && (
                            <Check
                              aria-hidden
                              className="mt-0.5 size-3.5 shrink-0 text-vt-orange-deep"
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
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

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-vt-border-subtle pt-4">
            {isCreatingCustom && (
              <VtButton variant="ghost" size="sm" onClick={() => setIsCreatingCustom(false)}>
                Cancelar
              </VtButton>
            )}
            <VtButton
              type="submit"
              variant="secondary"
              disabled={upsertRoleMutation.isPending}
              data-testid="save-rbac-role-btn"
            >
              <Save aria-hidden className="size-4" />
              {isCreatingCustom ? "Criar função personalizada" : "Salvar matriz RBAC"}
            </VtButton>
          </div>
        </form>
      </div>
    </div>
  );
}
