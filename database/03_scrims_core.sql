-- ============================================================================
-- BattleXtreme — Phase 6: Complete Squad-Based Scrim System Transformation
-- Safe Migration Order:
--   1. database/schema.sql (profiles & auth)
--   2. database/phase4_schema.sql (is_admin helper & handle_updated_at)
--   3. database/phase6_scrim_transformation.sql (THIS FILE)
--
-- SAFETY NOTICE:
-- - Does NOT delete user accounts, profiles, or historical data.
-- - Safely archives legacy Phase 4.4 individual scrim tables if they exist.
-- - Run in Supabase SQL Editor.
-- ============================================================================

-- 0. Ensure helper functions exist
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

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

-- 1. Safely archive legacy Phase 4.4 individual scrim tables if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'scrim_registrations' AND column_name = 'player_id'
  ) THEN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'legacy_scrim_registrations_archive') THEN
      ALTER TABLE public.scrim_registrations RENAME TO legacy_scrim_registrations_archive;
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'scrims' AND column_name = 'scrim_type'
  ) THEN
    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'legacy_scrims_archive') THEN
      ALTER TABLE public.scrims RENAME TO legacy_scrims_archive;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 2. SCRIMS TABLE (Unified Free Squad-Based Scrim Events)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scrims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3),
  description TEXT,
  banner_url TEXT,
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Registration Open', 'Registration Closed', 'Live', 'Completed', 'Cancelled')),
  registration_open_at TIMESTAMPTZ NOT NULL,
  registration_close_at TIMESTAMPTZ NOT NULL,
  maximum_teams INTEGER NOT NULL CHECK (maximum_teams > 0),
  number_of_matches INTEGER NOT NULL CHECK (number_of_matches > 0),
  prize_pool NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (prize_pool >= 0),
  prize_winner_count INTEGER NOT NULL DEFAULT 1 CHECK (prize_winner_count >= 0),
  common_idp_timing_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  common_idp_time TIME,
  rules TEXT,
  faqs JSONB NOT NULL DEFAULT '[]'::jsonb,
  help_information TEXT,
  check_in_instructions TEXT,
  team_eligibility_conditions TEXT,
  prize_distribution_instructions TEXT,
  prize_verification_requirements TEXT,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_scrim_reg_window CHECK (registration_close_at > registration_open_at),
  CONSTRAINT valid_scrim_prize_winners CHECK (prize_winner_count <= maximum_teams)
);

CREATE INDEX IF NOT EXISTS idx_phase6_scrims_status ON public.scrims (status);
CREATE INDEX IF NOT EXISTS idx_phase6_scrims_reg_close ON public.scrims (registration_close_at);

