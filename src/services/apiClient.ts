import type * as z from "zod";
import { isMockBlocked } from "@/domain/deployGuard";
import { VerticeApiError, type IPrototypeTools, type IVerticeApiClient } from "@/types/verticeApi";
import { HttpVerticeApiClient, type HttpVerticeApiClientOptions } from "./httpVerticeApiClient";
import {
  authenticatedSessionSchema,
  confirmMfaEnrollmentResultSchema,
  customRoleEntitySchema,
  customRoleListSchema,
  deletionResultSchema,
  freezeWindowEntitySchema,
  freezeWindowListSchema,
  loginResultSchema,
  mfaEnrollmentSchema,
  orgSecuritySettingsSchema,
  paginatedRunsSchema,
  paginatedWorkflowsSchema,
  sessionStateSchema,
  ssoDiscoveryResultSchema,
  startSsoResultSchema,
  userProfileSchema,
} from "./schemas";

/**
 * Controla o adaptador ativo de `IVerticeApiClient`:
 * - `VITE_USE_MOCK_API !== "false"` (padrão): carrega `MockVerticeApiClient` via import dinâmico (lazy).
 * - `VITE_USE_MOCK_API === "false"`: instancia `HttpVerticeApiClient` sem baixar o chunk de mocks.
 */
export const isMockMode = import.meta.env["VITE_USE_MOCK_API"] !== "false";

/**
 * Verdadeiro quando um build de produção tenta rodar em modo mock sem a flag
 * explícita `VITE_ALLOW_MOCK_IN_PRODUCTION=true`.
 */
export const isMockBlockedInProduction = isMockBlocked({
  isProduction: import.meta.env.PROD,
  isMockMode,
  allowMockInProduction: import.meta.env["VITE_ALLOW_MOCK_IN_PRODUCTION"] === "true",
});

/** URL base do backend FastAPI configurada via `VITE_API_BASE_URL` (usada quando `isMockMode === false`). */
export const apiBaseUrl =
  typeof import.meta.env["VITE_API_BASE_URL"] === "string"
    ? import.meta.env["VITE_API_BASE_URL"].trim().replace(/\/+$/, "")
    : "";

const defaultMockLatencyMs = import.meta.env.MODE === "test" ? 0 : 120;

export interface ApiClientFactoryOptions extends HttpVerticeApiClientOptions {
  /** Override explícito do modo (usado em testes automatizados). */
  useMockApi?: boolean;
}

type MockClientInstance = IVerticeApiClient & IPrototypeTools;

let mockClientPromise: Promise<MockClientInstance> | null = null;

function loadMockClient(): Promise<MockClientInstance> {
  if (isMockBlockedInProduction) {
    return Promise.reject(
      new VerticeApiError(
        "INVALID_STATE",
        403,
        "Modo de demonstração bloqueado em produção sem VITE_ALLOW_MOCK_IN_PRODUCTION=true.",
      ),
    );
  }
  if (!mockClientPromise) {
    mockClientPromise = import("./mockVerticeApiClient")
      .then(({ MockVerticeApiClient }) => new MockVerticeApiClient(defaultMockLatencyMs))
      .catch((err) => {
        // Evita envenenar o singleton permanentemente em falhas transitórias (ex.: re-otimização Vite/HMR).
        mockClientPromise = null;
        throw err;
      });
  }
  return mockClientPromise;
}

type AsyncApiMethodKey = Exclude<keyof IVerticeApiClient, "isMockMode">;
type PrototypeToolKey = keyof IPrototypeTools;

type ResponseSchemaMap = {
  [K in AsyncApiMethodKey]?: z.ZodType<Awaited<ReturnType<IVerticeApiClient[K]>>>;
};

