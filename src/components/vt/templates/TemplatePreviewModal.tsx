import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cog,
  ExternalLink,
  FlaskConical,
  Loader2,
  Plug,
  Sparkles,
  Workflow,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useOptionalSession } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import {
  TEMPLATE_KIND_LABELS,
  TEMPLATE_SEGMENT_BADGE_CLASSES,
  TEMPLATE_SEGMENT_LABELS,
} from "@/lib/templates";
import { DEFAULT_ORG_ID } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  ConnectorConnection,
  ConnectorDefinition,
  InstalledTemplateResult,
  TemplateItem,
} from "@/types/verticeApi";

export interface TemplatePreviewModalProps {
  template: TemplateItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connectors: readonly ConnectorDefinition[];
  connections: readonly ConnectorConnection[];
  onInstalled: (result: InstalledTemplateResult) => void;
}

export interface ConnectorDependencyCheck {
  slug: string;
  name: string;
  status: "connected" | "needs_reauth" | "missing";
  accountLabel: string | null;
}

export function evaluateTemplateDependencies(
  requiredSlugs: readonly string[],
  connectors: readonly ConnectorDefinition[],
  connections: readonly ConnectorConnection[],
): ConnectorDependencyCheck[] {
  const catalogBySlug = new Map(connectors.map((c) => [c.slug, c]));

  return requiredSlugs.map((slug) => {
    const def = catalogBySlug.get(slug);
    const matching = connections.filter(
      (c) => c.connector_slug === slug && c.status !== "disabled",
    );
    const active = matching.find((c) => c.status === "active");
    const reauth = matching.find(
      (c) =>
        c.status === "needs_reauth" ||
        c.status === "expired" ||
        c.status === "pending_authorization",
    );

    if (active) {
      return {
        slug,
        name: def?.name ?? slug,
        status: "connected",
        accountLabel: active.account_label,
      };
    }
    if (reauth) {
      return {
        slug,
        name: def?.name ?? slug,
        status: "needs_reauth",
        accountLabel: reauth.account_label,
      };
    }
    return {
      slug,
      name: def?.name ?? slug,
      status: "missing",
      accountLabel: null,
    };
  });
}

