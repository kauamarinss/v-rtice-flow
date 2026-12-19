import {
  VerticeApiError,
  type CompleteConnectionOAuthRequest,
  type ConnectionTestResult,
  type ConnectionUsageLog,
  type ConnectorAvailability,
  type ConnectorCapability,
  type ConnectorConnection,
  type ConnectorDefinition,
  type CreateConnectionRequest,
  type EnvironmentVariable,
  type EnvironmentVariableWorkflowRef,
  type FieldValidationError,
  type OAuthInitiationResult,
  type PageRequest,
  type PaginatedResponse,
  type TestConnectionRequest,
  type UpdateConnectionRequest,
  type UpsertCustomHttpOperationRequest,
  type UpsertVariableRequest,
  type VariableEnvironment,
  type VerticeSchema,
  type VerticeSchemaProperty,
} from "@/types/verticeApi";
import { ENV_VAR_KEY_REGEX } from "@/lib/ai";
import {
  CONNECTOR_AVAILABILITY_LABELS,
  getCredentialDaysRemaining,
  inferOutputSchemaFromJsonSample,
} from "@/lib/integrationsDomain";
import { CONNECTOR_CATALOG } from "./connectorsCatalog";
import { CEO_DEMO_NAME } from "./demoCredentials";
import { buildSeedMcpConnectionAndCapabilities } from "./mcp";
import { paginateItems } from "./pagination";
import { computeSchemaHash } from "./schemaHelpers";
import { clone, getActiveOrgId, type MockStore } from "./store";
import { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID } from "./tenants";

export {
  approveMcpToolChangeOp,
  buildSeedMcpDomainRules,
  checkMcpServerChangesOp,
  createMcpConnectionOp,
  deleteMcpDomainRuleOp,
  deleteMcpServerOp,
  discoverMcpServerOp,
  listMcpDomainRulesOp,
  simulateMcpDriftOp,
  updateMcpToolPoliciesOp,
  upsertMcpDomainRuleOp,
} from "./mcp";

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
    maskedCredentialPreview = primaryIdentifier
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
  connectionCapabilities: Record<string, ConnectorCapability[]>;
} {
  const seededMcp = buildSeedMcpConnectionAndCapabilities();
  const connections: ConnectorConnection[] = [
    /* ── Grupo Atlas Varejo ────────────────────────────────────────────────── */
    {
      id: "conn_atlas_sap_01",
      organization_id: DEFAULT_ORG_ID,
      connector_slug: "sap-s4hana",
      account_label: "SAP S/4HANA · Matriz SP",
      environment: "production",
      status: "active",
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
      status: "active",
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
      status: "active",
      auth_type: "custom_http",
      masked_credential_preview: "Chave ••••DF44 · https://fiscal-gw.atlasvarejo.interno/v1",
      scopes: ["http.get", "http.post"],
      config_summary: {
        base_url: "https://fiscal-gw.atlasvarejo.interno/v1",
        auth_header_name: "mTLS / Certificado (servidor)",
        credential_secret: "••••DF44",
        client_certificate_a1: "CN=ATLAS VAREJO:08441200000176 · A1",
        timeout_ms: "15000",
      },
      credential_expires_at: new Date(Date.now() + 18 * 86_400_000).toISOString(),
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
      status: "needs_reauth",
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
      status: "active",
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
    seededMcp.connection,

    /* ── Contabilidade Prisma Ltda. ────────────────────────────────────────── */
    {
      id: "conn_prisma_gmail_01",
      organization_id: PRISMA_ORG_ID,
      connector_slug: "gmail",
      account_label: "Gmail · Fiscal Prisma",
      environment: "production",
      status: "active",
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
      status: "active",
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
      status: "active",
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
      status: "active",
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
      status: "needs_reauth",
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
      status: "active",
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

  return {
    connections,
    usageLogs,
    connectionCapabilities: {
      [seededMcp.connection.id]: seededMcp.capabilities,
    },
  };
}

const VALID_CONNECTOR_AVAILABILITIES = new Set<ConnectorAvailability>([
  "available",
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
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Conexão ${id} não encontrada na organização ativa.`,
    );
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
      "VALIDATION_ERROR",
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
    if (wf.organization_id !== activeOrgId || wf.deleted_at != null) continue;
    if (wf.graph.nodes.some((node) => node.connection_id === connectionId)) {
      workflowIdSet.add(wf.id);
    }
  }

  const agentIdSet = new Set<string>();
  for (const agt of store.agents) {
    if (
      agt.organization_id !== activeOrgId ||
      agt.deleted_at != null ||
      agt.status === "archived"
    ) {
      continue;
    }
    if (agt.tool_bindings.some((binding) => binding.connection_id === connectionId)) {
      agentIdSet.add(agt.id);
    }
  }

  return {
    workflowIds: [...workflowIdSet],
    agentIds: [...agentIdSet],
  };
}

export function listConnectionsOp(store: MockStore, connectorSlug?: string): ConnectorConnection[] {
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

function validateConnectorConfigFields(
  store: MockStore,
  connector: ConnectorDefinition,
  values: Record<string, string>,
  isUpdate: boolean,
  existingSummary: Record<string, string> = {},
): FieldValidationError[] {
  const activeOrgId = getActiveOrgId(store);
  const errors: FieldValidationError[] = [];

  for (const field of connector.config_fields) {
    const raw = values[field.key];
    const trimmed = (raw ?? "").trim();
    const hasExistingSecret =
      isUpdate && field.type === "secret" && Boolean(existingSummary[field.key]);

    if (field.required && !trimmed && !hasExistingSecret) {
      errors.push({
        field: field.key,
        message: `O campo obrigatório "${field.label}" deve ser preenchido.`,
        code: "REQUIRED",
      });
      continue;
    }

    if (!trimmed) continue;

    if (field.type === "url" && !/^https?:\/\/.+/i.test(trimmed)) {
      errors.push({
        field: field.key,
        message: `Informe uma URL válida para "${field.label}" iniciando com http:// ou https://.`,
        code: "INVALID_URL",
      });
    } else if (field.type === "number" && !/^-?\d+$/.test(trimmed)) {
      errors.push({
        field: field.key,
        message: `O campo "${field.label}" deve ser um número inteiro válido.`,
        code: "INVALID_NUMBER",
      });
    } else if (field.type === "json") {
      try {
        JSON.parse(trimmed);
      } catch {
        errors.push({
          field: field.key,
          message: `O campo "${field.label}" deve conter um JSON válido.`,
          code: "INVALID_JSON",
        });
      }
    } else if (field.type === "secret_ref") {
      const normalizedKey = trimmed.replace(/^\{\{env\.|\}\}$/g, "");
      const foundVar = store.environment_variables.find(
        (v) => v.organization_id === activeOrgId && (v.id === trimmed || v.key === normalizedKey),
      );
      if (!foundVar) {
        errors.push({
          field: field.key,
          message: `Variável/segredo "${trimmed}" não encontrado no cofre (/variables) da organização ativa.`,
          code: "UNKNOWN_SECRET_REF",
        });
      }
    }
  }

  return errors;
}

