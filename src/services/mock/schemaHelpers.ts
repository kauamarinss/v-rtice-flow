import type {
  CapabilityRiskProfile,
  ConnectorCapability,
  ConnectorCapabilityOutputField,
  TriggerDeliveryMode,
  VerticeSchema,
  VerticeSchemaProperty,
} from "@/types/verticeApi";

export interface RawCatalogCapability {
  key: string;
  kind: "trigger" | "action";
  label: string;
  description: string;
  sample_output_fields: ConnectorCapabilityOutputField[];
  input_schema?: VerticeSchema;
  output_schema?: VerticeSchema;
  risk_profile?: CapabilityRiskProfile;
  trigger_delivery?: TriggerDeliveryMode;
  monetary_amount_field?: string;
  deprecated?: boolean;
}

/** Hash determinístico FNV-1a (hex 8 chars) para rastreamento de versão de schema de capacidade. */
export function computeSchemaHash(
  capabilityKey: string,
  inputSchema: VerticeSchema,
  outputSchema?: VerticeSchema,
): string {
  const payload = JSON.stringify({
    key: capabilityKey,
    input: inputSchema,
    output: outputSchema ?? null,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `sch_${hash.toString(16).padStart(8, "0")}`;
}

export function buildOutputSchemaFromSampleFields(
  fields: readonly ConnectorCapabilityOutputField[],
): VerticeSchema {
  const properties: Record<string, VerticeSchemaProperty> = {};
  for (const field of fields) {
    properties[field.key] = {
      type: field.type === "number" ? "number" : field.type,
      title: field.label,
      description: `Exemplo: ${field.example}`,
    };
  }
  return {
    type: "object",
    properties,
    required: fields.map((f) => f.key),
  };
}

const KNOWN_CAPABILITY_INPUT_SCHEMAS: Record<string, VerticeSchema> = {
  fetch_po: {
    type: "object",
    properties: {
      po_number: {
        type: "string",
        title: "Número do Pedido (PO)",
        description: "Identificador do pedido de compra no SAP S/4HANA.",
        placeholder: "{{parse_nfe.po_number}}",
      },
      company_code: {
        type: "string",
        title: "Empresa (BUKRS)",
        default: "1000",
        placeholder: "1000",
      },
      include_history: {
        type: "boolean",
        title: "Incluir histórico de recebimentos",
        default: true,
      },
    },
    required: ["po_number"],
  },
  post_miro_invoice: {
    type: "object",
    properties: {
      nfe_access_key: {
        type: "string",
        title: "Chave de acesso NF-e (44 dígitos)",
        placeholder: "{{parse_nfe.access_key}}",
      },
      po_number: {
        type: "string",
        title: "Pedido de compra vinculado",
        placeholder: "{{fetch_po.po_number}}",
      },
      amount_decimal: {
        type: "string",
        title: "Valor líquido exato (decimal)",
        format: "decimal",
        placeholder: "{{parse_nfe.amount_decimal}}",
      },
      cost_center: {
        type: "string",
        title: "Centro de custo",
        placeholder: "CC-4100",
      },
      dry_run: {
        type: "boolean",
        title: "Simular lançamento sem contabilizar",
        default: false,
      },
    },
    required: ["nfe_access_key", "po_number", "amount_decimal"],
  },
  create_purchase_order: {
    type: "object",
    properties: {
      supplier_code: {
        type: "string",
        title: "Código do fornecedor",
        placeholder: "FORN-00412",
      },
      sku: {
        type: "string",
        title: "SKU / Material",
        placeholder: "{{fetch_stock.sku}}",
      },
      quantity: {
        type: "integer",
        title: "Quantidade de reposição",
        placeholder: "120",
      },
      total_amount_decimal: {
        type: "string",
        title: "Valor total estimado (decimal)",
        format: "decimal",
        placeholder: "48230.75",
      },
    },
    required: ["supplier_code", "sku", "quantity"],
  },
  fetch_receipt: {
    type: "object",
    properties: {
      nfe_access_key: {
        type: "string",
        title: "Chave NF-e ou romaneio",
        placeholder: "{{parse_nfe.access_key}}",
      },
      warehouse_code: {
        type: "string",
        title: "Código do CD / Armazém",
        placeholder: "CD-01-JUNDIAI",
      },
    },
    required: ["nfe_access_key"],
  },
  fetch_stock_position: {
    type: "object",
    properties: {
      warehouse_code: {
        type: "string",
        title: "Armazém WMS",
        placeholder: "CD-01-JUNDIAI",
      },
      abc_class: {
        type: "string",
        title: "Curva ABC",
        enum: ["A", "B", "C", "ALL"],
        default: "A",
      },
      min_coverage_days: {
        type: "integer",
        title: "Cobertura mínima (dias)",
        default: 7,
      },
    },
    required: ["warehouse_code"],
  },
  parse_nfe: {
    type: "object",
    properties: {
      endpoint_path: {
        type: "string",
        title: "Caminho do endpoint (path)",
        placeholder: "/distdfe/nfe/{{env.CNPJ_MATRIZ}}",
      },
      access_key: {
        type: "string",
        title: "Chave de acesso NF-e (opcional)",
        placeholder: "35261108441200000176550010000804121000804121",
      },
      include_xml_raw: {
        type: "boolean",
        title: "Retornar XML completo",
        default: false,
      },
    },
    required: ["endpoint_path"],
  },
  http_request_write: {
    type: "object",
    properties: {
      endpoint_path: {
        type: "string",
        title: "Caminho do endpoint (path)",
        placeholder: "/v1/invoices/commit",
      },
      method: {
        type: "string",
        title: "Método HTTP",
        enum: ["POST", "PUT", "PATCH"],
        default: "POST",
      },
      idempotency_key: {
        type: "string",
        title: "Chave de idempotência",
        placeholder: "{{run.idempotency_key}}",
      },
      payload_json: {
        type: "object",
        title: "Corpo JSON da requisição",
        format: "json",
      },
    },
    required: ["endpoint_path", "method"],
  },
  slack_post_message: {
    type: "object",
    properties: {
      channel: {
        type: "string",
        title: "Canal Slack",
        placeholder: "#alertas-controladoria",
      },
      message: {
        type: "string",
        title: "Mensagem operacional",
        format: "multiline",
        placeholder: "Divergência detectada na NFe {{parse_nfe.invoice_number}}",
      },
      severity: {
        type: "string",
        title: "Severidade",
        enum: ["info", "warning", "critical"],
        default: "info",
      },
    },
    required: ["channel", "message"],
  },
  sheets_append_row: {
    type: "object",
    properties: {
      spreadsheet_id: {
        type: "string",
        title: "ID da planilha",
        placeholder: "1AtL4sAud1t0r1aF1sc4l2026",
      },
      sheet_name: {
        type: "string",
        title: "Nome da aba",
        default: "Auditoria",
      },
      row_values: {
        type: "array",
        title: "Valores das colunas (JSON array)",
        items: { type: "string" },
      },
    },
    required: ["spreadsheet_id", "sheet_name"],
  },
  sheets_lookup_rows: {
    type: "object",
    properties: {
      spreadsheet_id: {
        type: "string",
        title: "ID da planilha",
        placeholder: "1AtL4sAud1t0r1aF1sc4l2026",
      },
      sheet_name: {
        type: "string",
        title: "Nome da aba",
        default: "Base",
      },
      lookup_column: {
        type: "string",
        title: "Coluna de busca",
        placeholder: "SKU",
      },
      lookup_value: {
        type: "string",
        title: "Valor procurado",
        placeholder: "{{etapa.sku}}",
      },
    },
    required: ["spreadsheet_id", "lookup_column", "lookup_value"],
  },
  gmail_send_message: {
    type: "object",
    properties: {
      to_email: {
        type: "string",
        title: "Destinatário",
        format: "email",
        placeholder: "{{env.EMAIL_CONTROLADORIA}}",
      },
      subject: {
        type: "string",
        title: "Assunto",
        placeholder: "Parecer de auditoria · {{parse_nfe.invoice_number}}",
      },
      body: {
        type: "string",
        title: "Corpo do e-mail",
        format: "multiline",
      },
    },
    required: ["to_email", "subject", "body"],
  },
  whatsapp_send_template: {
    type: "object",
    properties: {
      recipient_phone: {
        type: "string",
        title: "Telefone destino (DDI+DDD+Número)",
        placeholder: "5511999990001",
      },
      template_name: {
        type: "string",
        title: "Nome do template homologado",
        placeholder: "aviso_proposta_b2b_v2",
      },
      variables_json: {
        type: "array",
        title: "Parâmetros do template (JSON array)",
        items: { type: "string" },
      },
    },
    required: ["recipient_phone", "template_name"],
  },
  hubspot_update_deal: {
    type: "object",
    properties: {
      deal_id: {
        type: "string",
        title: "ID do negócio HubSpot",
        placeholder: "{{trigger.deal_id}}",
      },
      deal_stage: {
        type: "string",
        title: "Nova etapa do pipeline",
        enum: ["qualificacao", "proposta_enviada", "aprovado_comercial", "fechado_ganho"],
      },
      amount_decimal: {
        type: "string",
        title: "Valor da proposta (decimal)",
        format: "decimal",
      },
      note: {
        type: "string",
        title: "Nota de governança",
        format: "multiline",
      },
    },
    required: ["deal_id", "deal_stage"],
  },
  pg_query_rows: {
    type: "object",
    properties: {
      sql_query: {
        type: "string",
        title: "Consulta SQL parametrizada (SELECT)",
        format: "multiline",
        placeholder: "SELECT * FROM fiscal_lotes WHERE competencia = $1 LIMIT 100",
      },
      max_rows: {
        type: "integer",
        title: "Limite máximo de linhas",
        default: 500,
      },
    },
    required: ["sql_query"],
  },
};

function inferRiskProfile(cap: RawCatalogCapability): CapabilityRiskProfile {
  const key = cap.key.toLowerCase();
  const isTrigger = cap.kind === "trigger";
  const isReadOnly =
    isTrigger ||
    key.startsWith("fetch_") ||
    key.startsWith("get_") ||
    key.startsWith("list_") ||
    key.startsWith("parse_") ||
    key.includes("_lookup") ||
    key.includes("_query") ||
    key.includes("_read") ||
    key.includes("_fetch") ||
    key.includes("_search");

  const isDestructive =
    key.includes("delete") ||
    key.includes("remove") ||
    key.includes("cancel") ||
    key.includes("purge");

  const writesExternal = !isReadOnly;
  const idempotent =
    !writesExternal ||
    key.includes("upsert") ||
    key.includes("update") ||
    key.includes("miro") ||
    key.includes("webhook") ||
    key.includes("http_request_write") ||
    key.includes("sync");

  return {
    reads_external: true,
    writes_external: writesExternal,
    destructive: isDestructive,
    idempotent,
    declared_by: "vertice",
  };
}

function buildFallbackInputSchema(cap: RawCatalogCapability): VerticeSchema {
  if (cap.kind === "trigger") {
    return {
      type: "object",
      properties: {
        filter_expression: {
          type: "string",
          title: "Filtro opcional do evento",
          placeholder: "Ex.: status == 'novo'",
        },
      },
    };
  }
  const key = cap.key.toLowerCase();
  if (key.includes("send") || key.includes("post_message") || key.includes("alert")) {
    return {
      type: "object",
      properties: {
        target: {
          type: "string",
          title: "Destino / canal / destinatário",
          placeholder: "Destino da notificação",
        },
        message: {
          type: "string",
          title: "Conteúdo da mensagem",
          format: "multiline",
        },
      },
      required: ["target", "message"],
    };
  }
  return {
    type: "object",
    properties: {
      reference_id: {
        type: "string",
        title: "Identificador de referência",
        placeholder: "{{etapa.id}}",
      },
      payload: {
        type: "object",
        title: "Parâmetros adicionais (JSON)",
        format: "json",
      },
    },
  };
}

function inferMonetaryField(
  inputSchema: VerticeSchema,
  sampleFields: readonly ConnectorCapabilityOutputField[],
): string | undefined {
  for (const key of Object.keys(inputSchema.properties)) {
    if (key.includes("amount") || key.includes("valor") || key.includes("total")) {
      return key;
    }
  }
  const match = sampleFields.find(
    (f) => f.key.includes("amount") || f.key.includes("total") || f.key.includes("spend"),
  );
  return match?.key;
}

export function enrichCatalogCapability(cap: RawCatalogCapability): ConnectorCapability {
  const input_schema =
    cap.input_schema ?? KNOWN_CAPABILITY_INPUT_SCHEMAS[cap.key] ?? buildFallbackInputSchema(cap);
  const output_schema =
    cap.output_schema ?? buildOutputSchemaFromSampleFields(cap.sample_output_fields);
  const risk_profile = cap.risk_profile ?? inferRiskProfile(cap);
  const schema_hash = computeSchemaHash(cap.key, input_schema, output_schema);
  const monetary_amount_field =
    cap.monetary_amount_field ?? inferMonetaryField(input_schema, cap.sample_output_fields);

  return {
    key: cap.key,
    kind: cap.kind,
    label: cap.label,
    description: cap.description,
    source: "catalog",
    input_schema,
    output_schema,
    risk_profile,
    schema_hash,
    ...(cap.kind === "trigger" ? { trigger_delivery: cap.trigger_delivery ?? "webhook" } : {}),
    ...(monetary_amount_field ? { monetary_amount_field } : {}),
    ...(cap.deprecated ? { deprecated: true } : {}),
    sample_output_fields: cap.sample_output_fields,
  };
}
