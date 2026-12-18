-- Per-user daily limit for the AI edge functions (parse-schedule, parse-syllabus,
-- parse-calendar, and the planned make-flashcards).
--
-- All of them share one Gemini free-tier quota per Google project (~500
-- requests/day on the primary model). Without a per-caller limit, one person or
-- one script could spend the whole day's quota for everybody.
--
-- Callers are counted under an identity chosen by the edge function:
--   user:<uuid>     signed-in student (JWT verified server-side)
--   install:<uuid>  guest, by a random per-install id the app sends
--   pool:guest      every guest call is ALSO counted here, so faking install
--                   ids cannot drain the project; legacy clients (no install id)
--                   are counted only here
-- Days roll over at midnight Asia/Manila.

CREATE TABLE IF NOT EXISTS public.ai_usage (
  identity text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (identity, day)
);

-- Service role only: no policies, so anon/authenticated can neither read nor write.
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_usage FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.ai_usage_day()
RETURNS date
LANGUAGE sql STABLE
SET search_path = public
AS $$ SELECT (now() AT TIME ZONE 'Asia/Manila')::date $$;

-- Atomically takes one request from each named bucket, or none at all.
-- p_buckets: [{"identity": "user:…", "limit": 10}, {"identity": "pool:guest", "limit": 150}]
-- Returns {"allowed": bool, "blocked": identity|null, "used": n, "limit": n}.
CREATE OR REPLACE FUNCTION public.consume_ai_quota(p_buckets jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b jsonb;
  v_day date := public.ai_usage_day();
  v_used integer;
  v_first jsonb := NULL;
BEGIN
  -- Lock every bucket row first (stable order) so concurrent calls serialise.
  FOR b IN SELECT value FROM jsonb_array_elements(p_buckets) ORDER BY value->>'identity' LOOP
    INSERT INTO public.ai_usage (identity, day, count)
    VALUES (b->>'identity', v_day, 0)
    ON CONFLICT (identity, day) DO NOTHING;
    SELECT count INTO v_used FROM public.ai_usage
      WHERE identity = b->>'identity' AND day = v_day FOR UPDATE;
    IF v_used >= (b->>'limit')::integer THEN
      RETURN jsonb_build_object('allowed', false, 'blocked', b->>'identity',
                                'used', v_used, 'limit', (b->>'limit')::integer);
    END IF;
    IF v_first IS NULL THEN
      v_first := jsonb_build_object('used', v_used + 1, 'limit', (b->>'limit')::integer);
    END IF;
  END LOOP;

  UPDATE public.ai_usage SET count = count + 1, updated_at = now()
  WHERE day = v_day AND identity IN (SELECT value->>'identity' FROM jsonb_array_elements(p_buckets));

  RETURN jsonb_build_object('allowed', true, 'blocked', NULL)
         || COALESCE(v_first, '{}'::jsonb);
END;
$$;

-- Gives the request back when the AI call itself failed, so a provider outage
-- or a bad photo does not cost the student one of their daily scans.
CREATE OR REPLACE FUNCTION public.refund_ai_quota(p_identities text[])
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.ai_usage SET count = GREATEST(count - 1, 0), updated_at = now()
  WHERE day = public.ai_usage_day() AND identity = ANY (p_identities);
$$;

REVOKE ALL ON FUNCTION public.consume_ai_quota(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_ai_quota(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_quota(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_ai_quota(text[]) TO service_role;
