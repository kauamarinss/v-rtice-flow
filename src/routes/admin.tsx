import { createFileRoute, useNavigate } from "@tanstack/react-router";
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
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { AdminOrganizationsTable } from "@/components/vt/admin/AdminOrganizationsTable";
import { CreateOrganizationModal } from "@/components/vt/admin/CreateOrganizationModal";
import { EditOrgLimitsModal } from "@/components/vt/admin/EditOrgLimitsModal";
import { GlobalConnectorsManager } from "@/components/vt/admin/GlobalConnectorsManager";
import { PlatformHealthView } from "@/components/vt/admin/PlatformHealthView";
import { SupportTicketsView } from "@/components/vt/admin/SupportTicketsView";
import { PageHeader } from "@/components/vt/PageHeader";
import { useSession } from "@/components/vt/session";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { formatCentsBRL } from "@/lib/format";
import { PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type { GlobalReconciliationSummary, OrganizationSummary } from "@/types/verticeApi";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Console Super Admin — Vértice" },
      {
        name: "description",
        content:
          "Gestão multi-tenant de organizações clientes, planos, limites mensais, catálogo global de conectores e monitoramento operacional.",
      },
      { property: "og:title", content: "Console Super Admin — Vértice" },
      {
        property: "og:description",
        content:
          "Console global da plataforma Vértice para onboarding de empresas clientes, governança de cotas e suporte cross-tenant.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SuperAdminPage,
});

type AdminTab = "organizations" | "connectors" | "health" | "support";

const nf = new Intl.NumberFormat("pt-BR");

