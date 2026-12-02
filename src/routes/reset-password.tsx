import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, Mail, Send } from "lucide-react";
import { AuthCardLayout } from "@/components/vt/auth/AuthCardLayout";
import { VtButton } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/reset-password")({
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

export function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const handleSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Informe seu e-mail corporativo para continuar.");
      return;
    }
    if (!EMAIL_RE.test(trimmed)) {
      setError("Informe um endereço de e-mail válido (ex.: nome@empresa.com.br).");
      return;
    }
    setError(null);
    setSubmittedEmail(trimmed);
  };

  return (
    <AuthCardLayout
      testId="reset-password-page"
      title="Redefinir senha"
      subtitle="Informe o e-mail corporativo cadastrado para visualizar o fluxo de recuperação de acesso."
      honestyNotice="Simulação visual de interface — nenhum e-mail real é enviado neste Modo Protótipo (Mocks Locais). A recuperação de credenciais será homologada no backend FastAPI."
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite hover:text-vt-orange-deep"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Voltar para a tela de login
        </Link>
      }
    >
      {submittedEmail ? (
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
                <span className="font-mono font-semibold">{submittedEmail}</span>. Nenhum envio
                real foi realizado neste protótipo.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <VtButton
              variant="secondary"
              size="sm"
              onClick={() => {
                setSubmittedEmail(null);
                setEmail("");
              }}
            >
              Informar outro e-mail
            </VtButton>
            <Link
              to="/login"
              className="inline-flex min-h-[34px] items-center justify-center rounded-[10px] px-3 text-[13px] font-semibold text-vt-orange-deep hover:bg-vt-orange-mist/60"
            >
              Voltar ao login
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
                  if (error) setError(null);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "reset-email-error" : undefined}
                placeholder="nome@empresa.com.br"
                className={cn(
                  "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                  error ? "border-vt-danger" : "border-vt-border-control",
                )}
              />
            </div>
            {error && (
              <p
                id="reset-email-error"
                role="alert"
                className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
              >
                <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                {error}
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
