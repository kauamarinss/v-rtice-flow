import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { largestRemainderPercentages } from "@/lib/format";
import type { OperationsOverview } from "@/types/verticeApi";

const C = {
  primary: "var(--vt-color-chart-primary)",
  fill: "var(--vt-color-chart-fill)",
  neutral: "var(--vt-color-chart-neutral)",
  grid: "var(--vt-color-chart-grid)",
  track: "var(--vt-color-chart-neutral-light)",
};
const nf = new Intl.NumberFormat("pt-BR");

export function Sparkline({ data }: { data: number[] }) {
  const w = 66,
    h = 36,
    max = Math.max(1, ...data);
  const pts = data.map(
    (v, i) => [(i / Math.max(1, data.length - 1)) * w, h - 3 - (v / max) * (h - 6)] as const,
  );
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0">
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={C.fill} />
      <path
        d={line}
        fill="none"
        stroke={C.primary}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DarkTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[12px] bg-vt-chart-tooltip px-3 py-2 text-xs text-vt-on-accent shadow-vt-md">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="vt-num flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name}: {nf.format(p.value)}
        </p>
      ))}
    </div>
  );
}

export function VolumeChart({ series }: { series: OperationsOverview["series"] }) {
  return (
    <div className="h-[260px]">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "var(--vt-color-muted-text)" }}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "var(--vt-color-muted-text)" }}
            allowDecimals={false}
          />
          <Tooltip content={<DarkTooltip />} cursor={{ stroke: C.grid }} />
          <Area
            type="monotone"
            dataKey="current_runs"
            name="Execuções (atual)"
            stroke={C.primary}
            strokeWidth={2.5}
            fill={C.fill}
            fillOpacity={1}
          />
          <Line
            type="monotone"
            dataKey="previous_runs"
            name="Execuções (anterior)"
            stroke={C.neutral}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
          />
          <Line
            type="monotone"
            dataKey="current_interventions"
            name="Intervenções humanas"
            stroke="var(--vt-color-chart-primary-dark)"
            strokeWidth={1.5}
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Gauge({ succeeded, total }: { succeeded: number; total: number }) {
  const pct = total ? succeeded / total : 0;
  const r = 80,
    cx = 100,
    cy = 96;
  const arc = (p: number) => {
    const a = Math.PI * (1 - p);
    return `M${cx - r},${cy} A${r},${r} 0 0 1 ${(cx + r * Math.cos(a)).toFixed(2)},${(cy - r * Math.sin(a)).toFixed(2)}`;
  };
  return (
    <figure
      className="flex flex-col items-center"
      aria-label={`Saúde operacional ${Math.round(pct * 100)}%`}
    >
      <svg viewBox="0 0 200 110" className="w-full max-w-[240px]" aria-hidden>
        <path d={arc(1)} fill="none" stroke={C.track} strokeWidth={16} strokeLinecap="round" />
        {pct > 0 && (
          <path
            d={arc(pct)}
            fill="none"
            stroke={C.primary}
            strokeWidth={16}
            strokeLinecap="round"
          />
        )}
      </svg>
      <p className="vt-num -mt-12 text-[32px] font-semibold text-vt-graphite">
        {Math.round(pct * 100)}%
      </p>
      <figcaption className="vt-num mt-1 text-xs text-vt-muted-text">
        {nf.format(succeeded)} concluídas de {nf.format(total)} execuções
      </figcaption>
    </figure>
  );
}

const DONUT = [
  "var(--vt-color-chart-primary)",
  "var(--vt-color-chart-secondary)",
  "var(--vt-color-chart-tertiary)",
  "var(--vt-color-chart-neutral)",
];

export function DepartmentDonut({ data }: { data: OperationsOverview["by_department"] }) {
  const total = data.reduce((a, d) => a + d.count, 0);
  const percentages = largestRemainderPercentages(data.map((d) => d.count));
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-[170px] w-[170px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="label"
              innerRadius={63}
              outerRadius={79}
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            >
              {data.map((d, i) => (
                <Cell key={d.department} fill={DONUT[i]} />
              ))}
            </Pie>
            <Tooltip content={<DarkTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="vt-num text-2xl font-semibold">{nf.format(total)}</span>
          <span className="text-xs text-vt-muted-text">execuções</span>
        </div>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {data.map((d, i) => (
          <li key={d.department} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: DONUT[i] }} />
            <span className="flex-1">{d.label}</span>
            <span className="vt-num text-vt-muted-text">{percentages[i] ?? 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const BANDS = ["00–06h", "06–12h", "12–18h", "18–24h"];

export function ActivityHeatmap({ data }: { data: number[][] }) {
  const max = Math.max(1, ...data.flat());
  const level = (v: number) => (v === 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  let peak = { d: 0, b: 0, v: -1 };
  data.forEach((row, d) =>
    row.forEach((v, b) => {
      if (v > peak.v) peak = { d, b, v };
    }),
  );
  return (
    <div>
      <div
        className="grid grid-cols-[48px_repeat(7,minmax(0,1fr))] gap-1.5"
        role="img"
        aria-label={`Pico de atividade: ${DAYS[peak.d]} ${BANDS[peak.b]}, ${peak.v} execuções`}
      >
        <span />
        {DAYS.map((d) => (
          <span key={d} className="text-center text-xs text-vt-muted-text">
            {d}
          </span>
        ))}
        {BANDS.map((band, b) => (
          <div key={band} className="contents">
            <span className="self-center text-xs text-vt-muted-text">{band}</span>
            {DAYS.map((day, d) => {
              const v = data[d]?.[b] ?? 0;
              const l = level(v);
              return (
                <div
                  key={day}
                  title={`${day} ${band}: ${v}`}
                  className={`vt-num flex h-10 items-center justify-center rounded-[8px] text-xs ${l === 4 ? "text-vt-on-accent" : "text-vt-graphite"}`}
                  style={{ background: `var(--vt-color-chart-heat-${l})` }}
                >
                  {v}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-vt-muted-text">
        Pico em {DAYS[peak.d]}, {BANDS[peak.b]} ({nf.format(Math.max(0, peak.v))} execuções). Fins
        de semana e madrugada concentram menos volume.
      </p>
    </div>
  );
}
