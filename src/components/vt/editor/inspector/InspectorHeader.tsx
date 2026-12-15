import { MousePointerClick } from "lucide-react";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import type { InspectorHeaderBrand } from "@/domain/nodeInspector";
import { cn } from "@/lib/utils";
import type { GraphNode } from "@/types/verticeApi";
import { NODE_KIND_META } from "../graphUtils";
import { NODE_CATEGORY_META, getSubtypeLabel, resolveNodeCategory } from "../nodeCatalog";

export function InspectorEmptyState() {
  return (
    <div
      data-testid="inspector-empty"
      className="flex flex-col items-center justify-center py-10 text-center"
    >
      <span className="mb-3 flex size-11 items-center justify-center rounded-inner-card bg-vt-surface-hover text-vt-muted-text">
        <MousePointerClick aria-hidden className="size-5" />
      </span>
      <p className="font-brand text-[15px] font-semibold text-vt-graphite">
        Selecione uma etapa no grafo
      </p>
      <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-vt-muted-text">
        Clique em qualquer nó do canvas ou linha da lista acessível para editar configuração, mapear
        dados e testar a etapa isoladamente.
      </p>
    </div>
  );
}

export interface InspectorHeaderProps {
  node: GraphNode;
  headerBrand: InspectorHeaderBrand | null;
}

export function InspectorHeader({ node, headerBrand }: InspectorHeaderProps) {
  const meta = NODE_KIND_META[node.kind];
  const category = resolveNodeCategory(node);
  const catMeta = NODE_CATEGORY_META[category];
  const Icon = catMeta.icon;
  const subtypeLabel = getSubtypeLabel(node.subtype);
  const stepKey = typeof node.config["step_key"] === "string" ? node.config["step_key"] : null;

  return (
    <div className="flex items-start gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-[10px]",
          catMeta.iconBoxClass,
        )}
      >
        {headerBrand ? (
          <ProviderLogo brandKey={headerBrand.key} name={headerBrand.name} size="xs" />
        ) : (
          <Icon aria-hidden className="size-4" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn("rounded-pill px-2 py-0.5 text-[11px] font-semibold", catMeta.pillClass)}
          >
            {catMeta.shortLabel}
          </span>
          <span className={cn("rounded-pill px-2 py-0.5 text-[10px] font-medium", meta.pillClass)}>
            {subtypeLabel ?? meta.label}
          </span>
          {stepKey && (
            <code className="rounded bg-vt-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-vt-graphite">
              {stepKey}
            </code>
          )}
        </div>
        <p className="mt-1 truncate font-mono text-[11px] text-vt-muted-text">id: {node.id}</p>
      </div>
    </div>
  );
}
