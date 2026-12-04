import {
  VerticeApiError,
  type ConnectionUsageLog,
  type ConnectorAvailability,
  type ConnectorConnection,
  type ConnectorDefinition,
  type CreateConnectionRequest,
  type EnvironmentVariable,
  type UpdateConnectionRequest,
  type UpsertVariableRequest,
  type VariableEnvironment,
} from "@/types/verticeApi";
import { ENV_VAR_KEY_REGEX } from "@/lib/ai";
import { CONNECTOR_AVAILABILITY_LABELS } from "@/lib/integrations";
import { CEO_DEMO_NAME } from "@/lib/tenant";
import { CONNECTOR_CATALOG } from "./connectorsCatalog";
import { clone, getActiveOrgId, type MockStore } from "./store";
import { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID } from "./tenants";

function maskSecretValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "••••••";
  if (trimmed.length <= 4) return "••••••";
  return `••••${trimmed.slice(-4)}`;
}

function buildConfigSummaryAndPreview(
  connector: ConnectorDefinition,
  configValues: Record<string, string>,
  scopes: string[],
  previousSummary: Record<string, string> = {},
): {
  config_summary: Record<string, string>;
  masked_credential_preview: string;
} {
  const summary: Record<string, string> = { ...previousSummary };
  let secretPreview: string | null = null;
  let primaryIdentifier: string | null = null;

  for (const field of connector.config_fields) {
    const incoming = configValues[field.key];
    if (incoming === undefined) continue;
    const trimmed = incoming.trim();
    if (!trimmed) {
      delete summary[field.key];
      continue;
    }
    if (field.type === "secret") {
      const masked = maskSecretValue(trimmed);
      summary[field.key] = masked;
      secretPreview ??= masked;
    } else {
      summary[field.key] = trimmed;
      primaryIdentifier ??= trimmed;
    }
  }

  let maskedCredentialPreview: string;
  if (connector.auth_type === "oauth2") {
    const scopeCount = scopes.length;
    maskedCredentialPreview =
      primaryIdentifier
        ? `OAuth 2.0 (simulado) · ${primaryIdentifier} · ${scopeCount} ${scopeCount === 1 ? "escopo" : "escopos"}`
        : `OAuth 2.0 (simulado) · ${scopeCount} ${scopeCount === 1 ? "escopo" : "escopos"}`;
  } else if (connector.auth_type === "webhook_secret") {
    maskedCredentialPreview = `HMAC ${secretPreview ?? "••••••"}${primaryIdentifier ? ` · ${primaryIdentifier}` : ""}`;
  } else if (connector.auth_type === "basic") {
    maskedCredentialPreview = `${primaryIdentifier ?? "Serviço"} · Credencial ${secretPreview ?? "••••••"}`;
  } else {
    maskedCredentialPreview = `Chave ${secretPreview ?? "••••••"}${primaryIdentifier ? ` · ${primaryIdentifier}` : ""}`;
  }

  return {
    config_summary: summary,
    masked_credential_preview: maskedCredentialPreview,
  };
}