export function createConnectionOp(
  store: MockStore,
  req: CreateConnectionRequest,
): ConnectorConnection {
  const connector = findConnectorOrThrow(req.connector_slug, store);
  if (connector.availability === "planned") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      `O conector ${connector.name} está planejado para integração futura e não permite criar conexões.`,
    );
  }

  const fieldErrors: FieldValidationError[] = [];
  const label = req.account_label.trim();
  if (!label) {
    fieldErrors.push({
      field: "account_label",
      message:
        "Informe um rótulo de conta para identificar esta conexão (ex.: Matriz SP ou Financeiro).",
      code: "REQUIRED",
    });
  }

  const values = req.config_values ?? {};
  fieldErrors.push(...validateConnectorConfigFields(store, connector, values, false));

  if (fieldErrors.length > 0) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, fieldErrors[0]!.message, fieldErrors);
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
  const initialStatus = connector.auth_type === "oauth2" ? "pending_authorization" : "active";

  const created: ConnectorConnection = {
    id: `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    organization_id: activeOrgId,
    connector_slug: connector.slug,
    account_label: label,
    environment: req.environment,
    status: initialStatus,
    auth_type: connector.auth_type,
    masked_credential_preview,
    scopes: selectedScopes,
    config_summary,
    ...(req.credential_expires_at !== undefined
      ? { credential_expires_at: req.credential_expires_at }
      : {}),
    last_tested_at: null,
    last_test_note:
      initialStatus === "pending_authorization"
        ? "Etapa 1 concluída: aguardando autorização OAuth 2.0 (simulação visual)."
        : null,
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
  const fieldErrors: FieldValidationError[] = [];

  if (req.account_label !== undefined) {
    const trimmed = req.account_label.trim();
    if (!trimmed) {
      fieldErrors.push({
        field: "account_label",
        message: "O rótulo da conta não pode ficar vazio.",
        code: "REQUIRED",
      });
    } else {
      existing.account_label = trimmed;
    }
  }

  if (req.config_values) {
    fieldErrors.push(
      ...validateConnectorConfigFields(
        store,
        connector,
        req.config_values,
        true,
        existing.config_summary,
      ),
    );
  }

  if (fieldErrors.length > 0) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, fieldErrors[0]!.message, fieldErrors);
  }

  if (req.environment !== undefined) {
    existing.environment = req.environment;
  }

  if (req.scopes !== undefined && req.scopes.length > 0) {
    existing.scopes = [...req.scopes];
  }

  if (req.credential_expires_at !== undefined) {
    existing.credential_expires_at = req.credential_expires_at;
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

export function testConnectionOp(
  store: MockStore,
  reqOrId: string | TestConnectionRequest,
): ConnectionTestResult {
  const now = new Date().toISOString();

  if (typeof reqOrId === "string") {
    const existing = findOrgConnectionOrThrow(store, reqOrId);
    const connector = findConnectorOrThrow(existing.connector_slug, store);

    if (existing.status === "disabled") {
      throw new VerticeApiError(
        "INVALID_STATE",
        409,
        "Esta conta está desativada. Reautorize-a antes de executar o teste.",
      );
    }

    const certDays = getCredentialDaysRemaining(existing.credential_expires_at);
    const missingScopes = connector.scopes.filter((s) => !existing.scopes.includes(s));

    if (existing.status === "needs_reauth" || existing.status === "expired") {
      const summary = `Simulação local: conta ${existing.account_label} requer reautorização (HTTP 401 simulado — nenhuma chamada externa enviada a ${connector.name}).`;
      existing.last_tested_at = now;
      existing.last_test_note = summary;
      return {
        ok: false,
        latency_ms: 142,
        http_status: 401,
        missing_scopes: missingScopes,
        certificate_expires_in_days: certDays,
        summary,
        tested_at: now,
        connection_id: existing.id,
      };
    }

    if (existing.status === "pending_authorization") {
      const summary = `Autorização OAuth 2.0 pendente para ${existing.account_label}. Conclua a etapa 2 de consentimento antes de operar.`;
      existing.last_tested_at = now;
      existing.last_test_note = summary;
      return {
        ok: false,
        latency_ms: 95,
        http_status: 403,
        missing_scopes: missingScopes,
        certificate_expires_in_days: certDays,
        summary,
        tested_at: now,
        connection_id: existing.id,
      };
    }

    const certNotice =
      certDays !== null && certDays <= 30
        ? ` Atenção: certificado/credencial expira em ${certDays} dia(s).`
        : "";
    const summary = `Simulação local concluída com sucesso para ${connector.name} — validação real será executada pelo servidor FastAPI.${certNotice}`;
    existing.last_tested_at = now;
    existing.last_test_note = summary;
    return {
      ok: true,
      latency_ms: 118,
      http_status: 200,
      missing_scopes: missingScopes,
      certificate_expires_in_days: certDays,
      summary,
      tested_at: now,
      connection_id: existing.id,
    };
  }

  // Teste antes de salvar (TestConnectionRequest)
  const connector = findConnectorOrThrow(reqOrId.connector_slug, store);
  if (connector.availability === "planned") {
    return {
      ok: false,
      latency_ms: 40,
      http_status: 501,
      missing_scopes: [],
      certificate_expires_in_days: null,
      summary: `Conector ${connector.name} está planejado para integração futura.`,
      tested_at: now,
    };
  }

  const values = reqOrId.config_values ?? {};
  const errors = validateConnectorConfigFields(store, connector, values, false);
  const selectedScopes = reqOrId.scopes ?? [];
  const missingScopes =
    connector.auth_type === "oauth2"
      ? connector.scopes.filter((s) => !selectedScopes.includes(s))
      : [];
  const certDays = getCredentialDaysRemaining(reqOrId.credential_expires_at);

  if (errors.length > 0) {
    return {
      ok: false,
      latency_ms: 64,
      http_status: 422,
      missing_scopes: missingScopes,
      certificate_expires_in_days: certDays,
      summary: errors.map((e) => e.message).join(" "),
      tested_at: now,
    };
  }

  if (certDays !== null && certDays < 0) {
    return {
      ok: false,
      latency_ms: 88,
      http_status: 495,
      missing_scopes: missingScopes,
      certificate_expires_in_days: certDays,
      summary: `Certificado/credencial vencido há ${Math.abs(certDays)} dia(s). Atualize antes de salvar.`,
      tested_at: now,
    };
  }

  const certNotice =
    certDays !== null && certDays <= 30
      ? ` Atenção: certificado expira em ${certDays} dia(s).`
      : "";
  return {
    ok: true,
    latency_ms: 124,
    http_status: 200,
    missing_scopes: missingScopes,
    certificate_expires_in_days: certDays,
    summary: `Pré-teste estrutural aprovado para ${connector.name} (Modo Protótipo — nenhuma chamada externa enviada).${certNotice}`,
    tested_at: now,
  };
}

export function disconnectConnectionOp(store: MockStore, id: string): ConnectorConnection {
  const existing = findOrgConnectionOrThrow(store, id);
  existing.status = "disabled";
  existing.last_test_note =
    "Conexão desativada localmente no Modo Protótipo (nenhuma revogação externa executada).";
  return clone(existing);
}

export function initiateConnectionOAuthOp(
  store: MockStore,
  connectionId: string,
): OAuthInitiationResult {
  const existing = findOrgConnectionOrThrow(store, connectionId);
  const connector = findConnectorOrThrow(existing.connector_slug, store);
  if (connector.availability === "planned") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      `O conector ${connector.name} está planejado para integração futura.`,
    );
  }
  if (existing.status !== "active") {
    existing.status = "pending_authorization";
  }
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const state = `oauth_${existing.id}_${Date.now().toString(36)}_${randomSuffix}`;
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  store.pending_oauth_states ??= {};
  store.pending_oauth_states[state] = {
    connection_id: existing.id,
    organization_id: existing.organization_id,
    expires_at: expiresAt,
  };
  const authorizationUrl = `/integrations/oauth/callback?code=mock_code_${encodeURIComponent(existing.id)}&state=${encodeURIComponent(state)}`;

  existing.last_test_note =
    "Etapa 1 OAuth iniciada — aguardando confirmação do callback de consentimento (simulação visual).";

  return {
    connection_id: existing.id,
    connector_slug: connector.slug,
    authorization_url: authorizationUrl,
    state,
    status: existing.status,
    expires_at: expiresAt,
    simulated: true,
    notice:
      "Simulação visual de interface: o retorno do provedor OAuth é simulado localmente via /integrations/oauth/callback; a troca real de tokens ocorrerá no servidor FastAPI.",
  };
}

export function completeConnectionOAuthOp(
  store: MockStore,
  req: CompleteConnectionOAuthRequest,
): ConnectorConnection {
  const code = req.code?.trim() ?? "";
  const state = req.state?.trim() ?? "";
  if (!code || !state) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, "Estado OAuth inválido ou expirado.");
  }

  store.pending_oauth_states ??= {};
  const pending = store.pending_oauth_states[state];
  const activeOrgId = getActiveOrgId(store);
  if (
    !pending ||
    pending.organization_id !== activeOrgId ||
    Date.parse(pending.expires_at) <= Date.now()
  ) {
    if (pending) {
      delete store.pending_oauth_states[state];
    }
    throw new VerticeApiError("VALIDATION_ERROR", 422, "Estado OAuth inválido ou expirado.");
  }

  // Consome o state antes de concluir (impede reutilização / replay)
  delete store.pending_oauth_states[state];

  const existing = findOrgConnectionOrThrow(store, pending.connection_id);
  const connector = findConnectorOrThrow(existing.connector_slug, store);
  if (connector.availability === "planned") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      `O conector ${connector.name} está planejado para integração futura.`,
    );
  }

  const now = new Date().toISOString();
  existing.status = "active";
  existing.last_tested_at = now;
  existing.last_test_note = `Autorização OAuth concluída localmente para ${connector.name} via callback (Modo Protótipo — troca real de tokens ocorre no servidor).`;
  return clone(existing);
}

export function reauthorizeConnectionOp(
  store: MockStore,
  connectionId: string,
): ConnectorConnection {
  const existing = findOrgConnectionOrThrow(store, connectionId);
  const connector = findConnectorOrThrow(existing.connector_slug, store);
  if (connector.availability === "planned") {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      `O conector ${connector.name} está planejado para integração futura.`,
    );
  }

  const now = new Date().toISOString();
  existing.status = "active";
  existing.last_tested_at = now;
  existing.last_test_note = `Autorização concluída localmente para ${connector.name} — renovação OAuth/credencial real será executada pelo servidor (simulação visual).`;
  return clone(existing);
}

export function listConnectionCapabilitiesOp(
  store: MockStore,
  connectionId: string,
): ConnectorCapability[] {
  const existing = findOrgConnectionOrThrow(store, connectionId);
  const connector = findConnectorOrThrow(existing.connector_slug, store);
  const customCaps = store.connection_capabilities[existing.id] ?? [];

  const merged = new Map<string, ConnectorCapability>();
  for (const cap of connector.capabilities) {
    merged.set(cap.key, cap);
  }
  for (const cap of customCaps) {
    const policy = existing.mcp_metadata?.tool_policies?.[cap.key];
    merged.set(cap.key, policy ? { ...cap, mcp_policy: clone(policy) } : cap);
  }
  return clone([...merged.values()]);
}

export function refreshConnectionCapabilitiesOp(
  store: MockStore,
  connectionId: string,
): ConnectorCapability[] {
  const existing = findOrgConnectionOrThrow(store, connectionId);
  existing.last_tested_at = new Date().toISOString();
  existing.last_test_note =
    "Catálogo de capacidades sincronizado localmente para esta conexão (Modo Protótipo).";
  return listConnectionCapabilitiesOp(store, connectionId);
}

function slugifyOperationKey(raw: string): string {
  const clean = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return clean || `http_op_${Date.now().toString(36)}`;
}

export function upsertCustomHttpOperationOp(
  store: MockStore,
  connectionId: string,
  op: UpsertCustomHttpOperationRequest,
): ConnectorCapability {
  const existing = findOrgConnectionOrThrow(store, connectionId);
  if (
    existing.connector_slug !== "custom-rest-api" &&
    existing.connector_slug !== "openapi-custom"
  ) {
    throw new VerticeApiError(
      "INVALID_STATE",
      409,
      "Operações HTTP nomeadas são suportadas apenas em conexões de API REST Personalizada ou OpenAPI.",
    );
  }

  const fieldErrors: FieldValidationError[] = [];
  const label = op.label.trim();
  const path = op.path.trim();

  if (label.length < 3) {
    fieldErrors.push({
      field: "label",
      message: "Informe um nome legível para a operação (mínimo 3 caracteres).",
      code: "MIN_LENGTH",
    });
  }
  if (!path || !path.startsWith("/")) {
    fieldErrors.push({
      field: "path",
      message: "O caminho (path) da operação deve começar com '/' (ex.: /v1/nfe/{chave}).",
      code: "INVALID_PATH",
    });
  }

  let inferredOutput: ReturnType<typeof inferOutputSchemaFromJsonSample> = null;
  if (op.sample_output_json && op.sample_output_json.trim()) {
    inferredOutput = inferOutputSchemaFromJsonSample(op.sample_output_json);
    if (!inferredOutput) {
      fieldErrors.push({
        field: "sample_output_json",
        message:
          'O JSON de exemplo de saída deve ser um objeto JSON válido (ex.: {"status":"autorizada"}).',
        code: "INVALID_JSON",
      });
    }
  }

  if (fieldErrors.length > 0) {
    throw new VerticeApiError("VALIDATION_ERROR", 422, fieldErrors[0]!.message, fieldErrors);
  }

  const properties: Record<string, VerticeSchemaProperty> = {};
  const required: string[] = [];
  for (const field of op.input_fields) {
    const cleanKey = field.key.trim().replace(/[^a-zA-Z0-9_]/g, "_");
    if (!cleanKey) continue;
    properties[cleanKey] = {
      type: field.type,
      title: field.label.trim() || cleanKey,
      ...(field.description?.trim() ? { description: field.description.trim() } : {}),
      ...(field.default_value !== undefined && field.default_value !== ""
        ? { default: field.default_value }
        : {}),
    };
    if (field.required) required.push(cleanKey);
  }

  const inputSchema: VerticeSchema = {
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
  };

  const outputSchema: VerticeSchema = inferredOutput?.output_schema ?? {
    type: "object",
    properties: {
      status_code: { type: "integer", title: "Código HTTP" },
      body: { type: "object", title: "Resposta JSON" },
    },
    required: ["status_code", "body"],
  };

  const sampleOutputFields = inferredOutput?.sample_output_fields ?? [
    { key: "status_code", label: "Código HTTP", type: "number", example: "200" },
    { key: "body", label: "Resposta JSON", type: "object", example: "{}" },
  ];

  const capKey = op.key?.trim() ? slugifyOperationKey(op.key) : slugifyOperationKey(label);
  const capability: ConnectorCapability = {
    key: capKey,
    kind: "action",
    label,
    description:
      op.description?.trim() ||
      `${op.method} ${path} · Operação REST nomeada (${existing.account_label})`,
    source: "http_operation",
    input_schema: inputSchema,
    output_schema: outputSchema,
    risk_profile: {
      ...op.risk_profile,
      declared_by: "org_override",
    },
    schema_hash: computeSchemaHash(capKey, inputSchema, outputSchema),
    ...(op.monetary_amount_field?.trim()
      ? { monetary_amount_field: op.monetary_amount_field.trim() }
      : {}),
    http_method: op.method,
    http_path: path,
    sample_output_fields: sampleOutputFields,
  };

  const currentList = store.connection_capabilities[existing.id] ?? [];
  const nextList = [...currentList.filter((item) => item.key !== capKey), capability];
  store.connection_capabilities[existing.id] = nextList;

  return clone(capability);
}

export function listConnectionUsageOp(
  store: MockStore,
  connectionId: string,
  page?: PageRequest,
): PaginatedResponse<ConnectionUsageLog> {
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
    if (wf.organization_id !== activeOrgId || wf.deleted_at != null) continue;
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
    if (
      agent.organization_id !== activeOrgId ||
      agent.deleted_at != null ||
      agent.status === "archived"
    ) {
      continue;
    }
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
        calls_7d: Math.max(1, (store.agent_versions[agent.id]?.length ?? agent.revision) * 14),
      });
    }
  }

  derivedLogs.sort((a, b) => Date.parse(b.last_used_at) - Date.parse(a.last_used_at));
  return paginateItems(clone(derivedLogs), page, {
    searchMatcher: (log, q) =>
      log.workflow_code.toLowerCase().includes(q) ||
      log.workflow_name.toLowerCase().includes(q) ||
      log.capability_key.toLowerCase().includes(q),
  });
}

/* ── Cofre de Variáveis e Segredos por Organização e Ambiente (LV-10) ─────── */

const MASKED_SECRET_PREVIEW = "••••••••";

export interface SeededVariablesBundle {
  variables: EnvironmentVariable[];
  variableWorkflowIds: Record<string, string[]>;
}

export function buildSeedVariables(): SeededVariablesBundle {
  const variableWorkflowIds: Record<string, string[]> = {
    var_atlas_01: ["wf_auto_01"],
    var_atlas_02: ["wf_auto_01", "wf_auto_03"],
    var_atlas_03: ["wf_auto_01", "wf_auto_02", "wf_auto_03"],
    var_atlas_04: ["wf_auto_02"],
    var_atlas_05: [],
    var_prisma_01: ["wf_prisma_01"],
    var_prisma_02: ["wf_prisma_01"],
    var_prisma_03: ["wf_prisma_02"],
    var_vanguarda_01: ["wf_vanguarda_01"],
    var_vanguarda_02: ["wf_vanguarda_01", "wf_vanguarda_02"],
  };

  const variables: EnvironmentVariable[] = [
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
    },
  ];

  return { variables, variableWorkflowIds };
}

function findConnectionsReferencingVariable(
  store: MockStore,
  activeOrgId: string,
  variable: EnvironmentVariable,
): ConnectorConnection[] {
  const token = `{{env.${variable.key}}}`;
  return store.connections.filter((conn) => {
    if (conn.organization_id !== activeOrgId) return false;
    const def = CONNECTOR_CATALOG.find((c) => c.slug === conn.connector_slug);
    const secretRefKeys = new Set(
      (def?.config_fields ?? []).filter((f) => f.type === "secret_ref").map((f) => f.key),
    );
    for (const [fieldKey, val] of Object.entries(conn.config_summary)) {
      if (!val) continue;
      if (val === token || val.includes(token)) return true;
      if (secretRefKeys.has(fieldKey) && (val === variable.id || val === variable.key)) {
        return true;
      }
    }
    return false;
  });
}

function resolveVariableWorkflowRefs(
  store: MockStore,
  activeOrgId: string,
  variable: EnvironmentVariable,
): EnvironmentVariableWorkflowRef[] {
  const token = `{{env.${variable.key}}}`;
  const seededIds = new Set(store.variable_workflow_ids[variable.id] ?? []);
  const refs: EnvironmentVariableWorkflowRef[] = [];
  for (const wf of store.workflows) {
    if (wf.organization_id !== activeOrgId || wf.deleted_at != null) continue;
    const referencedInGraph =
      seededIds.has(wf.id) ||
      wf.graph.nodes.some((node) => {
        for (const val of Object.values(node.config)) {
          if (typeof val === "string" && val.includes(token)) return true;
        }
        return (node.input_mappings ?? []).some((m) => m.expression.includes(token));
      });
    if (referencedInGraph) {
      refs.push({ id: wf.id, code: wf.code, name: wf.name });
    }
  }
  return refs;
}

export function listVariablesOp(
  store: MockStore,
  env?: VariableEnvironment,
): EnvironmentVariable[] {
  const activeOrgId = getActiveOrgId(store);
  const filtered = store.environment_variables
    .filter(
      (v) => v.organization_id === activeOrgId && (!env || env === "all" || v.environment === env),
    )
    .map((v) => {
      const linkedConns = findConnectionsReferencingVariable(store, activeOrgId, v);
      return {
        ...v,
        used_in_workflows: resolveVariableWorkflowRefs(store, activeOrgId, v),
        used_in_connection_ids: linkedConns.map((c) => c.id),
      };
    });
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
      "VALIDATION_ERROR",
      422,
      "O nome da variável deve começar com letra maiúscula e conter apenas A–Z, 0–9 e underscore (ex.: LIMITE_APROVACAO_AUTO_CENTS).",
    );
  }

  const description = req.description.trim();
  const rawValue = req.value?.trim() ?? "";
  const now = new Date().toISOString();

  const existing = req.id
    ? store.environment_variables.find((v) => v.id === req.id && v.organization_id === activeOrgId)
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
    const message = `Já existe uma variável "${key}" configurada para este ambiente na organização ativa.`;
    throw new VerticeApiError("DUPLICATE_RESOURCE", 409, message, [
      { field: "key", message, code: "DUPLICATE_RESOURCE" },
    ]);
  }

  if (existing) {
    if (!req.is_secret && !rawValue && existing.is_secret) {
      throw new VerticeApiError(
        "VALIDATION_ERROR",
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
    const linkedConns = findConnectionsReferencingVariable(store, activeOrgId, existing);
    return clone({
      ...existing,
      used_in_workflows: resolveVariableWorkflowRefs(store, activeOrgId, existing),
      used_in_connection_ids: linkedConns.map((c) => c.id),
    });
  }

  if (!rawValue) {
    throw new VerticeApiError(
      "VALIDATION_ERROR",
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
  };

  store.environment_variables.unshift(created);
  store.variable_workflow_ids[created.id] = [];
  return clone({
    ...created,
    used_in_workflows: resolveVariableWorkflowRefs(store, activeOrgId, created),
    used_in_connection_ids: [],
  });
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
  const target = store.environment_variables[idx]!;
  const referencingConnections = findConnectionsReferencingVariable(store, activeOrgId, target);
  if (referencingConnections.length > 0) {
    const labels = referencingConnections.map((c) => `"${c.account_label}"`).join(", ");
    throw new VerticeApiError(
      "DEPENDENCY_CONFLICT",
      409,
      `Não é possível excluir "${target.key}" porque ela está vinculada via secret_ref à(s) conexão(ões): ${labels}. Atualize a conexão antes de excluir.`,
      [
        {
          field: "id",
          message: `Variável em uso por ${referencingConnections.length} conexão(ões).`,
          code: "VARIABLE_REFERENCED_BY_CONNECTION",
        },
      ],
      undefined,
      {
        blocking_dependencies: referencingConnections.map((c) => ({
          id: c.id,
          label: c.account_label,
          type: "connection",
        })),
      },
    );
  }
  store.environment_variables.splice(idx, 1);
}
