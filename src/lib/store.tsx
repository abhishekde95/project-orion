"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  createOrionSpreadsheet,
  ensureOrionSheetTabs,
  extractSpreadsheetId,
  pullFromGoogleSheet,
  pushToGoogleSheet,
  requestGoogleAccessToken,
  type SheetEventRecord,
} from "./googleSheets";
import { getSupabaseClient } from "./supabase";
import type {
  BabyProfile,
  CareEvent,
  DiaperKind,
  FeedMethod,
  ThemeMode,
  VolumeUnit,
} from "./types";

const PROFILE_KEY = "orion_baby_profile_v1";
const EVENTS_KEY = "orion_care_events_v1";
const GOOGLE_CONFIG_KEY = "orion_google_sync_v1";
const GOOGLE_TOKEN_KEY = "orion_google_token_v1";
const TOMBSTONES_KEY = "orion_deleted_events_v1";
const SYNCED_IDS_KEY = "orion_synced_ids_v1";
const THEME_KEY = "orion_theme_v1";

const DEFAULT_GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";
const DEFAULT_GOOGLE_SHEET_ID = extractSpreadsheetId(process.env.NEXT_PUBLIC_GOOGLE_SHEET_ID ?? "");

const DEFAULT_PROFILE: BabyProfile = {
  id: "",
  name: "Baby Orion",
  birthDate: new Date().toISOString().slice(0, 10),
  feedIntervalMins: 150,
  wakeWindowMins: 60,
  volumeUnit: "oz",
  caregiverName: "Parent 1",
  partnerName: "Parent 2",
};

export interface GoogleSyncConfig {
  clientId: string;
  spreadsheetId: string;
}

interface GoogleTokenCache {
  accessToken: string;
  expiresAt: number;
}

