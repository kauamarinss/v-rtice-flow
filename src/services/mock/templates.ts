import {
  VerticeApiError,
  type AgentRoleKind,
  type AgentTone,
  type AgentToolBinding,
  type Department,
  type GraphEdge,
  type GraphNode,
  type InstalledTemplateResult,
  type TemplateItem,
  type TemplateKind,
  type TemplateSegment,
  type WorkflowDetail,
  type WorkflowGraph,
} from "@/types/verticeApi";
import { createAgentOp } from "./ai";
import { CONNECTOR_CATALOG } from "./connectorsCatalog";
import {
  buildAntiRuptureCurveAGraph,
  buildThreeWayMatchGraph,
  syncWorkflowGraphCounts,
} from "./seed";
import { clone, getActiveOrgId, type MockStore } from "./store";

interface WorkflowTemplateRecipe {
  kind: "workflow";
  item: TemplateItem;
  department: Department;
  budgetCapCents: number | null;
  buildGraph: () => WorkflowGraph;
}

interface AgentTemplateRecipe {
  kind: "agent";
  item: TemplateItem;
  roleKind: AgentRoleKind;
  departmentLabel: string;
  tone: AgentTone;
  instructions: string;
  structuredOutputRules: string;
  temperatureTenths: number;
  maxTokensPerRun: number;
  maxCostPerRunCents: number;
  contextSources: string[];
}

type TemplateRecipe = WorkflowTemplateRecipe | AgentTemplateRecipe;

function mkNode(
  id: string,
  kind: GraphNode["kind"],
  label: string,
  x: number,
  y: number,
  description: string,
  connectorSlug: string | null = null,
  extraConfig: GraphNode["config"] = {},
): GraphNode {
  return {
    id,
    kind,
    label,
    description,
    position: { x, y },
    config: {
      failure_mode: kind === "ai_agent" || kind === "approval" ? "escalate" : "halt_run",
      ...extraConfig,
    },
    ...(connectorSlug ? { connector_slug: connectorSlug } : {}),
  };
}

function mkEdge(source: string, target: string, condition?: string): GraphEdge {
  return {
    id: `${source}__${target}`,
    source,
    target,
    ...(condition ? { condition } : {}),
  };
}

