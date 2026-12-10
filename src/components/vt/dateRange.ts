import type { OverviewPeriod } from "@/types/verticeApi";

export type DateRangePreset = "today" | "7d" | "30d" | "this_month" | "all" | "custom";

export interface VtDateRangeValue {
  preset: DateRangePreset;
  /** Data inicial no formato ISO local YYYY-MM-DD (vazio quando `preset === "all"`). */
  startDate: string;
  /** Data final no formato ISO local YYYY-MM-DD (vazio quando `preset === "all"`). */
  endDate: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toIsoLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseIsoLocalDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

function formatIsoDatePtBr(iso: string, includeYear = true): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso;
  return includeYear ? `${match[3]}/${match[2]}/${match[1]}` : `${match[3]}/${match[2]}`;
}

function countInclusiveDays(startIso: string, endIso: string): number {
  const start = parseIsoLocalDate(startIso);
  const end = parseIsoLocalDate(endIso);
  if (!start || !end) return 1;
  const diffMs = end.getTime() - start.getTime();
  return Math.max(1, Math.round(diffMs / 86_400_000) + 1);
}

export function createPresetDateRange(
  preset: Exclude<DateRangePreset, "custom">,
  referenceDate: Date = new Date(),
): VtDateRangeValue {
  if (preset === "all") {
    return {
      preset: "all",
      startDate: "",
      endDate: "",
    };
  }

  const end = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const start = new Date(end.getTime());

  if (preset === "7d") {
    start.setDate(end.getDate() - 6);
  } else if (preset === "30d") {
    start.setDate(end.getDate() - 29);
  } else if (preset === "this_month") {
    start.setDate(1);
  }

  return {
    preset,
    startDate: toIsoLocalDate(start),
    endDate: toIsoLocalDate(end),
  };
}

/**
 * Mapeia o intervalo selecionado (atalho ou customizado) para o contrato
 * `OverviewPeriod` (`"today" | "7d" | "30d"`) do `IVerticeApiClient`.
 */
export function mapDateRangeToOverviewPeriod(range: VtDateRangeValue): OverviewPeriod {
  if (range.preset === "today") return "today";
  if (range.preset === "7d") return "7d";
  if (range.preset === "30d" || range.preset === "all") return "30d";
  const days = countInclusiveDays(range.startDate, range.endDate);
  if (days <= 1) return "today";
  if (days <= 10) return "7d";
  return "30d";
}

export function formatDateRangeTriggerLabel(range: VtDateRangeValue): string {
  if (range.preset === "all") {
    return "Todo o período";
  }
  if (range.preset === "today") {
    return `Hoje · ${formatIsoDatePtBr(range.endDate, true)}`;
  }
  if (range.preset === "7d") {
    return `Últimos 7 dias · ${formatIsoDatePtBr(range.startDate, false)} – ${formatIsoDatePtBr(range.endDate, false)}`;
  }
  if (range.preset === "30d") {
    return `Últimos 30 dias · ${formatIsoDatePtBr(range.startDate, false)} – ${formatIsoDatePtBr(range.endDate, false)}`;
  }
  if (range.preset === "this_month") {
    return `Este mês · ${formatIsoDatePtBr(range.startDate, false)} – ${formatIsoDatePtBr(range.endDate, false)}`;
  }
  return `${formatIsoDatePtBr(range.startDate, true)} – ${formatIsoDatePtBr(range.endDate, true)}`;
}

export function formatDateRangeComparisonLabel(range: VtDateRangeValue): string {
  if (range.preset === "all") {
    return "Todo o período disponível";
  }
  if (range.preset === "today") {
    return "Comparado às 24 horas anteriores";
  }
  if (range.preset === "7d") {
    return "Comparado aos 7 dias anteriores";
  }
  if (range.preset === "30d") {
    return "Comparado aos 30 dias anteriores";
  }
  const days = countInclusiveDays(range.startDate, range.endDate);
  if (range.preset === "this_month") {
    return `Acumulado do mês (${formatIsoDatePtBr(range.startDate, true)} – ${formatIsoDatePtBr(range.endDate, true)})`;
  }
  return `Período personalizado (${formatIsoDatePtBr(range.startDate, true)} – ${formatIsoDatePtBr(range.endDate, true)} · ${days} ${days === 1 ? "dia" : "dias"})`;
}
