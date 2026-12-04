import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = (
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  'https://bimrytgbvglhumkybjop.supabase.co'
).trim();

const SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ANON_KEY = (
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJpbXJ5dGdidmdsaHVta3liam9wIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAxNTU4MzUsImV4cCI6MjEwNTczMTgzNX0.zJ1xfED_KaFe5IGH90VH34jbSIo12QSB0pJxmEJIftY'
).trim();

export const hasServiceRoleKey = Boolean(SERVICE_ROLE_KEY);

// Server-only Supabase admin client (bypasses RLS strictly inside Next.js API routes)
export const supabaseServerAdmin = createClient(
  SUPABASE_URL,
  SERVICE_ROLE_KEY || ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

export function maskSecretToken(token) {
  const clean = (token || '').trim();
  if (!clean) return '';
  if (clean.length <= 12) return '••••••';
  const colonIdx = clean.indexOf(':');
  if (colonIdx > 0) {
    const botId = clean.slice(0, Math.min(colonIdx, 6));
    const tail = clean.slice(-4);
    return `${botId}••••:••••••${tail}`;
  }
  return `${clean.slice(0, 4)}••••••${clean.slice(-4)}`;
}

/**
 * អាន Secret របស់ហាងតាម Server-Side តែប៉ុណ្ណោះ (store_secrets via SERVICE_ROLE_KEY -> env fallback)
 */
export async function getStoreSecretsServer(storeIdOrSlug) {
  const cleanTarget = (storeIdOrSlug || 'store_default_sabayluk').trim();
  const isDefault = !cleanTarget || cleanTarget === 'store_default_sabayluk' || cleanTarget === 'sabay-luk';
  const envDefaultToken = (process.env.TELEGRAM_BOT_TOKEN || process.env.NEXT_PUBLIC_TELEGRAM_BOT_TOKEN || '').trim();
  const envDefaultChatId = (process.env.TELEGRAM_CHAT_ID || process.env.NEXT_PUBLIC_TELEGRAM_CHAT_ID || '').trim();

  let resolvedStoreId = isDefault ? 'store_default_sabayluk' : cleanTarget;
  let storeRow = null;

  // Resolve exact store row by id or slug (safe parameterized queries)
  try {
    let data = null;
    const byId = await supabaseServerAdmin
      .from('stores')
      .select('id, slug, name, telegram, phone, plan, status, created_at, settings, pin')
      .eq('id', cleanTarget)
      .maybeSingle();
    if (byId?.data) {
      data = byId.data;
    } else {
      const bySlug = await supabaseServerAdmin
        .from('stores')
        .select('id, slug, name, telegram, phone, plan, status, created_at, settings, pin')
        .eq('slug', cleanTarget)
        .maybeSingle();
      if (bySlug?.data) data = bySlug.data;
    }
    if (data) {
      storeRow = {
        ...data,
        plan_expires_at: data.settings?.plan_expires_at || null
      };
      resolvedStoreId = data.id;
    }
  } catch (_) {}

  // 1. Primary secure source: private `store_secrets` table (readable ONLY with SUPABASE_SERVICE_ROLE_KEY)
  if (SERVICE_ROLE_KEY) {
    try {
      const { data: secretRow, error: secretErr } = await supabaseServerAdmin
        .from('store_secrets')
        .select('*')
        .eq('store_id', resolvedStoreId)
        .maybeSingle();

      if (!secretErr && secretRow) {
        const token = (secretRow.telegram_bot_token || '').trim();
        const chatId = (secretRow.telegram_chat_id || storeRow?.settings?.telegramChatId || '').trim();
        const botUsername = (secretRow.telegram_bot_username || storeRow?.settings?.telegramBotUsername || '').trim();
        if (token || chatId) {
          return {
            source: 'store_secrets',
            storeId: resolvedStoreId,
            storeRow,
            telegramBotToken: token || (isDefault ? envDefaultToken : ''),
            telegramChatId: chatId || (isDefault ? envDefaultChatId : ''),
            telegramBotUsername: botUsername,
            abaMerchantId: (secretRow.aba_merchant_id || storeRow?.settings?.abaMerchantId || '').trim(),
            abaApiKey: (secretRow.aba_api_key || '').trim(),
          };
        }
      }
    } catch (_) {}
  }

  // 2. Legacy transition fallback (until SQL migration + SERVICE_ROLE_KEY are applied)
  const legacySettings = storeRow?.settings || {};
  const legacyToken = (legacySettings.telegramBotToken || '').trim();
  const legacyChat = (legacySettings.telegramChatId || '').trim();

  return {
    source: legacyToken ? 'legacy_stores_settings' : 'env_fallback',
    storeId: resolvedStoreId,
    storeRow,
    telegramBotToken: legacyToken || (isDefault ? envDefaultToken : ''),
    telegramChatId: legacyChat || (isDefault ? envDefaultChatId : ''),
    telegramBotUsername: (legacySettings.telegramBotUsername || '').trim(),
    abaMerchantId: (legacySettings.abaMerchantId || '').trim(),
    abaApiKey: (legacySettings.abaApiKey || '').trim(),
  };
}
