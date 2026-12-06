import { VerticeApiError, type IPrototypeTools, type IVerticeApiClient } from "@/types/verticeApi";

/** VITE_USE_MOCK_API=true por padrão. Um cliente HTTP real para o FastAPI entra na Etapa 20. */
export const isMockMode = import.meta.env["VITE_USE_MOCK_API"] !== "false";

const defaultMockLatencyMs = import.meta.env.MODE === "test" ? 0 : 120;

type MockClientInstance = IVerticeApiClient & IPrototypeTools;

let mockClientPromise: Promise<MockClientInstance> | null = null;

function loadMockClient(): Promise<MockClientInstance> {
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

function forwardApi<K extends AsyncApiMethodKey>(method: K): IVerticeApiClient[K] {
  return (async (...args: Parameters<IVerticeApiClient[K]>) => {
    const instance = await loadMockClient();
    const fn = instance[method] as (
      ...params: Parameters<IVerticeApiClient[K]>
    ) => ReturnType<IVerticeApiClient[K]>;
    return fn.apply(instance, args);
  }) as IVerticeApiClient[K];
}

function forwardPrototype<K extends PrototypeToolKey>(method: K): IPrototypeTools[K] {
  return (async (...args: Parameters<IPrototypeTools[K]>) => {
    if (!isMockMode) {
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
    switchOrganization: forwardApi("switchOrganization"),
    enterCeoSupportMode: forwardApi("enterCeoSupportMode"),
    exitCeoSupportMode: forwardApi("exitCeoSupportMode"),
    login: forwardApi("login"),
    logout: forwardApi("logout"),
    resolveInviteToken: forwardApi("resolveInviteToken"),
    acceptInvite: forwardApi("acceptInvite"),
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
    listConnectors: forwardApi("listConnectors"),
    getConnector: forwardApi("getConnector"),
    listConnections: forwardApi("listConnections"),
    createConnection: forwardApi("createConnection"),
    updateConnection: forwardApi("updateConnection"),
    testConnection: forwardApi("testConnection"),
    disconnectConnection: forwardApi("disconnectConnection"),
    initiateConnectionOAuth: forwardApi("initiateConnectionOAuth"),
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
    listVariables: forwardApi("listVariables"),
    upsertVariable: forwardApi("upsertVariable"),
    deleteVariable: forwardApi("deleteVariable"),
    listAgents: forwardApi("listAgents"),
    getAgent: forwardApi("getAgent"),
    createAgent: forwardApi("createAgent"),
    updateAgent: forwardApi("updateAgent"),
    duplicateAgent: forwardApi("duplicateAgent"),
    restoreAgentVersion: forwardApi("restoreAgentVersion"),
    runAgentPlayground: forwardApi("runAgentPlayground"),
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
    updateGlobalConnectorAvailability: forwardApi("updateGlobalConnectorAvailability"),
    listGlobalSupportTickets: forwardApi("listGlobalSupportTickets"),
    resolveSupportTicket: forwardApi("resolveSupportTicket"),
  };
}

function createLazyPrototypeTools(): IPrototypeTools {
  return {
    switchDemoRole: forwardPrototype("switchDemoRole"),
    unlockCeoTestMode: forwardPrototype("unlockCeoTestMode"),
    exportPrototypeSnapshot: forwardPrototype("exportPrototypeSnapshot"),
    resetPrototypeStore: forwardPrototype("resetPrototypeStore"),
    requestPlanChangeDemo: forwardPrototype("requestPlanChangeDemo"),
  };
}

let client: IVerticeApiClient | null = null;
export function getApiClient(): IVerticeApiClient {
  client ??= createLazyMockApiClient();
  return client;
}

let prototypeTools: IPrototypeTools | null = null;
export function getPrototypeTools(): IPrototypeTools {
  prototypeTools ??= createLazyPrototypeTools();
  return prototypeTools;
}
