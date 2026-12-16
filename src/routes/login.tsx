import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  FlaskConical,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { AuthCardLayout } from "@/components/vt/auth/AuthCardLayout";
import { CeoAccessModal } from "@/components/vt/CeoAccessModal";
import { VtButton } from "@/components/vt/surfaces";
import { useOptionalSession } from "@/components/vt/session";
import { extractFieldErrors, isVerticeApiError } from "@/lib/apiErrorHandler";
import { ROLE_DEMO_META, formatApprovalCeiling } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, getPrototypeTools, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { PlatformRole } from "@/types/verticeApi";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string; reason?: string } => ({
    ...(typeof search["redirect"] === "string" && search["redirect"].startsWith("/")
      ? { redirect: search["redirect"] }
      : {}),
    ...(typeof search["reason"] === "string" ? { reason: search["reason"] } : {}),
  }),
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
  component: LoginRoute,
});

function LoginRoute() {
  return <LoginPage />;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CLIENT_DEMO_ROLES: readonly PlatformRole[] = ["org_admin", "manager", "operator"];

function resolveSafeRedirect(raw: string | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/login")) {
    return "/inbox";
  }
  return raw;
}

function formatAccountLockedMessage(retryAfterSeconds?: number): string {
  if (
    typeof retryAfterSeconds === "number" &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
  ) {
    if (retryAfterSeconds >= 60) {
      const minutes = Math.ceil(retryAfterSeconds / 60);
      return `Conta temporariamente bloqueada por excesso de tentativas. Tente novamente em ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`;
    }
    return `Conta temporariamente bloqueada por excesso de tentativas. Tente novamente em ${Math.ceil(retryAfterSeconds)} s.`;
  }
  return "Conta temporariamente bloqueada por excesso de tentativas. Tente novamente mais tarde.";
}

