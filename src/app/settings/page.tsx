"use client";

import React, { useState } from "react";
import {
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  HardDrive,
  Lock,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Users,
} from "lucide-react";
import { formatVolume } from "@/lib/predictions";
import { useOrionStore } from "@/lib/store";

export default function SettingsPage() {
  const {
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
    loadDemoData,
    clearKeepImports,
    clearAllEvents,
  } = useOrionStore();
  const [savedNotice, setSavedNotice] = useState(false);
  const [joinIdInput, setJoinIdInput] = useState("");
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [sheetNotice, setSheetNotice] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleSupabaseSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    const res = await signInSupabase(authEmail, authPassword);
    setAuthBusy(false);
    if (res.ok) {
      setAuthPassword("");
      setSyncNotice("Signed in — syncing with cloud.");
    } else {
      setAuthError(res.error ?? "Sign-in failed.");
    }
  };

  const exportCsv = () => {
    const headers = [
      "started_at",
      "ended_at",
      "event_type",
      "feed_method",
      "amount",
      "diaper_kind",
      "logged_by",
      "source",
      "notes",
    ];
    const rows = events.map((e) => [
      e.startedAt,
      e.endedAt ?? "",
      e.eventType,
      e.feedMethod ?? "",
      formatVolume(e.amountMl, profile.volumeUnit),
      e.diaperKind ?? "",
      e.loggedBy ?? "",
      e.source,
      JSON.stringify(e.notes ?? ""),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orion-baby-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Settings & Sync</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Customize appearance, schedule windows, Pixel caregiver label, and exports
        </p>
      </header>

      {/* Appearance (Light vs Dark) */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choose a light or dark background for this device
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setTheme("light")}
            aria-pressed={theme === "light"}
            className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold transition ${
              theme === "light"
                ? "bg-amber-400 text-slate-950 ring-2 ring-amber-400/60"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Sun className="h-4 w-4" /> Light Background
          </button>
          <button
            type="button"
            onClick={() => setTheme("dark")}
            aria-pressed={theme === "dark"}
            className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold transition ${
              theme === "dark"
                ? "bg-indigo-500 text-white ring-2 ring-indigo-400/60"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            <Moon className="h-4 w-4" /> Dark Background
          </button>
        </div>
      </section>

      {/* Google Sheets Sync */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <FileSpreadsheet
              className={`h-5 w-5 shrink-0 ${
                googleConnected && googleConfig.spreadsheetId
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-sky-600 dark:text-sky-300"
              }`}
            />
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-white">
                {googleConnected && googleConfig.spreadsheetId
                  ? "Google Sheets Sync Active"
                  : "Google Sheets Sync"}
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                {googleSyncStatus ??
                  "Sync both Pixel phones through a shared Google Sheet in your Google Drive."}
              </div>
            </div>
          </div>
          {googleConnected && googleConfig.spreadsheetId && (
            <button
              type="button"
              onClick={() => void syncGoogleNow()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Sync Now
            </button>
          )}
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/70">
          <label className="block text-slate-600 dark:text-slate-400">
            Google OAuth Client ID (Web application)
            <input
              type="text"
              value={googleConfig.clientId}
              onChange={(e) => setGoogleConfig({ clientId: e.target.value })}
              placeholder="1234567890-xxxx.apps.googleusercontent.com"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            {googleConnected ? (
              <button
                type="button"
                onClick={disconnectGoogle}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Disconnect Google
              </button>
            ) : (
              <button
                type="button"
                disabled={!googleConfig.clientId.trim()}
                onClick={() => void connectGoogle()}
                className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-sky-400 dark:text-slate-950"
              >
                Sign in with Google
              </button>
            )}

            <button
              type="button"
              disabled={!googleConfig.clientId.trim()}
              onClick={() => {
                void createGoogleSheet().then((id) => {
                  if (id) setSheetNotice("Created Google Sheet and synced your current logs.");
                });
              }}
              className="rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 disabled:opacity-40 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              Create New Orion Sheet
            </button>
          </div>

          <label className="block pt-1 text-slate-600 dark:text-slate-400">
            Shared Google Sheet URL or ID (share Sheet as Editor with partner&apos;s Gmail)
            <div className="mt-1 flex gap-2">
              <input
                type="text"
                value={googleConfig.spreadsheetId}
                onChange={(e) => setGoogleConfig({ spreadsheetId: e.target.value })}
                placeholder="Paste Google Sheet URL or Spreadsheet ID..."
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              {googleConfig.spreadsheetId && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(
                        `https://docs.google.com/spreadsheets/d/${googleConfig.spreadsheetId}/edit`
                      );
                      setSheetNotice("Copied Google Sheet URL.");
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Copy className="h-3 w-3" /> Copy Link
                  </button>
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${googleConfig.spreadsheetId}/edit`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300"
                  >
                    <ExternalLink className="h-3 w-3" /> Open
                  </a>
                </>
              )}
            </div>
          </label>

          {sheetNotice && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">{sheetNotice}</p>
          )}

          <details className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
            <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-300">
              One-time Google Cloud setup steps
            </summary>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4">
              <li>
                In Google Cloud Console, create a project and enable{" "}
                <strong className="text-slate-800 dark:text-slate-200">Google Sheets API</strong>.
              </li>
              <li>
                Configure{" "}
                <strong className="text-slate-800 dark:text-slate-200">OAuth consent screen</strong>{" "}
                (External, add both caregivers&apos; Gmail addresses under <em>Test users</em>).
              </li>
              <li>
                Create an{" "}
                <strong className="text-slate-800 dark:text-slate-200">OAuth Client ID</strong> (Web
                application), add your app origins (e.g.{" "}
                <code className="text-slate-800 dark:text-slate-200">http://localhost:3000</code>{" "}
                and your Vercel URL) under <em>Authorized JavaScript origins</em>, and paste the
                Client ID above (or set{" "}
                <code className="text-slate-800 dark:text-slate-200">
                  NEXT_PUBLIC_GOOGLE_CLIENT_ID
                </code>
                ).
              </li>
              <li>
                Click{" "}
                <strong className="text-slate-800 dark:text-slate-200">
                  Create New Orion Sheet
                </strong>
                , share that Sheet as <em>Editor</em> with your partner&apos;s Gmail, and paste the
                Sheet link above on the second Pixel.
              </li>
            </ol>
          </details>
        </div>
      </section>

      {/* Sync status & Cross-User Family Sync */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {supabaseActive ? (
              <Cloud className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : supabaseConfigured ? (
              <Lock className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
            ) : (
              <HardDrive className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />
            )}
            <div className="text-xs">
              <div className="font-semibold text-slate-900 dark:text-white">
                {supabaseActive
                  ? "Supabase Cloud Sync Active"
                  : supabaseConfigured
                  ? "Supabase Cloud Sync (Signed Out)"
                  : "Local Device Mode"}
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                {supabaseActive
                  ? `${supabaseUserEmail} · ${syncStatus ?? "Changes sync in real time."}`
                  : supabaseConfigured
                  ? "Running in private Local Device Mode. Sign in with an authorized caregiver account to sync across phones."
                  : "Add NEXT_PUBLIC_SUPABASE_URL & ANON_KEY in .env.local to sync across devices."}
              </div>
            </div>
          </div>
          {supabaseActive && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void syncNow()}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Sync Now
              </button>
              <button
                type="button"
                onClick={() => {
                  void signOutSupabase().then(() =>
                    setSyncNotice("Signed out — now in Local Device Mode.")
                  );
                }}
                className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          )}
        </div>

        {supabaseConfigured && !supabaseActive && (
          <form
            onSubmit={handleSupabaseSignIn}
            className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/70"
          >
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Caregiver Sign In
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="email"
                required
                autoComplete="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Caregiver email"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <input
                type="password"
                required
                autoComplete="current-password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            {authError && (
              <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                {authError}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Signed-out visitors stay in Local Device Mode and cannot view cloud data.
              </p>
              <button
                type="submit"
                disabled={authBusy}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
              >
                <LogIn className="h-3.5 w-3.5" /> {authBusy ? "Signing in..." : "Sign In"}
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Users className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" /> Shared Family Sync ID
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(profile.id);
                  setSyncNotice("Copied Family Sync ID to clipboard.");
                }}
                className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Copy className="h-3 w-3" /> Copy ID
              </button>
              <button
                type="button"
                onClick={() => {
                  const freshId = crypto.randomUUID();
                  switchFamilyId(freshId, true);
                  setSyncNotice("Created new private Family ID and moved your logs to it.");
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-amber-800 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-200"
              >
                New Private ID
              </button>
            </div>
          </div>

          <div className="break-all rounded-lg bg-slate-200/70 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:bg-slate-900 dark:text-slate-300">
            {profile.id}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!joinIdInput.trim()) return;
              const ok = switchFamilyId(joinIdInput, false);
              if (ok) {
                setSyncNotice("Joined Family Sync ID.");
                setJoinIdInput("");
              } else {
                setSyncNotice("Invalid Sync ID (must be a valid UUID).");
              }
            }}
            className="flex gap-2 pt-1"
          >
            <input
              type="text"
              value={joinIdInput}
              onChange={(e) => setJoinIdInput(e.target.value)}
              placeholder="Paste partner's Family Sync ID to join..."
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-sky-400 dark:text-slate-950"
            >
              Join
            </button>
          </form>

          {syncNotice && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">{syncNotice}</p>
          )}
        </div>
      </section>

      {/* Profile & Schedule Targets */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Baby Profile & Schedule Windows
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs text-slate-600 dark:text-slate-400">
            Baby Name
            <input
              type="text"
              value={profile.name}
              onChange={(e) => {
                updateProfile({ name: e.target.value });
                setSavedNotice(true);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-600 dark:text-slate-400">
            Birth Date
            <input
              type="date"
              value={profile.birthDate}
              onChange={(e) => {
                updateProfile({ birthDate: e.target.value });
                setSavedNotice(true);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-600 dark:text-slate-400">
            Feed Interval (minutes)
            <input
              type="number"
              min={60}
              max={360}
              value={profile.feedIntervalMins}
              onChange={(e) => {
                updateProfile({ feedIntervalMins: Number(e.target.value) || 150 });
                setSavedNotice(true);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-600 dark:text-slate-400">
            Wake Window (minutes)
            <input
              type="number"
              min={20}
              max={300}
              value={profile.wakeWindowMins}
              onChange={(e) => {
                updateProfile({ wakeWindowMins: Number(e.target.value) || 60 });
                setSavedNotice(true);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-600 dark:text-slate-400">
            Caregiver Name (this phone)
            <input
              type="text"
              value={profile.caregiverName}
              onChange={(e) => {
                updateProfile({ caregiverName: e.target.value });
                setSavedNotice(true);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-600 dark:text-slate-400">
            Partner / Caregiver 2 Name
            <input
              type="text"
              value={profile.partnerName ?? "Parent 2"}
              onChange={(e) => {
                updateProfile({ partnerName: e.target.value });
                setSavedNotice(true);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="text-xs text-slate-600 dark:text-slate-400">
            Volume Unit
            <select
              value={profile.volumeUnit}
              onChange={(e) => {
                updateProfile({ volumeUnit: e.target.value as "oz" | "ml" });
                setSavedNotice(true);
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="oz">Ounces (oz)</option>
              <option value="ml">Milliliters (ml)</option>
            </select>
          </label>
        </div>

        {savedNotice && (
          <p className="text-xs text-emerald-700 dark:text-emerald-300">Saved automatically.</p>
        )}
      </section>

      {/* Export & Data Management */}
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Pediatrician Export & Data
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="flex items-center gap-1.5 rounded-xl bg-sky-100 px-3.5 py-2 text-xs font-semibold text-sky-900 ring-1 ring-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200 dark:ring-sky-400/40"
          >
            <Download className="h-4 w-4" /> Export CSV ({events.length} rows)
          </button>
          <button
            type="button"
            onClick={loadDemoData}
            className="rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Load 10-Day Sample Data
          </button>
          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  "Clear only Google Keep imported events? Events logged directly in Orion will be kept."
                )
              ) {
                clearKeepImports();
              }
            }}
            className="flex items-center gap-1.5 rounded-xl bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-400/60 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/30"
          >
            <Trash2 className="h-4 w-4" /> Clear Keep Imports Only
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Clear ALL events (including app-logged entries)?")) {
                clearAllEvents();
              }
            }}
            className="flex items-center gap-1.5 rounded-xl bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-800 ring-1 ring-rose-400/60 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"
          >
            <Trash2 className="h-4 w-4" /> Clear All Events
          </button>
        </div>
      </section>
    </div>
  );
}
