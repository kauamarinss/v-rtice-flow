import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { AuthCardLayout } from "@/components/vt/auth/AuthCardLayout";
import { SESSION_QUERY_KEY, useOptionalSession } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import { evaluatePasswordStrength, isPasswordStrong } from "@/domain/password";
import { extractFieldErrors, isServerOrNetworkError } from "@/lib/apiErrorHandler";
import {
  ORGANIZATION_SEGMENT_LABELS,
  PLATFORM_ROLE_LABELS,
  ROLE_DEMO_META,
  formatApprovalCeiling,
} from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";

export const Route = createFileRoute("/invite/$token")({
  head: () => ({
    meta: [
      { title: "Aceitar convite — Vértice" },
      {
        name: "description",
        content: "Aceite seu convite organizacional para acessar o ambiente da Vértice.",
      },
      { property: "og:title", content: "Aceitar convite — Vértice" },
      {
        property: "og:description",
        content: "Aceite seu convite organizacional para acessar o ambiente da Vértice.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InviteRouteComponent,
});

function InviteRouteComponent() {
  const { token } = Route.useParams();
  return <InviteAcceptPage token={token} />;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function InviteAcceptPage({ token }: { token: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const session = useOptionalSession();

  const {
    data: invite,
    isLoading,
    isError,
    error: inviteError,
    refetch: refetchInvite,
    isFetching: isFetchingInvite,
  } = useQuery({
    queryKey: queryKeys.team.inviteToken(token),
    queryFn: () => getApiClient().resolveInviteToken(token),
  });

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<{
    fullName?: string | undefined;
    email?: string | undefined;
    password?: string | undefined;
    confirmPassword?: string | undefined;
  }>({});

  const strength = evaluatePasswordStrength(password);
  const isStrongEnough = isPasswordStrong(password);

  const acceptInviteMutation = useMutation({
    mutationFn: (payload: { name: string; email: string; password: string }) =>
      getApiClient().acceptInvite(token, payload),
  });

  useEffect(() => {
    if (invite?.status === "valid") {
      setEmail(invite.invited_email ?? "");
    }
  }, [invite?.status, invite?.invited_email, token]);

  const handleSubmit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!invite || invite.status !== "valid") return;

    const nextErrors: typeof errors = {};

    if (fullName.trim().length < 3) {
      nextErrors.fullName = "Informe seu nome completo (mínimo 3 caracteres).";
    }
    if (!EMAIL_RE.test(email.trim())) {
      nextErrors.email = "Informe um e-mail corporativo válido.";
    }
    if (!password) {
      nextErrors.password = "Defina uma senha forte para concluir o cadastro.";
    } else if (!isStrongEnough) {
      nextErrors.password = "A senha deve ter no mínimo 8 caracteres, contendo letras e números.";
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = "Confirme sua senha.";
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = "A confirmação de senha não coincide.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    try {
      const nextSession = await acceptInviteMutation.mutateAsync({
        name: fullName.trim(),
        email: email.trim(),
        password,
      });
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
      await qc.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== SESSION_QUERY_KEY[0],
      });
      if (session) {
        await session.refreshSession();
      }
      toast.success(
        `Convite aceito em simulação local para ${invite.organization_name ?? "sua organização"}.`,
      );
      void navigate({ to: "/inbox" });
    } catch (err) {
      const extracted = extractFieldErrors(err);
      if (
        extracted.byField["password"] ||
        extracted.byField["email"] ||
        extracted.byField["name"]
      ) {
        setErrors({
          fullName: extracted.byField["name"],
          email: extracted.byField["email"],
          password: extracted.byField["password"],
        });
      } else if (!isServerOrNetworkError(err)) {
        toast.error(extracted.formMessage ?? "Não foi possível aceitar o convite.");
      }
    }
  };

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-vt-muted-text">
          <Loader2
            aria-hidden
            className="size-4 animate-spin text-vt-orange-deep motion-reduce:animate-none"
          />
          Validando convite organizacional…
        </div>
      );
    }

    if (isError) {
      return (
        <ApiErrorState
          error={inviteError}
          compact
          title="Não foi possível validar o convite"
          onRetry={() => {
            void refetchInvite();
          }}
          isRetrying={isFetchingInvite}
          testId="invite-error-state"
        />
      );
    }

    if (!invite || invite.status === "invalid") {
      return (
        <div
          data-testid="invite-state-invalid"
          className="space-y-4 rounded-inner-card border border-vt-danger/30 bg-vt-danger-bg/55 p-5 text-center"
        >
          <span className="mx-auto flex size-11 items-center justify-center rounded-card bg-vt-surface text-vt-danger shadow-vt-xs">
            <ShieldAlert aria-hidden className="size-5" />
          </span>
          <div className="space-y-1.5">
            <h2 className="font-brand text-base font-bold text-vt-graphite">Convite inválido</h2>
            <p className="text-xs leading-relaxed text-vt-muted-text">
              Não encontramos nenhum convite organizacional correspondente ao token{" "}
              <code className="rounded bg-vt-surface px-1.5 py-0.5 font-mono text-[11px] text-vt-graphite">
                {token}
              </code>
              . Verifique se o link foi copiado por completo ou peça um novo convite ao
              administrador da sua empresa.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <VtButton asChild variant="primary" size="sm">
              <Link to="/login" search={{}}>
                Ir para o login
              </Link>
            </VtButton>
          </div>
        </div>
      );
    }

    if (invite.status === "expired") {
      return (
        <div
          data-testid="invite-state-expired"
          className="space-y-4 rounded-inner-card border border-vt-warning/35 bg-vt-warning-bg/65 p-5 text-center"
        >
          <span className="mx-auto flex size-11 items-center justify-center rounded-card bg-vt-surface text-vt-warning shadow-vt-xs">
            <Clock aria-hidden className="size-5" />
          </span>
          <div className="space-y-1.5">
            <h2 className="font-brand text-base font-bold text-vt-graphite">Convite expirado</h2>
            <p className="text-xs leading-relaxed text-vt-muted-text">
              O link de convite{" "}
              <code className="rounded bg-vt-surface px-1.5 py-0.5 font-mono text-[11px] text-vt-graphite">
                {token}
              </code>{" "}
              expirou ou foi revogado. Solicite um novo convite na tela de{" "}
              <strong className="font-semibold text-vt-graphite">Equipe e permissões</strong> ao
              administrador da organização.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <VtButton asChild variant="primary" size="sm">
              <Link to="/login" search={{}}>
                Ir para o login
              </Link>
            </VtButton>
          </div>
        </div>
      );
    }

    if (invite.status === "used") {
      return (
        <div
          data-testid="invite-state-used"
          className="space-y-4 rounded-inner-card border border-vt-info/30 bg-vt-info-bg/65 p-5 text-center"
        >
          <span className="mx-auto flex size-11 items-center justify-center rounded-card bg-vt-surface text-vt-info shadow-vt-xs">
            <CheckCircle2 aria-hidden className="size-5" />
          </span>
          <div className="space-y-1.5">
            <h2 className="font-brand text-base font-bold text-vt-graphite">Convite já aceito</h2>
            <p className="text-xs leading-relaxed text-vt-muted-text">
              Este convite (
              <code className="rounded bg-vt-surface px-1.5 py-0.5 font-mono text-[11px] text-vt-graphite">
                {token}
              </code>
              ) já foi utilizado anteriormente. Entre na plataforma com seu e-mail corporativo e
              senha cadastrada.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <VtButton asChild variant="primary" size="sm">
              <Link to="/login" search={{}}>
                Acessar tela de login
              </Link>
            </VtButton>
          </div>
        </div>
      );
    }

    const assignedRole = invite.role ?? "manager";
    const roleLabel = invite.role_name ?? PLATFORM_ROLE_LABELS[assignedRole];
    const ceilingCents =
      invite.approval_ceiling_cents !== undefined
        ? invite.approval_ceiling_cents
        : ROLE_DEMO_META[assignedRole].approvalCeilingCents;
    const segmentLabel = invite.segment ? ORGANIZATION_SEGMENT_LABELS[invite.segment] : "Varejo";

    return (
      <>
        {/* Resumo do convite (100% opaco interno concêntrico 14px) */}
        <div
          data-testid="invite-org-summary"
          className="mb-5 space-y-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface text-vt-graphite shadow-vt-xs">
                <Building2 aria-hidden className="size-4" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                  Organização convidante
                </p>
                <p className="font-brand text-sm font-bold text-vt-graphite">
                  {invite.organization_name}
                </p>
              </div>
            </div>
            <span className="rounded-pill border border-vt-border-subtle bg-vt-surface px-2 py-0.5 text-[11px] font-medium text-vt-muted-text">
              {segmentLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite">
              <ShieldCheck aria-hidden className="size-3.5 text-vt-orange-deep" />
              Papel atribuído:{" "}
              <span data-testid="invite-assigned-role" className="text-vt-orange-deep">
                {roleLabel}
              </span>
            </span>
            <span className="vt-num text-[11px] text-vt-muted-text">
              Alçada: {formatApprovalCeiling(ceilingCents)}
            </span>
          </div>

          <p className="font-mono text-[11px] text-vt-muted-text">
            Token: <span data-testid="invite-token-value">{token}</span>
          </p>
        </div>

        <form onSubmit={(ev) => void handleSubmit(ev)} noValidate className="space-y-3.5">
          <div>
            <label
              htmlFor="invite-name"
              className="mb-1.5 block text-[13px] font-semibold text-vt-graphite"
            >
              Nome completo
            </label>
            <div className="relative">
              <User
                aria-hidden
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
              />
              <input
                id="invite-name"
                name="fullName"
                type="text"
                value={fullName}
                onChange={(ev) => {
                  setFullName(ev.target.value);
                  if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
                }}
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? "invite-name-error" : undefined}
                placeholder={
                  invite.invited_name ? `Ex.: ${invite.invited_name}` : "Ex.: Camila Nogueira"
                }
                className={cn(
                  "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                  errors.fullName ? "border-vt-danger" : "border-vt-border-control",
                )}
              />
            </div>
            {errors.fullName && (
              <p
                id="invite-name-error"
                role="alert"
                className="mt-1 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
              >
                <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                {errors.fullName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="invite-email"
              className="mb-1.5 block text-[13px] font-semibold text-vt-graphite"
            >
              E-mail corporativo
            </label>
            <div className="relative">
              <Mail
                aria-hidden
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
              />
              <input
                id="invite-email"
                name="email"
                type="email"
                value={email}
                onChange={(ev) => {
                  setEmail(ev.target.value);
                  if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                }}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "invite-email-error" : undefined}
                className={cn(
                  "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                  errors.email ? "border-vt-danger" : "border-vt-border-control",
                )}
              />
            </div>
            {errors.email && (
              <p
                id="invite-email-error"
                role="alert"
                className="mt-1 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
              >
                <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                {errors.email}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="invite-password"
                className="mb-1.5 block text-[13px] font-semibold text-vt-graphite"
              >
                Criar senha
              </label>
              <div className="relative">
                <Lock
                  aria-hidden
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
                />
                <input
                  id="invite-password"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(ev) => {
                    setPassword(ev.target.value);
                    if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password ? "invite-password-error" : "invite-strength-rules"
                  }
                  placeholder="Mín. 8 caracteres (letras e números)"
                  className={cn(
                    "h-10 w-full rounded-control border bg-vt-surface pl-9 pr-3 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                    errors.password ? "border-vt-danger" : "border-vt-border-control",
                  )}
                />
              </div>
              {errors.password && (
                <p
                  id="invite-password-error"
                  role="alert"
                  className="mt-1 flex items-center gap-1 text-xs font-medium text-vt-danger"
                >
                  <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                  {errors.password}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="invite-confirm-password"
                className="mb-1.5 block text-[13px] font-semibold text-vt-graphite"
              >
                Confirmar senha
              </label>
              <div className="relative">
                <Lock
                  aria-hidden
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
                />
                <input
                  id="invite-confirm-password"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(ev) => {
                    setConfirmPassword(ev.target.value);
                    if (errors.confirmPassword) {
                      setErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={
                    errors.confirmPassword ? "invite-confirm-password-error" : undefined
                  }
                  placeholder="Repita a senha"
                  className={cn(
                    "h-10 w-full rounded-control border bg-vt-surface pl-9 pr-3 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                    errors.confirmPassword ? "border-vt-danger" : "border-vt-border-control",
                  )}
                />
              </div>
              {errors.confirmPassword && (
                <p
                  id="invite-confirm-password-error"
                  role="alert"
                  className="mt-1 flex items-center gap-1 text-xs font-medium text-vt-danger"
                >
                  <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                  {errors.confirmPassword}
                </p>
              )}
            </div>
          </div>

          {/* Indicador objetivo de requisitos mínimos de força */}
          <ul id="invite-strength-rules" className="space-y-1 text-[11px]">
            <li
              className={cn(
                "flex items-center gap-1.5",
                strength.minLength ? "font-medium text-vt-success" : "text-vt-muted-text",
              )}
            >
              <Check aria-hidden className="size-3" />
              Pelo menos 8 caracteres
            </li>
            <li
              className={cn(
                "flex items-center gap-1.5",
                strength.hasLetter ? "font-medium text-vt-success" : "text-vt-muted-text",
              )}
            >
              <Check aria-hidden className="size-3" />
              Ao menos 1 letra
            </li>
            <li
              className={cn(
                "flex items-center gap-1.5",
                strength.hasDigit ? "font-medium text-vt-success" : "text-vt-muted-text",
              )}
            >
              <Check aria-hidden className="size-3" />
              Ao menos 1 número
            </li>
          </ul>

          <VtButton
            type="submit"
            variant="primary"
            disabled={acceptInviteMutation.isPending}
            data-testid="invite-submit-btn"
            className="mt-1 w-full"
          >
            <span>
              {acceptInviteMutation.isPending ? "Configurando acesso…" : "Aceitar convite e entrar"}
            </span>
            <ArrowRight aria-hidden className="size-4" />
          </VtButton>
        </form>
      </>
    );
  };

  return (
    <AuthCardLayout
      testId="invite-page"
      title="Aceitar convite organizacional"
      subtitle="Conclua seus dados para entrar no ambiente da organização convidante."
      honestyNotice="Aceite de convite simulado localmente — validação de token assinado e provisionamento de credenciais ocorrerão no backend FastAPI."
      footer={
        <Link
          to="/login"
          search={{}}
          className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite hover:text-vt-orange-deep"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Já possui conta? Ir para o login
        </Link>
      }
    >
      {renderContent()}
    </AuthCardLayout>
  );
}
