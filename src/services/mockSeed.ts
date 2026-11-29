import type {
  Approval,
  ExternalOp,
  GraphEdge,
  GraphNode,
  QuarantineRecord,
  RunDetail,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";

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
  external_ops: ExternalOp[];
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
    const count = Math.round(rnd() * 5 * hourWeight(h) * (weekend ? 0.35 : 1) * growth);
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
      n("src_nfe_xml", "source", "XML da NFe", 24, 24, "Captura do XML autorizado pela SEFAZ (chave de 44 dígitos).", {
        step_key: "parse_nfe",
        connector: "SEFAZ · DistDFe / XML NFe",
        failure_mode: "quarantine",
        quarantine_port: true,
      }),
      n("src_po_erp", "source", "Pedido de Compra no ERP", 24, 152, "Leitura do pedido aprovado e condições comerciais.", {
        step_key: "fetch_po",
        connector: "SAP S/4HANA · MM (Pedido)",
        failure_mode: "retry_once",
      }),
      n("src_dock_wms", "source", "Conferência Física na Doca/WMS", 24, 280, "Quantidades efetivamente recebidas e avarias.", {
        step_key: "fetch_receipt",
        connector: "WMS · Conferência de Doca",
        failure_mode: "retry_once",
      }),
      n("normalize", "deterministic", "Normalizar e casar itens", 300, 152, "Correlaciona NCM, SKU, quantidades e preços unitários, isolando anomalias cadastrais.", {
        connector: "Motor Fiscal Vértice",
        failure_mode: "quarantine",
        quarantine_port: true,
      }),
      n("match_engine", "deterministic", "Motor 3-Way Match", 576, 152, "Aplica tolerâncias de preço (±0,5%) e quantidade (±1 un).", {
        price_tolerance_bp: 50,
        qty_tolerance_units: 1,
        connector: "Motor 3-Way Match Vértice",
        failure_mode: "quarantine",
        quarantine_port: true,
      }),
      n("decision_match", "decision", "Houve divergência?", 852, 152, "Avalia se todos os itens estão dentro da tolerância contratual.", {
        connector: "Regra Determinística",
        failure_mode: "halt_run",
      }),
      n("ai_divergence", "ai_agent", "Analista de divergências (IA)", 1128, 224, "Classifica a divergência e sugere glosa ou liberação com evidências.", {
        connector: "Agente Fiscal Vértice (IA)",
        failure_mode: "escalate",
      }),
      n("approval_ap", "approval", "Aprovação do comprador", 1404, 224, "SLA de 24h úteis com prévia auditável por item.", {
        sla_hours: 24,
        approval_ceiling_cents: 5_000_000,
        connector: "Alçada Compras / Contas a Pagar",
        failure_mode: "escalate",
      }),
      n("t_clean_match", "terminal", "Match limpo — lançar no ERP", 1680, 24, "Sem divergência: lançamento automático auditado.", {
        connector: "SAP S/4HANA · MIRO",
        failure_mode: "halt_run",
      }),
      n("t_release_erp", "terminal", "Liberação aprovada no ERP", 1680, 152, "Pagamento liberado após aprovação humana do lote.", {
        connector: "SAP S/4HANA · MIRO",
        failure_mode: "halt_run",
      }),
      n("t_reject_glosa", "terminal", "Rejeição / glosa ao fornecedor", 1680, 280, "Divergência recusada com aviso formal de glosa.", {
        connector: "Portal Fornecedores · Glosa",
        failure_mode: "halt_run",
      }),
      n("t_sla_escalation", "terminal", "Escalonamento por SLA expirado", 1680, 408, "Prazo de 24h vencido: encaminhado à controladoria.", {
        connector: "Controladoria · Alerta SLA",
        failure_mode: "escalate",
      }),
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
  };
}

