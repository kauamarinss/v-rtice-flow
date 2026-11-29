import type { Approval, GraphEdge, GraphNode, QuarantineRecord, RunDetail, WorkflowDetail } from "@/types/verticeApi";

const n = (
  id: string,
  kind: GraphNode["kind"],
  label: string,
  x: number,
  y: number,
  description?: string,
  config: GraphNode["config"] = {},
): GraphNode => ({ id, kind, label, position: { x, y }, config, ...(description ? { description } : {}) });

const e = (source: string, target: string, condition?: string): GraphEdge => ({
  id: `${source}__${target}`,
  source,
  target,
  ...(condition ? { condition } : {}),
});

export interface MockStore {
  version: "2.1.1";
  workflows: WorkflowDetail[];
  runs: RunDetail[];
  approvals: Approval[];
  quarantine: QuarantineRecord[];
  /** Instante de referência dos dados demonstrativos (ISO). */
  reference_at: string;
  /** Eventos compactos: [minutos desde epoch, departamento 0..3, desfecho 0=sucesso 1=falha 2=intervenção] */
  activity: [number, number, number][];
}

export const DEMO_REFERENCE_AT = "2026-11-29T15:00:00Z";

/** Gera 60 dias de atividade determinística (PRNG fixo) para os gráficos demonstrativos. */
export function createActivity(referenceAt: string): [number, number, number][] {
  let seed = 20261129;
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
    const n = Math.round(rnd() * 5 * hourWeight(h) * (weekend ? 0.35 : 1) * growth);
    for (let i = 0; i < n; i++) {
      const r = rnd();
      const dept = r < 0.45 ? 0 : r < 0.72 ? 1 : r < 0.9 ? 2 : 3;
      const o = rnd();
      out.push([m + Math.floor(rnd() * 60), dept, o < 0.86 ? 0 : o < 0.93 ? 1 : 2]);
    }
  }
  return out;
}