const MOCK_RESPONSE_SCHEMAS: ResponseSchemaMap = {
  getSession: sessionStateSchema,
  renewSession: authenticatedSessionSchema,
  switchOrganization: sessionStateSchema,
  enterCeoSupportMode: sessionStateSchema,
  exitCeoSupportMode: sessionStateSchema,
  login: loginResultSchema,
  verifyMfaChallenge: authenticatedSessionSchema,
  discoverSso: ssoDiscoveryResultSchema,
  startSso: startSsoResultSchema,
  logout: sessionStateSchema,
  acceptInvite: sessionStateSchema,
  startMfaEnrollment: mfaEnrollmentSchema,
  confirmMfaEnrollment: confirmMfaEnrollmentResultSchema,
  disableMfa: userProfileSchema,
  listWorkflows: paginatedWorkflowsSchema,
  listRuns: paginatedRunsSchema,
  listRoles: customRoleListSchema,
  upsertRole: customRoleEntitySchema,
  listFreezeWindows: freezeWindowListSchema,
  upsertFreezeWindow: freezeWindowEntitySchema,
  getOrgSecuritySettings: orgSecuritySettingsSchema,
  saveOrgSecuritySettings: orgSecuritySettingsSchema,
  deleteWorkflow: deletionResultSchema,
  deleteAgent: deletionResultSchema,
  deleteMcpServer: deletionResultSchema,
  deleteAiProvider: deletionResultSchema,
  removeTeamMember: deletionResultSchema,
  deleteOrganization: deletionResultSchema,
};

function forwardApi<K extends AsyncApiMethodKey>(method: K): IVerticeApiClient[K] {
  return (async (...args: Parameters<IVerticeApiClient[K]>) => {
    const instance = await loadMockClient();
    const fn = instance[method] as (
      ...params: Parameters<IVerticeApiClient[K]>
    ) => ReturnType<IVerticeApiClient[K]>;
    const result = await fn.apply(instance, args);
    if (import.meta.env.DEV || import.meta.env.MODE === "test") {
      const schema = MOCK_RESPONSE_SCHEMAS[method] as
        z.ZodType<Awaited<ReturnType<IVerticeApiClient[K]>>> | undefined;
      if (schema) {
        const parsed = schema.safeParse(result);
        if (!parsed.success) {
          console.error(`[MockVerticeApiClient] Resposta fora do contrato em "${method}":`, {
            issues: parsed.error.issues,
          });
          throw new VerticeApiError("INTERNAL_ERROR", 502, "Resposta da API fora do contrato.");
        }
        return parsed.data;
      }
    }
    return result;
  }) as IVerticeApiClient[K];
}

function forwardPrototype<K extends PrototypeToolKey>(method: K): IPrototypeTools[K] {
  return (async (...args: Parameters<IPrototypeTools[K]>) => {
    if (!isMockMode || isMockBlockedInProduction) {
      throw new VerticeApiError(
        "INVALID_STATE",
        403,
        `Ferramenta de protótipo "${method}" indisponível fora do Modo Protótipo.`,
      );
    }
    const instance = await loadMockClient();
    const fn = instance[method] as (
      ...params: Parameters<IPrototypeTools[K]>
    ) => ReturnType<IPrototypeTools[K]>;
    return fn.apply(instance, args);
  }) as IPrototypeTools[K];
}

