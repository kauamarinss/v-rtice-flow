import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Building2,
  Check,
  ChevronDown,
  Cog,
  Copy,
  LayoutGrid,
  List,
  Lock,
  MoreHorizontal,
  RotateCcw,
  Search,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { GlassPopover, OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { CursorPaginationBar } from "@/components/vt/PaginationBar";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { usePermissions } from "@/components/vt/permissions";
import { useActiveOrgId } from "@/components/vt/session";
import { Sparkline } from "@/components/vt/ops/charts";
import { CreateWorkflowModal } from "@/components/vt/flows/CreateWorkflowModal";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  DEPARTMENT_LABELS,
  DEPARTMENT_ORDER,
  formatDateTime,
  formatTenths,
  resolveDepartmentLabel,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  VerticeApiError,
  type BlockingDependency,
  type Department,
  type WorkflowFilter,
  type WorkflowSummary,
} from "@/types/verticeApi";

export const Route = createFileRoute("/flows/")({
  head: () => ({
    meta: [
      { title: "Automações — Vértice" },
      {
        name: "description",
        content: "Biblioteca corporativa de automações híbridas desenhadas na Vértice.",
      },
      { property: "og:title", content: "Automações — Vértice" },
      {
        property: "og:description",
        content: "Biblioteca corporativa de automações híbridas desenhadas na Vértice.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FlowsRoute,
});

function FlowsRoute() {
  return <FlowsPage />;
}

type StatusFilter = "all" | "published" | "shadow" | "draft_only";
type DepartmentFilter = "all" | Department;
type ViewMode = "grid" | "list";

const nf = new Intl.NumberFormat("pt-BR");

export function FlowsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const perms = usePermissions();
  const canViewWorkflows = perms.can("workflows.view");
  const canEditWorkflows = perms.can("workflows.edit");
  const activeOrgId = useActiveOrgId();

  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 300).trim();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [departmentFilter, setDepartmentFilter] = useState<DepartmentFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [deptPopoverOpen, setDeptPopoverOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkflowSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteServerBlocking, setDeleteServerBlocking] = useState<BlockingDependency[]>([]);

  const filterSignature = `${activeOrgId ?? ""}|${debouncedSearch}|${statusFilter}|${departmentFilter}`;
  const [paginationState, setPaginationState] = useState<{
    signature: string;
    history: Array<string | undefined>;
  }>({ signature: filterSignature, history: [undefined] });
  const cursorHistory =
    paginationState.signature === filterSignature ? paginationState.history : [undefined];
  const currentCursor = cursorHistory[cursorHistory.length - 1];

  const apiFilter = useMemo<WorkflowFilter>(
    () => ({
      limit: 24,
      ...(currentCursor ? { cursor: currentCursor } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(statusFilter !== "all" ? { status: statusFilter } : {}),
      ...(departmentFilter !== "all" ? { department: departmentFilter } : {}),
    }),
    [currentCursor, debouncedSearch, statusFilter, departmentFilter],
  );

  const {
    data: workflowsPage,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: queryKeys.workflows.list(activeOrgId, apiFilter),
    queryFn: () => getApiClient().listWorkflows(apiFilter),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });
  const workflows = useMemo(() => workflowsPage?.items ?? [], [workflowsPage?.items]);
  const totalWorkflows = workflowsPage?.total ?? workflows.length;
  const nextWorkflowCursor = workflowsPage?.next_cursor ?? null;

  const { data: orgDepartments = [] } = useQuery({
    queryKey: queryKeys.team.departments(activeOrgId),
    queryFn: () => getApiClient().listDepartments(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const departmentOptions = useMemo(() => {
    const items =
      orgDepartments.length > 0
        ? orgDepartments.map((d) => ({ slug: d.slug as Department, name: d.name }))
        : DEPARTMENT_ORDER.map((slug) => ({
            slug: slug as Department,
            name: DEPARTMENT_LABELS[slug],
          }));
    const seen = new Set(items.map((item) => item.slug));
    for (const wf of workflows) {
      if (!seen.has(wf.department)) {
        seen.add(wf.department);
        items.push({
          slug: wf.department,
          name: resolveDepartmentLabel(wf.department, orgDepartments),
        });
      }
    }
    return items;
  }, [orgDepartments, workflows]);

  const duplicateMutation = useMutation({
    mutationFn: (workflowId: string) => getApiClient().duplicateWorkflow(workflowId),
    onSuccess: (duplicated) => {
      void qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      toast.success(
        `${duplicated.code} · "${duplicated.name}" duplicada como rascunho${isMockMode ? " (simulação local)" : ""}`,
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível duplicar a automação.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (workflowId: string) => getApiClient().deleteWorkflow(workflowId),
    onSuccess: async (result) => {
      const removed = deleteTarget;
      setDeleteTarget(null);
      setDeleteError(null);
      setDeleteServerBlocking([]);
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) }),
        qc.invalidateQueries({ queryKey: queryKeys.inbox.counts(activeOrgId) }),
      ]);
      const actionVerb = result.deletion_mode === "soft" ? "arquivada" : "excluída";
      toast.success(
        removed
          ? `${removed.code} · "${removed.name}" ${actionVerb} com sucesso${
              result.deletion_mode === "soft" ? " (histórico preservado em /runs)" : ""
            }.`
          : `Automação ${actionVerb} com sucesso.`,
      );
    },
    onError: (err: unknown) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError) {
        setDeleteServerBlocking(err.details?.blocking_dependencies ?? []);
        setDeleteError(err.message || "Não foi possível excluir a automação.");
      } else {
        setDeleteServerBlocking([]);
        setDeleteError(
          err instanceof Error ? err.message : "Não foi possível excluir a automação.",
        );
      }
    },
  });

  const openDeleteModal = (wf: WorkflowSummary) => {
    setDeleteError(null);
    setDeleteServerBlocking([]);
    setDeleteTarget(wf);
  };

  const deleteBlockingDependencies = useMemo<BlockingDependency[]>(() => {
    const map = new Map<string, BlockingDependency>();
    if (deleteTarget && (deleteTarget.status === "published" || deleteTarget.status === "shadow")) {
      const statusLabel =
        deleteTarget.status === "published" ? "Publicada em produção" : "Ativa em modo sombra";
      const dep: BlockingDependency = {
        id: deleteTarget.id,
        label: `${deleteTarget.code} · ${deleteTarget.name} (${statusLabel})`,
        type: "workflow_status",
      };
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    for (const dep of deleteServerBlocking) {
      map.set(`${dep.type}:${dep.id}`, dep);
    }
    return [...map.values()];
  }, [deleteTarget, deleteServerBlocking]);

  const apiStatusCounts = workflowsPage?.status_counts;
  const statusCounts = {
    all: apiStatusCounts?.["all"] ?? totalWorkflows,
    published: apiStatusCounts?.["published"] ?? 0,
    shadow: apiStatusCounts?.["shadow"] ?? 0,
    draft_only: apiStatusCounts?.["draft_only"] ?? 0,
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" || statusFilter !== "all" || departmentFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setDepartmentFilter("all");
  };

  const openEditor = (workflowId: string) => {
    void navigate({ to: "/flows/$id", params: { id: workflowId } });
  };

  if (!canViewWorkflows) {
    return <AccessDeniedView areaLabel="Automações" requiredPermissions={["workflows.view"]} />;
  }

  return (
    <>
      <PageHeader
        title="Automações"
        description="Biblioteca de fluxos híbridos com etapas determinísticas e agentes de IA."
        actions={
          <VtButton
            variant="primary"
            disabled={!canEditWorkflows}
            title={
              canEditWorkflows
                ? undefined
                : `O papel ativo (${perms.roleName ?? "Sessão não autenticada"}) não possui permissão workflows.edit para criar automações.`
            }
            onClick={() => setCreateModalOpen(true)}
          >
            + Nova automação
          </VtButton>
        }
      />

      {isError && !workflowsPage && (
        <QueryErrorState
          title="Não foi possível carregar as automações"
          error={error}
          onRetry={() => {
            void refetch();
          }}
          testId="flows-error-state"
        />
      )}

      {!canEditWorkflows && (
        <div
          role="note"
          data-testid="flows-readonly-notice"
          className="mb-4 flex items-center gap-2.5 rounded-inner-card border border-vt-border bg-vt-surface px-4 py-2.5 text-xs text-vt-muted-text shadow-vt-xs"
        >
          <Lock aria-hidden className="size-3.5 shrink-0 text-vt-warning" />
          <span>
            <strong className="font-semibold text-vt-graphite">
              Modo leitura ({perms.roleName ?? "Sessão não autenticada"}):
            </strong>{" "}
            você pode inspecionar fluxos (
            <code className="font-mono text-[11px]">workflows.view</code>), mas criação e duplicação
            exigem <code className="font-mono text-[11px]">workflows.edit</code>.
          </span>
        </div>
      )}

      {/* Barra superior compacta de busca, departamento, status e modo de exibição */}
      <section aria-label="Filtros e visualização de automações" className="mb-5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Busca: 40px altura (h-10), 12px raio (rounded-control), borda #858780 (border-vt-border-control) */}
          <div className="relative min-w-[220px] flex-1 basis-[240px] sm:max-w-xs lg:max-w-sm">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(ev) => setSearchQuery(ev.target.value)}
              aria-label="Buscar automações"
              placeholder="Buscar por nome, código ou área responsável…"
              className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-10 pr-9 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar termo de busca"
                className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>

          {/* Filtro de departamento em GlassPopover */}
          <GlassPopover
            open={deptPopoverOpen}
            onOpenChange={setDeptPopoverOpen}
            align="start"
            ariaLabel="Filtrar por departamento"
            className="w-[256px]"
            trigger={
              <VtButton
                variant="secondary"
                aria-label="Filtrar por departamento"
                className={cn(
                  "h-10 shrink-0",
                  departmentFilter !== "all" && "border-vt-orange-deep bg-vt-orange-mist/40",
                )}
              >
                <Building2
                  aria-hidden
                  className={cn(
                    "size-4",
                    departmentFilter !== "all" ? "text-vt-orange-deep" : "text-vt-muted-text",
                  )}
                />
                <span>
                  {departmentFilter === "all"
                    ? "Departamento"
                    : resolveDepartmentLabel(departmentFilter, orgDepartments)}
                </span>
                <ChevronDown aria-hidden className="size-4 text-vt-muted-text" />
              </VtButton>
            }
          >
            <div role="menu" aria-label="Departamentos" className="flex flex-col gap-0.5">
              <DepartmentMenuItem
                label="Todos os departamentos"
                selected={departmentFilter === "all"}
                onSelect={() => {
                  setDepartmentFilter("all");
                  setDeptPopoverOpen(false);
                }}
              />
              <div className="my-1 h-px bg-vt-border-subtle" />
              {departmentOptions.map((dept) => (
                <DepartmentMenuItem
                  key={dept.slug}
                  label={dept.name}
                  selected={departmentFilter === dept.slug}
                  onSelect={() => {
                    setDepartmentFilter(dept.slug);
                    setDeptPopoverOpen(false);
                  }}
                />
              ))}
            </div>
          </GlassPopover>

          <div className="max-w-full shrink-0 overflow-x-auto">
            <SegmentedControl
              ariaLabel="Filtrar por status"
              value={statusFilter}
              onChange={setStatusFilter}
              mobileWrap
              className="shrink-0 [&_span]:whitespace-nowrap"
              options={[
                { value: "all", label: "Todos", badge: statusCounts.all },
                { value: "published", label: "Publicados", badge: statusCounts.published },
                { value: "shadow", label: "Modo sombra", badge: statusCounts.shadow },
                { value: "draft_only", label: "Rascunhos", badge: statusCounts.draft_only },
              ]}
            />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {hasActiveFilters && (
              <VtButton variant="ghost" size="sm" onClick={clearFilters}>
                <RotateCcw aria-hidden className="size-3.5" />
                Limpar filtros
              </VtButton>
            )}
            <SegmentedControl
              ariaLabel="Alternar visualização"
              value={viewMode}
              onChange={setViewMode}
              className="shrink-0 [&_span]:whitespace-nowrap"
              options={[
                { value: "grid", label: "Grade", icon: LayoutGrid },
                { value: "list", label: "Lista", icon: List },
              ]}
            />
          </div>
        </div>
      </section>

      {isLoading ? (
        <VtCardsSkeleton count={4} />
      ) : workflows.length === 0 ? (
        <OpaqueSurface>
          <EmptyState
            icon={Workflow}
            title="Nenhuma automação encontrada"
            description={
              hasActiveFilters
                ? "Nenhum fluxo corresponde à combinação atual de busca, status e departamento."
                : "Inicie uma automação em branco com o Assistente Vértice ou instancie um template."
            }
            action={
              hasActiveFilters ? (
                <VtButton variant="secondary" size="sm" onClick={clearFilters}>
                  Limpar filtros
                </VtButton>
              ) : (
                <VtButton
                  variant="secondary"
                  size="sm"
                  disabled={!canEditWorkflows}
                  title={
                    canEditWorkflows
                      ? undefined
                      : "Requer permissão workflows.edit para criar automações."
                  }
                  onClick={() => setCreateModalOpen(true)}
                >
                  Criar primeira automação
                </VtButton>
              )
            }
          />
        </OpaqueSurface>
      ) : viewMode === "grid" ? (
        <div
          data-testid="flows-grid-view"
          className="grid grid-cols-1 gap-[18px] md:grid-cols-2 xl:grid-cols-3"
        >
          {workflows.map((wf) => (
            <WorkflowCard
              key={wf.id}
              workflow={wf}
              departmentLabel={resolveDepartmentLabel(wf.department, orgDepartments)}
              canEdit={canEditWorkflows}
              isDuplicating={duplicateMutation.isPending && duplicateMutation.variables === wf.id}
              onOpenEditor={() => openEditor(wf.id)}
              onDuplicate={() => duplicateMutation.mutate(wf.id)}
              onRequestDelete={() => openDeleteModal(wf)}
            />
          ))}
        </div>
      ) : (
        <OpaqueSurface variant="table" data-testid="flows-list-view">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[940px] text-sm">
              <thead className="bg-vt-surface-subtle text-left text-xs uppercase tracking-caps text-vt-muted-text">
                <tr>
                  <th className="px-6 py-3 font-semibold">Automação</th>
                  <th className="px-4 py-3 font-semibold">Departamento</th>
                  <th className="px-4 py-3 font-semibold">Status & Versão</th>
                  <th className="px-4 py-3 font-semibold">Nós híbridos</th>
                  <th className="px-4 py-3 font-semibold">Taxa de sucesso 7d</th>
                  <th className="px-6 py-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                {workflows.map((wf) => (
                  <WorkflowListRow
                    key={wf.id}
                    workflow={wf}
                    departmentLabel={resolveDepartmentLabel(wf.department, orgDepartments)}
                    canEdit={canEditWorkflows}
                    isDuplicating={
                      duplicateMutation.isPending && duplicateMutation.variables === wf.id
                    }
                    onOpenEditor={() => openEditor(wf.id)}
                    onDuplicate={() => duplicateMutation.mutate(wf.id)}
                    onRequestDelete={() => openDeleteModal(wf)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </OpaqueSurface>
      )}

      {workflows.length > 0 && (
        <OpaqueSurface variant="table" className="mt-4">
          <CursorPaginationBar
            testId="flows-pagination-bar"
            shownCount={workflows.length}
            totalCount={totalWorkflows}
            hasPrev={cursorHistory.length > 1}
            hasNext={Boolean(nextWorkflowCursor)}
            itemLabel="automações"
            onPrev={() => {
              if (cursorHistory.length > 1) {
                setPaginationState({
                  signature: filterSignature,
                  history: cursorHistory.slice(0, -1),
                });
              }
            }}
            onNext={() => {
              if (nextWorkflowCursor) {
                setPaginationState({
                  signature: filterSignature,
                  history: [...cursorHistory, nextWorkflowCursor],
                });
              }
            }}
          />
        </OpaqueSurface>
      )}

      <CreateWorkflowModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        onCreated={(created) => openEditor(created.id)}
      />

      <ConfirmDeleteModal
        open={deleteTarget !== null}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError(null);
          setDeleteServerBlocking([]);
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id);
        }}
        isPending={deleteMutation.isPending}
        mode={deleteTarget?.has_run_history ? "archive" : "delete"}
        title={deleteTarget?.has_run_history ? "Arquivar e remover automação" : "Excluir automação"}
        description={
          deleteTarget && (deleteTarget.status === "published" || deleteTarget.status === "shadow")
            ? "Mova a automação para rascunho (draft_only) ou arquive antes de excluir."
            : deleteTarget?.has_run_history
              ? "Esta automação possui histórico de execuções registrado. Ao confirmar, ela será arquivada (soft delete) e ocultada das listas ativas, preservando o histórico em /runs."
              : "Esta automação não possui execuções registradas e será excluída definitivamente da organização."
        }
        entityName={deleteTarget?.name ?? ""}
        entityCode={deleteTarget?.code}
        blockingDependencies={deleteBlockingDependencies}
        errorMessage={deleteError}
        confirmLabel={deleteTarget?.has_run_history ? "Arquivar automação" : "Excluir automação"}
      />
    </>
  );
}