interface OrionContextValue {
  ready: boolean;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  profile: BabyProfile;
  events: CareEvent[];
  supabaseConfigured: boolean;
  supabaseUserEmail: string | null;
  supabaseActive: boolean;
  syncStatus: string | null;
  signInSupabase: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOutSupabase: () => Promise<void>;
  googleConfig: GoogleSyncConfig;
  googleConnected: boolean;
  googleSyncStatus: string | null;
  setGoogleConfig: (patch: Partial<GoogleSyncConfig>) => void;
  connectGoogle: () => Promise<void>;
  disconnectGoogle: () => void;
  createGoogleSheet: () => Promise<string | null>;
  syncGoogleNow: () => Promise<void>;
  updateProfile: (patch: Partial<BabyProfile>) => void;
  switchFamilyId: (newBabyId: string, moveLocalEvents: boolean) => boolean;
  syncNow: () => Promise<void>;
  startTimer: (type: "nap" | "feed", feedMethod?: FeedMethod) => void;
  stopTimer: (eventId: string) => void;
  logBottle: (method: "bottle_milk" | "bottle_formula", amountMl: number, atIso?: string) => void;
  logPump: (amountMl: number, atIso?: string, notes?: string) => void;
  logDiaper: (kind: DiaperKind, atIso?: string) => void;
  logNote: (text: string, atIso?: string) => void;
  addPastEvent: (event: Omit<CareEvent, "id" | "babyId">) => void;
  bulkImportEvents: (newEvents: CareEvent[]) => number;
  updateEvent: (id: string, patch: Partial<CareEvent>) => void;
  deleteEvent: (id: string) => void;
  loadDemoData: () => void;
  clearKeepImports: () => void;
  clearAllEvents: () => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toBabyRow(profile: BabyProfile) {
  return {
    id: profile.id,
    name: profile.name,
    birth_date: profile.birthDate,
    target_feed_interval_mins: profile.feedIntervalMins,
    target_wake_window_mins: profile.wakeWindowMins,
    volume_unit: profile.volumeUnit,
  };
}

function mergeEvents(primary: CareEvent[], secondary: CareEvent[]): CareEvent[] {
  const seenIds = new Set<string>();
  const seenHashes = new Set<string>();
  const out: CareEvent[] = [];

  for (const ev of [...primary, ...secondary]) {
    if (seenIds.has(ev.id)) continue;
    if (ev.importHash && seenHashes.has(ev.importHash)) continue;
    seenIds.add(ev.id);
    if (ev.importHash) seenHashes.add(ev.importHash);
    out.push(ev);
  }
  return sortEventsDesc(out);
}

const OrionContext = createContext<OrionContextValue | null>(null);

function toDbRow(ev: CareEvent) {
  return {
    id: ev.id,
    baby_id: ev.babyId,
    event_type: ev.eventType,
    started_at: ev.startedAt,
    ended_at: ev.endedAt,
    feed_method: ev.feedMethod ?? null,
    amount_ml: ev.amountMl ?? null,
    diaper_kind: ev.diaperKind ?? null,
    logged_by_name: ev.loggedBy ?? null,
    notes: ev.notes ?? null,
    source: ev.source,
    import_hash: ev.importHash ?? null,
  };
}

function fromDbRow(row: Record<string, unknown>): CareEvent {
  return {
    id: String(row.id),
    babyId: String(row.baby_id),
    eventType: row.event_type as CareEvent["eventType"],
    startedAt: String(row.started_at),
    endedAt: row.ended_at ? String(row.ended_at) : null,
    feedMethod: (row.feed_method as FeedMethod | null) ?? undefined,
    amountMl: row.amount_ml != null ? Number(row.amount_ml) : undefined,
    diaperKind: (row.diaper_kind as DiaperKind | null) ?? undefined,
    loggedBy: (row.logged_by_name as string | null) ?? undefined,
    notes: (row.notes as string | null) ?? undefined,
    source: (row.source as CareEvent["source"]) ?? "app",
    importHash: (row.import_hash as string | null) ?? undefined,
  };
}

function sortEventsDesc(list: CareEvent[]): CareEvent[] {
  return [...list].sort(
    (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
  );
}

/** Generates realistic 10-day newborn history so charts & timeline can be previewed immediately. */
function generateDemoEvents(babyId: string): CareEvent[] {
  const now = new Date();
  const demo: CareEvent[] = [];

  for (let dayOffset = 9; dayOffset >= 0; dayOffset--) {
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffset);
    const makeTime = (hour: number, min: number) => {
      const d = new Date(base);
      d.setHours(hour, min, 0, 0);
      return d;
    };

    // Night sleep segments + daytime naps
    const sleepSlots: Array<[number, number, number]> = [
      [0, 30, 140],
      [3, 30, 150],
      [8, 45, 55],
      [11, 15, 70],
      [14, 10, 65],
      [17, 0, 45],
      [20, 30, 180],
    ];

    for (const [h, m, dur] of sleepSlots) {
      const start = makeTime(h, m);
      const end = new Date(start.getTime() + dur * 60000);
      if (start.getTime() > now.getTime()) continue;
      const clampedEnd = end.getTime() > now.getTime() ? now : end;
      demo.push({
        id: crypto.randomUUID(),
        babyId,
        eventType: "nap",
        startedAt: start.toISOString(),
        endedAt: clampedEnd.toISOString(),
        loggedBy: h < 7 || h >= 19 ? "Parent 1" : "Parent 2",
        source: dayOffset > 2 ? "keep_import" : "app",
      });
    }

    // Feeds across 24 hours (~8 feeds/day)
    const feedHours = [0, 3, 6, 9, 12, 15, 18, 21];
    feedHours.forEach((h, idx) => {
      const start = makeTime(h, 15);
      if (start.getTime() > now.getTime()) return;
      const isBottle = idx % 3 === 1;
      const method: FeedMethod = isBottle
        ? idx % 2 === 0
          ? "bottle_formula"
          : "bottle_milk"
        : idx % 2 === 0
        ? "breast_left"
        : "breast_right";

      demo.push({
        id: crypto.randomUUID(),
        babyId,
        eventType: "feed",
        startedAt: start.toISOString(),
        endedAt: new Date(start.getTime() + 16 * 60000).toISOString(),
        feedMethod: method,
        amountMl: isBottle ? 85 + (dayOffset % 3) * 10 : undefined,
        loggedBy: idx % 2 === 0 ? "Parent 2" : "Parent 1",
        source: dayOffset > 2 ? "keep_import" : "app",
      });
    });

    // Diapers (~7-9/day)
    const diaperKinds: DiaperKind[] = ["wet", "both", "wet", "dirty", "wet", "wet", "both", "wet"];
    diaperKinds.forEach((kind, idx) => {
      const at = makeTime(idx * 3 + 1, 5);
      if (at.getTime() > now.getTime()) return;
      demo.push({
        id: crypto.randomUUID(),
        babyId,
        eventType: "diaper",
        startedAt: at.toISOString(),
        endedAt: at.toISOString(),
        diaperKind: kind,
        loggedBy: idx % 2 === 0 ? "Parent 1" : "Parent 2",
        source: dayOffset > 2 ? "keep_import" : "app",
      });
    });

    // Pumping sessions (~3/day)
    const pumpSlots: Array<[number, number, number]> = [
      [7, 30, 110 + (dayOffset % 3) * 15],
      [13, 30, 95 + ((dayOffset + 1) % 3) * 15],
      [20, 0, 105 + ((dayOffset + 2) % 2) * 15],
    ];
    for (const [h, m, ml] of pumpSlots) {
      const at = makeTime(h, m);
      if (at.getTime() > now.getTime()) continue;
      demo.push({
        id: crypto.randomUUID(),
        babyId,
        eventType: "pump",
        startedAt: at.toISOString(),
        endedAt: at.toISOString(),
        amountMl: ml,
        loggedBy: "Parent 2",
        source: dayOffset > 2 ? "keep_import" : "app",
      });
    }
  }

  return sortEventsDesc(demo);
}

function reconcileSheetData(
  remoteRecords: SheetEventRecord[],
  localEvents: CareEvent[],
  localTombstones: Record<string, string>,
  preferLocalEdits: boolean
): {
  activeEvents: CareEvent[];
  mergedRecords: SheetEventRecord[];
  mergedTombstones: Record<string, string>;
  needsPush: boolean;
} {
  const mergedTombstones: Record<string, string> = { ...localTombstones };
  const byId = new Map<string, CareEvent>();
  const seenHashes = new Set<string>();
  const remoteActiveIds = new Set<string>();

  for (const rec of remoteRecords) {
    if (rec.deletedAt) {
      mergedTombstones[rec.event.id] = rec.deletedAt;
      continue;
    }
    if (mergedTombstones[rec.event.id]) continue;
    remoteActiveIds.add(rec.event.id);
    byId.set(rec.event.id, rec.event);
    if (rec.event.importHash) seenHashes.add(rec.event.importHash);
  }

  let needsPush = false;
  for (const id of Object.keys(localTombstones)) {
    const remoteRec = remoteRecords.find((r) => r.event.id === id);
    if (remoteRec && !remoteRec.deletedAt) needsPush = true;
  }

  for (const local of localEvents) {
    if (mergedTombstones[local.id]) continue;
    const existing = byId.get(local.id);
    if (existing) {
      if (preferLocalEdits) {
        if (JSON.stringify(existing) !== JSON.stringify(local)) {
          byId.set(local.id, local);
          needsPush = true;
        }
      } else if (existing.endedAt === null && local.endedAt !== null) {
        byId.set(local.id, local);
        needsPush = true;
      }
      continue;
    }
    if (local.importHash && seenHashes.has(local.importHash)) {
      continue;
    }
    byId.set(local.id, local);
    if (local.importHash) seenHashes.add(local.importHash);
    if (!remoteActiveIds.has(local.id)) needsPush = true;
  }

  const activeEvents = sortEventsDesc(Array.from(byId.values()));
  const deletedRecords: SheetEventRecord[] = [];
  for (const rec of remoteRecords) {
    if (mergedTombstones[rec.event.id]) {
      deletedRecords.push({ event: rec.event, deletedAt: mergedTombstones[rec.event.id] });
    }
  }
  for (const [id, deletedAt] of Object.entries(mergedTombstones)) {
    if (!remoteRecords.some((r) => r.event.id === id)) {
      const stub = localEvents.find((e) => e.id === id);
      if (stub) {
        deletedRecords.push({ event: stub, deletedAt });
        needsPush = true;
      }
    }
  }

  const mergedRecords: SheetEventRecord[] = [
    ...activeEvents.map((event) => ({ event })),
    ...deletedRecords,
  ];

  return { activeEvents, mergedRecords, mergedTombstones, needsPush };
}

export function OrionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [profile, setProfile] = useState<BabyProfile>(DEFAULT_PROFILE);
  const [events, setEvents] = useState<CareEvent[]>([]);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [googleConfig, setGoogleConfigState] = useState<GoogleSyncConfig>({
    clientId: DEFAULT_GOOGLE_CLIENT_ID,
    spreadsheetId: DEFAULT_GOOGLE_SHEET_ID,
  });
  const [googleToken, setGoogleToken] = useState<GoogleTokenCache | null>(null);
  const [googleSyncStatus, setGoogleSyncStatus] = useState<string | null>(null);
  const [tombstones, setTombstones] = useState<Record<string, string>>({});
  const [supabaseUserEmail, setSupabaseUserEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(() => !getSupabaseClient());

  const supabase = getSupabaseClient();
  const supabaseConfigured = Boolean(supabase);
  const supabaseActive = Boolean(supabase && supabaseUserEmail);

  const supabaseUserEmailRef = useRef<string | null>(null);
  supabaseUserEmailRef.current = supabaseUserEmail;

  const eventsRef = useRef<CareEvent[]>([]);
  eventsRef.current = events;
  const profileRef = useRef<BabyProfile>(DEFAULT_PROFILE);
  profileRef.current = profile;
  const googleConfigRef = useRef<GoogleSyncConfig>(googleConfig);
  googleConfigRef.current = googleConfig;
  const googleTokenRef = useRef<GoogleTokenCache | null>(googleToken);
  googleTokenRef.current = googleToken;
  const tombstonesRef = useRef<Record<string, string>>(tombstones);
  tombstonesRef.current = tombstones;
  const syncedIdsRef = useRef<Set<string>>(new Set());
  const dirtyEditIdsRef = useRef<Set<string>>(new Set());
  const supabaseSyncLockRef = useRef<Promise<void> | null>(null);
  const googleDirtyRef = useRef(false);
  const googleSyncLockRef = useRef<Promise<void> | null>(null);
  const googleDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistSyncedIds = useCallback((ids: Set<string>) => {
    try {
      localStorage.setItem(SYNCED_IDS_KEY, JSON.stringify(Array.from(ids).slice(-4000)));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const googleConnected = Boolean(googleToken && googleToken.expiresAt > Date.now());

  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem(PROFILE_KEY);
      if (savedProfile) {
        const parsed = JSON.parse(savedProfile) as Partial<BabyProfile>;
        const validId = parsed.id && UUID_RE.test(parsed.id) ? parsed.id : crypto.randomUUID();
        setProfile({ ...DEFAULT_PROFILE, ...parsed, id: validId });
      } else {
        setProfile({ ...DEFAULT_PROFILE, id: crypto.randomUUID() });
      }
      const savedEvents = localStorage.getItem(EVENTS_KEY);
      if (savedEvents) {
        setEvents(sortEventsDesc(JSON.parse(savedEvents)));
      }
      const savedGoogleCfg = localStorage.getItem(GOOGLE_CONFIG_KEY);
      if (savedGoogleCfg) {
        const parsed = JSON.parse(savedGoogleCfg) as Partial<GoogleSyncConfig>;
        setGoogleConfigState({
          clientId: parsed.clientId || DEFAULT_GOOGLE_CLIENT_ID,
          spreadsheetId: extractSpreadsheetId(parsed.spreadsheetId || DEFAULT_GOOGLE_SHEET_ID),
        });
      }
      const savedToken = localStorage.getItem(GOOGLE_TOKEN_KEY);
      if (savedToken) {
        const parsed = JSON.parse(savedToken) as GoogleTokenCache;
        if (parsed.accessToken && parsed.expiresAt > Date.now()) {
          setGoogleToken(parsed);
        }
      }
      const savedTombstones = localStorage.getItem(TOMBSTONES_KEY);
      if (savedTombstones) {
        const parsed = JSON.parse(savedTombstones) as Record<string, string>;
        setTombstones(parsed);
        tombstonesRef.current = parsed;
      }
      const savedSyncedIds = localStorage.getItem(SYNCED_IDS_KEY);
      if (savedSyncedIds) {
        syncedIdsRef.current = new Set(JSON.parse(savedSyncedIds) as string[]);
      }
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === "light" || savedTheme === "dark") {
        setThemeState(savedTheme);
      }
    } catch {
      // Fallback safely if localStorage is unavailable or malformed
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore quota errors
    }
  }, [profile, ready]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
    } catch {
      // Ignore quota errors
    }
  }, [events, ready]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(GOOGLE_CONFIG_KEY, JSON.stringify(googleConfig));
    } catch {
      // Ignore quota errors
    }
  }, [googleConfig, ready]);

  useEffect(() => {
    if (!ready) return;
    try {
      if (googleToken) localStorage.setItem(GOOGLE_TOKEN_KEY, JSON.stringify(googleToken));
      else localStorage.removeItem(GOOGLE_TOKEN_KEY);
    } catch {
      // Ignore quota errors
    }
  }, [googleToken, ready]);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(tombstones));
    } catch {
      // Ignore quota errors
    }
  }, [tombstones, ready]);

  useEffect(() => {
    if (!ready) return;
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = theme;
    const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = isDark ? "#05070d" : "#f8fafc";
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore quota errors
    }
  }, [theme, ready]);

  const setTheme = useCallback((nextTheme: ThemeMode) => {
    setThemeState(nextTheme);
  }, []);

  // Restore Supabase Auth session & react to sign-in / sign-out / token refresh
  useEffect(() => {
    if (!supabase) {
      setAuthChecked(true);
      return;
    }
    let mounted = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const email = data.session?.user?.email ?? null;
      supabaseUserEmailRef.current = email;
      setSupabaseUserEmail(email);
      setAuthChecked(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const email = session?.user?.email ?? null;
      supabaseUserEmailRef.current = email;
      setSupabaseUserEmail(email);
      if (!email) {
        setSyncStatus(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const signInSupabase = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      if (!supabase) {
        return { ok: false, error: "Supabase is not configured on this deployment." };
      }
      const cleanedEmail = email.trim();
      if (!cleanedEmail || !password) {
        return { ok: false, error: "Enter both email and password." };
      }
      setSyncStatus("Signing in...");
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanedEmail,
        password,
      });
      if (error) {
        setSyncStatus(null);
        return { ok: false, error: error.message };
      }
      const signedInEmail = data.user?.email ?? cleanedEmail;
      supabaseUserEmailRef.current = signedInEmail;
      setSupabaseUserEmail(signedInEmail);
      return { ok: true };
    },
    [supabase]
  );

  const signOutSupabase = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    supabaseUserEmailRef.current = null;
    setSupabaseUserEmail(null);
    setSyncStatus(null);
  }, [supabase]);

  const pushEventsInChunks = useCallback(
    async (items: CareEvent[]): Promise<{ ok: boolean; uploadedIds: Set<string> }> => {
      const uploadedIds = new Set<string>();
      if (!supabase || !supabaseUserEmailRef.current || items.length === 0) {
        return { ok: true, uploadedIds };
      }

      let allOk = true;
      let lastErrorMsg: string | null = null;

      for (let i = 0; i < items.length; i += 200) {
        const chunk = items.slice(i, i + 200);
        const { error } = await supabase.from("care_events").upsert(chunk.map(toDbRow), {
          onConflict: "id",
        });
        if (!error) {
          for (const item of chunk) {
            syncedIdsRef.current.add(item.id);
            dirtyEditIdsRef.current.delete(item.id);
            uploadedIds.add(item.id);
          }
          continue;
        }

        // If a batch fails due to a Postgres constraint/data error (e.g. unmigrated column/check),
        // retry rows individually so one rejected row never blocks valid events from syncing.
        if (error.code && chunk.length > 1) {
          for (const item of chunk) {
            const { error: rowErr } = await supabase
              .from("care_events")
              .upsert(toDbRow(item), { onConflict: "id" });
            if (rowErr) {
              allOk = false;
              lastErrorMsg = rowErr.message;
            } else {
              syncedIdsRef.current.add(item.id);
              dirtyEditIdsRef.current.delete(item.id);
              uploadedIds.add(item.id);
            }
          }
        } else {
          allOk = false;
          lastErrorMsg = error.message;
          break;
        }
      }

      if (uploadedIds.size > 0) {
        persistSyncedIds(syncedIdsRef.current);
      }
      if (!allOk && lastErrorMsg) {
        setSyncStatus(`Sync error: ${lastErrorMsg}`);
      }
      return { ok: allOk, uploadedIds };
    },
    [supabase, persistSyncedIds]
  );

  const syncWithCloud = useCallback(
    async (babyId: string, mergeLocal: boolean) => {
      if (!supabase || !supabaseUserEmailRef.current || !UUID_RE.test(babyId)) return;
      if (supabaseSyncLockRef.current) {
        await supabaseSyncLockRef.current;
        return;
      }

      const task = (async () => {
        // Snapshot already-synced IDs before querying so local events created/uploaded
        // while the SELECT is in flight are never mistaken for remote deletions.
        const syncedBeforeFetch = new Set(syncedIdsRef.current);

        const [{ data: eventRows, error: eventErr }, { data: babyRow, error: babyErr }] =
          await Promise.all([
            supabase
              .from("care_events")
              .select("*")
              .eq("baby_id", babyId)
              .order("started_at", { ascending: false })
              .limit(2500),
            supabase.from("babies").select("*").eq("id", babyId).maybeSingle(),
          ]);

        if (eventErr) {
          setSyncStatus(`Sync error: ${eventErr.message}`);
          return;
        }

        if (profileRef.current.id !== babyId) return;

        if (!babyErr && babyRow) {
          setProfile((prev) => {
            if (prev.id !== babyId) return prev;
            return {
              ...prev,
              name: typeof babyRow.name === "string" ? babyRow.name : prev.name,
              birthDate:
                typeof babyRow.birth_date === "string" ? babyRow.birth_date : prev.birthDate,
              feedIntervalMins:
                babyRow.target_feed_interval_mins != null
                  ? Number(babyRow.target_feed_interval_mins)
                  : prev.feedIntervalMins,
              wakeWindowMins:
                babyRow.target_wake_window_mins != null
                  ? Number(babyRow.target_wake_window_mins)
                  : prev.wakeWindowMins,
              volumeUnit:
                babyRow.volume_unit === "ml" || babyRow.volume_unit === "oz"
                  ? (babyRow.volume_unit as VolumeUnit)
                  : prev.volumeUnit,
            };
          });
        } else if (!babyErr && !babyRow && mergeLocal) {
          const currentProf = profileRef.current;
          if (currentProf.id === babyId) {
            const { error: babyUpsertErr } = await supabase
              .from("babies")
              .upsert(toBabyRow(currentProf), { onConflict: "id" });
            if (babyUpsertErr) {
              setSyncStatus(`Sync error: ${babyUpsertErr.message}`);
              return;
            }
          }
        }

        const rawRemote = (eventRows ?? []).map((r) => fromDbRow(r as Record<string, unknown>));

        // Enforce local tombstones so an in-flight delete + immediate Sync Now never resurrects a deleted event
        const activeTombstones = tombstonesRef.current;
        const pendingRemoteDeletes = rawRemote
          .filter((e) => Boolean(activeTombstones[e.id]))
          .map((e) => e.id);
        if (pendingRemoteDeletes.length > 0) {
          await supabase.from("care_events").delete().in("id", pendingRemoteDeletes);
        }

        const remoteEvents = rawRemote.filter((e) => !activeTombstones[e.id]);
        const remoteById = new Map(remoteEvents.map((e) => [e.id, e]));
        const remoteHashes = new Set(
          remoteEvents.map((e) => e.importHash).filter((h): h is string => Boolean(h))
        );

        // Only mark events confirmed to exist in Supabase as synced (never failed local-only writes)
        for (const ev of remoteEvents) {
          syncedIdsRef.current.add(ev.id);
        }

        if (mergeLocal) {
          const localForBaby = eventsRef.current.filter(
            (e) => e.babyId === babyId && !activeTombstones[e.id]
          );

          // Upload new unsynced local events, pending dirty edits, and local timer completions
          const unsyncedLocal = localForBaby.filter((e) => {
            if (dirtyEditIdsRef.current.has(e.id)) return true;
            const remoteMatch = remoteById.get(e.id);
            if (remoteMatch) {
              return remoteMatch.endedAt === null && e.endedAt !== null;
            }
            if (syncedIdsRef.current.has(e.id)) {
              return false;
            }
            return !e.importHash || !remoteHashes.has(e.importHash);
          });

          let pushedOk = true;
          let uploadedIds = new Set<string>();
          if (unsyncedLocal.length > 0) {
            const res = await pushEventsInChunks(unsyncedLocal);
            pushedOk = res.ok;
            uploadedIds = res.uploadedIds;
          }

          if (profileRef.current.id !== babyId) return;

          // Re-read latest local state so entries logged while pushing aren't clobbered,
          // and keep any failed/unsynced local events safely in state instead of dropping them.
          const latestTombstones = tombstonesRef.current;
          const latestLocal = eventsRef.current.filter(
            (e) => e.babyId === babyId && !latestTombstones[e.id]
          );
          const localToPreserve = latestLocal.filter((e) => {
            if (dirtyEditIdsRef.current.has(e.id) || uploadedIds.has(e.id)) return true;
            const remoteMatch = remoteById.get(e.id);
            if (remoteMatch) {
              return remoteMatch.endedAt === null && e.endedAt !== null;
            }
            if (syncedBeforeFetch.has(e.id)) return false;
            return !e.importHash || !remoteHashes.has(e.importHash);
          });

          const survivingRemote = remoteEvents.filter((e) => !latestTombstones[e.id]);
          const merged = mergeEvents(localToPreserve, survivingRemote);
          persistSyncedIds(syncedIdsRef.current);

          setEvents(merged);
          if (pushedOk) {
            setSyncStatus(
              uploadedIds.size > 0
                ? `Uploaded ${uploadedIds.size} local log${uploadedIds.size === 1 ? "" : "s"} & synced`
                : "Synced with cloud"
            );
          }
        } else {
          // Preserve both dirty edits and any unsynced local-only events during realtime refresh
          const localToPreserve = eventsRef.current.filter((e) => {
            if (e.babyId !== babyId || activeTombstones[e.id]) return false;
            if (dirtyEditIdsRef.current.has(e.id)) return true;
            if (remoteById.has(e.id)) return false;
            if (syncedBeforeFetch.has(e.id)) return false;
            return !e.importHash || !remoteHashes.has(e.importHash);
          });
          const mergedRemote =
            localToPreserve.length > 0
              ? mergeEvents(localToPreserve, remoteEvents)
              : sortEventsDesc(remoteEvents);
          persistSyncedIds(syncedIdsRef.current);
          setEvents(mergedRemote);
          if (localToPreserve.length === 0) {
            setSyncStatus("Synced with cloud");
          }
        }
      })();

      supabaseSyncLockRef.current = task;
      try {
        await task;
      } finally {
        supabaseSyncLockRef.current = null;
      }
    },
    [supabase, pushEventsInChunks, persistSyncedIds]
  );

  // Auto-discover assigned baby_id via baby_caregivers when signing in on a new device
  useEffect(() => {
    if (!supabase || !ready || !authChecked || !supabaseUserEmail) return;
    let active = true;

    void (async () => {
      const { data, error } = await supabase.from("baby_caregivers").select("baby_id");
      if (!active || error || !data || data.length === 0) return;

      const authorizedIds = data
        .map((row) => String(row.baby_id))
        .filter((id) => UUID_RE.test(id));
      if (authorizedIds.length === 0) return;

      const currentId = profileRef.current.id;
      if (!authorizedIds.includes(currentId)) {
        const targetId = authorizedIds[0];
        // Clear any local-only/demo events from the unassigned browser UUID before pulling cloud logs
        setEvents([]);
        setProfile((prev) => ({ ...prev, id: targetId }));
      }
    })();

    return () => {
      active = false;
    };
  }, [supabase, ready, authChecked, supabaseUserEmail]);

  // Authenticated Supabase load, live Realtime subscription, and 10s visible polling fallback
  useEffect(() => {
    if (!supabase || !ready || !authChecked || !supabaseUserEmail || !UUID_RE.test(profile.id)) {
      return;
    }
    let active = true;

    void (async () => {
      if (active) await syncWithCloud(profile.id, true);
    })();

    const pollInterval = setInterval(() => {
      if (active && document.visibilityState === "visible") {
        void syncWithCloud(profile.id, true);
      }
    }, 10000);

    const onWake = () => {
      if (active && document.visibilityState === "visible") {
        void syncWithCloud(profile.id, true);
      }
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);

    const channel = supabase
      .channel(`orion-events-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "care_events",
          filter: `baby_id=eq.${profile.id}`,
        },
        () => {
          if (active) void syncWithCloud(profile.id, false);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "babies",
          filter: `id=eq.${profile.id}`,
        },
        () => {
          if (active) void syncWithCloud(profile.id, false);
        }
      )
      .subscribe();

    return () => {
      active = false;
      clearInterval(pollInterval);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
      supabase.removeChannel(channel);
    };
  }, [supabase, profile.id, ready, authChecked, supabaseUserEmail, syncWithCloud]);

  const ensureValidGoogleToken = useCallback(async (interactive: boolean): Promise<string | null> => {
    const cached = googleTokenRef.current;
    if (cached && cached.expiresAt > Date.now()) {
      return cached.accessToken;
    }
    const clientId = googleConfigRef.current.clientId.trim();
    if (!clientId) return null;

    if (!interactive) {
      try {
        const fresh = await requestGoogleAccessToken(clientId, false);
        setGoogleToken(fresh);
        googleTokenRef.current = fresh;
        return fresh.accessToken;
      } catch {
        setGoogleSyncStatus("Google session expired — tap Sign in with Google in Settings");
        return null;
      }
    }

    const fresh = await requestGoogleAccessToken(clientId, true);
    setGoogleToken(fresh);
    googleTokenRef.current = fresh;
    return fresh.accessToken;
  }, []);

  const runGoogleSync = useCallback(
    async (interactive: boolean) => {
      if (googleSyncLockRef.current) {
        await googleSyncLockRef.current;
        return;
      }

      const task = (async () => {
        const sheetId = extractSpreadsheetId(googleConfigRef.current.spreadsheetId);
        if (!sheetId) return;

        const accessToken = await ensureValidGoogleToken(interactive);
        if (!accessToken) return;

        try {
          await ensureOrionSheetTabs(accessToken, sheetId);
          const remote = await pullFromGoogleSheet(accessToken, sheetId);

          const preferLocal = googleDirtyRef.current;
          const { activeEvents, mergedRecords, mergedTombstones, needsPush } = reconcileSheetData(
            remote.events,
            eventsRef.current,
            tombstonesRef.current,
            preferLocal
          );

          let effectiveProfile = profileRef.current;
          if (!preferLocal && remote.profile) {
            effectiveProfile = {
              ...effectiveProfile,
              name: remote.profile.name ?? effectiveProfile.name,
              birthDate: remote.profile.birthDate ?? effectiveProfile.birthDate,
              feedIntervalMins:
                remote.profile.feedIntervalMins ?? effectiveProfile.feedIntervalMins,
              wakeWindowMins: remote.profile.wakeWindowMins ?? effectiveProfile.wakeWindowMins,
              volumeUnit: remote.profile.volumeUnit ?? effectiveProfile.volumeUnit,
            };
            setProfile(effectiveProfile);
          }

          setEvents(activeEvents);
          setTombstones(mergedTombstones);
          tombstonesRef.current = mergedTombstones;

          const profileMissingOnSheet = !remote.profile;
          if (needsPush || preferLocal || profileMissingOnSheet) {
            await pushToGoogleSheet(accessToken, sheetId, mergedRecords, effectiveProfile);
          }

          googleDirtyRef.current = false;
          setGoogleSyncStatus(
            `Synced with Google Sheets (${new Date().toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            })})`
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Google Sheets sync failed";
          const status = (err as { status?: number })?.status;
          if (status === 401) {
            setGoogleToken(null);
            googleTokenRef.current = null;
          }
          setGoogleSyncStatus(`Sync error: ${msg}`);
        }
      })();

      googleSyncLockRef.current = task;
      try {
        await task;
      } finally {
        googleSyncLockRef.current = null;
      }
    },
    [ensureValidGoogleToken]
  );

  const scheduleGooglePush = useCallback(() => {
    googleDirtyRef.current = true;
    if (!googleConfigRef.current.spreadsheetId || !googleTokenRef.current) return;
    if (googleDebounceRef.current) clearTimeout(googleDebounceRef.current);
    googleDebounceRef.current = setTimeout(() => {
      void runGoogleSync(false);
    }, 600);
  }, [runGoogleSync]);

  // Automatic Google Sheets pull/merge polling when connected
  useEffect(() => {
    if (!ready || !googleConnected || !googleConfig.spreadsheetId) return;

    void runGoogleSync(false);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void runGoogleSync(false);
      }
    }, 20000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void runGoogleSync(false);
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [ready, googleConnected, googleConfig.spreadsheetId, runGoogleSync]);

  const setGoogleConfig = useCallback((patch: Partial<GoogleSyncConfig>) => {
    setGoogleConfigState((prev) => ({
      clientId: patch.clientId !== undefined ? patch.clientId.trim() : prev.clientId,
      spreadsheetId:
        patch.spreadsheetId !== undefined
          ? extractSpreadsheetId(patch.spreadsheetId)
          : prev.spreadsheetId,
    }));
  }, []);

  const connectGoogle = useCallback(async () => {
    setGoogleSyncStatus("Signing in with Google...");
    try {
      await ensureValidGoogleToken(true);
      if (googleConfigRef.current.spreadsheetId) {
        await runGoogleSync(true);
      } else {
        setGoogleSyncStatus("Signed in — create or paste a Google Sheet below");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Google sign-in failed";
      setGoogleSyncStatus(`Sign-in error: ${msg}`);
    }
  }, [ensureValidGoogleToken, runGoogleSync]);

  const disconnectGoogle = useCallback(() => {
    setGoogleToken(null);
    googleTokenRef.current = null;
    setGoogleSyncStatus("Disconnected from Google");
  }, []);

  const createGoogleSheet = useCallback(async (): Promise<string | null> => {
    try {
      setGoogleSyncStatus("Creating Google Sheet...");
      const accessToken = await ensureValidGoogleToken(true);
      if (!accessToken) {
        setGoogleSyncStatus("Enter a Google OAuth Client ID first");
        return null;
      }
      const created = await createOrionSpreadsheet(accessToken, profileRef.current.name);
      setGoogleConfigState((prev) => {
        const next = { ...prev, spreadsheetId: created.spreadsheetId };
        googleConfigRef.current = next;
        return next;
      });
      googleDirtyRef.current = true;
      await runGoogleSync(false);
      return created.spreadsheetId;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create Google Sheet";
      setGoogleSyncStatus(`Create sheet error: ${msg}`);
      return null;
    }
  }, [ensureValidGoogleToken, runGoogleSync]);

  const syncGoogleNow = useCallback(async () => {
    await runGoogleSync(true);
  }, [runGoogleSync]);

  const persistInsert = useCallback(
    (items: CareEvent[]) => {
      void pushEventsInChunks(items);
      scheduleGooglePush();
    },
    [pushEventsInChunks, scheduleGooglePush]
  );

  const updateProfile = useCallback(
    (patch: Partial<BabyProfile>) => {
      setProfile((prev) => {
        const next = { ...prev, ...patch };
        if (
          supabase &&
          supabaseUserEmailRef.current &&
          (patch.name !== undefined ||
            patch.birthDate !== undefined ||
            patch.feedIntervalMins !== undefined ||
            patch.wakeWindowMins !== undefined ||
            patch.volumeUnit !== undefined)
        ) {
          void supabase.from("babies").upsert(toBabyRow(next), { onConflict: "id" });
        }
        return next;
      });
      if (
        patch.name !== undefined ||
        patch.birthDate !== undefined ||
        patch.feedIntervalMins !== undefined ||
        patch.wakeWindowMins !== undefined ||
        patch.volumeUnit !== undefined
      ) {
        scheduleGooglePush();
      }
    },
    [supabase, scheduleGooglePush]
  );

  const switchFamilyId = useCallback(
    (newBabyId: string, moveLocalEvents: boolean) => {
      const cleaned = newBabyId.trim();
      if (!UUID_RE.test(cleaned)) return false;

      if (moveLocalEvents) {
        const migrated = eventsRef.current.map((ev) => ({ ...ev, babyId: cleaned }));
        setEvents(migrated);
        if (supabase && supabaseUserEmailRef.current && migrated.length > 0) {
          void pushEventsInChunks(migrated);
        }
      } else {
        setEvents([]);
      }

      setProfile((prev) => {
        const next = { ...prev, id: cleaned };
        if (supabase && supabaseUserEmailRef.current && moveLocalEvents) {
          void supabase.from("babies").upsert(toBabyRow(next), { onConflict: "id" });
        }
        return next;
      });
      return true;
    },
    [supabase, pushEventsInChunks]
  );

  const syncNow = useCallback(async () => {
    await syncWithCloud(profileRef.current.id, true);
  }, [syncWithCloud]);

  const startTimer = useCallback(
    (type: "nap" | "feed", feedMethod?: FeedMethod) => {
      const ev: CareEvent = {
        id: crypto.randomUUID(),
        babyId: profile.id,
        eventType: type,
        startedAt: new Date().toISOString(),
        endedAt: null,
        feedMethod: type === "feed" ? feedMethod ?? "breast_left" : undefined,
        loggedBy: profile.caregiverName,
        source: "app",
      };
      setEvents((prev) => sortEventsDesc([ev, ...prev]));
      persistInsert([ev]);
    },
    [profile.id, profile.caregiverName, persistInsert]
  );

  const stopTimer = useCallback(
    (eventId: string) => {
      const endedAt = new Date().toISOString();
      dirtyEditIdsRef.current.add(eventId);
      const target = eventsRef.current.find((ev) => ev.id === eventId);
      const updated = target ? { ...target, endedAt } : null;
      setEvents((prev) =>
        prev.map((ev) => (ev.id === eventId ? { ...ev, endedAt } : ev))
      );
      if (updated) {
        void pushEventsInChunks([updated]);
      }
      scheduleGooglePush();
    },
    [pushEventsInChunks, scheduleGooglePush]
  );

  const logBottle = useCallback(
    (method: "bottle_milk" | "bottle_formula", amountMl: number, atIso?: string) => {
      const nowIso = atIso ?? new Date().toISOString();
      const ev: CareEvent = {
        id: crypto.randomUUID(),
        babyId: profile.id,
        eventType: "feed",
        startedAt: nowIso,
        endedAt: nowIso,
        feedMethod: method,
        amountMl,
        loggedBy: profile.caregiverName,
        source: "app",
      };
      setEvents((prev) => sortEventsDesc([ev, ...prev]));
      persistInsert([ev]);
    },
    [profile.id, profile.caregiverName, persistInsert]
  );

  const logPump = useCallback(
    (amountMl: number, atIso?: string, notes?: string) => {
      if (!Number.isFinite(amountMl) || amountMl <= 0) return;
      const nowIso = atIso ?? new Date().toISOString();
      const cleanedNotes = notes?.trim() || undefined;
      const ev: CareEvent = {
        id: crypto.randomUUID(),
        babyId: profile.id,
        eventType: "pump",
        startedAt: nowIso,
        endedAt: nowIso,
        amountMl,
        notes: cleanedNotes,
        loggedBy: profile.caregiverName,
        source: "app",
      };
      setEvents((prev) => sortEventsDesc([ev, ...prev]));
      persistInsert([ev]);
    },
    [profile.id, profile.caregiverName, persistInsert]
  );

  const logDiaper = useCallback(
    (kind: DiaperKind, atIso?: string) => {
      const nowIso = atIso ?? new Date().toISOString();
      const ev: CareEvent = {
        id: crypto.randomUUID(),
        babyId: profile.id,
        eventType: "diaper",
        startedAt: nowIso,
        endedAt: nowIso,
        diaperKind: kind,
        loggedBy: profile.caregiverName,
        source: "app",
      };
      setEvents((prev) => sortEventsDesc([ev, ...prev]));
      persistInsert([ev]);
    },
    [profile.id, profile.caregiverName, persistInsert]
  );

  const logNote = useCallback(
    (text: string, atIso?: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const nowIso = atIso ?? new Date().toISOString();
      const ev: CareEvent = {
        id: crypto.randomUUID(),
        babyId: profile.id,
        eventType: "note",
        startedAt: nowIso,
        endedAt: nowIso,
        notes: cleaned,
        loggedBy: profile.caregiverName,
        source: "app",
      };
      setEvents((prev) => sortEventsDesc([ev, ...prev]));
      persistInsert([ev]);
    },
    [profile.id, profile.caregiverName, persistInsert]
  );

  const addPastEvent = useCallback(
    (event: Omit<CareEvent, "id" | "babyId">) => {
      const ev: CareEvent = {
        ...event,
        id: crypto.randomUUID(),
        babyId: profile.id,
        loggedBy: event.loggedBy ?? profile.caregiverName,
      };
      setEvents((prev) => sortEventsDesc([ev, ...prev]));
      persistInsert([ev]);
    },
    [profile.id, profile.caregiverName, persistInsert]
  );

  const bulkImportEvents = useCallback(
    (newEvents: CareEvent[]) => {
      let insertedCount = 0;
      const toInsert: CareEvent[] = [];

      setEvents((prev) => {
        const existingHashes = new Set(prev.map((e) => e.importHash).filter(Boolean));
        for (const item of newEvents) {
          if (item.importHash && existingHashes.has(item.importHash)) continue;
          if (item.importHash) existingHashes.add(item.importHash);
          toInsert.push({ ...item, babyId: profile.id });
        }
        insertedCount = toInsert.length;
        return sortEventsDesc([...toInsert, ...prev]);
      });

      if (toInsert.length > 0) {
        persistInsert(toInsert);
      }
      return insertedCount;
    },
    [profile.id, persistInsert]
  );

  const updateEvent = useCallback(
    (id: string, patch: Partial<CareEvent>) => {
      dirtyEditIdsRef.current.add(id);
      const existing = eventsRef.current.find((ev) => ev.id === id);
      const updated = existing ? { ...existing, ...patch } : null;
      setEvents((prev) =>
        sortEventsDesc(prev.map((ev) => (ev.id === id ? { ...ev, ...patch } : ev)))
      );
      if (updated) {
        void pushEventsInChunks([updated]);
      }
      scheduleGooglePush();
    },
    [pushEventsInChunks, scheduleGooglePush]
  );

  const deleteEvent = useCallback(
    (id: string) => {
      const deletedAt = new Date().toISOString();
      dirtyEditIdsRef.current.delete(id);
      setTombstones((prev) => {
        const next = { ...prev, [id]: deletedAt };
        tombstonesRef.current = next;
        return next;
      });
      setEvents((prev) => prev.filter((ev) => ev.id !== id));
      if (supabase && supabaseUserEmailRef.current) {
        void supabase.from("care_events").delete().eq("id", id);
      }
      scheduleGooglePush();
    },
    [supabase, scheduleGooglePush]
  );

  const loadDemoData = useCallback(() => {
    const demo = generateDemoEvents(profile.id);
    setEvents(demo);
    persistInsert(demo);
  }, [profile.id, persistInsert]);

  const clearEventsWhere = useCallback(
    (shouldRemove: (ev: CareEvent) => boolean, onlyKeepImports: boolean) => {
      const deletedAt = new Date().toISOString();
      setTombstones((prev) => {
        const next = { ...prev };
        for (const ev of eventsRef.current) {
          if (shouldRemove(ev)) {
            next[ev.id] = deletedAt;
            dirtyEditIdsRef.current.delete(ev.id);
          }
        }
        tombstonesRef.current = next;
        return next;
      });
      setEvents((prev) => prev.filter((ev) => !shouldRemove(ev)));
      if (supabase && supabaseUserEmailRef.current) {
        const query = supabase.from("care_events").delete().eq("baby_id", profile.id);
        void (onlyKeepImports ? query.eq("source", "keep_import") : query);
      }
      scheduleGooglePush();
    },
    [supabase, profile.id, scheduleGooglePush]
  );

  const clearKeepImports = useCallback(() => {
    clearEventsWhere((ev) => ev.source === "keep_import", true);
  }, [clearEventsWhere]);

  const clearAllEvents = useCallback(() => {
    clearEventsWhere(() => true, false);
  }, [clearEventsWhere]);

  return (
    <OrionContext.Provider
      value={{
        ready,
        theme,
        setTheme,
        profile,
        events,
        supabaseConfigured,
        supabaseUserEmail,
        supabaseActive,
        syncStatus,
        signInSupabase,
        signOutSupabase,
        googleConfig,
        googleConnected,
        googleSyncStatus,
        setGoogleConfig,
        connectGoogle,
        disconnectGoogle,
        createGoogleSheet,
        syncGoogleNow,
        updateProfile,
        switchFamilyId,
        syncNow,
        startTimer,
        stopTimer,
        logBottle,
        logPump,
        logDiaper,
        logNote,
        addPastEvent,
        bulkImportEvents,
        updateEvent,
        deleteEvent,
        loadDemoData,
        clearKeepImports,
        clearAllEvents,
      }}
    >
      {children}
    </OrionContext.Provider>
  );
}

export function useOrionStore(): OrionContextValue {
  const ctx = useContext(OrionContext);
  if (!ctx) {
    throw new Error("useOrionStore must be used inside OrionProvider");
  }
  return ctx;
}
