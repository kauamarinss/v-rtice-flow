import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import type { ReactElement } from "react";
import { SESSION_QUERY_KEY, SessionProvider } from "@/components/vt/session";
import { ROLE_DEMO_META } from "@/lib/tenant";
import { DEFAULT_ORG_ID } from "@/services/mock/tenants";
import type { AuthenticatedSession, PlatformRole, SessionState } from "@/types/verticeApi";

export function buildTestSession(role: PlatformRole = "org_admin"): AuthenticatedSession {
  const preset = ROLE_DEMO_META[role];
  const roleId = role === "super_admin" ? "role_platform_super_admin" : `role_atlas_${role}`;

  const org = {
    id: DEFAULT_ORG_ID,
    slug: "atlas-varejo",
    name: "Grupo Atlas Varejo",
    segment: "varejo" as const,
    cnpj: "08.441.200/0001-76",
    status: "active" as const,
    plan: "enterprise" as const,
    monthly_run_limit: 25_000,
    monthly_ai_budget_cents: 1_500_000,
    created_at: "2025-03-14T12:00:00Z",
  };

  return {
    authenticated: true,
    expires_at: new Date(Date.now() + 480 * 60_000).toISOString(),
    ceo_session_unlocked: role === "super_admin",
    support_session: null,
    user: {
      id: `usr_test_${role}`,
      name: preset.demoName,
      email: preset.demoEmail,
      role_id: roleId,
      platform_role: role,
      approval_ceiling_cents: preset.approvalCeilingCents,
      organization_ids: [DEFAULT_ORG_ID],
      active_organization_id: DEFAULT_ORG_ID,
      department_ids: ["financeiro_fiscal", "compras", "operacoes", "comercial"],
    },
    active_organization: org,
    available_organizations: [org],
  };
}

export interface RenderWithSessionOptions extends Omit<RenderOptions, "wrapper"> {
  role?: PlatformRole;
  session?: SessionState | null;
  queryClient?: QueryClient;
}

export interface RenderWithSessionResult extends RenderResult {
  queryClient: QueryClient;
}

/**
 * Helper de teste para montar componentes dentro de `QueryClientProvider` + `SessionProvider`
 * com sessão tipada no cache (`SESSION_QUERY_KEY`), sem depender de fallback implícito.
 */
export function renderWithSession(
  ui: ReactElement,
  options: RenderWithSessionOptions = {},
): RenderWithSessionResult {
  const { role = "org_admin", session, queryClient: providedClient, ...renderOptions } = options;

  const queryClient =
    providedClient ??
    new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });

  const resolvedSession = session !== undefined ? session : buildTestSession(role);
  if (resolvedSession !== null) {
    queryClient.setQueryData<SessionState>(SESSION_QUERY_KEY, resolvedSession);
  }

  const result = render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider>{ui}</SessionProvider>
    </QueryClientProvider>,
    renderOptions,
  );

  return {
    queryClient,
    ...result,
  };
}
