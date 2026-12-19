import {
  Activity,
  Bot,
  Braces,
  CalendarClock,
  CircleDot,
  Clock,
  Cog,
  Cpu,
  Database,
  FileCode2,
  FileSpreadsheet,
  Filter,
  Flag,
  GitBranch,
  GitFork,
  GitMerge,
  Globe,
  Layers,
  ListFilter,
  Mail,
  Network,
  Play,
  Repeat,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Split,
  UserCheck,
  Variable,
  Webhook,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type {
  AgentSummary,
  ConnectorConnection,
  ConnectorDefinition,
  EnvironmentVariable,
  GraphEdge,
  GraphNode,
  NodeCategory,
  NodeKind,
  NodeOutputField,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";
import { formatCentsBRL, resolveDepartmentLabel } from "@/lib/format";

export interface NodeCategoryMeta {
  id: NodeCategory;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  iconBoxClass: string;
  pillClass: string;
  accentBorderClass: string;
}

export const NODE_CATEGORY_ORDER: readonly NodeCategory[] = [
  "trigger",
  "logic",
  "data",
  "action",
  "ai",
  "governance",
];

export const NODE_CATEGORY_META: Record<NodeCategory, NodeCategoryMeta> = {
  trigger: {
    id: "trigger",
    label: "Gatilhos",
    shortLabel: "Gatilho",
    description: "Iniciam a automação por evento, agendamento, webhook, e-mail ou disparo manual.",
    icon: Play,
    iconBoxClass: "bg-vt-info-bg text-vt-info",
    pillClass: "bg-vt-info-bg text-vt-info",
    accentBorderClass: "border-vt-info/35",
  },
  logic: {
    id: "logic",
    label: "Lógica",
    shortLabel: "Lógica",
    description:
      "Condições Se/Senão, Switch, regras AND/OR, filtros, loops, esperas e tratamento de erro.",
    icon: GitBranch,
    iconBoxClass: "bg-vt-surface-hover text-vt-graphite",
    pillClass: "bg-vt-surface-hover text-vt-muted-text",
    accentBorderClass: "border-vt-border",
  },
  data: {
    id: "data",
    label: "Dados",
    shortLabel: "Dados",
    description:
      "Consulta, transformação, mapeamento, junção de fontes, conversão de formatos e variáveis.",
    icon: Database,
    iconBoxClass: "bg-vt-surface-hover text-vt-graphite",
    pillClass: "bg-vt-surface-hover text-vt-muted-text",
    accentBorderClass: "border-vt-border",
  },
  action: {
    id: "action",
    label: "Ações & Integrações",
    shortLabel: "Ação",
    description:
      "Executa ações nas conexões corporativas cadastradas em /integrations ou via HTTP/API.",
    icon: Zap,
    iconBoxClass: "bg-vt-orange-mist text-vt-orange-deep",
    pillClass: "bg-vt-orange-mist text-vt-orange-deep",
    accentBorderClass: "border-vt-orange-deep/30",
  },
  ai: {
    id: "ai",
    label: "Inteligência Artificial",
    shortLabel: "IA",
    description:
      "Aciona agentes do Estúdio (/agents) ou tarefas especializadas usando provedores de /ai-providers.",
    icon: Bot,
    iconBoxClass: "bg-vt-ai-bg text-vt-ai",
    pillClass: "bg-vt-ai-bg text-vt-ai",
    accentBorderClass: "border-vt-ai/35",
  },
  governance: {
    id: "governance",
    label: "Governança",
    shortLabel: "Governança",
    description:
      "Aprovação humana com alçada em centavos, porta de quarentena e desfechos terminais auditáveis.",
    icon: ShieldCheck,
    iconBoxClass: "bg-vt-warning-bg text-vt-warning",
    pillClass: "bg-vt-warning-bg text-vt-warning",
    accentBorderClass: "border-vt-warning/40",
  },
};

export interface CatalogNodeTemplate {
  subtype: string;
  category: NodeCategory;
  kind: NodeKind;
  label: string;
  shortDescription: string;
  icon: LucideIcon;
  defaultConfig: GraphNode["config"];
  defaultOutputSchema: NodeOutputField[];
  connectorSlug?: string;
  connectionId?: string;
  capabilityKey?: string;
  agentId?: string;
  providerId?: string | null;
  modelId?: string | null;
}

export const STATIC_NODE_CATALOG: readonly CatalogNodeTemplate[] = [
  /* ── 1. Gatilhos (8) ─────────────────────────────────────────────────────── */
  {
    subtype: "trigger_manual",
    category: "trigger",
    kind: "source",
    label: "Disparo manual",
    shortDescription: "Inicia o fluxo sob demanda pelo operador com parâmetros iniciais.",
    icon: Play,
    defaultConfig: {
      connector: "Disparo Manual Vértice",
      trigger_mode: "manual",
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      {
        key: "triggered_by",
        label: "Operador",
        type: "string",
        example: "mariana.costa@atlasvarejo.com.br",
      },
      {
        key: "reference_id",
        label: "Referência informada",
        type: "string",
        example: "LOTE-2026-119",
      },
      { key: "triggered_at", label: "Data/hora", type: "string", example: "2026-11-29T14:00:00Z" },
    ],
  },
  {
    subtype: "trigger_schedule",
    category: "trigger",
    kind: "source",
    label: "Agendamento (Cron)",
    shortDescription:
      "Executa em horários recorrentes (dias úteis, fechamento mensal, janela fiscal).",
    icon: CalendarClock,
    defaultConfig: {
      connector: "Agendador Vértice",
      cron_expression: "0 8 * * 1-5",
      timezone: "America/Sao_Paulo",
      failure_mode: "retry_once",
    },
    defaultOutputSchema: [
      {
        key: "scheduled_at",
        label: "Horário agendado",
        type: "string",
        example: "2026-11-30T08:00:00-03:00",
      },
      { key: "cron_expression", label: "Expressão Cron", type: "string", example: "0 8 * * 1-5" },
      { key: "window_id", label: "ID da janela", type: "string", example: "WIN-20261130-0800" },
    ],
  },
  {
    subtype: "trigger_webhook",
    category: "trigger",
    kind: "source",
    label: "Webhook HTTP",
    shortDescription:
      "Recebe eventos JSON externos via URL dedicada com verificação de assinatura.",
    icon: Webhook,
    defaultConfig: {
      connector: "Webhook HTTP Vértice",
      webhook_url_demo: "https://hooks.vertice.demo/v1/org/wh_evento_entrada",
      http_method: "POST",
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      { key: "event_id", label: "ID do evento", type: "string", example: "evt_948102" },
      { key: "event_type", label: "Tipo do evento", type: "string", example: "invoice.received" },
      {
        key: "payload_json",
        label: "Corpo JSON",
        type: "object",
        example: '{"document_id":"DOC-412","total_cents":4823075}',
      },
    ],
  },
  {
    subtype: "trigger_new_record",
    category: "trigger",
    kind: "source",
    label: "Novo registro em sistema",
    shortDescription: "Dispara quando uma nova linha, pedido, lead ou documento é criado.",
    icon: FileSpreadsheet,
    defaultConfig: {
      connector: "Monitor de Registros",
      event_entity: "nova_linha_planilha",
      failure_mode: "retry_once",
    },
    defaultOutputSchema: [
      { key: "record_id", label: "ID do registro", type: "string", example: "ROW-142" },
      { key: "entity_name", label: "Entidade", type: "string", example: "Pedidos_Entrada" },
      {
        key: "customer_name",
        label: "Cliente / Fornecedor",
        type: "string",
        example: "Distribuidora Sul Ltda.",
      },
      { key: "amount_cents", label: "Valor (centavos)", type: "number", example: "1845000" },
    ],
  },
  {
    subtype: "trigger_data_change",
    category: "trigger",
    kind: "source",
    label: "Alteração de dados",
    shortDescription: "Captura mudança de status, campo financeiro ou etapa de funil.",
    icon: Activity,
    defaultConfig: {
      connector: "Monitor de Alterações",
      watched_field: "status",
      failure_mode: "retry_once",
    },
    defaultOutputSchema: [
      { key: "record_id", label: "ID do registro", type: "string", example: "DEAL-8812" },
      { key: "field_changed", label: "Campo alterado", type: "string", example: "dealstage" },
      { key: "previous_value", label: "Valor anterior", type: "string", example: "em_analise" },
      { key: "new_value", label: "Novo valor", type: "string", example: "proposta_enviada" },
    ],
  },
  {
    subtype: "trigger_email",
    category: "trigger",
    kind: "source",
    label: "E-mail recebido",
    shortDescription:
      "Monitora caixa postal corporativa para mensagens e anexos (XML, PDF, boleto).",
    icon: Mail,
    defaultConfig: {
      connector: "Caixa Postal Corporativa",
      mailbox_filter: "INBOX/Documentos",
      has_attachment: true,
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      { key: "message_id", label: "ID da mensagem", type: "string", example: "msg_194a8f2c" },
      {
        key: "from_email",
        label: "Remetente",
        type: "string",
        example: "faturamento@fornecedor.com.br",
      },
      { key: "subject", label: "Assunto", type: "string", example: "NFe 080.412 + Boleto" },
      {
        key: "attachment_name",
        label: "Anexo principal",
        type: "string",
        example: "NFe_080412.xml",
      },
    ],
  },
  {
    subtype: "trigger_external_event",
    category: "trigger",
    kind: "source",
    label: "Evento de sistema externo",
    shortDescription: "Recebe eventos de ERP, WMS, TMS, gateway de pagamento ou fila corporativa.",
    icon: CircleDot,
    defaultConfig: {
      connector: "Barramento de Eventos",
      event_topic: "erp.document.posted",
      failure_mode: "retry_once",
    },
    defaultOutputSchema: [
      { key: "topic", label: "Tópico do evento", type: "string", example: "erp.document.posted" },
      { key: "external_id", label: "ID externo", type: "string", example: "SAP-510004921" },
      { key: "emitted_at", label: "Emitido em", type: "string", example: "2026-11-29T13:10:00Z" },
    ],
  },
  {
    subtype: "trigger_subworkflow",
    category: "trigger",
    kind: "source",
    label: "Chamado por outro fluxo",
    shortDescription:
      "Permite reutilizar esta automação como sub-fluxo modular com entrada tipada.",
    icon: Workflow,
    defaultConfig: {
      connector: "Orquestrador de Sub-fluxos",
      parent_workflow_code: "AUTO-01",
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      { key: "caller_workflow_code", label: "Fluxo chamador", type: "string", example: "AUTO-01" },
      { key: "caller_run_id", label: "Execução origem", type: "string", example: "run_1042" },
      {
        key: "input_reference",
        label: "Referência repassada",
        type: "string",
        example: "NFe-080412",
      },
    ],
  },

  /* ── 2. Lógica (8) ───────────────────────────────────────────────────────── */
  {
    subtype: "logic_if_else",
    category: "logic",
    kind: "decision",
    label: "Condição Se / Senão",
    shortDescription: "Avalia regras determinísticas e direciona para o ramo verdadeiro ou falso.",
    icon: GitBranch,
    defaultConfig: {
      connector: "Motor Lógico Vértice",
      logic_combinator: "AND",
      logic_conditions_json: JSON.stringify([
        { field: "{{src_nfe_xml.total_cents}}", operator: ">", value: "500000" },
      ]),
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      { key: "condition_passed", label: "Resultado booleano", type: "boolean", example: "true" },
      { key: "matched_branch", label: "Ramo escolhido", type: "string", example: "true_branch" },
    ],
  },
  {
    subtype: "logic_switch",
    category: "logic",
    kind: "decision",
    label: "Roteador Switch (Casos)",
    shortDescription:
      "Direciona o fluxo para múltiplos ramos conforme categoria, UF ou faixa de valor.",
    icon: Split,
    defaultConfig: {
      connector: "Motor Lógico Vértice",
      switch_field: "{{etapa.categoria}}",
      switch_cases_json: JSON.stringify([
        { match: "alto_risco", label: "Risco alto" },
        { match: "padrao", label: "Fluxo padrão" },
      ]),
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      { key: "matched_case", label: "Caso selecionado", type: "string", example: "alto_risco" },
      { key: "evaluated_value", label: "Valor avaliado", type: "string", example: "alto_risco" },
    ],
  },
  {
    subtype: "logic_and_or",
    category: "logic",
    kind: "decision",
    label: "Regra composta AND / OR",
    shortDescription: "Combina múltiplas validações simultâneas com operador lógico configurável.",
    icon: Sliders,
    defaultConfig: {
      connector: "Motor Lógico Vértice",
      logic_combinator: "AND",
      logic_conditions_json: JSON.stringify([
        { field: "{{etapa.status}}", operator: "==", value: "ativo" },
        { field: "{{etapa.valor_centavos}}", operator: "<=", value: "2500000" },
      ]),
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      { key: "all_rules_passed", label: "Regras atendidas", type: "boolean", example: "true" },
      { key: "passed_count", label: "Condições verdadeiras", type: "number", example: "2" },
    ],
  },
  {
    subtype: "logic_filter",
    category: "logic",
    kind: "decision",
    label: "Filtro de passagem",
    shortDescription: "Continua a execução somente quando o registro satisfaz o critério definido.",
    icon: Filter,
    defaultConfig: {
      connector: "Motor Lógico Vértice",
      logic_combinator: "AND",
      logic_conditions_json: JSON.stringify([
        { field: "{{etapa.ativo}}", operator: "==", value: "true" },
      ]),
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      { key: "passed", label: "Passou no filtro", type: "boolean", example: "true" },
    ],
  },
  {
    subtype: "logic_loop",
    category: "logic",
    kind: "deterministic",
    label: "Repetição / Loop em lote",
    shortDescription: "Itera sobre itens de uma lista com limite seguro de iterações.",
    icon: Repeat,
    defaultConfig: {
      connector: "Iterador Determinístico",
      loop_collection_expr: "{{etapa.itens}}",
      max_iterations: 200,
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      { key: "iterations_executed", label: "Iterações executadas", type: "number", example: "12" },
      { key: "current_item_index", label: "Índice atual", type: "number", example: "0" },
    ],
  },
  {
    subtype: "logic_wait",
    category: "logic",
    kind: "deterministic",
    label: "Aguardar janela / tempo",
    shortDescription: "Pausa controlada antes de verificar retorno externo ou reavaliar SLA.",
    icon: Clock,
    defaultConfig: {
      connector: "Temporizador Vértice",
      wait_duration: 15,
      wait_unit: "minutos",
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      { key: "resumed_at", label: "Retomado em", type: "string", example: "2026-11-29T14:15:00Z" },
      { key: "waited_seconds", label: "Segundos aguardados", type: "number", example: "900" },
    ],
  },
  {
    subtype: "logic_branch",
    category: "logic",
    kind: "decision",
    label: "Ramificação paralela",
    shortDescription: "Executa trilhas paralelas independentes (ex.: notificar e gravar ERP).",
    icon: GitFork,
    defaultConfig: {
      connector: "Orquestrador de Ramos",
      branch_strategy: "parallel_all",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      { key: "branches_started", label: "Ramos iniciados", type: "number", example: "2" },
    ],
  },
  {
    subtype: "logic_error_handler",
    category: "logic",
    kind: "deterministic",
    label: "Tratador de erros / fallback",
    shortDescription:
      "Intercepta falhas recuperáveis e roteia para compensação ou alerta auditável.",
    icon: ShieldAlert,
    defaultConfig: {
      connector: "Guarda de Resiliência",
      max_retries: 1,
      fallback_action: "quarantine_and_notify",
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      { key: "error_caught", label: "Erro capturado", type: "boolean", example: "false" },
      { key: "recovery_path", label: "Rota de recuperação", type: "string", example: "normal" },
    ],
  },

  /* ── 3. Dados (8) ────────────────────────────────────────────────────────── */
  {
    subtype: "data_query",
    category: "data",
    kind: "deterministic",
    label: "Consultar registros",
    shortDescription: "Busca registros em banco SQL, ERP ou planilha usando chaves estruturadas.",
    icon: Database,
    defaultConfig: {
      connector: "Consulta Estruturada",
      query_limit: 100,
      failure_mode: "retry_once",
    },
    defaultOutputSchema: [
      { key: "records_found", label: "Total retornado", type: "number", example: "4" },
      { key: "first_record_id", label: "Primeiro ID", type: "string", example: "CLI-00941" },
    ],
  },
  {
    subtype: "data_transform",
    category: "data",
    kind: "deterministic",
    label: "Transformar campos",
    shortDescription: "Normaliza CNPJ, datas ISO, centavos inteiros e textos padronizados.",
    icon: Cog,
    defaultConfig: {
      connector: "Transformador Vértice",
      normalize_currency_cents: true,
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      {
        key: "normalized_document",
        label: "Documento normalizado",
        type: "string",
        example: "42108911000180",
      },
      {
        key: "amount_cents",
        label: "Valor normalizado (centavos)",
        type: "number",
        example: "4823075",
      },
    ],
  },
  {
    subtype: "data_map",
    category: "data",
    kind: "deterministic",
    label: "Mapear estrutura",
    shortDescription: "Remapeia campos de origem para o contrato esperado pelo sistema de destino.",
    icon: Layers,
    defaultConfig: {
      connector: "Mapeador de Esquema",
      strict_schema: true,
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      {
        key: "mapped_payload",
        label: "Objeto mapeado",
        type: "object",
        example: '{"external_ref":"PO-4500081920","total_cents":4823075}',
      },
    ],
  },
  {
    subtype: "data_filter",
    category: "data",
    kind: "deterministic",
    label: "Filtrar lista de itens",
    shortDescription: "Separa itens válidos dos anômalos, encaminhando exceções para quarentena.",
    icon: ListFilter,
    defaultConfig: {
      connector: "Filtro Determinístico",
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      { key: "valid_items_count", label: "Itens válidos", type: "number", example: "18" },
      {
        key: "filtered_out_count",
        label: "Itens descartados/isolados",
        type: "number",
        example: "2",
      },
    ],
  },
  {
    subtype: "data_join",
    category: "data",
    kind: "deterministic",
    label: "Cruzar / Unir fontes",
    shortDescription: "Correlaciona múltiplas fontes por chave (SKU, CNPJ, NFe, Pedido).",
    icon: GitMerge,
    defaultConfig: {
      connector: "Motor de Conciliação",
      join_key: "sku",
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      { key: "matched_rows", label: "Linhas conciliadas", type: "number", example: "15" },
      { key: "unmatched_rows", label: "Linhas divergentes", type: "number", example: "1" },
    ],
  },
  {
    subtype: "data_format_convert",
    category: "data",
    kind: "deterministic",
    label: "Converter formato (XML/CSV/PDF)",
    shortDescription:
      "Converte arquivos XML fiscal, OFX bancário, CSV ou planilha para estrutura tipada.",
    icon: FileCode2,
    defaultConfig: {
      connector: "Conversor Documental",
      source_format: "xml",
      target_format: "json",
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      { key: "converted_format", label: "Formato final", type: "string", example: "json" },
      { key: "items_extracted", label: "Itens extraídos", type: "number", example: "6" },
    ],
  },
  {
    subtype: "data_json",
    category: "data",
    kind: "deterministic",
    label: "Manipular JSON",
    shortDescription:
      "Extrai propriedades aninhadas, agrega listas ou monta payload JSON validado.",
    icon: Braces,
    defaultConfig: {
      connector: "Processador JSON",
      json_path: "$.items[*]",
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      {
        key: "json_result",
        label: "Resultado JSON",
        type: "object",
        example: '{"ok":true,"count":3}',
      },
    ],
  },
  {
    subtype: "data_variable",
    category: "data",
    kind: "deterministic",
    label: "Definir variável local",
    shortDescription:
      "Calcula ou armazena um valor intermediário reutilizável nas etapas seguintes.",
    icon: Variable,
    defaultConfig: {
      connector: "Contexto da Execução",
      variable_name: "referencia_lote",
      variable_expression: "{{env.EMAIL_CONTROLADORIA}}",
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      {
        key: "variable_name",
        label: "Nome da variável",
        type: "string",
        example: "referencia_lote",
      },
      { key: "variable_value", label: "Valor atribuído", type: "string", example: "LOTE-2026-119" },
    ],
  },

  /* ── 4. Ações & Integrações (Base) ───────────────────────────────────────── */
  {
    subtype: "action_connector",
    category: "action",
    kind: "action",
    label: "Ação em conector corporativo",
    shortDescription:
      "Executa operação em qualquer integração ativa em /integrations (ERP, CRM, Slack, Sheets…).",
    icon: Zap,
    defaultConfig: {
      connector: "Selecionar conexão em /integrations",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      { key: "remote_status", label: "Status remoto", type: "string", example: "ok" },
      { key: "remote_ref", label: "Referência externa", type: "string", example: "EXT-2026-7721" },
    ],
  },
  {
    subtype: "action_mcp_tool",
    category: "action",
    kind: "action",
    label: "Ferramenta MCP",
    shortDescription:
      "Invoca ferramenta descoberta em Servidor MCP governado com validação por schema_hash e política fail-closed.",
    icon: Cpu,
    connectorSlug: "mcp-server",
    defaultConfig: {
      connector: "Selecionar Servidor MCP em /integrations/mcp-server",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      { key: "mcp_status", label: "Status MCP", type: "string", example: "ok" },
      {
        key: "result_json",
        label: "Resultado da ferramenta",
        type: "object",
        example: '{"ok":true}',
      },
    ],
  },
  {
    subtype: "action_http",
    category: "action",
    kind: "action",
    label: "Requisição HTTP / API REST",
    shortDescription: "Chama endpoint REST corporativo com método, cabeçalhos e idempotência.",
    icon: Globe,
    defaultConfig: {
      connector: "HTTP / API REST",
      http_method: "POST",
      http_url: "https://api.empresa.interno/v1/eventos",
      failure_mode: "retry_once",
    },
    defaultOutputSchema: [
      { key: "status_code", label: "Código HTTP", type: "number", example: "200" },
      {
        key: "response_body",
        label: "Corpo da resposta",
        type: "object",
        example: '{"accepted":true,"id":"req_801"}',
      },
    ],
  },

  /* ── 5. Inteligência Artificial (6 tarefas + agentes dinâmicos) ──────────── */
  {
    subtype: "ai_classify",
    category: "ai",
    kind: "ai_agent",
    label: "Classificar com IA",
    shortDescription:
      "Rotula documentos, divergências, tickets ou leads em categorias padronizadas.",
    icon: Sparkles,
    defaultConfig: {
      connector: "Tarefa de IA · Classificação",
      ai_prompt:
        "Classifique a ocorrência em: conforme, divergencia_preco, divergencia_qtd ou cadastro_invalido.",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      {
        key: "category",
        label: "Categoria atribuída",
        type: "string",
        example: "divergencia_preco",
      },
      { key: "confidence_pct", label: "Confiança (%)", type: "number", example: "96" },
    ],
  },
  {
    subtype: "ai_extract",
    category: "ai",
    kind: "ai_agent",
    label: "Extrair dados com IA",
    shortDescription:
      "Converte textos livres, e-mails ou PDFs em campos estruturados verificáveis.",
    icon: Cpu,
    defaultConfig: {
      connector: "Tarefa de IA · Extração",
      ai_prompt:
        "Extraia CNPJ, número do documento, vencimento e valor total em centavos inteiros.",
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      {
        key: "extracted_entity",
        label: "Entidade extraída",
        type: "string",
        example: "Fornecedor Alfa S/A",
      },
      {
        key: "extracted_amount_cents",
        label: "Valor extraído (centavos)",
        type: "number",
        example: "1287340",
      },
    ],
  },
  {
    subtype: "ai_analyze",
    category: "ai",
    kind: "ai_agent",
    label: "Analisar divergência / risco (IA)",
    shortDescription:
      "Avalia evidências determinísticas e explica causa raiz sem executar escrita direta.",
    icon: Bot,
    defaultConfig: {
      connector: "Tarefa de IA · Análise",
      ai_prompt:
        "Analise as evidências recebidas, destaque desvios relevantes e recomende ação governada.",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      { key: "risk_level", label: "Nível de risco", type: "string", example: "medio" },
      {
        key: "analysis_summary",
        label: "Resumo analítico",
        type: "string",
        example: "Variação unitária de +1,8% acima da tolerância contratual.",
      },
    ],
  },
  {
    subtype: "ai_summarize",
    category: "ai",
    kind: "ai_agent",
    label: "Resumir documento / histórico (IA)",
    shortDescription:
      "Condensa relatórios longos, histórico do cliente ou dossiê para aprovação rápida.",
    icon: Sparkles,
    defaultConfig: {
      connector: "Tarefa de IA · Resumo",
      ai_prompt: "Produza um resumo executivo objetivo em até 4 tópicos citando números e datas.",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      {
        key: "executive_summary",
        label: "Resumo executivo",
        type: "string",
        example:
          "Cliente ativo há 18 meses, sem atrasos recentes; desconto solicitado dentro da política.",
      },
    ],
  },
  {
    subtype: "ai_generate",
    category: "ai",
    kind: "ai_agent",
    label: "Gerar parecer / mensagem (IA)",
    shortDescription: "Redige resposta formal, aviso de glosa ou resumo para Slack/e-mail.",
    icon: Bot,
    defaultConfig: {
      connector: "Tarefa de IA · Geração",
      ai_prompt:
        "Redija comunicação clara e auditável informando status, referência e próximos passos.",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      {
        key: "generated_text",
        label: "Texto gerado",
        type: "string",
        example: "Prezado fornecedor, identificamos divergência na NFe 080.412…",
      },
    ],
  },
  {
    subtype: "ai_orchestrate",
    category: "ai",
    kind: "ai_agent",
    label: "Orquestrar multi-agente (IA)",
    shortDescription:
      "Delega subtarefas a agentes especialistas mantendo trilha de auditoria e teto de custo.",
    icon: Network,
    defaultConfig: {
      connector: "Orquestração Multi-Agente (IA)",
      ai_prompt: "Coordene os especialistas vinculados e consolide recomendação única para alçada.",
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      {
        key: "consolidated_decision",
        label: "Recomendação consolidada",
        type: "string",
        example: "aprovar_com_ressalva",
      },
      {
        key: "delegated_agents_count",
        label: "Especialistas consultados",
        type: "number",
        example: "2",
      },
    ],
  },

  /* ── 6. Governança (3) ───────────────────────────────────────────────────── */
  {
    subtype: "gov_approval",
    category: "governance",
    kind: "approval",
    label: "Aprovação humana (Alçada)",
    shortDescription: "Pausa o fluxo com prévia imutável, teto em centavos e prazo SLA auditável.",
    icon: UserCheck,
    defaultConfig: {
      connector: "Alçada Operacional Vértice",
      sla_hours: 24,
      approval_ceiling_cents: 1_500_000,
      failure_mode: "escalate",
    },
    defaultOutputSchema: [
      { key: "decision", label: "Decisão", type: "string", example: "approved" },
      {
        key: "approved_total_cents",
        label: "Total aprovado (centavos)",
        type: "number",
        example: "1500000",
      },
      { key: "decided_by", label: "Aprovador", type: "string", example: "Diretoria Financeira" },
    ],
  },
  {
    subtype: "gov_quarantine",
    category: "governance",
    kind: "deterministic",
    label: "Quarentena de exceções",
    shortDescription:
      "Isola registros inválidos na porta quarantined sem interromper os demais itens.",
    icon: ShieldAlert,
    defaultConfig: {
      connector: "Porta de Quarentena Vértice",
      failure_mode: "quarantine",
      quarantine_port: true,
    },
    defaultOutputSchema: [
      {
        key: "valid_rows_forwarded",
        label: "Linhas válidas liberadas",
        type: "number",
        example: "48",
      },
      { key: "quarantined_rows_count", label: "Linhas isoladas", type: "number", example: "2" },
    ],
  },
  {
    subtype: "gov_terminal",
    category: "governance",
    kind: "terminal",
    label: "Desfecho terminal auditável",
    shortDescription: "Encerra a ramificação registrando o resultado final e trilha de auditoria.",
    icon: Flag,
    defaultConfig: {
      connector: "Auditoria Vértice",
      failure_mode: "halt_run",
    },
    defaultOutputSchema: [
      { key: "final_outcome", label: "Desfecho", type: "string", example: "completed" },
    ],
  },
];

export function resolveNodeCategory(node: GraphNode): NodeCategory {
  if (node.category) return node.category;
  switch (node.kind) {
    case "source":
      return "trigger";
    case "decision":
      return "logic";
    case "deterministic":
      return node.config["quarantine_port"] === true && node.subtype === "gov_quarantine"
        ? "governance"
        : "data";
    case "action":
      return "action";
    case "ai_agent":
      return "ai";
    case "approval":
    case "terminal":
      return "governance";
  }
}

export function getSubtypeLabel(subtype?: string): string | null {
  if (!subtype) return null;
  if (subtype === "ai_agent_ref") return "Agente cadastrado";
  const found = STATIC_NODE_CATALOG.find((item) => item.subtype === subtype);
  return found ? found.label : subtype;
}

export function getDefaultOutputSchema(node: GraphNode): NodeOutputField[] {
  if (node.output_schema && node.output_schema.length > 0) {
    return node.output_schema;
  }
  const stepKey = typeof node.config["step_key"] === "string" ? node.config["step_key"] : "";
  if (stepKey === "parse_nfe" || node.id === "src_nfe_xml") {
    return [
      {
        key: "access_key",
        label: "Chave NFe (44 dígitos)",
        type: "string",
        example: "35261142108911000180550010000804121445109281",
      },
      { key: "invoice_number", label: "Número NFe", type: "string", example: "080412" },
      { key: "total_cents", label: "Total em centavos", type: "number", example: "4823075" },
      { key: "billed_qty", label: "Quantidade faturada", type: "number", example: "120" },
    ];
  }
  if (stepKey === "fetch_po" || node.id === "src_po_erp") {
    return [
      { key: "po_number", label: "Pedido ERP", type: "string", example: "PO-4500081920" },
      { key: "ordered_qty", label: "Quantidade pedida", type: "number", example: "120" },
      {
        key: "contracted_price_cents",
        label: "Preço contratado (centavos)",
        type: "number",
        example: "40192",
      },
    ];
  }
  if (stepKey === "fetch_receipt" || node.id === "src_dock_wms") {
    return [
      { key: "receipt_id", label: "ID recebimento doca", type: "string", example: "REC-JND-9941" },
      { key: "received_qty", label: "Quantidade recebida", type: "number", example: "118" },
      { key: "damaged_qty", label: "Quantidade avariada", type: "number", example: "2" },
    ];
  }
  if (node.subtype) {
    const tpl = STATIC_NODE_CATALOG.find((item) => item.subtype === node.subtype);
    if (tpl) return tpl.defaultOutputSchema;
  }
  if (node.kind === "ai_agent") {
    return [
      {
        key: "classification",
        label: "Classificação IA",
        type: "string",
        example: "divergencia_quantidade",
      },
      { key: "confidence_pct", label: "Confiança (%)", type: "number", example: "94" },
      {
        key: "recommendation",
        label: "Recomendação",
        type: "string",
        example: "Encaminhar para aprovação humana",
      },
    ];
  }
  if (node.kind === "approval") {
    return [
      { key: "decision", label: "Decisão", type: "string", example: "approved" },
      {
        key: "approved_total_cents",
        label: "Total aprovado (centavos)",
        type: "number",
        example: "4823075",
      },
    ];
  }
  if (node.kind === "decision") {
    return [
      {
        key: "matched_branch",
        label: "Ramo selecionado",
        type: "string",
        example: "com_divergencia",
      },
      { key: "condition_passed", label: "Condição atendida", type: "boolean", example: "true" },
    ];
  }
  return [
    { key: "status", label: "Status da etapa", type: "string", example: "ok" },
    { key: "record_id", label: "ID de referência", type: "string", example: "REC-2026-0042" },
  ];
}

export function createNodeFromCatalogTemplate(
  template: CatalogNodeTemplate,
  graph: WorkflowGraph,
  selectedNodeId: string | null,
): { node: GraphNode; edge: GraphEdge | null } {
  const prefix =
    template.category === "trigger"
      ? "trg"
      : template.category === "logic"
        ? "log"
        : template.category === "data"
          ? "dat"
          : template.category === "action"
            ? "act"
            : template.category === "ai"
              ? "ai"
              : "gov";

  let seq = graph.nodes.length + 1;
  while (graph.nodes.some((n) => n.id === `${prefix}_${seq}`)) {
    seq += 1;
  }
  const id = `${prefix}_${seq}`;

  const anchor =
    (selectedNodeId ? graph.nodes.find((n) => n.id === selectedNodeId) : undefined) ??
    [...graph.nodes].reverse().find((n) => n.kind !== "terminal") ??
    graph.nodes[graph.nodes.length - 1];

  let posX = 48;
  let posY = 140;
  if (template.category === "trigger") {
    const existingTriggers = graph.nodes.filter((n) => n.kind === "source");
    posX = 24;
    posY =
      existingTriggers.length > 0
        ? Math.max(...existingTriggers.map((n) => n.position.y)) + 128
        : 48;
  } else if (anchor) {
    posX = anchor.position.x + 276;
    posY = anchor.position.y + (anchor.kind === "terminal" ? 128 : 0);
  }

  const node: GraphNode = {
    id,
    kind: template.kind,
    category: template.category,
    subtype: template.subtype,
    label: template.label,
    description: template.shortDescription,
    config: { ...template.defaultConfig },
    position: { x: posX, y: posY },
    ...(template.connectionId !== undefined ? { connection_id: template.connectionId } : {}),
    ...(template.connectorSlug !== undefined ? { connector_slug: template.connectorSlug } : {}),
    ...(template.capabilityKey !== undefined ? { capability_key: template.capabilityKey } : {}),
    ...(template.agentId !== undefined ? { agent_id: template.agentId } : {}),
    ...(template.providerId !== undefined ? { provider_id: template.providerId } : {}),
    ...(template.modelId !== undefined ? { model_id: template.modelId } : {}),
    output_schema: template.defaultOutputSchema.map((f) => ({ ...f })),
  };

  const shouldConnect = template.category !== "trigger" && anchor && anchor.kind !== "terminal";
  const edge: GraphEdge | null = shouldConnect
    ? {
        id: `${anchor.id}__${id}`,
        source: anchor.id,
        target: id,
      }
    : null;

  return { node, edge };
}

/** Resolve expressões `{{etapa.campo}}` e `{{env.CHAVE}}` para prévia visual no Data Mapper. */
export function resolveExpressionPreview(
  expression: string,
  allNodes: readonly GraphNode[],
  variables: readonly EnvironmentVariable[],
): string {
  const nodeMap = new Map(allNodes.map((n) => [n.id, n]));
  const envMap = new Map(variables.map((v) => [v.key, v]));

  return expression.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, rawToken: string) => {
    const token = rawToken.trim();
    if (token.startsWith("env.")) {
      const key = token.slice(4);
      const found = envMap.get(key);
      if (!found) return `[variável ${key} não encontrada]`;
      return found.is_secret ? "•••••• (segredo)" : found.value_preview;
    }
    const dot = token.indexOf(".");
    if (dot > 0) {
      const nodeId = token.slice(0, dot);
      const fieldKey = token.slice(dot + 1);
      const src = nodeMap.get(nodeId);
      if (!src) return `[etapa ${nodeId} não encontrada]`;
      const schema = getDefaultOutputSchema(src);
      const field = schema.find((f) => f.key === fieldKey);
      return field ? field.example : `[campo ${fieldKey}]`;
    }
    return `{{${token}}}`;
  });
}

