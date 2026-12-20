import {
  VerticeApiError,
  type AcceptInviteRequest,
  type AddAiProviderKeyRequest,
  type AgentEntity,
  type AgentFilter,
  type AgentPlaygroundMessage,
  type AgentSummary,
  type AgentVersionSnapshot,
  type AiFallbackPolicy,
  type AiKeyFormatValidationResult,
  type AiProviderConfig,
  type Approval,
  type ApprovalFilter,
  type ApproveMcpToolChangeRequest,
  type AuditEvent,
  type AuditEventFilter,
  type AuthenticatedSession,
  type CancelRunRequest,
  type CapacityRevisionRequest,
  type CompleteConnectionOAuthRequest,
  type ConfirmMfaEnrollmentRequest,
  type ConfirmMfaEnrollmentResult,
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
  type DisableMfaRequest,
  type DiscoverMcpServerRequest,
  type DiscoverSsoRequest,
  type EnvironmentVariable,
  type EscalateApprovalRequest,
  type ExternalOp,
  type FileRef,
  type FreezeWindowEntity,
  type IPrototypeTools,
  type IVerticeApiClient,
  type InstalledTemplateResult,
  type InviteMemberRequest,
  type InviteTokenResolution,
  type LoginResult,
  type McpDomainAllowlistRule,
  type McpServerDiscoveryResult,
  type McpToolChangeKind,
  type MemberActivitySummary,
  type MfaEnrollment,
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
  type QuarantineFilter,
  type QuarantineRecord,
  type ReconcileExternalOpRequest,
  type ReconcileRequest,
  type ResolveQuarantineRequest,
  type RetryRunRequest,
  type RotateWebhookSecretRequest,
  type RotatedWebhookSecret,
  type RunDetail,
  type RunEvent,
  type RunFilter,
  type RunSummary,
  type SaveAiFallbackPolicyRequest,
  type SaveOrgSecuritySettingsRequest,
  type SessionState,
  type SsoDiscoveryResult,
  type StartRunRequest,
  type StartSsoRequest,
  type StartSsoResult,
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
  type UploadFileRequest,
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
  type VerifyMfaChallengeRequest,
  type WorkflowDetail,
  type WorkflowFilter,
  type WorkflowGraph,
  type WorkflowSummary,
  type WorkflowTriggers,
  type WorkflowVersionRecord,
  type WorkflowVersionSummary,
} from "@/types/verticeApi";
import {
  IDEMPOTENCY_TTL_MS,
  computeIdempotencyPayloadHash,
  isValidIdempotencyKey,
} from "@/domain/idempotency";
import {
  ACCESS_REFINEMENTS,
  ENDPOINT_ACCESS,
  requiredPermissionsFor,
  type AccessRefinementArgs,
  type ApiEndpointMethod,
} from "@/domain/endpointAccess";
import { evaluateMethodModuleAccess } from "@/domain/modules";
import { resolveEffectivePermissions } from "@/domain/permissions";
import { validateUploadFileMetadata } from "@/domain/runs";
import { computeNavigationCounts, computeOverview } from "./mockOverview";
import { listAuditEventsOp } from "./mock/audit";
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
  buildDefaultEntitlementsForOrg,
  clearExpiredSession,
  confirmMfaEnrollmentOp,
  confirmPasswordResetOp,
  createOrganizationOp,
  deleteOrganizationOp,
  disableMfaOp,
  discoverSsoOp,
  enterCeoSupportModeOp,
  exitCeoSupportModeOp,
  getLatestPasswordResetTokenOp,
  getMyProfileOp,
  getNotificationPreferencesOp,
  getPlatformAdminDetailsOp,
  getPlatformOverviewOp,
  isStoredSessionExpired,
  listCapacityRevisionRequestsOp,
  listGlobalSupportTicketsOp,
  listOrganizationsOp,
  loginDemoOp,
  logoutDemoOp,
  renewSessionOp,
  requestCapacityRevisionOp,
  requestPasswordResetOp,
  resolveInviteTokenOp,
  resolveSessionState,
  resolveSupportTicketDemoOp,
  startMfaEnrollmentOp,
  startSsoOp,
  switchDemoRoleOp,
  switchOrganizationOp,
  touchSessionExpiry,
  unlockCeoTestModeOp,
  updateMyProfileOp,
  updateNotificationPreferencesOp,
  updateOrganizationAdminOp,
  updateOrganizationEntitlementsOp,
  verifyMfaChallengeOp,
} from "./mock/tenants";
import {
  createWorkflowOp,
  deleteWorkflowOp,
  duplicateWorkflowOp,
  getWorkflowOp,
  getWorkflowTriggersOp,
  getWorkflowVersionOp,
  listWorkflowVersionsOp,
  listWorkflowsOp,
  patchWorkflowDraftOp,
  restoreWorkflowVersionOp,
  rotateWebhookSecretOp,
  testWorkflowNodeDemoOp,
  transitionWorkflowStatusOp,
  validateWorkflowOp,
} from "./mock/workflows";
import {
  cancelRunOp,
  decideApprovalOp,
  escalateApprovalOp,
  getApprovalOp,
  getExternalOpOp,
  getQuarantineOp,
  getRunOp,
  listApprovalsOp,
  listQuarantinesOp,
  listRunEventsOp,
  listRunsOp,
  reconcileExternalOpOp,
  reconcileRunOp,
  resolveQuarantineOp,
  retryRunOp,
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
  listAgentVersionsOp,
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

function isolateSerialized<T>(value: T): T {
  if (value === undefined) return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

interface ExecuteApiIdempotency {
  key: string;
  payload: unknown;
  platformScoped?: boolean;
}

interface ExecuteApiOptions {
  save?: boolean;
  /** Persiste alterações de estado no store mesmo quando o handler lança erro (ex.: tentativas de login). */
  saveOnError?: boolean;
  /** Controle de idempotência na janela de 24 h (LV-51 / A02). */
  idempotency?: ExecuteApiIdempotency;
  /** Discriminador de payload para refinamentos de permissão em `ACCESS_REFINEMENTS` (LV-58). */
  accessArgs?: AccessRefinementArgs | ((store: MockStore) => AccessRefinementArgs | undefined);
}

async function readBlobBytes(file: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof file.arrayBuffer === "function") {
    return new Uint8Array(await file.arrayBuffer());
  }
  if (typeof FileReader !== "undefined") {
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          resolve(new ArrayBuffer(0));
        }
      };
      reader.onerror = () => reject(reader.error ?? new Error("Falha ao ler arquivo"));
      reader.readAsArrayBuffer(file);
    });
    return new Uint8Array(buffer);
  }
  return new Uint8Array(await new Response(file).arrayBuffer());
}

