import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  type FormEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import { VtButton } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";

export type VtModalSize = "sm" | "md" | "lg" | "xl";

const VT_MODAL_SIZE_CLASSES: Record<VtModalSize, string> = {
  sm: "w-[min(480px,calc(100vw-32px))]",
  md: "w-[min(560px,calc(100vw-32px))]",
  lg: "w-[min(640px,calc(100vw-32px))]",
  xl: "w-[min(760px,calc(100vw-32px))]",
};

export interface VtModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode | undefined;
  size?: VtModalSize | undefined;
  children?: ReactNode | undefined;
  footer?: ReactNode | undefined;
  initialFocusRef?: RefObject<HTMLElement | null> | undefined;
  testId?: string | undefined;
  headerIcon?: ReactNode | undefined;
  headerEyebrow?: ReactNode | undefined;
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
 * Modal corporativo 100% opaco (Design System v2.1.1) construído sobre Radix Dialog.
 * Centraliza scrim, animação, geometria concêntrica (`rounded-modal`), foco preso/devolvido,
 * fechamento por `Escape`/overlay e vinculação automática de `aria-labelledby`/`aria-describedby`.
 */
export function VtModal({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  children,
  footer,
  initialFocusRef,
  testId,
  headerIcon,
  headerEyebrow,
  headerSubtitle,
  headerExtra,
  closeAriaLabel = "Fechar modal",
  preventClose = false,
  onSubmit,
  noValidate,
  className,
  headerClassName,
  bodyClassName,
  footerClassName,
}: VtModalProps) {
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
  const isLargeHeader = size === "lg" || size === "xl";

  const handleOpenChange = (next: boolean) => {
    if (!next && preventClose) return;
    onOpenChange(next);
  };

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
            "vt-modal-panel vt-surface-opaque fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none",
            VT_MODAL_SIZE_CLASSES[size],
            className,
          )}
        >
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
                <Dialog.Title
                  className={cn(
                    "font-brand font-bold leading-snug text-vt-graphite",
                    isLargeHeader ? "text-[20px] tracking-h2" : "text-lg tracking-h3",
                    headerEyebrow && "mt-1",
                  )}
                >
                  {title}
                </Dialog.Title>
                {headerSubtitle}
                {hasDescription ? (
                  <Dialog.Description
                    className={cn(
                      "mt-1 leading-relaxed text-vt-muted-text",
                      isLargeHeader ? "text-sm" : "text-xs",
                    )}
                  >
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
                aria-label={closeAriaLabel}
              >
                <X className={isLargeHeader ? "size-5" : "size-4"} />
              </VtButton>
            </Dialog.Close>
          </div>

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
