import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cog,
  LayoutTemplate,
  Search,
  Sparkles,
  Workflow,
  X,
} from "lucide-react";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId } from "@/components/vt/session";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { TemplatePreviewModal } from "@/components/vt/templates/TemplatePreviewModal";
import { evaluateTemplateDependencies } from "@/components/vt/templates/templateDependencies";
import {
  TEMPLATE_KIND_LABELS,
  TEMPLATE_SEGMENT_BADGE_CLASSES,
  TEMPLATE_SEGMENT_LABELS,
  TEMPLATE_SEGMENT_ORDER,
} from "@/lib/templates";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type {
  InstalledTemplateResult,
  TemplateItem,
  TemplateKind,
  TemplateSegment,
} from "@/types/verticeApi";

export const Route = createFileRoute("/templates")({
  head: () => ({
    meta: [
      { title: "Templates — Vértice" },
      {
        name: "description",
        content:
          "Biblioteca corporativa multi-segmento de templates de automações híbridas e agentes de IA com checagem de conectores.",
      },
      { property: "og:title", content: "Templates — Vértice" },
      {
        property: "og:description",
        content:
          "Instale workflows e agentes prontos para Varejo, Contábil, Comercial, Financeiro e Operações.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TemplatesRoute,
});

function TemplatesRoute() {
  return <TemplatesPage />;
}

type KindFilter = "all" | TemplateKind;
type SegmentFilter = "all" | TemplateSegment;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function TemplatesPage() {
  const navigate = useNavigate();
  const perms = usePermissions();
  const canAccessTemplates = perms.canAny(["workflows.edit", "agents.manage"]);
  const activeOrgId = useActiveOrgId();

  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateItem | null>(null);

  const {
    data: templates = [],
    isLoading,
    isError: isErrorTemplates,
    error: templatesError,
    refetch: refetchTemplates,
  } = useQuery({
    queryKey: queryKeys.templates.list(activeOrgId),
    queryFn: () => getApiClient().listTemplates(),
    staleTime: STALE_TIMES.CATALOG,
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const {
    data: connectors = [],
    isError: isErrorConnectors,
    error: connectorsError,
    refetch: refetchConnectors,
  } = useQuery({
    queryKey: queryKeys.integrations.catalog(),
    queryFn: () => getApiClient().listConnectors(),
    staleTime: STALE_TIMES.CATALOG,
    placeholderData: (prev) => prev,
  });

  const {
    data: connections = [],
    isError: isErrorConnections,
    error: connectionsError,
    refetch: refetchConnections,
  } = useQuery({
    queryKey: queryKeys.integrations.connections(activeOrgId),
    queryFn: () => getApiClient().listConnections(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const hasTemplatesError = isErrorTemplates || isErrorConnectors || isErrorConnections;
  const templatesQueryError = templatesError ?? connectorsError ?? connectionsError;
  const handleRetryTemplates = () => {
    void refetchTemplates();
    void refetchConnectors();
    void refetchConnections();
  };

  const countsByKind = useMemo(() => {
    let workflows = 0;
    let agents = 0;
    for (const t of templates) {
      if (t.kind === "workflow") workflows += 1;
      else agents += 1;
    }
    return { all: templates.length, workflow: workflows, agent: agents };
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = normalizeText(search);
    return templates.filter((tpl) => {
      if (kindFilter !== "all" && tpl.kind !== kindFilter) return false;
      if (segmentFilter !== "all" && tpl.segment !== segmentFilter) return false;
      if (!q) return true;
      const haystack = normalizeText(
        `${tpl.name} ${tpl.short_description} ${TEMPLATE_SEGMENT_LABELS[tpl.segment]} ${TEMPLATE_KIND_LABELS[tpl.kind]} ${tpl.highlights.join(" ")} ${tpl.required_connector_slugs.join(" ")}`,
      );
      return haystack.includes(q);
    });
  }, [templates, kindFilter, segmentFilter, search]);

  const handleInstalled = (result: InstalledTemplateResult) => {
    if (result.kind === "workflow") {
      void navigate({ to: "/flows/$id", params: { id: result.workflow.id } });
    } else {
      void navigate({ to: "/agents/$id", params: { id: result.agent.id } });
    }
  };

  const resetFilters = () => {
    setKindFilter("all");
    setSegmentFilter("all");
    setSearch("");
  };

  const hasActiveFilters = kindFilter !== "all" || segmentFilter !== "all" || search.trim() !== "";

  if (!canAccessTemplates) {
    return (
      <AccessDeniedView
        areaLabel="Biblioteca de templates"
        requiredPermissions={["workflows.edit", "agents.manage"]}
      />
    );
  }

  return (
    <div data-testid="templates-page">
      <PageHeader
        title="Biblioteca de templates"
        description="Workflows híbridos e agentes de IA prontos para Varejo, Contábil, Comercial, Financeiro e Operações com checagem de conectores."
      />

      {/* Barra de filtros opaca */}
      <OpaqueSurface className="mb-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl<KindFilter>
            ariaLabel="Filtrar templates por tipo"
            value={kindFilter}
            onChange={setKindFilter}
            options={[
              { value: "all", label: "Todos", badge: countsByKind.all },
              {
                value: "workflow",
                label: "Workflows",
                badge: countsByKind.workflow,
                icon: Workflow,
              },
              { value: "agent", label: "Agentes", badge: countsByKind.agent, icon: Bot },
            ]}
          />

          <div className="relative w-full sm:w-[300px]">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
            />
            <input
              type="text"
              aria-label="Buscar templates"
              value={search}
              onChange={(ev) => setSearch(ev.target.value)}
              placeholder="Buscar por nome, segmento ou conector…"
              className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-9 pr-9 text-sm text-vt-graphite placeholder:text-vt-muted-text"
            />
            {search && (
              <button
                type="button"
                aria-label="Limpar busca de templates"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filtro por segmento */}
        <div
          role="group"
          aria-label="Filtrar templates por segmento"
          className="flex flex-wrap items-center gap-2 border-t border-vt-border-subtle pt-3"
        >
          <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
            Segmento:
          </span>
          <button
            type="button"
            data-testid="segment-filter-all"
            aria-pressed={segmentFilter === "all"}
            onClick={() => setSegmentFilter("all")}
            className={cn(
              "rounded-pill border px-3 py-1 text-xs font-semibold transition-colors duration-150",
              segmentFilter === "all"
                ? "border-vt-orange-deep bg-vt-orange-mist text-vt-orange-deep"
                : "border-vt-border-subtle bg-vt-surface-subtle text-vt-muted-text hover:border-vt-border hover:text-vt-graphite",
            )}
          >
            Todos
          </button>
          {TEMPLATE_SEGMENT_ORDER.map((seg) => {
            const active = segmentFilter === seg;
            return (
              <button
                key={seg}
                type="button"
                data-testid={`segment-filter-${seg}`}
                aria-pressed={active}
                onClick={() => setSegmentFilter(seg)}
                className={cn(
                  "rounded-pill border px-3 py-1 text-xs font-semibold transition-colors duration-150",
                  active
                    ? "border-vt-orange-deep bg-vt-orange-mist text-vt-orange-deep"
                    : "border-vt-border-subtle bg-vt-surface-subtle text-vt-muted-text hover:border-vt-border hover:text-vt-graphite",
                )}
              >
                {TEMPLATE_SEGMENT_LABELS[seg]}
              </button>
            );
          })}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="ml-auto text-xs font-semibold text-vt-orange-deep hover:underline"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </OpaqueSurface>

      {hasTemplatesError && (
        <QueryErrorState
          title="Não foi possível carregar a biblioteca de templates"
          error={templatesQueryError}
          onRetry={handleRetryTemplates}
          testId="templates-error-state"
        />
      )}

      {/* Grade de templates */}
      {isLoading ? (
        <VtCardsSkeleton count={6} />
      ) : isErrorTemplates && templates.length === 0 ? null : filteredTemplates.length === 0 ? (
        <OpaqueSurface>
          <EmptyState
            icon={LayoutTemplate}
            title="Nenhum template encontrado"
            description="Ajuste o tipo, segmento ou termo de busca para explorar os modelos corporativos disponíveis."
            action={
              <VtButton variant="secondary" onClick={resetFilters}>
                Limpar filtros
              </VtButton>
            }
          />
        </OpaqueSurface>
      ) : (
        <div
          data-testid="templates-grid"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {filteredTemplates.map((tpl) => {
            const deps = evaluateTemplateDependencies(
              tpl.required_connector_slugs,
              connectors,
              connections,
            );
            const readyCount = deps.filter((d) => d.status === "connected").length;
            const allReady = readyCount === deps.length && deps.length > 0;

            return (
              <OpaqueSurface
                key={tpl.id}
                interactive
                data-testid={`template-card-${tpl.id}`}
                className="flex h-full flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Topo: tipo + segmento + setup */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-[11px] font-semibold",
                          tpl.kind === "agent"
                            ? "bg-vt-ai-bg text-vt-ai"
                            : "bg-vt-surface-hover text-vt-graphite",
                        )}
                      >
                        {tpl.kind === "agent" ? (
                          <Bot aria-hidden className="size-3" />
                        ) : (
                          <Workflow aria-hidden className="size-3" />
                        )}
                        {TEMPLATE_KIND_LABELS[tpl.kind]}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-pill px-2.5 py-0.5 text-[11px] font-semibold",
                          TEMPLATE_SEGMENT_BADGE_CLASSES[tpl.segment],
                        )}
                      >
                        {TEMPLATE_SEGMENT_LABELS[tpl.segment]}
                      </span>
                    </div>
                    <span className="vt-num inline-flex items-center gap-1 text-xs font-medium text-vt-muted-text">
                      <Clock aria-hidden className="size-3.5" />~{tpl.estimated_setup_minutes} min
                    </span>
                  </div>

                  {/* Título e descrição */}
                  <div>
                    <h2 className="font-brand text-[16px] font-bold leading-snug text-vt-graphite">
                      {tpl.name}
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-vt-muted-text">
                      {tpl.short_description}
                    </p>
                  </div>

                  {/* Nós híbridos & destaques */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tpl.kind === "workflow" && (
                      <span className="vt-num inline-flex items-center gap-1 rounded-md bg-vt-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-vt-graphite">
                        <Cog aria-hidden className="size-3 text-vt-muted-text" />
                        {tpl.deterministic_nodes_count} determinísticos
                      </span>
                    )}
                    <span className="vt-num inline-flex items-center gap-1 rounded-md bg-vt-ai-bg px-2 py-0.5 text-[11px] font-semibold text-vt-ai">
                      <Bot aria-hidden className="size-3" />
                      {tpl.ai_nodes_count} IA
                    </span>
                    {tpl.highlights.slice(0, 1).map((h) => (
                      <span
                        key={h}
                        className="inline-flex items-center gap-1 rounded-md border border-vt-border-subtle bg-vt-surface px-2 py-0.5 text-[11px] font-medium text-vt-muted-text"
                      >
                        <Sparkles aria-hidden className="size-3 text-vt-orange-deep" />
                        {h}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Rodapé: conectores necessários + botão Usar template */}
                <div className="space-y-3 border-t border-vt-border-subtle pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {deps.map((d) => (
                        <span
                          key={d.slug}
                          title={`${d.name} (${d.status === "connected" ? "Conectado" : "Pendente"})`}
                          className="relative inline-flex"
                        >
                          <ProviderLogo brandKey={d.slug} name={d.name} size="xs" />
                          <span
                            aria-hidden
                            className={cn(
                              "absolute -bottom-0.5 -right-0.5 size-2 rounded-full ring-2 ring-vt-surface",
                              d.status === "connected" ? "bg-vt-success" : "bg-vt-warning",
                            )}
                          />
                        </span>
                      ))}
                    </div>

                    <span
                      className={cn(
                        "vt-num inline-flex items-center gap-1 text-[11px] font-semibold",
                        allReady ? "text-vt-success" : "text-vt-warning",
                      )}
                    >
                      {allReady ? (
                        <CheckCircle2 aria-hidden className="size-3.5" />
                      ) : (
                        <AlertTriangle aria-hidden className="size-3.5" />
                      )}
                      {readyCount}/{deps.length} conectores
                    </span>
                  </div>

                  <VtButton
                    variant="secondary"
                    size="sm"
                    data-testid={`use-template-btn-${tpl.id}`}
                    className="w-full"
                    onClick={() => setSelectedTemplate(tpl)}
                  >
                    Usar template
                  </VtButton>
                </div>
              </OpaqueSurface>
            );
          })}
        </div>
      )}

      <TemplatePreviewModal
        template={selectedTemplate}
        open={selectedTemplate !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTemplate(null);
        }}
        connectors={connectors}
        connections={connections}
        onInstalled={handleInstalled}
      />
    </div>
  );
}
