CREATE TYPE public.app_role AS ENUM ('member', 'organizer', 'admin', 'verified_organizer');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = id);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own roles" ON public.user_roles FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO service_role;

CREATE TABLE public.legacy_users (
  legacy_id text PRIMARY KEY,
  email text NOT NULL,
  name text NOT NULL DEFAULT '',
  roles public.app_role[] NOT NULL DEFAULT '{}',
  auth_user_id uuid UNIQUE,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX legacy_users_email_idx ON public.legacy_users (lower(email));
GRANT ALL ON public.legacy_users TO service_role;
ALTER TABLE public.legacy_users ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.legacy_users IS 'Maps original user IDs to Lovable Cloud accounts for first-login claiming.';

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email)
  VALUES (NEW.id, COALESCE(NULLIF(NEW.raw_user_meta_data->>'name', ''), NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(COALESCE(NEW.email, ''), '@', 1)), COALESCE(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'member') ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.account_profiles (
  user_id uuid PRIMARY KEY,
  username text NOT NULL UNIQUE,
  bio text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  photo_media_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sac_events (
  slug text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  venue text NOT NULL,
  price numeric(10,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published','cancelled')),
  owner_user_id uuid,
  payload_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.event_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_review','published','needs_changes','cancelled')),
  review_note text NOT NULL DEFAULT '',
  paid boolean NOT NULL DEFAULT false,
  values_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  image_media_ids_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  published_snapshot_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX event_listings_owner_idx ON public.event_listings (owner_user_id, updated_at);
CREATE INDEX event_listings_public_idx ON public.event_listings (status, updated_at);

CREATE TABLE public.sac_event_references (
  event_slug text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.community_profiles (
  user_id uuid PRIMARY KEY,
  username text NOT NULL UNIQUE,
  profile_json jsonb NOT NULL,
  photo_media_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sac_saved_events (
  user_id uuid NOT NULL,
  event_slug text NOT NULL REFERENCES public.sac_event_references(event_slug) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_slug)
);
CREATE INDEX sac_saved_event_slug_idx ON public.sac_saved_events (event_slug);

CREATE TABLE public.sac_event_likes (
  user_id uuid NOT NULL,
  event_slug text NOT NULL REFERENCES public.sac_event_references(event_slug) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_slug)
);
CREATE INDEX sac_event_likes_slug_idx ON public.sac_event_likes (event_slug);

CREATE TABLE public.sac_follows (
  user_id uuid NOT NULL,
  target_handle text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, target_handle)
);

CREATE TABLE public.sac_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL,
  event_slug text NOT NULL REFERENCES public.sac_event_references(event_slug) ON DELETE RESTRICT,
  ticket_type text NOT NULL DEFAULT 'general' CHECK (ticket_type IN ('general','vip')),
  quantity smallint NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  unit_price numeric(10,2) NOT NULL,
  total_price numeric(10,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sac_bookings_user_idx ON public.sac_bookings (user_id, created_at);
CREATE INDEX sac_bookings_event_slug_idx ON public.sac_bookings (event_slug);

CREATE TABLE public.media_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid,
  purpose text NOT NULL,
  storage_name text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_created_idx ON public.audit_log (created_at);

GRANT ALL ON public.account_profiles, public.sac_events, public.event_listings, public.sac_event_references,
  public.community_profiles, public.sac_saved_events, public.sac_event_likes, public.sac_follows,
  public.sac_bookings, public.media_files, public.audit_log TO service_role;
ALTER TABLE public.account_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sac_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sac_event_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sac_saved_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sac_event_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sac_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sac_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER profiles_touch BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER account_profiles_touch BEFORE UPDATE ON public.account_profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER event_listings_touch BEFORE UPDATE ON public.event_listings FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER community_profiles_touch BEFORE UPDATE ON public.community_profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.claim_legacy_account(_auth_user_id uuid, _email text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rec public.legacy_users%ROWTYPE;
  legacy uuid;
  matches int;
BEGIN
  SELECT count(*) INTO matches FROM public.legacy_users WHERE lower(email) = lower(_email) AND auth_user_id IS NULL;
  IF matches <> 1 THEN RETURN false; END IF;
  SELECT * INTO rec FROM public.legacy_users WHERE lower(email) = lower(_email) AND auth_user_id IS NULL FOR UPDATE;
  BEGIN legacy := rec.legacy_id::uuid; EXCEPTION WHEN others THEN RETURN false; END;
  UPDATE public.legacy_users SET auth_user_id = _auth_user_id, claimed_at = now() WHERE legacy_id = rec.legacy_id;
  IF rec.name <> '' THEN UPDATE public.profiles SET name = rec.name WHERE id = _auth_user_id; END IF;
  INSERT INTO public.user_roles (user_id, role) SELECT _auth_user_id, unnest(rec.roles) ON CONFLICT DO NOTHING;
  UPDATE public.account_profiles SET user_id = _auth_user_id WHERE user_id = legacy;
  UPDATE public.community_profiles SET user_id = _auth_user_id WHERE user_id = legacy;
  UPDATE public.event_listings SET owner_user_id = _auth_user_id WHERE owner_user_id = legacy;
  UPDATE public.sac_events SET owner_user_id = _auth_user_id WHERE owner_user_id = legacy;
  UPDATE public.sac_saved_events SET user_id = _auth_user_id WHERE user_id = legacy;
  UPDATE public.sac_event_likes SET user_id = _auth_user_id WHERE user_id = legacy;
  UPDATE public.sac_follows SET user_id = _auth_user_id WHERE user_id = legacy;
  UPDATE public.sac_bookings SET user_id = _auth_user_id WHERE user_id = legacy;
  UPDATE public.media_files SET owner_user_id = _auth_user_id WHERE owner_user_id = legacy;
  RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_legacy_account(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_legacy_account(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.grant_site_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lower(NEW.email) = 'connect.saccommunity@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.grant_site_admin() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER profiles_grant_site_admin AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.grant_site_admin();

INSERT INTO public.sac_events (slug, name, category, city, state, venue, price, status) VALUES
('national-athletics-championship', 'National Athletics Championship', 'Sports', 'Bhubaneswar', 'Odisha', 'Kalinga Stadium', 199, 'published'),
('bengaluru-music-festival', 'Bengaluru Music Festival', 'Music', 'Bengaluru', 'Karnataka', 'Embassy Riding School', 1499, 'published'),
('kochi-cultural-festival', 'Kochi Cultural Festival', 'Culture', 'Kochi', 'Kerala', 'Fort Kochi Parade Ground', 0, 'published'),
('hyderabad-esports-open', 'Hyderabad Esports Open', 'Gaming', 'Hyderabad', 'Telangana', 'HITEX Arena', 299, 'published'),
('mumbai-live-experience', 'Mumbai Live Experience', 'Arts', 'Mumbai', 'Maharashtra', 'Prithvi Studio, Juhu', 799, 'published'),
('isl-derby-night', 'Kolkata Derby Night', 'Sports', 'Kolkata', 'West Bengal', 'Salt Lake Stadium', 349, 'published'),
('deepotsav-street-festival', 'Deepotsav Street Festival', 'Festivals', 'Jaipur', 'Rajasthan', 'Johari Bazaar', 0, 'published'),
('pro-kabaddi-playoffs', 'Kabaddi League Playoffs', 'Sports', 'Pune', 'Maharashtra', 'Balewadi Sports Complex', 249, 'published'),
('goa-sunset-music-run', 'Goa Sunset Music Run', 'Music', 'Panaji', 'Goa', 'Miramar Beach', 499, 'published'),
('chennai-heritage-walk', 'Chennai Heritage Walk', 'Culture', 'Chennai', 'Tamil Nadu', 'Mylapore Temple Quarter', 0, 'published'),
('delhi-open-art-market', 'Delhi Open Art Market', 'Arts', 'Delhi', 'Delhi', 'Sunder Nursery', 149, 'published'),
('national-skate-jam', 'National Skate Jam', 'Sports', 'Bengaluru', 'Karnataka', 'Skate Park Indiranagar', 99, 'published')
ON CONFLICT DO NOTHING;
INSERT INTO public.sac_event_references (event_slug) SELECT slug FROM public.sac_events ON CONFLICT DO NOTHING;