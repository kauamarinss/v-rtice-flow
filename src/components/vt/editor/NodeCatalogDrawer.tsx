import * as Dialog from "@radix-ui/react-dialog";
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bot, Cpu, ExternalLink, Plug, Search, X, Zap } from "lucide-react";
import { DrawerResizeHandle, VtButton } from "@/components/vt/surfaces";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import { cn } from "@/lib/utils";
import type {
  AgentEntity,
  AiProviderConfig,
  ConnectorConnection,
  ConnectorDefinition,
  NodeCategory,
} from "@/types/verticeApi";
import {
  NODE_CATEGORY_META,
  NODE_CATEGORY_ORDER,
  STATIC_NODE_CATALOG,
  type CatalogNodeTemplate,
} from "./nodeCatalog";

export interface NodeCatalogDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connections: readonly ConnectorConnection[];
  connectors: readonly ConnectorDefinition[];
  agents: readonly AgentEntity[];
  aiProviders?: readonly AiProviderConfig[];
  onSelectTemplate: (template: CatalogNodeTemplate) => void;
}

/** Evita duplicação de prefixo quando `account_label` já inicia com o nome do conector. */
export function formatCatalogConnectionLabel(connectorName: string, accountLabel: string): string {
  const trimmedConnector = connectorName.trim();
  const trimmedAccount = accountLabel.trim();
  if (!trimmedConnector) return trimmedAccount;
  if (!trimmedAccount) return trimmedConnector;

  const lowerConnector = trimmedConnector.toLowerCase();
  const lowerAccount = trimmedAccount.toLowerCase();
  if (
    lowerAccount === lowerConnector ||
    lowerAccount.startsWith(`${lowerConnector} `) ||
    lowerAccount.startsWith(`${lowerConnector}·`) ||
    lowerAccount.startsWith(`${lowerConnector}-`) ||
    lowerAccount.startsWith(`${lowerConnector}:`) ||
    lowerAccount.startsWith(`${lowerConnector}/`)
  ) {
    return trimmedAccount;
  }
  return `${trimmedConnector} · ${trimmedAccount}`;
}