DROP TRIGGER IF EXISTS set_phase6_scrims_updated_at ON public.scrims;
CREATE TRIGGER set_phase6_scrims_updated_at
  BEFORE UPDATE ON public.scrims
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 3. SCRIM MATCHES TABLE (Multiple Matches per Scrim)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scrim_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scrim_id UUID NOT NULL REFERENCES public.scrims(id) ON DELETE CASCADE,
  match_number INTEGER NOT NULL CHECK (match_number > 0),
  map TEXT NOT NULL CHECK (map IN ('Erangel', 'Miramar', 'Sanhok', 'Vikendi')),
  match_date DATE NOT NULL,
  match_start_time TIME NOT NULL,
  idp_release_time TIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'Upcoming' CHECK (status IN ('Upcoming', 'Live', 'Completed', 'Cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_scrim_match_number UNIQUE (scrim_id, match_number)
);

CREATE INDEX IF NOT EXISTS idx_scrim_matches_scrim_id ON public.scrim_matches (scrim_id, match_number);

DROP TRIGGER IF EXISTS set_scrim_matches_updated_at ON public.scrim_matches;
CREATE TRIGGER set_scrim_matches_updated_at
  BEFORE UPDATE ON public.scrim_matches
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 4. SCRIM SCORING CONFIGURATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scrim_scoring_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scrim_id UUID NOT NULL UNIQUE REFERENCES public.scrims(id) ON DELETE CASCADE,
  placement_points_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  kill_points_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  points_per_kill NUMERIC(6, 2) NOT NULL DEFAULT 1 CHECK (points_per_kill >= 0),
  placement_points JSONB NOT NULL DEFAULT '{"1":10,"2":6,"3":5,"4":4,"5":3,"6":2,"7":1,"8":1}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_scrim_scoring_updated_at ON public.scrim_scoring_configs;
CREATE TRIGGER set_scrim_scoring_updated_at
  BEFORE UPDATE ON public.scrim_scoring_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================================
-- 5. SCRIM TEAM REGISTRATIONS & FOUR-PLAYER ROSTER
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scrim_team_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scrim_id UUID NOT NULL REFERENCES public.scrims(id) ON DELETE CASCADE,
  captain_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_name TEXT NOT NULL CHECK (char_length(trim(team_name)) >= 2 AND char_length(trim(team_name)) <= 40),
  slot_number INTEGER NOT NULL CHECK (slot_number > 0),
  team_status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (team_status IN ('Confirmed', 'Withdrawn')),
  registration_status TEXT NOT NULL DEFAULT 'Registered' CHECK (registration_status IN ('Registered', 'Withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce unique captain, unique team name, and unique slot number among active registrations
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_scrim_captain
  ON public.scrim_team_registrations (scrim_id, captain_user_id)
  WHERE registration_status = 'Registered';

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_scrim_team_name
  ON public.scrim_team_registrations (scrim_id, LOWER(trim(team_name)))
  WHERE registration_status = 'Registered';

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_scrim_slot
  ON public.scrim_team_registrations (scrim_id, slot_number)
  WHERE registration_status = 'Registered';

CREATE INDEX IF NOT EXISTS idx_scrim_team_reg_scrim_id ON public.scrim_team_registrations (scrim_id);
CREATE INDEX IF NOT EXISTS idx_scrim_team_reg_captain ON public.scrim_team_registrations (captain_user_id);

DROP TRIGGER IF EXISTS set_scrim_team_reg_updated_at ON public.scrim_team_registrations;
CREATE TRIGGER set_scrim_team_reg_updated_at
  BEFORE UPDATE ON public.scrim_team_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Protect slot numbers and captain ownership on updates
CREATE OR REPLACE FUNCTION public.protect_scrim_team_reg()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_scrim_status TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    IF NEW.scrim_id IS DISTINCT FROM OLD.scrim_id
       OR NEW.captain_user_id IS DISTINCT FROM OLD.captain_user_id
       OR NEW.slot_number IS DISTINCT FROM OLD.slot_number THEN
      RAISE EXCEPTION 'Permission denied: cannot modify scrim, captain, or slot number.';
    END IF;

    SELECT status INTO v_scrim_status FROM public.scrims WHERE id = OLD.scrim_id;
    IF v_scrim_status NOT IN ('Registration Open', 'Registration Closed') AND NEW.registration_status = 'Withdrawn' THEN
      RAISE EXCEPTION 'Cannot withdraw after scrim has started or completed.';
    END IF;
  END IF;

  IF NEW.registration_status = 'Withdrawn' THEN
    NEW.team_status := 'Withdrawn';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_scrim_team_reg_protection ON public.scrim_team_registrations;
CREATE TRIGGER enforce_scrim_team_reg_protection
  BEFORE UPDATE ON public.scrim_team_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_scrim_team_reg();

-- Four-player roster table
CREATE TABLE IF NOT EXISTS public.scrim_team_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.scrim_team_registrations(id) ON DELETE CASCADE,
  player_name TEXT NOT NULL CHECK (char_length(trim(player_name)) >= 2),
  bgmi_ign TEXT NOT NULL CHECK (char_length(trim(bgmi_ign)) >= 2),
  bgmi_id TEXT NOT NULL CHECK (bgmi_id ~ '^[0-9]{6,15}$'),
  player_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_captain BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_bgmi_id_per_squad UNIQUE (registration_id, bgmi_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_captain_per_squad
  ON public.scrim_team_players (registration_id)
  WHERE is_captain = TRUE;

CREATE INDEX IF NOT EXISTS idx_scrim_team_players_reg ON public.scrim_team_players (registration_id);

-- ============================================================================
-- 6. SCRIM MATCH RESULTS TABLE & CONFIGURABLE SCORING TRIGGER
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scrim_match_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scrim_id UUID NOT NULL REFERENCES public.scrims(id) ON DELETE CASCADE,
  scrim_match_id UUID NOT NULL REFERENCES public.scrim_matches(id) ON DELETE CASCADE,
  team_registration_id UUID NOT NULL REFERENCES public.scrim_team_registrations(id) ON DELETE CASCADE,
  placement INTEGER NOT NULL CHECK (placement > 0),
  kills INTEGER NOT NULL DEFAULT 0 CHECK (kills >= 0),
  placement_points NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (placement_points >= 0),
  kill_points NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (kill_points >= 0),
  total_points NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (total_points >= 0),
  published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT unique_result_per_team_match UNIQUE (scrim_match_id, team_registration_id)
);

CREATE INDEX IF NOT EXISTS idx_scrim_match_results_scrim ON public.scrim_match_results (scrim_id, published);
CREATE INDEX IF NOT EXISTS idx_scrim_match_results_match ON public.scrim_match_results (scrim_match_id);

DROP TRIGGER IF EXISTS set_scrim_match_results_updated_at ON public.scrim_match_results;
CREATE TRIGGER set_scrim_match_results_updated_at
  BEFORE UPDATE ON public.scrim_match_results
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Automatically calculate points from scrim_scoring_configs
CREATE OR REPLACE FUNCTION public.calculate_scrim_match_result_points()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_cfg public.scrim_scoring_configs%ROWTYPE;
  v_place_pts NUMERIC(10, 2) := 0;
  v_kill_pts NUMERIC(10, 2) := 0;
BEGIN
  SELECT * INTO v_cfg
  FROM public.scrim_scoring_configs
  WHERE scrim_id = NEW.scrim_id;

  IF NOT FOUND THEN
    -- Fallback defaults if config row wasn't created
    v_place_pts := CASE NEW.placement
      WHEN 1 THEN 10 WHEN 2 THEN 6 WHEN 3 THEN 5 WHEN 4 THEN 4
      WHEN 5 THEN 3 WHEN 6 THEN 2 WHEN 7 THEN 1 WHEN 8 THEN 1 ELSE 0
    END;
    v_kill_pts := NEW.kills * 1;
  ELSE
    IF v_cfg.placement_points_enabled THEN
      v_place_pts := COALESCE((v_cfg.placement_points ->> NEW.placement::TEXT)::NUMERIC, 0);
    END IF;
    IF v_cfg.kill_points_enabled THEN
      v_kill_pts := NEW.kills * COALESCE(v_cfg.points_per_kill, 1);
    END IF;
  END IF;

  NEW.placement_points := v_place_pts;
  NEW.kill_points := v_kill_pts;
  NEW.total_points := v_place_pts + v_kill_pts;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS compute_scrim_match_result_points ON public.scrim_match_results;
CREATE TRIGGER compute_scrim_match_result_points
  BEFORE INSERT OR UPDATE OF kills, placement, scrim_id ON public.scrim_match_results
  FOR EACH ROW
  EXECUTE FUNCTION public.calculate_scrim_match_result_points();

-- ============================================================================
-- 7. PRIZE VERIFICATION TABLE (Manual Screenshot Verification)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scrim_prize_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scrim_id UUID NOT NULL REFERENCES public.scrims(id) ON DELETE CASCADE,
  team_registration_id UUID NOT NULL UNIQUE REFERENCES public.scrim_team_registrations(id) ON DELETE CASCADE,
  submitted_screenshot_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'Not Submitted'
    CHECK (verification_status IN ('Not Submitted', 'Pending Verification', 'Approved', 'Rejected')),
  admin_notes TEXT,
  submitted_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_prize_verif_scrim ON public.scrim_prize_verifications (scrim_id, verification_status);

DROP TRIGGER IF EXISTS set_prize_verif_updated_at ON public.scrim_prize_verifications;
CREATE TRIGGER set_prize_verif_updated_at
  BEFORE UPDATE ON public.scrim_prize_verifications
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE OR REPLACE FUNCTION public.protect_prize_verification_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    -- Captains cannot approve/reject or set admin_notes/verified_by
    IF NEW.verification_status NOT IN ('Pending Verification') THEN
      RAISE EXCEPTION 'Permission denied: only admins can approve or reject prize verification.';
    END IF;
    NEW.admin_notes := OLD.admin_notes;
    NEW.verified_at := OLD.verified_at;
    NEW.verified_by := OLD.verified_by;
    NEW.submitted_at := NOW();
  ELSE
    IF NEW.verification_status IN ('Approved', 'Rejected') AND NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      NEW.verified_at := NOW();
      NEW.verified_by := auth.uid();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_prize_verif_protection ON public.scrim_prize_verifications;
CREATE TRIGGER enforce_prize_verif_protection
  BEFORE UPDATE ON public.scrim_prize_verifications
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_prize_verification_fields();

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) & GRANTS
-- ============================================================================
ALTER TABLE public.scrims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrim_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrim_scoring_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrim_team_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrim_team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrim_match_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrim_prize_verifications ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.scrims, public.scrim_matches, public.scrim_scoring_configs, public.scrim_match_results TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.scrims, public.scrim_matches, public.scrim_scoring_configs, public.scrim_match_results TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scrim_team_registrations, public.scrim_team_players, public.scrim_prize_verifications TO authenticated;

-- Scrims policies
DROP POLICY IF EXISTS "Public view published scrims" ON public.scrims;
CREATE POLICY "Public view published scrims"
  ON public.scrims FOR SELECT TO anon, authenticated
  USING (status <> 'Draft' OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage scrims" ON public.scrims;
CREATE POLICY "Admins manage scrims"
  ON public.scrims FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Scrim Matches policies
DROP POLICY IF EXISTS "Public view scrim matches" ON public.scrim_matches;
CREATE POLICY "Public view scrim matches"
  ON public.scrim_matches FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.scrims s
      WHERE s.id = scrim_id AND (s.status <> 'Draft' OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "Admins manage scrim matches" ON public.scrim_matches;
CREATE POLICY "Admins manage scrim matches"
  ON public.scrim_matches FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Scoring configs policies
DROP POLICY IF EXISTS "Public view scrim scoring" ON public.scrim_scoring_configs;
CREATE POLICY "Public view scrim scoring"
  ON public.scrim_scoring_configs FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.scrims s
      WHERE s.id = scrim_id AND (s.status <> 'Draft' OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "Admins manage scrim scoring" ON public.scrim_scoring_configs;
CREATE POLICY "Admins manage scrim scoring"
  ON public.scrim_scoring_configs FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Team registrations policies (captains read/update own; admins manage all)
DROP POLICY IF EXISTS "Captains and admins view team regs" ON public.scrim_team_registrations;
CREATE POLICY "Captains and admins view team regs"
  ON public.scrim_team_registrations FOR SELECT TO authenticated
  USING (auth.uid() = captain_user_id OR public.is_admin());

DROP POLICY IF EXISTS "Captains update own team reg" ON public.scrim_team_registrations;
CREATE POLICY "Captains update own team reg"
  ON public.scrim_team_registrations FOR UPDATE TO authenticated
  USING (auth.uid() = captain_user_id OR public.is_admin())
  WITH CHECK (auth.uid() = captain_user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admins delete team reg" ON public.scrim_team_registrations;
CREATE POLICY "Admins delete team reg"
  ON public.scrim_team_registrations FOR DELETE TO authenticated
  USING (public.is_admin());

-- Team players policies
DROP POLICY IF EXISTS "Captains and admins view team players" ON public.scrim_team_players;
CREATE POLICY "Captains and admins view team players"
  ON public.scrim_team_players FOR SELECT TO authenticated
  USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.scrim_team_registrations r
      WHERE r.id = registration_id AND r.captain_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Captains manage own teammates while open" ON public.scrim_team_players;
CREATE POLICY "Captains manage own teammates while open"
  ON public.scrim_team_players FOR UPDATE TO authenticated
  USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.scrim_team_registrations r
      JOIN public.scrims s ON s.id = r.scrim_id
      WHERE r.id = registration_id
        AND r.captain_user_id = auth.uid()
        AND s.status IN ('Registration Open', 'Registration Closed')
    )
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.scrim_team_registrations r
      JOIN public.scrims s ON s.id = r.scrim_id
      WHERE r.id = registration_id
        AND r.captain_user_id = auth.uid()
        AND s.status IN ('Registration Open', 'Registration Closed')
    )
  );

-- Match results policies
DROP POLICY IF EXISTS "Public view published scrim results" ON public.scrim_match_results;
CREATE POLICY "Public view published scrim results"
  ON public.scrim_match_results FOR SELECT TO anon, authenticated
  USING (published = TRUE OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage scrim results" ON public.scrim_match_results;
CREATE POLICY "Admins manage scrim results"
  ON public.scrim_match_results FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Prize verifications policies
DROP POLICY IF EXISTS "Captains and admins view prize verif" ON public.scrim_prize_verifications;
CREATE POLICY "Captains and admins view prize verif"
  ON public.scrim_prize_verifications FOR SELECT TO authenticated
  USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.scrim_team_registrations r
      WHERE r.id = team_registration_id AND r.captain_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Captains and admins manage prize verif" ON public.scrim_prize_verifications;
CREATE POLICY "Captains and admins manage prize verif"
  ON public.scrim_prize_verifications FOR ALL TO authenticated
  USING (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.scrim_team_registrations r
      WHERE r.id = team_registration_id AND r.captain_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin() OR
    EXISTS (
      SELECT 1 FROM public.scrim_team_registrations r
      WHERE r.id = team_registration_id AND r.captain_user_id = auth.uid()
    )
  );

-- ============================================================================
-- 9. TRANSACTION-SAFE RPCs & PUBLIC STANDINGS FUNCTIONS
-- ============================================================================

-- A. Public count of active registered teams per scrim
CREATE OR REPLACE FUNCTION public.get_scrim_team_counts()
RETURNS TABLE (scrim_id UUID, registered_teams BIGINT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.scrim_id, COUNT(*)::BIGINT AS registered_teams
  FROM public.scrim_team_registrations r
  WHERE r.registration_status = 'Registered'
  GROUP BY r.scrim_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_scrim_team_counts() TO anon, authenticated;

-- B. Public squad list for Scrim Details -> SQUADS tab (no private email/auth exposed)
CREATE OR REPLACE FUNCTION public.get_scrim_public_squads(p_scrim_id UUID)
RETURNS TABLE (
  registration_id UUID,
  team_name TEXT,
  slot_number INTEGER,
  registration_status TEXT,
  captain_name TEXT,
  players JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id AS registration_id,
    r.team_name,
    r.slot_number,
    r.registration_status,
    COALESCE(
      (SELECT tp.player_name FROM public.scrim_team_players tp WHERE tp.registration_id = r.id AND tp.is_captain = TRUE LIMIT 1),
      p.full_name
    ) AS captain_name,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'player_name', tp.player_name,
            'bgmi_ign', tp.bgmi_ign,
            'bgmi_id', tp.bgmi_id,
            'is_captain', tp.is_captain
          )
          ORDER BY tp.is_captain DESC, tp.created_at ASC
        )
        FROM public.scrim_team_players tp
        WHERE tp.registration_id = r.id
      ),
      '[]'::jsonb
    ) AS players
  FROM public.scrim_team_registrations r
  JOIN public.profiles p ON p.id = r.captain_user_id
  WHERE r.scrim_id = p_scrim_id
    AND r.registration_status = 'Registered'
  ORDER BY r.slot_number ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_scrim_public_squads(UUID) TO anon, authenticated;

-- C. Transaction-safe 4-player team registration & automatic slot allocation
CREATE OR REPLACE FUNCTION public.register_scrim_team(
  p_scrim_id UUID,
  p_team_name TEXT,
  p_players JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_scrim public.scrims%ROWTYPE;
  v_clean_team TEXT := trim(COALESCE(p_team_name, ''));
  v_active_count INTEGER;
  v_next_slot INTEGER;
  v_reg_id UUID;
  v_player JSONB;
  v_captain_count INTEGER := 0;
  v_bgmi_ids TEXT[] := ARRAY[]::TEXT[];
  v_bgmi_id TEXT;
  v_p_name TEXT;
  v_p_ign TEXT;
  v_is_cap BOOLEAN;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register a team.';
  END IF;

  IF char_length(v_clean_team) < 2 OR char_length(v_clean_team) > 40 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 40 characters.';
  END IF;

  IF p_players IS NULL OR jsonb_typeof(p_players) <> 'array' OR jsonb_array_length(p_players) <> 4 THEN
    RAISE EXCEPTION 'Exactly 4 players (1 captain and 3 teammates) are required.';
  END IF;

  -- Lock scrim row for atomic slot allocation
  SELECT * INTO v_scrim
  FROM public.scrims
  WHERE id = p_scrim_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Scrim not found.';
  END IF;

  IF v_scrim.status <> 'Registration Open' THEN
    RAISE EXCEPTION 'Registration is not open for this scrim (current status: %).', v_scrim.status;
  END IF;

  IF NOW() < v_scrim.registration_open_at THEN
    RAISE EXCEPTION 'Registration has not opened yet.';
  END IF;

  IF NOW() > v_scrim.registration_close_at THEN
    RAISE EXCEPTION 'Registration deadline has passed.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.scrim_team_registrations
    WHERE scrim_id = p_scrim_id AND captain_user_id = v_user_id AND registration_status = 'Registered'
  ) THEN
    RAISE EXCEPTION 'You have already registered a team for this scrim.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.scrim_team_registrations
    WHERE scrim_id = p_scrim_id AND LOWER(trim(team_name)) = LOWER(v_clean_team) AND registration_status = 'Registered'
  ) THEN
    RAISE EXCEPTION 'A team with this name is already registered in this scrim.';
  END IF;

  SELECT COUNT(*) INTO v_active_count
  FROM public.scrim_team_registrations
  WHERE scrim_id = p_scrim_id AND registration_status = 'Registered';

  IF v_active_count >= v_scrim.maximum_teams THEN
    RAISE EXCEPTION 'This scrim is full (% / % teams).', v_active_count, v_scrim.maximum_teams;
  END IF;

  -- Validate all 4 players
  FOR v_player IN SELECT * FROM jsonb_array_elements(p_players)
  LOOP
    v_p_name := trim(COALESCE(v_player->>'player_name', ''));
    v_p_ign := trim(COALESCE(v_player->>'bgmi_ign', ''));
    v_bgmi_id := trim(COALESCE(v_player->>'bgmi_id', ''));
    v_is_cap := COALESCE((v_player->>'is_captain')::BOOLEAN, FALSE);

    IF char_length(v_p_name) < 2 OR char_length(v_p_ign) < 2 THEN
      RAISE EXCEPTION 'All 4 players must have a valid Player Name and BGMI IGN.';
    END IF;

    IF v_bgmi_id !~ '^[0-9]{6,15}$' THEN
      RAISE EXCEPTION 'Each BGMI ID must be 6 to 15 digits (invalid: %).', v_bgmi_id;
    END IF;

    IF v_bgmi_id = ANY(v_bgmi_ids) THEN
      RAISE EXCEPTION 'Duplicate BGMI ID (%) is not allowed within the same squad.', v_bgmi_id;
    END IF;
    v_bgmi_ids := array_append(v_bgmi_ids, v_bgmi_id);

    IF v_is_cap THEN
      v_captain_count := v_captain_count + 1;
    END IF;
  END LOOP;

  IF v_captain_count <> 1 THEN
    RAISE EXCEPTION 'Squad must have exactly one captain.';
  END IF;

  -- Allocate lowest available slot number in 1..maximum_teams
  SELECT MIN(s) INTO v_next_slot
  FROM generate_series(1, v_scrim.maximum_teams) AS s
  WHERE s NOT IN (
    SELECT slot_number
    FROM public.scrim_team_registrations
    WHERE scrim_id = p_scrim_id AND registration_status = 'Registered'
  );

  IF v_next_slot IS NULL THEN
    RAISE EXCEPTION 'No available slots remaining.';
  END IF;

  INSERT INTO public.scrim_team_registrations (
    scrim_id, captain_user_id, team_name, slot_number, team_status, registration_status
  )
  VALUES (
    p_scrim_id, v_user_id, v_clean_team, v_next_slot, 'Confirmed', 'Registered'
  )
  RETURNING id INTO v_reg_id;

  FOR v_player IN SELECT * FROM jsonb_array_elements(p_players)
  LOOP
    v_is_cap := COALESCE((v_player->>'is_captain')::BOOLEAN, FALSE);
    INSERT INTO public.scrim_team_players (
      registration_id, player_name, bgmi_ign, bgmi_id, player_user_id, is_captain
    )
    VALUES (
      v_reg_id,
      trim(v_player->>'player_name'),
      trim(v_player->>'bgmi_ign'),
      trim(v_player->>'bgmi_id'),
      CASE WHEN v_is_cap THEN v_user_id ELSE NULL END,
      v_is_cap
    );
  END LOOP;

  RETURN jsonb_build_object(
    'registration_id', v_reg_id,
    'slot_number', v_next_slot,
    'team_name', v_clean_team
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_scrim_team(UUID, TEXT, JSONB) TO authenticated;

-- D. Public overall scrim standings (published matches only)
CREATE OR REPLACE FUNCTION public.get_scrim_standings(p_scrim_id UUID DEFAULT NULL)
RETURNS TABLE (
  scrim_id UUID,
  scrim_title TEXT,
  team_registration_id UUID,
  team_name TEXT,
  slot_number INTEGER,
  matches_played BIGINT,
  total_kills BIGINT,
  best_placement INTEGER,
  total_points NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.id AS scrim_id,
    s.title AS scrim_title,
    r.id AS team_registration_id,
    r.team_name,
    r.slot_number,
    COUNT(res.id)::BIGINT AS matches_played,
    COALESCE(SUM(res.kills), 0)::BIGINT AS total_kills,
    MIN(res.placement)::INTEGER AS best_placement,
    COALESCE(SUM(res.total_points), 0)::NUMERIC AS total_points
  FROM public.scrim_match_results res
  INNER JOIN public.scrim_team_registrations r ON r.id = res.team_registration_id
  INNER JOIN public.scrims s ON s.id = res.scrim_id
  WHERE res.published = TRUE
    AND (p_scrim_id IS NULL OR res.scrim_id = p_scrim_id)
  GROUP BY s.id, s.title, r.id, r.team_name, r.slot_number
  ORDER BY total_points DESC, total_kills DESC, best_placement ASC, r.slot_number ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_scrim_standings(UUID) TO anon, authenticated;

-- E. Public match-wise published results for a scrim
CREATE OR REPLACE FUNCTION public.get_scrim_match_published_results(p_scrim_id UUID, p_scrim_match_id UUID DEFAULT NULL)
RETURNS TABLE (
  result_id UUID,
  scrim_match_id UUID,
  match_number INTEGER,
  map TEXT,
  team_registration_id UUID,
  team_name TEXT,
  slot_number INTEGER,
  placement INTEGER,
  kills INTEGER,
  placement_points NUMERIC,
  kill_points NUMERIC,
  total_points NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    res.id AS result_id,
    sm.id AS scrim_match_id,
    sm.match_number,
    sm.map,
    r.id AS team_registration_id,
    r.team_name,
    r.slot_number,
    res.placement,
    res.kills,
    res.placement_points,
    res.kill_points,
    res.total_points
  FROM public.scrim_match_results res
  INNER JOIN public.scrim_matches sm ON sm.id = res.scrim_match_id
  INNER JOIN public.scrim_team_registrations r ON r.id = res.team_registration_id
  WHERE res.scrim_id = p_scrim_id
    AND res.published = TRUE
    AND (p_scrim_match_id IS NULL OR res.scrim_match_id = p_scrim_match_id)
  ORDER BY sm.match_number ASC, res.placement ASC, res.total_points DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_scrim_match_published_results(UUID, UUID) TO anon, authenticated;

-- F. Submit prize screenshot RPC (verifies captain ownership and top-ranked eligibility)
CREATE OR REPLACE FUNCTION public.submit_scrim_prize_screenshot(
  p_scrim_id UUID,
  p_team_registration_id UUID,
  p_screenshot_path TEXT
)
RETURNS public.scrim_prize_verifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_scrim public.scrims%ROWTYPE;
  v_reg public.scrim_team_registrations%ROWTYPE;
  v_rank INTEGER;
  v_verif public.scrim_prize_verifications%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_scrim FROM public.scrims WHERE id = p_scrim_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Scrim not found.'; END IF;

  SELECT * INTO v_reg FROM public.scrim_team_registrations
  WHERE id = p_team_registration_id AND scrim_id = p_scrim_id AND captain_user_id = v_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the team captain can submit prize verification.'; END IF;

  -- Check rank in published standings
  WITH ranked AS (
    SELECT
      team_registration_id,
      ROW_NUMBER() OVER (ORDER BY total_points DESC, total_kills DESC, best_placement ASC, slot_number ASC) AS pos
    FROM public.get_scrim_standings(p_scrim_id)
  )
  SELECT pos INTO v_rank FROM ranked WHERE team_registration_id = p_team_registration_id;

  IF v_rank IS NULL OR v_rank > v_scrim.prize_winner_count THEN
    RAISE EXCEPTION 'Your team is not within the top % prize-eligible positions.', v_scrim.prize_winner_count;
  END IF;

  INSERT INTO public.scrim_prize_verifications (
    scrim_id, team_registration_id, submitted_screenshot_url, verification_status, submitted_at
  )
  VALUES (
    p_scrim_id, p_team_registration_id, p_screenshot_path, 'Pending Verification', NOW()
  )
  ON CONFLICT (team_registration_id) DO UPDATE
  SET submitted_screenshot_url = EXCLUDED.submitted_screenshot_url,
      verification_status = 'Pending Verification',
      submitted_at = NOW()
  RETURNING * INTO v_verif;

  RETURN v_verif;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_scrim_prize_screenshot(UUID, UUID, TEXT) TO authenticated;

-- ============================================================================
-- 10. SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('scrim-banners', 'scrim-banners', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('prize-screenshots', 'prize-screenshots', false)
ON CONFLICT (id) DO NOTHING;

-- Scrim Banners: Public read, Admin upload/update/delete
DROP POLICY IF EXISTS "Public read scrim banners" ON storage.objects;
CREATE POLICY "Public read scrim banners"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'scrim-banners');

DROP POLICY IF EXISTS "Admins manage scrim banners" ON storage.objects;
CREATE POLICY "Admins manage scrim banners"
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'scrim-banners' AND public.is_admin())
  WITH CHECK (bucket_id = 'scrim-banners' AND public.is_admin());

-- Prize Screenshots (Private Bucket):
-- Path convention: <scrim_id>/<team_registration_id>/<filename>
DROP POLICY IF EXISTS "Captains upload own prize screenshots" ON storage.objects;
CREATE POLICY "Captains upload own prize screenshots"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'prize-screenshots' AND
    EXISTS (
      SELECT 1 FROM public.scrim_team_registrations r
      WHERE r.id::TEXT = (storage.foldername(name))[2]
        AND r.captain_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Captains and admins read prize screenshots" ON storage.objects;
CREATE POLICY "Captains and admins read prize screenshots"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'prize-screenshots' AND (
      public.is_admin() OR
      EXISTS (
        SELECT 1 FROM public.scrim_team_registrations r
        WHERE r.id::TEXT = (storage.foldername(name))[2]
          AND r.captain_user_id = auth.uid()
      )
    )
  );
