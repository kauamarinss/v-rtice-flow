/**
 * Fábrica única de Query Keys do TanStack Query e política central de `staleTime` por domínio.
 *
 * Regras:
 * - Toda chave escopada por organização recebe `orgId: string | null` logo após o domínio.
 * - `queryKeys.<dominio>.all(orgId)` é sempre prefixo exato de `.list(...)`, `.detail(...)` e sub-chaves
 *   do mesmo domínio, permitindo invalidações previsíveis por prefixo.
 * - Parâmetros opcionais com valor `undefined` são normalizados para evitar duplicação acidental de cache.
 */

export const STALE_TIMES = {
  DEFAULT: 30_000,
  CATALOG: 5 * 60_000,
  OPERATIONAL: 10_000,
  SESSION: 60_000,
} as const;

export interface InboxOverviewParams {
  period?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  tz?: string | undefined;
}

export interface WorkflowListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
  status?: string | undefined;
  department?: string | undefined;
}

export interface RunListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
  status?: string | undefined;
  mode?: string | undefined;
  workflow_id?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface ApprovalListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
  status?: string | undefined;
  run_id?: string | undefined;
  workflow_id?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface QuarantineListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
  status?: string | undefined;
  run_id?: string | undefined;
}

export interface VersionListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
}

export interface ConnectionUsageParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
}

export interface AgentListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
  status?: string | undefined;
  department?: string | undefined;
}

export interface VariableListParams {
  environment?: string | undefined;
}

export interface MemberListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
  status?: string | undefined;
  department?: string | undefined;
}

export interface AuditEventListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  actor_user_id?: string | undefined;
  entity_type?: string | undefined;
  entity_id?: string | undefined;
  action?: string | undefined;
}

export interface RunEventListParams {
  limit?: number | undefined;
  cursor?: string | undefined;
  search?: string | undefined;
}

export interface TemplateListParams {
  search?: string | undefined;
  segment?: string | undefined;
  kind?: string | undefined;
}

function normalizeParams<T extends object>(params?: T): Partial<T> {
  if (!params) return {};
  const normalized: Partial<T> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      (normalized as Record<string, unknown>)[key] = value;
    }
  }
  return normalized;
}

