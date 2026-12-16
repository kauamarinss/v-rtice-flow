import type { IVerticeApiClient, PermissionKey } from "@/types/verticeApi";

export type EndpointAccess = "public" | "authenticated" | "super_admin" | PermissionKey;

export type ApiEndpointMethod = Exclude<keyof IVerticeApiClient, "isMockMode">;

/**
 * Matriz única de controle de acesso por método do contrato `IVerticeApiClient`.
 *
 * Política:
 * - `"public"`: acessível sem sessão autenticada (não retorna `401 UNAUTHORIZED`).
 * - `"authenticated"`: exige sessão autenticada válida (`401 UNAUTHORIZED` se anônima).
 * - `"super_admin"`: restrito ao Fundador & CEO · Vértice (`403 FORBIDDEN` para demais papéis).
 * - `PermissionKey`: exige sessão autenticada + permissão efetiva na organização ativa (`403 FORBIDDEN` se ausente).
 *
 * @migrate-to-backend Esta matriz define o contrato mínimo de autorização que cada rota
 * do backend FastAPI deve aplicar (via dependências de autenticação, tenant e RBAC).
 */
export const ENDPOINT_ACCESS = {
  /* ── 5.1 Sessão, Conta Pessoal, MFA, SSO & Multi-Tenant (22) ───────────── */
  getSession: "public",
  renewSession: "authenticated",
  switchOrganization: "authenticated",
  enterCeoSupportMode: "super_admin",
  exitCeoSupportMode: "super_admin",
  login: "public",
  verifyMfaChallenge: "public",
  discoverSso: "public",
  startSso: "public",
  logout: "public",
  requestPasswordReset: "public",
  confirmPasswordReset: "public",
  resolveInviteToken: "public",
  acceptInvite: "public",
  getMyProfile: "authenticated",
  updateMyProfile: "authenticated",
  startMfaEnrollment: "authenticated",
  confirmMfaEnrollment: "authenticated",
  disableMfa: "authenticated",
  getNotificationPreferences: "authenticated",
  updateNotificationPreferences: "authenticated",
  listOrganizations: "authenticated",

  /* ── 5.2 Automações / Workflows (10) ───────────────────────────────────── */
  listWorkflows: "workflows.view",
  getWorkflow: "workflows.view",
  createWorkflow: "workflows.edit",
  duplicateWorkflow: "workflows.edit",
  patchWorkflowDraft: "workflows.edit",
  transitionWorkflowStatus: "workflows.edit",
  validateWorkflow: "workflows.view",
  restoreWorkflowVersion: "workflows.edit",
  testWorkflowNode: "workflows.view",
  deleteWorkflow: "workflows.edit",

  /* ── 5.3 Execuções, Aprovações, Quarentena & Reconciliação (15) ────────── */
  listRuns: "runs.view",
  getRun: "runs.view",
  startRun: "workflows.edit",
  reconcileRun: "reconciliation.execute",
  getExternalOp: "runs.view",
  reconcileExternalOp: "reconciliation.execute",
  listApprovals: "inbox.view",
  getApproval: "inbox.view",
  decideApproval: "approvals.decide",
  escalateApproval: "approvals.decide",
  listQuarantines: "inbox.view",
  getQuarantine: "inbox.view",
  resolveQuarantine: "quarantine.resolve",
  getOperationsOverview: "inbox.view",
  getNavigationCounts: "authenticated",

  /* ── 5.4 Central de Integrações v2 & Variáveis (17) ────────────────────── */
  listConnectors: "authenticated",
  getConnector: "authenticated",
  listConnections: "authenticated",
  createConnection: "integrations.manage",
  updateConnection: "integrations.manage",
  testConnection: "integrations.manage",
  disconnectConnection: "integrations.manage",
  initiateConnectionOAuth: "integrations.manage",
  completeConnectionOAuth: "integrations.manage",
  reauthorizeConnection: "integrations.manage",
  listConnectionCapabilities: "authenticated",
  refreshConnectionCapabilities: "integrations.manage",
  upsertCustomHttpOperation: "integrations.manage",
  listConnectionUsage: "authenticated",
  listVariables: "authenticated",
  upsertVariable: "integrations.manage",
  deleteVariable: "integrations.manage",

  /* ── 5.5 Provedores de IA (BYOK) & Estúdio de Agentes (17) ─────────────── */
  listAiProviders: "authenticated",
  upsertAiProvider: "ai_providers.manage",
  addAiProviderKey: "ai_providers.manage",
  revokeAiProviderKey: "ai_providers.manage",
  validateAiKeyFormat: "ai_providers.manage",
  setDefaultAiModel: "ai_providers.manage",
  getAiFallbackPolicy: "authenticated",
  saveAiFallbackPolicy: "ai_providers.manage",
  deleteAiProvider: "ai_providers.manage",
  listAgents: "authenticated",
  getAgent: "authenticated",
  createAgent: "agents.manage",
  updateAgent: "agents.manage",
  duplicateAgent: "agents.manage",
  restoreAgentVersion: "agents.manage",
  runAgentPlayground: "agents.manage",
  deleteAgent: "agents.manage",

  /* ── 5.6 Equipe, Governança, Templates, Notificações & Cotas (26) ──────── */
  listDepartments: "authenticated",
  upsertDepartment: "team.manage",
  deleteDepartment: "team.manage",
  listTeams: "authenticated",
  upsertTeam: "team.manage",
  listRoles: "authenticated",
  upsertRole: "team.manage",
  listMembers: "authenticated",
  getMemberActivitySummary: "team.manage",
  inviteMember: "team.manage",
  updateMember: "team.manage",
  toggleMemberStatus: "team.manage",
  removeTeamMember: "team.manage",
  listFreezeWindows: "authenticated",
  upsertFreezeWindow: "settings.manage",
  deleteFreezeWindow: "settings.manage",
  getOrgSecuritySettings: "authenticated",
  saveOrgSecuritySettings: "settings.manage",
  listTemplates: "authenticated",
  installTemplate: "workflows.edit",
  listNotifications: "authenticated",
  markNotificationRead: "authenticated",
  markAllNotificationsRead: "authenticated",
  getOrganizationUsage: "billing.view",
  requestCapacityRevision: "billing.view",
  listCapacityRevisionRequests: "billing.view",

  /* ── 5.7 Painel Executivo Vértice — Fundador & CEO (9) ─────────────────── */
  updateOrganizationEntitlements: "super_admin",
  getPlatformOverview: "super_admin",
  getPlatformAdminDetails: "super_admin",
  createOrganization: "super_admin",
  updateOrganizationAdmin: "super_admin",
  deleteOrganization: "super_admin",
  updateGlobalConnectorAvailability: "super_admin",
  listGlobalSupportTickets: "super_admin",
  resolveSupportTicket: "super_admin",

  /* ── 5.8 Servidores MCP Governados & Allowlist Global (9) ──────────────── */
  discoverMcpServer: "integrations.manage",
  createMcpConnection: "integrations.manage",
  updateMcpToolPolicies: "integrations.manage",
  approveMcpToolChange: "integrations.manage",
  checkMcpServerChanges: "integrations.manage",
  deleteMcpServer: "integrations.manage",
  listMcpDomainRules: "super_admin",
  upsertMcpDomainRule: "super_admin",
  deleteMcpDomainRule: "super_admin",
} as const satisfies Record<ApiEndpointMethod, EndpointAccess>;
