import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ChevronRight,
  Command as CommandIcon,
  FlaskConical,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useViewportLayout, type ShellBreakpoint } from "@/hooks/use-mobile";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { CreateWorkflowModal } from "@/components/vt/flows/CreateWorkflowModal";
import { countPendingAttentionRuns } from "@/components/vt/runs/runUtils";
import { VtButton } from "@/components/vt/surfaces";
import type {
  AgentEntity,
  ConnectorDefinition,
  PaginatedResponse,
  WorkflowSummary,
} from "@/types/verticeApi";
import { AuthGuard } from "./AuthGuard";
import { CommandPalette } from "./CommandPalette";
import { NAV_ITEMS, NAV_SECTIONS, getVisibleNavSections } from "./nav";
import { NotificationCenterPopover } from "./NotificationCenterPopover";
import { OrgSwitcherPopover } from "./OrgSwitcherPopover";
import { usePermissions } from "./permissions";
import { EnsurePreferencesProvider, usePreferences } from "./preferences";
import { EnsureSessionProvider, useActiveOrgId, useSession } from "./session";
import { AppShellContext } from "./shellContext";
import { UserSessionPopover } from "./UserSessionPopover";

function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

function isWorkspaceAutoCollapsePath(pathname: string): boolean {
  return /^\/(flows|agents)\/[^/]+$/.test(normalizePathname(pathname));
}

function isFlowEditorPath(pathname: string): boolean {
  return /^\/flows\/[^/]+$/.test(normalizePathname(pathname));
}

function isEntityTitleRoute(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  return /^\/(runs|integrations)\/[^/]+$/.test(normalized);
}

function formatFriendlyCodeFallback(rawId: string): string {
  const wfMatch = rawId.match(/^wf_([a-z]+)_(\d+)$/i);
  if (wfMatch && wfMatch[1] && wfMatch[2]) {
    return `${wfMatch[1].toUpperCase()}-${wfMatch[2]}`;
  }
  const agtMatch = rawId.match(/^agt_([a-z]+)_(\d+)$/i);
  if (agtMatch && agtMatch[1] && agtMatch[2]) {
    return `AGT-${agtMatch[2]}`;
  }
  return rawId;
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <EnsurePreferencesProvider>
      <EnsureSessionProvider>
        <AuthGuard>
          <AppShellContext.Provider value={true}>
            <ShellInner>{children}</ShellInner>
          </AppShellContext.Provider>
        </AuthGuard>
      </EnsureSessionProvider>
    </EnsurePreferencesProvider>
  );
}

