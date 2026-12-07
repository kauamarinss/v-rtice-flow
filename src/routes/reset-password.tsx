import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Send,
} from "lucide-react";
import { AuthCardLayout } from "@/components/vt/auth/AuthCardLayout";
import { VtButton } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { step?: "request" | "confirm"; token?: string; email?: string } => ({
    ...(search["step"] === "confirm" ? { step: "confirm" } : {}),
    ...(typeof search["token"] === "string" ? { token: search["token"] } : {}),
    ...(typeof search["email"] === "string" ? { email: search["email"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Redefinir senha — Vértice" },
      {
        name: "description",
        content: "Solicite a redefinição de senha para acesso à plataforma Vértice.",
      },
      { property: "og:title", content: "Redefinir senha — Vértice" },
      {
        property: "og:description",
        content: "Solicite a redefinição de senha para acesso à plataforma Vértice.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface PasswordStrengthChecks {
  minLength: boolean;
  hasLetter: boolean;
  hasDigit: boolean;
}

function evaluatePasswordStrength(pwd: string): PasswordStrengthChecks {
  return {
    minLength: pwd.length >= 8,
    hasLetter: /[A-Za-zÀ-ÿ]/.test(pwd),
    hasDigit: /\d/.test(pwd),
  };
}

export function ResetPasswordPage() {
  const searchParams = useRouterState({
    select: (s) => {
      const raw = s.location.search as Record<string, unknown>;
      return {
        step: raw["step"] === "confirm" ? ("confirm" as const) : ("request" as const),
        token: typeof raw["token"] === "string" ? raw["token"] : "",
        email: typeof raw["email"] === "string" ? raw["email"] : "",
      };
    },
  });

  const [step, setStep] = useState<"request" | "sent" | "confirm" | "done">(
    searchParams.step === "confirm" ? "confirm" : "request",
  );
  const [email, setEmail] = useState(searchParams.email);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(searchParams.email || null);
  const [resetToken] = useState(searchParams.token || "demo-reset-2026");

  // Etapa 2: criação e confirmação de nova senha
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<{
    newPassword?: string | undefined;
    confirmPassword?: string | undefined;
  }>({});

  const strength = evaluatePasswordStrength(newPassword);
  const isStrongEnough = strength.minLength && strength.hasLetter && strength.hasDigit;

  const handleRequestSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError("Informe seu e-mail corporativo para continuar.");
      return;
    }
    if (!EMAIL_RE.test(trimmed)) {
      setEmailError("Informe um endereço de e-mail válido (ex.: nome@empresa.com.br).");
      return;
    }
    setEmailError(null);
    setSubmittedEmail(trimmed);
    setStep("sent");
  };

  const handleConfirmSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const nextErrors: { newPassword?: string; confirmPassword?: string } = {};

    if (!newPassword) {
      nextErrors.newPassword = "Informe a nova senha para concluir a redefinição.";
    } else if (!isStrongEnough) {
      nextErrors.newPassword =
        "A nova senha deve ter no mínimo 8 caracteres, contendo letras e números.";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Confirme a nova senha.";
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "A confirmação de senha não coincide.";
    }

    if (nextErrors.newPassword || nextErrors.confirmPassword) {
      setPasswordErrors(nextErrors);
      return;
    }

    setPasswordErrors({});
    setStep("done");
  };

  return (
    <AuthCardLayout
      testId="reset-password-page"
      title={step === "confirm" || step === "done" ? "Definir nova senha" : "Redefinir senha"}
      subtitle={
        step === "confirm"
          ? "Crie uma nova senha forte para concluir a recuperação de acesso."
          : step === "done"
            ? "Sua nova senha demonstrativa foi validada com sucesso."
            : "Informe o e-mail corporativo cadastrado para visualizar o fluxo de recuperação de acesso."
      }
      honestyNotice="Simulação visual de interface — nenhum e-mail real é enviado neste Modo Protótipo (Mocks Locais). A recuperação de credenciais será homologada no backend FastAPI."
      footer={
        <Link
          to="/login"
          search={{}}
          className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite hover:text-vt-orange-deep"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Voltar para a tela de login
        </Link>
      }
    >
      {step === "sent" && submittedEmail ? (
        <div
          data-testid="reset-password-confirmation"
          className="space-y-4 rounded-inner-card border border-vt-success/30 bg-vt-success-bg/55 p-4"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-vt-success" />
            <div>
              <p className="font-brand text-sm font-bold text-vt-graphite">
                Solicitação registrada em simulação local
              </p>
              <p className="mt-1 text-xs leading-relaxed text-vt-graphite">
                Em produção, instruções temporárias de redefinição seriam encaminhadas para{" "}
                <span className="font-mono font-semibold">{submittedEmail}</span>. Nenhum envio real
                foi realizado neste protótipo.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 pt-1">
            <VtButton
              type="button"
              variant="primary"
              size="sm"
              data-testid="reset-password-proceed-step2-btn"
              onClick={() => setStep("confirm")}
              className="w-full"
            >
              <KeyRound aria-hidden className="size-3.5" />
              Continuar para definir nova senha (Etapa 2)
              <ArrowRight aria-hidden className="size-3.5" />
            </VtButton>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <VtButton
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSubmittedEmail(null);
                  setEmail("");
                  setStep("request");
                }}
              >
                Informar outro e-mail
              </VtButton>
              <Link
                to="/login"
                search={{}}
                className="inline-flex min-h-[34px] items-center justify-center rounded-[10px] px-3 text-[13px] font-semibold text-vt-orange-deep hover:bg-vt-orange-mist/60"
              >
                Voltar ao login
              </Link>
            </div>
          </div>
        </div>
      ) : step === "confirm" ? (
        <form
          onSubmit={handleConfirmSubmit}
          noValidate
          data-testid="reset-password-step2-form"
          className="space-y-4"
        >
          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5 text-xs text-vt-muted-text">
            {submittedEmail && (
              <p>
                Conta: <strong className="font-mono text-vt-graphite">{submittedEmail}</strong>
              </p>
            )}
            <p className="mt-0.5 font-mono text-[11px]">Token de validação: {resetToken}</p>
          </div>

          <div>
            <label
              htmlFor="reset-new-password"
              className="mb-1.5 block text-[13px] font-semibold text-vt-graphite"
            >
              Nova senha
            </label>
            <div className="relative">
              <Lock
                aria-hidden
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
              />
              <input
                id="reset-new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(ev) => {
                  setNewPassword(ev.target.value);
                  if (passwordErrors.newPassword) {
                    setPasswordErrors((prev) => ({ ...prev, newPassword: undefined }));
                  }
                }}
                aria-invalid={Boolean(passwordErrors.newPassword)}
                aria-describedby={
                  passwordErrors.newPassword ? "reset-new-password-error" : "reset-strength-rules"
                }
                placeholder="Mínimo 8 caracteres (letras e números)"
                className={cn(
                  "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                  passwordErrors.newPassword ? "border-vt-danger" : "border-vt-border-control",
                )}
              />
            </div>
            {passwordErrors.newPassword && (
              <p
                id="reset-new-password-error"
                role="alert"
                className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
              >
                <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                {passwordErrors.newPassword}
              </p>
            )}

            {/* Indicador objetivo de requisitos mínimos de força */}
            <ul id="reset-strength-rules" className="mt-2 space-y-1 text-[11px]">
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
          </div>

          <div>
            <label
              htmlFor="reset-confirm-password"
              className="mb-1.5 block text-[13px] font-semibold text-vt-graphite"
            >
              Confirmar nova senha
            </label>
            <div className="relative">
              <Lock
                aria-hidden
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
              />
              <input
                id="reset-confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(ev) => {
                  setConfirmPassword(ev.target.value);
                  if (passwordErrors.confirmPassword) {
                    setPasswordErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                  }
                }}
                aria-invalid={Boolean(passwordErrors.confirmPassword)}
                aria-describedby={
                  passwordErrors.confirmPassword ? "reset-confirm-password-error" : undefined
                }
                placeholder="Repita a nova senha"
                className={cn(
                  "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                  passwordErrors.confirmPassword ? "border-vt-danger" : "border-vt-border-control",
                )}
              />
            </div>
            {passwordErrors.confirmPassword && (
              <p
                id="reset-confirm-password-error"
                role="alert"
                className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
              >
                <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                {passwordErrors.confirmPassword}
              </p>
            )}
          </div>

          <VtButton
            type="submit"
            variant="primary"
            data-testid="reset-password-confirm-btn"
            className="w-full"
          >
            <KeyRound aria-hidden className="size-4" />
            <span>Salvar nova senha</span>
          </VtButton>
        </form>
      ) : step === "done" ? (
        <div
          data-testid="reset-password-success"
          className="space-y-4 rounded-inner-card border border-vt-success/30 bg-vt-success-bg/55 p-5 text-center"
        >
          <span className="mx-auto flex size-11 items-center justify-center rounded-card bg-vt-surface text-vt-success shadow-vt-xs">
            <CheckCircle2 aria-hidden className="size-5" />
          </span>
          <div className="space-y-1.5">
            <p className="font-brand text-base font-bold text-vt-graphite">
              Nova senha definida (Simulação visual)
            </p>
            <p className="text-xs leading-relaxed text-vt-muted-text">
              A etapa de redefinição foi concluída neste ambiente de protótipo. Em produção, a
              atualização criptográfica da senha ocorrerá exclusivamente no servidor FastAPI.
            </p>
          </div>
          <Link to="/login" search={{}}>
            <VtButton
              variant="primary"
              data-testid="reset-password-back-login-btn"
              className="w-full"
            >
              Ir para o login
              <ArrowRight aria-hidden className="size-4" />
            </VtButton>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleRequestSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="reset-email"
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
                id="reset-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(ev) => {
                  setEmail(ev.target.value);
                  if (emailError) setEmailError(null);
                }}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? "reset-email-error" : undefined}
                placeholder="nome@empresa.com.br"
                className={cn(
                  "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                  emailError ? "border-vt-danger" : "border-vt-border-control",
                )}
              />
            </div>
            {emailError && (
              <p
                id="reset-email-error"
                role="alert"
                className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
              >
                <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                {emailError}
              </p>
            )}
          </div>

          <VtButton
            type="submit"
            variant="primary"
            data-testid="reset-password-submit-btn"
            className="w-full"
          >
            <Send aria-hidden className="size-4" />
            <span>Enviar instruções de redefinição</span>
          </VtButton>
        </form>
      )}
    </AuthCardLayout>
  );
}
