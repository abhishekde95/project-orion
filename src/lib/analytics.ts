import type { CareEvent, DailyTrendPoint, RhythmDayRow } from "./types";

/** Formats a Date into local YYYY-MM-DD so charts group cleanly in the parent's timezone. */
export function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildDayWindow(days: number, now: Date): Array<{ dayKey: string; label: string; startMs: number; endMs: number }> {
  const count = Math.max(1, Math.min(90, Math.floor(days)));
  const result = [];
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  for (let i = count - 1; i >= 0; i--) {
    const dayStart = new Date(todayMidnight);
    dayStart.setDate(todayMidnight.getDate() - i);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayStart.getDate() + 1);

    result.push({
      dayKey: toLocalDayKey(dayStart),
      label: dayStart.toLocaleDateString([], { month: "short", day: "numeric" }),
      startMs: dayStart.getTime(),
      endMs: dayEnd.getTime(),
    });
  }
  return result;
}

/** Splits an overlapping sleep interval into daytime (07:00-19:00) and nighttime minutes for a specific day. */
function allocateDayNightSleep(
  segStartMs: number,
  segEndMs: number,
  dayStartMs: number
): { dayMins: number; nightMins: number } {
  const morningCutoff = dayStartMs + 7 * 3600000;
  const eveningCutoff = dayStartMs + 19 * 3600000;

  const dayOverlapStart = Math.max(segStartMs, morningCutoff);
  const dayOverlapEnd = Math.min(segEndMs, eveningCutoff);
  const dayMins = Math.max(0, (dayOverlapEnd - dayOverlapStart) / 60000);
  const totalMins = Math.max(0, (segEndMs - segStartMs) / 60000);

  return {
    dayMins,
    nightMins: Math.max(0, totalMins - dayMins),
  };
}

/** Aggregates feed, sleep, and diaper totals across the last `days` calendar days. */
export function computeDailyTrends(
  events: CareEvent[],
  days: number,
  now: Date = new Date()
): DailyTrendPoint[] {
  const windowDays = buildDayWindow(days, now);
  const map = new Map<string, DailyTrendPoint>();

  for (const w of windowDays) {
    map.set(w.dayKey, {
      dayKey: w.dayKey,
      label: w.label,
      feedCount: 0,
      bottleMilkMl: 0,
      bottleFormulaMl: 0,
      totalBottleMl: 0,
      pumpedMl: 0,
      pumpCount: 0,
      nursingMins: 0,
      daySleepHours: 0,
      nightSleepHours: 0,
      totalSleepHours: 0,
      wetOnlyDiapers: 0,
      dirtyOnlyDiapers: 0,
      bothDiapers: 0,
      totalWetDiapers: 0,
      totalDirtyDiapers: 0,
    });
  }

  for (const ev of events) {
    const startMs = new Date(ev.startedAt).getTime();
    if (Number.isNaN(startMs)) continue;

    if (ev.eventType === "nap") {
      const endMs = ev.endedAt ? new Date(ev.endedAt).getTime() : now.getTime();
      if (endMs <= startMs) continue;

      for (const w of windowDays) {
        const overlapStart = Math.max(startMs, w.startMs);
        const overlapEnd = Math.min(endMs, w.endMs);
        if (overlapEnd <= overlapStart) continue;

        const point = map.get(w.dayKey);
        if (!point) continue;

        const { dayMins, nightMins } = allocateDayNightSleep(overlapStart, overlapEnd, w.startMs);
        point.daySleepHours += dayMins / 60;
        point.nightSleepHours += nightMins / 60;
        point.totalSleepHours += (dayMins + nightMins) / 60;
      }
      continue;
    }

    const dayKey = toLocalDayKey(new Date(startMs));
    const point = map.get(dayKey);
    if (!point) continue;

    if (ev.eventType === "feed") {
      point.feedCount += 1;
      const ml = ev.amountMl ?? 0;
      if (ev.feedMethod === "bottle_milk") {
        point.bottleMilkMl += ml;
        point.totalBottleMl += ml;
      } else if (ev.feedMethod === "bottle_formula") {
        point.bottleFormulaMl += ml;
        point.totalBottleMl += ml;
      } else if (ev.endedAt) {
        const mins = Math.max(0, (new Date(ev.endedAt).getTime() - startMs) / 60000);
        point.nursingMins += mins;
      }
    } else if (ev.eventType === "pump") {
      point.pumpCount += 1;
      point.pumpedMl += ev.amountMl ?? 0;
    } else if (ev.eventType === "diaper") {
      if (ev.diaperKind === "wet") {
        point.wetOnlyDiapers += 1;
        point.totalWetDiapers += 1;
      } else if (ev.diaperKind === "dirty") {
        point.dirtyOnlyDiapers += 1;
        point.totalDirtyDiapers += 1;
      } else if (ev.diaperKind === "both") {
        point.bothDiapers += 1;
        point.totalWetDiapers += 1;
        point.totalDirtyDiapers += 1;
      }
    }
  }

  return Array.from(map.values()).map((p) => ({
    ...p,
    daySleepHours: Math.round(p.daySleepHours * 10) / 10,
    nightSleepHours: Math.round(p.nightSleepHours * 10) / 10,
    totalSleepHours: Math.round(p.totalSleepHours * 10) / 10,
    nursingMins: Math.round(p.nursingMins),
    bottleMilkMl: Math.round(p.bottleMilkMl),
    bottleFormulaMl: Math.round(p.bottleFormulaMl),
    totalBottleMl: Math.round(p.totalBottleMl),
    pumpedMl: Math.round(p.pumpedMl),
  }));
}

