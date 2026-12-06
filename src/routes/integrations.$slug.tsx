import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Clock,
  FileKey2,
  FlaskConical,
  Info,
  KeyRound,
  Link2,
  Play,
  Plus,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { usePermissions } from "@/components/vt/permissions";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useOptionalSession } from "@/components/vt/session";
import { ConnectAccountModal } from "@/components/vt/integrations/ConnectAccountModal";
import { ConnectionActionsBar } from "@/components/vt/integrations/ConnectionActionsBar";
import { CustomRestOperationsSection } from "@/components/vt/integrations/CustomRestOperationsSection";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  getConnectorIcon,
  getCredentialDaysRemaining,
} from "@/lib/integrations";
import { formatDateTime } from "@/lib/format";
import type {
  ConnectionUsageLog,
  ConnectorCapability,
  ConnectorConnection,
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

const nf = new Intl.NumberFormat("pt-BR");

export function IntegrationDetailPage({ slug }: { slug: string }) {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const perms = usePermissions();
  const canManageIntegrations = perms.can("integrations.manage");
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";

  const [activeTab, setActiveTab] = useState<DetailTab>("connections");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<ConnectorConnection | null>(null);

  const {
    data: connector,
    isLoading: loadingConnector,
    error: connectorError,
  } = useQuery({
    queryKey: ["connector", slug],
    queryFn: () => getApiClient().getConnector(slug),
  });

  const { data: connections = [], isLoading: loadingConnections } = useQuery({
    queryKey: ["connections", activeOrgId, slug],
    queryFn: () => getApiClient().listConnections(slug),
    enabled: Boolean(connector),
    placeholderData: (prev) => prev,
  });

  const connectionIdsKey = connections.map((c) => c.id).join(",");

  const { data: usageLogs = [] } = useQuery({
    queryKey: ["connection-usage", activeOrgId, slug, connectionIdsKey],
    queryFn: async (): Promise<ConnectionUsageLog[]> => {
      const api = getApiClient();
      const pages = await Promise.all(
        connections.map((c) => api.listConnectionUsage(c.id, { limit: 100 })),
      );
      return pages
        .flatMap((p) => p.items)
        .sort((a, b) => Date.parse(b.last_used_at) - Date.parse(a.last_used_at));
    },
    enabled: connections.length > 0,
  });

  const { data: dynamicCapabilities = [] } = useQuery({
    queryKey: ["connection-capabilities", activeOrgId, slug, connectionIdsKey],
    queryFn: async (): Promise<ConnectorCapability[]> => {
      if (connections.length === 0) return connector?.capabilities ?? [];
      const api = getApiClient();
      const lists = await Promise.all(
        connections.map((c) => api.listConnectionCapabilities(c.id)),
      );
      const merged = new Map<string, ConnectorCapability>();
      for (const cap of connector?.capabilities ?? []) {
        merged.set(cap.key, cap);
      }
      for (const cap of lists.flat()) {
        merged.set(cap.key, cap);
      }
      return [...merged.values()];
    },
    enabled: Boolean(connector),
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => getApiClient().testConnection(id),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["connections"] });
      if (res.ok) {
        toast.success(
          `Conexão verificada (HTTP ${res.http_status} · ${res.latency_ms} ms).`,
        );
      } else {
        toast.warning(res.summary);
      }
    },
    onError: (err: Error) => toast.error(err.message || "Falha ao testar conexão."),
  });

  const reconnectMutation = useMutation({
    mutationFn: (id: string) => getApiClient().reauthorizeConnection(id),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ["connections"] });
      toast.success(
        `Autorização renovada para "${updated.account_label}".`,
      );
    },
    onError: (err: Error) => toast.error(err.message || "Não foi possível reautorizar."),
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) => getApiClient().disconnectConnection(id),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ["connections"] });
      toast.success(`Conta "${updated.account_label}" desativada.`);
    },
    onError: (err: Error) => toast.error(err.message || "Não foi possível desativar."),
  });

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
    return (
      <OpaqueSurface>
        <p className="text-sm text-vt-muted-text">Carregando detalhes do conector…</p>
      </OpaqueSurface>
    );
  }

  if (connectorError || !connector) {
    return (
      <OpaqueSurface>
        <EmptyState
          icon={Link2}
          title="Conector não encontrado"
          description={`Não localizamos um conector com o identificador "${slug}" no catálogo.`}
          action={
            <Link to="/integrations">
              <VtButton variant="secondary" size="sm">
                <ArrowLeft aria-hidden className="size-3.5" />
                Voltar para Integrações
              </VtButton>
            </Link>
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
    setEditingConnection(null);
    setModalOpen(true);
  };

  const openEditModal = (conn: ConnectorConnection) => {
    setEditingConnection(conn);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho 100% opaco do conector */}
      <OpaqueSurface variant="card" data-testid="integration-detail-header" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/integrations"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-vt-muted-text transition-colors hover:text-vt-graphite"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            Voltar para Integrações
          </Link>

          {isMockMode && (
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning">
              <FlaskConical aria-hidden className="size-3.5" />
              Modo Protótipo (Mocks Locais)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <ProviderLogo
              brandKey={connector.slug}
              name={connector.name}
              size="lg"
              fallbackIcon={Icon}
            />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-medium text-vt-muted-text">
                  {CONNECTOR_CATEGORY_LABELS[connector.category]}
                </span>
                <StatusBadge
                  kind="connector_availability"
                  value={connector.availability}
                />
                <span className="inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 text-xs font-medium text-vt-muted-text">
                  <KeyRound aria-hidden className="size-3" />
                  {CONNECTOR_AUTH_TYPE_LABELS[connector.auth_type]}
                </span>
              </div>
              <h1 className="font-brand text-[26px] font-bold leading-tight tracking-h1 text-vt-graphite">
                {connector.name}
              </h1>
              <p className="max-w-2xl text-sm text-vt-muted-text">
                {connector.short_description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
              Conectar nova conta
            </VtButton>
          </div>
        </div>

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
                As especificações de gatilhos e ações já constam no catálogo para planejamento, mas
                a criação de contas permanece desabilitada até a homologação deste conector no
                servidor.
              </p>
            </div>
          </div>
        )}

        {/* Nota técnica / UI-HONESTY-01 */}
        <div className="flex items-start gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-4 py-3 text-xs leading-relaxed text-vt-muted-text">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-muted-text" />
          <p>{connector.docs_notes}</p>
        </div>
      </OpaqueSurface>

      {/* Navegação interna por abas */}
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
              badge: usageLogs.length,
              icon: Activity,
            },
          ]}
        />
      </div>

      {/* Aba 1: Conexões da empresa (multi-conta) */}
      {activeTab === "connections" && (
        <section aria-label="Conexões da empresa" className="space-y-4">
          {loadingConnections ? (
            <OpaqueSurface>
              <p className="text-sm text-vt-muted-text">Carregando contas conectadas…</p>
            </OpaqueSurface>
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
                              <dt className="font-mono text-[11px] text-vt-muted-text">{key}</dt>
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
                    <div data-testid={`account-test-note-${conn.id}`} className="min-w-0 flex-1">
                      {conn.last_tested_at ? (
                        <span>
                          <strong className="font-semibold text-vt-graphite">
                            Último teste simulado (
                            <span className="vt-num">{formatDateTime(conn.last_tested_at)}</span>):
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
                    <span className="vt-num shrink-0 font-medium">
                      Criada em {formatDateTime(conn.created_at)}
                    </span>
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

      {/* Aba 3: Histórico de utilização */}
      {activeTab === "usage" && (
        <section aria-label="Histórico de utilização">
          {usageLogs.length === 0 ? (
            <OpaqueSurface>
              <EmptyState
                icon={Activity}
                title="Sem utilização registrada nos últimos 7 dias"
                description="Quando automações da organização ativa consumirem contas deste conector, o volume demonstrativo aparecerá aqui."
              />
            </OpaqueSurface>
          ) : (
            <OpaqueSurface variant="table" data-testid="connection-usage-table">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle bg-vt-surface-subtle px-6 py-3 text-xs text-vt-muted-text">
                <span>Automações e agentes da organização que utilizam este conector</span>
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
            </OpaqueSurface>
          )}
        </section>
      )}

      {/* Modal 100% opaco para criar ou editar conta */}
      <ConnectAccountModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        connector={connector}
        initialConnection={editingConnection}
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
          <h3 className="font-brand text-[15px] font-bold text-vt-graphite">
            {capability.label}
          </h3>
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