function createLazyMockApiClient(): IVerticeApiClient {
  return {
    isMockMode: true,
    getSession: forwardApi("getSession"),
    renewSession: forwardApi("renewSession"),
    switchOrganization: forwardApi("switchOrganization"),
    enterCeoSupportMode: forwardApi("enterCeoSupportMode"),
    exitCeoSupportMode: forwardApi("exitCeoSupportMode"),
    login: forwardApi("login"),
    verifyMfaChallenge: forwardApi("verifyMfaChallenge"),
    discoverSso: forwardApi("discoverSso"),
    startSso: forwardApi("startSso"),
    logout: forwardApi("logout"),
    requestPasswordReset: forwardApi("requestPasswordReset"),
    confirmPasswordReset: forwardApi("confirmPasswordReset"),
    resolveInviteToken: forwardApi("resolveInviteToken"),
    acceptInvite: forwardApi("acceptInvite"),
    getMyProfile: forwardApi("getMyProfile"),
    updateMyProfile: forwardApi("updateMyProfile"),
    startMfaEnrollment: forwardApi("startMfaEnrollment"),
    confirmMfaEnrollment: forwardApi("confirmMfaEnrollment"),
    disableMfa: forwardApi("disableMfa"),
    getNotificationPreferences: forwardApi("getNotificationPreferences"),
    updateNotificationPreferences: forwardApi("updateNotificationPreferences"),
    listOrganizations: forwardApi("listOrganizations"),
    listWorkflows: forwardApi("listWorkflows"),
    getWorkflow: forwardApi("getWorkflow"),
    createWorkflow: forwardApi("createWorkflow"),
    duplicateWorkflow: forwardApi("duplicateWorkflow"),
    patchWorkflowDraft: forwardApi("patchWorkflowDraft"),
    transitionWorkflowStatus: forwardApi("transitionWorkflowStatus"),
    validateWorkflow: forwardApi("validateWorkflow"),
    restoreWorkflowVersion: forwardApi("restoreWorkflowVersion"),
    testWorkflowNode: forwardApi("testWorkflowNode"),
    deleteWorkflow: forwardApi("deleteWorkflow"),
    listRuns: forwardApi("listRuns"),
    getRun: forwardApi("getRun"),
    startRun: forwardApi("startRun"),
    reconcileRun: forwardApi("reconcileRun"),
    getExternalOp: forwardApi("getExternalOp"),
    reconcileExternalOp: forwardApi("reconcileExternalOp"),
    listApprovals: forwardApi("listApprovals"),
    getApproval: forwardApi("getApproval"),
    decideApproval: forwardApi("decideApproval"),
    escalateApproval: forwardApi("escalateApproval"),
    listQuarantines: forwardApi("listQuarantines"),
    getQuarantine: forwardApi("getQuarantine"),
    resolveQuarantine: forwardApi("resolveQuarantine"),
    getOperationsOverview: forwardApi("getOperationsOverview"),
    getNavigationCounts: forwardApi("getNavigationCounts"),
    listConnectors: forwardApi("listConnectors"),
    getConnector: forwardApi("getConnector"),
    listConnections: forwardApi("listConnections"),
    createConnection: forwardApi("createConnection"),
    updateConnection: forwardApi("updateConnection"),
    testConnection: forwardApi("testConnection"),
    disconnectConnection: forwardApi("disconnectConnection"),
    initiateConnectionOAuth: forwardApi("initiateConnectionOAuth"),
    completeConnectionOAuth: forwardApi("completeConnectionOAuth"),
    reauthorizeConnection: forwardApi("reauthorizeConnection"),
    listConnectionCapabilities: forwardApi("listConnectionCapabilities"),
    refreshConnectionCapabilities: forwardApi("refreshConnectionCapabilities"),
    upsertCustomHttpOperation: forwardApi("upsertCustomHttpOperation"),
    listConnectionUsage: forwardApi("listConnectionUsage"),
    listAiProviders: forwardApi("listAiProviders"),
    upsertAiProvider: forwardApi("upsertAiProvider"),
    addAiProviderKey: forwardApi("addAiProviderKey"),
    revokeAiProviderKey: forwardApi("revokeAiProviderKey"),
    validateAiKeyFormat: forwardApi("validateAiKeyFormat"),
    setDefaultAiModel: forwardApi("setDefaultAiModel"),
    getAiFallbackPolicy: forwardApi("getAiFallbackPolicy"),
    saveAiFallbackPolicy: forwardApi("saveAiFallbackPolicy"),
    deleteAiProvider: forwardApi("deleteAiProvider"),
    listVariables: forwardApi("listVariables"),
    upsertVariable: forwardApi("upsertVariable"),
    deleteVariable: forwardApi("deleteVariable"),
    discoverMcpServer: forwardApi("discoverMcpServer"),
    createMcpConnection: forwardApi("createMcpConnection"),
    updateMcpToolPolicies: forwardApi("updateMcpToolPolicies"),
    approveMcpToolChange: forwardApi("approveMcpToolChange"),
    checkMcpServerChanges: forwardApi("checkMcpServerChanges"),
    deleteMcpServer: forwardApi("deleteMcpServer"),
    listMcpDomainRules: forwardApi("listMcpDomainRules"),
    upsertMcpDomainRule: forwardApi("upsertMcpDomainRule"),
    deleteMcpDomainRule: forwardApi("deleteMcpDomainRule"),
    listAgents: forwardApi("listAgents"),
    getAgent: forwardApi("getAgent"),
    createAgent: forwardApi("createAgent"),
    updateAgent: forwardApi("updateAgent"),
    duplicateAgent: forwardApi("duplicateAgent"),
    restoreAgentVersion: forwardApi("restoreAgentVersion"),
    runAgentPlayground: forwardApi("runAgentPlayground"),
    deleteAgent: forwardApi("deleteAgent"),
    listDepartments: forwardApi("listDepartments"),
    upsertDepartment: forwardApi("upsertDepartment"),
    deleteDepartment: forwardApi("deleteDepartment"),
    listTeams: forwardApi("listTeams"),
    upsertTeam: forwardApi("upsertTeam"),
    listRoles: forwardApi("listRoles"),
    upsertRole: forwardApi("upsertRole"),
    listMembers: forwardApi("listMembers"),
    getMemberActivitySummary: forwardApi("getMemberActivitySummary"),
    inviteMember: forwardApi("inviteMember"),
    updateMember: forwardApi("updateMember"),
    toggleMemberStatus: forwardApi("toggleMemberStatus"),
    removeTeamMember: forwardApi("removeTeamMember"),
    listFreezeWindows: forwardApi("listFreezeWindows"),
    upsertFreezeWindow: forwardApi("upsertFreezeWindow"),
    deleteFreezeWindow: forwardApi("deleteFreezeWindow"),
    getOrgSecuritySettings: forwardApi("getOrgSecuritySettings"),
    saveOrgSecuritySettings: forwardApi("saveOrgSecuritySettings"),
    listTemplates: forwardApi("listTemplates"),
    installTemplate: forwardApi("installTemplate"),
    listNotifications: forwardApi("listNotifications"),
    markNotificationRead: forwardApi("markNotificationRead"),
    markAllNotificationsRead: forwardApi("markAllNotificationsRead"),
    getOrganizationUsage: forwardApi("getOrganizationUsage"),
    requestCapacityRevision: forwardApi("requestCapacityRevision"),
    listCapacityRevisionRequests: forwardApi("listCapacityRevisionRequests"),
    updateOrganizationEntitlements: forwardApi("updateOrganizationEntitlements"),
    getPlatformOverview: forwardApi("getPlatformOverview"),
    getPlatformAdminDetails: forwardApi("getPlatformAdminDetails"),
    createOrganization: forwardApi("createOrganization"),
    updateOrganizationAdmin: forwardApi("updateOrganizationAdmin"),
    deleteOrganization: forwardApi("deleteOrganization"),
    updateGlobalConnectorAvailability: forwardApi("updateGlobalConnectorAvailability"),
    listGlobalSupportTickets: forwardApi("listGlobalSupportTickets"),
    resolveSupportTicket: forwardApi("resolveSupportTicket"),
  };
}