const TEMPLATE_RECIPES: readonly TemplateRecipe[] = [
  /* ── 1. VAREJO (3) ─────────────────────────────────────────────────────── */
  {
    kind: "workflow",
    department: "financeiro_fiscal",
    budgetCapCents: null,
    item: {
      id: "tpl_varejo_3way_match",
      kind: "workflow",
      segment: "varejo",
      name: "Auditoria 3-Way Match NFe × Pedido × Doca",
      short_description:
        "Cruza XML da NFe (parse_nfe), Pedido de Compra no ERP (fetch_po) e Conferência na Doca/WMS (fetch_receipt) com 4 desfechos auditáveis.",
      required_connector_slugs: ["sap-s4hana", "erp-wms-generico", "custom-rest-api"],
      estimated_setup_minutes: 15,
      deterministic_nodes_count: 11,
      ai_nodes_count: 1,
      highlights: [
        "3 fontes reais (NFe, ERP, WMS)",
        "4 ramificações terminais governadas",
        "SLA de aprovação 24h + porta de quarentena",
      ],
      preview_steps: [
        "Ingestão paralela: XML da NFe (parse_nfe), Pedido ERP (fetch_po) e Recebimento Doca/WMS (fetch_receipt)",
        "Normalização determinística e motor de conciliação em centavos inteiros",
        "Classificação de divergência com Agente de IA fiscal",
        "Aprovação humana por alçada e 4 desfechos: match limpo, liberação aprovada, glosa/rejeição ou SLA expirado",
      ],
    },
    buildGraph: () => buildThreeWayMatchGraph(),
  },
  {
    kind: "workflow",
    department: "compras",
    budgetCapCents: 25_000_000,
    item: {
      id: "tpl_varejo_anti_ruptura",
      kind: "workflow",
      segment: "varejo",
      name: "Reposição Anti-Ruptura Curva A",
      short_description:
        "Monitora cobertura de estoque Curva A no WMS, calcula giro 90 dias, sugere lote de compra e aplica trava de teto orçamentário.",
      required_connector_slugs: ["sap-s4hana", "erp-wms-generico"],
      estimated_setup_minutes: 12,
      deterministic_nodes_count: 9,
      ai_nodes_count: 1,
      highlights: [
        "Trava de orçamento R$ 250.000,00",
        "Giro 30/60/90 dias determinístico",
        "Aprovação em lote com teto +20%",
      ],
      preview_steps: [
        "Leitura de posição livre, trânsito e estoque de segurança no WMS",
        "Cálculo determinístico de dias de cobertura e lote econômico",
        "Priorização de SKUs críticos por Agente de IA de Suprimentos",
        "Validação contra trava orçamentária e aprovação gerencial antes de emitir pedido no ERP",
      ],
    },
    buildGraph: () => buildAntiRuptureCurveAGraph(),
  },
  {
    kind: "workflow",
    department: "operacoes",
    budgetCapCents: 5_000_000,
    item: {
      id: "tpl_varejo_perdas_descartes",
      kind: "workflow",
      segment: "varejo",
      name: "Auditoria de Perdas e Descartes de Loja",
      short_description:
        "Consolida registros de avaria, validade vencida e quebras operacionais de loja, sinaliza anomalias recorrentes e exige validação de Prevenção de Perdas.",
      required_connector_slugs: ["erp-wms-generico", "google-sheets", "slack"],
      estimated_setup_minutes: 10,
      deterministic_nodes_count: 6,
      ai_nodes_count: 1,
      highlights: [
        "Detecção de recorrência por loja/SKU",
        "Relatório auditável em planilha",
        "Escalonamento automático no Slack",
      ],
      preview_steps: [
        "Coleta diária de baixas de inventário e avarias por filial no WMS",
        "Cálculo determinístico de percentual de perda vs. meta por categoria",
        "Análise de padrão atípico por Agente de IA de Prevenção de Perdas",
        "Aprovação de baixa contábil acima do limite e alerta estruturado no Slack",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_wms_losses",
          "source",
          "Baixas e avarias de loja (WMS)",
          24,
          140,
          "Extrai registros diários de descarte e avaria por filial.",
          "erp-wms-generico",
        ),
        mkNode(
          "calc_loss_rate",
          "deterministic",
          "Calcular índice de quebra por SKU",
          280,
          140,
          "Compara valor em centavos com o limite aceitável da categoria.",
        ),
        mkNode(
          "dec_threshold",
          "decision",
          "Acima da meta de perdas?",
          536,
          140,
          "Separa baixas dentro da tolerância das exceções de auditoria.",
        ),
        mkNode(
          "ai_loss_pattern",
          "ai_agent",
          "Auditor de padrões de perda (IA)",
          792,
          220,
          "Identifica concentração atípica por turno, fornecedor ou câmera fria.",
        ),
        mkNode(
          "apr_loss_prevention",
          "approval",
          "Aprovação Prevenção de Perdas",
          1048,
          220,
          "Validação gerencial para baixas acima de R$ 5.000,00.",
          null,
          { sla_hours: 12 },
        ),
        mkNode(
          "act_log_sheet",
          "action",
          "Registrar auditoria e alertar Slack",
          1048,
          60,
          "Grava linha auditável em planilha e notifica o canal regional.",
          "google-sheets",
        ),
        mkNode(
          "t_loss_done",
          "terminal",
          "Baixa auditada e encerrada",
          1304,
          140,
          "Fluxo concluído com trilha auditável.",
          "slack",
        ),
      ],
      edges: [
        mkEdge("src_wms_losses", "calc_loss_rate"),
        mkEdge("calc_loss_rate", "dec_threshold"),
        mkEdge("dec_threshold", "act_log_sheet", "dentro_da_meta"),
        mkEdge("dec_threshold", "ai_loss_pattern", "anomalia"),
        mkEdge("ai_loss_pattern", "apr_loss_prevention"),
        mkEdge("apr_loss_prevention", "t_loss_done", "approved"),
        mkEdge("act_log_sheet", "t_loss_done"),
      ],
    }),
  },

  /* ── 2. ESCRITÓRIO CONTÁBIL (3) ────────────────────────────────────────── */
  {
    kind: "workflow",
    department: "financeiro_fiscal",
    budgetCapCents: null,
    item: {
      id: "tpl_contabil_triagem_nfe",
      kind: "workflow",
      segment: "contabil",
      name: "Triagem e Extração de NFe/NFS-e com Solicitação de Correção",
      short_description:
        "Recebe anexos XML/PDF de clientes por e-mail, valida CNPJ/CFOP/retenções, organiza no Drive e solicita carta de correção automaticamente.",
      required_connector_slugs: ["gmail", "google-drive", "postgresql"],
      estimated_setup_minutes: 12,
      deterministic_nodes_count: 7,
      ai_nodes_count: 1,
      highlights: [
        "Leitura de anexos Gmail + Drive",
        "Validação de CFOP, CST e ISS/IRRF",
        "E-mail formal de correção com aprovação",
      ],
      preview_steps: [
        "Captura de e-mails com anexos XML/PDF na caixa fiscal monitorada",
        "Extração e validação determinística de CNPJ, competência e retenções",
        "Classificação fiscal de itens ambíguos por Agente de IA contábil",
        "Arquivamento por cliente/competência no Drive e solicitação de correção quando divergente",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_gmail_xml",
          "source",
          "Caixa fiscal Gmail (XML/PDF)",
          24,
          140,
          "Monitora mensagens com anexos fiscais dos clientes.",
          "gmail",
        ),
        mkNode(
          "parse_doc_fiscal",
          "deterministic",
          "Extrair campos NFe / NFS-e",
          272,
          140,
          "Valida chave de acesso, CNPJ emitente/tomador e retenções.",
          null,
          { quarantine_port: true },
        ),
        mkNode(
          "dec_fiscal_ok",
          "decision",
          "Documento fiscal íntegro?",
          520,
          140,
          "Direciona notas íntegras para arquivo e divergentes para triagem.",
        ),
        mkNode(
          "ai_fiscal_triage",
          "ai_agent",
          "Classificador fiscal (IA)",
          768,
          232,
          "Analisa divergência de CFOP/ISS e redige solicitação técnica ao cliente.",
        ),
        mkNode(
          "apr_accountant",
          "approval",
          "Revisão do analista fiscal",
          1016,
          232,
          "Valida solicitação de carta de correção antes do envio.",
          null,
          { sla_hours: 16 },
        ),
        mkNode(
          "act_drive_archive",
          "action",
          "Arquivar no Google Drive + DB",
          768,
          56,
          "Salva XML/PDF na pasta da competência e registra no PostgreSQL.",
          "google-drive",
        ),
        mkNode(
          "act_send_correction",
          "action",
          "Enviar pedido de correção (Gmail)",
          1264,
          232,
          "Dispara e-mail formal ao cliente com checklist da pendência.",
          "gmail",
        ),
        mkNode(
          "t_contabil_done",
          "terminal",
          "Documento escriturado / tratado",
          1512,
          140,
          "Competência atualizada com rastreabilidade completa.",
          "postgresql",
        ),
      ],
      edges: [
        mkEdge("src_gmail_xml", "parse_doc_fiscal"),
        mkEdge("parse_doc_fiscal", "dec_fiscal_ok"),
        mkEdge("dec_fiscal_ok", "act_drive_archive", "integro"),
        mkEdge("dec_fiscal_ok", "ai_fiscal_triage", "divergente"),
        mkEdge("ai_fiscal_triage", "apr_accountant"),
        mkEdge("apr_accountant", "act_send_correction", "approved"),
        mkEdge("act_drive_archive", "t_contabil_done"),
        mkEdge("act_send_correction", "t_contabil_done"),
      ],
    }),
  },
  {
    kind: "workflow",
    department: "financeiro_fiscal",
    budgetCapCents: null,
    item: {
      id: "tpl_contabil_guias_obrigacoes",
      kind: "workflow",
      segment: "contabil",
      name: "Conferência de Guias e Obrigações Acessórias",
      short_description:
        "Confere vencimentos, códigos de receita e valores de DAS, DARF e guias estaduais contra o banco fiscal antes de liberar o envio aos clientes.",
      required_connector_slugs: ["google-drive", "postgresql", "gmail"],
      estimated_setup_minutes: 10,
      deterministic_nodes_count: 6,
      ai_nodes_count: 1,
      highlights: [
        "Conferência de código de barras e CNPJ",
        "Trava contra variação atípica > 15%",
        "Protocolo auditável de entrega",
      ],
      preview_steps: [
        "Leitura de guias geradas na pasta de fechamento no Google Drive",
        "Batimento determinístico de CNPJ, competência e valor contra base PostgreSQL",
        "Revisão por Agente de IA para explicar variações relevantes frente ao mês anterior",
        "Aprovação do contador responsável e envio protocolado ao cliente via Gmail",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_drive_guias",
          "source",
          "Pasta de guias mensais (Drive)",
          24,
          140,
          "Monitora PDFs de DAS, DARF e GNRE gerados na competência.",
          "google-drive",
        ),
        mkNode(
          "check_pg_apuracao",
          "deterministic",
          "Cruzar guia × apuração SQL",
          280,
          140,
          "Confere CNPJ, código de receita e valor exato em centavos.",
          "postgresql",
        ),
        mkNode(
          "dec_var",
          "decision",
          "Variação > 15% ou divergência?",
          536,
          140,
          "Identifica necessidade de revisão humana antes do envio.",
        ),
        mkNode(
          "ai_tax_explainer",
          "ai_agent",
          "Analista de variação tributária (IA)",
          792,
          220,
          "Explica causas prováveis de oscilação tributária com base no histórico.",
        ),
        mkNode(
          "apr_contador",
          "approval",
          "Validação do contador responsável",
          1048,
          220,
          "Libera o lote de guias após conferência.",
          null,
          { sla_hours: 8 },
        ),
        mkNode(
          "act_send_guia",
          "action",
          "Protocolar envio ao cliente (Gmail)",
          1048,
          60,
          "Envia guia conferida com prazo de vencimento destacado.",
          "gmail",
        ),
        mkNode(
          "t_guias_ok",
          "terminal",
          "Obrigações protocoladas",
          1304,
          140,
          "Protocolo gravado para auditoria do escritório.",
        ),
      ],
      edges: [
        mkEdge("src_drive_guias", "check_pg_apuracao"),
        mkEdge("check_pg_apuracao", "dec_var"),
        mkEdge("dec_var", "act_send_guia", "conforme"),
        mkEdge("dec_var", "ai_tax_explainer", "revisar"),
        mkEdge("ai_tax_explainer", "apr_contador"),
        mkEdge("apr_contador", "act_send_guia", "approved"),
        mkEdge("act_send_guia", "t_guias_ok"),
      ],
    }),
  },
  {
    kind: "agent",
    roleKind: "specialist",
    departmentLabel: "Fiscal & Tributário",
    tone: "formal_audit",
    temperatureTenths: 1,
    maxTokensPerRun: 6_000,
    maxCostPerRunCents: 180,
    contextSources: [
      "Regras CFOP / CST / NCM do escritório",
      "Calendário de obrigações acessórias",
      "Histórico fiscal por CNPJ",
    ],
    instructions:
      "Atue como Auditor Fiscal Sênior de escritório contábil. Analise XMLs de NFe/NFS-e, valide CFOP, CST, NCM e retenções federais/municipais (ISS, PIS/COFINS, IRRF). Sinalize divergências com precisão exata em centavos e proponha solicitações de correção sempre sujeitas à aprovação do contador responsável.",
    structuredOutputRules:
      'Retorne JSON estrito com { "cnpj": string, "status_fiscal": "conforme" | "divergente", "achados": string[], "acao_recomendada": string, "requires_human_approval": boolean }.',
    item: {
      id: "tpl_contabil_agente_fiscal",
      kind: "agent",
      segment: "contabil",
      name: "Agente Auditor Fiscal",
      short_description:
        "Especialista em revisão de NFe/NFS-e, enquadramento CFOP/CST e triagem de retenções com tom de auditoria formal e aprovação humana obrigatória.",
      required_connector_slugs: ["gmail", "google-drive", "postgresql"],
      estimated_setup_minutes: 6,
      deterministic_nodes_count: 0,
      ai_nodes_count: 1,
      highlights: [
        "Tom de auditoria formal (temp 0,1)",
        "Saída estruturada em JSON fiscal",
        "Trava humana em envios ao cliente",
      ],
      preview_steps: [
        "Lê documentos fiscais recebidos via Gmail e Google Drive",
        "Consulta histórico tributário do cliente em modo somente leitura (PostgreSQL)",
        "Produz parecer estruturado com achados de CFOP, NCM e retenções",
        "Propõe solicitação de correção pausando para revisão do contador",
      ],
    },
  },

  /* ── 3. COMERCIAL (3) ──────────────────────────────────────────────────── */
  {
    kind: "workflow",
    department: "comercial",
    budgetCapCents: null,
    item: {
      id: "tpl_comercial_leads_crm",
      kind: "workflow",
      segment: "comercial",
      name: "Qualificação de Novos Leads + CRM + Alerta no Slack",
      short_description:
        "Enriquece leads B2B recém-chegados, pontua aderência ao ICP com IA, atualiza o negócio no HubSpot e aciona o executivo no Slack.",
      required_connector_slugs: ["hubspot", "slack", "whatsapp-business"],
      estimated_setup_minutes: 8,
      deterministic_nodes_count: 5,
      ai_nodes_count: 1,
      highlights: [
        "Score ICP explicável com evidências",
        "Atualização automática no HubSpot",
        "Alerta prioritário no Slack comercial",
      ],
      preview_steps: [
        "Disparo quando novo lead ou negócio entra no funil HubSpot",
        "Validação determinística de domínio corporativo, CNPJ e porte",
        "Qualificação consultiva e resumo de abordagem pelo Agente de IA B2B",
        "Atualização do card no CRM e notificação instantânea no Slack da mesa comercial",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_hubspot_lead",
          "source",
          "Novo lead / deal no HubSpot",
          24,
          140,
          "Dispara quando um lead entra na etapa de entrada do funil.",
          "hubspot",
        ),
        mkNode(
          "enrich_cnpj",
          "deterministic",
          "Validar CNPJ, porte e duplicidade",
          280,
          140,
          "Confere se a conta já existe no CRM e enriquece CNAE.",
        ),
        mkNode(
          "ai_lead_scorer",
          "ai_agent",
          "Qualificador ICP B2B (IA)",
          536,
          140,
          "Classifica aderência (A/B/C) e sugere pauta inicial de descoberta.",
        ),
        mkNode(
          "act_update_crm",
          "action",
          "Atualizar score e dono no HubSpot",
          792,
          80,
          "Grava score e resumo estruturado no negócio.",
          "hubspot",
        ),
        mkNode(
          "act_slack_sales",
          "action",
          "Notificar executivo no Slack",
          792,
          210,
          "Envia alerta com contexto e link direto do CRM.",
          "slack",
        ),
        mkNode(
          "t_lead_routed",
          "terminal",
          "Lead qualificado e distribuído",
          1060,
          140,
          "Atendimento comercial iniciado com SLA rastreado.",
          "whatsapp-business",
        ),
      ],
      edges: [
        mkEdge("src_hubspot_lead", "enrich_cnpj"),
        mkEdge("enrich_cnpj", "ai_lead_scorer"),
        mkEdge("ai_lead_scorer", "act_update_crm"),
        mkEdge("ai_lead_scorer", "act_slack_sales"),
        mkEdge("act_update_crm", "t_lead_routed"),
        mkEdge("act_slack_sales", "t_lead_routed"),
      ],
    }),
  },
  {
    kind: "workflow",
    department: "comercial",
    budgetCapCents: 15_000_000,
    item: {
      id: "tpl_comercial_followup_propostas",
      kind: "workflow",
      segment: "comercial",
      name: "Follow-up Inteligente de Propostas",
      short_description:
        "Monitora propostas B2B paradas há mais de 48h no CRM, prepara mensagem personalizada com IA e exige revisão do executivo antes do envio.",
      required_connector_slugs: ["hubspot", "gmail", "slack"],
      estimated_setup_minutes: 10,
      deterministic_nodes_count: 5,
      ai_nodes_count: 1,
      highlights: [
        "Monitoramento de SLA de proposta (48h)",
        "Rascunho consultivo contextualizado",
        "Aprovação humana antes de contatar o cliente",
      ],
      preview_steps: [
        "Varredura diária de propostas em aberto sem interação há 48h no HubSpot",
        "Verificação determinística de valor, validade da proposta e histórico recente",
        "Geração de rascunho de follow-up pelo Agente Comercial (IA)",
        "Revisão pelo executivo e disparo via Gmail + registro no Slack",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_stalled_deals",
          "source",
          "Propostas sem resposta > 48h",
          24,
          140,
          "Seleciona negócios em fase de proposta aberta no HubSpot.",
          "hubspot",
        ),
        mkNode(
          "calc_priority",
          "deterministic",
          "Priorizar por valor e validade",
          280,
          140,
          "Ordena propostas por receita potencial em centavos e prazo.",
        ),
        mkNode(
          "ai_draft_followup",
          "ai_agent",
          "Redator de follow-up B2B (IA)",
          536,
          140,
          "Elabora mensagem consultiva citando escopo e próximos passos.",
        ),
        mkNode(
          "apr_exec_review",
          "approval",
          "Revisão do executivo de contas",
          792,
          140,
          "Garante revisão humana antes de qualquer e-mail ao prospect.",
          null,
          { sla_hours: 12 },
        ),
        mkNode(
          "act_gmail_send",
          "action",
          "Enviar follow-up e logar no CRM",
          1048,
          140,
          "Dispara e-mail aprovado e atualiza atividade no HubSpot.",
          "gmail",
        ),
        mkNode(
          "t_followup_sent",
          "terminal",
          "Follow-up registrado",
          1304,
          140,
          "Proposta acompanhada com histórico completo.",
          "slack",
        ),
      ],
      edges: [
        mkEdge("src_stalled_deals", "calc_priority"),
        mkEdge("calc_priority", "ai_draft_followup"),
        mkEdge("ai_draft_followup", "apr_exec_review"),
        mkEdge("apr_exec_review", "act_gmail_send", "approved"),
        mkEdge("act_gmail_send", "t_followup_sent"),
      ],
    }),
  },
  {
    kind: "agent",
    roleKind: "specialist",
    departmentLabel: "Comercial B2B",
    tone: "consultative",
    temperatureTenths: 3,
    maxTokensPerRun: 5_000,
    maxCostPerRunCents: 150,
    contextSources: [
      "Playbook de ICP e objeções B2B",
      "Política comercial de descontos e alçadas",
      "Histórico de contas no CRM",
    ],
    instructions:
      "Atue como Agente Qualificador B2B consultivo. Avalie dados cadastrais, contexto de negócio e fit com o ICP. Classifique a prioridade (Alta/Média/Baixa), identifique riscos de margem ou prazo e nunca envie mensagens externas ao cliente sem aprovação do executivo responsável.",
    structuredOutputRules:
      'Retorne JSON com { "icp_tier": "A" | "B" | "C", "score_int": number, "buying_signals": string[], "next_step": string, "requires_human_approval": boolean }.',
    item: {
      id: "tpl_comercial_agente_b2b",
      kind: "agent",
      segment: "comercial",
      name: "Agente Qualificador B2B",
      short_description:
        "Avalia fit comercial, sintetiza sinais de compra do CRM e prepara recomendações objetivas de abordagem para o time de vendas.",
      required_connector_slugs: ["hubspot", "slack"],
      estimated_setup_minutes: 5,
      deterministic_nodes_count: 0,
      ai_nodes_count: 1,
      highlights: [
        "Tom consultivo executivo",
        "Integração nativa com HubSpot e Slack",
        "Saída estruturada de score ICP",
      ],
      preview_steps: [
        "Consulta histórico da empresa e negócio em aberto no HubSpot",
        "Cruza critérios do playbook de ICP e política de margem",
        "Gera score estruturado e roteiro de descoberta para o executivo",
        "Publica resumo priorizado no Slack aguardando aprovação para contato externo",
      ],
    },
  },

  /* ── 4. FINANCEIRO (2) ─────────────────────────────────────────────────── */
  {
    kind: "workflow",
    department: "financeiro_fiscal",
    budgetCapCents: 15_000_000,
    item: {
      id: "tpl_financeiro_conciliacao_dda",
      kind: "workflow",
      segment: "financeiro",
      name: "Conciliação Bancária DDA × ERP com Aprovação",
      short_description:
        "Captura boletos DDA, cruza com títulos a pagar no SAP S/4HANA, isola divergências de beneficiário em quarentena e exige aprovação acima da alçada.",
      required_connector_slugs: ["sap-s4hana", "custom-rest-api", "slack"],
      estimated_setup_minutes: 15,
      deterministic_nodes_count: 7,
      ai_nodes_count: 1,
      highlights: [
        "Proteção contra boleto fraudulento",
        "Aritmética exata em centavos",
        "Idempotência obrigatória na liberação",
      ],
      preview_steps: [
        "Captura diária de títulos DDA via API bancária (REST) e contas a pagar no ERP",
        "Validação determinística de CNPJ beneficiário, linha digitável e valor exato",
        "Análise de divergências de juros/desconto por Agente Financeiro (IA)",
        "Aprovação da Tesouraria acima de R$ 15.000,00 e liberação idempotente no ERP",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_dda_api",
          "source",
          "Boletos DDA bancário (REST)",
          24,
          80,
          "Captura boletos emitidos contra os CNPJs da empresa.",
          "custom-rest-api",
          { quarantine_port: true },
        ),
        mkNode(
          "src_sap_ap",
          "source",
          "Títulos a pagar no ERP (SAP)",
          24,
          210,
          "Lê partidas abertas no Contas a Pagar.",
          "sap-s4hana",
        ),
        mkNode(
          "match_dda_erp",
          "deterministic",
          "Conciliar DDA × ERP (centavos)",
          288,
          145,
          "Confere beneficiário, vencimento e valor exato sem float.",
        ),
        mkNode(
          "dec_dda",
          "decision",
          "Match exato e dentro da alçada?",
          544,
          145,
          "Separa títulos limpos das divergências ou altos valores.",
        ),
        mkNode(
          "ai_treasury",
          "ai_agent",
          "Analista de Tesouraria (IA)",
          800,
          225,
          "Verifica encargos, descontos contratuais e risco de duplicidade.",
        ),
        mkNode(
          "apr_treasury",
          "approval",
          "Aprovação Tesouraria",
          1056,
          225,
          "Alçada financeira obrigatória antes da liberação.",
          null,
          { sla_hours: 8 },
        ),
        mkNode(
          "act_sap_release",
          "action",
          "Liberar pagamento no SAP",
          1056,
          65,
          "Autoriza pagamento com chave de idempotência.",
          "sap-s4hana",
        ),
        mkNode(
          "t_dda_done",
          "terminal",
          "Conciliação concluída",
          1312,
          145,
          "Status atualizado e resumo publicado no Slack.",
          "slack",
        ),
      ],
      edges: [
        mkEdge("src_dda_api", "match_dda_erp"),
        mkEdge("src_sap_ap", "match_dda_erp"),
        mkEdge("match_dda_erp", "dec_dda"),
        mkEdge("dec_dda", "act_sap_release", "match_limpo"),
        mkEdge("dec_dda", "ai_treasury", "excecao_ou_alcada"),
        mkEdge("ai_treasury", "apr_treasury"),
        mkEdge("apr_treasury", "act_sap_release", "approved"),
        mkEdge("act_sap_release", "t_dda_done"),
      ],
    }),
  },
  {
    kind: "agent",
    roleKind: "specialist",
    departmentLabel: "Financeiro/Fiscal",
    tone: "analytical_direct",
    temperatureTenths: 1,
    maxTokensPerRun: 5_000,
    maxCostPerRunCents: 160,
    contextSources: [
      "Plano de contas e centros de custo",
      "Regras de conciliação DDA/OFX",
      "Alçadas da Tesouraria",
    ],
    instructions:
      "Atue como Agente Conciliador Financeiro. Analise divergências entre extratos/boletos DDA e lançamentos do ERP. Reporte diferenças em centavos exatos, sugira a contrapartida contábil mais provável e exija aprovação humana antes de liberar pagamentos ou estornos.",
    structuredOutputRules:
      'Retorne JSON com { "match_status": "exato" | "divergente", "delta_cents": number, "suggested_account": string, "requires_human_approval": boolean }.',
    item: {
      id: "tpl_financeiro_agente_conciliador",
      kind: "agent",
      segment: "financeiro",
      name: "Agente Conciliador Financeiro",
      short_description:
        "Investiga partidas em aberto entre banco e ERP, explica diferenças de juros/tarifas em centavos exatos e propõe reclassificações governadas.",
      required_connector_slugs: ["sap-s4hana", "google-sheets"],
      estimated_setup_minutes: 6,
      deterministic_nodes_count: 0,
      ai_nodes_count: 1,
      highlights: [
        "Precisão exata em centavos",
        "Tom analítico direto (temp 0,1)",
        "Bloqueio de escritas sem aprovação",
      ],
      preview_steps: [
        "Consulta partidas em aberto no ERP (SAP S/4HANA) em modo leitura",
        "Compara valores, juros e tarifas contra planilhas de fechamento",
        "Gera parecer objetivo indicando causa da diferença e conta sugerida",
        "Propõe conciliação pausando para validação da Tesouraria",
      ],
    },
  },

  /* ── 5. OPERAÇÕES (3) ──────────────────────────────────────────────────── */
  {
    kind: "workflow",
    department: "operacoes",
    budgetCapCents: 8_000_000,
    item: {
      id: "tpl_operacoes_cte_frete",
      kind: "workflow",
      segment: "operacoes",
      name: "Auditoria de CT-e e Frete TMS × ERP",
      short_description:
        "Audita conhecimentos de transporte (CT-e) contra tabelas de frete negociadas no TMS e faturas no ERP, bloqueando cobranças indevidas de pedágio ou Gris.",
      required_connector_slugs: ["sap-s4hana", "custom-rest-api", "google-sheets"],
      estimated_setup_minutes: 14,
      deterministic_nodes_count: 7,
      ai_nodes_count: 1,
      highlights: [
        "Conferência de frete peso, Gris e pedágio",
        "Glosa automática de cobrança fora da tabela",
        "Relatório consolidado por transportadora",
      ],
      preview_steps: [
        "Ingestão de XML de CT-e (API REST) e tabela de frete contratada no ERP",
        "Recálculo determinístico de frete peso, Ad Valorem, Gris e pedágio",
        "Análise de justificativas de reentrega/espera por Agente Logístico (IA)",
        "Aprovação de glosa e registro auditável em Google Sheets + SAP",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_cte_xml",
          "source",
          "XML CT-e transportadoras (REST)",
          24,
          80,
          "Recebe CT-e emitidos por transportadoras parceiras.",
          "custom-rest-api",
          { quarantine_port: true },
        ),
        mkNode(
          "src_sap_freight",
          "source",
          "Tabela de frete contratada (SAP)",
          24,
          210,
          "Consulta contrato vigente de frete por rota e peso.",
          "sap-s4hana",
        ),
        mkNode(
          "calc_freight",
          "deterministic",
          "Recalcular frete, Gris e pedágio",
          288,
          145,
          "Apura diferença em centavos entre CT-e e contrato.",
        ),
        mkNode(
          "dec_freight",
          "decision",
          "Diferença acima de R$ 25,00?",
          544,
          145,
          "Direciona fretes conformes para liberação automática.",
        ),
        mkNode(
          "ai_freight_audit",
          "ai_agent",
          "Auditor de frete e ocorrências (IA)",
          800,
          225,
          "Cruza ocorrências de reentrega e estadia para embasar glosa.",
        ),
        mkNode(
          "apr_logistics",
          "approval",
          "Aprovação Logística / Frete",
          1056,
          225,
          "Decide liberação ou glosa parcial da fatura de frete.",
          null,
          { sla_hours: 24 },
        ),
        mkNode(
          "act_log_freight",
          "action",
          "Lançar frete aprovado e auditar",
          1056,
          65,
          "Escritura no SAP e registra indicador na planilha de transportadoras.",
          "google-sheets",
        ),
        mkNode(
          "t_freight_done",
          "terminal",
          "Auditoria de CT-e finalizada",
          1312,
          145,
          "Fatura liberada ou contestada com evidência completa.",
          "sap-s4hana",
        ),
      ],
      edges: [
        mkEdge("src_cte_xml", "calc_freight"),
        mkEdge("src_sap_freight", "calc_freight"),
        mkEdge("calc_freight", "dec_freight"),
        mkEdge("dec_freight", "act_log_freight", "conforme"),
        mkEdge("dec_freight", "ai_freight_audit", "divergente"),
        mkEdge("ai_freight_audit", "apr_logistics"),
        mkEdge("apr_logistics", "act_log_freight", "approved"),
        mkEdge("act_log_freight", "t_freight_done"),
      ],
    }),
  },
  {
    kind: "workflow",
    department: "operacoes",
    budgetCapCents: null,
    item: {
      id: "tpl_operacoes_sla_entregas",
      kind: "workflow",
      segment: "operacoes",
      name: "Monitoramento de SLA de Entregas e Exceções de Doca",
      short_description:
        "Acompanha atrasos críticos de expedição e doca no WMS, classifica impacto por cliente/carga e aciona a torre de controle no Slack e WhatsApp.",
      required_connector_slugs: ["erp-wms-generico", "slack", "whatsapp-business"],
      estimated_setup_minutes: 9,
      deterministic_nodes_count: 5,
      ai_nodes_count: 1,
      highlights: [
        "Monitoramento contínuo de janela de doca",
        "Priorização de cargas críticas/perecíveis",
        "Comunicação governada com cliente",
      ],
      preview_steps: [
        "Leitura periódica de pedidos em atraso ou retenção na doca (WMS)",
        "Cálculo determinístico de risco de quebra de SLA contratual",
        "Priorização de plano de contingência pelo Agente de Torre de Controle (IA)",
        "Alerta imediato no Slack e envio de aviso ao cliente mediante aprovação",
      ],
    },
    buildGraph: () => ({
      nodes: [
        mkNode(
          "src_wms_sla",
          "source",
          "Fila de expedição e doca (WMS)",
          24,
          140,
          "Monitora romaneios próximos ao limite de janela de expedição.",
          "erp-wms-generico",
        ),
        mkNode(
          "calc_sla_risk",
          "deterministic",
          "Calcular risco de atraso SLA",
          280,
          140,
          "Identifica rotas com janela restante inferior a 2 horas.",
        ),
        mkNode(
          "ai_tower",
          "ai_agent",
          "Analista Torre de Controle (IA)",
          536,
          140,
          "Sugere remanejamento de doca e ordena clientes críticos.",
        ),
        mkNode(
          "act_slack_tower",
          "action",
          "Alertar Torre de Controle (Slack)",
          792,
          80,
          "Publica lista priorizada de pedidos em risco no canal operacional.",
          "slack",
        ),
        mkNode(
          "apr_customer_msg",
          "approval",
          "Aprovar aviso ao cliente",
          792,
          215,
          "Valida comunicação proativa de novo prazo via WhatsApp.",
          null,
          { sla_hours: 4 },
        ),
        mkNode(
          "t_sla_handled",
          "terminal",
          "Contingência registrada",
          1060,
          140,
          "Ocorrência acompanhada até a expedição.",
          "whatsapp-business",
        ),
      ],
      edges: [
        mkEdge("src_wms_sla", "calc_sla_risk"),
        mkEdge("calc_sla_risk", "ai_tower"),
        mkEdge("ai_tower", "act_slack_tower"),
        mkEdge("ai_tower", "apr_customer_msg"),
        mkEdge("act_slack_tower", "t_sla_handled"),
        mkEdge("apr_customer_msg", "t_sla_handled", "approved"),
      ],
    }),
  },
  {
    kind: "agent",
    roleKind: "coordinator",
    departmentLabel: "Operações",
    tone: "operational_concise",
    temperatureTenths: 2,
    maxTokensPerRun: 6_500,
    maxCostPerRunCents: 200,
    contextSources: [
      "SLAs de doca e recebimento físico",
      "Regras de priorização Curva A e cargas críticas",
      "Escalonamento de incidentes operacionais",
    ],
    instructions:
      "Atue como Agente Coordenador de Operações e Doca. Consolide gargalos de recebimento, expedição e divergências de frete, delegando análises detalhadas aos especialistas da organização quando disponíveis e destacando ações imediatas com foco em SLA.",
    structuredOutputRules:
      'Retorne JSON com { "summary": string, "priority": "critica" | "alta" | "normal", "recommended_actions": string[], "requires_human_approval": boolean }.',
    item: {
      id: "tpl_operacoes_agente_logistica",
      kind: "agent",
      segment: "operacoes",
      name: "Agente Coordenador de Operações & Doca",
      short_description:
        "Coordenador multi-agente para priorizar gargalos de doca, recebimento e SLA logístico com checklists concisos para a torre de controle.",
      required_connector_slugs: ["erp-wms-generico", "slack"],
      estimated_setup_minutes: 7,
      deterministic_nodes_count: 0,
      ai_nodes_count: 1,
      highlights: [
        "Perfil Coordenador multi-agente",
        "Tom operacional conciso",
        "Integrado a WMS e alertas no Slack",
      ],
      preview_steps: [
        "Recebe alertas de doca, recebimento e expedição do WMS",
        "Orquestra especialistas da organização para cruzar impacto fiscal e de estoque",
        "Entrega plano conciso de mitigação com prioridades claras",
        "Escala alertas para a torre de controle no Slack",
      ],
    },
  },
];

