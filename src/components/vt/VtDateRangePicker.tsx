import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Calendar, Check, ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { VtButton } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";
import {
  createPresetDateRange,
  formatDateRangeTriggerLabel,
  parseIsoLocalDate,
  type DateRangePreset,
  type VtDateRangeValue,
} from "./dateRange";

export type { DateRangePreset, VtDateRangeValue };

const PRESET_OPTIONS: ReadonlyArray<{
  id: Exclude<DateRangePreset, "custom" | "all">;
  label: string;
}> = [
  { id: "today", label: "Hoje" },
  { id: "7d", label: "Últimos 7 dias" },
  { id: "30d", label: "Últimos 30 dias" },
  { id: "this_month", label: "Este mês" },
];

const ALL_PERIOD_OPTION = { id: "all", label: "Todo o período" } as const;

export interface VtDateRangePickerProps {
  value: VtDateRangeValue;
  onChange: (next: VtDateRangeValue) => void;
  ariaLabel?: string;
  className?: string;
  referenceDate?: Date;
  /** Exibe o atalho rápido "Todo o período" (desativado por padrão em `/inbox`). */
  allowAllPeriod?: boolean;
  /** Altura visual padronizada do gatilho (`md` = `h-10`, `sm` = `h-9`). */
  size?: "sm" | "md";
  align?: "start" | "center" | "end";
}

export function VtDateRangePicker({
  value,
  onChange,
  ariaLabel = "Selecionar período",
  className,
  referenceDate,
  allowAllPeriod = false,
  size = "md",
  align = "end",
}: VtDateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(value.startDate);
  const [draftEnd, setDraftEnd] = useState(value.endDate);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (value.startDate && value.endDate) {
      setDraftStart(value.startDate);
      setDraftEnd(value.endDate);
    } else {
      const fallback = createPresetDateRange("30d", referenceDate);
      setDraftStart(fallback.startDate);
      setDraftEnd(fallback.endDate);
    }
    setValidationError(null);
  }, [open, value.startDate, value.endDate, referenceDate]);

  const handleSelectPreset = (preset: Exclude<DateRangePreset, "custom">) => {
    const next = createPresetDateRange(preset, referenceDate);
    onChange(next);
    setDraftStart(next.startDate);
    setDraftEnd(next.endDate);
    setValidationError(null);
    setOpen(false);
  };

  const handleApplyCustom = () => {
    const parsedStart = parseIsoLocalDate(draftStart);
    const parsedEnd = parseIsoLocalDate(draftEnd);
    if (!parsedStart || !parsedEnd) {
      setValidationError("Informe uma data inicial e uma data final válidas.");
      return;
    }
    if (parsedStart.getTime() > parsedEnd.getTime()) {
      setValidationError("A data inicial deve ser anterior ou igual à data final.");
      return;
    }
    setValidationError(null);
    onChange({
      preset: "custom",
      startDate: draftStart,
      endDate: draftEnd,
    });
    setOpen(false);
  };

  const triggerLabel = formatDateRangeTriggerLabel(value);
  const presetOptions = allowAllPeriod ? [...PRESET_OPTIONS, ALL_PERIOD_OPTION] : PRESET_OPTIONS;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          data-testid="date-range-picker-trigger"
          aria-label={`${ariaLabel}: ${triggerLabel}`}
          className={cn(
            "inline-flex shrink-0 items-center gap-2 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs font-medium text-vt-graphite shadow-vt-xs transition-colors hover:bg-vt-surface-hover active:scale-[0.985] sm:text-[13px]",
            size === "sm" ? "h-9" : "h-10",
            className,
          )}
        >
          <Calendar aria-hidden className="size-4 shrink-0 text-vt-muted-text" />
          <span className="vt-num whitespace-nowrap">{triggerLabel}</span>
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-vt-muted-text" />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align={align}
          sideOffset={8}
          collisionPadding={12}
          aria-label="Seletor de intervalo de datas"
          data-testid="date-range-picker-popover"
          className="vt-surface-opaque z-50 w-[min(360px,calc(100vw-24px))] rounded-popover border border-vt-border bg-vt-surface p-3.5 text-vt-graphite shadow-vt-overlay outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
          <div className="space-y-3.5">
            {/* Atalhos rápidos */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                Atalhos rápidos
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {presetOptions.map((opt) => {
                  const active = value.preset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`date-preset-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectPreset(opt.id)}
                      className={cn(
                        "flex items-center justify-between gap-1.5 rounded-[10px] border px-2.5 py-2 text-left text-xs font-semibold transition-colors",
                        opt.id === "all" && "col-span-2",
                        active
                          ? "border-vt-orange-deep bg-vt-orange-mist text-vt-orange-deep"
                          : "border-vt-border-subtle bg-vt-surface-subtle text-vt-graphite hover:bg-vt-surface-hover",
                      )}
                    >
                      <span>{opt.label}</span>
                      {active && <Check aria-hidden className="size-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-vt-border-subtle" />

            {/* Intervalo personalizado */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                Período personalizado
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="vt-date-range-start"
                    className="block text-xs font-medium text-vt-graphite"
                  >
                    Data inicial
                  </label>
                  <input
                    id="vt-date-range-start"
                    data-testid="date-range-start-input"
                    type="date"
                    value={draftStart}
                    onChange={(e) => {
                      setDraftStart(e.target.value);
                      setValidationError(null);
                    }}
                    className="vt-num h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="vt-date-range-end"
                    className="block text-xs font-medium text-vt-graphite"
                  >
                    Data final
                  </label>
                  <input
                    id="vt-date-range-end"
                    data-testid="date-range-end-input"
                    type="date"
                    value={draftEnd}
                    onChange={(e) => {
                      setDraftEnd(e.target.value);
                      setValidationError(null);
                    }}
                    className="vt-num h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs text-vt-graphite"
                  />
                </div>
              </div>

              {validationError && (
                <p
                  role="alert"
                  data-testid="date-range-error"
                  className="rounded-[10px] border border-vt-danger/30 bg-vt-danger-bg px-2.5 py-1.5 text-[11px] font-medium text-vt-danger"
                >
                  {validationError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <VtButton size="sm" variant="ghost" onClick={() => setOpen(false)}>
                  Cancelar
                </VtButton>
                <VtButton
                  size="sm"
                  variant="primary"
                  data-testid="date-range-apply-btn"
                  onClick={handleApplyCustom}
                >
                  Aplicar
                </VtButton>
              </div>
            </div>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
