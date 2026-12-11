"use client";

import React, { useState } from "react";
import { Droplets, FlaskConical, Moon, Pencil, StickyNote, Trash2, Utensils } from "lucide-react";
import {
  diaperKindLabel,
  diffMinutes,
  feedMethodLabel,
  formatDuration,
  formatTimeShort,
  formatVolume,
  mlToOz,
  ozToMl,
  toLocalDatetimeInput,
} from "@/lib/predictions";
import { useOrionStore } from "@/lib/store";
import type { CareEvent, DiaperKind, FeedMethod } from "@/lib/types";

interface Props {
  events: CareEvent[];
}

function EventIcon({ type }: { type: CareEvent["eventType"] }) {
  if (type === "feed") {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
        <Utensils className="h-4 w-4" />
      </div>
    );
  }
  if (type === "nap") {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
        <Moon className="h-4 w-4" />
      </div>
    );
  }
  if (type === "note") {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
        <StickyNote className="h-4 w-4" />
      </div>
    );
  }
  if (type === "pump") {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-100 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300">
        <FlaskConical className="h-4 w-4" />
      </div>
    );
  }
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
      <Droplets className="h-4 w-4" />
    </div>
  );
}

export function TimelineList({ events }: Props) {
  const { profile, updateEvent, deleteEvent } = useOrionStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editFeedMethod, setEditFeedMethod] = useState<FeedMethod>("bottle_milk");
  const [editAmount, setEditAmount] = useState("");
  const [editDiaperKind, setEditDiaperKind] = useState<DiaperKind>("wet");
  const [editNotes, setEditNotes] = useState("");

  const startEditing = (ev: CareEvent) => {
    setEditingId(ev.id);
    setEditStart(toLocalDatetimeInput(ev.startedAt));
    setEditEnd(ev.endedAt ? toLocalDatetimeInput(ev.endedAt) : "");
    setEditFeedMethod(ev.feedMethod ?? "bottle_milk");
    setEditAmount(
      ev.amountMl
        ? String(profile.volumeUnit === "oz" ? mlToOz(ev.amountMl) : Math.round(ev.amountMl))
        : ""
    );
    setEditDiaperKind(ev.diaperKind ?? "wet");
    setEditNotes(ev.notes ?? "");
  };

  const handleSave = (e: React.FormEvent, ev: CareEvent) => {
    e.preventDefault();
    if (!editStart) return;
    const startIso = new Date(editStart).toISOString();
    const isBottle =
      ev.eventType === "feed" &&
      (editFeedMethod === "bottle_milk" || editFeedMethod === "bottle_formula");
    const isVolumeOnly = isBottle || ev.eventType === "pump";

    let endedAt: string | null;
    if (ev.eventType === "diaper" || ev.eventType === "note" || isVolumeOnly) {
      endedAt = startIso;
    } else {
      endedAt = editEnd ? new Date(editEnd).toISOString() : null;
    }

    const parsedAmount = Number(editAmount);
    const amountMl =
      isVolumeOnly && parsedAmount > 0
        ? profile.volumeUnit === "oz"
          ? ozToMl(parsedAmount)
          : Math.round(parsedAmount)
        : undefined;

    updateEvent(ev.id, {
      startedAt: startIso,
      endedAt,
      feedMethod: ev.eventType === "feed" ? editFeedMethod : undefined,
      amountMl,
      diaperKind: ev.eventType === "diaper" ? editDiaperKind : undefined,
      notes: editNotes.trim() || undefined,
    });
    setEditingId(null);
  };

  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
        No events logged for today yet. Use the quick buttons above to start tracking.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {events.map((ev) => {
        const durationMins =
          ev.endedAt &&
          ev.eventType !== "diaper" &&
          ev.eventType !== "note" &&
          ev.eventType !== "pump"
            ? diffMinutes(ev.startedAt, new Date(ev.endedAt).getTime())
            : null;

        let title = "Event";
        if (ev.eventType === "feed") {
          const vol = formatVolume(ev.amountMl, profile.volumeUnit);
          title = `${feedMethodLabel(ev.feedMethod)}${vol ? ` · ${vol}` : ""}`;
        } else if (ev.eventType === "nap") {
          title = ev.endedAt ? "Nap" : "Sleeping (active)";
        } else if (ev.eventType === "note") {
          title = ev.notes?.trim() || "Note";
        } else if (ev.eventType === "pump") {
          const vol = formatVolume(ev.amountMl, profile.volumeUnit);
          title = `Pumped${vol ? ` · ${vol}` : ""}`;
        } else {
          title = `Diaper · ${diaperKindLabel(ev.diaperKind)}`;
        }

        const timeLabel =
          ev.endedAt &&
          ev.eventType !== "diaper" &&
          ev.eventType !== "note" &&
          ev.eventType !== "pump" &&
          ev.endedAt !== ev.startedAt
            ? `${formatTimeShort(ev.startedAt)} – ${formatTimeShort(ev.endedAt)}`
            : formatTimeShort(ev.startedAt);

        const isEditing = editingId === ev.id;
        const isEditBottle =
          ev.eventType === "feed" &&
          (editFeedMethod === "bottle_milk" || editFeedMethod === "bottle_formula");

        return (
          <div
            key={ev.id}
            className="rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm dark:border-slate-800/80 dark:bg-slate-900/60 dark:shadow-none"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <EventIcon type={ev.eventType} />
                <div className="min-w-0">
                  <div
                    className={`truncate text-sm font-medium text-slate-900 dark:text-slate-100 ${
                      ev.eventType === "note" ? "" : "capitalize"
                    }`}
                  >
                    {title}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{timeLabel}</span>
                    {durationMins !== null && durationMins > 0 && (
                      <span>· {formatDuration(durationMins)}</span>
                    )}
                    {ev.loggedBy && <span>· {ev.loggedBy}</span>}
                    {ev.source === "keep_import" && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        Keep
                      </span>
                    )}
                  </div>
                  {ev.notes && ev.eventType !== "note" && (
                    <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {ev.notes}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => (isEditing ? setEditingId(null) : startEditing(ev))}
                  aria-label="Edit event"
                  className={`rounded-lg p-2 ${
                    isEditing
                      ? "bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
                      : "text-slate-400 hover:bg-slate-100 hover:text-amber-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-amber-300"
                  }`}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteEvent(ev.id)}
                  aria-label="Delete event"
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isEditing && (
              <form
                onSubmit={(e) => handleSave(e, ev)}
                className="mt-3 space-y-2.5 border-t border-slate-200 pt-3 text-xs dark:border-slate-800"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="text-slate-600 dark:text-slate-400">
                    Start Time
                    <input
                      type="datetime-local"
                      value={editStart}
                      onChange={(e) => setEditStart(e.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </label>
                  {ev.eventType !== "diaper" &&
                    ev.eventType !== "note" &&
                    ev.eventType !== "pump" &&
                    !isEditBottle && (
                      <label className="text-slate-600 dark:text-slate-400">
                        End Time
                        <input
                          type="datetime-local"
                          value={editEnd}
                          onChange={(e) => setEditEnd(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                        />
                      </label>
                    )}
                </div>

                {ev.eventType === "pump" && (
                  <label className="block text-slate-600 dark:text-slate-400">
                    Pumped Amount ({profile.volumeUnit})
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      required
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      placeholder={`Amount (${profile.volumeUnit})`}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </label>
                )}

                {ev.eventType === "feed" && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editFeedMethod}
                      onChange={(e) => setEditFeedMethod(e.target.value as FeedMethod)}
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="bottle_milk">Bottle (Milk)</option>
                      <option value="bottle_formula">Bottle (Formula)</option>
                      <option value="breast_left">Left Breast</option>
                      <option value="breast_right">Right Breast</option>
                    </select>
                    {isEditBottle && (
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        placeholder={`Amount (${profile.volumeUnit})`}
                        className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    )}
                  </div>
                )}

                {ev.eventType === "diaper" && (
                  <select
                    value={editDiaperKind}
                    onChange={(e) => setEditDiaperKind(e.target.value as DiaperKind)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    <option value="wet">Pee</option>
                    <option value="dirty">Poop</option>
                    <option value="both">Both (Pee + Poop)</option>
                  </select>
                )}

                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  required={ev.eventType === "note"}
                  placeholder={
                    ev.eventType === "note"
                      ? "Event or note (e.g. Took a walk, First smile)"
                      : "Notes (optional)"
                  }
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}
