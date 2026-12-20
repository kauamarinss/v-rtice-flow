import type {
  Approval,
  ExternalOp,
  GraphEdge,
  GraphNode,
  JsonValue,
  QuarantineRecord,
  RunDetail,
  RunStep,
  StepAuditNote,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";
import type { MockStore } from "./store";
import {
  DEFAULT_ORG_ID,
  PRISMA_ORG_ID,
  VANGUARDA_ORG_ID,
  buildDefaultSession,
  buildSeedAdminAuditLogs,
  buildSeedOrganizations,
  buildSeedSupportTickets,
} from "./tenants";
import { buildSeedConnections, buildSeedMcpDomainRules, buildSeedVariables } from "./integrations";
import { buildSeedAgents, buildSeedAiData } from "./ai";
import { DEMO_MFA_RECOVERY_CODE } from "./demoCredentials";
import { buildSeedAuditEvents } from "./audit";
import { buildSeedTeamData } from "./team";

const n = (
  id: string,
  kind: GraphNode["kind"],
  label: string,
  x: number,
  y: number,
  description?: string,
  config: GraphNode["config"] = {},
  binding?: Partial<
    Pick<
      GraphNode,
      | "category"
      | "subtype"
      | "connection_id"
      | "connector_slug"
      | "capability_key"
      | "agent_id"
      | "provider_id"
    >
  >,
): GraphNode => ({
  id,
  kind,
  label,
  position: { x, y },
  config,
  ...(description ? { description } : {}),
  ...(binding ?? {}),
});

const e = (source: string, target: string, condition?: string): GraphEdge => ({
  id: `${source}__${target}`,
  source,
  target,
  ...(condition ? { condition } : {}),
});

const DEMO_REFERENCE_AT = "2026-11-29T15:00:00Z";

/** Gera 60 dias de atividade determinística (PRNG fixo) para os gráficos demonstrativos. */
function createActivity(
  referenceAt: string,
  initialSeed = 20261129,
  volumeFactor = 1,
): [number, number, number][] {
  let seed = initialSeed;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const end = Math.floor(Date.parse(referenceAt) / 60000);
  const out: [number, number, number][] = [];
  const hourWeight = (h: number) => (h < 6 ? 0.08 : h < 12 ? 1 : h < 18 ? 0.85 : 0.3);
  for (let m = end - 60 * 24 * 60; m < end; m += 60) {
    const d = new Date(m * 60000);
    const h = (d.getUTCHours() + 21) % 24; // horário de Brasília
    const weekend = [0, 6].includes(d.getUTCDay());
    const growth = 0.75 + 0.25 * ((m - (end - 86400)) / 86400 + 1);
    const count = Math.round(
      rnd() * 5 * volumeFactor * hourWeight(h) * (weekend ? 0.35 : 1) * growth,
    );
    for (let i = 0; i < count; i++) {
      const r = rnd();
      const dept = r < 0.45 ? 0 : r < 0.72 ? 1 : r < 0.9 ? 2 : 3;
      const o = rnd();
      out.push([m + Math.floor(rnd() * 60), dept, o < 0.86 ? 0 : o < 0.93 ? 1 : 2]);
    }
  }
  return out;
}

export function buildThreeWayMatchGraph(): WorkflowGraph {
  return {
    nodes: [
      n(
        "src_nfe_xml",
        "source",
        "XML da NFe",
        24,
        24,
        "Captura do XML autorizado pela SEFAZ (chave de 44 dígitos).",
        {
          step_key: "parse_nfe",
          connector: "SEFAZ · DistDFe / XML NFe",
          failure_mode: "quarantine",
          quarantine_port: true,
        },
        {
          category: "trigger",
          subtype: "trigger_webhook",
          connection_id: "conn_atlas_sefaz_01",
          connector_slug: "custom-rest-api",
          capability_key: "parse_nfe",
        },
      ),
      n(
        "src_po_erp",
        "source",
        "Pedido de Compra no ERP",
        24,
        152,
        "Leitura do pedido aprovado e condições comerciais.",
        {
          step_key: "fetch_po",
          connector: "SAP S/4HANA · MM (Pedido)",
          writes_external: false,
          failure_mode: "retry_once",
        },
        {
          category: "action",
          subtype: "action_connector",
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "fetch_po",
        },
      ),
      n(
        "src_dock_wms",
        "source",
        "Conferência Física na Doca/WMS",
        24,
        280,
        "Quantidades efetivamente recebidas e avarias.",
        {
          step_key: "fetch_receipt",
          connector: "WMS · Conferência de Doca",
          writes_external: false,
          failure_mode: "retry_once",
        },
        {
          category: "action",
          subtype: "action_connector",
          connection_id: "conn_atlas_wms_01",
          connector_slug: "erp-wms-generico",
          capability_key: "fetch_receipt",
        },
      ),
      n(
        "normalize",
        "deterministic",
        "Normalizar e casar itens",
        300,
        152,
        "Correlaciona NCM, SKU, quantidades e preços unitários, isolando anomalias cadastrais.",
        {
          connector: "Motor Fiscal Vértice",
          failure_mode: "quarantine",
          quarantine_port: true,
        },
        {
          category: "data",
          subtype: "data_map",
        },
      ),
      n(
        "match_engine",
        "deterministic",
        "Motor 3-Way Match",
        576,
        152,
        "Aplica tolerâncias de preço (±0,5%) e quantidade (±1 un).",
        {
          price_tolerance_bp: 50,
          qty_tolerance_units: 1,
          connector: "Motor 3-Way Match Vértice",
          failure_mode: "quarantine",
          quarantine_port: true,
        },
        {
          category: "data",
          subtype: "data_map",
        },
      ),
      n(
        "decision_match",
        "decision",
        "Houve divergência?",
        852,
        152,
        "Avalia se todos os itens estão dentro da tolerância contratual.",
        {
          connector: "Regra Determinística",
          switch_field: "{{match_engine.match_status}}",
          switch_cases_json: JSON.stringify([
            { match: "sem_divergencia", label: "Sem divergência" },
            { match: "com_divergencia", label: "Com divergência" },
          ]),
          failure_mode: "halt_run",
        },
        {
          category: "logic",
          subtype: "logic_switch",
        },
      ),
      n(
        "ai_divergence",
        "ai_agent",
        "Analista de divergências (IA)",
        1128,
        224,
        "Classifica a divergência e sugere glosa ou liberação com evidências.",
        {
          connector: "Agente Fiscal Vértice (IA)",
          failure_mode: "escalate",
        },
        {
          category: "ai",
          subtype: "ai_analyze",
          agent_id: "agt_atlas_01",
        },
      ),
      n(
        "approval_ap",
        "approval",
        "Aprovação do comprador",
        1404,
        224,
        "SLA de 24h úteis com prévia auditável por item.",
        {
          sla_hours: 24,
          approval_ceiling_cents: 5_000_000,
          connector: "Alçada Compras / Contas a Pagar",
          failure_mode: "escalate",
        },
        {
          category: "governance",
          subtype: "gov_approval",
        },
      ),
      n(
        "t_clean_match",
        "terminal",
        "Match limpo — lançar no ERP",
        1680,
        24,
        "Sem divergência: lançamento automático auditado.",
        {
          connector: "SAP S/4HANA · MIRO",
          failure_mode: "halt_run",
        },
        {
          category: "governance",
          subtype: "gov_terminal",
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "post_miro_invoice",
        },
      ),
      n(
        "t_release_erp",
        "terminal",
        "Liberação aprovada no ERP",
        1680,
        152,
        "Pagamento liberado após aprovação humana do lote.",
        {
          connector: "SAP S/4HANA · MIRO",
          failure_mode: "halt_run",
        },
        {
          category: "governance",
          subtype: "gov_terminal",
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "post_miro_invoice",
        },
      ),
      n(
        "t_reject_glosa",
        "terminal",
        "Rejeição / glosa ao fornecedor",
        1680,
        280,
        "Divergência recusada com aviso formal de glosa.",
        {
          connector: "Portal Fornecedores · Glosa",
          failure_mode: "halt_run",
        },
        {
          category: "governance",
          subtype: "gov_terminal",
        },
      ),
      n(
        "t_sla_escalation",
        "terminal",
        "Escalonamento por SLA expirado",
        1680,
        408,
        "Prazo de 24h vencido: encaminhado à controladoria.",
        {
          connector: "Slack · Alertas Controladoria",
          failure_mode: "escalate",
        },
        {
          category: "governance",
          subtype: "gov_terminal",
          connection_id: "conn_atlas_slack_01",
          connector_slug: "slack",
          capability_key: "slack_post_message",
        },
      ),
    ],
    edges: [
      e("src_nfe_xml", "src_po_erp"),
      e("src_nfe_xml", "src_dock_wms"),
      e("src_nfe_xml", "normalize"),
      e("src_po_erp", "normalize"),
      e("src_dock_wms", "normalize"),
      e("normalize", "match_engine"),
      e("match_engine", "decision_match"),
      e("decision_match", "t_clean_match", "sem_divergencia"),
      e("decision_match", "ai_divergence", "com_divergencia"),
      e("ai_divergence", "approval_ap"),
      e("approval_ap", "t_release_erp", "approved"),
      e("approval_ap", "t_reject_glosa", "rejected"),
      e("approval_ap", "t_sla_escalation", "expired"),
    ],
  };
}

export function buildAntiRuptureCurveAGraph(): WorkflowGraph {
  return {
    nodes: [
      n(
        "src_stock",
        "source",
        "Posição de estoque (WMS)",
        24,
        72,
        "Saldo livre, trânsito e estoque de segurança por CD.",
        {
          connector: "WMS · Posição de Estoque",
          cron_expression: "0 7 * * 1-5",
          timezone: "America/Sao_Paulo",
          failure_mode: "retry_once",
        },
        {
          category: "trigger",
          subtype: "trigger_schedule",
          connection_id: "conn_atlas_wms_01",
          connector_slug: "erp-wms-generico",
          capability_key: "fetch_stock_position",
        },
      ),
      n(
        "src_sales",
        "source",
        "Histórico de vendas 90 dias",
        24,
        200,
        "Consumo diário médio e sazonalidade dos últimos 90d.",
        {
          connector: "SAP S/4HANA · Faturamento & Giro",
          writes_external: false,
          failure_mode: "retry_once",
        },
        {
          category: "action",
          subtype: "action_connector",
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "fetch_po",
        },
      ),
      n(
        "abc_filter",
        "deterministic",
        "Filtrar Curva A",
        300,
        136,
        "Seleciona SKUs Curva A e isola cadastros incompletos em quarentena.",
        {
          connector: "Classificador ABC Vértice",
          failure_mode: "quarantine",
          quarantine_port: true,
        },
        {
          category: "data",
          subtype: "data_filter",
        },
      ),
      n(
        "ai_forecast",
        "ai_agent",
        "Projeção de ruptura (IA)",
        576,
        136,
        "Estima dias de cobertura e risco de ruptura por SKU.",
        {
          connector: "Agente de Demanda Vértice (IA)",
          failure_mode: "escalate",
        },
        {
          category: "ai",
          subtype: "ai_analyze",
          agent_id: "agt_atlas_02",
        },
      ),
      n(
        "build_po",
        "deterministic",
        "Montar sugestão de pedido",
        852,
        136,
        "Respeita lote mínimo, múltiplo e lead time do fornecedor.",
        {
          connector: "Motor de Compras Vértice",
          failure_mode: "quarantine",
          quarantine_port: true,
        },
        {
          category: "data",
          subtype: "data_map",
        },
      ),
      n(
        "budget_lock",
        "decision",
        "Dentro do teto orçamentário?",
        1128,
        136,
        "Verifica se o lote sugerido respeita o teto de R$ 250.000,00.",
        {
          budget_cap_cents: 25_000_000,
          connector: "Trava Orçamentária",
          switch_field: "{{build_po.budget_status}}",
          switch_cases_json: JSON.stringify([
            { match: "dentro_do_teto", label: "Dentro do teto" },
            { match: "acima_do_teto", label: "Acima do teto" },
          ]),
          failure_mode: "halt_run",
        },
        {
          category: "logic",
          subtype: "logic_switch",
        },
      ),
      n(
        "approval_budget",
        "approval",
        "Aprovação da gerência",
        1404,
        240,
        "Exige alçada gerencial para compras acima do teto.",
        {
          sla_hours: 12,
          approval_ceiling_cents: 25_000_000,
          connector: "Alçada Gerência de Compras",
          failure_mode: "escalate",
        },
        {
          category: "governance",
          subtype: "gov_approval",
        },
      ),
      n(
        "act_send_po",
        "action",
        "Emitir pedido no ERP",
        1680,
        72,
        "Cria ordem de compra ME21N com chave de idempotência.",
        {
          connector: "SAP S/4HANA · ME21N",
          failure_mode: "halt_run",
        },
        {
          category: "action",
          subtype: "action_connector",
          connection_id: "conn_atlas_sap_01",
          connector_slug: "sap-s4hana",
          capability_key: "create_purchase_order",
        },
      ),
      n(
        "t_done",
        "terminal",
        "Reposição emitida",
        1956,
        72,
        "Pedido confirmado e disponibilizado ao fornecedor.",
        {
          connector: "SAP S/4HANA · Compras",
          failure_mode: "halt_run",
        },
        {
          category: "governance",
          subtype: "gov_terminal",
        },
      ),
      n(
        "t_blocked",
        "terminal",
        "Bloqueado por orçamento",
        1680,
        296,
        "Solicitação retida por decisão da alçada.",
        {
          connector: "Governança Orçamentária",
          failure_mode: "halt_run",
        },
        {
          category: "governance",
          subtype: "gov_terminal",
        },
      ),
    ],
    edges: [
      e("src_stock", "src_sales"),
      e("src_stock", "abc_filter"),
      e("src_sales", "abc_filter"),
      e("abc_filter", "ai_forecast"),
      e("ai_forecast", "build_po"),
      e("build_po", "budget_lock"),
      e("budget_lock", "act_send_po", "dentro_do_teto"),
      e("budget_lock", "approval_budget", "acima_do_teto"),
      e("approval_budget", "act_send_po", "approved"),
      e("approval_budget", "t_blocked", "rejected"),
      e("act_send_po", "t_done"),
    ],
  };
}

export function syncWorkflowGraphCounts(w: WorkflowDetail): WorkflowDetail {
  const total = w.graph.nodes.length;
  const ai = w.graph.nodes.filter((node) => node.kind === "ai_agent").length;
  w.node_count = total;
  w.ai_node_count = ai;
  w.deterministic_node_count = total - ai;
  return w;
}

const addMs = (iso: string, offsetMs: number): string =>
  new Date(Date.parse(iso) + offsetMs).toISOString();

interface SeedStepOverride {
  status?: RunDetail["status"];
  duration_ms?: number | null;
  output_summary?: string;
  quarantined_rows_count?: number;
  idempotency_key?: string | null;
  input_payload?: Record<string, JsonValue>;
  output_payload?: Record<string, JsonValue>;
  audit_notes?: StepAuditNote[];
}

function buildSeedSteps(
  wf: WorkflowDetail,
  nodeIds: string[],
  runStartedAt: string,
  mode: RunDetail["mode"],
  reference: string,
  overrides: Record<string, SeedStepOverride> = {},
): RunStep[] {
  const nodeMap = new Map(wf.graph.nodes.map((node) => [node.id, node]));
  let cursorMs = 0;

  return nodeIds.map((nodeId, idx) => {
    const node = nodeMap.get(nodeId);
    const ov = overrides[nodeId];
    const kind = node?.kind ?? "deterministic";
    const stepStatus = ov?.status ?? "succeeded";
    const hasQuarantinePort =
      node?.config["failure_mode"] === "quarantine" || node?.config["quarantine_port"] === true;
    const defaultDurationByKind: Record<GraphNode["kind"], number> = {
      source: 420 + idx * 65,
      deterministic: 260 + idx * 35,
      ai_agent: 1_940,
      decision: 55,
      approval: 0,
      action: 810,
      terminal: 320,
    };
    const stepStartedAt = addMs(runStartedAt, cursorMs);
    const isOngoing =
      stepStatus === "running" ||
      stepStatus === "queued" ||
      stepStatus === "waiting_approval" ||
      stepStatus === "requires_reconciliation";
    const durationMs =
      ov?.duration_ms !== undefined
        ? ov.duration_ms
        : isOngoing
          ? null
          : defaultDurationByKind[kind];
    const stepFinishedAt = durationMs !== null ? addMs(stepStartedAt, durationMs) : null;
    if (durationMs !== null) {
      cursorMs += durationMs + 120;
    }

    const connector =
      typeof node?.config["connector"] === "string" ? node.config["connector"] : "Motor Vértice";
    const stepKey = typeof node?.config["step_key"] === "string" ? node.config["step_key"] : nodeId;

    return {
      node_id: nodeId,
      label: node?.label ?? nodeId,
      node_kind: kind,
      status: stepStatus,
      started_at: stepStartedAt,
      finished_at: stepFinishedAt,
      duration_ms: durationMs,
      output_summary:
        ov?.output_summary ??
        (kind === "ai_agent"
          ? "Parecer estruturado gerado pelo agente demonstrativo (sem chamada a LLM externo)."
          : kind === "source"
            ? `Leitura concluída via ${connector} (${stepKey}).`
            : `Etapa executada via ${connector}.`),
      quarantine_port: hasQuarantinePort,
      ...(hasQuarantinePort ? { quarantined_rows_count: ov?.quarantined_rows_count ?? 0 } : {}),
      ...(ov?.idempotency_key !== undefined ? { idempotency_key: ov.idempotency_key } : {}),
      input_payload: ov?.input_payload ?? {
        workflow_code: wf.code,
        node_id: nodeId,
        step_key: stepKey,
        mode,
        reference,
        connector,
      },
      output_payload: ov?.output_payload ?? {
        status: stepStatus,
        mode_guard:
          mode === "shadow"
            ? "shadow_write_blocked"
            : mode === "simulation"
              ? "simulation_local_only"
              : "production_governed",
        quarantined_rows: hasQuarantinePort ? (ov?.quarantined_rows_count ?? 0) : 0,
        mock_prototype: true,
      },
      audit_notes: ov?.audit_notes ?? [],
    };
  });
}

function createAtlasVarejoSeed(): {
  workflows: WorkflowDetail[];
  runs: RunDetail[];
  approvals: Approval[];
  quarantine: QuarantineRecord[];
  external_ops: ExternalOp[];
} {
  const auto01: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_auto_01",
    organization_id: DEFAULT_ORG_ID,
    code: "AUTO-01",
    name: "Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
    description:
      "Cruza XML da NFe, Pedido de Compra no ERP e Conferência Física na Doca/WMS antes de liberar o pagamento.",
    department: "financeiro_fiscal",
    status: "shadow",
    revision: 7,
    active_version: "v1.7-sombra",
    owner: "Controladoria — Contas a Pagar",
    updated_at: "2026-11-27T18:42:00Z",
    budget_cap_cents: null,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: 946,
    runs_7d_count: 184,
    has_run_history: true,
    spark_7d: [22, 26, 25, 29, 27, 31, 24],
    created_from: "template_three_way_match",
    last_edited_by_user_id: "mem_atlas_002",
    published_by_user_id: null,
    graph: buildThreeWayMatchGraph(),
  });

  const auto02: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_auto_02",
    organization_id: DEFAULT_ORG_ID,
    code: "AUTO-02",
    name: "Reposição Inteligente Anti-Ruptura Curva A com Trava de Orçamento",
    description:
      "Projeta ruptura de itens Curva A, sugere pedidos de reposição e bloqueia acima do teto orçamentário.",
    department: "compras",
    status: "draft_only",
    revision: 3,
    active_version: null,
    owner: "Suprimentos — Planejamento",
    updated_at: "2026-11-28T11:05:00Z",
    budget_cap_cents: 25_000_000,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: 929,
    runs_7d_count: 14,
    has_run_history: true,
    spark_7d: [1, 2, 2, 3, 1, 3, 2],
    created_from: "template_anti_rupture_curve_a",
    last_edited_by_user_id: "mem_atlas_002",
    published_by_user_id: null,
    graph: buildAntiRuptureCurveAGraph(),
  });

  const auto03: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_auto_03",
    organization_id: DEFAULT_ORG_ID,
    code: "AUTO-03",
    name: "Conciliação Fiscal de CT-e e Frete Contratado TMS × ERP",
    description:
      "Valida alíquotas de ICMS, peso cubado e tabela de frete acordada antes de liberar a fatura logística.",
    department: "operacoes",
    status: "published",
    revision: 12,
    active_version: "v3.2",
    owner: "Logística — Auditoria de Fretes",
    updated_at: "2026-11-29T09:30:00Z",
    budget_cap_cents: 8_500_000,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: 984,
    runs_7d_count: 312,
    has_run_history: true,
    spark_7d: [41, 44, 46, 43, 49, 45, 44],
    last_edited_by_user_id: "mem_atlas_002",
    published_by_user_id: "mem_atlas_001",
    graph: {
      nodes: [
        n(
          "src_cte",
          "source",
          "XML do CT-e (SEFAZ)",
          24,
          72,
          "Captura automática de CT-e autorizado na SEFAZ.",
          {
            connector: "SEFAZ · DistDFe CT-e",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
          {
            category: "trigger",
            subtype: "trigger_webhook",
            connection_id: "conn_atlas_sefaz_01",
            connector_slug: "custom-rest-api",
            capability_key: "parse_nfe",
          },
        ),
        n(
          "src_tms",
          "source",
          "Tabela contratual de frete (Google Sheets)",
          24,
          200,
          "Tabela contratual de frete peso e pedágios mantida pela auditoria logística.",
          {
            connector: "Google Sheets · Auditoria Fiscal",
            writes_external: false,
            failure_mode: "retry_once",
          },
          {
            category: "action",
            subtype: "action_connector",
            connection_id: "conn_atlas_sheets_01",
            connector_slug: "google-sheets",
            capability_key: "sheets_lookup_rows",
          },
        ),
        n(
          "calc_freight",
          "deterministic",
          "Conferir frete peso × cubagem",
          300,
          136,
          "Recalcula ICMS, peso cubado e taxas acessórias.",
          {
            connector: "Motor Tarifário Vértice",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
          {
            category: "data",
            subtype: "data_map",
          },
        ),
        n(
          "decision_tariff",
          "decision",
          "Dentro da tolerância tarifária?",
          576,
          136,
          "Compara valor cobrado contra tabela homologada.",
          {
            connector: "Regra Determinística",
            switch_field: "{{calc_freight.tariff_status}}",
            switch_cases_json: JSON.stringify([
              { match: "conforme", label: "Conforme" },
              { match: "divergente", label: "Divergente" },
            ]),
            failure_mode: "halt_run",
          },
          {
            category: "logic",
            subtype: "logic_switch",
          },
        ),
        n(
          "ai_occurrence",
          "ai_agent",
          "Analista de ocorrências de entrega (IA)",
          852,
          240,
          "Interpreta comprovantes de entrega e justificativas de diária.",
          {
            connector: "Agente Logístico Vértice (IA)",
            failure_mode: "escalate",
          },
          {
            category: "ai",
            subtype: "ai_analyze",
          },
        ),
        n(
          "approval_logistics",
          "approval",
          "Alçada de transportes",
          1128,
          240,
          "Aprovação de divergências tarifárias pela coordenação.",
          {
            sla_hours: 16,
            approval_ceiling_cents: 8_500_000,
            connector: "Alçada Logística",
            failure_mode: "escalate",
          },
          {
            category: "governance",
            subtype: "gov_approval",
          },
        ),
        n(
          "act_post_cte",
          "action",
          "Escriturar CT-e no ERP",
          1128,
          56,
          "Registra documento fiscal para pagamento programado.",
          {
            connector: "SAP S/4HANA · Fiscal/MM",
            failure_mode: "halt_run",
          },
          {
            category: "action",
            subtype: "action_connector",
            connection_id: "conn_atlas_sap_01",
            connector_slug: "sap-s4hana",
            capability_key: "post_miro_invoice",
          },
        ),
        n(
          "t_cte_posted",
          "terminal",
          "CT-e escriturado",
          1404,
          56,
          "Fatura liberada no contas a pagar logístico.",
          {
            connector: "SAP S/4HANA · FI",
            failure_mode: "halt_run",
          },
          {
            category: "governance",
            subtype: "gov_terminal",
          },
        ),
        n(
          "t_cte_contested",
          "terminal",
          "Glosa enviada à transportadora",
          1404,
          240,
          "Contestação automática aberta com evidências.",
          {
            connector: "Portal Transportadoras",
            failure_mode: "halt_run",
          },
          {
            category: "governance",
            subtype: "gov_terminal",
          },
        ),
      ],
      edges: [
        e("src_cte", "src_tms"),
        e("src_cte", "calc_freight"),
        e("src_tms", "calc_freight"),
        e("calc_freight", "decision_tariff"),
        e("decision_tariff", "act_post_cte", "conforme"),
        e("decision_tariff", "ai_occurrence", "divergente"),
        e("ai_occurrence", "approval_logistics"),
        e("approval_logistics", "act_post_cte", "approved"),
        e("approval_logistics", "t_cte_contested", "rejected"),
        e("act_post_cte", "t_cte_posted"),
      ],
    },
  });

  const auto04: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_auto_04",
    organization_id: DEFAULT_ORG_ID,
    code: "AUTO-04",
    name: "Análise de Crédito B2B e Liberação de Pedido com Alçada Comercial",
    description:
      "Cruza exposição aberta no contas a receber, score cadastral e histórico de pontualidade para liberar pedidos.",
    department: "comercial",
    status: "published",
    revision: 9,
    active_version: "v2.1",
    owner: "Operações Comerciais — Crédito & Cobrança",
    updated_at: "2026-11-28T16:15:00Z",
    budget_cap_cents: 50_000_000,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: 978,
    runs_7d_count: 228,
    has_run_history: true,
    spark_7d: [29, 34, 31, 36, 35, 33, 30],
    last_edited_by_user_id: "mem_atlas_002",
    published_by_user_id: "mem_atlas_001",
    graph: {
      nodes: [
        n(
          "src_order",
          "source",
          "Pedido de venda retido (CRM/ERP)",
          24,
          72,
          "Captura pedidos bloqueados por regra de exposição.",
          {
            connector: "SAP S/4HANA · Pedidos SD",
            failure_mode: "retry_once",
          },
          {
            connection_id: "conn_atlas_sap_01",
            connector_slug: "sap-s4hana",
            capability_key: "fetch_po",
          },
        ),
        n(
          "src_ar",
          "source",
          "Exposição e títulos em aberto",
          24,
          200,
          "Consulta posição de contas a receber e pontualidade.",
          {
            connector: "SAP S/4HANA · Contas a Receber",
            failure_mode: "retry_once",
          },
          {
            connection_id: "conn_atlas_sap_01",
            connector_slug: "sap-s4hana",
            capability_key: "fetch_po",
          },
        ),
        n(
          "credit_rules",
          "deterministic",
          "Calcular limite disponível",
          300,
          136,
          "Consolida limite aprovado, duplicatas abertas e cheques.",
          {
            connector: "Motor de Crédito Vértice",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
        ),
        n(
          "decision_limit",
          "decision",
          "Excede limite de crédito?",
          576,
          136,
          "Direciona para liberação automática ou comitê.",
          {
            connector: "Regra Determinística",
            failure_mode: "halt_run",
          },
        ),
        n(
          "ai_credit_memo",
          "ai_agent",
          "Parecerista de risco B2B (IA)",
          852,
          240,
          "Gera parecer resumido com histórico e garantias do cliente.",
          {
            connector: "Agente de Crédito Vértice (IA)",
            failure_mode: "escalate",
          },
        ),
        n(
          "approval_credit",
          "approval",
          "Comitê de crédito comercial",
          1128,
          240,
          "Decisão colegiada para exposição acima da política.",
          {
            sla_hours: 8,
            approval_ceiling_cents: 50_000_000,
            connector: "Alçada Comitê de Crédito",
            failure_mode: "escalate",
          },
        ),
        n(
          "act_release_order",
          "action",
          "Liberar faturamento no ERP",
          1128,
          56,
          "Remove bloqueio comercial e envia para separação.",
          {
            connector: "SAP S/4HANA · SD",
            failure_mode: "halt_run",
          },
          {
            connection_id: "conn_atlas_sap_01",
            connector_slug: "sap-s4hana",
            capability_key: "release_sales_order",
          },
        ),
        n(
          "t_order_released",
          "terminal",
          "Pedido liberado para separação",
          1404,
          56,
          "Ordem encaminhada ao WMS.",
          {
            connector: "WMS · Expedição",
            failure_mode: "halt_run",
          },
          {
            connection_id: "conn_atlas_wms_01",
            connector_slug: "erp-wms-generico",
            capability_key: "fetch_stock_position",
          },
        ),
        n(
          "t_order_held",
          "terminal",
          "Retido — solicitar garantia",
          1404,
          240,
          "Comercial notificado para renegociação ou garantia.",
          {
            connector: "CRM · Notificação Comercial",
            failure_mode: "halt_run",
          },
        ),
      ],
      edges: [
        e("src_order", "credit_rules"),
        e("src_ar", "credit_rules"),
        e("credit_rules", "decision_limit"),
        e("decision_limit", "act_release_order", "dentro_do_limite"),
        e("decision_limit", "ai_credit_memo", "acima_do_limite"),
        e("ai_credit_memo", "approval_credit"),
        e("approval_credit", "act_release_order", "approved"),
        e("approval_credit", "t_order_held", "rejected"),
        e("act_release_order", "t_order_released"),
      ],
    },
  });

  const runs: RunDetail[] = [
    {
      id: "run_1043",
      organization_id: DEFAULT_ORG_ID,
      workflow_id: auto02.id,
      workflow_code: auto02.code,
      workflow_name: auto02.name,
      workflow_version: "r3 · rascunho",
      mode: "shadow",
      status: "waiting_approval",
      started_at: "2026-11-29T14:18:00Z",
      finished_at: null,
      duration_ms: null,
      estimated_ai_cost_cents: 42,
      amount_decimal: "264500.00",
      reference: "Ciclo Curva A · CD-01 · Braskem / Cromex / BASF",
      triggered_by_user_id: "mem_atlas_002",
      trigger_kind: "manual",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_1043",
      steps: buildSeedSteps(
        auto02,
        [
          "src_stock",
          "src_sales",
          "abc_filter",
          "ai_forecast",
          "build_po",
          "budget_lock",
          "approval_budget",
        ],
        "2026-11-29T14:18:00Z",
        "shadow",
        "Ciclo Curva A · CD-01",
        {
          abc_filter: {
            output_summary: "3 SKUs Curva A classificados · 0 linhas retidas na porta quarantined.",
            output_payload: { skus_curva_a: 3, quarantined_rows: 0, warehouse: "CD-01" },
          },
          ai_forecast: {
            duration_ms: 2_180,
            output_summary:
              "Risco de ruptura identificado em 3,5 a 5,0 dias para 3 insumos críticos (simulação local).",
            output_payload: {
              agent_model: "vertice-mock-forecast-v2",
              critical_skus: ["SKU-RES-8801", "SKU-PIG-3020", "SKU-ADT-1190"],
              min_coverage_days_decimal: "3.5",
              mock_prototype: true,
            },
          },
          budget_lock: {
            output_summary:
              "Lote sugerido (R$ 264.500,00) excede o teto orçamentário de R$ 250.000,00 (+5,8%) → encaminhado para alçada.",
            output_payload: {
              branch: "acima_do_teto",
              suggested_total_cents: 26_450_000,
              budget_cap_cents: 25_000_000,
            },
          },
          approval_budget: {
            status: "waiting_approval",
            duration_ms: null,
            idempotency_key: "idem_apr_502_r1",
            output_summary:
              "Aguardando decisão da gerência de compras (apr_502 · SLA até 30/11 07:00 BRT).",
            output_payload: {
              approval_id: "apr_502",
              status: "pending",
              target_system: "SAP S/4HANA · Compras (ME21N)",
              shadow_write_blocked: true,
            },
            audit_notes: [
              {
                at: "2026-11-29T14:20:00Z",
                kind: "approval",
                actor: "Motor de Alçadas Vértice",
                summary: "Prévia de lote apr_502 aberta para revisão gerencial (3 itens Curva A).",
              },
            ],
          },
        },
      ),
    },
    {
      id: "run_1042",
      organization_id: DEFAULT_ORG_ID,
      workflow_id: auto01.id,
      workflow_code: auto01.code,
      workflow_name: auto01.name,
      workflow_version: "v1.7-sombra",
      mode: "shadow",
      status: "waiting_approval",
      started_at: "2026-11-29T13:02:00Z",
      finished_at: null,
      duration_ms: null,
      estimated_ai_cost_cents: 38,
      amount_decimal: "48230.75",
      reference: "NFe 35261108…0412 · Atlas Embalagens",
      triggered_by_user_id: null,
      trigger_kind: "webhook",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_1042",
      steps: buildSeedSteps(
        auto01,
        [
          "src_nfe_xml",
          "src_po_erp",
          "src_dock_wms",
          "normalize",
          "match_engine",
          "decision_match",
          "ai_divergence",
          "approval_ap",
        ],
        "2026-11-29T13:02:00Z",
        "shadow",
        "NFe 35261108…0412 · Atlas Embalagens",
        {
          src_nfe_xml: {
            output_summary:
              "XML autorizado SEFAZ (chave …0412) lido com 3 itens · 0 linhas em quarentena.",
            output_payload: {
              step_key: "parse_nfe",
              access_key: "35261108441200000192550010000804121749203814",
              invoice_number: "080.412",
              items_count: 3,
              total_cents: 4_823_075,
            },
          },
          src_po_erp: {
            output_summary: "Pedido PO-4500198420 recuperado no SAP S/4HANA MM.",
            output_payload: {
              step_key: "fetch_po",
              po_number: "PO-4500198420",
              buyer: "Mariana Costa",
              contracted_total_cents: 4_735_250,
            },
          },
          src_dock_wms: {
            output_summary:
              "Conferência física WMS-REC-99214 confirmou 100% das quantidades sem avarias.",
            output_payload: {
              step_key: "fetch_receipt",
              receipt_id: "WMS-REC-99214",
              dock: "Doca 02 · CD Jundiaí",
              damaged_qty: 0,
            },
          },
          match_engine: {
            output_summary:
              "Divergência de preço +1,8% acima da tolerância contratual (±0,5%) em 3 itens.",
            output_payload: {
              price_tolerance_bp: 50,
              max_variance_bp: 193,
              divergent_items: 3,
              quarantined_rows: 0,
            },
          },
          decision_match: {
            output_summary: "Rota selecionada: com_divergencia → Analista de divergências (IA).",
            output_payload: { branch: "com_divergencia", divergent_items: 3 },
          },
          ai_divergence: {
            duration_ms: 2_310,
            output_summary:
              "Agente classificou reajuste de tabela não aditado e preparou evidência 3-Way Match para alçada (simulação local).",
            output_payload: {
              agent_model: "vertice-mock-fiscal-analyst",
              classification: "reajuste_nao_aditado",
              recommended_action: "review_partial_or_approve_with_note",
              grounded_sources: ["parse_nfe", "fetch_po", "fetch_receipt"],
              mock_prototype: true,
            },
          },
          approval_ap: {
            status: "waiting_approval",
            duration_ms: null,
            idempotency_key: "idem_apr_501_r1",
            output_summary:
              "Aguardando aprovação do comprador (apr_501 · SLA 24h · escrita bloqueada pelo Modo sombra).",
            output_payload: {
              approval_id: "apr_501",
              status: "pending",
              expected_preview_sha256:
                "9f4c8e2a1b7d03f6c5a8192e4d7b60c1f8a3e5d2b9c4071a6e8f2d3c5b7a9014",
              shadow_write_blocked: true,
            },
            audit_notes: [
              {
                at: "2026-11-29T13:04:00Z",
                kind: "approval",
                actor: "Motor de Alçadas Vértice",
                summary:
                  "Lote apr_501 enfileirado para revisão da alçada de compras/contas a pagar.",
              },
            ],
          },
        },
      ),
    },
    {
      id: "run_1041",
      organization_id: DEFAULT_ORG_ID,
      workflow_id: auto01.id,
      workflow_code: auto01.code,
      workflow_name: auto01.name,
      workflow_version: "v1.7-sombra",
      mode: "shadow",
      status: "succeeded",
      started_at: "2026-11-29T12:40:00Z",
      finished_at: "2026-11-29T12:41:10Z",
      duration_ms: 70_000,
      estimated_ai_cost_cents: 0,
      amount_decimal: "12873.40",
      reference: "NFe 35261108…0398 · Embalagens Vale",
      triggered_by_user_id: null,
      trigger_kind: "webhook",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_1041",
      steps: buildSeedSteps(
        auto01,
        [
          "src_nfe_xml",
          "src_po_erp",
          "src_dock_wms",
          "normalize",
          "match_engine",
          "decision_match",
          "t_clean_match",
        ],
        "2026-11-29T12:40:00Z",
        "shadow",
        "NFe 35261108…0398 · Embalagens Vale",
        {
          normalize: {
            duration_ms: 940,
            quarantined_rows_count: 3,
            output_summary:
              "45 de 48 linhas válidas encaminhadas; 3 linhas isoladas na porta quarantined (qtn_301).",
            output_payload: {
              total_rows_ingested: 48,
              valid_rows_forwarded: 45,
              quarantined_rows_count: 3,
              quarantine_id: "qtn_301",
              error_codes: ["INVALID_CNPJ_DV", "UNDEFINED_UNIT", "DEST_CNPJ_MISMATCH"],
            },
            audit_notes: [
              {
                at: "2026-11-29T12:41:00Z",
                kind: "quarantine",
                actor: "Porta quarantined · Motor Fiscal",
                summary:
                  "3 linhas com anomalias cadastrais foram isoladas em qtn_301 sem interromper o fluxo das 45 linhas válidas.",
              },
            ],
          },
          decision_match: {
            output_summary: "45 itens válidos dentro da tolerância → Match limpo.",
            output_payload: { branch: "sem_divergencia", matched_rows: 45 },
          },
          t_clean_match: {
            idempotency_key: "idem_run_1041_shadow_miro",
            output_summary:
              "Match limpo concluído em Modo sombra — escrita externa no SAP MIRO bloqueada fisicamente.",
            output_payload: {
              outcome: "clean_match_shadow_recorded",
              external_write_executed: false,
              shadow_guard: true,
            },
          },
        },
      ),
    },
    {
      id: "run_1040",
      organization_id: DEFAULT_ORG_ID,
      workflow_id: auto01.id,
      workflow_code: auto01.code,
      workflow_name: auto01.name,
      workflow_version: "v1.6",
      mode: "production",
      status: "requires_reconciliation",
      started_at: "2026-11-29T11:15:00Z",
      finished_at: null,
      duration_ms: null,
      estimated_ai_cost_cents: 0,
      amount_decimal: "9120.00",
      reference: "NFe 35261108…0377 · Metalúrgica Paulista",
      triggered_by_user_id: null,
      trigger_kind: "webhook",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_1040_sap_miro_0377",
      steps: buildSeedSteps(
        auto01,
        [
          "src_nfe_xml",
          "src_po_erp",
          "src_dock_wms",
          "normalize",
          "match_engine",
          "decision_match",
          "t_clean_match",
        ],
        "2026-11-29T11:15:00Z",
        "production",
        "NFe 35261108…0377 · Metalúrgica Paulista",
        {
          decision_match: {
            output_summary: "Todos os itens conferidos dentro da tolerância → lançar no ERP.",
            output_payload: { branch: "sem_divergencia", amount_cents: 912_000 },
          },
          t_clean_match: {
            status: "requires_reconciliation",
            duration_ms: 30_000,
            idempotency_key: "idem_run_1040_sap_miro_0377",
            output_summary:
              "HTTP 504 após envio ao SAP S/4HANA (MIRO) — confirmação incerta. Retry cego bloqueado; requer reconciliação humana.",
            input_payload: {
              target_system: "SAP S/4HANA · BAPI_INCOMINGINVOICE_CREATE (MIRO)",
              idempotency_key: "idem_run_1040_sap_miro_0377",
              invoice_ref: "NFe 35261108…0377",
              amount_cents: 912_000,
            },
            output_payload: {
              external_op_id: "ext_901",
              http_status: 504,
              effect_state: "uncertain",
              blind_retry_policy: "blocked",
            },
            audit_notes: [
              {
                at: "2026-11-29T11:15:28Z",
                kind: "reconciliation",
                actor: "Guarda de Idempotência Vértice",
                summary:
                  "Timeout de 30.000 ms sem confirmação de commit remoto. Operação ext_901 travada em requires_reconciliation.",
              },
            ],
          },
        },
      ),
    },
    {
      id: "run_1039",
      organization_id: DEFAULT_ORG_ID,
      workflow_id: auto02.id,
      workflow_code: auto02.code,
      workflow_name: auto02.name,
      workflow_version: "r3 · rascunho",
      mode: "simulation",
      status: "running",
      started_at: "2026-11-29T14:55:00Z",
      finished_at: null,
      duration_ms: null,
      estimated_ai_cost_cents: 38,
      amount_decimal: "231400.00",
      reference: "Ciclo semanal 48 · Curva A",
      triggered_by_user_id: "mem_atlas_001",
      trigger_kind: "manual",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_1039",
      steps: buildSeedSteps(
        auto02,
        ["src_stock", "src_sales", "abc_filter", "ai_forecast"],
        "2026-11-29T14:55:00Z",
        "simulation",
        "Ciclo semanal 48 · Curva A",
        {
          ai_forecast: {
            status: "running",
            duration_ms: null,
            output_summary:
              "Projetando dias de cobertura em massa demonstrativa (simulação local)…",
            output_payload: {
              state: "running",
              processed_skus: 18,
              total_skus: 24,
              mock_prototype: true,
            },
          },
        },
      ),
    },
    {
      id: "run_1038",
      organization_id: DEFAULT_ORG_ID,
      workflow_id: auto01.id,
      workflow_code: auto01.code,
      workflow_name: auto01.name,
      workflow_version: "v1.7-sombra",
      mode: "shadow",
      status: "failed",
      started_at: "2026-11-28T17:20:00Z",
      finished_at: "2026-11-28T17:20:44Z",
      duration_ms: 44_000,
      estimated_ai_cost_cents: 0,
      amount_decimal: "3310.90",
      reference: "NFe 35261108…0351 · Distribuidora Horizonte",
      triggered_by_user_id: null,
      trigger_kind: "schedule",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_1038",
      steps: buildSeedSteps(
        auto01,
        ["src_nfe_xml", "src_po_erp", "src_dock_wms"],
        "2026-11-28T17:20:00Z",
        "shadow",
        "NFe 35261108…0351 · Distribuidora Horizonte",
        {
          src_dock_wms: {
            status: "failed",
            duration_ms: 42_500,
            output_summary:
              "Falha de leitura na etapa fetch_receipt (WMS Doca 04 indisponível após 1 tentativa).",
            output_payload: {
              error_code: "WMS_CONNECTION_TIMEOUT",
              attempts: 2,
              external_write_executed: false,
            },
            audit_notes: [
              {
                at: "2026-11-28T17:20:44Z",
                kind: "system",
                actor: "Executor Vértice",
                summary:
                  "Execução encerrada com falha controlada na etapa de leitura antes de qualquer efeito externo.",
              },
            ],
          },
        },
      ),
    },
    {
      id: "run_1037",
      organization_id: DEFAULT_ORG_ID,
      workflow_id: auto01.id,
      workflow_code: auto01.code,
      workflow_name: auto01.name,
      workflow_version: "v1.7-sombra",
      mode: "shadow",
      status: "expired",
      started_at: "2026-11-27T09:00:00Z",
      finished_at: "2026-11-28T09:00:00Z",
      duration_ms: 86_400_000,
      estimated_ai_cost_cents: 38,
      amount_decimal: "18750.00",
      reference: "NFe 35261108…0322 · Suprimentos Sul",
      triggered_by_user_id: null,
      trigger_kind: "webhook",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_1037",
      steps: buildSeedSteps(
        auto01,
        [
          "src_nfe_xml",
          "src_po_erp",
          "src_dock_wms",
          "normalize",
          "match_engine",
          "decision_match",
          "ai_divergence",
          "approval_ap",
          "t_sla_escalation",
        ],
        "2026-11-27T09:00:00Z",
        "shadow",
        "NFe 35261108…0322 · Suprimentos Sul",
        {
          approval_ap: {
            status: "expired",
            duration_ms: 86_390_000,
            idempotency_key: "idem_apr_500_r2",
            output_summary: "Prazo SLA de 24h expirado sem decisão (apr_500).",
            output_payload: { approval_id: "apr_500", status: "expired", sla_hours: 24 },
            audit_notes: [
              {
                at: "2026-11-28T09:01:00Z",
                kind: "approval",
                actor: "Monitor de SLA Vértice",
                summary: "Alçada apr_500 expirou após 24h úteis e acionou o ramo de escalonamento.",
              },
            ],
          },
          t_sla_escalation: {
            status: "expired",
            duration_ms: 210,
            output_summary: "Escalonamento por SLA expirado registrado para a controladoria.",
            output_payload: { branch: "expired", escalated_to: "Controladoria — Contas a Pagar" },
          },
        },
      ),
    },
  ];

  const approvals: Approval[] = [
    {
      id: "apr_501",
      organization_id: DEFAULT_ORG_ID,
      run_id: "run_1042",
      workflow_code: "AUTO-01",
      title: "Divergência de preço unitário — Fornecedor Atlas Embalagens",
      reason: "Preço na NFe 1,8% acima do pedido em 3 itens (tolerância 0,5%).",
      status: "pending",
      mode: "shadow",
      target_system: "SAP S/4HANA · MM/FI (Contas a Pagar)",
      expected_preview_sha256: "9f4c8e2a1b7d03f6c5a8192e4d7b60c1f8a3e5d2b9c4071a6e8f2d3c5b7a9014",
      suggested_total_cents: 4_823_075,
      approved_total_cents: 4_823_075,
      amount_decimal: "48230.75",
      requested_at: "2026-11-29T13:04:00Z",
      requested_by_user_id: null,
      sla_due_at: "2026-11-30T13:04:00Z",
      revision: 1,
      items: [
        {
          id: "itm_501_1",
          sku: "SKU-EMB-4410",
          description: "Bobina Filme Stretch Cast 500mm × 25µm",
          unit: "RL",
          suggested_qty_decimal: "120",
          approved_qty_decimal: "120",
          unit_price_cents: 18_450,
          selected: true,
          evidence: {
            kind: "three_way_match",
            divergence_summary:
              "Preço unitário faturado na NFe (R$ 184,50) está +1,93% acima do Pedido de Compra (R$ 181,00), superando a tolerância de ±0,5%. Conferência física na Doca 2 confirmou 120 rolos íntegros.",
            nfe_xml: {
              access_key: "35261108441200000192550010000804121749203814",
              invoice_number: "NFe 080.412 · Série 1",
              ncm: "3920.10.99",
              billed_qty: "120",
              unit_price_cents: 18_450,
              issued_at: "2026-11-29T08:15:00Z",
            },
            purchase_order: {
              po_number: "PO-4500198420",
              buyer: "Mariana Costa (Suprimentos Indiretos)",
              ordered_qty: "120",
              contracted_price_cents: 18_100,
              tolerance_rule: "Preço ±0,5% · Quantidade ±1 RL",
            },
            dock_receipt: {
              receipt_id: "WMS-REC-99214",
              dock: "Doca 02 · CD Jundiaí",
              inspector: "Carlos Eduardo Silva",
              received_qty: "120",
              damaged_qty: "0",
              received_at: "2026-11-29T12:48:00Z",
            },
          },
        },
        {
          id: "itm_501_2",
          sku: "SKU-CXA-2090",
          description: "Caixa Papelão Ondulado Parede Dupla BC 60×40×40",
          unit: "UN",
          suggested_qty_decimal: "850",
          approved_qty_decimal: "850",
          unit_price_cents: 1_985,
          selected: true,
          evidence: {
            kind: "three_way_match",
            divergence_summary:
              "Preço unitário na NFe (R$ 19,85) está +1,79% acima da tabela do pedido (R$ 19,50) por reajuste de celulose não aditado no ERP. Recebimento físico integral de 850 unidades sem avarias.",
            nfe_xml: {
              access_key: "35261108441200000192550010000804121749203814",
              invoice_number: "NFe 080.412 · Série 1",
              ncm: "4819.10.00",
              billed_qty: "850",
              unit_price_cents: 1_985,
              issued_at: "2026-11-29T08:15:00Z",
            },
            purchase_order: {
              po_number: "PO-4500198420",
              buyer: "Mariana Costa (Suprimentos Indiretos)",
              ordered_qty: "850",
              contracted_price_cents: 1_950,
              tolerance_rule: "Preço ±0,5% · Quantidade ±1 UN",
            },
            dock_receipt: {
              receipt_id: "WMS-REC-99214",
              dock: "Doca 02 · CD Jundiaí",
              inspector: "Carlos Eduardo Silva",
              received_qty: "850",
              damaged_qty: "0",
              received_at: "2026-11-29T12:48:00Z",
            },
          },
        },
        {
          id: "itm_501_3",
          sku: "SKU-FIT-1105",
          description: "Fita Arquear PET Recartilhada 16mm × 0,8mm",
          unit: "RL",
          suggested_qty_decimal: "45",
          approved_qty_decimal: "45",
          unit_price_cents: 20_485,
          selected: true,
          evidence: {
            kind: "three_way_match",
            divergence_summary:
              "Preço na NFe (R$ 204,85) apresenta variação de +1,66% frente ao pedido (R$ 201,50). Lote físico conferido integralmente na Doca 02 (45 rolos).",
            nfe_xml: {
              access_key: "35261108441200000192550010000804121749203814",
              invoice_number: "NFe 080.412 · Série 1",
              ncm: "3920.62.99",
              billed_qty: "45",
              unit_price_cents: 20_485,
              issued_at: "2026-11-29T08:15:00Z",
            },
            purchase_order: {
              po_number: "PO-4500198420",
              buyer: "Mariana Costa (Suprimentos Indiretos)",
              ordered_qty: "45",
              contracted_price_cents: 20_150,
              tolerance_rule: "Preço ±0,5% · Quantidade ±1 RL",
            },
            dock_receipt: {
              receipt_id: "WMS-REC-99214",
              dock: "Doca 02 · CD Jundiaí",
              inspector: "Carlos Eduardo Silva",
              received_qty: "45",
              damaged_qty: "0",
              received_at: "2026-11-29T12:48:00Z",
            },
          },
        },
      ],
    },
    {
      id: "apr_502",
      organization_id: DEFAULT_ORG_ID,
      run_id: "run_1043",
      workflow_code: "AUTO-02",
      title: "Reposição Curva A acima do teto orçamentário — CD-01",
      reason:
        "Lote sugerido (R$ 264.500,00) excede em 5,8% a trava de R$ 250.000,00 por risco de ruptura em 4 dias.",
      status: "pending",
      mode: "shadow",
      target_system: "SAP S/4HANA · Compras (Pedido Automático ME21N)",
      expected_preview_sha256: "3a7e19c4d802f51b64e9a2c7018f3d5b92c4e60a1d8f7b3e5c9024a6f1d8b37e",
      suggested_total_cents: 26_450_000,
      approved_total_cents: 26_450_000,
      amount_decimal: "264500.00",
      requested_at: "2026-11-29T14:20:00Z",
      requested_by_user_id: "mem_atlas_002",
      sla_due_at: "2026-11-30T10:00:00Z",
      revision: 1,
      items: [
        {
          id: "itm_502_1",
          sku: "SKU-RES-8801",
          description: "Resina Polipropileno Homopolímero H503 (Big Bag 1.000kg)",
          unit: "BB",
          suggested_qty_decimal: "20",
          approved_qty_decimal: "20",
          unit_price_cents: 845_000,
          selected: true,
          evidence: {
            kind: "stock_turnover",
            divergence_summary:
              "Cobertura física atual caiu para 3,5 dias frente ao lead time de 7 dias do fornecedor. Giro acelerou +22% nos últimos 30 dias pela linha de extrusão 04.",
            wms_position: {
              warehouse: "CD-01 · Silo Químico Jundiaí",
              free_stock_qty: "7",
              in_transit_qty: "0",
              safety_stock_qty: "12",
              coverage_days_decimal: "3.5",
            },
            turnover_history: {
              abc_class: "A",
              avg_daily_consumption: "2",
              consumed_30d: "62",
              consumed_60d: "114",
              consumed_90d: "168",
            },
            replenishment_policy: {
              supplier_name: "Braskem Petroquímica S.A.",
              lead_time_days: 7,
              min_lot_qty: "10",
              budget_cap_cents: 25_000_000,
            },
          },
        },
        {
          id: "itm_502_2",
          sku: "SKU-PIG-3020",
          description: "Masterbatch Branco Dióxido de Titânio 70% (Saco 25kg)",
          unit: "SC",
          suggested_qty_decimal: "150",
          approved_qty_decimal: "150",
          unit_price_cents: 43_000,
          selected: true,
          evidence: {
            kind: "stock_turnover",
            divergence_summary:
              "Estoque livre abaixo do estoque de segurança (45 SC vs. 80 SC). Reposição de 150 sacos recompõe 15 dias de cobertura operacional.",
            wms_position: {
              warehouse: "CD-01 · Porta-Paletes P03",
              free_stock_qty: "45",
              in_transit_qty: "20",
              safety_stock_qty: "80",
              coverage_days_decimal: "4.5",
            },
            turnover_history: {
              abc_class: "A",
              avg_daily_consumption: "10",
              consumed_30d: "310",
              consumed_60d: "595",
              consumed_90d: "880",
            },
            replenishment_policy: {
              supplier_name: "Cromex Masterbatches Ltda.",
              lead_time_days: 5,
              min_lot_qty: "50",
              budget_cap_cents: 25_000_000,
            },
          },
        },
        {
          id: "itm_502_3",
          sku: "SKU-ADT-1190",
          description: "Aditivo Antioxidante Primário Irganox 1010 (Tambor 50kg)",
          unit: "TB",
          suggested_qty_decimal: "25",
          approved_qty_decimal: "25",
          unit_price_cents: 124_000,
          selected: true,
          evidence: {
            kind: "stock_turnover",
            divergence_summary:
              "Item crítico de formulação sem substituto homologado; cobertura de 5 dias com lead time de 6 dias.",
            wms_position: {
              warehouse: "CD-01 · Câmara Climatizada C01",
              free_stock_qty: "10",
              in_transit_qty: "0",
              safety_stock_qty: "15",
              coverage_days_decimal: "5.0",
            },
            turnover_history: {
              abc_class: "A",
              avg_daily_consumption: "2",
              consumed_30d: "58",
              consumed_60d: "116",
              consumed_90d: "175",
            },
            replenishment_policy: {
              supplier_name: "BASF Químicos Industriais",
              lead_time_days: 6,
              min_lot_qty: "5",
              budget_cap_cents: 25_000_000,
            },
          },
        },
      ],
    },
    {
      id: "apr_500",
      organization_id: DEFAULT_ORG_ID,
      run_id: "run_1037",
      workflow_code: "AUTO-01",
      title: "Quantidade recebida menor que a faturada — Doca 3",
      reason: "Conferência registrou 46 de 50 caixas.",
      status: "expired",
      mode: "shadow",
      target_system: "SAP S/4HANA · MM/FI (Contas a Pagar)",
      expected_preview_sha256: "7b2109e4c5a38d16f0e49b2c71a83d5e60f29c4b8a17d3e509c6f2a4b8d1e305",
      suggested_total_cents: 1_875_000,
      approved_total_cents: 0,
      amount_decimal: "18750.00",
      requested_at: "2026-11-27T09:01:00Z",
      requested_by_user_id: null,
      sla_due_at: "2026-11-28T09:01:00Z",
      revision: 2,
      items: [],
    },
  ];

  const quarantine: QuarantineRecord[] = [
    {
      id: "qtn_301",
      organization_id: DEFAULT_ORG_ID,
      run_id: "run_1041",
      workflow_code: "AUTO-01",
      title: "Registros retidos na Quarentena — Lote NFe 0398",
      reason:
        "3 de 48 linhas apresentaram anomalias cadastrais/fiscais e foram isoladas sem interromper as 45 linhas válidas.",
      target_system: "SAP S/4HANA · Entrada Fiscal (MIRO / J1B1N)",
      total_rows_ingested: 48,
      valid_rows_forwarded: 45,
      amount_decimal: "6420.10",
      detected_at: "2026-11-29T12:41:00Z",
      status: "open",
      revision: 1,
      rows: [
        {
          id: "qrow_301_1",
          line_number: 14,
          source_ref: "NFe 35261108…0398 · Item 04",
          sku: "SKU-PAL-0912",
          field: "emit.CNPJ",
          raw_value: "14.892.301/0001-79",
          expected_rule: "Módulo 11 SEFAZ (DV esperado: 42)",
          error_code: "INVALID_CNPJ_DV",
          reason: "CNPJ com dígito verificador inválido",
          amount_cents: 312_050,
        },
        {
          id: "qrow_301_2",
          line_number: 29,
          source_ref: "NFe 35261108…0398 · Item 11",
          sku: "SKU-ETI-3304",
          field: "prod.uCom",
          raw_value: "(vazio)",
          expected_rule: "Unidade comercial tabelada (UN, CX, RL, KG)",
          error_code: "UNDEFINED_UNIT",
          reason: "Unidade indefinida",
          amount_cents: 184_960,
        },
        {
          id: "qrow_301_3",
          line_number: 41,
          source_ref: "NFe 35261108…0398 · Item 19",
          sku: "SKU-CANT-0210",
          field: "dest.CNPJ",
          raw_value: "08.441.200/0004-19",
          expected_rule: "Filial do pedido PO-4500198390 (08.441.200/0002-57)",
          error_code: "DEST_CNPJ_MISMATCH",
          reason: "CNPJ do destinatário divergente da filial do pedido",
          amount_cents: 145_000,
        },
      ],
    },
  ];

  const external_ops: ExternalOp[] = [
    {
      id: "ext_901",
      organization_id: DEFAULT_ORG_ID,
      run_id: "run_1040",
      workflow_code: "AUTO-01",
      target_system: "SAP S/4HANA · BAPI_INCOMINGINVOICE_CREATE (MIRO)",
      operation_label: "Escrituração e bloqueio financeiro da NFe 35261108…0377",
      idempotency_key: "idem_run_1040_sap_miro_0377",
      amount_cents: 912_000,
      status: "uncertain",
      failure_reason:
        "Timeout de leitura HTTP 504 após envio do payload ao gateway RFC/OData (30.000 ms). Confirmação de commit não recebida — risco de duplicidade financeira se reexecutado às cegas.",
      dispatched_at: "2026-11-29T11:15:28Z",
      remote_ref: null,
      last_verification: null,
      audit_log: [],
      revision: 1,
    },
  ];

  return {
    workflows: [auto01, auto02, auto03, auto04],
    runs,
    approvals,
    quarantine,
    external_ops,
  };
}

