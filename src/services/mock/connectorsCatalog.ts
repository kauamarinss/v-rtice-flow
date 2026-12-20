import type { ConnectorDefinition } from "@/types/verticeApi";
import { enrichCatalogCapability, type RawCatalogCapability } from "./schemaHelpers";

type RawConnectorDefinition = Omit<ConnectorDefinition, "capabilities"> & {
  capabilities: RawCatalogCapability[];
};

/**
 * Catálogo padronizado e extensível de conectores Vértice (36 conectores · 9 categorias).
 * Toda renderização de cards, formulários de conexão e capacidades no frontend é dirigida
 * exclusivamente por estes metadados (zero UI hardcoded por serviço).
 */
const RAW_CONNECTOR_CATALOG: readonly RawConnectorDefinition[] = [
  /* ── 1. Google Workspace (4) ────────────────────────────────────────────── */
  {
    slug: "google-sheets",
    name: "Google Sheets",
    short_description:
      "Lê, valida e atualiza planilhas corporativas em tempo real para conciliações e relatórios operacionais.",
    category: "google_workspace",
    availability: "available",
    auth_type: "oauth2",
    icon_key: "spreadsheet",
    scopes: ["spreadsheets.readonly", "spreadsheets.write", "drive.metadata.readonly"],
    config_fields: [
      {
        key: "workspace_domain",
        label: "Domínio Google Workspace",
        type: "text",
        required: false,
        placeholder: "ex.: atlasvarejo.com.br",
      },
      {
        key: "default_spreadsheet_id",
        label: "ID da planilha padrão (opcional)",
        type: "text",
        required: false,
        placeholder: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
      },
    ],
    capabilities: [
      {
        key: "sheets_row_added",
        kind: "trigger",
        label: "Nova linha adicionada",
        description: "Dispara o fluxo quando uma nova linha válida é inserida na aba monitorada.",
        sample_output_fields: [
          {
            key: "spreadsheet_id",
            label: "ID da planilha",
            type: "string",
            example: "1BxiMVs0XRA5...",
          },
          { key: "sheet_name", label: "Nome da aba", type: "string", example: "Auditoria_NFe" },
          { key: "row_number", label: "Número da linha", type: "number", example: "142" },
          {
            key: "values",
            label: "Valores da linha",
            type: "array",
            example: '["NFe-080412", "48230.75"]',
          },
        ],
      },
      {
        key: "sheets_append_row",
        kind: "action",
        label: "Adicionar linha de auditoria",
        description: "Grava uma linha estruturada com chave de execução e valores decimais exatos.",
        sample_output_fields: [
          {
            key: "updated_range",
            label: "Intervalo atualizado",
            type: "string",
            example: "Auditoria!A143:G143",
          },
          { key: "updated_rows", label: "Linhas afetadas", type: "number", example: "1" },
        ],
      },
      {
        key: "sheets_lookup_rows",
        kind: "action",
        label: "Consultar linhas por chave",
        description: "Busca registros correspondentes por SKU, CNPJ ou número de pedido.",
        sample_output_fields: [
          { key: "matched_count", label: "Total encontrado", type: "number", example: "3" },
          {
            key: "rows",
            label: "Registros retornados",
            type: "array",
            example: '[{"sku":"SKU-8801"}]',
          },
        ],
      },
    ],
    docs_notes:
      "No Modo Protótipo (Mocks Locais), a autorização OAuth 2.0 é simulada apenas no navegador; no backend FastAPI, os tokens serão gerenciados em cofre seguro por organização.",
  },
  {
    slug: "google-drive",
    name: "Google Drive",
    short_description:
      "Monitora pastas compartilhadas de clientes e organiza XMLs, PDFs fiscais e comprovantes auditáveis.",
    category: "google_workspace",
    availability: "available",
    auth_type: "oauth2",
    icon_key: "drive",
    scopes: ["drive.readonly", "drive.file", "drive.metadata.readonly"],
    config_fields: [
      {
        key: "root_folder_id",
        label: "ID da pasta raiz compartilhada",
        type: "text",
        required: true,
        placeholder: "0AE_PrismaClientesFiscal2026",
      },
    ],
    capabilities: [
      {
        key: "drive_file_created",
        kind: "trigger",
        label: "Novo arquivo na pasta",
        description: "Inicia a automação ao receber XML, PDF ou planilha em uma pasta monitorada.",
        sample_output_fields: [
          { key: "file_id", label: "ID do arquivo", type: "string", example: "1k9xP2mQ..." },
          { key: "file_name", label: "Nome do arquivo", type: "string", example: "NFe_080412.xml" },
          { key: "mime_type", label: "Tipo MIME", type: "string", example: "application/xml" },
        ],
      },
      {
        key: "drive_upload_file",
        kind: "action",
        label: "Arquivar documento auditado",
        description: "Salva relatórios e comprovantes na estrutura de pastas da organização.",
        sample_output_fields: [
          { key: "file_id", label: "ID gerado", type: "string", example: "1zA7qW9..." },
          {
            key: "web_view_link",
            label: "Link interno",
            type: "string",
            example: "https://drive.google.com/file/d/...",
          },
        ],
      },
    ],
    docs_notes:
      "Recomendado usar pastas compartilhadas (Shared Drives) para evitar dependência de contas individuais. Fluxo OAuth simulado localmente.",
  },
  {
    slug: "gmail",
    name: "Gmail",
    short_description:
      "Captura anexos fiscais recebidos por e-mail e envia notificações formais de glosa ou aprovação.",
    category: "google_workspace",
    availability: "available",
    auth_type: "oauth2",
    icon_key: "mail",
    scopes: ["gmail.readonly", "gmail.send", "gmail.labels"],
    config_fields: [
      {
        key: "mailbox_address",
        label: "Caixa postal monitorada",
        type: "text",
        required: true,
        placeholder: "fiscal@empresa.com.br",
      },
      {
        key: "watch_label",
        label: "Marcador padrão",
        type: "text",
        required: false,
        placeholder: "INBOX/NFe",
      },
    ],
    capabilities: [
      {
        key: "gmail_message_received",
        kind: "trigger",
        label: "E-mail recebido com anexo",
        description: "Dispara ao detectar mensagens com anexos XML/PDF na caixa monitorada.",
        sample_output_fields: [
          { key: "message_id", label: "ID da mensagem", type: "string", example: "194a8f2c..." },
          {
            key: "from_email",
            label: "Remetente",
            type: "string",
            example: "faturamento@fornecedor.com.br",
          },
          { key: "subject", label: "Assunto", type: "string", example: "Envio NFe 080.412" },
          { key: "attachments", label: "Anexos", type: "array", example: '[{"name":"nfe.xml"}]' },
        ],
      },
      {
        key: "gmail_send_message",
        kind: "action",
        label: "Enviar e-mail corporativo",
        description:
          "Dispara comunicação estruturada com trilha de auditoria e referência do lote.",
        sample_output_fields: [
          { key: "message_id", label: "ID enviado", type: "string", example: "194a901b..." },
          { key: "thread_id", label: "ID da conversa", type: "string", example: "194a8f2c..." },
        ],
      },
    ],
    docs_notes:
      "Nenhum e-mail real é lido ou enviado no Modo Protótipo; escopos OAuth são registrados apenas como configuração demonstrativa.",
  },
  {
    slug: "google-calendar",
    name: "Google Calendar",
    short_description:
      "Agenda janelas de fechamento fiscal, alertas de SLA e reuniões de comitê de crédito.",
    category: "google_workspace",
    availability: "beta_preview",
    auth_type: "oauth2",
    icon_key: "calendar",
    scopes: ["calendar.events.readonly", "calendar.events.write"],
    config_fields: [
      {
        key: "calendar_id",
        label: "ID da agenda corporativa",
        type: "text",
        required: true,
        placeholder: "primary",
      },
    ],
    capabilities: [
      {
        key: "calendar_event_upcoming",
        kind: "trigger",
        label: "Janela de evento próxima",
        description: "Dispara antes do início de marcos recorrentes de fechamento ou auditoria.",
        sample_output_fields: [
          { key: "event_id", label: "ID do evento", type: "string", example: "evt_fechamento_11" },
          { key: "summary", label: "Título", type: "string", example: "Fechamento Fiscal Mensal" },
          {
            key: "start_at",
            label: "Início (ISO)",
            type: "string",
            example: "2026-12-02T09:00:00Z",
          },
        ],
      },
      {
        key: "calendar_create_event",
        kind: "action",
        label: "Criar evento de escalonamento",
        description: "Reserva horário automático quando um SLA crítico está próximo do vencimento.",
        sample_output_fields: [
          { key: "event_id", label: "ID criado", type: "string", example: "evt_sla_901" },
          {
            key: "html_link",
            label: "URL do evento",
            type: "string",
            example: "https://calendar.google.com/event?...",
          },
        ],
      },
    ],
    docs_notes:
      "Prévia Beta: interface de configuração disponível para simulação; integração efetiva será ativada no backend FastAPI.",
  },

  /* ── 2. Comunicação (5) ─────────────────────────────────────────────────── */
  {
    slug: "slack",
    name: "Slack",
    short_description:
      "Envia alertas operacionais de aprovação, quarentena e reconciliação para canais dedicados.",
    category: "communication",
    availability: "available",
    auth_type: "oauth2",
    icon_key: "message_square",
    scopes: ["chat:write", "channels:read", "commands"],
    config_fields: [
      {
        key: "workspace_name",
        label: "Workspace Slack",
        type: "text",
        required: true,
        placeholder: "atlas-operacoes.slack.com",
      },
      {
        key: "default_channel",
        label: "Canal padrão de alertas",
        type: "text",
        required: true,
        placeholder: "#alertas-controladoria",
      },
    ],
    capabilities: [
      {
        key: "slack_command_received",
        kind: "trigger",
        label: "Comando slash recebido",
        description: "Aciona uma consulta ou simulação controlada a partir de um comando no canal.",
        sample_output_fields: [
          { key: "channel_id", label: "ID do canal", type: "string", example: "C04CONTROL01" },
          { key: "user_id", label: "Usuário Slack", type: "string", example: "U01MARIANA" },
          {
            key: "command_text",
            label: "Texto do comando",
            type: "string",
            example: "status run_1040",
          },
        ],
      },
      {
        key: "slack_post_message",
        kind: "action",
        label: "Publicar alerta operacional",
        description:
          "Publica mensagem formatada com status, valor envolvido e link direto da execução.",
        sample_output_fields: [
          {
            key: "ts",
            label: "Timestamp da mensagem",
            type: "string",
            example: "1732894200.001200",
          },
          { key: "channel_id", label: "Canal destino", type: "string", example: "C04CONTROL01" },
        ],
      },
    ],
    docs_notes:
      "No Modo Protótipo, mensagens não são enviadas ao Slack real; o teste registra apenas validação local da configuração.",
  },
  {
    slug: "microsoft-teams",
    name: "Microsoft Teams",
    short_description:
      "Publica cartões adaptativos de governança e notificações de alçada em equipes corporativas.",
    category: "communication",
    availability: "beta_preview",
    auth_type: "oauth2",
    icon_key: "users",
    scopes: ["ChannelMessage.Send", "Team.ReadBasic.All"],
    config_fields: [
      {
        key: "tenant_id",
        label: "Azure AD Tenant ID",
        type: "text",
        required: true,
        placeholder: "00000000-0000-0000-0000-000000000000",
      },
      {
        key: "team_channel",
        label: "Equipe / Canal",
        type: "text",
        required: true,
        placeholder: "Controladoria · Aprovações",
      },
    ],
    capabilities: [
      {
        key: "teams_send_card",
        kind: "action",
        label: "Enviar Adaptive Card",
        description: "Entrega resumo de aprovação pendente com prazo de SLA no canal selecionado.",
        sample_output_fields: [
          {
            key: "activity_id",
            label: "ID da atividade",
            type: "string",
            example: "1732894200991",
          },
          { key: "delivered", label: "Entregue", type: "boolean", example: "true" },
        ],
      },
    ],
    docs_notes: "Prévia Beta: configuração preparada para Microsoft Graph API no servidor.",
  },
  {
    slug: "discord",
    name: "Discord",
    short_description:
      "Dispara alertas técnicos de execução e monitoramento de filas para servidores de engenharia.",
    category: "communication",
    availability: "beta_preview",
    auth_type: "webhook_secret",
    icon_key: "message_circle",
    scopes: ["webhook.incoming"],
    config_fields: [
      {
        key: "webhook_url",
        label: "URL do Webhook do canal",
        type: "url",
        required: true,
        placeholder: "https://discord.com/api/webhooks/...",
      },
      {
        key: "signing_secret",
        label: "Segredo de verificação (opcional)",
        type: "secret",
        required: false,
        placeholder: "whsec_...",
      },
    ],
    capabilities: [
      {
        key: "discord_send_embed",
        kind: "action",
        label: "Enviar alerta técnico (Embed)",
        description: "Publica resumo de incidentes ou execuções em modo sombra.",
        sample_output_fields: [
          { key: "message_id", label: "ID da mensagem", type: "string", example: "1312098412004" },
          { key: "status_code", label: "Código HTTP", type: "number", example: "204" },
        ],
      },
    ],
    docs_notes:
      "Prévia Beta: nenhuma chamada HTTP externa é realizada durante o modo de demonstração.",
  },
  {
    slug: "telegram",
    name: "Telegram",
    short_description:
      "Envia alertas críticos imediatos e recebe confirmações rápidas via Bot API.",
    category: "communication",
    availability: "available",
    auth_type: "api_key",
    icon_key: "send",
    scopes: ["bot.send_message", "bot.read_updates"],
    config_fields: [
      {
        key: "bot_token",
        label: "Token do Bot Telegram",
        type: "secret",
        required: true,
        placeholder: "123456789:AAH...",
      },
      {
        key: "chat_id",
        label: "ID do grupo ou chat",
        type: "text",
        required: true,
        placeholder: "-100192837465",
      },
    ],
    capabilities: [
      {
        key: "telegram_message_received",
        kind: "trigger",
        label: "Mensagem recebida pelo bot",
        description: "Captura comandos autorizados enviados ao bot da operação.",
        sample_output_fields: [
          { key: "update_id", label: "ID do evento", type: "number", example: "9941201" },
          { key: "text", label: "Mensagem", type: "string", example: "/pendencias" },
        ],
      },
      {
        key: "telegram_send_alert",
        kind: "action",
        label: "Enviar notificação de plantão",
        description: "Notifica responsáveis sobre SLA iminente ou falha crítica.",
        sample_output_fields: [
          { key: "message_id", label: "ID enviado", type: "number", example: "8421" },
          { key: "ok", label: "Confirmado", type: "boolean", example: "true" },
        ],
      },
    ],
    docs_notes:
      "Token armazenado apenas mascarado no armazenamento local do navegador durante o protótipo.",
  },
  {
    slug: "whatsapp-business",
    name: "WhatsApp Business",
    short_description:
      "Comunicação oficial via Cloud API para avisos de pedidos, cobrança e atendimento B2B.",
    category: "communication",
    availability: "available",
    auth_type: "api_key",
    icon_key: "message_circle",
    scopes: ["whatsapp_business_messaging", "whatsapp_business_management"],
    config_fields: [
      {
        key: "phone_number_id",
        label: "Phone Number ID (Meta Cloud API)",
        type: "text",
        required: true,
        placeholder: "109283746510293",
      },
      {
        key: "access_token",
        label: "Token permanente de acesso",
        type: "secret",
        required: true,
        placeholder: "EAAG...",
      },
      {
        key: "default_template",
        label: "Template homologado padrão",
        type: "text",
        required: false,
        placeholder: "aviso_proposta_b2b_v2",
      },
    ],
    capabilities: [
      {
        key: "whatsapp_inbound_message",
        kind: "trigger",
        label: "Mensagem recebida de cliente",
        description: "Dispara triagem assistida quando um contato responde no canal oficial.",
        sample_output_fields: [
          { key: "wa_id", label: "Número WhatsApp", type: "string", example: "5511999990001" },
          {
            key: "message_body",
            label: "Conteúdo",
            type: "string",
            example: "Confirmamos o pedido #8841",
          },
        ],
      },
      {
        key: "whatsapp_send_template",
        kind: "action",
        label: "Enviar mensagem via template",
        description: "Dispara notificação usando template aprovado com variáveis auditadas.",
        sample_output_fields: [
          { key: "wamid", label: "ID da mensagem", type: "string", example: "wamid.HBgNNTUx..." },
          { key: "accepted", label: "Aceita na fila", type: "boolean", example: "true" },
        ],
      },
    ],
    docs_notes:
      "Em Modo Sombra, disparos para clientes são bloqueados fisicamente; no Modo Protótipo nenhuma mensagem real é enviada.",
  },

  /* ── 3. CRM (5) ─────────────────────────────────────────────────────────── */
  {
    slug: "hubspot",
    name: "HubSpot",
    short_description:
      "Sincroniza negócios, propostas B2B, empresas e tarefas de retenção no pipeline comercial.",
    category: "crm",
    availability: "available",
    auth_type: "oauth2",
    icon_key: "briefcase",
    scopes: ["crm.objects.deals.read", "crm.objects.deals.write", "crm.objects.companies.read"],
    config_fields: [
      {
        key: "portal_id",
        label: "HubSpot Portal ID",
        type: "text",
        required: true,
        placeholder: "44192830",
      },
      {
        key: "pipeline_name",
        label: "Pipeline padrão",
        type: "text",
        required: false,
        placeholder: "Vendas B2B Enterprise",
      },
    ],
    capabilities: [
      {
        key: "hubspot_deal_stage_changed",
        kind: "trigger",
        label: "Negócio mudou de etapa",
        description:
          "Aciona análise de margem ou crédito quando o deal entra em proposta/fechamento.",
        sample_output_fields: [
          { key: "deal_id", label: "ID do negócio", type: "string", example: "19842031" },
          { key: "stage", label: "Etapa atual", type: "string", example: "proposta_enviada" },
          { key: "amount_decimal", label: "Valor do negócio", type: "string", example: "62800.00" },
        ],
      },
      {
        key: "hubspot_update_deal",
        kind: "action",
        label: "Atualizar negócio e registrar tarefa",
        description: "Grava status de aprovação comercial e cria atividade para o executivo.",
        sample_output_fields: [
          { key: "deal_id", label: "ID atualizado", type: "string", example: "19842031" },
          {
            key: "updated_at",
            label: "Atualizado em",
            type: "string",
            example: "2026-11-29T14:15:00Z",
          },
        ],
      },
    ],
    docs_notes:
      "Suporta múltiplas contas/portais HubSpot na mesma organização (ex.: B2B Brasil e Expansão LATAM). OAuth simulado localmente.",
  },
  {
    slug: "salesforce",
    name: "Salesforce",
    short_description:
      "Consulta oportunidades, contas corporativas e aprovações de desconto no Salesforce CRM.",
    category: "crm",
    availability: "beta_preview",
    auth_type: "oauth2",
    icon_key: "cloud",
    scopes: ["api", "refresh_token", "full"],
    config_fields: [
      {
        key: "instance_url",
        label: "URL da instância Salesforce",
        type: "url",
        required: true,
        placeholder: "https://suaempresa.my.salesforce.com",
      },
      {
        key: "environment_type",
        label: "Tipo de org Salesforce",
        type: "select",
        required: true,
        options: ["Produção", "Sandbox"],
      },
    ],
    capabilities: [
      {
        key: "sf_opportunity_updated",
        kind: "trigger",
        label: "Oportunidade atualizada",
        description: "Detecta alterações em oportunidades sujeitas a política de alçada.",
        sample_output_fields: [
          {
            key: "opportunity_id",
            label: "ID da oportunidade",
            type: "string",
            example: "006Dn000008xK1A",
          },
          { key: "account_name", label: "Conta", type: "string", example: "Rede Mercantil Centro" },
        ],
      },
      {
        key: "sf_upsert_record",
        kind: "action",
        label: "Atualizar objeto Salesforce",
        description: "Atualiza campos auditados de aprovação comercial com idempotência.",
        sample_output_fields: [
          { key: "record_id", label: "ID do registro", type: "string", example: "006Dn000008xK1A" },
          { key: "success", label: "Sucesso", type: "boolean", example: "true" },
        ],
      },
    ],
    docs_notes:
      "Prévia Beta: metadados prontos para uso no Editor Visual; fluxo OAuth real será conectado ao servidor.",
  },
  {
    slug: "pipedrive",
    name: "Pipedrive",
    short_description:
      "Automatiza qualificação de leads, movimentação de funil e notas de acompanhamento comercial.",
    category: "crm",
    availability: "available",
    auth_type: "api_key",
    icon_key: "briefcase",
    scopes: ["deals:full", "organizations:read", "activities:write"],
    config_fields: [
      {
        key: "company_domain",
        label: "Subdomínio Pipedrive",
        type: "text",
        required: true,
        placeholder: "vanguarda-b2b",
      },
      {
        key: "api_token",
        label: "API Token",
        type: "secret",
        required: true,
        placeholder: "pd_live_...",
      },
    ],
    capabilities: [
      {
        key: "pipedrive_deal_created",
        kind: "trigger",
        label: "Novo negócio criado",
        description: "Dispara enriquecimento de CNPJ e validação cadastral automática.",
        sample_output_fields: [
          { key: "deal_id", label: "ID do deal", type: "number", example: "5412" },
          { key: "title", label: "Título", type: "string", example: "Contrato Anual · Loja Sul" },
        ],
      },
      {
        key: "pipedrive_add_note",
        kind: "action",
        label: "Adicionar parecer ao negócio",
        description:
          "Registra resumo do parecer de crédito ou margem diretamente no card do negócio.",
        sample_output_fields: [
          { key: "note_id", label: "ID da nota", type: "number", example: "89012" },
        ],
      },
    ],
    docs_notes:
      "API Token mascarado localmente para demonstração; nenhuma chamada real ao Pipedrive é executada.",
  },
  {
    slug: "rd-station",
    name: "RD Station",
    short_description:
      "Integra conversões de marketing, qualificação de leads e sincronização de funil B2B.",
    category: "crm",
    availability: "beta_preview",
    auth_type: "oauth2",
    icon_key: "megaphone",
    scopes: ["contacts.read", "contacts.write", "events.write"],
    config_fields: [
      {
        key: "account_name",
        label: "Conta RD Station",
        type: "text",
        required: true,
        placeholder: "Vanguarda Marketing B2B",
      },
    ],
    capabilities: [
      {
        key: "rd_conversion_created",
        kind: "trigger",
        label: "Nova conversão de lead",
        description: "Inicia roteamento comercial quando um lead qualificado converte.",
        sample_output_fields: [
          {
            key: "lead_email",
            label: "E-mail do lead",
            type: "string",
            example: "compras@cliente.com.br",
          },
          {
            key: "conversion_identifier",
            label: "Identificador",
            type: "string",
            example: "solicitacao-orcamento-b2b",
          },
        ],
      },
      {
        key: "rd_mark_opportunity",
        kind: "action",
        label: "Marcar oportunidade qualificada",
        description: "Atualiza estágio no funil e atribui responsável comercial.",
        sample_output_fields: [
          {
            key: "contact_uuid",
            label: "UUID do contato",
            type: "string",
            example: "c2f891a0-...",
          },
        ],
      },
    ],
    docs_notes: "Prévia Beta disponível para prototipagem visual de fluxos comerciais.",
  },
  {
    slug: "zoho-crm",
    name: "Zoho CRM",
    short_description:
      "Sincronização bidirecional de contas, cotações e pedidos comerciais no Zoho CRM.",
    category: "crm",
    availability: "planned",
    auth_type: "oauth2",
    icon_key: "briefcase",
    scopes: ["ZohoCRM.modules.ALL"],
    config_fields: [
      {
        key: "region_dc",
        label: "Data center Zoho",
        type: "select",
        required: true,
        options: ["US (.com)", "EU (.eu)", "IN (.in)"],
      },
    ],
    capabilities: [
      {
        key: "zoho_quote_created",
        kind: "trigger",
        label: "Cotação criada",
        description: "Aciona fluxo de verificação de margem em novas cotações.",
        sample_output_fields: [
          { key: "quote_id", label: "ID da cotação", type: "string", example: "491029300001" },
        ],
      },
      {
        key: "zoho_update_module",
        kind: "action",
        label: "Atualizar registro de módulo",
        description: "Grava retorno da aprovação de alçada no Zoho CRM.",
        sample_output_fields: [
          { key: "record_id", label: "ID do registro", type: "string", example: "491029300001" },
        ],
      },
    ],
    docs_notes: "Conector planejado para integração futura no roadmap do backend FastAPI.",
  },

  /* ── 4. Gestão e produtividade (4) ──────────────────────────────────────── */
  {
    slug: "notion",
    name: "Notion",
    short_description:
      "Registra base de conhecimento, atas de governança e itens de acompanhamento em databases.",
    category: "productivity",
    availability: "available",
    auth_type: "oauth2",
    icon_key: "book_open",
    scopes: ["databases:read", "pages:write"],
    config_fields: [
      {
        key: "workspace_name",
        label: "Workspace Notion",
        type: "text",
        required: true,
        placeholder: "Operações & Controladoria",
      },
      {
        key: "database_id",
        label: "ID do Database padrão (opcional)",
        type: "text",
        required: false,
        placeholder: "a1b2c3d4e5f6...",
      },
    ],
    capabilities: [
      {
        key: "notion_page_created",
        kind: "trigger",
        label: "Nova página em database",
        description: "Inicia validação ou triagem quando um novo item operacional é aberto.",
        sample_output_fields: [
          { key: "page_id", label: "ID da página", type: "string", example: "9f10b2c4..." },
          { key: "title", label: "Título", type: "string", example: "Revisão Política de Crédito" },
        ],
      },
      {
        key: "notion_create_entry",
        kind: "action",
        label: "Criar registro em database",
        description: "Documenta decisões de alçada e pareceres de IA em repositório estruturado.",
        sample_output_fields: [
          { key: "page_id", label: "ID criado", type: "string", example: "9f10b2c5..." },
          { key: "url", label: "Link interno", type: "string", example: "https://notion.so/..." },
        ],
      },
    ],
    docs_notes: "Integração demonstrativa com escopos OAuth simulados localmente.",
  },
  {
    slug: "trello",
    name: "Trello",
    short_description:
      "Cria e move cartões operacionais para tratamento de exceções, quarentenas e cobranças.",
    category: "productivity",
    availability: "available",
    auth_type: "api_key",
    icon_key: "kanban",
    scopes: ["read", "write"],
    config_fields: [
      {
        key: "api_key",
        label: "Trello API Key",
        type: "secret",
        required: true,
        placeholder: "tr_key_...",
      },
      {
        key: "api_token",
        label: "Trello Token",
        type: "secret",
        required: true,
        placeholder: "ATTA...",
      },
      {
        key: "default_board_id",
        label: "ID do quadro padrão",
        type: "text",
        required: false,
        placeholder: "65f1a2b3c4d5...",
      },
    ],
    capabilities: [
      {
        key: "trello_card_moved",
        kind: "trigger",
        label: "Cartão movido de lista",
        description: "Dispara continuação do fluxo quando um cartão entra em lista de aprovação.",
        sample_output_fields: [
          { key: "card_id", label: "ID do cartão", type: "string", example: "66a1b2c3" },
          {
            key: "list_name",
            label: "Lista destino",
            type: "string",
            example: "Pronto para faturar",
          },
        ],
      },
      {
        key: "trello_create_card",
        kind: "action",
        label: "Criar cartão de exceção",
        description: "Abre cartão estruturado com checklist para resolução de divergência.",
        sample_output_fields: [
          { key: "card_id", label: "ID criado", type: "string", example: "66a1b2c9" },
          {
            key: "short_url",
            label: "URL curta",
            type: "string",
            example: "https://trello.com/c/abc123",
          },
        ],
      },
    ],
    docs_notes: "Chaves são mascaradas localmente para demonstração; sem chamadas reais ao Trello.",
  },
  {
    slug: "asana",
    name: "Asana",
    short_description:
      "Orquestra tarefas multifuncionais de fechamento contábil, compras e onboarding de clientes.",
    category: "productivity",
    availability: "beta_preview",
    auth_type: "oauth2",
    icon_key: "kanban",
    scopes: ["default"],
    config_fields: [
      {
        key: "workspace_gid",
        label: "Workspace GID",
        type: "text",
        required: true,
        placeholder: "120495817263",
      },
    ],
    capabilities: [
      {
        key: "asana_create_task",
        kind: "action",
        label: "Criar tarefa com prazo SLA",
        description: "Atribui responsável e data limite vinculados ao fluxo em execução.",
        sample_output_fields: [
          { key: "task_gid", label: "GID da tarefa", type: "string", example: "120881920441" },
          {
            key: "permalink_url",
            label: "Link",
            type: "string",
            example: "https://app.asana.com/0/...",
          },
        ],
      },
    ],
    docs_notes: "Prévia Beta: configuração local para desenho e validação de workflows.",
  },
  {
    slug: "monday",
    name: "Monday.com",
    short_description:
      "Atualiza quadros operacionais, status de projetos e colunas financeiras no Monday.com.",
    category: "productivity",
    availability: "planned",
    auth_type: "api_key",
    icon_key: "kanban",
    scopes: ["boards:read", "boards:write"],
    config_fields: [
      {
        key: "api_token",
        label: "Personal / App API Token",
        type: "secret",
        required: true,
        placeholder: "eyJhbGciOi...",
      },
    ],
    capabilities: [
      {
        key: "monday_item_created",
        kind: "trigger",
        label: "Novo item no quadro",
        description: "Dispara automação ao criar novo item em quadro monitorado.",
        sample_output_fields: [
          { key: "item_id", label: "ID do item", type: "string", example: "789123456" },
        ],
      },
      {
        key: "monday_update_column",
        kind: "action",
        label: "Atualizar coluna de status",
        description: "Sincroniza o desfecho da execução no quadro da equipe.",
        sample_output_fields: [
          { key: "item_id", label: "ID atualizado", type: "string", example: "789123456" },
        ],
      },
    ],
    docs_notes: "Conector planejado para integração futura no backend FastAPI.",
  },

  /* ── 5. Atendimento (2) ─────────────────────────────────────────────────── */
  {
    slug: "zendesk",
    name: "Zendesk",
    short_description:
      "Recebe tickets de fornecedores/clientes, enriquece com dados do ERP e registra respostas assistidas.",
    category: "support",
    availability: "available",
    auth_type: "api_key",
    icon_key: "headphones",
    scopes: ["tickets:read", "tickets:write"],
    config_fields: [
      {
        key: "subdomain",
        label: "Subdomínio Zendesk",
        type: "text",
        required: true,
        placeholder: "atlasvarejo",
      },
      {
        key: "agent_email",
        label: "E-mail do agente técnico",
        type: "text",
        required: true,
        placeholder: "integracoes@atlasvarejo.com.br",
      },
      {
        key: "api_token",
        label: "API Token Zendesk",
        type: "secret",
        required: true,
        placeholder: "zd_token_...",
      },
    ],
    capabilities: [
      {
        key: "zendesk_ticket_created",
        kind: "trigger",
        label: "Novo ticket aberto",
        description: "Dispara classificação de assunto e busca de pedido/NFe vinculada.",
        sample_output_fields: [
          { key: "ticket_id", label: "ID do ticket", type: "number", example: "49102" },
          {
            key: "subject",
            label: "Assunto",
            type: "string",
            example: "Divergência na NFe 080.412",
          },
          { key: "priority", label: "Prioridade", type: "string", example: "high" },
        ],
      },
      {
        key: "zendesk_add_internal_note",
        kind: "action",
        label: "Adicionar nota interna auditada",
        description: "Anexa evidências de 3-Way Match ou posição de entrega para o atendente.",
        sample_output_fields: [
          { key: "audit_id", label: "ID da auditoria", type: "number", example: "908172635" },
        ],
      },
    ],
    docs_notes: "Credenciais simuladas localmente sem conexão real com a API do Zendesk.",
  },
  {
    slug: "intercom",
    name: "Intercom",
    short_description:
      "Triagem de conversas de clientes SaaS/B2B e abertura de fluxos de retenção e suporte.",
    category: "support",
    availability: "planned",
    auth_type: "oauth2",
    icon_key: "headphones",
    scopes: ["conversations:read", "conversations:write"],
    config_fields: [
      {
        key: "workspace_id",
        label: "Workspace ID Intercom",
        type: "text",
        required: true,
        placeholder: "ic_ws_...",
      },
    ],
    capabilities: [
      {
        key: "intercom_conversation_opened",
        kind: "trigger",
        label: "Conversa iniciada",
        description: "Detecta nova conversa de conta estratégica para triagem.",
        sample_output_fields: [
          { key: "conversation_id", label: "ID da conversa", type: "string", example: "21549012" },
        ],
      },
      {
        key: "intercom_reply_note",
        kind: "action",
        label: "Registrar nota na conversa",
        description: "Insere contexto financeiro ou operacional para o time de suporte.",
        sample_output_fields: [
          { key: "conversation_id", label: "ID da conversa", type: "string", example: "21549012" },
        ],
      },
    ],
    docs_notes: "Conector planejado para integração futura.",
  },

  /* ── 6. ERP e gestão empresarial (4) ────────────────────────────────────── */
  {
    slug: "sap-s4hana",
    name: "SAP S/4HANA",
    short_description:
      "Consulta pedidos MM (ME23N), contas a receber SD/FI e lança faturas MIRO com chave de idempotência.",
    category: "erp_business",
    availability: "available",
    auth_type: "basic",
    icon_key: "server",
    scopes: ["MM_PUR_PO_READ", "API_SUPPLIERINVOICE_PROCESS", "SD_ORDER_RELEASE"],
    config_fields: [
      {
        key: "base_url",
        label: "URL do gateway OData / RFC",
        type: "url",
        required: true,
        placeholder: "https://sap-gw.empresa.com.br/sap/opu/odata",
      },
      {
        key: "sap_client",
        label: "Mandante (SAP Client)",
        type: "text",
        required: true,
        placeholder: "400",
      },
      {
        key: "service_user",
        label: "Usuário técnico de integração",
        type: "text",
        required: true,
        placeholder: "SVC_VERTICE_MM",
      },
      {
        key: "service_password",
        label: "Senha / Segredo do serviço",
        type: "secret",
        required: true,
        placeholder: "••••••••••••",
      },
    ],
    capabilities: [
      {
        key: "fetch_po",
        kind: "action",
        label: "Consultar Pedido de Compra (MM)",
        description:
          "Obtém itens, quantidades contratadas, preços unitários e tolerâncias do pedido.",
        sample_output_fields: [
          { key: "po_number", label: "Número do pedido", type: "string", example: "PO-4500198420" },
          { key: "buyer", label: "Comprador", type: "string", example: "Mariana Costa" },
          {
            key: "contracted_total_cents",
            label: "Total contratado (centavos)",
            type: "number",
            example: "4735250",
          },
        ],
      },
      {
        key: "post_miro_invoice",
        kind: "action",
        label: "Lançar fatura / liberação (MIRO)",
        description:
          "Executa lançamento governado com idempotency_key e reconciliação em caso de timeout.",
        sample_output_fields: [
          { key: "belnr", label: "Documento SAP (BELNR)", type: "string", example: "5105609921" },
          { key: "fiscal_year", label: "Exercício", type: "string", example: "2026" },
        ],
      },
      {
        key: "create_purchase_order",
        kind: "action",
        label: "Emitir pedido de compra (ME21N)",
        description: "Cria ordem de reposição após trava de orçamento e aprovação da alçada.",
        sample_output_fields: [
          { key: "po_number", label: "Pedido gerado", type: "string", example: "PO-4500201188" },
          { key: "status", label: "Status", type: "string", example: "released" },
        ],
      },
    ],
    docs_notes:
      "Escritas no SAP S/4HANA são fisicamente bloqueadas em Modo Sombra e exigem idempotency_key em Produção. Nenhuma chamada real ocorre no Modo Protótipo.",
  },
  {
    slug: "totvs-protheus",
    name: "TOTVS Protheus",
    short_description:
      "Integra módulos Compras, Estoque/Custos e Financeiro via APIs REST do TOTVS Protheus.",
    category: "erp_business",
    availability: "beta_preview",
    auth_type: "basic",
    icon_key: "server",
    scopes: ["protheus.compras.read", "protheus.financeiro.write"],
    config_fields: [
      {
        key: "rest_endpoint",
        label: "Endpoint REST Protheus",
        type: "url",
        required: true,
        placeholder: "https://protheus.empresa.com.br:8084/rest",
      },
      {
        key: "tenant_company_branch",
        label: "Empresa / Filial (TenantId)",
        type: "text",
        required: true,
        placeholder: "01,0101",
      },
      {
        key: "username",
        label: "Usuário REST",
        type: "text",
        required: true,
        placeholder: "vertice_api",
      },
      {
        key: "password",
        label: "Senha",
        type: "secret",
        required: true,
        placeholder: "••••••••",
      },
    ],
    capabilities: [
      {
        key: "protheus_fetch_sc7",
        kind: "action",
        label: "Consultar pedidos de compra (SC7)",
        description: "Recupera pedidos aprovados por filial e fornecedor.",
        sample_output_fields: [
          { key: "c7_num", label: "Número SC7", type: "string", example: "004821" },
          {
            key: "total_cents",
            label: "Valor total (centavos)",
            type: "number",
            example: "1845000",
          },
        ],
      },
      {
        key: "protheus_post_se2",
        kind: "action",
        label: "Incluir título a pagar (SE2)",
        description: "Registra título financeiro com controle de duplicidade.",
        sample_output_fields: [
          { key: "e2_num", label: "Número do título", type: "string", example: "000080412" },
        ],
      },
    ],
    docs_notes:
      "Prévia Beta: configuração disponível para múltiplos mandantes/filiais Protheus no modo demonstrativo.",
  },
  {
    slug: "bling-erp",
    name: "Bling ERP",
    short_description:
      "Sincroniza pedidos de venda, notas fiscais e saldos de estoque para varejo e e-commerce.",
    category: "erp_business",
    availability: "available",
    auth_type: "oauth2",
    icon_key: "boxes",
    scopes: ["pedidos:read", "pedidos:write", "nfe:read", "estoques:read"],
    config_fields: [
      {
        key: "company_cnpj",
        label: "CNPJ da unidade Bling",
        type: "text",
        required: true,
        placeholder: "08.441.200/0001-76",
      },
    ],
    capabilities: [
      {
        key: "bling_order_created",
        kind: "trigger",
        label: "Pedido de venda criado",
        description: "Dispara conferência de estoque e liberação fiscal no recebimento do pedido.",
        sample_output_fields: [
          { key: "order_id", label: "ID do pedido", type: "number", example: "19482011" },
          { key: "total_decimal", label: "Total do pedido", type: "string", example: "1289.90" },
        ],
      },
      {
        key: "bling_fetch_stock",
        kind: "action",
        label: "Consultar saldo de estoque",
        description: "Retorna posição livre e reservada por depósito.",
        sample_output_fields: [
          { key: "sku", label: "SKU", type: "string", example: "SKU-RES-8801" },
          { key: "virtual_balance", label: "Saldo disponível", type: "number", example: "240" },
        ],
      },
    ],
    docs_notes: "Fluxo OAuth v3 do Bling simulado localmente no Modo Protótipo.",
  },
  {
    slug: "erp-wms-generico",
    name: "ERP Genérico / WMS",
    short_description:
      "Conector padronizado para conferência física de docas, posição de estoque e ordens de separação.",
    category: "erp_business",
    availability: "available",
    auth_type: "api_key",
    icon_key: "boxes",
    scopes: ["wms.receipts.read", "wms.inventory.read", "wms.picking.write"],
    config_fields: [
      {
        key: "base_url",
        label: "URL base da API WMS / ERP",
        type: "url",
        required: true,
        placeholder: "https://wms.cd-jundiai.interno/api/v2",
      },
      {
        key: "warehouse_code",
        label: "Código do CD / Armazém",
        type: "text",
        required: true,
        placeholder: "CD-01-JUNDIAI",
      },
      {
        key: "api_key",
        label: "Chave de API (X-API-Key)",
        type: "secret",
        required: true,
        placeholder: "wms_live_...",
      },
    ],
    capabilities: [
      {
        key: "fetch_receipt",
        kind: "action",
        label: "Consultar conferência física na doca",
        description: "Retorna quantidades recebidas, avarias e responsável pela conferência.",
        sample_output_fields: [
          {
            key: "receipt_id",
            label: "ID do recebimento",
            type: "string",
            example: "WMS-REC-99214",
          },
          { key: "received_qty", label: "Quantidade recebida", type: "number", example: "120" },
          { key: "damaged_qty", label: "Quantidade avariada", type: "number", example: "0" },
        ],
      },
      {
        key: "fetch_stock_position",
        kind: "action",
        label: "Consultar posição de estoque (Curva A)",
        description: "Obtém saldo livre, trânsito e estoque de segurança por SKU.",
        sample_output_fields: [
          { key: "warehouse", label: "Armazém", type: "string", example: "CD-01" },
          { key: "free_stock_qty", label: "Saldo livre", type: "number", example: "380" },
        ],
      },
    ],
    docs_notes:
      "Projetado para receber múltiplos armazéns/CDs na mesma organização. Validação local simulada.",
  },

  /* ── 7. Dados (4) ───────────────────────────────────────────────────────── */
  {
    slug: "postgresql",
    name: "PostgreSQL",
    short_description:
      "Executa consultas parametrizadas somente-leitura ou gravações auditadas em bancos PostgreSQL.",
    category: "data",
    availability: "available",
    auth_type: "basic",
    icon_key: "database",
    scopes: ["sql.read_only", "sql.write_governed"],
    config_fields: [
      {
        key: "host",
        label: "Host do servidor",
        type: "text",
        required: true,
        placeholder: "db-fiscal.empresa.interno",
      },
      {
        key: "database_name",
        label: "Nome do banco (database)",
        type: "text",
        required: true,
        placeholder: "prisma_fiscal_prod",
      },
      {
        key: "db_user",
        label: "Usuário",
        type: "text",
        required: true,
        placeholder: "vertice_ro",
      },
      {
        key: "db_password",
        label: "Senha",
        type: "secret",
        required: true,
        placeholder: "••••••••••••",
      },
      {
        key: "ssl_mode",
        label: "Modo SSL",
        type: "select",
        required: true,
        options: ["require", "verify-full", "prefer"],
      },
    ],
    capabilities: [
      {
        key: "pg_query_rows",
        kind: "action",
        label: "Executar consulta parametrizada",
        description: "Retorna linhas tipadas com limite de linhas e proteção contra SQL injection.",
        sample_output_fields: [
          { key: "row_count", label: "Total de linhas", type: "number", example: "48" },
          {
            key: "rows",
            label: "Registros",
            type: "array",
            example: '[{"cnpj":"27915480000132"}]',
          },
        ],
      },
      {
        key: "pg_upsert_audit",
        kind: "action",
        label: "Gravar registro de conciliação",
        description: "Persiste resultado reconciliado com chave única de idempotência.",
        sample_output_fields: [
          { key: "affected_rows", label: "Linhas gravadas", type: "number", example: "1" },
        ],
      },
    ],
    docs_notes:
      "No Modo Protótipo nenhuma conexão TCP/SQL real é aberta; apenas a configuração mascarada é persistida localmente.",
  },
  {
    slug: "mysql",
    name: "MySQL",
    short_description:
      "Consulta bases transacionais MySQL de sistemas legados, portais e ERPs satélites.",
    category: "data",
    availability: "available",
    auth_type: "basic",
    icon_key: "database",
    scopes: ["sql.read_only", "sql.write_governed"],
    config_fields: [
      {
        key: "host",
        label: "Host MySQL",
        type: "text",
        required: true,
        placeholder: "mysql.legado.empresa.com.br",
      },
      {
        key: "schema_name",
        label: "Schema",
        type: "text",
        required: true,
        placeholder: "faturamento",
      },
      {
        key: "db_user",
        label: "Usuário",
        type: "text",
        required: true,
        placeholder: "vertice_reader",
      },
      {
        key: "db_password",
        label: "Senha",
        type: "secret",
        required: true,
        placeholder: "••••••••",
      },
    ],
    capabilities: [
      {
        key: "mysql_select",
        kind: "action",
        label: "Consultar tabela transacional",
        description: "Executa consulta parametrizada com timeout controlado.",
        sample_output_fields: [
          { key: "row_count", label: "Linhas retornadas", type: "number", example: "15" },
          { key: "rows", label: "Dados", type: "array", example: '[{"pedido_id":8841}]' },
        ],
      },
    ],
    docs_notes:
      "Simulação local de credenciais mascaradas; execução real ocorrerá no worker FastAPI.",
  },
  {
    slug: "supabase",
    name: "Supabase",
    short_description:
      "Conecta tabelas PostgREST, Edge Functions e eventos de banco de dados de projetos Supabase.",
    category: "data",
    availability: "beta_preview",
    auth_type: "api_key",
    icon_key: "hard_drive",
    scopes: ["rest.read", "rest.write"],
    config_fields: [
      {
        key: "project_url",
        label: "URL do projeto Supabase",
        type: "url",
        required: true,
        placeholder: "https://xyzcompany.supabase.co",
      },
      {
        key: "service_key",
        label: "Chave de API (anon ou service role)",
        type: "secret",
        required: true,
        placeholder: "eyJhbGciOi...",
      },
    ],
    capabilities: [
      {
        key: "supabase_row_inserted",
        kind: "trigger",
        label: "Registro inserido via webhook",
        description: "Dispara fluxo quando um novo registro entra na tabela monitorada.",
        sample_output_fields: [
          { key: "table", label: "Tabela", type: "string", example: "orders" },
          { key: "record", label: "Registro", type: "object", example: '{"id":"ord_12"}' },
        ],
      },
      {
        key: "supabase_select_rows",
        kind: "action",
        label: "Consultar tabela PostgREST",
        description: "Busca registros filtrados com paginação determinística.",
        sample_output_fields: [
          { key: "rows", label: "Registros", type: "array", example: '[{"id":"ord_12"}]' },
        ],
      },
    ],
    docs_notes:
      "Prévia Beta para conectar projetos externos do cliente; o Vértice não ativa Lovable Cloud nem Supabase interno.",
  },
  {
    slug: "bigquery",
    name: "BigQuery",
    short_description:
      "Consulta datasets analíticos de alto volume para projeção de demanda e auditoria histórica.",
    category: "data",
    availability: "planned",
    auth_type: "oauth2",
    icon_key: "bar_chart",
    scopes: ["bigquery.readonly"],
    config_fields: [
      {
        key: "gcp_project_id",
        label: "GCP Project ID",
        type: "text",
        required: true,
        placeholder: "atlas-analytics-prod",
      },
      {
        key: "dataset_id",
        label: "Dataset padrão",
        type: "text",
        required: true,
        placeholder: "supply_chain_dw",
      },
    ],
    capabilities: [
      {
        key: "bq_run_query",
        kind: "action",
        label: "Executar query analítica",
        description: "Extrai agregados históricos de giro de estoque ou faturamento.",
        sample_output_fields: [
          { key: "job_id", label: "ID do job", type: "string", example: "bqjob_r9021" },
          { key: "total_rows", label: "Total de linhas", type: "number", example: "320" },
        ],
      },
    ],
    docs_notes: "Conector planejado para integração futura com Google Cloud BigQuery.",
  },

  /* ── 8. Marketing e e-commerce (5) ──────────────────────────────────────── */
  {
    slug: "shopify",
    name: "Shopify",
    short_description:
      "Recebe pedidos pagos, devoluções e sincroniza inventário e faturamento da loja online.",
    category: "marketing_ecommerce",
    availability: "available",
    auth_type: "api_key",
    icon_key: "shopping_bag",
    scopes: ["read_orders", "write_orders", "read_inventory"],
    config_fields: [
      {
        key: "shop_domain",
        label: "Domínio da loja Shopify",
        type: "text",
        required: true,
        placeholder: "atlas-varejo.myshopify.com",
      },
      {
        key: "admin_api_token",
        label: "Admin API Access Token",
        type: "secret",
        required: true,
        placeholder: "shpat_...",
      },
    ],
    capabilities: [
      {
        key: "shopify_order_paid",
        kind: "trigger",
        label: "Pedido pago na loja",
        description: "Dispara faturamento, conferência de estoque e expedição no WMS.",
        sample_output_fields: [
          { key: "order_number", label: "Número do pedido", type: "string", example: "#48291" },
          { key: "total_price_decimal", label: "Valor total", type: "string", example: "849.90" },
        ],
      },
      {
        key: "shopify_fulfill_order",
        kind: "action",
        label: "Atualizar rastreio de entrega",
        description: "Grava código de rastreio e nota fiscal no pedido do cliente.",
        sample_output_fields: [
          {
            key: "fulfillment_id",
            label: "ID do fulfillment",
            type: "string",
            example: "ful_98123",
          },
        ],
      },
    ],
    docs_notes: "Credenciais simuladas localmente sem chamadas à API da Shopify.",
  },
  {
    slug: "woocommerce",
    name: "WooCommerce",
    short_description:
      "Integra pedidos, cupons e posição de estoque de lojas WooCommerce ao ERP e financeiro.",
    category: "marketing_ecommerce",
    availability: "available",
    auth_type: "api_key",
    icon_key: "shopping_cart",
    scopes: ["orders:read", "orders:write", "products:read"],
    config_fields: [
      {
        key: "store_url",
        label: "URL da loja WooCommerce",
        type: "url",
        required: true,
        placeholder: "https://loja.empresa.com.br",
      },
      {
        key: "consumer_key",
        label: "Consumer Key",
        type: "text",
        required: true,
        placeholder: "ck_...",
      },
      {
        key: "consumer_secret",
        label: "Consumer Secret",
        type: "secret",
        required: true,
        placeholder: "cs_...",
      },
    ],
    capabilities: [
      {
        key: "woo_order_completed",
        kind: "trigger",
        label: "Pedido concluído",
        description: "Inicia conciliação de gateway de pagamento e emissão fiscal.",
        sample_output_fields: [
          { key: "order_id", label: "ID do pedido", type: "number", example: "11092" },
          { key: "total_decimal", label: "Valor", type: "string", example: "420.50" },
        ],
      },
      {
        key: "woo_update_stock",
        kind: "action",
        label: "Sincronizar estoque de SKU",
        description: "Atualiza quantidade disponível conforme saldo consolidado do WMS.",
        sample_output_fields: [
          { key: "product_id", label: "ID do produto", type: "number", example: "3391" },
          { key: "stock_quantity", label: "Saldo atualizado", type: "number", example: "180" },
        ],
      },
    ],
    docs_notes: "Chaves mascaradas localmente; validação real ocorrerá pelo servidor.",
  },
  {
    slug: "meta-ads",
    name: "Meta Ads",
    short_description:
      "Monitora investimento diário, ROAS e alertas de teto orçamentário em campanhas Meta.",
    category: "marketing_ecommerce",
    availability: "beta_preview",
    auth_type: "oauth2",
    icon_key: "megaphone",
    scopes: ["ads_read", "ads_management"],
    config_fields: [
      {
        key: "ad_account_id",
        label: "ID da conta de anúncios",
        type: "text",
        required: true,
        placeholder: "act_1928374650",
      },
    ],
    capabilities: [
      {
        key: "meta_fetch_spend",
        kind: "action",
        label: "Consultar gasto diário por campanha",
        description: "Retorna desembolso acumulado para conciliação financeira e alertas de teto.",
        sample_output_fields: [
          { key: "campaign_name", label: "Campanha", type: "string", example: "B2B_Q4_Leads" },
          { key: "spend_decimal", label: "Investimento", type: "string", example: "3420.00" },
        ],
      },
    ],
    docs_notes: "Prévia Beta: configuração pronta para múltiplos ad accounts.",
  },
  {
    slug: "google-ads",
    name: "Google Ads",
    short_description:
      "Extrai custos de campanha, conversões e alertas de orçamento para auditoria de marketing.",
    category: "marketing_ecommerce",
    availability: "planned",
    auth_type: "oauth2",
    icon_key: "bar_chart",
    scopes: ["https://www.googleapis.com/auth/adwords"],
    config_fields: [
      {
        key: "customer_id",
        label: "Google Ads Customer ID",
        type: "text",
        required: true,
        placeholder: "123-456-7890",
      },
    ],
    capabilities: [
      {
        key: "gads_fetch_report",
        kind: "action",
        label: "Extrair relatório de investimento",
        description: "Consolida investimento e custo por aquisição por conta.",
        sample_output_fields: [
          { key: "cost_decimal", label: "Custo total", type: "string", example: "5180.00" },
        ],
      },
    ],
    docs_notes: "Conector planejado para integração futura.",
  },
  {
    slug: "mailchimp",
    name: "Mailchimp",
    short_description:
      "Sincroniza audiências segmentadas e dispara campanhas transacionais de retenção.",
    category: "marketing_ecommerce",
    availability: "planned",
    auth_type: "api_key",
    icon_key: "mail",
    scopes: ["audiences:write", "campaigns:read"],
    config_fields: [
      {
        key: "server_prefix",
        label: "Prefixo do datacenter",
        type: "text",
        required: true,
        placeholder: "us21",
      },
      {
        key: "api_key",
        label: "Mailchimp API Key",
        type: "secret",
        required: true,
        placeholder: "mc_...",
      },
    ],
    capabilities: [
      {
        key: "mailchimp_upsert_member",
        kind: "action",
        label: "Atualizar contato em audiência",
        description: "Adiciona ou atualiza tags de segmentação do cliente.",
        sample_output_fields: [
          { key: "member_id", label: "ID do contato", type: "string", example: "a4b8c9d0" },
        ],
      },
    ],
    docs_notes: "Conector planejado para integração futura.",
  },

  /* ── 9. Integrações genéricas (3) ───────────────────────────────────────── */
  {
    slug: "custom-rest-api",
    name: "API REST Personalizada",
    short_description:
      "Conecta qualquer serviço HTTP/JSON interno ou parceiro (SEFAZ, TMS, portais, ERPs próprios).",
    category: "generic_api",
    availability: "available",
    auth_type: "custom_http",
    icon_key: "globe",
    scopes: ["http.get", "http.post", "http.put"],
    config_fields: [
      {
        key: "base_url",
        label: "URL base da API",
        type: "url",
        required: true,
        placeholder: "https://api.sefaz-gateway.empresa.com.br/v1",
      },
      {
        key: "auth_header_name",
        label: "Cabeçalho de autenticação",
        type: "select",
        required: true,
        options: [
          "Authorization (Bearer)",
          "X-API-Key",
          "Basic Auth",
          "mTLS / Certificado (servidor)",
        ],
      },
      {
        key: "credential_secret",
        label: "Token ou chave secreta",
        type: "secret",
        required: false,
        placeholder: "sk_live_...",
      },
      {
        key: "credential_secret_ref",
        label: "Segredo vinculado no cofre (/variables)",
        type: "secret_ref",
        required: false,
        placeholder: "Selecione uma variável/segredo do cofre",
        helper_text:
          "Opcional: referencia um segredo gerenciado em /variables sem duplicar a chave.",
      },
      {
        key: "client_certificate_a1",
        label: "Certificado Digital A1 / mTLS (opcional)",
        type: "certificate",
        required: false,
        placeholder: "CN=ATLAS VAREJO:08441200000176 · A1",
        helper_text: "Utilizado para SEFAZ DistDFe e APIs fiscais com autenticação mútua.",
      },
      {
        key: "timeout_ms",
        label: "Timeout máximo (ms)",
        type: "number",
        required: false,
        placeholder: "15000",
      },
    ],
    capabilities: [
      {
        key: "parse_nfe",
        kind: "action",
        label: "Executar requisição GET (Leitura / DistDFe)",
        description:
          "Consulta endpoints REST externos ou gateways fiscais com validação de schema.",
        sample_output_fields: [
          { key: "status_code", label: "Código HTTP", type: "number", example: "200" },
          {
            key: "body",
            label: "Payload JSON",
            type: "object",
            example: '{"invoice_number":"080.412"}',
          },
        ],
      },
      {
        key: "http_request_write",
        kind: "action",
        label: "Executar requisição POST/PUT com idempotência",
        description:
          "Envia mutação HTTP acompanhada de cabeçalho Idempotency-Key (bloqueado em Modo Sombra).",
        sample_output_fields: [
          { key: "status_code", label: "Código HTTP", type: "number", example: "201" },
          {
            key: "remote_ref",
            label: "Referência remota",
            type: "string",
            example: "REF-2026-901",
          },
        ],
      },
    ],
    docs_notes:
      "Ideal para conectar SEFAZ, TMS, portais de fornecedores e microsserviços próprios. Nenhuma requisição HTTP real é disparada no Modo Protótipo.",
  },
  {
    slug: "webhooks",
    name: "Webhooks (Entrada/Saída)",
    short_description:
      "Recebe eventos assinados (HMAC) para disparar automações e entrega callbacks para sistemas externos.",
    category: "generic_api",
    availability: "available",
    auth_type: "webhook_secret",
    icon_key: "webhook",
    scopes: ["webhook.inbound", "webhook.outbound"],
    config_fields: [
      {
        key: "target_url",
        label: "URL de destino (para webhooks de saída)",
        type: "url",
        required: true,
        placeholder: "https://hooks.empresa.com.br/vertice/eventos",
      },
      {
        key: "signing_secret",
        label: "Segredo de assinatura HMAC-SHA256",
        type: "secret",
        required: true,
        placeholder: "whsec_...",
      },
      {
        key: "signature_header",
        label: "Cabeçalho de assinatura",
        type: "text",
        required: false,
        placeholder: "X-Vertice-Signature-256",
      },
    ],
    capabilities: [
      {
        key: "webhook_inbound_received",
        kind: "trigger",
        label: "Evento de entrada recebido",
        description: "Inicia o workflow ao receber payload JSON com assinatura validada.",
        sample_output_fields: [
          { key: "event_id", label: "ID do evento", type: "string", example: "evt_wh_9921" },
          { key: "payload", label: "Corpo JSON", type: "object", example: '{"nfe_key":"3526..."}' },
        ],
      },
      {
        key: "webhook_outbound_dispatch",
        kind: "action",
        label: "Disparar webhook assinado",
        description: "Entrega notificação assinada em HMAC-SHA256 com controle de idempotência.",
        sample_output_fields: [
          { key: "delivery_id", label: "ID da entrega", type: "string", example: "del_84102" },
          { key: "http_status", label: "Status HTTP", type: "number", example: "200" },
        ],
      },
    ],
    docs_notes:
      "Segredos HMAC são mascarados no armazenamento local; validação criptográfica real será executada no servidor FastAPI.",
  },
  {
    slug: "openapi-custom",
    name: "Conector OpenAPI / Custom",
    short_description:
      "Importa especificação OpenAPI 3.x (Swagger) para gerar ações tipadas automaticamente no editor.",
    category: "generic_api",
    availability: "beta_preview",
    auth_type: "custom_http",
    icon_key: "code",
    scopes: ["openapi.discover", "http.execute"],
    config_fields: [
      {
        key: "openapi_spec_url",
        label: "URL da especificação OpenAPI 3.x (JSON/YAML)",
        type: "url",
        required: true,
        placeholder: "https://api.parceiro.com.br/openapi.json",
      },
      {
        key: "api_key",
        label: "Chave de API / Bearer Token",
        type: "secret",
        required: true,
        placeholder: "oa_live_...",
      },
      {
        key: "namespace",
        label: "Namespace interno das ações",
        type: "text",
        required: false,
        placeholder: "tms_parceiro",
      },
    ],
    capabilities: [
      {
        key: "openapi_invoke_operation",
        kind: "action",
        label: "Invocar operação OpenAPI",
        description:
          "Executa operação catalogada pela especificação OpenAPI com validação de contrato.",
        sample_output_fields: [
          {
            key: "operation_id",
            label: "Operation ID",
            type: "string",
            example: "listFreightInvoices",
          },
          { key: "response", label: "Resposta tipada", type: "object", example: '{"items":[]}' },
        ],
      },
    ],
    docs_notes:
      "Prévia Beta: a descoberta automática de endpoints a partir de OpenAPI 3.x será processada pelo compilador do servidor.",
  },

  /* ── 10. Servidores MCP (1) ─────────────────────────────────────────────── */
  {
    slug: "mcp-server",
    name: "Servidor MCP",
    short_description:
      "Conecta servidores Model Context Protocol (Streamable HTTP) com descoberta de ferramentas, governança por schema_hash e política fail-closed.",
    category: "mcp_servers",
    availability: "available",
    auth_type: "mcp",
    icon_key: "cpu",
    scopes: ["mcp:discover", "mcp:tools.read", "mcp:tools.call"],
    config_fields: [
      {
        key: "endpoint_url",
        label: "URL do servidor MCP (Streamable HTTP)",
        type: "url",
        required: true,
        placeholder: "https://mcp.crm.empresa.com.br/mcp",
      },
      {
        key: "auth_method",
        label: "Método de autenticação",
        type: "select",
        required: true,
        options: ["oauth_2_1", "static_header", "secret_ref"],
      },
      {
        key: "auth_token",
        label: "Token / Cabeçalho estático (opcional)",
        type: "secret",
        required: false,
        placeholder: "mcp_tok_...",
      },
      {
        key: "secret_ref",
        label: "Segredo vinculado no cofre (/variables)",
        type: "secret_ref",
        required: false,
        placeholder: "Selecione uma variável/segredo do cofre",
      },
    ],
    capabilities: [],
    docs_notes:
      "Servidores MCP utilizam transporte Streamable HTTP gerenciado pelo futuro backend FastAPI. No Modo Protótipo, a descoberta de ferramentas e o rastreamento de schema_hash são simulados localmente.",
  },
];

export const CONNECTOR_CATALOG: readonly ConnectorDefinition[] = RAW_CONNECTOR_CATALOG.map(
  (connector) => ({
    ...connector,
    capabilities: connector.capabilities.map(enrichCatalogCapability),
  }),
);

export function buildConnectorsCatalogFixture() {
  return {
    schema_version: "1.0.0" as const,
    connectors: CONNECTOR_CATALOG.map((connector) => ({
      slug: connector.slug,
      name: connector.name,
      short_description: connector.short_description,
      category: connector.category,
      availability: connector.availability,
      auth_type: connector.auth_type,
      scopes: [...connector.scopes],
      config_fields: connector.config_fields.map((field) => ({ ...field })),
      capabilities: connector.capabilities.map((cap) => ({ ...cap })),
    })),
  };
}