function DepartmentMenuItem({
  label,
  count,
  selected,
  onSelect,
}: {
  label: string;
  count?: number;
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
        {count !== undefined && (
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
        )}
        {selected && <Check aria-hidden className="size-3.5 shrink-0 text-vt-orange-deep" />}
      </span>
    </button>
  );
}

function HybridNodeBadges({
  deterministicCount,
  aiCount,
}: {
  deterministicCount: number;
  aiCount: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="vt-num inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
        <Cog aria-hidden className="size-3.5 text-vt-muted-text" />
        {deterministicCount} {deterministicCount === 1 ? "determinístico" : "determinísticos"}
      </span>
      <span className="vt-num inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-xs font-semibold text-vt-ai">
        <Bot aria-hidden className="size-3.5" />
        {aiCount} {aiCount === 1 ? "nó de IA" : "nós de IA"}
      </span>
    </div>
  );
}

function WorkflowActionsMenu({
  workflow,
  canEdit,
  onRequestDelete,
}: {
  workflow: WorkflowSummary;
  canEdit: boolean;
  onRequestDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <GlassPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      ariaLabel={`Mais ações da automação ${workflow.name}`}
      className="min-w-[196px]"
      trigger={
        <VtButton
          size="icon"
          variant="ghost"
          data-testid={`workflow-actions-menu-${workflow.id}`}
          aria-label={`Mais ações de ${workflow.name}`}
          className="size-8 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </VtButton>
      }
    >
      <div role="menu" aria-label={`Ações de ${workflow.name}`} className="flex flex-col gap-0.5">
        <button
          type="button"
          role="menuitem"
          disabled={!canEdit}
          data-testid={`delete-workflow-action-${workflow.id}`}
          title={canEdit ? undefined : "Requer permissão workflows.edit para excluir automações."}
          onClick={() => {
            setOpen(false);
            onRequestDelete();
          }}
          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg disabled:cursor-not-allowed disabled:text-vt-disabled-text disabled:hover:bg-transparent"
        >
          <Trash2 aria-hidden className="size-3.5 shrink-0" />
          <span>Excluir automação</span>
        </button>
      </div>
    </GlassPopover>
  );
}