const TEMPLATE_CATALOG: readonly TemplateItem[] = TEMPLATE_RECIPES.map((r) => r.item);

function nextWorkflowIdentifiers(store: MockStore): { id: string; code: string } {
  let maxSeq = store.workflows.length;
  for (const wf of store.workflows) {
    const codeMatch = /^AUTO-(\d+)$/i.exec(wf.code);
    if (codeMatch?.[1]) maxSeq = Math.max(maxSeq, Number.parseInt(codeMatch[1], 10));
    const idMatch = /^wf_auto_(\d+)$/i.exec(wf.id);
    if (idMatch?.[1]) maxSeq = Math.max(maxSeq, Number.parseInt(idMatch[1], 10));
  }
  const next = maxSeq + 1;
  const padded = String(next).padStart(2, "0");
  return { id: `wf_auto_${padded}`, code: `AUTO-${padded}` };
}

function resolveOrgDepartment(store: MockStore, orgId: string, preferred: Department): Department {
  const orgDepts = store.departments.filter((d) => d.organization_id === orgId);
  if (orgDepts.length === 0) return preferred;
  const exact = orgDepts.find((d) => d.slug === preferred);
  if (exact) return exact.slug as Department;
  return orgDepts[0]!.slug as Department;
}

function resolveOrgOwner(store: MockStore, orgId: string, deptSlug: Department): string {
  const dept = store.departments.find((d) => d.organization_id === orgId && d.slug === deptSlug);
  return dept ? `${dept.name} — Template Vértice` : "Operações — Template Vértice";
}

