/**
 * Gerador determinístico da fixture `docs/contract-fixtures/node-catalog.json`.
 * Exporta os 37 subtipos oficiais (36 estáticos de `STATIC_NODE_CATALOG` + `ai_agent_ref`),
 * sua classificação v1, políticas de timeout/retry/portas, JSON Schema da config e output_schema padrão.
 */

import { STATIC_NODE_CATALOG } from "@/components/vt/editor/nodeCatalog";
import type { NodeCategory, NodeKind, NodeOutputField } from "@/types/verticeApi";
import {
  EXECUTABLE_SUBTYPES_V1,
  NON_EXECUTABLE_SUBTYPES_V1,
  SUBTYPE_ENGINE_POLICIES,
  type KnownNodeSubtype,
} from "../executableSubtypes";
import { buildNodeConfigJsonSchema } from "../nodeConfigSchemas";

export interface NodeCatalogFixtureEntry {
  subtype: KnownNodeSubtype;
  category: NodeCategory;
  kind: NodeKind;
  label: string;
  executable_v1: boolean;
  default_timeout_seconds: number;
  max_timeout_seconds: number;
  default_retry_max_attempts: number;
  output_ports: string[];
  config_json_schema: Record<string, unknown>;
  default_output_schema: NodeOutputField[];
  non_executable_reason?: string;
}

export interface NodeCatalogFixture {
  schema_version: "1.0.0";
  total_subtypes: number;
  executable_v1_count: number;
  non_executable_v1_count: number;
  executable_subtypes_v1: string[];
  non_executable_subtypes_v1: string[];
  nodes: NodeCatalogFixtureEntry[];
}

const AI_AGENT_REF_DEFAULT_OUTPUT: NodeOutputField[] = [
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

export function buildNodeCatalogFixture(): NodeCatalogFixture {
  const staticBySubtype = new Map(STATIC_NODE_CATALOG.map((item) => [item.subtype, item]));
  const orderedSubtypes: KnownNodeSubtype[] = [
    ...STATIC_NODE_CATALOG.map((item) => item.subtype as KnownNodeSubtype),
    "ai_agent_ref",
  ];

  const nodes: NodeCatalogFixtureEntry[] = orderedSubtypes.map((subtype) => {
    const policy = SUBTYPE_ENGINE_POLICIES[subtype];
    const staticEntry = staticBySubtype.get(subtype);
    const label = staticEntry?.label ?? "Agente cadastrado (/agents)";
    const defaultOutputSchema = staticEntry
      ? staticEntry.defaultOutputSchema.map((f) => ({ ...f }))
      : AI_AGENT_REF_DEFAULT_OUTPUT.map((f) => ({ ...f }));

    return {
      subtype,
      category: policy.category,
      kind: policy.kind,
      label,
      executable_v1: policy.executable_v1,
      default_timeout_seconds: policy.default_timeout_seconds,
      max_timeout_seconds: policy.max_timeout_seconds,
      default_retry_max_attempts: policy.default_retry_max_attempts,
      output_ports: [...policy.output_ports],
      config_json_schema: buildNodeConfigJsonSchema(subtype),
      default_output_schema: defaultOutputSchema,
      ...(policy.non_executable_reason !== undefined
        ? { non_executable_reason: policy.non_executable_reason }
        : {}),
    };
  });

  return {
    schema_version: "1.0.0",
    total_subtypes: nodes.length,
    executable_v1_count: EXECUTABLE_SUBTYPES_V1.length,
    non_executable_v1_count: NON_EXECUTABLE_SUBTYPES_V1.length,
    executable_subtypes_v1: [...EXECUTABLE_SUBTYPES_V1],
    non_executable_subtypes_v1: [...NON_EXECUTABLE_SUBTYPES_V1],
    nodes,
  };
}
