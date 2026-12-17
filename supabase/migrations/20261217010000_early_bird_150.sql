-- Early Bird: lifetime Premium for the first 150 users.
--
-- Before this there were three different rules: the signup trigger granted
-- Premium to the first 50 profiles, claim_early_bird() granted it while fewer
-- than 80 users were premium (paying subscribers included, so every purchase
-- quietly used up an early-bird spot), and the paywall's eligibility check read
-- "the 50 oldest profiles" through RLS, which only ever returns the caller's own
-- row, so every signed-in user was shown the offer. The RevenueCat webhook could
-- also switch a "lifetime" early bird off on any EXPIRATION event.
--
-- Now `early_bird` marks the lifetime grant, separate from paid Premium, and
-- both paths hand it out while fewer than 150 users have it.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS early_bird boolean NOT NULL DEFAULT false;

-- Every current premium profile came from the first-50 signup grant.
UPDATE public.profiles SET early_bird = true WHERE is_premium = true AND early_bird = false;

-- Serialises grants so concurrent signups/claims cannot overshoot the limit.
CREATE OR REPLACE FUNCTION public.early_bird_try_grant(p_user uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_taken integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('early_bird_grant'));
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user AND early_bird) THEN
    RETURN true;
  END IF;
  SELECT count(*) INTO v_taken FROM public.profiles WHERE early_bird;
  IF v_taken >= 150 THEN
    RETURN false;
  END IF;
  UPDATE public.profiles SET early_bird = true, is_premium = true WHERE id = p_user;
  RETURN FOUND;
END;
$$;

-- Signup trigger: create the profile, then try for an early-bird spot.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, is_premium) VALUES (new.id, false)
  ON CONFLICT (id) DO NOTHING;
  PERFORM public.early_bird_try_grant(new.id);
  RETURN new;
END;
$$;

-- Called by the paywall's "Claim Early Bird" button (signed-in only).
CREATE OR REPLACE FUNCTION public.claim_early_bird()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  RETURN public.early_bird_try_grant(v_user);
END;
$$;

-- For the paywall: how many lifetime spots are left (0 when full).
CREATE OR REPLACE FUNCTION public.early_bird_spots_left()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT GREATEST(150 - count(*)::integer, 0) FROM public.profiles WHERE early_bird $$;

REVOKE ALL ON FUNCTION public.early_bird_try_grant(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
-- Signups insert into auth.users as supabase_auth_admin; keep the trigger working.
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO supabase_auth_admin;
REVOKE ALL ON FUNCTION public.claim_early_bird() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_early_bird() TO authenticated;
REVOKE ALL ON FUNCTION public.early_bird_spots_left() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.early_bird_spots_left() TO authenticated;
