import type { BabyProfile, CareEvent, DiaperKind, EventSource, EventType, FeedMethod, VolumeUnit } from "./types";

const GSI_SRC = "https://accounts.google.com/gsi/client";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";

const EVENTS_HEADERS = [
  "id",
  "baby_id",
  "event_type",
  "started_at",
  "ended_at",
  "feed_method",
  "amount_ml",
  "diaper_kind",
  "logged_by",
  "notes",
  "source",
  "import_hash",
  "deleted_at",
];

const PROFILE_HEADERS = [
  "id",
  "name",
  "birth_date",
  "feed_interval_mins",
  "wake_window_mins",
  "volume_unit",
];

interface GsiTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GsiTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: GsiTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => GsiTokenClient;
      };
    };
  };
}

export interface SheetEventRecord {
  event: CareEvent;
  deletedAt?: string;
}

/** Extracts a Google Spreadsheet ID from either a raw ID or a full Google Sheets URL. */
export function extractSpreadsheetId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : trimmed;
}

let gsiLoadPromise: Promise<void> | null = null;

/** Loads Google Identity Services client script once in the browser. */
export function loadGoogleGsiScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google sign-in requires a browser"));
  }
  const win = window as GoogleWindow;
  if (win.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Failed to load Google script")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error("Failed to load Google Identity Services script"));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

/** Requests an OAuth access token for Google Sheets using Google Identity Services. */
export async function requestGoogleAccessToken(
  clientId: string,
  interactive: boolean
): Promise<{ accessToken: string; expiresAt: number }> {
  const cleanedClientId = clientId.trim();
  if (!cleanedClientId) {
    throw new Error("Missing Google OAuth Client ID");
  }

  await loadGoogleGsiScript();
  const win = window as GoogleWindow;
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error("Google OAuth client failed to initialize");
  }

  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: cleanedClientId,
      scope: SHEETS_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || "Google authorization failed"));
          return;
        }
        const ttlMs = (resp.expires_in ?? 3600) * 1000;
        resolve({
          accessToken: resp.access_token,
          expiresAt: Date.now() + ttlMs - 60000,
        });
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || "Google sign-in popup closed or blocked"));
      },
    });

    client.requestAccessToken({ prompt: interactive ? "select_account" : "" });
  });
}

async function googleFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body.error?.message) detail = body.error.message;
    } catch {
      // Keep HTTP status fallback
    }
    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res;
}

/** Creates a dedicated Project Orion spreadsheet in the user's Google Drive with `events` and `profile` tabs. */
export async function createOrionSpreadsheet(
  accessToken: string,
  babyName: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const res = await googleFetch(SHEETS_API, accessToken, {
    method: "POST",
    body: JSON.stringify({
      properties: { title: `Project Orion · ${babyName || "Baby Log"}` },
      sheets: [{ properties: { title: "events" } }, { properties: { title: "profile" } }],
    }),
  });
  const data = (await res.json()) as { spreadsheetId: string; spreadsheetUrl: string };
  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl: data.spreadsheetUrl,
  };
}

