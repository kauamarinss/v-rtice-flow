import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Clock,
  FileKey2,
  HeartPulse,
  Info,
  KeyRound,
  Link2,
  Play,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId } from "@/components/vt/session";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { ConnectAccountModal } from "@/components/vt/integrations/ConnectAccountModal";
import { ConnectionActionsBar } from "@/components/vt/integrations/ConnectionActionsBar";
import { CustomRestOperationsSection } from "@/components/vt/integrations/CustomRestOperationsSection";
import { ConnectMcpModal } from "@/components/vt/integrations/mcp/ConnectMcpModal";
import { McpChangesDiffView } from "@/components/vt/integrations/mcp/McpChangesDiffView";
import {
  McpToolsPolicyTable,
  type McpToolPolicyRowItem,
} from "@/components/vt/integrations/mcp/McpToolsPolicyTable";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  MCP_AUTH_METHOD_LABELS,
  MCP_CONNECTOR_SLUG,
  MCP_DATA_CLASSIFICATION_LABELS,
  MCP_TRANSPORT_LABELS,
  getConnectorIcon,
  getCredentialDaysRemaining,
} from "@/lib/integrations";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { formatDateTime } from "@/lib/format";
import {
  VerticeApiError,
  type BlockingDependency,
  type ConnectorCapability,
  type ConnectorConnection,
  type McpToolPolicy,
} from "@/types/verticeApi";

