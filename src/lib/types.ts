export type EventType = "feed" | "nap" | "diaper" | "note" | "pump";

export type FeedMethod =
  | "breast_left"
  | "breast_right"
  | "bottle_milk"
  | "bottle_formula";

export type DiaperKind = "wet" | "dirty" | "both";

export type VolumeUnit = "oz" | "ml";

export type ThemeMode = "dark" | "light";

export type EventSource = "app" | "keep_import";

export interface BabyProfile {
  id: string;
  name: string;
  birthDate: string;
  feedIntervalMins: number;
  wakeWindowMins: number;
  volumeUnit: VolumeUnit;
  caregiverName: string;
  partnerName?: string;
}

export interface CareEvent {
  id: string;
  babyId: string;
  eventType: EventType;
  startedAt: string;
  endedAt: string | null;
  feedMethod?: FeedMethod;
  amountMl?: number;
  diaperKind?: DiaperKind;
  loggedBy?: string;
  notes?: string;
  source: EventSource;
  importHash?: string;
}

export interface DailyTrendPoint {
  dayKey: string;
  label: string;
  feedCount: number;
  bottleMilkMl: number;
  bottleFormulaMl: number;
  totalBottleMl: number;
  pumpedMl: number;
  pumpCount: number;
  nursingMins: number;
  daySleepHours: number;
  nightSleepHours: number;
  totalSleepHours: number;
  wetOnlyDiapers: number;
  dirtyOnlyDiapers: number;
  bothDiapers: number;
  totalWetDiapers: number;
  totalDirtyDiapers: number;
}

export interface RhythmDayRow {
  dayKey: string;
  label: string;
  sleepBlocks: Array<{ startHour: number; endHour: number }>;
  feedHours: number[];
}
