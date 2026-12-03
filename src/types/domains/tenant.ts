/**
 * Contratos multi-tenant, equipe, departamentos dinâmicos, RBAC, SoD,
 * Janelas de Congelamento e Segurança Organizacional — Vértice (Fase 2 · LV-13).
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

/* ── Contratos de Equipe, Departamentos, RBAC, SoD, Freeze Windows & Segurança (LV-13) ── */

export type PermissionKey =
  | "inbox.view"
  | "approvals.decide"
  | "quarantine.resolve"
  | "reconciliation.execute"
  | "workflows.view"
  | "workflows.edit"
  | "workflows.publish"
  | "runs.view"
  | "integrations.manage"
  | "ai_providers.manage"
  | "agents.manage"
  | "team.manage"
  | "billing.view"
  | "settings.manage";

export type DepartmentColorHint = "neutral" | "terracotta" | "ai" | "amber" | "green";

export interface DepartmentEntity {
  id: string;
  organization_id: string;
  slug: string;
  name: string;
  color_hint: DepartmentColorHint;
  manager_member_id: string | null;
}

export interface TeamEntity {
  id: string;
  organization_id: string;
  department_id: string;
  name: string;
  member_ids: string[];
}

export interface CustomRoleEntity {
  id: string;
  organization_id: string;
  name: string;
  base_role: PlatformRole;
  is_system: boolean;
  permissions: PermissionKey[];
  /** Teto padrão de alçada em centavos inteiros, ou `null` para ilimitado. */
  default_approval_ceiling_cents: number | null;
}

export type OrganizationMemberStatus = "active" | "invited" | "disabled";

export interface OrganizationMember {
  id: string;
  organization_id: string;
  name: string;
  email: string;
  role_id: string;
  role_name: string;
  platform_role: PlatformRole;
  department_ids: string[];
  team_ids: string[];
  /** Teto individual de alçada em centavos inteiros, ou `null` para ilimitado. */
  approval_ceiling_cents: number | null;
  delegate_member_id: string | null;
  status: OrganizationMemberStatus;
  mfa_enabled_demo: boolean;
  last_active_at: string | null;
  /** Token demonstrativo para link copiável `/invite/<token>` quando status === 'invited'. */
  invite_token?: string | null;
}

export type FreezeWindowScope =
  | "all_production"
  | "financial_only"
  | "selected_departments";

export interface FreezeWindowEntity {
  id: string;
  organization_id: string;
  title: string;
  reason: string;
  starts_at: string;
  ends_at: string;
  scope: FreezeWindowScope;
  /** Slugs ou IDs de departamentos afetados quando scope === 'selected_departments'. */
  department_ids?: string[];
  active: boolean;
}

export type MfaPolicy = "optional" | "admins_only" | "required_all";

export type SsoProvider =
  | "none"
  | "okta"
  | "microsoft_entra"
  | "google_workspace_saml";

export interface OrgSecuritySettings {
  organization_id: string;
  sod_enforced_demo: boolean;
  mfa_policy: MfaPolicy;
  sso_enabled_demo: boolean;
  sso_provider: SsoProvider;
  sso_domain: string;
  session_timeout_minutes: number;
}

/* ── DTOs de escrita (zero `any`, zero `float`) ───────────────────────────── */

export interface UpsertDepartmentRequest {
  id?: string;
  slug?: string;
  name: string;
  color_hint: DepartmentColorHint;
  manager_member_id?: string | null;
}

export interface UpsertTeamRequest {
  id?: string;
  department_id: string;
  name: string;
  member_ids: string[];
}

export interface UpsertRoleRequest {
  id?: string;
  name: string;
  base_role: PlatformRole;
  permissions: PermissionKey[];
  default_approval_ceiling_cents: number | null;
}

export interface InviteMemberRequest {
  name: string;
  email: string;
  role_id: string;
  department_ids: string[];
  team_ids?: string[];
  approval_ceiling_cents: number | null;
  delegate_member_id?: string | null;
}

export interface UpdateMemberRequest {
  name?: string;
  role_id?: string;
  department_ids?: string[];
  team_ids?: string[];
  approval_ceiling_cents?: number | null;
  delegate_member_id?: string | null;
  mfa_enabled_demo?: boolean;
}

export interface UpsertFreezeWindowRequest {
  id?: string;
  title: string;
  reason: string;
  starts_at: string;
  ends_at: string;
  scope: FreezeWindowScope;
  department_ids?: string[];
  active: boolean;
}

export interface SaveOrgSecuritySettingsRequest {
  sod_enforced_demo: boolean;
  mfa_policy: MfaPolicy;
  sso_enabled_demo: boolean;
  sso_provider: SsoProvider;
  sso_domain: string;
  session_timeout_minutes: number;
}

/* ── Central de Notificações & Painel de Consumo e Plano (Etapa 14 / PROMPT-LV-14) ── */

export type NotificationSeverity = "critical" | "warning" | "info";

export type NotificationKind =
  | "reconciliation"
  | "approval_sla"
  | "quarantine"
  | "quota_alert"
  | "system";

export interface NotificationItem {
  id: string;
  organization_id: string;
  severity: NotificationSeverity;
  kind: NotificationKind;
  title: string;
  description: string;
  target_route: string;
  read: boolean;
  created_at: string;
}

export interface DepartmentUsageBreakdown {
  department_name: string;
  runs: number;
  /** Gasto estimado de IA em centavos inteiros exatos (zero float). */
  ai_spend_cents: number;
}

export interface MemberUsageBreakdown {
  member_name: string;
  runs_triggered: number;
  approvals_decided: number;
  /** Gasto estimado de IA em centavos inteiros exatos (zero float). */
  ai_spend_cents: number;
}

export interface InvoiceDemoRecord {
  id: string;
  month_label: string;
  /** Valor demonstrativo da fatura em centavos inteiros exatos (zero float). */
  amount_cents: number;
  status: "paid_demo" | "open_demo";
}

export interface OrganizationUsageSummary {
  organization_id: string;
  plan: OrganizationPlan;
  billing_cycle_label: string;
  runs_used: number;
  runs_limit: number;
  ai_tokens_used: number;
  /** Gasto estimado de IA no ciclo em centavos inteiros exatos (zero float). */
  ai_spend_cents: number;
  /** Orçamento mensal de IA do plano em centavos inteiros exatos (zero float). */
  ai_budget_cents: number;
  active_members: number;
  members_limit: number;
  active_workflows: number;
  workflows_limit: number;
  by_department: DepartmentUsageBreakdown[];
  by_user: MemberUsageBreakdown[];
  invoices_demo: InvoiceDemoRecord[];
}