export function buildSeedConnections(): {
  connections: ConnectorConnection[];
  usageLogs: ConnectionUsageLog[];
} {
  const connections: ConnectorConnection[] = [
    /* ── Grupo Atlas Varejo ────────────────────────────────────────────────── */
    {
      id: "conn_atlas_sap_01",
      organization_id: DEFAULT_ORG_ID,
      connector_slug: "sap-s4hana",
      account_label: "SAP S/4HANA · Matriz SP",
      environment: "production",
      status: "configured_demo",
      auth_type: "basic",
      masked_credential_preview: "Mandante 400 · SVC_VERTICE_MM · Credencial ••••94A2",
      scopes: ["MM_PUR_PO_READ", "API_SUPPLIERINVOICE_PROCESS", "SD_ORDER_RELEASE"],
      config_summary: {
        base_url: "https://sap-gw.atlasvarejo.interno/sap/opu/odata",
        sap_client: "400",
        service_user: "SVC_VERTICE_MM",
        service_password: "••••94A2",
      },
      last_tested_at: "2026-11-29T13:15:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para SAP S/4HANA — validação real será executada pelo servidor FastAPI.",
      created_at: "2026-08-14T10:30:00Z",
      usage_workflow_ids: ["wf_auto_01", "wf_auto_02", "wf_auto_03", "wf_auto_04"],
    },
    {
      id: "conn_atlas_wms_01",
      organization_id: DEFAULT_ORG_ID,
      connector_slug: "erp-wms-generico",
      account_label: "WMS · CD Jundiaí & Docas",
      environment: "production",
      status: "configured_demo",
      auth_type: "api_key",
      masked_credential_preview: "Chave ••••7C19 · CD-01-JUNDIAI",
      scopes: ["wms.receipts.read", "wms.inventory.read", "wms.picking.write"],
      config_summary: {
        base_url: "https://wms.atlasvarejo.interno/api/v2",
        warehouse_code: "CD-01-JUNDIAI",
        api_key: "••••7C19",
      },
      last_tested_at: "2026-11-29T12:40:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para ERP Genérico / WMS — validação real será executada pelo servidor FastAPI.",
      created_at: "2026-08-18T14:20:00Z",
      usage_workflow_ids: ["wf_auto_01", "wf_auto_02", "wf_auto_04"],
    },
    {
      id: "conn_atlas_sefaz_01",
      organization_id: DEFAULT_ORG_ID,
      connector_slug: "custom-rest-api",
      account_label: "SEFAZ DistDFe · API REST Fiscal",
      environment: "shadow",
      status: "configured_demo",
      auth_type: "custom_http",
      masked_credential_preview: "Chave ••••DF44 · https://fiscal-gw.atlasvarejo.interno/v1",
      scopes: ["http.get", "http.post"],
      config_summary: {
        base_url: "https://fiscal-gw.atlasvarejo.interno/v1",
        auth_header_name: "mTLS / Certificado (servidor)",
        credential_secret: "••••DF44",
        timeout_ms: "15000",
      },
      last_tested_at: "2026-11-29T11:50:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para API REST Personalizada — nenhuma chamada HTTP externa efetuada.",
      created_at: "2026-09-02T09:05:00Z",
      usage_workflow_ids: ["wf_auto_01", "wf_auto_03"],
    },
    {
      id: "conn_atlas_slack_01",
      organization_id: DEFAULT_ORG_ID,
      connector_slug: "slack",
      account_label: "Slack · Alertas Controladoria",
      environment: "production",
      status: "needs_reauth_demo",
      auth_type: "oauth2",
      masked_credential_preview: "OAuth 2.0 (simulado) · atlas-operacoes.slack.com · 3 escopos",
      scopes: ["chat:write", "channels:read", "commands"],
      config_summary: {
        workspace_name: "atlas-operacoes.slack.com",
        default_channel: "#alertas-controladoria",
      },
      last_tested_at: "2026-11-28T17:10:00Z",
      last_test_note:
        "Simulação local: token demonstrativo marcado para renovação de escopos (nenhuma chamada externa efetuada).",
      created_at: "2026-09-10T16:45:00Z",
      usage_workflow_ids: ["wf_auto_01"],
    },
    {
      id: "conn_atlas_sheets_01",
      organization_id: DEFAULT_ORG_ID,
      connector_slug: "google-sheets",
      account_label: "Google Sheets · Auditoria Fiscal",
      environment: "shadow",
      status: "configured_demo",
      auth_type: "oauth2",
      masked_credential_preview: "OAuth 2.0 (simulado) · atlasvarejo.com.br · 3 escopos",
      scopes: ["spreadsheets.readonly", "spreadsheets.write", "drive.metadata.readonly"],
      config_summary: {
        workspace_domain: "atlasvarejo.com.br",
        default_spreadsheet_id: "1AtL4sAud1t0r1aF1sc4l2026",
      },
      last_tested_at: "2026-11-29T09:15:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para Google Sheets — validação OAuth real ocorrerá no servidor.",
      created_at: "2026-10-05T11:30:00Z",
      usage_workflow_ids: ["wf_auto_03"],
    },

    /* ── Contabilidade Prisma Ltda. ────────────────────────────────────────── */
    {
      id: "conn_prisma_gmail_01",
      organization_id: PRISMA_ORG_ID,
      connector_slug: "gmail",
      account_label: "Gmail · Fiscal Prisma",
      environment: "production",
      status: "configured_demo",
      auth_type: "oauth2",
      masked_credential_preview: "OAuth 2.0 (simulado) · fiscal@prismacontabil.com.br · 3 escopos",
      scopes: ["gmail.readonly", "gmail.send", "gmail.labels"],
      config_summary: {
        mailbox_address: "fiscal@prismacontabil.com.br",
        watch_label: "INBOX/XML-Clientes",
      },
      last_tested_at: "2026-11-29T10:30:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para Gmail — nenhum e-mail real foi acessado.",
      created_at: "2026-09-12T13:00:00Z",
      usage_workflow_ids: ["wf_prisma_01", "wf_prisma_02"],
    },
    {
      id: "conn_prisma_drive_01",
      organization_id: PRISMA_ORG_ID,
      connector_slug: "google-drive",
      account_label: "Google Drive · Pastas de Clientes",
      environment: "production",
      status: "configured_demo",
      auth_type: "oauth2",
      masked_credential_preview: "OAuth 2.0 (simulado) · 0AE_PrismaClientes2026 · 3 escopos",
      scopes: ["drive.readonly", "drive.file", "drive.metadata.readonly"],
      config_summary: {
        root_folder_id: "0AE_PrismaClientes2026",
      },
      last_tested_at: "2026-11-29T08:45:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para Google Drive — validação OAuth real ocorrerá no servidor.",
      created_at: "2026-09-15T15:10:00Z",
      usage_workflow_ids: ["wf_prisma_01"],
    },
    {
      id: "conn_prisma_pg_01",
      organization_id: PRISMA_ORG_ID,
      connector_slug: "postgresql",
      account_label: "PostgreSQL · Base Fiscal Prisma",
      environment: "shadow",
      status: "configured_demo",
      auth_type: "basic",
      masked_credential_preview: "db-fiscal.prisma.interno · Credencial ••••31E8",
      scopes: ["sql.read_only", "sql.write_governed"],
      config_summary: {
        host: "db-fiscal.prisma.interno",
        database_name: "prisma_sped_2026",
        db_user: "vertice_auditoria",
        db_password: "••••31E8",
        ssl_mode: "verify-full",
      },
      last_tested_at: "2026-11-28T19:00:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para PostgreSQL — nenhuma conexão SQL real foi aberta.",
      created_at: "2026-10-01T10:00:00Z",
      usage_workflow_ids: ["wf_prisma_02"],
    },

    /* ── Vanguarda Comercial B2B ───────────────────────────────────────────── */
    {
      id: "conn_vanguarda_hubspot_01",
      organization_id: VANGUARDA_ORG_ID,
      connector_slug: "hubspot",
      account_label: "HubSpot · Pipeline B2B",
      environment: "production",
      status: "configured_demo",
      auth_type: "oauth2",
      masked_credential_preview: "OAuth 2.0 (simulado) · Portal 44192830 · 3 escopos",
      scopes: ["crm.objects.deals.read", "crm.objects.deals.write", "crm.objects.companies.read"],
      config_summary: {
        portal_id: "44192830",
        pipeline_name: "Vendas B2B Enterprise",
      },
      last_tested_at: "2026-11-29T11:15:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para HubSpot — validação OAuth real ocorrerá no servidor.",
      created_at: "2026-10-20T14:00:00Z",
      usage_workflow_ids: ["wf_vanguarda_01", "wf_vanguarda_02"],
    },
    {
      id: "conn_vanguarda_whatsapp_01",
      organization_id: VANGUARDA_ORG_ID,
      connector_slug: "whatsapp-business",
      account_label: "WhatsApp Business · Mesa Comercial",
      environment: "shadow",
      status: "needs_reauth_demo",
      auth_type: "api_key",
      masked_credential_preview: "Chave ••••88B1 · 109283746510293",
      scopes: ["whatsapp_business_messaging", "whatsapp_business_management"],
      config_summary: {
        phone_number_id: "109283746510293",
        access_token: "••••88B1",
        default_template: "aviso_proposta_b2b_v2",
      },
      last_tested_at: "2026-11-28T16:40:00Z",
      last_test_note:
        "Simulação local: token temporário sinalizado para reconexão (nenhuma mensagem real enviada).",
      created_at: "2026-10-22T09:30:00Z",
      usage_workflow_ids: ["wf_vanguarda_01"],
    },
    {
      id: "conn_vanguarda_slack_01",
      organization_id: VANGUARDA_ORG_ID,
      connector_slug: "slack",
      account_label: "Slack · Alertas Comercial",
      environment: "production",
      status: "configured_demo",
      auth_type: "oauth2",
      masked_credential_preview: "OAuth 2.0 (simulado) · vanguarda-b2b.slack.com · 2 escopos",
      scopes: ["chat:write", "channels:read"],
      config_summary: {
        workspace_name: "vanguarda-b2b.slack.com",
        default_channel: "#mesa-comercial",
      },
      last_tested_at: "2026-11-29T10:05:00Z",
      last_test_note:
        "Simulação local concluída com sucesso para Slack — nenhuma chamada externa efetuada.",
      created_at: "2026-10-24T11:20:00Z",
      usage_workflow_ids: ["wf_vanguarda_02"],
    },
  ];

  const usageLogs: ConnectionUsageLog[] = [
    /* Atlas */
    {
      id: "usg_atlas_01",
      connection_id: "conn_atlas_sap_01",
      workflow_id: "wf_auto_01",
      workflow_code: "AUTO-01",
      workflow_name: "Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
      capability_key: "fetch_po",
      last_used_at: "2026-11-29T13:02:00Z",
      calls_7d: 184,
    },
    {
      id: "usg_atlas_02",
      connection_id: "conn_atlas_sap_01",
      workflow_id: "wf_auto_01",
      workflow_code: "AUTO-01",
      workflow_name: "Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
      capability_key: "post_miro_invoice",
      last_used_at: "2026-11-29T12:41:00Z",
      calls_7d: 142,
    },
    {
      id: "usg_atlas_03",
      connection_id: "conn_atlas_sap_01",
      workflow_id: "wf_auto_02",
      workflow_code: "AUTO-02",
      workflow_name: "Reposição Inteligente Anti-Ruptura Curva A com Trava de Orçamento",
      capability_key: "create_purchase_order",
      last_used_at: "2026-11-29T14:18:00Z",
      calls_7d: 14,
    },
    {
      id: "usg_atlas_04",
      connection_id: "conn_atlas_sap_01",
      workflow_id: "wf_auto_03",
      workflow_code: "AUTO-03",
      workflow_name: "Conciliação Fiscal de CT-e e Frete Contratado TMS × ERP",
      capability_key: "post_miro_invoice",
      last_used_at: "2026-11-29T09:30:00Z",
      calls_7d: 312,
    },
    {
      id: "usg_atlas_05",
      connection_id: "conn_atlas_wms_01",
      workflow_id: "wf_auto_01",
      workflow_code: "AUTO-01",
      workflow_name: "Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
      capability_key: "fetch_receipt",
      last_used_at: "2026-11-29T13:02:00Z",
      calls_7d: 184,
    },
    {
      id: "usg_atlas_06",
      connection_id: "conn_atlas_wms_01",
      workflow_id: "wf_auto_02",
      workflow_code: "AUTO-02",
      workflow_name: "Reposição Inteligente Anti-Ruptura Curva A com Trava de Orçamento",
      capability_key: "fetch_stock_position",
      last_used_at: "2026-11-29T14:18:00Z",
      calls_7d: 28,
    },
    {
      id: "usg_atlas_07",
      connection_id: "conn_atlas_sefaz_01",
      workflow_id: "wf_auto_01",
      workflow_code: "AUTO-01",
      workflow_name: "Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
      capability_key: "parse_nfe",
      last_used_at: "2026-11-29T13:02:00Z",
      calls_7d: 184,
    },
    {
      id: "usg_atlas_08",
      connection_id: "conn_atlas_sefaz_01",
      workflow_id: "wf_auto_03",
      workflow_code: "AUTO-03",
      workflow_name: "Conciliação Fiscal de CT-e e Frete Contratado TMS × ERP",
      capability_key: "parse_nfe",
      last_used_at: "2026-11-29T09:30:00Z",
      calls_7d: 312,
    },
    {
      id: "usg_atlas_09",
      connection_id: "conn_atlas_slack_01",
      workflow_id: "wf_auto_01",
      workflow_code: "AUTO-01",
      workflow_name: "Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
      capability_key: "slack_post_message",
      last_used_at: "2026-11-28T17:05:00Z",
      calls_7d: 37,
    },
    {
      id: "usg_atlas_10",
      connection_id: "conn_atlas_sheets_01",
      workflow_id: "wf_auto_03",
      workflow_code: "AUTO-03",
      workflow_name: "Conciliação Fiscal de CT-e e Frete Contratado TMS × ERP",
      capability_key: "sheets_lookup_rows",
      last_used_at: "2026-11-29T09:30:00Z",
      calls_7d: 312,
    },

    /* Prisma */
    {
      id: "usg_prisma_01",
      connection_id: "conn_prisma_gmail_01",
      workflow_id: "wf_prisma_01",
      workflow_code: "CONT-01",
      workflow_name: "Apuração e Validação SPED Fiscal × XMLs de Clientes",
      capability_key: "gmail_message_received",
      last_used_at: "2026-11-29T11:45:00Z",
      calls_7d: 64,
    },
    {
      id: "usg_prisma_02",
      connection_id: "conn_prisma_drive_01",
      workflow_id: "wf_prisma_01",
      workflow_code: "CONT-01",
      workflow_name: "Apuração e Validação SPED Fiscal × XMLs de Clientes",
      capability_key: "drive_upload_file",
      last_used_at: "2026-11-29T11:50:00Z",
      calls_7d: 64,
    },
    {
      id: "usg_prisma_03",
      connection_id: "conn_prisma_pg_01",
      workflow_id: "wf_prisma_02",
      workflow_code: "CONT-02",
      workflow_name: "Conciliação Bancária OFX × Razão Contábil de Clientes",
      capability_key: "pg_query_rows",
      last_used_at: "2026-11-29T13:40:00Z",
      calls_7d: 42,
    },

    /* Vanguarda */
    {
      id: "usg_vanguarda_01",
      connection_id: "conn_vanguarda_hubspot_01",
      workflow_id: "wf_vanguarda_01",
      workflow_code: "COM-01",
      workflow_name: "Qualificação de Propostas B2B e Aprovação de Desconto",
      capability_key: "hubspot_deal_stage_changed",
      last_used_at: "2026-11-29T14:10:00Z",
      calls_7d: 54,
    },
    {
      id: "usg_vanguarda_02",
      connection_id: "conn_vanguarda_whatsapp_01",
      workflow_id: "wf_vanguarda_01",
      workflow_code: "COM-01",
      workflow_name: "Qualificação de Propostas B2B e Aprovação de Desconto",
      capability_key: "whatsapp_send_template",
      last_used_at: "2026-11-29T11:30:00Z",
      calls_7d: 19,
    },
    {
      id: "usg_vanguarda_03",
      connection_id: "conn_vanguarda_slack_01",
      workflow_id: "wf_vanguarda_02",
      workflow_code: "COM-02",
      workflow_name: "Monitoramento de Renovação de Contratos e Churn Preventivo",
      capability_key: "slack_post_message",
      last_used_at: "2026-11-28T15:00:00Z",
      calls_7d: 8,
    },
  ];

  return { connections, usageLogs };
}

