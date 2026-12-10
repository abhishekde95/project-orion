"use client";

import { Baby, Droplets, Moon, Utensils } from "lucide-react";
import {
  diaperKindLabel,
  feedMethodLabel,
  formatDuration,
  formatTimeShort,
  formatVolume,
  type HandoffStatus,
} from "@/lib/predictions";
import type { BabyProfile } from "@/lib/types";

interface Props {
  status: HandoffStatus;
  profile: BabyProfile;
  nowMs: number;
}

function windowBadge(minsUntil: number | null, targetDate: Date | null): string {
  if (minsUntil === null || !targetDate) return "No log yet";
  const timeStr = targetDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (minsUntil <= 0) return `Due now (${formatDuration(Math.abs(minsUntil))} past ${timeStr})`;
  return `Next ~${timeStr} (in ${formatDuration(minsUntil)})`;
}

export function HandoffHeader({ status, profile, nowMs }: Props) {
  const activeNapMins = status.activeNap
    ? Math.max(0, Math.round((nowMs - new Date(status.activeNap.startedAt).getTime()) / 60000))
    : 0;

  return (
    <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      {/* Feed Status */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="flex items-center justify-between text-xs font-medium text-amber-700 dark:text-amber-300">
          <span className="flex items-center gap-1.5">
            <Utensils className="h-3.5 w-3.5" /> Last Feed
          </span>
          {status.lastFeed && (
            <span className="text-slate-500 dark:text-slate-400">
              {formatTimeShort(status.lastFeed.startedAt)}
            </span>
          )}
        </div>
        <div className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
          {status.minsSinceLastFeed !== null
            ? `${formatDuration(status.minsSinceLastFeed)} ago`
            : "—"}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {status.lastFeed
            ? `${feedMethodLabel(status.lastFeed.feedMethod)} ${formatVolume(
                status.lastFeed.amountMl,
                profile.volumeUnit
              )}`.trim()
            : "Tap below to log"}
        </div>
        <div
          className={`mt-2 text-xs font-medium ${
            status.minsUntilNextFeed !== null && status.minsUntilNextFeed <= 10
              ? "text-amber-700 dark:text-amber-400"
              : "text-slate-500 dark:text-slate-400"
          }`}
        >
          {windowBadge(status.minsUntilNextFeed, status.nextFeedAt)}
        </div>
      </div>

      {/* Sleep / Wake Window Status */}
      <div
        className={`rounded-2xl border p-3.5 shadow-sm dark:shadow-none ${
          status.activeNap
            ? "border-indigo-300 bg-indigo-50 dark:border-indigo-500/60 dark:bg-indigo-950/40"
            : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/75"
        }`}
      >
        <div className="flex items-center justify-between text-xs font-medium text-indigo-700 dark:text-indigo-300">
          <span className="flex items-center gap-1.5">
            {status.activeNap ? <Moon className="h-3.5 w-3.5" /> : <Baby className="h-3.5 w-3.5" />}
            {status.activeNap ? "Sleeping Now" : "Awake Window"}
          </span>
          {status.activeNap && (
            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200">
              LIVE
            </span>
          )}
        </div>
        <div className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
          {status.activeNap
            ? formatDuration(activeNapMins)
            : status.awakeMins !== null
            ? `${formatDuration(status.awakeMins)} awake`
            : "—"}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {status.activeNap
            ? `Started at ${formatTimeShort(status.activeNap.startedAt)}`
            : status.lastCompletedNap?.endedAt
            ? `Woke at ${formatTimeShort(status.lastCompletedNap.endedAt)}`
            : "No nap logged yet"}
        </div>
        {!status.activeNap && (
          <div
            className={`mt-2 text-xs font-medium ${
              status.minsUntilNextNap !== null && status.minsUntilNextNap <= 10
                ? "text-indigo-700 dark:text-indigo-300"
                : "text-slate-500 dark:text-slate-400"
            }`}
          >
            {windowBadge(status.minsUntilNextNap, status.nextNapAt)}
          </div>
        )}
      </div>

      {/* Diaper Status */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="flex items-center justify-between text-xs font-medium text-emerald-700 dark:text-emerald-300">
          <span className="flex items-center gap-1.5">
            <Droplets className="h-3.5 w-3.5" /> Last Diaper
          </span>
          {status.lastDiaper && (
            <span className="text-slate-500 dark:text-slate-400">
              {formatTimeShort(status.lastDiaper.startedAt)}
            </span>
          )}
        </div>
        <div className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-slate-100">
          {status.minsSinceLastDiaper !== null
            ? `${formatDuration(status.minsSinceLastDiaper)} ago`
            : "—"}
        </div>
        <div className="mt-0.5 text-xs capitalize text-slate-500 dark:text-slate-400">
          {status.lastDiaper?.diaperKind
            ? `${diaperKindLabel(status.lastDiaper.diaperKind)} diaper`
            : "1-tap log below"}
        </div>
      </div>
    </section>
  );
}
