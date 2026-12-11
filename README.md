# Project Orion · Newborn Care Tracker & Schedule PWA

A fast, mobile-first **newborn feeding, pumping, sleep, diaper, and milestone tracker** built as an installable Progressive Web App (PWA) for parents sharing care shifts across two phones.

<p align="center">
  <img src="./docs/orion-demo.gif" alt="Project Orion mobile walkthrough showing Today dashboard, Pumped Milk logging, Notes & Milestones, Trends charts, Keep Import, and Dark/Light theme switching" width="380" />
</p>

## What Is Project Orion?

Caring for a newborn means constant handoffs between exhausted parents—often one-handed at 3 AM. **Project Orion** replaces scattered text notes and bloated subscription baby apps with a calm, focused, offline-ready tracker that you own and control:

- **Instant shift handoff:** Open the app and immediately see how long ago the baby last ate, when the next feed or nap is due, which nursing side is up next, and how long baby has been awake or asleep.
- **One-handed, 1-tap logging:** Start/stop live nursing and nap timers, log breast milk or formula bottles, record pumped breast milk volumes, tap Pee/Poop/Both diapers, and jot down milestones (*Took a walk*, *First smile*, *Bath*, *Tummy time*) in seconds.
- **Day & night comfort:** Switch per-device between an **AMOLED Dark Background** (easy on the eyes during overnight feeds) and a crisp **Light Background** in Settings.
- **Your data, your sync:** Works offline in **Local Device Mode** out of the box, or syncs live between two phones using either **Supabase Realtime** or your own shared **Google Sheet**—with zero Play Store install required.

---

## Pages & Features

### 1. Today (`/`) — Live Handoff & Quick Logging
The home screen designed for instant at-a-glance status and 1-tap entries:
- **Live Handoff Header:**
  - **Last Feed:** Time since last feed, method/volume, and countdown to the next target feed.
  - **Awake Window / Sleeping Now:** Live running nap timer while sleeping, or awake duration + next predicted nap time based on your wake window.
  - **Last Diaper:** Time since and type of the last diaper change.
- **1-Tap Quick Actions:**
  - **Feed:** Live **Start Left / Start Right** nursing timers (with automatic alternating-side suggestion) plus a **Bottle** drawer supporting Breast Milk & Formula, quick `oz`/`ml` presets, and custom timestamps.
  - **Pumped Milk:** 1-tap `oz`/`ml` presets plus a **Custom** drawer for exact amounts and custom timestamps.
  - **Nap / Sleep:** 1-tap Start / Wake Up timer (with Cancel option if tapped accidentally).
  - **Diaper:** Single-tap **Pee**, **Poop**, or **Both** buttons.
  - **Note / Milestone:** Free-text note box plus 1-tap preset chips (`Took a walk`, `Tummy time`, `Bath`, `First smile`, `Vitamin D`) to capture everyday moments.
  - **+ Manual Backdating:** Every category has a `+ Manual` button to log past entries with custom start/end times and notes.
- **Caregiver Switcher & Today's Timeline:** Toggle which parent is logging on each device, check Today's totals bar (Feeds, Pumped, Sleep, Diapers), and inline-edit or delete any timeline entry.

### 2. Trends & Charts (`/trends`) — Pattern Spotting
Visualize routines over any rolling window (**Last 7d**, **14d**, **30d**, or any custom **1–90 days**):
- **Daily Averages:** Average sleep hours, feeds, bottle intake, pumped milk, and diapers per active day.
- **Sleep Hours (Day vs. Night):** Stacked bar chart splitting daytime naps (7 AM–7 PM) and overnight sleep (7 PM–7 AM).
- **Bottle Intake / Feeds & Nursing Minutes:** Toggle between daily bottle volume (clearly color-coded **Breast Milk** vs. **Formula**) and feed counts / nursing minutes.
- **Pumped Breast Milk:** Dedicated daily bar chart tracking total breast milk pumped per day in `oz` or `ml`.
- **Diaper Output:** Daily stacked breakdown of Pee, Both, and Poop changes.
- **24-Hour Sleep & Feed Rhythm:** Day-by-day circadian strip showing sleep blocks and feed markers across midnight-to-midnight so emerging schedules jump right out.
- **Notes & Milestones History:** Chronological list of all notes and milestones recorded within the selected window.

