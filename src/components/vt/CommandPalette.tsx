import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  Bot,
  Building2,
  CornerDownLeft,
  Cpu,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  LayoutTemplate,
  Link2,
  Lock,
  Network,
  PlusCircle,
  Search,
  User,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { StatusBadge } from "@/components/vt/StatusBadge";
import {
  AGENT_ROLE_KIND_LABELS,
  AI_PROVIDER_KIND_LABELS,
  VARIABLE_ENVIRONMENT_LABELS,
} from "@/lib/ai";
import { resolveDepartmentLabel } from "@/lib/format";
import { MEMBER_STATUS_LABELS } from "@/lib/team";
import { TEMPLATE_KIND_LABELS, TEMPLATE_SEGMENT_LABELS } from "@/lib/templates";
import {
  CONNECTOR_AVAILABILITY_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  getConnectorIcon,
} from "@/lib/integrations";
import { ORGANIZATION_SEGMENT_LABELS, ORGANIZATION_STATUS_LABELS } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { NAV_ITEMS, getVisibleNavItems } from "./nav";
import { usePermissions } from "./permissions";
import { usePreferences } from "./preferences";
import { useActiveOrgId, useOptionalSession } from "./session";
import type {
  AgentStatus,
  AiProviderStatus,
  ConnectionStatus,
  ConnectorAvailability,
  OrganizationMember,
  OrganizationSummary,
  RunSummary,
  VariableEnvironment,
  WorkflowSummary,
} from "@/types/verticeApi";

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenCreateWorkflow: () => void;
}

type PaletteGroupId =
  | "navigation"
  | "workflows"
  | "agents"
  | "templates"
  | "runs"
  | "ai_providers"
  | "variables"
  | "connections"
  | "connectors"
  | "members"
  | "departments"
  | "actions"
  | "organizations";

interface PaletteItem {
  id: string;
  group: PaletteGroupId;
  title: string;
  subtitle?: string;
  monoCode?: string;
  departmentLabel?: string;
  workflowStatus?: WorkflowSummary["status"];
  agentStatus?: AgentStatus;
  runStatus?: RunSummary["status"];
  connectorAvailability?: ConnectorAvailability;
  connectionStatus?: ConnectionStatus;
  aiProviderStatus?: AiProviderStatus;
  variableEnvironment?: VariableEnvironment;
  brandKey?: string;
  brandName?: string;
  icon: LucideIcon;
  keywords: string;
  actionBadge?: string;
  onSelect: () => void;
}

interface PaletteGroup {
  id: PaletteGroupId;
  heading: string;
  items: PaletteItem[];
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function matchesTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const normalized = normalizeSearch(haystack);
  return tokens.every((token) => normalized.includes(token));
}

const NAV_SUBTITLES: Record<(typeof NAV_ITEMS)[number]["to"], string> = {
  "/inbox": "Fila de aprovações, quarentena e reconciliação",
  "/flows": "Biblioteca de automações híbridas",
  "/runs": "Histórico operacional e trilha auditável",
  "/agents": "Estúdio de agentes especialistas, coordenadores e playground",
  "/templates": "Biblioteca multi-segmento de workflows e agentes prontos",
  "/integrations": "Catálogo de conectores e contas conectadas",
  "/ai-providers": "Central BYOK de provedores, modelos e política de fallback",
  "/variables": "Cofre de variáveis compartilhadas e segredos por ambiente",
  "/team": "Colaboradores, departamentos dinâmicos, equipes, RBAC e SoD",
  "/billing": "Telemetria de uso, cotas contratadas, IA técnica e revisão de capacidade",
  "/settings": "Meu perfil, notificações, segurança da organização e janelas de congelamento",
  "/admin": "Painel Executivo Vértice — empresas clientes, cotas, conectores e suporte",
};

const COMMAND_PALETTE_SEARCH_DEBOUNCE_MS = 300;
const EMPTY_ORGANIZATIONS: readonly OrganizationSummary[] = [];
const EMPTY_WORKFLOWS: readonly WorkflowSummary[] = [];
const EMPTY_RUNS: readonly RunSummary[] = [];
const EMPTY_MEMBERS: readonly OrganizationMember[] = [];

