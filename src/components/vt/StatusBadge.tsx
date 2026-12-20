import {
  AlertTriangle,
  Archive,
  Ban,
  CheckCircle2,
  CircleDashed,
  Clock,
  Eye,
  FlaskConical,
  Hourglass,
  Layers,
  Loader2,
  PencilLine,
  Rocket,
  Scale,
  SkipForward,
  Sparkles,
  TimerOff,
  Unplug,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  AgentStatus,
  AiProviderStatus,
  ConnectionEnvironment,
  ConnectionStatus,
  ConnectorAvailability,
  OrganizationStatus,
  RunMode,
  RunStatus,
  StepStatus,
  SupportTicketSeverity,
  SupportTicketStatus,
  VariableEnvironment,
  WorkflowStatus,
} from "@/types/verticeApi";

type Tone =
  "success" | "warning" | "danger" | "info" | "reconciliation" | "draft" | "shadow" | "ai";
interface Spec {
  label: string;
  icon: LucideIcon;
  tone: Tone;
  spin?: boolean;
}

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

const WORKFLOW_STATUS: Record<WorkflowStatus, Spec> = {
  draft_only: { label: "Rascunho", icon: PencilLine, tone: "draft" },
  shadow: { label: "Modo sombra", icon: Eye, tone: "shadow" },
  published: { label: "Publicado", icon: Rocket, tone: "success" },
  archived: { label: "Arquivado", icon: Archive, tone: "draft" },
};

const RUN_STATUS: Record<RunStatus, Spec> = {
  queued: { label: "Na fila", icon: Clock, tone: "draft" },
  running: { label: "Em execução", icon: Loader2, tone: "info", spin: true },
  waiting_approval: { label: "Aguardando aprovação", icon: Hourglass, tone: "warning" },
  requires_reconciliation: { label: "Requer reconciliação", icon: Scale, tone: "reconciliation" },
  succeeded: { label: "Concluído", icon: CheckCircle2, tone: "success" },
  failed: { label: "Falhou", icon: XCircle, tone: "danger" },
  cancelled: { label: "Cancelado", icon: Ban, tone: "draft" },
  expired: { label: "Expirado", icon: TimerOff, tone: "danger" },
};

const STEP_STATUS: Record<StepStatus, Spec> = {
  ...RUN_STATUS,
  skipped: { label: "Ignorado", icon: SkipForward, tone: "draft" },
};

const RUN_MODE: Record<RunMode, Spec> = {
  simulation: { label: "Simulação", icon: FlaskConical, tone: "draft" },
  shadow: { label: "Modo sombra", icon: CircleDashed, tone: "shadow" },
  production: { label: "Produção", icon: Rocket, tone: "success" },
};

const CONNECTOR_AVAILABILITY: Record<ConnectorAvailability, Spec> = {
  available: { label: "Disponível", icon: CheckCircle2, tone: "success" },
  beta_preview: { label: "Prévia Beta", icon: Sparkles, tone: "info" },
  planned: { label: "Planejado", icon: Clock, tone: "draft" },
};

const CONNECTION_STATUS: Record<ConnectionStatus, Spec> = {
  active: { label: "Ativa", icon: CheckCircle2, tone: "success" },
  pending_authorization: { label: "Aguardando autorização", icon: Hourglass, tone: "info" },
  needs_reauth: { label: "Requer reautorização", icon: AlertTriangle, tone: "warning" },
  expired: { label: "Expirada", icon: TimerOff, tone: "danger" },
  error: { label: "Erro", icon: XCircle, tone: "danger" },
  rate_limited: { label: "Limite excedido", icon: AlertTriangle, tone: "warning" },
  disabled: { label: "Desativada", icon: Unplug, tone: "draft" },
};

const CONNECTION_ENVIRONMENT: Record<ConnectionEnvironment, Spec> = {
  production: { label: "Produção", icon: Rocket, tone: "success" },
  shadow: { label: "Modo sombra", icon: CircleDashed, tone: "shadow" },
  draft: { label: "Rascunho", icon: PencilLine, tone: "draft" },
};

const AI_PROVIDER_STATUS: Record<AiProviderStatus, Spec> = {
  active: { label: "Ativo", icon: CheckCircle2, tone: "success" },
  degraded: { label: "Degradado", icon: AlertTriangle, tone: "warning" },
  disabled: { label: "Desativado", icon: Ban, tone: "draft" },
  planned_local: { label: "Suporte planejado", icon: Clock, tone: "draft" },
};

