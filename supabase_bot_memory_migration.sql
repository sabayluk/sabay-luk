-- 🧠 Sabay Luk: Separate Telegram Bot Chat Memory from `stores.settings`
-- Run this in Supabase Dashboard → SQL Editor.
-- Purpose: stops 45s bot writes from bloating `stores.settings` JSONB and
-- eliminates giant Realtime `stores` broadcasts (major Egress + DB savings).

-- 1. Chat histories, daily events, and inside jokes per (store_id, chat_id)
CREATE TABLE IF NOT EXISTS public.bot_chat_histories (
  store_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  daily_events JSONB NOT NULL DEFAULT '[]'::jsonb,
  inside_jokes JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (store_id, chat_id)
);

CREATE INDEX IF NOT EXISTS idx_bot_chat_histories_store_updated
  ON public.bot_chat_histories (store_id, updated_at DESC);

-- 2. Customer profiles per (store_id, user_id)
CREATE TABLE IF NOT EXISTS public.bot_customer_profiles (
  store_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (store_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_bot_customer_profiles_store_updated
  ON public.bot_customer_profiles (store_id, updated_at DESC);

-- 3. Lock down access via RLS (Service Role / server-only bot accesses these tables)
ALTER TABLE public.bot_chat_histories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bot_customer_profiles ENABLE ROW LEVEL SECURITY;

-- Note: With RLS enabled and no anon/authenticated policies, only the
-- Supabase Service Role Key (used by telegram-bot) can read/write these tables.

-- 4. (Optional) One-time safe backfill from existing `stores.settings`
-- Copies existing jeny_group_chats & jeny_customer_profiles into the new tables.
INSERT INTO public.bot_chat_histories (store_id, chat_id, messages, updated_at)
SELECT
  s.id AS store_id,
  chat_entry.key AS chat_id,
  COALESCE(chat_entry.value, '[]'::jsonb) AS messages,
  NOW()
FROM public.stores s,
     jsonb_each(COALESCE(s.settings->'jeny_group_chats', '{}'::jsonb)) AS chat_entry
WHERE jsonb_typeof(s.settings->'jeny_group_chats') = 'object'
ON CONFLICT (store_id, chat_id) DO NOTHING;

INSERT INTO public.bot_customer_profiles (store_id, user_id, profile, updated_at)
SELECT
  s.id AS store_id,
  prof_entry.key AS user_id,
  COALESCE(prof_entry.value, '{}'::jsonb) AS profile,
  NOW()
FROM public.stores s,
     jsonb_each(COALESCE(s.settings->'jeny_customer_profiles', '{}'::jsonb)) AS prof_entry
WHERE jsonb_typeof(s.settings->'jeny_customer_profiles') = 'object'
ON CONFLICT (store_id, user_id) DO NOTHING;

-- 5. (Optional — run AFTER confirming bot works cleanly with the new tables!)
-- Strips legacy chat memory blobs from `stores.settings` so Realtime payloads shrink immediately:
/*
UPDATE public.stores
SET settings = settings
  - 'jeny_group_chats'
  - 'jeny_customer_profiles'
  - 'jeny_daily_events'
  - 'jeny_inside_jokes',
  updated_at = NOW()
WHERE settings ?| ARRAY['jeny_group_chats', 'jeny_customer_profiles', 'jeny_daily_events', 'jeny_inside_jokes'];
*/
