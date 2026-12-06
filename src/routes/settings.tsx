import * as Dialog from "@radix-ui/react-dialog";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Database,
  Download,
  Eye,
  FlaskConical,
  Keyboard,
  Lock,
  RotateCcw,
  Scale,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { usePermissions } from "@/components/vt/permissions";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/components/vt/preferences";
import { useOptionalSession } from "@/components/vt/session";
import { FreezeWindowsSection } from "@/components/vt/settings/FreezeWindowsSection";
import { OrgSecuritySection } from "@/components/vt/settings/OrgSecuritySection";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { apiBaseUrl, getPrototypeTools, isMockMode } from "@/services/apiClient";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Configurações — Vértice" },
      {
        name: "description",
        content: "Aparência, acessibilidade visual, governança do protótipo e prontidão para integração.",
      },
      { property: "og:title", content: "Configurações — Vértice" },
      {
        property: "og:description",
        content: "Aparência, acessibilidade visual, governança do protótipo e prontidão para integração.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const nf = new Intl.NumberFormat("pt-BR");

interface DesignGuidelineSpec {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  statusLabel: string;
}

const DESIGN_GUIDELINES: readonly DesignGuidelineSpec[] = [
  {
    id: "light-theme",
    icon: Sun,
    title: "Tema claro corporativo exclusivo",
    description:
      "Paleta otimizada para jornadas de 8h+ (color-scheme: light), com dados operacionais 100% opacos (#FFFFFF) sobre canvas #F5F5F3.",
    statusLabel: "Ativo",
  },
  {
    id: "reduced-motion",
    icon: Sparkles,
    title: "Redução de movimento (prefers-reduced-motion)",
    description:
      "Transições cinéticas amortecidas são automaticamente minimizadas quando o sistema operacional solicita movimento reduzido.",
    statusLabel: "Respeitado",
  },
  {
    id: "keyboard-focus",
    icon: Keyboard,
    title: "Navegação por teclado e foco acessível",
    description:
      "Anel de foco duplo suave (#B84A1A), busca rápida via ⌘K / Ctrl+K e navegação por setas em controles segmentados e listas.",
    statusLabel: "Habilitado",
  },
];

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
      "Cálculos financeiros e quantidades usam centavos inteiros e aritmética exata com BigInt, bloqueando aprovação acima de +20% e exigindo justificativa em ajustes.",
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
    contracts: "getWorkflow · patchWorkflowDraft (expected_revision) · validateWorkflow · transitionWorkflowStatus · startRun",
  },
  {
    path: "/runs",
    navLabel: "Execuções",
    purpose: "Histórico operacional consolidado com filtros por status, modo e busca",
    contracts: "listRuns",
  },
  {
    path: "/runs/:id",
    navLabel: "Detalhe da execução",
    purpose: "Linha do tempo por etapa, inspetor de payload/evidência e trilha auditável",
    contracts: "getRun · listApprovals · listQuarantines · getExternalOp · reconcileExternalOp",
  },
  {
    path: "/settings",
    navLabel: "Configurações",
    purpose: "Acessibilidade visual, inspeção do protótipo local, backup JSON e restauração",
    contracts: "exportPrototypeSnapshot · resetPrototypeStore",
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
    title: "Adaptador HttpVerticeApiClient (Contrato v2 · 96 operações)",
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
      "Com VITE_USE_MOCK_API=false e VITE_API_BASE_URL configurados, o bundle HTTP nem sequer carrega o chunk de mocks. Especificação em docs/20-CONTRATO-ENDPOINTS-FASTAPI.md.",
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

export function SettingsPage() {
  const { reduceTransparency, setReduceTransparency } = usePreferences();
  const session = useOptionalSession();
  const perms = usePermissions();
  const canManageSettings = perms.can("settings.manage");
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";
  const qc = useQueryClient();
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const { data: snapshot, isLoading: isLoadingSnapshot } = useQuery({
    queryKey: ["prototype-snapshot", activeOrgId],
    queryFn: () => getPrototypeTools().exportPrototypeSnapshot(),
    enabled: canManageSettings && isMockMode,
    placeholderData: (prev) => prev,
  });

  const exportMutation = useMutation({
    mutationFn: () => getPrototypeTools().exportPrototypeSnapshot(),
    onSuccess: (exported) => {
      const dateStamp = exported.exported_at.slice(0, 10);
      triggerJsonDownload(`vertice-prototype-snapshot-${dateStamp}.json`, exported);
      toast.success("Snapshot do protótipo exportado em JSON (mock_prototype: true).");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível exportar o snapshot do protótipo.");
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => getPrototypeTools().resetPrototypeStore(),
    onSuccess: async () => {
      setResetModalOpen(false);
      await qc.invalidateQueries();
      toast.success("Dados de exemplo restaurados para o seed oficial da Vértice.");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível restaurar os dados de exemplo.");
    },
  });

  const counts = snapshot?.counts;

  if (!canManageSettings) {
    return (
      <AccessDeniedView
        areaLabel="Configurações"
        requiredPermissions={["settings.manage"]}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho com selo explícito UI-HONESTY-01 */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-tight tracking-h1 text-vt-graphite">
            Configurações
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-vt-muted-text">
            <span>
              Preferências de acessibilidade visual, governança do ambiente local e prontidão para integração.
            </span>
            {isMockMode && (
              <span
                data-testid="settings-prototype-badge"
                className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning"
              >
                <FlaskConical aria-hidden className="size-3" />
                Modo Protótipo (Mocks Locais)
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid max-w-5xl gap-5">
        {/* Seção 1 — Aparência e Acessibilidade Visual */}
        <OpaqueSurface
          data-testid="settings-section-appearance"
          className="space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
                <Eye aria-hidden className="size-4" />
              </span>
              <div>
                <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
                  Aparência e acessibilidade visual
                </h2>
                <p className="mt-0.5 text-sm text-vt-muted-text">
                  Controle o material translúcido das camadas flutuantes e confira as diretrizes ativas do Design System v2.1.1.
                </p>
              </div>
            </div>
            <span className="rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 font-mono text-[11px] font-semibold text-vt-muted-text">
              Design System v2.1.1
            </span>
          </div>

          {/* Toggle Reduzir transparência sincronizado com a Sidebar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="settings-reduce-transparency"
                  className="cursor-pointer font-brand text-[15px] font-semibold text-vt-graphite"
                >
                  Reduzir transparência
                </label>
                <span
                  data-testid="settings-transparency-status"
                  className={cn(
                    "rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                    reduceTransparency
                      ? "bg-vt-orange-mist text-vt-orange-deep"
                      : "bg-vt-surface text-vt-muted-text border border-vt-border-subtle",
                  )}
                >
                  {reduceTransparency
                    ? "Ativado · Superfícies sólidas"
                    : "Desativado · Liquid Glass seletivo"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-vt-muted-text">
                Sincronizado com o controle da barra lateral e persistido neste navegador. Quando ativado, aplica{" "}
                <code className="rounded bg-vt-surface px-1 py-0.5 font-mono text-[11px] text-vt-graphite">
                  .vt-reduce-transparency
                </code>{" "}
                e converte todas as camadas <em>Liquid Glass</em> (Sidebar, Header, Dock do canvas, menus e{" "}
                <code className="rounded bg-vt-surface px-1 py-0.5 font-mono text-[11px] text-vt-graphite">
                  CommandPalette
                </code>
                ) em branco sólido <code className="font-mono text-[11px] text-vt-graphite">#FFFFFF</code> /{" "}
                <code className="font-mono text-[11px] text-vt-graphite">#FCFCFB</code> sem desfoque de fundo.
              </p>
            </div>
            <Switch
              id="settings-reduce-transparency"
              data-testid="settings-reduce-transparency-switch"
              checked={reduceTransparency}
              onCheckedChange={setReduceTransparency}
              aria-label="Reduzir transparência"
            />
          </div>

          {/* Diretrizes ativas somente-leitura */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {DESIGN_GUIDELINES.map((guideline) => {
              const Icon = guideline.icon;
              return (
                <div
                  key={guideline.id}
                  className="flex flex-col justify-between gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-subtle text-vt-graphite">
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-pill bg-vt-success-bg px-2 py-0.5 text-[11px] font-semibold text-vt-success">
                      <CheckCircle2 aria-hidden className="size-3" />
                      {guideline.statusLabel}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-vt-graphite">{guideline.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-vt-muted-text">
                      {guideline.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </OpaqueSurface>

        {/* Seção 2 — Segurança da Organização (MFA, SSO & SoD) */}
        <OrgSecuritySection activeOrgId={activeOrgId} />

        {/* Seção 3 — Janelas de Congelamento (Freeze Windows) */}
        <FreezeWindowsSection activeOrgId={activeOrgId} />

        {/* Seção 4 — Modo Protótipo e Regras de Governança (UI-HONESTY-01) */}
        <OpaqueSurface
          data-testid="settings-section-governance"
          className="space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-warning-bg text-vt-warning">
                <ShieldCheck aria-hidden className="size-4" />
              </span>
              <div>
                <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
                  Modo protótipo e regras de governança
                </h2>
                <p className="mt-0.5 text-sm text-vt-muted-text">
                  Transparência estrita sobre a camada de dados ativa e as travas operacionais demonstradas na interface.
                </p>
              </div>
            </div>
            <span className="rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 font-mono text-[11px] font-semibold text-vt-muted-text">
              UI-HONESTY-01
            </span>
          </div>

          {/* Status explícito da camada de dados */}
          <div className="rounded-inner-card border border-dashed border-vt-warning/60 bg-vt-warning-bg/50 p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-vt-warning">
              <FlaskConical aria-hidden className="size-3.5 shrink-0" />
              <span>
                {isMockMode
                  ? "Modo Protótipo (Mocks Locais) ativo — Simulação visual de interface"
                  : "Conectado ao servidor FastAPI da Vértice"}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2">
                <span className="block text-[11px] font-medium text-vt-muted-text">Camada de serviço</span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-vt-graphite">
                  {isMockMode
                    ? "VITE_USE_MOCK_API=true → MockVerticeApiClient"
                    : "VITE_USE_MOCK_API=false → HttpVerticeApiClient"}
                </span>
              </div>
              <div className="rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2">
                <span className="block text-[11px] font-medium text-vt-muted-text">
                  URL base FastAPI (VITE_API_BASE_URL)
                </span>
                <span
                  data-testid="settings-api-base-url"
                  className="mt-0.5 block truncate font-mono text-xs font-semibold text-vt-graphite"
                >
                  {apiBaseUrl || "(mesma origem · /api/v1)"}
                </span>
              </div>
              <div className="rounded-control border border-vt-border-subtle bg-vt-surface px-3 py-2">
                <span className="block text-[11px] font-medium text-vt-muted-text">
                  Chave de persistência local (localStorage)
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-vt-graphite">
                  {MOCK_STORE_KEY}
                </span>
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-vt-graphite">
              Neste modo protótipo, nenhuma segurança, criptografia, compilação de grafo ou execução externa é
              homologada pelo servidor. Validações estruturais do editor correspondem à{" "}
              <span className="font-semibold">Pré-checagem estrutural simulada no cliente</span>{" "}
              (<code className="font-mono text-[11px]">mock_client_preview</code>).
            </p>
          </div>

          {/* Contadores ao vivo do estado salvo */}
          <div>
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Estado atual salvo no navegador
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <LiveCounterTile
                testId="settings-count-workflows"
                icon={Workflow}
                label="Automações"
                value={counts?.workflows}
                loading={isLoadingSnapshot}
              />
              <LiveCounterTile
                testId="settings-count-runs"
                icon={Activity}
                label="Execuções"
                value={counts?.runs}
                loading={isLoadingSnapshot}
              />
              <LiveCounterTile
                testId="settings-count-approvals"
                icon={ClipboardCheck}
                label="Aprovações pendentes"
                value={counts?.pending_approvals}
                loading={isLoadingSnapshot}
                tone={counts && counts.pending_approvals > 0 ? "warning" : "neutral"}
              />
              <LiveCounterTile
                testId="settings-count-quarantines"
                icon={ShieldAlert}
                label="Em quarentena"
                value={counts?.open_quarantines}
                loading={isLoadingSnapshot}
                tone={counts && counts.open_quarantines > 0 ? "warning" : "neutral"}
              />
              <LiveCounterTile
                testId="settings-count-reconciliations"
                icon={Scale}
                label="Em reconciliação"
                value={counts?.uncertain_external_ops}
                loading={isLoadingSnapshot}
                tone={counts && counts.uncertain_external_ops > 0 ? "reconciliation" : "neutral"}
              />
            </div>
          </div>

          {/* Resumo das 3 travas demonstradas na interface */}
          <div>
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              Travas operacionais demonstradas na interface
            </p>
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
                      <span className="rounded-pill border border-vt-border-subtle bg-vt-surface px-2 py-0.5 text-[11px] font-semibold text-vt-muted-text">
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
          </div>
        </OpaqueSurface>

        {/* Seção 3 — Dados do Protótipo (Backup e Restauração) */}
        <OpaqueSurface
          data-testid="settings-section-data"
          className="space-y-4"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
              <Database aria-hidden className="size-4" />
            </span>
            <div>
              <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
                Dados do protótipo (Backup e restauração)
              </h2>
              <p className="mt-0.5 text-sm text-vt-muted-text">
                Exporte um snapshot auditável do estado atual em JSON ou restaure o ambiente local para o seed oficial da Vértice.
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

              {isMockMode && (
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
              )}
            </div>

            <p className="text-xs text-vt-muted-text">
              Snapshot inclui{" "}
              <code className="rounded bg-vt-surface px-1 py-0.5 font-mono text-[11px] text-vt-graphite">
                mock_prototype: true
              </code>{" "}
              e todo o estado persistido em{" "}
              <code className="rounded bg-vt-surface px-1 py-0.5 font-mono text-[11px] text-vt-graphite">
                {MOCK_STORE_KEY}
              </code>
              .
            </p>
          </div>
        </OpaqueSurface>

        {/* Seção 4 — Prontidão para Integração Backend (Somente Leitura) */}
        <OpaqueSurface
          data-testid="settings-section-readiness"
          className="space-y-5"
        >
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
                  pronto sobre o contrato v2 (
                  <code className="font-mono text-xs text-vt-graphite">IVerticeApiClient</code> ·{" "}
                  <code className="font-mono text-xs text-vt-graphite">/api/v1/*</code>) com mapa
                  oficial em{" "}
                  <code className="font-mono text-xs text-vt-graphite">
                    docs/20-CONTRATO-ENDPOINTS-FASTAPI.md
                  </code>
                  .
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-vt-muted-text">
              <Lock aria-hidden className="size-3" />
              Somente leitura
            </span>
          </div>

          {/* Tabela limpa das 6 rotas oficiais (100% opaca) */}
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
                    <td className="px-4 py-3 align-top font-mono text-[11px] leading-relaxed text-vt-muted-text">
                      {route.contracts}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Confirmações de isolamento e ausência de credenciais */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {READINESS_CHECKS.map((check) => (
              <div
                key={check.id}
                className="flex items-start gap-2.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5"
              >
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-success" />
                <div>
                  <p className="text-xs font-semibold text-vt-graphite">{check.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-vt-muted-text">
                    {check.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </OpaqueSurface>
      </div>

      {/* Modal de confirmação 100% opaco (#FFFFFF) antes de restaurar dados de exemplo */}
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
                <VtButton size="icon" variant="ghost" aria-label="Fechar confirmação de restauração">
                  <X className="size-4" />
                </VtButton>
              </Dialog.Close>
            </div>

            <div className="space-y-3 bg-vt-surface px-6 py-5">
              <Dialog.Description
                id="reset-prototype-description"
                className="text-sm leading-relaxed text-vt-muted-text"
              >
                O estado local salvo em{" "}
                <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-xs text-vt-graphite">
                  {MOCK_STORE_KEY}
                </code>{" "}
                será limpo e recriado com o seed oficial da Vértice. Automações criadas ou editadas,
                simulações, aprovações, quarentenas e reconciliações voltarão ao estado inicial e todos os
                contadores da Sidebar serão atualizados imediatamente.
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
          ? "border-vt-reconciliation/25"
          : tone === "warning"
            ? "border-vt-warning/25"
            : "border-vt-border-subtle",
      )}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-medium text-vt-muted-text">{label}</span>
        <Icon
          aria-hidden
          className={cn(
            "size-3.5 shrink-0",
            tone === "reconciliation"
              ? "text-vt-reconciliation"
              : tone === "warning"
                ? "text-vt-warning"
                : "text-vt-muted-text",
          )}
        />
      </div>
      <p
        className={cn(
          "vt-num text-2xl font-semibold leading-none",
          tone === "reconciliation"
            ? "text-vt-reconciliation"
            : tone === "warning"
              ? "text-vt-warning"
              : "text-vt-graphite",
        )}
      >
        {loading || value === undefined ? "—" : nf.format(value)}
      </p>
    </div>
  );
}