const VALID_CONNECTOR_AVAILABILITIES = new Set<ConnectorAvailability>([
  "available_demo",
  "beta_preview",
  "planned",
]);

function applyAvailabilityOverride(
  def: ConnectorDefinition,
  store?: MockStore,
): ConnectorDefinition {
  const override = store?.connector_availability_overrides?.[def.slug];
  if (!override) return def;
  return { ...def, availability: override };
}

function findConnectorOrThrow(slug: string, store?: MockStore): ConnectorDefinition {
  const found = CONNECTOR_CATALOG.find((c) => c.slug === slug);
  if (!found) {
    throw new VerticeApiError("NOT_FOUND", 404, `Conector "${slug}" não encontrado no catálogo.`);
  }
  return applyAvailabilityOverride(found, store);
}

function findOrgConnectionOrThrow(store: MockStore, id: string): ConnectorConnection {
  const activeOrgId = getActiveOrgId(store);
  const found = store.connections.find(
    (conn) => conn.id === id && conn.organization_id === activeOrgId,
  );
  if (!found) {
    throw new VerticeApiError("NOT_FOUND", 404, `Conexão ${id} não encontrada na organização ativa.`);
  }
  return found;
}

export function listConnectorsOp(store?: MockStore): ConnectorDefinition[] {
  return clone(CONNECTOR_CATALOG.map((def) => applyAvailabilityOverride(def, store)));
}