export function TemplatePreviewModal({
  template,
  open,
  onOpenChange,
  connectors,
  connections,
  onInstalled,
}: TemplatePreviewModalProps) {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;

  const installMutation = useMutation({
    mutationFn: (templateId: string) => getApiClient().installTemplate(templateId),
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: queryKeys.workflows.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.agents.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.inbox.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.billing.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.settings.notifications(activeOrgId) });

      if (result.kind === "workflow") {
        toast.success(
          `${result.workflow.code} · "${result.workflow.name}" instalado como rascunho${isMockMode ? " (simulação local)" : ""}.`,
        );
      } else {
        toast.success(
          `${result.agent.code} · "${result.agent.name}" instalado no Estúdio de Agentes${isMockMode ? " (simulação local)" : ""}.`,
        );
      }
      onOpenChange(false);
      onInstalled(result);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível instalar o template na organização.");
    },
  });

  if (!template) return null;

  const checks = evaluateTemplateDependencies(
    template.required_connector_slugs,
    connectors,
    connections,
  );
  const readyCount = checks.filter((c) => c.status === "connected").length;
  const pendingCount = checks.length - readyCount;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="template-preview-modal"
          aria-describedby="template-preview-description"
          className="vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(740px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho 100% opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-[11px] font-semibold",
                    template.kind === "agent"
                      ? "bg-vt-ai-bg text-vt-ai"
                      : "bg-vt-surface-hover text-vt-graphite",
                  )}
                >
                  {template.kind === "agent" ? (
                    <Bot aria-hidden className="size-3" />
                  ) : (
                    <Workflow aria-hidden className="size-3" />
                  )}
                  {TEMPLATE_KIND_LABELS[template.kind]}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-pill px-2.5 py-0.5 text-[11px] font-semibold",
                    TEMPLATE_SEGMENT_BADGE_CLASSES[template.segment],
                  )}
                >
                  {TEMPLATE_SEGMENT_LABELS[template.segment]}
                </span>
                <span className="vt-num inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2 py-0.5 text-[11px] font-medium text-vt-muted-text">
                  <Clock aria-hidden className="size-3" />~{template.estimated_setup_minutes} min
                </span>
                {isMockMode && (
                  <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                    <FlaskConical aria-hidden className="size-3" />
                    Modo Protótipo (Mocks Locais)
                  </span>
                )}
              </div>

              <Dialog.Title className="mt-2 font-brand text-[21px] font-bold leading-snug tracking-h2 text-vt-graphite">
                {template.name}
              </Dialog.Title>
              <Dialog.Description
                id="template-preview-description"
                className="mt-1 text-sm text-vt-muted-text"
              >
                {template.short_description}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar prévia do template">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Corpo 100% opaco (#FFFFFF) */}
          <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
            {/* Composição híbrida & destaques */}
            <div className="flex flex-wrap items-center gap-2">
              {template.kind === "workflow" && (
                <span className="vt-num inline-flex items-center gap-1.5 rounded-pill bg-vt-surface-hover px-2.5 py-1 text-xs font-semibold text-vt-graphite">
                  <Cog aria-hidden className="size-3.5 text-vt-muted-text" />
                  {template.deterministic_nodes_count} etapas determinísticas
                </span>
              )}
              <span className="vt-num inline-flex items-center gap-1.5 rounded-pill bg-vt-ai-bg px-2.5 py-1 text-xs font-semibold text-vt-ai">
                <Bot aria-hidden className="size-3.5" />
                {template.ai_nodes_count}{" "}
                {template.kind === "agent" ? "agente especialista/coordenador" : "etapa de IA"}
              </span>
              {template.highlights.map((h) => (
                <span
                  key={h}
                  className="inline-flex items-center gap-1 rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1 text-xs font-medium text-vt-graphite"
                >
                  <Sparkles aria-hidden className="size-3 text-vt-orange-deep" />
                  {h}
                </span>
              ))}
            </div>

            {/* Etapas do fluxo / comportamento */}
            <section className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
              <h3 className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                {template.kind === "agent"
                  ? "Fluxo de raciocínio e governança do agente"
                  : "Etapas incluídas na automação"}
              </h3>
              <ol className="mt-3 space-y-2.5">
                {template.preview_steps.map((step, index) => (
                  <li key={step} className="flex items-start gap-2.5 text-sm text-vt-graphite">
                    <span className="vt-num mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-vt-surface border border-vt-border text-[11px] font-bold text-vt-orange-deep">
                      {index + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Checagem automática de dependências contra /integrations */}
            <section
              data-testid="template-dependencies-section"
              className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Plug aria-hidden className="size-4 text-vt-muted-text" />
                  <h3 className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                    Checagem automática de conectores da organização
                  </h3>
                </div>
                <span
                  data-testid="template-dependencies-summary"
                  className={cn(
                    "vt-num inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-xs font-semibold",
                    pendingCount === 0
                      ? "bg-vt-success-bg text-vt-success"
                      : "bg-vt-warning-bg text-vt-warning",
                  )}
                >
                  {pendingCount === 0 ? (
                    <CheckCircle2 aria-hidden className="size-3.5" />
                  ) : (
                    <AlertTriangle aria-hidden className="size-3.5" />
                  )}
                  {readyCount} de {checks.length} conectados
                </span>
              </div>

              <ul className="mt-3 space-y-2">
                {checks.map((dep) => (
                  <li
                    key={dep.slug}
                    data-testid={`template-dep-${dep.slug}`}
                    data-status={dep.status}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ProviderLogo brandKey={dep.slug} name={dep.name} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-vt-graphite">
                          {dep.name}
                        </p>
                        <p className="truncate text-xs text-vt-muted-text">
                          {dep.status === "connected"
                            ? `Conectado · ${dep.accountLabel}`
                            : dep.status === "needs_reauth"
                              ? `Requer reconexão · ${dep.accountLabel}`
                              : "Nenhuma conta ativa nesta organização"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {dep.status === "connected" ? (
                        <span className="inline-flex items-center gap-1 rounded-pill bg-vt-success-bg px-2.5 py-0.5 text-xs font-semibold text-vt-success">
                          <CheckCircle2 aria-hidden className="size-3.5" />
                          Conectado
                        </span>
                      ) : dep.status === "needs_reauth" ? (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning">
                            <AlertTriangle aria-hidden className="size-3.5" />
                            Reconectar
                          </span>
                          <Link
                            to="/integrations/$slug"
                            params={{ slug: dep.slug }}
                            onClick={() => onOpenChange(false)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-vt-orange-deep hover:underline"
                          >
                            Ajustar
                            <ExternalLink aria-hidden className="size-3" />
                          </Link>
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning">
                            <AlertTriangle aria-hidden className="size-3.5" />
                            Pendente
                          </span>
                          <Link
                            to="/integrations/$slug"
                            params={{ slug: dep.slug }}
                            onClick={() => onOpenChange(false)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-vt-orange-deep hover:underline"
                          >
                            Conectar
                            <ExternalLink aria-hidden className="size-3" />
                          </Link>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {pendingCount > 0 && (
                <p className="mt-3 text-xs leading-relaxed text-vt-muted-text">
                  Você já pode instalar este template em modo{" "}
                  <strong className="font-semibold text-vt-graphite">Rascunho</strong> agora e
                  conectar as contas pendentes em Integrações antes de promover para Modo sombra ou
                  Produção.
                </p>
              )}
            </section>
          </div>

          {/* Rodapé 100% opaco com único CTA primário #B84A1A */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
            <p className="text-xs text-vt-muted-text">
              Instalado sempre em <span className="font-semibold text-vt-graphite">Rascunho</span>,
              sem efeitos externos automáticos.
            </p>
            <div className="flex items-center gap-2">
              <VtButton
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={installMutation.isPending}
              >
                Cancelar
              </VtButton>
              <VtButton
                variant="primary"
                data-testid="install-template-confirm-btn"
                onClick={() => installMutation.mutate(template.id)}
                disabled={installMutation.isPending}
              >
                {installMutation.isPending ? (
                  <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                ) : template.kind === "agent" ? (
                  <Bot aria-hidden className="size-4" />
                ) : (
                  <Workflow aria-hidden className="size-4" />
                )}
                Instalar na organização
              </VtButton>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
