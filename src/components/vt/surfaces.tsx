import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Slot } from "@radix-ui/react-slot";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/* OpaqueSurface — #FFFFFF 100% opaco para tabelas, formulários, KPIs, gráficos. */
export interface OpaqueSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "card" | "chart" | "table" | "modal";
  interactive?: boolean;
}

const surfaceVariant: Record<NonNullable<OpaqueSurfaceProps["variant"]>, string> = {
  card: "rounded-card p-5 sm:p-6 shadow-vt-xs",
  chart: "rounded-chart p-6 shadow-vt-xs",
  table: "rounded-card overflow-hidden shadow-vt-xs",
  modal: "rounded-modal p-6 shadow-vt-overlay",
};

export const OpaqueSurface = React.forwardRef<HTMLDivElement, OpaqueSurfaceProps>(
  ({ variant = "card", interactive = false, className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "vt-surface-opaque bg-vt-surface text-vt-graphite border border-vt-border-subtle",
        surfaceVariant[variant],
        interactive &&
          "transition-[transform,box-shadow,border-color] duration-200 ease-vt-fluid hover:-translate-y-px hover:shadow-vt-md hover:border-vt-border",
        className,
      )}
      {...props}
    />
  ),
);
OpaqueSurface.displayName = "OpaqueSurface";

/* GlassChrome — Liquid Glass restrito a nav, toolbar e popover. */
export interface GlassChromeProps extends React.HTMLAttributes<HTMLElement> {
  as?: "nav" | "header" | "aside" | "div";
  layer: "nav" | "toolbar" | "popover";
}

const glassLayer: Record<GlassChromeProps["layer"], string> = {
  nav: "vt-glass-nav",
  toolbar: "vt-glass-toolbar p-1",
  popover: "vt-glass-popover p-1.5",
};

export function GlassChrome({ as: Tag = "div", layer, className, ...props }: GlassChromeProps) {
  return <Tag className={cn("text-vt-graphite", glassLayer[layer], className)} {...props} />;
}

/* VtButton */
export interface VtButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md" | "icon";
  asChild?: boolean;
}

const btnVariant: Record<NonNullable<VtButtonProps["variant"]>, string> = {
  primary:
    "bg-vt-orange-deep text-vt-on-accent border border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(34,35,33,0.08)] hover:bg-vt-orange-hover active:bg-vt-orange-active",
  secondary:
    "bg-vt-surface text-vt-graphite border border-vt-border-control shadow-vt-xs hover:bg-vt-surface-hover",
  ghost: "bg-transparent text-vt-graphite border border-transparent hover:bg-vt-surface-hover",
  destructive:
    "bg-vt-danger text-vt-on-accent border border-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:opacity-95",
};
const btnSize: Record<NonNullable<VtButtonProps["size"]>, string> = {
  sm: "min-h-[34px] px-3 text-[13px] rounded-[10px]",
  md: "min-h-10 px-4 text-sm rounded-control",
  icon: "size-10 rounded-control",
};

export const VtButton = React.forwardRef<HTMLButtonElement | HTMLAnchorElement, VtButtonProps>(
  (
    { variant = "secondary", size = "md", asChild = false, className, type = "button", ...props },
    ref,
  ) => {
    const classes = cn(
      "inline-flex items-center justify-center gap-2 font-semibold select-none",
      "transition-[background-color,transform,box-shadow,opacity] duration-150 ease-vt-fluid",
      "active:scale-[0.985] motion-reduce:active:scale-100",
      "disabled:bg-vt-disabled-bg disabled:text-vt-disabled-text disabled:border-transparent disabled:shadow-none disabled:pointer-events-none",
      btnVariant[variant],
      btnSize[size],
      className,
    );

    if (asChild) {
      return (
        <Slot
          ref={ref as React.Ref<HTMLElement>}
          className={classes}
          {...(props as React.HTMLAttributes<HTMLElement>)}
        />
      );
    }

    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type={type}
        className={classes}
        {...props}
      />
    );
  },
);
VtButton.displayName = "VtButton";

/* GlassPopover — Liquid Glass restrito a menus flutuantes e filtros (16px raio, 4px padding, itens 12px). */
export const GlassPopoverRoot = PopoverPrimitive.Root;
export const GlassPopoverTrigger = PopoverPrimitive.Trigger;
export const GlassPopoverClose = PopoverPrimitive.Close;

export interface GlassPopoverProps {
  trigger: React.ReactNode;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  sideOffset?: number;
  className?: string;
  ariaLabel?: string;
}

