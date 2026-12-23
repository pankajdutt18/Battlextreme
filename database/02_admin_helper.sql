-- ============================================================================
-- BattleXtreme — Phase 4.1 Database Migration: Matches Table & RLS
-- Safe to inspect and run in the Supabase SQL Editor.
-- Does not drop or modify existing profiles or auth data.
-- ============================================================================

-- 1. Create matches table
CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3),
  description TEXT,
  match_type TEXT NOT NULL CHECK (match_type IN ('Free', 'Paid')),
  game TEXT NOT NULL DEFAULT 'BGMI' CHECK (game = 'BGMI'),
  map TEXT NOT NULL CHECK (map IN ('Erangel', 'Miramar', 'Sanhok', 'Vikendi')),
  perspective TEXT NOT NULL CHECK (perspective IN ('TPP', 'FPP')),
  match_date DATE NOT NULL,
  match_time TIME NOT NULL,
  entry_fee NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (entry_fee >= 0),
  prize_pool NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (prize_pool >= 0),
  total_slots INTEGER NOT NULL CHECK (total_slots > 0),
  status TEXT NOT NULL DEFAULT 'Upcoming' CHECK (status IN ('Upcoming', 'Live', 'Completed', 'Cancelled')),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_free_paid_entry CHECK (
    (match_type = 'Free' AND entry_fee = 0) OR
    (match_type = 'Paid' AND entry_fee > 0)
  )
);

-- 2. Useful indexes for filtering and sorting matches
CREATE INDEX IF NOT EXISTS idx_matches_status ON public.matches (status);
CREATE INDEX IF NOT EXISTS idx_matches_date_time ON public.matches (match_date, match_time);

-- 3. Ensure updated_at trigger function exists and attach to matches
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_matches_updated_at ON public.matches;
CREATE TRIGGER set_matches_updated_at
  BEFORE UPDATE ON public.matches
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 4. Helper function to check whether the current user is a trusted admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

-- 5. Enable Row Level Security
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;

-- 6. Grants for anon and authenticated roles
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.matches TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.matches TO authenticated;

-- 7. RLS Policies
-- Public visitors (anon) can view Upcoming and Live matches
DROP POLICY IF EXISTS "Public can view upcoming and live matches" ON public.matches;
CREATE POLICY "Public can view upcoming and live matches"
  ON public.matches
  FOR SELECT
  TO anon
  USING (status IN ('Upcoming', 'Live'));

-- Authenticated users (players & admins) can view Upcoming, Live, Completed, and Cancelled matches
DROP POLICY IF EXISTS "Authenticated users can view all matches" ON public.matches;
CREATE POLICY "Authenticated users can view all matches"
  ON public.matches
  FOR SELECT
  TO authenticated
  USING (status IN ('Upcoming', 'Live', 'Completed', 'Cancelled'));

-- Only admins can create matches (and created_by must match their own auth.uid())
DROP POLICY IF EXISTS "Admins can insert matches" ON public.matches;
CREATE POLICY "Admins can insert matches"
  ON public.matches
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() AND created_by = auth.uid());

-- Only admins can update matches
DROP POLICY IF EXISTS "Admins can update matches" ON public.matches;
CREATE POLICY "Admins can update matches"
  ON public.matches
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Only admins can delete matches
DROP POLICY IF EXISTS "Admins can delete matches" ON public.matches;
CREATE POLICY "Admins can delete matches"
  ON public.matches
  FOR DELETE
  TO authenticated
  USING (public.is_admin());