export function NodeCatalogDrawer({
  open,
  onOpenChange,
  connections,
  connectors,
  agents,
  aiProviders = [],
  onSelectTemplate,
}: NodeCatalogDrawerProps) {
  const resizable = useResizableDrawer({
    defaultWidth: 560,
    minWidth: 420,
    maxWidth: 1280,
    viewportPadding: 32,
  });
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<NodeCategory | "all">("all");

  const connectorBySlug = useMemo(() => new Map(connectors.map((c) => [c.slug, c])), [connectors]);

  const providerById = useMemo(() => new Map(aiProviders.map((p) => [p.id, p])), [aiProviders]);

  const defaultProvider = useMemo(
    () =>
      aiProviders.find((p) => p.is_default_provider && p.status === "active") ??
      aiProviders.find((p) => p.status === "active") ??
      null,
    [aiProviders],
  );

  const dynamicActionTemplates = useMemo<CatalogNodeTemplate[]>(() => {
    return connections
      .filter((c) => c.status !== "disabled")
      .map((conn) => {
        const def = connectorBySlug.get(conn.connector_slug);
        const isMcp = conn.connector_slug === "mcp-server";
        const defaultActionCap =
          def?.capabilities.find((cap) => cap.kind === "action") ?? def?.capabilities[0];
        return {
          subtype: isMcp ? "action_mcp_tool" : "action_connector",
          category: "action",
          kind: "action",
          label: formatCatalogConnectionLabel(def?.name ?? conn.connector_slug, conn.account_label),
          shortDescription: isMcp
            ? `Ferramentas MCP descobertas em ${conn.mcp_metadata?.server_name ?? conn.account_label} (${conn.environment}).`
            : (defaultActionCap?.description ??
              `Ação conectada via ${conn.account_label} (${conn.environment}).`),
          icon: isMcp ? Cpu : Zap,
          connectionId: conn.id,
          connectorSlug: conn.connector_slug,
          ...(defaultActionCap ? { capabilityKey: defaultActionCap.key } : {}),
          defaultConfig: {
            connector: conn.account_label,
            failure_mode: "escalate",
          },
          defaultOutputSchema: defaultActionCap?.sample_output_fields?.length
            ? defaultActionCap.sample_output_fields.map((f) => ({ ...f }))
            : [
                { key: "remote_status", label: "Status remoto", type: "string", example: "ok" },
                {
                  key: "remote_ref",
                  label: "Referência externa",
                  type: "string",
                  example: "EXT-2026-01",
                },
              ],
        };
      });
  }, [connections, connectorBySlug]);

  const dynamicAgentTemplates = useMemo<CatalogNodeTemplate[]>(() => {
    return agents
      .filter((a) => a.status !== "archived")
      .map((agent) => ({
        subtype: "ai_agent_ref",
        category: "ai",
        kind: "ai_agent",
        label: `${agent.code} · ${agent.name}`,
        shortDescription: agent.description,
        icon: Bot,
        agentId: agent.id,
        providerId: agent.provider_id,
        modelId: agent.model_id,
        defaultConfig: {
          connector: `${agent.code} · ${agent.name}`,
          ai_prompt: agent.instructions.slice(0, 180),
          failure_mode: "escalate",
        },
        defaultOutputSchema: [
          {
            key: "classification",
            label: "Classificação",
            type: "string",
            example: "recomendacao_pronta",
          },
          { key: "confidence_pct", label: "Confiança (%)", type: "number", example: "95" },
          {
            key: "summary",
            label: "Parecer do agente",
            type: "string",
            example: `Análise gerada por ${agent.name}`,
          },
        ],
      }));
  }, [agents]);

  const allTemplates = useMemo(() => {
    const triggerItems = STATIC_NODE_CATALOG.filter((t) => t.category === "trigger");
    const logicItems = STATIC_NODE_CATALOG.filter((t) => t.category === "logic");
    const dataItems = STATIC_NODE_CATALOG.filter((t) => t.category === "data");
    const staticActions = STATIC_NODE_CATALOG.filter((t) => t.category === "action");
    const staticAi = STATIC_NODE_CATALOG.filter((t) => t.category === "ai");
    const govItems = STATIC_NODE_CATALOG.filter((t) => t.category === "governance");

    return [
      ...triggerItems,
      ...logicItems,
      ...dataItems,
      ...dynamicActionTemplates,
      ...staticActions,
      ...dynamicAgentTemplates,
      ...staticAi,
      ...govItems,
    ];
  }, [dynamicActionTemplates, dynamicAgentTemplates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTemplates.filter((item) => {
      if (activeCategory !== "all" && item.category !== activeCategory) return false;
      if (!q) return true;
      const catLabel = NODE_CATEGORY_META[item.category].label.toLowerCase();
      return (
        item.label.toLowerCase().includes(q) ||
        item.shortDescription.toLowerCase().includes(q) ||
        item.subtype.toLowerCase().includes(q) ||
        catLabel.includes(q)
      );
    });
  }, [allTemplates, activeCategory, search]);

  const groupedByCategory = useMemo(() => {
    const groups: Array<{ category: NodeCategory; items: CatalogNodeTemplate[] }> = [];
    for (const cat of NODE_CATEGORY_ORDER) {
      const items = filtered.filter((item) => item.category === cat);
      if (items.length > 0) {
        groups.push({ category: cat, items });
      }
    }
    return groups;
  }, [filtered]);

  const handlePick = (template: CatalogNodeTemplate) => {
    onSelectTemplate(template);
    onOpenChange(false);
    setSearch("");
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="node-catalog-desc"
          data-testid="node-catalog-drawer"
          style={resizable.drawerStyle}
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none",
            resizable.canResize
              ? "bottom-4 right-4 top-4 rounded-modal border border-vt-border"
              : "inset-0 w-full border-0",
          )}
        >
          {resizable.canResize && (
            <DrawerResizeHandle
              handleProps={resizable.handleProps}
              isResizing={resizable.isResizing}
            />
          )}
          {/* Cabeçalho 100% opaco (#FFFFFF) */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div>
              <Dialog.Title className="font-brand text-[20px] font-bold leading-snug tracking-h2 text-vt-graphite">
                Adicionar etapa ao fluxo
              </Dialog.Title>
              <Dialog.Description
                id="node-catalog-desc"
                className="mt-0.5 text-xs text-vt-muted-text"
              >
                Escolha entre gatilhos, lógica, dados, conexões ativas da empresa, agentes de IA e
                controles de governança.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar catálogo de etapas">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Busca instantânea + filtro de categorias */}
          <div className="space-y-3 border-b border-vt-border-subtle bg-vt-surface px-6 py-4">
            <div className="relative">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
              />
              <input
                type="search"
                aria-label="Buscar etapa no catálogo"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar gatilho, condição, conector, agente de IA ou governança…"
                className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-9 pr-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
              />
            </div>

            <div
              role="tablist"
              aria-label="Categorias de etapas"
              className="flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeCategory === "all"}
                onClick={() => setActiveCategory("all")}
                className={cn(
                  "rounded-pill px-2.5 py-1 text-xs font-semibold transition-colors",
                  activeCategory === "all"
                    ? "bg-vt-orange-mist text-vt-orange-deep"
                    : "bg-vt-surface-hover text-vt-muted-text hover:text-vt-graphite",
                )}
              >
                Todas ({allTemplates.length})
              </button>
              {NODE_CATEGORY_ORDER.map((cat) => {
                const meta = NODE_CATEGORY_META[cat];
                const count = allTemplates.filter((t) => t.category === cat).length;
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`catalog-tab-${cat}`}
                    onClick={() => setActiveCategory(cat)}
                    className={cn(
                      "rounded-pill px-2.5 py-1 text-xs font-semibold transition-colors",
                      active
                        ? "bg-vt-orange-mist text-vt-orange-deep"
                        : "bg-vt-surface-hover text-vt-muted-text hover:text-vt-graphite",
                    )}
                  >
                    {meta.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista categorizada 100% opaca */}
          <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-4">
            {groupedByCategory.length === 0 ? (
              <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-6 text-center">
                <p className="text-sm font-semibold text-vt-graphite">
                  Nenhuma etapa encontrada para "{search}"
                </p>
                <p className="mt-1 text-xs text-vt-muted-text">
                  Tente outro termo ou navegue pelas 6 categorias acima.
                </p>
              </div>
            ) : (
              groupedByCategory.map(({ category, items }) => {
                const catMeta = NODE_CATEGORY_META[category];
                return (
                  <section key={category} aria-label={catMeta.label} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-brand text-sm font-bold text-vt-graphite">
                          {catMeta.label}
                        </h3>
                        <p className="text-[11px] text-vt-muted-text">{catMeta.description}</p>
                      </div>
                      {category === "action" && (
                        <Link
                          to="/integrations"
                          onClick={() => onOpenChange(false)}
                          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-vt-orange-deep hover:underline"
                        >
                          <Plug aria-hidden className="size-3" />
                          Gerenciar conexões
                          <ExternalLink aria-hidden className="size-3" />
                        </Link>
                      )}
                      {category === "ai" && (
                        <Link
                          to="/agents"
                          onClick={() => onOpenChange(false)}
                          className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-vt-ai hover:underline"
                        >
                          <Bot aria-hidden className="size-3" />
                          Estúdio de Agentes
                          <ExternalLink aria-hidden className="size-3" />
                        </Link>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {items.map((item, idx) => {
                        const Icon = item.icon;
                        const itemKey = `${item.subtype}-${item.connectionId ?? item.agentId ?? idx}`;
                        const isDynamicOrgItem = Boolean(item.connectionId || item.agentId);
                        const itemConnector = item.connectorSlug
                          ? connectorBySlug.get(item.connectorSlug)
                          : undefined;
                        const itemProvider = item.providerId
                          ? providerById.get(item.providerId)
                          : item.agentId
                            ? defaultProvider
                            : null;
                        const itemBrand: { key: string; name: string } | null = item.connectorSlug
                          ? {
                              key: item.connectorSlug,
                              name: itemConnector?.name ?? item.label,
                            }
                          : itemProvider
                            ? {
                                key: itemProvider.kind,
                                name: itemProvider.display_name,
                              }
                            : null;

                        return (
                          <button
                            key={itemKey}
                            type="button"
                            data-testid={`catalog-item-${item.subtype}${item.connectionId ? `-${item.connectionId}` : item.agentId ? `-${item.agentId}` : ""}`}
                            onClick={() => handlePick(item)}
                            className={cn(
                              "group flex items-start gap-2.5 rounded-inner-card border bg-vt-surface p-3 text-left transition-[border-color,box-shadow,background-color] duration-150 hover:border-vt-orange-deep/50 hover:bg-vt-surface-subtle hover:shadow-vt-xs",
                              catMeta.accentBorderClass,
                            )}
                          >
                            <span
                              className={cn(
                                "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[9px]",
                                catMeta.iconBoxClass,
                              )}
                            >
                              {itemBrand ? (
                                <ProviderLogo
                                  brandKey={itemBrand.key}
                                  name={itemBrand.name}
                                  size="xs"
                                />
                              ) : (
                                <Icon aria-hidden className="size-4" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-xs font-semibold leading-snug text-vt-graphite">
                                  {item.label}
                                </span>
                                {isDynamicOrgItem && (
                                  <span className="rounded-pill bg-vt-success-bg px-1.5 py-0.5 text-[9px] font-semibold text-vt-success">
                                    Na empresa
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-vt-muted-text">
                                {item.shortDescription}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
