import type {
  AcceptInviteRequest,
  AddAiProviderKeyRequest,
  AgentEntity,
  AgentPlaygroundMessage,
  AiFallbackPolicy,
  AiKeyFormatValidationResult,
  AiProviderConfig,
  Approval,
  ApprovalStatus,
  AuthenticatedSession,
  CapacityRevisionRequest,
  CompleteConnectionOAuthRequest,
  ConnectionTestResult,
  ConnectionUsageLog,
  ConnectorAvailability,
  ConnectorCapability,
  ConnectorConnection,
  ConnectorDefinition,
  CreateAgentRequest,
  CreateCapacityRevisionRequest,
  CreateConnectionRequest,
  CreateMcpConnectionRequest,
  CreateOrganizationRequest,
  CreateWorkflowRequest,
  CustomRoleEntity,
  DecideApprovalRequest,
  DemoAccessHints,
  DepartmentEntity,
  DiscoverMcpServerRequest,
  EnvironmentVariable,
  EscalateApprovalRequest,
  ExternalOp,
  FreezeWindowEntity,
  IPrototypeTools,
  IVerticeApiClient,
  InstalledTemplateResult,
  InviteMemberRequest,
  InviteTokenResolution,
  McpDomainAllowlistRule,
  McpServerDiscoveryResult,
  McpToolChangeKind,
  MemberActivitySummary,
  NavigationCounts,
  NodeTestResult,
  NotificationItem,
  NotificationPreferences,
  OAuthInitiationResult,
  OrgSecuritySettings,
  OrganizationEntitlements,
  OrganizationMember,
  OrganizationPlan,
  OrganizationSummary,
  OrganizationUsageSummary,
  OverviewFilter,
  PageRequest,
  PaginatedResponse,
  PatchDraftRequest,
  PlatformAdminDetails,
  PlatformOverviewMetrics,
  PlatformRole,
  PrototypeSnapshot,
  QuarantineRecord,
  ReconcileExternalOpRequest,
  ReconcileRequest,
  ResolveQuarantineRequest,
  RunDetail,
  RunFilter,
  RunSummary,
  SaveAiFallbackPolicyRequest,
  SaveOrgSecuritySettingsRequest,
  SessionState,
  StartRunRequest,
  SupportTicket,
  TeamEntity,
  TemplateItem,
  TemplateKind,
  TemplateSegment,
  TestConnectionRequest,
  TransitionWorkflowStatusRequest,
  UpdateAgentRequest,
  UpdateConnectionRequest,
  UpdateMcpToolPoliciesRequest,
  UpdateMemberRequest,
  UpdateMyProfileRequest,
  UpdateOrganizationAdminRequest,
  UpdateOrganizationEntitlementsRequest,
  UpsertAiProviderRequest,
  UpsertCustomHttpOperationRequest,
  UpsertDepartmentRequest,
  UpsertFreezeWindowRequest,
  UpsertMcpDomainRuleRequest,
  UpsertRoleRequest,
  UpsertTeamRequest,
  UpsertVariableRequest,
  UserProfile,
  ValidationReport,
  VariableEnvironment,
  WorkflowDetail,
  WorkflowFilter,
  WorkflowGraph,
  WorkflowSummary,
} from "@/types/verticeApi";
import { computeNavigationCounts, computeOverview } from "./mockOverview";
import { getDemoAccessHintsOp } from "./mock/demoCredentials";
import {
  LEGACY_MOCK_STORE_KEY,
  MOCK_STORE_KEY,
  MockStoreRepository,
  clone,
  getActiveOrgId,
  scopeStoreForOrg,
} from "./mock/store";
import {
  acceptInviteDemoOp,
  confirmPasswordResetOp,
  createOrganizationOp,
  enterCeoSupportModeOp,
  exitCeoSupportModeOp,
  getLatestPasswordResetTokenOp,
  getMyProfileOp,
  getNotificationPreferencesOp,
  getPlatformAdminDetailsOp,
  getPlatformOverviewOp,
  listCapacityRevisionRequestsOp,
  listGlobalSupportTicketsOp,
  listOrganizationsOp,
  loginDemoOp,
  logoutDemoOp,
  requestCapacityRevisionOp,
  requestPasswordResetOp,
  resolveInviteTokenOp,
  resolveSessionState,
  resolveSupportTicketDemoOp,
  setSimulatedMfaEnrolledOp,
  switchDemoRoleOp,
  switchOrganizationOp,
  unlockCeoTestModeOp,
  updateMyProfileOp,
  updateNotificationPreferencesOp,
  updateOrganizationAdminOp,
  updateOrganizationEntitlementsOp,
} from "./mock/tenants";
import {
  createWorkflowOp,
  duplicateWorkflowOp,
  getWorkflowOp,
  listWorkflowsOp,
  patchWorkflowDraftOp,
  restoreWorkflowVersionOp,
  testWorkflowNodeDemoOp,
  transitionWorkflowStatusOp,
  validateWorkflowOp,
} from "./mock/workflows";
import {
  decideApprovalOp,
  escalateApprovalOp,
  getApprovalOp,
  getExternalOpOp,
  getQuarantineOp,
  getRunOp,
  listApprovalsOp,
  listQuarantinesOp,
  listRunsOp,
  reconcileExternalOpOp,
  reconcileRunOp,
  resolveQuarantineOp,
  startRunOp,
} from "./mock/runs";
import {
  approveMcpToolChangeOp,
  checkMcpServerChangesOp,
  completeConnectionOAuthOp,
  createConnectionOp,
  createMcpConnectionOp,
  deleteMcpDomainRuleOp,
  deleteVariableOp,
  disconnectConnectionOp,
  discoverMcpServerOp,
  getConnectorOp,
  initiateConnectionOAuthOp,
  listConnectionCapabilitiesOp,
  listConnectionUsageOp,
  listConnectionsOp,
  listConnectorsOp,
  listMcpDomainRulesOp,
  listVariablesOp,
  reauthorizeConnectionOp,
  refreshConnectionCapabilitiesOp,
  simulateMcpDriftOp,
  testConnectionOp,
  updateConnectionOp,
  updateGlobalConnectorAvailabilityOp,
  updateMcpToolPoliciesOp,
  upsertCustomHttpOperationOp,
  upsertMcpDomainRuleOp,
  upsertVariableOp,
} from "./mock/integrations";
import {
  addAiProviderKeyOp,
  createAgentOp,
  duplicateAgentOp,
  getAgentOp,
  getAiFallbackPolicyOp,
  listAgentsOp,
  listAiProvidersOp,
  restoreAgentVersionOp,
  revokeAiProviderKeyOp,
  runAgentPlaygroundDemoOp,
  saveAiFallbackPolicyOp,
  setDefaultAiModelOp,
  updateAgentOp,
  upsertAiProviderOp,
  validateAiKeyFormatDemoOp,
} from "./mock/ai";
import {
  deleteDepartmentOp,
  deleteFreezeWindowOp,
  getMemberActivitySummaryOp,
  getOrgSecuritySettingsOp,
  inviteMemberOp,
  listDepartmentsOp,
  listFreezeWindowsOp,
  listMembersOp,
  listRolesOp,
  listTeamsOp,
  saveOrgSecuritySettingsOp,
  toggleMemberStatusOp,
  updateMemberOp,
  upsertDepartmentOp,
  upsertFreezeWindowOp,
  upsertRoleOp,
  upsertTeamOp,
} from "./mock/team";
import { installTemplateOp, listTemplatesOp } from "./mock/templates";
import {
  getOrganizationUsageOp,
  listNotificationsOp,
  markAllNotificationsReadOp,
  markNotificationReadOp,
  requestPlanChangeDemoOp,
} from "./mock/notificationsAndBilling";

