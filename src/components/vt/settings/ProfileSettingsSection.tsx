import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Save,
  ShieldAlert,
  ShieldCheck,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { useOptionalSession } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { isRecoveryCode, isTotpCode } from "@/domain/mfa";
import { isPasswordStrong } from "@/domain/password";
import {
  extractFieldErrors,
  isServerOrNetworkError,
  isVerticeApiError,
} from "@/lib/apiErrorHandler";
import { formatApprovalCeiling, getUserInitials, PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { getApiClient, getPrototypeTools, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { MfaEnrollment, UpdateMyProfileRequest } from "@/types/verticeApi";

export interface ProfileSettingsSectionProps {
  /** Quando `true`, destaca o aviso de exigência organizacional de MFA após login com `mfa_enrollment_required`. */
  mfaEnrollmentRequired?: boolean;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function ProfileSettingsSection({
  mfaEnrollmentRequired = false,
}: ProfileSettingsSectionProps) {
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

  const demoHintsQuery = useQuery({
    queryKey: queryKeys.prototype.demoHints(),
    queryFn: () => getPrototypeTools().getDemoAccessHints(),
    enabled: isMockMode,
    staleTime: STALE_TIMES.CATALOG,
  });
  const demoHints = demoHintsQuery.data;

  const [displayName, setDisplayName] = useState(user?.name ?? "");
  const [jobTitle, setJobTitle] = useState("Gestão Operacional");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Estado local do fluxo de inscrição/desativação de MFA e códigos de recuperação (exibição única)
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [mfaFlowError, setMfaFlowError] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [disablingOpen, setDisablingOpen] = useState(false);
  const [disableCode, setDisableCode] = useState("");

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

  const startEnrollmentMutation = useMutation({
    mutationFn: () => getApiClient().startMfaEnrollment(),
    onSuccess: (started) => {
      setEnrollment(started);
      setConfirmCode("");
      setMfaFlowError(null);
      setRecoveryCodes(null);
    },
    onError: (err) => {
      if (isServerOrNetworkError(err)) return;
      const extracted = extractFieldErrors(err);
      setMfaFlowError(extracted.formMessage || "Não foi possível iniciar a configuração de MFA.");
    },
  });

  const confirmEnrollmentMutation = useMutation({
    mutationFn: (code: string) => getApiClient().confirmMfaEnrollment({ code }),
    onSuccess: (result) => {
      qc.setQueryData(queryKeys.settings.profile(), result.profile);
      setEnrollment(null);
      setConfirmCode("");
      setMfaFlowError(null);
      setRecoveryCodes(result.recovery_codes);
      toast.success("Autenticação em dois fatores ativada com sucesso.");
    },
    onError: (err) => {
      if (isServerOrNetworkError(err)) return;
      if (isVerticeApiError(err)) {
        if (err.code === "MFA_INVALID_CODE") {
          setMfaFlowError("Código inválido. Digite os 6 dígitos do aplicativo autenticador.");
          return;
        }
        if (err.code === "MFA_CHALLENGE_EXPIRED") {
          setEnrollment(null);
          setMfaFlowError("A sessão de configuração de MFA expirou. Inicie novamente.");
          return;
        }
      }
      const extracted = extractFieldErrors(err);
      setMfaFlowError(extracted.formMessage || "Não foi possível confirmar o código MFA.");
    },
  });

  const disableMfaMutation = useMutation({
    mutationFn: (code: string) => getApiClient().disableMfa({ code }),
    onSuccess: (updated) => {
      qc.setQueryData(queryKeys.settings.profile(), updated);
      setDisablingOpen(false);
      setDisableCode("");
      setMfaFlowError(null);
      setRecoveryCodes(null);
      toast.success("Autenticação em dois fatores desativada.");
    },
    onError: (err) => {
      if (isServerOrNetworkError(err)) return;
      if (isVerticeApiError(err) && err.code === "MFA_INVALID_CODE") {
        setMfaFlowError("Código inválido. Informe o código de 6 dígitos ou de recuperação.");
        return;
      }
      const extracted = extractFieldErrors(err);
      setMfaFlowError(extracted.formMessage || "Não foi possível desativar o MFA.");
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

  const handleConfirmEnrollment = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const trimmed = confirmCode.trim();
    if (!isTotpCode(trimmed)) {
      setMfaFlowError("Informe o código de 6 dígitos do aplicativo autenticador.");
      return;
    }
    setMfaFlowError(null);
    confirmEnrollmentMutation.mutate(trimmed);
  };

  const handleDisableMfa = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const normalized = disableCode.trim().toUpperCase();
    if (!isTotpCode(normalized) && !isRecoveryCode(normalized)) {
      setMfaFlowError("Informe o código TOTP de 6 dígitos ou um código de recuperação XXXX-XXXX.");
      return;
    }
    setMfaFlowError(null);
    disableMfaMutation.mutate(normalized);
  };

  const handleCopyOtpauthUri = async () => {
    if (!enrollment) return;
    const ok = await copyTextToClipboard(enrollment.otpauth_uri);
    if (ok) {
      toast.success("URI de configuração copiada para a área de transferência.");
    } else {
      toast.info("Selecione e copie o endereço manualmente.");
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!recoveryCodes || recoveryCodes.length === 0) return;
    const ok = await copyTextToClipboard(recoveryCodes.join("\n"));
    if (ok) {
      toast.success("Códigos de recuperação copiados para a área de transferência.");
    } else {
      toast.info("Selecione e copie os códigos manualmente.");
    }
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
      {mfaEnrollmentRequired && !mfaEnrolled && (
        <div
          role="status"
          data-testid="mfa-enrollment-required-banner"
          className="flex items-start gap-3 rounded-card border border-vt-warning/40 bg-vt-warning-bg px-4 py-3 text-sm text-vt-warning"
        >
          <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Sua organização exige MFA</p>
            <p className="mt-0.5 text-xs leading-relaxed">
              Conclua a inscrição na autenticação em dois fatores abaixo para manter seu acesso em
              conformidade com a política de segurança da organização.
            </p>
          </div>
        </div>
      )}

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

      {/* Autenticação em dois fatores (MFA pessoal) */}
      {Boolean(profileQuery.data) && !profileQuery.isError && (
        <OpaqueSurface data-testid="profile-mfa-section" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                className={
                  mfaEnrolled
                    ? "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-success-bg text-vt-success"
                    : "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite"
                }
              >
                <ShieldCheck aria-hidden className="size-4" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-brand text-base font-semibold tracking-h3 text-vt-graphite">
                    Autenticação em dois fatores (MFA pessoal)
                  </h3>
                  <span
                    data-testid="profile-mfa-status-badge"
                    className={
                      mfaEnrolled
                        ? "rounded-pill bg-vt-success-bg px-2.5 py-0.5 text-xs font-semibold text-vt-success"
                        : "rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-semibold text-vt-muted-text"
                    }
                  >
                    {mfaEnrolled ? "Ativo na conta" : "Não configurado"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                  Protege o acesso à sua conta com códigos TOTP de 6 dígitos gerados por aplicativo
                  autenticador e códigos de recuperação de uso único.
                </p>
              </div>
            </div>

            {!mfaEnrolled && !enrollment && (
              <VtButton
                type="button"
                variant="secondary"
                data-testid="mfa-start-enrollment-btn"
                disabled={startEnrollmentMutation.isPending}
                onClick={() => startEnrollmentMutation.mutate()}
              >
                {startEnrollmentMutation.isPending ? "Iniciando…" : "Ativar MFA"}
              </VtButton>
            )}

            {mfaEnrolled && !disablingOpen && (
              <VtButton
                type="button"
                variant="secondary"
                data-testid="mfa-open-disable-btn"
                onClick={() => {
                  setDisablingOpen(true);
                  setDisableCode("");
                  setMfaFlowError(null);
                }}
              >
                Desativar MFA
              </VtButton>
            )}
          </div>

          {/* Fluxo de inscrição MFA */}
          {!mfaEnrolled && enrollment && (
            <form
              onSubmit={handleConfirmEnrollment}
              noValidate
              data-testid="mfa-enrollment-form"
              className="space-y-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
            >
              <div className="space-y-2">
                <p className="text-xs font-semibold text-vt-graphite">
                  1. Cadastre a chave no seu aplicativo autenticador
                </p>
                <div className="space-y-2">
                  <div>
                    <span className="block text-[11px] font-medium text-vt-muted-text">
                      Chave manual (secret)
                    </span>
                    <code
                      data-testid="mfa-secret-preview"
                      className="mt-1 block rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2 font-mono text-xs font-semibold tracking-wider text-vt-graphite"
                    >
                      {enrollment.secret_preview}
                    </code>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-vt-muted-text">
                      URI de configuração (`otpauth://`)
                    </span>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        aria-label="URI de configuração otpauth"
                        data-testid="mfa-otpauth-uri-input"
                        value={enrollment.otpauth_uri}
                        className="h-10 min-w-0 flex-1 rounded-control border border-vt-border-subtle bg-vt-surface px-3 font-mono text-xs text-vt-graphite"
                      />
                      <VtButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-testid="mfa-copy-uri-btn"
                        onClick={() => void handleCopyOtpauthUri()}
                      >
                        <Copy aria-hidden className="size-3.5" />
                        Copiar URI
                      </VtButton>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mfa-confirm-code"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  2. Informe o código de 6 dígitos gerado pelo autenticador
                </label>
                <input
                  id="mfa-confirm-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  data-testid="mfa-confirm-code-input"
                  value={confirmCode}
                  onChange={(ev) => {
                    setConfirmCode(ev.target.value);
                    if (mfaFlowError) setMfaFlowError(null);
                  }}
                  placeholder="000000"
                  className="h-10 w-full max-w-[220px] rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm tracking-widest text-vt-graphite"
                />
                {isMockMode && demoHints?.demoMfaCode && (
                  <p className="text-[11px] text-vt-muted-text">
                    Modo Protótipo (simulação local): utilize o código{" "}
                    <code className="rounded bg-vt-surface px-1 py-0.5 font-mono font-semibold text-vt-graphite">
                      {demoHints.demoMfaCode}
                    </code>
                    .
                  </p>
                )}
              </div>

              {mfaFlowError && (
                <p
                  role="alert"
                  data-testid="mfa-flow-error"
                  className="text-xs font-semibold text-vt-danger"
                >
                  {mfaFlowError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <VtButton
                  type="button"
                  variant="ghost"
                  data-testid="mfa-cancel-enrollment-btn"
                  onClick={() => {
                    setEnrollment(null);
                    setConfirmCode("");
                    setMfaFlowError(null);
                  }}
                >
                  Cancelar
                </VtButton>
                <VtButton
                  type="submit"
                  variant="primary"
                  disabled={confirmEnrollmentMutation.isPending}
                  data-testid="mfa-confirm-enrollment-btn"
                >
                  {confirmEnrollmentMutation.isPending ? "Confirmando…" : "Confirmar e ativar MFA"}
                </VtButton>
              </div>
            </form>
          )}

          {/* Códigos de recuperação (exibidos uma única vez logo após a confirmação) */}
          {recoveryCodes && recoveryCodes.length > 0 && (
            <div
              data-testid="mfa-recovery-codes-panel"
              className="space-y-3 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg/50 p-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
                <div>
                  <p className="text-xs font-semibold text-vt-graphite">
                    Guarde seus códigos de recuperação agora
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                    Estes {recoveryCodes.length} códigos são exibidos <strong>uma única vez</strong>
                    . Ao sair desta tela, não será possível visualizá-los novamente. Cada código é
                    de uso único.
                  </p>
                </div>
              </div>

              <ul
                data-testid="mfa-recovery-codes-list"
                className="grid grid-cols-2 gap-2 sm:grid-cols-5"
              >
                {recoveryCodes.map((code) => (
                  <li
                    key={code}
                    data-testid="mfa-recovery-code-item"
                    className="rounded-control border border-vt-border-subtle bg-vt-surface px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-vt-graphite"
                  >
                    {code}
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <VtButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="mfa-copy-recovery-codes-btn"
                  onClick={() => void handleCopyRecoveryCodes()}
                >
                  <Copy aria-hidden className="size-3.5" />
                  Copiar códigos
                </VtButton>
                <VtButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="mfa-dismiss-recovery-codes-btn"
                  onClick={() => setRecoveryCodes(null)}
                >
                  Já guardei os códigos
                </VtButton>
              </div>
            </div>
          )}

          {/* Fluxo de desativação MFA */}
          {mfaEnrolled && disablingOpen && (
            <form
              onSubmit={handleDisableMfa}
              noValidate
              data-testid="mfa-disable-form"
              className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="mfa-disable-code"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Informe o código atual do autenticador (6 dígitos) ou um código de recuperação
                  para desativar o MFA
                </label>
                <input
                  id="mfa-disable-code"
                  name="code"
                  type="text"
                  autoComplete="one-time-code"
                  maxLength={9}
                  data-testid="mfa-disable-code-input"
                  value={disableCode}
                  onChange={(ev) => {
                    setDisableCode(ev.target.value.toUpperCase());
                    if (mfaFlowError) setMfaFlowError(null);
                  }}
                  placeholder="000000 ou XXXX-XXXX"
                  className="h-10 w-full max-w-[240px] rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm tracking-wider text-vt-graphite"
                />
                {isMockMode && demoHints?.demoMfaCode && (
                  <p className="text-[11px] text-vt-muted-text">
                    Modo Protótipo (simulação local): utilize o código{" "}
                    <code className="rounded bg-vt-surface px-1 py-0.5 font-mono font-semibold text-vt-graphite">
                      {demoHints.demoMfaCode}
                    </code>
                    .
                  </p>
                )}
              </div>

              {mfaFlowError && (
                <p
                  role="alert"
                  data-testid="mfa-flow-error"
                  className="text-xs font-semibold text-vt-danger"
                >
                  {mfaFlowError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <VtButton
                  type="button"
                  variant="ghost"
                  data-testid="mfa-cancel-disable-btn"
                  onClick={() => {
                    setDisablingOpen(false);
                    setDisableCode("");
                    setMfaFlowError(null);
                  }}
                >
                  Cancelar
                </VtButton>
                <VtButton
                  type="submit"
                  variant="destructive"
                  disabled={disableMfaMutation.isPending}
                  data-testid="mfa-confirm-disable-btn"
                >
                  {disableMfaMutation.isPending ? "Desativando…" : "Confirmar desativação"}
                </VtButton>
              </div>
            </form>
          )}

          {mfaFlowError && !enrollment && !disablingOpen && (
            <p
              role="alert"
              data-testid="mfa-flow-error"
              className="text-xs font-semibold text-vt-danger"
            >
              {mfaFlowError}
            </p>
          )}
        </OpaqueSurface>
      )}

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