function attachMatchingOrgConnections(
  store: MockStore,
  orgId: string,
  graph: WorkflowGraph,
): WorkflowGraph {
  const activeConns = store.connections.filter(
    (c) => c.organization_id === orgId && c.status !== "disabled",
  );
  const connBySlug = new Map<string, string>();
  for (const conn of activeConns) {
    if (!connBySlug.has(conn.connector_slug)) {
      connBySlug.set(conn.connector_slug, conn.id);
    }
  }
  return {
    nodes: graph.nodes.map((node) => {
      if (node.connector_slug && !node.connection_id) {
        const matchedId = connBySlug.get(node.connector_slug);
        if (matchedId) {
          return { ...node, connection_id: matchedId };
        }
      }
      return node;
    }),
    edges: graph.edges,
  };
}

function buildMatchingAgentTools(
  store: MockStore,
  orgId: string,
  requiredSlugs: readonly string[],
): AgentToolBinding[] {
  const activeConns = store.connections.filter(
    (c) => c.organization_id === orgId && c.status !== "disabled",
  );
  const catalogBySlug = new Map(CONNECTOR_CATALOG.map((c) => [c.slug, c]));
  const bindings: AgentToolBinding[] = [];

  for (const slug of requiredSlugs) {
    const conn = activeConns.find((c) => c.connector_slug === slug);
    const def = catalogBySlug.get(slug);
    if (!conn || !def || def.capabilities.length === 0) continue;
    const cap = def.capabilities.find((c) => c.kind === "action") ?? def.capabilities[0];
    if (!cap) continue;
    const isWrite = /(post|create|send|append|upload|upsert|update|write)/i.test(cap.key);
    bindings.push({
      connection_id: conn.id,
      connector_slug: conn.connector_slug,
      capability_key: cap.key,
      permission_mode: isWrite ? "propose_with_approval" : "read_only",
    });
  }
  return bindings;
}

