import { Plus } from "lucide-react";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import {
  LOGIC_OPERATORS,
  parseLogicConditions,
  parsePositiveIntOrFallback,
  parseSwitchCases,
  resolveLogicCombinator,
  type LogicConditionRule,
  type SwitchCaseRule,
} from "@/domain/nodeInspector";
import { cn } from "@/lib/utils";
import type { GraphNode } from "@/types/verticeApi";

export interface LogicNodeSectionProps {
  node: GraphNode;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
}

export function LogicNodeSection({ node, onUpdateNode }: LogicNodeSectionProps) {
  const logicConditions = parseLogicConditions(node.config["logic_conditions_json"]);
  const logicCombinator = resolveLogicCombinator(node.config["logic_combinator"]);
  const switchCases = parseSwitchCases(node.config["switch_cases_json"]);

  const saveLogicConditions = (next: LogicConditionRule[]) => {
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: { ...prev.config, logic_conditions_json: JSON.stringify(next) },
    }));
  };

  const saveSwitchCases = (next: SwitchCaseRule[]) => {
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: { ...prev.config, switch_cases_json: JSON.stringify(next) },
    }));
  };

  return (
    <div className="space-y-2.5 rounded-inner-card border border-vt-border bg-vt-surface-subtle p-3">
      <p className="text-xs font-semibold text-vt-graphite">Construtor visual de lógica</p>

      {node.subtype === "logic_wait" ? (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="inspector-wait-dur"
              className="block text-[11px] font-semibold text-vt-graphite"
            >
              Duração
            </label>
            <input
              id="inspector-wait-dur"
              type="number"
              min={1}
              value={
                typeof node.config["wait_duration"] === "number" ? node.config["wait_duration"] : 15
              }
              onChange={(e) => {
                const nextDuration = parsePositiveIntOrFallback(e.target.value, 1);
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  config: {
                    ...prev.config,
                    wait_duration: nextDuration,
                  },
                }));
              }}
              className="vt-num mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
            />
          </div>
          <div>
            <label
              htmlFor="inspector-wait-unit"
              className="block text-[11px] font-semibold text-vt-graphite"
            >
              Unidade
            </label>
            <VtSelect
              size="sm"
              id="inspector-wait-unit"
              value={String(node.config["wait_unit"] ?? "minutos")}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  config: { ...prev.config, wait_unit: e.target.value },
                }))
              }
              containerClassName="mt-1"
            >
              <option value="minutos">Minutos</option>
              <option value="horas">Horas</option>
              <option value="dias">Dias úteis</option>
            </VtSelect>
          </div>
        </div>
      ) : node.subtype === "logic_loop" ? (
        <div className="space-y-2">
          <div>
            <label
              htmlFor="inspector-loop-expr"
              className="block text-[11px] font-semibold text-vt-graphite"
            >
              Lista a iterar
            </label>
            <input
              id="inspector-loop-expr"
              type="text"
              value={String(node.config["loop_collection_expr"] ?? "{{etapa.itens}}")}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  config: { ...prev.config, loop_collection_expr: e.target.value },
                }))
              }
              className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
            />
          </div>
          <div>
            <label
              htmlFor="inspector-loop-max"
              className="block text-[11px] font-semibold text-vt-graphite"
            >
              Limite máximo de iterações
            </label>
            <input
              id="inspector-loop-max"
              type="number"
              min={1}
              max={10000}
              value={
                typeof node.config["max_iterations"] === "number"
                  ? node.config["max_iterations"]
                  : 200
              }
              onChange={(e) => {
                const nextMax = parsePositiveIntOrFallback(e.target.value, 100);
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  config: {
                    ...prev.config,
                    max_iterations: nextMax,
                  },
                }));
              }}
              className="vt-num mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
            />
          </div>
        </div>
      ) : node.subtype === "logic_switch" ? (
        <div className="space-y-2">
          <div>
            <label
              htmlFor="inspector-switch-field"
              className="block text-[11px] font-semibold text-vt-graphite"
            >
              Campo avaliado pelo Switch
            </label>
            <input
              id="inspector-switch-field"
              type="text"
              value={String(node.config["switch_field"] ?? "{{etapa.categoria}}")}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  config: { ...prev.config, switch_field: e.target.value },
                }))
              }
              className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
            />
          </div>
          <div className="space-y-1.5">
            {switchCases.map((c, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label={`Caso ${idx + 1}`}
                  value={c.match}
                  onChange={(e) => {
                    const next = switchCases.map((item, i) =>
                      i === idx ? { ...item, match: e.target.value } : item,
                    );
                    saveSwitchCases(next);
                  }}
                  placeholder="valor"
                  className="h-8 min-w-0 flex-1 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 font-mono text-xs"
                />
                <input
                  type="text"
                  aria-label={`Rótulo do caso ${idx + 1}`}
                  value={c.label}
                  onChange={(e) => {
                    const next = switchCases.map((item, i) =>
                      i === idx ? { ...item, label: e.target.value } : item,
                    );
                    saveSwitchCases(next);
                  }}
                  placeholder="Ramo destino"
                  className="h-8 min-w-0 flex-1 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 text-xs"
                />
              </div>
            ))}
            <VtButton
              size="sm"
              variant="ghost"
              onClick={() =>
                saveSwitchCases([
                  ...switchCases,
                  {
                    match: `caso_${switchCases.length + 1}`,
                    label: `Ramo ${switchCases.length + 1}`,
                  },
                ])
              }
            >
              <Plus aria-hidden className="size-3.5" />
              Adicionar caso
            </VtButton>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-vt-muted-text">Combinador:</span>
            <div className="inline-flex rounded-[9px] border border-vt-border bg-vt-surface p-0.5 text-[11px] font-semibold">
              {(["AND", "OR"] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() =>
                    onUpdateNode(node.id, (prev) => ({
                      ...prev,
                      config: { ...prev.config, logic_combinator: op },
                    }))
                  }
                  className={cn(
                    "rounded-[7px] px-2.5 py-0.5 transition-colors",
                    logicCombinator === op
                      ? "bg-vt-orange-mist text-vt-orange-deep"
                      : "text-vt-muted-text hover:text-vt-graphite",
                  )}
                >
                  {op}
                </button>
              ))}
            </div>
          </div>
          {logicConditions.map((rule, idx) => (
            <div key={idx} className="grid grid-cols-[minmax(0,1fr)_72px_minmax(0,1fr)] gap-1">
              <input
                type="text"
                aria-label={`Campo da condição ${idx + 1}`}
                value={rule.field}
                onChange={(e) =>
                  saveLogicConditions(
                    logicConditions.map((r, i) =>
                      i === idx ? { ...r, field: e.target.value } : r,
                    ),
                  )
                }
                placeholder="{{etapa.campo}}"
                className="h-8 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 font-mono text-[11px]"
              />
              <select
                aria-label={`Operador da condição ${idx + 1}`}
                value={rule.operator}
                onChange={(e) =>
                  saveLogicConditions(
                    logicConditions.map((r, i) =>
                      i === idx ? { ...r, operator: e.target.value } : r,
                    ),
                  )
                }
                className="h-8 rounded-[8px] border border-vt-border-control bg-vt-surface px-1 font-mono text-[11px]"
              >
                {LOGIC_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label={`Valor da condição ${idx + 1}`}
                value={rule.value}
                onChange={(e) =>
                  saveLogicConditions(
                    logicConditions.map((r, i) =>
                      i === idx ? { ...r, value: e.target.value } : r,
                    ),
                  )
                }
                placeholder="valor"
                className="h-8 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 font-mono text-[11px]"
              />
            </div>
          ))}
          <VtButton
            size="sm"
            variant="ghost"
            onClick={() =>
              saveLogicConditions([...logicConditions, { field: "", operator: "==", value: "" }])
            }
          >
            <Plus aria-hidden className="size-3.5" />
            Adicionar condição
          </VtButton>
        </div>
      )}
    </div>
  );
}