export function getConnectorOp(slug: string, store?: MockStore): ConnectorDefinition {
  return clone(findConnectorOrThrow(slug, store));
}

export function updateGlobalConnectorAvailabilityOp(
  store: MockStore,
  slug: string,
  availability: ConnectorAvailability,
): ConnectorDefinition {
  if (!VALID_CONNECTOR_AVAILABILITIES.has(availability)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Disponibilidade inválida: "${String(availability)}".`,
    );
  }
  const base = CONNECTOR_CATALOG.find((c) => c.slug === slug);
  if (!base) {
    throw new VerticeApiError("NOT_FOUND", 404, `Conector "${slug}" não encontrado no catálogo.`);
  }
  const previous = store.connector_availability_overrides[slug] ?? base.availability;
  store.connector_availability_overrides[slug] = availability;

  const updated = applyAvailabilityOverride(base, store);
  store.admin_audit_logs.unshift({
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    actor: store.session.user.name || CEO_DEMO_NAME,
    action_kind: "connector_availability_updated",
    target_label: base.name,
    summary: `Disponibilidade global alterada de ${CONNECTOR_AVAILABILITY_LABELS[previous]} para ${CONNECTOR_AVAILABILITY_LABELS[availability]}.`,
  });

  return clone(updated);
}

/** Deriva dinamicamente quais workflows e agentes da organização realmente usam cada conexão (Fix I8). */
function deriveConnectionBindings(
  store: MockStore,
  activeOrgId: string,
  connectionId: string,
): { workflowIds: string[]; agentIds: string[] } {
  const workflowIdSet = new Set<string>();
  for (const wf of store.workflows) {
    if ((wf.organization_id ?? DEFAULT_ORG_ID) !== activeOrgId) continue;
    if (wf.graph.nodes.some((node) => node.connection_id === connectionId)) {
      workflowIdSet.add(wf.id);
    }
  }

  const agentIdSet = new Set<string>();
  for (const agt of store.agents) {
    if (agt.organization_id !== activeOrgId || agt.status === "archived") continue;
    if (agt.tool_bindings.some((binding) => binding.connection_id === connectionId)) {
      agentIdSet.add(agt.id);
    }
  }

  return {
    workflowIds: [...workflowIdSet],
    agentIds: [...agentIdSet],
  };
}

export function listConnectionsOp(
  store: MockStore,
  connectorSlug?: string,
): ConnectorConnection[] {
  const activeOrgId = getActiveOrgId(store);
  const filtered = store.connections
    .filter(
      (conn) =>
        conn.organization_id === activeOrgId &&
        (!connectorSlug || conn.connector_slug === connectorSlug),
    )
    .map((conn) => {
      const derived = deriveConnectionBindings(store, activeOrgId, conn.id);
      return {
        ...conn,
        usage_workflow_ids: derived.workflowIds,
        usage_agent_ids: derived.agentIds,
      };
    });
  filtered.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return clone(filtered);
}

export function createConnectionOp(
  store: MockStore,
  req: CreateConnectionRequest,
): ConnectorConnection {
  const connector = findConnectorOrThrow(req.connector_slug, store);
  if (connector.availability === "planned") {
    throw new VerticeApiError(
      "INVALID_STATE",
      422,
      `O conector ${connector.name} está planejado para integração futura e não permite criar conexões.`,
    );
  }

  const label = req.account_label.trim();
  if (!label) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "Informe um rótulo de conta para identificar esta conexão (ex.: Matriz SP ou Financeiro).",
    );
  }

  const values = req.config_values ?? {};
  for (const field of connector.config_fields) {
    if (field.required) {
      const val = (values[field.key] ?? "").trim();
      if (!val) {
        throw new VerticeApiError(
          "VALIDATION_FAILED",
          422,
          `O campo obrigatório "${field.label}" deve ser preenchido.`,
        );
      }
    }
  }

  const selectedScopes =
    req.scopes && req.scopes.length > 0 ? [...req.scopes] : [...connector.scopes];

  const { config_summary, masked_credential_preview } = buildConfigSummaryAndPreview(
    connector,
    values,
    selectedScopes,
  );

  const activeOrgId = getActiveOrgId(store);
  const now = new Date().toISOString();
  const created: ConnectorConnection = {
    id: `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    organization_id: activeOrgId,
    connector_slug: connector.slug,
    account_label: label,
    environment: req.environment,
    status: "configured_demo",
    auth_type: connector.auth_type,
    masked_credential_preview,
    scopes: selectedScopes,
    config_summary,
    last_tested_at: null,
    last_test_note: null,
    created_at: now,
    usage_workflow_ids: [],
  };

  store.connections.unshift(created);
  return clone(created);
}

