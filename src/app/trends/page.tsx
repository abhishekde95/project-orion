"use client";

import { useMemo, useState } from "react";
import { StickyNote } from "lucide-react";
import {
  DiaperBarChart,
  FeedBarChart,
  PumpedBarChart,
  RhythmStripChart,
  SleepBarChart,
} from "@/components/charts/TrendCharts";
import { build24HourRhythm, computeDailyTrends, toLocalDayKey } from "@/lib/analytics";
import { formatTimeShort, mlToOz } from "@/lib/predictions";
import { useOrionStore } from "@/lib/store";

const PRESET_DAYS = [7, 14, 30];

export default function TrendsPage() {
  const { ready, events, profile } = useOrionStore();
  const [days, setDays] = useState(7);
  const [customInput, setCustomInput] = useState("7");
  const [feedMode, setFeedMode] = useState<"volume" | "counts">("volume");

  const dailyData = useMemo(() => computeDailyTrends(events, days), [events, days]);
  const rhythmRows = useMemo(
    () => build24HourRhythm(events, Math.min(days, 14)),
    [events, days]
  );

  const recentNotes = useMemo(() => {
    const allowedDays = new Set(dailyData.map((d) => d.dayKey));
    return events.filter(
      (ev) => ev.eventType === "note" && allowedDays.has(toLocalDayKey(new Date(ev.startedAt)))
    );
  }, [events, dailyData]);

  const averages = useMemo(() => {
    const activeDays = dailyData.filter(
      (d) =>
        d.feedCount > 0 ||
        d.pumpedMl > 0 ||
        d.totalSleepHours > 0 ||
        d.totalWetDiapers + d.totalDirtyDiapers > 0
    );
    const denom = Math.max(1, activeDays.length);
    const totalSleep = dailyData.reduce((acc, d) => acc + d.totalSleepHours, 0);
    const totalFeeds = dailyData.reduce((acc, d) => acc + d.feedCount, 0);
    const totalMl = dailyData.reduce((acc, d) => acc + d.totalBottleMl, 0);
    const totalPumpedMl = dailyData.reduce((acc, d) => acc + d.pumpedMl, 0);
    const totalDiapers = dailyData.reduce(
      (acc, d) => acc + d.wetOnlyDiapers + d.dirtyOnlyDiapers + d.bothDiapers,
      0
    );

    return {
      activeCount: activeDays.length,
      avgSleepHrs: (totalSleep / denom).toFixed(1),
      avgFeeds: (totalFeeds / denom).toFixed(1),
      avgBottle:
        profile.volumeUnit === "oz"
          ? `${mlToOz(totalMl / denom)} oz`
          : `${Math.round(totalMl / denom)} ml`,
      avgPumped:
        profile.volumeUnit === "oz"
          ? `${mlToOz(totalPumpedMl / denom)} oz`
          : `${Math.round(totalPumpedMl / denom)} ml`,
      avgDiapers: (totalDiapers / denom).toFixed(1),
    };
  }, [dailyData, profile.volumeUnit]);

  if (!ready) {
    return (
      <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading trends...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="space-y-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Trends & Charts</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Last {days} days ({averages.activeCount} days with logged activity)
          </p>
        </div>

        {/* Last X Days Selector */}
        <div className="flex flex-wrap items-center gap-2">
          {PRESET_DAYS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setDays(d);
                setCustomInput(String(d));
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                days === d
                  ? "bg-amber-400 text-slate-950"
                  : "border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              Last {d}d
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Math.max(1, Math.min(90, Number(customInput) || 7));
              setDays(parsed);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="number"
              min={1}
              max={90}
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              aria-label="Custom number of days"
              className="w-16 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="rounded-xl border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Set X days
            </button>
          </form>
        </div>
      </header>

      {/* Daily Averages */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg Sleep / Day</div>
          <div className="mt-1 text-lg font-bold text-indigo-700 dark:text-indigo-300">
            {averages.avgSleepHrs}h
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg Feeds / Day</div>
          <div className="mt-1 text-lg font-bold text-amber-700 dark:text-amber-300">
            {averages.avgFeeds}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg Bottle / Day</div>
          <div className="mt-1 text-lg font-bold text-sky-700 dark:text-sky-300">
            {averages.avgBottle}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg Pumped / Day</div>
          <div className="mt-1 text-lg font-bold text-pink-700 dark:text-pink-300">
            {averages.avgPumped}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Avg Diapers / Day</div>
          <div className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-300">
            {averages.avgDiapers}
          </div>
        </div>
      </section>

      <SleepBarChart data={dailyData} />

      <div className="space-y-2">
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setFeedMode("volume")}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
              feedMode === "volume"
                ? "bg-sky-100 text-sky-900 ring-1 ring-sky-400/60 dark:bg-sky-500/20 dark:text-sky-300 dark:ring-sky-400/40"
                : "bg-slate-200 text-slate-600 dark:bg-slate-900 dark:text-slate-400"
            }`}
          >
            Bottle Volume ({profile.volumeUnit})
          </button>
          <button
            type="button"
            onClick={() => setFeedMode("counts")}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
              feedMode === "counts"
                ? "bg-amber-100 text-amber-900 ring-1 ring-amber-400/60 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-400/40"
                : "bg-slate-200 text-slate-600 dark:bg-slate-900 dark:text-slate-400"
            }`}
          >
            Counts & Nursing Mins
          </button>
        </div>
        <FeedBarChart data={dailyData} unit={profile.volumeUnit} mode={feedMode} />
      </div>

      <PumpedBarChart data={dailyData} unit={profile.volumeUnit} />

      <DiaperBarChart data={dailyData} />

      <RhythmStripChart rows={rhythmRows} />

      {/* Notes & Milestones in Selected Window */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
            <StickyNote className="h-4 w-4 text-violet-600 dark:text-violet-300" />
            Notes & Milestones
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {recentNotes.length} in last {days}d
          </span>
        </div>
        {recentNotes.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No notes or milestones logged in the last {days} days.
          </p>
        ) : (
          <ul className="space-y-2">
            {recentNotes.map((note) => (
              <li
                key={note.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
              >
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {note.notes?.trim() || "Note"}
                </span>
                <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                  {new Date(note.startedAt).toLocaleDateString([], {
                    month: "short",
                    day: "numeric",
                  })}{" "}
                  · {formatTimeShort(note.startedAt)}
                  {note.loggedBy ? ` · ${note.loggedBy}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
