import { resolveTriggerEventFilterValue, resolveTriggerWebhookUrl } from "@/domain/nodeInspector";
import type { GraphNode } from "@/types/verticeApi";

export interface TriggerNodeSectionProps {
  node: GraphNode;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
}

export function TriggerNodeSection({ node, onUpdateNode }: TriggerNodeSectionProps) {
  return (
    <div className="space-y-2.5 rounded-inner-card border border-vt-info/25 bg-vt-info-bg/35 p-3">
      <p className="text-xs font-semibold text-vt-info">Configuração do Gatilho</p>
      {(node.subtype === "trigger_schedule" ||
        typeof node.config["cron_expression"] === "string") && (
        <div>
          <label
            htmlFor="inspector-trigger-cron"
            className="block text-[11px] font-semibold text-vt-graphite"
          >
            Expressão Cron / Horário
          </label>
          <input
            id="inspector-trigger-cron"
            type="text"
            value={String(node.config["cron_expression"] ?? "0 8 * * 1-5")}
            onChange={(e) =>
              onUpdateNode(node.id, (prev) => ({
                ...prev,
                config: { ...prev.config, cron_expression: e.target.value },
              }))
            }
            placeholder="0 8 * * 1-5"
            className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
          />
        </div>
      )}

      {(node.subtype === "trigger_webhook" ||
        typeof node.config["webhook_url_demo"] === "string") && (
        <div>
          <label
            htmlFor="inspector-trigger-webhook"
            className="block text-[11px] font-semibold text-vt-graphite"
          >
            URL demonstrativa de Webhook
          </label>
          <input
            id="inspector-trigger-webhook"
            type="text"
            value={resolveTriggerWebhookUrl(node)}
            onChange={(e) =>
              onUpdateNode(node.id, (prev) => ({
                ...prev,
                config: { ...prev.config, webhook_url_demo: e.target.value },
              }))
            }
            className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-[11px] text-vt-graphite"
          />
        </div>
      )}

      {node.subtype === "trigger_subworkflow" && (
        <div>
          <label
            htmlFor="inspector-trigger-subwf"
            className="block text-[11px] font-semibold text-vt-graphite"
          >
            Código do fluxo chamador
          </label>
          <input
            id="inspector-trigger-subwf"
            type="text"
            value={String(node.config["parent_workflow_code"] ?? "")}
            onChange={(e) =>
              onUpdateNode(node.id, (prev) => ({
                ...prev,
                config: { ...prev.config, parent_workflow_code: e.target.value },
              }))
            }
            placeholder="Ex.: AUTO-01"
            className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs text-vt-graphite"
          />
        </div>
      )}

      {node.subtype !== "trigger_schedule" &&
        node.subtype !== "trigger_webhook" &&
        node.subtype !== "trigger_subworkflow" && (
          <div>
            <label
              htmlFor="inspector-trigger-event"
              className="block text-[11px] font-semibold text-vt-graphite"
            >
              Evento / filtro monitorado
            </label>
            <input
              id="inspector-trigger-event"
              type="text"
              value={resolveTriggerEventFilterValue(node.config)}
              onChange={(e) =>
                onUpdateNode(node.id, (prev) => ({
                  ...prev,
                  config: { ...prev.config, event_topic: e.target.value },
                }))
              }
              placeholder="Ex.: nova_linha, INBOX/NFe, erp.invoice.received"
              className="mt-1 h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
            />
          </div>
        )}
    </div>
  );
}
