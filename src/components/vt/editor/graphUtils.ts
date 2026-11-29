import {
  Bot,
  CircleDot,
  Cog,
  Flag,
  GitBranch,
  UserCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { decimalToCents } from "@/lib/format";
import type {
  GraphEdge,
  GraphNode,
  NodeKind,
  PatchOp,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";

export const NODE_WIDTH = 216;
export const NODE_HEIGHT = 82;

export type FailureMode = "halt_run" | "quarantine" | "retry_once" | "escalate";

export const FAILURE_MODE_OPTIONS: ReadonlyArray<{
  value: FailureMode;
  label: string;
  helper: string;
}> = [
  {
    value: "quarantine",
    label: "Porta quarantined (isolar exceções)",
    helper: "Retém linhas anômalas sem interromper o processamento das demais.",
  },
  {
    value: "halt_run",
    label: "Interromper execução",
    helper: "Para o fluxo imediatamente em caso de erro determinístico.",
  },
  {
    value: "retry_once",
    label: "1 tentativa controlada (idempotente)",
    helper: "Reexecuta no máximo uma vez usando a mesma chave de idempotência.",
  },
  {
    value: "escalate",
    label: "Escalonar para fila humana",
    helper: "Abre pendência auditável na Central de operações.",
  },
];

export interface NodeKindMeta {
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  iconBoxClass: string;
  pillClass: string;
  accentBorderClass: string;
}

export const NODE_KIND_META: Record<NodeKind, NodeKindMeta> = {
  source: {
    label: "Fonte de entrada",
    shortLabel: "Entrada",
    icon: CircleDot,
    iconBoxClass: "bg-vt-surface-hover text-vt-graphite",
    pillClass: "bg-vt-surface-hover text-vt-muted-text",
    accentBorderClass: "border-vt-border",
  },
  deterministic: {
    label: "Etapa determinística",
    shortLabel: "Determinística",
    icon: Cog,
    iconBoxClass: "bg-vt-surface-hover text-vt-graphite",
    pillClass: "bg-vt-surface-hover text-vt-muted-text",
    accentBorderClass: "border-vt-border",
  },
  ai_agent: {
    label: "Agente de IA",
    shortLabel: "Agente de IA",
    icon: Bot,
    iconBoxClass: "bg-vt-ai-bg text-vt-ai",
    pillClass: "bg-vt-ai-bg text-vt-ai",
    accentBorderClass: "border-vt-ai/35",
  },
  decision: {
    label: "Regra de decisão",
    shortLabel: "Decisão",
    icon: GitBranch,
    iconBoxClass: "bg-vt-surface-hover text-vt-graphite",
    pillClass: "bg-vt-surface-hover text-vt-muted-text",
    accentBorderClass: "border-vt-border",
  },
  approval: {
    label: "Aprovação humana",
    shortLabel: "Aprovação",
    icon: UserCheck,
    iconBoxClass: "bg-vt-warning-bg text-vt-warning",
    pillClass: "bg-vt-warning-bg text-vt-warning",
    accentBorderClass: "border-vt-warning/40",
  },
  action: {
    label: "Ação externa",
    shortLabel: "Ação externa",
    icon: Zap,
    iconBoxClass: "bg-vt-surface-hover text-vt-graphite",
    pillClass: "bg-vt-surface-hover text-vt-muted-text",
    accentBorderClass: "border-vt-border",
  },
  terminal: {
    label: "Desfecho terminal",
    shortLabel: "Desfecho",
    icon: Flag,
    iconBoxClass: "bg-vt-success-bg text-vt-success",
    pillClass: "bg-vt-success-bg text-vt-success",
    accentBorderClass: "border-vt-success/35",
  },
};

export const NODE_KIND_ORDER: readonly NodeKind[] = [
  "source",
  "deterministic",
  "ai_agent",
  "decision",
  "approval",
  "action",
  "terminal",
];

export function hasQuarantinePort(node: GraphNode): boolean {
  return node.config["failure_mode"] === "quarantine" || node.config["quarantine_port"] === true;
}

export function getFailureMode(node: GraphNode): FailureMode {
  const raw = node.config["failure_mode"];
  if (raw === "quarantine" || raw === "halt_run" || raw === "retry_once" || raw === "escalate") {
    return raw;
  }
  return node.config["quarantine_port"] === true ? "quarantine" : "halt_run";
}

export function getNodeConnector(node: GraphNode): string {
  const c = node.config["connector"];
  return typeof c === "string" ? c : "";
}

export function getApprovalCeilingCents(node: GraphNode): number | null {
  const raw = node.config["approval_ceiling_cents"];
  return typeof raw === "number" && Number.isInteger(raw) ? raw : null;
}

export function getApprovalSlaHours(node: GraphNode): number | null {
  const raw = node.config["sla_hours"];
  return typeof raw === "number" && Number.isInteger(raw) ? raw : null;
}

/** Converte entrada BRL (ex.: "15.000,00" ou "15000") para centavos inteiros exatos sem float. */
export function parseBrlInputToCents(raw: string): number | null {
  const trimmed = raw.trim().replace(/^R\$\s*/i, "");
  if (!trimmed) return null;
  let canonical = trimmed;
  if (trimmed.includes(",")) {
    canonical = trimmed.replace(/\./g, "").replace(",", ".");
  } else if (trimmed.includes(".")) {
    const parts = trimmed.split(".");
    const last = parts[parts.length - 1] ?? "";
    canonical = last.length === 3 ? trimmed.replace(/\./g, "") : trimmed;
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(canonical)) return null;
  return decimalToCents(canonical);
}

/** Formata centavos inteiros como string editável pt-BR ("50000,00") sem float. */
export function formatCentsForInput(cents: number | null): string {
  if (cents === null || !Number.isInteger(cents)) return "";
  const neg = cents < 0;
  const abs = BigInt(neg ? -cents : cents);
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${whole.toString()},${frac}`;
}

export function formatEdgeCondition(condition?: string): string | null {
  if (!condition) return null;
  const labels: Record<string, string> = {
    sem_divergencia: "Sem divergência",
    com_divergencia: "Com divergência",
    approved: "Aprovado",
    rejected: "Rejeitado",
    expired: "SLA expirado",
    dentro_do_teto: "Dentro do teto",
    acima_do_teto: "Acima do teto",
    conforme: "Conforme",
    divergente: "Divergente",
    dentro_do_limite: "Dentro do limite",
    acima_do_limite: "Acima do limite",
  };
  return labels[condition] ?? condition;
}

export function cloneGraph(graph: WorkflowGraph): WorkflowGraph {
  return JSON.parse(JSON.stringify(graph)) as WorkflowGraph;
}

export function graphsEqual(a: WorkflowGraph, b: WorkflowGraph): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Gera lista canônica de PatchOp entre o workflow persistido e o rascunho local. */
export function diffWorkflowToPatchOps(
  saved: WorkflowDetail,
  draftName: string,
  draftDescription: string,
  draftGraph: WorkflowGraph,
): PatchOp[] {
  const ops: PatchOp[] = [];

  const metaChanges: { name?: string; description?: string } = {};
  if (draftName !== saved.name) metaChanges.name = draftName;
  if (draftDescription !== saved.description) metaChanges.description = draftDescription;
  if (metaChanges.name !== undefined || metaChanges.description !== undefined) {
    ops.push({ op: "update_metadata", changes: metaChanges });
  }

  const savedNodeMap = new Map(saved.graph.nodes.map((node) => [node.id, node]));
  const draftNodeMap = new Map(draftGraph.nodes.map((node) => [node.id, node]));

  const savedEdgeMap = new Map(saved.graph.edges.map((edge) => [edge.id, edge]));
  const draftEdgeMap = new Map(draftGraph.edges.map((edge) => [edge.id, edge]));

  for (const edge of saved.graph.edges) {
    if (!draftEdgeMap.has(edge.id)) {
      ops.push({ op: "remove_edge", edge_id: edge.id });
    }
  }

  for (const node of saved.graph.nodes) {
    if (!draftNodeMap.has(node.id)) {
      ops.push({ op: "remove_node", node_id: node.id });
    }
  }

  for (const node of draftGraph.nodes) {
    const prev = savedNodeMap.get(node.id);
    if (!prev) {
      ops.push({ op: "add_node", node });
    } else if (JSON.stringify(prev) !== JSON.stringify(node)) {
      const { id: _ignored, ...rest } = node;
      ops.push({ op: "update_node", node_id: node.id, changes: rest });
    }
  }

  for (const edge of draftGraph.edges) {
    const prev = savedEdgeMap.get(edge.id);
    if (!prev) {
      ops.push({ op: "add_edge", edge });
    } else if (JSON.stringify(prev) !== JSON.stringify(edge)) {
      ops.push({ op: "remove_edge", edge_id: edge.id });
      ops.push({ op: "add_edge", edge });
    }
  }

  return ops;
}

export function createNewNodeAndEdge(
  kind: "deterministic" | "ai_agent" | "approval",
  graph: WorkflowGraph,
  selectedNodeId: string | null,
): { node: GraphNode; edge: GraphEdge | null } {
  const prefix =
    kind === "deterministic" ? "det" : kind === "ai_agent" ? "ai" : "apr";
  let seq = graph.nodes.length + 1;
  while (graph.nodes.some((n) => n.id === `${prefix}_step_${seq}`)) {
    seq += 1;
  }
  const id = `${prefix}_step_${seq}`;

  const anchor =
    (selectedNodeId ? graph.nodes.find((n) => n.id === selectedNodeId) : undefined) ??
    [...graph.nodes].reverse().find((n) => n.kind !== "terminal") ??
    graph.nodes[graph.nodes.length - 1];

  const posX = anchor ? anchor.position.x + 276 : 48;
  const posY = anchor ? anchor.position.y + (anchor.kind === "terminal" ? 128 : 0) : 140;

  const defaults: Record<
    "deterministic" | "ai_agent" | "approval",
    { label: string; description: string; config: GraphNode["config"] }
  > = {
    deterministic: {
      label: `Nova etapa determinística ${seq}`,
      description: "Regra verificável e auditável executada antes de ações externas.",
      config: {
        connector: "Motor de Regras Vértice",
        failure_mode: "quarantine",
        quarantine_port: true,
      },
    },
    ai_agent: {
      label: `Novo agente de IA ${seq}`,
      description: "Classifica exceções com evidências estruturadas (sem efeito externo direto).",
      config: {
        connector: "Agente Vértice (IA)",
        failure_mode: "escalate",
      },
    },
    approval: {
      label: `Nova aprovação humana ${seq}`,
      description: "Exige revisão humana com prévia imutável e SLA definido.",
      config: {
        connector: "Alçada Operacional",
        sla_hours: 24,
        approval_ceiling_cents: 1_500_000,
        failure_mode: "escalate",
      },
    },
  };

  const node: GraphNode = {
    id,
    kind,
    label: defaults[kind].label,
    description: defaults[kind].description,
    config: defaults[kind].config,
    position: { x: posX, y: posY },
  };

  const edge: GraphEdge | null =
    anchor && anchor.kind !== "terminal"
      ? {
          id: `${anchor.id}__${id}`,
          source: anchor.id,
          target: id,
        }
      : null;

  return { node, edge };
}

export interface AssistantProposal {
  id: string;
  summary: string;
  mode: "replace" | "append";
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Gera proposta estruturada local para o Assistente Vértice (sem chamada a LLM externo). */
export function buildAssistantProposal(
  prompt: string,
  currentGraph: WorkflowGraph,
  proposalIndex: number,
): AssistantProposal {
  const lower = prompt.toLowerCase();
  const suffix = `s${proposalIndex}`;

  const isBlank = currentGraph.nodes.length === 0;

  // Detecta teto citado no prompt (ex.: "15.000" ou "25000") em centavos inteiros, sem float
  const moneyMatch = /r\$\s*([\d.,]+)/i.exec(prompt);
  const parsedCap = moneyMatch?.[1] ? parseBrlInputToCents(moneyMatch[1]) : null;
  const ceilingCents = parsedCap ?? 1_500_000;

  if (isBlank) {
    const isLogistics = /frete|tms|transporte|refrigerad|log[ií]st|entrega|ct-e/.test(lower);
    const isCredit = /cr[eé]dito|comercial|cliente|limite|receber/.test(lower);
    const isStock = /estoque|ruptura|curva|wms|reposi[cç][aã]o|compra/.test(lower);

    if (isLogistics) {
      const nodes: GraphNode[] = [
        {
          id: `src_tms_${suffix}`,
          kind: "source",
          label: "Eventos de transporte (TMS)",
          description: "Ingestão de ocorrências de entrega e telemetria de carga.",
          config: { connector: "TMS · Eventos", failure_mode: "retry_once" },
          position: { x: 24, y: 140 },
        },
        {
          id: `det_sla_${suffix}`,
          kind: "deterministic",
          label: "Validar janela de SLA e temperatura",
          description: "Isola leituras inválidas na porta quarantined sem parar o monitoramento.",
          config: {
            connector: "Motor Logístico Vértice",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
          position: { x: 300, y: 140 },
        },
        {
          id: `ai_risk_${suffix}`,
          kind: "ai_agent",
          label: "Classificador de risco de atraso (IA)",
          description: "Prioriza ocorrências críticas e redige resumo operacional.",
          config: { connector: "Agente Logístico Vértice (IA)", failure_mode: "escalate" },
          position: { x: 576, y: 140 },
        },
        {
          id: `apr_ops_${suffix}`,
          kind: "approval",
          label: "Alçada de torre de controle",
          description: "Autoriza redespacho ou plano de contingência refrigerada.",
          config: {
            connector: "Torre de Controle Logística",
            sla_hours: 4,
            approval_ceiling_cents: ceilingCents,
            failure_mode: "escalate",
          },
          position: { x: 852, y: 140 },
        },
        {
          id: `t_resolved_${suffix}`,
          kind: "terminal",
          label: "Plano de contingência acionado",
          description: "Ocorrência registrada com trilha auditável no TMS.",
          config: { connector: "TMS · Contingência", failure_mode: "halt_run" },
          position: { x: 1128, y: 76 },
        },
        {
          id: `t_dismissed_${suffix}`,
          kind: "terminal",
          label: "Encerrado dentro do SLA",
          description: "Sem necessidade de intervenção externa.",
          config: { connector: "TMS · Auditoria", failure_mode: "halt_run" },
          position: { x: 1128, y: 216 },
        },
      ];
      return {
        id: `prop_${suffix}`,
        mode: "replace",
        summary:
          "Estruturei um fluxo híbrido de monitoramento logístico com porta de quarentena para dados inconsistentes, agente de IA para classificação de risco e alçada da torre de controle.",
        nodes,
        edges: [
          { id: `src_tms_${suffix}__det_sla_${suffix}`, source: `src_tms_${suffix}`, target: `det_sla_${suffix}` },
          { id: `det_sla_${suffix}__ai_risk_${suffix}`, source: `det_sla_${suffix}`, target: `ai_risk_${suffix}` },
          { id: `ai_risk_${suffix}__apr_ops_${suffix}`, source: `ai_risk_${suffix}`, target: `apr_ops_${suffix}` },
          { id: `apr_ops_${suffix}__t_resolved_${suffix}`, source: `apr_ops_${suffix}`, target: `t_resolved_${suffix}`, condition: "approved" },
          { id: `apr_ops_${suffix}__t_dismissed_${suffix}`, source: `apr_ops_${suffix}`, target: `t_dismissed_${suffix}`, condition: "rejected" },
        ],
      };
    }

    if (isCredit || isStock) {
      const titlePrefix = isCredit ? "Análise de crédito B2B" : "Reposição de estoque";
      const nodes: GraphNode[] = [
        {
          id: `src_erp_${suffix}`,
          kind: "source",
          label: isCredit ? "Pedido retido + títulos ERP" : "Saldo WMS + giro 90 dias",
          description: "Captura dados transacionais verificados no ERP.",
          config: { connector: isCredit ? "ERP · Contas a Receber" : "WMS · Posição", failure_mode: "retry_once" },
          position: { x: 24, y: 140 },
        },
        {
          id: `det_rule_${suffix}`,
          kind: "deterministic",
          label: isCredit ? "Calcular exposição e limite" : "Filtrar itens críticos e lote",
          description: "Aplica política determinística e isola cadastros inválidos em quarentena.",
          config: { connector: "Motor de Regras Vértice", failure_mode: "quarantine", quarantine_port: true },
          position: { x: 300, y: 140 },
        },
        {
          id: `ai_memo_${suffix}`,
          kind: "ai_agent",
          label: isCredit ? "Parecerista de crédito (IA)" : "Projeção de demanda (IA)",
          description: "Sintetiza evidências e recomenda decisão auditável.",
          config: { connector: "Agente Vértice (IA)", failure_mode: "escalate" },
          position: { x: 576, y: 140 },
        },
        {
          id: `apr_com_${suffix}`,
          kind: "approval",
          label: isCredit ? "Comitê comercial" : "Aprovação de suprimentos",
          description: "Revisão humana obrigatória acima do teto definido.",
          config: {
            connector: isCredit ? "Alçada Comercial" : "Alçada Compras",
            sla_hours: 12,
            approval_ceiling_cents: ceilingCents,
            failure_mode: "escalate",
          },
          position: { x: 852, y: 140 },
        },
        {
          id: `t_ok_${suffix}`,
          kind: "terminal",
          label: isCredit ? "Pedido liberado no ERP" : "Ordem emitida no ERP",
          description: "Fluxo finalizado após aprovação auditada.",
          config: { connector: "SAP S/4HANA", failure_mode: "halt_run" },
          position: { x: 1128, y: 76 },
        },
        {
          id: `t_rej_${suffix}`,
          kind: "terminal",
          label: isCredit ? "Retido para garantia" : "Bloqueado pela alçada",
          description: "Desfecho de contenção sem efeito externo.",
          config: { connector: "Governança Vértice", failure_mode: "halt_run" },
          position: { x: 1128, y: 216 },
        },
      ];
      return {
        id: `prop_${suffix}`,
        mode: "replace",
        summary: `Estruturei um rascunho inicial para ${titlePrefix} combinando validação determinística com porta de quarentena, parecer de agente de IA e aprovação humana.`,
        nodes,
        edges: [
          { id: `src_erp_${suffix}__det_rule_${suffix}`, source: `src_erp_${suffix}`, target: `det_rule_${suffix}` },
          { id: `det_rule_${suffix}__ai_memo_${suffix}`, source: `det_rule_${suffix}`, target: `ai_memo_${suffix}` },
          { id: `ai_memo_${suffix}__apr_com_${suffix}`, source: `ai_memo_${suffix}`, target: `apr_com_${suffix}` },
          { id: `apr_com_${suffix}__t_ok_${suffix}`, source: `apr_com_${suffix}`, target: `t_ok_${suffix}`, condition: "approved" },
          { id: `apr_com_${suffix}__t_rej_${suffix}`, source: `apr_com_${suffix}`, target: `t_rej_${suffix}`, condition: "rejected" },
        ],
      };
    }

    // Default fiscal/financeiro/conciliação blueprint
    const nodes: GraphNode[] = [
      {
        id: `src_doc_${suffix}`,
        kind: "source",
        label: "Captura de documentos / DDA",
        description: "Leitura estruturada de boletos, XMLs ou títulos recebidos.",
        config: { connector: "Banco DDA / SEFAZ", failure_mode: "quarantine", quarantine_port: true },
        position: { x: 24, y: 76 },
      },
      {
        id: `src_erp_${suffix}`,
        kind: "source",
        label: "Pedidos e títulos no ERP",
        description: "Consulta pedidos aprovados e condições contratuais.",
        config: { connector: "SAP S/4HANA · FI/MM", failure_mode: "retry_once" },
        position: { x: 24, y: 216 },
      },
      {
        id: `det_match_${suffix}`,
        kind: "deterministic",
        label: "Cruzar valores e CNPJ (Quarentena)",
        description: "Confere CNPJ, vencimento e valor; isola anomalias na porta quarantined.",
        config: { connector: "Motor Fiscal Vértice", failure_mode: "quarantine", quarantine_port: true },
        position: { x: 300, y: 146 },
      },
      {
        id: `ai_audit_${suffix}`,
        kind: "ai_agent",
        label: "Analista de exceções fiscais (IA)",
        description: "Explica divergências encontradas e propõe liberação ou glosa.",
        config: { connector: "Agente Fiscal Vértice (IA)", failure_mode: "escalate" },
        position: { x: 576, y: 146 },
      },
      {
        id: `apr_fin_${suffix}`,
        kind: "approval",
        label: "Aprovação financeira",
        description: "Exige alçada humana para divergências ou valores acima do teto.",
        config: {
          connector: "Controladoria · Alçada AP",
          sla_hours: 24,
          approval_ceiling_cents: ceilingCents,
          failure_mode: "escalate",
        },
        position: { x: 852, y: 146 },
      },
      {
        id: `t_ok_${suffix}`,
        kind: "terminal",
        label: "Liberado para pagamento no ERP",
        description: "Escrituração autorizada com chave de idempotência.",
        config: { connector: "SAP S/4HANA · FI", failure_mode: "halt_run" },
        position: { x: 1128, y: 76 },
      },
      {
        id: `t_hold_${suffix}`,
        kind: "terminal",
        label: "Retido / contestação aberta",
        description: "Bloqueado sem impacto financeiro.",
        config: { connector: "Controladoria · Glosa", failure_mode: "halt_run" },
        position: { x: 1128, y: 216 },
      },
    ];

    return {
      id: `prop_${suffix}`,
      mode: "replace",
      summary:
        "Montei uma arquitetura híbrida inicial com 2 fontes, validação determinística com porta de quarentena, agente de IA para exceções e alçada financeira auditável.",
      nodes,
      edges: [
        { id: `src_doc_${suffix}__det_match_${suffix}`, source: `src_doc_${suffix}`, target: `det_match_${suffix}` },
        { id: `src_erp_${suffix}__det_match_${suffix}`, source: `src_erp_${suffix}`, target: `det_match_${suffix}` },
        { id: `det_match_${suffix}__ai_audit_${suffix}`, source: `det_match_${suffix}`, target: `ai_audit_${suffix}` },
        { id: `ai_audit_${suffix}__apr_fin_${suffix}`, source: `ai_audit_${suffix}`, target: `apr_fin_${suffix}` },
        { id: `apr_fin_${suffix}__t_ok_${suffix}`, source: `apr_fin_${suffix}`, target: `t_ok_${suffix}`, condition: "approved" },
        { id: `apr_fin_${suffix}__t_hold_${suffix}`, source: `apr_fin_${suffix}`, target: `t_hold_${suffix}`, condition: "rejected" },
      ],
    };
  }

  // Incremental proposal when the graph already has nodes
  const maxX = Math.max(...currentGraph.nodes.map((n) => n.position.x), 24);
  const anchor =
    [...currentGraph.nodes].reverse().find((n) => n.kind !== "terminal") ??
    currentGraph.nodes[currentGraph.nodes.length - 1]!;
  const baseY = anchor.position.y + 128;

  const wantsQuarantine = /quarentena|isol|exce[cç]|cadastr|cnpj/.test(lower);
  const wantsApproval = /aprova|al[cç]ada|teto|ger[eê]ncia|comit[eê]|sla/.test(lower);
  const wantsAi = /ia|agente|classif|parecer|analis|explic/.test(lower);

  const proposedNodes: GraphNode[] = [];
  const proposedEdges: GraphEdge[] = [];
  let cursorX = maxX + 276;
  let prevId: string | null = anchor.kind !== "terminal" ? anchor.id : null;

  if (wantsQuarantine || (!wantsAi && !wantsApproval)) {
    const detId = `det_assist_${suffix}`;
    proposedNodes.push({
      id: detId,
      kind: "deterministic",
      label: "Validação cadastral com quarentena",
      description: `Etapa gerada para: "${prompt.slice(0, 90)}"`,
      config: {
        connector: "Motor de Validação Vértice",
        failure_mode: "quarantine",
        quarantine_port: true,
      },
      position: { x: cursorX, y: baseY },
    });
    if (prevId) {
      proposedEdges.push({ id: `${prevId}__${detId}`, source: prevId, target: detId });
    }
    prevId = detId;
    cursorX += 276;
  }

  if (wantsAi || (!wantsQuarantine && !wantsApproval)) {
    const aiId = `ai_assist_${suffix}`;
    proposedNodes.push({
      id: aiId,
      kind: "ai_agent",
      label: "Agente de triagem e parecer (IA)",
      description: "Resume evidências determinísticas e recomenda encaminhamento sem executar escrita externa.",
      config: { connector: "Agente Vértice (IA)", failure_mode: "escalate" },
      position: { x: cursorX, y: baseY },
    });
    if (prevId) {
      proposedEdges.push({ id: `${prevId}__${aiId}`, source: prevId, target: aiId });
    }
    prevId = aiId;
    cursorX += 276;
  }

  if (wantsApproval || (!wantsQuarantine && !wantsAi)) {
    const aprId = `apr_assist_${suffix}`;
    proposedNodes.push({
      id: aprId,
      kind: "approval",
      label: "Revisão de alçada operacional",
      description: "Aprovação humana com prévia imutável e SLA controlado.",
      config: {
        connector: "Alçada Operacional",
        sla_hours: 12,
        approval_ceiling_cents: ceilingCents,
        failure_mode: "escalate",
      },
      position: { x: cursorX, y: baseY },
    });
    if (prevId) {
      proposedEdges.push({ id: `${prevId}__${aprId}`, source: prevId, target: aprId });
    }
  }

  return {
    id: `prop_${suffix}`,
    mode: "append",
    summary: `Preparei ${proposedNodes.length} nova(s) etapa(s) para complementar o fluxo atual mantendo separação entre regras determinísticas, IA e governança humana.`,
    nodes: proposedNodes,
    edges: proposedEdges,
  };
}
