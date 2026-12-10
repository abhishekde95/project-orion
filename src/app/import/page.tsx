"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, FileArchive, FileText } from "lucide-react";
import {
  extractKeepNotesFromFiles,
  parseKeepNotes,
  type KeepParseResult,
} from "@/lib/keepParser";
import {
  diaperKindLabel,
  feedMethodLabel,
  formatTimeShort,
  formatVolume,
} from "@/lib/predictions";
import { useOrionStore } from "@/lib/store";

export default function KeepImportPage() {
  const { profile, events, bulkImportEvents } = useOrionStore();
  const [pastedText, setPastedText] = useState("");
  const [pastedTitle, setPastedTitle] = useState(new Date().toISOString().slice(0, 10));
  const [parseResult, setParseResult] = useState<KeepParseResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const existingHashes = useMemo(
    () => new Set(events.map((e) => e.importHash).filter((h): h is string => Boolean(h))),
    [events]
  );

  const applyResult = (result: KeepParseResult) => {
    setParseResult(result);
    const nonDupIds = new Set(
      result.candidates.filter((c) => !c.isDuplicate).map((c) => c.event.id)
    );
    setSelectedIds(nonDupIds);
    setStatusMsg(null);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const notes = await extractKeepNotesFromFiles(files);
    const result = parseKeepNotes(notes, profile.id, existingHashes);
    applyResult(result);
  };

  const handleParsePaste = () => {
    if (!pastedText.trim()) return;
    const result = parseKeepNotes(
      [{ title: pastedTitle, textContent: pastedText }],
      profile.id,
      existingHashes
    );
    applyResult(result);
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCommit = () => {
    if (!parseResult) return;
    const chosen = parseResult.candidates
      .filter((c) => selectedIds.has(c.event.id))
      .map((c) => c.event);
    const added = bulkImportEvents(chosen);
    setStatusMsg(`Imported ${added} event${added === 1 ? "" : "s"} into Project Orion.`);
    setParseResult(null);
    setSelectedIds(new Set());
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Google Keep Takeout Import
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Bring in your historical Keep notes once, then log new events directly in Project Orion.
        </p>
      </header>

      {/* Takeout Instructions */}
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:text-slate-300 dark:shadow-none">
        <div className="font-semibold text-amber-700 dark:text-amber-300">
          How to export from Google Keep:
        </div>
        <ol className="list-decimal space-y-1 pl-4 text-slate-600 dark:text-slate-400">
          <li>
            Visit <strong className="text-slate-900 dark:text-slate-200">takeout.google.com</strong>
            , click <em>Deselect all</em>, then check only{" "}
            <strong className="text-slate-900 dark:text-slate-200">Keep</strong>.
          </li>
          <li>Download the `.zip` archive (contains `Takeout/Keep/*.json` files).</li>
          <li>Upload the `.zip` (or individual `.json` files) below to preview & deduplicate.</li>
        </ol>
      </section>

      {/* File Upload */}
      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center transition hover:border-amber-500 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-amber-400/60">
        <FileArchive className="h-8 w-8 text-amber-600 dark:text-amber-300" />
        <span className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
          Select Takeout `.zip` or Keep `.json` files
        </span>
        <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Processed privately on your device before saving
        </span>
        <input
          type="file"
          accept=".zip,.json"
          multiple
          onChange={handleFileUpload}
          className="hidden"
        />
      </label>

      {/* Paste fallback */}
      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 dark:shadow-none">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <FileText className="h-4 w-4 text-sky-600 dark:text-sky-300" /> Or Paste a Keep Note
          Directly
        </div>
        <input
          type="text"
          value={pastedTitle}
          onChange={(e) => setPastedTitle(e.target.value)}
          placeholder="Note date or title (e.g. 2026-12-08 or Dec 8)"
          className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        />
        <textarea
          rows={5}
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          placeholder={`Example:\n8:15am 3oz bottle\n9:10am-10:05am nap\n10:15am pee diaper\n11:00am left 15m`}
          className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
        />
        <button
          type="button"
          onClick={handleParsePaste}
          className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-white dark:bg-sky-400 dark:text-slate-950"
        >
          Parse Pasted Note
        </button>
      </section>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Preview & Commit */}
      {parseResult && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:shadow-none">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Preview ({selectedIds.size} selected / {parseResult.candidates.length} parsed)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scanned {parseResult.notesScanned} note(s). Duplicates are auto-unchecked.
              </p>
            </div>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleCommit}
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-40"
            >
              Import {selectedIds.size}
            </button>
          </div>

          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {parseResult.candidates.map(({ event, rawLine, noteTitle, isDuplicate }) => (
              <label
                key={event.id}
                className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs ${
                  isDuplicate
                    ? "border-slate-200 bg-slate-50/60 opacity-50 dark:border-slate-800 dark:bg-slate-950/50"
                    : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(event.id)}
                  onChange={() => toggleRow(event.id)}
                  className="mt-0.5 accent-amber-500 dark:accent-amber-400"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                    <span className="uppercase text-amber-700 dark:text-amber-300">
                      {event.eventType}
                    </span>
                    <span>{new Date(event.startedAt).toLocaleDateString()}</span>
                    <span>{formatTimeShort(event.startedAt)}</span>
                    {event.feedMethod && <span>· {feedMethodLabel(event.feedMethod)}</span>}
                    {event.amountMl && (
                      <span>· {formatVolume(event.amountMl, profile.volumeUnit)}</span>
                    )}
                    {event.diaperKind && <span>· {diaperKindLabel(event.diaperKind)}</span>}
                    {isDuplicate && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        Already imported
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {noteTitle}: &ldquo;{rawLine}&rdquo;
                  </div>
                </div>
              </label>
            ))}
          </div>

          {parseResult.unmatchedLines.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Unmatched Lines ({parseResult.unmatchedLines.length})
              </div>
              <ul className="mt-1.5 max-h-28 space-y-1 overflow-y-auto text-[11px] text-slate-500 dark:text-slate-400">
                {parseResult.unmatchedLines.map((u, idx) => (
                  <li key={idx}>
                    [{u.noteTitle}] {u.line}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
