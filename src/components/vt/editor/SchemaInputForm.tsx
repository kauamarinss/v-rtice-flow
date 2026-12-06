import { useMemo, useState } from "react";
import { AlertTriangle, Braces, Lock, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CapabilityRiskProfile,
  EnvironmentVariable,
  GraphEdge,
  GraphNode,
  NodeInputMapping,
  VerticeSchema,
  VerticeSchemaProperty,
} from "@/types/verticeApi";
import { getDefaultOutputSchema, resolveExpressionPreview } from "./nodeCatalog";

export interface SchemaInputFormProps {
  node: GraphNode;
  allNodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  variables: readonly EnvironmentVariable[];
  schema: VerticeSchema;
  riskProfile?: CapabilityRiskProfile;
  capabilityLabel: string;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
}

function collectAncestorIds(targetId: string, edges: readonly GraphEdge[]): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [targetId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of edges) {
      if (edge.target === current && !visited.has(edge.source)) {
        visited.add(edge.source);
        queue.push(edge.source);
      }
    }
  }
  return visited;
}

export function SchemaInputForm({
  node,
  allNodes,
  edges,
  variables,
  schema,
  riskProfile,
  capabilityLabel,
  onUpdateNode,
}: SchemaInputFormProps) {
  const [openPickerField, setOpenPickerField] = useState<string | null>(null);

  const properties = useMemo(() => Object.entries(schema.properties ?? {}), [schema]);
  const requiredSet = useMemo(() => new Set(schema.required ?? []), [schema]);

  const upstreamNodes = useMemo(() => {
    const ancestors = collectAncestorIds(node.id, edges);
    const direct = allNodes.filter((n) => n.id !== node.id && ancestors.has(n.id));
    if (direct.length > 0) return direct;
    return allNodes.filter((n) => n.id !== node.id && n.kind !== "terminal");
  }, [allNodes, edges, node.id]);

  const getFieldValue = (fieldKey: string, prop: VerticeSchemaProperty): string => {
    const mapped = (node.input_mappings ?? []).find((m) => m.target_field === fieldKey);
    if (mapped) return mapped.expression;
    const cfgVal = node.config[`input_${fieldKey}`];
    if (cfgVal !== undefined && cfgVal !== null) return String(cfgVal);
    if (prop.default !== undefined) return String(prop.default);
    return "";
  };

  const setFieldValue = (fieldKey: string, nextVal: string, sourceNodeId?: string) => {
    onUpdateNode(node.id, (prev) => {
      const existingMappings: NodeInputMapping[] = [...(prev.input_mappings ?? [])];
      const idx = existingMappings.findIndex((m) => m.target_field === fieldKey);
      if (nextVal.trim() === "") {
        if (idx >= 0) existingMappings.splice(idx, 1);
      } else if (idx >= 0) {
        existingMappings[idx] = {
          ...existingMappings[idx]!,
          expression: nextVal,
          ...(sourceNodeId ? { source_node_id: sourceNodeId } : {}),
        };
      } else {
        existingMappings.push({
          target_field: fieldKey,
          expression: nextVal,
          ...(sourceNodeId ? { source_node_id: sourceNodeId } : {}),
        });
      }

      return {
        ...prev,
        input_mappings: existingMappings,
        config: {
          ...prev.config,
          [`input_${fieldKey}`]: nextVal,
        },
      };
    });
  };

  const appendTokenToField = (
    fieldKey: string,
    prop: VerticeSchemaProperty,
    token: string,
    sourceNodeId?: string,
  ) => {
    const current = getFieldValue(fieldKey, prop);
    const next = current.trim() ? `${current} ${token}` : token;
    setFieldValue(fieldKey, next, sourceNodeId);
    setOpenPickerField(null);
  };

  if (properties.length === 0) return null;

  return (
    <div
      data-testid="inspector-dynamic-schema-form"
      className="space-y-3 rounded-[12px] border border-vt-border bg-vt-surface p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
          Parâmetros de entrada · {capabilityLabel}
        </p>
        {riskProfile && (
          <div className="flex flex-wrap items-center gap-1">
            {riskProfile.writes_external ? (
              <span className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                <AlertTriangle aria-hidden className="size-2.5" />
                {riskProfile.destructive ? "Destrutiva" : "Escrita externa"}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-pill bg-vt-success-bg px-2 py-0.5 text-[10px] font-semibold text-vt-success">
                <ShieldCheck aria-hidden className="size-2.5" />
                Leitura
              </span>
            )}
            {riskProfile.idempotent && (
              <span className="rounded-pill bg-vt-surface-hover px-1.5 py-0.5 text-[10px] font-medium text-vt-muted-text">
                Idempotente
              </span>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        {properties.map(([fieldKey, prop]) => {
          const isRequired = requiredSet.has(fieldKey);
          const value = getFieldValue(fieldKey, prop);
          const inputId = `schema-input-${node.id}-${fieldKey}`;
          const isPickerOpen = openPickerField === fieldKey;
          const hasExpression = /\{\{.+?\}\}/.test(value);
          const preview = hasExpression
            ? resolveExpressionPreview(value, allNodes, variables)
            : null;

          return (
            <div key={fieldKey} className="space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <label
                  htmlFor={inputId}
                  className="text-[11px] font-semibold text-vt-graphite"
                >
                  {prop.title ?? fieldKey}
                  {isRequired && <span className="ml-0.5 text-vt-danger">*</span>}
                  <span className="ml-1 font-mono text-[10px] font-normal text-vt-muted-text">
                    ({prop.type})
                  </span>
                </label>

                {prop.type !== "boolean" && (
                  <button
                    type="button"
                    data-testid={`schema-field-mapper-toggle-${fieldKey}`}
                    onClick={() => setOpenPickerField(isPickerOpen ? null : fieldKey)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors",
                      isPickerOpen
                        ? "border-vt-orange-deep bg-vt-orange-mist text-vt-orange-deep"
                        : "border-vt-border bg-vt-surface-subtle text-vt-muted-text hover:text-vt-graphite",
                    )}
                  >
                    <Braces aria-hidden className="size-2.5" />
                    {"{{ }}"}
                  </button>
                )}
              </div>

              {prop.type === "boolean" ? (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-vt-graphite">
                  <input
                    id={inputId}
                    data-testid={`schema-input-${fieldKey}`}
                    type="checkbox"
                    checked={value === "true"}
                    onChange={(ev) =>
                      setFieldValue(fieldKey, ev.target.checked ? "true" : "false")
                    }
                    className="size-4 rounded border-vt-border-control accent-vt-orange-deep"
                  />
                  <span>{prop.description ?? prop.title ?? fieldKey}</span>
                </label>
              ) : prop.enum && prop.enum.length > 0 ? (
                <select
                  id={inputId}
                  data-testid={`schema-input-${fieldKey}`}
                  value={value}
                  onChange={(ev) => setFieldValue(fieldKey, ev.target.value)}
                  className="h-9 w-full rounded-[9px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
                >
                  <option value="">Selecionar…</option>
                  {prop.enum.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : prop.type === "object" ||
                prop.type === "array" ||
                prop.format === "multiline" ||
                prop.format === "json" ? (
                <textarea
                  id={inputId}
                  data-testid={`schema-input-${fieldKey}`}
                  rows={2}
                  value={value}
                  onChange={(ev) => setFieldValue(fieldKey, ev.target.value)}
                  placeholder={
                    prop.placeholder ??
                    (prop.type === "array"
                      ? '["valor1", "valor2"]'
                      : prop.type === "object"
                        ? '{"chave": "{{etapa.campo}}"}'
                        : "")
                  }
                  className="w-full rounded-[9px] border border-vt-border-control bg-vt-surface px-2.5 py-1.5 font-mono text-xs text-vt-graphite placeholder:text-vt-muted-text"
                />
              ) : (
                <input
                  id={inputId}
                  data-testid={`schema-input-${fieldKey}`}
                  type={
                    (prop.type === "number" || prop.type === "integer") && !hasExpression
                      ? "text"
                      : "text"
                  }
                  inputMode={
                    prop.type === "integer" || prop.type === "number" ? "numeric" : undefined
                  }
                  value={value}
                  onChange={(ev) => setFieldValue(fieldKey, ev.target.value)}
                  placeholder={prop.placeholder ?? `{{etapa.${fieldKey}}}`}
                  className="h-9 w-full rounded-[9px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite placeholder:text-vt-muted-text"
                />
              )}

              {prop.description && prop.type !== "boolean" && (
                <p className="text-[10px] text-vt-muted-text">{prop.description}</p>
              )}

              {preview && (
                <p className="rounded-[7px] bg-vt-surface-subtle px-2 py-0.5 font-mono text-[10px] text-vt-muted-text">
                  Prévia: <span className="text-vt-graphite">{preview}</span>
                </p>
              )}

              {/* Seletor inline DataMappingPicker ({{etapa.campo}} e {{env.VAR}}) */}
              {isPickerOpen && (
                <div
                  data-testid={`schema-field-mapper-popover-${fieldKey}`}
                  className="space-y-2 rounded-[10px] border border-vt-orange-deep/40 bg-vt-surface-subtle p-2.5 text-[11px]"
                >
                  {upstreamNodes.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-semibold text-vt-graphite">Etapas anteriores:</p>
                      <div className="flex flex-wrap gap-1">
                        {upstreamNodes.slice(0, 4).flatMap((src) =>
                          getDefaultOutputSchema(src)
                            .slice(0, 3)
                            .map((f) => {
                              const token = `{{${src.id}.${f.key}}}`;
                              return (
                                <button
                                  key={`${src.id}.${f.key}`}
                                  type="button"
                                  data-testid={`schema-insert-pill-${fieldKey}-${src.id}-${f.key}`}
                                  onClick={() => appendTokenToField(fieldKey, prop, token, src.id)}
                                  className="rounded-pill border border-vt-border bg-vt-surface px-2 py-0.5 font-mono text-[10px] text-vt-graphite hover:border-vt-orange-deep hover:bg-vt-orange-mist/60 hover:text-vt-orange-deep"
                                >
                                  {src.id}.{f.key}
                                </button>
                              );
                            }),
                        )}
                      </div>
                    </div>
                  )}

                  {variables.length > 0 && (
                    <div className="space-y-1">
                      <p className="font-semibold text-vt-graphite">Variáveis (/variables):</p>
                      <div className="flex flex-wrap gap-1">
                        {variables.slice(0, 6).map((v) => {
                          const token = `{{env.${v.key}}}`;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              data-testid={`schema-insert-env-${fieldKey}-${v.key}`}
                              onClick={() => appendTokenToField(fieldKey, prop, token)}
                              className="inline-flex items-center gap-1 rounded-pill border border-vt-border bg-vt-surface px-2 py-0.5 font-mono text-[10px] text-vt-graphite hover:border-vt-orange-deep hover:bg-vt-orange-mist/60 hover:text-vt-orange-deep"
                            >
                              {v.is_secret && <Lock aria-hidden className="size-2.5 text-vt-warning" />}
                              env.{v.key}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
