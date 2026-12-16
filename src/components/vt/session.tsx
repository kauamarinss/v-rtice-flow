import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiClient, getPrototypeTools } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type {
  AuthenticatedSession,
  LoginResult,
  OrganizationSummary,
  PlatformRole,
  SessionState,
  SessionUser,
  SupportSessionState,
  VerifyMfaChallengeRequest,
} from "@/types/verticeApi";

export const SESSION_QUERY_KEY = queryKeys.session.all();

export interface SessionContextValue {
  session: SessionState | null;
  user: SessionUser | null;
  activeOrganization: OrganizationSummary | null;
  availableOrganizations: OrganizationSummary[];
  activeOrgId: string | null;
  authenticated: boolean;
  ceoUnlocked: boolean;
  supportSession: SupportSessionState | null;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  isSwitchingOrganization: boolean;
  isSwitchingRole: boolean;
  switchOrganization: (orgId: string) => Promise<SessionState>;
  enterCeoSupportMode: (orgId: string, reason: string) => Promise<SessionState>;
  exitCeoSupportMode: () => Promise<SessionState>;
  switchDemoRole: (role: PlatformRole) => Promise<SessionState>;
  unlockCeoTestMode: (passcode: string) => Promise<SessionState>;
  login: (email: string, password: string) => Promise<LoginResult>;
  verifyMfaChallenge: (req: VerifyMfaChallengeRequest) => Promise<AuthenticatedSession>;
  logout: () => Promise<SessionState>;
  renewSession: () => Promise<AuthenticatedSession>;
  refreshSession: () => Promise<void>;
  refetchSession: () => Promise<unknown>;
}

const SESSION_CTX_KEY = Symbol.for("vertice.SessionCtx");
const globalWithSessionCtx = globalThis as Record<
  symbol,
  ReturnType<typeof createContext<SessionContextValue | null>> | undefined