export const queryKeys = {
  session: {
    all: () => ["session"] as const,
  },

  platform: {
    all: () => ["platform"] as const,
    overview: () => ["platform", "overview"] as const,
    details: () => ["platform", "details"] as const,
    organizations: () => ["platform", "organizations"] as const,
    connectors: () => ["platform", "connectors"] as const,
    mcpDomains: () => ["platform", "mcp-domains"] as const,
    supportTickets: () => ["platform", "support-tickets"] as const,
  },

  inbox: {
    all: (orgId: string | null) => ["inbox", orgId] as const,
    overview: (orgId: string | null, params?: InboxOverviewParams) =>
      ["inbox", orgId, "overview", normalizeParams(params)] as const,
    counts: (orgId: string | null) => ["inbox", orgId, "counts"] as const,
  },

  workflows: {
    all: (orgId: string | null) => ["workflows", orgId] as const,
    list: (orgId: string | null, params?: WorkflowListParams) =>
      ["workflows", orgId, "list", normalizeParams(params)] as const,
    detail: (orgId: string | null, id: string | null) =>
      ["workflows", orgId, "detail", id] as const,
    versions: (orgId: string | null, id: string | null, params?: VersionListParams) =>
      params !== undefined
        ? (["workflows", orgId, "versions", id, normalizeParams(params)] as const)
        : (["workflows", orgId, "versions", id] as const),
    version: (orgId: string | null, id: string | null, revision: number | null) =>
      ["workflows", orgId, "version", id, revision] as const,
    triggers: (orgId: string | null, id: string | null) =>
      ["workflows", orgId, "triggers", id] as const,
  },

  runs: {
    all: (orgId: string | null) => ["runs", orgId] as const,
    list: (orgId: string | null, params?: RunListParams) =>
      ["runs", orgId, "list", normalizeParams(params)] as const,
    detail: (orgId: string | null, id: string | null) => ["runs", orgId, "detail", id] as const,
    events: (orgId: string | null, runId: string | null, params?: RunEventListParams) =>
      params !== undefined
        ? (["runs", orgId, "events", runId, normalizeParams(params)] as const)
        : (["runs", orgId, "events", runId] as const),
    externalOp: (orgId: string | null, id: string | null) =>
      ["runs", orgId, "external-op", id] as const,
    approvals: (orgId: string | null, params?: ApprovalListParams) =>
      ["runs", orgId, "approvals", normalizeParams(params)] as const,
    approval: (orgId: string | null, approvalId: string | null) =>
      ["runs", orgId, "approval", approvalId] as const,
    quarantines: (orgId: string | null, params?: QuarantineListParams) =>
      ["runs", orgId, "quarantines", normalizeParams(params)] as const,
    quarantine: (orgId: string | null, quarantineId: string | null) =>
      ["runs", orgId, "quarantine", quarantineId] as const,
  },

  agents: {
    all: (orgId: string | null) => ["agents", orgId] as const,
    list: (orgId: string | null, params?: AgentListParams) =>
      ["agents", orgId, "list", normalizeParams(params)] as const,
    detail: (orgId: string | null, id: string | null) => ["agents", orgId, "detail", id] as const,
    versions: (orgId: string | null, id: string | null, params?: VersionListParams) =>
      params !== undefined
        ? (["agents", orgId, "versions", id, normalizeParams(params)] as const)
        : (["agents", orgId, "versions", id] as const),
  },

  integrations: {
    all: (orgId: string | null) => ["integrations", orgId] as const,
    catalog: () => ["integrations", "catalog"] as const,
    connector: (slug: string | null) => ["integrations", "catalog", slug] as const,
    connections: (orgId: string | null, slug?: string) =>
      slug !== undefined
        ? (["integrations", orgId, "connections", slug] as const)
        : (["integrations", orgId, "connections"] as const),
    capabilities: (orgId: string | null, connectionId: string | null) =>
      ["integrations", orgId, "capabilities", connectionId] as const,
    capabilitiesBySlug: (orgId: string | null, slug: string, connectionIdsKey: string) =>
      ["integrations", orgId, "capabilities", "by-slug", slug, connectionIdsKey] as const,
    boundCapabilities: (orgId: string | null, connectionIdsKey: string) =>
      ["integrations", orgId, "capabilities", "bound", connectionIdsKey] as const,
    usage: (orgId: string | null, connectionId: string | null, params?: ConnectionUsageParams) =>
      params !== undefined
        ? (["integrations", orgId, "usage", connectionId, normalizeParams(params)] as const)
        : (["integrations", orgId, "usage", connectionId] as const),
    mcpServers: (orgId: string | null) => ["integrations", orgId, "mcp-servers"] as const,
    mcpChanges: (orgId: string | null, connectionId: string | null) =>
      ["integrations", orgId, "mcp-changes", connectionId] as const,
  },

  aiProviders: {
    all: (orgId: string | null) => ["ai-providers", orgId] as const,
    list: (orgId: string | null) => ["ai-providers", orgId, "list"] as const,
    fallbackPolicy: (orgId: string | null) => ["ai-providers", orgId, "fallback-policy"] as const,
  },

  variables: {
    all: (orgId: string | null) => ["variables", orgId] as const,
    list: (orgId: string | null, params?: VariableListParams) =>
      ["variables", orgId, "list", normalizeParams(params)] as const,
  },

  team: {
    all: (orgId: string | null) => ["team", orgId] as const,
    members: (orgId: string | null, params?: MemberListParams) =>
      ["team", orgId, "members", normalizeParams(params)] as const,
    departments: (orgId: string | null) => ["team", orgId, "departments"] as const,
    teams: (orgId: string | null) => ["team", orgId, "teams"] as const,
    roles: (orgId: string | null) => ["team", orgId, "roles"] as const,
    invites: (orgId: string | null) => ["team", orgId, "invites"] as const,
    inviteToken: (token: string) => ["team", "invite-token", token] as const,
    activity: (orgId: string | null, memberId: string | null) =>
      ["team", orgId, "activity", memberId] as const,
  },

  billing: {
    all: (orgId: string | null) => ["billing", orgId] as const,
    usage: (orgId: string | null) => ["billing", orgId, "usage"] as const,
    capacityRequests: (orgId: string | null) => ["billing", orgId, "capacity-requests"] as const,
  },

  settings: {
    all: (orgId: string | null) => ["settings", orgId] as const,
    security: (orgId: string | null) => ["settings", orgId, "security"] as const,
    freezeWindows: (orgId: string | null) => ["settings", orgId, "freeze-windows"] as const,
    profile: () => ["settings", "profile"] as const,
    notifications: (orgId?: string | null) =>
      orgId !== undefined
        ? (["settings", "notifications", orgId] as const)
        : (["settings", "notifications"] as const),
  },

  audit: {
    all: (orgId: string | null) => ["audit", orgId] as const,
    list: (orgId: string | null, params?: AuditEventListParams) =>
      ["audit", orgId, "list", normalizeParams(params)] as const,
  },

  templates: {
    all: (orgId: string | null) => ["templates", orgId] as const,
    list: (orgId: string | null, params?: TemplateListParams) =>
      ["templates", orgId, "list", normalizeParams(params)] as const,
  },

  prototype: {
    all: () => ["prototype"] as const,
    demoHints: () => ["prototype", "demo-hints"] as const,
    snapshot: (orgId?: string | null) =>
      orgId !== undefined
        ? (["prototype", "snapshot", orgId] as const)
        : (["prototype", "snapshot"] as const),
  },
} as const;