export function updateConnectionOp(
  store: MockStore,
  id: string,
  req: UpdateConnectionRequest,
): ConnectorConnection {
  const existing = findOrgConnectionOrThrow(store, id);
  const connector = findConnectorOrThrow(existing.connector_slug, store);

  if (req.account_label !== undefined) {
    const trimmed = req.account_label.trim();
    if (!trimmed) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "O rótulo da conta não pode ficar vazio.",
      );
    }
    existing.account_label = trimmed;
  }

  if (req.environment !== undefined) {
    existing.environment = req.environment;
  }

  if (req.scopes !== undefined && req.scopes.length > 0) {
    existing.scopes = [...req.scopes];
  }

  if (req.config_values) {
    const rebuilt = buildConfigSummaryAndPreview(
      connector,
      req.config_values,
      existing.scopes,
      existing.config_summary,
    );
    existing.config_summary = rebuilt.config_summary;
    existing.masked_credential_preview = rebuilt.masked_credential_preview;
  }

  return clone(existing);
}

export function testConnectionDemoOp(store: MockStore, id: string): ConnectorConnection {
  const existing = findOrgConnectionOrThrow(store, id);
  const connector = findConnectorOrThrow(existing.connector_slug, store);

  if (existing.status === "disconnected") {
    throw new VerticeApiError(
      "INVALID_STATE",
      422,
      "Esta conta está desconectada. Reconecte-a antes de executar o teste simulado.",
    );
  }

  const now = new Date().toISOString();
  existing.last_tested_at = now;
  existing.last_test_note =
    existing.status === "needs_reauth_demo"
      ? `Simulação local concluída: conta ${existing.account_label} sinalizada para reconexão (nenhuma chamada real foi enviada a ${connector.name}).`
      : `Simulação local concluída com sucesso para ${connector.name} — validação real de credenciais será executada pelo servidor FastAPI (nenhuma chamada externa efetuada).`;

  return clone(existing);
}

