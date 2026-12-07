import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Braces, ExternalLink, KeyRound, Lock, Plus, Trash2 } from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import type {
  EnvironmentVariable,
  GraphEdge,
  GraphNode,
  NodeInputMapping,
  NodeOutputField,
} from "@/types/verticeApi";
import { getDefaultOutputSchema, resolveExpressionPreview } from "./nodeCatalog";

export interface DataMappingPickerProps {
  node: GraphNode;
  allNodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  variables: readonly EnvironmentVariable[];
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

export function DataMappingPicker({
  node,
  allNodes,
  edges,
  variables,
  onUpdateNode,
}: DataMappingPickerProps) {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [newOutputKey, setNewOutputKey] = useState("");
  const [newOutputLabel, setNewOutputLabel] = useState("");
  const [newOutputExample, setNewOutputExample] = useState("");

  const mappings: readonly NodeInputMapping[] = node.input_mappings ?? [];
  const currentOutputSchema = useMemo(() => getDefaultOutputSchema(node), [node]);

  const upstreamNodes = useMemo(() => {
    const ancestors = collectAncestorIds(node.id, edges);
    const direct = allNodes.filter((n) => n.id !== node.id && ancestors.has(n.id));
    if (direct.length > 0) return direct;
    return allNodes.filter((n) => n.id !== node.id && n.kind !== "terminal");
  }, [allNodes, edges, node.id]);

  const setMappings = (next: NodeInputMapping[]) => {
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      input_mappings: next,
    }));
  };

  const handleAddMapping = () => {
    const nextIdx = mappings.length;
    setMappings([
      ...mappings,
      {
        target_field: `campo_${nextIdx + 1}`,
        expression: "",
      },
    ]);
    setActiveIndex(nextIdx);
  };

  const handleInsertToken = (token: string, sourceNodeId?: string) => {
    if (mappings.length === 0) {
      const autoField =
        token
          .replace(/^\{\{|\}\}$/g, "")
          .replace(/^env\./, "")
          .split(".")
          .pop() ?? "entrada_1";
      setMappings([
        {
          target_field: autoField,
          expression: token,
          ...(sourceNodeId ? { source_node_id: sourceNodeId } : {}),
        },
      ]);
      setActiveIndex(0);
      return;
    }

    const idx = Math.min(activeIndex, mappings.length - 1);
    const updated = mappings.map((m, i) => {
      if (i !== idx) return m;
      const nextExpr = m.expression ? `${m.expression} ${token}` : token;
      return {
        ...m,
        expression: nextExpr,
        ...(sourceNodeId ? { source_node_id: sourceNodeId } : {}),
      };
    });
    setMappings(updated);
  };

  const handleAddOutputField = () => {
    const cleanKey = newOutputKey.trim().replace(/[^a-zA-Z0-9_]/g, "_");
    if (!cleanKey) return;
    const base =
      node.output_schema && node.output_schema.length > 0
        ? [...node.output_schema]
        : [...currentOutputSchema];
    if (base.some((f) => f.key === cleanKey)) return;
    const added: NodeOutputField = {
      key: cleanKey,
      label: newOutputLabel.trim() || cleanKey,
      type: "string",
      example: newOutputExample.trim() || "exemplo_valor",
    };
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      output_schema: [...base, added],
    }));
    setNewOutputKey("");
    setNewOutputLabel("");
    setNewOutputExample("");
  };

  return (
    <div data-testid="data-mapping-picker" className="space-y-4">
      {/* 1. Mapeamentos de Entrada do Nó Atual */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-vt-graphite">
            Campos de entrada mapeados ({mappings.length})
          </p>
          <VtButton size="sm" variant="secondary" onClick={handleAddMapping}>
            <Plus aria-hidden className="size-3.5" />
            Novo campo
          </VtButton>
        </div>

        {mappings.length === 0 ? (
          <div className="rounded-inner-card border border-dashed border-vt-border bg-vt-surface-subtle p-3 text-xs text-vt-muted-text">
            Nenhum mapeamento personalizado. Clique em qualquer variável abaixo para inserir{" "}
            <code className="font-mono text-vt-graphite">{"{{etapa.campo}}"}</code> ou{" "}
            <code className="font-mono text-vt-graphite">{"{{env.CHAVE}}"}</code> automaticamente.
          </div>
        ) : (
          <div className="space-y-2">
            {mappings.map((mapping, idx) => {
              const preview = mapping.expression.trim()
                ? resolveExpressionPreview(mapping.expression, allNodes, variables)
                : "—";
              const isActive = idx === activeIndex;
              return (
                <div
                  key={`${idx}-${mapping.target_field}`}
                  onClick={() => setActiveIndex(idx)}
                  className={`space-y-1.5 rounded-inner-card border p-2.5 transition-colors ${
                    isActive
                      ? "border-vt-orange-deep/60 bg-vt-orange-mist/25"
                      : "border-vt-border-subtle bg-vt-surface-subtle"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label={`Campo destino ${idx + 1}`}
                      value={mapping.target_field}
                      onFocus={() => setActiveIndex(idx)}
                      onChange={(e) => {
                        const next = mappings.map((m, i) =>
                          i === idx ? { ...m, target_field: e.target.value } : m,
                        );
                        setMappings(next);
                      }}
                      placeholder="campo_destino"
                      className="h-8 min-w-0 flex-1 rounded-[9px] border border-vt-border-control bg-vt-surface px-2 font-mono text-xs text-vt-graphite"
                    />
                    <button
                      type="button"
                      aria-label={`Remover mapeamento ${mapping.target_field}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMappings(mappings.filter((_, i) => i !== idx));
                        setActiveIndex(0);
                      }}
                      className="rounded-md p-1 text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    aria-label={`Expressão de entrada ${idx + 1}`}
                    value={mapping.expression}
                    onFocus={() => setActiveIndex(idx)}
                    onChange={(e) => {
                      const next = mappings.map((m, i) =>
                        i === idx ? { ...m, expression: e.target.value } : m,
                      );
                      setMappings(next);
                    }}
                    placeholder="{{etapa.campo}} ou {{env.VAR}}"
                    className="h-8 w-full rounded-[9px] border border-vt-border-control bg-vt-surface px-2 font-mono text-xs text-vt-graphite placeholder:text-vt-muted-text"
                  />

                  <div
                    data-testid={`mapping-preview-${idx}`}
                    className="flex items-center gap-1.5 rounded-[8px] bg-vt-surface px-2 py-1 text-[11px] text-vt-muted-text"
                  >
                    <ArrowRight aria-hidden className="size-3 shrink-0 text-vt-success" />
                    <span className="font-medium text-vt-graphite">Prévia:</span>
                    <code className="truncate font-mono text-vt-graphite">{preview}</code>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Dados disponíveis dos nós anteriores */}
      <div className="space-y-2 border-t border-vt-border-subtle pt-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite">
          <Braces aria-hidden className="size-3.5 text-vt-orange-deep" />
          Dados disponíveis dos nós anteriores
        </p>
        {upstreamNodes.length === 0 ? (
          <p className="text-[11px] text-vt-muted-text">
            Nenhuma etapa anterior disponível para mapear.
          </p>
        ) : (
          <div className="max-h-[190px] space-y-2 overflow-y-auto pr-0.5">
            {upstreamNodes.map((src) => {
              const fields = getDefaultOutputSchema(src);
              return (
                <div
                  key={src.id}
                  className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-2.5"
                >
                  <p className="truncate text-[11px] font-semibold text-vt-graphite">
                    {src.label}{" "}
                    <code className="font-mono font-normal text-vt-muted-text">({src.id})</code>
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {fields.map((field) => {
                      const token = `{{${src.id}.${field.key}}}`;
                      return (
                        <button
                          key={field.key}
                          type="button"
                          data-testid={`mapper-pill-${src.id}-${field.key}`}
                          onClick={() => handleInsertToken(token, src.id)}
                          title={`${field.label} · ex.: ${field.example}`}
                          className="inline-flex items-center gap-1 rounded-pill border border-vt-border bg-vt-surface px-2 py-0.5 font-mono text-[10px] font-medium text-vt-graphite transition-colors hover:border-vt-orange-deep hover:bg-vt-orange-mist/60 hover:text-vt-orange-deep"
                        >
                          <span>{field.key}</span>
                          <span className="text-vt-muted-text">({field.type})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Variáveis do cofre (/variables) */}
      <div className="space-y-2 border-t border-vt-border-subtle pt-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite">
            <KeyRound aria-hidden className="size-3.5 text-vt-muted-text" />
            Variáveis e segredos ({"{{env.*}}"})
          </p>
          <Link
            to="/variables"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-vt-orange-deep hover:underline"
          >
            Cofre
            <ExternalLink aria-hidden className="size-3" />
          </Link>
        </div>

        {variables.length === 0 ? (
          <p className="text-[11px] text-vt-muted-text">
            Nenhuma variável cadastrada nesta organização.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1">
            {variables.map((v) => {
              const token = `{{env.${v.key}}}`;
              return (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`mapper-env-pill-${v.key}`}
                  onClick={() => handleInsertToken(token)}
                  title={v.description}
                  className="inline-flex items-center gap-1 rounded-pill border border-vt-border bg-vt-surface px-2 py-0.5 font-mono text-[10px] font-medium text-vt-graphite transition-colors hover:border-vt-orange-deep hover:bg-vt-orange-mist/60 hover:text-vt-orange-deep"
                >
                  {v.is_secret && <Lock aria-hidden className="size-2.5 text-vt-warning" />}
                  env.{v.key}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Esquema de saída do nó atual */}
      <div className="space-y-2 border-t border-vt-border-subtle pt-3">
        <p className="text-xs font-semibold text-vt-graphite">
          Esquema de saída desta etapa ({currentOutputSchema.length})
        </p>
        <ul className="space-y-1">
          {currentOutputSchema.map((field) => (
            <li
              key={field.key}
              className="flex items-center justify-between gap-2 rounded-[9px] border border-vt-border-subtle bg-vt-surface-subtle px-2.5 py-1.5 text-[11px]"
            >
              <div className="min-w-0">
                <code className="font-mono font-semibold text-vt-graphite">
                  {`{{${node.id}.${field.key}}}`}
                </code>
                <span className="ml-1.5 text-vt-muted-text">{field.label}</span>
              </div>
              <span className="shrink-0 rounded-pill bg-vt-surface px-1.5 py-0.5 font-mono text-[10px] text-vt-muted-text">
                {field.type}
              </span>
            </li>
          ))}
        </ul>

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <input
            type="text"
            aria-label="Nova chave de saída"
            value={newOutputKey}
            onChange={(e) => setNewOutputKey(e.target.value)}
            placeholder="chave_saida"
            className="h-8 rounded-[9px] border border-vt-border-control bg-vt-surface px-2 font-mono text-xs text-vt-graphite"
          />
          <input
            type="text"
            aria-label="Exemplo de saída"
            value={newOutputExample}
            onChange={(e) => setNewOutputExample(e.target.value)}
            placeholder="Exemplo (ex.: OK)"
            className="h-8 rounded-[9px] border border-vt-border-control bg-vt-surface px-2 text-xs text-vt-graphite"
          />
          <input
            type="text"
            aria-label="Rótulo do campo de saída"
            value={newOutputLabel}
            onChange={(e) => setNewOutputLabel(e.target.value)}
            placeholder="Rótulo legível (opcional)"
            className="col-span-2 h-8 rounded-[9px] border border-vt-border-control bg-vt-surface px-2 text-xs text-vt-graphite"
          />
          <VtButton
            size="sm"
            variant="secondary"
            disabled={!newOutputKey.trim()}
            onClick={handleAddOutputField}
            className="col-span-2"
          >
            <Plus aria-hidden className="size-3.5" />
            Adicionar campo de saída
          </VtButton>
        </div>
      </div>
    </div>
  );
}