function WorkflowCard({
  workflow: wf,
  departmentLabel,
  canEdit,
  isDuplicating,
  onOpenEditor,
  onDuplicate,
  onRequestDelete,
}: {
  workflow: WorkflowSummary;
  departmentLabel: string;
  canEdit: boolean;
  isDuplicating: boolean;
  onOpenEditor: () => void;
  onDuplicate: () => void;
  onRequestDelete: () => void;
}) {
  return (
    <OpaqueSurface
      variant="card"
      interactive
      data-testid={`workflow-card-${wf.id}`}
      className="flex h-full flex-col justify-between gap-4"
    >
      <div className="space-y-3">
        {/* Topo: departamento + código mono + StatusBadge */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-medium text-vt-graphite">
              <Building2 aria-hidden className="size-3 text-vt-muted-text" />
              {departmentLabel}
            </span>
            <span className="font-mono text-xs font-medium text-vt-muted-text">{wf.code}</span>
          </div>
          <StatusBadge kind="workflow" value={wf.status} />
        </div>

        {/* Título e descrição */}
        <div>
          <h2 className="font-brand text-[17px] font-bold leading-snug tracking-h3 text-vt-graphite">
            <Link
              to="/flows/$id"
              params={{ id: wf.id }}
              className="transition-colors hover:text-vt-orange-deep"
            >
              {wf.name}
            </Link>
          </h2>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-vt-muted-text">
            {wf.description}
          </p>
          <p className="mt-1.5 text-[11px] text-vt-muted-text">
            {wf.owner} · Atualizado em{" "}
            <span className="vt-num">{formatDateTime(wf.updated_at)}</span>
          </p>
        </div>

        {/* Bloco interno concêntrico (14px): versão ativa + nós determinísticos vs. IA */}
        <div className="space-y-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-vt-muted-text">Versão ativa</span>
            <span className="vt-num font-mono font-semibold text-vt-graphite">
              {wf.active_version
                ? `${wf.active_version} · r${wf.revision}`
                : `Não publicada · r${wf.revision}`}
            </span>
          </div>
          <HybridNodeBadges
            deterministicCount={wf.deterministic_node_count}
            aiCount={wf.ai_node_count}
          />
        </div>
      </div>

      <div className="space-y-3">
        {/* Taxa de sucesso 7d + mini-sparkline */}
        <div className="flex items-end justify-between gap-3 border-t border-vt-border-subtle pt-3">
          <div>
            <p className="text-[11px] font-medium text-vt-muted-text">Taxa de sucesso (7d)</p>
            {wf.success_rate_7d_tenths !== null ? (
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="vt-num text-xl font-semibold leading-none text-vt-graphite">
                  {formatTenths(wf.success_rate_7d_tenths)}%
                </span>
                <span className="vt-num text-xs text-vt-muted-text">
                  ({nf.format(wf.runs_7d_count)} exec.)
                </span>
              </div>
            ) : (
              <p className="mt-0.5 text-xs font-medium text-vt-muted-text">
                Sem execuções nos últimos 7d
              </p>
            )}
          </div>
          <Sparkline data={wf.spark_7d} />
        </div>

        {/* Ações: Duplicar / Abrir editor / Menu ⋯ */}
        <div className="flex items-center justify-between gap-2 border-t border-vt-border-subtle pt-3">
          <VtButton
            size="sm"
            variant="ghost"
            onClick={onDuplicate}
            disabled={isDuplicating || !canEdit}
            title={
              canEdit ? undefined : "Requer permissão workflows.edit para duplicar automações."
            }
          >
            <Copy aria-hidden className="size-3.5" />
            Duplicar
          </VtButton>
          <div className="flex items-center gap-1">
            <VtButton size="sm" variant="secondary" onClick={onOpenEditor}>
              Abrir editor
              <ArrowUpRight aria-hidden className="size-3.5" />
            </VtButton>
            <WorkflowActionsMenu
              workflow={wf}
              canEdit={canEdit}
              onRequestDelete={onRequestDelete}
            />
          </div>
        </div>
      </div>
    </OpaqueSurface>
  );
}

function WorkflowListRow({
  workflow: wf,
  departmentLabel,
  canEdit,
  isDuplicating,
  onOpenEditor,
  onDuplicate,
  onRequestDelete,
}: {
  workflow: WorkflowSummary;
  departmentLabel: string;
  canEdit: boolean;
  isDuplicating: boolean;
  onOpenEditor: () => void;
  onDuplicate: () => void;
  onRequestDelete: () => void;
}) {
  return (
    <tr className="transition-colors hover:bg-vt-surface-subtle/70">
      <td className="px-6 py-4">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium text-vt-muted-text">{wf.code}</span>
        </div>
        <Link
          to="/flows/$id"
          params={{ id: wf.id }}
          className="mt-0.5 inline-block font-semibold text-vt-graphite hover:text-vt-orange-deep"
        >
          {wf.name}
        </Link>
        <p className="text-xs text-vt-muted-text">{wf.owner}</p>
      </td>
      <td className="px-4 py-4 text-xs font-medium text-vt-graphite">{departmentLabel}</td>
      <td className="px-4 py-4">
        <div className="flex flex-col items-start gap-1">
          <StatusBadge kind="workflow" value={wf.status} />
          <span className="vt-num font-mono text-[11px] text-vt-muted-text">
            {wf.active_version
              ? `${wf.active_version} · r${wf.revision}`
              : `Não publicada · r${wf.revision}`}
          </span>
        </div>
      </td>
      <td className="px-4 py-4">
        <HybridNodeBadges
          deterministicCount={wf.deterministic_node_count}
          aiCount={wf.ai_node_count}
        />
      </td>
      <td className="px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="min-w-[84px]">
            {wf.success_rate_7d_tenths !== null ? (
              <>
                <p className="vt-num text-sm font-semibold text-vt-graphite">
                  {formatTenths(wf.success_rate_7d_tenths)}%
                </p>
                <p className="vt-num text-[11px] text-vt-muted-text">
                  {nf.format(wf.runs_7d_count)} exec.
                </p>
              </>
            ) : (
              <p className="text-xs text-vt-muted-text">Sem execuções</p>
            )}
          </div>
          <Sparkline data={wf.spark_7d} />
        </div>
      </td>
      <td className="whitespace-nowrap px-6 py-4 text-right">
        <div className="inline-flex items-center gap-1.5">
          <VtButton
            size="sm"
            variant="ghost"
            onClick={onDuplicate}
            disabled={isDuplicating || !canEdit}
            title={
              canEdit ? undefined : "Requer permissão workflows.edit para duplicar automações."
            }
          >
            <Copy aria-hidden className="size-3.5" />
            Duplicar
          </VtButton>
          <VtButton size="sm" variant="secondary" onClick={onOpenEditor}>
            Abrir editor
            <ArrowUpRight aria-hidden className="size-3.5" />
          </VtButton>
          <WorkflowActionsMenu workflow={wf} canEdit={canEdit} onRequestDelete={onRequestDelete} />
        </div>
      </td>
    </tr>
  );
}
