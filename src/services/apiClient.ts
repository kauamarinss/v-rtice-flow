import type * as z from "zod";
import { isMockBlocked } from "@/domain/deployGuard";
import { VerticeApiError, type IPrototypeTools, type IVerticeApiClient } from "@/types/verticeApi";
import { CONTRACT_ROUTES } from "./contractRoutes";
import { HttpVerticeApiClient, type HttpVerticeApiClientOptions } from "./httpVerticeApiClient";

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
        "FORBIDDEN",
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

function stripUndefinedFields(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, fieldValue] of Object.entries(value as Record<string, unknown>)) {
    if (fieldValue !== undefined) {
      cleaned[key] = fieldValue;
    }
  }
  return cleaned;
}

function extractRequestBodyForMock(method: AsyncApiMethodKey, args: readonly unknown[]): unknown {
  switch (method) {
    case "switchOrganization":
      return { organization_id: args[0] };
    case "enterCeoSupportMode":
      return { organization_id: args[0], reason: args[1] };
    case "login":
      return { email: args[0], password: args[1] };
    case "requestPasswordReset":
      return { email: args[0] };
    case "confirmPasswordReset":
      return { token: args[0], new_password: args[1] };
    case "validateWorkflow":
      return args[1] !== undefined ? { draft_graph: args[1] } : {};
    case "restoreWorkflowVersion":
      return { expected_revision: args[2] };
    case "testWorkflowNode":
      return { draft_graph: args[2] };
    case "setDefaultAiModel":
      return { model_id: args[1] };
    case "runAgentPlayground":
      return { prompt: args[1] };
    case "updateGlobalConnectorAvailability":
      return { availability: args[1] };
    case "resolveSupportTicket":
      return args[1] !== undefined ? { status: args[1] } : {};
    case "approveMcpToolChange":
      return args[2];
    case "acceptInvite":
    case "patchWorkflowDraft":
    case "transitionWorkflowStatus":
    case "rotateWebhookSecret":
    case "cancelRun":
    case "retryRun":
    case "uploadFile":
    case "reconcileRun":
    case "reconcileExternalOp":
    case "decideApproval":
    case "resolveQuarantine":
    case "updateConnection":
    case "upsertCustomHttpOperation":
    case "addAiProviderKey":
    case "updateAgent":
    case "updateMember":
    case "updateMcpToolPolicies":
    case "updateOrganizationEntitlements":
    case "updateOrganizationAdmin":
      return args[1];
    case "escalateApproval":
      return args[1] ?? {};
    default:
      return args[0];
  }
}

function extractQueryParamsForMock(method: AsyncApiMethodKey, args: readonly unknown[]): unknown {
  switch (method) {
    case "listConnections":
      return args[0] !== undefined ? { connector_slug: args[0] } : {};
    case "listVariables":
      return args[0] !== undefined ? { environment: args[0] } : {};
    case "listTemplates":
      return stripUndefinedFields({ kind: args[0], segment: args[1] });
    case "listCapacityRevisionRequests":
      return args[0] !== undefined ? { organization_id: args[0] } : {};
    case "listConnectionUsage":
    case "listWorkflowVersions":
    case "listAgentVersions":
    case "listRunEvents":
      return stripUndefinedFields(args[1] ?? {});
    default:
      return stripUndefinedFields(args[0] ?? {});
  }
}

function forwardApi<K extends AsyncApiMethodKey>(method: K): IVerticeApiClient[K] {
  return (async (...args: Parameters<IVerticeApiClient[K]>) => {
    const route = CONTRACT_ROUTES[method];
    if (import.meta.env.DEV || import.meta.env.MODE === "test") {
      const querySchema = route.querySchema as z.ZodType | null;
      if (querySchema) {
        const parsedQuery = querySchema.safeParse(extractQueryParamsForMock(method, args));
        if (!parsedQuery.success) {
          console.error(
            `[MockVerticeApiClient] Parâmetros de query fora do contrato em "${method}":`,
            {
              issues: parsedQuery.error.issues,
            },
          );
          throw new VerticeApiError(
            "VALIDATION_ERROR",
            422,
            "Parâmetros de query fora do contrato.",
          );
        }
      }

      const requestSchema =
        method === "testConnection" && typeof args[0] === "string"
          ? null
          : (route.requestSchema as z.ZodType | null);
      if (requestSchema) {
        const parsedRequest = requestSchema.safeParse(extractRequestBodyForMock(method, args));
        if (!parsedRequest.success) {
          console.error(
            `[MockVerticeApiClient] Payload de requisição fora do contrato em "${method}":`,
            {
              issues: parsedRequest.error.issues,
            },
          );
          throw new VerticeApiError(
            "VALIDATION_ERROR",
            422,
            "Payload de requisição fora do contrato.",
          );
        }
      }
    }

    const instance = await loadMockClient();
    const fn = instance[method] as (
      ...params: Parameters<IVerticeApiClient[K]>
    ) => ReturnType<IVerticeApiClient[K]>;
    const result = await fn.apply(instance, args);
    if (import.meta.env.DEV || import.meta.env.MODE === "test") {
      const responseSchema = route.responseSchema as z.ZodType<
        Awaited<ReturnType<IVerticeApiClient[K]>>
      >;
      const parsed = responseSchema.safeParse(result);
      if (!parsed.success) {
        console.error(`[MockVerticeApiClient] Resposta fora do contrato em "${method}":`, {
          issues: parsed.error.issues,
        });
        throw new VerticeApiError("INTERNAL_ERROR", 502, "Resposta da API fora do contrato.");
      }
      return parsed.data;
    }
    return result;
  }) as IVerticeApiClient[K];
}

function forwardPrototype<K extends PrototypeToolKey>(method: K): IPrototypeTools[K] {
  return (async (...args: Parameters<IPrototypeTools[K]>) => {
    if (!isMockMode || isMockBlockedInProduction) {
      throw new VerticeApiError(
        "FORBIDDEN",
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
    listWorkflowVersions: forwardApi("listWorkflowVersions"),
    getWorkflowVersion: forwardApi("getWorkflowVersion"),
    restoreWorkflowVersion: forwardApi("restoreWorkflowVersion"),
    testWorkflowNode: forwardApi("testWorkflowNode"),
    getWorkflowTriggers: forwardApi("getWorkflowTriggers"),
    rotateWebhookSecret: forwardApi("rotateWebhookSecret"),
    deleteWorkflow: forwardApi("deleteWorkflow"),
    listRuns: forwardApi("listRuns"),
    getRun: forwardApi("getRun"),
    startRun: forwardApi("startRun"),
    cancelRun: forwardApi("cancelRun"),
    retryRun: forwardApi("retryRun"),
    listRunEvents: forwardApi("listRunEvents"),
    uploadFile: forwardApi("uploadFile"),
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
    listAgentVersions: forwardApi("listAgentVersions"),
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
    listAuditEvents: forwardApi("listAuditEvents"),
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