export function GlassPopover({
  trigger,
  children,
  open,
  onOpenChange,
  align = "start",
  sideOffset = 8,
  className,
  ariaLabel,
}: GlassPopoverProps) {
  return (
    <PopoverPrimitive.Root
      {...(open !== undefined ? { open } : {})}
      {...(onOpenChange !== undefined ? { onOpenChange } : {})}
    >
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align={align}
          sideOffset={sideOffset}
          aria-label={ariaLabel}
          className={cn(
            "vt-glass-popover z-50 min-w-[220px] p-1 text-vt-graphite outline-none",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
            className,
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/* SegmentedControl — thumb branco 9px deslizante, setas do teclado. */
export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  ariaLabel?: string;
  title?: string;
  badge?: string | number;
  icon?: LucideIcon;
}
export interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  className?: string;
  /** Em viewports < 768 px, exibe botões `whitespace-nowrap shrink-0` em `flex-wrap` evitando quebra de palavras. */
  mobileWrap?: boolean;
}

export function SegmentedControl<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  className,
  mobileWrap = false,
}: SegmentedControlProps<T>) {
  const isMobile = useIsMobile();
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (activeIndex + 1) % options.length;
    if (e.key === "ArrowLeft") next = (activeIndex - 1 + options.length) % options.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = options.length - 1;
    if (next === null) return;
    e.preventDefault();
    const opt = options[next];
    if (!opt) return;
    onChange(opt.value);
    refs.current[next]?.focus();
  };

  if (mobileWrap && isMobile) {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className={cn("flex w-full flex-wrap items-center gap-1.5 select-none", className)}
      >
        {options.map((opt, i) => {
          const active = i === activeIndex;
          const Icon = opt.icon;
          return (
            <button
              key={opt.value}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="tab"
              type="button"
              aria-selected={active}
              aria-label={opt.ariaLabel}
              title={opt.title ?? opt.ariaLabel ?? opt.label}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(opt.value)}
              className={cn(
                "inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border px-3 py-1.5 text-xs leading-tight transition-colors duration-150",
                active
                  ? "border-vt-border bg-vt-surface font-semibold text-vt-graphite shadow-vt-xs"
                  : "border-vt-border-subtle bg-vt-surface-hover/80 font-medium text-vt-muted-text hover:text-vt-graphite",
              )}
            >
              {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
              <span>{opt.label}</span>
              {opt.badge !== undefined && (
                <span
                  className={cn(
                    "vt-num shrink-0 rounded-pill px-1.5 text-[11px]",
                    active
                      ? "bg-vt-orange-mist text-vt-orange-deep"
                      : "bg-vt-surface text-vt-muted-text",
                  )}
                >
                  {opt.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      className={cn(
        "relative inline-grid min-h-10 items-stretch bg-vt-surface-hover p-[3px] rounded-control border border-vt-border-subtle select-none",
        className,
      )}
    >
      <span
        aria-hidden="true"
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
        className="pointer-events-none absolute left-[3px] top-[3px] bottom-[3px] rounded-segment-thumb bg-vt-surface shadow-vt-sm border border-vt-border-subtle transition-transform duration-200 ease-vt-fluid"
      />
      {options.map((opt, i) => {
        const active = i === activeIndex;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            aria-selected={active}
            aria-label={opt.ariaLabel}
            title={opt.title ?? opt.ariaLabel ?? opt.label}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative z-10 inline-flex min-h-[32px] h-full min-w-0 items-center justify-center gap-1 px-2.5 py-1 text-center text-[12px] leading-tight sm:text-[13px] rounded-segment-thumb transition-colors duration-150",
              active
                ? "font-semibold text-vt-graphite"
                : "font-medium text-vt-muted-text hover:text-vt-graphite",
            )}
          >
            {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
            <span className="min-w-0 whitespace-normal break-words">{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={cn(
                  "vt-num shrink-0 px-1.5 rounded-pill text-[11px]",
                  active
                    ? "bg-vt-orange-mist text-vt-orange-deep"
                    : "bg-vt-surface text-vt-muted-text",
                )}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* VtSelect — controle de seleção padronizado com tokens --vt-* e seta Lucide. */
export interface VtSelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  size?: "sm" | "md";
  containerClassName?: string;
}

const selectSize: Record<NonNullable<VtSelectProps["size"]>, string> = {
  sm: "h-9 pl-3 pr-8 text-xs rounded-[10px]",
  md: "h-10 pl-3 pr-9 text-sm rounded-control",
};

export const VtSelect = React.forwardRef<HTMLSelectElement, VtSelectProps>(
  ({ size = "md", className, containerClassName, children, disabled, ...props }, ref) => (
    <div className={cn("relative inline-flex w-full items-center", containerClassName)}>
      <select
        ref={ref}
        disabled={disabled}
        className={cn(
          "w-full appearance-none border border-vt-border-control bg-vt-surface font-medium text-vt-graphite shadow-vt-xs transition-colors duration-150 ease-vt-fluid",
          "hover:border-vt-graphite/60 focus-visible:border-vt-focus",
          "disabled:cursor-not-allowed disabled:border-vt-border disabled:bg-vt-disabled-bg disabled:text-vt-disabled-text disabled:shadow-none",
          selectSize[size],
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute right-2.5 shrink-0 text-vt-muted-text",
          size === "sm" ? "size-3.5" : "size-4",
          disabled && "text-vt-disabled-text",
        )}
      />
    </div>
  ),
);
VtSelect.displayName = "VtSelect";

/* DrawerResizeHandle — alça invisível de 8px na borda esquerda de drawers laterais redimensionáveis. */
export interface DrawerResizeHandleProps {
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
  isResizing: boolean;
  className?: string;
}

export function DrawerResizeHandle({
  handleProps,
  isResizing,
  className,
}: DrawerResizeHandleProps) {
  return (
    <div
      {...handleProps}
      data-testid="drawer-resize-handle"
      data-resizing={isResizing ? "true" : "false"}
      title="Arraste para redimensionar · Duplo clique para restaurar largura padrão"
      className={cn(
        "group absolute inset-y-0 left-0 z-20 flex w-2 cursor-col-resize select-none touch-none items-center justify-center outline-none",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "h-12 w-1 rounded-full transition-colors duration-150",
          isResizing
            ? "bg-vt-orange-deep"
            : "bg-transparent group-hover:bg-vt-border-control/75 group-focus-visible:bg-vt-orange-deep",
        )}
      />
    </div>
  );
}
