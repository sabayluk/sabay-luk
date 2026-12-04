import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
import {
  supabaseServerAdmin,
  hasServiceRoleKey,
  maskSecretToken,
  getStoreSecretsServer
} from '../../../lib/supabaseServer';
import { getVerifiedSessionFromRequest, timingSafeEqualStr } from '../../../lib/serverAuth';

function isAuthorizedForStoreVault(request, targetStoreId) {
  const adminSecretHeader = (request.headers.get('x-admin-secret') || '').trim();
  const envAdminSecret = (process.env.ADMIN_SECRET || '').trim();
  if (envAdminSecret && adminSecretHeader && timingSafeEqualStr(adminSecretHeader, envAdminSecret)) {
    return { ok: true, session: { isMaster: true, role: 'ADMIN', storeId: targetStoreId } };
  }

  const session = getVerifiedSessionFromRequest(request);
  if (!session) {
    return { ok: false, status: 401, message: '🔒 សូមចូលគណនី Admin ជាមុនសិន (Authentication Required)' };
  }
  if (session.isMaster) {
    return { ok: true, session };
  }
  if (session.role === 'ADMIN' && (session.storeId === targetStoreId || !targetStoreId)) {
    return { ok: true, session };
  }
  return { ok: false, status: 403, message: '⛔ អ្នកមិនមានសិទ្ធិចូលកែប្រែការតភ្ជាប់ API & Bot របស់ហាងនេះទេ' };
}

/**
 * 🔐 GET /api/store-secrets?storeId=...
 * ត្រឡប់តែស្ថានភាព (Configured Yes/No + Masked Preview) ប៉ុណ្ណោះ — ទាមទារ Authenticated Admin Session!
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const storeId = (searchParams.get('storeId') || 'store_default_sabayluk').trim();
    const sec = await getStoreSecretsServer(storeId);
    const authCheck = isAuthorizedForStoreVault(request, sec.storeId);
    if (!authCheck.ok) {
      return NextResponse.json({ success: false, authRequired: true, message: authCheck.message }, { status: authCheck.status });
    }
    const hasToken = Boolean(sec.telegramBotToken);

    return NextResponse.json({
      success: true,
      storeId: sec.storeId,
      configured: hasToken,
      tokenMasked: maskSecretToken(sec.telegramBotToken),
      chatId: sec.telegramChatId || '',
      botUsername: sec.telegramBotUsername || '',
      abaMerchantId: sec.abaMerchantId || '',
      abaKeyConfigured: Boolean(sec.abaApiKey),
      vaultActive: hasServiceRoleKey,
      source: sec.source
    }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
      }
    });
  } catch (err) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * 🔐 POST /api/store-secrets
 * រក្សាទុក Telegram Bot Token / Chat ID / API Keys ចូលតារាងសម្ងាត់ store_secrets តាម Server-Side
 * និងសម្អាតចេញពីតារាង public stores.settings ១០០%!
 */
