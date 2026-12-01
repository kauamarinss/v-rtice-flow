import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Command as CommandIcon, FlaskConical, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { Switch } from "@/components/ui/switch";
import { CreateWorkflowModal } from "@/components/vt/flows/CreateWorkflowModal";
import { CommandPalette } from "./CommandPalette";
import { NAV_ITEMS } from "./nav";
import { PreferencesProvider, usePreferences } from "./preferences";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <PreferencesProvider>
      <ShellInner>{children}</ShellInner>
    </PreferencesProvider>
  );
}

function ShellInner({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { sidebarCollapsed } = usePreferences();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [createWorkflowOpen, setCreateWorkflowOpen] = useState(false);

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

  return (
    <div className="min-h-screen bg-vt-canvas">
      <FloatingSidebar />
      <div
        className={cn(
          "transition-[padding] duration-300 ease-vt-fluid",
          sidebarCollapsed ? "pl-[calc(68px+26px)]" : "pl-[calc(256px+26px)]",
        )}
      >
        <FloatingHeader onOpenPalette={() => setPaletteOpen(true)} />
        <main className="mx-auto max-w-[1440px] px-6 pb-12 pt-6">{children}</main>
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

function FloatingSidebar() {
  const { sidebarCollapsed: c, toggleSidebar, reduceTransparency, setReduceTransparency } = usePreferences();
  const path = useRouterState({ select: (s) => s.location.pathname });

  const { data: overview } = useQuery({
    queryKey: ["overview", "7d"],
    queryFn: () => getApiClient().getOperationsOverview("7d"),
  });
  const { data: runs = [] } = useQuery({
    queryKey: ["runs", "all"],
    queryFn: () => getApiClient().listRuns({}),
  });

  const inboxPending = overview?.human_pending.value ?? 0;
  const runsAttention = runs.filter(
    (r) => r.status === "waiting_approval" || r.status === "requires_reconciliation",
  ).length;

  const badgeByRoute: Partial<Record<(typeof NAV_ITEMS)[number]["to"], number>> = {
    "/inbox": inboxPending,
    "/runs": runsAttention,
  };

  return (
    <aside
      aria-label="Navegação principal"
      className={cn(
        "vt-glass-nav fixed bottom-3.5 left-3.5 top-3.5 z-40 flex flex-col rounded-shell p-3 transition-[width] duration-300 ease-vt-fluid",
        c ? "w-[68px]" : "w-[256px]",
      )}
    >
      <div className="flex h-11 items-center justify-center px-2">
        <Link to="/inbox" aria-label="Vértice — início">
          {c ? (
            <img src="/brand/vertice-simbolo-fundo-claro.svg" alt="Vértice" className="h-8 w-8" />
          ) : (
            <img src="/brand/vertice-horizontal-fundo-claro.svg" alt="Vértice" className="h-8 w-auto" />
          )}
        </Link>
      </div>

      <nav className="mt-5 flex flex-1 flex-col gap-1">
        {NAV_ITEMS.map((item) => {
          const active = path === item.to || path.startsWith(`${item.to}/`);
          const badgeCount = badgeByRoute[item.to] ?? 0;
          return (
            <Link
              key={item.to}
              to={item.to}
              title={c ? (badgeCount > 0 ? `${item.label} (${badgeCount})` : item.label) : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-10 items-center rounded-control text-sm font-medium transition-colors duration-150 active:scale-[0.985]",
                c ? "justify-center" : "gap-2.5 px-2.5",
                active
                  ? "bg-vt-orange-mist font-semibold text-vt-orange-deep"
                  : "text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite",
              )}
            >
              {active && <span aria-hidden className="absolute -left-3 bottom-2 top-2 w-[3px] rounded-r-full bg-vt-orange-deep" />}
              <item.icon aria-hidden className="size-[18px] shrink-0" />
              {!c && <span className="whitespace-nowrap">{item.label}</span>}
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
      </nav>

      <div className="flex flex-col gap-2 border-t border-vt-border-subtle pt-3">
        {!c && (
          <label className="flex items-center justify-between gap-2 px-2 text-[13px] text-vt-muted-text">
            Reduzir transparência
            <Switch
              data-testid="sidebar-reduce-transparency-switch"
              checked={reduceTransparency}
              onCheckedChange={setReduceTransparency}
              aria-label="Reduzir transparência"
            />
          </label>
        )}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={c ? "Expandir barra lateral" : "Recolher barra lateral"}
          className={cn(
            "flex h-10 items-center gap-3 rounded-control text-sm text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite",
            c ? "justify-center" : "px-3",
          )}
        >
          {c ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
          {!c && "Recolher"}
        </button>
      </div>
    </aside>
  );
}

function FloatingHeader({ onOpenPalette }: { onOpenPalette: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const current = NAV_ITEMS.find((n) => path === n.to || path.startsWith(`${n.to}/`));
  return (
    <div className="sticky top-0 z-30 px-6 pt-3.5">
      <header className="vt-glass-nav flex h-[60px] items-center gap-3 rounded-[20px] px-4">
        <p className="font-brand text-[15px] font-semibold tracking-h3 text-vt-graphite">{current?.label ?? "Vértice"}</p>
        {isMockMode && (
          <span
            className="inline-flex items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning"
            title="Dados e validações são simulações locais no navegador; nada é homologado pelo servidor."
          >
            <FlaskConical aria-hidden className="size-3.5" /> Modo Protótipo (Mocks Locais)
          </span>
        )}
        <button
          type="button"
          onClick={onOpenPalette}
          data-testid="command-palette-trigger"
          aria-label="Buscar… (⌘K ou Ctrl+K)"
          className="ml-auto flex h-9 w-full max-w-[280px] items-center gap-2 rounded-control border border-vt-border bg-vt-surface/70 px-3 text-sm text-vt-muted-text transition-colors hover:bg-vt-surface"
        >
          <Search aria-hidden className="size-4" />
          <span className="flex-1 text-left">Buscar…</span>
          <kbd className="inline-flex items-center gap-0.5 rounded-md border border-vt-border px-1.5 font-mono text-[11px]">
            <CommandIcon aria-hidden className="size-3" />K
          </kbd>
        </button>
      </header>
    </div>
  );
}
