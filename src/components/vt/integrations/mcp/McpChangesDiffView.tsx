import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/vt/EmptyState";
import { useActiveOrgId } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { useIdempotencyKey } from "@/hooks/useIdempotencyKey";
import { formatDateTime } from "@/lib/format";
import { MCP_SUSPENSION_SCOPE_LABELS } from "@/lib/integrations";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, getPrototypeTools, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  ConnectorConnection,
  McpToolChangeKind,
  McpToolSchemaChange,
} from "@/types/verticeApi";

export interface McpChangesDiffViewProps {
  connection: ConnectorConnection;
}

export function McpChangesDiffView({ connection }: McpChangesDiffViewProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();

  const pendingChanges: McpToolSchemaChange[] = Object.values(
    connection.mcp_metadata?.tool_policies ?? {},
  )
    .map((p) => p.pending_change)
    .filter((ch): ch is McpToolSchemaChange => Boolean(ch));

  const checkChangesMutation = useMutation({
    mutationFn: () => getApiClient().checkMcpServerChanges(connection.id),
    onSuccess: async (updated) => {
      await qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      const count = Object.values(updated.mcp_metadata?.tool_policies ?? {}).filter((p) =>
        Boolean(p.pending_change),
      ).length;
      if (count > 0) {
        toast.warning(`${count} alteração(ões) pendente(s) detectada(s) neste servidor MCP.`);
      } else {
        toast.success("Nenhuma alteração remota detectada no servidor MCP.");
      }
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Falha ao verificar alterações MCP.");
    },
  });

  const simulateDriftMutation = useMutation({
    mutationFn: (drift: McpToolChangeKind) =>
      getPrototypeTools().simulateMcpDrift(connection.id, drift),
    onSuccess: async (_updated, drift) => {
      await qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      toast.warning(
        drift === "description_changed"
          ? "Alteração de descrição detectada: ferramenta suspensa para Agentes de IA (proteção contra tool poisoning)."
          : "Alteração de input_schema detectada: ferramenta suspensa para Fluxos e Agentes até aprovação.",
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Falha ao simular alteração MCP.");
    },
  });

  const { key: getApproveChangeIdempotencyKey, reset: resetApproveChangeIdempotencyKey } =
    useIdempotencyKey();
  const pendingApproveToolKeyRef = useRef<string | null>(null);

  useEffect(() => {
    resetApproveChangeIdempotencyKey();
    pendingApproveToolKeyRef.current = null;
  }, [connection.id, resetApproveChangeIdempotencyKey]);

  const approveChangeMutation = useMutation({
    mutationFn: (toolKey: string) => {
      if (
        pendingApproveToolKeyRef.current !== null &&
        pendingApproveToolKeyRef.current !== toolKey
      ) {
        resetApproveChangeIdempotencyKey();
      }
      pendingApproveToolKeyRef.current = toolKey;
      return getApiClient().approveMcpToolChange(connection.id, toolKey, {
        idempotency_key: getApproveChangeIdempotencyKey(),
      });
    },
    onSuccess: async (_updated, toolKey) => {
      resetApproveChangeIdempotencyKey();
      pendingApproveToolKeyRef.current = null;
      await qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      toast.success(`Alteração em "${toolKey}" aprovada e ferramenta reativada.`);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível aprovar alteração.");
    },
  });

  return (
    <div data-testid="mcp-changes-diff-view" className="space-y-4">
      {/* Barra de verificação / simulação de schema drift */}
      <OpaqueSurface variant="card" className="space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-brand text-sm font-bold text-vt-graphite">
              Monitoramento de integridade por <code className="font-mono">schema_hash</code>
            </h3>
            <p className="mt-0.5 text-xs text-vt-muted-text">
              Mudanças na descrição suspendem a ferramenta para <strong>Agentes de IA</strong>{" "}
              (defesa contra <em>tool poisoning</em>). Mudanças estruturais no{" "}
              <code className="font-mono">input_schema</code> suspendem para{" "}
              <strong>Fluxos e Agentes</strong> até nova aprovação.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isMockMode ? (
              <>
                <VtButton
                  size="sm"
                  variant="secondary"
                  data-testid="mcp-simulate-description-drift-btn"
                  disabled={simulateDriftMutation.isPending}
                  onClick={() => simulateDriftMutation.mutate("description_changed")}
                >
                  <RefreshCw aria-hidden className="size-3.5" />
                  Simular diff de descrição
                </VtButton>
                <VtButton
                  size="sm"
                  variant="secondary"
                  data-testid="mcp-simulate-schema-drift-btn"
                  disabled={simulateDriftMutation.isPending}
                  onClick={() => simulateDriftMutation.mutate("schema_changed")}
                >
                  <ShieldAlert aria-hidden className="size-3.5" />
                  Simular diff de schema_hash
                </VtButton>
              </>
            ) : (
              <VtButton
                size="sm"
                variant="secondary"
                data-testid="mcp-check-changes-btn"
                disabled={checkChangesMutation.isPending}
                onClick={() => checkChangesMutation.mutate()}
              >
                <RefreshCw aria-hidden className="size-3.5" />
                Verificar alterações agora
              </VtButton>
            )}
          </div>
        </div>

        {isMockMode && (
          <p className="inline-flex items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning">
            <FlaskConical aria-hidden className="size-3" />
            Modo Protótipo: simulação local de detecção de drift MCP
          </p>
        )}
      </OpaqueSurface>

      {pendingChanges.length === 0 ? (
        <OpaqueSurface>
          <EmptyState
            icon={ShieldCheck}
            title="Nenhuma alteração pendente detectada"
            description="Todos os hashes de schema e descrições das ferramentas deste servidor MCP correspondem à última versão aprovada."
          />
        </OpaqueSurface>
      ) : (
        <div className="space-y-4">
          {pendingChanges.map((change) => (
            <OpaqueSurface
              key={change.tool_key}
              variant="card"
              data-testid={`mcp-change-card-${change.tool_key}`}
              className="space-y-4 border-vt-danger/35"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-pill bg-vt-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-danger">
                      <AlertTriangle aria-hidden className="size-3" />
                      {change.kind === "description_changed"
                        ? "Diff de descrição · Risco de tool poisoning"
                        : "Diff estrutural · Mudança de schema_hash"}
                    </span>
                    <span className="rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning">
                      {MCP_SUSPENSION_SCOPE_LABELS[change.suspension_scope]}
                    </span>
                    <span className="vt-num text-[11px] text-vt-muted-text">
                      Detectado em {formatDateTime(change.detected_at)}
                    </span>
                  </div>
                  <h4 className="font-brand text-base font-bold text-vt-graphite">
                    {change.tool_label}{" "}
                    <code className="font-mono text-xs font-normal text-vt-muted-text">
                      ({change.tool_key})
                    </code>
                  </h4>
                  <p className="text-xs leading-relaxed text-vt-muted-text">{change.reason}</p>
                </div>

                <VtButton
                  variant="primary"
                  size="sm"
                  data-testid={`mcp-approve-change-btn-${change.tool_key}`}
                  disabled={approveChangeMutation.isPending}
                  onClick={() => approveChangeMutation.mutate(change.tool_key)}
                >
                  <CheckCircle2 aria-hidden className="size-3.5" />
                  Aprovar alteração e reativar
                </VtButton>
              </div>

              {/* Comparativo de hashes */}
              <div className="flex flex-wrap items-center gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2 text-xs">
                <span className="font-semibold text-vt-muted-text">schema_hash:</span>
                <code className="rounded bg-vt-surface px-2 py-0.5 font-mono text-vt-muted-text line-through">
                  {change.previous_schema_hash}
                </code>
                <span aria-hidden className="text-vt-muted-text">
                  →
                </span>
                <code className="rounded bg-vt-warning-bg px-2 py-0.5 font-mono font-semibold text-vt-warning">
                  {change.next_schema_hash}
                </code>
              </div>

              {/* Diff de descrição */}
              {change.previous_description !== change.next_description && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                      Descrição aprovada (anterior)
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-vt-graphite">
                      {change.previous_description}
                    </p>
                  </div>
                  <div className="rounded-inner-card border border-vt-danger/35 bg-vt-danger-bg/40 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-danger">
                      Nova descrição recebida do servidor
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-vt-graphite">
                      {change.next_description}
                    </p>
                  </div>
                </div>
              )}

              {/* Diff de input_schema */}
              {change.kind === "schema_changed" && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                      input_schema aprovado (anterior)
                    </p>
                    <pre className="max-h-44 overflow-auto font-mono text-[11px] text-vt-graphite">
                      {JSON.stringify(change.previous_input_schema, null, 2)}
                    </pre>
                  </div>
                  <div className="rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg/40 p-3">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-caps text-vt-warning">
                      Novo input_schema detectado
                    </p>
                    <pre className="max-h-44 overflow-auto font-mono text-[11px] text-vt-graphite">
                      {JSON.stringify(change.next_input_schema, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </OpaqueSurface>
          ))}
        </div>
      )}
    </div>
  );
}