export function disconnectConnectionOp(store: MockStore, id: string): ConnectorConnection {
  const existing = findOrgConnectionOrThrow(store, id);
  existing.status = "disconnected";
  existing.last_test_note =
    "Conexão desconectada localmente no Modo Protótipo (nenhuma revogação externa executada).";
  return clone(existing);
}

export function reconnectConnectionDemoOp(store: MockStore, id: string): ConnectorConnection {
  const existing = findOrgConnectionOrThrow(store, id);
  const connector = findConnectorOrThrow(existing.connector_slug, store);
  if (connector.availability === "planned") {
    throw new VerticeApiError(
      "INVALID_STATE",
      422,
      `O conector ${connector.name} está planejado para integração futura.`,
    );
  }

  const now = new Date().toISOString();
  existing.status = "configured_demo";
  existing.last_tested_at = now;
  existing.last_test_note = `Reconexão registrada localmente para ${connector.name} — renovação OAuth/credencial real será executada pelo servidor (simulação visual).`;
  return clone(existing);
}

export function listConnectionUsageOp(
  store: MockStore,
  connectionId: string,
): ConnectionUsageLog[] {
  const existing = findOrgConnectionOrThrow(store, connectionId);
  const activeOrgId = getActiveOrgId(store);

  const seedLogByKey = new Map<string, ConnectionUsageLog>();
  for (const log of store.connection_usage_logs) {
    if (log.connection_id === existing.id) {
      seedLogByKey.set(`${log.workflow_id}::${log.capability_key}`, log);
    }
  }

  const derivedLogs: ConnectionUsageLog[] = [];
  const seenKeys = new Set<string>();

  // 1. Deriva dinamicamente a partir dos nós reais nos grafos da organização (Fix I8)
  for (const wf of store.workflows) {
    if ((wf.organization_id ?? DEFAULT_ORG_ID) !== activeOrgId) continue;
    for (const node of wf.graph.nodes) {
      if (node.connection_id !== existing.id) continue;
      const capKey =
        node.capability_key ||
        (typeof node.config["step_key"] === "string" ? node.config["step_key"] : node.id);
      const dedupeKey = `wf::${wf.id}::${capKey}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const seeded = seedLogByKey.get(`${wf.id}::${capKey}`);
      derivedLogs.push({
        id: seeded?.id ?? `usg_dyn_${existing.id}_${wf.id}_${capKey}`,
        connection_id: existing.id,
        workflow_id: wf.id,
        workflow_code: wf.code,
        workflow_name: wf.name,
        source_kind: "workflow",
        capability_key: capKey,
        last_used_at: seeded?.last_used_at ?? wf.updated_at,
        calls_7d: seeded?.calls_7d ?? wf.runs_7d_count,
      });
    }
  }

  // 2. Deriva dinamicamente a partir dos vínculos reais de ferramentas nos agentes ativos da organização
  for (const agent of store.agents) {
    if (agent.organization_id !== activeOrgId || agent.status === "archived") continue;
    for (const binding of agent.tool_bindings) {
      if (binding.connection_id !== existing.id) continue;
      const dedupeKey = `agt::${agent.id}::${binding.capability_key}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      derivedLogs.push({
        id: `usg_agt_${existing.id}_${agent.id}_${binding.capability_key}`,
        connection_id: existing.id,
        workflow_id: agent.id,
        workflow_code: agent.code,
        workflow_name: agent.name,
        source_kind: "agent",
        agent_id: agent.id,
        capability_key: binding.capability_key,
        last_used_at: agent.updated_at,
        calls_7d: Math.max(1, agent.versions.length * 14),
      });
    }
  }

  derivedLogs.sort((a, b) => Date.parse(b.last_used_at) - Date.parse(a.last_used_at));
  return clone(derivedLogs);
}

