import * as React from "react";
import { useIsMobile } from "@/hooks/use-mobile";

export interface UseResizableDrawerOptions {
  /** Largura inicial padrão em pixels (preserva o layout atual do drawer). */
  defaultWidth: number;
  /** Largura mínima em pixels (420px padrão, ou 480px para drawers com tabela). */
  minWidth?: number;
  /** Largura máxima absoluta em pixels (teto 1280px, também limitado a 92vw). */
  maxWidth?: number;
  /** Margem horizontal adicional quando o drawer é flutuante (ex.: 32px para right-4). */
  viewportPadding?: number;
  /** Permite desabilitar o redimensionamento programaticamente. */
  enabled?: boolean;
}

export interface ResizableDrawerState {
  /** Largura atual em pixels (respeitando minWidth e teto dinâmico de 92vw / maxWidth). */
  width: number;
  /** Largura mínima configurada em pixels. */
  minWidth: number;
  /** Largura máxima efetiva em pixels para o viewport atual. */
  effectiveMaxWidth: number;
  /** Indica se o usuário está arrastando a alça neste momento. */
  isResizing: boolean;
  /** Verdadeiro apenas em viewports >= 768px quando habilitado. */
  canResize: boolean;
  /** Estilos inline prontos para aplicar ao container do drawer (undefined no mobile). */
  drawerStyle: React.CSSProperties | undefined;
  /** Props completas e acessíveis (`role="separator"`, `aria-orientation="vertical"`) para a alça esquerda. */
  handleProps: {
    role: "separator";
    "aria-orientation": "vertical";
    "aria-label": string;
    "aria-valuenow": number;
    "aria-valuemin": number;
    "aria-valuemax": number;
    tabIndex: number;
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
    onDoubleClick: () => void;
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  };
  /** Restaura a largura padrão do drawer. */
  resetWidth: () => void;
}

function computeEffectiveMax(minWidth: number, maxWidth: number, viewportPadding: number): number {
  const vw =
    typeof window !== "undefined" && window.innerWidth > 0 ? window.innerWidth : 1440;
  const vwCap = Math.floor(vw * 0.92);
  const paddedCap = viewportPadding > 0 ? vw - viewportPadding : vwCap;
  const cap = Math.min(maxWidth, vwCap, paddedCap);
  return Math.max(minWidth, cap);
}

/**
 * Hook reutilizável para drawers laterais direitos redimensionáveis via Pointer Events:
 * - Limite mínimo seguro (`420px` ou `480px`), teto `min(92vw, 1280px)`.
 * - `user-select: none` durante o arraste.
 * - Duplo clique restaura `defaultWidth`.
 * - Desabilitado automaticamente em mobile (`< 768px`), mantendo `width: 100%`.
 */
export function useResizableDrawer({
  defaultWidth,
  minWidth = 420,
  maxWidth = 1280,
  viewportPadding = 0,
  enabled = true,
}: UseResizableDrawerOptions): ResizableDrawerState {
  const isMobile = useIsMobile();
  const canResize = enabled && !isMobile;

  const [rawWidth, setRawWidth] = React.useState<number>(defaultWidth);
  const [isResizing, setIsResizing] = React.useState(false);
  const [effectiveMaxWidth, setEffectiveMaxWidth] = React.useState<number>(() =>
    computeEffectiveMax(minWidth, maxWidth, viewportPadding),
  );

  // Sincroniza quando o drawer muda de defaultWidth (ex.: reuso de componente)
  React.useEffect(() => {
    setRawWidth(defaultWidth);
  }, [defaultWidth]);

  // Atualiza teto dinâmico (92vw) em redimensionamento da janela
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const syncMax = () => {
      setEffectiveMaxWidth(computeEffectiveMax(minWidth, maxWidth, viewportPadding));
    };
    syncMax();
    window.addEventListener("resize", syncMax);
    return () => window.removeEventListener("resize", syncMax);
  }, [minWidth, maxWidth, viewportPadding]);

  const clamp = React.useCallback(
    (candidate: number): number => {
      const cap = computeEffectiveMax(minWidth, maxWidth, viewportPadding);
      return Math.round(Math.min(cap, Math.max(minWidth, candidate)));
    },
    [minWidth, maxWidth, viewportPadding],
  );

  const width = React.useMemo(
    () => Math.round(Math.min(effectiveMaxWidth, Math.max(minWidth, rawWidth))),
    [rawWidth, minWidth, effectiveMaxWidth],
  );

  const resetWidth = React.useCallback(() => {
    setRawWidth(defaultWidth);
  }, [defaultWidth]);

  const dragCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const handlePointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!canResize) return;
      if (typeof e.button === "number" && e.button !== 0) return;

      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startWidth = clamp(rawWidth);

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";
      setIsResizing(true);

      const onPointerMove = (moveEv: PointerEvent) => {
        if (typeof moveEv.clientX !== "number" || Number.isNaN(moveEv.clientX)) return;
        const delta = startX - moveEv.clientX;
        setRawWidth(clamp(startWidth + delta));
      };

      const finish = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", finish);
        window.removeEventListener("pointercancel", finish);
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        setIsResizing(false);
        dragCleanupRef.current = null;
      };

      dragCleanupRef.current = finish;
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", finish);
      window.addEventListener("pointercancel", finish);
    },
    [canResize, clamp, rawWidth],
  );

  const handleKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!canResize) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setRawWidth((prev) => clamp(prev + 24));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setRawWidth((prev) => clamp(prev - 24));
      } else if (e.key === "Home") {
        e.preventDefault();
        resetWidth();
      }
    },
    [canResize, clamp, resetWidth],
  );

  const drawerStyle: React.CSSProperties | undefined = canResize
    ? {
        width: `${width}px`,
        maxWidth:
          viewportPadding > 0
            ? `min(92vw, calc(100vw - ${viewportPadding}px))`
            : "92vw",
      }
    : undefined;

  return {
    width,
    minWidth,
    effectiveMaxWidth,
    isResizing,
    canResize,
    drawerStyle,
    handleProps: {
      role: "separator",
      "aria-orientation": "vertical",
      "aria-label": "Redimensionar painel lateral (duplo clique para restaurar largura padrão)",
      "aria-valuenow": width,
      "aria-valuemin": minWidth,
      "aria-valuemax": effectiveMaxWidth,
      tabIndex: 0,
      onPointerDown: handlePointerDown,
      onDoubleClick: resetWidth,
      onKeyDown: handleKeyDown,
    },
    resetWidth,
  };
}
