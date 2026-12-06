import { AlertTriangle, CheckCircle2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  MCP_INPUT_REQUIRED_LABELS,
  MCP_PERMISSION_MODE_LABELS,
  MCP_SUSPENSION_SCOPE_LABELS,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import type {
  McpInputRequiredBehavior,
  McpToolPermissionMode,
  McpToolPolicy,
} from "@/types/verticeApi";

export interface McpToolPolicyRowItem {
  key: string;
  label: string;
  description: string;
  schema_hash: string;
  policy: McpToolPolicy;
}

export interface McpToolsPolicyTableProps {
  tools: readonly McpToolPolicyRowItem[];
  onChangePolicy: (toolKey: string, next: McpToolPolicy) => void;
  /** Ambiente da conexão (destaca bloqueio físico em Modo Sombra para escrita). */
  environment?: "production" | "shadow" | "draft";
  readOnly?: boolean;
}

const PERMISSION_OPTIONS: readonly McpToolPermissionMode[] = [
  "read_only",
  "propose_with_approval",
  "execute_governed",
];

const INPUT_REQUIRED_OPTIONS: readonly McpInputRequiredBehavior[] = [
  "create_human_pending",
  "fail_step",
];

export function McpToolsPolicyTable({
  tools,
  onChangePolicy,
  environment = "shadow",
  readOnly = false,
}: McpToolsPolicyTableProps) {
  const handleToggleEnabled = (item: McpToolPolicyRowItem, nextEnabled: boolean) => {
    const isWrite =
      item.policy.confirmed_risk_profile.writes_external ||
      item.policy.confirmed_risk_profile.destructive;
    // Fail-closed: bloqueia ativação de escrita sem confirmação explícita do risco
    if (nextEnabled && isWrite && !item.policy.risk_confirmed_by_admin) {
      return;
    }
    onChangePolicy(item.key, {
      ...item.policy,
      enabled: nextEnabled,
      permission_mode:
        nextEnabled && isWrite && item.policy.permission_mode === "read_only"
          ? "propose_with_approval"
          : item.policy.permission_mode,
    });
  };

  const handleConfirmRisk = (item: McpToolPolicyRowItem, confirmed: boolean) => {
    const isWrite =
      item.policy.confirmed_risk_profile.writes_external ||
      item.policy.confirmed_risk_profile.destructive;
    onChangePolicy(item.key, {
      ...item.policy,
      risk_confirmed_by_admin: confirmed,
      confirmed_risk_profile: {
        ...item.policy.confirmed_risk_profile,
        declared_by: confirmed ? "org_override" : "provider",
      },
      // Fail-closed: ao revogar confirmação de uma escrita, desativa automaticamente
      enabled: !confirmed && isWrite ? false : item.policy.enabled,
    });
  };

  return (
    <div
      data-testid="mcp-tools-policy-table"
      className="overflow-hidden rounded-inner-card border border-vt-border-subtle bg-vt-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vt-border-subtle bg-vt-surface-subtle px-4 py-2.5 text-xs text-vt-muted-text">
        <span className="font-semibold text-vt-graphite">
          Política de governança por ferramenta ({tools.length})
        </span>
        <span className="inline-flex items-center gap-1 text-[11px]">
          <Lock aria-hidden className="size-3 text-vt-warning" />
          Regra fail-closed: escritas exigem confirmação explícita e ficam bloqueadas em Modo sombra
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-xs">
          <thead className="bg-vt-surface-subtle text-left text-[11px] uppercase tracking-caps text-vt-muted-text">
            <tr className="border-b border-vt-border-subtle">
              <th className="w-16 px-3 py-2.5 font-semibold">Ativa</th>
              <th className="px-3 py-2.5 font-semibold">Ferramenta &amp; Schema Hash</th>
              <th className="px-3 py-2.5 font-semibold">Risco &amp; Confirmação</th>
              <th className="px-3 py-2.5 font-semibold">Modo de permissão</th>
              <th className="px-3 py-2.5 font-semibold">Em input_required</th>
              <th className="w-28 px-3 py-2.5 text-right font-semibold">Máx. / exec.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
            {tools.map((item) => {
              const { policy } = item;
              const isDestructive = policy.confirmed_risk_profile.destructive;
              const isWrite = policy.confirmed_risk_profile.writes_external || isDestructive;
              const needsFailClosedConfirm = isWrite && !policy.risk_confirmed_by_admin;
              const isSuspended = policy.suspension_scope !== "none";
              const isProviderHintOnly =
                policy.confirmed_risk_profile.declared_by === "provider" &&
                !policy.risk_confirmed_by_admin;

              return (
                <tr
                  key={item.key}
                  data-testid={`mcp-tool-row-${item.key}`}
                  className={cn(
                    "align-top transition-colors",
                    isSuspended
                      ? "bg-vt-danger-bg/25"
                      : !policy.enabled
                        ? "bg-vt-surface-subtle/50"
                        : "bg-vt-surface hover:bg-vt-surface-subtle/40",
                  )}
                >
                  {/* Toggle ativar/desativar */}
                  <td className="px-3 py-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        data-testid={`mcp-tool-toggle-${item.key}`}
                        aria-label={`Ativar ferramenta ${item.label}`}
                        checked={policy.enabled}
                        disabled={readOnly || needsFailClosedConfirm}
                        onChange={(ev) => handleToggleEnabled(item, ev.target.checked)}
                        className="size-4 cursor-pointer rounded border-vt-border-control accent-vt-orange-deep disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </label>
                  </td>

                  {/* Nome, descrição e schema_hash */}
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-vt-graphite">{item.label}</span>
                      <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-vt-muted-text">
                        {item.key}
                      </code>
                    </div>
                    <p className="mt-1 line-clamp-2 max-w-[300px] text-[11px] leading-relaxed text-vt-muted-text">
                      {item.description}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2 py-0.5 font-mono text-[10px] text-vt-muted-text">
                        {item.schema_hash}
                      </span>
                      {isSuspended && (
                        <span
                          data-testid={`mcp-tool-suspended-badge-${item.key}`}
                          className="inline-flex items-center gap-1 rounded-pill bg-vt-danger-bg px-2 py-0.5 text-[10px] font-semibold text-vt-danger"
                        >
                          <ShieldAlert aria-hidden className="size-2.5" />
                          Revisão pendente · {MCP_SUSPENSION_SCOPE_LABELS[policy.suspension_scope]}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Perfil de risco + Dica do servidor + Confirmação fail-closed */}
                  <td className="px-3 py-3">
                    <div className="flex flex-col items-start gap-1.5">
                      {isDestructive ? (
                        <span className="inline-flex items-center gap-1 rounded-pill bg-vt-danger-bg px-2 py-0.5 text-[10px] font-semibold text-vt-danger">
                          <AlertTriangle aria-hidden className="size-2.5" />
                          Destrutiva
                        </span>
                      ) : isWrite ? (
                        <span className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                          <AlertTriangle aria-hidden className="size-2.5" />
                          Escrita governada
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-pill bg-vt-success-bg px-2 py-0.5 text-[10px] font-semibold text-vt-success">
                          <ShieldCheck aria-hidden className="size-2.5" />
                          Somente leitura
                        </span>
                      )}

                      {isProviderHintOnly && (
                        <span
                          data-testid={`mcp-provider-hint-badge-${item.key}`}
                          className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg/70 px-2 py-0.5 text-[10px] font-semibold text-vt-warning"
                        >
                          Dica do servidor (confirmar)
                        </span>
                      )}

                      {isWrite && !readOnly && (
                        <label className="mt-0.5 inline-flex cursor-pointer items-start gap-1.5 text-[11px] text-vt-graphite">
                          <input
                            type="checkbox"
                            data-testid={`mcp-confirm-risk-${item.key}`}
                            checked={policy.risk_confirmed_by_admin}
                            onChange={(ev) => handleConfirmRisk(item, ev.target.checked)}
                            className="mt-0.5 size-3.5 rounded border-vt-border-control accent-vt-orange-deep"
                          />
                          <span className="leading-snug">
                            Confirmar escrita (fail-closed)
                          </span>
                        </label>
                      )}

                      {isWrite && policy.risk_confirmed_by_admin && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-vt-success">
                          <CheckCircle2 aria-hidden className="size-3" />
                          {environment === "shadow"
                            ? "Confirmada · bloqueada em Modo sombra"
                            : "Risco confirmado"}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Modo de permissão */}
                  <td className="px-3 py-3">
                    <select
                      aria-label={`Modo de permissão de ${item.label}`}
                      data-testid={`mcp-permission-select-${item.key}`}
                      disabled={readOnly}
                      value={policy.permission_mode}
                      onChange={(ev) =>
                        onChangePolicy(item.key, {
                          ...policy,
                          permission_mode: ev.target.value as McpToolPermissionMode,
                        })
                      }
                      className="h-8 w-full min-w-[148px] rounded-[8px] border border-vt-border-control bg-vt-surface px-2 text-xs text-vt-graphite disabled:bg-vt-disabled-bg"
                    >
                      {PERMISSION_OPTIONS.map((mode) => (
                        <option
                          key={mode}
                          value={mode}
                          disabled={isWrite && mode === "read_only"}
                        >
                          {MCP_PERMISSION_MODE_LABELS[mode]}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* Comportamento em input_required */}
                  <td className="px-3 py-3">
                    <select
                      aria-label={`Comportamento em input_required de ${item.label}`}
                      data-testid={`mcp-input-required-select-${item.key}`}
                      disabled={readOnly}
                      value={policy.on_input_required}
                      onChange={(ev) =>
                        onChangePolicy(item.key, {
                          ...policy,
                          on_input_required: ev.target.value as McpInputRequiredBehavior,
                        })
                      }
                      className="h-8 w-full min-w-[152px] rounded-[8px] border border-vt-border-control bg-vt-surface px-2 text-xs text-vt-graphite disabled:bg-vt-disabled-bg"
                    >
                      {INPUT_REQUIRED_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {MCP_INPUT_REQUIRED_LABELS[opt]}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* Teto max_calls_per_run */}
                  <td className="px-3 py-3 text-right">
                    <input
                      type="number"
                      min={1}
                      max={500}
                      step={1}
                      aria-label={`Máximo de chamadas por execução de ${item.label}`}
                      data-testid={`mcp-max-calls-input-${item.key}`}
                      disabled={readOnly}
                      value={policy.max_calls_per_run}
                      onChange={(ev) => {
                        const parsed = Number.parseInt(ev.target.value, 10);
                        onChangePolicy(item.key, {
                          ...policy,
                          max_calls_per_run:
                            Number.isInteger(parsed) && parsed >= 1
                              ? Math.min(500, parsed)
                              : 1,
                        });
                      }}
                      className="vt-num h-8 w-20 rounded-[8px] border border-vt-border-control bg-vt-surface px-2 text-right font-mono text-xs text-vt-graphite disabled:bg-vt-disabled-bg"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
