import { Link } from "@tanstack/react-router";
import { ArrowUpRight, KeyRound, Link2, Zap } from "lucide-react";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  getConnectorIcon,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import type { ConnectorConnection, ConnectorDefinition } from "@/types/verticeApi";

export interface ConnectorCardProps {
  connector: ConnectorDefinition;
  connections: ConnectorConnection[];
  onConfigure: () => void;
}

export function ConnectorCard({
  connector,
  connections,
  onConfigure,
}: ConnectorCardProps) {
  const Icon = getConnectorIcon(connector.icon_key);
  const triggerCount = connector.capabilities.filter((cap) => cap.kind === "trigger").length;
  const actionCount = connector.capabilities.filter((cap) => cap.kind === "action").length;
  const activeCount = connections.filter((c) => c.status !== "disabled").length;
  const needsReauthCount = connections.filter(
    (c) =>
      c.status === "needs_reauth" ||
      c.status === "expired" ||
      c.status === "pending_authorization",
  ).length;

  return (
    <OpaqueSurface
      variant="card"
      interactive
      data-testid={`connector-card-${connector.slug}`}
      className="flex h-full flex-col gap-4"
    >
      <div className="space-y-3">
        {/* Topo limpo: logotipo oficial à esquerda + pílula de categoria centralizada no mesmo eixo */}
        <div
          data-testid={`connector-card-header-${connector.slug}`}
          className="flex items-center justify-between gap-3"
        >
          <ProviderLogo
            brandKey={connector.slug}
            name={connector.name}
            size="lg"
            fallbackIcon={Icon}
          />
          <span
            data-testid={`connector-card-category-${connector.slug}`}
            title={CONNECTOR_CATEGORY_LABELS[connector.category]}
            className="inline-flex max-w-[65%] items-center truncate rounded-pill bg-vt-surface-hover px-2.5 py-1 text-[11px] font-medium text-vt-muted-text"
          >
            {CONNECTOR_CATEGORY_LABELS[connector.category]}
          </span>
        </div>

        {/* Nome e descrição */}
        <div>
          <h2 className="font-brand text-[17px] font-bold leading-snug tracking-h3 text-vt-graphite">
            <Link
              to="/integrations/$slug"
              params={{ slug: connector.slug }}
              className="transition-colors hover:text-vt-orange-deep"
            >
              {connector.name}
            </Link>
          </h2>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-vt-muted-text">
            {connector.short_description}
          </p>
        </div>
      </div>

      {/* Bloco inferior ancorado na base para altura idêntica na grade */}
      <div className="mt-auto space-y-3">
        {/* Bloco interno concêntrico (14px): contas conectadas + gatilhos/ações */}
        <div className="space-y-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-vt-muted-text">
              <Link2 aria-hidden className="size-3.5" />
              Contas na empresa
            </span>
            <span
              data-testid={`connector-card-count-${connector.slug}`}
              className={cn(
                "vt-num font-semibold",
                needsReauthCount > 0
                  ? "text-vt-warning"
                  : activeCount > 0
                    ? "text-vt-success"
                    : "text-vt-muted-text",
              )}
            >
              {connections.length === 0
                ? "Nenhuma"
                : `${connections.length} ${connections.length === 1 ? "conta" : "contas"}`}
              {needsReauthCount > 0 && ` · ${needsReauthCount} reconectar`}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle pt-2 text-xs">
            <span className="vt-num inline-flex items-center gap-1 font-medium text-vt-graphite">
              <Zap aria-hidden className="size-3.5 text-vt-muted-text" />
              {triggerCount} {triggerCount === 1 ? "gatilho" : "gatilhos"} · {actionCount}{" "}
              {actionCount === 1 ? "ação" : "ações"}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-vt-muted-text">
              <KeyRound aria-hidden className="size-3" />
              {CONNECTOR_AUTH_TYPE_LABELS[connector.auth_type]}
            </span>
          </div>
        </div>

        {/* Rodapé balanceado: selo de disponibilidade à esquerda + ação Configurar à direita */}
        <div
          data-testid={`connector-card-footer-${connector.slug}`}
          className="flex items-center justify-between gap-3 border-t border-vt-border-subtle pt-3"
        >
          <StatusBadge kind="connector_availability" value={connector.availability} />
          <VtButton
            size="sm"
            variant="secondary"
            data-testid={`connector-configure-${connector.slug}`}
            onClick={onConfigure}
          >
            Configurar
            <ArrowUpRight aria-hidden className="size-3.5" />
          </VtButton>
        </div>
      </div>
    </OpaqueSurface>
  );
}
