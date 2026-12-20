/**
 * Contratos multi-tenant, equipe, departamentos dinâmicos, RBAC, SoD,
 * Janelas de Congelamento e Segurança Organizacional — Vértice (Fase 2 · LV-13).
 * Regras: valores monetários e tetos de alçada sempre em centavos inteiros (`*_cents`)
 * ou `null` (ilimitado), nunca float; zero `any`.
 */

export type PlatformRole = "super_admin" | "org_admin" | "manager" | "operator";

export type OrganizationStatus = "active" | "trial" | "suspended";

/** Compatibilidade estrutural legada; limites operacionais oficiais residem em `OrganizationEntitlements`. */
export type OrganizationPlan = "starter" | "growth" | "enterprise";

export type EnabledPlatformModule =
  | "core_governance"
  | "enterprise_security_sso"
  | "freeze_windows_sod"
  | "on_prem_gateway"
  | "mcp_connectors";

export type AiBillingMode = "byok" | "managed_quota";

/**
 * Cotas operacionais (Entitlements) habilitadas para uma organização.
 * Desacoplado de preços comerciais/CPQ: contém exclusivamente limites técnicos,
 * módulos liberados, referência opcional de contrato externo e teto técnico de IA (BYOK).
 */
export interface OrganizationEntitlements {
  contract_label: string;
  external_contract_ref?: string;
  monthly_run_limit: number;
  max_active_agents: number;
  max_active_flows: number;
  ai_billing_mode: AiBillingMode;
  /** Teto técnico de proteção de gasto de API de IA em centavos inteiros exatos (zero float). */
  monthly_ai_budget_cents: number;
  enabled_modules: EnabledPlatformModule[];
  updated_at: string;
}

export type CapacityRevisionRequestStatus = "requested" | "in_review" | "applied";

export interface CapacityRevisionRequest {
  id: string;
  organization_id: string;
  requested_monthly_runs?: number;
  requested_max_agents?: number;
  requested_max_flows?: number;
  requested_modules?: EnabledPlatformModule[];
  notes: string;
  status: CapacityRevisionRequestStatus;
  created_at: string;
}

export interface CreateCapacityRevisionRequest {
  requested_monthly_runs?: number;
  requested_max_agents?: number;
  requested_max_flows?: number;
  requested_modules?: EnabledPlatformModule[];
  notes: string;
}

export interface UpdateOrganizationEntitlementsRequest {
  contract_label?: string;
  external_contract_ref?: string;
  monthly_run_limit?: number;
  max_active_agents?: number;
  max_active_flows?: number;
  ai_billing_mode?: AiBillingMode;
  /** Teto técnico de proteção de gasto de API de IA em centavos inteiros exatos (zero float). */
  monthly_ai_budget_cents?: number;
  enabled_modules?: EnabledPlatformModule[];
}

export type OrganizationSegment = "varejo" | "contabil" | "comercial" | "financeiro" | "servicos";

export interface OrganizationSummary {
  id: string;
  slug: string;
  name: string;
  segment: OrganizationSegment;
  cnpj: string;
  status: OrganizationStatus;
  plan: OrganizationPlan;
  monthly_run_limit: number;
  /** Teto técnico mensal de IA em centavos inteiros exatos (zero float). */
  monthly_ai_budget_cents: number;
  /** Cotas operacionais habilitadas (Entitlements v2, sem regras comerciais/CPQ). */
  entitlements?: OrganizationEntitlements;
  /** ISO-8601 UTC string */
  created_at: string;
  /** Timestamp ISO-8601 quando excluída via soft delete; omitido ou `null` quando ativa. */
  deleted_at?: string | null;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  /** Identificador do papel atribuído ao usuário (sistema ou personalizado na matriz RBAC). */
  role_id: string;
  platform_role: PlatformRole;
  /** Teto de alçada em centavos inteiros, ou `null` para ilimitado. */
  approval_ceiling_cents: number | null;
  organization_ids: string[];
  active_organization_id: string;
  department_ids: string[];
}

export interface SupportSessionState {
  active: boolean;
  actor_name: string;
  organization_id: string;
  organization_name: string;
  reason: string;
  started_at: string;
}

export interface AuthenticatedSession {
  authenticated: true;
  /** Timestamp ISO-8601 UTC de expiração deslizante da sessão atual. */
  expires_at: string;
  /** Indica se o modo de avaliação multi-perfil do Fundador & CEO (Kauã Marins) foi desbloqueado no ambiente de teste. */
  ceo_session_unlocked?: boolean;
  /** Sessão de Modo Suporte Executivo ativa quando o CEO atua em uma empresa cliente. */
  support_session?: SupportSessionState | null;
  user: SessionUser;
  active_organization: OrganizationSummary;
  available_organizations: OrganizationSummary[];
}

