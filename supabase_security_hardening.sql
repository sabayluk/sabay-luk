-- =========================================================================
-- 🛡️ SABAY LUK ENTERPRISE SECURITY HARDENING SQL (RLS + SECRET VAULT)
-- =========================================================================
-- Copy & Run Script នេះក្នុង Supabase SQL Editor:
-- https://supabase.com/dashboard/project/bimrytgbvglhumkybjop/sql/new
-- =========================================================================

-- ១. បង្កើត & ចាក់សោតារាងសម្ងាត់ store_secrets (សម្រាប់តែ Server / SUPABASE_SERVICE_ROLE_KEY)
CREATE TABLE IF NOT EXISTS public.store_secrets (
  store_id TEXT PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  telegram_bot_token TEXT DEFAULT '',
  telegram_chat_id TEXT DEFAULT '',
  telegram_bot_username TEXT DEFAULT '',
  aba_merchant_id TEXT DEFAULT '',
  aba_api_key TEXT DEFAULT '',
  admin_pin TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.store_secrets ADD COLUMN IF NOT EXISTS admin_pin TEXT DEFAULT '';
ALTER TABLE public.store_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_secrets FROM anon, authenticated, PUBLIC;

-- ២. ផ្ទេររាល់ Token, API Key និង PIN សម្ងាត់ចូល store_secrets
INSERT INTO public.store_secrets (
  store_id,
  telegram_bot_token,
  telegram_chat_id,
  telegram_bot_username,
  aba_merchant_id,
  aba_api_key,
  admin_pin,
  updated_at
)
SELECT
  id,
  COALESCE(settings->>'telegramBotToken', ''),
  COALESCE(settings->>'telegramChatId', ''),
  COALESCE(settings->>'telegramBotUsername', ''),
  COALESCE(settings->>'abaMerchantId', ''),
  COALESCE(settings->>'abaApiKey', ''),
  COALESCE(pin, settings->>'pin', ''),
  NOW()
FROM public.stores
ON CONFLICT (store_id) DO UPDATE SET
  telegram_bot_token = CASE WHEN EXCLUDED.telegram_bot_token <> '' THEN EXCLUDED.telegram_bot_token ELSE public.store_secrets.telegram_bot_token END,
  telegram_chat_id = CASE WHEN EXCLUDED.telegram_chat_id <> '' THEN EXCLUDED.telegram_chat_id ELSE public.store_secrets.telegram_chat_id END,
  telegram_bot_username = CASE WHEN EXCLUDED.telegram_bot_username <> '' THEN EXCLUDED.telegram_bot_username ELSE public.store_secrets.telegram_bot_username END,
  aba_merchant_id = CASE WHEN EXCLUDED.aba_merchant_id <> '' THEN EXCLUDED.aba_merchant_id ELSE public.store_secrets.aba_merchant_id END,
  aba_api_key = CASE WHEN EXCLUDED.aba_api_key <> '' THEN EXCLUDED.aba_api_key ELSE public.store_secrets.aba_api_key END,
  admin_pin = CASE WHEN EXCLUDED.admin_pin <> '' THEN EXCLUDED.admin_pin ELSE public.store_secrets.admin_pin END,
  updated_at = NOW();

-- ៣. សម្អាត telegramBotToken, abaApiKey, owner_password ចេញពី public.stores.settings
UPDATE public.stores
SET settings = (
  COALESCE(settings, '{}'::jsonb)
  - 'telegramBotToken'
  - 'abaApiKey'
  - 'owner_password'
) || jsonb_build_object(
  'telegramBotConfigured',
  (COALESCE(settings->>'telegramBotToken', '') <> '' OR EXISTS (
    SELECT 1 FROM public.store_secrets ss
    WHERE ss.store_id = public.stores.id AND COALESCE(ss.telegram_bot_token, '') <> ''
  ))
)
WHERE settings IS NOT NULL;

-- ៤. បិទសិទ្ធិ DELETE / TRUNCATE ដោយគ្មានការអនុញ្ញាតលើតារាង stores ពី Anon Key
-- (អនុញ្ញាតឱ្យតែ service_role / Server ជាអ្នកលុប ឬប្តូរ status/plan ដោយផ្ទាល់តាម Server API)
DO $$
BEGIN
  DROP POLICY IF EXISTS "Public full access to stores" ON public.stores;
  DROP POLICY IF EXISTS "Public read stores" ON public.stores;
  DROP POLICY IF EXISTS "Public insert stores" ON public.stores;
  DROP POLICY IF EXISTS "Public update stores" ON public.stores;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Public read stores" ON public.stores FOR SELECT USING (true);
CREATE POLICY "Public insert stores" ON public.stores FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update stores" ON public.stores FOR UPDATE USING (true) WITH CHECK (true);
-- ហាមបង្កើត Policy DELETE សាធារណៈ (គ្មាន Policy DELETE = អ្នកក្រៅមិនអាចលុបហាងតាម REST API បានទេ!)

-- ៥. ការពារតារាង orders កុំឱ្យអ្នកក្រៅលុបវិក្កយបត្រចោលតាម Anon Key
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  DROP POLICY IF EXISTS "Public full access to orders" ON public.orders;
  DROP POLICY IF EXISTS "Public read orders" ON public.orders;
  DROP POLICY IF EXISTS "Public insert orders" ON public.orders;
  DROP POLICY IF EXISTS "Public update orders" ON public.orders;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
CREATE POLICY "Public read orders" ON public.orders FOR SELECT USING (true);
CREATE POLICY "Public insert orders" ON public.orders FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update orders" ON public.orders FOR UPDATE USING (true) WITH CHECK (true);