export function SuperAdminPage() {
  const navigate = useNavigate();
  const { user, activeOrgId, switchOrganization, switchDemoRole, isSwitchingRole } = useSession();
  const [activeTab, setActiveTab] = useState<AdminTab>("organizations");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<OrganizationSummary | null>(null);

  const isSuperAdmin = user?.platform_role === "super_admin";

  const { data: overview, isLoading: loadingOverview } = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => getApiClient().getPlatformOverview(),
    enabled: isSuperAdmin,
  });

  const { data: organizations = [] } = useQuery({
    queryKey: ["admin-organizations"],
    queryFn: () => getApiClient().listOrganizations(),
    enabled: isSuperAdmin,
  });

  const { data: details } = useQuery({
    queryKey: ["admin-details"],
    queryFn: () => getApiClient().getPlatformAdminDetails(),
    enabled: isSuperAdmin,
  });

  const { data: connectors = [] } = useQuery({
    queryKey: ["connectors"],
    queryFn: () => getApiClient().listConnectors(),
    enabled: isSuperAdmin,
  });

  const { data: tickets = [] } = useQuery({
    queryKey: ["admin-tickets"],
    queryFn: () => getApiClient().listGlobalSupportTickets(),
    enabled: isSuperAdmin,
  });

  const handleSwitchToSuperAdmin = async () => {
    try {
      await switchDemoRole("super_admin");
      toast.success("Perfil visual alternado para Super Admin (Modo Protótipo).");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alternar o perfil.");
    }
  };

  const handleAccessEnvironment = async (org: OrganizationSummary) => {
    try {
      await switchOrganization(org.id);
      toast.success(`Ambiente alterado para ${org.name}.`);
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

  /* ── Guarda visual de acesso para perfis não-Super Admin ─────────────────── */
  if (!isSuperAdmin) {
    const currentRoleLabel = user
      ? PLATFORM_ROLE_LABELS[user.platform_role]
      : "Admin da Empresa";

    return (
      <div data-testid="admin-access-restricted" className="mx-auto max-w-[680px] py-8">
        <OpaqueSurface className="space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-card bg-vt-danger-bg text-vt-danger">
              <Lock aria-hidden className="size-6" />
            </span>
            <div className="space-y-1.5">
              <h1 className="font-brand text-2xl font-bold tracking-h2 text-vt-graphite">
                Acesso restrito ao Super Admin da plataforma
              </h1>
              <p className="text-sm leading-relaxed text-vt-muted-text">
                O Console Super Admin (<span className="font-mono text-xs text-vt-graphite">/admin</span>)
                gerencia empresas clientes, cotas globais, catálogo de conectores e monitoramento
                cross-tenant. Seu perfil ativo no momento é{" "}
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
                <strong className="font-semibold">Modo Protótipo (Mocks Locais):</strong> esta
                guarda é uma simulação visual de perfil no navegador. Em produção, a autorização é
                validada exclusivamente pelo backend FastAPI.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <VtButton
              variant="secondary"
              data-testid="admin-restricted-back-inbox"
              onClick={() => void navigate({ to: "/inbox" })}
            >
              <ArrowLeft aria-hidden className="size-4" />
              Voltar à Central de operações
            </VtButton>

            {isMockMode && (
              <VtButton
                variant="primary"
                data-testid="admin-switch-super-admin-btn"
                disabled={isSwitchingRole}
                onClick={() => void handleSwitchToSuperAdmin()}
              >
                <ShieldCheck aria-hidden className="size-4" />
                Alternar para Super Admin (Modo Protótipo)
              </VtButton>
            )}
          </div>
        </OpaqueSurface>
      </div>
    );
  }

  const openIncidentsTotal =
    (overview?.open_reconciliations_global ?? 0) + (overview?.open_support_tickets ?? 0);

  return (
    <div data-testid="super-admin-page" className="space-y-6">
      <PageHeader
        title="Console Super Admin"
        description="Gestão global multi-tenant de empresas clientes, limites comerciais, catálogo de conectores e suporte operacional."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isMockMode && (
              <span
                data-testid="admin-prototype-badge"
                className="inline-flex items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-3 py-1 text-xs font-semibold text-vt-warning"
              >
                <FlaskConical aria-hidden className="size-3.5" />
                Modo Protótipo (Mocks Locais)
              </span>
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

      {/* 4 Cards KPI globais opacos (.vt-num, zero float) */}
      <div className="grid grid-cols-12 gap-4">
        <OpaqueSurface
          data-testid="admin-kpi-orgs"
          className="col-span-12 flex flex-col justify-between gap-2 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-center gap-2 text-sm font-medium text-vt-muted-text">
            <Building2 aria-hidden className="size-4 text-vt-graphite" />
            Empresas cadastradas
          </span>
          <p className="vt-num text-[28px] font-bold leading-tight text-vt-graphite">
            {loadingOverview || !overview ? "—" : nf.format(overview.total_organizations)}
          </p>
          <p className="vt-num text-xs text-vt-muted-text">
            {overview
              ? `${overview.active_organizations} ativas · ${overview.trial_organizations} trial · ${overview.suspended_organizations} suspensas`
              : "Carregando organizações…"}
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="admin-kpi-runs"
          className="col-span-12 flex flex-col justify-between gap-2 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-center gap-2 text-sm font-medium text-vt-muted-text">
            <Activity aria-hidden className="size-4 text-vt-graphite" />
            Execuções agregadas (30d)
          </span>
          <p className="vt-num text-[28px] font-bold leading-tight text-vt-graphite">
            {loadingOverview || !overview ? "—" : nf.format(overview.total_runs_30d)}
          </p>
          <p className="text-xs text-vt-muted-text">
            Volume consolidado entre todos os tenants
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="admin-kpi-ai-spend"
          className="col-span-12 flex flex-col justify-between gap-2 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-center gap-2 text-sm font-medium text-vt-muted-text">
            <Bot aria-hidden className="size-4 text-vt-graphite" />
            Consumo IA global estimado
          </span>
          <p className="vt-num text-[28px] font-bold leading-tight text-vt-graphite">
            {loadingOverview || !overview
              ? "—"
              : formatCentsBRL(overview.total_ai_spend_cents)}
          </p>
          <p className="text-xs text-vt-muted-text">
            Soma exata em centavos inteiros (ciclo 30d)
          </p>
        </OpaqueSurface>

        <OpaqueSurface
          data-testid="admin-kpi-incidents"
          className="col-span-12 flex flex-col justify-between gap-2 md:col-span-6 xl:col-span-3"
        >
          <span className="flex items-center gap-2 text-sm font-medium text-vt-muted-text">
            <Scale aria-hidden className="size-4 text-vt-reconciliation" />
            Reconciliações & incidentes
          </span>
          <p className="vt-num text-[28px] font-bold leading-tight text-vt-graphite">
            {loadingOverview || !overview ? "—" : nf.format(openIncidentsTotal)}
          </p>
          <p className="vt-num text-xs text-vt-muted-text">
            {overview
              ? `${overview.open_reconciliations_global} reconciliação(ões) · ${overview.open_support_tickets} chamado(s) aberto(s)`
              : "Carregando incidentes…"}
          </p>
        </OpaqueSurface>
      </div>

      {/* 4 Abas internas em SegmentedControl */}
      <SegmentedControl<AdminTab>
        ariaLabel="Seções do Console Super Admin"
        value={activeTab}
        onChange={setActiveTab}
        className="w-full max-w-[820px]"
        options={[
          {
            value: "organizations",
            label: "Empresas & Planos",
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
      {activeTab === "organizations" && (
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
        <SupportTicketsView
          tickets={tickets}
          auditLogs={details?.audit_logs ?? []}
        />
      )}

      {/* Modais opacos */}
      <CreateOrganizationModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
      />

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
