-- ============================================================================
-- BattleXtreme — Phase 6 UPI ID, Prize Payout & Completion Migration
-- Run this in Supabase SQL Editor.
-- ============================================================================

-- 1. Add upi_id to profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS upi_id TEXT;

-- 2. Add payout_status and payout_sent_at to scrim_prize_verifications
ALTER TABLE public.scrim_prize_verifications
  ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (payout_status IN ('Pending', 'Sent', 'Not Sent'));

ALTER TABLE public.scrim_prize_verifications
  ADD COLUMN IF NOT EXISTS payout_sent_at TIMESTAMPTZ;

-- 3. Protect payout_status from non-admin modification
CREATE OR REPLACE FUNCTION public.protect_prize_verification_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    IF NEW.verification_status NOT IN ('Pending Verification') THEN
      RAISE EXCEPTION 'Permission denied: only admins can approve or reject prize verification.';
    END IF;
    NEW.admin_notes := OLD.admin_notes;
    NEW.verified_at := OLD.verified_at;
    NEW.verified_by := OLD.verified_by;
    NEW.payout_status := OLD.payout_status;
    NEW.payout_sent_at := OLD.payout_sent_at;
    NEW.submitted_at := NOW();
  ELSE
    IF NEW.verification_status IN ('Approved', 'Rejected') AND NEW.verification_status IS DISTINCT FROM OLD.verification_status THEN
      NEW.verified_at := NOW();
      NEW.verified_by := auth.uid();
    END IF;
    IF NEW.payout_status = 'Sent' AND NEW.payout_status IS DISTINCT FROM OLD.payout_status THEN
      NEW.payout_sent_at := NOW();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 4. Enforce that a scrim with prizes can only be marked Completed once all prizes are Sent
CREATE OR REPLACE FUNCTION public.enforce_scrim_completion_on_prizes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_sent_count INTEGER;
BEGIN
  IF NEW.status = 'Completed' AND OLD.status IS DISTINCT FROM 'Completed' THEN
    IF COALESCE(NEW.prize_pool, 0) > 0 AND COALESCE(NEW.prize_winner_count, 0) > 0 THEN
      SELECT COUNT(*) INTO v_sent_count
      FROM public.scrim_prize_verifications
      WHERE scrim_id = NEW.id
        AND verification_status = 'Approved'
        AND payout_status = 'Sent';

      IF v_sent_count < NEW.prize_winner_count THEN
        RAISE EXCEPTION 'Cannot mark scrim as Completed until all % eligible prizes are marked as Sent.', NEW.prize_winner_count;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_scrim_completion_prizes ON public.scrims;
CREATE TRIGGER check_scrim_completion_prizes
  BEFORE UPDATE OF status ON public.scrims
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_scrim_completion_on_prizes();

-- 5. Prize Claim Issues (Report pay not received 3+ days after last match of scrim)
CREATE TABLE IF NOT EXISTS public.prize_claim_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scrim_id UUID NOT NULL REFERENCES public.scrims(id) ON DELETE CASCADE,
  team_registration_id UUID NOT NULL UNIQUE REFERENCES public.scrim_team_registrations(id) ON DELETE CASCADE,
  captain_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  issue_message TEXT NOT NULL CHECK (char_length(trim(issue_message)) >= 5),
  issue_status TEXT NOT NULL DEFAULT 'Open' CHECK (issue_status IN ('Open', 'Resolved')),
  admin_response TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS set_prize_claim_issues_updated_at ON public.prize_claim_issues;
CREATE TRIGGER set_prize_claim_issues_updated_at
  BEFORE UPDATE ON public.prize_claim_issues
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.prize_claim_issues ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.prize_claim_issues TO authenticated;

DROP POLICY IF EXISTS "Captains and admins view prize issues" ON public.prize_claim_issues;
CREATE POLICY "Captains and admins view prize issues"
  ON public.prize_claim_issues FOR SELECT TO authenticated
  USING (auth.uid() = captain_user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admins update prize issues" ON public.prize_claim_issues;
CREATE POLICY "Admins update prize issues"
  ON public.prize_claim_issues FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.submit_prize_claim_issue(
  p_scrim_id UUID,
  p_team_registration_id UUID,
  p_issue_message TEXT
)
RETURNS public.prize_claim_issues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_last_match_date DATE;
  v_verif public.scrim_prize_verifications%ROWTYPE;
  v_issue public.prize_claim_issues%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF char_length(trim(COALESCE(p_issue_message, ''))) < 5 THEN
    RAISE EXCEPTION 'Please describe your issue (at least 5 characters).';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.scrim_team_registrations
    WHERE id = p_team_registration_id AND scrim_id = p_scrim_id AND captain_user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'Only the team captain can submit a prize claim issue.';
  END IF;

  SELECT * INTO v_verif
  FROM public.scrim_prize_verifications
  WHERE team_registration_id = p_team_registration_id AND scrim_id = p_scrim_id;

  IF NOT FOUND OR v_verif.verification_status <> 'Approved' OR v_verif.payout_status = 'Sent' THEN
    RAISE EXCEPTION 'Prize issue can only be reported for approved prizes not yet marked as Sent.';
  END IF;

  SELECT MAX(match_date) INTO v_last_match_date
  FROM public.scrim_matches
  WHERE scrim_id = p_scrim_id;

  IF v_last_match_date IS NULL THEN
    RAISE EXCEPTION 'No match schedule found for this scrim.';
  END IF;

  IF CURRENT_DATE < v_last_match_date OR CURRENT_DATE > (v_last_match_date + INTERVAL '3 days')::DATE THEN
    RAISE EXCEPTION 'Prize claim issues can only be submitted within 3 days after the last match date (%).', v_last_match_date;
  END IF;

  INSERT INTO public.prize_claim_issues (
    scrim_id, team_registration_id, captain_user_id, issue_message, issue_status
  )
  VALUES (
    p_scrim_id, p_team_registration_id, v_user_id, trim(p_issue_message), 'Open'
  )
  RETURNING * INTO v_issue;

  RETURN v_issue;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_prize_claim_issue(UUID, UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
