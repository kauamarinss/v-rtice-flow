import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Loader2, Save, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { useOptionalSession } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { isPasswordStrong } from "@/domain/password";
import { extractFieldErrors, isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { formatApprovalCeiling, getUserInitials, PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { getApiClient, getPrototypeTools, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { UpdateMyProfileRequest } from "@/types/verticeApi";

export function ProfileSettingsSection() {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const user = session?.user;
  const canQuery = session ? session.authenticated : true;

  const profileQuery = useQuery({
    queryKey: queryKeys.settings.profile(),
    queryFn: () => getApiClient().getMyProfile(),
    enabled: canQuery,
    staleTime: STALE_TIMES.DEFAULT,
  });

  const [displayName, setDisplayName] = useState(user?.name ?? "");
  const [jobTitle, setJobTitle] = useState("Gestão Operacional");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (profileQuery.data) {
      setDisplayName(profileQuery.data.display_name);
      setJobTitle(profileQuery.data.job_title);
    } else if (user?.name) {
      setDisplayName(user.name);
    }
  }, [profileQuery.data, user?.name]);

  const updateProfileMutation = useMutation({
    mutationFn: (req: UpdateMyProfileRequest) => getApiClient().updateMyProfile(req),
    onSuccess: (updated) => {
      qc.setQueryData(queryKeys.settings.profile(), updated);
      void qc.invalidateQueries({ queryKey: queryKeys.session.all() });
      toast.success("Dados do perfil atualizados com sucesso.");
    },
    onError: (err) => {
      if (isServerOrNetworkError(err)) return;
      const extracted = extractFieldErrors(err);
      toast.error(
        extracted.byField["display_name"] ??
          extracted.formMessage ??
          "Não foi possível atualizar os dados do perfil.",
      );
    },
  });

  const simulatedMfaMutation = useMutation({
    mutationFn: (enrolled: boolean) => getPrototypeTools().setSimulatedMfaEnrolled(enrolled),
    onSuccess: (updated) => {
      qc.setQueryData(queryKeys.settings.profile(), updated);
    },
    onError: (err) => {
      if (isServerOrNetworkError(err)) return;
      const extracted = extractFieldErrors(err);
      toast.error(extracted.formMessage ?? "Não foi possível atualizar a simulação de MFA.");
    },
  });

  const roleLabel = user ? PLATFORM_ROLE_LABELS[user.platform_role] : "Admin da Empresa";
  const ceilingLabel = formatApprovalCeiling(user?.approval_ceiling_cents ?? null);
  const mfaEnrolled = profileQuery.data?.mfa_enrolled ?? false;

  const handleSaveProfile = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 3) {
      toast.error("Informe um nome de exibição com pelo menos 3 caracteres.");
      return;
    }
    updateProfileMutation.mutate({
      display_name: trimmed,
      job_title: jobTitle.trim() || "Gestão Operacional",
    });
  };

  const handleChangePassword = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setPasswordError(null);
    if (currentPassword.trim().length < 4) {
      setPasswordError("Informe sua senha atual.");
      return;
    }
    if (!isPasswordStrong(newPassword)) {
      setPasswordError("A nova senha deve conter pelo menos 8 caracteres, letras e números.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("A confirmação da nova senha não coincide.");
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    toast.success(
      isMockMode ? "Senha atualizada na simulação visual da conta." : "Senha alterada com sucesso.",
    );
  };

  return (
    <div data-testid="settings-section-profile" className="space-y-5">
      {/* Dados pessoais */}
      <OpaqueSurface className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-card bg-vt-orange-mist font-brand text-sm font-bold text-vt-orange-deep">
              {getUserInitials(displayName || user?.name || "VT")}
            </span>
            <div>
              <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
                Meu Perfil
              </h2>
              <p className="mt-0.5 text-sm text-vt-muted-text">
                Informações da sua conta corporativa, alçada de aprovação e proteção pessoal.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-pill bg-vt-surface-hover px-3 py-1 text-xs font-semibold text-vt-graphite">
            <User aria-hidden className="size-3.5 text-vt-muted-text" />
            {roleLabel}
          </span>
        </div>

        {profileQuery.isError ? (
          <ApiErrorState
            compact
            error={profileQuery.error}
            onRetry={() => void profileQuery.refetch()}
            isRetrying={profileQuery.isFetching}
          />
        ) : profileQuery.isLoading ? (
          <div
            data-testid="profile-settings-loading"
            className="flex items-center gap-2 py-6 text-sm text-vt-muted-text"
          >
            <Loader2
              aria-hidden
              className="size-4 animate-spin text-vt-orange-deep motion-reduce:animate-none"
            />
            Carregando dados do perfil…
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-display-name"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Nome completo
                </label>
                <input
                  id="profile-display-name"
                  data-testid="profile-name-input"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-email"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  E-mail corporativo
                </label>
                <input
                  id="profile-email"
                  type="email"
                  disabled
                  value={user?.email ?? "usuario@empresa.com.br"}
                  className="h-10 w-full rounded-control border border-vt-border bg-vt-disabled-bg px-3 text-sm text-vt-disabled-text"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-job-title"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Cargo / Área
                </label>
                <input
                  id="profile-job-title"
                  data-testid="profile-job-title-input"
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Ex.: Controller Financeiro"
                  className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-vt-graphite">
                  Alçada financeira vinculada
                </span>
                <div className="vt-num flex h-10 items-center justify-between rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 text-sm font-semibold text-vt-graphite">
                  <span>{ceilingLabel}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-vt-success">
                    <CheckCircle2 aria-hidden className="size-3.5" />
                    Ativa
                  </span>
                </div>
              </div>
            </div>

            {/* MFA Pessoal */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-vt-success-bg text-vt-success">
                  <ShieldCheck aria-hidden className="size-4" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="profile-mfa-switch"
                      className="cursor-pointer text-sm font-semibold text-vt-graphite"
                    >
                      Autenticação em dois fatores (MFA pessoal)
                    </label>
                    {isMockMode && (
                      <span
                        data-testid="profile-mfa-simulation-label"
                        className="rounded-pill border border-vt-warning/40 bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning"
                      >
                        Simulação local: não ativa MFA real
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                    Exige verificação adicional via aplicativo autenticador ao entrar em novos
                    dispositivos ou aprovar lotes críticos.
                  </p>
                </div>
              </div>
              {isMockMode ? (
                <Switch
                  id="profile-mfa-switch"
                  data-testid="profile-mfa-switch"
                  checked={mfaEnrolled}
                  disabled={simulatedMfaMutation.isPending}
                  onCheckedChange={(checked) => {
                    simulatedMfaMutation.mutate(checked);
                  }}
                  aria-label="Autenticação em dois fatores (MFA pessoal)"
                />
              ) : (
                <span
                  data-testid="profile-mfa-readonly-status"
                  className="rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-1 text-xs font-semibold text-vt-graphite"
                >
                  {mfaEnrolled ? "Ativo na conta" : "Não configurado"}
                </span>
              )}
            </div>

            <div className="flex justify-end">
              <VtButton
                type="submit"
                variant="primary"
                disabled={updateProfileMutation.isPending}
                data-testid="save-profile-btn"
              >
                <Save aria-hidden className="size-4" />
                {updateProfileMutation.isPending ? "Salvando perfil…" : "Salvar perfil"}
              </VtButton>
            </div>
          </form>
        )}
      </OpaqueSurface>

      {/* Alteração de senha */}
      <OpaqueSurface className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
            <KeyRound aria-hidden className="size-4" />
          </span>
          <div>
            <h3 className="font-brand text-base font-semibold tracking-h3 text-vt-graphite">
              Alterar senha de acesso
            </h3>
            <p className="mt-0.5 text-xs text-vt-muted-text">
              Utilize uma senha forte com no mínimo 8 caracteres combinando letras, números e
              símbolos.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-current-password"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Senha atual
              </label>
              <input
                id="profile-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-new-password"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Nova senha
              </label>
              <input
                id="profile-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-confirm-password"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Confirmar nova senha
              </label>
              <input
                id="profile-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              />
            </div>
          </div>

          {passwordError && (
            <p role="alert" className="text-xs font-semibold text-vt-danger">
              {passwordError}
            </p>
          )}

          <div className="flex justify-end">
            <VtButton type="submit" variant="secondary" data-testid="update-password-btn">
              Atualizar senha
            </VtButton>
          </div>
        </form>
      </OpaqueSurface>
    </div>
  );
}
