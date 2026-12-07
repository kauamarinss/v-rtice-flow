import * as React from "react";

const MOBILE_BREAKPOINT = 768;
const COMPACT_FOOTER_BREAKPOINT = 640;

export type ShellBreakpoint = "mobile" | "compact" | "desktop";

export interface ViewportLayout {
  shellBreakpoint: ShellBreakpoint;
  /** < 1024px: sidebar em drawer lateral sobreposto, sem recuo fixo */
  isMobileShell: boolean;
  /** 1024px–1439px: sidebar recolhida (68px) por padrão, expandindo sobreposta */
  isCompactShell: boolean;
  /** >= 1440px: sidebar expandida (256px) por padrão, recolhível pelo usuário */
  isWideDesktop: boolean;
  /** < 1280px: inspetor do editor em drawer lateral sobreposto em vez de split redimensionável */
  isBelowEditorSplit: boolean;
  /** < 1024px: editor de fluxos ativa modo Lista acessível automaticamente */
  isBelowCanvasMin: boolean;
}

function readMatch(query: string): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(query).matches;
}

/**
 * Avalia os breakpoints estruturais do Shell e do Editor usando `max-width` media queries.
 * - `< 1024px` → `mobile` (sidebar em drawer, editor em Lista acessível)
 * - `1024px–1279px` → `compact` + `isBelowEditorSplit: true` (inspetor em drawer)
 * - `1280px–1439px` → `compact` + `isBelowEditorSplit: false` (painéis redimensionáveis)
 * - `>= 1440px` → `desktop` (sidebar expandida 256px + painéis redimensionáveis)
 */
export function useViewportLayout(): ViewportLayout {
  const [state, setState] = React.useState<{
    below1024: boolean;
    below1280: boolean;
    below1440: boolean;
  }>({
    below1024: false,
    below1280: false,
    below1440: false,
  });

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;

    const mq1024 = window.matchMedia("(max-width: 1023px)");
    const mq1280 = window.matchMedia("(max-width: 1279px)");
    const mq1440 = window.matchMedia("(max-width: 1439px)");

    const sync = () => {
      setState({
        below1024: mq1024.matches,
        below1280: mq1280.matches,
        below1440: mq1440.matches,
      });
    };

    sync();

    mq1024.addEventListener("change", sync);
    mq1280.addEventListener("change", sync);
    mq1440.addEventListener("change", sync);
    window.addEventListener("resize", sync);

    return () => {
      mq1024.removeEventListener("change", sync);
      mq1280.removeEventListener("change", sync);
      mq1440.removeEventListener("change", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  const shellBreakpoint: ShellBreakpoint = state.below1024
    ? "mobile"
    : state.below1440
      ? "compact"
      : "desktop";

  return {
    shellBreakpoint,
    isMobileShell: state.below1024,
    isCompactShell: !state.below1024 && state.below1440,
    isWideDesktop: !state.below1440,
    isBelowEditorSplit: state.below1280,
    isBelowCanvasMin: state.below1024,
  };
}

function evaluateBelow(breakpoint: number): boolean {
  if (typeof window === "undefined") return false;
  const query = `(max-width: ${breakpoint - 1}px)`;
  const mqMatch = readMatch(query);
  if (mqMatch) return true;
  return (
    typeof window.innerWidth === "number" && window.innerWidth > 0 && window.innerWidth < breakpoint
  );
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = React.useState<boolean>(() => evaluateBelow(MOBILE_BREAKPOINT));

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const query = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;
    const mql = typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
    const onChange = () => {
      setIsMobile(evaluateBelow(MOBILE_BREAKPOINT));
    };
    mql?.addEventListener("change", onChange);
    window.addEventListener("resize", onChange);
    onChange();
    return () => {
      mql?.removeEventListener("change", onChange);
      window.removeEventListener("resize", onChange);
    };
  }, []);

  return isMobile;
}

/** Retorna `true` quando a viewport é < 640 px (rodapé enxuto nas gavetas HITL). */
export function useIsCompactFooter(): boolean {
  const [isCompact, setIsCompact] = React.useState<boolean>(() =>
    evaluateBelow(COMPACT_FOOTER_BREAKPOINT),
  );

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const query = `(max-width: ${COMPACT_FOOTER_BREAKPOINT - 1}px)`;
    const mql = typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
    const onChange = () => {
      setIsCompact(evaluateBelow(COMPACT_FOOTER_BREAKPOINT));
    };
    mql?.addEventListener("change", onChange);
    window.addEventListener("resize", onChange);
    onChange();
    return () => {
      mql?.removeEventListener("change", onChange);
      window.removeEventListener("resize", onChange);
    };
  }, []);

  return isCompact;
}