export function listTemplatesOp(kind?: TemplateKind, segment?: TemplateSegment): TemplateItem[] {
  return clone(
    TEMPLATE_CATALOG.filter(
      (tpl) => (!kind || tpl.kind === kind) && (!segment || tpl.segment === segment),
    ),
  );
}

export function installTemplateOp(store: MockStore, templateId: string): InstalledTemplateResult {
  const recipe = TEMPLATE_RECIPES.find((r) => r.item.id === templateId);
  if (!recipe) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Template "${templateId}" não encontrado na biblioteca.`,
    );
  }

  const orgId = getActiveOrgId(store);

  if (recipe.kind === "workflow") {
    const { id, code } = nextWorkflowIdentifiers(store);
    const now = new Date().toISOString();
    const department = resolveOrgDepartment(store, orgId, recipe.department);
    const graph = attachMatchingOrgConnections(store, orgId, recipe.buildGraph());

    const created: WorkflowDetail = syncWorkflowGraphCounts({
      id,
      organization_id: orgId,
      code,
      name: recipe.item.name,
      description: recipe.item.short_description,
      department,
      status: "draft_only",
      revision: 1,
      active_version: null,
      owner: resolveOrgOwner(store, orgId, department),
      updated_at: now,
      budget_cap_cents: recipe.budgetCapCents,
      currency: "BRL",
      node_count: 0,
      deterministic_node_count: 0,
      ai_node_count: 0,
      success_rate_7d_tenths: null,
      runs_7d_count: 0,
      has_run_history: false,
      spark_7d: [0, 0, 0, 0, 0, 0, 0],
      graph,
      last_edited_by_user_id: store.session.user.id,
      published_by_user_id: null,
    });

    store.workflows.unshift(created);
    store.workflow_versions[created.id] = [
      {
        revision: 1,
        saved_at: now,
        summary: `Instalado a partir do template "${recipe.item.name}"`,
        status: "draft_only",
        graph: clone(graph),
      },
    ];
    return {
      kind: "workflow",
      template_id: recipe.item.id,
      created_id: created.id,
      target_route: `/flows/${created.id}`,
      workflow: clone(created),
    };
  }

  // Agent template installation
  const matchedTools = buildMatchingAgentTools(store, orgId, recipe.item.required_connector_slugs);
  const delegatedAgentIds =
    recipe.roleKind === "coordinator"
      ? store.agents
          .filter(
            (a) =>
              a.organization_id === orgId &&
              a.deleted_at == null &&
              a.role_kind === "specialist" &&
              a.status !== "archived",
          )
          .slice(0, 2)
          .map((a) => a.id)
      : [];

  const createdAgent = createAgentOp(store, {
    name: recipe.item.name,
    description: recipe.item.short_description,
    role_kind: recipe.roleKind,
    department_label: recipe.departmentLabel,
    tone: recipe.tone,
    instructions: recipe.instructions,
    structured_output_rules: recipe.structuredOutputRules,
    temperature_tenths: recipe.temperatureTenths,
    tool_bindings: matchedTools,
    delegated_agent_ids: delegatedAgentIds,
    memory_config: {
      short_term_window_messages: 12,
      persist_entity_context: true,
      context_sources: [...recipe.contextSources],
      max_tokens_per_run: recipe.maxTokensPerRun,
      max_cost_per_run_cents: recipe.maxCostPerRunCents,
      require_human_approval_for_writes: true,
    },
    shared_with: "organization",
  });

  return {
    kind: "agent",
    template_id: recipe.item.id,
    created_id: createdAgent.id,
    target_route: `/agents/${createdAgent.id}`,
    agent: createdAgent,
  };
}

export function buildTemplatesCatalogFixture() {
  return {
    schema_version: "1.0.0" as const,
    templates: TEMPLATE_RECIPES.map((recipe) => {
      if (recipe.kind === "workflow") {
        return {
          ...clone(recipe.item),
          department: recipe.department,
          budget_cap_cents: recipe.budgetCapCents,
          graph: clone(recipe.buildGraph()),
        };
      }
      return {
        ...clone(recipe.item),
        role_kind: recipe.roleKind,
        department_label: recipe.departmentLabel,
        tone: recipe.tone,
        instructions: recipe.instructions,
        structured_output_rules: recipe.structuredOutputRules,
        temperature_tenths: recipe.temperatureTenths,
        max_tokens_per_run: recipe.maxTokensPerRun,
        max_cost_per_run_cents: recipe.maxCostPerRunCents,
        context_sources: [...recipe.contextSources],
      };
    }),
  };
}