function createPrismaContabilSeed(): {
  workflows: WorkflowDetail[];
  runs: RunDetail[];
  approvals: Approval[];
} {
  const cont01: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_prisma_01",
    organization_id: PRISMA_ORG_ID,
    code: "CONT-01",
    name: "Apuração Mensal de ICMS-ST e Conferência SPED Fiscal",
    description:
      "Cruza notas fiscais de entrada/saída, tabela CEST e escrituração EFD-ICMS/IPI antes de gerar as guias mensais.",
    department: "financeiro_fiscal",
    status: "published",
    revision: 6,
    active_version: "v2.4",
    owner: "Departamento Fiscal — Contabilidade Prisma",
    updated_at: "2026-11-28T19:10:00Z",
    budget_cap_cents: null,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: 991,
    runs_7d_count: 68,
    has_run_history: true,
    spark_7d: [8, 10, 9, 11, 10, 12, 8],
    last_edited_by_user_id: "mem_prisma_002",
    published_by_user_id: "mem_prisma_001",
    graph: {
      nodes: [
        n(
          "src_sped_xml",
          "source",
          "Repositório XML NFe/NFSe dos clientes",
          24,
          96,
          "Coleta notas autorizadas da competência recebidas no Gmail fiscal.",
          {
            connector: "Gmail · Fiscal Prisma",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
          {
            connection_id: "conn_prisma_gmail_01",
            connector_slug: "gmail",
            capability_key: "gmail_message_received",
          },
        ),
        n(
          "src_erp_fiscal",
          "source",
          "Livro de Entradas (Domínio Sistemas)",
          24,
          224,
          "Lê escrituração preliminar no ERP contábil.",
          {
            connector: "Domínio Sistemas · Fiscal",
            failure_mode: "retry_once",
          },
        ),
        n(
          "calc_icms_st",
          "deterministic",
          "Conferir MVA, CST e ICMS-ST",
          300,
          160,
          "Recalcula base de cálculo e compara com alíquota interna.",
          {
            connector: "Motor Tributário Vértice",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
        ),
        n(
          "decision_sped",
          "decision",
          "Divergência fiscal relevante?",
          576,
          160,
          "Separa competências limpas das que exigem revisão tributária.",
          {
            connector: "Regra Determinística",
            failure_mode: "halt_run",
          },
        ),
        n(
          "ai_cfop_analyst",
          "ai_agent",
          "Classificador de CFOP/CST (IA)",
          852,
          240,
          "Sugere enquadramento fiscal com base no histórico NCM da carteira.",
          {
            connector: "Agente Tributário Vértice (IA)",
            failure_mode: "escalate",
          },
          {
            agent_id: "agt_prisma_01",
          },
        ),
        n(
          "act_export_sped",
          "action",
          "Gerar e arquivar pré-arquivo EFD-ICMS/IPI",
          852,
          64,
          "Monta arquivo validado e arquiva na pasta do cliente no Google Drive.",
          {
            connector: "Google Drive · Pastas de Clientes",
            failure_mode: "halt_run",
          },
          {
            connection_id: "conn_prisma_drive_01",
            connector_slug: "google-drive",
            capability_key: "drive_upload_file",
          },
        ),
        n(
          "t_sped_ready",
          "terminal",
          "Apuração pronta para protocolo",
          1128,
          160,
          "Competência consolidada e enviada ao painel do cliente.",
          {
            connector: "Portal do Cliente Prisma",
            failure_mode: "halt_run",
          },
        ),
      ],
      edges: [
        e("src_sped_xml", "calc_icms_st"),
        e("src_erp_fiscal", "calc_icms_st"),
        e("calc_icms_st", "decision_sped"),
        e("decision_sped", "act_export_sped", "conforme"),
        e("decision_sped", "ai_cfop_analyst", "divergente"),
        e("ai_cfop_analyst", "t_sped_ready"),
        e("act_export_sped", "t_sped_ready"),
      ],
    },
  });

  const cont02: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_prisma_02",
    organization_id: PRISMA_ORG_ID,
    code: "CONT-02",
    name: "Conciliação Bancária OFX × Razão Contábil de Clientes",
    description:
      "Concilia extratos bancários OFX com lançamentos do razão contábil e submete partidas pendentes para alçada.",
    department: "financeiro_fiscal",
    status: "shadow",
    revision: 4,
    active_version: "v1.2-sombra",
    owner: "Contabilidade Societária — Prisma",
    updated_at: "2026-11-29T10:15:00Z",
    budget_cap_cents: 10_000_000,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: 952,
    runs_7d_count: 42,
    has_run_history: true,
    spark_7d: [5, 6, 7, 5, 6, 7, 6],
    last_edited_by_user_id: "mem_prisma_002",
    published_by_user_id: null,
    graph: {
      nodes: [
        n(
          "src_ofx",
          "source",
          "Extrato Bancário OFX",
          24,
          140,
          "Ingestão diária de movimentos bancários enviados por e-mail pelo cliente.",
          {
            connector: "Gmail · Fiscal Prisma",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
          {
            connection_id: "conn_prisma_gmail_01",
            connector_slug: "gmail",
            capability_key: "gmail_message_received",
          },
        ),
        n(
          "match_ledger",
          "deterministic",
          "Conciliar OFX × Razão Contábil",
          300,
          140,
          "Casa valor exato, data de liquidação e histórico bancário contra PostgreSQL.",
          {
            connector: "PostgreSQL · Base Fiscal Prisma",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
          {
            connection_id: "conn_prisma_pg_01",
            connector_slug: "postgresql",
            capability_key: "pg_query_rows",
          },
        ),
        n(
          "ai_ledger_match",
          "ai_agent",
          "Reconciliador de lançamentos (IA)",
          576,
          140,
          "Identifica contrapartidas prováveis para lançamentos sem histórico padrão.",
          {
            connector: "Agente Contábil Vértice (IA)",
            failure_mode: "escalate",
          },
          {
            agent_id: "agt_prisma_02",
          },
        ),
        n(
          "approval_accountant",
          "approval",
          "Revisão do contador sênior",
          852,
          140,
          "Aprovação em lote de reclassificações antes de escriturar.",
          {
            sla_hours: 24,
            approval_ceiling_cents: 10_000_000,
            connector: "Alçada Contábil Prisma",
            failure_mode: "escalate",
          },
        ),
        n(
          "t_ledger_posted",
          "terminal",
          "Lançamentos conciliados",
          1128,
          72,
          "Lote liberado para contabilização.",
          {
            connector: "Domínio Sistemas · Contábil",
            failure_mode: "halt_run",
          },
        ),
        n(
          "t_ledger_rejected",
          "terminal",
          "Devolvido ao cliente",
          1128,
          224,
          "Solicitação de comprovante encaminhada ao financeiro do cliente.",
          {
            connector: "Portal do Cliente Prisma",
            failure_mode: "halt_run",
          },
        ),
      ],
      edges: [
        e("src_ofx", "match_ledger"),
        e("match_ledger", "ai_ledger_match"),
        e("ai_ledger_match", "approval_accountant"),
        e("approval_accountant", "t_ledger_posted", "approved"),
        e("approval_accountant", "t_ledger_rejected", "rejected"),
      ],
    },
  });

  const runs: RunDetail[] = [
    {
      id: "run_prisma_202",
      organization_id: PRISMA_ORG_ID,
      workflow_id: cont02.id,
      workflow_code: cont02.code,
      workflow_name: cont02.name,
      workflow_version: "v1.2-sombra",
      mode: "shadow",
      status: "waiting_approval",
      started_at: "2026-11-29T13:40:00Z",
      finished_at: null,
      duration_ms: null,
      estimated_ai_cost_cents: 38,
      amount_decimal: "19450.00",
      reference: "Extrato Itaú · Cliente Indústria Alfa · 11/2026",
      triggered_by_user_id: "mem_prisma_002",
      trigger_kind: "manual",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_prisma_202",
      steps: buildSeedSteps(
        cont02,
        ["src_ofx", "match_ledger", "ai_ledger_match", "approval_accountant"],
        "2026-11-29T13:40:00Z",
        "shadow",
        "Extrato Itaú · Cliente Indústria Alfa · 11/2026",
        {
          approval_accountant: {
            status: "waiting_approval",
            duration_ms: null,
            idempotency_key: "idem_apr_prisma_01_r1",
            output_summary:
              "Aguardando aprovação do contador sênior para 2 reclassificações contábeis (apr_prisma_01).",
            output_payload: {
              approval_id: "apr_prisma_01",
              status: "pending",
              shadow_write_blocked: true,
            },
          },
        },
      ),
    },
    {
      id: "run_prisma_201",
      organization_id: PRISMA_ORG_ID,
      workflow_id: cont01.id,
      workflow_code: cont01.code,
      workflow_name: cont01.name,
      workflow_version: "v2.4",
      mode: "production",
      status: "succeeded",
      started_at: "2026-11-29T09:15:00Z",
      finished_at: "2026-11-29T09:16:04Z",
      duration_ms: 64_000,
      estimated_ai_cost_cents: 38,
      amount_decimal: "84320.00",
      reference: "Competência 11/2026 · Carteira Lucro Real (14 CNPJs)",
      triggered_by_user_id: null,
      trigger_kind: "schedule",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_prisma_201",
      steps: buildSeedSteps(
        cont01,
        [
          "src_sped_xml",
          "src_erp_fiscal",
          "calc_icms_st",
          "decision_sped",
          "act_export_sped",
          "t_sped_ready",
        ],
        "2026-11-29T09:15:00Z",
        "production",
        "Competência 11/2026 · Carteira Lucro Real (14 CNPJs)",
      ),
    },
  ];

  // Soma exata: 1 * 1_295_000 + 1 * 650_000 = 1_945_000 centavos ("19450.00")
  const approvals: Approval[] = [
    {
      id: "apr_prisma_01",
      organization_id: PRISMA_ORG_ID,
      run_id: "run_prisma_202",
      workflow_code: "CONT-02",
      title: "Reclassificação de lançamentos bancários — Cliente Indústria Alfa",
      reason:
        "2 tarifas e pagamentos sem histórico padronizado identificados pela conciliação OFX.",
      status: "pending",
      mode: "shadow",
      target_system: "Domínio Sistemas · Contabilidade",
      expected_preview_sha256: "e18b4a90c2f7d3e614a5b8c9d0e1f2a3b4c5d6e7f8a9012b3c4d5e6f708192a3",
      suggested_total_cents: 1_945_000,
      approved_total_cents: 1_945_000,
      amount_decimal: "19450.00",
      requested_at: "2026-11-29T13:42:00Z",
      requested_by_user_id: "mem_prisma_002",
      sla_due_at: "2026-11-30T13:42:00Z",
      revision: 1,
      items: [
        {
          id: "itm_prisma_1",
          sku: "CTA-4102",
          description: "Serviços de Manutenção Industrial — NFSe 4418",
          unit: "LC",
          suggested_qty_decimal: "1",
          approved_qty_decimal: "1",
          unit_price_cents: 1_295_000,
          selected: true,
          evidence: {
            kind: "three_way_match",
            divergence_summary:
              "Débito TED no extrato OFX sem número da NFSe no histórico; agente vinculou à NFSe 4418 por CNPJ e valor exato de R$ 12.950,00.",
            nfe_xml: {
              access_key: "NFSE-SP-20261128-00004418",
              invoice_number: "NFSe 4418",
              ncm: "14.01 (Serviços)",
              billed_qty: "1",
              unit_price_cents: 1_295_000,
              issued_at: "2026-11-27T14:00:00Z",
            },
            purchase_order: {
              po_number: "LANC-ALFA-1190",
              buyer: "Contabilidade Prisma",
              ordered_qty: "1",
              contracted_price_cents: 1_295_000,
              tolerance_rule: "Batimento exato de valor e competência",
            },
            dock_receipt: {
              receipt_id: "OFX-ITAU-20261128-99",
              dock: "Conta Corrente Itaú · Ag 0412",
              inspector: "Conciliador OFX Vértice",
              received_qty: "1",
              damaged_qty: "0",
              received_at: "2026-11-28T16:20:00Z",
            },
          },
        },
        {
          id: "itm_prisma_2",
          sku: "CTA-4215",
          description: "Honorários Consultoria Técnica Ambiental — Boleto 8832",
          unit: "LC",
          suggested_qty_decimal: "1",
          approved_qty_decimal: "1",
          unit_price_cents: 650_000,
          selected: true,
          evidence: {
            kind: "three_way_match",
            divergence_summary:
              "Pagamento via boleto identificado na conta provisória de despesas; classificação sugerida na conta 4.2.1.05.",
            nfe_xml: {
              access_key: "NFSE-SP-20261126-00008832",
              invoice_number: "NFSe 8832",
              ncm: "17.01 (Consultoria)",
              billed_qty: "1",
              unit_price_cents: 650_000,
              issued_at: "2026-11-26T10:30:00Z",
            },
            purchase_order: {
              po_number: "LANC-ALFA-1194",
              buyer: "Contabilidade Prisma",
              ordered_qty: "1",
              contracted_price_cents: 650_000,
              tolerance_rule: "Batimento exato de valor e competência",
            },
            dock_receipt: {
              receipt_id: "OFX-ITAU-20261128-104",
              dock: "Conta Corrente Itaú · Ag 0412",
              inspector: "Conciliador OFX Vértice",
              received_qty: "1",
              damaged_qty: "0",
              received_at: "2026-11-28T17:05:00Z",
            },
          },
        },
      ],
    },
  ];

  return { workflows: [cont01, cont02], runs, approvals };
}

