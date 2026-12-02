import type { ReactNode } from "react";
import { FlaskConical } from "lucide-react";
import { OpaqueSurface } from "@/components/vt/surfaces";
import { isMockMode } from "@/services/apiClient";

export interface AuthCardLayoutProps {
  title: string;
  subtitle: string;
  honestyNotice: string;
  children: ReactNode;
  footer?: ReactNode;
  testId?: string;
}

/**
 * Layout corporativo claro exclusivo para telas públicas de acesso (/login, /reset-password, /invite/:token).
 * Superfície central 100% opaca (#FFFFFF, raio 24px) sobre canvas #F5F5F3 com padrão geométrico sutil.
 */
export function AuthCardLayout({
  title,
  subtitle,
  honestyNotice,
  children,
  footer,
  testId,
}: AuthCardLayoutProps) {
  return (
    <div
      data-testid={testId}
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-vt-canvas px-4 py-10 text-vt-graphite"
    >
      {/* Padrão geométrico institucional sutil sobre #F5F5F3 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.32]"
        style={{
          backgroundImage: "url('/brand/pattern-geometry.svg')",
          backgroundRepeat: "repeat",
          backgroundSize: "420px 420px",
        }}
      />

      <div className="relative z-10 w-full max-w-[464px]">
        <OpaqueSurface
          variant="modal"
          className="border-vt-border-subtle bg-vt-surface p-6 sm:p-8"
        >
          {/* Logotipo institucional horizontal (NUNCA app-icon.svg) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <img
              src="/brand/vertice-horizontal-fundo-claro.svg"
              alt="Vértice"
              className="h-8 w-auto"
            />
            {isMockMode && (
              <span
                data-testid="auth-prototype-badge"
                className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning"
              >
                <FlaskConical aria-hidden className="size-3" />
                Modo Protótipo (Mocks Locais)
              </span>
            )}
          </div>

          <div className="mt-6">
            <h1 className="font-brand text-[26px] font-bold leading-tight tracking-h2 text-vt-graphite">
              {title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-vt-muted-text">{subtitle}</p>
          </div>

          <div className="mt-6">{children}</div>

          {/* Aviso explícito UI-HONESTY-01 */}
          <div
            data-testid="auth-honesty-notice"
            className="mt-6 rounded-inner-card border border-dashed border-vt-warning/60 bg-vt-warning-bg/55 px-3.5 py-3 text-xs leading-relaxed text-vt-graphite"
          >
            <p className="flex items-start gap-2">
              <FlaskConical aria-hidden className="mt-0.5 size-3.5 shrink-0 text-vt-warning" />
              <span>{honestyNotice}</span>
            </p>
          </div>

          {footer && (
            <div className="mt-5 border-t border-vt-border-subtle pt-4 text-center text-xs text-vt-muted-text">
              {footer}
            </div>
          )}
        </OpaqueSurface>
      </div>
    </div>
  );
}
