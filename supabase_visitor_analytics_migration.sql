-- =========================================================================
-- 📊 SABAY LUK STOREFRONT VISITOR & BEHAVIOR ANALYTICS MIGRATION
-- =========================================================================
-- ដំណើរការ Script នេះក្នុង Supabase SQL Editor ដើម្បីកត់ត្រាអ្នកចូលមើលហាង (Visitors),
-- ទំនិញដែលភ្ញៀវចុចមើល, កន្លែងចុច, ប្រទេស/ជនជាតិ និងប្រភព (Telegram, Facebook, TikTok, Google)
-- Link: https://supabase.com/dashboard/project/bimrytgbvglhumkybjop/sql/new
-- =========================================================================

CREATE TABLE IF NOT EXISTS public.store_visitor_events (
  id BIGSERIAL PRIMARY KEY,
  store_id TEXT NOT NULL,
  store_slug TEXT DEFAULT '',
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'page_view',
  product_id TEXT DEFAULT '',
  product_name TEXT DEFAULT '',
  product_image TEXT DEFAULT '',
  product_price NUMERIC DEFAULT 0,
  category_name TEXT DEFAULT '',
  search_query TEXT DEFAULT '',
  click_label TEXT DEFAULT '',
  traffic_source TEXT DEFAULT 'Direct',
  referrer_url TEXT DEFAULT '',
  utm_source TEXT DEFAULT '',
  utm_medium TEXT DEFAULT '',
  utm_campaign TEXT DEFAULT '',
  country_code TEXT DEFAULT 'KH',
  country_name TEXT DEFAULT 'កម្ពុជា (Cambodia)',
  city TEXT DEFAULT '',
  language TEXT DEFAULT 'km',
  nationality_label TEXT DEFAULT '🇰🇭 កម្ពុជា (ខ្មែរ)',
  device_type TEXT DEFAULT 'Mobile',
  os_name TEXT DEFAULT '',
  browser_name TEXT DEFAULT '',
  page_path TEXT DEFAULT '/',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_store_visitor_events_store_time
  ON public.store_visitor_events (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_store_visitor_events_store_type_time
  ON public.store_visitor_events (store_id, event_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_store_visitor_events_store_visitor
  ON public.store_visitor_events (store_id, visitor_id);

ALTER TABLE public.store_visitor_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  DROP POLICY IF EXISTS "Public track storefront events" ON public.store_visitor_events;
  DROP POLICY IF EXISTS "Public read store events" ON public.store_visitor_events;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Public track storefront events"
  ON public.store_visitor_events
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Public read store events"
  ON public.store_visitor_events
  FOR SELECT
  USING (true);
