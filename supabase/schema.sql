-- Project Orion: Supabase Schema
-- Run this inside the Supabase SQL Editor when enabling two-phone cloud sync.

CREATE TABLE IF NOT EXISTS babies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Baby Orion',
  birth_date DATE NOT NULL DEFAULT CURRENT_DATE,
  target_feed_interval_mins INT NOT NULL DEFAULT 150,
  target_wake_window_mins INT NOT NULL DEFAULT 60,
  volume_unit TEXT NOT NULL DEFAULT 'oz',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS care_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  baby_id UUID NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('feed', 'nap', 'diaper', 'note', 'pump')),
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  feed_method TEXT,
  amount_ml NUMERIC,
  diaper_kind TEXT,
  logged_by_name TEXT,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'app',
  import_hash TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_care_events_baby_started
  ON care_events (baby_id, started_at DESC);

-- Ensure existing databases created before 'note' and 'pump' were added allow all event types
ALTER TABLE public.care_events DROP CONSTRAINT IF EXISTS care_events_event_type_check;
ALTER TABLE public.care_events
  ADD CONSTRAINT care_events_event_type_check
  CHECK (event_type IN ('feed', 'nap', 'diaper', 'note', 'pump'));

-- Allow client-side anon/publishable key access for shared family sync
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.babies, public.care_events TO anon, authenticated;

ALTER TABLE public.babies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow family sync on babies" ON public.babies;
CREATE POLICY "Allow family sync on babies"
  ON public.babies FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow family sync on care_events" ON public.care_events;
CREATE POLICY "Allow family sync on care_events"
  ON public.care_events FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Enable Realtime replication for instant updates between devices
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'care_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE care_events;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'babies'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE babies;
  END IF;
END $$;

-- Note: For production deployment with Google Auth, enable Row-Level Security (RLS)
-- and add a `baby_caregivers` table restricting reads/writes to your two user IDs.
