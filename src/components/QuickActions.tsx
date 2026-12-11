"use client";

import React, { useState } from "react";
import { Droplets, FlaskConical, Milk, Moon, Plus, Square, StickyNote, Utensils } from "lucide-react";
import {
  diaperKindLabel,
  diffMinutes,
  formatDuration,
  ozToMl,
  toLocalDatetimeInput,
  type HandoffStatus,
} from "@/lib/predictions";
import { useOrionStore } from "@/lib/store";
import type { DiaperKind, EventType, FeedMethod } from "@/lib/types";

interface Props {
  status: HandoffStatus;
  nowMs: number;
  onToast: (msg: string) => void;
}

export function QuickActions({ status, nowMs, onToast }: Props) {
  const {
    profile,
    startTimer,
    stopTimer,
    deleteEvent,
    logBottle,
    logPump,
    logDiaper,
    logNote,
    addPastEvent,
  } = useOrionStore();
  const [bottleOpen, setBottleOpen] = useState(false);
  const [bottleType, setBottleType] = useState<"bottle_milk" | "bottle_formula">("bottle_milk");
  const [bottleTime, setBottleTime] = useState(() => toLocalDatetimeInput(Date.now()));
  const [customAmount, setCustomAmount] = useState(profile.volumeUnit === "oz" ? "3" : "90");

  const [pumpOpen, setPumpOpen] = useState(false);
  const [pumpTime, setPumpTime] = useState(() => toLocalDatetimeInput(Date.now()));
  const [pumpAmount, setPumpAmount] = useState(profile.volumeUnit === "oz" ? "3" : "90");

  const [noteInput, setNoteInput] = useState("");
  const [pastOpen, setPastOpen] = useState(false);
  const [pastType, setPastType] = useState<EventType>("nap");
  const [pastStart, setPastStart] = useState(() => toLocalDatetimeInput(Date.now() - 45 * 60000));
  const [pastEnd, setPastEnd] = useState(() => toLocalDatetimeInput(Date.now()));
  const [pastFeedMethod, setPastFeedMethod] = useState<FeedMethod>("bottle_milk");
  const [pastAmount, setPastAmount] = useState(profile.volumeUnit === "oz" ? "3" : "90");
  const [pastDiaper, setPastDiaper] = useState<DiaperKind>("wet");
  const [pastNotes, setPastNotes] = useState("");

  const openPastEntry = (type: EventType) => {
    if (pastOpen && pastType === type) {
      setPastOpen(false);
      return;
    }
    const now = Date.now();
    const offsetMins = type === "nap" ? 45 : type === "feed" ? 15 : 0;
    setPastType(type);
    setPastStart(toLocalDatetimeInput(now - offsetMins * 60000));
    setPastEnd(toLocalDatetimeInput(now));
    setPastNotes("");
    setPastOpen(true);
  };

  const handleQuickBottle = (val: number) => {
    const ml = profile.volumeUnit === "oz" ? ozToMl(val) : Math.round(val);
    const atIso = bottleTime ? new Date(bottleTime).toISOString() : undefined;
    logBottle(bottleType, ml, atIso);
    setBottleOpen(false);
    onToast(`Logged ${val} ${profile.volumeUnit} bottle`);
  };

  const handleQuickPump = (val: number, useDrawerTime: boolean) => {
    const ml = profile.volumeUnit === "oz" ? ozToMl(val) : Math.round(val);
    const atIso = useDrawerTime && pumpTime ? new Date(pumpTime).toISOString() : undefined;
    logPump(ml, atIso);
    setPumpOpen(false);
    onToast(`Logged ${val} ${profile.volumeUnit} pumped`);
  };

  const handleDiaper = (kind: DiaperKind) => {
    logDiaper(kind);
    onToast(`Logged ${diaperKindLabel(kind).toLowerCase()} diaper`);
  };

  const handleNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = noteInput.trim();
    if (!text) return;
    logNote(text);
    setNoteInput("");
    onToast(`Logged: ${text}`);
  };

  const isPastBottle =
    pastType === "feed" && (pastFeedMethod === "bottle_milk" || pastFeedMethod === "bottle_formula");
  const isPastVolumeOnly = isPastBottle || pastType === "pump";

  const handlePastSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pastType === "note" && !pastNotes.trim()) return;
    const amountNum = Number(pastAmount);
    if (pastType === "pump" && !(amountNum > 0)) return;
    const startIso = new Date(pastStart).toISOString();
    const endIso =
      pastType === "diaper" || pastType === "note" || isPastVolumeOnly
        ? startIso
        : new Date(pastEnd).toISOString();
    const amountMl =
      isPastVolumeOnly && amountNum > 0
        ? profile.volumeUnit === "oz"
          ? ozToMl(amountNum)
          : Math.round(amountNum)
        : undefined;

    addPastEvent({
      eventType: pastType,
      startedAt: startIso,
      endedAt: endIso,
      feedMethod: pastType === "feed" ? pastFeedMethod : undefined,
      amountMl,
      diaperKind: pastType === "diaper" ? pastDiaper : undefined,
      notes: pastNotes.trim() || undefined,
      source: "app",
    });
    setPastOpen(false);
    setPastNotes("");
    onToast(`Added manual ${pastType} entry`);
  };

  const presets = profile.volumeUnit === "oz" ? [2, 3, 4, 5] : [60, 90, 120, 150];

  return (
    <section className="space-y-3">
      {/* Active Feed Timer Banner */}
      {status.activeFeed && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-500/50 dark:bg-amber-950/40">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
              Nursing Active ·{" "}
              {status.activeFeed.feedMethod === "breast_left" ? "Left Side" : "Right Side"}
            </div>
            <div className="text-xl font-bold text-slate-900 dark:text-white">
              {formatDuration(diffMinutes(status.activeFeed.startedAt, nowMs))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                deleteEvent(status.activeFeed!.id);
                onToast("Cancelled nursing timer");
              }}
              className="rounded-xl border border-amber-400 px-3 py-3 text-xs font-semibold text-amber-900 active:scale-95 dark:border-amber-500/40 dark:text-amber-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                stopTimer(status.activeFeed!.id);
                onToast("Finished nursing session");
              }}
              className="flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-semibold text-slate-950 active:scale-95"
            >
              <Square className="h-4 w-4 fill-current" /> Stop Feed
            </button>
          </div>
        </div>
      )}

      {/* Feed Quick Buttons */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            <Utensils className="h-3.5 w-3.5" /> Feed
          </span>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Suggested:{" "}
              <strong className="text-amber-800 dark:text-amber-200">
                {status.suggestedBreastSide === "breast_left" ? "Left" : "Right"}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => openPastEntry("feed")}
              className="flex items-center gap-1 text-xs text-slate-600 hover:text-amber-700 dark:text-slate-300 dark:hover:text-amber-200"
            >
              <Plus className="h-3.5 w-3.5" /> Manual
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={Boolean(status.activeFeed)}
            onClick={() => {
              startTimer("feed", "breast_left");
              onToast("Started Left side nursing timer");
            }}
            className={`rounded-xl px-3 py-3.5 text-sm font-semibold transition active:scale-95 disabled:opacity-40 ${
              status.suggestedBreastSide === "breast_left"
                ? "bg-amber-100 text-amber-900 ring-1 ring-amber-400 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-400/50"
                : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
            }`}
          >
            Start Left
          </button>
          <button
            type="button"
            disabled={Boolean(status.activeFeed)}
            onClick={() => {
              startTimer("feed", "breast_right");
              onToast("Started Right side nursing timer");
            }}
            className={`rounded-xl px-3 py-3.5 text-sm font-semibold transition active:scale-95 disabled:opacity-40 ${
              status.suggestedBreastSide === "breast_right"
                ? "bg-amber-100 text-amber-900 ring-1 ring-amber-400 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-400/50"
                : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200"
            }`}
          >
            Start Right
          </button>
          <button
            type="button"
            onClick={() => {
              setBottleOpen((v) => {
                if (!v) setBottleTime(toLocalDatetimeInput(Date.now()));
                return !v;
              });
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-100 px-3 py-3.5 text-sm font-semibold text-sky-900 ring-1 ring-sky-400/60 active:scale-95 dark:bg-sky-500/20 dark:text-sky-200 dark:ring-sky-400/40"
          >
            <Milk className="h-4 w-4" /> Bottle
          </button>
        </div>

        {bottleOpen && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/90">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBottleType("bottle_milk")}
                className={`rounded-lg py-2 text-xs font-semibold ${
                  bottleType === "bottle_milk"
                    ? "bg-sky-500 text-white dark:text-slate-950"
                    : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                Breast Milk
              </button>
              <button
                type="button"
                onClick={() => setBottleType("bottle_formula")}
                className={`rounded-lg py-2 text-xs font-semibold ${
                  bottleType === "bottle_formula"
                    ? "bg-sky-500 text-white dark:text-slate-950"
                    : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                Formula
              </button>
            </div>

            <label className="block text-[11px] text-slate-600 dark:text-slate-400">
              Feed Time
              <input
                type="datetime-local"
                value={bottleTime}
                onChange={(e) => setBottleTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>

            <div className="grid grid-cols-4 gap-2">
              {presets.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleQuickBottle(amt)}
                  className="rounded-lg bg-slate-200 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-300 active:scale-95 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  {amt} {profile.volumeUnit}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                placeholder={`Custom (${profile.volumeUnit})`}
              />
              <button
                type="button"
                onClick={() => {
                  const val = Number(customAmount);
                  if (val > 0) handleQuickBottle(val);
                }}
                className="shrink-0 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white dark:bg-sky-400 dark:text-slate-950"
              >
                Save
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pumped Breast Milk Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-pink-700 dark:text-pink-300">
            <FlaskConical className="h-3.5 w-3.5" /> Pumped Milk
          </span>
          <button
            type="button"
            onClick={() => openPastEntry("pump")}
            className="flex items-center gap-1 text-xs text-slate-600 hover:text-pink-700 dark:text-slate-300 dark:hover:text-pink-200"
          >
            <Plus className="h-3.5 w-3.5" /> Manual
          </button>
        </div>

        <div className="grid grid-cols-5 gap-2">
          {presets.map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => handleQuickPump(amt, false)}
              className="rounded-xl bg-pink-100 py-3 text-xs font-semibold text-pink-900 ring-1 ring-pink-400/50 active:scale-95 dark:bg-pink-500/15 dark:text-pink-200 dark:ring-pink-400/35 sm:text-sm"
            >
              {amt} {profile.volumeUnit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPumpOpen((v) => {
                if (!v) setPumpTime(toLocalDatetimeInput(Date.now()));
                return !v;
              });
            }}
            className={`rounded-xl py-3 text-xs font-semibold transition active:scale-95 sm:text-sm ${
              pumpOpen
                ? "bg-pink-600 text-white dark:bg-pink-400 dark:text-slate-950"
                : "bg-slate-100 text-slate-800 ring-1 ring-slate-300/80 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700"
            }`}
          >
            Custom
          </button>
        </div>

        {pumpOpen && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/90">
            <label className="block text-[11px] text-slate-600 dark:text-slate-400">
              Pump Time
              <input
                type="datetime-local"
                value={pumpTime}
                onChange={(e) => setPumpTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </label>

            <div className="grid grid-cols-4 gap-2">
              {presets.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleQuickPump(amt, true)}
                  className="rounded-lg bg-slate-200 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-300 active:scale-95 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  {amt} {profile.volumeUnit}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={pumpAmount}
                onChange={(e) => setPumpAmount(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                placeholder={`Amount (${profile.volumeUnit})`}
              />
              <button
                type="button"
                onClick={() => {
                  const val = Number(pumpAmount);
                  if (val > 0) handleQuickPump(val, true);
                }}
                className="shrink-0 rounded-lg bg-pink-600 px-4 py-2 text-sm font-semibold text-white dark:bg-pink-400 dark:text-slate-950"
              >
                Save
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Nap + Diaper Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Nap */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
              <Moon className="h-3.5 w-3.5" /> Nap / Sleep
            </span>
            <button
              type="button"
              onClick={() => openPastEntry("nap")}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" /> Manual
            </button>
          </div>
          {status.activeNap ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  deleteEvent(status.activeNap!.id);
                  onToast("Cancelled nap timer");
                }}
                className="rounded-xl border border-indigo-400 px-3 py-3.5 text-xs font-semibold text-indigo-800 active:scale-95 dark:border-indigo-400/40 dark:text-indigo-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  stopTimer(status.activeNap!.id);
                  onToast("Logged wake-up time");
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500 py-3.5 text-sm font-semibold text-white active:scale-95 dark:bg-indigo-400 dark:text-slate-950"
              >
                <Square className="h-4 w-4 fill-current" /> Wake Up (
                {formatDuration(diffMinutes(status.activeNap.startedAt, nowMs))})
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                startTimer("nap");
                onToast("Started sleep timer");
              }}
              className="w-full rounded-xl bg-indigo-100 py-3.5 text-sm font-semibold text-indigo-900 ring-1 ring-indigo-400/60 active:scale-95 dark:bg-indigo-500/20 dark:text-indigo-200 dark:ring-indigo-400/40"
            >
              Start Nap Timer
            </button>
          )}
        </div>

        {/* Diaper */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              <Droplets className="h-3.5 w-3.5" /> Diaper (1-Tap)
            </span>
            <button
              type="button"
              onClick={() => openPastEntry("diaper")}
              className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" /> Manual
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleDiaper("wet")}
              className="rounded-xl bg-emerald-100 py-3.5 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-400/60 active:scale-95 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30"
            >
              Pee
            </button>
            <button
              type="button"
              onClick={() => handleDiaper("dirty")}
              className="rounded-xl bg-amber-100 py-3.5 text-sm font-semibold text-amber-900 ring-1 ring-amber-500/50 active:scale-95 dark:bg-amber-700/25 dark:text-amber-200 dark:ring-amber-600/40"
            >
              Poop
            </button>
            <button
              type="button"
              onClick={() => handleDiaper("both")}
              className="rounded-xl bg-teal-100 py-3.5 text-sm font-semibold text-teal-900 ring-1 ring-teal-400/60 active:scale-95 dark:bg-teal-500/20 dark:text-teal-200 dark:ring-teal-400/40"
            >
              Both
            </button>
          </div>
        </div>
      </div>

      {/* Note / Milestone Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-violet-700 dark:text-violet-300">
            <StickyNote className="h-3.5 w-3.5" /> Note / Milestone
          </span>
          <button
            type="button"
            onClick={() => openPastEntry("note")}
            className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" /> Manual
          </button>
        </div>

        <form onSubmit={handleNoteSubmit} className="flex gap-2">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="e.g. Took a walk, First smile, Bath, Tummy time..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={!noteInput.trim()}
            className="shrink-0 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white active:scale-95 disabled:opacity-40 dark:bg-violet-400 dark:text-slate-950"
          >
            Log
          </button>
        </form>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {["Took a walk", "Tummy time", "Bath", "First smile", "Vitamin D"].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                logNote(preset);
                onToast(`Logged: ${preset}`);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-violet-400 hover:text-violet-800 active:scale-95 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-violet-400/50 dark:hover:text-violet-200"
            >
              + {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Add Past Event Form */}
      {pastOpen && (
        <form
          onSubmit={handlePastSubmit}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:shadow-none"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Log Past Entry</h3>
            <button
              type="button"
              onClick={() => setPastOpen(false)}
              className="text-xs text-slate-500 dark:text-slate-400"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {(["nap", "feed", "pump", "diaper", "note"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setPastType(t)}
                className={`rounded-lg py-2 text-xs font-semibold capitalize ${
                  pastType === t
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-xs text-slate-600 dark:text-slate-400">
              Start Time
              <input
                type="datetime-local"
                value={pastStart}
                onChange={(e) => setPastStart(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
            {pastType !== "diaper" && pastType !== "note" && !isPastVolumeOnly && (
              <label className="text-xs text-slate-600 dark:text-slate-400">
                End Time
                <input
                  type="datetime-local"
                  value={pastEnd}
                  onChange={(e) => setPastEnd(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </label>
            )}
          </div>

          {pastType === "pump" && (
            <label className="block text-xs text-slate-600 dark:text-slate-400">
              Pumped Amount ({profile.volumeUnit})
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={pastAmount}
                onChange={(e) => setPastAmount(e.target.value)}
                placeholder={`Amount (${profile.volumeUnit})`}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
          )}

          {pastType === "feed" && (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={pastFeedMethod}
                onChange={(e) => setPastFeedMethod(e.target.value as FeedMethod)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="bottle_milk">Bottle (Milk)</option>
                <option value="bottle_formula">Bottle (Formula)</option>
                <option value="breast_left">Left Breast</option>
                <option value="breast_right">Right Breast</option>
              </select>
              {(pastFeedMethod === "bottle_milk" || pastFeedMethod === "bottle_formula") && (
                <input
                  type="number"
                  step="0.5"
                  value={pastAmount}
                  onChange={(e) => setPastAmount(e.target.value)}
                  placeholder={`Amount (${profile.volumeUnit})`}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              )}
            </div>
          )}

          {pastType === "diaper" && (
            <select
              value={pastDiaper}
              onChange={(e) => setPastDiaper(e.target.value as DiaperKind)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="wet">Pee</option>
              <option value="dirty">Poop</option>
              <option value="both">Both (Pee + Poop)</option>
            </select>
          )}

          <input
            type="text"
            value={pastNotes}
            onChange={(e) => setPastNotes(e.target.value)}
            required={pastType === "note"}
            placeholder={
              pastType === "note"
                ? "What happened? (e.g. Took a walk, First smile)"
                : "Notes (optional)"
            }
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />

          <button
            type="submit"
            className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-semibold text-slate-950"
          >
            Save Entry
          </button>
        </form>
      )}
    </section>
  );
}
