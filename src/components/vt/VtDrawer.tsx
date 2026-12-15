import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  type FormEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import { DrawerResizeHandle, VtButton } from "@/components/vt/surfaces";
import type { ResizableDrawerState } from "@/hooks/useResizableDrawer";
import { cn } from "@/lib/utils";

export type VtDrawerSize = "sm" | "md" | "lg" | "xl";

const VT_DRAWER_SIZE_CLASSES: Record<VtDrawerSize, string> = {
  sm: "w-[min(480px,100vw)]",
  md: "w-[min(560px,100vw)]",
  lg: "w-[min(720px,100vw)]",
  xl: "w-[min(960px,100vw)]",
};

export interface VtDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode | undefined;
  size?: VtDrawerSize | undefined;
  /** Integração opcional com `useResizableDrawer` (largura controlada + alça esquerda). */
  resizable?: ResizableDrawerState | undefined;
  /** Quando `true`, posiciona o drawer flutuante com margem de 16px em desktop (`rounded-modal`). */
  floating?: boolean | undefined;
  /** Quando `true`, oculta o cabeçalho visual mantendo `Dialog.Title`/`Dialog.Description` via `sr-only`. */
  hideHeader?: boolean | undefined;
  children?: ReactNode | undefined;
  footer?: ReactNode | undefined;
  initialFocusRef?: RefObject<HTMLElement | null> | undefined;
  testId?: string | undefined;
  closeTestId?: string | undefined;
  footerTestId?: string | undefined;
  headerIcon?: ReactNode | undefined;
  headerEyebrow?: ReactNode | undefined;
  headerTitleExtra?: ReactNode | undefined;
  headerSubtitle?: ReactNode | undefined;
  headerExtra?: ReactNode | undefined;
  closeAriaLabel?: string | undefined;
  preventClose?: boolean | undefined;
  onSubmit?: FormEventHandler<HTMLFormElement> | undefined;
  noValidate?: boolean | undefined;
  className?: string | undefined;
  headerClassName?: string | undefined;
  bodyClassName?: string | undefined;
  footerClassName?: string | undefined;
}

/**
 * Drawer lateral direito 100% opaco (Design System v2.1.1) construído sobre Radix Dialog.
 * Suporta redimensionamento via `useResizableDrawer`, foco preso/devolvido,
 * fechamento por `Escape`/overlay e vinculação automática de `aria-labelledby`/`aria-describedby`.
 */
export function VtDrawer({
  open,
  onOpenChange,
  title,
  description,
  size = "lg",
  resizable,
  floating = false,
  hideHeader = false,
  children,
  footer,
  initialFocusRef,
  testId,
  closeTestId,
  footerTestId,
  headerIcon,
  headerEyebrow,
  headerTitleExtra,
  headerSubtitle,
  headerExtra,
  closeAriaLabel = "Fechar painel lateral",
  preventClose = false,
  onSubmit,
  noValidate,
  className,
  headerClassName,
  bodyClassName,
  footerClassName,
}: VtDrawerProps) {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      !contentRef.current?.contains(active)
    ) {
      returnFocusRef.current = active;
    }
  }, [open]);

  const hasDescription =
    description !== undefined &&
    description !== null &&
    description !== false &&
    description !== "";

  const handleOpenChange = (next: boolean) => {
    if (!next && preventClose) return;
    onOpenChange(next);
  };

  const canResize = Boolean(resizable?.canResize);
  const positionClass = floating
    ? resizable && !resizable.canResize
      ? "inset-0 w-full rounded-none border-0"
      : "bottom-4 right-4 top-4 rounded-modal border border-vt-border"
    : "inset-y-0 right-0 rounded-none border-y-0 border-r-0 border-l border-vt-border";

  const widthClass = resizable ? "w-full" : VT_DRAWER_SIZE_CLASSES[size];

  const hasBody = children !== undefined && children !== null && children !== false;

  const bodyAndFooter = (
    <>
      {hasBody ? (
        <div className={cn("flex-1 overflow-y-auto bg-vt-surface px-6 py-5", bodyClassName)}>
          {children}
        </div>
      ) : null}
      {footer ? (
        <div
          data-testid={footerTestId}
          className={cn(
            "flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4",
            footerClassName,
          )}
        >
          {footer}
        </div>
      ) : null}
    </>
  );

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          ref={contentRef}
          data-testid={testId}
          {...(!hasDescription ? { "aria-describedby": undefined } : {})}
          style={resizable?.drawerStyle}
          onOpenAutoFocus={(event) => {
            if (initialFocusRef?.current) {
              event.preventDefault();
              initialFocusRef.current.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            const target = returnFocusRef.current;
            returnFocusRef.current = null;
            if (target && target.isConnected) {
              event.preventDefault();
              target.focus();
            }
          }}
          onEscapeKeyDown={(event) => {
            if (preventClose) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (preventClose) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (preventClose) event.preventDefault();
          }}
          className={cn(
            "vt-drawer-panel vt-surface-opaque fixed z-50 flex flex-col overflow-hidden bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none",
            positionClass,
            widthClass,
            className,
          )}
        >
          {canResize && resizable ? (
            <DrawerResizeHandle
              handleProps={resizable.handleProps}
              isResizing={resizable.isResizing}
            />
          ) : null}

          {hideHeader ? (
            <>
              <Dialog.Title className="sr-only">{title}</Dialog.Title>
              {hasDescription ? (
                <Dialog.Description className="sr-only">{description}</Dialog.Description>
              ) : null}
            </>
          ) : (
            <div
              className={cn(
                "flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5",
                headerClassName,
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                {headerIcon}
                <div className="min-w-0">
                  {headerEyebrow}
                  {headerTitleExtra ? (
                    <div
                      className={cn("flex flex-wrap items-center gap-2", headerEyebrow && "mt-1")}
                    >
                      <Dialog.Title className="font-brand text-xl font-bold leading-snug tracking-h2 text-vt-graphite">
                        {title}
                      </Dialog.Title>
                      {headerTitleExtra}
                    </div>
                  ) : (
                    <Dialog.Title
                      className={cn(
                        "font-brand text-xl font-bold leading-snug tracking-h2 text-vt-graphite",
                        headerEyebrow && "mt-1",
                      )}
                    >
                      {title}
                    </Dialog.Title>
                  )}
                  {headerSubtitle}
                  {hasDescription ? (
                    <Dialog.Description className="mt-1 text-xs leading-relaxed text-vt-muted-text">
                      {description}
                    </Dialog.Description>
                  ) : null}
                </div>
              </div>
              <Dialog.Close asChild>
                <VtButton
                  size="icon"
                  variant="ghost"
                  disabled={preventClose}
                  data-testid={closeTestId}
                  aria-label={closeAriaLabel}
                >
                  <X className="size-5" />
                </VtButton>
              </Dialog.Close>
            </div>
          )}

          {headerExtra}

          {onSubmit ? (
            <form
              onSubmit={onSubmit}
              noValidate={noValidate}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              {bodyAndFooter}
            </form>
          ) : (
            bodyAndFooter
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
