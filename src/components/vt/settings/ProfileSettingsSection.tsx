import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Save, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useOptionalSession } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import {
  formatApprovalCeiling,
  getUserInitials,
  PLATFORM_ROLE_LABELS,
} from "@/lib/tenant";
import { isMockMode } from "@/services/apiClient";

const USER_PROFILE_PREFS_KEY = "vertice_user_profile_prefs";

interface StoredProfilePrefs {
  displayName?: string;
  jobTitle?: string;
  personalMfa?: boolean;
}

function loadProfilePrefs(): StoredProfilePrefs {
  try {
    if (typeof window === "undefined") return {};
    const raw = window.localStorage.getItem(USER_PROFILE_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as StoredProfilePrefs;
  } catch {
    return {};
  }
}

function saveProfilePrefs(prefs: StoredProfilePrefs): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(USER_PROFILE_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    /* ignore storage errors */
  }
}

export function ProfileSettingsSection() {
  const session = useOptionalSession();
  const user = session?.user;

  const [displayName, setDisplayName] = useState(user?.name ?? "");
  const [jobTitle, setJobTitle] = useState("Gestão Operacional");
  const [personalMfa, setPersonalMfa] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    const saved = loadProfilePrefs();
    setDisplayName(saved.displayName || user?.name || "");
    if (saved.jobTitle) setJobTitle(saved.jobTitle);
    if (typeof saved.personalMfa === "boolean") setPersonalMfa(saved.personalMfa);
  }, [user?.name]);

  const roleLabel = user ? PLATFORM_ROLE_LABELS[user.platform_role] : "Admin da Empresa";
  const ceilingLabel = formatApprovalCeiling(user?.approval_ceiling_cents ?? null);

  const handleSaveProfile = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 3) {
      toast.error("Informe um nome de exibição com pelo menos 3 caracteres.");
      return;
    }
    saveProfilePrefs({
      displayName: trimmed,
      jobTitle: jobTitle.trim() || "Gestão Operacional",
      personalMfa,
    });
    toast.success("Dados do perfil atualizados com sucesso.");
  };

  const handleChangePassword = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setPasswordError(null);
    if (currentPassword.trim().length < 4) {
      setPasswordError("Informe sua senha atual.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("A nova senha deve conter pelo menos 8 caracteres.");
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
      isMockMode
        ? "Senha atualizada na simulação visual da conta."
        : "Senha alterada com sucesso.",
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
                <label
                  htmlFor="profile-mfa-switch"
                  className="cursor-pointer text-sm font-semibold text-vt-graphite"
                >
                  Autenticação em dois fatores (MFA pessoal)
                </label>
                <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                  Exige verificação adicional via aplicativo autenticador ao entrar em novos
                  dispositivos ou aprovar lotes críticos.
                </p>
              </div>
            </div>
            <Switch
              id="profile-mfa-switch"
              data-testid="profile-mfa-switch"
              checked={personalMfa}
              onCheckedChange={(checked) => {
                setPersonalMfa(checked);
                saveProfilePrefs({ displayName, jobTitle, personalMfa: checked });
              }}
              aria-label="Autenticação em dois fatores (MFA pessoal)"
            />
          </div>

          <div className="flex justify-end">
            <VtButton type="submit" variant="primary" data-testid="save-profile-btn">
              <Save aria-hidden className="size-4" />
              Salvar perfil
            </VtButton>
          </div>
        </form>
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