function createLazyPrototypeTools(): IPrototypeTools {
  return {
    switchDemoRole: forwardPrototype("switchDemoRole"),
    unlockCeoTestMode: forwardPrototype("unlockCeoTestMode"),
    getDemoAccessHints: forwardPrototype("getDemoAccessHints"),
    getLatestPasswordResetToken: forwardPrototype("getLatestPasswordResetToken"),
    simulateMcpDrift: forwardPrototype("simulateMcpDrift"),
    setMockFailureMode: forwardPrototype("setMockFailureMode"),
    exportPrototypeSnapshot: forwardPrototype("exportPrototypeSnapshot"),
    resetPrototypeStore: forwardPrototype("resetPrototypeStore"),
    requestPlanChangeDemo: forwardPrototype("requestPlanChangeDemo"),
  };
}

/**
 * Cria uma instância de `IVerticeApiClient` respeitando `VITE_USE_MOCK_API`
 * (ou o override explícito em `options.useMockApi`).
 * Em modo HTTP (`useMockApi: false`), o chunk de `MockVerticeApiClient` jamais é carregado.
 */
export function createApiClient(options: ApiClientFactoryOptions = {}): IVerticeApiClient {
  const useMock = options.useMockApi ?? isMockMode;
  if (!useMock) {
    return new HttpVerticeApiClient({
      baseUrl: options.baseUrl ?? apiBaseUrl,
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.getOrganizationId !== undefined
        ? { getOrganizationId: options.getOrganizationId }
        : {}),
    });
  }
  return createLazyMockApiClient();
}

let client: IVerticeApiClient | null = null;
export function getApiClient(): IVerticeApiClient {
  client ??= createApiClient();
  return client;
}

let prototypeTools: IPrototypeTools | null = null;
export function getPrototypeTools(): IPrototypeTools {
  prototypeTools ??= createLazyPrototypeTools();
  return prototypeTools;
}

/** Reinicia os singletons em testes automatizados (não utilizado em produção). */
export function resetApiClientForTests(): void {
  client = null;
  prototypeTools = null;
  mockClientPromise = null;
}