export { LEGACY_MOCK_STORE_KEY, MOCK_STORE_KEY };

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

/**
 * Fachada do cliente mock multi-tenant: implementa tanto o contrato de produção FastAPI
 * (`IVerticeApiClient`) quanto os utilitários locais de demonstração (`IPrototypeTools`),
 * com persistência em localStorage (fallback em memória no SSR).
 */
export class MockVerticeApiClient implements IVerticeApiClient, IPrototypeTools {
  readonly isMockMode = true;
  private readonly repo = new MockStoreRepository();

  constructor(private readonly latencyMs = 120) {}

  resetStore() {
    this.repo.reset();
  }

  private async tick() {
    if (this.latencyMs > 0) await delay(this.latencyMs);
  }

  /* ── Sessão & Multi-Tenant ─────────────────────────────────────────────── */

  async getSession(): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    return resolveSessionState(store.organizations, store.session, store.roles, store.members);
  }

  async listOrganizations(): Promise<OrganizationSummary[]> {
    await this.tick();
    const store = this.repo.load();
    return listOrganizationsOp(store.organizations);
  }

  async switchOrganization(orgId: string): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = switchOrganizationOp(
      store.organizations,
      store.session,
      orgId,
      store.roles,
      store.members,
    );
    this.repo.save(store);
    return next;
  }

  async enterCeoSupportMode(orgId: string, reason: string): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = enterCeoSupportModeOp(store, orgId, reason);
    this.repo.save(store);
    return next;
  }

  async exitCeoSupportMode(): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = exitCeoSupportModeOp(store);
    this.repo.save(store);
    return next;
  }

  async login(email: string, password: string): Promise<AuthenticatedSession> {
    await this.tick();
    const store = this.repo.load();
    const next = loginDemoOp(
      store.organizations,
      store.session,
      email,
      password,
      store.roles,
      store.members,
    );
    this.repo.save(store);
    return next;
  }

  async logout(): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = logoutDemoOp(store.organizations, store.session);
    this.repo.save(store);
    return next;
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.tick();
    const store = this.repo.load();
    requestPasswordResetOp(store, email);
    this.repo.save(store);
  }

  async confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    await this.tick();
    const store = this.repo.load();
    confirmPasswordResetOp(store, token, newPassword);
    this.repo.save(store);
  }

  async resolveInviteToken(token: string): Promise<InviteTokenResolution> {
    await this.tick();
    const store = this.repo.load();
    return resolveInviteTokenOp(store, token);
  }

  async acceptInvite(token: string, req: AcceptInviteRequest): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = acceptInviteDemoOp(store, token, req);
    this.repo.save(store);
    return next;
  }

  async getMyProfile(): Promise<UserProfile> {
    await this.tick();
    return getMyProfileOp(this.repo.load());
  }

  async updateMyProfile(req: UpdateMyProfileRequest): Promise<UserProfile> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateMyProfileOp(store, req);
    this.repo.save(store);
    return updated;
  }

  async getNotificationPreferences(): Promise<NotificationPreferences> {
    await this.tick();
    return getNotificationPreferencesOp(this.repo.load());
  }

  async updateNotificationPreferences(
    req: NotificationPreferences,
  ): Promise<NotificationPreferences> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateNotificationPreferencesOp(store, req);
    this.repo.save(store);
    return updated;
  }

  /* ── Automações (Workflows) ────────────────────────────────────────────── */

  async listWorkflows(filter?: WorkflowFilter): Promise<PaginatedResponse<WorkflowSummary>> {
    await this.tick();
    return listWorkflowsOp(this.repo.load(), filter);
  }

  async getWorkflow(id: string): Promise<WorkflowDetail> {
    await this.tick();
    return getWorkflowOp(this.repo.load(), id);
  }

  async createWorkflow(req: CreateWorkflowRequest): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.repo.load();
    const created = createWorkflowOp(store, req);
    this.repo.save(store);
    return created;
  }

  async duplicateWorkflow(id: string): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.repo.load();
    const duplicated = duplicateWorkflowOp(store, id);
    this.repo.save(store);
    return duplicated;
  }

  async patchWorkflowDraft(id: string, req: PatchDraftRequest): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.repo.load();
    const updated = patchWorkflowDraftOp(store, id, req);
    this.repo.save(store);
    return updated;
  }

  async transitionWorkflowStatus(
    id: string,
    req: TransitionWorkflowStatusRequest,
  ): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.repo.load();
    const updated = transitionWorkflowStatusOp(store, id, req);
    this.repo.save(store);
    return updated;
  }

  /** Pré-checagem estrutural simulada no cliente — NÃO é o compilador do servidor. */
  async validateWorkflow(id: string, draftGraph?: WorkflowGraph): Promise<ValidationReport> {
    await this.tick();
    return validateWorkflowOp(this.repo.load(), id, draftGraph);
  }

  async restoreWorkflowVersion(
    id: string,
    revision: number,
    expectedRevision: number,
  ): Promise<WorkflowDetail> {
    await this.tick();
    const store = this.repo.load();
    const restored = restoreWorkflowVersionOp(store, id, revision, expectedRevision);
    this.repo.save(store);
    return restored;
  }

  async testWorkflowNode(
    workflowId: string,
    nodeId: string,
    draftGraph: WorkflowGraph,
  ): Promise<NodeTestResult> {
    await this.tick();
    return testWorkflowNodeDemoOp(this.repo.load(), workflowId, nodeId, draftGraph);
  }

  /* ── Execuções, Aprovações, Quarentena e Reconciliação ─────────────────── */

  async listRuns(filter: RunFilter = {}): Promise<PaginatedResponse<RunSummary>> {
    await this.tick();
    return listRunsOp(this.repo.load(), filter);
  }

  async getRun(id: string): Promise<RunDetail> {
    await this.tick();
    return getRunOp(this.repo.load(), id);
  }

  async startRun(req: StartRunRequest): Promise<RunDetail> {
    await this.tick();
    const store = this.repo.load();
    const created = startRunOp(store, req);
    this.repo.save(store);
    return created;
  }

  async getExternalOp(idOrRunId: string): Promise<ExternalOp> {
    await this.tick();
    return getExternalOpOp(this.repo.load(), idOrRunId);
  }

  async reconcileExternalOp(
    idOrRunId: string,
    req: ReconcileExternalOpRequest,
  ): Promise<ExternalOp> {
    await this.tick();
    const store = this.repo.load();
    const updated = reconcileExternalOpOp(store, idOrRunId, req);
    this.repo.save(store);
    return updated;
  }

  async reconcileRun(id: string, req: ReconcileRequest): Promise<RunDetail> {
    await this.tick();
    const store = this.repo.load();
    const updated = reconcileRunOp(store, id, req);
    this.repo.save(store);
    return updated;
  }

  async listApprovals(status?: ApprovalStatus): Promise<Approval[]> {
    await this.tick();
    return listApprovalsOp(this.repo.load(), status);
  }

  async getApproval(id: string): Promise<Approval> {
    await this.tick();
    return getApprovalOp(this.repo.load(), id);
  }

  async decideApproval(id: string, req: DecideApprovalRequest): Promise<Approval> {
    await this.tick();
    const store = this.repo.load();
    const decided = decideApprovalOp(store, id, req);
    this.repo.save(store);
    return decided;
  }

  async escalateApproval(id: string, req?: EscalateApprovalRequest): Promise<Approval> {
    await this.tick();
    const store = this.repo.load();
    const escalated = escalateApprovalOp(store, id, req);
    this.repo.save(store);
    return escalated;
  }

  async listQuarantines(runId?: string): Promise<QuarantineRecord[]> {
    await this.tick();
    return listQuarantinesOp(this.repo.load(), runId);
  }

  async getQuarantine(id: string): Promise<QuarantineRecord> {
    await this.tick();
    return getQuarantineOp(this.repo.load(), id);
  }

  async resolveQuarantine(id: string, req: ResolveQuarantineRequest): Promise<QuarantineRecord> {
    await this.tick();
    const store = this.repo.load();
    const resolved = resolveQuarantineOp(store, id, req);
    this.repo.save(store);
    return resolved;
  }

  /* ── Central de Integrações v2 & Conexões Multi-Conta ──────────────────── */

  async listConnectors(): Promise<ConnectorDefinition[]> {
    await this.tick();
    return listConnectorsOp(this.repo.load());
  }

  async getConnector(slug: string): Promise<ConnectorDefinition> {
    await this.tick();
    return getConnectorOp(slug, this.repo.load());
  }

  async listConnections(connectorSlug?: string): Promise<ConnectorConnection[]> {
    await this.tick();
    return listConnectionsOp(this.repo.load(), connectorSlug);
  }

  async createConnection(req: CreateConnectionRequest): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const created = createConnectionOp(store, req);
    this.repo.save(store);
    return created;
  }

  async updateConnection(id: string, req: UpdateConnectionRequest): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateConnectionOp(store, id, req);
    this.repo.save(store);
    return updated;
  }

  async testConnection(reqOrId: string | TestConnectionRequest): Promise<ConnectionTestResult> {
    await this.tick();
    const store = this.repo.load();
    const result = testConnectionOp(store, reqOrId);
    if (typeof reqOrId === "string") {
      this.repo.save(store);
    }
    return result;
  }

  async disconnectConnection(id: string): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const disconnected = disconnectConnectionOp(store, id);
    this.repo.save(store);
    return disconnected;
  }

  async initiateConnectionOAuth(connectionId: string): Promise<OAuthInitiationResult> {
    await this.tick();
    const store = this.repo.load();
    const initiated = initiateConnectionOAuthOp(store, connectionId);
    this.repo.save(store);
    return initiated;
  }

  async completeConnectionOAuth(req: CompleteConnectionOAuthRequest): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const completed = completeConnectionOAuthOp(store, req);
    this.repo.save(store);
    return completed;
  }

  async reauthorizeConnection(connectionId: string): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const reauthorized = reauthorizeConnectionOp(store, connectionId);
    this.repo.save(store);
    return reauthorized;
  }

  async listConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]> {
    await this.tick();
    return listConnectionCapabilitiesOp(this.repo.load(), connectionId);
  }

  async refreshConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]> {
    await this.tick();
    const store = this.repo.load();
    const caps = refreshConnectionCapabilitiesOp(store, connectionId);
    this.repo.save(store);
    return caps;
  }

  async upsertCustomHttpOperation(
    connectionId: string,
    op: UpsertCustomHttpOperationRequest,
  ): Promise<ConnectorCapability> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertCustomHttpOperationOp(store, connectionId, op);
    this.repo.save(store);
    return saved;
  }

  async listConnectionUsage(
    connectionId: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<ConnectionUsageLog>> {
    await this.tick();
    return listConnectionUsageOp(this.repo.load(), connectionId, page);
  }

  /* ── Central de Provedores de IA (BYOK) & Fallback ─────────────────────── */

  async listAiProviders(): Promise<AiProviderConfig[]> {
    await this.tick();
    return listAiProvidersOp(this.repo.load());
  }

  async upsertAiProvider(req: UpsertAiProviderRequest): Promise<AiProviderConfig> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertAiProviderOp(store, req);
    this.repo.save(store);
    return saved;
  }

  async addAiProviderKey(
    providerId: string,
    req: AddAiProviderKeyRequest,
  ): Promise<AiProviderConfig> {
    await this.tick();
    const store = this.repo.load();
    const updated = addAiProviderKeyOp(store, providerId, req);
    this.repo.save(store);
    return updated;
  }

  async revokeAiProviderKey(providerId: string, keyId: string): Promise<AiProviderConfig> {
    await this.tick();
    const store = this.repo.load();
    const updated = revokeAiProviderKeyOp(store, providerId, keyId);
    this.repo.save(store);
    return updated;
  }

  async validateAiKeyFormat(
    providerId: string,
    keyId: string,
  ): Promise<AiKeyFormatValidationResult> {
    await this.tick();
    const store = this.repo.load();
    const result = validateAiKeyFormatDemoOp(store, providerId, keyId);
    this.repo.save(store);
    return result;
  }

  async setDefaultAiModel(providerId: string, modelId: string): Promise<AiProviderConfig> {
    await this.tick();
    const store = this.repo.load();
    const updated = setDefaultAiModelOp(store, providerId, modelId);
    this.repo.save(store);
    return updated;
  }

  async getAiFallbackPolicy(): Promise<AiFallbackPolicy> {
    await this.tick();
    return getAiFallbackPolicyOp(this.repo.load());
  }

  async saveAiFallbackPolicy(policy: SaveAiFallbackPolicyRequest): Promise<AiFallbackPolicy> {
    await this.tick();
    const store = this.repo.load();
    const saved = saveAiFallbackPolicyOp(store, policy);
    this.repo.save(store);
    return saved;
  }

  /* ── Cofre de Variáveis e Segredos ─────────────────────────────────────── */

  async listVariables(env?: VariableEnvironment): Promise<EnvironmentVariable[]> {
    await this.tick();
    return listVariablesOp(this.repo.load(), env);
  }

  async upsertVariable(req: UpsertVariableRequest): Promise<EnvironmentVariable> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertVariableOp(store, req);
    this.repo.save(store);
    return saved;
  }

  async deleteVariable(id: string): Promise<void> {
    await this.tick();
    const store = this.repo.load();
    deleteVariableOp(store, id);
    this.repo.save(store);
  }

  /* ── Servidores MCP Governados (Etapa 22) ──────────────────────────────── */

  async discoverMcpServer(req: DiscoverMcpServerRequest): Promise<McpServerDiscoveryResult> {
    await this.tick();
    return discoverMcpServerOp(this.repo.load(), req);
  }

  async createMcpConnection(req: CreateMcpConnectionRequest): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const created = createMcpConnectionOp(store, req);
    this.repo.save(store);
    return created;
  }

  async updateMcpToolPolicies(
    connectionId: string,
    req: UpdateMcpToolPoliciesRequest,
  ): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateMcpToolPoliciesOp(store, connectionId, req);
    this.repo.save(store);
    return updated;
  }

  async approveMcpToolChange(connectionId: string, toolKey: string): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const updated = approveMcpToolChangeOp(store, connectionId, toolKey);
    this.repo.save(store);
    return updated;
  }

  async checkMcpServerChanges(connectionId: string): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const updated = checkMcpServerChangesOp(store, connectionId);
    this.repo.save(store);
    return updated;
  }

  async listMcpDomainRules(): Promise<McpDomainAllowlistRule[]> {
    await this.tick();
    return listMcpDomainRulesOp(this.repo.load());
  }

  async upsertMcpDomainRule(req: UpsertMcpDomainRuleRequest): Promise<McpDomainAllowlistRule> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertMcpDomainRuleOp(store, req);
    this.repo.save(store);
    return saved;
  }

  async deleteMcpDomainRule(id: string): Promise<void> {
    await this.tick();
    const store = this.repo.load();
    deleteMcpDomainRuleOp(store, id);
    this.repo.save(store);
  }

  /* ── Estúdio de Agentes de IA & Orquestração Multi-Agente (LV-11) ──────── */

  async listAgents(): Promise<AgentEntity[]> {
    await this.tick();
    return listAgentsOp(this.repo.load());
  }

  async getAgent(id: string): Promise<AgentEntity> {
    await this.tick();
    return getAgentOp(this.repo.load(), id);
  }

  async createAgent(req: CreateAgentRequest): Promise<AgentEntity> {
    await this.tick();
    const store = this.repo.load();
    const created = createAgentOp(store, req);
    this.repo.save(store);
    return created;
  }

  async updateAgent(id: string, req: UpdateAgentRequest): Promise<AgentEntity> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateAgentOp(store, id, req);
    this.repo.save(store);
    return updated;
  }

  async duplicateAgent(id: string): Promise<AgentEntity> {
    await this.tick();
    const store = this.repo.load();
    const duplicated = duplicateAgentOp(store, id);
    this.repo.save(store);
    return duplicated;
  }

  async restoreAgentVersion(id: string, version: number): Promise<AgentEntity> {
    await this.tick();
    const store = this.repo.load();
    const restored = restoreAgentVersionOp(store, id, version);
    this.repo.save(store);
    return restored;
  }

  async runAgentPlayground(id: string, prompt: string): Promise<AgentPlaygroundMessage> {
    await this.tick();
    return runAgentPlaygroundDemoOp(this.repo.load(), id, prompt);
  }

  /* ── Gestão de Equipe, Departamentos Dinâmicos, RBAC, Freeze & Segurança (LV-13) ── */

  async listDepartments(): Promise<DepartmentEntity[]> {
    await this.tick();
    return listDepartmentsOp(this.repo.load());
  }

  async upsertDepartment(req: UpsertDepartmentRequest): Promise<DepartmentEntity> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertDepartmentOp(store, req);
    this.repo.save(store);
    return saved;
  }

  async deleteDepartment(id: string): Promise<void> {
    await this.tick();
    const store = this.repo.load();
    deleteDepartmentOp(store, id);
    this.repo.save(store);
  }

  async listTeams(): Promise<TeamEntity[]> {
    await this.tick();
    return listTeamsOp(this.repo.load());
  }

  async upsertTeam(req: UpsertTeamRequest): Promise<TeamEntity> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertTeamOp(store, req);
    this.repo.save(store);
    return saved;
  }

  async listRoles(): Promise<CustomRoleEntity[]> {
    await this.tick();
    return listRolesOp(this.repo.load());
  }

  async upsertRole(req: UpsertRoleRequest): Promise<CustomRoleEntity> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertRoleOp(store, req);
    this.repo.save(store);
    return saved;
  }

  async listMembers(page?: PageRequest): Promise<PaginatedResponse<OrganizationMember>> {
    await this.tick();
    return listMembersOp(this.repo.load(), page);
  }

  async getMemberActivitySummary(memberId: string): Promise<MemberActivitySummary> {
    await this.tick();
    return getMemberActivitySummaryOp(this.repo.load(), memberId);
  }

  async inviteMember(req: InviteMemberRequest): Promise<OrganizationMember> {
    await this.tick();
    const store = this.repo.load();
    const invited = inviteMemberOp(store, req);
    this.repo.save(store);
    return invited;
  }

  async updateMember(id: string, req: UpdateMemberRequest): Promise<OrganizationMember> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateMemberOp(store, id, req);
    this.repo.save(store);
    return updated;
  }

  async toggleMemberStatus(id: string): Promise<OrganizationMember> {
    await this.tick();
    const store = this.repo.load();
    const toggled = toggleMemberStatusOp(store, id);
    this.repo.save(store);
    return toggled;
  }

  async listFreezeWindows(): Promise<FreezeWindowEntity[]> {
    await this.tick();
    return listFreezeWindowsOp(this.repo.load());
  }

  async upsertFreezeWindow(req: UpsertFreezeWindowRequest): Promise<FreezeWindowEntity> {
    await this.tick();
    const store = this.repo.load();
    const saved = upsertFreezeWindowOp(store, req);
    this.repo.save(store);
    return saved;
  }

  async deleteFreezeWindow(id: string): Promise<void> {
    await this.tick();
    const store = this.repo.load();
    deleteFreezeWindowOp(store, id);
    this.repo.save(store);
  }

  async getOrgSecuritySettings(): Promise<OrgSecuritySettings> {
    await this.tick();
    return getOrgSecuritySettingsOp(this.repo.load());
  }

  async saveOrgSecuritySettings(req: SaveOrgSecuritySettingsRequest): Promise<OrgSecuritySettings> {
    await this.tick();
    const store = this.repo.load();
    const saved = saveOrgSecuritySettingsOp(store, req);
    this.repo.save(store);
    return saved;
  }

  /* ── Templates Multi-Segmento, Notificações & Cotas/Telemetria ─────────── */

  async listTemplates(kind?: TemplateKind, segment?: TemplateSegment): Promise<TemplateItem[]> {
    await this.tick();
    return listTemplatesOp(kind, segment);
  }

  async installTemplate(templateId: string): Promise<InstalledTemplateResult> {
    await this.tick();
    const store = this.repo.load();
    const installed = installTemplateOp(store, templateId);
    this.repo.save(store);
    return installed;
  }

  async listNotifications(page?: PageRequest): Promise<PaginatedResponse<NotificationItem>> {
    await this.tick();
    return listNotificationsOp(this.repo.load(), page);
  }

  async markNotificationRead(id: string): Promise<NotificationItem> {
    await this.tick();
    const store = this.repo.load();
    const updated = markNotificationReadOp(store, id);
    this.repo.save(store);
    return updated;
  }

  async markAllNotificationsRead(): Promise<NotificationItem[]> {
    await this.tick();
    const store = this.repo.load();
    const updated = markAllNotificationsReadOp(store);
    this.repo.save(store);
    return updated;
  }

  async getOrganizationUsage(): Promise<OrganizationUsageSummary> {
    await this.tick();
    return getOrganizationUsageOp(this.repo.load());
  }

  async requestCapacityRevision(
    req: CreateCapacityRevisionRequest,
  ): Promise<CapacityRevisionRequest> {
    await this.tick();
    const store = this.repo.load();
    const created = requestCapacityRevisionOp(store, req);
    this.repo.save(store);
    return created;
  }

  async listCapacityRevisionRequests(orgId?: string): Promise<CapacityRevisionRequest[]> {
    await this.tick();
    return listCapacityRevisionRequestsOp(this.repo.load(), orgId);
  }

  async updateOrganizationEntitlements(
    orgId: string,
    req: UpdateOrganizationEntitlementsRequest,
  ): Promise<OrganizationEntitlements> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateOrganizationEntitlementsOp(store, orgId, req);
    this.repo.save(store);
    return updated;
  }

  /* ── Painel Executivo Vértice Multi-Tenant (LV-15 / LV-16) ─────────────── */

  async getPlatformOverview(): Promise<PlatformOverviewMetrics> {
    await this.tick();
    return getPlatformOverviewOp(this.repo.load());
  }

  async getPlatformAdminDetails(): Promise<PlatformAdminDetails> {
    await this.tick();
    return getPlatformAdminDetailsOp(this.repo.load());
  }

  async createOrganization(req: CreateOrganizationRequest): Promise<OrganizationSummary> {
    await this.tick();
    const store = this.repo.load();
    const created = createOrganizationOp(store, req);
    this.repo.save(store);
    return created;
  }

  async updateOrganizationAdmin(
    orgId: string,
    req: UpdateOrganizationAdminRequest,
  ): Promise<OrganizationSummary> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateOrganizationAdminOp(store, orgId, req);
    this.repo.save(store);
    return updated;
  }

  async updateGlobalConnectorAvailability(
    slug: string,
    availability: ConnectorAvailability,
  ): Promise<ConnectorDefinition> {
    await this.tick();
    const store = this.repo.load();
    const updated = updateGlobalConnectorAvailabilityOp(store, slug, availability);
    this.repo.save(store);
    return updated;
  }

  async listGlobalSupportTickets(): Promise<SupportTicket[]> {
    await this.tick();
    return listGlobalSupportTicketsOp(this.repo.load());
  }

  async resolveSupportTicket(
    ticketId: string,
    nextStatus: "in_progress" | "resolved" = "resolved",
  ): Promise<SupportTicket> {
    await this.tick();
    const store = this.repo.load();
    const updated = resolveSupportTicketDemoOp(store, ticketId, nextStatus);
    this.repo.save(store);
    return updated;
  }

  /* ── Visão Executiva ───────────────────────────────────────────────────── */

  async getOperationsOverview(filter: OverviewFilter) {
    await this.tick();
    const store = this.repo.load();
    return computeOverview(scopeStoreForOrg(store, getActiveOrgId(store)), filter);
  }

  async getNavigationCounts(): Promise<NavigationCounts> {
    await this.tick();
    const store = this.repo.load();
    return computeNavigationCounts(scopeStoreForOrg(store, getActiveOrgId(store)));
  }

  /* ── IPrototypeTools (Exclusivo Modo Protótipo Local) ──────────────────── */

  async switchDemoRole(role: PlatformRole): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = switchDemoRoleOp(
      store.organizations,
      store.session,
      role,
      store.roles,
      store.members,
    );
    this.repo.save(store);
    return next;
  }

  async unlockCeoTestMode(passcode: string): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = unlockCeoTestModeOp(store.organizations, store.session, passcode);
    this.repo.save(store);
    return next;
  }

  async getDemoAccessHints(): Promise<DemoAccessHints> {
    return getDemoAccessHintsOp();
  }

  async getLatestPasswordResetToken(email: string): Promise<string | null> {
    await this.tick();
    return getLatestPasswordResetTokenOp(this.repo.load(), email);
  }

  async setSimulatedMfaEnrolled(enrolled: boolean): Promise<UserProfile> {
    await this.tick();
    const store = this.repo.load();
    const updated = setSimulatedMfaEnrolledOp(store, enrolled);
    this.repo.save(store);
    return updated;
  }

  async simulateMcpDrift(
    connectionId: string,
    kind: McpToolChangeKind,
  ): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const updated = simulateMcpDriftOp(store, connectionId, kind);
    this.repo.save(store);
    return updated;
  }

  async requestPlanChangeDemo(newPlan: OrganizationPlan): Promise<OrganizationSummary> {
    await this.tick();
    const store = this.repo.load();
    const updated = requestPlanChangeDemoOp(store, newPlan);
    this.repo.save(store);
    return updated;
  }

  async exportPrototypeSnapshot(): Promise<PrototypeSnapshot> {
    await this.tick();
    const store = this.repo.load();
    const activeOrgId = getActiveOrgId(store);
    const scoped = scopeStoreForOrg(store, activeOrgId);
    return {
      mock_prototype: true,
      schema_version: store.version,
      storage_key: MOCK_STORE_KEY,
      organization_id: activeOrgId,
      exported_at: new Date().toISOString(),
      counts: {
        workflows: scoped.workflows.length,
        runs: scoped.runs.length,
        pending_approvals: scoped.approvals.filter((a) => a.status === "pending").length,
        open_quarantines: scoped.quarantine.filter((q) => q.status === "open").length,
        uncertain_external_ops: scoped.external_ops.filter((op) => op.status === "uncertain")
          .length,
      },
      data: {
        workflows: clone(scoped.workflows),
        runs: clone(scoped.runs),
        approvals: clone(scoped.approvals),
        quarantine: clone(scoped.quarantine),
        external_ops: clone(scoped.external_ops),
      },
    };
  }

  async resetPrototypeStore(): Promise<void> {
    await this.tick();
    const prev = this.repo.load();
    const keepCeoSession =
      prev.session.ceo_session_unlocked === true &&
      prev.session.user.platform_role === "super_admin";
    this.resetStore();
    const fresh = this.repo.load();
    if (keepCeoSession) {
      fresh.session.authenticated = true;
      fresh.session.ceo_session_unlocked = true;
      fresh.session.user.name = prev.session.user.name;
      fresh.session.user.email = prev.session.user.email;
      fresh.session.user.role_id = "role_platform_super_admin";
      fresh.session.user.platform_role = "super_admin";
      fresh.session.user.approval_ceiling_cents = null;
      fresh.session.user.organization_ids = fresh.organizations.map((o) => o.id);
      this.repo.save(fresh);
    }
  }
}