/* ── Cofre de Variáveis e Segredos por Organização e Ambiente (LV-10) ─────── */

const MASKED_SECRET_PREVIEW = "••••••••";

export function buildSeedVariables(): EnvironmentVariable[] {
  return [
    /* Grupo Atlas Varejo */
    {
      id: "var_atlas_01",
      organization_id: DEFAULT_ORG_ID,
      key: "TAXA_TOLERANCIA_PRECO_BP",
      value_preview: "50",
      is_secret: false,
      environment: "production",
      description:
        "Tolerância máxima de variação de preço no 3-Way Match em basis points (50 bp = 0,5%).",
      updated_at: "2026-11-27T14:20:00Z",
      used_in_workflow_ids: ["wf_auto_01"],
    },
    {
      id: "var_atlas_02",
      organization_id: DEFAULT_ORG_ID,
      key: "EMAIL_CONTROLADORIA",
      value_preview: "controladoria@atlasvarejo.com.br",
      is_secret: false,
      environment: "all",
      description:
        "Caixa corporativa para escalonamento de SLA expirado e alertas de auditoria fiscal.",
      updated_at: "2026-11-26T18:10:00Z",
      used_in_workflow_ids: ["wf_auto_01", "wf_auto_03"],
    },
    {
      id: "var_atlas_03",
      organization_id: DEFAULT_ORG_ID,
      key: "SAP_ODATA_CLIENT_SECRET",
      value_preview: MASKED_SECRET_PREVIEW,
      is_secret: true,
      environment: "production",
      description:
        "Segredo demonstrativo de cliente OAuth/OData SAP S/4HANA (simulado localmente; em produção via KMS).",
      updated_at: "2026-11-28T09:45:00Z",
      used_in_workflow_ids: ["wf_auto_01", "wf_auto_02", "wf_auto_03"],
    },
    {
      id: "var_atlas_04",
      organization_id: DEFAULT_ORG_ID,
      key: "LIMITE_APROVACAO_AUTO_CENTS",
      value_preview: "25000000",
      is_secret: false,
      environment: "shadow",
      description:
        "Teto orçamentário em centavos inteiros (R$ 250.000,00) para trava de reposição Curva A.",
      updated_at: "2026-11-28T11:30:00Z",
      used_in_workflow_ids: ["wf_auto_02"],
    },
    {
      id: "var_atlas_05",
      organization_id: DEFAULT_ORG_ID,
      key: "WEBHOOK_SIGNING_SECRET_HOMOLOG",
      value_preview: MASKED_SECRET_PREVIEW,
      is_secret: true,
      environment: "draft",
      description:
        "Segredo HMAC demonstrativo utilizado em testes e rascunhos de webhooks internos.",
      updated_at: "2026-11-25T16:00:00Z",
      used_in_workflow_ids: [],
    },

    /* Contabilidade Prisma Ltda. */
    {
      id: "var_prisma_01",
      organization_id: PRISMA_ORG_ID,
      key: "EMAIL_FISCAL_PRISMA",
      value_preview: "fiscal@prismacontabil.com.br",
      is_secret: false,
      environment: "production",
      description: "Destinatário das notificações de validação SPED Fiscal e XMLs de clientes.",
      updated_at: "2026-11-28T10:15:00Z",
      used_in_workflow_ids: ["wf_prisma_01"],
    },
    {
      id: "var_prisma_02",
      organization_id: PRISMA_ORG_ID,
      key: "CERTIFICADO_A1_SENHA_DEMO",
      value_preview: MASKED_SECRET_PREVIEW,
      is_secret: true,
      environment: "production",
      description: "Senha demonstrativa do cofre fiscal para leitura simulada de XMLs.",
      updated_at: "2026-11-27T15:40:00Z",
      used_in_workflow_ids: ["wf_prisma_01"],
    },
    {
      id: "var_prisma_03",
      organization_id: PRISMA_ORG_ID,
      key: "DIAS_RETENCAO_OFX",
      value_preview: "90",
      is_secret: false,
      environment: "shadow",
      description: "Janela de conciliação em dias inteiros para extratos OFX em Modo sombra.",
      updated_at: "2026-11-26T12:00:00Z",
      used_in_workflow_ids: ["wf_prisma_02"],
    },

    /* Vanguarda Comercial B2B */
    {
      id: "var_vanguarda_01",
      organization_id: VANGUARDA_ORG_ID,
      key: "DESCONTO_MAX_AUTO_BP",
      value_preview: "800",
      is_secret: false,
      environment: "production",
      description: "Desconto comercial máximo sem alçada em basis points (800 bp = 8%).",
      updated_at: "2026-11-29T08:30:00Z",
      used_in_workflow_ids: ["wf_vanguarda_01"],
    },
    {
      id: "var_vanguarda_02",
      organization_id: VANGUARDA_ORG_ID,
      key: "HUBSPOT_WEBHOOK_SECRET_DEMO",
      value_preview: MASKED_SECRET_PREVIEW,
      is_secret: true,
      environment: "production",
      description: "Chave secreta demonstrativa para assinatura de webhooks do HubSpot.",
      updated_at: "2026-11-28T17:50:00Z",
      used_in_workflow_ids: ["wf_vanguarda_01", "wf_vanguarda_02"],
    },
  ];
}

