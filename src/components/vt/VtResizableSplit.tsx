import type { ReactNode } from "react";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  type LayoutStorage,
} from "react-resizable-panels";
import { useViewportLayout } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const SAFE_LAYOUT_STORAGE: LayoutStorage = {
  getItem(key: string) {
    try {
      return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string) {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(key, value);
      }
    } catch {
      /* ignore storage errors */
    }
  },
};

export function VtResizeSeparator({
  id,
  ariaLabel = "Redimensionar painéis",
  className,
}: {
  id?: string;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <Separator
      id={id}
      aria-label={ariaLabel}
      className={cn(
        "group relative flex w-3 shrink-0 cursor-col-resize items-center justify-center outline-none focus-visible:ring-0",
        className,
      )}
    >
      <span
        aria-hidden
        className="h-12 w-[3px] rounded-full bg-vt-border/80 transition-[background-color,height,width] duration-150 ease-vt-fluid group-hover:h-20 group-hover:w-1 group-hover:bg-vt-orange-deep/65 group-focus-visible:h-20 group-focus-visible:w-1 group-focus-visible:bg-vt-orange-deep"
      />
    </Separator>
  );
}

export interface VtResizableSplitProps {
  storageId: string;
  left: ReactNode;
  right: ReactNode;
  leftId?: string;
  rightId?: string;
  defaultLeftSize?: string;
  defaultRightSize?: string;
  minLeftSize?: string;
  minRightSize?: string;
  maxRightSize?: string;
  /** Quando true, usa altura total (`h-full overflow-hidden`) — ideal para o Editor de Fluxos. */
  fullHeight?: boolean;
  className?: string;
  leftClassName?: string;
  rightClassName?: string;
}

export function VtResizableSplit({
  storageId,
  left,
  right,
  leftId = "primary",
  rightId = "secondary",
  defaultLeftSize = "66%",
  defaultRightSize = "34%",
  minLeftSize = "44%",
  minRightSize = "24%",
  maxRightSize = "52%",
  fullHeight = false,
  className,
  leftClassName,
  rightClassName,
}: VtResizableSplitProps) {
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: storageId,
    panelIds: [leftId, rightId],
    storage: SAFE_LAYOUT_STORAGE,
    onlySaveAfterUserInteractions: true,
  });

  const panelStyle = fullHeight
    ? { overflow: "hidden" as const, height: "100%" }
    : { overflow: "visible" as const, maxHeight: "none" };

  return (
    <Group
      id={storageId}
      orientation="horizontal"
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
      data-testid={`resizable-split-${storageId}`}
      className={cn(
        "flex w-full",
        fullHeight ? "h-full min-h-0" : "items-start",
        className,
      )}
    >
      <Panel
        id={leftId}
        defaultSize={defaultLeftSize}
        minSize={minLeftSize}
        style={panelStyle}
        className={cn(fullHeight ? "flex h-full min-h-0 flex-col" : "min-w-0", leftClassName)}
      >
        {left}
      </Panel>

      <VtResizeSeparator
        id={`${storageId}-sep`}
        className={fullHeight ? "my-1" : "self-stretch"}
      />

      <Panel
        id={rightId}
        defaultSize={defaultRightSize}
        minSize={minRightSize}
        maxSize={maxRightSize}
        style={panelStyle}
        className={cn(fullHeight ? "flex h-full min-h-0 flex-col" : "min-w-0", rightClassName)}
      >
        {right}
      </Panel>
    </Group>
  );
}

export function VtResponsiveSplit({
  stackGapClass = "gap-5",
  ...props
}: VtResizableSplitProps & { stackGapClass?: string }) {
  const { isBelowEditorSplit } = useViewportLayout();
  if (isBelowEditorSplit) {
    return (
      <div className={cn("grid grid-cols-1 items-start", stackGapClass, props.className)}>
        {props.left}
        {props.right}
      </div>
    );
  }
  return <VtResizableSplit {...props} />;
}

export { SAFE_LAYOUT_STORAGE };
