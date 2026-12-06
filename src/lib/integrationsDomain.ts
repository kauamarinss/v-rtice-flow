import type {
  ConnectionEnvironment,
  ConnectionStatus,
  ConnectorAuthType,
  ConnectorAvailability,
  ConnectorCapabilityFieldType,
  ConnectorCapabilityOutputField,
  ConnectorCategory,
  VerticeSchema,
  VerticeSchemaProperty,
} from "@/types/verticeApi";

export const CONNECTOR_CATEGORY_ORDER: readonly ConnectorCategory[] = [
  "google_workspace",
  "communication",
  "crm",
  "productivity",
  "support",
  "erp_business",
  "data",
  "marketing_ecommerce",
  "generic_api",
];

export const CONNECTOR_CATEGORY_LABELS: Record<ConnectorCategory, string> = {
  google_workspace: "Google Workspace",
  communication: "Comunicação",
  crm: "CRM",
  productivity: "Gestão e produtividade",
  support: "Atendimento",
  erp_business: "ERP e gestão empresarial",
  data: "Dados",
  marketing_ecommerce: "Marketing e e-commerce",
  generic_api: "Integrações genéricas",
};

export const CONNECTOR_AVAILABILITY_LABELS: Record<ConnectorAvailability, string> = {
  available: "Disponível",
  beta_preview: "Prévia Beta",
  planned: "Planejado",
};

export const CONNECTOR_AUTH_TYPE_LABELS: Record<ConnectorAuthType, string> = {
  oauth2: "OAuth 2.0",
  api_key: "Chave de API",
  basic: "Usuário e senha (Basic)",
  webhook_secret: "Webhook + segredo",
  custom_http: "HTTP / OpenAPI personalizado",
};

export const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = {
  active: "Ativa",
  pending_authorization: "Aguardando autorização",
  needs_reauth: "Requer reautorização",
  expired: "Expirada",
  error: "Erro",
  rate_limited: "Limite excedido",
  disabled: "Desativada",
};

export const CONNECTION_ENVIRONMENT_LABELS: Record<ConnectionEnvironment, string> = {
  production: "Produção",
  shadow: "Modo sombra",
  draft: "Rascunho",
};

export const CUSTOM_CONNECTOR_SLUGS: readonly string[] = [
  "custom-rest-api",
  "webhooks",
  "openapi-custom",
];

export function isConnectionActive(status: ConnectionStatus): boolean {
  return status === "active";
}

export function isConnectionDisabled(status: ConnectionStatus): boolean {
  return status === "disabled";
}

export function connectionNeedsReauth(status: ConnectionStatus): boolean {
  return (
    status === "needs_reauth" ||
    status === "expired" ||
    status === "pending_authorization" ||
    status === "error"
  );
}

/**
 * Calcula dias inteiros restantes até o vencimento de uma credencial/certificado A1 (zero float).
 * Retorna `null` se não houver data configurada ou data inválida.
 */
export function getCredentialDaysRemaining(
  expiresAt?: string | null,
  referenceMs: number = Date.now(),
): number | null {
  if (!expiresAt) return null;
  const targetMs = Date.parse(expiresAt);
  if (Number.isNaN(targetMs)) return null;
  const diffMs = targetMs - referenceMs;
  const dayMs = 86_400_000;
  return Math.floor(diffMs / dayMs);
}

function inferPropertyFromJsonValue(value: unknown, key: string): VerticeSchemaProperty {
  if (typeof value === "boolean") {
    return { type: "boolean", title: key };
  }
  if (typeof value === "number") {
    return { type: Number.isInteger(value) ? "integer" : "number", title: key };
  }
  if (Array.isArray(value)) {
    const first = value[0];
    return {
      type: "array",
      title: key,
      items:
        first !== undefined
          ? inferPropertyFromJsonValue(first, `${key}_item`)
          : { type: "string" },
    };
  }
  if (value !== null && typeof value === "object") {
    const nestedProps: Record<string, VerticeSchemaProperty> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      nestedProps[k] = inferPropertyFromJsonValue(v, k);
    }
    return {
      type: "object",
      title: key,
      properties: nestedProps,
    };
  }
  return { type: "string", title: key };
}

function toCapabilityFieldType(prop: VerticeSchemaProperty): ConnectorCapabilityFieldType {
  if (prop.type === "integer" || prop.type === "number") return "number";
  if (prop.type === "boolean") return "boolean";
  if (prop.type === "array") return "array";
  if (prop.type === "object") return "object";
  return "string";
}

/**
 * Infere `VerticeSchema` e `ConnectorCapabilityOutputField[]` a partir de um JSON de exemplo.
 * Retorna `null` se o JSON for inválido ou não for um objeto raiz.
 */
export function inferOutputSchemaFromJsonSample(rawJson: string): {
  output_schema: VerticeSchema;
  sample_output_fields: ConnectorCapabilityOutputField[];
} | null {
  const trimmed = rawJson.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const entries = Object.entries(parsed as Record<string, unknown>);
    const properties: Record<string, VerticeSchemaProperty> = {};
    const sample_output_fields: ConnectorCapabilityOutputField[] = [];
    const required: string[] = [];

    for (const [key, val] of entries) {
      const prop = inferPropertyFromJsonValue(val, key);
      properties[key] = prop;
      required.push(key);
      sample_output_fields.push({
        key,
        label: key.replace(/_/g, " "),
        type: toCapabilityFieldType(prop),
        example: typeof val === "string" ? val : JSON.stringify(val ?? null),
      });
    }

    return {
      output_schema: {
        type: "object",
        properties,
        required,
      },
      sample_output_fields,
    };
  } catch {
    return null;
  }
}