const VARIABLE_ENVIRONMENT: Record<VariableEnvironment, Spec> = {
  all: { label: "Todos os ambientes", icon: Layers, tone: "info" },
  production: { label: "Produção", icon: Rocket, tone: "success" },
  shadow: { label: "Modo sombra", icon: CircleDashed, tone: "shadow" },
  draft: { label: "Rascunho", icon: PencilLine, tone: "draft" },
};

const AGENT_STATUS: Record<AgentStatus, Spec> = {
  draft: { label: "Rascunho", icon: PencilLine, tone: "draft" },
  shadow: { label: "Modo sombra", icon: Eye, tone: "shadow" },
  active: { label: "Ativo", icon: CheckCircle2, tone: "success" },
  archived: { label: "Arquivado", icon: Archive, tone: "draft" },
};

const ORGANIZATION_STATUS: Record<OrganizationStatus, Spec> = {
  active: { label: "Ativa", icon: CheckCircle2, tone: "success" },
  trial: { label: "Trial", icon: Clock, tone: "info" },
  suspended: { label: "Suspensa", icon: AlertTriangle, tone: "danger" },
};

const TICKET_STATUS: Record<SupportTicketStatus, Spec> = {
  open: { label: "Aberto", icon: AlertTriangle, tone: "warning" },
  in_progress: { label: "Em andamento", icon: Loader2, tone: "info" },
  resolved: { label: "Resolvido", icon: CheckCircle2, tone: "success" },
};

const TICKET_SEVERITY: Record<SupportTicketSeverity, Spec> = {
  high: { label: "Alta", icon: AlertTriangle, tone: "danger" },
  medium: { label: "Média", icon: Clock, tone: "warning" },
  low: { label: "Baixa", icon: CheckCircle2, tone: "info" },
};

type Props =
  | { kind: "workflow"; value: WorkflowStatus; className?: string }
  | { kind: "run"; value: RunStatus; className?: string }
  | { kind: "step"; value: StepStatus; className?: string }
  | { kind: "mode"; value: RunMode; className?: string }
  | { kind: "connector_availability"; value: ConnectorAvailability; className?: string }
  | { kind: "connection_status"; value: ConnectionStatus; className?: string }
  | { kind: "connection_environment"; value: ConnectionEnvironment; className?: string }
  | { kind: "ai_provider_status"; value: AiProviderStatus; className?: string }
  | { kind: "variable_environment"; value: VariableEnvironment; className?: string }
  | { kind: "agent_status"; value: AgentStatus; className?: string }
  | { kind: "organization_status"; value: OrganizationStatus; className?: string }
  | { kind: "ticket_status"; value: SupportTicketStatus; className?: string }
  | { kind: "ticket_severity"; value: SupportTicketSeverity; className?: string };

export function StatusBadge(props: Props) {
  const spec =
    props.kind === "workflow"
      ? WORKFLOW_STATUS[props.value]
      : props.kind === "run"
        ? RUN_STATUS[props.value]
        : props.kind === "step"
          ? STEP_STATUS[props.value]
          : props.kind === "mode"
            ? RUN_MODE[props.value]
            : props.kind === "connector_availability"
              ? CONNECTOR_AVAILABILITY[props.value]
              : props.kind === "connection_status"
                ? CONNECTION_STATUS[props.value]
                : props.kind === "connection_environment"
                  ? CONNECTION_ENVIRONMENT[props.value]
                  : props.kind === "ai_provider_status"
                    ? AI_PROVIDER_STATUS[props.value]
                    : props.kind === "variable_environment"
                      ? VARIABLE_ENVIRONMENT[props.value]
                      : props.kind === "agent_status"
                        ? AGENT_STATUS[props.value]
                        : props.kind === "organization_status"
                          ? ORGANIZATION_STATUS[props.value]
                          : props.kind === "ticket_status"
                            ? TICKET_STATUS[props.value]
                            : TICKET_SEVERITY[props.value];
  const Icon = spec.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tones[spec.tone],
        props.className,
      )}
    >
      <Icon
        aria-hidden
        className={cn("size-3.5", spec.spin && "animate-spin motion-reduce:animate-none")}
      />
      {spec.label}
    </span>
  );
}