async function computeBlobSha256Hex(file: Blob): Promise<string> {
  const bytes = await readBlobBytes(file);
  if (
    typeof crypto !== "undefined" &&
    crypto.subtle &&
    typeof crypto.subtle.digest === "function"
  ) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < bytes.length; i += 1) {
    const ch = bytes[i]!;
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
  return part.repeat(4);
}

/**
 * Fachada do cliente mock multi-tenant: implementa tanto o contrato de produção FastAPI
 * (`IVerticeApiClient`) quanto os utilitários locais de demonstração (`IPrototypeTools`),
 * com persistência em localStorage (fallback em memória no SSR).
 */
export class MockVerticeApiClient implements IVerticeApiClient, IPrototypeTools {
  readonly isMockMode = true;
  private readonly repo = new MockStoreRepository();
  private readonly uploadedFiles = new Map<string, FileRef>();
  private failureMode: MockFailureModeConfig | null = null;

  constructor(private readonly latencyMs = 120) {}

  resetStore() {
    this.failureMode = null;
    this.uploadedFiles.clear();
    this.repo.reset();
  }

  private async tick() {
    if (this.latencyMs > 0) await delay(this.latencyMs);
  }

  private maybeThrowInjectedFailure(method: ApiEndpointMethod): void {
    const config = this.failureMode;
    if (!config) return;
    if (config.method !== undefined && config.method !== method) return;
    const details =
      config.retryAfterSeconds !== undefined
        ? { retry_after_seconds: config.retryAfterSeconds }
        : undefined;
    throw new VerticeApiError(
      config.code,
      config.status,
      config.message ?? `Falha simulada (${config.status} ${config.code}) em ${method}.`,
      [],
      undefined,
      details,
    );
  }