function createVanguardaComercialSeed(): {
  workflows: WorkflowDetail[];
  runs: RunDetail[];
} {
  const com01: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_vanguarda_01",
    organization_id: VANGUARDA_ORG_ID,
    code: "COM-01",
    name: "Qualificação de Propostas B2B e Aprovação de Desconto",
    description:
      "Valida margem mínima por linha de produto, histórico de crédito e encaminha descontos excepcionais para alçada.",
    department: "comercial",
    status: "published",
    revision: 5,
    active_version: "v1.5",
    owner: "Mesa Comercial — Vanguarda B2B",
    updated_at: "2026-11-29T11:20:00Z",
    budget_cap_cents: 15_000_000,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: 989,
    runs_7d_count: 54,
    has_run_history: true,
    spark_7d: [6, 8, 7, 9, 8, 9, 7],
    last_edited_by_user_id: "mem_vanguarda_001",
    published_by_user_id: "mem_vanguarda_001",
    graph: {
      nodes: [
        n(
          "src_crm_quote",
          "source",
          "Proposta comercial no CRM",
          24,
          140,
          "Captura cotações B2B em estágio de envio no HubSpot.",
          {
            connector: "HubSpot · Pipeline B2B",
            failure_mode: "retry_once",
          },
          {
            connection_id: "conn_vanguarda_hubspot_01",
            connector_slug: "hubspot",
            capability_key: "hubspot_deal_stage_changed",
          },
        ),
        n(
          "calc_margin",
          "deterministic",
          "Calcular margem líquida e impostos",
          300,
          140,
          "Aplica tabela vigente, frete CIF/FOB e comissão.",
          {
            connector: "Motor de Precificação Vértice",
            failure_mode: "quarantine",
            quarantine_port: true,
          },
        ),
        n(
          "decision_discount",
          "decision",
          "Margem acima do piso (22%)?",
          576,
          140,
          "Libera automaticamente propostas dentro da política comercial.",
          {
            connector: "Regra Determinística",
            failure_mode: "halt_run",
          },
        ),
        n(
          "ai_margin_brief",
          "ai_agent",
          "Analista de margem comercial (IA)",
          852,
          224,
          "Resume potencial de recorrência e mix para apoiar decisão de desconto.",
          {
            connector: "Agente Comercial Vértice (IA)",
            failure_mode: "escalate",
          },
          {
            agent_id: "agt_vanguarda_01",
          },
        ),
        n(
          "approval_sales_dir",
          "approval",
          "Alçada diretoria comercial",
          1128,
          224,
          "Aprovação de condições especiais com SLA de 4h.",
          {
            sla_hours: 4,
            approval_ceiling_cents: 15_000_000,
            connector: "Alçada Comercial Vanguarda",
            failure_mode: "escalate",
          },
        ),
        n(
          "act_emit_quote",
          "action",
          "Liberar PDF e enviar aviso WhatsApp",
          1128,
          64,
          "Disponibiliza proposta aprovada ao executivo e notifica via WhatsApp Business.",
          {
            connector: "WhatsApp Business · Mesa Comercial",
            failure_mode: "halt_run",
          },
          {
            connection_id: "conn_vanguarda_whatsapp_01",
            connector_slug: "whatsapp-business",
            capability_key: "whatsapp_send_template",
          },
        ),
        n(
          "t_quote_sent",
          "terminal",
          "Proposta liberada ao cliente",
          1404,
          140,
          "Cotação enviada e registrada na trilha comercial.",
          {
            connector: "CRM B2B",
            failure_mode: "halt_run",
          },
        ),
      ],
      edges: [
        e("src_crm_quote", "calc_margin"),
        e("calc_margin", "decision_discount"),
        e("decision_discount", "act_emit_quote", "dentro_da_politica"),
        e("decision_discount", "ai_margin_brief", "excecao_desconto"),
        e("ai_margin_brief", "approval_sales_dir"),
        e("approval_sales_dir", "act_emit_quote", "approved"),
        e("act_emit_quote", "t_quote_sent"),
      ],
    },
  });

  const com02: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_vanguarda_02",
    organization_id: VANGUARDA_ORG_ID,
    code: "COM-02",
    name: "Monitoramento de Renovação de Contratos e Churn Preventivo",
    description:
      "Detecta queda de recompra em contas recorrentes e sugere planos de contato preventivo para o time de CS.",
    department: "comercial",
    status: "draft_only",
    revision: 2,
    active_version: null,
    owner: "Expansão & Retenção — Vanguarda B2B",
    updated_at: "2026-11-28T15:00:00Z",
    budget_cap_cents: null,
    currency: "BRL",
    node_count: 0,
    deterministic_node_count: 0,
    ai_node_count: 0,
    success_rate_7d_tenths: null,
    runs_7d_count: 0,
    has_run_history: false,
    spark_7d: [0, 0, 0, 0, 0, 0, 0],
    last_edited_by_user_id: "mem_vanguarda_001",
    published_by_user_id: null,
    graph: {
      nodes: [
        n(
          "src_contracts",
          "source",
          "Base de contratos ativos",
          24,
          140,
          "Monitora janelas de renovação em 60 e 30 dias no HubSpot.",
          {
            connector: "HubSpot · Pipeline B2B",
            failure_mode: "retry_once",
          },
          {
            connection_id: "conn_vanguarda_hubspot_01",
            connector_slug: "hubspot",
            capability_key: "hubspot_deal_stage_changed",
          },
        ),
        n(
          "calc_cadence",
          "deterministic",
          "Medir frequência de pedidos 90d",
          300,
          140,
          "Identifica desvio de recompra acima de 30%.",
          {
            connector: "Motor Comercial Vértice",
            failure_mode: "halt_run",
          },
        ),
        n(
          "ai_churn_radar",
          "ai_agent",
          "Detector de risco de renovação (IA)",
          576,
          140,
          "Prioriza contas em risco com sugestão de abordagem consultiva.",
          {
            connector: "Agente de Retenção Vértice (IA)",
            failure_mode: "escalate",
          },
          {
            agent_id: "agt_vanguarda_02",
          },
        ),
        n(
          "act_crm_task",
          "action",
          "Notificar mesa comercial no Slack",
          852,
          140,
          "Registra plano de retenção e alerta o canal comercial no Slack.",
          {
            connector: "Slack · Alertas Comercial",
            failure_mode: "halt_run",
          },
          {
            connection_id: "conn_vanguarda_slack_01",
            connector_slug: "slack",
            capability_key: "slack_post_message",
          },
        ),
        n(
          "t_cs_notified",
          "terminal",
          "Alerta de retenção entregue",
          1128,
          140,
          "Executivo notificado com resumo executivo.",
          {
            connector: "CRM B2B",
            failure_mode: "halt_run",
          },
        ),
      ],
      edges: [
        e("src_contracts", "calc_cadence"),
        e("calc_cadence", "ai_churn_radar"),
        e("ai_churn_radar", "act_crm_task"),
        e("act_crm_task", "t_cs_notified"),
      ],
    },
  });

  const runs: RunDetail[] = [
    {
      id: "run_vanguarda_302",
      organization_id: VANGUARDA_ORG_ID,
      workflow_id: com01.id,
      workflow_code: com01.code,
      workflow_name: com01.name,
      workflow_version: "v1.5 · r5",
      mode: "simulation",
      status: "succeeded",
      started_at: "2026-11-29T14:10:00Z",
      finished_at: "2026-11-29T14:10:04Z",
      duration_ms: 4_120,
      estimated_ai_cost_cents: 38,
      amount_decimal: "114200.00",
      reference: "Simulação Tabela Q4 · Contas Enterprise",
      triggered_by_user_id: "mem_vanguarda_001",
      trigger_kind: "manual",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_vanguarda_302",
      steps: buildSeedSteps(
        com01,
        ["src_crm_quote", "calc_margin", "decision_discount", "act_emit_quote", "t_quote_sent"],
        "2026-11-29T14:10:00Z",
        "simulation",
        "Simulação Tabela Q4 · Contas Enterprise",
      ),
    },
    {
      id: "run_vanguarda_301",
      organization_id: VANGUARDA_ORG_ID,
      workflow_id: com01.id,
      workflow_code: com01.code,
      workflow_name: com01.name,
      workflow_version: "v1.5",
      mode: "production",
      status: "succeeded",
      started_at: "2026-11-29T11:30:00Z",
      finished_at: "2026-11-29T11:30:18Z",
      duration_ms: 18_200,
      estimated_ai_cost_cents: 0,
      amount_decimal: "62800.00",
      reference: "Proposta #8841 · Rede Mercantil Centro",
      triggered_by_user_id: null,
      trigger_kind: "webhook",
      retry_of_run_id: null,
      cancel_reason: null,
      idempotency_key: "idem_run_vanguarda_301",
      steps: buildSeedSteps(
        com01,
        ["src_crm_quote", "calc_margin", "decision_discount", "act_emit_quote", "t_quote_sent"],
        "2026-11-29T11:30:00Z",
        "production",
        "Proposta #8841 · Rede Mercantil Centro",
      ),
    },
  ];

  return { workflows: [com01, com02], runs };
}

