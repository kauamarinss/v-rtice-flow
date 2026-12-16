import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { AlertCircle, Clock, LogOut, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_SESSION_WARNING_SECONDS,
  computeSessionExpiryState,
  formatSessionCountdown,
} from "@/domain/session";
import { handleGlobalApiError, isUnauthorizedError } from "@/lib/apiErrorHandler";
import { VerticeApiError, type SessionState } from "@/types/verticeApi";
import { SESSION_QUERY_KEY, useSession } from "./session";
import { VtButton } from "./surfaces";
import { VtModal } from "./VtModal";

const MAX_TIMEOUT_MS = 2_147_483_647;

export interface SessionExpiryWatcherProps {
  /** Antecedência (em segundos) para abrir o aviso de expiração. Padrão: `120` s. */
  warningSeconds?: number;
}

/**
 * Monitora `session.expires_at` sem polling contínuo:
 * - agenda um único `setTimeout` para o início da janela de aviso (`warningSeconds`);
 * - inicia `setInterval` de 1 s somente durante o aviso (limpando no desmonte ou renovação);
 * - ao expirar, segue exatamente o fluxo do `401 UNAUTHORIZED` (cancela/limpa cache e redireciona para `/login?reason=session_expired`).
 */
export function SessionExpiryWatcher({
  warningSeconds = DEFAULT_SESSION_WARNING_SECONDS,
}: SessionExpiryWatcherProps) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { session, renewSession, logout } = useSession();

  const location = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname,
      searchStr: typeof s.location.searchStr === "string" ? s.location.searchStr : "",
    }),
  });
  const locationRef = useRef(location);
  locationRef.current = location;

  const renewBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasTriggeredExpiryRef = useRef(false);

  const [warningState, setWarningState] = useState<{ open: boolean; secondsLeft: number }>({
    open: false,
    secondsLeft: 0,
  });
  const [isRenewing, setIsRenewing] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [renewError, setRenewError] = useState<string | null>(null);

  const expiresAt = session?.authenticated ? session.expires_at : null;

  const triggerSessionExpired = useCallback(() => {
    if (hasTriggeredExpiryRef.current) return;
    hasTriggeredExpiryRef.current = true;

    handleGlobalApiError(
      new VerticeApiError(
        "UNAUTHORIZED",
        401,
        "Sua sessão expirou. Faça login novamente para continuar.",
      ),
      {
        queryClient: qc,
        source: "query",
        getCurrentPath: () => `${locationRef.current.pathname}${locationRef.current.searchStr}`,
        onUnauthorized: ({ redirect }) => {
          void navigate({
            to: "/login",
            search: {
              ...(redirect ? { redirect } : {}),
              reason: "session_expired",
            },
            replace: true,
          });
        },
      },
    );
  }, [navigate, qc]);

  useEffect(() => {
    hasTriggeredExpiryRef.current = false;
    setRenewError(null);

    if (!expiresAt) {
      setWarningState({ open: false, secondsLeft: 0 });
      return;
    }

    let disposed = false;
    let timeoutId: number | null = null;
    let intervalId: number | null = null;

    const clearAllTimers = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const startWarningInterval = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      intervalId = window.setInterval(() => {
        if (disposed) return;
        const next = computeSessionExpiryState(expiresAt, Date.now(), warningSeconds);
        if (next.status === "expired") {
          clearAllTimers();
          setWarningState({ open: false, secondsLeft: 0 });
          triggerSessionExpired();
          return;
        }
        if (next.status === "warning") {
          setWarningState({ open: true, secondsLeft: next.secondsLeft });
          return;
        }
        clearAllTimers();
        setWarningState({ open: false, secondsLeft: next.secondsLeft });
        scheduleNext();
      }, 1_000);
    };

    const scheduleNext = () => {
      if (disposed) return;
      clearAllTimers();

      const nowMs = Date.now();
      const current = computeSessionExpiryState(expiresAt, nowMs, warningSeconds);

      if (current.status === "expired") {
        setWarningState({ open: false, secondsLeft: 0 });
        triggerSessionExpired();
        return;
      }

      if (current.status === "warning") {
        setWarningState({ open: true, secondsLeft: current.secondsLeft });
        startWarningInterval();
        return;
      }

      setWarningState({ open: false, secondsLeft: current.secondsLeft });
      const expiresAtMs = Date.parse(expiresAt);
      const safeWarningSeconds =
        Number.isFinite(warningSeconds) && warningSeconds > 0 ? warningSeconds : 0;
      const warningAtMs = expiresAtMs - safeWarningSeconds * 1_000;
      const delayMs = Math.max(0, warningAtMs - nowMs);

      timeoutId = window.setTimeout(
        () => {
          timeoutId = null;
          if (!disposed) {
            scheduleNext();
          }
        },
        Math.min(delayMs, MAX_TIMEOUT_MS),
      );
    };

    scheduleNext();

    return () => {
      disposed = true;
      clearAllTimers();
    };
  }, [expiresAt, triggerSessionExpired, warningSeconds]);

  const handleRenew = async () => {
    setRenewError(null);
    setIsRenewing(true);
    try {
      const nextSession = await renewSession();
      qc.setQueryData<SessionState>(SESSION_QUERY_KEY, nextSession);
      const nextState = computeSessionExpiryState(
        nextSession.expires_at,
        Date.now(),
        warningSeconds,
      );
      if (nextState.status === "active") {
        setWarningState({ open: false, secondsLeft: nextState.secondsLeft });
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        triggerSessionExpired();
        return;
      }
      setRenewError(
        err instanceof Error && err.message
          ? err.message
          : "Não foi possível renovar a sessão agora. Tente novamente.",
      );
    } finally {
      setIsRenewing(false);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      setWarningState({ open: false, secondsLeft: 0 });
    } finally {
      setIsLoggingOut(false);
    }
  };

  const countdown = formatSessionCountdown(warningState.secondsLeft);
  const busy = isRenewing || isLoggingOut;

  return (
    <VtModal
      open={warningState.open}
      onOpenChange={() => {
        /* Aviso crítico de segurança: exige ação explícita do usuário ou expiração automática. */
      }}
      preventClose
      size="sm"
      testId="session-expiry-modal"
      initialFocusRef={renewBtnRef}
      headerIcon={
        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-vt-warning-bg text-vt-warning">
          <Clock aria-hidden className="size-5" />
        </span>
      }
      title={`Sua sessão expira em ${countdown}`}
      description="Por segurança, sua sessão será encerrada automaticamente ao fim da contagem regressiva."
      footer={
        <>
          <VtButton
            type="button"
            variant="secondary"
            data-testid="session-expiry-logout-btn"
            disabled={busy}
            onClick={() => {
              void handleLogout();
            }}
          >
            <LogOut aria-hidden className="size-4" />
            {isLoggingOut ? "Saindo…" : "Sair"}
          </VtButton>
          <VtButton
            ref={renewBtnRef}
            type="button"
            variant="primary"
            data-testid="session-expiry-renew-btn"
            disabled={busy}
            onClick={() => {
              void handleRenew();
            }}
          >
            <RefreshCw aria-hidden className="size-4" />
            {isRenewing ? "Renovando…" : "Continuar conectado"}
          </VtButton>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-vt-graphite">
          Clique em <strong className="font-semibold">Continuar conectado</strong> para estender seu
          acesso sem perder o trabalho em andamento.
        </p>
        {renewError ? (
          <div
            role="alert"
            data-testid="session-expiry-renew-error"
            className="flex items-start gap-2 rounded-control border border-vt-danger/30 bg-vt-danger-bg px-3.5 py-2.5 text-xs font-medium text-vt-danger"
          >
            <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>{renewError}</span>
          </div>
        ) : null}
      </div>
    </VtModal>
  );
}