export interface AnonymousSession {
  authenticated: false;
}

export type SessionState = AuthenticatedSession | AnonymousSession;

export type LoginResult =
  | { status: "authenticated"; session: AuthenticatedSession }
  | { status: "mfa_required"; challenge_id: string; methods: Array<"totp">; expires_at: string }
  | { status: "mfa_enrollment_required"; session: AuthenticatedSession };

export interface VerifyMfaChallengeRequest {
  challenge_id: string;
  code: string;
}

export interface MfaEnrollment {
  otpauth_uri: string;
  secret_preview: string;
  expires_at: string;
}

export interface ConfirmMfaEnrollmentRequest {
  code: string;
}

export interface ConfirmMfaEnrollmentResult {
  profile: UserProfile;
  recovery_codes: string[];
}

export interface DisableMfaRequest {
  code: string;
}

export interface DiscoverSsoRequest {
  email: string;
}

export interface SsoDiscoveryResult {
  sso_enabled: boolean;
  provider?: SsoProvider;
  organization_name?: string;
}

export interface StartSsoRequest {
  email: string;
  redirect?: string;
}

export interface StartSsoResult {
  authorization_url: string;
}

export type InviteTokenStatus = "valid" | "invalid" | "expired" | "used";

export interface InviteTokenResolution {
  status: InviteTokenStatus;
  token: string;
  organization_id?: string;
  organization_name?: string;
  segment?: OrganizationSegment;
  role?: PlatformRole;
  role_name?: string;
  approval_ceiling_cents?: number | null;
  invited_name?: string;
  invited_email?: string;
}

export interface AcceptInviteRequest {
  name: string;
  email: string;
  password: string;
}

export interface UserProfile {
  display_name: string;
  job_title: string;
  /** Somente leitura em `PATCH /api/v1/me/profile`; ativação real ocorre via fluxo de enrollment MFA. */
  mfa_enrolled: boolean;
}

export interface UpdateMyProfileRequest {
  display_name?: string;
  job_title?: string;
}

export interface NotificationPreferences {
  sla_email: boolean;
  reconciliation_immediate: boolean;
  daily_digest: boolean;
}

/* ── Contratos de Equipe, Departamentos, RBAC, SoD, Freeze Windows & Segurança (LV-13) ── */

export type QuotaMetricKey =
  "monthly_runs" | "active_flows" | "active_agents" | "monthly_ai_budget";

export type PermissionKey =
  | "inbox.view"
  | "approvals.decide"
  | "quarantine.resolve"
  | "reconciliation.execute"
  | "workflows.view"
  | "workflows.edit"
  | "workflows.publish"
  | "runs.view"
  | "runs.execute"
  | "integrations.manage"
  | "ai_providers.manage"
  | "agents.manage"
  | "team.manage"
  | "audit.view"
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
  mfa_enabled: boolean;
  last_active_at: string | null;
  /** Token demonstrativo para link copiável `/invite/<token>` quando status === 'invited'. */
  invite_token?: string | null;
}

export type FreezeWindowScope = "all_production" | "financial_only" | "selected_departments";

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

export type SsoProvider = "none" | "okta" | "microsoft_entra" | "google_workspace_saml";

export interface OrgSecuritySettings {
  organization_id: string;
  sod_enforced: boolean;
  mfa_policy: MfaPolicy;
  sso_enabled: boolean;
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
  mfa_enabled?: boolean;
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
  sod_enforced: boolean;
  mfa_policy: MfaPolicy;
  sso_enabled: boolean;
  sso_provider: SsoProvider;
  sso_domain: string;
  session_timeout_minutes: number;
}

/* ── Central de Notificações & Painel de Consumo e Plano (Etapa 14 / PROMPT-LV-14) ── */

export type NotificationSeverity = "critical" | "warning" | "info";

export type NotificationKind =
  "reconciliation" | "approval_sla" | "quarantine" | "quota_alert" | "system";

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

export interface InvoiceRecord {
  id: string;
  month_label: string;
  /** Valor da fatura em centavos inteiros exatos (zero float). */
  amount_cents: number;
  status: "paid" | "open";
}

export interface OrganizationUsageSummary {
  organization_id: string;
  plan: OrganizationPlan;
  billing_cycle_label: string;
  /** Execuções elegíveis (shadow + production) no mês civil atual no fuso da organização. */
  runs_month: number;
  runs_limit: number;
  ai_tokens_used: number;
  /** Gasto estimado de IA no mês civil atual em centavos inteiros exatos (zero float). */
  ai_cost_cents_month: number;
  /** Teto técnico mensal de IA em centavos inteiros exatos (zero float). */
  ai_budget_cents: number;
  active_members: number;
  members_limit: number;
  /** Quantidade de automações ativas (`shadow` ou `published`) vs. limite habilitado. */
  active_flows: number;
  flows_limit: number;
  /** Quantidade de agentes ativos (não arquivados/excluídos) vs. limite habilitado. */
  active_agents: number;
  agents_limit: number;
  entitlements?: OrganizationEntitlements;
  capacity_revision_requests?: CapacityRevisionRequest[];
  by_department: DepartmentUsageBreakdown[];
  by_user: MemberUsageBreakdown[];
  invoices: InvoiceRecord[];
}

