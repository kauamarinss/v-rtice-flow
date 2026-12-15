import { AlertTriangle, CheckCircle2, FlaskConical, Play } from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";
import type { NodeTestResult } from "@/types/verticeApi";

export interface InspectorTestTabProps {
  isPending: boolean;
  errorMessage: string | null;
  lastTestResult: NodeTestResult | null;
  onRunTest: () => void;
}

export function InspectorTestTab({
  isPending,
  errorMessage,
  lastTestResult,
  onRunTest,
}: InspectorTestTabProps) {
  return (
    <div data-testid="inspector-test-tab" className="space-y-3">
      <div className="rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg px-3 py-2 text-[11px] font-semibold text-vt-warning">
        <span className="inline-flex items-center gap-1.5">
          <FlaskConical aria-hidden className="size-3.5 shrink-0" />
          Teste local com dados demonstrativos — sem efeito em sistemas externos
        </span>
      </div>

      <VtButton
        variant="primary"
        size="sm"
        className="w-full"
        disabled={isPending}
        data-testid="run-node-demo-test"
        onClick={onRunTest}
      >
        <Play aria-hidden className="size-3.5" />
        {isPending ? "Simulando etapa…" : "Testar esta etapa (simulação)"}
      </VtButton>

      {errorMessage && (
        <p role="alert" className="rounded-inner-card bg-vt-danger-bg p-3 text-xs text-vt-danger">
          {errorMessage}
        </p>
      )}

      {lastTestResult && (
        <div data-testid="node-test-result" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 text-xs font-semibold",
                lastTestResult.status === "succeeded" ? "text-vt-success" : "text-vt-warning",
              )}
            >
              {lastTestResult.status === "succeeded" ? (
                <CheckCircle2 aria-hidden className="size-3.5" />
              ) : (
                <AlertTriangle aria-hidden className="size-3.5" />
              )}
              {lastTestResult.status === "succeeded"
                ? "Simulação concluída"
                : "Concluída com avisos"}
            </span>
            <span className="vt-num font-mono text-[11px] text-vt-muted-text">
              {lastTestResult.duration_ms} ms (simulado)
            </span>
          </div>

          {lastTestResult.warnings.length > 0 && (
            <ul className="space-y-1 rounded-inner-card border border-vt-warning/30 bg-vt-warning-bg/60 p-2.5 text-[11px] text-vt-warning">
              {lastTestResult.warnings.map((w, i) => (
                <li key={i}>• {w}</li>
              ))}
            </ul>
          )}

          <div>
            <p className="mb-1 text-[11px] font-semibold text-vt-muted-text">
              Entrada resolvida (JSON)
            </p>
            <pre
              data-testid="node-test-input-json"
              className="max-h-[140px] overflow-auto rounded-[10px] border border-vt-border bg-vt-surface-subtle p-2.5 font-mono text-[11px] leading-relaxed text-vt-graphite"
            >
              {JSON.stringify(lastTestResult.resolved_input, null, 2)}
            </pre>
          </div>

          <div>
            <p className="mb-1 text-[11px] font-semibold text-vt-muted-text">
              Saída simulada (JSON)
            </p>
            <pre
              data-testid="node-test-output-json"
              className="max-h-[180px] overflow-auto rounded-[10px] border border-vt-border bg-vt-surface-subtle p-2.5 font-mono text-[11px] leading-relaxed text-vt-graphite"
            >
              {JSON.stringify(lastTestResult.output_payload, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