export function createSeedStore(): MockStore {
  const auto01: WorkflowDetail = {
    id: "wf_auto_01",
    code: "AUTO-01",
    name: "Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
    description:
      "Cruza XML da NFe, Pedido de Compra no ERP e Conferência Física na Doca/WMS antes de liberar o pagamento.",
    status: "shadow",
    revision: 7,
    owner: "Controladoria — Contas a Pagar",
    updated_at: "2026-11-27T18:42:00Z",
    budget_cap_cents: null,
    currency: "BRL",
    node_count: 0,
    graph: {
      nodes: [
        n("src_nfe_xml", "source", "XML da NFe", 0, 0, "Captura do XML autorizado pela SEFAZ (chave de 44 dígitos)."),
        n("src_po_erp", "source", "Pedido de Compra no ERP", 0, 120, "Leitura do pedido aprovado e condições comerciais."),
        n("src_dock_wms", "source", "Conferência Física na Doca/WMS", 0, 240, "Quantidades efetivamente recebidas e avarias."),
        n("normalize", "deterministic", "Normalizar e casar itens", 260, 120, "Correlaciona NCM, SKU, quantidades e preços unitários."),
        n("match_engine", "deterministic", "Motor 3-Way Match", 520, 120, "Aplica tolerâncias de preço (±0,5%) e quantidade (±1 un).", { price_tolerance_bp: 50, qty_tolerance_units: 1 }),
        n("ai_divergence", "ai_agent", "Analista de divergências (IA)", 780, 200, "Classifica a divergência e sugere glosa ou liberação."),
        n("decision_match", "decision", "Houve divergência?", 780, 40),
        n("approval_ap", "approval", "Aprovação do comprador", 1040, 200, "SLA de 24h úteis.", { sla_hours: 24 }),
        n("t_clean_match", "terminal", "Match limpo — lançar no ERP", 1300, 0, "Sem divergência: lançamento automático."),
        n("t_release_erp", "terminal", "Liberação aprovada no ERP", 1300, 120),
        n("t_reject_glosa", "terminal", "Rejeição / glosa ao fornecedor", 1300, 240),
        n("t_sla_escalation", "terminal", "Escalonamento por SLA expirado", 1300, 360),
      ],
      edges: [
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
    },
  };

  const auto02: WorkflowDetail = {
    id: "wf_auto_02",
    code: "AUTO-02",
    name: "Reposição Inteligente Anti-Ruptura Curva A com Trava de Orçamento",
    description:
      "Projeta ruptura de itens Curva A, sugere pedidos de reposição e bloqueia acima do teto orçamentário.",
    status: "draft_only",
    revision: 3,
    owner: "Suprimentos — Planejamento",
    updated_at: "2026-11-28T11:05:00Z",
    budget_cap_cents: 25_000_000,
    currency: "BRL",
    node_count: 0,
    graph: {
      nodes: [
        n("src_stock", "source", "Posição de estoque (WMS)", 0, 60),
        n("src_sales", "source", "Histórico de vendas 90 dias", 0, 180),
        n("abc_filter", "deterministic", "Filtrar Curva A", 260, 120),
        n("ai_forecast", "ai_agent", "Projeção de ruptura (IA)", 520, 120, "Estima dias de cobertura por SKU."),
        n("build_po", "deterministic", "Montar sugestão de pedido", 780, 120),
        n("budget_lock", "decision", "Dentro do teto orçamentário?", 1040, 120, undefined, { budget_cap_cents: 25_000_000 }),
        n("approval_budget", "approval", "Aprovação da gerência", 1300, 220),
        n("act_send_po", "action", "Emitir pedido no ERP", 1560, 60),
        n("t_done", "terminal", "Reposição emitida", 1820, 60),
        n("t_blocked", "terminal", "Bloqueado por orçamento", 1560, 300),
      ],
      edges: [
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
    },
  };
  for (const w of [auto01, auto02]) w.node_count = w.graph.nodes.length;

  const run = (
    id: string,
    wf: WorkflowDetail,
    mode: RunDetail["mode"],
    status: RunDetail["status"],
    started_at: string,
    finished_at: string | null,
    amount_decimal: string | null,
    reference: string,
  ): RunDetail => ({
    id,
    workflow_id: wf.id,
    workflow_code: wf.code,
    workflow_name: wf.name,
    mode,
    status,
    started_at,
    finished_at,
    amount_decimal,
    reference,
    idempotency_key: `idem_${id}`,
    steps: wf.graph.nodes.slice(0, 5).map((node, i) => ({
      node_id: node.id,
      label: node.label,
      status: i < 4 ? "succeeded" : status,
      started_at,
      finished_at: i < 4 ? started_at : finished_at,
    })),
  });

  const runs: RunDetail[] = [
    run("run_1042", auto01, "shadow", "waiting_approval", "2026-11-29T13:02:00Z", null, "48230.75", "NFe 35261108…0412"),
    run("run_1041", auto01, "shadow", "succeeded", "2026-11-29T12:40:00Z", "2026-11-29T12:41:10Z", "12873.40", "NFe 35261108…0398"),
    run("run_1040", auto01, "production", "requires_reconciliation", "2026-11-29T11:15:00Z", null, "9120.00", "NFe 35261108…0377"),
    run("run_1039", auto02, "simulation", "running", "2026-11-29T14:55:00Z", null, "231400.00", "Ciclo semanal 48"),
    run("run_1038", auto01, "shadow", "failed", "2026-11-28T17:20:00Z", "2026-11-28T17:20:44Z", "3310.90", "NFe 35261108…0351"),
    run("run_1037", auto01, "shadow", "expired", "2026-11-27T09:00:00Z", "2026-11-28T09:00:00Z", "18750.00", "NFe 35261108…0322"),
  ];

  const approvals: Approval[] = [
    {
      id: "apr_501",
      run_id: "run_1042",
      workflow_code: "AUTO-01",
      title: "Divergência de preço unitário — Fornecedor Atlas Embalagens",
      reason: "Preço na NFe 1,8% acima do pedido em 3 itens (tolerância 0,5%).",
      status: "pending",
      amount_decimal: "48230.75",
      requested_at: "2026-11-29T13:04:00Z",
      sla_due_at: "2026-11-30T13:04:00Z",
      revision: 1,
    },
    {
      id: "apr_500",
      run_id: "run_1037",
      workflow_code: "AUTO-01",
      title: "Quantidade recebida menor que a faturada — Doca 3",
      reason: "Conferência registrou 46 de 50 caixas.",
      status: "expired",
      amount_decimal: "18750.00",
      requested_at: "2026-11-27T09:01:00Z",
      sla_due_at: "2026-11-28T09:01:00Z",
      revision: 2,
    },
  ];

  const quarantine: QuarantineRecord[] = [
    {
      id: "qtn_301",
      run_id: "run_1041",
      workflow_code: "AUTO-01",
      title: "XML com CNPJ do destinatário divergente",
      reason: "CNPJ da NFe não corresponde à filial do pedido; registro isolado antes do lançamento.",
      amount_decimal: "6420.10",
      detected_at: "2026-11-29T12:41:00Z",
      status: "open",
      revision: 1,
    },
  ];

  return {
    version: "2.1.1",
    workflows: [auto01, auto02],
    runs,
    approvals,
    quarantine,
    reference_at: DEMO_REFERENCE_AT,
    activity: createActivity(DEMO_REFERENCE_AT),
  };
}