export function LoginPage() {
  const navigate = useNavigate();
  const session = useOptionalSession();
  const { searchRedirect, searchReason } = useRouterState({
    select: (s) => {
      const searchObj = s.location.search as Record<string, unknown>;
      return {
        searchRedirect:
          typeof searchObj["redirect"] === "string" ? searchObj["redirect"] : undefined,
        searchReason: typeof searchObj["reason"] === "string" ? searchObj["reason"] : undefined,
      };
    },
  });

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{
    email?: string | undefined;
    password?: string | undefined;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [ceoModalOpen, setCeoModalOpen] = useState(false);

  const demoHintsQuery = useQuery({
    queryKey: queryKeys.prototype.demoHints(),
    queryFn: () => getPrototypeTools().getDemoAccessHints(),
    enabled: isMockMode,
    staleTime: STALE_TIMES.CATALOG,
  });
  const ceoHints = demoHintsQuery.data;

  const destination = resolveSafeRedirect(searchRedirect);

  const performLogin = async (targetEmail: string, targetPassword: string) => {
    setSubmitting(true);
    try {
      const normalized = targetEmail.trim().toLowerCase();
      const hints = isMockMode
        ? (ceoHints ?? (await getPrototypeTools().getDemoAccessHints()))
        : null;
      if (isMockMode && hints && normalized === hints.ceoEmail.toLowerCase()) {
        try {
          if (session) {
            await session.unlockCeoTestMode(targetPassword.trim());
          } else {
            await getPrototypeTools().unlockCeoTestMode(targetPassword.trim());
          }
        } catch (err) {
          setErrors({
            password:
              err instanceof Error
                ? err.message
                : "Senha demonstrativa do CEO inválida no ambiente de teste.",
          });
          return;
        }
        toast.success(`Bem-vindo, ${hints.ceoName} — Fundador & CEO · Vértice.`);
        void navigate({ to: destination === "/inbox" ? "/admin" : destination });
        return;
      }

      if (session) {
        await session.login(normalized, targetPassword);
      } else {
        await getApiClient().login(normalized, targetPassword);
      }
      toast.success(
        isMockMode
          ? "Sessão visual restaurada (Mocks Locais)."
          : "Autenticação concluída com sucesso.",
      );
      void navigate({ to: destination });
    } catch (err) {
      if (isVerticeApiError(err)) {
        if (err.code === "INVALID_CREDENTIALS") {
          setErrors({ password: "E-mail ou senha incorretos." });
          return;
        }
        if (err.code === "ACCOUNT_LOCKED") {
          setErrors({ password: formatAccountLockedMessage(err.details?.retry_after_seconds) });
          return;
        }
        if (err.code === "RATE_LIMITED") {
          const retryAfter = err.details?.retry_after_seconds;
          const rateMsg =
            typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter > 0
              ? `Muitas tentativas em sequência. Tente novamente em ${Math.ceil(retryAfter)} s.`
              : "Muitas tentativas em sequência. Tente novamente em instantes.";
          setErrors({ password: rateMsg });
          return;
        }
      }
      const extracted = extractFieldErrors(err);
      if (extracted.byField["email"] || extracted.byField["password"]) {
        setErrors({
          email: extracted.byField["email"],
          password: extracted.byField["password"],
        });
      } else {
        setErrors({ email: extracted.formMessage || "Não foi possível entrar na plataforma." });
      }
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
    }

    if (nextErrors.email || nextErrors.password) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    void performLogin(trimmedEmail, password);
  };

  return (
    <>
      <AuthCardLayout
        testId="login-page"
        title="Acessar a Vértice"
        subtitle="Entre com seu e-mail corporativo e senha para acessar o ambiente da sua organização."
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
        {searchReason === "session_expired" && (
          <div
            role="status"
            data-testid="login-session-expired-banner"
            className="mb-4 flex items-start gap-2 rounded-control border border-vt-warning/40 bg-vt-warning-bg px-3.5 py-2.5 text-xs font-medium text-vt-warning"
          >
            <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>Sua sessão expirou. Entre novamente para retomar o trabalho de onde parou.</span>
          </div>
        )}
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

        {/* Seção de ambiente de teste — Acesso executivo CEO protegido por senha */}
        {isMockMode && (
          <div className="mt-6 space-y-3 border-t border-vt-border-subtle pt-5">
            <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-graphite">
                    <ShieldCheck aria-hidden className="size-3.5 text-vt-orange-deep" />
                    {ceoHints?.ceoName ?? "Fundador & CEO"} · Fundador &amp; CEO · Vértice
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-vt-muted-text">
                    Para acessar o Painel Executivo Vértice e o modo de avaliação multi-perfil,
                    autentique-se com a senha demonstrativa de CEO
                    {ceoHints ? (
                      <>
                        {" "}
                        (
                        <code className="rounded bg-vt-surface px-1 py-0.5 font-mono font-semibold text-vt-graphite">
                          {ceoHints.ceoPasscode}
                        </code>
                        )
                      </>
                    ) : null}
                    .
                  </p>
                </div>
              </div>
              <VtButton
                type="button"
                variant="secondary"
                size="sm"
                data-testid="login-ceo-access-btn"
                onClick={() => setCeoModalOpen(true)}
                className="mt-3 w-full"
              >
                <KeyRound aria-hidden className="size-3.5" />
                Acesso de teste (CEO · Kauã Marins)
              </VtButton>
            </div>

            {/* Referência informativa de contas corporativas de demonstração */}
            <div
              data-testid="login-demo-accounts-reference"
              className="rounded-inner-card border border-dashed border-vt-border bg-vt-surface-subtle/60 px-3.5 py-2.5 text-[11px] text-vt-muted-text"
            >
              <p className="mb-1.5 inline-flex items-center gap-1 font-semibold text-vt-graphite">
                <FlaskConical aria-hidden className="size-3 text-vt-warning" />
                Contas corporativas de referência (use no formulário acima)
              </p>
              {ceoHints?.demoUserPassword && (
                <p
                  data-testid="login-demo-password-hint"
                  className="mb-2 text-[11px] text-vt-muted-text"
                >
                  Senha demonstrativa única:{" "}
                  <code className="rounded bg-vt-surface px-1 py-0.5 font-mono font-semibold text-vt-graphite">
                    {ceoHints.demoUserPassword}
                  </code>
                </p>
              )}
              <ul className="space-y-1">
                {CLIENT_DEMO_ROLES.map((role) => {
                  const meta = ROLE_DEMO_META[role];
                  return (
                    <li
                      key={role}
                      data-testid={`demo-account-hint-${role}`}
                      className="flex flex-wrap items-center justify-between gap-1"
                    >
                      <span>
                        <strong className="font-semibold text-vt-graphite">{meta.label}</strong> ·{" "}
                        <code className="font-mono text-[10.5px]">{meta.demoEmail}</code>
                      </span>
                      <span className="vt-num text-[10.5px]">
                        Alçada: {formatApprovalCeiling(meta.approvalCeilingCents)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}
      </AuthCardLayout>

      <CeoAccessModal
        open={ceoModalOpen}
        onOpenChange={setCeoModalOpen}
        onUnlocked={() => {
          void navigate({ to: destination === "/inbox" ? "/admin" : destination });
        }}
      />
    </>
  );
}
