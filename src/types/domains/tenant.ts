/**
 * Contratos multi-tenant e sessão visual — Vértice (Fase 2).
 * Regras: valores monetários e tetos de alçada sempre em centavos inteiros (`*_cents`)
 * ou `null` (ilimitado), nunca float; zero `any`.
 */

export type PlatformRole = "super_admin" | "org_admin" | "manager" | "operator";

export type OrganizationStatus = "active" | "trial" | "suspended";

export type OrganizationPlan = "starter" | "growth" | "enterprise";

export type OrganizationSegment =
  | "varejo"
  | "contabil"
  | "comercial"
  | "financeiro"
  | "servicos";

export interface OrganizationSummary {
  id: string;
  slug: string;
  name: string;
  segment: OrganizationSegment;
  cnpj: string;
  status: OrganizationStatus;
  plan: OrganizationPlan;
  monthly_run_limit: number;
  /** Orçamento mensal de IA em centavos inteiros exatos (zero float). */
  monthly_ai_budget_cents: number;
  /** ISO-8601 UTC string */
  created_at: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  platform_role: PlatformRole;
  /** Teto de alçada em centavos inteiros, ou `null` para ilimitado. */
  approval_ceiling_cents: number | null;
  organization_ids: string[];
  active_organization_id: string;
  department_ids: string[];
}

export interface SessionState {
  authenticated: boolean;
  user: SessionUser;
  active_organization: OrganizationSummary;
  available_organizations: OrganizationSummary[];
}
