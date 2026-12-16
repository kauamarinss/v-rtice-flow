import { ShieldAlert } from "lucide-react";
import { OpaqueSurface } from "./surfaces";

export function MockProductionBlockedView() {
  return (
    <main
      data-testid="mock-production-blocked-view"
      className="flex min-h-screen items-center justify-center bg-vt-canvas px-4 py-10 text-vt-graphite"
    >
      <OpaqueSurface role="alert" className="w-full max-w-[540px] space-y-6 p-7 text-center sm:p-9">
        <div className="flex flex-col items-center gap-4">
          <img
            src="/brand/vertice-horizontal-fundo-claro.svg"
            alt="Vértice"
            className="h-7 w-auto"
          />
          <span className="flex size-12 items-center justify-center rounded-card bg-vt-danger-bg text-vt-danger">
            <ShieldAlert aria-hidden className="size-6" />
          </span>
        </div>

        <div className="space-y-3">
          <p className="font-mono text-xs font-semibold uppercase tracking-caps text-vt-danger">
            Configuração de ambiente obrigatória
          </p>
          <h1 className="font-brand text-2xl font-bold tracking-h2 text-vt-graphite">
            Modo de demonstração bloqueado em produção
          </h1>
          <p className="text-sm leading-relaxed text-vt-muted-text">
            Este build de produção está em modo de demonstração sem autorização. Configure{" "}
            <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-xs text-vt-graphite">
              VITE_USE_MOCK_API=false
            </code>{" "}
            com{" "}
            <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-xs text-vt-graphite">
              VITE_API_BASE_URL
            </code>
            , ou publique a demonstração com{" "}
            <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-xs text-vt-graphite">
              VITE_ALLOW_MOCK_IN_PRODUCTION=true
            </code>
            .
          </p>
        </div>
      </OpaqueSurface>
    </main>
  );
}
