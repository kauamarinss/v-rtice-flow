import {
  VerticeApiError,
  type AcceptInviteRequest,
  type AddAiProviderKeyRequest,
  type AgentEntity,
  type AgentPlaygroundMessage,
  type AiFallbackPolicy,
  type AiKeyFormatValidationResult,
  type AiProviderConfig,
  type Approval,
  type ApprovalStatus,
  type AuthenticatedSession,
  type CapacityRevisionRequest,
  type CompleteConnectionOAuthRequest,
  type ConnectionTestResult,
  type ConnectionUsageLog,
  type ConnectorAvailability,
  type ConnectorCapability,
  type ConnectorConnection,
  type ConnectorDefinition,
  type CreateAgentRequest,
  type CreateCapacityRevisionRequest,
  type CreateConnectionRequest,
  type CreateMcpConnectionRequest,
  type CreateOrganizationRequest,
  type CreateWorkflowRequest,
  type CustomRoleEntity,
  type DecideApprovalRequest,
  type DeletionResult,
  type DemoAccessHints,
  type DepartmentEntity,
  type DiscoverMcpServerRequest,
  type EnvironmentVariable,
  type EscalateApprovalRequest,
  type ExternalOp,
  type FreezeWindowEntity,
  type IPrototypeTools,
  type IVerticeApiClient,
  type InstalledTemplateResult,
  type InviteMemberRequest,
  type InviteTokenResolution,
  type McpDomainAllowlistRule,
  type McpServerDiscoveryResult,
  type McpToolChangeKind,
  type MemberActivitySummary,
  type MockFailureModeConfig,
  type NavigationCounts,
  type NodeTestResult,
  type NotificationItem,
  type NotificationPreferences,
  type OAuthInitiationResult,
  type OperationsOverview,
  type OrgSecuritySettings,
  type OrganizationEntitlements,
  type OrganizationMember,
  type OrganizationPlan,
  type OrganizationSummary,
  type OrganizationUsageSummary,
  type OverviewFilter,
  type PageRequest,
  type PaginatedResponse,
  type PatchDraftRequest,
  type PermissionKey,
  type PlatformAdminDetails,
  type PlatformOverviewMetrics,
  type PlatformRole,
  type PrototypeSnapshot,
  type QuarantineRecord,
  type ReconcileExternalOpRequest,
  type ReconcileRequest,
  type ResolveQuarantineRequest,
  type RunDetail,
  type RunFilter,
  type RunSummary,
  type SaveAiFallbackPolicyRequest,
  type SaveOrgSecuritySettingsRequest,
  type SessionState,
  type StartRunRequest,
  type SupportTicket,
  type TeamEntity,
  type TemplateItem,
  type TemplateKind,
  type TemplateSegment,
  type TestConnectionRequest,
  type TransitionWorkflowStatusRequest,
  type UpdateAgentRequest,
  type UpdateConnectionRequest,
  type UpdateMcpToolPoliciesRequest,
  type UpdateMemberRequest,
  type UpdateMyProfileRequest,
  type UpdateOrganizationAdminRequest,
  type UpdateOrganizationEntitlementsRequest,
  type UpsertAiProviderRequest,
  type UpsertCustomHttpOperationRequest,
  type UpsertDepartmentRequest,
  type UpsertFreezeWindowRequest,
  type UpsertMcpDomainRuleRequest,
  type UpsertRoleRequest,
  type UpsertTeamRequest,
  type UpsertVariableRequest,
  type UserProfile,
  type ValidationReport,
  type VariableEnvironment,
  type WorkflowDetail,
  type WorkflowFilter,
  type WorkflowGraph,
  type WorkflowSummary,
} from "@/types/verticeApi";
import { resolveEffectivePermissions } from "@/domain/permissions";
import { computeNavigationCounts, computeOverview } from "./mockOverview";
import { getDemoAccessHintsOp } from "./mock/demoCredentials";
import {
  LEGACY_MOCK_STORE_KEY,
  MOCK_STORE_KEY,
  MockStoreRepository,
  clone,
  getActiveOrgId,
  scopeStoreForOrg,
  type MockStore,
} from "./mock/store";
import {
  acceptInviteDemoOp,
  confirmPasswordResetOp,
  createOrganizationOp,
  deleteOrganizationOp,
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
  deleteWorkflowOp,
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
  deleteMcpServerOp,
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
  deleteAgentOp,
  deleteAiProviderOp,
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
  removeTeamMemberOp,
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

type AsyncApiMethodKey = Exclude<keyof IVerticeApiClient, "isMockMode">;

/**
 * Lista exata de métodos públicos de `IVerticeApiClient` isentos da exigência de sessão autenticada (401).
 */
const PUBLIC_API_METHODS: ReadonlySet<AsyncApiMethodKey> = new Set<AsyncApiMethodKey>([
  "getSession",
  "login",
  "logout",
  "resolveInviteToken",
  "acceptInvite",
  "requestPasswordReset",
  "confirmPasswordReset",
]);

function isolateSerialized<T>(value: T): T {
  if (value === undefined) return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

interface ExecuteApiOptions {
  save?: boolean;
  requiredPermission?: PermissionKey;
  requireSuperAdmin?: boolean;
}

/**
 * Fachada do cliente mock multi-tenant: implementa tanto o contrato de produção FastAPI
 * (`IVerticeApiClient`) quanto os utilitários locais de demonstração (`IPrototypeTools`),
 * com persistência em localStorage (fallback em memória no SSR).
 */
export class MockVerticeApiClient implements IVerticeApiClient, IPrototypeTools {
  readonly isMockMode = true;
  private readonly repo = new MockStoreRepository();
  private failureMode: MockFailureModeConfig | null = null;

  constructor(private readonly latencyMs = 120) {}

  resetStore() {
    this.failureMode = null;
    this.repo.reset();
  }

  private async tick() {
    if (this.latencyMs > 0) await delay(this.latencyMs);
  }

  private maybeThrowInjectedFailure(method: AsyncApiMethodKey): void {
    const config = this.failureMode;
    if (!config) return;
    if (config.method !== undefined && config.method !== method) return;
    throw new VerticeApiError(
      config.code,
      config.status,
      config.message ?? `Falha simulada (${config.status} ${config.code}) em ${method}.`,
    );
  }

  private resolvePermissionsForStore(store: MockStore) {
    const session = resolveSessionState(
      store.organizations,
      store.session,
      store.roles,
      store.members,
    );
    const orgId = getActiveOrgId(store);
    return resolveEffectivePermissions({
      session,
      roles: store.roles.filter((r) => r.organization_id === orgId),
      securitySettings: store.org_security_settings[orgId] ?? null,
      freezeWindows: store.freeze_windows.filter((fw) => fw.organization_id === orgId),
    });
  }

  private assertPermission(store: MockStore, permission: PermissionKey): void {
    const effective = this.resolvePermissionsForStore(store);
    if (!effective.permissions.has(permission)) {
      throw new VerticeApiError("FORBIDDEN", 403, "Permissão insuficiente para esta operação.");
    }
  }

  private assertSuperAdmin(store: MockStore): void {
    const effective = this.resolvePermissionsForStore(store);
    if (effective.platformRole !== "super_admin") {
      throw new VerticeApiError("FORBIDDEN", 403, "Permissão insuficiente para esta operação.");
    }
  }

  private async executeApi<T>(
    method: AsyncApiMethodKey,
    handler: (store: MockStore) => T,
    options?: ExecuteApiOptions,
  ): Promise<T> {
    await this.tick();
    this.maybeThrowInjectedFailure(method);

    const store = this.repo.load();

    if (!PUBLIC_API_METHODS.has(method) && !store.session.authenticated) {
      throw new VerticeApiError("UNAUTHORIZED", 401, "Sessão não autenticada.");
    }

    if (options?.requireSuperAdmin) {
      this.assertSuperAdmin(store);
    }

    if (options?.requiredPermission) {
      this.assertPermission(store, options.requiredPermission);
    }

    const result = handler(store);
    if (options?.save) {
      this.repo.save(store);
    }
    return isolateSerialized(result);
  }

  /* ── Sessão & Multi-Tenant ─────────────────────────────────────────────── */

  getSession(): Promise<SessionState> {
    return this.executeApi("getSession", (store) =>
      resolveSessionState(store.organizations, store.session, store.roles, store.members),
    );
  }

  listOrganizations(): Promise<OrganizationSummary[]> {
    return this.executeApi("listOrganizations", (store) =>
      listOrganizationsOp(store.organizations),
    );
  }

  switchOrganization(orgId: string): Promise<SessionState> {
    return this.executeApi(
      "switchOrganization",
      (store) =>
        switchOrganizationOp(store.organizations, store.session, orgId, store.roles, store.members),
      { save: true },
    );
  }

  enterCeoSupportMode(orgId: string, reason: string): Promise<SessionState> {
    return this.executeApi(
      "enterCeoSupportMode",
      (store) => enterCeoSupportModeOp(store, orgId, reason),
      { save: true },
    );
  }

  exitCeoSupportMode(): Promise<SessionState> {
    return this.executeApi("exitCeoSupportMode", (store) => exitCeoSupportModeOp(store), {
      save: true,
    });
  }

  login(email: string, password: string): Promise<AuthenticatedSession> {
    return this.executeApi(
      "login",
      (store) =>
        loginDemoOp(
          store.organizations,
          store.session,
          email,
          password,
          store.roles,
          store.members,
        ),
      { save: true },
    );
  }

  logout(): Promise<SessionState> {
    return this.executeApi("logout", (store) => logoutDemoOp(store.organizations, store.session), {
      save: true,
    });
  }

  requestPasswordReset(email: string): Promise<void> {
    return this.executeApi(
      "requestPasswordReset",
      (store) => {
        requestPasswordResetOp(store, email);
      },
      { save: true },
    );
  }

  confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    return this.executeApi(
      "confirmPasswordReset",
      (store) => {
        confirmPasswordResetOp(store, token, newPassword);
      },
      { save: true },
    );
  }

  resolveInviteToken(token: string): Promise<InviteTokenResolution> {
    return this.executeApi("resolveInviteToken", (store) => resolveInviteTokenOp(store, token));
  }

  acceptInvite(token: string, req: AcceptInviteRequest): Promise<SessionState> {
    return this.executeApi("acceptInvite", (store) => acceptInviteDemoOp(store, token, req), {
      save: true,
    });
  }

  getMyProfile(): Promise<UserProfile> {
    return this.executeApi("getMyProfile", (store) => getMyProfileOp(store));
  }

  updateMyProfile(req: UpdateMyProfileRequest): Promise<UserProfile> {
    return this.executeApi("updateMyProfile", (store) => updateMyProfileOp(store, req), {
      save: true,
    });
  }

  getNotificationPreferences(): Promise<NotificationPreferences> {
    return this.executeApi("getNotificationPreferences", (store) =>
      getNotificationPreferencesOp(store),
    );
  }

  updateNotificationPreferences(req: NotificationPreferences): Promise<NotificationPreferences> {
    return this.executeApi(
      "updateNotificationPreferences",
      (store) => updateNotificationPreferencesOp(store, req),
      { save: true },
    );
  }

  /* ── Automações (Workflows) ────────────────────────────────────────────── */

  listWorkflows(filter?: WorkflowFilter): Promise<PaginatedResponse<WorkflowSummary>> {
    return this.executeApi("listWorkflows", (store) => listWorkflowsOp(store, filter));
  }

  getWorkflow(id: string): Promise<WorkflowDetail> {
    return this.executeApi("getWorkflow", (store) => getWorkflowOp(store, id));
  }

  createWorkflow(req: CreateWorkflowRequest): Promise<WorkflowDetail> {
    return this.executeApi("createWorkflow", (store) => createWorkflowOp(store, req), {
      save: true,
      requiredPermission: "workflows.edit",
    });
  }

  duplicateWorkflow(id: string): Promise<WorkflowDetail> {
    return this.executeApi("duplicateWorkflow", (store) => duplicateWorkflowOp(store, id), {
      save: true,
      requiredPermission: "workflows.edit",
    });
  }

  patchWorkflowDraft(id: string, req: PatchDraftRequest): Promise<WorkflowDetail> {
    return this.executeApi("patchWorkflowDraft", (store) => patchWorkflowDraftOp(store, id, req), {
      save: true,
      requiredPermission: "workflows.edit",
    });
  }

  transitionWorkflowStatus(
    id: string,
    req: TransitionWorkflowStatusRequest,
  ): Promise<WorkflowDetail> {
    return this.executeApi(
      "transitionWorkflowStatus",
      (store) => transitionWorkflowStatusOp(store, id, req),
      {
        save: true,
        requiredPermission:
          req.target_status === "published" ? "workflows.publish" : "workflows.edit",
      },
    );
  }

  /** Pré-checagem estrutural simulada no cliente — NÃO é o compilador do servidor. */
  validateWorkflow(id: string, draftGraph?: WorkflowGraph): Promise<ValidationReport> {
    return this.executeApi("validateWorkflow", (store) =>
      validateWorkflowOp(store, id, draftGraph),
    );
  }

  restoreWorkflowVersion(
    id: string,
    revision: number,
    expectedRevision: number,
  ): Promise<WorkflowDetail> {
    return this.executeApi(
      "restoreWorkflowVersion",
      (store) => restoreWorkflowVersionOp(store, id, revision, expectedRevision),
      { save: true, requiredPermission: "workflows.edit" },
    );
  }

  testWorkflowNode(
    workflowId: string,
    nodeId: string,
    draftGraph: WorkflowGraph,
  ): Promise<NodeTestResult> {
    return this.executeApi("testWorkflowNode", (store) =>
      testWorkflowNodeDemoOp(store, workflowId, nodeId, draftGraph),
    );
  }

  deleteWorkflow(workflowId: string): Promise<DeletionResult> {
    return this.executeApi("deleteWorkflow", (store) => deleteWorkflowOp(store, workflowId), {
      save: true,
      requiredPermission: "workflows.edit",
    });
  }

  /* ── Execuções, Aprovações, Quarentena e Reconciliação ─────────────────── */

  listRuns(filter: RunFilter = {}): Promise<PaginatedResponse<RunSummary>> {
    return this.executeApi("listRuns", (store) => listRunsOp(store, filter));
  }

  getRun(id: string): Promise<RunDetail> {
    return this.executeApi("getRun", (store) => getRunOp(store, id));
  }

  startRun(req: StartRunRequest): Promise<RunDetail> {
    return this.executeApi("startRun", (store) => startRunOp(store, req), {
      save: true,
      requiredPermission: req.mode === "production" ? "workflows.publish" : "workflows.edit",
    });
  }

  getExternalOp(idOrRunId: string): Promise<ExternalOp> {
    return this.executeApi("getExternalOp", (store) => getExternalOpOp(store, idOrRunId));
  }

  reconcileExternalOp(idOrRunId: string, req: ReconcileExternalOpRequest): Promise<ExternalOp> {
    return this.executeApi(
      "reconcileExternalOp",
      (store) => reconcileExternalOpOp(store, idOrRunId, req),
      { save: true, requiredPermission: "reconciliation.execute" },
    );
  }

  reconcileRun(id: string, req: ReconcileRequest): Promise<RunDetail> {
    return this.executeApi("reconcileRun", (store) => reconcileRunOp(store, id, req), {
      save: true,
      requiredPermission: "reconciliation.execute",
    });
  }

  listApprovals(status?: ApprovalStatus): Promise<Approval[]> {
    return this.executeApi("listApprovals", (store) => listApprovalsOp(store, status));
  }

  getApproval(id: string): Promise<Approval> {
    return this.executeApi("getApproval", (store) => getApprovalOp(store, id));
  }

  decideApproval(id: string, req: DecideApprovalRequest): Promise<Approval> {
    return this.executeApi("decideApproval", (store) => decideApprovalOp(store, id, req), {
      save: true,
      requiredPermission: "approvals.decide",
    });
  }

  escalateApproval(id: string, req?: EscalateApprovalRequest): Promise<Approval> {
    return this.executeApi("escalateApproval", (store) => escalateApprovalOp(store, id, req), {
      save: true,
      requiredPermission: "approvals.decide",
    });
  }

  listQuarantines(runId?: string): Promise<QuarantineRecord[]> {
    return this.executeApi("listQuarantines", (store) => listQuarantinesOp(store, runId));
  }

  getQuarantine(id: string): Promise<QuarantineRecord> {
    return this.executeApi("getQuarantine", (store) => getQuarantineOp(store, id));
  }

  resolveQuarantine(id: string, req: ResolveQuarantineRequest): Promise<QuarantineRecord> {
    return this.executeApi("resolveQuarantine", (store) => resolveQuarantineOp(store, id, req), {
      save: true,
      requiredPermission: "quarantine.resolve",
    });
  }

  /* ── Central de Integrações v2 & Conexões Multi-Conta ──────────────────── */

  listConnectors(): Promise<ConnectorDefinition[]> {
    return this.executeApi("listConnectors", (store) => listConnectorsOp(store));
  }

  getConnector(slug: string): Promise<ConnectorDefinition> {
    return this.executeApi("getConnector", (store) => getConnectorOp(slug, store));
  }

  listConnections(connectorSlug?: string): Promise<ConnectorConnection[]> {
    return this.executeApi("listConnections", (store) => listConnectionsOp(store, connectorSlug));
  }

  createConnection(req: CreateConnectionRequest): Promise<ConnectorConnection> {
    return this.executeApi("createConnection", (store) => createConnectionOp(store, req), {
      save: true,
      requiredPermission: "integrations.manage",
    });
  }

  updateConnection(id: string, req: UpdateConnectionRequest): Promise<ConnectorConnection> {
    return this.executeApi("updateConnection", (store) => updateConnectionOp(store, id, req), {
      save: true,
      requiredPermission: "integrations.manage",
    });
  }

  testConnection(reqOrId: string | TestConnectionRequest): Promise<ConnectionTestResult> {
    return this.executeApi("testConnection", (store) => testConnectionOp(store, reqOrId), {
      save: typeof reqOrId === "string",
    });
  }

  disconnectConnection(id: string): Promise<ConnectorConnection> {
    return this.executeApi("disconnectConnection", (store) => disconnectConnectionOp(store, id), {
      save: true,
      requiredPermission: "integrations.manage",
    });
  }

  initiateConnectionOAuth(connectionId: string): Promise<OAuthInitiationResult> {
    return this.executeApi(
      "initiateConnectionOAuth",
      (store) => initiateConnectionOAuthOp(store, connectionId),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  completeConnectionOAuth(req: CompleteConnectionOAuthRequest): Promise<ConnectorConnection> {
    return this.executeApi(
      "completeConnectionOAuth",
      (store) => completeConnectionOAuthOp(store, req),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  reauthorizeConnection(connectionId: string): Promise<ConnectorConnection> {
    return this.executeApi(
      "reauthorizeConnection",
      (store) => reauthorizeConnectionOp(store, connectionId),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  listConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]> {
    return this.executeApi("listConnectionCapabilities", (store) =>
      listConnectionCapabilitiesOp(store, connectionId),
    );
  }

  refreshConnectionCapabilities(connectionId: string): Promise<ConnectorCapability[]> {
    return this.executeApi(
      "refreshConnectionCapabilities",
      (store) => refreshConnectionCapabilitiesOp(store, connectionId),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  upsertCustomHttpOperation(
    connectionId: string,
    op: UpsertCustomHttpOperationRequest,
  ): Promise<ConnectorCapability> {
    return this.executeApi(
      "upsertCustomHttpOperation",
      (store) => upsertCustomHttpOperationOp(store, connectionId, op),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  listConnectionUsage(
    connectionId: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<ConnectionUsageLog>> {
    return this.executeApi("listConnectionUsage", (store) =>
      listConnectionUsageOp(store, connectionId, page),
    );
  }

  /* ── Central de Provedores de IA (BYOK) & Fallback ─────────────────────── */

  listAiProviders(): Promise<AiProviderConfig[]> {
    return this.executeApi("listAiProviders", (store) => listAiProvidersOp(store));
  }

  upsertAiProvider(req: UpsertAiProviderRequest): Promise<AiProviderConfig> {
    return this.executeApi("upsertAiProvider", (store) => upsertAiProviderOp(store, req), {
      save: true,
      requiredPermission: "ai_providers.manage",
    });
  }

  addAiProviderKey(providerId: string, req: AddAiProviderKeyRequest): Promise<AiProviderConfig> {
    return this.executeApi(
      "addAiProviderKey",
      (store) => addAiProviderKeyOp(store, providerId, req),
      { save: true, requiredPermission: "ai_providers.manage" },
    );
  }

  revokeAiProviderKey(providerId: string, keyId: string): Promise<AiProviderConfig> {
    return this.executeApi(
      "revokeAiProviderKey",
      (store) => revokeAiProviderKeyOp(store, providerId, keyId),
      { save: true, requiredPermission: "ai_providers.manage" },
    );
  }

  validateAiKeyFormat(providerId: string, keyId: string): Promise<AiKeyFormatValidationResult> {
    return this.executeApi(
      "validateAiKeyFormat",
      (store) => validateAiKeyFormatDemoOp(store, providerId, keyId),
      { save: true },
    );
  }

  setDefaultAiModel(providerId: string, modelId: string): Promise<AiProviderConfig> {
    return this.executeApi(
      "setDefaultAiModel",
      (store) => setDefaultAiModelOp(store, providerId, modelId),
      { save: true, requiredPermission: "ai_providers.manage" },
    );
  }

  getAiFallbackPolicy(): Promise<AiFallbackPolicy> {
    return this.executeApi("getAiFallbackPolicy", (store) => getAiFallbackPolicyOp(store));
  }

  saveAiFallbackPolicy(policy: SaveAiFallbackPolicyRequest): Promise<AiFallbackPolicy> {
    return this.executeApi(
      "saveAiFallbackPolicy",
      (store) => saveAiFallbackPolicyOp(store, policy),
      { save: true, requiredPermission: "ai_providers.manage" },
    );
  }

  deleteAiProvider(providerId: string): Promise<DeletionResult> {
    return this.executeApi("deleteAiProvider", (store) => deleteAiProviderOp(store, providerId), {
      save: true,
      requiredPermission: "ai_providers.manage",
    });
  }

  /* ── Cofre de Variáveis e Segredos ─────────────────────────────────────── */

  listVariables(env?: VariableEnvironment): Promise<EnvironmentVariable[]> {
    return this.executeApi("listVariables", (store) => listVariablesOp(store, env));
  }

  upsertVariable(req: UpsertVariableRequest): Promise<EnvironmentVariable> {
    return this.executeApi("upsertVariable", (store) => upsertVariableOp(store, req), {
      save: true,
      requiredPermission: "integrations.manage",
    });
  }

  deleteVariable(id: string): Promise<void> {
    return this.executeApi(
      "deleteVariable",
      (store) => {
        deleteVariableOp(store, id);
      },
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  /* ── Servidores MCP Governados (Etapa 22) ──────────────────────────────── */

  discoverMcpServer(req: DiscoverMcpServerRequest): Promise<McpServerDiscoveryResult> {
    return this.executeApi("discoverMcpServer", (store) => discoverMcpServerOp(store, req));
  }

  createMcpConnection(req: CreateMcpConnectionRequest): Promise<ConnectorConnection> {
    return this.executeApi("createMcpConnection", (store) => createMcpConnectionOp(store, req), {
      save: true,
      requiredPermission: "integrations.manage",
    });
  }

  updateMcpToolPolicies(
    connectionId: string,
    req: UpdateMcpToolPoliciesRequest,
  ): Promise<ConnectorConnection> {
    return this.executeApi(
      "updateMcpToolPolicies",
      (store) => updateMcpToolPoliciesOp(store, connectionId, req),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  approveMcpToolChange(connectionId: string, toolKey: string): Promise<ConnectorConnection> {
    return this.executeApi(
      "approveMcpToolChange",
      (store) => approveMcpToolChangeOp(store, connectionId, toolKey),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  checkMcpServerChanges(connectionId: string): Promise<ConnectorConnection> {
    return this.executeApi(
      "checkMcpServerChanges",
      (store) => checkMcpServerChangesOp(store, connectionId),
      { save: true, requiredPermission: "integrations.manage" },
    );
  }

  deleteMcpServer(connectionId: string): Promise<DeletionResult> {
    return this.executeApi("deleteMcpServer", (store) => deleteMcpServerOp(store, connectionId), {
      save: true,
      requiredPermission: "integrations.manage",
    });
  }

  listMcpDomainRules(): Promise<McpDomainAllowlistRule[]> {
    return this.executeApi("listMcpDomainRules", (store) => listMcpDomainRulesOp(store), {
      requireSuperAdmin: true,
    });
  }

  upsertMcpDomainRule(req: UpsertMcpDomainRuleRequest): Promise<McpDomainAllowlistRule> {
    return this.executeApi("upsertMcpDomainRule", (store) => upsertMcpDomainRuleOp(store, req), {
      save: true,
      requireSuperAdmin: true,
    });
  }

  deleteMcpDomainRule(id: string): Promise<void> {
    return this.executeApi(
      "deleteMcpDomainRule",
      (store) => {
        deleteMcpDomainRuleOp(store, id);
      },
      { save: true, requireSuperAdmin: true },
    );
  }

  /* ── Estúdio de Agentes de IA & Orquestração Multi-Agente (LV-11) ──────── */

  listAgents(): Promise<AgentEntity[]> {
    return this.executeApi("listAgents", (store) => listAgentsOp(store));
  }

  getAgent(id: string): Promise<AgentEntity> {
    return this.executeApi("getAgent", (store) => getAgentOp(store, id));
  }

  createAgent(req: CreateAgentRequest): Promise<AgentEntity> {
    return this.executeApi("createAgent", (store) => createAgentOp(store, req), {
      save: true,
      requiredPermission: "agents.manage",
    });
  }

  updateAgent(id: string, req: UpdateAgentRequest): Promise<AgentEntity> {
    return this.executeApi("updateAgent", (store) => updateAgentOp(store, id, req), {
      save: true,
      requiredPermission: "agents.manage",
    });
  }

  duplicateAgent(id: string): Promise<AgentEntity> {
    return this.executeApi("duplicateAgent", (store) => duplicateAgentOp(store, id), {
      save: true,
      requiredPermission: "agents.manage",
    });
  }

  restoreAgentVersion(id: string, version: number): Promise<AgentEntity> {
    return this.executeApi(
      "restoreAgentVersion",
      (store) => restoreAgentVersionOp(store, id, version),
      { save: true, requiredPermission: "agents.manage" },
    );
  }

  runAgentPlayground(id: string, prompt: string): Promise<AgentPlaygroundMessage> {
    return this.executeApi("runAgentPlayground", (store) =>
      runAgentPlaygroundDemoOp(store, id, prompt),
    );
  }

  deleteAgent(agentId: string): Promise<DeletionResult> {
    return this.executeApi("deleteAgent", (store) => deleteAgentOp(store, agentId), {
      save: true,
      requiredPermission: "agents.manage",
    });
  }

  /* ── Gestão de Equipe, Departamentos Dinâmicos, RBAC, Freeze & Segurança (LV-13) ── */

  listDepartments(): Promise<DepartmentEntity[]> {
    return this.executeApi("listDepartments", (store) => listDepartmentsOp(store));
  }

  upsertDepartment(req: UpsertDepartmentRequest): Promise<DepartmentEntity> {
    return this.executeApi("upsertDepartment", (store) => upsertDepartmentOp(store, req), {
      save: true,
      requiredPermission: "team.manage",
    });
  }

  deleteDepartment(id: string): Promise<void> {
    return this.executeApi(
      "deleteDepartment",
      (store) => {
        deleteDepartmentOp(store, id);
      },
      { save: true, requiredPermission: "team.manage" },
    );
  }

  listTeams(): Promise<TeamEntity[]> {
    return this.executeApi("listTeams", (store) => listTeamsOp(store));
  }

  upsertTeam(req: UpsertTeamRequest): Promise<TeamEntity> {
    return this.executeApi("upsertTeam", (store) => upsertTeamOp(store, req), {
      save: true,
      requiredPermission: "team.manage",
    });
  }

  listRoles(): Promise<CustomRoleEntity[]> {
    return this.executeApi("listRoles", (store) => listRolesOp(store));
  }

  upsertRole(req: UpsertRoleRequest): Promise<CustomRoleEntity> {
    return this.executeApi("upsertRole", (store) => upsertRoleOp(store, req), {
      save: true,
      requiredPermission: "team.manage",
    });
  }

  listMembers(page?: PageRequest): Promise<PaginatedResponse<OrganizationMember>> {
    return this.executeApi("listMembers", (store) => listMembersOp(store, page));
  }

  getMemberActivitySummary(memberId: string): Promise<MemberActivitySummary> {
    return this.executeApi("getMemberActivitySummary", (store) =>
      getMemberActivitySummaryOp(store, memberId),
    );
  }

  inviteMember(req: InviteMemberRequest): Promise<OrganizationMember> {
    return this.executeApi("inviteMember", (store) => inviteMemberOp(store, req), {
      save: true,
      requiredPermission: "team.manage",
    });
  }

  updateMember(id: string, req: UpdateMemberRequest): Promise<OrganizationMember> {
    return this.executeApi("updateMember", (store) => updateMemberOp(store, id, req), {
      save: true,
      requiredPermission: "team.manage",
    });
  }

  toggleMemberStatus(id: string): Promise<OrganizationMember> {
    return this.executeApi("toggleMemberStatus", (store) => toggleMemberStatusOp(store, id), {
      save: true,
      requiredPermission: "team.manage",
    });
  }

  removeTeamMember(memberId: string): Promise<DeletionResult> {
    return this.executeApi("removeTeamMember", (store) => removeTeamMemberOp(store, memberId), {
      save: true,
      requiredPermission: "team.manage",
    });
  }

  listFreezeWindows(): Promise<FreezeWindowEntity[]> {
    return this.executeApi("listFreezeWindows", (store) => listFreezeWindowsOp(store));
  }

  upsertFreezeWindow(req: UpsertFreezeWindowRequest): Promise<FreezeWindowEntity> {
    return this.executeApi("upsertFreezeWindow", (store) => upsertFreezeWindowOp(store, req), {
      save: true,
      requiredPermission: "settings.manage",
    });
  }

  deleteFreezeWindow(id: string): Promise<void> {
    return this.executeApi(
      "deleteFreezeWindow",
      (store) => {
        deleteFreezeWindowOp(store, id);
      },
      { save: true, requiredPermission: "settings.manage" },
    );
  }

  getOrgSecuritySettings(): Promise<OrgSecuritySettings> {
    return this.executeApi("getOrgSecuritySettings", (store) => getOrgSecuritySettingsOp(store));
  }

  saveOrgSecuritySettings(req: SaveOrgSecuritySettingsRequest): Promise<OrgSecuritySettings> {
    return this.executeApi(
      "saveOrgSecuritySettings",
      (store) => saveOrgSecuritySettingsOp(store, req),
      { save: true, requiredPermission: "settings.manage" },
    );
  }

  /* ── Templates Multi-Segmento, Notificações & Cotas/Telemetria ─────────── */

  listTemplates(kind?: TemplateKind, segment?: TemplateSegment): Promise<TemplateItem[]> {
    return this.executeApi("listTemplates", () => listTemplatesOp(kind, segment));
  }

  installTemplate(templateId: string): Promise<InstalledTemplateResult> {
    const templateKind = listTemplatesOp().find((t) => t.id === templateId)?.kind;
    return this.executeApi("installTemplate", (store) => installTemplateOp(store, templateId), {
      save: true,
      requiredPermission: templateKind === "agent" ? "agents.manage" : "workflows.edit",
    });
  }

  listNotifications(page?: PageRequest): Promise<PaginatedResponse<NotificationItem>> {
    return this.executeApi("listNotifications", (store) => listNotificationsOp(store, page));
  }

  markNotificationRead(id: string): Promise<NotificationItem> {
    return this.executeApi("markNotificationRead", (store) => markNotificationReadOp(store, id), {
      save: true,
    });
  }

  markAllNotificationsRead(): Promise<NotificationItem[]> {
    return this.executeApi(
      "markAllNotificationsRead",
      (store) => markAllNotificationsReadOp(store),
      {
        save: true,
      },
    );
  }

  getOrganizationUsage(): Promise<OrganizationUsageSummary> {
    return this.executeApi("getOrganizationUsage", (store) => getOrganizationUsageOp(store));
  }

  requestCapacityRevision(req: CreateCapacityRevisionRequest): Promise<CapacityRevisionRequest> {
    return this.executeApi(
      "requestCapacityRevision",
      (store) => requestCapacityRevisionOp(store, req),
      { save: true, requiredPermission: "billing.view" },
    );
  }

  listCapacityRevisionRequests(orgId?: string): Promise<CapacityRevisionRequest[]> {
    return this.executeApi("listCapacityRevisionRequests", (store) =>
      listCapacityRevisionRequestsOp(store, orgId),
    );
  }

  updateOrganizationEntitlements(
    orgId: string,
    req: UpdateOrganizationEntitlementsRequest,
  ): Promise<OrganizationEntitlements> {
    return this.executeApi(
      "updateOrganizationEntitlements",
      (store) => updateOrganizationEntitlementsOp(store, orgId, req),
      { save: true, requireSuperAdmin: true },
    );
  }

  /* ── Painel Executivo Vértice Multi-Tenant (LV-15 / LV-16) ─────────────── */

  getPlatformOverview(): Promise<PlatformOverviewMetrics> {
    return this.executeApi("getPlatformOverview", (store) => getPlatformOverviewOp(store), {
      requireSuperAdmin: true,
    });
  }

  getPlatformAdminDetails(): Promise<PlatformAdminDetails> {
    return this.executeApi("getPlatformAdminDetails", (store) => getPlatformAdminDetailsOp(store), {
      requireSuperAdmin: true,
    });
  }

  createOrganization(req: CreateOrganizationRequest): Promise<OrganizationSummary> {
    return this.executeApi("createOrganization", (store) => createOrganizationOp(store, req), {
      save: true,
      requireSuperAdmin: true,
    });
  }

  updateOrganizationAdmin(
    orgId: string,
    req: UpdateOrganizationAdminRequest,
  ): Promise<OrganizationSummary> {
    return this.executeApi(
      "updateOrganizationAdmin",
      (store) => updateOrganizationAdminOp(store, orgId, req),
      { save: true, requireSuperAdmin: true },
    );
  }

  deleteOrganization(organizationId: string): Promise<DeletionResult> {
    return this.executeApi(
      "deleteOrganization",
      (store) => deleteOrganizationOp(store, organizationId),
      { save: true, requireSuperAdmin: true },
    );
  }

  updateGlobalConnectorAvailability(
    slug: string,
    availability: ConnectorAvailability,
  ): Promise<ConnectorDefinition> {
    return this.executeApi(
      "updateGlobalConnectorAvailability",
      (store) => updateGlobalConnectorAvailabilityOp(store, slug, availability),
      { save: true, requireSuperAdmin: true },
    );
  }

  listGlobalSupportTickets(): Promise<SupportTicket[]> {
    return this.executeApi(
      "listGlobalSupportTickets",
      (store) => listGlobalSupportTicketsOp(store),
      { requireSuperAdmin: true },
    );
  }

  resolveSupportTicket(
    ticketId: string,
    nextStatus: "in_progress" | "resolved" = "resolved",
  ): Promise<SupportTicket> {
    return this.executeApi(
      "resolveSupportTicket",
      (store) => resolveSupportTicketDemoOp(store, ticketId, nextStatus),
      { save: true, requireSuperAdmin: true },
    );
  }

  /* ── Visão Executiva ───────────────────────────────────────────────────── */

  getOperationsOverview(filter: OverviewFilter): Promise<OperationsOverview> {
    return this.executeApi("getOperationsOverview", (store) =>
      computeOverview(scopeStoreForOrg(store, getActiveOrgId(store)), filter),
    );
  }

  getNavigationCounts(): Promise<NavigationCounts> {
    return this.executeApi("getNavigationCounts", (store) =>
      computeNavigationCounts(scopeStoreForOrg(store, getActiveOrgId(store))),
    );
  }

  /* ── IPrototypeTools (Exclusivo Modo Protótipo Local — isento de 401/failureMode) ── */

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
    return isolateSerialized(next);
  }

  async unlockCeoTestMode(passcode: string): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = unlockCeoTestModeOp(store.organizations, store.session, passcode);
    this.repo.save(store);
    return isolateSerialized(next);
  }

  async getDemoAccessHints(): Promise<DemoAccessHints> {
    return isolateSerialized(getDemoAccessHintsOp());
  }

  async getLatestPasswordResetToken(email: string): Promise<string | null> {
    await this.tick();
    return isolateSerialized(getLatestPasswordResetTokenOp(this.repo.load(), email));
  }

  async setSimulatedMfaEnrolled(enrolled: boolean): Promise<UserProfile> {
    await this.tick();
    const store = this.repo.load();
    const updated = setSimulatedMfaEnrolledOp(store, enrolled);
    this.repo.save(store);
    return isolateSerialized(updated);
  }

  async simulateMcpDrift(
    connectionId: string,
    kind: McpToolChangeKind,
  ): Promise<ConnectorConnection> {
    await this.tick();
    const store = this.repo.load();
    const updated = simulateMcpDriftOp(store, connectionId, kind);
    this.repo.save(store);
    return isolateSerialized(updated);
  }

  async setMockFailureMode(config: MockFailureModeConfig | null): Promise<void> {
    this.failureMode = config ? isolateSerialized(config) : null;
  }

  async requestPlanChangeDemo(newPlan: OrganizationPlan): Promise<OrganizationSummary> {
    await this.tick();
    const store = this.repo.load();
    const updated = requestPlanChangeDemoOp(store, newPlan);
    this.repo.save(store);
    return isolateSerialized(updated);
  }

  async exportPrototypeSnapshot(): Promise<PrototypeSnapshot> {
    await this.tick();
    const store = this.repo.load();
    const activeOrgId = getActiveOrgId(store);
    const scoped = scopeStoreForOrg(store, activeOrgId);
    return isolateSerialized({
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
    });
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