>;
const SessionCtx =
  globalWithSessionCtx[SESSION_CTX_KEY] ??
  (globalWithSessionCtx[SESSION_CTX_KEY] = createContext<SessionContextValue | null>(null));

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const sessionQuery = useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: () => getApiClient().getSession(),
    staleTime: STALE_TIMES.SESSION,
  });

  const invalidateOrgScopedQueries = useCallback(async () => {
    await qc.invalidateQueries({
      predicate: (query) => query.queryKey[0] !== SESSION_QUERY_KEY[0],
    });
  }, [qc]);

  const switchOrgMutation = useMutation({
    mutationFn: (orgId: string) => getApiClient().switchOrganization(orgId),
    onSuccess: async (nextSession) => {
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
      await invalidateOrgScopedQueries();
    },
  });

  const enterSupportMutation = useMutation({
    mutationFn: ({ orgId, reason }: { orgId: string; reason: string }) =>
      getApiClient().enterCeoSupportMode(orgId, reason),
    onSuccess: async (nextSession) => {
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
      await invalidateOrgScopedQueries();
    },
  });

  const exitSupportMutation = useMutation({
    mutationFn: () => getApiClient().exitCeoSupportMode(),
    onSuccess: async (nextSession) => {
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
      await invalidateOrgScopedQueries();
    },
  });

  const switchRoleMutation = useMutation({
    mutationFn: (role: PlatformRole) => getPrototypeTools().switchDemoRole(role),
    onSuccess: (nextSession) => {
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
    },
  });

  const unlockCeoMutation = useMutation({
    mutationFn: (passcode: string) => getPrototypeTools().unlockCeoTestMode(passcode),
    onSuccess: async (nextSession) => {
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
      await invalidateOrgScopedQueries();
    },
  });

  const loginMutation = useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      getApiClient().login(email, password),
    onSuccess: async (result) => {
      if (result.status === "authenticated" || result.status === "mfa_enrollment_required") {
        qc.setQueryData<SessionState>(SESSION_QUERY_KEY, result.session);
        await invalidateOrgScopedQueries();
      }
    },
  });

  const verifyMfaMutation = useMutation({
    mutationFn: (req: VerifyMfaChallengeRequest) => getApiClient().verifyMfaChallenge(req),
    onSuccess: async (nextSession) => {
      qc.setQueryData<SessionState>(SESSION_QUERY_KEY, nextSession);
      await invalidateOrgScopedQueries();
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () => getApiClient().logout(),
    onSuccess: async () => {
      await qc.cancelQueries();
      qc.clear();
      qc.setQueryData<SessionState>(queryKeys.session.all(), { authenticated: false });
    },
  });

  const renewSessionMutation = useMutation({
    mutationFn: () => getApiClient().renewSession(),
    onSuccess: (nextSession) => {
      qc.setQueryData<SessionState>(SESSION_QUERY_KEY, nextSession);
    },
  });

  const switchOrganization = useCallback(
    (orgId: string) => switchOrgMutation.mutateAsync(orgId),
    [switchOrgMutation],
  );

  const enterCeoSupportMode = useCallback(
    (orgId: string, reason: string) => enterSupportMutation.mutateAsync({ orgId, reason }),
    [enterSupportMutation],
  );

  const exitCeoSupportMode = useCallback(
    () => exitSupportMutation.mutateAsync(),
    [exitSupportMutation],
  );

  const switchDemoRole = useCallback(
    (role: PlatformRole) => switchRoleMutation.mutateAsync(role),
    [switchRoleMutation],
  );

  const unlockCeoTestMode = useCallback(
    (passcode: string) => unlockCeoMutation.mutateAsync(passcode),
    [unlockCeoMutation],
  );

  const login = useCallback(
    (email: string, password: string) => loginMutation.mutateAsync({ email, password }),
    [loginMutation],
  );

  const verifyMfaChallenge = useCallback(
    (req: VerifyMfaChallengeRequest) => verifyMfaMutation.mutateAsync(req),
    [verifyMfaMutation],
  );

  const logout = useCallback(() => logoutMutation.mutateAsync(), [logoutMutation]);

  const renewSession = useCallback(
    () => renewSessionMutation.mutateAsync(),
    [renewSessionMutation],
  );

  const refreshSession = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
  }, [qc]);

  const refetchSession = useCallback(() => sessionQuery.refetch(), [sessionQuery]);

  const value = useMemo<SessionContextValue>(() => {
    const session = sessionQuery.data ?? null;
    const authenticated = session?.authenticated === true;
    const ceoUnlocked = Boolean(
      authenticated &&
      (session.ceo_session_unlocked || session.user.platform_role === "super_admin"),
    );

    const supportSession =
      authenticated && session.support_session?.active ? session.support_session : null;

    return {
      session,
      user: authenticated ? session.user : null,
      activeOrganization: authenticated ? session.active_organization : null,
      availableOrganizations: authenticated ? session.available_organizations : [],
      activeOrgId: authenticated ? session.active_organization.id : null,
      authenticated,
      ceoUnlocked,
      supportSession,
      isLoading: sessionQuery.isLoading,
      isFetching: sessionQuery.isFetching,
      isError: sessionQuery.isError,
      error: sessionQuery.error ?? null,
      isSwitchingOrganization:
        switchOrgMutation.isPending ||
        enterSupportMutation.isPending ||
        exitSupportMutation.isPending,
      isSwitchingRole: switchRoleMutation.isPending || unlockCeoMutation.isPending,
      switchOrganization,
      enterCeoSupportMode,
      exitCeoSupportMode,
      switchDemoRole,
      unlockCeoTestMode,
      login,
      verifyMfaChallenge,
      logout,
      renewSession,
      refreshSession,
      refetchSession,
    };
  }, [
    sessionQuery.data,
    sessionQuery.isLoading,
    sessionQuery.isFetching,
    sessionQuery.isError,
    sessionQuery.error,
    switchOrgMutation.isPending,
    enterSupportMutation.isPending,
    exitSupportMutation.isPending,
    switchRoleMutation.isPending,
    unlockCeoMutation.isPending,
    switchOrganization,
    enterCeoSupportMode,
    exitCeoSupportMode,
    switchDemoRole,
    unlockCeoTestMode,
    login,
    verifyMfaChallenge,
    logout,
    renewSession,
    refreshSession,
    refetchSession,
  ]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

/** Garante que exista um SessionProvider sem duplicar instâncias quando montado em testes. */
export function EnsureSessionProvider({ children }: { children: ReactNode }) {
  const existing = useContext(SessionCtx);
  if (existing) return <>{children}</>;
  return <SessionProvider>{children}</SessionProvider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionCtx);
  if (!ctx) throw new Error("useSession fora do SessionProvider");
  return ctx;
}

export function useOptionalSession(): SessionContextValue | null {
  return useContext(SessionCtx);
}

/**
 * Retorna o ID da organização ativa exclusivamente quando há sessão autenticada,
 * ou `null` caso contrário (sem fallback fixo para organização seed).
 */
export function useActiveOrgId(): string | null {
  const ctx = useContext(SessionCtx);
  const session = ctx?.session ?? null;
  return session?.authenticated ? session.active_organization.id : null;
}
