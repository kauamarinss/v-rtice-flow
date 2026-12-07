import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DEFAULT_ORG_ID } from "@/lib/tenant";
import { getApiClient, getPrototypeTools } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type {
  OrganizationSummary,
  PlatformRole,
  SessionState,
  SessionUser,
  SupportSessionState,
} from "@/types/verticeApi";

export const SESSION_QUERY_KEY = queryKeys.session.all();

export interface SessionContextValue {
  session: SessionState | null;
  user: SessionUser | null;
  activeOrganization: OrganizationSummary | null;
  availableOrganizations: OrganizationSummary[];
  activeOrgId: string;
  authenticated: boolean;
  ceoUnlocked: boolean;
  supportSession: SupportSessionState | null;
  isLoading: boolean;
  isSwitchingOrganization: boolean;
  isSwitchingRole: boolean;
  switchOrganization: (orgId: string) => Promise<SessionState>;
  enterCeoSupportMode: (orgId: string, reason: string) => Promise<SessionState>;
  exitCeoSupportMode: () => Promise<SessionState>;
  switchDemoRole: (role: PlatformRole) => Promise<SessionState>;
  unlockCeoTestMode: (passcode: string) => Promise<SessionState>;
  login: (email: string, password?: string) => Promise<SessionState>;
  logout: () => Promise<SessionState>;
  refreshSession: () => Promise<void>;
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
    mutationFn: ({ email, password }: { email: string; password?: string }) =>
      getApiClient().login(email, password),
    onSuccess: async (nextSession) => {
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
      await invalidateOrgScopedQueries();
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () => getApiClient().logout(),
    onSuccess: (nextSession) => {
      qc.setQueryData(SESSION_QUERY_KEY, nextSession);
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
    (email: string, password?: string) =>
      loginMutation.mutateAsync(password !== undefined ? { email, password } : { email }),
    [loginMutation],
  );

  const logout = useCallback(() => logoutMutation.mutateAsync(), [logoutMutation]);

  const refreshSession = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
  }, [qc]);

  const value = useMemo<SessionContextValue>(() => {
    const session = sessionQuery.data ?? null;
    const authenticated = session !== null ? session.authenticated : false;
    const ceoUnlocked = Boolean(
      session &&
      session.authenticated &&
      (session.ceo_session_unlocked || session.user.platform_role === "super_admin"),
    );

    const supportSession =
      session && session.authenticated && session.support_session?.active
        ? session.support_session
        : null;

    return {
      session,
      user: session?.user ?? null,
      activeOrganization: session?.active_organization ?? null,
      availableOrganizations: session?.available_organizations ?? [],
      activeOrgId: session?.active_organization.id ?? DEFAULT_ORG_ID,
      authenticated,
      ceoUnlocked,
      supportSession,
      isLoading: sessionQuery.isLoading,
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
      logout,
      refreshSession,
    };
  }, [
    sessionQuery.data,
    sessionQuery.isLoading,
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
    logout,
    refreshSession,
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