export function listVariablesOp(
  store: MockStore,
  env?: VariableEnvironment,
): EnvironmentVariable[] {
  const activeOrgId = getActiveOrgId(store);
  const filtered = store.environment_variables.filter(
    (v) =>
      v.organization_id === activeOrgId &&
      (!env || env === "all" || v.environment === env),
  );
  filtered.sort((a, b) => a.key.localeCompare(b.key, "pt-BR"));
  return clone(filtered);
}

export function upsertVariableOp(
  store: MockStore,
  req: UpsertVariableRequest,
): EnvironmentVariable {
  const activeOrgId = getActiveOrgId(store);
  const key = req.key.trim();

  if (!ENV_VAR_KEY_REGEX.test(key)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      "O nome da variável deve começar com letra maiúscula e conter apenas A–Z, 0–9 e underscore (ex.: LIMITE_APROVACAO_AUTO_CENTS).",
    );
  }

  const description = req.description.trim();
  const rawValue = req.value?.trim() ?? "";
  const now = new Date().toISOString();

  const existing = req.id
    ? store.environment_variables.find(
        (v) => v.id === req.id && v.organization_id === activeOrgId,
      )
    : undefined;

  if (req.id && !existing) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Variável "${req.id}" não encontrada na organização ativa.`,
    );
  }

  const duplicate = store.environment_variables.find(
    (v) =>
      v.organization_id === activeOrgId &&
      v.key === key &&
      v.environment === req.environment &&
      v.id !== existing?.id,
  );
  if (duplicate) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Já existe uma variável "${key}" configurada para este ambiente na organização ativa.`,
    );
  }

  if (existing) {
    if (!req.is_secret && !rawValue && existing.is_secret) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Informe um valor explícito ao converter um segredo para variável comum.",
      );
    }

    existing.key = key;
    existing.is_secret = req.is_secret;
    existing.environment = req.environment;
    existing.description = description;
    existing.updated_at = now;
    if (req.is_secret) {
      // Nunca persiste segredo em texto claro no preview.
      existing.value_preview = MASKED_SECRET_PREVIEW;
    } else if (rawValue) {
      existing.value_preview = rawValue;
    }
    return clone(existing);
  }

  if (!rawValue) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      req.is_secret
        ? "Informe o valor do segredo (ele será imediatamente mascarado como ••••••••)."
        : "Informe o valor inicial da variável.",
    );
  }

  const created: EnvironmentVariable = {
    id: `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    organization_id: activeOrgId,
    key,
    value_preview: req.is_secret ? MASKED_SECRET_PREVIEW : rawValue,
    is_secret: req.is_secret,
    environment: req.environment,
    description,
    updated_at: now,
    used_in_workflow_ids: [],
  };

  store.environment_variables.unshift(created);
  return clone(created);
}

export function deleteVariableOp(store: MockStore, id: string): void {
  const activeOrgId = getActiveOrgId(store);
  const idx = store.environment_variables.findIndex(
    (v) => v.id === id && v.organization_id === activeOrgId,
  );
  if (idx === -1) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Variável "${id}" não encontrada na organização ativa.`,
    );
  }
  store.environment_variables.splice(idx, 1);
}
