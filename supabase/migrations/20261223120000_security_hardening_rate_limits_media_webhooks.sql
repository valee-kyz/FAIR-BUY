/*
# Security hardening: persistent rate limits, media ownership, webhook idempotency

1. Plain-English summary
   - Adds a persistent table + functions for the progressive login/OTP/upload
     lockout ladder so it survives edge-function cold starts.
   - Adds a `media_assets` table that records ownership and metadata for every
     uploaded file (public_id, resource_type, bytes, format, owner_id, created_at).
   - Adds a `webhook_events` table for replay protection (idempotency).
   - Removes the extra `anon`/`authenticated` grants and policies that the
     Christmas marquee migration added on `app_settings`. The public marquee is
     read through the edge function's `/settings/christmas-marquee` route, so no
     direct Data API access is needed.

2. Lockout ladder (enforced by these functions)
   - 3 failed attempts allowed; on the 3rd failure lock 5 minutes (stage 1).
   - After the 5-minute lock, one trial: success resets; failure locks 10
     minutes (stage 2).
   - After the 10-minute lock, one trial: success resets; failure locks 24
     hours (stage 3).
   - After the 24-hour stage-3 lock expires, the lockout state is reset.

3. Notes
   - Idempotent: safe to re-run.
   - No existing table data is read, changed, or deleted.
*/

-- ---------------------------------------------------------------------------
-- Persistent progressive rate-limit / lockout state
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limit_lockouts (
  key text PRIMARY KEY,
  fail_count integer NOT NULL DEFAULT 0 CHECK (fail_count >= 0),
  stage integer NOT NULL DEFAULT 0 CHECK (stage >= 0 AND stage <= 3),
  locked_until timestamptz,
  first_failed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rate_limit_lockouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.rate_limit_lockouts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_limit_lockouts TO service_role;

CREATE OR REPLACE FUNCTION public.rate_limit_check(p_key text)
RETURNS TABLE(blocked boolean, stage integer, retry_after_seconds integer, locked_until timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.rate_limit_lockouts%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.rate_limit_lockouts WHERE key = p_key FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, 0, NULL::timestamptz;
    RETURN;
  END IF;

  -- Stage 3 lock expired: reset the lockout state completely.
  IF v_row.stage = 3 AND v_row.locked_until IS NOT NULL AND now() >= v_row.locked_until THEN
    DELETE FROM public.rate_limit_lockouts WHERE key = p_key;
    RETURN QUERY SELECT false, 0, 0, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_row.locked_until IS NOT NULL AND now() < v_row.locked_until THEN
    RETURN QUERY SELECT
      true,
      v_row.stage,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - now())))::integer),
      v_row.locked_until;
    RETURN;
  END IF;

  RETURN QUERY SELECT false, v_row.stage, 0, v_row.locked_until;
END;
$$;