### 3. Keep Import (`/import`) — Bring In Historical Notes
Already tracked days or weeks of logs in Google Keep? Migrate them in one pass without losing history:
- Upload a **Google Takeout `.zip`** archive, individual **Keep `.json`** files, or **paste a note directly**.
- Parses natural-language times, ranges (`9:10am-10:05am nap`, `8:15am 3oz bottle`, `9:00am pumped 4oz`, `left 15m`, `pee & poop`), resolves ambiguous AM/PM entries monotonically across each day, and interpolates untimestamped lines.
- Shows a **review & checklist preview** (with automatic FNV-1a duplicate detection and an unmatched-lines list) before importing.

### 4. Settings & Sync (`/settings`) — Personalize, Sync & Export
- **Appearance:** Instant per-device toggle between **Light Background** and **Dark Background**.
- **Two-Phone Sync:** Configure **Google Sheets Sync** (OAuth sign-in + auto-created spreadsheet in your Google Drive) or **Supabase Cloud Sync** (real-time sync with a copyable/joinable Shared Family Sync ID).
- **Baby Profile & Schedule Targets:** Customize baby's name, birth date, target feed interval (mins), wake window (mins), caregiver label, and preferred volume unit (`oz` or `ml`).
- **Pediatrician Export & Data Controls:** 1-click **CSV export** for doctor visits, a **10-day sample history loader** to try out the charts immediately, and safe selective clearing (*Clear Keep Imports Only* or *Clear All Events*).

---

## Sync Options at a Glance

| Mode | Cost | Real-Time | Setup |
| --- | --- | --- | --- |
| **Local Device Mode** | Free | Single device | Works out of the box (`localStorage`) |
| **Google Sheets Sync** | Free | Auto-syncs every 20s + on focus | Paste Google OAuth Client ID & share a Sheet with your partner |
| **Supabase Cloud Sync** | Free tier | Instant via Realtime + 10s fallback | Run [`supabase/schema.sql`](./supabase/schema.sql) and add env vars |

---

## Getting Started

### 1. Local Setup (macOS)

1. Install Node.js (if not already installed):
   ```sh
   brew install node
   ```
2. Install dependencies and start the dev server:
   ```sh
   cd "Project Orion"
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000` on your Mac (or `http://<your-mac-ip>:3000` on your phone over the same Wi-Fi).

### 2. Enable Two-Phone Live Sync

#### Option A: Supabase Realtime (Recommended for instant private sync)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql).
3. In **Authentication → Users**, create accounts for your caregivers (and optionally disable public signups under **Authentication → Sign In / Providers**).
4. Authorize those caregiver emails for your baby's UUID by running the `INSERT INTO public.baby_caregivers` snippet at the bottom of [`supabase/schema.sql`](./supabase/schema.sql).
5. Copy [`.env.example`](./.env.example) to `.env.local` and paste your `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
6. Open **Settings** on each phone and sign in with your caregiver email & password. Unauthenticated visitors stay in private **Local Device Mode** and cannot read cloud data.

#### Option B: Google Sheets Sync
1. Follow the built-in **One-time Google Cloud setup steps** inside the **Settings** tab (enable Google Sheets API + Web OAuth Client ID).
2. Click **Create New Orion Sheet**, share the sheet as *Editor* with your partner's Gmail, and paste the Sheet link in **Settings** on the second phone.

### 3. Install on Both Phones (No App Store Needed)

1. Deploy this project to **Vercel** (free tier gives you a private HTTPS URL, e.g., `npx vercel --prod`).
2. Open the deployed URL in **Chrome** on Android/Pixel (or **Safari** on iOS).
3. Tap **⋮ → Add to Home screen → Install** (on iOS: **Share → Add to Home Screen**).
4. **Orion** launches full-screen like a native app and automatically picks up updates whenever you deploy.

### 4. Import Historical Google Keep Notes

1. Go to [takeout.google.com](https://takeout.google.com), click **Deselect all**, select only **Keep**, and download the `.zip`.
2. Open the **Keep Import** tab in Orion and upload the `.zip` (or `.json` files) to preview, deduplicate, and import your history.

---

## Tech Stack

- **Framework:** Next.js 14 (App Router), React 18, TypeScript
- **Styling:** Tailwind CSS (class-based Dark & Light themes)
- **Charts & Icons:** Recharts, Lucide React
- **Offline & Parsing:** Custom Service Worker PWA (`public/sw.js`), JSZip
- **Optional Sync Backends:** Supabase (`@supabase/supabase-js`) and Google Sheets API v4

---

## Built With Antigravity

Project Orion was designed and built with **[Google Antigravity](https://antigravity.google)** — Google's agentic development platform.
