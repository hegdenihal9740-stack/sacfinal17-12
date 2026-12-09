-- 1. Non-negative price constraints (safe for existing valid rows)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sac_events_price_non_negative') THEN
    ALTER TABLE public.sac_events ADD CONSTRAINT sac_events_price_non_negative CHECK (price >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sac_bookings_prices_non_negative') THEN
    ALTER TABLE public.sac_bookings ADD CONSTRAINT sac_bookings_prices_non_negative CHECK (unit_price >= 0 AND total_price >= 0);
  END IF;
END $$;

-- 2. Foreign keys for profile photos so deleted media clears references safely
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'account_profiles_photo_media_fkey') THEN
    ALTER TABLE public.account_profiles
      ADD CONSTRAINT account_profiles_photo_media_fkey
      FOREIGN KEY (photo_media_id) REFERENCES public.media_files(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'community_profiles_photo_media_fkey') THEN
    ALTER TABLE public.community_profiles
      ADD CONSTRAINT community_profiles_photo_media_fkey
      FOREIGN KEY (photo_media_id) REFERENCES public.media_files(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. Missing indexes for hot lookups and foreign keys
CREATE INDEX IF NOT EXISTS media_files_owner_idx ON public.media_files (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sac_events_status_created_idx ON public.sac_events (status, created_at DESC);
CREATE INDEX IF NOT EXISTS sac_events_owner_idx ON public.sac_events (owner_user_id);
CREATE INDEX IF NOT EXISTS sac_follows_target_idx ON public.sac_follows (target_handle);
CREATE INDEX IF NOT EXISTS audit_log_actor_idx ON public.audit_log (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS account_profiles_photo_idx ON public.account_profiles (photo_media_id);
CREATE INDEX IF NOT EXISTS community_profiles_photo_idx ON public.community_profiles (photo_media_id);

-- 4. Conflict-safe legacy account claim function (handles duplicate saves/likes/follows/profiles and non-UUID legacy IDs)
CREATE OR REPLACE FUNCTION public.claim_legacy_account(_auth_user_id uuid, _email text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rec public.legacy_users%ROWTYPE;
  legacy uuid;
  has_uuid boolean := false;
  matches int;
BEGIN
  SELECT count(*) INTO matches
  FROM public.legacy_users
  WHERE lower(email) = lower(_email) AND auth_user_id IS NULL;
  IF matches <> 1 THEN
    RETURN false;
  END IF;

  SELECT * INTO rec
  FROM public.legacy_users
  WHERE lower(email) = lower(_email) AND auth_user_id IS NULL
  FOR UPDATE;

  UPDATE public.legacy_users
  SET auth_user_id = _auth_user_id, claimed_at = now()
  WHERE legacy_id = rec.legacy_id;

  IF rec.name <> '' THEN
    UPDATE public.profiles SET name = rec.name WHERE id = _auth_user_id;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  SELECT _auth_user_id, unnest(rec.roles)
  ON CONFLICT DO NOTHING;

  BEGIN
    legacy := rec.legacy_id::uuid;
    has_uuid := (legacy <> _auth_user_id);
  EXCEPTION WHEN others THEN
    has_uuid := false;
  END;

  IF has_uuid THEN
    -- Keep existing profile if the new account already created one; otherwise transfer legacy profile
    IF NOT EXISTS (SELECT 1 FROM public.account_profiles WHERE user_id = _auth_user_id) THEN
      UPDATE public.account_profiles SET user_id = _auth_user_id WHERE user_id = legacy;
    ELSE
      DELETE FROM public.account_profiles WHERE user_id = legacy;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.community_profiles WHERE user_id = _auth_user_id) THEN
      UPDATE public.community_profiles SET user_id = _auth_user_id WHERE user_id = legacy;
    ELSE
      DELETE FROM public.community_profiles WHERE user_id = legacy;
    END IF;

    UPDATE public.event_listings SET owner_user_id = _auth_user_id WHERE owner_user_id = legacy;
    UPDATE public.sac_events SET owner_user_id = _auth_user_id WHERE owner_user_id = legacy;
    UPDATE public.sac_bookings SET user_id = _auth_user_id WHERE user_id = legacy;
    UPDATE public.media_files SET owner_user_id = _auth_user_id WHERE owner_user_id = legacy;

    -- Merge composite-key tables without violating primary keys
    INSERT INTO public.sac_saved_events (user_id, event_slug, created_at)
    SELECT _auth_user_id, event_slug, created_at FROM public.sac_saved_events WHERE user_id = legacy
    ON CONFLICT (user_id, event_slug) DO NOTHING;
    DELETE FROM public.sac_saved_events WHERE user_id = legacy;

    INSERT INTO public.sac_event_likes (user_id, event_slug, created_at)
    SELECT _auth_user_id, event_slug, created_at FROM public.sac_event_likes WHERE user_id = legacy
    ON CONFLICT (user_id, event_slug) DO NOTHING;
    DELETE FROM public.sac_event_likes WHERE user_id = legacy;

    INSERT INTO public.sac_follows (user_id, target_handle, created_at)
    SELECT _auth_user_id, target_handle, created_at FROM public.sac_follows WHERE user_id = legacy
    ON CONFLICT (user_id, target_handle) DO NOTHING;
    DELETE FROM public.sac_follows WHERE user_id = legacy;
  END IF;

  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_legacy_account(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_legacy_account(uuid, text) TO service_role;

-- 5. Server-side aggregate RPCs so popularity and organizer analytics never truncate at 1000 rows
CREATE OR REPLACE FUNCTION public.event_save_counts(_slugs text[])
RETURNS TABLE (event_slug text, save_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.event_slug, count(*)::bigint AS save_count
  FROM public.sac_saved_events s
  WHERE s.event_slug = ANY(_slugs)
  GROUP BY s.event_slug
$$;
REVOKE EXECUTE ON FUNCTION public.event_save_counts(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_save_counts(text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.event_booking_analytics(_slugs text[])
RETURNS TABLE (
  event_slug text,
  registrations bigint,
  tickets bigint,
  pending bigint,
  confirmed bigint,
  cancelled bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    b.event_slug,
    count(*) FILTER (WHERE b.status <> 'cancelled')::bigint AS registrations,
    coalesce(sum(b.quantity) FILTER (WHERE b.status <> 'cancelled'), 0)::bigint AS tickets,
    count(*) FILTER (WHERE b.status = 'pending')::bigint AS pending,
    count(*) FILTER (WHERE b.status = 'confirmed')::bigint AS confirmed,
    count(*) FILTER (WHERE b.status = 'cancelled')::bigint AS cancelled
  FROM public.sac_bookings b
  WHERE b.event_slug = ANY(_slugs)
  GROUP BY b.event_slug
$$;
REVOKE EXECUTE ON FUNCTION public.event_booking_analytics(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_booking_analytics(text[]) TO service_role;