/** Builds a 24-hour sleep block & feed marker view per day for circadian pattern spotting. */
export function build24HourRhythm(
  events: CareEvent[],
  days: number,
  now: Date = new Date()
): RhythmDayRow[] {
  const windowDays = buildDayWindow(days, now);
  const rows = new Map<string, RhythmDayRow>();

  for (const w of windowDays) {
    rows.set(w.dayKey, {
      dayKey: w.dayKey,
      label: w.label,
      sleepBlocks: [],
      feedHours: [],
    });
  }

  for (const ev of events) {
    const startMs = new Date(ev.startedAt).getTime();
    if (Number.isNaN(startMs)) continue;

    if (ev.eventType === "nap") {
      const endMs = ev.endedAt ? new Date(ev.endedAt).getTime() : now.getTime();
      for (const w of windowDays) {
        const overlapStart = Math.max(startMs, w.startMs);
        const overlapEnd = Math.min(endMs, w.endMs);
        if (overlapEnd <= overlapStart) continue;
        rows.get(w.dayKey)?.sleepBlocks.push({
          startHour: (overlapStart - w.startMs) / 3600000,
          endHour: (overlapEnd - w.startMs) / 3600000,
        });
      }
    } else if (ev.eventType === "feed") {
      const startDate = new Date(startMs);
      const row = rows.get(toLocalDayKey(startDate));
      if (row) {
        const hour = startDate.getHours() + startDate.getMinutes() / 60;
        row.feedHours.push(hour);
      }
    }
  }

  return Array.from(rows.values());
}

export function getTodaySummary(events: CareEvent[], now: Date = new Date()) {
  const today = computeDailyTrends(events, 1, now)[0];
  return (
    today ?? {
      dayKey: toLocalDayKey(now),
      label: "Today",
      feedCount: 0,
      bottleMilkMl: 0,
      bottleFormulaMl: 0,
      totalBottleMl: 0,
      pumpedMl: 0,
      pumpCount: 0,
      nursingMins: 0,
      daySleepHours: 0,
      nightSleepHours: 0,
      totalSleepHours: 0,
      wetOnlyDiapers: 0,
      dirtyOnlyDiapers: 0,
      bothDiapers: 0,
      totalWetDiapers: 0,
      totalDirtyDiapers: 0,
    }
  );
}
