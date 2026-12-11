-- Project Orion: Supabase Schema with Authenticated Caregiver RLS
-- Run this inside the Supabase SQL Editor when enabling private two-phone cloud sync.

CREATE TABLE IF NOT EXISTS public.babies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Baby Orion',
  birth_date DATE NOT NULL DEFAULT CURRENT_DATE,
  target_feed_interval_mins INT NOT NULL DEFAULT 150,
  target_wake_window_mins INT NOT NULL DEFAULT 60,
  volume_unit TEXT NOT NULL DEFAULT 'oz',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.care_events (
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

-- Allowlist mapping each baby_id to the authorized caregiver email addresses
CREATE TABLE IF NOT EXISTS public.baby_caregivers (
  baby_id UUID NOT NULL,
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (baby_id, email)
);

CREATE INDEX IF NOT EXISTS idx_care_events_baby_started
  ON public.care_events (baby_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_baby_caregivers_email_lower
  ON public.baby_caregivers (LOWER(email));

-- Ensure existing databases created before 'note' and 'pump' were added allow all event types
ALTER TABLE public.care_events DROP CONSTRAINT IF EXISTS care_events_event_type_check;
ALTER TABLE public.care_events
  ADD CONSTRAINT care_events_event_type_check
  CHECK (event_type IN ('feed', 'nap', 'diaper', 'note', 'pump'));

-- =============================================================================
-- STRICT ROW-LEVEL SECURITY (RLS)
-- Revokes all anonymous access so public visitors cannot read or modify data.
-- Only signed-in users listed in public.baby_caregivers can access their baby_id.
-- =============================================================================

REVOKE ALL ON TABLE public.babies, public.care_events, public.baby_caregivers FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.babies, public.care_events TO authenticated;
GRANT SELECT ON TABLE public.baby_caregivers TO authenticated;

ALTER TABLE public.babies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.care_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.baby_caregivers ENABLE ROW LEVEL SECURITY;

-- Remove any legacy open policies
DROP POLICY IF EXISTS "Allow family sync on babies" ON public.babies;
DROP POLICY IF EXISTS "Allow family sync on care_events" ON public.care_events;
DROP POLICY IF EXISTS "Caregivers can manage assigned babies" ON public.babies;
DROP POLICY IF EXISTS "Caregivers can manage assigned care_events" ON public.care_events;
DROP POLICY IF EXISTS "Caregivers can read own memberships" ON public.baby_caregivers;

CREATE POLICY "Caregivers can read own memberships"
  ON public.baby_caregivers FOR SELECT TO authenticated
  USING (LOWER(email) = LOWER(COALESCE(auth.jwt() ->> 'email', '')));

CREATE POLICY "Caregivers can manage assigned babies"
  ON public.babies FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.baby_caregivers bc
      WHERE bc.baby_id = babies.id
        AND LOWER(bc.email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.baby_caregivers bc
      WHERE bc.baby_id = babies.id
        AND LOWER(bc.email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    )
  );

CREATE POLICY "Caregivers can manage assigned care_events"
  ON public.care_events FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.baby_caregivers bc
      WHERE bc.baby_id = care_events.baby_id
        AND LOWER(bc.email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.baby_caregivers bc
      WHERE bc.baby_id = care_events.baby_id
        AND LOWER(bc.email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    )
  );

-- Enable Realtime replication for instant updates between authenticated devices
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

-- =============================================================================
-- REQUIRED ONE-TIME STEP: Authorize your two caregiver emails!
-- Replace the baby_id (from Settings -> Shared Family Sync ID) and emails below,
-- then run this INSERT in the Supabase SQL Editor:
--
-- INSERT INTO public.baby_caregivers (baby_id, email)
-- VALUES
--   ('YOUR-FAMILY-SYNC-UUID-HERE', 'parent1@example.com'),
--   ('YOUR-FAMILY-SYNC-UUID-HERE', 'parent2@example.com')
-- ON CONFLICT DO NOTHING;
-- =============================================================================