export function createSeedStore(): MockStore {
  const atlas = createAtlasVarejoSeed();
  const prisma = createPrismaContabilSeed();
  const vanguarda = createVanguardaComercialSeed();
  const seededIntegrations = buildSeedConnections();
  const seededAi = buildSeedAiData();
  const seededVariables = buildSeedVariables();
  const seededAgents = buildSeedAgents();
  const seededTeam = buildSeedTeamData();

  return {
    version: "2.2.0",
    organizations: buildSeedOrganizations(),
    session: buildDefaultSession(),
    workflows: [...atlas.workflows, ...prisma.workflows, ...vanguarda.workflows],
    workflow_versions: {},
    runs: [...atlas.runs, ...prisma.runs, ...vanguarda.runs],
    approvals: [...atlas.approvals, ...prisma.approvals],
    quarantine: [...atlas.quarantine],
    external_ops: [...atlas.external_ops],
    connections: seededIntegrations.connections,
    connection_usage_logs: seededIntegrations.usageLogs,
    connection_capabilities: seededIntegrations.connectionCapabilities,
    pending_oauth_states: {},
    ai_providers: seededAi.providers,
    ai_fallback_policies: seededAi.fallbackPolicies,
    environment_variables: seededVariables.variables,
    variable_workflow_ids: seededVariables.variableWorkflowIds,
    agents: seededAgents.agents,
    agent_versions: seededAgents.agentVersions,
    agent_workflow_ids: seededAgents.agentWorkflowIds,
    departments: seededTeam.departments,
    teams: seededTeam.teams,
    roles: seededTeam.roles,
    members: seededTeam.members,
    freeze_windows: seededTeam.freeze_windows,
    org_security_settings: seededTeam.org_security_settings,
    capacity_revision_requests: [],
    read_notification_ids_by_org: {},
    user_profiles_by_id: {},
    notification_preferences_by_user_id: {},
    password_reset_tokens: [],
    mfa_enrolled_by_email: {
      "ricardo.almeida@atlasvarejo.com.br": true,
    },
    mfa_recovery_codes_by_email: {
      "ricardo.almeida@atlasvarejo.com.br": [
        DEMO_MFA_RECOVERY_CODE,
        "VRT2-7C4D",
        "VRT3-8E5F",
        "VRT4-2G6H",
        "VRT5-9J7K",
        "VRT6-3M8N",
        "VRT7-4P9Q",
        "VRT8-5R2S",
        "VRT9-6T3U",
        "VRT0-1W4X",
      ],
    },
    pending_mfa_challenges: {},
    pending_mfa_enrollments_by_email: {},
    idempotency_records: {},
    connector_availability_overrides: {},
    mcp_domain_rules: buildSeedMcpDomainRules(),
    support_tickets: buildSeedSupportTickets(),
    admin_audit_logs: buildSeedAdminAuditLogs(),
    audit_events: buildSeedAuditEvents(),
    workflow_webhook_triggers: {},
    run_inputs: {},
    run_extra_events: {},
    reference_at: DEMO_REFERENCE_AT,
    activity_by_org: {
      [DEFAULT_ORG_ID]: createActivity(DEMO_REFERENCE_AT, 20261129, 1),
      [PRISMA_ORG_ID]: createActivity(DEMO_REFERENCE_AT, 20261130, 0.55),
      [VANGUARDA_ORG_ID]: createActivity(DEMO_REFERENCE_AT, 20261201, 0.35),
    },
  };
}
