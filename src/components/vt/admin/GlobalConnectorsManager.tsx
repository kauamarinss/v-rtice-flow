import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Ban, Building2, GlobeLock, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { OpaqueSurface, VtButton, VtSelect } from "@/components/vt/surfaces";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_AVAILABILITY_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  getConnectorIcon,
} from "@/lib/integrations";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import type {
  ConnectorAvailability,
  ConnectorCategory,
  ConnectorDefinition,
} from "@/types/verticeApi";

export interface GlobalConnectorsManagerProps {
  connectors: readonly ConnectorDefinition[];
  activeOrgsBySlug: Readonly<Record<string, number>>;
}

const AVAILABILITY_OPTIONS: readonly ConnectorAvailability[] = [
  "available",
  "beta_preview",
  "planned",
];

export function GlobalConnectorsManager({
  connectors,
  activeOrgsBySlug,
}: GlobalConnectorsManagerProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<ConnectorCategory | "all">("all");
  const [availabilityFilter, setAvailabilityFilter] = useState<ConnectorAvailability | "all">(
    "all",
  );
  const [updatingSlug, setUpdatingSlug] = useState<string | null>(null);
  const [newDomainPattern, setNewDomainPattern] = useState("");
  const [newDomainStatus, setNewDomainStatus] = useState<"allowed" | "blocked">("allowed");
  const [newDomainNote, setNewDomainNote] = useState("");

  const { data: mcpDomainRules = [] } = useQuery({
    queryKey: ["admin-mcp-domains"],
    queryFn: () => getApiClient().listMcpDomainRules(),
  });

  const upsertDomainMutation = useMutation({
    mutationFn: () =>
      getApiClient().upsertMcpDomainRule({
        domain_pattern: newDomainPattern.trim(),
        status: newDomainStatus,
        note: newDomainNote.trim() || "Regra configurada no Painel Executivo Vértice.",
      }),
    onSuccess: async (saved) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-mcp-domains"] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
      ]);
      setNewDomainPattern("");
      setNewDomainNote("");
      toast.success(
        `Domínio MCP "${saved.domain_pattern}" salvo como ${saved.status === "allowed" ? "Permitido" : "Bloqueado"}.`,
      );
    },
    onError: (err: Error) => toast.error(err.message || "Falha ao salvar regra de domínio MCP."),
  });

  const deleteDomainMutation = useMutation({
    mutationFn: (id: string) => getApiClient().deleteMcpDomainRule(id),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-mcp-domains"] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
      ]);
      toast.success("Regra de domínio MCP removida.");
    },
    onError: (err: Error) => toast.error(err.message || "Não foi possível remover regra MCP."),
  });

  const categories = useMemo(() => {
    const unique = new Set(connectors.map((c) => c.category));
    return [...unique].sort((a, b) =>
      CONNECTOR_CATEGORY_LABELS[a].localeCompare(CONNECTOR_CATEGORY_LABELS[b], "pt-BR"),
    );
  }, [connectors]);

  const filteredConnectors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return connectors.filter((c) => {
      if (categoryFilter !== "all" && c.category !== categoryFilter) return false;
      if (availabilityFilter !== "all" && c.availability !== availabilityFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.short_description.toLowerCase().includes(q) ||
        CONNECTOR_CATEGORY_LABELS[c.category].toLowerCase().includes(q)
      );
    });
  }, [connectors, search, categoryFilter, availabilityFilter]);

  const updateAvailabilityMutation = useMutation({
    mutationFn: ({
      slug,
      availability,
    }: {
      slug: string;
      availability: ConnectorAvailability;
    }) => getApiClient().updateGlobalConnectorAvailability(slug, availability),
    onMutate: ({ slug }) => {
      setUpdatingSlug(slug);
    },
    onSuccess: async (updated) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["connectors"] }),
        qc.invalidateQueries({ queryKey: ["connector", updated.slug] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
      ]);
      toast.success(
        `${updated.name} atualizado globalmente para "${CONNECTOR_AVAILABILITY_LABELS[updated.availability]}".`,
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível alterar a disponibilidade do conector.");
    },
    onSettled: () => {
      setUpdatingSlug(null);
    },
  });

  return (
    <div data-testid="admin-connectors-section" className="space-y-4">
      {/* Barra de filtros opaca */}
      <OpaqueSurface className="flex flex-wrap items-center gap-3 p-4 sm:p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
          />
          <input
            type="text"
            data-testid="admin-connectors-search"
            aria-label="Buscar conectores do catálogo global"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar conector por nome, slug ou categoria…"
            className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-9 pr-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
          />
        </div>

        <VtSelect
          aria-label="Filtrar por categoria"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as ConnectorCategory | "all")}
          containerClassName="w-auto min-w-[196px]"
        >
          <option value="all">Todas as categorias</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {CONNECTOR_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </VtSelect>

        <VtSelect
          aria-label="Filtrar por disponibilidade"
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value as ConnectorAvailability | "all")}
          containerClassName="w-auto min-w-[208px]"
        >
          <option value="all">Todas as disponibilidades</option>
          {AVAILABILITY_OPTIONS.map((av) => (
            <option key={av} value={av}>
              {CONNECTOR_AVAILABILITY_LABELS[av]}
            </option>
          ))}
        </VtSelect>

        <span className="vt-num rounded-pill bg-vt-surface-hover px-2.5 py-1 text-xs font-semibold text-vt-graphite">
          {filteredConnectors.length} de {connectors.length} conectores
        </span>
      </OpaqueSurface>

      {/* Tabela 100% opaca */}
      <OpaqueSurface variant="table">
        <div className="border-b border-vt-border-subtle px-5 py-3.5 text-xs text-vt-muted-text">
          Alterar a disponibilidade global de um conector reflete imediatamente no catálogo{" "}
          <span className="font-mono text-vt-graphite">/integrations</span> de todas as empresas
          clientes.
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="text-left text-xs text-vt-muted-text">
              <tr className="h-11 border-b border-vt-border-subtle">
                <th className="px-5 font-medium">Conector</th>
                <th className="px-3 font-medium">Categoria</th>
                <th className="px-3 font-medium">Autenticação</th>
                <th className="px-3 text-right font-medium">Empresas ativas</th>
                <th className="px-3 font-medium">Status atual</th>
                <th className="px-5 text-right font-medium">Disponibilidade global</th>
              </tr>
            </thead>
            <tbody>
              {filteredConnectors.map((connector) => {
                const activeOrgCount = activeOrgsBySlug[connector.slug] ?? 0;
                const Icon = getConnectorIcon(connector.icon_key);
                const isUpdating = updatingSlug === connector.slug;
                return (
                  <tr
                    key={connector.slug}
                    data-testid={`admin-connector-row-${connector.slug}`}
                    className="border-t border-vt-border-subtle bg-vt-surface align-middle hover:bg-vt-surface-subtle/60"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <ProviderLogo
                          brandKey={connector.slug}
                          name={connector.name}
                          size="sm"
                          fallbackIcon={Icon}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-vt-graphite">{connector.name}</p>
                          <p className="font-mono text-[11px] text-vt-muted-text">
                            {connector.slug}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-vt-graphite">
                      {CONNECTOR_CATEGORY_LABELS[connector.category]}
                    </td>
                    <td className="px-3 py-3 text-xs text-vt-muted-text">
                      {CONNECTOR_AUTH_TYPE_LABELS[connector.auth_type]}
                    </td>
                    <td className="vt-num px-3 py-3 text-right">
                      <span className="inline-flex items-center gap-1 rounded-pill bg-vt-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
                        <Building2 aria-hidden className="size-3 text-vt-muted-text" />
                        {activeOrgCount}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge
                        kind="connector_availability"
                        value={connector.availability}
                      />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <VtSelect
                        size="sm"
                        aria-label={`Disponibilidade global de ${connector.name}`}
                        data-testid={`admin-connector-select-${connector.slug}`}
                        disabled={isUpdating}
                        value={connector.availability}
                        onChange={(e) =>
                          updateAvailabilityMutation.mutate({
                            slug: connector.slug,
                            availability: e.target.value as ConnectorAvailability,
                          })
                        }
                        containerClassName="ml-auto w-[160px]"
                      >
                        {AVAILABILITY_OPTIONS.map((av) => (
                          <option key={av} value={av}>
                            {CONNECTOR_AVAILABILITY_LABELS[av]}
                          </option>
                        ))}
                      </VtSelect>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </OpaqueSurface>
      {/* Seção compacta: Domínios MCP permitidos/bloqueados pelo CEO */}
      <OpaqueSurface
        data-testid="admin-mcp-domains-section"
        className="space-y-4 p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-inner-card bg-vt-surface-subtle text-vt-graphite">
              <GlobeLock aria-hidden className="size-4" />
            </span>
            <div>
              <h3 className="font-brand text-sm font-bold text-vt-graphite">
                Domínios MCP permitidos / bloqueados (Allowlist Global)
              </h3>
              <p className="mt-0.5 text-xs text-vt-muted-text">
                Política executiva válida para todas as organizações ao conectar novos servidores MCP via Streamable HTTP.
              </p>
            </div>
          </div>
          <span className="vt-num rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
            {mcpDomainRules.length} regra(s)
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newDomainPattern.trim()) return;
            upsertDomainMutation.mutate();
          }}
          className="grid grid-cols-1 gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3 md:grid-cols-[minmax(0,1.2fr)_148px_minmax(0,1.4fr)_auto]"
        >
          <input
            type="text"
            data-testid="admin-mcp-domain-input"
            aria-label="Padrão de domínio MCP"
            value={newDomainPattern}
            onChange={(e) => setNewDomainPattern(e.target.value)}
            placeholder="Ex.: *.parceiro.com.br ou mcp.bloqueado.net"
            className="h-9 rounded-[9px] border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite placeholder:font-sans placeholder:text-vt-muted-text"
          />
          <VtSelect
            size="sm"
            aria-label="Ação da regra MCP"
            data-testid="admin-mcp-domain-status"
            value={newDomainStatus}
            onChange={(e) => setNewDomainStatus(e.target.value as "allowed" | "blocked")}
          >
            <option value="allowed">Permitido</option>
            <option value="blocked">Bloqueado</option>
          </VtSelect>
          <input
            type="text"
            aria-label="Justificativa da regra MCP"
            value={newDomainNote}
            onChange={(e) => setNewDomainNote(e.target.value)}
            placeholder="Nota de segurança ou homologação (opcional)"
            className="h-9 rounded-[9px] border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite placeholder:text-vt-muted-text"
          />
          <VtButton
            type="submit"
            size="sm"
            variant="secondary"
            data-testid="admin-mcp-domain-add-btn"
            disabled={!newDomainPattern.trim() || upsertDomainMutation.isPending}
          >
            <Plus aria-hidden className="size-3.5" />
            Salvar regra
          </VtButton>
        </form>

        <div className="divide-y divide-vt-border-subtle rounded-inner-card border border-vt-border-subtle bg-vt-surface">
          {mcpDomainRules.map((rule) => (
            <div
              key={rule.id}
              data-testid={`admin-mcp-domain-row-${rule.domain_pattern}`}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                    rule.status === "allowed"
                      ? "bg-vt-success-bg text-vt-success"
                      : "bg-vt-danger-bg text-vt-danger",
                  )}
                >
                  {rule.status === "allowed" ? (
                    <ShieldCheck aria-hidden className="size-3" />
                  ) : (
                    <Ban aria-hidden className="size-3" />
                  )}
                  {rule.status === "allowed" ? "Permitido" : "Bloqueado"}
                </span>
                <code className="font-mono font-semibold text-vt-graphite">
                  {rule.domain_pattern}
                </code>
                <span className="truncate text-vt-muted-text">{rule.note}</span>
              </div>

              <div className="flex items-center gap-2">
                <span className="vt-num hidden text-[11px] text-vt-muted-text sm:inline">
                  {formatDateTime(rule.updated_at)}
                </span>
                <VtButton
                  size="sm"
                  variant="ghost"
                  aria-label={`Remover regra ${rule.domain_pattern}`}
                  disabled={deleteDomainMutation.isPending}
                  onClick={() => deleteDomainMutation.mutate(rule.id)}
                >
                  <Trash2 aria-hidden className="size-3.5 text-vt-muted-text" />
                </VtButton>
              </div>
            </div>
          ))}
        </div>
      </OpaqueSurface>
    </div>
  );
}