export async function POST(request) {
  try {
    const body = await request.json();
    const {
      action = 'save',
      storeId = 'store_default_sabayluk',
      telegramBotToken,
      telegramChatId,
      telegramBotUsername,
      abaMerchantId,
      abaApiKey,
      clearToken = false,
      menuButtonUrl = ''
    } = body;

    const currentSec = await getStoreSecretsServer(storeId);
    const resolvedId = currentSec.storeId || storeId;

    const authCheck = isAuthorizedForStoreVault(request, resolvedId);
    if (!authCheck.ok) {
      return NextResponse.json({ success: false, authRequired: true, message: authCheck.message }, { status: authCheck.status });
    }

    // 1. Resolve token to save (keep existing hidden token unless user entered a new one or clicked clearToken)
    let finalToken = clearToken ? '' : (telegramBotToken !== undefined && String(telegramBotToken).trim() !== ''
      ? String(telegramBotToken).trim()
      : (currentSec.telegramBotToken || ''));
    let finalChatId = telegramChatId !== undefined ? String(telegramChatId).trim() : (currentSec.telegramChatId || '');
    let finalBotUser = telegramBotUsername !== undefined
      ? String(telegramBotUsername).replace(/^@/, '').trim()
      : (currentSec.telegramBotUsername || '');
    let finalAbaMerchant = abaMerchantId !== undefined ? String(abaMerchantId).trim() : (currentSec.abaMerchantId || '');
    let finalAbaKey = abaApiKey !== undefined && String(abaApiKey).trim() !== ''
      ? String(abaApiKey).trim()
      : (currentSec.abaApiKey || '');

    // 2. If action === 'reset_menu_button', restore clean Telegram Menu Button via Server API
    if (action === 'reset_menu_button') {
      if (!finalToken) {
        return NextResponse.json({ success: false, message: 'មិនទាន់មាន Telegram Bot Token សម្រាប់សម្អាត Menu Button ទេ!' }, { status: 400 });
      }
      const menuPayload = menuButtonUrl && menuButtonUrl.startsWith('https://')
        ? { menu_button: { type: 'web_app', text: '🛍️ បើកហាង', web_app: { url: menuButtonUrl } } }
        : { menu_button: { type: 'default' } };

      const resetRes = await fetch(`https://api.telegram.org/bot${finalToken}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(menuPayload)
      });
      const resetJson = await resetRes.json();
      if (!resetJson.ok) {
        return NextResponse.json({ success: false, message: resetJson.description || 'Telegram setChatMenuButton error' }, { status: 400 });
      }
      return NextResponse.json({
        success: true,
        message: '✅ បានសម្អាតប៊ូតុង Menu Button របស់ Bot ត្រឡប់មកធម្មតាវិញជោគជ័យ!'
      });
    }

    // 3. Validate & auto-detect bot @username cleanly on the server (never expose token to client!)
    if (finalToken && telegramBotToken !== undefined && String(telegramBotToken).trim() !== '') {
      try {
        const meRes = await fetch(`https://api.telegram.org/bot${finalToken}/getMe`);
        const meData = await meRes.json();
        if (!meData?.ok) {
          return NextResponse.json({
            success: false,
            message: `Bot Token នេះមិនត្រឹមត្រូវ ឬត្រូវបាន Revoke រួចហើយ (${meData?.description || 'Unauthorized'})! សូម Copy Token ថ្មីពី @BotFather ម្តងទៀត។`
          }, { status: 400 });
        }
        if (meData?.result?.username) {
          finalBotUser = meData.result.username;
        }
      } catch (meNetErr) {
        console.warn('Telegram getMe verify notice:', meNetErr);
      }
    } else if (finalToken && !finalBotUser) {
      try {
        const meRes = await fetch(`https://api.telegram.org/bot${finalToken}/getMe`);
        const meData = await meRes.json();
        if (meData?.ok && meData?.result?.username) {
          finalBotUser = meData.result.username;
        }
      } catch (_) {}
    }

    // 4. Write secrets to private `store_secrets` table (requires SUPABASE_SERVICE_ROLE_KEY)
    let savedToVault = false;
    let vaultErrMsg = '';
    if (hasServiceRoleKey) {
      const { error: upsertErr } = await supabaseServerAdmin
        .from('store_secrets')
        .upsert([{
          store_id: resolvedId,
          telegram_bot_token: finalToken,
          telegram_chat_id: finalChatId,
          telegram_bot_username: finalBotUser,
          aba_merchant_id: finalAbaMerchant,
          aba_api_key: finalAbaKey,
          updated_at: new Date().toISOString()
        }], { onConflict: 'store_id' });

      if (!upsertErr) {
        savedToVault = true;
      } else {
        vaultErrMsg = upsertErr.message || 'Vault upsert failed';
        console.warn('store_secrets upsert notice:', vaultErrMsg);
      }
    }

    // 5. Sync metadata (& token fallback ONLY when Vault is unavailable) to `stores.settings`
    let savedPublicSettings = false;
    let publicErrMsg = '';
    try {
      const { data: stRow } = await supabaseServerAdmin
        .from('stores')
        .select('settings')
        .eq('id', resolvedId)
        .maybeSingle();

      const existingPublicSettings = { ...(stRow?.settings || {}) };
      delete existingPublicSettings.abaApiKey;
      delete existingPublicSettings.owner_password;

      if (savedToVault) {
        // Vault active: strip token completely from public stores table!
        delete existingPublicSettings.telegramBotToken;
      } else if (finalToken) {
        // Fallback when Vault table / service key isn't active
        existingPublicSettings.telegramBotToken = finalToken;
      } else {
        delete existingPublicSettings.telegramBotToken;
      }

      existingPublicSettings.telegramBotConfigured = Boolean(finalToken);
      existingPublicSettings.telegramChatId = finalChatId;
      existingPublicSettings.telegramBotUsername = finalBotUser;
      if (finalAbaMerchant) existingPublicSettings.abaMerchantId = finalAbaMerchant;

      const { error: stUpdateErr } = await supabaseServerAdmin
        .from('stores')
        .update({ settings: existingPublicSettings, updated_at: new Date().toISOString() })
        .eq('id', resolvedId);
      if (!stUpdateErr) {
        savedPublicSettings = true;
      } else {
        publicErrMsg = stUpdateErr.message || 'stores.settings update failed';
        console.warn('Public settings update notice:', publicErrMsg);
      }
    } catch (cleanErr) {
      publicErrMsg = cleanErr?.message || 'Public settings exception';
      console.warn('Public settings scrub notice:', publicErrMsg);
    }

    if (finalToken && !savedToVault && !savedPublicSettings) {
      return NextResponse.json({
        success: false,
        message: `មិនអាចរក្សាទុក Token ចូល Database បានទេ (${vaultErrMsg || publicErrMsg || 'DB Error'})`
      }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      storeId: resolvedId,
      configured: Boolean(finalToken),
      tokenMasked: maskSecretToken(finalToken),
      chatId: finalChatId,
      botUsername: finalBotUser,
      savedToVault,
      savedPublicSettings,
      message: savedToVault
        ? '🔐 បានរក្សាទុក Token ចូលតារាងសម្ងាត់ store_secrets ដោយសុវត្ថិភាព ១០០%!'
        : '✅ បានរក្សាទុក Bot Token ចូល Database ជោគជ័យ (Fallback Mode)!'
    });
  } catch (err) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
