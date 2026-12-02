-- =========================================================================
-- 🔐 SABAY LUK SECURITY MIGRATION: PRIVATE STORE SECRETS VAULT (store_secrets)
-- =========================================================================
-- ដំណើរការ Script នេះក្នុង Supabase SQL Editor ដើម្បីការពារ Telegram Bot Token
-- និង API Keys ពីការលួចអានជាសាធារណៈតាមរយៈ Anon Key!
-- Link: https://supabase.com/dashboard/project/bimrytgbvglhumkybjop/sql/new
-- =========================================================================

-- 1. បង្កើតតារាងសម្ងាត់ store_secrets (សម្រាប់តែ Server / SUPABASE_SERVICE_ROLE_KEY ប៉ុណ្ណោះ)
CREATE TABLE IF NOT EXISTS public.store_secrets (
  store_id TEXT PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
  telegram_bot_token TEXT DEFAULT '',
  telegram_chat_id TEXT DEFAULT '',
  telegram_bot_username TEXT DEFAULT '',
  aba_merchant_id TEXT DEFAULT '',
  aba_api_key TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. បើក RLS និងបិទសិទ្ធិទាំងស្រុងសម្រាប់អ្នកប្រើប្រាស់សាធារណៈ (anon & authenticated)
-- មិនបង្កើត Policy សាធារណៈណាមួយឡើយ = គ្មាននរណាអាច Query តាម Frontend Anon Key បានទេ!
ALTER TABLE public.store_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_secrets FROM anon, authenticated;
REVOKE ALL ON public.store_secrets FROM PUBLIC;

-- 3. ផ្ទេរ (Migrate) Bot Tokens & Secrets ដែលមានស្រាប់ចេញពី stores.settings ចូល store_secrets
INSERT INTO public.store_secrets (
  store_id,
  telegram_bot_token,
  telegram_chat_id,
  telegram_bot_username,
  aba_merchant_id,
  aba_api_key,
  updated_at
)
SELECT
  id,
  COALESCE(settings->>'telegramBotToken', ''),
  COALESCE(settings->>'telegramChatId', ''),
  COALESCE(settings->>'telegramBotUsername', ''),
  COALESCE(settings->>'abaMerchantId', ''),
  COALESCE(settings->>'abaApiKey', ''),
  NOW()
FROM public.stores
WHERE COALESCE(settings->>'telegramBotToken', '') <> ''
   OR COALESCE(settings->>'telegramChatId', '') <> ''
   OR COALESCE(settings->>'abaApiKey', '') <> ''
ON CONFLICT (store_id) DO UPDATE SET
  telegram_bot_token = CASE
    WHEN EXCLUDED.telegram_bot_token <> '' THEN EXCLUDED.telegram_bot_token
    ELSE public.store_secrets.telegram_bot_token
  END,
  telegram_chat_id = CASE
    WHEN EXCLUDED.telegram_chat_id <> '' THEN EXCLUDED.telegram_chat_id
    ELSE public.store_secrets.telegram_chat_id
  END,
  telegram_bot_username = CASE
    WHEN EXCLUDED.telegram_bot_username <> '' THEN EXCLUDED.telegram_bot_username
    ELSE public.store_secrets.telegram_bot_username
  END,
  aba_merchant_id = CASE
    WHEN EXCLUDED.aba_merchant_id <> '' THEN EXCLUDED.aba_merchant_id
    ELSE public.store_secrets.aba_merchant_id
  END,
  aba_api_key = CASE
    WHEN EXCLUDED.aba_api_key <> '' THEN EXCLUDED.aba_api_key
    ELSE public.store_secrets.aba_api_key
  END,
  updated_at = NOW();

-- 4. សម្អាត telegramBotToken, abaApiKey និងពាក្យសម្ងាត់ចេញពីតារាង public stores.settings ភ្លាមៗ!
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
