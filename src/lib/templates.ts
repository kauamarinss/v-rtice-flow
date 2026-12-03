import type { TemplateKind, TemplateSegment } from "@/types/verticeApi";

export const TEMPLATE_KIND_LABELS: Record<TemplateKind, string> = {
  workflow: "Workflow",
  agent: "Agente de IA",
};

export const TEMPLATE_SEGMENT_ORDER: readonly TemplateSegment[] = [
  "varejo",
  "contabil",
  "comercial",
  "financeiro",
  "operacoes",
];

export const TEMPLATE_SEGMENT_LABELS: Record<TemplateSegment, string> = {
  varejo: "Varejo",
  contabil: "Contábil",
  comercial: "Comercial",
  financeiro: "Financeiro",
  operacoes: "Operações",
};

export const TEMPLATE_SEGMENT_BADGE_CLASSES: Record<TemplateSegment, string> = {
  varejo: "bg-vt-orange-mist text-vt-orange-deep",
  contabil: "bg-vt-info-bg text-vt-info",
  comercial: "bg-vt-success-bg text-vt-success",
  financeiro: "bg-vt-warning-bg text-vt-warning",
  operacoes: "bg-vt-surface-hover text-vt-graphite",
};
