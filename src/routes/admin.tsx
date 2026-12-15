import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Activity,
  ArrowLeft,
  Bot,
  Building2,
  FlaskConical,
  LifeBuoy,
  Lock,
  Plug,
  Plus,
  Scale,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { AdminOrganizationsTable } from "@/components/vt/admin/AdminOrganizationsTable";
import { CreateOrganizationModal } from "@/components/vt/admin/CreateOrganizationModal";
import { EditOrgLimitsModal } from "@/components/vt/admin/EditOrgLimitsModal";
import { GlobalConnectorsManager } from "@/components/vt/admin/GlobalConnectorsManager";
import { PlatformHealthView } from "@/components/vt/admin/PlatformHealthView";
import { SupportTicketsView } from "@/components/vt/admin/SupportTicketsView";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { useSession } from "@/components/vt/session";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { formatCentsBRL } from "@/lib/format";
import { PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { GlobalReconciliationSummary, OrganizationSummary } from "@/types/verticeApi";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Painel Executivo Vértice — Vértice" },
      {
        name: "description",
        content:
          "Gestão executiva multi-tenant de organizações clientes, planos, limites mensais, catálogo global de conectores e monitoramento operacional.",
      },
      { property: "og:title", content: "Painel Executivo Vértice — Vértice" },
      {
        property: "og:description",
        content:
          "Painel Executivo da plataforma Vértice para onboarding de empresas clientes, governança de cotas e suporte cross-tenant.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SuperAdminRoute,
});

function SuperAdminRoute() {
  return <SuperAdminPage />;
}

type AdminTab = "organizations" | "connectors" | "health" | "support";

const nf = new Intl.NumberFormat("pt-BR");