export function CommandPalette({ open, onOpenChange, onOpenCreateWorkflow }: CommandPaletteProps) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { reduceTransparency, setReduceTransparency } = usePreferences();
  const session = useOptionalSession();
  const perms = usePermissions();
  const activeOrgId = useActiveOrgId();
  const availableOrganizations = session?.availableOrganizations ?? EMPTY_ORGANIZATIONS;

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  useEffect(() => {
    if (!open) {
      setDebouncedQuery("");
      return;
    }
    const trimmed = query.trim();
    if (trimmed === "") {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, COMMAND_PALETTE_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  const trimmedQuery = query.trim();
  const isDebouncing = open && trimmedQuery !== debouncedQuery;
  const remoteSearch = debouncedQuery || undefined;

  const { data: workflowsPage, isLoading: isLoadingWorkflows } = useQuery({
    queryKey: queryKeys.workflows.list(activeOrgId, { search: remoteSearch, limit: 10 }),
    queryFn: () =>
      getApiClient().listWorkflows({
        ...(remoteSearch ? { search: remoteSearch } : {}),
        limit: 10,
      }),
    enabled: open && activeOrgId !== null,
  });
  const workflows = workflowsPage?.items ?? EMPTY_WORKFLOWS;

  const { data: runsPage, isLoading: isLoadingRuns } = useQuery({
    queryKey: queryKeys.runs.list(activeOrgId, { search: remoteSearch, limit: 10 }),
    queryFn: () =>
      getApiClient().listRuns({
        ...(remoteSearch ? { search: remoteSearch } : {}),
        limit: 10,
      }),
    staleTime: STALE_TIMES.OPERATIONAL,
    enabled: open && activeOrgId !== null,
  });
  const runs = runsPage?.items ?? EMPTY_RUNS;

  const { data: connectors = [] } = useQuery({
    queryKey: queryKeys.integrations.catalog(),
    queryFn: () => getApiClient().listConnectors(),
    staleTime: STALE_TIMES.CATALOG,
    enabled: open,
  });

  const { data: connections = [] } = useQuery({
    queryKey: queryKeys.integrations.connections(activeOrgId),
    queryFn: () => getApiClient().listConnections(),
    enabled: open && activeOrgId !== null,
  });

  const { data: aiProviders = [] } = useQuery({
    queryKey: queryKeys.aiProviders.list(activeOrgId),
    queryFn: () => getApiClient().listAiProviders(),
    enabled: open && activeOrgId !== null,
  });

  const { data: variables = [] } = useQuery({
    queryKey: queryKeys.variables.list(activeOrgId),
    queryFn: () => getApiClient().listVariables(),
    enabled: open && activeOrgId !== null,
  });

  const { data: agents = [] } = useQuery({
    queryKey: queryKeys.agents.list(activeOrgId),
    queryFn: () => getApiClient().listAgents(),
    enabled: open && activeOrgId !== null,
  });

  const { data: membersPage, isLoading: isLoadingMembers } = useQuery({
    queryKey: queryKeys.team.members(activeOrgId, { search: remoteSearch }),
    queryFn: () => getApiClient().listMembers(remoteSearch ? { search: remoteSearch } : undefined),
    enabled: open && activeOrgId !== null,
  });
  const members = membersPage?.items ?? EMPTY_MEMBERS;

  const { data: departments = [] } = useQuery({
    queryKey: queryKeys.team.departments(activeOrgId),
    queryFn: () => getApiClient().listDepartments(),
    enabled: open && activeOrgId !== null,
  });

  const { data: templates = [] } = useQuery({
    queryKey: queryKeys.templates.list(activeOrgId),
    queryFn: () => getApiClient().listTemplates(),
    staleTime: STALE_TIMES.CATALOG,
    enabled: open && activeOrgId !== null,
  });

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setDebouncedQuery("");
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const groups = useMemo<PaletteGroup[]>(() => {
    const tokens = normalizeSearch(query)
      .split(/\s+/)
      .filter((t) => t.length > 0);

    const runAction = (fn: () => void) => {
      onOpenChange(false);
      fn();
    };

    const visibleNavItems = getVisibleNavItems(session?.user?.platform_role, perms.permissions);
    const navItems: PaletteItem[] = visibleNavItems
      .map((item): PaletteItem => ({
        id: `nav-${item.to}`,
        group: "navigation",
        title: item.label,
        subtitle: NAV_SUBTITLES[item.to],
        monoCode: item.to,
        icon: item.icon,
        keywords: `${item.label} ${item.to} ${NAV_SUBTITLES[item.to]}`,
        onSelect: () => runAction(() => void navigate({ to: item.to })),
      }))
      .filter((it) => matchesTokens(it.keywords, tokens));

    const workflowItems: PaletteItem[] = isDebouncing
      ? []
      : workflows.map((wf): PaletteItem => {
          const deptLabel = resolveDepartmentLabel(wf.department, departments);
          return {
            id: `wf-${wf.id}`,
            group: "workflows",
            title: wf.name,
            subtitle: wf.owner,
            monoCode: wf.code,
            departmentLabel: deptLabel,
            workflowStatus: wf.status,
            icon: Workflow,
            keywords: `${wf.code} ${wf.name} ${deptLabel} ${wf.department} ${wf.owner} ${wf.description}`,
            onSelect: () =>
              runAction(() => void navigate({ to: "/flows/$id", params: { id: wf.id } })),
          };
        });

    const runItems: PaletteItem[] = isDebouncing
      ? []
      : runs.map((run): PaletteItem => ({
          id: `run-${run.id}`,
          group: "runs",
          title: run.reference,
          subtitle: `${run.workflow_code} · ${run.workflow_name}`,
          monoCode: run.id,
          runStatus: run.status,
          icon: Activity,
          keywords: `${run.id} ${run.workflow_code} ${run.workflow_name} ${run.reference} ${run.pending_summary ?? ""}`,
          onSelect: () =>
            runAction(() => void navigate({ to: "/runs/$id", params: { id: run.id } })),
        }));

    const allActionItems: PaletteItem[] = [
      {
        id: "action-reduce-transparency",
        group: "actions",
        title: "Alternar “Reduzir transparência”",
        subtitle: reduceTransparency
          ? "Atualmente ativado — voltar para Liquid Glass seletivo"
          : "Atualmente desativado — converter vidro fosco em branco sólido",
        actionBadge: reduceTransparency ? "Ativado" : "Desativado",
        icon: reduceTransparency ? Eye : EyeOff,
        keywords:
          "reduzir transparencia acessibilidade visual vidro fosco liquid glass solido contraste tema",
        onSelect: () =>
          runAction(() => {
            const next = !reduceTransparency;
            setReduceTransparency(next);
            toast.success(
              next
                ? "Reduzir transparência ativado — superfícies sólidas aplicadas."
                : "Reduzir transparência desativado — Liquid Glass seletivo restaurado.",
            );
          }),
      },
      ...(perms.can("workflows.edit")
        ? [
            {
              id: "action-new-workflow",
              group: "actions" as const,
              title: "Nova automação",
              subtitle: "Iniciar com o Assistente Vértice ou instanciar um template",
              actionBadge: "Criar",
              icon: PlusCircle,
              keywords:
                "nova automacao criar fluxo assistente template 3-way match anti-ruptura curva a",
              onSelect: () => runAction(onOpenCreateWorkflow),
            },
          ]
        : []),
    ];
    const actionItems: PaletteItem[] = allActionItems.filter((it) =>
      matchesTokens(it.keywords, tokens),
    );

    const orgItems: PaletteItem[] = availableOrganizations
      .map((org): PaletteItem => {
        const isCurrent = org.id === activeOrgId;
        const segmentLabel = ORGANIZATION_SEGMENT_LABELS[org.segment];
        const statusLabel = ORGANIZATION_STATUS_LABELS[org.status];
        return {
          id: `org-${org.id}`,
          group: "organizations",
          title: org.name,
          subtitle: `${segmentLabel} · ${statusLabel} · CNPJ ${org.cnpj}`,
          actionBadge: isCurrent ? "Ativa" : "Trocar",
          icon: Building2,
          keywords: `trocar organizacao empresa tenant ${org.name} ${org.slug} ${segmentLabel} ${statusLabel} ${org.cnpj}`,
          onSelect: () =>
            runAction(() => {
              if (!session || isCurrent) return;
              void session.switchOrganization(org.id).then(() => {
                if (pathname.startsWith("/flows/") && pathname !== "/flows/") {
                  void navigate({ to: "/flows" });
                } else if (pathname.startsWith("/runs/") && pathname !== "/runs/") {
                  void navigate({ to: "/runs" });
                } else if (pathname.startsWith("/agents/") && pathname !== "/agents/") {
                  void navigate({ to: "/agents" });
                }
                toast.success(`Organização ativa alterada para ${org.name}.`);
              });
            }),
        };
      })
      .filter((it) => matchesTokens(it.keywords, tokens));

    const connectorBySlug = new Map(connectors.map((c) => [c.slug, c]));

    const connectionItems: PaletteItem[] = connections
      .map((conn): PaletteItem => {
        const def = connectorBySlug.get(conn.connector_slug);
        const catLabel = def ? CONNECTOR_CATEGORY_LABELS[def.category] : "";
        return {
          id: `conn-${conn.id}`,
          group: "connections",
          title: conn.account_label,
          subtitle: `${def?.name ?? conn.connector_slug} · ${conn.masked_credential_preview}`,
          connectionStatus: conn.status,
          brandKey: conn.connector_slug,
          brandName: def?.name ?? conn.connector_slug,
          icon: def ? getConnectorIcon(def.icon_key) : Link2,
          keywords: `conexao conta integracao ${conn.account_label} ${conn.connector_slug} ${def?.name ?? ""} ${catLabel} ${conn.environment}`,
          onSelect: () =>
            runAction(
              () =>
                void navigate({
                  to: "/integrations/$slug",
                  params: { slug: conn.connector_slug },
                }),
            ),
        };
      })
      .filter((it) => matchesTokens(it.keywords, tokens));

    const connectorItems: PaletteItem[] = connectors
      .map((connector): PaletteItem => {
        const catLabel = CONNECTOR_CATEGORY_LABELS[connector.category];
        const availLabel = CONNECTOR_AVAILABILITY_LABELS[connector.availability];
        const capKeywords = connector.capabilities
          .map((cap) => `${cap.label} ${cap.key}`)
          .join(" ");
        return {
          id: `connector-${connector.slug}`,
          group: "connectors",
          title: connector.name,
          subtitle: `${catLabel} · ${connector.short_description}`,
          connectorAvailability: connector.availability,
          brandKey: connector.slug,
          brandName: connector.name,
          icon: getConnectorIcon(connector.icon_key),
          keywords: `integracao conector ${connector.name} ${connector.slug} ${catLabel} ${availLabel} ${connector.short_description} ${capKeywords}`,
          onSelect: () =>
            runAction(
              () =>
                void navigate({
                  to: "/integrations/$slug",
                  params: { slug: connector.slug },
                }),
            ),
        };
      })
      .filter((it) => matchesTokens(it.keywords, tokens))
      .slice(0, tokens.length === 0 ? 6 : 12);

    const aiProviderItems: PaletteItem[] = aiProviders
      .map((provider): PaletteItem => {
        const modelNames = provider.available_models.map((m) => `${m.id} ${m.label}`).join(" ");
        return {
          id: `ai-provider-${provider.id}`,
          group: "ai_providers",
          title: provider.display_name,
          subtitle: `Modelo padrão: ${provider.default_model_id}${provider.is_default_provider ? " · Padrão da organização" : ""}`,
          aiProviderStatus: provider.status,
          brandKey: provider.kind,
          brandName: provider.display_name,
          icon: Cpu,
          keywords: `provedor ia byok modelo ${provider.display_name} ${provider.kind} ${AI_PROVIDER_KIND_LABELS[provider.kind]} ${provider.default_model_id} ${modelNames}`,
          onSelect: () => runAction(() => void navigate({ to: "/ai-providers" })),
        };
      })
      .filter((it) => matchesTokens(it.keywords, tokens));

    const variableItems: PaletteItem[] = variables
      .map((variable): PaletteItem => {
        const envLabel = VARIABLE_ENVIRONMENT_LABELS[variable.environment];
        return {
          id: `variable-${variable.id}`,
          group: "variables",
          title: variable.key,
          subtitle:
            variable.description ||
            `${variable.is_secret ? "Segredo protegido" : variable.value_preview} · ${envLabel}`,
          monoCode: `{{env.${variable.key}}}`,
          variableEnvironment: variable.environment,
          ...(variable.is_secret ? { actionBadge: "Segredo" } : {}),
          icon: variable.is_secret ? Lock : KeyRound,
          keywords: `variavel segredo env cofre ${variable.key} ${variable.description} ${envLabel} ${variable.is_secret ? "segredo secret" : variable.value_preview}`,
          onSelect: () => runAction(() => void navigate({ to: "/variables" })),
        };
      })
      .filter((it) => matchesTokens(it.keywords, tokens));

    const agentItems: PaletteItem[] = agents
      .filter((a) => a.status !== "archived")
      .map((agent): PaletteItem => {
        const roleLabel = AGENT_ROLE_KIND_LABELS[agent.role_kind];
        return {
          id: `agent-${agent.id}`,
          group: "agents",
          title: agent.name,
          subtitle: `${roleLabel} · ${agent.department_label} · ${agent.tool_bindings.length} ferramenta(s)`,
          monoCode: agent.code,
          agentStatus: agent.status,
          actionBadge: roleLabel,
          icon: agent.role_kind === "coordinator" ? Network : Bot,
          keywords: `agente ia estudio playground ${agent.code} ${agent.name} ${roleLabel} ${agent.department_label} ${agent.description}`,
          onSelect: () =>
            runAction(() => void navigate({ to: "/agents/$id", params: { id: agent.id } })),
        };
      })
      .filter((it) => matchesTokens(it.keywords, tokens));

    const memberItems: PaletteItem[] = isDebouncing
      ? []
      : members.map((member): PaletteItem => ({
          id: `member-${member.id}`,
          group: "members",
          title: member.name,
          subtitle: `${member.role_name} · ${member.email}`,
          actionBadge: MEMBER_STATUS_LABELS[member.status],
          icon: User,
          keywords: `colaborador membro equipe rbac ${member.name} ${member.email} ${member.role_name} ${MEMBER_STATUS_LABELS[member.status]}`,
          onSelect: () => runAction(() => void navigate({ to: "/team" })),
        }));

    const departmentItems: PaletteItem[] = departments
      .map((dept): PaletteItem => ({
        id: `dept-${dept.id}`,
        group: "departments",
        title: dept.name,
        subtitle: `Departamento organizacional · slug ${dept.slug}`,
        monoCode: dept.slug,
        icon: Building2,
        keywords: `departamento area equipe ${dept.name} ${dept.slug}`,
        onSelect: () => runAction(() => void navigate({ to: "/team" })),
      }))
      .filter((it) => matchesTokens(it.keywords, tokens));

    const templateItems: PaletteItem[] = templates
      .map((tpl): PaletteItem => {
        const segLabel = TEMPLATE_SEGMENT_LABELS[tpl.segment];
        const kindLabel = TEMPLATE_KIND_LABELS[tpl.kind];
        return {
          id: `template-${tpl.id}`,
          group: "templates",
          title: tpl.name,
          subtitle: `${kindLabel} · ${segLabel} · ~${tpl.estimated_setup_minutes} min`,
          actionBadge: segLabel,
          icon: tpl.kind === "agent" ? Bot : LayoutTemplate,
          keywords: `template biblioteca modelo ${tpl.name} ${tpl.short_description} ${segLabel} ${kindLabel} ${tpl.required_connector_slugs.join(" ")}`,
          onSelect: () => runAction(() => void navigate({ to: "/templates" })),
        };
      })
      .filter((it) => matchesTokens(it.keywords, tokens))
      .slice(0, tokens.length === 0 ? 4 : 12);

    const allGroups: PaletteGroup[] = [
      { id: "navigation", heading: "Navegação rápida", items: navItems },
      {
        id: "workflows",
        heading: "Automações",
        items: perms.can("workflows.view") ? workflowItems : [],
      },
      {
        id: "agents",
        heading: "Agentes de IA",
        items: perms.can("agents.manage") ? agentItems : [],
      },
      {
        id: "templates",
        heading: "Templates corporativos",
        items: perms.canAny(["workflows.edit", "agents.manage"]) ? templateItems : [],
      },
      { id: "runs", heading: "Execuções", items: perms.can("runs.view") ? runItems : [] },
      {
        id: "ai_providers",
        heading: "Provedores de IA (BYOK)",
        items: perms.can("ai_providers.manage") ? aiProviderItems : [],
      },
      {
        id: "variables",
        heading: "Variáveis e segredos",
        items: perms.canAny(["settings.manage", "integrations.manage"]) ? variableItems : [],
      },
      {
        id: "connections",
        heading: "Conexões da organização",
        items: perms.can("integrations.manage") ? connectionItems : [],
      },
      {
        id: "connectors",
        heading: "Integrações & Conectores",
        items: perms.can("integrations.manage") ? connectorItems : [],
      },
      {
        id: "members",
        heading: "Colaboradores & Equipe",
        items: perms.can("team.manage") ? memberItems : [],
      },
      {
        id: "departments",
        heading: "Departamentos",
        items: perms.can("team.manage") ? departmentItems : [],
      },
      { id: "actions", heading: "Ações rápidas", items: actionItems },
      { id: "organizations", heading: "Trocar organização", items: orgItems },
    ];

    return allGroups.filter((g) => g.items.length > 0);
  }, [
    query,
    isDebouncing,
    workflows,
    agents,
    runs,
    connectors,
    connections,
    aiProviders,
    variables,
    members,
    departments,
    templates,
    reduceTransparency,
    setReduceTransparency,
    availableOrganizations,
    activeOrgId,
    session,
    perms,
    pathname,
    navigate,
    onOpenChange,
    onOpenCreateWorkflow,
  ]);

  const flatItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (flatItems.length === 0) {
      if (activeIndex !== 0) setActiveIndex(0);
      return;
    }
    if (activeIndex >= flatItems.length) {
      setActiveIndex(flatItems.length - 1);
    }
  }, [flatItems.length, activeIndex]);

  const activeItem = flatItems[activeIndex];

  useEffect(() => {
    if (!open || !activeItem) return;
    const el = itemRefs.current.get(activeItem.id);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeItem]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      if (flatItems.length > 0) setActiveIndex(flatItems.length - 1);
      return;
    }
    if (e.key === "Enter") {
      if (activeItem) {
        e.preventDefault();
        activeItem.onSelect();
      }
    }
  };

  let runningIndex = 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          data-testid="command-palette-scrim"
          className="vt-scrim vt-scrim-motion fixed inset-0 z-50"
        />
        <Dialog.Content
          aria-describedby="vt-command-palette-desc"
          data-testid="command-palette-dialog"
          className="vt-glass-popover vt-modal-panel fixed left-1/2 top-[14vh] z-50 flex max-h-[min(560px,72vh)] w-[min(640px,calc(100vw-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-[22px] p-0 text-vt-graphite outline-none"
        >
          <Dialog.Title className="sr-only">Busca rápida global</Dialog.Title>
          <Dialog.Description id="vt-command-palette-desc" className="sr-only">
            Navegue por telas, filtre automações por código, nome ou departamento, encontre
            execuções ou execute ações rápidas.
          </Dialog.Description>

          {/* Barra de busca */}
          <div className="flex items-center gap-2.5 border-b border-vt-border-subtle px-4">
            <Search aria-hidden className="size-4 shrink-0 text-vt-muted-text" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded={open}
              aria-controls="vt-command-palette-list"
              aria-activedescendant={activeItem ? `vt-cmd-item-${activeItem.id}` : undefined}
              aria-autocomplete="list"
              aria-label="Buscar navegação, automações, execuções e ações"
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Buscar telas, automações (AUTO-01), execuções (run_1040), NFe ou ações…"
              className="h-[52px] w-full bg-transparent text-sm text-vt-graphite outline-none placeholder:text-vt-muted-text focus-visible:shadow-none focus-visible:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Limpar busca rápida"
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
            <kbd className="hidden shrink-0 rounded-md border border-vt-border bg-vt-surface/80 px-1.5 py-0.5 font-mono text-[11px] text-vt-muted-text sm:inline-block">
              Esc
            </kbd>
          </div>

          {/* Lista agrupada */}
          <div
            id="vt-command-palette-list"
            role="listbox"
            aria-label="Resultados da busca rápida"
            className="flex-1 overflow-y-auto p-2"
          >
            {groups.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-vt-graphite">Nenhum resultado encontrado</p>
                <p className="mt-1 text-xs text-vt-muted-text">
                  Tente buscar por código (ex.: AUTO-01), execução (run_1040), departamento ou
                  fornecedor.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {groups.map((group) => {
                  const headingId = `vt-cmd-group-${group.id}`;
                  return (
                    <div key={group.id} role="group" aria-labelledby={headingId}>
                      <p
                        id={headingId}
                        className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text"
                      >
                        {group.heading}
                      </p>
                      <div className="space-y-0.5">
                        {group.items.map((item) => {
                          const flatIdx = runningIndex;
                          runningIndex += 1;
                          const isActive = flatIdx === activeIndex;
                          const Icon = item.icon;
                          return (
                            <button
                              key={item.id}
                              id={`vt-cmd-item-${item.id}`}
                              ref={(node) => {
                                if (node) itemRefs.current.set(item.id, node);
                                else itemRefs.current.delete(item.id);
                              }}
                              type="button"
                              role="option"
                              tabIndex={-1}
                              aria-selected={isActive}
                              data-selected={isActive ? "true" : "false"}
                              data-testid={`command-item-${item.id}`}
                              onMouseEnter={() => setActiveIndex(flatIdx)}
                              onClick={item.onSelect}
                              className={cn(
                                "flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm transition-colors duration-100",
                                isActive
                                  ? "bg-vt-orange-mist text-vt-orange-deep ring-1 ring-vt-orange-deep/20"
                                  : "text-vt-graphite hover:bg-vt-surface-hover/80",
                              )}
                            >
                              {item.brandKey ? (
                                <ProviderLogo
                                  brandKey={item.brandKey}
                                  name={item.brandName ?? item.title}
                                  size="sm"
                                  fallbackIcon={Icon}
                                />
                              ) : (
                                <span
                                  className={cn(
                                    "flex size-8 shrink-0 items-center justify-center rounded-[10px]",
                                    isActive
                                      ? "bg-vt-surface text-vt-orange-deep shadow-vt-xs"
                                      : "bg-vt-surface-hover text-vt-muted-text",
                                  )}
                                >
                                  <Icon aria-hidden className="size-4" />
                                </span>
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  {item.monoCode && item.group !== "navigation" && (
                                    <span
                                      className={cn(
                                        "shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold",
                                        isActive
                                          ? "bg-vt-surface text-vt-orange-deep"
                                          : "bg-vt-surface-subtle text-vt-graphite border border-vt-border-subtle",
                                      )}
                                    >
                                      {item.monoCode}
                                    </span>
                                  )}
                                  <span className="truncate font-medium">{item.title}</span>
                                </div>
                                {item.subtitle && (
                                  <p
                                    className={cn(
                                      "mt-0.5 truncate text-xs",
                                      isActive ? "text-vt-orange-deep/80" : "text-vt-muted-text",
                                    )}
                                  >
                                    {item.subtitle}
                                  </p>
                                )}
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {item.departmentLabel && (
                                  <span className="hidden rounded-pill border border-vt-border-subtle bg-vt-surface px-2 py-0.5 text-[11px] font-medium text-vt-muted-text sm:inline-block">
                                    {item.departmentLabel}
                                  </span>
                                )}
                                {item.workflowStatus && (
                                  <StatusBadge
                                    kind="workflow"
                                    value={item.workflowStatus}
                                    className="px-2 text-[11px]"
                                  />
                                )}
                                {item.agentStatus && (
                                  <StatusBadge
                                    kind="agent_status"
                                    value={item.agentStatus}
                                    className="px-2 text-[11px]"
                                  />
                                )}
                                {item.runStatus && (
                                  <StatusBadge
                                    kind="run"
                                    value={item.runStatus}
                                    className="px-2 text-[11px]"
                                  />
                                )}
                                {item.connectionStatus && (
                                  <StatusBadge
                                    kind="connection_status"
                                    value={item.connectionStatus}
                                    className="px-2 text-[11px]"
                                  />
                                )}
                                {item.connectorAvailability && (
                                  <StatusBadge
                                    kind="connector_availability"
                                    value={item.connectorAvailability}
                                    className="px-2 text-[11px]"
                                  />
                                )}
                                {item.aiProviderStatus && (
                                  <StatusBadge
                                    kind="ai_provider_status"
                                    value={item.aiProviderStatus}
                                    className="px-2 text-[11px]"
                                  />
                                )}
                                {item.variableEnvironment && (
                                  <StatusBadge
                                    kind="variable_environment"
                                    value={item.variableEnvironment}
                                    className="px-2 text-[11px]"
                                  />
                                )}
                                {item.actionBadge && (
                                  <span
                                    className={cn(
                                      "rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                                      isActive
                                        ? "bg-vt-orange-deep text-vt-on-accent"
                                        : "bg-vt-surface-hover text-vt-muted-text",
                                    )}
                                  >
                                    {item.actionBadge}
                                  </span>
                                )}
                                {item.group === "navigation" && item.monoCode && (
                                  <span
                                    className={cn(
                                      "hidden font-mono text-[11px] sm:inline-block",
                                      isActive ? "text-vt-orange-deep" : "text-vt-muted-text",
                                    )}
                                  >
                                    {item.monoCode}
                                  </span>
                                )}
                                {isActive && (
                                  <ArrowRight
                                    aria-hidden
                                    className="size-3.5 shrink-0 text-vt-orange-deep"
                                  />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Rodapé de atalhos e estado */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle px-4 py-2.5 text-[11px] text-vt-muted-text">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-vt-border bg-vt-surface px-1 py-0.5 font-mono text-[10px]">
                  ↑↓
                </kbd>
                Navegar
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="inline-flex items-center rounded border border-vt-border bg-vt-surface px-1 py-0.5 font-mono text-[10px]">
                  <CornerDownLeft aria-hidden className="size-2.5" />
                </kbd>
                Selecionar
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-vt-border bg-vt-surface px-1 py-0.5 font-mono text-[10px]">
                  Esc
                </kbd>
                Fechar
              </span>
            </div>

            <div className="flex items-center gap-2">
              {(isDebouncing || isLoadingWorkflows || isLoadingRuns || isLoadingMembers) && (
                <span>Sincronizando…</span>
              )}
              <span className="vt-num font-medium">
                {flatItems.length} {flatItems.length === 1 ? "item" : "itens"}
              </span>
              {isMockMode && (
                <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                  <FlaskConical aria-hidden className="size-2.5" />
                  Mocks Locais
                </span>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
