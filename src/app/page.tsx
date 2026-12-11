"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Sparkles, UserCheck } from "lucide-react";
import { HandoffHeader } from "@/components/HandoffHeader";
import { QuickActions } from "@/components/QuickActions";
import { TimelineList } from "@/components/TimelineList";
import { getTodaySummary, toLocalDayKey } from "@/lib/analytics";
import { computeHandoffStatus, formatVolume } from "@/lib/predictions";
import { useOrionStore } from "@/lib/store";

export default function TodayPage() {
  const {
    ready,
    profile,
    events,
    supabaseActive,
    syncStatus,
    googleConnected,
    googleConfig,
    googleSyncStatus,
    syncNow,
    syncGoogleNow,
    updateProfile,
    loadDemoData,
  } = useOrionStore();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const status = useMemo(
    () => computeHandoffStatus(events, profile, nowMs),
    [events, profile, nowMs]
  );

  const todaySummary = useMemo(
    () => getTodaySummary(events, new Date(nowMs)),
    [events, nowMs]
  );

  const todayKey = toLocalDayKey(new Date(nowMs));
  const recentEvents = useMemo(
    () =>
      events.filter((ev) => toLocalDayKey(new Date(ev.startedAt)) === todayKey),
    [events, todayKey]
  );

  if (!ready) {
    return (
      <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading Project Orion...
      </div>
    );
  }

  const activeSyncError = syncStatus?.startsWith("Sync error:")
    ? { source: "supabase" as const, message: syncStatus }
    : googleSyncStatus?.startsWith("Sync error:")
    ? { source: "google" as const, message: googleSyncStatus }
    : null;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {profile.name}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {new Date(nowMs).toLocaleDateString([], {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}{" "}
            ·{" "}
            {googleConnected && googleConfig.spreadsheetId
              ? "Google Sheets Sync"
              : supabaseActive
              ? "Live Cloud Sync"
              : "Local Device Mode"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const nextActive = profile.partnerName?.trim() || "Parent 2";
            const nextPartner = profile.caregiverName.trim() || "Parent 1";
            updateProfile({
              caregiverName: nextActive,
              partnerName: nextPartner,
            });
          }}
          className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:shadow-none"
        >
          <UserCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
          {profile.caregiverName}
        </button>
      </header>

      {/* Sync error banner */}
      {activeSyncError && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs dark:border-rose-500/40 dark:bg-rose-950/30">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="font-semibold text-rose-900 dark:text-rose-200">
                Cloud sync failed (kept safely on this device)
              </div>
              <p className="break-words text-rose-800/90 dark:text-rose-300/90">
                {activeSyncError.message}
              </p>
              {activeSyncError.message.includes("care_events_event_type_check") && (
                <p className="text-rose-700 dark:text-rose-300">
                  Run the <code className="font-mono">ALTER TABLE</code> migration in{" "}
                  <code className="font-mono">supabase/schema.sql</code> inside your Supabase SQL
                  Editor to allow syncing notes and pumping logs.
                </p>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    void (activeSyncError.source === "supabase" ? syncNow() : syncGoogleNow())
                  }
                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-rose-500 dark:text-slate-950"
                >
                  Retry Sync
                </button>
                <Link
                  href="/settings"
                  className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-800 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-200"
                >
                  Open Settings
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* First-run helper banner */}
      {events.length === 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-950/20">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Welcome to Project Orion
              </h2>
              <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                Start logging below, import your Google Keep history, or load 10 days of sample
                data to preview the trend graphs.
              </p>
            </div>
            <Sparkles className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                loadDemoData();
                setToast("Loaded 10 days of sample data");
              }}
              className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-semibold text-slate-950"
            >
              Load Sample History
            </button>
            <Link
              href="/import"
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Import Google Keep
            </Link>
          </div>
        </div>
      )}

      {/* Handoff Cards */}
      <HandoffHeader status={status} profile={profile} nowMs={nowMs} />

      {/* 1-Tap Controls */}
      <QuickActions status={status} nowMs={nowMs} onToast={setToast} />

      {/* Today Totals Bar */}
      <section className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900/50 dark:shadow-none sm:grid-cols-4">
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Feeds Today</div>
          <div className="text-sm font-semibold text-amber-700 dark:text-amber-300">
            {todaySummary.feedCount}
            {todaySummary.totalBottleMl > 0
              ? ` · ${formatVolume(todaySummary.totalBottleMl, profile.volumeUnit)}`
              : ""}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Pumped Today</div>
          <div className="text-sm font-semibold text-pink-700 dark:text-pink-300">
            {todaySummary.pumpedMl > 0
              ? `${formatVolume(todaySummary.pumpedMl, profile.volumeUnit)}${
                  todaySummary.pumpCount > 0 ? ` (${todaySummary.pumpCount})` : ""
                }`
              : `0 ${profile.volumeUnit}`}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Sleep Today</div>
          <div className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
            {todaySummary.totalSleepHours} hrs
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Diapers Today</div>
          <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            {todaySummary.totalWetDiapers} Pee · {todaySummary.totalDirtyDiapers} Poop
          </div>
        </div>
      </section>

      {/* Today Timeline */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Today&apos;s Timeline
          </h2>
          <Link href="/trends" className="text-xs font-medium text-amber-700 dark:text-amber-300">
            View {events.length} total logs →
          </Link>
        </div>
        <TimelineList events={recentEvents} />
      </section>

      {/* Toast confirmation */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-slate-300 bg-slate-900 px-4 py-2 text-xs font-medium text-amber-200 shadow-lg dark:border-slate-700">
          {toast}
        </div>
      )}
    </div>
  );
}
