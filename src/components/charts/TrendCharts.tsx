"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mlToOz } from "@/lib/predictions";
import { useOrionStore } from "@/lib/store";
import type { DailyTrendPoint, RhythmDayRow, VolumeUnit } from "@/lib/types";

function useChartColors() {
  const { theme } = useOrionStore();
  const isDark = theme === "dark";
  return {
    grid: isDark ? "#1e293b" : "#e2e8f0",
    tick: isDark ? "#94a3b8" : "#64748b",
    tooltip: {
      backgroundColor: isDark ? "#0f172a" : "#ffffff",
      border: isDark ? "1px solid #334155" : "1px solid #cbd5e1",
      borderRadius: "12px",
      fontSize: "12px",
      color: isDark ? "#f1f5f9" : "#0f172a",
    },
  };
}

const CHART_MARGIN = { top: 6, right: 6, left: 0, bottom: 0 };

export function SleepBarChart({ data }: { data: DailyTrendPoint[] }) {
  const colors = useChartColors();
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-3 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none sm:p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Sleep Hours (Day vs. Night)
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">Hours / day</span>
      </div>
      <div className="h-60 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: colors.tick, fontSize: 11 }} />
            <YAxis width={30} tick={{ fill: colors.tick, fontSize: 11 }} />
            <Tooltip contentStyle={colors.tooltip} />
            <Legend wrapperStyle={{ fontSize: "11px" }} />
            <Bar
              dataKey="nightSleepHours"
              name="Night (7p-7a)"
              stackId="sleep"
              fill="#4f46e5"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="daySleepHours"
              name="Day Naps (7a-7p)"
              stackId="sleep"
              fill="#a5b4fc"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function FeedBarChart({
  data,
  unit,
  mode,
}: {
  data: DailyTrendPoint[];
  unit: VolumeUnit;
  mode: "volume" | "counts";
}) {
  const colors = useChartColors();
  const chartData = data.map((d) => ({
    ...d,
    milkDisplay: unit === "oz" ? mlToOz(d.bottleMilkMl) : d.bottleMilkMl,
    formulaDisplay: unit === "oz" ? mlToOz(d.bottleFormulaMl) : d.bottleFormulaMl,
  }));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-3 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none sm:p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {mode === "volume" ? `Bottle Intake (${unit})` : "Feeds & Nursing Minutes"}
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {mode === "volume" ? `${unit} / day` : "Count & mins"}
        </span>
      </div>
      <div className="h-60 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: colors.tick, fontSize: 11 }} />
            <YAxis width={30} tick={{ fill: colors.tick, fontSize: 11 }} />
            <Tooltip contentStyle={colors.tooltip} />
            <Legend wrapperStyle={{ fontSize: "11px" }} />
            {mode === "volume" ? (
              <>
                <Bar
                  dataKey="milkDisplay"
                  name={`Breast Milk (${unit})`}
                  stackId="vol"
                  fill="#0ea5e9"
                />
                <Bar
                  dataKey="formulaDisplay"
                  name={`Formula (${unit})`}
                  stackId="vol"
                  fill="#f97316"
                  radius={[4, 4, 0, 0]}
                />
              </>
            ) : (
              <>
                <Bar dataKey="feedCount" name="Total Feeds" fill="#fbbf24" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="nursingMins"
                  name="Nursing Mins"
                  fill="#f59e0b"
                  radius={[4, 4, 0, 0]}
                />
              </>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function PumpedBarChart({
  data,
  unit,
}: {
  data: DailyTrendPoint[];
  unit: VolumeUnit;
}) {
  const colors = useChartColors();
  const chartData = data.map((d) => ({
    ...d,
    pumpedDisplay: unit === "oz" ? mlToOz(d.pumpedMl) : d.pumpedMl,
  }));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-3 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none sm:p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Pumped Breast Milk ({unit})
        </h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{unit} / day</span>
      </div>
      <div className="h-60 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: colors.tick, fontSize: 11 }} />
            <YAxis width={30} tick={{ fill: colors.tick, fontSize: 11 }} />
            <Tooltip contentStyle={colors.tooltip} />
            <Legend wrapperStyle={{ fontSize: "11px" }} />
            <Bar
              dataKey="pumpedDisplay"
              name={`Pumped (${unit})`}
              fill="#ec4899"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function DiaperBarChart({ data }: { data: DailyTrendPoint[] }) {
  const colors = useChartColors();
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-3 py-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none sm:p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Diaper Output</h3>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">Changes / day</span>
      </div>
      <div className="h-60 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={CHART_MARGIN}>
            <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: colors.tick, fontSize: 11 }} />
            <YAxis width={30} allowDecimals={false} tick={{ fill: colors.tick, fontSize: 11 }} />
            <Tooltip contentStyle={colors.tooltip} />
            <Legend wrapperStyle={{ fontSize: "11px" }} />
            <Bar dataKey="wetOnlyDiapers" name="Pee" stackId="d" fill="#22c55e" />
            <Bar dataKey="bothDiapers" name="Both" stackId="d" fill="#a855f7" />
            <Bar
              dataKey="dirtyOnlyDiapers"
              name="Poop"
              stackId="d"
              fill="#d97706"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function RhythmStripChart({ rows }: { rows: RhythmDayRow[] }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          24-Hour Sleep & Feed Rhythm
        </h3>
        <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-indigo-500" /> Sleep
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-amber-500 dark:bg-amber-400" /> Feed
          </span>
        </div>
      </div>

      <div className="mb-1.5 flex justify-between pl-14 text-[10px] text-slate-500">
        <span>12a</span>
        <span>6a</span>
        <span>12p</span>
        <span>6p</span>
        <span>12a</span>
      </div>

      <div className="space-y-1.5">
        {rows.map((row) => (
          <div key={row.dayKey} className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
              {row.label}
            </span>
            <div className="relative h-5 flex-1 overflow-hidden rounded-md bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-950 dark:ring-slate-800">
              {row.sleepBlocks.map((blk, i) => {
                const left = (blk.startHour / 24) * 100;
                const width = Math.max(1, ((blk.endHour - blk.startHour) / 24) * 100);
                return (
                  <div
                    key={i}
                    style={{ left: `${left}%`, width: `${width}%` }}
                    className="absolute inset-y-0.5 rounded-sm bg-indigo-500/80"
                  />
                );
              })}
              {row.feedHours.map((hr, i) => (
                <div
                  key={i}
                  style={{ left: `${(hr / 24) * 100}%` }}
                  className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-500 ring-1 ring-white dark:bg-amber-300 dark:ring-slate-950"
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