CREATE OR REPLACE FUNCTION public.rate_limit_record_failure(p_key text)
RETURNS TABLE(blocked boolean, stage integer, retry_after_seconds integer, locked_until timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.rate_limit_lockouts%ROWTYPE;
  v_fail integer;
  v_stage integer;
  v_locked timestamptz;
BEGIN
  SELECT * INTO v_row FROM public.rate_limit_lockouts WHERE key = p_key FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.rate_limit_lockouts (key, fail_count, stage, locked_until, first_failed_at, updated_at)
    VALUES (p_key, 1, 0, NULL, now(), now());
    RETURN QUERY SELECT false, 0, 0, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_row.locked_until IS NOT NULL AND now() < v_row.locked_until THEN
    RETURN QUERY SELECT
      true,
      v_row.stage,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - now())))::integer),
      v_row.locked_until;
    RETURN;
  END IF;

  -- Stage 3 lock expired: reset and treat this failure as a fresh stage-0 failure.
  IF v_row.stage = 3 AND v_row.locked_until IS NOT NULL AND now() >= v_row.locked_until THEN
    DELETE FROM public.rate_limit_lockouts WHERE key = p_key;
    INSERT INTO public.rate_limit_lockouts (key, fail_count, stage, locked_until, first_failed_at, updated_at)
    VALUES (p_key, 1, 0, NULL, now(), now());
    RETURN QUERY SELECT false, 0, 0, NULL::timestamptz;
    RETURN;
  END IF;

  v_fail := v_row.fail_count + 1;

  IF v_row.stage = 0 THEN
    IF v_fail >= 3 THEN
      v_stage := 1;
      v_locked := now() + interval '5 minutes';
    ELSE
      v_stage := 0;
      v_locked := NULL;
    END IF;
  ELSIF v_row.stage = 1 THEN
    v_stage := 2;
    v_locked := now() + interval '10 minutes';
  ELSE
    v_stage := 3;
    v_locked := now() + interval '24 hours';
  END IF;

  UPDATE public.rate_limit_lockouts
  SET fail_count = v_fail,
      stage = v_stage,
      locked_until = v_locked,
      updated_at = now()
  WHERE key = p_key;

  IF v_locked IS NOT NULL THEN
    RETURN QUERY SELECT
      true,
      v_stage,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_locked - now())))::integer),
      v_locked;
    RETURN;
  END IF;

  RETURN QUERY SELECT false, v_stage, 0, NULL::timestamptz;
END;
$$;

CREATE OR REPLACE FUNCTION public.rate_limit_reset(p_key text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.rate_limit_lockouts WHERE key = p_key;
$$;

REVOKE ALL ON FUNCTION public.rate_limit_check(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_record_failure(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_reset(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_check(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rate_limit_record_failure(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rate_limit_reset(text) TO service_role;

-- ---------------------------------------------------------------------------
-- Media asset ownership and metadata
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('supabase', 'cloudinary')),
  resource_type text NOT NULL DEFAULT 'image',
  format text NOT NULL,
  bytes bigint NOT NULL CHECK (bytes > 0),
  owner_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('receipt', 'catalog', 'avatar')),
  stored_path text,
  url text NOT NULL,
  original_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT media_assets_provider_public_id_unique UNIQUE (provider, public_id)
);
CREATE INDEX IF NOT EXISTS media_assets_owner_id_idx ON public.media_assets (owner_id);
CREATE INDEX IF NOT EXISTS media_assets_url_idx ON public.media_assets (url);

ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.media_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.media_assets TO service_role;

-- ---------------------------------------------------------------------------
-- Webhook replay protection (idempotency)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  payload_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.webhook_events TO service_role;

-- ---------------------------------------------------------------------------
-- Lock down app_settings again (marquee public read goes through the API)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  policy_name text;
BEGIN
  FOR policy_name IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'app_settings'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.app_settings', policy_name);
  END LOOP;
END $$;

REVOKE ALL PRIVILEGES ON TABLE public.app_settings FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ADMIN') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public.app_settings FROM "ADMIN"';
    BEGIN
      EXECUTE 'REVOKE "ADMIN" FROM authenticator';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END $$;

DROP POLICY IF EXISTS "authenticated_no_direct_access_select" ON public.app_settings;
CREATE POLICY "authenticated_no_direct_access_select"
  ON public.app_settings FOR SELECT TO authenticated USING (false);
DROP POLICY IF EXISTS "authenticated_no_direct_access_insert" ON public.app_settings;
CREATE POLICY "authenticated_no_direct_access_insert"
  ON public.app_settings FOR INSERT TO authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "authenticated_no_direct_access_update" ON public.app_settings;
CREATE POLICY "authenticated_no_direct_access_update"
  ON public.app_settings FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "authenticated_no_direct_access_delete" ON public.app_settings;
CREATE POLICY "authenticated_no_direct_access_delete"
  ON public.app_settings FOR DELETE TO authenticated USING (false);
