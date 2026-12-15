import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Plug,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { GlassPopover, OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId, useOptionalSession } from "@/components/vt/session";
import { VtCardsSkeleton, VtTableSkeleton } from "@/components/vt/Skeletons";
import { ConnectorCard } from "@/components/vt/integrations/ConnectorCard";
import { ConnectionActionsBar } from "@/components/vt/integrations/ConnectionActionsBar";
import { ConnectAccountModal } from "@/components/vt/integrations/ConnectAccountModal";
import { ConnectMcpModal } from "@/components/vt/integrations/mcp/ConnectMcpModal";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  CONNECTOR_CATEGORY_ORDER,
  CUSTOM_CONNECTOR_SLUGS,
  MCP_CONNECTOR_SLUG,
  getConnectorIcon,
} from "@/lib/integrations";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  ConnectorCategory,
  ConnectorConnection,
  ConnectorDefinition,
} from "@/types/verticeApi";

export const Route = createFileRoute("/integrations/")({
  head: () => ({
    meta: [
      { title: "Integrações — Vértice" },
      {
        name: "description",
        content:
          "Central extensível de integrações e gestão de conexões multi-conta por organização.",
      },
      { property: "og:title", content: "Integrações — Vértice" },
      {
        property: "og:description",
        content:
          "Central extensível de integrações e gestão de conexões multi-conta por organização.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IntegrationsRoute,
});

function IntegrationsRoute() {
  return <IntegrationsPage />;
}

type MainTab = "catalog" | "connections" | "planned";
type CategoryFilter = "all" | ConnectorCategory;
type ViewMode = "grid" | "list";

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matchesConnectorSearch(connector: ConnectorDefinition, rawQuery: string): boolean {
  const q = normalizeText(rawQuery);
  if (!q) return true;
  const catLabel = CONNECTOR_CATEGORY_LABELS[connector.category];
  const caps = connector.capabilities.map((c) => `${c.label} ${c.key} ${c.description}`).join(" ");
  const haystack = normalizeText(
    `${connector.name} ${connector.slug} ${connector.short_description} ${catLabel} ${caps}`,
  );
  return haystack.includes(q);
}

function matchesConnectionSearch(
  connection: ConnectorConnection,
  connector: ConnectorDefinition | undefined,
  rawQuery: string,
): boolean {
  const q = normalizeText(rawQuery);
  if (!q) return true;
  const catLabel = connector ? CONNECTOR_CATEGORY_LABELS[connector.category] : "";
  const haystack = normalizeText(
    `${connection.account_label} ${connection.connector_slug} ${connector?.name ?? ""} ${catLabel} ${connection.masked_credential_preview}`,
  );
  return haystack.includes(q);
}

export function IntegrationsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const session = useOptionalSession();
  const perms = usePermissions();
  const canManageIntegrations = perms.can("integrations.manage");
  const activeOrgId = useActiveOrgId();

  const [mainTab, setMainTab] = useState<MainTab>("catalog");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [catPopoverOpen, setCatPopoverOpen] = useState(false);

  const [customPopoverOpen, setCustomPopoverOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [selectedCustomSlug, setSelectedCustomSlug] = useState<string>("custom-rest-api");

  const {
    data: connectors = [],
    isLoading: loadingConnectors,
    isError: isConnectorsError,
    error: connectorsError,
    refetch: refetchConnectors,
  } = useQuery({
    queryKey: queryKeys.integrations.catalog(),
    queryFn: () => getApiClient().listConnectors(),
    staleTime: STALE_TIMES.CATALOG,
  });

  const {
    data: connections = [],
    isLoading: loadingConnections,
    isError: isConnectionsError,
    error: connectionsError,
    refetch: refetchConnections,
  } = useQuery({
    queryKey: queryKeys.integrations.connections(activeOrgId),
    queryFn: () => getApiClient().listConnections(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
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
      toast.error(err.message || "Falha no teste de conexão.");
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

  const connectorBySlug = useMemo(() => new Map(connectors.map((c) => [c.slug, c])), [connectors]);

  const connectionsBySlug = useMemo(() => {
    const map = new Map<string, ConnectorConnection[]>();
    for (const conn of connections) {
      const list = map.get(conn.connector_slug) ?? [];
      list.push(conn);
      map.set(conn.connector_slug, list);
    }
    return map;
  }, [connections]);

  const customConnectors = useMemo(
    () =>
      connectors.filter(
        (c) => CUSTOM_CONNECTOR_SLUGS.includes(c.slug) && c.slug !== MCP_CONNECTOR_SLUG,
      ),
    [connectors],
  );

  const customMenuConnectors = useMemo(
    () => connectors.filter((c) => CUSTOM_CONNECTOR_SLUGS.includes(c.slug)),
    [connectors],
  );

  const activeCustomConnector = useMemo(
    () =>
      customConnectors.find((c) => c.slug === selectedCustomSlug) ?? customConnectors[0] ?? null,
    [customConnectors, selectedCustomSlug],
  );

  // KPIs opacos derivados diretamente do catálogo e conexões da empresa ativa
  const kpis = useMemo(() => {
    const activeCount = connections.filter((c) => c.status === "active").length;
    const needsReauthCount = connections.filter(
      (c) =>
        c.status === "needs_reauth" ||
        c.status === "expired" ||
        c.status === "pending_authorization",
    ).length;
    const plannedCount = connectors.filter((c) => c.availability === "planned").length;
    return {
      totalCatalog: connectors.length,
      activeConnections: activeCount,
      needsReauth: needsReauthCount,
      plannedConnectors: plannedCount,
    };
  }, [connectors, connections]);

  // Contagens por categoria para o GlassPopover respeitando aba ativa e busca
  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      all: 0,
      google_workspace: 0,
      communication: 0,
      crm: 0,
      productivity: 0,
      support: 0,
      erp_business: 0,
      data: 0,
      marketing_ecommerce: 0,
      generic_api: 0,
      mcp_servers: 0,
    };

    if (mainTab === "connections") {
      for (const conn of connections) {
        const def = connectorBySlug.get(conn.connector_slug);
        if (!def || !matchesConnectionSearch(conn, def, searchQuery)) continue;
        counts.all += 1;
        counts[def.category] += 1;
      }
      return counts;
    }

    const base =
      mainTab === "planned" ? connectors.filter((c) => c.availability === "planned") : connectors;
    for (const c of base) {
      if (!matchesConnectorSearch(c, searchQuery)) continue;
      counts.all += 1;
      counts[c.category] += 1;
    }
    return counts;
  }, [mainTab, connectors, connections, connectorBySlug, searchQuery]);

  const filteredConnectors = useMemo(() => {
    const base =
      mainTab === "planned" ? connectors.filter((c) => c.availability === "planned") : connectors;
    return base.filter(
      (c) =>
        (categoryFilter === "all" || c.category === categoryFilter) &&
        matchesConnectorSearch(c, searchQuery),
    );
  }, [mainTab, connectors, categoryFilter, searchQuery]);

  const filteredConnections = useMemo(
    () =>
      connections.filter((conn) => {
        const def = connectorBySlug.get(conn.connector_slug);
        if (categoryFilter !== "all" && def?.category !== categoryFilter) return false;
        return matchesConnectionSearch(conn, def, searchQuery);
      }),
    [connections, connectorBySlug, categoryFilter, searchQuery],
  );

  const hasActiveFilters = searchQuery.trim() !== "" || categoryFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setCategoryFilter("all");
  };

  const openConnector = (slug: string) => {
    void navigate({ to: "/integrations/$slug", params: { slug } });
  };

  const busyConnectionId = testMutation.isPending
    ? testMutation.variables
    : reconnectMutation.isPending
      ? reconnectMutation.variables
      : disconnectMutation.isPending
        ? disconnectMutation.variables
        : null;

  if (!canManageIntegrations) {
    return (
      <AccessDeniedView areaLabel="Integrações" requiredPermissions={["integrations.manage"]} />
    );
  }

  return (
    <>
      <MobileDesktopHintBanner message="A Central de Integrações e o assistente de Servidores MCP oferecem melhor visualização em tela ≥ 1024 px." />
      <PageHeader
        title="Integrações"
        description={
          session?.activeOrganization
            ? `Conecte ERPs, planilhas, mensageria, CRMs, APIs e Servidores MCP para ${session.activeOrganization.name}.`
            : "Conecte ferramentas corporativas e reutilize contas autenticadas em fluxos e agentes."
        }
        actions={
          <GlassPopover
            open={customPopoverOpen}
            onOpenChange={setCustomPopoverOpen}
            align="end"
            ariaLabel="Escolher tipo de conector personalizado"
            className="w-[296px]"
            trigger={
              <VtButton
                variant="primary"
                data-testid="open-custom-connector-btn"
                disabled={customMenuConnectors.length === 0}
              >
                + Conector personalizado
                <ChevronDown aria-hidden className="size-4" />
              </VtButton>
            }
          >
            <div
              role="menu"
              aria-label="Opções de conector personalizado"
              className="flex flex-col gap-0.5"
            >
              {customMenuConnectors.map((item) => {
                const ItemIcon = getConnectorIcon(item.icon_key);
                const isMcp = item.slug === MCP_CONNECTOR_SLUG;
                return (
                  <button
                    key={item.slug}
                    type="button"
                    role="menuitem"
                    data-testid={`custom-connector-option-${item.slug}`}
                    onClick={() => {
                      setCustomPopoverOpen(false);
                      if (isMcp) {
                        setMcpModalOpen(true);
                      } else {
                        setSelectedCustomSlug(item.slug);
                        setCustomModalOpen(true);
                      }
                    }}
                    className="flex w-full items-start gap-2.5 rounded-control px-3 py-2 text-left transition-colors hover:bg-vt-surface-hover"
                  >
                    <ItemIcon
                      aria-hidden
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        isMcp ? "text-vt-orange-deep" : "text-vt-muted-text",
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-vt-graphite">{item.name}</p>
                      <p className="text-[11px] text-vt-muted-text">
                        {isMcp
                          ? "Assistente 4 passos · Streamable HTTP & schema_hash"
                          : CONNECTOR_AUTH_TYPE_LABELS[item.auth_type]}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </GlassPopover>
        }
      />

      {(isConnectorsError || isConnectionsError) && (
        <QueryErrorState
          title="Não foi possível carregar integrações e conexões"
          error={connectorsError ?? connectionsError}
          onRetry={() => {
            void refetchConnectors();
            void refetchConnections();
          }}
          testId="integrations-error-state"
        />
      )}

      {/* 4 Cards KPI 100% opacos (.vt-num) */}
      <section
        aria-label="Indicadores de integrações"
        className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          testId="kpi-catalog-total"
          label="Conectores no catálogo"
          value={kpis.totalCatalog}
          caption={`${CONNECTOR_CATEGORY_ORDER.length} categorias padronizadas`}
          icon={Plug}
        />
        <KpiCard
          testId="kpi-active-connections"
          label="Conexões ativas na empresa"
          value={kpis.activeConnections}
          caption="Contas configuradas"
          icon={Link2}
          tone="success"
        />
        <KpiCard
          testId="kpi-needs-reauth"
          label="Requer reconexão"
          value={kpis.needsReauth}
          caption={
            kpis.needsReauth > 0 ? "Contas pendentes de renovação" : "Nenhuma pendência na empresa"
          }
          icon={AlertTriangle}
          tone={kpis.needsReauth > 0 ? "warning" : "neutral"}
        />
        <KpiCard
          testId="kpi-planned-connectors"
          label="Conectores planejados"
          value={kpis.plannedConnectors}
          caption="Roadmap de integrações futuras"
          icon={Clock}
        />
      </section>

      {/* Barra compacta de filtros: Busca, Categoria, Abas e Grade/Lista */}
      <section aria-label="Filtros da central de integrações" className="mb-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 basis-[240px] sm:max-w-xs lg:max-w-sm">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(ev) => setSearchQuery(ev.target.value)}
              aria-label="Buscar integrações"
              placeholder="Buscar conector, recurso, gatilho ou conta…"
              className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-10 pr-9 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar busca de integrações"
                className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>

          <GlassPopover
            open={catPopoverOpen}
            onOpenChange={setCatPopoverOpen}
            align="start"
            ariaLabel="Filtrar por categoria"
            className="w-[276px]"
            trigger={
              <VtButton
                variant="secondary"
                aria-label="Filtrar por categoria"
                data-testid="integrations-category-filter"
                className={cn(
                  "h-10 shrink-0",
                  categoryFilter !== "all" && "border-vt-orange-deep bg-vt-orange-mist/40",
                )}
              >
                <Layers
                  aria-hidden
                  className={cn(
                    "size-4",
                    categoryFilter !== "all" ? "text-vt-orange-deep" : "text-vt-muted-text",
                  )}
                />
                <span>
                  {categoryFilter === "all"
                    ? "Categoria"
                    : CONNECTOR_CATEGORY_LABELS[categoryFilter]}
                </span>
                <ChevronDown aria-hidden className="size-4 text-vt-muted-text" />
              </VtButton>
            }
          >
            <div
              role="menu"
              aria-label="Categorias de conectores"
              className="flex flex-col gap-0.5"
            >
              <CategoryMenuItem
                label="Todas as categorias"
                count={categoryCounts.all}
                selected={categoryFilter === "all"}
                onSelect={() => {
                  setCategoryFilter("all");
                  setCatPopoverOpen(false);
                }}
              />
              <div className="my-1 h-px bg-vt-border-subtle" />
              {CONNECTOR_CATEGORY_ORDER.map((cat) => (
                <CategoryMenuItem
                  key={cat}
                  label={CONNECTOR_CATEGORY_LABELS[cat]}
                  count={categoryCounts[cat]}
                  selected={categoryFilter === cat}
                  onSelect={() => {
                    setCategoryFilter(cat);
                    setCatPopoverOpen(false);
                  }}
                />
              ))}
            </div>
          </GlassPopover>

          <div className="max-w-full shrink-0 overflow-x-auto">
            <SegmentedControl
              ariaLabel="Visualizar integrações"
              value={mainTab}
              onChange={setMainTab}
              mobileWrap
              className="shrink-0 [&_span]:whitespace-nowrap"
              options={[
                { value: "catalog", label: "Catálogo", badge: kpis.totalCatalog },
                { value: "connections", label: "Minhas conexões", badge: connections.length },
                { value: "planned", label: "Planejados", badge: kpis.plannedConnectors },
              ]}
            />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {hasActiveFilters && (
              <VtButton
                variant="ghost"
                size="sm"
                data-testid="integrations-clear-filters"
                onClick={clearFilters}
              >
                <RotateCcw aria-hidden className="size-3.5" />
                Limpar filtros
              </VtButton>
            )}

            {mainTab !== "connections" && (
              <SegmentedControl
                ariaLabel="Alternar visualização do catálogo"
                value={viewMode}
                onChange={setViewMode}
                className="shrink-0 [&_span]:whitespace-nowrap"
                options={[
                  { value: "grid", label: "Grade", icon: LayoutGrid },
                  { value: "list", label: "Lista", icon: List },
                ]}
              />
            )}
          </div>
        </div>
      </section>

      {/* Conteúdo principal */}
      {loadingConnectors || loadingConnections ? (
        mainTab === "connections" || viewMode === "list" ? (
          <VtTableSkeleton rows={6} columns={5} />
        ) : (
          <VtCardsSkeleton count={6} />
        )
      ) : mainTab === "connections" ? (
        filteredConnections.length === 0 ? (
          <OpaqueSurface>
            <EmptyState
              icon={Link2}
              title={
                hasActiveFilters
                  ? "Nenhuma conexão encontrada"
                  : "Nenhuma conta conectada nesta empresa"
              }
              description={
                hasActiveFilters
                  ? "Nenhuma conta conectada corresponde aos filtros aplicados."
                  : "Explore o catálogo de conectores para configurar sua primeira conta demonstrativa."
              }
              action={
                hasActiveFilters ? (
                  <VtButton variant="secondary" size="sm" onClick={clearFilters}>
                    Limpar filtros
                  </VtButton>
                ) : (
                  <VtButton variant="secondary" size="sm" onClick={() => setMainTab("catalog")}>
                    Explorar catálogo
                  </VtButton>
                )
              }
            />
          </OpaqueSurface>
        ) : (
          <OpaqueSurface variant="table" data-testid="my-connections-table">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Conta & Conector</th>
                    <th className="px-4 py-3 font-semibold">Ambiente</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Credencial & Último teste</th>
                    <th className="px-6 py-3 text-right font-semibold">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                  {filteredConnections.map((conn) => {
                    const def = connectorBySlug.get(conn.connector_slug);
                    const Icon = getConnectorIcon(def?.icon_key ?? "plug");
                    return (
                      <tr
                        key={conn.id}
                        data-testid={`connection-row-${conn.id}`}
                        className="transition-colors hover:bg-vt-surface-subtle/70"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-start gap-3">
                            <ProviderLogo
                              brandKey={conn.connector_slug}
                              name={def?.name ?? conn.connector_slug}
                              size="md"
                              fallbackIcon={Icon}
                              className="mt-0.5"
                            />
                            <div className="min-w-0">
                              <Link
                                to="/integrations/$slug"
                                params={{ slug: conn.connector_slug }}
                                className="font-semibold text-vt-graphite hover:text-vt-orange-deep"
                              >
                                {conn.account_label}
                              </Link>
                              <p className="text-xs text-vt-muted-text">
                                {def?.name ?? conn.connector_slug}
                                {def && ` · ${CONNECTOR_CATEGORY_LABELS[def.category]}`}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge kind="connection_environment" value={conn.environment} />
                        </td>
                        <td className="px-4 py-4">
                          <StatusBadge kind="connection_status" value={conn.status} />
                        </td>
                        <td className="px-4 py-4">
                          <p className="font-mono text-xs text-vt-graphite">
                            {conn.masked_credential_preview}
                          </p>
                          <p className="mt-0.5 text-[11px] text-vt-muted-text">
                            {conn.last_tested_at ? (
                              <>
                                Último teste simulado:{" "}
                                <span className="vt-num">
                                  {formatDateTime(conn.last_tested_at)}
                                </span>
                              </>
                            ) : (
                              "Ainda não testada localmente"
                            )}
                          </p>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex justify-end">
                            <ConnectionActionsBar
                              compact
                              connection={conn}
                              isBusy={busyConnectionId === conn.id}
                              onTest={() => testMutation.mutate(conn.id)}
                              onReconnect={() => reconnectMutation.mutate(conn.id)}
                              onDisconnect={() => disconnectMutation.mutate(conn.id)}
                              onDetails={() => openConnector(conn.connector_slug)}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </OpaqueSurface>
        )
      ) : filteredConnectors.length === 0 ? (
        <OpaqueSurface>
          <EmptyState
            icon={Plug}
            title="Nenhum conector encontrado"
            description="Nenhum conector corresponde à combinação atual de busca e categoria."
            action={
              <VtButton variant="secondary" size="sm" onClick={clearFilters}>
                Limpar filtros
              </VtButton>
            }
          />
        </OpaqueSurface>
      ) : viewMode === "grid" ? (
        <div
          data-testid="integrations-grid-view"
          className="grid grid-cols-1 gap-[18px] md:grid-cols-2 xl:grid-cols-3"
        >
          {filteredConnectors.map((connector) => (
            <ConnectorCard
              key={connector.slug}
              connector={connector}
              connections={connectionsBySlug.get(connector.slug) ?? []}
              onConfigure={() => openConnector(connector.slug)}
            />
          ))}
        </div>
      ) : (
        <OpaqueSurface variant="table" data-testid="integrations-list-view">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
                <tr>
                  <th className="px-6 py-3 font-semibold">Conector</th>
                  <th className="px-4 py-3 font-semibold">Categoria</th>
                  <th className="px-4 py-3 font-semibold">Disponibilidade</th>
                  <th className="px-4 py-3 font-semibold">Contas na empresa</th>
                  <th className="px-4 py-3 font-semibold">Recursos & Auth</th>
                  <th className="px-6 py-3 text-right font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                {filteredConnectors.map((connector) => {
                  const Icon = getConnectorIcon(connector.icon_key);
                  const conns = connectionsBySlug.get(connector.slug) ?? [];
                  const triggers = connector.capabilities.filter(
                    (c) => c.kind === "trigger",
                  ).length;
                  const actions = connector.capabilities.filter((c) => c.kind === "action").length;
                  return (
                    <tr
                      key={connector.slug}
                      data-testid={`connector-list-row-${connector.slug}`}
                      className="transition-colors hover:bg-vt-surface-subtle/70"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-start gap-3">
                          <ProviderLogo
                            brandKey={connector.slug}
                            name={connector.name}
                            size="md"
                            fallbackIcon={Icon}
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <Link
                              to="/integrations/$slug"
                              params={{ slug: connector.slug }}
                              className="font-semibold text-vt-graphite hover:text-vt-orange-deep"
                            >
                              {connector.name}
                            </Link>
                            <p className="line-clamp-1 text-xs text-vt-muted-text">
                              {connector.short_description}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-xs font-medium text-vt-graphite">
                        {CONNECTOR_CATEGORY_LABELS[connector.category]}
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge kind="connector_availability" value={connector.availability} />
                      </td>
                      <td className="px-4 py-4">
                        <span className="vt-num text-xs font-semibold text-vt-graphite">
                          {conns.length === 0
                            ? "Nenhuma"
                            : `${conns.length} ${conns.length === 1 ? "conta" : "contas"}`}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <p className="vt-num text-xs font-medium text-vt-graphite">
                          {triggers} {triggers === 1 ? "gatilho" : "gatilhos"} · {actions}{" "}
                          {actions === 1 ? "ação" : "ações"}
                        </p>
                        <p className="text-[11px] text-vt-muted-text">
                          {CONNECTOR_AUTH_TYPE_LABELS[connector.auth_type]}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <VtButton
                          size="sm"
                          variant="secondary"
                          onClick={() => openConnector(connector.slug)}
                        >
                          Configurar
                          <ArrowUpRight aria-hidden className="size-3.5" />
                        </VtButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </OpaqueSurface>
      )}

      {/* Modal atalho "+ Conector personalizado" (API REST / Webhooks / OpenAPI) */}
      {activeCustomConnector && (
        <ConnectAccountModal
          open={customModalOpen}
          onOpenChange={setCustomModalOpen}
          connector={activeCustomConnector}
          switchableConnectors={customConnectors}
          onSelectConnectorSlug={setSelectedCustomSlug}
          onSaved={(saved) => openConnector(saved.connector_slug)}
        />
      )}

      {/* Assistente MCP em 4 passos */}
      <ConnectMcpModal
        open={mcpModalOpen}
        onOpenChange={setMcpModalOpen}
        onSaved={(saved) => openConnector(saved.connector_slug)}
      />
    </>
  );
}

function KpiCard({
  testId,
  label,
  value,
  caption,
  icon: Icon,
  tone = "neutral",
}: {
  testId: string;
  label: string;
  value: number;
  caption: string;
  icon: typeof Plug;
  tone?: "neutral" | "success" | "warning";
}) {
  return (
    <OpaqueSurface
      variant="card"
      data-testid={testId}
      className="flex flex-col px-4 py-3.5 sm:px-5 sm:py-4"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold leading-snug text-vt-muted-text">{label}</span>
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]",
            tone === "success"
              ? "bg-vt-success-bg text-vt-success"
              : tone === "warning"
                ? "bg-vt-warning-bg text-vt-warning"
                : "bg-vt-surface-hover text-vt-muted-text",
          )}
        >
          <Icon aria-hidden className="size-4" />
        </span>
      </div>
      <p className="vt-num mt-2 font-brand text-[28px] font-bold leading-none tracking-metric text-vt-graphite">
        {value}
      </p>
      <p className="mt-1 text-xs text-vt-muted-text">{caption}</p>
    </OpaqueSurface>
  );
}

function CategoryMenuItem({
  label,
  count,
  selected,
  onSelect,
}: {
  label: string;
  count: number;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded-control px-3 py-2 text-left text-[13px] transition-colors duration-150",
        selected
          ? "bg-vt-orange-mist font-semibold text-vt-orange-deep"
          : "font-medium text-vt-graphite hover:bg-vt-surface-hover",
      )}
    >
      <span className="truncate">{label}</span>
      <span className="inline-flex items-center gap-1.5">
        <span
          className={cn(
            "vt-num rounded-pill px-1.5 py-0.5 text-[11px]",
            selected
              ? "bg-vt-surface text-vt-orange-deep"
              : "bg-vt-surface-hover text-vt-muted-text",
          )}
        >
          {count}
        </span>
        {selected && <Check aria-hidden className="size-3.5 shrink-0 text-vt-orange-deep" />}
      </span>
    </button>
  );
}