/** Ensures the `events` and `profile` tabs exist when connecting to an existing spreadsheet. */
export async function ensureOrionSheetTabs(
  accessToken: string,
  spreadsheetId: string
): Promise<void> {
  const res = await googleFetch(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    accessToken
  );
  const data = (await res.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const titles = new Set(
    (data.sheets ?? []).map((s) => s.properties?.title).filter((t): t is string => Boolean(t))
  );

  const requests: Array<{ addSheet: { properties: { title: string } } }> = [];
  if (!titles.has("events")) requests.push({ addSheet: { properties: { title: "events" } } });
  if (!titles.has("profile")) requests.push({ addSheet: { properties: { title: "profile" } } });

  if (requests.length > 0) {
    await googleFetch(`${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
      method: "POST",
      body: JSON.stringify({ requests }),
    });
  }
}

function rowToSheetEvent(row: string[]): SheetEventRecord | null {
  const id = row[0]?.trim();
  const babyId = row[1]?.trim();
  const eventType = row[2]?.trim() as EventType | undefined;
  const startedAt = row[3]?.trim();
  if (!id || !babyId || !startedAt) return null;
  if (
    eventType !== "feed" &&
    eventType !== "nap" &&
    eventType !== "diaper" &&
    eventType !== "note" &&
    eventType !== "pump"
  ) {
    return null;
  }

  const endedAt = row[4]?.trim() ? row[4].trim() : null;
  const feedMethod = row[5]?.trim() ? (row[5].trim() as FeedMethod) : undefined;
  const amountMl = row[6]?.trim() ? Number(row[6].trim()) : undefined;
  const diaperKind = row[7]?.trim() ? (row[7].trim() as DiaperKind) : undefined;
  const loggedBy = row[8]?.trim() ? row[8].trim() : undefined;
  const notes = row[9]?.trim() ? row[9].trim() : undefined;
  const source: EventSource = row[10]?.trim() === "keep_import" ? "keep_import" : "app";
  const importHash = row[11]?.trim() ? row[11].trim() : undefined;
  const deletedAt = row[12]?.trim() ? row[12].trim() : undefined;

  return {
    event: {
      id,
      babyId,
      eventType,
      startedAt,
      endedAt,
      feedMethod,
      amountMl: amountMl !== undefined && !Number.isNaN(amountMl) ? amountMl : undefined,
      diaperKind,
      loggedBy,
      notes,
      source,
      importHash,
    },
    deletedAt,
  };
}

function eventToRow(ev: CareEvent, deletedAt?: string): Array<string | number> {
  return [
    ev.id,
    ev.babyId,
    ev.eventType,
    ev.startedAt,
    ev.endedAt ?? "",
    ev.feedMethod ?? "",
    ev.amountMl ?? "",
    ev.diaperKind ?? "",
    ev.loggedBy ?? "",
    ev.notes ?? "",
    ev.source,
    ev.importHash ?? "",
    deletedAt ?? "",
  ];
}

/** Pulls events and shared baby profile settings from the Google Sheet. */
export async function pullFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string
): Promise<{ events: SheetEventRecord[]; profile: Partial<BabyProfile> | null }> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const url = `${SHEETS_API}/${encodedId}/values:batchGet?ranges=events!A1:M&ranges=profile!A1:F2`;
  const res = await googleFetch(url, accessToken);
  const data = (await res.json()) as {
    valueRanges?: Array<{ values?: string[][] }>;
  };

  const eventRows = data.valueRanges?.[0]?.values ?? [];
  const profileRows = data.valueRanges?.[1]?.values ?? [];

  const parsedEvents: SheetEventRecord[] = [];
  for (let i = 0; i < eventRows.length; i++) {
    if (i === 0 && eventRows[i][0] === "id") continue;
    const rec = rowToSheetEvent(eventRows[i]);
    if (rec) parsedEvents.push(rec);
  }

  let parsedProfile: Partial<BabyProfile> | null = null;
  const pRow = profileRows[0]?.[0] === "id" ? profileRows[1] : profileRows[0];
  if (pRow && pRow[0]?.trim()) {
    const unit = pRow[5]?.trim();
    parsedProfile = {
      id: pRow[0].trim(),
      name: pRow[1]?.trim() || undefined,
      birthDate: pRow[2]?.trim() || undefined,
      feedIntervalMins: pRow[3]?.trim() ? Number(pRow[3].trim()) : undefined,
      wakeWindowMins: pRow[4]?.trim() ? Number(pRow[4].trim()) : undefined,
      volumeUnit: unit === "ml" || unit === "oz" ? (unit as VolumeUnit) : undefined,
    };
  }

  return { events: parsedEvents, profile: parsedProfile };
}

/** Writes the merged event log and shared baby profile to the Google Sheet. */
export async function pushToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  records: SheetEventRecord[],
  profile: BabyProfile
): Promise<void> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const eventValues: Array<Array<string | number>> = [
    EVENTS_HEADERS,
    ...records.map((r) => eventToRow(r.event, r.deletedAt)),
  ];
  const profileValues: Array<Array<string | number>> = [
    PROFILE_HEADERS,
    [
      profile.id,
      profile.name,
      profile.birthDate,
      profile.feedIntervalMins,
      profile.wakeWindowMins,
      profile.volumeUnit,
    ],
  ];

  // Clear stale trailing rows in `events` before writing the merged snapshot
  await googleFetch(`${SHEETS_API}/${encodedId}/values/events!A1:M:clear`, accessToken, {
    method: "POST",
    body: "{}",
  });

  await googleFetch(`${SHEETS_API}/${encodedId}/values:batchUpdate`, accessToken, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: [
        { range: "events!A1", values: eventValues },
        { range: "profile!A1", values: profileValues },
      ],
    }),
  });
}