/** Identifica se uma etapa de ação exige conexão corporativa ainda pendente ou irregular. */
export function getNodeDependencyWarning(
  node: GraphNode,
  connections: readonly ConnectorConnection[],
): string | null {
  const cat = resolveNodeCategory(node);
  if (cat !== "action" || node.subtype === "action_http") return null;

  if (!node.connection_id) {
    return "Sem conexão vinculada";
  }
  const conn = connections.find((c) => c.id === node.connection_id);
  if (!conn) return "Conexão não encontrada";
  if (conn.status === "disabled") return "Conexão desativada";
  if (
    conn.status === "needs_reauth" ||
    conn.status === "expired" ||
    conn.status === "pending_authorization"
  ) {
    return "Requer reautorização";
  }
  return null;
}

/** Gera Procedimento Operacional Padrão (POP / Flow-to-SOP) determinístico em Markdown. */
export function generateFlowSopMarkdown(params: {
  workflow: WorkflowDetail;
  draftName: string;
  draftDescription: string;
  draftGraph: WorkflowGraph;
  revision: number;
  connections: readonly ConnectorConnection[];
  connectors: readonly ConnectorDefinition[];
  agents: readonly AgentSummary[];
}): string {
  const {
    workflow,
    draftName,
    draftDescription,
    draftGraph,
    revision,
    connections,
    connectors,
    agents,
  } = params;

  const connMap = new Map(connections.map((c) => [c.id, c]));
  const connectorMap = new Map(connectors.map((c) => [c.slug, c]));
  const agentMap = new Map(agents.map((a) => [a.id, a]));
  const nodeMap = new Map(draftGraph.nodes.map((n) => [n.id, n]));

  const triggers = draftGraph.nodes.filter((n) => resolveNodeCategory(n) === "trigger");
  const approvals = draftGraph.nodes.filter(
    (n) => n.kind === "approval" || n.subtype === "gov_approval",
  );
  const quarantineNodes = draftGraph.nodes.filter(
    (n) => n.config["failure_mode"] === "quarantine" || n.config["quarantine_port"] === true,
  );
  const terminals = draftGraph.nodes.filter((n) => n.kind === "terminal");

  const usedConnections = new Set<string>();
  for (const node of draftGraph.nodes) {
    if (node.connection_id) {
      const conn = connMap.get(node.connection_id);
      if (conn) {
        const def = connectorMap.get(conn.connector_slug);
        usedConnections.add(
          `- **${def?.name ?? conn.connector_slug}** — ${conn.account_label} (\`${conn.environment}\` · status: \`${conn.status}\`)`,
        );
      }
    } else if (typeof node.config["connector"] === "string" && node.config["connector"].trim()) {
      usedConnections.add(`- ${node.config["connector"]}`);
    }
  }

  const lines: string[] = [
    `# POP Operacional — ${workflow.code}: ${draftName}`,
    "",
    `> **Documento gerado deterministicamente (Flow-to-SOP) a partir do grafo do Vértice Flow.**`,
    "",
    "## 1. Identificação e Governança",
    `- **Código:** \`${workflow.code}\``,
    `- **Revisão:** \`r${revision}\` (${workflow.active_version ?? "rascunho local"})`,
    `- **Departamento:** ${resolveDepartmentLabel(workflow.department)}`,
    `- **Estágio atual:** \`${workflow.status}\``,
    `- **Responsável:** ${workflow.owner}`,
    ...(workflow.budget_cap_cents !== null
      ? [`- **Teto orçamentário por execução:** ${formatCentsBRL(workflow.budget_cap_cents)}`]
      : []),
    "",
    "### Objetivo do processo",
    draftDescription ||
      "Automação híbrida combinando etapas determinísticas, IA e governança humana.",
    "",
    "## 2. Gatilhos e Fontes de Entrada",
    ...(triggers.length > 0
      ? triggers.map((t) => {
          const stepKey =
            typeof t.config["step_key"] === "string" ? ` (\`${t.config["step_key"]}\`)` : "";
          return `- **${t.label}**${stepKey}: ${t.description ?? "Entrada de dados do processo."}`;
        })
      : ["- Nenhum gatilho formal cadastrado até o momento."]),
    "",
    "## 3. Sistemas, Conectores e Agentes Envolvidos",
    ...(usedConnections.size > 0
      ? Array.from(usedConnections)
      : ["- Nenhum conector externo mapeado."]),
    "",
    "## 4. Fluxo Operacional Passo a Passo",
  ];

  if (draftGraph.nodes.length === 0) {
    lines.push("- Nenhuma etapa desenhada neste rascunho.");
  } else {
    draftGraph.nodes.forEach((node, idx) => {
      const cat = resolveNodeCategory(node);
      const catLabel = NODE_CATEGORY_META[cat].label;
      const outgoing = draftGraph.edges.filter((ed) => ed.source === node.id);
      const agent = node.agent_id ? agentMap.get(node.agent_id) : undefined;
      const conn = node.connection_id ? connMap.get(node.connection_id) : undefined;

      lines.push(`### 4.${idx + 1}. ${node.label} (\`${node.id}\`)`);
      lines.push(`- **Família / Tipo:** ${catLabel} (\`${node.subtype ?? node.kind}\`)`);
      if (node.description) lines.push(`- **Regra / Instrução:** ${node.description}`);
      if (conn) {
        lines.push(
          `- **Conexão vinculada:** ${conn.account_label}${node.capability_key ? ` · ação \`${node.capability_key}\`` : ""}`,
        );
      } else if (typeof node.config["connector"] === "string" && node.config["connector"]) {
        lines.push(`- **Sistema / Conector:** ${node.config["connector"]}`);
      }
      if (agent) {
        lines.push(
          `- **Agente de IA:** ${agent.code} — ${agent.name} (${agent.model_id ?? "modelo padrão"})`,
        );
      }
      if (node.kind === "approval" || node.subtype === "gov_approval") {
        const cap =
          typeof node.config["approval_ceiling_cents"] === "number"
            ? formatCentsBRL(node.config["approval_ceiling_cents"])
            : "Sem teto específico";
        const sla =
          typeof node.config["sla_hours"] === "number"
            ? `${node.config["sla_hours"]}h úteis`
            : "Não definido";
        lines.push(`- **Alçada e SLA:** Teto ${cap} · Prazo ${sla}`);
      }
      if (node.input_mappings && node.input_mappings.length > 0) {
        lines.push(
          `- **Mapeamentos de entrada:** ${node.input_mappings
            .map((m) => `\`${m.target_field}\` = \`${m.expression}\``)
            .join("; ")}`,
        );
      }
      if (outgoing.length > 0) {
        const targets = outgoing
          .map((ed) => {
            const targetName = nodeMap.get(ed.target)?.label ?? ed.target;
            return ed.condition ? `${targetName} (se \`${ed.condition}\`)` : targetName;
          })
          .join("; ");
        lines.push(`- **Encaminhamento:** ${targets}`);
      }
      lines.push("");
    });
  }

  lines.push("## 5. Controles de Exceção, Quarentena e Alçadas");
  if (quarantineNodes.length > 0) {
    lines.push(
      `- **Porta \`quarantined\` ativa em:** ${quarantineNodes.map((q) => q.label).join(", ")} (isola registros anômalos sem paralisar itens válidos).`,
    );
  } else {
    lines.push("- Nenhuma etapa configurada com porta `quarantined`.");
  }
  if (approvals.length > 0) {
    for (const apr of approvals) {
      const cap =
        typeof apr.config["approval_ceiling_cents"] === "number"
          ? formatCentsBRL(apr.config["approval_ceiling_cents"])
          : "Conforme política";
      const sla = typeof apr.config["sla_hours"] === "number" ? `${apr.config["sla_hours"]}h` : "—";
      lines.push(`- **Alçada humana (${apr.label}):** Teto ${cap} · SLA ${sla}.`);
    }
  } else {
    lines.push("- Sem etapa de aprovação humana neste rascunho.");
  }

  lines.push("");
  lines.push("## 6. Desfechos Terminais Previstos");
  if (terminals.length > 0) {
    for (const term of terminals) {
      lines.push(`- **${term.label}:** ${term.description ?? "Encerramento auditável da trilha."}`);
    }
  } else {
    lines.push("- Nenhum desfecho terminal configurado.");
  }

  lines.push("");
  lines.push("---");
  lines.push(
    `_Gerado pelo Construtor Visual Vértice Flow (revisão r${revision}). No Modo Protótipo (Mocks Locais), valide homologação oficial no backend antes de publicar em produção._`,
  );

  return lines.join("\n");
}

/** Evita duplicação de prefixo quando `account_label` já inicia com o nome do conector. */
export function formatCatalogConnectionLabel(connectorName: string, accountLabel: string): string {
  const trimmedConnector = connectorName.trim();
  const trimmedAccount = accountLabel.trim();
  if (!trimmedConnector) return trimmedAccount;
  if (!trimmedAccount) return trimmedConnector;

  const lowerConnector = trimmedConnector.toLowerCase();
  const lowerAccount = trimmedAccount.toLowerCase();
  if (
    lowerAccount === lowerConnector ||
    lowerAccount.startsWith(`${lowerConnector} `) ||
    lowerAccount.startsWith(`${lowerConnector}·`) ||
    lowerAccount.startsWith(`${lowerConnector}-`) ||
    lowerAccount.startsWith(`${lowerConnector}:`) ||
    lowerAccount.startsWith(`${lowerConnector}/`)
  ) {
    return trimmedAccount;
  }
  return `${trimmedConnector} · ${trimmedAccount}`;
}