  private resolvePermissionsForStore(store: MockStore) {
    const session = resolveSessionState(
      store.organizations,
      store.session,
      store.roles,
      store.members,
      store.org_security_settings,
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
    method: ApiEndpointMethod,
    handler: (store: MockStore) => T,
    options?: ExecuteApiOptions,
  ): Promise<T> {
    await this.tick();
    this.maybeThrowInjectedFailure(method);

    const store = this.repo.load();
    const access = ENDPOINT_ACCESS[method];

    if (access !== "public") {
      if (!store.session.authenticated) {
        throw new VerticeApiError("UNAUTHORIZED", 401, "Sessão não autenticada.");
      }

      if (isStoredSessionExpired(store.session)) {
        clearExpiredSession(store.session);
        this.repo.save(store);
        throw new VerticeApiError(
          "UNAUTHORIZED",
          401,
          "Sua sessão expirou. Faça login novamente para continuar.",
        );
      }

      if (access === "super_admin") {
        this.assertSuperAdmin(store);
      } else if (access !== "authenticated") {
        this.assertPermission(store, access);
      }

      if (method in ACCESS_REFINEMENTS) {
        const resolvedAccessArgs =
          typeof options?.accessArgs === "function"
            ? options.accessArgs(store)
            : options?.accessArgs;
        const refinedPermissions = requiredPermissionsFor(method, resolvedAccessArgs);
        for (const perm of refinedPermissions) {
          this.assertPermission(store, perm);
        }
      }

      const activeOrgId = getActiveOrgId(store);
      const activeOrg = store.organizations.find(
        (o) => o.id === activeOrgId && o.deleted_at == null,
      );
      if (activeOrg) {
        const entitlements = activeOrg.entitlements ?? buildDefaultEntitlementsForOrg(activeOrg);
        const moduleDecision = evaluateMethodModuleAccess(method, entitlements.enabled_modules);
        if (!moduleDecision.allowed) {
          throw new VerticeApiError(
            moduleDecision.code,
            moduleDecision.status,
            moduleDecision.message,
            [],
            undefined,
            { module: moduleDecision.module },
          );
        }
      }

      touchSessionExpiry(store);
    }

    let idempotencyEntry: { compositeKey: string; payloadHash: string } | null = null;
    if (options?.idempotency) {
      const rawKey = typeof options.idempotency.key === "string" ? options.idempotency.key : "";
      if (!isValidIdempotencyKey(rawKey)) {
        throw new VerticeApiError(
          "VALIDATION_ERROR",
          422,
          "Chave de idempotência (idempotency_key) ausente ou em formato inválido.",
          [
            {
              field: "idempotency_key",
              message:
                "Informe uma chave de idempotência válida (16 a 128 caracteres em [A-Za-z0-9_-:.]).",
              code: "INVALID_IDEMPOTENCY_KEY",
            },
          ],
        );
      }

      const scopeOrg = options.idempotency.platformScoped ? "platform" : getActiveOrgId(store);
      const userId = store.session.user.id;
      const compositeKey = `${scopeOrg}:${userId}:${method}:${rawKey}`;
      const payloadHash = computeIdempotencyPayloadHash(options.idempotency.payload);
      store.idempotency_records ??= {};

      const existing = store.idempotency_records[compositeKey];
      if (existing) {
        const ageMs = Date.now() - Date.parse(existing.created_at);
        if (Number.isFinite(ageMs) && ageMs < IDEMPOTENCY_TTL_MS) {
          if (existing.payload_hash === payloadHash) {
            if (access !== "public") {
              this.repo.save(store);
            }
            return isolateSerialized(existing.response as T);
          }
          throw new VerticeApiError(
            "IDEMPOTENCY_KEY_REUSED",
            409,
            "A chave de idempotência informada já foi utilizada com um payload diferente.",
          );
        }
        delete store.idempotency_records[compositeKey];
      }

      idempotencyEntry = { compositeKey, payloadHash };
    }

    try {
      const result = handler(store);
      if (access !== "public" && store.session.authenticated) {
        touchSessionExpiry(store);
      }
      if (idempotencyEntry) {
        store.idempotency_records[idempotencyEntry.compositeKey] = {
          payload_hash: idempotencyEntry.payloadHash,
          response: isolateSerialized(result),
          created_at: new Date().toISOString(),
        };
      }
      if (options?.save || (access !== "public" && store.session.authenticated)) {
        this.repo.save(store);
      }
      return isolateSerialized(result);
    } catch (error) {
      if (options?.saveOnError) {
        this.repo.save(store);
      }
      throw error;
    }
  }

  /* ── Sessão & Multi-Tenant ─────────────────────────────────────────────── */

  getSession(): Promise<SessionState> {
    return this.executeApi(
      "getSession",
      (store) => {
        if (!store.session.authenticated) {
          return { authenticated: false };
        }
        if (isStoredSessionExpired(store.session)) {
          clearExpiredSession(store.session);
          return { authenticated: false };
        }
        touchSessionExpiry(store);
        return resolveSessionState(
          store.organizations,
          store.session,
          store.roles,
          store.members,
          store.org_security_settings,
        );
      },
      { save: true },
    );
  }

  renewSession(): Promise<AuthenticatedSession> {
    return this.executeApi("renewSession", (store) => renewSessionOp(store), { save: true });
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
        switchOrganizationOp(
          store.organizations,
          store.session,
          orgId,
          store.roles,
          store.members,
          store.org_security_settings,
        ),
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

  login(email: string, password: string): Promise<LoginResult> {
    return this.executeApi("login", (store) => loginDemoOp(store, email, password), {
      save: true,
      saveOnError: true,
    });
  }

  verifyMfaChallenge(req: VerifyMfaChallengeRequest): Promise<AuthenticatedSession> {
    return this.executeApi("verifyMfaChallenge", (store) => verifyMfaChallengeOp(store, req), {
      save: true,
      saveOnError: true,
    });
  }

  discoverSso(req: DiscoverSsoRequest): Promise<SsoDiscoveryResult> {
    return this.executeApi("discoverSso", (store) => discoverSsoOp(store, req));
  }

  startSso(req: StartSsoRequest): Promise<StartSsoResult> {
    return this.executeApi("startSso", (store) => startSsoOp(store, req), {
      save: true,
    });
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

  startMfaEnrollment(): Promise<MfaEnrollment> {
    return this.executeApi("startMfaEnrollment", (store) => startMfaEnrollmentOp(store), {
      save: true,
    });
  }

  confirmMfaEnrollment(req: ConfirmMfaEnrollmentRequest): Promise<ConfirmMfaEnrollmentResult> {
    return this.executeApi("confirmMfaEnrollment", (store) => confirmMfaEnrollmentOp(store, req), {
      save: true,
      saveOnError: true,
    });
  }

  disableMfa(req: DisableMfaRequest): Promise<UserProfile> {
    return this.executeApi("disableMfa", (store) => disableMfaOp(store, req), {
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
    });
  }

  duplicateWorkflow(id: string): Promise<WorkflowDetail> {
    return this.executeApi("duplicateWorkflow", (store) => duplicateWorkflowOp(store, id), {
      save: true,
    });
  }

  patchWorkflowDraft(id: string, req: PatchDraftRequest): Promise<WorkflowDetail> {
    return this.executeApi("patchWorkflowDraft", (store) => patchWorkflowDraftOp(store, id, req), {
      save: true,
    });
  }

  transitionWorkflowStatus(
    id: string,
    req: TransitionWorkflowStatusRequest,
  ): Promise<WorkflowDetail> {
    return this.executeApi(
      "transitionWorkflowStatus",
      (store) => transitionWorkflowStatusOp(store, id, req),
      { save: true, accessArgs: { target_status: req.target_status } },
    );
  }

  /** Pré-checagem estrutural simulada no cliente — NÃO é o compilador do servidor. */
  validateWorkflow(id: string, draftGraph?: WorkflowGraph): Promise<ValidationReport> {
    return this.executeApi("validateWorkflow", (store) =>
      validateWorkflowOp(store, id, draftGraph),
    );
  }

  listWorkflowVersions(
    id: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<WorkflowVersionSummary>> {
    return this.executeApi("listWorkflowVersions", (store) =>
      listWorkflowVersionsOp(store, id, page),
    );
  }

  getWorkflowVersion(id: string, revision: number): Promise<WorkflowVersionRecord> {
    return this.executeApi("getWorkflowVersion", (store) =>
      getWorkflowVersionOp(store, id, revision),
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
      { save: true },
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

  getWorkflowTriggers(id: string): Promise<WorkflowTriggers> {
    return this.executeApi("getWorkflowTriggers", (store) => getWorkflowTriggersOp(store, id));
  }

  rotateWebhookSecret(id: string, req: RotateWebhookSecretRequest): Promise<RotatedWebhookSecret> {
    return this.executeApi(
      "rotateWebhookSecret",
      (store) => rotateWebhookSecretOp(store, id, req),
      {
        save: true,
        idempotency: { key: req.idempotency_key, payload: { ...req, __target_id: id } },
      },
    );
  }

  deleteWorkflow(workflowId: string): Promise<DeletionResult> {
    return this.executeApi("deleteWorkflow", (store) => deleteWorkflowOp(store, workflowId), {
      save: true,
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
      idempotency: { key: req.idempotency_key, payload: req },
      accessArgs: { mode: req.mode },
    });
  }

  cancelRun(id: string, req: CancelRunRequest): Promise<RunDetail> {
    return this.executeApi("cancelRun", (store) => cancelRunOp(store, id, req), {
      save: true,
      idempotency: { key: req.idempotency_key, payload: { ...req, __target_id: id } },
    });
  }

  retryRun(id: string, req: RetryRunRequest): Promise<RunDetail> {
    return this.executeApi("retryRun", (store) => retryRunOp(store, id, req), {
      save: true,
      idempotency: { key: req.idempotency_key, payload: { ...req, __target_id: id } },
      accessArgs: (store) => {
        const orgId = getActiveOrgId(store);
        const original = store.runs.find((r) => r.id === id && r.organization_id === orgId);
        return original ? { mode: original.mode } : undefined;
      },
    });
  }

  listRunEvents(runId: string, page?: PageRequest): Promise<PaginatedResponse<RunEvent>> {
    return this.executeApi("listRunEvents", (store) => listRunEventsOp(store, runId, page));
  }

  async uploadFile(file: Blob, req: UploadFileRequest): Promise<FileRef> {
    const fileName =
      typeof File !== "undefined" && file instanceof File && file.name ? file.name : "upload.json";
    const sha256 = await computeBlobSha256Hex(file);
    return this.executeApi("uploadFile", (store) => {
      if (req.purpose !== "run_input") {
        throw new VerticeApiError("VALIDATION_ERROR", 422, "Finalidade de upload inválida.");
      }
      const validation = validateUploadFileMetadata({
        name: fileName,
        contentType: file.type,
        sizeBytes: file.size,
      });
      if (!validation.valid) {
        throw new VerticeApiError(validation.code, validation.status, validation.message);
      }
      const orgId = getActiveOrgId(store);
      const nowMs = Date.now();
      const createdAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
      const ref: FileRef = {
        id: `file_${nowMs.toString(36)}_${this.uploadedFiles.size + 1}`,
        organization_id: orgId,
        name: fileName,
        content_type: validation.normalizedContentType,
        size_bytes: file.size,
        sha256,
        created_at: createdAt,
        expires_at: expiresAt,
      };
      this.uploadedFiles.set(ref.id, ref);
      return clone(ref);
    });
  }

  getExternalOp(idOrRunId: string): Promise<ExternalOp> {
    return this.executeApi("getExternalOp", (store) => getExternalOpOp(store, idOrRunId));
  }

  reconcileExternalOp(idOrRunId: string, req: ReconcileExternalOpRequest): Promise<ExternalOp> {
    return this.executeApi(
      "reconcileExternalOp",
      (store) => reconcileExternalOpOp(store, idOrRunId, req),
      {
        save: true,
        idempotency: { key: req.idempotency_key, payload: { ...req, __target_id: idOrRunId } },
      },
    );
  }

  reconcileRun(id: string, req: ReconcileRequest): Promise<RunDetail> {
    return this.executeApi("reconcileRun", (store) => reconcileRunOp(store, id, req), {
      save: true,
      idempotency: { key: req.idempotency_key, payload: { ...req, __target_id: id } },
    });
  }

  listApprovals(filter?: ApprovalFilter): Promise<PaginatedResponse<Approval>> {
    return this.executeApi("listApprovals", (store) => listApprovalsOp(store, filter));
  }

  getApproval(id: string): Promise<Approval> {
    return this.executeApi("getApproval", (store) => getApprovalOp(store, id));
  }

  decideApproval(id: string, req: DecideApprovalRequest): Promise<Approval> {
    return this.executeApi("decideApproval", (store) => decideApprovalOp(store, id, req), {
      save: true,
      idempotency: { key: req.idempotency_key, payload: { ...req, __target_id: id } },
    });
  }

  escalateApproval(id: string, req?: EscalateApprovalRequest): Promise<Approval> {
    return this.executeApi("escalateApproval", (store) => escalateApprovalOp(store, id, req), {
      save: true,
    });
  }

  listQuarantines(filter?: QuarantineFilter): Promise<PaginatedResponse<QuarantineRecord>> {
    return this.executeApi("listQuarantines", (store) => listQuarantinesOp(store, filter));
  }

  getQuarantine(id: string): Promise<QuarantineRecord> {
    return this.executeApi("getQuarantine", (store) => getQuarantineOp(store, id));
  }

  resolveQuarantine(id: string, req: ResolveQuarantineRequest): Promise<QuarantineRecord> {
    return this.executeApi("resolveQuarantine", (store) => resolveQuarantineOp(store, id, req), {
      save: true,
      idempotency: { key: req.idempotency_key, payload: { ...req, __target_id: id } },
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
    });
  }

  updateConnection(id: string, req: UpdateConnectionRequest): Promise<ConnectorConnection> {
    return this.executeApi("updateConnection", (store) => updateConnectionOp(store, id, req), {
      save: true,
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
    });
  }

  initiateConnectionOAuth(connectionId: string): Promise<OAuthInitiationResult> {
    return this.executeApi(
      "initiateConnectionOAuth",
      (store) => initiateConnectionOAuthOp(store, connectionId),
      { save: true },
    );
  }

  completeConnectionOAuth(req: CompleteConnectionOAuthRequest): Promise<ConnectorConnection> {
    return this.executeApi(
      "completeConnectionOAuth",
      (store) => completeConnectionOAuthOp(store, req),
      { save: true },
    );
  }

  reauthorizeConnection(connectionId: string): Promise<ConnectorConnection> {
    return this.executeApi(
      "reauthorizeConnection",
      (store) => reauthorizeConnectionOp(store, connectionId),
      { save: true },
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
      { save: true },
    );
  }

  upsertCustomHttpOperation(
    connectionId: string,
    op: UpsertCustomHttpOperationRequest,
  ): Promise<ConnectorCapability> {
    return this.executeApi(
      "upsertCustomHttpOperation",
      (store) => upsertCustomHttpOperationOp(store, connectionId, op),
      { save: true },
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
    });
  }

  addAiProviderKey(providerId: string, req: AddAiProviderKeyRequest): Promise<AiProviderConfig> {
    return this.executeApi(
      "addAiProviderKey",
      (store) => addAiProviderKeyOp(store, providerId, req),
      { save: true },
    );
  }

  revokeAiProviderKey(providerId: string, keyId: string): Promise<AiProviderConfig> {
    return this.executeApi(
      "revokeAiProviderKey",
      (store) => revokeAiProviderKeyOp(store, providerId, keyId),
      { save: true },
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
      { save: true },
    );
  }

  getAiFallbackPolicy(): Promise<AiFallbackPolicy> {
    return this.executeApi("getAiFallbackPolicy", (store) => getAiFallbackPolicyOp(store));
  }

  saveAiFallbackPolicy(policy: SaveAiFallbackPolicyRequest): Promise<AiFallbackPolicy> {
    return this.executeApi(
      "saveAiFallbackPolicy",
      (store) => saveAiFallbackPolicyOp(store, policy),
      { save: true },
    );
  }

  deleteAiProvider(providerId: string): Promise<DeletionResult> {
    return this.executeApi("deleteAiProvider", (store) => deleteAiProviderOp(store, providerId), {
      save: true,
    });
  }

  /* ── Cofre de Variáveis e Segredos ─────────────────────────────────────── */

  listVariables(env?: VariableEnvironment): Promise<EnvironmentVariable[]> {
    return this.executeApi("listVariables", (store) => listVariablesOp(store, env));
  }

  upsertVariable(req: UpsertVariableRequest): Promise<EnvironmentVariable> {
    return this.executeApi("upsertVariable", (store) => upsertVariableOp(store, req), {
      save: true,
    });
  }

  deleteVariable(id: string): Promise<void> {
    return this.executeApi(
      "deleteVariable",
      (store) => {
        deleteVariableOp(store, id);
      },
      { save: true },
    );
  }

  /* ── Servidores MCP Governados (Etapa 22) ──────────────────────────────── */

  discoverMcpServer(req: DiscoverMcpServerRequest): Promise<McpServerDiscoveryResult> {
    return this.executeApi("discoverMcpServer", (store) => discoverMcpServerOp(store, req));
  }

  createMcpConnection(req: CreateMcpConnectionRequest): Promise<ConnectorConnection> {
    return this.executeApi("createMcpConnection", (store) => createMcpConnectionOp(store, req), {
      save: true,
      idempotency: { key: req.idempotency_key, payload: req },
    });
  }

  updateMcpToolPolicies(
    connectionId: string,
    req: UpdateMcpToolPoliciesRequest,
  ): Promise<ConnectorConnection> {
    return this.executeApi(
      "updateMcpToolPolicies",
      (store) => updateMcpToolPoliciesOp(store, connectionId, req),
      { save: true },
    );
  }

  approveMcpToolChange(
    connectionId: string,
    toolKey: string,
    req: ApproveMcpToolChangeRequest,
  ): Promise<ConnectorConnection> {
    return this.executeApi(
      "approveMcpToolChange",
      (store) => approveMcpToolChangeOp(store, connectionId, toolKey),
      {
        save: true,
        idempotency: {
          key: req.idempotency_key,
          payload: { ...req, __connection_id: connectionId, __tool_key: toolKey },
        },
      },
    );
  }

  checkMcpServerChanges(connectionId: string): Promise<ConnectorConnection> {
    return this.executeApi(
      "checkMcpServerChanges",
      (store) => checkMcpServerChangesOp(store, connectionId),
      { save: true },
    );
  }

  deleteMcpServer(connectionId: string): Promise<DeletionResult> {
    return this.executeApi("deleteMcpServer", (store) => deleteMcpServerOp(store, connectionId), {
      save: true,
    });
  }

  listMcpDomainRules(): Promise<McpDomainAllowlistRule[]> {
    return this.executeApi("listMcpDomainRules", (store) => listMcpDomainRulesOp(store));
  }

  upsertMcpDomainRule(req: UpsertMcpDomainRuleRequest): Promise<McpDomainAllowlistRule> {
    return this.executeApi("upsertMcpDomainRule", (store) => upsertMcpDomainRuleOp(store, req), {
      save: true,
    });
  }

  deleteMcpDomainRule(id: string): Promise<void> {
    return this.executeApi(
      "deleteMcpDomainRule",
      (store) => {
        deleteMcpDomainRuleOp(store, id);
      },
      { save: true },
    );
  }

  /* ── Estúdio de Agentes de IA & Orquestração Multi-Agente (LV-11) ──────── */

  listAgents(filter?: AgentFilter): Promise<PaginatedResponse<AgentSummary>> {
    return this.executeApi("listAgents", (store) => listAgentsOp(store, filter));
  }

  getAgent(id: string): Promise<AgentEntity> {
    return this.executeApi("getAgent", (store) => getAgentOp(store, id));
  }

  listAgentVersions(
    id: string,
    page?: PageRequest,
  ): Promise<PaginatedResponse<AgentVersionSnapshot>> {
    return this.executeApi("listAgentVersions", (store) => listAgentVersionsOp(store, id, page));
  }

  createAgent(req: CreateAgentRequest): Promise<AgentEntity> {
    return this.executeApi("createAgent", (store) => createAgentOp(store, req), {
      save: true,
    });
  }

  updateAgent(id: string, req: UpdateAgentRequest): Promise<AgentEntity> {
    return this.executeApi("updateAgent", (store) => updateAgentOp(store, id, req), {
      save: true,
    });
  }

  duplicateAgent(id: string): Promise<AgentEntity> {
    return this.executeApi("duplicateAgent", (store) => duplicateAgentOp(store, id), {
      save: true,
    });
  }

  restoreAgentVersion(id: string, version: number): Promise<AgentEntity> {
    return this.executeApi(
      "restoreAgentVersion",
      (store) => restoreAgentVersionOp(store, id, version),
      { save: true },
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
    });
  }

  /* ── Gestão de Equipe, Departamentos Dinâmicos, RBAC, Freeze & Segurança (LV-13) ── */

  listDepartments(): Promise<DepartmentEntity[]> {
    return this.executeApi("listDepartments", (store) => listDepartmentsOp(store));
  }

  upsertDepartment(req: UpsertDepartmentRequest): Promise<DepartmentEntity> {
    return this.executeApi("upsertDepartment", (store) => upsertDepartmentOp(store, req), {
      save: true,
    });
  }

  deleteDepartment(id: string): Promise<void> {
    return this.executeApi(
      "deleteDepartment",
      (store) => {
        deleteDepartmentOp(store, id);
      },
      { save: true },
    );
  }

  listTeams(): Promise<TeamEntity[]> {
    return this.executeApi("listTeams", (store) => listTeamsOp(store));
  }

  upsertTeam(req: UpsertTeamRequest): Promise<TeamEntity> {
    return this.executeApi("upsertTeam", (store) => upsertTeamOp(store, req), {
      save: true,
    });
  }

  listRoles(): Promise<CustomRoleEntity[]> {
    return this.executeApi("listRoles", (store) => listRolesOp(store));
  }

  upsertRole(req: UpsertRoleRequest): Promise<CustomRoleEntity> {
    return this.executeApi("upsertRole", (store) => upsertRoleOp(store, req), {
      save: true,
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
    });
  }

  updateMember(id: string, req: UpdateMemberRequest): Promise<OrganizationMember> {
    return this.executeApi("updateMember", (store) => updateMemberOp(store, id, req), {
      save: true,
    });
  }

  toggleMemberStatus(id: string): Promise<OrganizationMember> {
    return this.executeApi("toggleMemberStatus", (store) => toggleMemberStatusOp(store, id), {
      save: true,
    });
  }

  removeTeamMember(memberId: string): Promise<DeletionResult> {
    return this.executeApi("removeTeamMember", (store) => removeTeamMemberOp(store, memberId), {
      save: true,
    });
  }

  listFreezeWindows(): Promise<FreezeWindowEntity[]> {
    return this.executeApi("listFreezeWindows", (store) => listFreezeWindowsOp(store));
  }

  upsertFreezeWindow(req: UpsertFreezeWindowRequest): Promise<FreezeWindowEntity> {
    return this.executeApi("upsertFreezeWindow", (store) => upsertFreezeWindowOp(store, req), {
      save: true,
    });
  }

  deleteFreezeWindow(id: string): Promise<void> {
    return this.executeApi(
      "deleteFreezeWindow",
      (store) => {
        deleteFreezeWindowOp(store, id);
      },
      { save: true },
    );
  }

  getOrgSecuritySettings(): Promise<OrgSecuritySettings> {
    return this.executeApi("getOrgSecuritySettings", (store) => getOrgSecuritySettingsOp(store));
  }

  saveOrgSecuritySettings(req: SaveOrgSecuritySettingsRequest): Promise<OrgSecuritySettings> {
    return this.executeApi(
      "saveOrgSecuritySettings",
      (store) => saveOrgSecuritySettingsOp(store, req),
      { save: true },
    );
  }

  listAuditEvents(filter?: AuditEventFilter): Promise<PaginatedResponse<AuditEvent>> {
    return this.executeApi("listAuditEvents", (store) => listAuditEventsOp(store, filter));
  }

  /* ── Templates Multi-Segmento, Notificações & Cotas/Telemetria ─────────── */

  listTemplates(kind?: TemplateKind, segment?: TemplateSegment): Promise<TemplateItem[]> {
    return this.executeApi("listTemplates", () => listTemplatesOp(kind, segment));
  }

  installTemplate(templateId: string): Promise<InstalledTemplateResult> {
    return this.executeApi("installTemplate", (store) => installTemplateOp(store, templateId), {
      save: true,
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
      { save: true },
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
      { save: true },
    );
  }

  /* ── Painel Executivo Vértice Multi-Tenant (LV-15 / LV-16) ─────────────── */

  getPlatformOverview(): Promise<PlatformOverviewMetrics> {
    return this.executeApi("getPlatformOverview", (store) => getPlatformOverviewOp(store));
  }

  getPlatformAdminDetails(): Promise<PlatformAdminDetails> {
    return this.executeApi("getPlatformAdminDetails", (store) => getPlatformAdminDetailsOp(store));
  }

  createOrganization(req: CreateOrganizationRequest): Promise<OrganizationSummary> {
    return this.executeApi("createOrganization", (store) => createOrganizationOp(store, req), {
      save: true,
      idempotency: { key: req.idempotency_key, payload: req, platformScoped: true },
    });
  }

  updateOrganizationAdmin(
    orgId: string,
    req: UpdateOrganizationAdminRequest,
  ): Promise<OrganizationSummary> {
    return this.executeApi(
      "updateOrganizationAdmin",
      (store) => updateOrganizationAdminOp(store, orgId, req),
      { save: true },
    );
  }

  deleteOrganization(organizationId: string): Promise<DeletionResult> {
    return this.executeApi(
      "deleteOrganization",
      (store) => deleteOrganizationOp(store, organizationId),
      { save: true },
    );
  }

  updateGlobalConnectorAvailability(
    slug: string,
    availability: ConnectorAvailability,
  ): Promise<ConnectorDefinition> {
    return this.executeApi(
      "updateGlobalConnectorAvailability",
      (store) => updateGlobalConnectorAvailabilityOp(store, slug, availability),
      { save: true },
    );
  }

  listGlobalSupportTickets(): Promise<SupportTicket[]> {
    return this.executeApi("listGlobalSupportTickets", (store) =>
      listGlobalSupportTicketsOp(store),
    );
  }

  resolveSupportTicket(
    ticketId: string,
    nextStatus: "in_progress" | "resolved" = "resolved",
  ): Promise<SupportTicket> {
    return this.executeApi(
      "resolveSupportTicket",
      (store) => resolveSupportTicketDemoOp(store, ticketId, nextStatus),
      { save: true },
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
      store.org_security_settings,
    );
    this.repo.save(store);
    return isolateSerialized(next);
  }

  async unlockCeoTestMode(passcode: string): Promise<SessionState> {
    await this.tick();
    const store = this.repo.load();
    const next = unlockCeoTestModeOp(
      store.organizations,
      store.session,
      passcode,
      store.org_security_settings,
    );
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