function ShellInner({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { sidebarCollapsed, toggleSidebar, flowDeveloperMode } = usePreferences();
  const { activeOrganization, isSwitchingOrganization, supportSession, exitCeoSupportMode } =
    useSession();
  const { shellBreakpoint, isMobileShell, isCompactShell } = useViewportLayout();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [createWorkflowOpen, setCreateWorkflowOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [overlayExpanded, setOverlayExpanded] = useState(false);
  const [workspaceExpanded, setWorkspaceExpanded] = useState(false);

  const isWorkspaceRoute = isWorkspaceAutoCollapsePath(path);
  const isFlowEditor = isFlowEditorPath(path);
  const isDevModeActive = isFlowEditor && flowDeveloperMode;
  const isDesktopWorkspace = shellBreakpoint === "desktop" && isWorkspaceRoute;

  // Overlay flutuante é exclusivo do breakpoint compacto (1024px–1439px);
  // em desktop (>= 1440px), expandir/recolher em rotas de workspace sincroniza o recuo do conteúdo.
  const isOverlayExpanded = isCompactShell && overlayExpanded && !isDevModeActive;

  // Fecha gavetas e expansões temporárias ao trocar de rota, breakpoint ou alternar Modo Desenvolvedor
  useEffect(() => {
    setMobileDrawerOpen(false);
    setOverlayExpanded(false);
    setWorkspaceExpanded(false);
  }, [path, shellBreakpoint, flowDeveloperMode, isDevModeActive]);

  // Fecha gaveta mobile ou overlay compacto com Esc
  useEffect(() => {
    if (!mobileDrawerOpen && !isOverlayExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileDrawerOpen(false);
        setOverlayExpanded(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileDrawerOpen, isOverlayExpanded]);

  // Atalho global ⌘K / Ctrl+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Recolhimento efetivo da sidebar nos 3 estados sem mutar `sidebarCollapsed` em rotas de workspace
  const railCollapsed = isMobileShell
    ? false
    : isCompactShell
      ? !isOverlayExpanded
      : isDesktopWorkspace
        ? !workspaceExpanded
        : sidebarCollapsed;

  // Recuo estrutural 100% sincronizado com a largura real do <aside> (68px ↔ 94px, 256px ↔ 282px)
  const contentPaddingClass = isMobileShell
    ? "pl-0"
    : isCompactShell
      ? "pl-[calc(68px+26px)]"
      : railCollapsed
        ? "pl-[calc(68px+26px)]"
        : "pl-[calc(256px+26px)]";

  const handleSidebarToggle = () => {
    if (isMobileShell) {
      setMobileDrawerOpen((v) => !v);
      return;
    }
    if (isCompactShell) {
      setOverlayExpanded((v) => !v);
      return;
    }
    if (isDesktopWorkspace) {
      setWorkspaceExpanded((v) => !v);
      return;
    }
    toggleSidebar();
  };

  return (
    <div
      data-testid={isDevModeActive ? "app-shell-dev-mode" : "app-shell"}
      data-shell-breakpoint={shellBreakpoint}
      className={cn(
        "bg-vt-canvas",
        isDevModeActive || isFlowEditor ? "h-dvh overflow-hidden" : "min-h-screen",
      )}
    >
      {/* Scrim para gaveta mobile (< 1024px) */}
      {!isDevModeActive && isMobileShell && mobileDrawerOpen && (
        <div
          aria-hidden="true"
          data-testid="mobile-sidebar-scrim"
          onClick={() => setMobileDrawerOpen(false)}
          className="vt-scrim fixed inset-0 z-40 transition-opacity duration-200"
        />
      )}

      {/* Backdrop clicável para fechar overlay temporário em telas compactas (1024px–1439px) sem camada extra de blur */}
      {!isDevModeActive && isOverlayExpanded && (
        <div
          aria-hidden="true"
          data-testid="compact-sidebar-backdrop"
          onClick={() => setOverlayExpanded(false)}
          className="fixed inset-0 z-40 bg-[rgba(34,35,33,0.12)] transition-opacity duration-200"
        />
      )}

      {!isDevModeActive && (
        <FloatingSidebar
          shellBreakpoint={shellBreakpoint}
          collapsed={railCollapsed}
          isOverlayMode={isOverlayExpanded}
          isMobileDrawer={isMobileShell}
          mobileDrawerOpen={mobileDrawerOpen}
          onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
          onCloseOverlay={() => setOverlayExpanded(false)}
          onToggleCollapse={handleSidebarToggle}
          onOverlayHoverChange={(hovering) => {
            if (isCompactShell && !isDevModeActive) {
              setOverlayExpanded(hovering);
            }
          }}
        />
      )}

      <div
        data-testid="app-shell-content"
        className={cn(
          "min-w-0 transition-[padding] duration-300 ease-vt-fluid",
          isDevModeActive
            ? "flex h-dvh w-full flex-col overflow-hidden pl-0"
            : cn(
                isFlowEditor ? "flex h-dvh flex-col overflow-hidden" : "min-h-screen",
                contentPaddingClass,
              ),
        )}
      >
        {!isDevModeActive && (
          <FloatingHeader
            isMobileShell={isMobileShell}
            onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
            onOpenPalette={() => setPaletteOpen(true)}
            sticky={!isFlowEditor}
          />
        )}
        <main
          className={cn(
            isDevModeActive
              ? "flex min-h-0 flex-1 flex-col overflow-hidden p-0"
              : isFlowEditor
                ? "flex min-h-0 flex-1 w-full max-w-none flex-col overflow-hidden px-4 pb-3 pt-3 sm:px-6"
                : isWorkspaceRoute
                  ? "w-full max-w-none px-4 pb-12 pt-4 sm:px-6"
                  : "mx-auto w-full max-w-[1600px] px-4 pb-12 pt-4 sm:px-6",
          )}
        >
          {!isDevModeActive && supportSession?.active && (
            <div
              role="status"
              aria-live="polite"
              data-testid="ceo-support-mode-banner"
              className="vt-surface-opaque mb-3.5 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-card border border-vt-orange-deep/30 bg-vt-orange-mist/70 px-4 py-2.5 text-vt-graphite shadow-vt-xs"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5 text-xs">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-[10px] bg-vt-orange-deep text-vt-on-accent">
                  <ShieldCheck aria-hidden className="size-4" />
                </span>
                <p className="min-w-0 leading-snug">
                  <strong className="font-semibold text-vt-orange-deep">
                    Modo Suporte Executivo
                  </strong>{" "}
                  · <strong className="font-semibold">{supportSession.actor_name}</strong> atuando
                  em <strong className="font-semibold">{supportSession.organization_name}</strong> ·{" "}
                  <span className="text-vt-muted-text">Motivo:</span>{" "}
                  <span className="font-medium text-vt-graphite">{supportSession.reason}</span>
                </p>
              </div>
              <VtButton
                size="sm"
                variant="secondary"
                data-testid="exit-ceo-support-mode-btn"
                disabled={isSwitchingOrganization}
                onClick={() => {
                  void exitCeoSupportMode()
                    .then(() => {
                      toast.success("Modo Suporte Executivo encerrado e registrado na trilha.");
                      void navigate({ to: "/admin" });
                    })
                    .catch((err: Error) => {
                      toast.error(err.message || "Não foi possível encerrar o modo suporte.");
                    });
                }}
              >
                Encerrar modo suporte
              </VtButton>
            </div>
          )}

          {!isDevModeActive && isSwitchingOrganization && (
            <div
              role="status"
              aria-live="polite"
              data-testid="org-switching-banner"
              className="mb-3 flex shrink-0 items-center gap-2 rounded-control border border-vt-border-subtle bg-vt-surface px-4 py-2.5 text-xs font-medium text-vt-muted-text shadow-vt-xs"
            >
              <Loader2
                aria-hidden
                className="size-3.5 animate-spin text-vt-orange-deep motion-reduce:animate-none"
              />
              Sincronizando dados da organização selecionada…
            </div>
          )}

          {!isDevModeActive && activeOrganization?.status === "suspended" && (
            <div
              role="alert"
              data-testid="suspended-org-banner"
              className="vt-surface-opaque mb-4 flex shrink-0 flex-wrap items-start gap-3 rounded-card border border-vt-danger/35 bg-vt-danger-bg/60 px-5 py-3.5 text-vt-graphite shadow-vt-xs"
            >
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-vt-danger-bg text-vt-danger">
                <AlertTriangle aria-hidden className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-brand text-sm font-bold text-vt-danger">
                  Organização suspensa — {activeOrganization.name}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-vt-graphite">
                  As execuções em produção e novos disparos externos encontram-se suspensos para
                  esta organização. Entre em contato com a administração da plataforma ou alterne
                  para outra empresa ativa no seletor lateral.
                  {isMockMode && " (Estado demonstrativo — Modo Protótipo / Mocks Locais.)"}
                </p>
              </div>
            </div>
          )}

          {children}
        </main>
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onOpenCreateWorkflow={() => setCreateWorkflowOpen(true)}
      />
      <CreateWorkflowModal
        open={createWorkflowOpen}
        onOpenChange={setCreateWorkflowOpen}
        onCreated={(created) => {
          void navigate({ to: "/flows/$id", params: { id: created.id } });
        }}
      />
    </div>
  );
}

interface FloatingSidebarProps {
  shellBreakpoint: ShellBreakpoint;
  collapsed: boolean;
  isOverlayMode: boolean;
  isMobileDrawer: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onCloseOverlay: () => void;
  onToggleCollapse: () => void;
  onOverlayHoverChange: (hovering: boolean) => void;
}

function FloatingSidebar({
  shellBreakpoint,
  collapsed: c,
  isOverlayMode,
  isMobileDrawer,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onCloseOverlay,
  onToggleCollapse,
  onOverlayHoverChange,
}: FloatingSidebarProps) {
  const { user } = useSession();
  const activeOrgId = useActiveOrgId();
  const perms = usePermissions();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const visibleSections = getVisibleNavSections(user?.platform_role, perms.permissions);

  const { data: overview } = useQuery({
    queryKey: queryKeys.inbox.overview(activeOrgId, { period: "7d" }),
    queryFn: () => getApiClient().getOperationsOverview({ period: "7d" }),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });
  const { data: runsPage } = useQuery({
    queryKey: queryKeys.runs.list(activeOrgId, { limit: 100 }),
    queryFn: () => getApiClient().listRuns({ limit: 100 }),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });
  const runs = runsPage?.items ?? [];

  const inboxPending = overview?.human_pending.value ?? 0;
  const runsAttention = countPendingAttentionRuns(runs);

  const badgeByRoute: Partial<Record<(typeof NAV_ITEMS)[number]["to"], number>> = {
    "/inbox": inboxPending,
    "/runs": runsAttention,
  };

  if (isMobileDrawer && !mobileDrawerOpen) {
    return null;
  }

  return (
    <aside
      aria-label="Navegação principal"
      data-testid="app-sidebar"
      data-shell-breakpoint={shellBreakpoint}
      data-sidebar-collapsed={c ? "true" : "false"}
      data-sidebar-overlay={isOverlayMode ? "true" : "false"}
      data-sidebar-drawer={isMobileDrawer ? "true" : "false"}
      onMouseEnter={() => onOverlayHoverChange(true)}
      onMouseLeave={() => onOverlayHoverChange(false)}
      className={cn(
        "vt-glass-nav fixed bottom-3.5 left-3.5 top-3.5 flex flex-col rounded-shell p-3 transition-[width,box-shadow,transform] duration-300 ease-vt-fluid",
        isMobileDrawer
          ? "z-50 w-[min(280px,calc(100vw-28px))] shadow-vt-overlay"
          : c
            ? "z-40 w-[68px]"
            : isOverlayMode
              ? "z-50 w-[256px] shadow-vt-overlay"
              : "z-40 w-[256px]",
      )}
    >
      <div className="relative flex h-11 items-center justify-center px-1.5">
        <Link
          to="/inbox"
          aria-label="Vértice — início"
          onClick={() => {
            if (isMobileDrawer) onCloseMobileDrawer();
            if (isOverlayMode) onCloseOverlay();
          }}
          className="flex items-center justify-center"
        >
          {c ? (
            <img src="/brand/vertice-simbolo-fundo-claro.svg" alt="Vértice" className="h-8 w-8" />
          ) : (
            <img
              src="/brand/vertice-horizontal-fundo-claro.svg"
              alt="Vértice"
              className="h-8 w-auto"
            />
          )}
        </Link>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobileDrawer}
            aria-label="Fechar menu de navegação"
            data-testid="mobile-sidebar-close"
            className="absolute right-1 flex size-9 items-center justify-center rounded-control text-vt-muted-text transition-colors hover:bg-vt-surface-hover hover:text-vt-graphite"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* Seletor de Organização (GlassPopover) */}
      <OrgSwitcherPopover collapsed={c} />

      <nav className="vt-scrollbar-subtle mt-4 flex flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden pr-0.5">
        {visibleSections.map((section, sectionIdx) => (
          <div key={section.id} className="flex flex-col gap-1">
            {!c ? (
              <p className="px-2.5 pb-0.5 text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                {section.label}
              </p>
            ) : (
              sectionIdx > 0 && <div className="mx-2 my-1 h-px bg-vt-border-subtle" />
            )}

            {section.items.map((item) => {
              const active = path === item.to || path.startsWith(`${item.to}/`);
              const badgeCount = badgeByRoute[item.to] ?? 0;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => {
                    if (isMobileDrawer) onCloseMobileDrawer();
                    if (isOverlayMode) onCloseOverlay();
                  }}
                  data-testid={`sidebar-nav-${item.to.slice(1)}`}
                  title={
                    c ? (badgeCount > 0 ? `${item.label} (${badgeCount})` : item.label) : undefined
                  }
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-10 items-center rounded-control text-sm font-medium transition-colors duration-150 active:scale-[0.985]",
                    c ? "justify-center" : "gap-2.5 px-2.5",
                    active
                      ? "bg-vt-orange-mist font-semibold text-vt-orange-deep"
                      : "text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite",
                  )}
                >
                  {active && (
                    <span
                      aria-hidden
                      className="absolute -left-3 bottom-2 top-2 w-[3px] rounded-r-full bg-vt-orange-deep"
                    />
                  )}
                  <item.icon aria-hidden className="size-[18px] shrink-0" />
                  <span className={cn("whitespace-nowrap", c && "sr-only")}>{item.label}</span>
                  {badgeCount > 0 && !c && (
                    <span
                      data-testid={`sidebar-badge-${item.to.slice(1)}`}
                      aria-label={`${badgeCount} pendência(s)`}
                      className={cn(
                        "vt-num ml-auto shrink-0 min-w-[22px] rounded-pill px-1.5 py-0.5 text-center text-[11px] font-semibold",
                        active
                          ? "bg-vt-orange-deep text-vt-on-accent"
                          : "border border-vt-border-subtle bg-vt-surface text-vt-graphite",
                      )}
                    >
                      {badgeCount}
                    </span>
                  )}
                  {badgeCount > 0 && c && (
                    <span
                      data-testid={`sidebar-badge-${item.to.slice(1)}`}
                      aria-label={`${badgeCount} pendência(s)`}
                      className="vt-num absolute right-1 top-1 min-w-[16px] rounded-pill bg-vt-orange-deep px-1 text-center text-[10px] font-semibold leading-4 text-vt-on-accent"
                    >
                      {badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {!isMobileDrawer && (
        <div className="flex flex-col border-t border-vt-border-subtle pt-3">
          <button
            type="button"
            data-testid="sidebar-collapse-toggle"
            onClick={onToggleCollapse}
            aria-label={c ? "Expandir barra lateral" : "Recolher barra lateral"}
            className={cn(
              "flex h-10 items-center gap-3 rounded-control text-sm text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite",
              c ? "justify-center" : "px-3",
            )}
          >
            {c ? (
              <PanelLeftOpen className="size-[18px]" />
            ) : (
              <PanelLeftClose className="size-[18px]" />
            )}
            {!c && "Recolher"}
          </button>
        </div>
      )}
    </aside>
  );
}

interface BreadcrumbSegment {
  label: string;
  to?: string;
}

function formatSlugLabel(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function FloatingHeader({
  isMobileShell,
  onOpenMobileDrawer,
  onOpenPalette,
  sticky = true,
}: {
  isMobileShell: boolean;
  onOpenMobileDrawer: () => void;
  onOpenPalette: () => void;
  sticky?: boolean;
}) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const rawPath = useRouterState({ select: (s) => s.location.pathname });
  const path = normalizePathname(rawPath);

  const flowMatch = path.match(/^\/flows\/([^/]+)$/);
  const flowDetailId = flowMatch?.[1] ? decodeURIComponent(flowMatch[1]) : null;
  const agentMatch = path.match(/^\/agents\/([^/]+)$/);
  const agentDetailId = agentMatch?.[1] ? decodeURIComponent(agentMatch[1]) : null;
  const integrationMatch = path.match(/^\/integrations\/([^/]+)$/);
  const integrationSlug = integrationMatch?.[1] ? decodeURIComponent(integrationMatch[1]) : null;

  const { data: workflowDetail } = useQuery({
    queryKey: queryKeys.workflows.detail(activeOrgId, flowDetailId),
    queryFn: () => getApiClient().getWorkflow(flowDetailId!),
    enabled: activeOrgId !== null && Boolean(flowDetailId),
    retry: false,
  });

  const { data: agentDetail } = useQuery({
    queryKey: queryKeys.agents.detail(activeOrgId, agentDetailId),
    queryFn: () => getApiClient().getAgent(agentDetailId!),
    enabled: activeOrgId !== null && Boolean(agentDetailId),
    retry: false,
  });

  const { data: connectorDetail } = useQuery({
    queryKey: queryKeys.integrations.connector(integrationSlug),
    queryFn: () => getApiClient().getConnector(integrationSlug!),
    enabled: Boolean(integrationSlug),
    staleTime: STALE_TIMES.CATALOG,
    retry: false,
  });

  const promoteHeaderHeading = !isEntityTitleRoute(path);

  const breadcrumbs: BreadcrumbSegment[] = (() => {
    if (path === "/dev") {
      return [
        { label: "Painel Executivo Vértice", to: "/admin" },
        { label: "Ferramentas de protótipo" },
      ];
    }

    if (flowDetailId) {
      const cachedList = qc.getQueryData<PaginatedResponse<WorkflowSummary>>(
        queryKeys.workflows.list(activeOrgId, { limit: 24 }),
      );
      const fromList = cachedList?.items.find((w) => w.id === flowDetailId);
      const label =
        workflowDetail?.code ?? fromList?.code ?? formatFriendlyCodeFallback(flowDetailId);
      return [{ label: "Automações", to: "/flows" }, { label }];
    }

    const runMatch = path.match(/^\/runs\/([^/]+)$/);
    if (runMatch && runMatch[1]) {
      return [{ label: "Execuções", to: "/runs" }, { label: decodeURIComponent(runMatch[1]) }];
    }

    if (agentDetailId) {
      const cachedList = qc.getQueryData<AgentEntity[]>(queryKeys.agents.list(activeOrgId));
      const fromList = cachedList?.find((a) => a.id === agentDetailId);
      const label =
        agentDetail?.code ?? fromList?.code ?? formatFriendlyCodeFallback(agentDetailId);
      return [{ label: "Agentes de IA", to: "/agents" }, { label }];
    }

    if (integrationSlug) {
      const cachedList = qc.getQueryData<ConnectorDefinition[]>(queryKeys.integrations.catalog());
      const fromList = cachedList?.find((c) => c.slug === integrationSlug);
      const label = connectorDetail?.name ?? fromList?.name ?? formatSlugLabel(integrationSlug);
      return [{ label: "Integrações", to: "/integrations" }, { label }];
    }

    const matchedSection = NAV_SECTIONS.find((section) =>
      section.items.some((item) => path === item.to || path.startsWith(`${item.to}/`)),
    );
    const current = NAV_ITEMS.find((n) => path === n.to || path.startsWith(`${n.to}/`));
    if (matchedSection && current) {
      return [{ label: matchedSection.label }, { label: current.label }];
    }
    return [{ label: current?.label ?? "Vértice" }];
  })();

  return (
    <div className={cn("z-30 shrink-0 px-4 pt-3.5 sm:px-6", sticky && "sticky top-0")}>
      <header
        data-testid="app-header"
        className="vt-glass-nav flex h-[60px] items-center gap-2.5 rounded-[20px] px-3 sm:gap-3 sm:px-4"
      >
        {isMobileShell && (
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            data-testid="mobile-sidebar-toggle"
            aria-label="Abrir menu de navegação"
            className="flex size-9 shrink-0 items-center justify-center rounded-control border border-vt-border bg-vt-surface/80 text-vt-graphite transition-colors hover:bg-vt-surface"
          >
            <Menu aria-hidden className="size-4" />
          </button>
        )}
        <nav
          aria-label="Navegação estrutural"
          data-testid="header-breadcrumb"
          className="flex min-w-0 items-center gap-1.5 text-sm"
        >
          {breadcrumbs.map((seg, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <span key={`${seg.label}-${idx}`} className="flex min-w-0 items-center gap-1.5">
                {idx > 0 && (
                  <ChevronRight aria-hidden className="size-3.5 shrink-0 text-vt-muted-text" />
                )}
                {seg.to && !isLast ? (
                  <Link
                    to={seg.to}
                    className="truncate font-medium text-vt-muted-text transition-colors hover:text-vt-graphite"
                  >
                    {seg.label}
                  </Link>
                ) : isLast ? (
                  promoteHeaderHeading ? (
                    <h1
                      aria-current="page"
                      data-testid="header-page-title"
                      className="truncate font-brand text-[15px] font-semibold tracking-h3 text-vt-graphite"
                    >
                      {seg.label}
                    </h1>
                  ) : (
                    <span
                      aria-current="page"
                      data-testid="header-page-title"
                      className="truncate font-brand text-[15px] font-semibold tracking-h3 text-vt-graphite"
                    >
                      {seg.label}
                    </span>
                  )
                ) : (
                  <span className="hidden truncate text-xs font-medium text-vt-muted-text sm:inline">
                    {seg.label}
                  </span>
                )}
              </span>
            );
          })}
        </nav>
        {isMockMode && (
          <span
            data-testid="shell-prototype-badge"
            className="hidden items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning xl:inline-flex"
            title="Dados e validações são simulações locais no navegador; nada é homologado pelo servidor."
          >
            <FlaskConical aria-hidden className="size-3.5 shrink-0" />
            <span className="whitespace-nowrap">Modo Protótipo (Mocks Locais)</span>
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenPalette}
            data-testid="command-palette-trigger"
            aria-label="Buscar… (⌘K ou Ctrl+K)"
            className="flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-control border border-vt-border bg-vt-surface/80 px-2 text-sm text-vt-muted-text shadow-vt-xs transition-colors hover:bg-vt-surface sm:w-[190px] sm:justify-start sm:px-3 lg:w-[230px]"
          >
            <Search aria-hidden className="size-4 shrink-0" />
            <span className="hidden flex-1 truncate text-left sm:inline">Buscar…</span>
            <kbd className="hidden items-center gap-0.5 rounded-md border border-vt-border px-1.5 font-mono text-[11px] sm:inline-flex">
              <CommandIcon aria-hidden className="size-3" />K
            </kbd>
          </button>
          <NotificationCenterPopover />
          <UserSessionPopover placement="header" />
        </div>
      </header>
    </div>
  );
}
