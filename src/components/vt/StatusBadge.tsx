import {
  AlertTriangle, Archive, Ban, CheckCircle2, CircleDashed, Clock, Eye, FlaskConical, Hourglass,
  Loader2, PencilLine, Rocket, Scale, Sparkles, TimerOff, Unplug, XCircle, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  ConnectionEnvironment,
  ConnectionStatus,
  ConnectorAvailability,
  RunMode,
  RunStatus,
  WorkflowStatus,
} from "@/types/verticeApi";

type Tone = "success" | "warning" | "danger" | "info" | "reconciliation" | "draft" | "shadow" | "ai";
interface Spec { label: string; icon: LucideIcon; tone: Tone; spin?: boolean }

const tones: Record<Tone, string> = {
  success: "text-vt-success bg-vt-success-bg",
  warning: "text-vt-warning bg-vt-warning-bg",
  danger: "text-vt-danger bg-vt-danger-bg",
  info: "text-vt-info bg-vt-info-bg",
  reconciliation: "text-vt-reconciliation bg-vt-reconciliation-bg",
  draft: "text-vt-muted-text bg-vt-disabled-bg",
  shadow: "text-vt-info bg-vt-info-bg border border-dashed border-vt-info",
  ai: "text-vt-ai bg-vt-ai-bg",
};

export const WORKFLOW_STATUS: Record<WorkflowStatus, Spec> = {
  draft_only: { label: "Rascunho", icon: PencilLine, tone: "draft" },
  shadow: { label: "Modo sombra", icon: Eye, tone: "shadow" },
  published: { label: "Publicado", icon: Rocket, tone: "success" },
  archived: { label: "Arquivado", icon: Archive, tone: "draft" },
};

export const RUN_STATUS: Record<RunStatus, Spec> = {
  queued: { label: "Na fila", icon: Clock, tone: "draft" },
  running: { label: "Em execução", icon: Loader2, tone: "info", spin: true },
  waiting_approval: { label: "Aguardando aprovação", icon: Hourglass, tone: "warning" },
  requires_reconciliation: { label: "Requer reconciliação", icon: Scale, tone: "reconciliation" },
  succeeded: { label: "Concluído", icon: CheckCircle2, tone: "success" },
  failed: { label: "Falhou", icon: XCircle, tone: "danger" },
  cancelled: { label: "Cancelado", icon: Ban, tone: "draft" },
  expired: { label: "Expirado", icon: TimerOff, tone: "danger" },
};

export const RUN_MODE: Record<RunMode, Spec> = {
  simulation: { label: "Simulação", icon: FlaskConical, tone: "draft" },
  shadow: { label: "Modo sombra", icon: CircleDashed, tone: "shadow" },
  production: { label: "Produção", icon: Rocket, tone: "success" },
};

export const CONNECTOR_AVAILABILITY: Record<ConnectorAvailability, Spec> = {
  available_demo: { label: "Demonstrativo", icon: CheckCircle2, tone: "success" },
  beta_preview: { label: "Prévia Beta", icon: Sparkles, tone: "info" },
  planned: { label: "Planejado", icon: Clock, tone: "draft" },
};

export const CONNECTION_STATUS: Record<ConnectionStatus, Spec> = {
  configured_demo: { label: "Conectada (demo)", icon: CheckCircle2, tone: "success" },
  needs_reauth_demo: { label: "Requer reconexão", icon: AlertTriangle, tone: "warning" },
  disconnected: { label: "Desconectada", icon: Unplug, tone: "draft" },
};

export const CONNECTION_ENVIRONMENT: Record<ConnectionEnvironment, Spec> = {
  production: { label: "Produção", icon: Rocket, tone: "success" },
  shadow: { label: "Modo sombra", icon: CircleDashed, tone: "shadow" },
  draft: { label: "Rascunho", icon: PencilLine, tone: "draft" },
};

type Props =
  | { kind: "workflow"; value: WorkflowStatus; className?: string }
  | { kind: "run"; value: RunStatus; className?: string }
  | { kind: "mode"; value: RunMode; className?: string }
  | { kind: "connector_availability"; value: ConnectorAvailability; className?: string }
  | { kind: "connection_status"; value: ConnectionStatus; className?: string }
  | { kind: "connection_environment"; value: ConnectionEnvironment; className?: string };

export function StatusBadge(props: Props) {
  const spec =
    props.kind === "workflow" ? WORKFLOW_STATUS[props.value]
    : props.kind === "run" ? RUN_STATUS[props.value]
    : props.kind === "mode" ? RUN_MODE[props.value]
    : props.kind === "connector_availability" ? CONNECTOR_AVAILABILITY[props.value]
    : props.kind === "connection_status" ? CONNECTION_STATUS[props.value]
    : CONNECTION_ENVIRONMENT[props.value];
  const Icon = spec.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tones[spec.tone],
        props.className,
      )}
    >
      <Icon aria-hidden className={cn("size-3.5", spec.spin && "animate-spin motion-reduce:animate-none")} />
      {spec.label}
    </span>
  );
}
