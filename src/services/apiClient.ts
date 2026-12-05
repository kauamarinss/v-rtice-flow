import type { IVerticeApiClient } from "@/types/verticeApi";

/** VITE_USE_MOCK_API=true por padrão. Um cliente HTTP real para o FastAPI entra na Etapa 20. */
export const isMockMode = import.meta.env["VITE_USE_MOCK_API"] !== "false";

const defaultMockLatencyMs = import.meta.env.MODE === "test" ? 0 : 120;

let mockClientPromise: Promise<IVerticeApiClient> | null = null;

function loadMockClient(): Promise<IVerticeApiClient> {
  mockClientPromise ??= import("./mockVerticeApiClient").then(
    ({ MockVerticeApiClient }) => new MockVerticeApiClient(defaultMockLatencyMs),
  );
  return mockClientPromise;
}

type AsyncApiMethodKey = Exclude<keyof IVerticeApiClient, "isMockMode">;

function forward<K extends AsyncApiMethodKey>(method: K): IVerticeApiClient[K] {
  return (async (...args: Parameters<IVerticeApiClient[K]>) => {
    const instance = await loadMockClient();
    const fn = instance[method] as (
      ...params: Parameters<IVerticeApiClient[K]>
    ) => ReturnType<IVerticeApiClient[K]>;
    return fn.apply(instance, args);
  }) as IVerticeApiClient[K];
}

function createLazyMockApiClient(): IVerticeApiClient {
  return {
    isMockMode: true,
    getSession: forward("getSession"),
    switchOrganization: forward("switchOrganization"),
    enterCeoSupportMode: forward("enterCeoSupportMode"),
    exitCeoSupportMode: forward("exitCeoSupportMode"),
    switchDemoRole: forward("switchDemoRole"),
    unlockCeoTestMode: forward("unlockCeoTestMode"),
    loginDemo: forward("loginDemo"),
    logoutDemo: forward("logoutDemo"),
    resolveInviteToken: forward("resolveInviteToken"),
    acceptInviteDemo: forward("acceptInviteDemo"),
    listOrganizations: forward("listOrganizations"),
    listWorkflows: forward("listWorkflows"),
    getWorkflow: forward("getWorkflow"),
    createWorkflow: forward("createWorkflow"),
    duplicateWorkflow: forward("duplicateWorkflow"),
    patchWorkflowDraft: forward("patchWorkflowDraft"),
    transitionWorkflowStatus: forward("transitionWorkflowStatus"),
    validateWorkflow: forward("validateWorkflow"),
    restoreWorkflowVersion: forward("restoreWorkflowVersion"),
    testWorkflowNodeDemo: forward("testWorkflowNodeDemo"),
    listRuns: forward("listRuns"),
    getRun: forward("getRun"),
    startRun: forward("startRun"),
    reconcileRun: forward("reconcileRun"),
    getExternalOp: forward("getExternalOp"),
    reconcileExternalOp: forward("reconcileExternalOp"),
    listApprovals: forward("listApprovals"),
    getApproval: forward("getApproval"),
    decideApproval: forward("decideApproval"),
    escalateApproval: forward("escalateApproval"),
    listQuarantines: forward("listQuarantines"),
    getQuarantine: forward("getQuarantine"),
    resolveQuarantine: forward("resolveQuarantine"),
    getOperationsOverview: forward("getOperationsOverview"),
    listConnectors: forward("listConnectors"),
    getConnector: forward("getConnector"),
    listConnections: forward("listConnections"),
    createConnection: forward("createConnection"),
    updateConnection: forward("updateConnection"),
    testConnectionDemo: forward("testConnectionDemo"),
    disconnectConnection: forward("disconnectConnection"),
    reconnectConnectionDemo: forward("reconnectConnectionDemo"),
    listConnectionUsage: forward("listConnectionUsage"),
    listAiProviders: forward("listAiProviders"),
    upsertAiProvider: forward("upsertAiProvider"),
    addAiProviderKey: forward("addAiProviderKey"),
    revokeAiProviderKey: forward("revokeAiProviderKey"),
    validateAiKeyFormatDemo: forward("validateAiKeyFormatDemo"),
    setDefaultAiModel: forward("setDefaultAiModel"),
    getAiFallbackPolicy: forward("getAiFallbackPolicy"),
    saveAiFallbackPolicy: forward("saveAiFallbackPolicy"),
    listVariables: forward("listVariables"),
    upsertVariable: forward("upsertVariable"),
    deleteVariable: forward("deleteVariable"),
    listAgents: forward("listAgents"),
    getAgent: forward("getAgent"),
    createAgent: forward("createAgent"),
    updateAgent: forward("updateAgent"),
    duplicateAgent: forward("duplicateAgent"),
    restoreAgentVersion: forward("restoreAgentVersion"),
    runAgentPlaygroundDemo: forward("runAgentPlaygroundDemo"),
    listDepartments: forward("listDepartments"),
    upsertDepartment: forward("upsertDepartment"),
    deleteDepartment: forward("deleteDepartment"),
    listTeams: forward("listTeams"),
    upsertTeam: forward("upsertTeam"),
    listRoles: forward("listRoles"),
    upsertRole: forward("upsertRole"),
    listMembers: forward("listMembers"),
    getMemberActivitySummary: forward("getMemberActivitySummary"),
    inviteMember: forward("inviteMember"),
    updateMember: forward("updateMember"),
    toggleMemberStatus: forward("toggleMemberStatus"),
    listFreezeWindows: forward("listFreezeWindows"),
    upsertFreezeWindow: forward("upsertFreezeWindow"),
    deleteFreezeWindow: forward("deleteFreezeWindow"),
    getOrgSecuritySettings: forward("getOrgSecuritySettings"),
    saveOrgSecuritySettings: forward("saveOrgSecuritySettings"),
    listTemplates: forward("listTemplates"),
    installTemplate: forward("installTemplate"),
    listNotifications: forward("listNotifications"),
    markNotificationRead: forward("markNotificationRead"),
    markAllNotificationsRead: forward("markAllNotificationsRead"),
    getOrganizationUsage: forward("getOrganizationUsage"),
    requestPlanChangeDemo: forward("requestPlanChangeDemo"),
    getPlatformOverview: forward("getPlatformOverview"),
    getPlatformAdminDetails: forward("getPlatformAdminDetails"),
    createOrganization: forward("createOrganization"),
    updateOrganizationAdmin: forward("updateOrganizationAdmin"),
    updateGlobalConnectorAvailability: forward("updateGlobalConnectorAvailability"),
    listGlobalSupportTickets: forward("listGlobalSupportTickets"),
    resolveSupportTicketDemo: forward("resolveSupportTicketDemo"),
    exportPrototypeSnapshot: forward("exportPrototypeSnapshot"),
    resetPrototypeStore: forward("resetPrototypeStore"),
  };
}

let client: IVerticeApiClient | null = null;
export function getApiClient(): IVerticeApiClient {
  client ??= createLazyMockApiClient();
  return client;
}