export function SuperAdminPage() {
  const navigate = useNavigate();
  const { user, activeOrgId, switchOrganization, enterCeoSupportMode } = useSession();
  const [activeTab, setActiveTab] = useState<AdminTab>("organizations");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<OrganizationSummary | null>(null);

  const isExecutiveCeo = user?.platform_role === "super_admin";

  const {
    data: overview,
    isLoading: loadingOverview,
    isError: isErrorOverview,
    error: errorOverview,
    refetch: refetchOverview,
  } = useQuery({
    queryKey: queryKeys.platform.overview(),
    queryFn: () => getApiClient().getPlatformOverview(),
    enabled: isExecutiveCeo,
  });

  const {
    data: organizations = [],
    isLoading: loadingOrgs,
    isError: isErrorOrgs,
    error: errorOrgs,
    refetch: refetchOrgs,
  } = useQuery({
    queryKey: queryKeys.platform.organizations(),
    queryFn: () => getApiClient().listOrganizations(),
    enabled: isExecutiveCeo,
  });

  const {
    data: details,
    isError: isErrorDetails,
    error: errorDetails,
    refetch: refetchDetails,
  } = useQuery({
    queryKey: queryKeys.platform.details(),
    queryFn: () => getApiClient().getPlatformAdminDetails(),
    enabled: isExecutiveCeo,
  });

  const {
    data: connectors = [],
    isError: isErrorConnectors,
    error: errorConnectors,
    refetch: refetchConnectors,
  } = useQuery({
    queryKey: queryKeys.integrations.catalog(),
    queryFn: () => getApiClient().listConnectors(),
    staleTime: STALE_TIMES.CATALOG,
    enabled: isExecutiveCeo,
  });

  const {
    data: tickets = [],
    isError: isErrorTickets,
    error: errorTickets,
    refetch: refetchTickets,
  } = useQuery({
    queryKey: queryKeys.platform.supportTickets(),
    queryFn: () => getApiClient().listGlobalSupportTickets(),
    enabled: isExecutiveCeo,
  });

  const hasAdminError =
    isErrorOverview || isErrorOrgs || isErrorDetails || isErrorConnectors || isErrorTickets;
  const adminError = errorOverview ?? errorOrgs ?? errorDetails ?? errorConnectors ?? errorTickets;
  const handleRetryAdmin = () => {
    void refetchOverview();
    void refetchOrgs();
    void refetchDetails();
    void refetchConnectors();
    void refetchTickets();
  };

  const handleAccessEnvironment = async (org: OrganizationSummary, reason: string) => {
    try {
      await enterCeoSupportMode(org.id, reason);
      toast.success(`Modo Suporte Executivo iniciado em ${org.name}.`);
      void navigate({ to: "/inbox" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível acessar a organização.");
    }
  };

  const handleInspectReconciliation = async (item: GlobalReconciliationSummary) => {
    try {
      if (item.organization_id !== activeOrgId) {
        await switchOrganization(item.organization_id);
      }
      void navigate({ to: "/runs/$id", params: { id: item.run_id } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível abrir a execução.");
    }
  };

  /* ── Guarda visual de acesso exclusivo ao Fundador & CEO · Vértice ───────── */
  if (!isExecutiveCeo) {
    const currentRoleLabel = user ? PLATFORM_ROLE_LABELS[user.platform_role] : "Admin da Empresa";

    return (
      <div data-testid="admin-access-restricted" className="mx-auto max-w-[680px] py-4">
        <PageHeader
          title="Painel Executivo Vértice"
          description="Área exclusiva da diretoria da plataforma."
        />
        <OpaqueSurface className="space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-card bg-vt-danger-bg text-vt-danger">
              <Lock aria-hidden className="size-6" />
            </span>
            <div className="space-y-1.5">
              <h2 className="font-brand text-xl font-bold tracking-h2 text-vt-graphite">
                Acesso restrito ao Fundador &amp; CEO · Vértice
              </h2>
              <p className="text-sm leading-relaxed text-vt-muted-text">
                O Painel Executivo Vértice é exclusivo da diretoria da plataforma (Kauã Marins) para
                gerenciar empresas clientes, cotas operacionais, catálogo de conectores e
                monitoramento multi-tenant. Seu perfil ativo no momento é{" "}
                <strong className="font-semibold text-vt-graphite">{currentRoleLabel}</strong>.
              </p>
            </div>
          </div>

          {isMockMode && (
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-graphite"
            >
              <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
              <p className="leading-relaxed">
                <strong className="font-semibold">Modo Protótipo:</strong> perfis de empresas
                clientes não podem escalar privilégio nesta tela. Em produção, a autorização
                executiva é validada exclusivamente pelo servidor.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <VtButton
              variant="primary"
              data-testid="admin-restricted-back-inbox"
              onClick={() => void navigate({ to: "/inbox" })}
            >
              <ArrowLeft aria-hidden className="size-4" />
              Voltar à Central de operações
            </VtButton>
          </div>
        </OpaqueSurface>
      </div>
    );
  }

  const openIncidentsTotal =
    (overview?.open_reconciliations_global ?? 0) + (overview?.open_support_tickets ?? 0);

  return (
    <div data-testid="super-admin-page" className="space-y-5">
      <MobileDesktopHintBanner message="O Painel Executivo multi-tenant possui tabelas densas recomendadas para visualização em desktop (≥ 1024 px)." />
      <PageHeader
        title="Painel Executivo Vértice"
        description="Gestão executiva multi-tenant de empresas clientes, cotas operacionais, módulos habilitados, catálogo de conectores e suporte — Kauã Marins (Fundador & CEO · Vértice)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isMockMode && (
              <Link
                to="/dev"
                data-testid="admin-dev-tools-link"
                className="inline-flex min-h-10 items-center gap-2 rounded-control border border-vt-border-subtle bg-vt-surface px-3.5 text-sm font-semibold text-vt-muted-text shadow-vt-xs transition-colors hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <Wrench aria-hidden className="size-4" />
                Ferramentas de protótipo
              </Link>
            )}
            <VtButton
              variant="primary"
              data-testid="admin-new-org-cta"
              onClick={() => setCreateModalOpen(true)}
            >
              <Plus aria-hidden className="size-4" />
              Nova empresa cliente
            </VtButton>
          </div>
        }
      />

      {hasAdminError && (
        <QueryErrorState
          title="Não foi possível carregar os dados do Painel Executivo"
          error={adminError}
          onRetry={handleRetryAdmin}
          testId="admin-error-state"
        />
      )}

      {/* 4 Cards KPI globais opacos (.vt-num, zero float) */}
      <div className="grid grid-cols-12 gap-4">
        <OpaqueSurface
          data-testid="admin-kpi-orgs"
          className="col-span-12 flex flex-col px-4 py-3.5 sm:px-5 sm:py-4 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-start gap-2 text-xs font-semibold leading-snug text-vt-muted-text">
            <Building2 aria-hidden className="size-4 shrink-0 text-vt-graphite" />
            Empresas cadastradas
          </span>
          <p className="vt-num mt-2 text-[28px] font-bold leading-none text-vt-graphite">
            {loadingOverview || !overview ? "—" : nf.format(overview.total_organizations)}
          </p>
          <p className="vt-num mt-1 text-xs text-vt-muted-text">
            {overview
              ? `${overview.active_organizations} ativas · ${overview.trial_organizations} trial · ${overview.suspended_organizations} suspensas`
              : "Carregando organizações…"}
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="admin-kpi-runs"
          className="col-span-12 flex flex-col px-4 py-3.5 sm:px-5 sm:py-4 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-start gap-2 text-xs font-semibold leading-snug text-vt-muted-text">
            <Activity aria-hidden className="size-4 shrink-0 text-vt-graphite" />
            Execuções agregadas (30d)
          </span>
          <p className="vt-num mt-2 text-[28px] font-bold leading-none text-vt-graphite">
            {loadingOverview || !overview ? "—" : nf.format(overview.total_runs_30d)}
          </p>
          <p className="mt-1 text-xs text-vt-muted-text">
            Volume consolidado entre todos os tenants
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="admin-kpi-ai-spend"
          className="col-span-12 flex flex-col px-4 py-3.5 sm:px-5 sm:py-4 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-start gap-2 text-xs font-semibold leading-snug text-vt-muted-text">
            <Bot aria-hidden className="size-4 shrink-0 text-vt-graphite" />
            Consumo IA global estimado
          </span>
          <p className="vt-num mt-2 text-[28px] font-bold leading-none text-vt-graphite">
            {loadingOverview || !overview ? "—" : formatCentsBRL(overview.total_ai_spend_cents)}
          </p>
          <p className="mt-1 text-xs text-vt-muted-text">
            Soma exata em centavos inteiros (ciclo 30d)
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="admin-kpi-incidents"
          className="col-span-12 flex flex-col px-4 py-3.5 sm:px-5 sm:py-4 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-start gap-2 text-xs font-semibold leading-snug text-vt-muted-text">
            <Scale aria-hidden className="size-4 shrink-0 text-vt-reconciliation" />
            Reconciliações & incidentes
          </span>
          <p className="vt-num mt-2 text-[28px] font-bold leading-none text-vt-graphite">
            {loadingOverview || !overview ? "—" : nf.format(openIncidentsTotal)}
          </p>
          <p className="vt-num mt-1 text-xs text-vt-muted-text">
            {overview
              ? `${overview.open_reconciliations_global} reconciliação(ões) · ${overview.open_support_tickets} chamado(s) aberto(s)`
              : "Carregando incidentes…"}
          </p>
        </OpaqueSurface>
      </div>

      {/* 4 Abas internas em SegmentedControl */}
      <SegmentedControl<AdminTab>
        ariaLabel="Seções do Painel Executivo Vértice"
        value={activeTab}
        onChange={setActiveTab}
        className="w-full max-w-[820px]"
        options={[
          {
            value: "organizations",
            label: "Empresas & Cotas",
            icon: Building2,
            badge: organizations.length,
          },
          {
            value: "connectors",
            label: "Catálogo Global",
            icon: Plug,
            badge: connectors.length,
          },
          {
            value: "health",
            label: "Monitoramento",
            icon: Activity,
            badge: overview?.open_reconciliations_global ?? 0,
          },
          {
            value: "support",
            label: "Suporte & Auditoria",
            icon: LifeBuoy,
            badge: overview?.open_support_tickets ?? 0,
          },
        ]}
      />

      {/* Conteúdo da aba selecionada */}
      {activeTab === "organizations" &&
        !(isErrorOrgs && !loadingOrgs && organizations.length === 0) && (
          <AdminOrganizationsTable
            organizations={organizations}
            usageRows={details?.org_usage ?? []}
            activeOrgId={activeOrgId}
            onAccessEnvironment={handleAccessEnvironment}
            onEditLimits={(org) => setEditingOrg(org)}
          />
        )}

      {activeTab === "connectors" && (
        <GlobalConnectorsManager
          connectors={connectors}
          activeOrgsBySlug={details?.connector_active_orgs ?? {}}
        />
      )}

      {activeTab === "health" && (
        <PlatformHealthView
          organizations={organizations}
          usageRows={details?.org_usage ?? []}
          openReconciliations={details?.open_reconciliations ?? []}
          onInspectReconciliation={handleInspectReconciliation}
        />
      )}

      {activeTab === "support" && (
        <SupportTicketsView tickets={tickets} auditLogs={details?.audit_logs ?? []} />
      )}

      {/* Modais opacos */}
      <CreateOrganizationModal open={createModalOpen} onOpenChange={setCreateModalOpen} />

      <EditOrgLimitsModal
        organization={editingOrg}
        open={editingOrg !== null}
        onOpenChange={(v) => {
          if (!v) setEditingOrg(null);
        }}
      />
    </div>
  );
}
