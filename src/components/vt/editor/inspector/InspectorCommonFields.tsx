import { ShieldAlert } from "lucide-react";
import { VtSelect } from "@/components/vt/surfaces";
import { buildFailureModeConfigPatch } from "@/domain/nodeInspector";
import type { GraphNode, NodeKind } from "@/types/verticeApi";
import {
  FAILURE_MODE_OPTIONS,
  NODE_KIND_META,
  NODE_KIND_ORDER,
  getFailureMode,
  getNodeConnector,
  type FailureMode,
} from "../graphUtils";

export interface InspectorCommonFieldProps {
  node: GraphNode;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
}

export function InspectorNodeIdentityFields({ node, onUpdateNode }: InspectorCommonFieldProps) {
  return (
    <>
      <div>
        <label
          htmlFor="inspector-node-label"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Nome da etapa
        </label>
        <input
          id="inspector-node-label"
          type="text"
          value={node.label}
          onChange={(e) =>
            onUpdateNode(node.id, (prev) => ({
              ...prev,
              label: e.target.value,
            }))
          }
          className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        />
      </div>

      <div>
        <label
          htmlFor="inspector-node-kind"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Classificação da etapa
        </label>
        <VtSelect
          id="inspector-node-kind"
          value={node.kind}
          onChange={(e) =>
            onUpdateNode(node.id, (prev) => ({
              ...prev,
              kind: e.target.value as NodeKind,
            }))
          }
          containerClassName="mt-1.5"
        >
          {NODE_KIND_ORDER.map((k) => (
            <option key={k} value={k}>
              {NODE_KIND_META[k].label}
            </option>
          ))}
        </VtSelect>
      </div>
    </>
  );
}

export function InspectorNodeFooterFields({ node, onUpdateNode }: InspectorCommonFieldProps) {
  const failureMode = getFailureMode(node);
  const connector = getNodeConnector(node);

  const handleFailureModeChange = (nextMode: FailureMode) => {
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: buildFailureModeConfigPatch(prev.config, nextMode),
    }));
  };

  return (
    <>
      <div>
        <label
          htmlFor="inspector-node-desc"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Descrição / regra de negócio
        </label>
        <textarea
          id="inspector-node-desc"
          rows={2}
          value={node.description ?? ""}
          onChange={(e) =>
            onUpdateNode(node.id, (prev) => ({
              ...prev,
              description: e.target.value,
            }))
          }
          placeholder="Descreva a tolerância, política fiscal ou instrução operacional desta etapa…"
          className="mt-1.5 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
        />
      </div>

      <div>
        <label
          htmlFor="inspector-node-connector"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Sistema conectado / conector
        </label>
        <input
          id="inspector-node-connector"
          type="text"
          value={connector}
          onChange={(e) =>
            onUpdateNode(node.id, (prev) => ({
              ...prev,
              config: {
                ...prev.config,
                connector: e.target.value,
              },
            }))
          }
          placeholder="Ex.: SAP S/4HANA · MM, WMS, SEFAZ…"
          className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
        />
      </div>

      <div>
        <label
          htmlFor="inspector-node-failure"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Tratamento de falha / quarentena
        </label>
        <VtSelect
          id="inspector-node-failure"
          value={failureMode}
          onChange={(e) => handleFailureModeChange(e.target.value as FailureMode)}
          containerClassName="mt-1.5"
        >
          {FAILURE_MODE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </VtSelect>
        {failureMode === "quarantine" && (
          <p className="mt-1.5 flex items-start gap-1.5 rounded-[10px] border border-dashed border-vt-reconciliation/40 bg-vt-reconciliation-bg px-2.5 py-2 text-[11px] leading-relaxed text-vt-reconciliation">
            <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Registros com erro são encaminhados à porta{" "}
            <code className="font-mono font-semibold">quarantined</code> sem travar os itens válidos
            do lote.
          </p>
        )}
      </div>
    </>
  );
}
