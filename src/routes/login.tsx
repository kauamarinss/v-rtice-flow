import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowRight, Lock, Mail, ShieldCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { AuthCardLayout } from "@/components/vt/auth/AuthCardLayout";
import { VtButton } from "@/components/vt/surfaces";
import { useOptionalSession } from "@/components/vt/session";
import { getApiClient } from "@/services/apiClient";
import {
  ROLE_DEMO_META,
  formatApprovalCeiling,
} from "@/lib/tenant";
import { cn } from "@/lib/utils";
import type { PlatformRole } from "@/types/verticeApi";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Entrar — Vértice" },
      {
        name: "description",
        content: "Acesso à plataforma corporativa de automações híbridas Vértice.",
      },
      { property: "og:title", content: "Entrar — Vértice" },
      {
        property: "og:description",
        content: "Acesso à plataforma corporativa de automações híbridas Vértice.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginPage,
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const QUICK_LOGIN_ROLES: readonly PlatformRole[] = [
  "org_admin",
  "manager",
  "operator",
  "super_admin",
];

export function LoginPage() {
  const navigate = useNavigate();
  const session = useOptionalSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string | undefined; password?: string | undefined }>({});
  const [submitting, setSubmitting] = useState(false);

  const performLogin = async (targetEmail: string, roleLabel?: string) => {
    setSubmitting(true);
    try {
      if (session) {
        await session.login(targetEmail);
      } else {
        await getApiClient().loginDemo(targetEmail);
      }
      toast.success(
        roleLabel
          ? `Sessão visual iniciada como ${roleLabel} (Mocks Locais).`
          : "Sessão visual restaurada (Mocks Locais).",
      );
      void navigate({ to: "/inbox" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Não foi possível entrar na plataforma.";
      setErrors({ email: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const nextErrors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = "Informe seu e-mail corporativo.";
    } else if (!EMAIL_RE.test(trimmedEmail)) {
      nextErrors.email = "Informe um endereço de e-mail válido (ex.: nome@empresa.com.br).";
    }

    if (!password.trim()) {
      nextErrors.password = "Informe sua senha para continuar.";
    } else if (password.trim().length < 4) {
      nextErrors.password = "A senha demonstrativa deve ter pelo menos 4 caracteres.";
    }

    if (nextErrors.email || nextErrors.password) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    void performLogin(trimmedEmail);
  };

  const handleQuickProfile = (role: PlatformRole) => {
    const meta = ROLE_DEMO_META[role];
    setErrors({});
    setEmail(meta.demoEmail);
    setPassword("demo-vertice");
    void performLogin(meta.demoEmail, meta.label);
  };

  return (
    <AuthCardLayout
      testId="login-page"
      title="Acessar a Vértice"
      subtitle="Entre com seu e-mail corporativo ou selecione um perfil demonstrativo para explorar a operação multi-tenant."
      honestyNotice="Autenticação simulada localmente — login e controle de acesso reais serão homologados no backend FastAPI."
      footer={
        <span>
          Recebeu um convite organizacional?{" "}
          <Link
            to="/invite/$token"
            params={{ token: "demo-token" }}
            className="font-semibold text-vt-orange-deep hover:underline"
          >
            Visualizar aceite de convite
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="login-email"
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
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(ev) => {
                setEmail(ev.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
              }}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "login-email-error" : undefined}
              placeholder="nome@empresa.com.br"
              className={cn(
                "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                errors.email ? "border-vt-danger" : "border-vt-border-control",
              )}
            />
          </div>
          {errors.email && (
            <p
              id="login-email-error"
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
            >
              <AlertCircle aria-hidden className="size-3.5 shrink-0" />
              {errors.email}
            </p>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="login-password"
              className="text-[13px] font-semibold text-vt-graphite"
            >
              Senha
            </label>
            <Link
              to="/reset-password"
              className="text-xs font-semibold text-vt-orange-deep hover:underline"
            >
              Esqueci minha senha
            </Link>
          </div>
          <div className="relative">
            <Lock
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
            />
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(ev) => {
                setPassword(ev.target.value);
                if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
              }}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "login-password-error" : undefined}
              placeholder="Digite sua senha"
              className={cn(
                "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                errors.password ? "border-vt-danger" : "border-vt-border-control",
              )}
            />
          </div>
          {errors.password && (
            <p
              id="login-password-error"
              role="alert"
              className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
            >
              <AlertCircle aria-hidden className="size-3.5 shrink-0" />
              {errors.password}
            </p>
          )}
        </div>

        <VtButton
          type="submit"
          variant="primary"
          disabled={submitting}
          data-testid="login-submit-btn"
          className="w-full"
        >
          <span>{submitting ? "Entrando…" : "Entrar na plataforma"}</span>
          <ArrowRight aria-hidden className="size-4" />
        </VtButton>
      </form>

      {/* Seletor rápido de perfil demonstrativo (1 clique) */}
      <div className="mt-6 border-t border-vt-border-subtle pt-5">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
            <UserCheck aria-hidden className="size-3.5" />
            Acesso rápido demonstrativo
          </p>
          <span className="text-[11px] text-vt-muted-text">1 clique · Simulação visual</span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {QUICK_LOGIN_ROLES.map((role) => {
            const meta = ROLE_DEMO_META[role];
            return (
              <button
                key={role}
                type="button"
                disabled={submitting}
                data-testid={`quick-login-${role}`}
                onClick={() => handleQuickProfile(role)}
                className="flex flex-col items-start rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2.5 text-left transition-colors hover:border-vt-border-control hover:bg-vt-surface-hover active:scale-[0.985]"
              >
                <span className="flex w-full items-center justify-between gap-1 text-[13px] font-semibold text-vt-graphite">
                  <span>{meta.label}</span>
                  <ShieldCheck aria-hidden className="size-3.5 text-vt-muted-text" />
                </span>
                <span className="vt-num mt-0.5 text-[11px] text-vt-muted-text">
                  Alçada: {formatApprovalCeiling(meta.approvalCeilingCents)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </AuthCardLayout>
  );
}
