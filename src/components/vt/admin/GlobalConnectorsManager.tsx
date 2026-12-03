import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Building2, Search } from "lucide-react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { OpaqueSurface } from "@/components/vt/surfaces";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_AVAILABILITY_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  getConnectorIcon,
} from "@/lib/integrations";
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
  "available_demo",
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

        <select
          aria-label="Filtrar por categoria"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as ConnectorCategory | "all")}
          className="h-10 rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        >
          <option value="all">Todas as categorias</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {CONNECTOR_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar por disponibilidade"
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value as ConnectorAvailability | "all")}
          className="h-10 rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        >
          <option value="all">Todas as disponibilidades</option>
          {AVAILABILITY_OPTIONS.map((av) => (
            <option key={av} value={av}>
              {CONNECTOR_AVAILABILITY_LABELS[av]}
            </option>
          ))}
        </select>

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
                      <select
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
                        className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-2.5 text-xs font-medium text-vt-graphite disabled:opacity-60"
                      >
                        {AVAILABILITY_OPTIONS.map((av) => (
                          <option key={av} value={av}>
                            {CONNECTOR_AVAILABILITY_LABELS[av]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </OpaqueSurface>
    </div>
  );
}
