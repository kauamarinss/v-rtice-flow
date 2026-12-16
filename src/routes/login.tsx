import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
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
import { isRecoveryCode, isTotpCode } from "@/domain/mfa";
import {
  extractEmailDomain,
  getSsoCallbackErrorMessage,
  isValidHttpsUrl,
  resolveSafeAuthRedirect,
} from "@/domain/sso";
import { extractFieldErrors, isVerticeApiError } from "@/lib/apiErrorHandler";
import { SSO_PROVIDER_LABELS } from "@/lib/team";
import { ROLE_DEMO_META, formatApprovalCeiling } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, getPrototypeTools, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { PlatformRole, SsoDiscoveryResult } from "@/types/verticeApi";

export const Route = createFileRoute("/login")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { redirect?: string; reason?: string; sso?: string; sso_error?: string } => ({
    ...(typeof search["redirect"] === "string" && search["redirect"].startsWith("/")
      ? { redirect: search["redirect"] }
      : {}),
    ...(typeof search["reason"] === "string" ? { reason: search["reason"] } : {}),
    ...(typeof search["sso"] === "string" ? { sso: search["sso"] } : {}),
    ...(typeof search["sso_error"] === "string" ? { sso_error: search["sso_error"] } : {}),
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
  const queryClient = useQueryClient();
  const session = useOptionalSession();
  const { searchRedirect, searchReason, searchSso, searchSsoError } = useRouterState({
    select: (s) => {
      const searchObj = s.location.search as Record<string, unknown>;
      return {
        searchRedirect:
          typeof searchObj["redirect"] === "string" ? searchObj["redirect"] : undefined,
        searchReason: typeof searchObj["reason"] === "string" ? searchObj["reason"] : undefined,
        searchSso: typeof searchObj["sso"] === "string" ? searchObj["sso"] : undefined,
        searchSsoError:
          typeof searchObj["sso_error"] === "string" ? searchObj["sso_error"] : undefined,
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
  const [ssoDiscovery, setSsoDiscovery] = useState<{
    domain: string;
    result: SsoDiscoveryResult;
  } | null>(null);
  const [ssoDiscovering, setSsoDiscovering] = useState(false);
  const [ssoStarting, setSsoStarting] = useState(false);
  const [ssoCompleting, setSsoCompleting] = useState(false);
  const [ssoError, setSsoError] = useState<string | null>(null);
  const discoveryReqIdRef = useRef(0);
  const [mfaChallenge, setMfaChallenge] = useState<{
    challenge_id: string;
    expires_at: string;
    email: string;
  } | null>(null);
  const [mfaMode, setMfaMode] = useState<"totp" | "recovery">("totp");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  const demoHintsQuery = useQuery({
    queryKey: queryKeys.prototype.demoHints(),
    queryFn: () => getPrototypeTools().getDemoAccessHints(),
    enabled: isMockMode,
    staleTime: STALE_TIMES.CATALOG,
  });
  const ceoHints = demoHintsQuery.data;

  const destination = resolveSafeAuthRedirect(searchRedirect);

  const activeSsoProvider =
    ssoDiscovery?.result.sso_enabled &&
    ssoDiscovery.result.provider &&
    ssoDiscovery.result.provider !== "none"
      ? ssoDiscovery.result.provider
      : null;
  const activeSsoOrgName = ssoDiscovery?.result.organization_name;
  const effectiveSsoError =
    ssoError ?? (searchSsoError ? getSsoCallbackErrorMessage(searchSsoError) : null);

  useEffect(() => {
    if (searchSso !== "success") return;

    let cancelled = false;
    setSsoCompleting(true);
    setSsoError(null);

    const completeSsoCallback = async () => {
      try {
        const api = getApiClient();
        const nextSession = await queryClient.fetchQuery({
          queryKey: queryKeys.session.all(),
          queryFn: () => api.getSession(),
          staleTime: 0,
        });
        if (cancelled) return;

        if (!nextSession.authenticated) {
          setSsoError(
            "Não foi possível confirmar a sessão SSO. Tente entrar novamente com seu provedor.",
          );
          return;
        }

        await queryClient.invalidateQueries({
          predicate: (query) => query.queryKey[0] !== queryKeys.session.all()[0],
        });
        if (cancelled) return;

        toast.success(
          api.isMockMode
            ? "Autenticação SSO concluída (Mocks Locais)."
            : "Autenticação SSO concluída com sucesso.",
        );
        void navigate({ to: resolveSafeAuthRedirect(searchRedirect), replace: true });
      } catch (err) {
        if (cancelled) return;
        const extracted = extractFieldErrors(err);
        setSsoError(
          extracted.formMessage || "Não foi possível validar sua sessão SSO. Tente novamente.",
        );
      } finally {
        if (!cancelled) {
          setSsoCompleting(false);
        }
      }
    };

    void completeSsoCallback();

    return () => {
      cancelled = true;
    };
  }, [searchSso, searchRedirect, queryClient, navigate]);

  const runSsoDiscovery = async (rawEmail: string) => {
    const trimmed = rawEmail.trim();
    const domain = extractEmailDomain(trimmed);
    if (!domain) {
      discoveryReqIdRef.current += 1;
      setSsoDiscovery(null);
      setSsoDiscovering(false);
      return;
    }

    if (ssoDiscovery && ssoDiscovery.domain === domain) {
      return;
    }

    const reqId = discoveryReqIdRef.current + 1;
    discoveryReqIdRef.current = reqId;
    setSsoDiscovering(true);
    try {
      const result = await getApiClient().discoverSso({ email: trimmed });
      if (discoveryReqIdRef.current !== reqId) return;
      setSsoDiscovery({ domain, result });
    } catch {
      if (discoveryReqIdRef.current !== reqId) return;
      setSsoDiscovery(null);
    } finally {
      if (discoveryReqIdRef.current === reqId) {
        setSsoDiscovering(false);
      }
    }
  };

  const handleStartSso = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      setErrors((prev) => ({
        ...prev,
        email: "Informe um endereço de e-mail válido (ex.: nome@empresa.com.br).",
      }));
      return;
    }

    setSsoError(null);
    setSsoStarting(true);
    try {
      const api = getApiClient();
      const result = await api.startSso({
        email: trimmedEmail,
        redirect: destination,
      });

      if (!api.isMockMode) {
        if (!isValidHttpsUrl(result.authorization_url)) {
          const msg = "URL de autorização SSO inválida: somente endereços HTTPS são permitidos.";
          setSsoError(msg);
          toast.error(msg);
          return;
        }
        window.location.assign(result.authorization_url);
        return;
      }

      try {
        const parsed = new URL(result.authorization_url, window.location.origin);
        if (parsed.pathname === "/login") {
          const nextSso = parsed.searchParams.get("sso") ?? undefined;
          const nextSsoError = parsed.searchParams.get("sso_error") ?? undefined;
          const nextRedirect = parsed.searchParams.get("redirect") ?? undefined;
          void navigate({
            to: "/login",
            search: {
              ...(nextRedirect ? { redirect: nextRedirect } : {}),
              ...(nextSso ? { sso: nextSso } : {}),
              ...(nextSsoError ? { sso_error: nextSsoError } : {}),
            },
            replace: true,
          });
          return;
        }
      } catch {
        // Fallback abaixo
      }

      void navigate({ href: result.authorization_url });
    } catch (err) {
      if (
        isVerticeApiError(err) &&
        (err.code === "SSO_DOMAIN_NOT_ALLOWED" ||
          err.code === "SSO_ASSERTION_INVALID" ||
          err.code === "SSO_USER_NOT_PROVISIONED")
      ) {
        setSsoError(getSsoCallbackErrorMessage(err.code));
        return;
      }
      const extracted = extractFieldErrors(err);
      setSsoError(
        extracted.formMessage || "Não foi possível iniciar a autenticação via SSO corporativo.",
      );
    } finally {
      setSsoStarting(false);
    }
  };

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

      const loginResult = session
        ? await session.login(normalized, targetPassword)
        : await getApiClient().login(normalized, targetPassword);

      if (loginResult.status === "mfa_required") {
        setMfaChallenge({
          challenge_id: loginResult.challenge_id,
          expires_at: loginResult.expires_at,
          email: normalized,
        });
        setMfaMode("totp");
        setMfaCode("");
        setMfaError(null);
        return;
      }

      if (loginResult.status === "mfa_enrollment_required") {
        toast.warning("Sua organização exige MFA. Conclua a configuração em seu perfil.");
        void navigate({ to: "/settings", search: { mfa_required: "1" } });
        return;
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

  const handleMfaSubmit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (!mfaChallenge) return;

    const trimmed = mfaCode.trim();
    const normalizedCode = mfaMode === "recovery" ? trimmed.toUpperCase() : trimmed;

    if (mfaMode === "totp" && !isTotpCode(normalizedCode)) {
      setMfaError("Informe o código de 6 dígitos gerado pelo aplicativo autenticador.");
      return;
    }

    if (mfaMode === "recovery" && !isRecoveryCode(normalizedCode)) {
      setMfaError("Informe um código de recuperação válido no formato XXXX-XXXX.");
      return;
    }

    setMfaError(null);
    setMfaSubmitting(true);
    try {
      const payload = {
        challenge_id: mfaChallenge.challenge_id,
        code: normalizedCode,
      };
      if (session) {
        await session.verifyMfaChallenge(payload);
      } else {
        await getApiClient().verifyMfaChallenge(payload);
      }
      toast.success(
        isMockMode
          ? "Verificação em dois fatores concluída (Mocks Locais)."
          : "Autenticação em dois fatores concluída com sucesso.",
      );
      void navigate({ to: destination });
    } catch (err) {
      if (isVerticeApiError(err)) {
        if (err.code === "MFA_INVALID_CODE") {
          setMfaError(
            mfaMode === "recovery"
              ? "Código de recuperação inválido ou já utilizado. Informe outro código."
              : "Código de verificação inválido. Confira o aplicativo autenticador e tente novamente.",
          );
          return;
        }
        if (err.code === "MFA_CHALLENGE_EXPIRED") {
          setMfaError(
            "O desafio de verificação expirou. Volte e entre novamente com seu e-mail e senha.",
          );
          return;
        }
      }
      const extracted = extractFieldErrors(err);
      setMfaError(extracted.formMessage || "Não foi possível validar o código de verificação.");
    } finally {
      setMfaSubmitting(false);
    }
  };

  const handleBackFromMfa = () => {
    setMfaChallenge(null);
    setMfaMode("totp");
    setMfaCode("");
    setMfaError(null);
  };

  const handleToggleMfaMode = () => {
    setMfaMode((prev) => (prev === "totp" ? "recovery" : "totp"));
    setMfaCode("");
    setMfaError(null);
  };

  return (
    <>
      <AuthCardLayout
        testId="login-page"
        title={mfaChallenge ? "Verificação em dois fatores" : "Acessar a Vértice"}
        subtitle={
          mfaChallenge
            ? mfaMode === "recovery"
              ? `Informe um código de recuperação de uso único para a conta ${mfaChallenge.email}.`
              : `Digite o código de 6 dígitos do aplicativo autenticador para ${mfaChallenge.email}.`
            : "Entre com seu e-mail corporativo e senha para acessar o ambiente da sua organização."
        }
        honestyNotice="Autenticação simulada localmente — login, verificação TOTP real e controle de acesso serão homologados no backend FastAPI."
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
        {mfaChallenge ? (
          <form
            onSubmit={(ev) => void handleMfaSubmit(ev)}
            noValidate
            data-testid="login-mfa-form"
            className="space-y-4"
          >
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="login-mfa-code"
                  className="text-[13px] font-semibold text-vt-graphite"
                >
                  {mfaMode === "recovery" ? "Código de recuperação" : "Código de verificação"}
                </label>
                <button
                  type="button"
                  data-testid="login-mfa-toggle-recovery"
                  onClick={handleToggleMfaMode}
                  className="text-xs font-semibold text-vt-orange-deep hover:underline"
                >
                  {mfaMode === "recovery"
                    ? "Usar código do autenticador"
                    : "Usar código de recuperação"}
                </button>
              </div>
              <div className="relative">
                <ShieldCheck
                  aria-hidden
                  className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
                />
                <input
                  id="login-mfa-code"
                  name="code"
                  type="text"
                  data-testid="login-mfa-code-input"
                  inputMode={mfaMode === "totp" ? "numeric" : "text"}
                  autoComplete={mfaMode === "totp" ? "one-time-code" : "off"}
                  maxLength={mfaMode === "totp" ? 6 : 9}
                  value={mfaCode}
                  onChange={(ev) => {
                    const raw = ev.target.value;
                    setMfaCode(mfaMode === "recovery" ? raw.toUpperCase() : raw);
                    if (mfaError) setMfaError(null);
                  }}
                  aria-invalid={Boolean(mfaError)}
                  aria-describedby={mfaError ? "login-mfa-code-error" : undefined}
                  placeholder={mfaMode === "totp" ? "000000" : "XXXX-XXXX"}
                  className={cn(
                    "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 font-mono text-sm tracking-widest text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                    mfaError ? "border-vt-danger" : "border-vt-border-control",
                  )}
                />
              </div>
              {mfaError && (
                <p
                  id="login-mfa-code-error"
                  role="alert"
                  data-testid="login-mfa-error"
                  className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
                >
                  <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                  {mfaError}
                </p>
              )}
            </div>

            {isMockMode && ceoHints && (
              <div
                data-testid="login-mfa-demo-hint"
                className="rounded-inner-card border border-dashed border-vt-border bg-vt-surface-subtle/60 px-3.5 py-2.5 text-[11px] text-vt-muted-text"
              >
                <p className="inline-flex items-center gap-1 font-semibold text-vt-graphite">
                  <FlaskConical aria-hidden className="size-3 text-vt-warning" />
                  Modo Protótipo — códigos demonstrativos
                </p>
                <p className="mt-1">
                  Código TOTP:{" "}
                  <code className="rounded bg-vt-surface px-1 py-0.5 font-mono font-semibold text-vt-graphite">
                    {ceoHints.demoMfaCode}
                  </code>{" "}
                  · Recuperação (uso único):{" "}
                  <code className="rounded bg-vt-surface px-1 py-0.5 font-mono font-semibold text-vt-graphite">
                    {ceoHints.demoMfaRecoveryCode}
                  </code>
                </p>
              </div>
            )}

            <div className="space-y-2.5">
              <VtButton
                type="submit"
                variant="primary"
                disabled={mfaSubmitting}
                data-testid="login-mfa-submit-btn"
                className="w-full"
              >
                <span>{mfaSubmitting ? "Verificando…" : "Confirmar e entrar"}</span>
                <ArrowRight aria-hidden className="size-4" />
              </VtButton>

              <VtButton
                type="button"
                variant="ghost"
                disabled={mfaSubmitting}
                data-testid="login-mfa-back-btn"
                onClick={handleBackFromMfa}
                className="w-full"
              >
                <ArrowLeft aria-hidden className="size-4" />
                Voltar para e-mail e senha
              </VtButton>
            </div>
          </form>
        ) : (
          <>
            {searchReason === "session_expired" && (
              <div
                role="status"
                data-testid="login-session-expired-banner"
                className="mb-4 flex items-start gap-2 rounded-control border border-vt-warning/40 bg-vt-warning-bg px-3.5 py-2.5 text-xs font-medium text-vt-warning"
              >
                <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  Sua sessão expirou. Entre novamente para retomar o trabalho de onde parou.
                </span>
              </div>
            )}
            {ssoCompleting && (
              <div
                role="status"
                data-testid="login-sso-completing"
                className="mb-4 flex items-start gap-2 rounded-control border border-vt-info/40 bg-vt-info-bg px-3.5 py-2.5 text-xs font-medium text-vt-info"
              >
                <ShieldCheck aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span>Validando autenticação SSO e restaurando sua sessão…</span>
              </div>
            )}
            {effectiveSsoError && (
              <div
                role="alert"
                data-testid="login-sso-error-banner"
                className="mb-4 flex items-start gap-2 rounded-control border border-vt-danger/40 bg-vt-danger-bg px-3.5 py-2.5 text-xs font-medium text-vt-danger"
              >
                <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                <span>{effectiveSsoError}</span>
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
                      const nextEmail = ev.target.value;
                      setEmail(nextEmail);
                      if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                      if (ssoError) setSsoError(null);
                      if (ssoDiscovery && extractEmailDomain(nextEmail) !== ssoDiscovery.domain) {
                        setSsoDiscovery(null);
                      }
                    }}
                    onBlur={() => {
                      void runSsoDiscovery(email);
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
                {ssoDiscovering && (
                  <p className="mt-1.5 text-[11px] text-vt-muted-text">
                    Verificando provedor SSO do domínio…
                  </p>
                )}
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

              {activeSsoProvider && (
                <div
                  data-testid="login-sso-panel"
                  className="space-y-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5"
                >
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite">
                    <Building2 aria-hidden className="size-3.5 text-vt-orange-deep" />
                    <span>
                      SSO corporativo ativo
                      {activeSsoOrgName ? ` · ${activeSsoOrgName}` : ""}
                    </span>
                  </p>
                  <VtButton
                    type="button"
                    variant="primary"
                    disabled={ssoStarting || submitting || ssoCompleting}
                    data-testid="login-sso-btn"
                    onClick={() => void handleStartSso()}
                    className="w-full"
                  >
                    <span>
                      {ssoStarting
                        ? "Redirecionando para o provedor…"
                        : `Entrar com ${SSO_PROVIDER_LABELS[activeSsoProvider]}`}
                    </span>
                    <ArrowRight aria-hidden className="size-4" />
                  </VtButton>
                </div>
              )}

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
                variant={activeSsoProvider ? "secondary" : "primary"}
                disabled={submitting || ssoStarting || ssoCompleting}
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
                      {ceoHints.demoMfaCode && (
                        <>
                          {" "}
                          · MFA TOTP:{" "}
                          <code className="rounded bg-vt-surface px-1 py-0.5 font-mono font-semibold text-vt-graphite">
                            {ceoHints.demoMfaCode}
                          </code>
                        </>
                      )}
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
                            <strong className="font-semibold text-vt-graphite">{meta.label}</strong>{" "}
                            · <code className="font-mono text-[10.5px]">{meta.demoEmail}</code>
                            {role === "org_admin" && (
                              <span className="ml-1 rounded bg-vt-success-bg px-1 py-0.5 text-[10px] font-semibold text-vt-success">
                                MFA ativo
                              </span>
                            )}
                          </span>
                          <span className="vt-num text-[10.5px]">
                            Alçada: {formatApprovalCeiling(meta.approvalCeilingCents)}
                          </span>
                        </li>
                      );
                    })}
                    <li
                      data-testid="demo-account-hint-sso"
                      className="flex flex-wrap items-center justify-between gap-1 border-t border-vt-border-subtle pt-1"
                    >
                      <span>
                        <strong className="font-semibold text-vt-graphite">Prisma Contábil</strong>{" "}
                        ·{" "}
                        <code className="font-mono text-[10.5px]">
                          patricia.lima@prismacontabil.com.br
                        </code>
                        <span className="ml-1 rounded bg-vt-info-bg px-1 py-0.5 text-[10px] font-semibold text-vt-info">
                          SSO ativo
                        </span>
                      </span>
                      <span className="text-[10.5px]">Google Workspace SAML</span>
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </>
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
