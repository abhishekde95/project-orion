import type { BabyProfile, CareEvent, DiaperKind, FeedMethod, VolumeUnit } from "./types";

const ML_PER_OZ = 29.5735;

export function mlToOz(ml: number): number {
  return Math.round((ml / ML_PER_OZ) * 10) / 10;
}

export function ozToMl(oz: number): number {
  return Math.round(oz * ML_PER_OZ);
}

export function formatVolume(ml: number | undefined, unit: VolumeUnit): string {
  if (!ml || ml <= 0) return "";
  return unit === "oz" ? `${mlToOz(ml)} oz` : `${Math.round(ml)} ml`;
}

export function formatDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatTimeShort(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Formats an ISO timestamp or epoch ms into a `datetime-local` input value in local timezone. */
export function toLocalDatetimeInput(value: string | number): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function diffMinutes(startIso: string, endMs: number): number {
  return Math.max(0, Math.round((endMs - new Date(startIso).getTime()) / 60000));
}

export function feedMethodLabel(method?: FeedMethod): string {
  switch (method) {
    case "breast_left":
      return "Left Breast";
    case "breast_right":
      return "Right Breast";
    case "bottle_milk":
      return "Bottle (Milk)";
    case "bottle_formula":
      return "Bottle (Formula)";
    default:
      return "Feed";
  }
}

export function diaperKindLabel(kind?: DiaperKind): string {
  switch (kind) {
    case "dirty":
      return "Poop";
    case "both":
      return "Both";
    case "wet":
    default:
      return "Pee";
  }
}

export interface HandoffStatus {
  activeNap: CareEvent | null;
  activeFeed: CareEvent | null;
  lastFeed: CareEvent | null;
  lastCompletedNap: CareEvent | null;
  lastDiaper: CareEvent | null;
  minsSinceLastFeed: number | null;
  nextFeedAt: Date | null;
  minsUntilNextFeed: number | null;
  suggestedBreastSide: "breast_left" | "breast_right";
  awakeMins: number | null;
  nextNapAt: Date | null;
  minsUntilNextNap: number | null;
  minsSinceLastDiaper: number | null;
}

/** Computes real-time handoff predictions and active timers from the event timeline. */
export function computeHandoffStatus(
  events: CareEvent[],
  profile: BabyProfile,
  nowMs: number = Date.now()
): HandoffStatus {
  const sorted = [...events].sort(
    (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
  );

  const activeNap =
    sorted.find((e) => e.eventType === "nap" && e.endedAt === null && e.source !== "keep_import") ??
    null;
  const activeFeed =
    sorted.find(
      (e) =>
        e.eventType === "feed" &&
        e.endedAt === null &&
        e.source !== "keep_import" &&
        (e.feedMethod === "breast_left" || e.feedMethod === "breast_right")
    ) ?? null;
  const lastFeed = sorted.find((e) => e.eventType === "feed") ?? null;
  const lastCompletedNap =
    sorted.find((e) => e.eventType === "nap" && e.endedAt !== null) ?? null;
  const lastDiaper = sorted.find((e) => e.eventType === "diaper") ?? null;

  const lastBreastFeed = sorted.find(
    (e) =>
      e.eventType === "feed" &&
      (e.feedMethod === "breast_left" || e.feedMethod === "breast_right")
  );
  const suggestedBreastSide =
    lastBreastFeed?.feedMethod === "breast_left" ? "breast_right" : "breast_left";

  const minsSinceLastFeed = lastFeed ? diffMinutes(lastFeed.startedAt, nowMs) : null;
  const nextFeedAt = lastFeed
    ? new Date(
        new Date(lastFeed.startedAt).getTime() + profile.feedIntervalMins * 60000
      )
    : null;
  const minsUntilNextFeed = nextFeedAt
    ? Math.round((nextFeedAt.getTime() - nowMs) / 60000)
    : null;

  let awakeMins: number | null = null;
  let nextNapAt: Date | null = null;
  let minsUntilNextNap: number | null = null;

  if (!activeNap && lastCompletedNap?.endedAt) {
    awakeMins = diffMinutes(lastCompletedNap.endedAt, nowMs);
    nextNapAt = new Date(
      new Date(lastCompletedNap.endedAt).getTime() + profile.wakeWindowMins * 60000
    );
    minsUntilNextNap = Math.round((nextNapAt.getTime() - nowMs) / 60000);
  }

  const minsSinceLastDiaper = lastDiaper
    ? diffMinutes(lastDiaper.startedAt, nowMs)
    : null;

  return {
    activeNap,
    activeFeed,
    lastFeed,
    lastCompletedNap,
    lastDiaper,
    minsSinceLastFeed,
    nextFeedAt,
    minsUntilNextFeed,
    suggestedBreastSide,
    awakeMins,
    nextNapAt,
    minsUntilNextNap,
    minsSinceLastDiaper,
  };
}
