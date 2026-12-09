-- 1. Make sure the private "media" bucket exists (the API uploads to and serves from it, but no earlier migration created it)
INSERT INTO storage.buckets (id, name, public)
VALUES ('media', 'media', false)
ON CONFLICT (id) DO NOTHING;

-- 2. Only grant the site-admin role to a CONFIRMED email.
--    Previously the role was granted on profile insert, i.e. to whoever first signed up with the address, before any verification.
CREATE OR REPLACE FUNCTION public.grant_site_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL AND lower(NEW.email) = 'connect.saccommunity@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.grant_site_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_grant_site_admin ON public.profiles;
DROP TRIGGER IF EXISTS auth_users_grant_site_admin ON auth.users;
CREATE TRIGGER auth_users_grant_site_admin
  AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.grant_site_admin();

-- 3. Booking totals must match unit price x quantity (NOT VALID: enforced for new rows, does not fail on existing data)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sac_bookings_total_matches_quantity') THEN
    ALTER TABLE public.sac_bookings
      ADD CONSTRAINT sac_bookings_total_matches_quantity
      CHECK (total_price = round(unit_price * quantity, 2)) NOT VALID;
  END IF;
END $$;

-- 4. Usernames are always stored lower-case by the API; enforce case-insensitive uniqueness at the database level too
CREATE UNIQUE INDEX IF NOT EXISTS account_profiles_username_lower_key ON public.account_profiles (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS community_profiles_username_lower_key ON public.community_profiles (lower(username));