export function buildAntiRuptureCurveAGraph(): WorkflowGraph {
  return {
    nodes: [
      n("src_stock", "source", "Posição de estoque (WMS)", 24, 72, "Saldo livre, trânsito e estoque de segurança por CD.", {
        connector: "WMS · Posição de Estoque",
        failure_mode: "retry_once",
      }),
      n("src_sales", "source", "Histórico de vendas 90 dias", 24, 200, "Consumo diário médio e sazonalidade dos últimos 90d.", {
        connector: "ERP · Faturamento & Giro",
        failure_mode: "retry_once",
      }),
      n("abc_filter", "deterministic", "Filtrar Curva A", 300, 136, "Seleciona SKUs Curva A e isola cadastros incompletos em quarentena.", {
        connector: "Classificador ABC Vértice",
        failure_mode: "quarantine",
        quarantine_port: true,
      }),
      n("ai_forecast", "ai_agent", "Projeção de ruptura (IA)", 576, 136, "Estima dias de cobertura e risco de ruptura por SKU.", {
        connector: "Agente de Demanda Vértice (IA)",
        failure_mode: "escalate",
      }),
      n("build_po", "deterministic", "Montar sugestão de pedido", 852, 136, "Respeita lote mínimo, múltiplo e lead time do fornecedor.", {
        connector: "Motor de Compras Vértice",
        failure_mode: "quarantine",
        quarantine_port: true,
      }),
      n("budget_lock", "decision", "Dentro do teto orçamentário?", 1128, 136, "Verifica se o lote sugerido respeita o teto de R$ 250.000,00.", {
        budget_cap_cents: 25_000_000,
        connector: "Trava Orçamentária",
        failure_mode: "halt_run",
      }),
      n("approval_budget", "approval", "Aprovação da gerência", 1404, 240, "Exige alçada gerencial para compras acima do teto.", {
        sla_hours: 12,
        approval_ceiling_cents: 25_000_000,
        connector: "Alçada Gerência de Compras",
        failure_mode: "escalate",
      }),
      n("act_send_po", "action", "Emitir pedido no ERP", 1680, 72, "Cria ordem de compra ME21N com chave de idempotência.", {
        connector: "SAP S/4HANA · ME21N",
        failure_mode: "halt_run",
      }),
      n("t_done", "terminal", "Reposição emitida", 1956, 72, "Pedido confirmado e disponibilizado ao fornecedor.", {
        connector: "SAP S/4HANA · Compras",
        failure_mode: "halt_run",
      }),
      n("t_blocked", "terminal", "Bloqueado por orçamento", 1680, 296, "Solicitação retida por decisão da alçada.", {
        connector: "Governança Orçamentária",
        failure_mode: "halt_run",
      }),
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

export function createSeedStore(): MockStore {
  const auto01: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_auto_01",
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
    spark_7d: [22, 26, 25, 29, 27, 31, 24],
    created_from: "template_three_way_match",
    graph: buildThreeWayMatchGraph(),
  });

  const auto02: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_auto_02",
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
    spark_7d: [1, 2, 2, 3, 1, 3, 2],
    created_from: "template_anti_rupture_curve_a",
    graph: buildAntiRuptureCurveAGraph(),
  });

  const auto03: WorkflowDetail = syncWorkflowGraphCounts({
    id: "wf_auto_03",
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
    spark_7d: [41, 44, 46, 43, 49, 45, 44],
    graph: {
      nodes: [
        n("src_cte", "source", "XML do CT-e (SEFAZ)", 24, 72, "Captura automática de CT-e autorizado na SEFAZ.", {
          connector: "SEFAZ · DistDFe CT-e",
          failure_mode: "quarantine",
          quarantine_port: true,
        }),
        n("src_tms", "source", "Romaneio e tabela no TMS", 24, 200, "Tabela contratual de frete peso e pedágios.", {
          connector: "TMS · Tabelas de Frete",
          failure_mode: "retry_once",
        }),
        n("calc_freight", "deterministic", "Conferir frete peso × cubagem", 300, 136, "Recalcula ICMS, peso cubado e taxas acessórias.", {
          connector: "Motor Tarifário Vértice",
          failure_mode: "quarantine",
          quarantine_port: true,
        }),
        n("decision_tariff", "decision", "Dentro da tolerância tarifária?", 576, 136, "Compara valor cobrado contra tabela homologada.", {
          connector: "Regra Determinística",
          failure_mode: "halt_run",
        }),
        n("ai_occurrence", "ai_agent", "Analista de ocorrências de entrega (IA)", 852, 240, "Interpreta comprovantes de entrega e justificativas de diária.", {
          connector: "Agente Logístico Vértice (IA)",
          failure_mode: "escalate",
        }),
        n("approval_logistics", "approval", "Alçada de transportes", 1128, 240, "Aprovação de divergências tarifárias pela coordenação.", {
          sla_hours: 16,
          approval_ceiling_cents: 8_500_000,
          connector: "Alçada Logística",
          failure_mode: "escalate",
        }),
        n("act_post_cte", "action", "Escriturar CT-e no ERP", 1128, 56, "Registra documento fiscal para pagamento programado.", {
          connector: "SAP S/4HANA · Fiscal/MM",
          failure_mode: "halt_run",
        }),
        n("t_cte_posted", "terminal", "CT-e escriturado", 1404, 56, "Fatura liberada no contas a pagar logístico.", {
          connector: "SAP S/4HANA · FI",
          failure_mode: "halt_run",
        }),
        n("t_cte_contested", "terminal", "Glosa enviada à transportadora", 1404, 240, "Contestação automática aberta com evidências.", {
          connector: "Portal Transportadoras",
          failure_mode: "halt_run",
        }),
      ],
      edges: [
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
    spark_7d: [29, 34, 31, 36, 35, 33, 30],
    graph: {
      nodes: [
        n("src_order", "source", "Pedido de venda retido (CRM/ERP)", 24, 72, "Captura pedidos bloqueados por regra de exposição.", {
          connector: "CRM / ERP · Pedidos",
          failure_mode: "retry_once",
        }),
        n("src_ar", "source", "Exposição e títulos em aberto", 24, 200, "Consulta posição de contas a receber e pontualidade.", {
          connector: "ERP · Contas a Receber",
          failure_mode: "retry_once",
        }),
        n("credit_rules", "deterministic", "Calcular limite disponível", 300, 136, "Consolida limite aprovado, duplicatas abertas e cheques.", {
          connector: "Motor de Crédito Vértice",
          failure_mode: "quarantine",
          quarantine_port: true,
        }),
        n("decision_limit", "decision", "Excede limite de crédito?", 576, 136, "Direciona para liberação automática ou comitê.", {
          connector: "Regra Determinística",
          failure_mode: "halt_run",
        }),
        n("ai_credit_memo", "ai_agent", "Parecerista de risco B2B (IA)", 852, 240, "Gera parecer resumido com histórico e garantias do cliente.", {
          connector: "Agente de Crédito Vértice (IA)",
          failure_mode: "escalate",
        }),
        n("approval_credit", "approval", "Comitê de crédito comercial", 1128, 240, "Decisão colegiada para exposição acima da política.", {
          sla_hours: 8,
          approval_ceiling_cents: 50_000_000,
          connector: "Alçada Comitê de Crédito",
          failure_mode: "escalate",
        }),
        n("act_release_order", "action", "Liberar faturamento no ERP", 1128, 56, "Remove bloqueio comercial e envia para separação.", {
          connector: "SAP S/4HANA · SD",
          failure_mode: "halt_run",
        }),
        n("t_order_released", "terminal", "Pedido liberado para separação", 1404, 56, "Ordem encaminhada ao WMS.", {
          connector: "WMS · Expedição",
          failure_mode: "halt_run",
        }),
        n("t_order_held", "terminal", "Retido — solicitar garantia", 1404, 240, "Comercial notificado para renegociação ou garantia.", {
          connector: "CRM · Notificação Comercial",
          failure_mode: "halt_run",
        }),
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

  const run = (
    id: string,
    wf: WorkflowDetail,
    mode: RunDetail["mode"],
    status: RunDetail["status"],
    started_at: string,
    finished_at: string | null,
    amount_decimal: string | null,
    reference: string,
    idempotency_key = `idem_${id}`,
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
    idempotency_key,
    steps: wf.graph.nodes.slice(0, 5).map((node, i) => ({
      node_id: node.id,
      label: node.label,
      status: i < 4 ? "succeeded" : status,
      started_at,
      finished_at: i < 4 ? started_at : finished_at,
    })),
  });

  const runs: RunDetail[] = [
    run("run_1043", auto02, "shadow", "waiting_approval", "2026-11-29T14:18:00Z", null, "264500.00", "Ciclo Curva A · CD-01"),
    run("run_1042", auto01, "shadow", "waiting_approval", "2026-11-29T13:02:00Z", null, "48230.75", "NFe 35261108…0412"),
    run("run_1041", auto01, "shadow", "succeeded", "2026-11-29T12:40:00Z", "2026-11-29T12:41:10Z", "12873.40", "NFe 35261108…0398"),
    run(
      "run_1040",
      auto01,
      "production",
      "requires_reconciliation",
      "2026-11-29T11:15:00Z",
      null,
      "9120.00",
      "NFe 35261108…0377",
      "idem_run_1040_sap_miro_0377",
    ),
    run("run_1039", auto02, "simulation", "running", "2026-11-29T14:55:00Z", null, "231400.00", "Ciclo semanal 48"),
    run("run_1038", auto01, "shadow", "failed", "2026-11-28T17:20:00Z", "2026-11-28T17:20:44Z", "3310.90", "NFe 35261108…0351"),
    run("run_1037", auto01, "shadow", "expired", "2026-11-27T09:00:00Z", "2026-11-28T09:00:00Z", "18750.00", "NFe 35261108…0322"),
  ];

  // Soma exata de apr_501: 120*18450 (2_214_000) + 850*1985 (1_687_250) + 45*20485 (921_825) = 4_823_075 centavos ("48230.75")
  const approvals: Approval[] = [
    {
      id: "apr_501",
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
      sla_due_at: "2026-11-30T13:04:00Z",
      revision: 1,
      items: [
        {
          id: "itm_501_1",
          sku: "SKU-EMB-4410",
          description: "Bobina Filme Stretch Cast 500mm × 25µm",
          unit: "RL",
          suggested_qty: 120,
          approved_qty: 120,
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
              billed_qty: 120,
              unit_price_cents: 18_450,
              issued_at: "2026-11-29T08:15:00Z",
            },
            purchase_order: {
              po_number: "PO-4500198420",
              buyer: "Mariana Costa (Suprimentos Indiretos)",
              ordered_qty: 120,
              contracted_price_cents: 18_100,
              tolerance_rule: "Preço ±0,5% · Quantidade ±1 RL",
            },
            dock_receipt: {
              receipt_id: "WMS-REC-99214",
              dock: "Doca 02 · CD Jundiaí",
              inspector: "Carlos Eduardo Silva",
              received_qty: 120,
              damaged_qty: 0,
              received_at: "2026-11-29T12:48:00Z",
            },
          },
        },
        {
          id: "itm_501_2",
          sku: "SKU-CXA-2090",
          description: "Caixa Papelão Ondulado Parede Dupla BC 60×40×40",
          unit: "UN",
          suggested_qty: 850,
          approved_qty: 850,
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
              billed_qty: 850,
              unit_price_cents: 1_985,
              issued_at: "2026-11-29T08:15:00Z",
            },
            purchase_order: {
              po_number: "PO-4500198420",
              buyer: "Mariana Costa (Suprimentos Indiretos)",
              ordered_qty: 850,
              contracted_price_cents: 1_950,
              tolerance_rule: "Preço ±0,5% · Quantidade ±1 UN",
            },
            dock_receipt: {
              receipt_id: "WMS-REC-99214",
              dock: "Doca 02 · CD Jundiaí",
              inspector: "Carlos Eduardo Silva",
              received_qty: 850,
              damaged_qty: 0,
              received_at: "2026-11-29T12:48:00Z",
            },
          },
        },
        {
          id: "itm_501_3",
          sku: "SKU-FIT-1105",
          description: "Fita Arquear PET Recartilhada 16mm × 0,8mm",
          unit: "RL",
          suggested_qty: 45,
          approved_qty: 45,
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
              billed_qty: 45,
              unit_price_cents: 20_485,
              issued_at: "2026-11-29T08:15:00Z",
            },
            purchase_order: {
              po_number: "PO-4500198420",
              buyer: "Mariana Costa (Suprimentos Indiretos)",
              ordered_qty: 45,
              contracted_price_cents: 20_150,
              tolerance_rule: "Preço ±0,5% · Quantidade ±1 RL",
            },
            dock_receipt: {
              receipt_id: "WMS-REC-99214",
              dock: "Doca 02 · CD Jundiaí",
              inspector: "Carlos Eduardo Silva",
              received_qty: 45,
              damaged_qty: 0,
              received_at: "2026-11-29T12:48:00Z",
            },
          },
        },
      ],
    },
    // Soma exata de apr_502: 20*845000 (16_900_000) + 150*43000 (6_450_000) + 25*124000 (3_100_000) = 26_450_000 centavos ("264500.00")
    {
      id: "apr_502",
      run_id: "run_1043",
      workflow_code: "AUTO-02",
      title: "Reposição Curva A acima do teto orçamentário — CD-01",
      reason: "Lote sugerido (R$ 264.500,00) excede em 5,8% a trava de R$ 250.000,00 por risco de ruptura em 4 dias.",
      status: "pending",
      mode: "shadow",
      target_system: "SAP S/4HANA · Compras (Pedido Automático ME21N)",
      expected_preview_sha256: "3a7e19c4d802f51b64e9a2c7018f3d5b92c4e60a1d8f7b3e5c9024a6f1d8b37e",
      suggested_total_cents: 26_450_000,
      approved_total_cents: 26_450_000,
      amount_decimal: "264500.00",
      requested_at: "2026-11-29T14:20:00Z",
      sla_due_at: "2026-11-30T10:00:00Z",
      revision: 1,
      items: [
        {
          id: "itm_502_1",
          sku: "SKU-RES-8801",
          description: "Resina Polipropileno Homopolímero H503 (Big Bag 1.000kg)",
          unit: "BB",
          suggested_qty: 20,
          approved_qty: 20,
          approved_qty_decimal: "20",
          unit_price_cents: 845_000,
          selected: true,
          evidence: {
            kind: "stock_turnover",
            divergence_summary:
              "Cobertura física atual caiu para 3,5 dias frente ao lead time de 7 dias do fornecedor. Giro acelerou +22% nos últimos 30 dias pela linha de extrusão 04.",
            wms_position: {
              warehouse: "CD-01 · Silo Químico Jundiaí",
              free_stock_qty: 7,
              in_transit_qty: 0,
              safety_stock_qty: 12,
              coverage_days_decimal: "3.5",
            },
            turnover_history: {
              abc_class: "A",
              avg_daily_consumption: 2,
              consumed_30d: 62,
              consumed_60d: 114,
              consumed_90d: 168,
            },
            replenishment_policy: {
              supplier_name: "Braskem Petroquímica S.A.",
              lead_time_days: 7,
              min_lot_qty: 10,
              budget_cap_cents: 25_000_000,
            },
          },
        },
        {
          id: "itm_502_2",
          sku: "SKU-PIG-3020",
          description: "Masterbatch Branco Dióxido de Titânio 70% (Saco 25kg)",
          unit: "SC",
          suggested_qty: 150,
          approved_qty: 150,
          approved_qty_decimal: "150",
          unit_price_cents: 43_000,
          selected: true,
          evidence: {
            kind: "stock_turnover",
            divergence_summary:
              "Estoque livre abaixo do estoque de segurança (45 SC vs. 80 SC). Reposição de 150 sacos recompõe 15 dias de cobertura operacional.",
            wms_position: {
              warehouse: "CD-01 · Porta-Paletes P03",
              free_stock_qty: 45,
              in_transit_qty: 20,
              safety_stock_qty: 80,
              coverage_days_decimal: "4.5",
            },
            turnover_history: {
              abc_class: "A",
              avg_daily_consumption: 10,
              consumed_30d: 310,
              consumed_60d: 595,
              consumed_90d: 880,
            },
            replenishment_policy: {
              supplier_name: "Cromex Masterbatches Ltda.",
              lead_time_days: 5,
              min_lot_qty: 50,
              budget_cap_cents: 25_000_000,
            },
          },
        },
        {
          id: "itm_502_3",
          sku: "SKU-ADT-1190",
          description: "Aditivo Antioxidante Primário Irganox 1010 (Tambor 50kg)",
          unit: "TB",
          suggested_qty: 25,
          approved_qty: 25,
          approved_qty_decimal: "25",
          unit_price_cents: 124_000,
          selected: true,
          evidence: {
            kind: "stock_turnover",
            divergence_summary:
              "Item crítico de formulação sem substituto homologado; cobertura de 5 dias com lead time de 6 dias.",
            wms_position: {
              warehouse: "CD-01 · Câmara Climatizada C01",
              free_stock_qty: 10,
              in_transit_qty: 0,
              safety_stock_qty: 15,
              coverage_days_decimal: "5.0",
            },
            turnover_history: {
              abc_class: "A",
              avg_daily_consumption: 2,
              consumed_30d: 58,
              consumed_60d: 116,
              consumed_90d: 175,
            },
            replenishment_policy: {
              supplier_name: "BASF Químicos Industriais",
              lead_time_days: 6,
              min_lot_qty: 5,
              budget_cap_cents: 25_000_000,
            },
          },
        },
      ],
    },
    {
      id: "apr_500",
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
      sla_due_at: "2026-11-28T09:01:00Z",
      revision: 2,
      items: [],
    },
  ];

  // Soma exata de qtn_301: 312_050 + 184_960 + 145_000 = 642_010 centavos ("6420.10")
  const quarantine: QuarantineRecord[] = [
    {
      id: "qtn_301",
      run_id: "run_1041",
      workflow_code: "AUTO-01",
      title: "Registros retidos na porta quarantined — Lote NFe 0398",
      reason: "3 de 48 linhas apresentaram anomalias cadastrais/fiscais e foram isoladas sem interromper as 45 linhas válidas.",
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
    version: "2.1.1",
    workflows: [auto01, auto02, auto03, auto04],
    runs,
    approvals,
    quarantine,
    external_ops,
    reference_at: DEMO_REFERENCE_AT,
    activity: createActivity(DEMO_REFERENCE_AT),
  };
}
