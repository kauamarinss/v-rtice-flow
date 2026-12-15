import { useState } from "react";
import {
  formatCentsForInput,
  parseApprovalSlaHours,
  validateApprovalCeilingInput,
} from "@/domain/nodeInspector";
import { formatCentsBRL } from "@/lib/format";
import type { GraphNode } from "@/types/verticeApi";
import { getApprovalCeilingCents, getApprovalSlaHours } from "../graphUtils";

export interface ApprovalGovernanceSectionProps {
  node: GraphNode;
  onUpdateNode: (nodeId: string, updater: (prev: GraphNode) => GraphNode) => void;
}

export function ApprovalGovernanceSection({ node, onUpdateNode }: ApprovalGovernanceSectionProps) {
  const ceilingCents = getApprovalCeilingCents(node);
  const slaHours = getApprovalSlaHours(node);

  const [ceilingDraft, setCeilingDraft] = useState(() => formatCentsForInput(ceilingCents));
  const [ceilingError, setCeilingError] = useState<string | null>(null);

  const handleCeilingChange = (raw: string) => {
    setCeilingDraft(raw);
    const result = validateApprovalCeilingInput(raw);
    if (!result.ok) {
      setCeilingError(result.error);
      return;
    }
    setCeilingError(null);
    onUpdateNode(node.id, (prev) => ({
      ...prev,
      config: { ...prev.config, approval_ceiling_cents: result.cents },
    }));
  };

  return (
    <div className="space-y-3 rounded-inner-card border border-vt-warning/30 bg-vt-warning-bg/50 p-3.5">
      <p className="text-xs font-semibold text-vt-warning">Governança de alçada humana</p>
      <div>
        <label
          htmlFor="inspector-approval-ceiling"
          className="block text-xs font-semibold text-vt-graphite"
        >
          Teto de alçada (R$)
        </label>
        <input
          id="inspector-approval-ceiling"
          type="text"
          inputMode="decimal"
          value={ceilingDraft}
          onChange={(e) => handleCeilingChange(e.target.value)}
          placeholder="Ex.: 50000,00"
          className="vt-num mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        />
        {ceilingError ? (
          <p className="mt-1 text-[11px] font-medium text-vt-danger">{ceilingError}</p>
        ) : (
          <p className="vt-num mt-1 text-[11px] text-vt-muted-text">
            Valor exato salvo em centavos: {formatCentsBRL(ceilingCents)}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="inspector-approval-sla"
          className="block text-xs font-semibold text-vt-graphite"
        >
          SLA de aprovação (horas úteis)
        </label>
        <input
          id="inspector-approval-sla"
          type="number"
          min={1}
          max={720}
          value={slaHours ?? ""}
          onChange={(e) => {
            const nextSla = parseApprovalSlaHours(e.target.value);
            onUpdateNode(node.id, (prev) => ({
              ...prev,
              config: {
                ...prev.config,
                sla_hours: nextSla,
              },
            }));
          }}
          className="vt-num mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
        />
      </div>
    </div>
  );
}
