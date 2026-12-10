import * as Dialog from "@radix-ui/react-dialog";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Database,
  Download,
  FlaskConical,
  Lock,
  RotateCcw,
  Scale,
  Server,
  ShieldAlert,
  ShieldCheck,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/vt/PageHeader";
import { QueryErrorState } from "@/components/vt/QueryErrorState";
import { useActiveOrgId, useOptionalSession } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { apiBaseUrl, getPrototypeTools, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { ApiErrorCode, IVerticeApiClient, MockFailureModeConfig } from "@/types/verticeApi";

export const Route = createFileRoute("/dev")({
  head: () => ({
    meta: [
      { title: "Ferramentas de protótipo — Vértice" },
      {
        name: "description",
        content:
          "Área técnica restrita ao CEO da Vértice para backup/restauração do protótipo e inspeção de prontidão para o backend FastAPI.",
      },
    ],
  }),
  component: DevToolsPage,
});

const nf = new Intl.NumberFormat("pt-BR");

interface GovernanceLockSpec {
  id: string;
  icon: LucideIcon;
  toneClass: string;
  title: string;
  badge: string;
  description: string;
}

const GOVERNANCE_LOCKS: readonly GovernanceLockSpec[] = [
  {
    id: "shadow-mode",
    icon: CircleDashed,
    toneClass: "bg-vt-info-bg text-vt-info",
    title: "Modo Sombra (shadow)",
    badge: "Bloqueio físico",
    description:
      "Impede fisicamente qualquer escrita externa em ERP/WMS enquanto valida decisões reais sobre a operação.",
  },
  {
    id: "allowance-ceiling",
    icon: Calculator,
    toneClass: "bg-vt-warning-bg text-vt-warning",
    title: "Alçada +20% (sem float)",
    badge: "Centavos inteiros",
    description:
      "Cálculos financeiros e quantidades usam centavos inteiros e aritmética exata com BigInt, bloqueando aprovação acima de +20%.",
  },
  {
    id: "zero-blind-retry",
    icon: Scale,
    toneClass: "bg-vt-reconciliation-bg text-vt-reconciliation",
    title: "Política Zero Retry Cego",
    badge: "Somente produção",
    description:
      "Efeitos externos incertos (requires_reconciliation) nunca permitem reenvio automático cego; exigem escolha auditada com chave de idempotência.",
  },
];

interface OfficialRouteMapping {
  path: string;
  navLabel: string;
  purpose: string;
  contracts: string;
}

const OFFICIAL_ROUTES: readonly OfficialRouteMapping[] = [
  {
    path: "/inbox",
    navLabel: "Central de operações",
    purpose: "Visão executiva, fila humana unificada e resoluções governadas",
    contracts: "getOperationsOverview · decideApproval · resolveQuarantine · reconcileExternalOp",
  },
  {
    path: "/flows",
    navLabel: "Automações",
    purpose: "Biblioteca corporativa, filtros, duplicação e criação assistida/templates",
    contracts: "listWorkflows · createWorkflow · duplicateWorkflow",
  },
  {
    path: "/flows/:id",
    navLabel: "Editor de automação",
    purpose: "Canvas híbrido, Assistente Vértice, pré-checagem, promoção de estágio e simulação",
    contracts:
      "getWorkflow · patchWorkflowDraft (expected_revision) · validateWorkflow · transitionWorkflowStatus · startRun",
  },
  {
    path: "/runs",
    navLabel: "Execuções",
    purpose: "Histórico operacional consolidado com filtros por status, modo e busca",
    contracts: "listRuns",
  },
  {
    path: "/billing",
    navLabel: "Uso e cotas",
    purpose: "Telemetria de consumo, módulos habilitados, IA técnica e revisão de capacidade",
    contracts: "getOrganizationUsage · requestCapacityRevision · listCapacityRevisionRequests",
  },
  {
    path: "/admin",
    navLabel: "Painel Executivo Vértice",
    purpose: "Gestão multi-tenant de organizações, entitlements, conectores globais e suporte",
    contracts:
      "getPlatformOverview · createOrganization · updateOrganizationEntitlements · updateGlobalConnectorAvailability",
  },
];

interface ReadinessCheck {
  id: string;
  title: string;
  detail: string;
}

const READINESS_CHECKS: readonly ReadinessCheck[] = [
  {
    id: "http-adapter-ready",
    title: "Adaptador HttpVerticeApiClient (Contrato v2 · 118 operações)",
    detail:
      "fetch nativo com credentials: 'include', header X-Organization-Id automático, Idempotency-Key em mutações críticas e If-Match em revisões otimistas.",
  },
  {
    id: "global-error-interceptor",
    title: "Interceptador global 401 / 403 / 409 / 422 / 5xx",
    detail:
      "Integrado ao QueryCache e MutationCache: redireciona 401 para /login, notifica 403, preserva conflitos 409, extrai field_errors 422 e exibe ApiErrorState em 5xx.",
  },
  {
    id: "single-service-layer",
    title: "Troca limpa por ambiente sem backend paralelo",
    detail:
      "Com VITE_USE_MOCK_API=false e VITE_API_BASE_URL configurados, o bundle HTTP não carrega o chunk de mocks. Especificação em docs/20-CONTRATO-ENDPOINTS-FASTAPI.md.",
  },
];

function triggerJsonDownload(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const FAILURE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  status: number;
  code: ApiErrorCode;
  message: string;
}> = [
  {
    id: "500",
    label: "500 · INTERNAL_ERROR",
    status: 500,
    code: "INTERNAL_ERROR",
    message: "Falha interna simulada via modo de teste.",
  },
  {
    id: "503",
    label: "503 · SERVICE_UNAVAILABLE",
    status: 503,
    code: "SERVICE_UNAVAILABLE",
    message: "Serviço temporariamente indisponível (simulação).",
  },
  {
    id: "403",
    label: "403 · FORBIDDEN",
    status: 403,
    code: "FORBIDDEN",
    message: "Permissão negada simulada via modo de teste.",
  },
  {
    id: "401",
    label: "401 · UNAUTHORIZED",
    status: 401,
    code: "UNAUTHORIZED",
    message: "Sessão expirada simulada via modo de teste.",
  },
];

const FAILURE_TARGET_OPTIONS: ReadonlyArray<{
  value: "" | Exclude<keyof IVerticeApiClient, "isMockMode">;
  label: string;
}> = [
  { value: "", label: "Todas as chamadas da API" },
  { value: "listWorkflows", label: "listWorkflows" },
  { value: "listRuns", label: "listRuns" },
  { value: "getOperationsOverview", label: "getOperationsOverview" },
  { value: "decideApproval", label: "decideApproval" },
  { value: "saveOrgSecuritySettings", label: "saveOrgSecuritySettings" },
];

export function DevToolsPage() {
  const navigate = useNavigate();
  const session = useOptionalSession();
  const qc = useQueryClient();
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [failurePresetId, setFailurePresetId] = useState("500");
  const [failureMethod, setFailureMethod] = useState<
    "" | Exclude<keyof IVerticeApiClient, "isMockMode">
  >("listWorkflows");
  const [activeFailure, setActiveFailure] = useState<MockFailureModeConfig | null>(null);

  const user = session?.user;
  const activeOrgId = useActiveOrgId();
  const isExecutiveCeo = user?.platform_role === "super_admin";
  const canAccessDevTools = isExecutiveCeo && isMockMode;

  const {
    data: snapshot,
    isLoading: isLoadingSnapshot,
    isError: isErrorSnapshot,
    error: snapshotError,
    refetch: refetchSnapshot,
  } = useQuery({
    queryKey: queryKeys.prototype.snapshot(activeOrgId),
    queryFn: () => getPrototypeTools().exportPrototypeSnapshot(),
    enabled: activeOrgId !== null && canAccessDevTools,
    placeholderData: (prev) => prev,
  });

  const exportMutation = useMutation({
    mutationFn: () => getPrototypeTools().exportPrototypeSnapshot(),
    onSuccess: (exported) => {
      const dateStamp = exported.exported_at.slice(0, 10);
      triggerJsonDownload(`vertice-prototype-snapshot-${dateStamp}.json`, exported);
      toast.success("Snapshot do protótipo exportado em JSON.");
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível exportar o snapshot do protótipo.");
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => getPrototypeTools().resetPrototypeStore(),
    onSuccess: async () => {
      setResetModalOpen(false);
      setActiveFailure(null);
      await qc.invalidateQueries();
      toast.success("Dados de exemplo restaurados para o seed oficial da Vértice.");
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível restaurar os dados de exemplo.");
    },
  });

  const failureModeMutation = useMutation({
    mutationFn: (config: MockFailureModeConfig | null) =>
      getPrototypeTools().setMockFailureMode(config),
    onSuccess: (_data, config) => {
      setActiveFailure(config);
      if (config) {
        toast.warning(
          `Injeção de falha ativa: ${config.status} ${config.code}${config.method ? ` em ${config.method}` : " (global)"}.`,
        );
      } else {
        toast.success("Injeção de falha simulada desativada.");
      }
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível atualizar o modo de falha simulada.");
    },
  });

  if (!canAccessDevTools) {
    const currentRoleLabel = user ? PLATFORM_ROLE_LABELS[user.platform_role] : "Admin da Empresa";

    return (
      <div data-testid="dev-access-restricted" className="mx-auto max-w-[680px] py-4">
        <PageHeader
          title="Ferramentas de protótipo"
          description="Área técnica exclusiva da diretoria da Vértice em ambiente de demonstração."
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
                As ferramentas de backup/reset do protótipo e diagnósticos de integração (
                <span className="font-mono text-xs text-vt-graphite">/dev</span>) são restritas a
                Kauã Marins (Fundador &amp; CEO · Vértice) durante avaliações em modo protótipo. Seu
                perfil ativo no momento é{" "}
                <strong className="font-semibold text-vt-graphite">{currentRoleLabel}</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <VtButton
              variant="primary"
              data-testid="dev-restricted-back-inbox"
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

  const counts = snapshot?.counts;

  return (
    <div data-testid="dev-tools-page" className="space-y-6">
      <PageHeader
        title="Ferramentas de protótipo e integração"
        description="Backup/restauração do ambiente local de demonstração e prontidão para o backend FastAPI — exclusivo do CEO Kauã Marins."
        actions={
          <VtButton asChild variant="secondary">
            <Link to="/admin">
              <ArrowLeft aria-hidden className="size-4" />
              Voltar ao Painel Executivo
            </Link>
          </VtButton>
        }
      />

      {isErrorSnapshot && (
        <QueryErrorState
          title="Não foi possível carregar o diagnóstico do protótipo"
          error={snapshotError}
          onRetry={() => {
            void refetchSnapshot();
          }}
          testId="dev-error-state"
        />
      )}

      <div className="grid max-w-5xl gap-5">
        {/* Seção 1 — Dados do Protótipo (Backup e Restauração) */}
        <OpaqueSurface data-testid="dev-section-data" className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
              <Database aria-hidden className="size-4" />
            </span>
            <div>
              <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
                Dados do protótipo (Backup e restauração)
              </h2>
              <p className="mt-0.5 text-sm text-vt-muted-text">
                Exporte um snapshot auditável do estado atual em JSON ou restaure o ambiente local
                para o seed oficial da Vértice.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
            <div className="flex flex-wrap items-center gap-3">
              <VtButton
                variant="secondary"
                disabled={exportMutation.isPending}
                onClick={() => exportMutation.mutate()}
                data-testid="export-prototype-snapshot-btn"
              >
                <Download aria-hidden className="size-4" />
                Exportar snapshot do protótipo (JSON)
              </VtButton>

              <button
                type="button"
                data-testid="open-reset-prototype-modal-btn"
                disabled={resetMutation.isPending}
                onClick={() => setResetModalOpen(true)}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-control border border-vt-danger/30 bg-vt-danger-bg px-4 text-sm font-semibold text-vt-danger transition-[background-color,color,transform] duration-150 ease-vt-fluid hover:bg-vt-danger hover:text-vt-on-accent active:scale-[0.985] disabled:pointer-events-none disabled:opacity-60"
              >
                <RotateCcw aria-hidden className="size-4" />
                Restaurar dados de exemplo
              </button>
            </div>

            <p className="text-xs text-vt-muted-text">
              Snapshot inclui{" "}
              <code className="rounded bg-vt-surface px-1 py-0.5 font-mono text-xs text-vt-graphite">
                mock_prototype: true
              </code>{" "}
              e chave{" "}
              <code className="rounded bg-vt-surface px-1 py-0.5 font-mono text-xs text-vt-graphite">
                {MOCK_STORE_KEY}
              </code>
              .
            </p>
          </div>

          <div
            data-testid="dev-failure-injection-bar"
            className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5"
          >
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-vt-graphite">
                Simulação de falhas da API (setMockFailureMode)
              </p>
              <p className="text-xs text-vt-muted-text">
                {activeFailure
                  ? `Ativa: ${activeFailure.status} ${activeFailure.code}${activeFailure.method ? ` em ${activeFailure.method}` : " em todas as chamadas"}.`
                  : "Injete erros HTTP controlados no mock local para validar tratamento de falhas."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Alvo da falha simulada"
                value={failureMethod}
                onChange={(e) =>
                  setFailureMethod(
                    e.target.value as "" | Exclude<keyof IVerticeApiClient, "isMockMode">,
                  )
                }
                className="min-h-9 rounded-control border border-vt-border-subtle bg-vt-surface px-2.5 text-xs font-medium text-vt-graphite"
              >
                {FAILURE_TARGET_OPTIONS.map((opt) => (
                  <option key={opt.value || "all"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Tipo de erro simulado"
                value={failurePresetId}
                onChange={(e) => setFailurePresetId(e.target.value)}
                className="min-h-9 rounded-control border border-vt-border-subtle bg-vt-surface px-2.5 text-xs font-medium text-vt-graphite"
              >
                {FAILURE_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
              <VtButton
                size="sm"
                variant="secondary"
                disabled={failureModeMutation.isPending}
                data-testid="dev-enable-failure-btn"
                onClick={() => {
                  const preset =
                    FAILURE_PRESETS.find((p) => p.id === failurePresetId) ?? FAILURE_PRESETS[0]!;
                  failureModeMutation.mutate({
                    ...(failureMethod ? { method: failureMethod } : {}),
                    status: preset.status,
                    code: preset.code,
                    message: preset.message,
                  });
                }}
              >
                Simular falha
              </VtButton>
              {activeFailure && (
                <VtButton
                  size="sm"
                  variant="ghost"
                  disabled={failureModeMutation.isPending}
                  data-testid="dev-clear-failure-btn"
                  onClick={() => failureModeMutation.mutate(null)}
                >
                  Limpar
                </VtButton>
              )}
            </div>
          </div>
        </OpaqueSurface>

        {/* Seção 2 — Diagnóstico do Ambiente Local e Travas */}
        <OpaqueSurface data-testid="dev-section-governance" className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-warning-bg text-vt-warning">
                <ShieldCheck aria-hidden className="size-4" />
              </span>
              <div>
                <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
                  Diagnóstico da camada de dados e travas operacionais
                </h2>
                <p className="mt-0.5 text-sm text-vt-muted-text">
                  Inspeção em tempo real do estado persistido no ambiente demonstrativo e das regras
                  de governança.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-inner-card border border-dashed border-vt-warning/60 bg-vt-warning-bg/50 p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-vt-warning">
              <FlaskConical aria-hidden className="size-3.5 shrink-0" />
              <span>Modo Protótipo (Mocks Locais) ativo — Simulação visual de interface</span>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2">
                <span className="block text-xs font-medium text-vt-muted-text">
                  Camada de serviço
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-vt-graphite">
                  MockVerticeApiClient
                </span>
              </div>
              <div className="rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2">
                <span className="block text-xs font-medium text-vt-muted-text">
                  URL base FastAPI
                </span>
                <span
                  data-testid="dev-api-base-url"
                  className="mt-0.5 block truncate font-mono text-xs font-semibold text-vt-graphite"
                >
                  {apiBaseUrl || "(mesma origem · /api/v1)"}
                </span>
              </div>
              <div className="rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2">
                <span className="block text-xs font-medium text-vt-muted-text">
                  Chave do store local
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-vt-graphite">
                  {MOCK_STORE_KEY}
                </span>
              </div>
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Contadores ao vivo da organização ativa
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <LiveCounterTile
                testId="dev-count-workflows"
                icon={Workflow}
                label="Automações"
                value={counts?.workflows}
                loading={isLoadingSnapshot}
              />
              <LiveCounterTile
                testId="dev-count-runs"
                icon={Activity}
                label="Execuções"
                value={counts?.runs}
                loading={isLoadingSnapshot}
              />
              <LiveCounterTile
                testId="dev-count-approvals"
                icon={ClipboardCheck}
                label="Aprovações pendentes"
                value={counts?.pending_approvals}
                loading={isLoadingSnapshot}
                tone={counts && counts.pending_approvals > 0 ? "warning" : "neutral"}
              />
              <LiveCounterTile
                testId="dev-count-quarantines"
                icon={ShieldAlert}
                label="Em quarentena"
                value={counts?.open_quarantines}
                loading={isLoadingSnapshot}
                tone={counts && counts.open_quarantines > 0 ? "warning" : "neutral"}
              />
              <LiveCounterTile
                testId="dev-count-reconciliations"
                icon={Scale}
                label="Em reconciliação"
                value={counts?.uncertain_external_ops}
                loading={isLoadingSnapshot}
                tone={counts && counts.uncertain_external_ops > 0 ? "reconciliation" : "neutral"}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {GOVERNANCE_LOCKS.map((lock) => {
              const Icon = lock.icon;
              return (
                <div
                  key={lock.id}
                  className="flex flex-col gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-[10px]",
                        lock.toneClass,
                      )}
                    >
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <span className="rounded-pill border border-vt-border-subtle bg-vt-surface px-2 py-0.5 text-xs font-semibold text-vt-muted-text">
                      {lock.badge}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-vt-graphite">{lock.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-vt-muted-text">
                      {lock.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </OpaqueSurface>

        {/* Seção 3 — Prontidão para Integração Backend (Somente Leitura) */}
        <OpaqueSurface data-testid="dev-section-readiness" className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
                <Server aria-hidden className="size-4" />
              </span>
              <div>
                <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
                  Prontidão para integração backend (Somente leitura)
                </h2>
                <p className="mt-0.5 text-sm text-vt-muted-text">
                  Adaptador{" "}
                  <code className="font-mono text-xs text-vt-graphite">HttpVerticeApiClient</code>{" "}
                  sobre o contrato{" "}
                  <code className="font-mono text-xs text-vt-graphite">IVerticeApiClient</code> (
                  <code className="font-mono text-xs text-vt-graphite">/api/v1/*</code>).
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 text-xs font-semibold text-vt-muted-text">
              <Lock aria-hidden className="size-3" />
              Somente leitura
            </span>
          </div>

          <div className="overflow-x-auto rounded-inner-card border border-vt-border-subtle">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="bg-vt-surface-subtle text-[11px] uppercase tracking-caps text-vt-muted-text">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Rota oficial</th>
                  <th className="px-4 py-2.5 font-semibold">Navegação</th>
                  <th className="px-4 py-2.5 font-semibold">Contratos IVerticeApiClient</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                {OFFICIAL_ROUTES.map((route) => (
                  <tr key={route.path}>
                    <td className="whitespace-nowrap px-4 py-3 align-top font-mono font-semibold text-vt-graphite">
                      {route.path}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-vt-graphite">{route.navLabel}</p>
                      <p className="mt-0.5 text-vt-muted-text">{route.purpose}</p>
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-xs leading-relaxed text-vt-muted-text">
                      {route.contracts}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {READINESS_CHECKS.map((check) => (
              <div
                key={check.id}
                className="flex items-start gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5"
              >
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-success" />
                <div>
                  <p className="text-xs font-semibold text-vt-graphite">{check.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                    {check.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </OpaqueSurface>
      </div>

      {/* Modal de confirmação 100% opaco antes de restaurar dados de exemplo */}
      <Dialog.Root open={resetModalOpen} onOpenChange={setResetModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
          <Dialog.Content
            aria-describedby="reset-prototype-description"
            data-testid="reset-prototype-modal"
            className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 w-[min(480px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
          >
            <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-danger-bg text-vt-danger">
                  <AlertTriangle aria-hidden className="size-4" />
                </span>
                <div>
                  <Dialog.Title className="font-brand text-lg font-bold tracking-h3 text-vt-graphite">
                    Restaurar dados de exemplo?
                  </Dialog.Title>
                  <p className="mt-0.5 text-xs font-medium text-vt-danger">
                    Ação local irreversível no navegador
                  </p>
                </div>
              </div>
              <Dialog.Close asChild>
                <VtButton
                  size="icon"
                  variant="ghost"
                  aria-label="Fechar confirmação de restauração"
                >
                  <X className="size-4" />
                </VtButton>
              </Dialog.Close>
            </div>

            <div className="space-y-3 bg-vt-surface px-6 py-5">
              <Dialog.Description
                id="reset-prototype-description"
                className="text-sm leading-relaxed text-vt-muted-text"
              >
                O estado demonstrativo será limpo e recriado com o seed oficial da Vértice.
                Automações criadas ou editadas, simulações, aprovações, quarentenas e reconciliações
                voltarão ao estado inicial e todos os contadores da barra lateral serão atualizados.
              </Dialog.Description>
              <p className="rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2 text-xs text-vt-muted-text">
                Sua preferência visual <strong>“Reduzir transparência”</strong> será mantida.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <VtButton
                variant="ghost"
                disabled={resetMutation.isPending}
                onClick={() => setResetModalOpen(false)}
              >
                Cancelar
              </VtButton>
              <VtButton
                variant="destructive"
                disabled={resetMutation.isPending}
                data-testid="confirm-reset-prototype-btn"
                onClick={() => resetMutation.mutate()}
              >
                <RotateCcw aria-hidden className="size-4" />
                Confirmar restauração
              </VtButton>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function LiveCounterTile({
  testId,
  icon: Icon,
  label,
  value,
  loading,
  tone = "neutral",
}: {
  testId: string;
  icon: LucideIcon;
  label: string;
  value: number | undefined;
  loading: boolean;
  tone?: "neutral" | "warning" | "reconciliation";
}) {
  return (
    <div
      data-testid={testId}
      className={cn(
        "flex flex-col justify-between gap-2 rounded-inner-card border bg-vt-surface p-3.5",
        tone === "reconciliation"
          ? "border-vt-reconciliation/30 bg-vt-reconciliation-bg/40"
          : tone === "warning"
            ? "border-vt-warning/30 bg-vt-warning-bg/40"
            : "border-vt-border-subtle",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-vt-muted-text">{label}</span>
        <Icon aria-hidden className="size-4 text-vt-muted-text" />
      </div>
      <p className="vt-num font-brand text-2xl font-bold leading-none text-vt-graphite">
        {loading || value === undefined ? "—" : nf.format(value)}
      </p>
    </div>
  );
}
