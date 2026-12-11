import JSZip from "jszip";
import { ozToMl } from "./predictions";
import type { CareEvent, DiaperKind, FeedMethod } from "./types";

export interface KeepJsonNote {
  title?: string;
  textContent?: string;
  listContent?: Array<{ text?: string; isChecked?: boolean }>;
  createdTimestampUsec?: number;
  userEditedTimestampUsec?: number;
  isTrashed?: boolean;
}

export interface ParsedKeepCandidate {
  event: CareEvent;
  rawLine: string;
  noteTitle: string;
  isDuplicate: boolean;
}

export interface KeepParseResult {
  candidates: ParsedKeepCandidate[];
  unmatchedLines: Array<{ noteTitle: string; line: string }>;
  notesScanned: number;
}

function hashString(input: string): string {
  // Deterministic FNV-1a 64-bit style hex signature for client-side deduplication
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `keep_${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function parseDateHeader(line: string, fallbackYear: number): Date | null {
  const cleaned = line
    .trim()
    .replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/i, "")
    .replace(/[:\-\s]+$/, "")
    .trim();

  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }

  const slashOrDashMatch = cleaned.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  if (slashOrDashMatch) {
    const month = Number(slashOrDashMatch[1]);
    const day = Number(slashOrDashMatch[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const yearRaw = slashOrDashMatch[3];
      const year = yearRaw
        ? yearRaw.length === 2
          ? 2000 + Number(yearRaw)
          : Number(yearRaw)
        : fallbackYear;
      return new Date(year, month - 1, day);
    }
  }

  const monthMatch = cleaned.match(
    /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{2,4}))?$/i
  );
  if (monthMatch) {
    const months: Record<string, number> = {
      jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
      jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
    };
    const m = months[monthMatch[1].toLowerCase().slice(0, 4)] ?? months[monthMatch[1].toLowerCase().slice(0, 3)];
    const yearRaw = monthMatch[3];
    const year = yearRaw
      ? yearRaw.length === 2
        ? 2000 + Number(yearRaw)
        : Number(yearRaw)
      : fallbackYear;
    return new Date(year, m, Number(monthMatch[2]));
  }

  return null;
}

function extractDateFromTitle(title: string, fallbackYear: number): Date | null {
  const direct = parseDateHeader(title, fallbackYear);
  if (direct) return direct;

  const embedded = title.match(
    /\b(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{2,4})?)\b/i
  );
  if (embedded) {
    return parseDateHeader(embedded[1], fallbackYear);
  }
  return null;
}

type DayPeriodHint = "am" | "pm" | "night";

function parsePeriodHeader(line: string): DayPeriodHint | null {
  const cleaned = line
    .trim()
    .replace(/^\d+\s*[.)]\s+/, "")
    .replace(/^[-*•\[\]xX\s]+/, "")
    .replace(/[:\-\s]+$/, "")
    .trim()
    .toLowerCase();

  if (!cleaned) return null;
  if (/^(?:a\.?\s*m\.?|morning|early\s+morning)$/.test(cleaned)) return "am";
  if (/^(?:p\.?\s*m\.?|afternoon|evening)$/.test(cleaned)) return "pm";
  if (/^(?:night|nighttime|overnight|late\s+night)$/.test(cleaned)) return "night";
  return null;
}

function extractInlinePeriodHint(text: string): DayPeriodHint | null {
  const trimmed = text.trim();
  if (/^(?:a\.?\s*m\.?|morning)\s*[:\-]/i.test(trimmed)) return "am";
  if (/^(?:p\.?\s*m\.?|afternoon|evening)\s*[:\-]/i.test(trimmed)) return "pm";
  if (/^(?:night|nighttime|overnight)\s*[:\-]/i.test(trimmed)) return "night";

  const lower = trimmed.toLowerCase();
  if (/\b(?:in the morning|this morning|morning)\b/.test(lower)) return "am";
  if (/\b(?:in the afternoon|this afternoon|afternoon|in the evening|this evening|evening|tonight)\b/.test(lower)) {
    return "pm";
  }
  if (/\b(?:night|nighttime|overnight|midnight)\b/.test(lower)) return "night";
  return null;
}

interface ParsedClock {
  hour: number;
  minute: number;
  meridiem?: "am" | "pm";
}

function normalizeMeridiem(raw: string | undefined): "am" | "pm" | undefined {
  if (!raw) return undefined;
  const ch = raw.trim().toLowerCase()[0];
  if (ch === "p") return "pm";
  if (ch === "a") return "am";
  return undefined;
}

function parseClockTime(raw: string): ParsedClock | null {
  const cleaned = raw.trim();
  let hour: number;
  let minute: number;
  let meridiemRaw: string | undefined;

  const merPattern = "(a\\.?\\s*m\\.?|p\\.?\\s*m\\.?|a|p)";
  const colonMatch = cleaned.match(new RegExp(`^(\\d{1,2})[:.](\\d{2})\\s*${merPattern}?$`, "i"));
  if (colonMatch) {
    hour = Number(colonMatch[1]);
    minute = Number(colonMatch[2]);
    meridiemRaw = colonMatch[3];
  } else {
    const compactMatch = cleaned.match(new RegExp(`^(\\d{3,4})\\s*${merPattern}?$`, "i"));
    if (compactMatch) {
      const digits = compactMatch[1];
      const splitAt = digits.length === 3 ? 1 : 2;
      hour = Number(digits.slice(0, splitAt));
      minute = Number(digits.slice(splitAt));
      meridiemRaw = compactMatch[2];
    } else {
      const hourOnlyMatch = cleaned.match(new RegExp(`^(\\d{1,2})\\s*${merPattern}?$`, "i"));
      if (!hourOnlyMatch) return null;
      hour = Number(hourOnlyMatch[1]);
      minute = 0;
      meridiemRaw = hourOnlyMatch[2];
    }
  }

  if (minute > 59 || hour > 23) return null;
  if (meridiemRaw && (hour > 12 || hour === 0)) return null;

  return { hour, minute, meridiem: normalizeMeridiem(meridiemRaw) };
}

function clockToMinutesWithMeridiem(clock: ParsedClock, meridiem: "am" | "pm"): number {
  if (meridiem === "am") {
    return (clock.hour === 12 ? 0 : clock.hour) * 60 + clock.minute;
  }
  return (clock.hour === 12 ? 12 : clock.hour + 12) * 60 + clock.minute;
}

function inferPartnerMeridiem(startClock: ParsedClock, endClock: ParsedClock): void {
  if (!startClock.meridiem && endClock.meridiem) {
    if (startClock.hour === 0 || startClock.hour > 12) return;
    const endMins = clockToMinutesWithMeridiem(endClock, endClock.meridiem);
    const amDur = (endMins - clockToMinutesWithMeridiem(startClock, "am") + 1440) % 1440;
    const pmDur = (endMins - clockToMinutesWithMeridiem(startClock, "pm") + 1440) % 1440;
    if (amDur === 0 || pmDur === 0) {
      startClock.meridiem = endClock.meridiem;
    } else {
      startClock.meridiem = amDur <= pmDur ? "am" : "pm";
    }
  } else if (startClock.meridiem && !endClock.meridiem) {
    if (endClock.hour === 0 || endClock.hour > 12) return;
    const startMins = clockToMinutesWithMeridiem(startClock, startClock.meridiem);
    const amDur = (clockToMinutesWithMeridiem(endClock, "am") - startMins + 1440) % 1440;
    const pmDur = (clockToMinutesWithMeridiem(endClock, "pm") - startMins + 1440) % 1440;
    if (amDur === 0 || pmDur === 0) {
      endClock.meridiem = startClock.meridiem;
    } else {
      endClock.meridiem = amDur <= pmDur ? "am" : "pm";
    }
  }
}

function parseDurationMins(line: string): number | null {
  const hm = line.match(/(\d+)\s*h(?:ours?|rs?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?/i);
  if (hm) {
    return Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
  }
  const mOnly = line.match(/(?:^|\s)(\d+)\s*(?:mins?|minutes?|m)\b/i);
  if (mOnly) return Number(mOnly[1]);
  return null;
}

interface ExtractedTimes {
  startClock: ParsedClock | null;
  endClock: ParsedClock | null;
}

function extractTimesFromSegment(trimmed: string): ExtractedTimes {
  // Mask volume/duration/range-count quantities like "1.5 oz", "1/2 oz", "1-2 poops", "90 ml", "15 mins"
  const masked = trimmed
    .replace(/\b\d+\s*\/\s*\d+\s*(?:oz|ounces?|ml)\b/gi, " ")
    .replace(
      /(?<![:.])\b\d+(?:\.\d+)?\s*(?:oz|ounces?|ml|mins?|minutes?|hrs?|hours?)\b/gi,
      " "
    )
    .replace(
      /(?<![:.])\b\d+\s*[-–]\s*\d+\s*(?:diapers?|wet|dirty|pees?|poops?)\b/gi,
      " "
    )
    .replace(/#\d+/g, " ");

  // Compact concatenated 8-digit range like "10051014" -> "1005-1014"
  const concatRange = masked.match(/\b(\d{4})(\d{4})\b/);
  if (concatRange) {
    const startClock = parseClockTime(concatRange[1]);
    const endClock = parseClockTime(concatRange[2]);
    if (startClock && endClock) {
      return { startClock, endClock };
    }
  }

  // Standard range: "1220-1:15pm", "6-730am", "3:36 PM -348 PM", "734pm-745", "847- 853", "11:30-12:15pm"
  const merAtom = "(?:a\\.?\\s*m\\.?|p\\.?\\s*m\\.?|[ap](?!\\s*[&+/]\\s*[pd]\\b))";
  const timeAtom = `(?:\\d{1,2}[:.]\\d{2}|\\d{3,4}|\\d{1,2})\\s*${merAtom}?`;
  const rangeRegex = new RegExp(
    `(?:^|[\\s,(:/-])(${timeAtom})\\s*(?:[-–]|\\bto\\b)+\\s*(${timeAtom})(?=\\b|\\s|$|[,):/-])`,
    "i"
  );
  const rangeMatch = masked.match(rangeRegex);
  if (rangeMatch) {
    const startClock = parseClockTime(rangeMatch[1]);
    const endClock = parseClockTime(rangeMatch[2]);
    if (startClock && endClock) {
      inferPartnerMeridiem(startClock, endClock);
      return { startClock, endClock };
    }
  }

  // Open-ended range like "Nap 1-"
  const openRangeMatch = masked.match(
    new RegExp(`(?:^|[\\s,:])(\\d{1,2}(?:[:.]\\d{2})?|\\d{3,4})\\s*${merAtom}?\\s*[-–]\\s*$`, "i")
  );
  if (openRangeMatch) {
    const raw = `${openRangeMatch[1]}${openRangeMatch[2] ?? ""}`;
    const startClock = parseClockTime(raw);
    if (startClock) return { startClock, endClock: null };
  }

  // Single time with explicit ":" / AM-PM / 3-4 digits / "at <hour>" / "8p" / "8 p.m."
  const atHourMatch = masked.match(
    new RegExp(`\\bat\\s+(\\d{1,2}(?:[:.]\\d{2})?|\\d{3,4})\\s*${merAtom}?\\b`, "i")
  );
  if (atHourMatch) {
    const startClock = parseClockTime(`${atHourMatch[1]}${atHourMatch[2] ?? ""}`);
    if (startClock) return { startClock, endClock: null };
  }

  const singleMatch = masked.match(
    new RegExp(
      `(?:^|[\\s,(:/-])(\\d{1,2}[:.]\\d{2}\\s*${merAtom}?|\\d{1,2}\\s*(?:a\\.?\\s*m\\.?|p\\.?\\s*m\\.?)|\\d{1,2}[ap]|\\d{3,4}\\s*${merAtom}?)(?=\\b|\\s|$|[,):/-])`,
      "i"
    )
  );
  if (singleMatch) {
    const startClock = parseClockTime(singleMatch[1]);
    if (startClock) return { startClock, endClock: null };
  }

  return { startClock: null, endClock: null };
}

interface ClassifiedSegment {
  rawSegment: string;
  eventType: CareEvent["eventType"];
  feedMethod?: FeedMethod;
  amountMl?: number;
  diaperKind?: DiaperKind;
  times: ExtractedTimes;
  durationMins: number | null;
  preferMidnightContext: boolean;
  inlinePeriodHint: DayPeriodHint | null;
}

const DIAPER_WET_RE =
  /\b(wet|wets|pee|pees|peed|peeing|pe|urine|urinate|tinkle|wee|pipi|number\s*1|no\.?\s*1)\b|\b\d+(?:pee|wet)\b|💧|💦|(?<![a-z])(?:p(?=[&+/][pd]\b)|w(?=[&+/]d\b))/i;
const DIAPER_DIRTY_RE =
  /\b(dirty|dirties|poop|poops|pooped|pooping|poopy|poo|poos|stool|stools|bm|bms|soiled|messy|blowout|shart|meconium|caca|number\s*2|no\.?\s*2)\b|\b\d+(?:poop|poo|dirty)\b|💩|(?<![a-z])(?:[pw][&+/]d\b|p[&+/]p\b)/i;
const DIAPER_BOTH_EXPLICIT_RE =
  /\b(peepoop|pooppee)\b|(?<![a-z])(?:p\s*[&+/]\s*p|w\s*[&+/]\s*d|p\s*[&+/]\s*d)(?![a-z])/i;
const DIAPER_GENERIC_RE = /\b(diaper|diapers|diap|nappy|nappies)\b/i;

function detectDiaperSignals(lower: string): {
  hasSpecificDiaper: boolean;
  hasBothKeyword: boolean;
  hasWet: boolean;
  hasDirty: boolean;
} {
  const withoutSessionNums = lower.replace(
    /\b(?:nighttime\s+sleep|sleep|nap|naps|feed|feeds|feeding|bottle|bottles|pump|pumping|session|timer)\s*#\s*[12]\b/gi,
    " "
  );
  const hasHash1 = /(?:^|[\s,(+/&])#1(?![\d:])\b/.test(withoutSessionNums);
  const hasHash2 = /(?:^|[\s,(+/&])#2(?![\d:])\b/.test(withoutSessionNums);

  const hasWet = DIAPER_WET_RE.test(lower) || hasHash1;
  const hasDirty = DIAPER_DIRTY_RE.test(lower) || hasHash2;
  const hasBothKeyword =
    /\b(both|mixed|mix)\b/i.test(lower) || DIAPER_BOTH_EXPLICIT_RE.test(lower);
  const hasGeneric = DIAPER_GENERIC_RE.test(lower);
  const hasSpecificDiaper = hasWet || hasDirty || hasGeneric || DIAPER_BOTH_EXPLICIT_RE.test(lower);

  return { hasSpecificDiaper, hasBothKeyword, hasWet, hasDirty };
}

function classifySegment(segment: string): ClassifiedSegment[] {
  const trimmed = segment
    .replace(/^\d+\s*[.)]\s+/, "")
    .replace(/^[-*•\[\]xX\s]+/, "")
    .trim();
  if (!trimmed) return [];

  const lower = trimmed.toLowerCase();
  const times = extractTimesFromSegment(trimmed);
  const durationMins = parseDurationMins(trimmed);
  const inlinePeriodHint = extractInlinePeriodHint(trimmed);

  // Strip positional/relative phrases before checking feed/nap keywords so e.g. "pooped right after" or "pee before nap" stays a diaper
  const strippedForFeed = lower
    .replace(/\b(?:right\s+(?:after|before|now|away|around)|left\s+(?:over|behind))\b/gi, " ")
    .replace(/\b(?:before|after|pre|post)[\s-]+(?:feed|feeding|bottle|nurse|nursing)\b/gi, " ");
  const strippedForNap = lower.replace(
    /\b(?:before|after|pre|post)[\s-]+(?:nap|sleep|bed|bedtime)\b/gi,
    " "
  );

  const ozMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:oz|ounces?)\b/);
  const mlMatch = lower.match(/(\d+(?:\.\d+)?)\s*ml\b/);
  const hasPumpWord = /\b(pump|pumps|pumped|pumping)\b/i.test(lower);
  const hasExplicitFeedWord =
    /\b(feed|feeds|fed|feeding|bottle|bottles|formula|nurse|nursed|nursing|bf|latch|latched)\b/i.test(
      strippedForFeed
    );
  const isPump = hasPumpWord && !hasExplicitFeedWord;
  const isFeed =
    !isPump &&
    (Boolean(ozMatch || mlMatch) ||
      /\b(feed|feeds|fed|feeding|bottle|bottles|formula|milk|breast|breasts|nurse|nursed|nursing|bf|left|right|latch|latched|pumped|l|r)\b/i.test(
        strippedForFeed
      ));
  const isNap = /\b(nap|naps|napped|sleep|slept|asleep|bed|bedtime|crib|bassinet|nighttime)\b/i.test(
    strippedForNap
  );

  const diaper = detectDiaperSignals(lower);
  const isDiaper =
    diaper.hasSpecificDiaper || (diaper.hasBothKeyword && !isFeed && !isNap && !isPump);

  const results: ClassifiedSegment[] = [];

  // Build feed/pump/nap primary event if present
  let primaryType: CareEvent["eventType"] | null = null;
  if (isPump) primaryType = "pump";
  else if (isNap && !isFeed && !isDiaper) primaryType = "nap";
  else if (isDiaper && !isFeed && !isNap) primaryType = "diaper";
  else if (isFeed) primaryType = "feed";
  else if (isNap) primaryType = "nap";
  else if (isDiaper) primaryType = "diaper";

  if (!primaryType) return [];

  const buildDiaperKind = (): DiaperKind => {
    if (diaper.hasBothKeyword || (diaper.hasWet && diaper.hasDirty)) return "both";
    if (diaper.hasDirty) return "dirty";
    return "wet";
  };

  if (primaryType === "pump") {
    let amountMl: number | undefined;
    if (ozMatch) amountMl = ozToMl(Number(ozMatch[1]));
    else if (mlMatch) amountMl = Math.round(Number(mlMatch[1]));

    results.push({
      rawSegment: trimmed,
      eventType: "pump",
      amountMl,
      times,
      durationMins,
      preferMidnightContext: /\b(night|nighttime|midnight)\b/i.test(lower),
      inlinePeriodHint,
    });

    if (diaper.hasSpecificDiaper) {
      results.push({
        rawSegment: trimmed,
        eventType: "diaper",
        diaperKind: buildDiaperKind(),
        times,
        durationMins: null,
        preferMidnightContext: /\b(night|nighttime|midnight)\b/i.test(lower),
        inlinePeriodHint,
      });
    }
  } else if (primaryType === "feed") {
    let feedMethod: FeedMethod;
    let amountMl: number | undefined;
    if (ozMatch) amountMl = ozToMl(Number(ozMatch[1]));
    else if (mlMatch) amountMl = Math.round(Number(mlMatch[1]));

    if (/\bformula\b/i.test(lower)) feedMethod = "bottle_formula";
    else if (/\b(bottle|bottles|oz|ounces?|ml|pumped)\b/i.test(lower)) feedMethod = "bottle_milk";
    else if (/\bright\b|\br\b/i.test(strippedForFeed)) feedMethod = "breast_right";
    else if (/\bleft\b|\bl\b/i.test(strippedForFeed)) feedMethod = "breast_left";
    else feedMethod = amountMl ? "bottle_milk" : "breast_left";

    results.push({
      rawSegment: trimmed,
      eventType: "feed",
      feedMethod,
      amountMl,
      times,
      durationMins,
      preferMidnightContext: /\b(night|nighttime|midnight)\b/i.test(lower),
      inlinePeriodHint,
    });

    // If the same phrase also explicitly logged a diaper (e.g. "8:15am 3oz bottle + pee & poop"), emit the diaper too
    if (diaper.hasSpecificDiaper) {
      results.push({
        rawSegment: trimmed,
        eventType: "diaper",
        diaperKind: buildDiaperKind(),
        times,
        durationMins: null,
        preferMidnightContext: /\b(night|nighttime|midnight)\b/i.test(lower),
        inlinePeriodHint,
      });
    }
  } else if (primaryType === "nap") {
    results.push({
      rawSegment: trimmed,
      eventType: "nap",
      times,
      durationMins,
      preferMidnightContext: /\b(night|nighttime|midnight)\b/i.test(lower),
      inlinePeriodHint,
    });

    if (diaper.hasSpecificDiaper) {
      results.push({
        rawSegment: trimmed,
        eventType: "diaper",
        diaperKind: buildDiaperKind(),
        times,
        durationMins: null,
        preferMidnightContext: /\b(night|nighttime|midnight)\b/i.test(lower),
        inlinePeriodHint,
      });
    }
  } else {
    results.push({
      rawSegment: trimmed,
      eventType: "diaper",
      diaperKind: buildDiaperKind(),
      times,
      durationMins,
      preferMidnightContext: /\b(night|nighttime|midnight)\b/i.test(lower),
      inlinePeriodHint,
    });
  }

  return results;
}

function isPureDiaperNoTimeChunk(chunk: string): boolean {
  const cleaned = chunk.trim();
  if (!cleaned) return false;
  const times = extractTimesFromSegment(cleaned);
  if (times.startClock !== null) return false;
  const lower = cleaned.toLowerCase();
  const ozOrMl = /\d+(?:\.\d+)?\s*(?:oz|ounces?|ml)\b/i.test(lower);
  const feedOrNap =
    ozOrMl ||
    /\b(feed|feeds|fed|feeding|bottle|bottles|formula|milk|breast|nurse|nursed|bf|pump|pumps|pumped|pumping|nap|naps|sleep|slept|bed)\b/i.test(
      lower
    );
  if (feedOrNap) return false;
  const diaper = detectDiaperSignals(lower);
  return diaper.hasSpecificDiaper || diaper.hasBothKeyword;
}

function isDiaperOnlyChunk(chunk: string): boolean {
  const cleaned = chunk.trim();
  if (!cleaned) return false;
  const lower = cleaned.toLowerCase();
  const ozOrMl = /\d+(?:\.\d+)?\s*(?:oz|ounces?|ml)\b/i.test(lower);
  const feedOrNap =
    ozOrMl ||
    /\b(feed|feeds|fed|feeding|bottle|bottles|formula|milk|breast|nurse|nursed|bf|pump|pumps|pumped|pumping|nap|naps|sleep|slept|bed)\b/i.test(
      lower
    );
  if (feedOrNap) return false;
  const diaper = detectDiaperSignals(lower);
  return diaper.hasSpecificDiaper || diaper.hasBothKeyword;
}

function splitNoteLineSegments(line: string): string[] {
  const withoutListNum = line
    .replace(/^\s*\d+\s*[.)]\s+/, "")
    .replace(/^[-*•\[\]xX\s]+/, "")
    .trim();
  if (!withoutListNum) return [];

  // Join stray comma between L/R side marker and time, e.g. "L ,847- 853" -> "L 847- 853"
  const normalized = withoutListNum.replace(/\b([lr])\s*,\s*(\d)/gi, "$1 $2");
  const rawParts = normalized
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Step 1: Coalesce standalone time-only chunks (e.g. "8:15am, pee" or "pee, 8:15am") with their event chunk
  const withTimesAttached: string[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i];
    const hasTime = extractTimesFromSegment(part).startClock !== null;
    const hasEvent = classifySegment(part).length > 0;

    if (hasTime && !hasEvent) {
      if (i + 1 < rawParts.length) {
        rawParts[i + 1] = `${part} ${rawParts[i + 1]}`;
        continue;
      } else if (withTimesAttached.length > 0) {
        withTimesAttached[withTimesAttached.length - 1] = `${withTimesAttached[withTimesAttached.length - 1]} ${part}`;
        continue;
      }
    }
    withTimesAttached.push(part);
  }

  // Step 2: Coalesce adjacent comma-separated diaper words on the same line (e.g. "8:15am pee, poop" -> "8:15am pee, poop")
  const merged: string[] = [];
  for (const part of withTimesAttached) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      isDiaperOnlyChunk(prev) &&
      isDiaperOnlyChunk(part) &&
      (isPureDiaperNoTimeChunk(part) || isPureDiaperNoTimeChunk(prev))
    ) {
      merged[merged.length - 1] = `${prev}, ${part}`;
    } else {
      merged.push(part);
    }
  }

  return merged;
}

interface DraftSegment {
  dateKey: string;
  baseDate: Date;
  classified: ClassifiedSegment;
  periodHint: DayPeriodHint | null;
  rawLine: string;
  startMs: number | null;
  endMs: number | null;
}

function buildDateTime(baseDate: Date, totalMins: number): Date {
  const dayOffset = Math.floor(totalMins / 1440);
  const minsOfDay = ((totalMins % 1440) + 1440) % 1440;
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + dayOffset,
    Math.floor(minsOfDay / 60),
    minsOfDay % 60
  );
}

function getStartCandidates(
  clock: ParsedClock,
  periodHint: DayPeriodHint | null
): number[] {
  if (clock.meridiem) {
    return [clockToMinutesWithMeridiem(clock, clock.meridiem)];
  }
  if (clock.hour === 0 || clock.hour > 12) {
    return [clock.hour * 60 + clock.minute];
  }
  if (periodHint === "am") {
    return [clockToMinutesWithMeridiem(clock, "am")];
  }
  if (periodHint === "pm") {
    return [clockToMinutesWithMeridiem(clock, "pm")];
  }
  if (periodHint === "night") {
    const meridiem = clock.hour === 12 || clock.hour <= 5 ? "am" : "pm";
    return [clockToMinutesWithMeridiem(clock, meridiem)];
  }
  return [
    clockToMinutesWithMeridiem(clock, "am"),
    clockToMinutesWithMeridiem(clock, "pm"),
  ];
}

function resolveEndMinutes(endClock: ParsedClock, startMins: number): number {
  let endMins: number;
  if (endClock.meridiem) {
    endMins = clockToMinutesWithMeridiem(endClock, endClock.meridiem);
  } else if (endClock.hour === 0 || endClock.hour > 12) {
    endMins = endClock.hour * 60 + endClock.minute;
  } else {
    const startMod = ((startMins % 1440) + 1440) % 1440;
    const amCand = clockToMinutesWithMeridiem(endClock, "am");
    const pmCand = clockToMinutesWithMeridiem(endClock, "pm");
    const amDur = (amCand - startMod + 1440) % 1440 || 1440;
    const pmDur = (pmCand - startMod + 1440) % 1440 || 1440;
    endMins = amDur <= pmDur ? amCand : pmCand;
  }
  if (endMins < startMins) endMins += 1440;
  return endMins;
}

/** Resolves ambiguous 12-hour timestamps across a single day's drafts using period hints and monotonic flow. */
function resolveDayDraftTimes(dayDrafts: DraftSegment[], nowMs: number): void {
  const timed = dayDrafts.filter((d) => d.classified.times.startClock !== null);
  if (timed.length === 0) return;

  const futureCutoff = nowMs + 5 * 60000;
  const baseCandidates = timed.map((d) =>
    getStartCandidates(d.classified.times.startClock!, d.periodHint)
  );

  // Detect reverse-chronological logs (newest at top) when anchored timestamps strictly descend
  const anchored = baseCandidates.filter((c) => c.length === 1).map((c) => c[0]);
  let decTransitions = 0;
  let incTransitions = 0;
  for (let i = 1; i < anchored.length; i++) {
    if (anchored[i] < anchored[i - 1] - 30) decTransitions += 1;
    else if (anchored[i] > anchored[i - 1] + 30) incTransitions += 1;
  }
  const reverseOrder = decTransitions >= 2 && incTransitions === 0;

  // Allow leading evening entries (e.g. "8:55 PM to 1:55 AM" at the top of Dec 9) to start on the previous day
  const candidatesPerEntry = baseCandidates.map((cands, t) => {
    if (reverseOrder) return cands;
    const draft = timed[t];
    const clock = draft.classified.times.startClock!;
    const hasPmSignal =
      clock.meridiem === "pm" || draft.periodHint === "pm" || draft.periodHint === "night";
    if (!hasPmSignal) return cands;

    const hasFutureCand = cands.some(
      (m) => buildDateTime(draft.baseDate, m).getTime() > futureCutoff
    );
    if (timed.length < 2 && !hasFutureCand) return cands;

    const prevDayCands = cands
      .filter((m) => m >= 17 * 60 && m < 24 * 60)
      .map((m) => m - 1440);
    return prevDayCands.length > 0 ? [...cands, ...prevDayCands] : cands;
  });

  const dp: number[][] = [];
  const back: number[][] = [];

  for (let t = 0; t < timed.length; t++) {
    const cands = candidatesPerEntry[t];
    const draft = timed[t];
    const clock = draft.classified.times.startClock!;
    if (t === 0) {
      dp.push(
        cands.map((cand) => {
          const futurePenalty =
            buildDateTime(draft.baseDate, cand).getTime() > futureCutoff ? 500 : 0;
          if (cand < 0) return 10 + futurePenalty;
          if (baseCandidates[0].length === 1) return futurePenalty;
          if (clock.hour === 12) {
            const isAm = cand < 720;
            return (
              (draft.classified.preferMidnightContext ? (isAm ? 0 : 2) : isAm ? 2 : 0) +
              futurePenalty
            );
          }
          const isAm = cand < 720;
          return (reverseOrder ? (isAm ? 2 : 0) : isAm ? 0 : 2) + futurePenalty;
        })
      );
      back.push(new Array(cands.length).fill(-1));
      continue;
    }

    const prevCands = candidatesPerEntry[t - 1];
    const prevDraft = timed[t - 1];
    const rowCost = new Array(cands.length).fill(Infinity);
    const rowBack = new Array(cands.length).fill(0);

    for (let ci = 0; ci < cands.length; ci++) {
      const curr = cands[ci];
      const futurePenalty =
        buildDateTime(draft.baseDate, curr).getTime() > futureCutoff ? 500 : 0;
      for (let pi = 0; pi < prevCands.length; pi++) {
        const prev = prevCands[pi];
        // Previous-day candidates (< 0) are only valid as a leading prefix before same-day events start
        if (curr < 0 && prev >= 0) continue;

        const prevAnchor = prevDraft.classified.times.endClock
          ? resolveEndMinutes(prevDraft.classified.times.endClock, prev)
          : prev;
        const diff = reverseOrder ? prev - curr : curr - prevAnchor;
        let stepCost: number;
        if (diff >= 0) {
          stepCost = diff * 0.001;
        } else if (diff >= -30) {
          stepCost = 5 + Math.abs(diff) * 0.001;
        } else {
          stepCost = 1000 + Math.abs(diff) * 0.001;
        }
        if (curr < 0) stepCost += 10;

        const total = dp[t - 1][pi] + stepCost + futurePenalty;
        if (total < rowCost[ci]) {
          rowCost[ci] = total;
          rowBack[ci] = pi;
        }
      }
    }
    dp.push(rowCost);
    back.push(rowBack);
  }

  let bestIdx = 0;
  const lastRow = dp[timed.length - 1];
  for (let ci = 1; ci < lastRow.length; ci++) {
    if (lastRow[ci] < lastRow[bestIdx]) bestIdx = ci;
  }

  const chosenMins = new Array<number>(timed.length);
  for (let t = timed.length - 1; t >= 0; t--) {
    chosenMins[t] = candidatesPerEntry[t][bestIdx];
    bestIdx = back[t][bestIdx];
  }

  for (let t = 0; t < timed.length; t++) {
    const draft = timed[t];
    const startMins = chosenMins[t];
    draft.startMs = buildDateTime(draft.baseDate, startMins).getTime();
    if (draft.classified.times.endClock) {
      const endMins = resolveEndMinutes(draft.classified.times.endClock, startMins);
      draft.endMs = buildDateTime(draft.baseDate, endMins).getTime();
    }
  }
}

function finalizeEvent(
  draft: DraftSegment,
  babyId: string,
  segmentIdx: number
): CareEvent {
  const { classified, baseDate, startMs, endMs } = draft;
  const resolvedStartMs =
    startMs ??
    new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), 8, 0).getTime();
  const startedAt = new Date(resolvedStartMs);

  let endedAt: Date | null = endMs ? new Date(endMs) : null;
  if (!endedAt && classified.durationMins && classified.durationMins > 0) {
    endedAt = new Date(resolvedStartMs + classified.durationMins * 60000);
  }

  if (classified.eventType === "feed") {
    if (!endedAt) {
      if (classified.feedMethod === "breast_left" || classified.feedMethod === "breast_right") {
        endedAt = new Date(resolvedStartMs + 15 * 60000);
      } else {
        endedAt = startedAt;
      }
    }
  } else if (classified.eventType === "diaper" || classified.eventType === "pump") {
    endedAt = startedAt;
  } else if (classified.eventType === "nap" && !endedAt) {
    endedAt = new Date(resolvedStartMs + 45 * 60000);
  }

  const importHash = hashString(
    `${babyId}|${startedAt.toISOString()}|${classified.eventType}|${segmentIdx}|${classified.rawSegment}`
  );

  return {
    id: crypto.randomUUID(),
    babyId,
    eventType: classified.eventType,
    startedAt: startedAt.toISOString(),
    endedAt: endedAt ? endedAt.toISOString() : null,
    feedMethod: classified.feedMethod,
    amountMl: classified.amountMl,
    diaperKind: classified.diaperKind,
    notes: classified.rawSegment,
    source: "keep_import",
    importHash,
  };
}

/** Parses one or more Keep JSON note objects into structured care events with deduplication. */
export function parseKeepNotes(
  notes: KeepJsonNote[],
  babyId: string,
  existingHashes: Set<string>,
  nowMs: number = Date.now()
): KeepParseResult {
  const candidates: ParsedKeepCandidate[] = [];
  const unmatchedLines: Array<{ noteTitle: string; line: string }> = [];
  let notesScanned = 0;

  for (const note of notes) {
    if (note.isTrashed) continue;
    notesScanned += 1;

    const noteTitle = note.title?.trim() || "Untitled Keep Note";
    const fallbackMs = note.createdTimestampUsec
      ? Math.floor(note.createdTimestampUsec / 1000)
      : note.userEditedTimestampUsec
      ? Math.floor(note.userEditedTimestampUsec / 1000)
      : Date.now();
    const fallbackDate = new Date(fallbackMs);

    let currentDate =
      extractDateFromTitle(noteTitle, fallbackDate.getFullYear()) ?? fallbackDate;

    const lines: string[] = [];
    if (note.textContent) {
      lines.push(...note.textContent.split(/\r?\n/));
    }
    if (note.listContent) {
      for (const item of note.listContent) {
        if (item.text) lines.push(item.text);
      }
    }

    // Pass 1: Split into segments, classify, and gather period hints per day
    const drafts: DraftSegment[] = [];
    let lastDateKey = `${currentDate.getFullYear()}-${currentDate.getMonth()}-${currentDate.getDate()}`;
    let dayPeriodHint: DayPeriodHint | null = null;

    for (const raw of lines) {
      const cleaned = raw.trim();
      if (!cleaned) continue;

      const headerDate = parseDateHeader(cleaned, currentDate.getFullYear());
      if (headerDate) {
        currentDate = headerDate;
        lastDateKey = `${currentDate.getFullYear()}-${currentDate.getMonth()}-${currentDate.getDate()}`;
        dayPeriodHint = null;
        continue;
      }

      const periodHeader = parsePeriodHeader(cleaned);
      if (periodHeader) {
        dayPeriodHint = periodHeader;
        continue;
      }

      const dateKey = `${currentDate.getFullYear()}-${currentDate.getMonth()}-${currentDate.getDate()}`;
      if (dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        dayPeriodHint = null;
      }

      const linePeriodHint = extractInlinePeriodHint(cleaned);
      const segments = splitNoteLineSegments(cleaned);
      let matchedAnyInLine = false;
      let lineAnchorClock: ParsedClock | null = null;

      for (const seg of segments) {
        const classifiedList = classifySegment(seg);
        if (classifiedList.length === 0) continue;
        matchedAnyInLine = true;

        for (const classified of classifiedList) {
          if (classified.times.startClock) {
            lineAnchorClock = classified.times.endClock ?? classified.times.startClock;
          } else if (lineAnchorClock) {
            classified.times = { startClock: { ...lineAnchorClock }, endClock: null };
          }

          drafts.push({
            dateKey,
            baseDate: new Date(currentDate.getTime()),
            classified,
            periodHint: classified.inlinePeriodHint ?? linePeriodHint ?? dayPeriodHint,
            rawLine: cleaned,
            startMs: null,
            endMs: null,
          });
        }
      }

      const bodyWithoutNum = cleaned.replace(/^\d+\s*[.)]\s+/, "").trim();
      if (!matchedAnyInLine && /\d/.test(bodyWithoutNum)) {
        unmatchedLines.push({ noteTitle, line: cleaned });
      }
    }

    // Resolve AM/PM times per day block using period headers and monotonic day flow
    let dayStartIdx = 0;
    while (dayStartIdx < drafts.length) {
      let dayEndIdx = dayStartIdx + 1;
      while (
        dayEndIdx < drafts.length &&
        drafts[dayEndIdx].dateKey === drafts[dayStartIdx].dateKey
      ) {
        dayEndIdx += 1;
      }
      resolveDayDraftTimes(drafts.slice(dayStartIdx, dayEndIdx), nowMs);
      dayStartIdx = dayEndIdx;
    }

    // Guard against obvious AM/PM typo on nap end time (e.g. "1220-1:15pm" followed by 12:30am/1:45am)
    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      if (
        d.classified.eventType === "nap" &&
        d.startMs !== null &&
        d.endMs !== null &&
        d.endMs - d.startMs > 10 * 3600000
      ) {
        const nextAnchor = drafts.slice(i + 1).find((n) => n.startMs !== null)?.startMs;
        const shiftedEnd = d.endMs - 12 * 3600000;
        if (
          nextAnchor !== undefined &&
          nextAnchor !== null &&
          nextAnchor < d.endMs &&
          shiftedEnd > d.startMs
        ) {
          d.endMs = shiftedEnd;
        }
      }
    }

    // Pass 2: Interpolate untimestamped entries (e.g. "Pee diaper", "3 oz bottle", "Car nap")
    let i = 0;
    while (i < drafts.length) {
      if (drafts[i].startMs !== null) {
        i += 1;
        continue;
      }

      let j = i;
      while (j < drafts.length && drafts[j].startMs === null) {
        j += 1;
      }

      const prevDraft = i > 0 ? drafts[i - 1] : null;
      const nextDraft = j < drafts.length ? drafts[j] : null;
      const nextMs = nextDraft?.startMs ?? null;
      const rawPrevEnd = prevDraft?.endMs ?? prevDraft?.startMs ?? null;
      const prevMs =
        rawPrevEnd !== null && nextMs !== null && rawPrevEnd >= nextMs
          ? prevDraft?.startMs ?? rawPrevEnd
          : rawPrevEnd;
      const count = j - i;

      for (let k = 0; k < count; k++) {
        const target = drafts[i + k];
        let estMs: number;
        if (prevMs !== null && nextMs !== null && nextMs > prevMs) {
          estMs = Math.round(prevMs + ((k + 1) / (count + 1)) * (nextMs - prevMs));
        } else if (prevMs !== null) {
          estMs = prevMs + (k + 1) * 5 * 60000;
        } else if (nextMs !== null) {
          estMs = nextMs - (count - k) * 5 * 60000;
        } else {
          const base = target.baseDate;
          estMs =
            new Date(base.getFullYear(), base.getMonth(), base.getDate(), 8, 0).getTime() +
            k * 15 * 60000;
        }
        target.startMs = estMs;

        if (target.classified.eventType === "nap" && target.endMs === null && nextMs !== null) {
          const maxEnd = Math.max(estMs + 10 * 60000, nextMs - 60000);
          target.endMs = Math.min(estMs + 45 * 60000, maxEnd);
        }
      }

      i = j;
    }

    // Any entry resolved in the future compared to current time happened on the previous day
    for (const d of drafts) {
      if (d.startMs !== null && d.startMs > nowMs + 5 * 60000 && d.startMs - 86400000 <= nowMs) {
        d.startMs -= 86400000;
        if (d.endMs !== null) d.endMs -= 86400000;
      }
    }

    drafts.forEach((draft, idx) => {
      const event = finalizeEvent(draft, babyId, idx);
      const isDuplicate = Boolean(event.importHash && existingHashes.has(event.importHash));
      candidates.push({ event, rawLine: draft.rawLine, noteTitle, isDuplicate });
    });
  }

  return { candidates, unmatchedLines, notesScanned };
}

/** Extracts Keep JSON notes from a Google Takeout .zip archive or .json files. */
export async function extractKeepNotesFromFiles(files: FileList | File[]): Promise<KeepJsonNote[]> {
  const notes: KeepJsonNote[] = [];

  for (const file of Array.from(files)) {
    if (file.name.toLowerCase().endsWith(".zip")) {
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files).filter(
        (entry) => !entry.dir && entry.name.toLowerCase().endsWith(".json")
      );
      for (const entry of entries) {
        try {
          const text = await entry.async("string");
          const parsed = JSON.parse(text) as KeepJsonNote;
          if (parsed && (parsed.textContent || parsed.listContent || parsed.title)) {
            notes.push(parsed);
          }
        } catch {
          // Skip non-Keep metadata JSON files inside Takeout archive
        }
      }
    } else if (file.name.toLowerCase().endsWith(".json")) {
      const text = await file.text();
      const parsed = JSON.parse(text) as KeepJsonNote | KeepJsonNote[];
      if (Array.isArray(parsed)) notes.push(...parsed);
      else notes.push(parsed);
    }
  }

  return notes;
}