export const Route = createFileRoute("/integrations/$slug")({
  head: () => ({
    meta: [
      { title: "Detalhe da integração — Vértice" },
      {
        name: "description",
        content:
          "Gestão de contas conectadas, gatilhos, ações disponíveis e histórico de utilização.",
      },
      { property: "og:title", content: "Detalhe da integração — Vértice" },
      {
        property: "og:description",
        content:
          "Gestão de contas conectadas, gatilhos, ações disponíveis e histórico de utilização.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IntegrationDetailRoute,
});

function IntegrationDetailRoute() {
  const { slug } = Route.useParams();
  return <IntegrationDetailPage slug={slug} />;
}

type DetailTab = "connections" | "capabilities" | "usage";
type McpDetailTab = "tools" | "changes" | "usage" | "health";

const nf = new Intl.NumberFormat("pt-BR");

export function IntegrationDetailPage({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const canManageIntegrations = perms.can("integrations.manage");
  const activeOrgId = useActiveOrgId();
  const isMcpConnector = slug === MCP_CONNECTOR_SLUG;

  const [activeTab, setActiveTab] = useState<DetailTab>("connections");
  const [mcpTab, setMcpTab] = useState<McpDetailTab>("tools");
  const [selectedMcpConnId, setSelectedMcpConnId] = useState<string>("");
  const [selectedUsageConnId, setSelectedUsageConnId] = useState<string>("");
  const [usageCursorState, setUsageCursorState] = useState<{
    connectionId: string | null;
    history: Array<string | undefined>;
  }>({ connectionId: null, history: [undefined] });
  const [draftMcpPolicies, setDraftMcpPolicies] = useState<Record<string, McpToolPolicy>>({});
  const [mcpPoliciesDirty, setMcpPoliciesDirty] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<ConnectorConnection | null>(null);
  const [removingMcpConnection, setRemovingMcpConnection] = useState<ConnectorConnection | null>(
    null,
  );
  const [deleteMcpError, setDeleteMcpError] = useState<string | null>(null);
  const [deleteMcpBlocking, setDeleteMcpBlocking] = useState<BlockingDependency[]>([]);

  const {
    data: connector,
    isLoading: loadingConnector,
    isError: isConnectorError,
    error: connectorError,
    refetch: refetchConnector,
    isFetching: isFetchingConnector,
  } = useQuery({
    queryKey: queryKeys.integrations.connector(slug),
    queryFn: () => getApiClient().getConnector(slug),
    staleTime: STALE_TIMES.CATALOG,
  });

  const {
    data: connections = [],
    isLoading: loadingConnections,
    isError: isConnectionsError,
    error: connectionsError,
    refetch: refetchConnections,
  } = useQuery({
    queryKey: queryKeys.integrations.connections(activeOrgId, slug),
    queryFn: () => getApiClient().listConnections(slug),
    enabled: activeOrgId !== null && Boolean(connector),
    placeholderData: (prev) => prev,
  });

  const connectionIdsKey = connections.map((c) => c.id).join(",");

  const activeMcpConnection = useMemo(() => {
    if (!isMcpConnector || connections.length === 0) return null;
    return connections.find((c) => c.id === selectedMcpConnId) ?? connections[0] ?? null;
  }, [isMcpConnector, connections, selectedMcpConnId]);

  const activeUsageConnection = useMemo(() => {
    if (connections.length === 0) return null;
    if (isMcpConnector) return activeMcpConnection;
    const explicit = connections.find((c) => c.id === selectedUsageConnId);
    if (explicit) return explicit;
    return (
      connections.find(
        (c) => c.usage_workflow_ids.length > 0 || (c.usage_agent_ids?.length ?? 0) > 0,
      ) ??
      connections[0] ??
      null
    );
  }, [connections, isMcpConnector, activeMcpConnection, selectedUsageConnId]);

  const activeUsageConnectionId = activeUsageConnection?.id ?? null;
  const usageCursorHistory =
    usageCursorState.connectionId === activeUsageConnectionId
      ? usageCursorState.history
      : [undefined];
  const currentUsageCursor = usageCursorHistory[usageCursorHistory.length - 1];
  const usagePageParams = useMemo(
    () => ({
      limit: 25,
      ...(currentUsageCursor ? { cursor: currentUsageCursor } : {}),
    }),
    [currentUsageCursor],
  );
  const isUsageTabActive = isMcpConnector ? mcpTab === "usage" : activeTab === "usage";

  const { data: usagePage, isLoading: isLoadingUsage } = useQuery({
    queryKey: queryKeys.integrations.usage(activeOrgId, activeUsageConnectionId, usagePageParams),
    queryFn: () => getApiClient().listConnectionUsage(activeUsageConnectionId!, usagePageParams),
    enabled: activeOrgId !== null && isUsageTabActive && activeUsageConnectionId !== null,
    placeholderData: (prev) => prev,
  });

  const usageLogs = useMemo(() => usagePage?.items ?? [], [usagePage?.items]);
  const totalUsageLogs = usagePage?.total ?? usageLogs.length;
  const nextUsageCursor = usagePage?.next_cursor ?? null;

  const estimatedTotalUsageBadge = useMemo(() => {
    if (isMcpConnector) {
      if (isUsageTabActive && usagePage) return usagePage.total;
      if (!activeMcpConnection) return 0;
      return (
        activeMcpConnection.usage_workflow_ids.length +
        (activeMcpConnection.usage_agent_ids?.length ?? 0)
      );
    }
    if (isUsageTabActive && usagePage) return usagePage.total;
    return connections.reduce(
      (sum, c) => sum + c.usage_workflow_ids.length + (c.usage_agent_ids?.length ?? 0),
      0,
    );
  }, [isMcpConnector, isUsageTabActive, usagePage, activeMcpConnection, connections]);

  const { data: dynamicCapabilities = [] } = useQuery({
    queryKey: queryKeys.integrations.capabilitiesBySlug(activeOrgId, slug, connectionIdsKey),
    queryFn: async (): Promise<ConnectorCapability[]> => {
      if (connections.length === 0) return connector?.capabilities ?? [];
      const api = getApiClient();
      const lists = await Promise.all(connections.map((c) => api.listConnectionCapabilities(c.id)));
      const merged = new Map<string, ConnectorCapability>();
      for (const cap of connector?.capabilities ?? []) {
        merged.set(cap.key, cap);
      }
      for (const cap of lists.flat()) {
        merged.set(cap.key, cap);
      }
      return [...merged.values()];
    },
    enabled: activeOrgId !== null && Boolean(connector),
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => getApiClient().testConnection(id),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      if (res.ok) {
        toast.success(`Conexão verificada (HTTP ${res.http_status} · ${res.latency_ms} ms).`);
      } else {
        toast.warning(res.summary);
      }
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Falha ao testar conexão.");
    },
  });

  const reconnectMutation = useMutation({
    mutationFn: (id: string) => getApiClient().reauthorizeConnection(id),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      toast.success(`Autorização renovada para "${updated.account_label}".`);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível reautorizar.");
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) => getApiClient().disconnectConnection(id),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      toast.success(`Conta "${updated.account_label}" desativada.`);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível desativar.");
    },
  });

  useEffect(() => {
    if (!isMcpConnector) return;
    if (activeMcpConnection && activeMcpConnection.id !== selectedMcpConnId) {
      setSelectedMcpConnId(activeMcpConnection.id);
    }
  }, [isMcpConnector, activeMcpConnection, selectedMcpConnId]);

  const { data: activeMcpCaps = [] } = useQuery({
    queryKey: queryKeys.integrations.capabilities(activeOrgId, activeMcpConnection?.id ?? null),
    queryFn: () => getApiClient().listConnectionCapabilities(activeMcpConnection!.id),
    enabled: activeOrgId !== null && Boolean(isMcpConnector && activeMcpConnection?.id),
  });

  useEffect(() => {
    if (!activeMcpConnection?.mcp_metadata) {
      setDraftMcpPolicies({});
      setMcpPoliciesDirty(false);
      return;
    }
    setDraftMcpPolicies({ ...activeMcpConnection.mcp_metadata.tool_policies });
    setMcpPoliciesDirty(false);
  }, [activeMcpConnection]);

  const saveMcpPoliciesMutation = useMutation({
    mutationFn: () => {
      if (!activeMcpConnection) throw new Error("Nenhum servidor MCP selecionado.");
      return getApiClient().updateMcpToolPolicies(activeMcpConnection.id, {
        tool_policies: Object.values(draftMcpPolicies),
      });
    },
    onSuccess: async (updated) => {
      await qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      setMcpPoliciesDirty(false);
      toast.success(`Políticas MCP de "${updated.account_label}" salvas com sucesso.`);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Falha ao salvar políticas MCP.");
    },
  });

  const deleteMcpServerMutation = useMutation({
    mutationFn: (connectionId: string) => getApiClient().deleteMcpServer(connectionId),
    onSuccess: async () => {
      const removed = removingMcpConnection;
      setRemovingMcpConnection(null);
      setDeleteMcpError(null);
      setDeleteMcpBlocking([]);
      if (removed && selectedMcpConnId === removed.id) {
        setSelectedMcpConnId("");
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) }),
        qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) }),
      ]);
      toast.success(
        removed
          ? `Servidor MCP "${removed.account_label}" removido da organização.`
          : "Servidor MCP removido com sucesso.",
      );
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError) {
        setDeleteMcpBlocking(err.details?.blocking_dependencies ?? []);
        setDeleteMcpError(err.message || "Não foi possível remover o servidor MCP.");
      } else {
        setDeleteMcpBlocking([]);
        setDeleteMcpError(
          err instanceof Error ? err.message : "Não foi possível remover o servidor MCP.",
        );
      }
    },
  });

  const mcpToolRows: McpToolPolicyRowItem[] = useMemo(() => {
    if (!isMcpConnector || !activeMcpConnection) return [];
    return activeMcpCaps
      .map((cap) => {
        const policy = draftMcpPolicies[cap.key] ?? cap.mcp_policy;
        if (!policy) return null;
        return {
          key: cap.key,
          label: cap.label,
          description: cap.description,
          schema_hash: cap.schema_hash,
          policy,
        };
      })
      .filter((r): r is McpToolPolicyRowItem => r !== null);
  }, [isMcpConnector, activeMcpConnection, activeMcpCaps, draftMcpPolicies]);

  const pendingMcpChangesCount = useMemo(() => {
    if (!activeMcpConnection?.mcp_metadata) return 0;
    return Object.values(activeMcpConnection.mcp_metadata.tool_policies).filter((p) =>
      Boolean(p.pending_change),
    ).length;
  }, [activeMcpConnection]);

  const connectionLabelById = useMemo(
    () => new Map(connections.map((c) => [c.id, c.account_label])),
    [connections],
  );

  const busyConnectionId = testMutation.isPending
    ? testMutation.variables
    : reconnectMutation.isPending
      ? reconnectMutation.variables
      : disconnectMutation.isPending
        ? disconnectMutation.variables
        : null;

  if (!canManageIntegrations) {
    return (
      <AccessDeniedView
        areaLabel="Detalhe da integração"
        requiredPermissions={["integrations.manage"]}
      />
    );
  }

  if (loadingConnector) {
    return <VtCardsSkeleton count={2} columnsClassName="grid-cols-1" />;
  }

  if (isConnectorError) {
    const isNotFound =
      connectorError instanceof VerticeApiError && connectorError.code === "NOT_FOUND";
    if (!isNotFound) {
      return (
        <div className="py-6">
          <ApiErrorState
            error={connectorError}
            title="Não foi possível carregar os detalhes da integração"
            onRetry={() => {
              void refetchConnector();
            }}
            isRetrying={isFetchingConnector}
            testId="integration-detail-error-state"
            secondaryAction={
              <VtButton asChild variant="secondary">
                <Link to="/integrations">
                  <ArrowLeft aria-hidden className="size-4" />
                  Voltar para Integrações
                </Link>
              </VtButton>
            }
          />
        </div>
      );
    }

    return (
      <OpaqueSurface data-testid="integration-not-found-state">
        <EmptyState
          icon={Link2}
          title="Conector não encontrado"
          description={
            connectorError.message ||
            `Não localizamos um conector com o identificador "${slug}" no catálogo.`
          }
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/integrations">
                <ArrowLeft aria-hidden className="size-3.5" />
                Voltar para Integrações
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  if (!connector) {
    return (
      <OpaqueSurface data-testid="integration-not-found-state">
        <EmptyState
          icon={Link2}
          title="Conector não encontrado"
          description={`Não localizamos um conector com o identificador "${slug}" no catálogo.`}
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/integrations">
                <ArrowLeft aria-hidden className="size-3.5" />
                Voltar para Integrações
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  const Icon = getConnectorIcon(connector.icon_key);
  const isPlanned = connector.availability === "planned";
  const allCapabilities =
    dynamicCapabilities.length > 0 ? dynamicCapabilities : connector.capabilities;
  const triggers = allCapabilities.filter((c) => c.kind === "trigger");
  const actions = allCapabilities.filter((c) => c.kind === "action");

  const openCreateModal = () => {
    if (isPlanned) return;
    if (isMcpConnector) {
      setMcpModalOpen(true);
      return;
    }
    setEditingConnection(null);
    setModalOpen(true);
  };

  const openEditModal = (conn: ConnectorConnection) => {
    setEditingConnection(conn);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {isConnectionsError && (
        <QueryErrorState
          title="Não foi possível carregar as contas conectadas"
          error={connectionsError}
          onRetry={() => {
            void refetchConnections();
          }}
          testId="integration-connections-error-state"
        />
      )}
      <div data-testid="integration-detail-header" className="space-y-4">
        <PageHeader
          showTitle
          eyebrow={
            <>
              <Link
                to="/integrations"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-muted-text transition-colors hover:text-vt-graphite"
              >
                <ArrowLeft aria-hidden className="size-3.5" />
                Voltar para Integrações
              </Link>
              <span className="rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-medium text-vt-muted-text">
                {CONNECTOR_CATEGORY_LABELS[connector.category]}
              </span>
              <StatusBadge kind="connector_availability" value={connector.availability} />
              <span className="inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 text-xs font-medium text-vt-muted-text">
                <KeyRound aria-hidden className="size-3" />
                {CONNECTOR_AUTH_TYPE_LABELS[connector.auth_type]}
              </span>
              <code className="rounded-md bg-vt-surface-subtle px-2 py-0.5 font-mono text-xs text-vt-muted-text">
                {connector.slug}
              </code>
            </>
          }
          title={
            <span className="inline-flex items-center gap-3">
              <ProviderLogo
                brandKey={connector.slug}
                name={connector.name}
                size="lg"
                fallbackIcon={Icon}
              />
              <span>{connector.name}</span>
            </span>
          }
          description={connector.short_description}
          actions={
            <VtButton
              variant="primary"
              data-testid="connect-new-account-btn"
              disabled={isPlanned}
              onClick={openCreateModal}
              title={
                isPlanned
                  ? "Conector planejado para integração futura"
                  : `Conectar nova conta ${connector.name}`
              }
            >
              <Plus aria-hidden className="size-4" />
              {isMcpConnector ? "Conectar servidor MCP" : "Conectar nova conta"}
            </VtButton>
          }
        />

        {/* Notas e status do conector em superfície opaca */}
        <OpaqueSurface variant="card" className="space-y-3 py-4">
          {/* Banner explícito para conectores planejados */}
          {isPlanned && (
            <div
              role="status"
              data-testid="planned-connector-banner"
              className="flex items-start gap-3 rounded-inner-card border border-vt-border bg-vt-disabled-bg px-4 py-3 text-xs leading-relaxed text-vt-graphite"
            >
              <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-muted-text" />
              <div>
                <p className="font-semibold text-vt-graphite">
                  Conector planejado para integração futura
                </p>
                <p className="mt-0.5 text-vt-muted-text">
                  As especificações de gatilhos e ações já constam no catálogo para planejamento,
                  mas a criação de contas permanece desabilitada até a homologação deste conector no
                  servidor.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-4 py-3 text-xs leading-relaxed text-vt-muted-text">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-muted-text" />
            <p>{connector.docs_notes}</p>
          </div>
        </OpaqueSurface>
      </div>

      {/* Navegação interna por abas: visão MCP dedicada vs. conectores padrão */}
      {isMcpConnector ? (
        <div data-testid="mcp-detail-workspace" className="space-y-5">
          {connections.length === 0 ? (
            <OpaqueSurface>
              <EmptyState
                icon={Link2}
                title="Nenhum servidor MCP conectado"
                description="Use o assistente em 4 passos para descobrir ferramentas via Streamable HTTP e aplicar políticas fail-closed por schema_hash."
                action={
                  <VtButton
                    variant="primary"
                    size="sm"
                    data-testid="mcp-connect-empty-btn"
                    onClick={() => setMcpModalOpen(true)}
                  >
                    <Plus aria-hidden className="size-3.5" />
                    Conectar primeiro servidor MCP
                  </VtButton>
                }
              />
            </OpaqueSurface>
          ) : (
            <>
              {/* Seletor de servidor MCP quando há múltiplos servidores */}
              <OpaqueSurface
                variant="card"
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    htmlFor="mcp-server-selector"
                    className="text-xs font-semibold text-vt-muted-text"
                  >
                    Servidor MCP ativo:
                  </label>
                  <select
                    id="mcp-server-selector"
                    data-testid="mcp-server-selector"
                    value={activeMcpConnection?.id ?? ""}
                    onChange={(e) => setSelectedMcpConnId(e.target.value)}
                    className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs font-semibold text-vt-graphite"
                  >
                    {connections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.account_label} ({c.mcp_metadata?.server_name ?? c.environment})
                      </option>
                    ))}
                  </select>
                  {activeMcpConnection && (
                    <>
                      <StatusBadge
                        kind="connection_environment"
                        value={activeMcpConnection.environment}
                      />
                      <StatusBadge kind="connection_status" value={activeMcpConnection.status} />
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {activeMcpConnection?.mcp_metadata && (
                    <span className="font-mono text-[11px] text-vt-muted-text">
                      {activeMcpConnection.mcp_metadata.endpoint_url} · MCP{" "}
                      {activeMcpConnection.mcp_metadata.protocol_version}
                    </span>
                  )}
                  {activeMcpConnection && (
                    <VtButton
                      size="sm"
                      variant="ghost"
                      data-testid="mcp-remove-server-btn"
                      onClick={() => {
                        setDeleteMcpError(null);
                        setDeleteMcpBlocking([]);
                        setRemovingMcpConnection(activeMcpConnection);
                      }}
                      className="text-vt-muted-text hover:bg-vt-danger-bg/60 hover:text-vt-danger"
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                      Remover servidor MCP
                    </VtButton>
                  )}
                </div>
              </OpaqueSurface>

              {/* 4 Abas MCP: Ferramentas, Alterações detectadas, Histórico de uso, Saúde */}
              <div className="max-w-full overflow-x-auto">
                <SegmentedControl<McpDetailTab>
                  ariaLabel="Seções do servidor MCP"
                  value={mcpTab}
                  onChange={setMcpTab}
                  options={[
                    {
                      value: "tools",
                      label: "Ferramentas",
                      badge: mcpToolRows.length,
                      icon: Wrench,
                    },
                    {
                      value: "changes",
                      label: "Alterações detectadas",
                      badge: pendingMcpChangesCount,
                      icon: ShieldAlert,
                    },
                    {
                      value: "usage",
                      label: "Histórico de uso",
                      badge: estimatedTotalUsageBadge,
                      icon: Activity,
                    },
                    {
                      value: "health",
                      label: "Saúde",
                      icon: HeartPulse,
                    },
                  ]}
                />
              </div>

              {mcpTab === "tools" && activeMcpConnection && (
                <section aria-label="Ferramentas MCP e políticas" className="space-y-4">
                  <McpToolsPolicyTable
                    tools={mcpToolRows}
                    environment={activeMcpConnection.environment}
                    onChangePolicy={(toolKey, nextPolicy) => {
                      setDraftMcpPolicies((prev) => ({ ...prev, [toolKey]: nextPolicy }));
                      setMcpPoliciesDirty(true);
                    }}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-vt-muted-text">
                      {mcpPoliciesDirty
                        ? "Há alterações não salvas nas políticas de ferramentas MCP."
                        : "Todas as políticas estão sincronizadas com a conexão MCP."}
                    </p>
                    <VtButton
                      variant="primary"
                      size="sm"
                      data-testid="mcp-save-policies-btn"
                      disabled={!mcpPoliciesDirty || saveMcpPoliciesMutation.isPending}
                      onClick={() => saveMcpPoliciesMutation.mutate()}
                    >
                      <Save aria-hidden className="size-3.5" />
                      {saveMcpPoliciesMutation.isPending ? "Salvando…" : "Salvar políticas"}
                    </VtButton>
                  </div>
                </section>
              )}

              {mcpTab === "changes" && activeMcpConnection && (
                <section aria-label="Alterações detectadas MCP">
                  <McpChangesDiffView connection={activeMcpConnection} />
                </section>
              )}

              {mcpTab === "usage" && activeMcpConnection && (
                <section aria-label="Histórico de uso MCP">
                  {isLoadingUsage && usageLogs.length === 0 ? (
                    <VtCardsSkeleton count={1} columnsClassName="grid-cols-1" />
                  ) : usageLogs.length === 0 ? (
                    <OpaqueSurface>
                      <EmptyState
                        icon={Activity}
                        title="Sem utilização registrada nos últimos 7 dias"
                        description="Vincule ferramentas deste servidor MCP no Editor de Fluxos (bloco Ferramenta MCP) ou no Estúdio de Agentes para acompanhar o uso aqui."
                      />
                    </OpaqueSurface>
                  ) : (
                    <OpaqueSurface variant="table" data-testid="mcp-usage-table">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[740px] text-sm">
                          <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
                            <tr>
                              <th className="px-6 py-3 font-semibold">Automação / Agente</th>
                              <th className="px-4 py-3 font-semibold">Ferramenta MCP</th>
                              <th className="px-4 py-3 font-semibold">Último uso</th>
                              <th className="px-6 py-3 text-right font-semibold">Chamadas (7d)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                            {usageLogs.map((log) => (
                              <tr key={log.id} className="hover:bg-vt-surface-subtle/60">
                                <td className="px-6 py-3.5 font-semibold text-vt-graphite">
                                  {log.workflow_code} · {log.workflow_name}
                                </td>
                                <td className="px-4 py-3.5">
                                  <code className="rounded-md border border-vt-border-subtle bg-vt-surface-subtle px-2 py-0.5 font-mono text-xs text-vt-graphite">
                                    {log.capability_key}
                                  </code>
                                </td>
                                <td className="vt-num px-4 py-3.5 text-xs text-vt-muted-text">
                                  {formatDateTime(log.last_used_at)}
                                </td>
                                <td className="vt-num px-6 py-3.5 text-right font-semibold text-vt-graphite">
                                  {nf.format(log.calls_7d)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <CursorPaginationBar
                        shownCount={usageLogs.length}
                        totalCount={totalUsageLogs}
                        hasPrev={usageCursorHistory.length > 1}
                        hasNext={Boolean(nextUsageCursor)}
                        onPrev={() =>
                          setUsageCursorState({
                            connectionId: activeUsageConnectionId,
                            history: usageCursorHistory.slice(0, -1),
                          })
                        }
                        onNext={() => {
                          if (!nextUsageCursor) return;
                          setUsageCursorState({
                            connectionId: activeUsageConnectionId,
                            history: [...usageCursorHistory, nextUsageCursor],
                          });
                        }}
                        itemLabel="registros de uso"
                        testId="mcp-usage-pagination"
                      />
                    </OpaqueSurface>
                  )}
                </section>
              )}

              {mcpTab === "health" && activeMcpConnection && (
                <section aria-label="Saúde do servidor MCP" data-testid="mcp-health-tab">
                  <OpaqueSurface variant="card" className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-brand text-base font-bold text-vt-graphite">
                            {activeMcpConnection.account_label}
                          </h2>
                          <StatusBadge
                            kind="connection_environment"
                            value={activeMcpConnection.environment}
                          />
                          <StatusBadge
                            kind="connection_status"
                            value={activeMcpConnection.status}
                          />
                        </div>
                        <p className="font-mono text-xs text-vt-muted-text">
                          {activeMcpConnection.masked_credential_preview}
                        </p>
                      </div>
                      <ConnectionActionsBar
                        connection={activeMcpConnection}
                        isBusy={busyConnectionId === activeMcpConnection.id}
                        onTest={() => testMutation.mutate(activeMcpConnection.id)}
                        onReconnect={() => reconnectMutation.mutate(activeMcpConnection.id)}
                        onDisconnect={() => disconnectMutation.mutate(activeMcpConnection.id)}
                      />
                    </div>

                    {activeMcpConnection.mcp_metadata && (
                      <dl className="grid grid-cols-1 gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Servidor &amp; Versão
                          </dt>
                          <dd className="mt-1 font-semibold text-vt-graphite">
                            {activeMcpConnection.mcp_metadata.server_name} v
                            {activeMcpConnection.mcp_metadata.server_version}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Transporte &amp; Protocolo
                          </dt>
                          <dd className="mt-1 font-semibold text-vt-graphite">
                            {MCP_TRANSPORT_LABELS[activeMcpConnection.mcp_metadata.transport]} · MCP{" "}
                            {activeMcpConnection.mcp_metadata.protocol_version}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Autenticação
                          </dt>
                          <dd className="mt-1 font-semibold text-vt-graphite">
                            {MCP_AUTH_METHOD_LABELS[activeMcpConnection.mcp_metadata.auth_method]}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Classificação de dados
                          </dt>
                          <dd className="mt-1 font-semibold text-vt-graphite">
                            {
                              MCP_DATA_CLASSIFICATION_LABELS[
                                activeMcpConnection.mcp_metadata.data_classification
                              ]
                            }
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Dados fiscais / PII
                          </dt>
                          <dd className="mt-1 font-semibold text-vt-graphite">
                            {activeMcpConnection.mcp_metadata.allows_fiscal_pii
                              ? "Permitido com auditoria"
                              : "Bloqueado (sem PII fiscal)"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Última descoberta
                          </dt>
                          <dd className="vt-num mt-1 font-semibold text-vt-graphite">
                            {formatDateTime(activeMcpConnection.mcp_metadata.discovered_at)}
                          </dd>
                        </div>
                      </dl>
                    )}

                    <div className="border-t border-vt-border-subtle pt-3 text-xs text-vt-muted-text">
                      {activeMcpConnection.last_test_note ?? "Nenhum teste recente registrado."}
                    </div>
                  </OpaqueSurface>
                </section>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          <div className="max-w-full overflow-x-auto">
            <SegmentedControl
              ariaLabel="Seções do conector"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                {
                  value: "connections",
                  label: "Conexões da empresa",
                  badge: connections.length,
                  icon: Link2,
                },
                {
                  value: "capabilities",
                  label: "Gatilhos e ações disponíveis",
                  badge: allCapabilities.length,
                  icon: Zap,
                },
                {
                  value: "usage",
                  label: "Histórico de utilização",
                  badge: estimatedTotalUsageBadge,
                  icon: Activity,
                },
              ]}
            />
          </div>

          {/* Aba 1: Conexões da empresa (multi-conta) */}
          {activeTab === "connections" && (
            <section aria-label="Conexões da empresa" className="space-y-4">
              {loadingConnections ? (
                <VtCardsSkeleton count={2} columnsClassName="grid-cols-1" />
              ) : connections.length === 0 ? (
                <OpaqueSurface>
                  <EmptyState
                    icon={Link2}
                    title={`Nenhuma conta ${connector.name} conectada`}
                    description={
                      isPlanned
                        ? "Conector planejado para integração futura — ainda não aceita contas."
                        : `Adicione uma ou mais contas ${connector.name} para a organização ativa (ex.: Financeiro, Compras, Matriz SP).`
                    }
                    action={
                      !isPlanned ? (
                        <VtButton
                          variant="secondary"
                          size="sm"
                          data-testid="connect-first-account-btn"
                          onClick={openCreateModal}
                        >
                          <Plus aria-hidden className="size-3.5" />
                          Conectar primeira conta
                        </VtButton>
                      ) : undefined
                    }
                  />
                </OpaqueSurface>
              ) : (
                <div data-testid="connector-accounts-list" className="space-y-4">
                  {connections.map((conn) => (
                    <OpaqueSurface
                      key={conn.id}
                      variant="card"
                      data-testid={`account-card-${conn.id}`}
                      className="space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-brand text-[17px] font-bold text-vt-graphite">
                              {conn.account_label}
                            </h2>
                            <StatusBadge kind="connection_environment" value={conn.environment} />
                            <StatusBadge kind="connection_status" value={conn.status} />
                          </div>
                          <p className="font-mono text-xs text-vt-muted-text">
                            {conn.masked_credential_preview}
                          </p>
                        </div>

                        <ConnectionActionsBar
                          connection={conn}
                          isBusy={busyConnectionId === conn.id}
                          onTest={() => testMutation.mutate(conn.id)}
                          onEdit={() => openEditModal(conn)}
                          onReconnect={() => reconnectMutation.mutate(conn.id)}
                          onDisconnect={() => disconnectMutation.mutate(conn.id)}
                        />
                      </div>

                      {/* Alerta visual de vencimento próximo de Certificado A1 (<= 30 dias) */}
                      {(() => {
                        const daysLeft = getCredentialDaysRemaining(conn.credential_expires_at);
                        if (daysLeft === null || daysLeft > 30) return null;
                        const expired = daysLeft < 0;
                        return (
                          <div
                            role="alert"
                            data-testid={`cert-expiry-alert-${conn.id}`}
                            className={
                              expired
                                ? "flex items-start gap-2.5 rounded-inner-card border border-vt-danger/40 bg-vt-danger-bg px-3.5 py-2.5 text-xs text-vt-danger"
                                : "flex items-start gap-2.5 rounded-inner-card border border-vt-warning/45 bg-vt-warning-bg px-3.5 py-2.5 text-xs text-vt-warning"
                            }
                          >
                            <FileKey2 aria-hidden className="mt-0.5 size-4 shrink-0" />
                            <p className="leading-relaxed">
                              <strong>
                                {expired
                                  ? `Certificado A1 / credencial vencido há ${Math.abs(daysLeft)} dia(s)`
                                  : `Certificado A1 / credencial vence em ${daysLeft} dia(s)`}
                              </strong>{" "}
                              (validade:{" "}
                              <span className="vt-num font-mono">
                                {formatDateTime(conn.credential_expires_at!)}
                              </span>
                              ). Renove a credencial para evitar interrupção em produção.
                            </p>
                          </div>
                        );
                      })()}

                      {/* Metadados e escopos em bloco interno concêntrico 14px */}
                      <div className="grid grid-cols-1 gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 lg:grid-cols-2">
                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Resumo de configuração (mascarado)
                          </p>
                          {Object.keys(conn.config_summary).length === 0 ? (
                            <p className="text-xs text-vt-muted-text">
                              Sem parâmetros extras informados.
                            </p>
                          ) : (
                            <dl className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                              {Object.entries(conn.config_summary).map(([key, val]) => (
                                <div key={key} className="min-w-0">
                                  <dt className="font-mono text-[11px] text-vt-muted-text">
                                    {key}
                                  </dt>
                                  <dd className="truncate font-mono font-medium text-vt-graphite">
                                    {val}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          )}
                        </div>

                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                            Escopos / permissões declaradas
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {conn.scopes.map((scope) => (
                              <span
                                key={scope}
                                className="inline-flex items-center gap-1 rounded-md border border-vt-border-subtle bg-vt-surface px-2 py-0.5 font-mono text-[11px] text-vt-graphite"
                              >
                                <ShieldCheck aria-hidden className="size-3 text-vt-muted-text" />
                                {scope}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Rodapé: último teste simulado e contagem de workflows */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle pt-3 text-xs text-vt-muted-text">
                        <div
                          data-testid={`account-test-note-${conn.id}`}
                          className="min-w-0 flex-1"
                        >
                          {conn.last_tested_at ? (
                            <span>
                              <strong className="font-semibold text-vt-graphite">
                                Último teste simulado (
                                <span className="vt-num">
                                  {formatDateTime(conn.last_tested_at)}
                                </span>
                                ):
                              </strong>{" "}
                              {conn.last_test_note}
                            </span>
                          ) : (
                            <span>
                              {conn.last_test_note ??
                                "Nenhum teste simulado executado ainda para esta conta."}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <button
                            type="button"
                            data-testid={`inspect-connection-usage-${conn.id}`}
                            onClick={() => {
                              setSelectedUsageConnId(conn.id);
                              setActiveTab("usage");
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-vt-orange-deep hover:underline"
                          >
                            <Activity aria-hidden className="size-3.5" />
                            Ver uso (
                            {conn.usage_workflow_ids.length + (conn.usage_agent_ids?.length ?? 0)})
                          </button>
                          <span className="vt-num font-medium">
                            Criada em {formatDateTime(conn.created_at)}
                          </span>
                        </div>
                      </div>
                    </OpaqueSurface>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Aba 2: Gatilhos e ações disponíveis */}
          {activeTab === "capabilities" && (
            <section aria-label="Gatilhos e ações disponíveis" className="space-y-5">
              {connector.slug === "custom-rest-api" && (
                <CustomRestOperationsSection connections={connections} />
              )}

              {triggers.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-brand text-base font-bold text-vt-graphite">
                    Gatilhos ({triggers.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {triggers.map((cap) => (
                      <CapabilityCard key={cap.key} capability={cap} />
                    ))}
                  </div>
                </div>
              )}

              {actions.length > 0 && (
                <div className="space-y-3">
                  <h2 className="font-brand text-base font-bold text-vt-graphite">
                    Ações ({actions.length})
                  </h2>
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {actions.map((cap) => (
                      <CapabilityCard key={cap.key} capability={cap} />
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Aba 3: Histórico de utilização (sob demanda por conexão selecionada) */}
          {activeTab === "usage" && (
            <section aria-label="Histórico de utilização" className="space-y-4">
              {connections.length > 1 && (
                <OpaqueSurface
                  variant="card"
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label
                      htmlFor="usage-connection-selector"
                      className="text-xs font-semibold text-vt-muted-text"
                    >
                      Conta selecionada:
                    </label>
                    <select
                      id="usage-connection-selector"
                      data-testid="usage-connection-selector"
                      value={activeUsageConnectionId ?? ""}
                      onChange={(ev) => setSelectedUsageConnId(ev.target.value)}
                      className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs font-semibold text-vt-graphite"
                    >
                      {connections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.account_label} ({c.environment})
                        </option>
                      ))}
                    </select>
                  </div>
                  {activeUsageConnection && (
                    <StatusBadge kind="connection_status" value={activeUsageConnection.status} />
                  )}
                </OpaqueSurface>
              )}

              {connections.length === 0 ? (
                <OpaqueSurface>
                  <EmptyState
                    icon={Activity}
                    title="Nenhuma conta conectada"
                    description="Conecte uma conta para acompanhar o histórico de utilização deste conector."
                  />
                </OpaqueSurface>
              ) : isLoadingUsage && usageLogs.length === 0 ? (
                <VtCardsSkeleton count={1} columnsClassName="grid-cols-1" />
              ) : usageLogs.length === 0 ? (
                <OpaqueSurface>
                  <EmptyState
                    icon={Activity}
                    title="Sem utilização registrada nos últimos 7 dias"
                    description="Quando automações da organização ativa consumirem esta conta conectada, o volume demonstrativo aparecerá aqui."
                  />
                </OpaqueSurface>
              ) : (
                <OpaqueSurface variant="table" data-testid="connection-usage-table">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle bg-vt-surface-subtle px-6 py-3 text-xs text-vt-muted-text">
                    <span>Automações e agentes da organização que utilizam esta conta</span>
                    {isMockMode && (
                      <span className="font-medium text-vt-warning">
                        Volumes demonstrativos derivados dos grafos e agentes (Mocks Locais · 7d)
                      </span>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] text-sm">
                      <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
                        <tr>
                          <th className="px-6 py-3 font-semibold">Conta conectada</th>
                          <th className="px-4 py-3 font-semibold">Automação / Agente</th>
                          <th className="px-4 py-3 font-semibold">Gatilho / Ação</th>
                          <th className="px-4 py-3 font-semibold">Último uso</th>
                          <th className="px-6 py-3 text-right font-semibold">Chamadas (7d)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                        {usageLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-vt-surface-subtle/60">
                            <td className="px-6 py-3.5 font-medium text-vt-graphite">
                              {connectionLabelById.get(log.connection_id) ?? log.connection_id}
                            </td>
                            <td className="px-4 py-3.5">
                              {log.source_kind === "agent" ? (
                                <Link
                                  to="/agents/$id"
                                  params={{ id: log.agent_id ?? log.workflow_id }}
                                  className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite hover:text-vt-orange-deep"
                                >
                                  <span className="rounded bg-vt-ai-bg px-1.5 py-0.5 font-mono text-[11px] text-vt-ai">
                                    {log.workflow_code}
                                  </span>
                                  <span>{log.workflow_name}</span>
                                </Link>
                              ) : (
                                <Link
                                  to="/flows/$id"
                                  params={{ id: log.workflow_id }}
                                  className="inline-flex items-center gap-1.5 font-semibold text-vt-graphite hover:text-vt-orange-deep"
                                >
                                  <span className="rounded bg-vt-surface-hover px-1.5 py-0.5 font-mono text-[11px]">
                                    {log.workflow_code}
                                  </span>
                                  <span>{log.workflow_name}</span>
                                </Link>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="rounded-md border border-vt-border-subtle bg-vt-surface-subtle px-2 py-0.5 font-mono text-xs text-vt-graphite">
                                {log.capability_key}
                              </span>
                            </td>
                            <td className="vt-num px-4 py-3.5 text-xs text-vt-muted-text">
                              {formatDateTime(log.last_used_at)}
                            </td>
                            <td className="vt-num px-6 py-3.5 text-right font-semibold text-vt-graphite">
                              {nf.format(log.calls_7d)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <CursorPaginationBar
                    shownCount={usageLogs.length}
                    totalCount={totalUsageLogs}
                    hasPrev={usageCursorHistory.length > 1}
                    hasNext={Boolean(nextUsageCursor)}
                    onPrev={() =>
                      setUsageCursorState({
                        connectionId: activeUsageConnectionId,
                        history: usageCursorHistory.slice(0, -1),
                      })
                    }
                    onNext={() => {
                      if (!nextUsageCursor) return;
                      setUsageCursorState({
                        connectionId: activeUsageConnectionId,
                        history: [...usageCursorHistory, nextUsageCursor],
                      });
                    }}
                    itemLabel="registros de uso"
                    testId="connection-usage-pagination"
                  />
                </OpaqueSurface>
              )}
            </section>
          )}

          {/* Modal 100% opaco para criar ou editar conta */}
        </>
      )}

      <ConnectAccountModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        connector={connector}
        initialConnection={editingConnection}
      />

      <ConnectMcpModal
        open={mcpModalOpen}
        onOpenChange={setMcpModalOpen}
        onSaved={(saved) => setSelectedMcpConnId(saved.id)}
      />

      <ConfirmDeleteModal
        open={removingMcpConnection !== null}
        onClose={() => {
          setRemovingMcpConnection(null);
          setDeleteMcpError(null);
          setDeleteMcpBlocking([]);
        }}
        onConfirm={() => {
          if (!removingMcpConnection) return;
          deleteMcpServerMutation.mutate(removingMcpConnection.id);
        }}
        isPending={deleteMcpServerMutation.isPending}
        title="Remover servidor MCP"
        description="Esta ação remove o servidor MCP, suas capacidades descobertas e eventuais vínculos órfãos de ferramentas em agentes da organização."
        entityName={removingMcpConnection?.account_label ?? ""}
        entityCode={removingMcpConnection?.mcp_metadata?.server_name ?? removingMcpConnection?.id}
        warnings={
          removingMcpConnection && removingMcpConnection.usage_workflow_ids.length > 0
            ? [
                `Este servidor possui referência em ${removingMcpConnection.usage_workflow_ids.length} ${removingMcpConnection.usage_workflow_ids.length === 1 ? "automação" : "automações"}. Automações publicadas ou em modo sombra bloqueiam a remoção.`,
              ]
            : undefined
        }
        blockingDependencies={deleteMcpBlocking}
        errorMessage={deleteMcpError}
        confirmLabel="Remover servidor MCP"
      />
    </div>
  );
}

function CapabilityCard({ capability }: { capability: ConnectorCapability }) {
  const isTrigger = capability.kind === "trigger";
  return (
    <OpaqueSurface
      variant="card"
      data-testid={`capability-card-${capability.key}`}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={
                isTrigger
                  ? "inline-flex items-center gap-1 rounded-pill bg-vt-info-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-info"
                  : "inline-flex items-center gap-1 rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-[11px] font-semibold text-vt-graphite"
              }
            >
              {isTrigger ? (
                <Zap aria-hidden className="size-3" />
              ) : (
                <Play aria-hidden className="size-3" />
              )}
              {isTrigger ? "Gatilho" : "Ação"}
            </span>
            <span className="font-mono text-xs text-vt-muted-text">{capability.key}</span>
            {capability.source === "http_operation" && (
              <span className="rounded-pill bg-vt-orange-mist px-2 py-0.5 font-mono text-[10px] font-semibold text-vt-orange-deep">
                {capability.http_method ?? "HTTP"} {capability.http_path ?? ""}
              </span>
            )}
            {capability.risk_profile.writes_external ? (
              <span className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                <AlertTriangle aria-hidden className="size-2.5" />
                {capability.risk_profile.destructive ? "Escrita destrutiva" : "Escrita externa"}
              </span>
            ) : (
              <span className="rounded-pill bg-vt-success-bg px-2 py-0.5 text-[10px] font-semibold text-vt-success">
                Somente leitura
              </span>
            )}
          </div>
          <h3 className="font-brand text-[15px] font-bold text-vt-graphite">{capability.label}</h3>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-vt-muted-text">{capability.description}</p>

      {/* Campos de saída esperados (prontos para o Editor Visual v2) */}
      <div className="overflow-hidden rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle">
        <div className="border-b border-vt-border-subtle px-3.5 py-2 text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
          Campos de saída esperados
        </div>
        <div className="divide-y divide-vt-border-subtle bg-vt-surface">
          {capability.sample_output_fields.map((field) => (
            <div
              key={field.key}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-mono font-semibold text-vt-graphite">{field.key}</span>
                <span className="ml-2 text-vt-muted-text">{field.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-vt-surface-hover px-1.5 py-0.5 font-mono text-[10px] font-semibold text-vt-muted-text">
                  {field.type}
                </span>
                <span className="max-w-[180px] truncate font-mono text-[11px] text-vt-muted-text">
                  {field.example}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </OpaqueSurface>
  );
}