/* ── Painel Executivo Vértice Multi-Tenant (Fundador & CEO · Kauã Marins) ─── */

export interface CreateOrganizationRequest {
  idempotency_key: string;
  name: string;
  slug: string;
  segment: OrganizationSummary["segment"];
  cnpj: string;
  plan: OrganizationPlan;
  admin_name: string;
  admin_email: string;
  monthly_run_limit: number;
  /** Orçamento mensal de IA em centavos inteiros exatos (zero float). */
  monthly_ai_budget_cents: number;
}

export interface UpdateOrganizationAdminRequest {
  status?: OrganizationStatus;
  plan?: OrganizationPlan;
  monthly_run_limit?: number;
  /** Orçamento mensal de IA em centavos inteiros exatos (zero float). */
  monthly_ai_budget_cents?: number;
}

export interface PlatformOverviewMetrics {
  total_organizations: number;
  active_organizations: number;
  trial_organizations: number;
  suspended_organizations: number;
  total_runs_30d: number;
  /** Gasto estimado de IA agregado em centavos inteiros exatos (zero float). */
  total_ai_spend_cents: number;
  open_reconciliations_global: number;
  open_support_tickets: number;
}

export type SupportTicketSeverity = "high" | "medium" | "low";
export type SupportTicketStatus = "open" | "in_progress" | "resolved";

export interface SupportTicket {
  id: string;
  organization_id: string;
  organization_name: string;
  subject: string;
  severity: SupportTicketSeverity;
  status: SupportTicketStatus;
  created_at: string;
}

/** @deprecated Utilize `SupportTicket`. Mantido apenas para retrocompatibilidade de imports. */
export type SupportTicketDemo = SupportTicket;

export interface OrganizationAdminUsageRow {
  organization_id: string;
  runs_30d: number;
  /** Gasto estimado de IA em centavos inteiros exatos (zero float). */
  ai_spend_cents: number;
  active_members: number;
  active_workflows: number;
  failed_runs: number;
  total_runs: number;
  /** Taxa de erro em décimos inteiros (ex.: 42 = 4,2%), zero float. */
  error_rate_tenths: number;
  open_reconciliations: number;
}

export interface GlobalReconciliationSummary {
  external_op_id: string;
  run_id: string;
  organization_id: string;
  organization_name: string;
  workflow_code: string;
  target_system: string;
  operation_label: string;
  amount_cents: number | null;
  dispatched_at: string;
  failure_reason: string;
}

export type MemberActivityEventKind =
  | "run_triggered"
  | "approval_decided"
  | "approval_escalated"
  | "quarantine_resolved"
  | "reconciliation_executed";

export interface MemberActivityEvent {
  id: string;
  at: string;
  kind: MemberActivityEventKind;
  title: string;
  detail: string;
  run_id?: string;
  workflow_code?: string;
  /** Impacto financeiro em centavos inteiros exatos, se aplicável. */
  amount_cents?: number | null;
}

export interface MemberActivitySummary {
  member_id: string;
  member_name: string;
  member_email: string;
  role_name: string;
  platform_role: PlatformRole;
  runs_triggered: number;
  approvals_decided: number;
  quarantines_resolved: number;
  reconciliations_executed: number;
  ai_tokens_used: number;
  /** Custo técnico estimado BYOK em centavos inteiros exatos (zero float). */
  ai_spend_cents: number;
  recent_events: MemberActivityEvent[];
}

export type AdminAuditActionKind =
  | "org_created"
  | "org_updated"
  | "org_entitlements_updated"
  | "org_suspended"
  | "org_reactivated"
  | "connector_availability_updated"
  | "ticket_assumed"
  | "ticket_resolved"
  | "support_mode_started"
  | "support_mode_ended";

export interface AdminAuditLogEntry {
  id: string;
  at: string;
  actor: string;
  action_kind: AdminAuditActionKind;
  target_label: string;
  summary: string;
}

export interface PlatformAdminDetails {
  org_usage: OrganizationAdminUsageRow[];
  /** Quantidade de empresas distintas com conexão não desconectada por slug de conector. */
  connector_active_orgs: Record<string, number>;
  open_reconciliations: GlobalReconciliationSummary[];
  audit_logs: AdminAuditLogEntry[];
}
