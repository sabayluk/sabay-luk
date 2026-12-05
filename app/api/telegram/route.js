import { NextResponse } from 'next/server';
import { generateInvoicePdf } from '../../../lib/generateInvoicePdf';
import { supabase } from '../../../supabase';
import { getStoreSecretsServer } from '../../../lib/supabaseServer';
import { getVerifiedSessionFromRequest, timingSafeEqualStr } from '../../../lib/serverAuth';
import { getStorePlanExpiryInfo } from '../../../lib/stores';

// Telegram Bot API strictly rejects inline keyboard button URLs pointing to localhost or private IPs.
// This validator ensures only valid public URLs are sent in inline_keyboard buttons to prevent 400 Bad Request.
const DEFAULT_PLATFORM_BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || process.env.NEXT_PUBLIC_TELEGRAM_BOT_TOKEN || '').trim();
const DEFAULT_PLATFORM_CHAT_ID = (process.env.TELEGRAM_CHAT_ID || process.env.NEXT_PUBLIC_TELEGRAM_CHAT_ID || '').trim();

// 🛡️ Security Sanitizer: Prevent HTML injection and message disruption in Telegram HTML parse mode 🛡️
function escapeHtml(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isValidTelegramUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostname = (parsed.hostname || '').toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const { chatId, message, action, items, storeName, order } = body;
    const storeId = body.storeId || body.store_id || 'store_default_sabayluk';
    const storeSlug = body.storeSlug || body.store_slug;
    const origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

    // 🛡️ SECURITY GUARD: Privileged Admin actions & raw custom messages require valid HMAC Session Cookie or Server Secret 🛡️
    const PUBLIC_EVENT_ACTIONS = new Set([
      'new_order',
      'low_stock',
      'new_store_registered',
      'new_store_registered_pending_approval',
      'store_plan_upgrade_requested',
      'send_invoice'
    ]);
    const isPublicAction = Boolean(action && PUBLIC_EVENT_ACTIONS.has(action));
    if (!isPublicAction) {
      const session = getVerifiedSessionFromRequest(request);
      const adminSec = (request.headers.get('x-admin-secret') || request.headers.get('x-cron-secret') || '').trim();
      const validServerKey =
        (process.env.ADMIN_SECRET && timingSafeEqualStr(adminSec, process.env.ADMIN_SECRET)) ||
        (process.env.CRON_SECRET && timingSafeEqualStr(adminSec, process.env.CRON_SECRET));
      if (!session && !validServerKey) {
        return NextResponse.json({ success: false, message: '🔒 Unauthorized: ត្រូវការគណនី Admin ដើម្បីផ្ញើសារប្រភេទនេះ!' }, { status: 401 });
      }
    }

    let token = '';
    let chat = (chatId || '').trim();
    let isFallbackToCentralBot = false;
    let resolvedStoreRowForPolicy = null;

    // ⭐️ កំណត់សម្គាល់សកម្មភាពកម្រិត Platform Master Admin (ចុះឈ្មោះហាងថ្មី & បង់ប្រាក់ Slip)
    const isPlatformAction = [
      'new_store_registered',
      'new_store_registered_pending_approval',
      'store_approved_by_admin',
      'store_plan_upgrade_requested',
      'plan_upgraded',
      'plan_renewed',
      'subscription_payment_received'
    ].includes(action);

    // ⭐️ វិធានការសុវត្ថិភាពខ្ពស់បំផុត៖ រាល់ Bot Token ត្រូវទាញយកតែពី Server-Side `store_secrets` (via SUPABASE_SERVICE_ROLE_KEY) ឬ ENV ប៉ុណ្ណោះ!
    if (isPlatformAction) {
      const masterSec = await getStoreSecretsServer('store_default_sabayluk');
      token = (masterSec.telegramBotToken || DEFAULT_PLATFORM_BOT_TOKEN).trim();
      chat = (masterSec.telegramChatId || DEFAULT_PLATFORM_CHAT_ID).trim();
    } else {
      const targetKey = (storeId && storeId !== 'store_default_sabayluk')
        ? storeId
        : (storeSlug || storeId || 'store_default_sabayluk');
      const storeSec = await getStoreSecretsServer(targetKey);
      resolvedStoreRowForPolicy = storeSec?.storeRow || null;
      token = (storeSec.telegramBotToken || '').trim();
      if (!chat) chat = (storeSec.telegramChatId || '').trim();

      if (!chat && chatId) chat = String(chatId).trim();

      const isDefaultStore = (!storeId || storeId === 'store_default_sabayluk') && (!storeSlug || storeSlug === 'sabay-luk');
      isFallbackToCentralBot = false;

      if (!token || !chat) {
        const masterSec = await getStoreSecretsServer('store_default_sabayluk');
        token = (masterSec.telegramBotToken || DEFAULT_PLATFORM_BOT_TOKEN).trim();
        chat = (masterSec.telegramChatId || DEFAULT_PLATFORM_CHAT_ID).trim();
        if (!isDefaultStore) {
          isFallbackToCentralBot = true;
          console.log(`[Telegram Central Alert] Store "${storeName || storeSlug || storeId}" has no Telegram bot configured. Routing order alert to Central Platform Bot.`);
        }
      }
    }

    let finalMessage = message;
    let inlineKeyboard = null;

    if (action === 'new_store_registered_pending_approval') {
      const st = body.store || {};
      const planName = body.plan || st.plan || 'PRO';
      const planPrice = body.price || 'N/A';
      const slipUrl = body.slipUrl || '';
      const ref = body.ref || '';
      const isOnlineSlip = slipUrl && typeof slipUrl === 'string' && (slipUrl.startsWith('http://') || slipUrl.startsWith('https://'));
      const hasSlip = !!slipUrl;

      finalMessage = `🚨 <b>មានការចុះឈ្មោះហាងថ្មី & ផ្ញើបង្កាន់ដៃ (SLIP) រង់ចាំ APPROVE!</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ឈ្មោះហាង:</b> <b>${st.name || 'ហាងថ្មី'}</b>\n` +
        `🔗 <b>Slug / គេហទំព័រ:</b> <code>${st.slug || 'N/A'}</code>\n` +
        `📦 <b>កញ្ចប់សេវា (Plan):</b> <b>${planName}</b> (${planPrice})\n` +
        `👤 <b>ម្ចាស់ហាង:</b> <b>${st.owner_name || 'N/A'}</b>\n` +
        `📧 <b>Gmail:</b> <code>${st.owner_email || 'N/A'}</code>\n` +
        `📞 <b>លេខទូរស័ព្ទ:</b> <code>${st.phone || 'N/A'}</code>\n` +
        (st.telegram ? `✈️ <b>Telegram:</b> @${st.telegram.replace(/^@/, '')}\n` : '') +
        `📍 <b>ទីតាំង:</b> ${st.address || 'ភ្នំពេញ'}\n` +
        (ref ? `🔢 <b>កូដប្រតិបត្តិការ (Ref):</b> <code>${ref}</code>\n` : '') +
        (isOnlineSlip ? `🧾 <b>បង្កាន់ដៃវេរលុយ (Slip):</b> <a href="${slipUrl}">ចុចមើលរូបភាព Slip ↗</a>\n` : (hasSlip ? `🧾 <b>បង្កាន់ដៃវេរលុយ (Slip):</b> មានភ្ជាប់ជាមួយសារនេះ (Attached below)\n` : '')) +
        `━━━━━━━━━━━━━━━━━━\n` +
        `⏳ <b>ស្ថានភាព:</b> 🟡 <b>រង់ចាំ Super Admin ពិនិត្យ Slip & ចុច Approve!</b>\n` +
        `⏰ <b>កាលបរិច្ឆេទ:</b> ${new Date().toLocaleString('km-KH')}\n\n` +
        `🔒 <i>សារនេះផ្ញើជូនផ្ដាច់មុខតែ Super Admin ម្នាក់គត់ (Platform Master Owner)!</i>`;

      inlineKeyboard = [];
      const row = [];
      if (isOnlineSlip && isValidTelegramUrl(slipUrl)) {
        row.push({ text: '🧾 មើលបង្កាន់ដៃ Slip', url: slipUrl });
      }
      if (isValidTelegramUrl(`${origin}/admin/dashboard`)) {
        row.push({ text: '⚡ ចូលពិនិត្យ & Approve', url: `${origin}/admin/dashboard` });
      }
      if (row.length > 0) inlineKeyboard.push(row);
    } else if (action === 'store_plan_upgrade_requested') {
      const st = body.store || {};
      const newPlan = body.newPlan || 'PRO';
      const cycle = body.cycle || '';
      const amount = body.amount || '';
      const slipUrl = body.slipUrl || '';
      const ref = body.ref || '';
      const isOnlineSlip = slipUrl && typeof slipUrl === 'string' && (slipUrl.startsWith('http://') || slipUrl.startsWith('https://'));
      const hasSlip = !!slipUrl;

      finalMessage = `💎 <b>មានហាងស្នើសុំដំឡើងគម្រោង (PLAN UPGRADE REQUEST)!</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> <b>${st.name || 'ហាង'}</b> (<code>${st.slug || 'N/A'}</code>)\n` +
        `🚀 <b>គម្រោងថ្មី:</b> <b>${newPlan}</b> (${cycle})\n` +
        `💰 <b>ទឹកប្រាក់:</b> <b>${amount}</b>\n` +
        `👤 <b>ម្ចាស់ហាង:</b> ${st.owner_name || 'N/A'} (📞 <code>${st.phone || 'N/A'}</code>)\n` +
        `📧 <b>Gmail:</b> <code>${st.owner_email || 'N/A'}</code>\n` +
        (ref ? `🔢 <b>Ref:</b> <code>${ref}</code>\n` : '') +
        (isOnlineSlip ? `🧾 <b>បង្កាន់ដៃវេរលុយ (Slip):</b> <a href="${slipUrl}">ចុចមើលរូបភាព Slip ↗</a>\n` : (hasSlip ? `🧾 <b>បង្កាន់ដៃវេរលុយ (Slip):</b> មានភ្ជាប់ជាមួយសារនេះ (Attached below)\n` : '')) +
        `━━━━━━━━━━━━━━━━━━\n` +
        `⏳ <b>ស្ថានភាព:</b> 🟡 <b>រង់ចាំ Super Admin ពិនិត្យ Slip & Approve!</b>\n` +
        `⏰ <b>កាលបរិច្ឆេទ:</b> ${new Date().toLocaleString('km-KH')}\n\n` +
        `🔒 <i>សារនេះផ្ញើជូនផ្ដាច់មុខតែ Super Admin ម្នាក់គត់ (Platform Master Owner)!</i>`;

      inlineKeyboard = [];
      const row = [];
      if (isOnlineSlip && isValidTelegramUrl(slipUrl)) {
        row.push({ text: '🧾 មើលបង្កាន់ដៃ Slip', url: slipUrl });
      }
      if (isValidTelegramUrl(`${origin}/admin/dashboard`)) {
        row.push({ text: '⚡ ចូលពិនិត្យ & Approve', url: `${origin}/admin/dashboard` });
      }
      if (row.length > 0) inlineKeyboard.push(row);
    } else if (action === 'new_store_registered') {
      const st = body.store || {};
      const planName = body.plan || (st.plan === 'FREE' ? 'FREE LIFETIME (១៥ មុខ)' : (st.plan || 'FREE LIFETIME'));
      const planPrice = body.price || '$0 (ឥតគិតថ្លៃ)';
      finalMessage = `🎁 <b>មានហាងថ្មីចុះឈ្មោះគម្រោងឥតគិតថ្លៃ (FREE LIFETIME)!</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ឈ្មោះហាង:</b> <b>${st.name || 'ហាងថ្មី'}</b>\n` +
        `🔗 <b>Slug / គេហទំព័រ:</b> <code>${st.slug || 'N/A'}</code>\n` +
        `📦 <b>កញ្ចប់សេវា (Plan):</b> <b>${planName}</b> (${planPrice})\n` +
        `👤 <b>ម្ចាស់ហាង:</b> <b>${st.owner_name || 'N/A'}</b>\n` +
        `📧 <b>Gmail:</b> <code>${st.owner_email || 'N/A'}</code> (✓ ផ្ទៀងផ្ទាត់ OTP ជោគជ័យ)\n` +
        `📞 <b>លេខទូរស័ព្ទ:</b> <code>${st.phone || 'N/A'}</code>\n` +
        (st.telegram ? `✈️ <b>Telegram:</b> @${st.telegram.replace(/^@/, '')}\n` : '') +
        `📍 <b>ទីតាំង:</b> ${st.address || 'ភ្នំពេញ'}\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🟢 <b>ស្ថានភាព:</b> <b>សកម្មភ្លាមៗ (Active - Free Plan)</b>\n` +
        `⏰ <b>កាលបរិច្ឆេទ:</b> ${new Date().toLocaleString('km-KH')}\n` +
        `⚡ <i>គណនីហាងត្រូវបានបង្កើត និងដំណើរការលើ Cloud POS រួចរាល់!</i>\n\n` +
        `🔒 <i>សារនេះជូនដំណឹងដល់ Super Admin (Sabay Luk Platform Master Owner)</i>`;

      const siteBase = isValidTelegramUrl(origin) ? origin : 'https://sabayluk.com';
      inlineKeyboard = [
        [
          { text: '🌐 មើលមុខហាង (Storefront)', url: `${siteBase}/store/${st.slug || ''}` },
          { text: '📊 ផ្ទាំងគ្រប់គ្រង Admin', url: `${siteBase}/admin/dashboard` }
        ]
      ];
    } else if (action === 'store_approved_by_admin') {
      const st = body.store || {};
      const resolvedOwnerEmail = (st.owner_email || st.settings?.owner_email || '').trim().toLowerCase();
      const resolvedPlan = st.plan || body.planName || 'FREE';
      const approvedExpiryText = st.plan_expires_at ? new Date(st.plan_expires_at).toLocaleDateString('km-KH') : 'អចិន្ត្រៃយ៍';

      finalMessage = `✅ <b>ហាងត្រូវបានអនុម័តជោគជ័យ (STORE APPROVED)!</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> <b>${escapeHtml(st.name || 'ហាង')}</b> (<code>${escapeHtml(st.slug || 'N/A')}</code>)\n` +
        `📦 <b>កញ្ចប់សេវា:</b> <b>${escapeHtml(String(resolvedPlan))}</b>\n` +
        `👤 <b>ម្ចាស់ហាង:</b> ${escapeHtml(st.owner_name || 'N/A')} (📞 <code>${escapeHtml(st.phone || 'N/A')}</code>)\n` +
        `📧 <b>Gmail:</b> <code>${escapeHtml(resolvedOwnerEmail || 'N/A')}</code>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🟢 <b>ស្ថានភាព:</b> សកម្ម (ACTIVE) — ម្ចាស់ហាងអាចចូលគ្រប់គ្រងបានហើយ\n` +
        `⏰ <b>កាលបរិច្ឆេទ:</b> ${new Date().toLocaleString('km-KH')}`;
      inlineKeyboard = [
        [
          { text: '🛍️ មើល Storefront', url: `${origin}/store/${st.slug}` },
          { text: '📊 ផ្ទាំងគ្រប់គ្រងហាង', url: `${origin}/admin/dashboard` }
        ]
      ];

      // ⭐️ Send celebratory alert directly to the Store Owner (Telegram + Email via Resend if configured) ⭐️
      const ownerNotifyTasks = [];
      const storeLookupKey = st.slug || st.id;
      if (storeLookupKey && storeLookupKey !== 'store_default_sabayluk') {
        ownerNotifyTasks.push((async () => {
          try {
            const ownerSec = await getStoreSecretsServer(storeLookupKey);
            const ownerBot = (ownerSec.telegramBotToken || token || '').trim();
            const ownerChat = (ownerSec.telegramChatId || st.settings?.telegramChatId || '').trim();
            if (ownerBot && ownerChat && (ownerChat !== chat || ownerBot !== token)) {
              const ownerMsg =
                `🌸🎉 <b>សូមអបអរសាទរ! ហាង & គម្រោងរបស់អ្នកត្រូវបានអនុម័តហើយ!</b> 💐\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `🏬 <b>ហាង:</b> <b>${escapeHtml(st.name || 'ហាង')}</b>\n` +
                `💎 <b>កញ្ចប់សេវា:</b> <b>${escapeHtml(String(resolvedPlan))}</b>\n` +
                `📅 <b>សុពលភាព:</b> <b>${escapeHtml(approvedExpiryText)}</b>\n` +
                `━━━━━━━━━━━━━━━━━━\n` +
                `🌺 <i>សូមជូនពរឱ្យហាងរកទទួលទានមានបាន លក់ដាច់កុះករ អតិថិជនហូរចូលឥតដាច់ និងរីកចម្រើនជារៀងរាល់ថ្ងៃ!</i> ✨`;
              const ownerPayload = {
                chat_id: ownerChat,
                text: ownerMsg,
                parse_mode: 'HTML'
              };
              const validKb = inlineKeyboard
                .map(row => row.filter(btn => btn?.url && isValidTelegramUrl(btn.url)))
                .filter(row => row.length > 0);
              if (validKb.length > 0) ownerPayload.reply_markup = { inline_keyboard: validKb };
              await fetch(`https://api.telegram.org/bot${ownerBot}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(ownerPayload)
              });
            }
          } catch (_) {}
        })());
      }

      if (process.env.RESEND_API_KEY && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resolvedOwnerEmail)) {
        ownerNotifyTasks.push(
          fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              from: 'Sabay Luk <onboarding@resend.dev>',
              to: [resolvedOwnerEmail],
              subject: `🎉 សូមអបអរសាទរ! ហាង "${st.name || 'Sabay Luk'}" ត្រូវបានអនុម័តជាផ្លូវការហើយ 🌸`,
              html: `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 28px auto; padding: 32px; background: #ffffff; border: 2px solid #fde68a; border-radius: 24px;">
                  <div style="text-align: center; margin-bottom: 20px;">
                    <div style="font-size: 36px; margin-bottom: 8px;">🌸🎉💐</div>
                    <h1 style="color: #0f172a; font-size: 22px; font-weight: 900; margin: 0;">សូមអបអរសាទរ!</h1>
                    <p style="color: #059669; font-size: 13px; font-weight: 800; margin: 6px 0 0 0;">ហាង "${escapeHtml(st.name || 'ហាង')}" ត្រូវបាន Admin អនុម័តជោគជ័យហើយ!</p>
                  </div>
                  <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 16px; padding: 18px; text-align: center; margin-bottom: 20px;">
                    <p style="font-size: 13px; color: #78350f; font-weight: 700; margin: 0; line-height: 1.6;">
                      🌺 សូមជូនពរឱ្យហាង "${escapeHtml(st.name || 'ហាង')}" រកទទួលទានមានបាន លក់ដាច់កុះករ អតិថិជនហូរចូលឥតដាច់ និងទទួលបានជោគជ័យជារៀងរាល់ថ្ងៃ! ✨
                    </p>
                  </div>
                  <div style="background: #f8fafc; border-radius: 14px; padding: 14px 18px; font-size: 13px; color: #334155; margin-bottom: 20px;">
                    <p style="margin: 4px 0;"><b>💎 កញ្ចប់សេវា:</b> ${escapeHtml(String(resolvedPlan))}</p>
                    <p style="margin: 4px 0;"><b>📅 សុពលភាព:</b> ${escapeHtml(approvedExpiryText)}</p>
                    <p style="margin: 4px 0;"><b>🟢 ស្ថានភាព:</b> សកម្ម (Active)</p>
                  </div>
                  <div style="text-align: center;">
                    <a href="${origin}/admin/dashboard" style="display: inline-block; background: linear-gradient(135deg, #10b981, #0d9488); color: #ffffff; text-decoration: none; font-weight: 900; padding: 12px 24px; border-radius: 14px; font-size: 13px;">🚀 ចូលប្រើប្រាស់ផ្ទាំងគ្រប់គ្រងហាង</a>
                  </div>
                </div>
              `
            })
          }).catch(() => {})
        );
      }

      if (ownerNotifyTasks.length > 0) {
        await Promise.allSettled(ownerNotifyTasks);
      }
    } else if (action === 'plan_upgraded') {
      const st = body.store || {};
      const newPlan = body.newPlan || 'PRO';
      const planPrice = body.price || 0;
      const isOnlineSlip = body.slipUrl && typeof body.slipUrl === 'string' && (body.slipUrl.startsWith('http://') || body.slipUrl.startsWith('https://'));
      const hasSlip = !!body.slipUrl;
      finalMessage = `💎 <b>ការដំឡើងកញ្ចប់សេវាថ្មី (STORE PLAN UPGRADE)!</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> <b>${st.name || 'ហាង'}</b> (<code>${st.slug || 'N/A'}</code>)\n` +
        `🚀 <b>Plan ថ្មី:</b> <b>${newPlan}</b>\n` +
        `💰 <b>តម្លៃសេវា:</b> <b>${planPrice}</b>\n` +
        `👤 <b>ម្ចាស់ហាង:</b> ${st.owner_name || 'N/A'} (📞 <code>${st.phone || 'N/A'}</code>)\n` +
        `📧 <b>Gmail:</b> <code>${st.owner_email || 'N/A'}</code>\n` +
        (isOnlineSlip ? `🧾 <b>បង្កាន់ដៃវេរលុយ (Slip):</b> <a href="${body.slipUrl}">ចុចមើលរូបភាព Slip ↗</a>\n` : (hasSlip ? `🧾 <b>បង្កាន់ដៃវេរលុយ (Slip):</b> មានភ្ជាប់ជាមួយសារនេះ (Attached below)\n` : '')) +
        `━━━━━━━━━━━━━━━━━━\n` +
        `⏰ <b>កាលបរិច្ឆេទ:</b> ${new Date().toLocaleString('km-KH')}\n` +
        `✅ <i>ប្រព័ន្ធបានទទួលការបង់ប្រាក់ & ស្នើសុំ Upgrade រួចរាល់!</i>`;
      if (isOnlineSlip && isValidTelegramUrl(body.slipUrl)) {
        inlineKeyboard = [
          [
            { text: '🧾 មើលបង្កាន់ដៃ Slip', url: body.slipUrl },
            { text: '📊 ផ្ទាំងគ្រប់គ្រងហាង', url: `${request.headers.get('origin') || 'http://localhost:3000'}/admin/dashboard` }
          ]
        ];
      }
    } else if (action === 'plan_renewed') {
      const st = body.store || {};
      const duration = body.duration || '១ ឆ្នាំ';
      const newExpiry = body.newExpiryDate || 'N/A';
      finalMessage = `🎉 <b>ហាងបានបន្តសុពលភាពជោគជ័យ (STORE PLAN RENEWED)!</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> <b>${st.name || 'ហាង'}</b> (<code>${st.slug || 'N/A'}</code>)\n` +
        `📦 <b>កញ្ចប់សេវា:</b> <b>${st.plan || 'STARTER'}</b>\n` +
        `⏳ <b>រយៈពេលបន្ថែម:</b> <b>${duration}</b>\n` +
        `📅 <b>សុពលភាពថ្មីរហូតដល់:</b> <b>${newExpiry}</b>\n` +
        `👤 <b>ម្ចាស់ហាង:</b> ${st.owner_name || 'N/A'} (📞 <code>${st.phone || 'N/A'}</code>)\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `⏰ <b>កាលបរិច្ឆេទបន្ត:</b> ${new Date().toLocaleString('km-KH')}\n` +
        `⚡ <i>គណនីហាងត្រូវបានបើក និងដំណើរការបន្តដោយរលូន!</i>`;
    } else if (action === 'store_plan_expiring_alert' || action === 'store_purge_warning' || action === 'store_auto_deleted_unpaid') {
      const stName = body.storeName || 'ហាង';
      const stSlug = body.storeSlug || '';
      const ownerName = body.ownerName || 'ម្ចាស់ហាង';
      const phone = body.phone || '—';
      const planName = body.planName || body.planKey || 'PRO';
      const daysUsed = body.daysUsed ?? 0;
      const daysLeft = body.daysLeft ?? 0;
      const isExpired = body.isExpired || daysLeft <= 0;
      const formattedExpiry = body.formattedExpiry || '—';
      const renewalUrl = body.renewalUrl || `${origin}/plans?store=${stSlug}`;
      const purgeDate = body.autoPurgeScheduledDate || '';

      if (action === 'store_auto_deleted_unpaid') {
        finalMessage = `🗑️ <b>ជូនដំណឹង៖ ហាង និងទិន្នន័យត្រូវបានលុបដោយស្វ័យប្រវត្តិ (អត់បង់ប្រាក់លើស ៣ ខែ)</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🏬 <b>ហាង៖</b> <b>${escapeHtml(stName)}</b> (<code>${escapeHtml(stSlug)}</code>)\n` +
          `👤 <b>ម្ចាស់ហាង៖</b> <b>${escapeHtml(ownerName)}</b>\n` +
          `📞 <b>លេខទូរស័ព្ទ៖</b> <code>${escapeHtml(phone)}</code>\n` +
          `📅 <b>ថ្ងៃផុតកំណត់ដើម៖</b> ${escapeHtml(formattedExpiry)} (ហួស ${Math.abs(daysLeft)} ថ្ងៃ)\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `⚠️ <i>ដោយសារមិនមានការបន្តបង់ប្រាក់រយៈពេលលើស ៩០ ថ្ងៃ (៣ ខែ) ប្រព័ន្ធបានលុបគណនីហាង ទំនិញ និងទិន្នន័យទាំងអស់ចេញពីប្រព័ន្ធដោយស្វ័យប្រវត្តិរួចរាល់។</i>`;
      } else if (action === 'store_purge_warning') {
        finalMessage = `🚨 <b>ការព្រមានចុងក្រោយ៖ ហាងនឹងត្រូវលុបទិន្នន័យទាំងអស់ដោយស្វ័យប្រវត្តិ!</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🏬 <b>ហាង៖</b> <b>${escapeHtml(stName)}</b> (<code>${escapeHtml(stSlug)}</code>)\n` +
          `👤 <b>ម្ចាស់ហាង៖</b> <b>${escapeHtml(ownerName)}</b>\n` +
          `📞 <b>លេខទូរស័ព្ទ៖</b> <code>${escapeHtml(phone)}</code>\n` +
          `💎 <b>គម្រោងចាស់៖</b> <b>${escapeHtml(planName)}</b>\n` +
          `🔴 <b>ផុតកំណត់៖</b> ${Math.abs(daysLeft)} ថ្ងៃមុន (ថ្ងៃទី ${escapeHtml(formattedExpiry)})\n` +
          (purgeDate ? `🗑️ <b>កាលបរិច្ឆេទលុបស្វ័យប្រវត្តិ៖</b> <b>${escapeHtml(purgeDate)}</b>\n` : '') +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `⏳ <i>សូមធ្វើការ Top Up បន្តកញ្ចប់ជាបន្ទាន់មុនថ្ងៃកំណត់! បើអត់បង់ប្រាក់លើស ៣ ខែ (៩០ ថ្ងៃ) ទិន្នន័យទំនិញ វិក្កយបត្រ និងហាងទាំងមូលនឹងត្រូវលុបជាអចិន្ត្រៃយ៍ដោយស្វ័យប្រវត្តិ។</i>`;
      } else {
        finalMessage = `⚠️ <b>ការជូនដំណឹង៖ គម្រោងសេវាកម្មហាងជិតផុតកំណត់! (Plan Expiring Alert)</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🏬 <b>ហាង៖</b> <b>${escapeHtml(stName)}</b> (<code>${escapeHtml(stSlug)}</code>)\n` +
          `👤 <b>ម្ចាស់ហាង៖</b> <b>${escapeHtml(ownerName)}</b>\n` +
          `📞 <b>លេខទូរស័ព្ទ៖</b> <code>${escapeHtml(phone)}</code>\n` +
          `💎 <b>គម្រោងបច្ចុប្បន្ន៖</b> <b>${escapeHtml(planName)}</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `⏳ <b>រយៈពេលប្រើអស់៖</b> <b>${daysUsed} ថ្ងៃ</b>\n` +
          (isExpired 
            ? `🔴 <b>ស្ថានភាព៖</b> <b>ផុតកំណត់ ${Math.abs(daysLeft)} ថ្ងៃមុន</b> (ថ្ងៃទី ${escapeHtml(formattedExpiry)})\n` 
            : `⚠️ <b>រយៈពេលនៅសល់៖</b> <b>${daysLeft} ថ្ងៃ</b> (ផុតកំណត់ថ្ងៃទី ${escapeHtml(formattedExpiry)})\n`) +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `💡 <i>សូមបន្តសុពលភាព ឬដំឡើងគម្រោង ដើម្បីកុំឱ្យរអាក់រអួលដល់ការលក់ និងការគ្រប់គ្រងស្តុកទំនិញ។</i>`;
      }

      if (isValidTelegramUrl(renewalUrl)) {
        inlineKeyboard = [
          [
            { text: '💳 បន្តបង់ប្រាក់ & គម្រោងសេវាកម្ម (Renew Plan)', url: renewalUrl }
          ]
        ];
      }

      // ⭐️ DUAL DISPATCH: ផ្ញើទៅ Bot & Chat ផ្ទាល់របស់ហាង (ពី API & Bot / store_secrets) និង Master Owner ដាច់ដោយឡែកពីគ្នា ⭐️
      const masterSecDual = await getStoreSecretsServer('store_default_sabayluk');
      const masterToken = (masterSecDual.telegramBotToken || DEFAULT_PLATFORM_BOT_TOKEN).trim();
      const masterChat = (masterSecDual.telegramChatId || DEFAULT_PLATFORM_CHAT_ID).trim();

      const ownerLookupKey = (storeId && storeId !== 'store_default_sabayluk') ? storeId : (storeSlug || storeId);
      const ownerSecDual = ownerLookupKey ? await getStoreSecretsServer(ownerLookupKey) : {};
      const storeOwnBot = (ownerSecDual?.telegramBotToken || '').trim();
      const resolvedBotUser = (
        ownerSecDual?.telegramBotUsername ||
        ownerSecDual?.storeRow?.settings?.telegramBotUsername ||
        body.telegramBotUsername ||
        ''
      ).replace(/^@/, '').trim();
      let storeOwnChat = (
        ownerSecDual?.telegramChatId ||
        ownerSecDual?.storeRow?.settings?.telegramChatId ||
        body.telegramChatId ||
        body.telegram ||
        ownerSecDual?.storeRow?.telegram ||
        ''
      ).trim();

      const botForStoreOwner = storeOwnBot || masterToken;
      let resolvedStoreChat = storeOwnChat;
      let storeSendRes = null;
      let storeSendError = '';
      let sentToStoreOwner = false;

      // Resolve @username to numeric chat_id via bot getUpdates if needed
      if (botForStoreOwner && resolvedStoreChat && !/^-?\d+$/.test(resolvedStoreChat)) {
        const cleanHandle = resolvedStoreChat.replace(/^@/, '').toLowerCase().trim();
        let foundNumeric = '';
        try {
          const updRes = await fetch(`https://api.telegram.org/bot${botForStoreOwner}/getUpdates?limit=100`);
          const updData = await updRes.json();
          if (updData?.ok && Array.isArray(updData.result)) {
            for (let i = updData.result.length - 1; i >= 0; i--) {
              const u = updData.result[i];
              const fromUser = u.message?.from || u.callback_query?.from;
              const chatObj = u.message?.chat;
              if (fromUser?.username && fromUser.username.toLowerCase() === cleanHandle) {
                foundNumeric = String(fromUser.id);
                break;
              }
              if (chatObj?.username && chatObj.username.toLowerCase() === cleanHandle) {
                foundNumeric = String(chatObj.id);
                break;
              }
            }
          }
        } catch (_) {}
        if (foundNumeric) {
          resolvedStoreChat = foundNumeric;
        } else {
          resolvedStoreChat = '';
          storeSendError = `ហាងមិនទាន់កំណត់លេខ Chat ID ក្នុង API & Bot ហើយ @${cleanHandle} មិនទាន់ចុច /start លើ Bot @${resolvedBotUser || 'ហាង'}`;
        }
      }

      const sanitizedKb = Array.isArray(inlineKeyboard) && inlineKeyboard.length > 0
        ? inlineKeyboard
            .map(row => (Array.isArray(row) ? row.filter(btn => !btn.url || isValidTelegramUrl(btn.url)) : []))
            .filter(row => row.length > 0)
        : [];

      // 1. Send directly to Store Owner's connected Bot & Chat ID
      if (!storeOwnBot && !resolvedStoreChat) {
        storeSendError = storeSendError || 'ហាងនេះមិនទាន់ភ្ជាប់ Telegram Bot Token & Chat ID ក្នុង API & Bot ទេ';
      } else if (botForStoreOwner && resolvedStoreChat) {
        // Guard: if using Central Bot (no own bot) and destination is identical to Master Chat, avoid sending Central Admin echo pretending to be store
        const isIdenticalCentralOnly = !storeOwnBot && masterChat && resolvedStoreChat === masterChat;
        if (isIdenticalCentralOnly) {
          storeSendError = 'ហាងនេះមិនទាន់ភ្ជាប់ Bot Token ផ្ទាល់ខ្លួន និង Chat ID ខុសពី Admin ទេ';
        } else {
          try {
            const storePayload = {
              chat_id: resolvedStoreChat,
              text: finalMessage,
              parse_mode: 'HTML',
              ...(sanitizedKb.length > 0 ? { reply_markup: { inline_keyboard: sanitizedKb } } : {})
            };
            const sRes = await fetch(`https://api.telegram.org/bot${botForStoreOwner}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(storePayload)
            });
            storeSendRes = await sRes.json();

            // Retry without inline button if Telegram rejected button URL formatting
            if (!storeSendRes?.ok && sanitizedKb.length > 0 && /url|button|reply_markup/i.test(storeSendRes?.description || '')) {
              const retryRes = await fetch(`https://api.telegram.org/bot${botForStoreOwner}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: resolvedStoreChat,
                  text: finalMessage,
                  parse_mode: 'HTML'
                })
              });
              storeSendRes = await retryRes.json();
            }

            if (storeSendRes?.ok) {
              sentToStoreOwner = true;
            } else {
              const rawDesc = storeSendRes?.description || 'Telegram API rejected store message';
              const lowDesc = rawDesc.toLowerCase();
              const botTag = resolvedBotUser ? `@${resolvedBotUser}` : 'Bot របស់ហាង';
              if (lowDesc.includes("can't initiate conversation") || lowDesc.includes('bot was blocked')) {
                storeSendError = `ម្ចាស់ហាង (Chat ID: ${resolvedStoreChat}) មិនទាន់ចូល ${botTag} ហើយចុច Start (/start) ឬបាន Block Bot! (${rawDesc})`;
              } else if (lowDesc.includes('chat not found')) {
                storeSendError = `រកមិនឃើញ Chat ID "${resolvedStoreChat}" លើ ${botTag} ទេ — សូមឱ្យម្ចាស់ហាងចុច Start លើ ${botTag} ហើយពិនិត្យ Chat ID ឡើងវិញ! (${rawDesc})`;
              } else if (lowDesc.includes('unauthorized')) {
                storeSendError = `Bot Token របស់ហាង (${botTag}) មិនត្រឹមត្រូវ ឬត្រូវបាន Revoke — សូម Save Token ថ្មីពី @BotFather!`;
              } else {
                storeSendError = rawDesc;
              }
            }
          } catch (e) {
            storeSendError = e?.message || 'Telegram send to store owner failed';
          }
        }
      } else if (storeOwnBot && !resolvedStoreChat) {
        storeSendError = 'ហាងបានដាក់ Bot Token រួច តែខ្វះ Telegram Chat ID ក្នុង API & Bot';
      }

      // 2. Send honest copy/status to Platform Master Owner Telegram (when distinct destination or store failed)
      let masterSendRes = null;
      const shouldSendMasterCopy = Boolean(
        masterToken &&
        masterChat &&
        (!sentToStoreOwner || masterChat !== resolvedStoreChat || masterToken !== botForStoreOwner)
      );
      if (shouldSendMasterCopy) {
        try {
          const masterPrefix = sentToStoreOwner
            ? `📨 <i>[ច្បាប់ចម្លងជូន Master Admin • បានផ្ញើដល់ Telegram ហាងរួចរាល់]</i>\n`
            : `⚠️ <i>[ផ្ញើដល់តែ Admin • មិនទាន់ផ្ញើទៅហាងទេ: ${escapeHtml(storeSendError)}]</i>\n`;
          const mPayload = {
            chat_id: masterChat,
            text: masterPrefix + finalMessage,
            parse_mode: 'HTML',
            ...(sanitizedKb.length > 0 ? { reply_markup: { inline_keyboard: sanitizedKb } } : {})
          };
          const mRes = await fetch(`https://api.telegram.org/bot${masterToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mPayload)
          });
          masterSendRes = await mRes.json();
        } catch (e) {
          console.warn('Telegram send to master owner failed:', e);
        }
      }

      return NextResponse.json({
        success: sentToStoreOwner || Boolean(masterSendRes?.ok),
        sentToStoreOwner,
        sentToMasterAdmin: Boolean(masterSendRes?.ok),
        usedStoreBot: Boolean(storeOwnBot && sentToStoreOwner),
        hasStoreOwnBot: Boolean(storeOwnBot),
        sentToChatId: resolvedStoreChat || null,
        storeBotUsername: resolvedBotUser || null,
        storeSendError: storeSendError || null,
        message: sentToStoreOwner
          ? `✅ បានផ្ញើសារ Alert ទៅ Telegram ហាង "${stName}"${resolvedBotUser ? ` (@${resolvedBotUser})` : ''} រួចរាល់!`
          : `⚠️ ផ្ញើបានតែ Admin ទេ — ហាង "${stName}": ${storeSendError}`,
        storeSend: storeSendRes,
        masterSend: masterSendRes
      });
    } else if (action === 'test') {
      finalMessage = `🔔 <b>សាកល្បងការតភ្ជាប់ Telegram Bot (Test Connection)</b>\n\n` +
        `🏪 <b>ហាង:</b> ${storeName || 'SABAY LUK'}\n` +
        `✅ <b>ស្ថានភាព:</b> បានភ្ជាប់ប្រព័ន្ធ Telegram ជោគជ័យ ១០០%!\n` +
        `⏰ <b>ពេលវេលា:</b> ${new Date().toLocaleString('km-KH')}\n\n` +
        `<i>ប្រព័ន្ធនឹងផ្ញើសារ និងវិក្កយបត្រ PDF ស្វ័យប្រវត្តិចូលទីនេះរាល់ពេលមានការបញ្ជាទិញ ឬទំនិញជិតអស់ស្តុក!</i>`;
    } else if (action === 'new_order' || action === 'send_invoice') {
      // Option A Soft Lock: Pause Storefront Telegram Order Bot when store is overdue >= 4 days (paid plans only)
      if (
        action === 'new_order' &&
        resolvedStoreRowForPolicy &&
        resolvedStoreRowForPolicy.id !== 'store_default_sabayluk' &&
        resolvedStoreRowForPolicy.plan !== 'FREE' &&
        !resolvedStoreRowForPolicy.settings?.pending_payment
      ) {
        const expCheck = getStorePlanExpiryInfo(resolvedStoreRowForPolicy);
        const overdue = expCheck?.isExpired ? Math.max(0, Math.abs(expCheck.daysLeft || 0)) : 0;
        if (expCheck?.isExpired && overdue >= 4) {
          return NextResponse.json({
            success: false,
            softLocked: true,
            message: `⏸️ Telegram Bot Storefront របស់ហាង "${resolvedStoreRowForPolicy.name}" ត្រូវបានផ្អាកបណ្ដោះអាសន្ន (ផុតកំណត់ ${overdue} ថ្ងៃ)។ សូមបន្តកញ្ចប់ ឬប្ដូរទៅ Free Plan។`
          });
        }
      }
      const ord = order || {};
      const orderItems = Array.isArray(ord.items) ? ord.items.filter(it => !it.is_tax_meta && !it.is_delivery_meta) : [];
      const taxMeta = Array.isArray(ord.items) ? ord.items.find(it => it.is_tax_meta) : null;
      const deliveryMeta = Array.isArray(ord.items) ? ord.items.find(it => it.is_delivery_meta) : null;
      const taxAmount = parseFloat(ord.tax_amount || taxMeta?.tax_amount || 0);
      const taxLabel = ord.tax_label || taxMeta?.tax_label || (taxMeta?.tax_rate ? `ពន្ធអាករ (VAT ${taxMeta.tax_rate}%)` : 'ពន្ធអាករ (VAT)');
      const deliveryFee = parseFloat(ord.delivery_fee || ord.shipping_fee || deliveryMeta?.delivery_fee || 0);
      const subtotalNum = parseFloat(ord.subtotal || 0);

      const itemsList = orderItems.map((it, idx) => {
        const itemTotal = ((it.price || 0) * (it.qty || 1)).toFixed(2);
        const variantInfo = [it.size ? `Size: ${it.size}` : '', it.color ? `ពណ៌: ${it.color}` : ''].filter(Boolean).join(', ');
        return `${idx + 1}. <b>${it.name || 'ទំនិញ'}</b> x${it.qty || 1} = $${itemTotal}` + (variantInfo ? `\n   <i>(${variantInfo})</i>` : '');
      }).join('\n');

      const exchangeRate = ord.exchange_rate || 4100;
      const totalNum = parseFloat(ord.total_amount || ord.total || 0);
      const totalRiel = Math.round(totalNum * exchangeRate);
      const isInvoice = action === 'send_invoice';
      const cleanStoreTitle = storeName || 'SABAY LUK';
      const compactInvoiceCaption =
        `🧾 <b>វិក្កយបត្រផ្លូវការ #${ord.order_id || 'N/A'} - ${cleanStoreTitle}</b>\n` +
        `💰 សរុប: <b>$${totalNum.toFixed(2)}</b> (~ ${totalRiel.toLocaleString()} ៛)`;

      // Origin host for links (use 127.0.0.1 on local dev to prevent Chrome PWA app capturing)
      let origin = request.headers.get('origin') || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      if (origin.includes('localhost:')) {
        origin = origin.replace('localhost:', '127.0.0.1:');
      }
      const invoiceUrl = `${origin}/invoice?id=${ord.order_id || ''}`;
      const trackUrl = `${origin}/track?q=${ord.order_id || ''}`;

      inlineKeyboard = [
        [
          { text: '🧾 មើលវិក្កយបត្រពេញ (View Invoice)', url: invoiceUrl },
          { text: '🚚 តាមដានឥវ៉ាន់ (Track Order)', url: trackUrl }
        ]
      ];

      if (!isInvoice && ord.payment_slip_url) {
        inlineKeyboard.push([
          { text: '🧾 មើលបង្កាន់ដៃបង់ប្រាក់ KHQR', url: ord.payment_slip_url }
        ]);
      }

      const sanitizedDocKeyboard = inlineKeyboard
        .map(row => (Array.isArray(row) ? row.filter(btn => btn?.url && isValidTelegramUrl(btn.url)) : []))
        .filter(row => row.length > 0);

      if (isInvoice) {
        finalMessage = compactInvoiceCaption;
        if (!isValidTelegramUrl(invoiceUrl)) {
          finalMessage += `\n📄 <a href="${invoiceUrl}">មើលវិក្កយបត្រពេញ</a> | 🚚 <a href="${trackUrl}">តាមដានឥវ៉ាន់</a>`;
        }
      } else {
        const headerTitle = `🛍️ <b>មានការបញ្ជាទិញថ្មី (NEW ORDER NOTIFICATION)!</b>`;
        const fallbackNotice = isFallbackToCentralBot
          ? `\nℹ️ <i>(ហាងនេះមិនទាន់កំណត់ Telegram Bot ផ្ទាល់ខ្លួនទេ — បញ្ជូនដំណឹងស្វ័យប្រវត្តិកណ្តាលជូន Admin)</i>`
          : '';

        finalMessage = `${headerTitle}\n` +
          `━━━━━━━━━━━━━━━━━━\n` +
          `🧾 <b>លេខវិក្កយបត្រ:</b> <code>#${ord.order_id || 'N/A'}</code>\n` +
          `🏪 <b>ហាង:</b> <b>${storeName || 'SABAY LUK SHOES STORE 👟'}</b>` + (storeSlug ? ` (<code>${storeSlug}</code>)` : '') + `${fallbackNotice}\n` +
          (body.storePhone ? `📞 <b>ទូរស័ព្ទហាង:</b> <code>${body.storePhone}</code>\n` : '') +
          (body.storeTelegram ? `✈️ <b>Telegram ហាង:</b> @${body.storeTelegram.replace(/^@/, '')}\n` : '') +
          `👤 <b>ឈ្មោះអតិថិជន:</b> <b>${ord.customer_name || ord.customer || 'អតិថិជន'}</b>\n` +
          `📞 <b>លេខទូរស័ព្ទ:</b> <code>${ord.phone || ord.phone_number || 'N/A'}</code>\n` +
          (() => {
            const custTg = ord.telegram || ord.customer_telegram || (Array.isArray(ord.items) && ord.items[0]?.customer_telegram) || null;
            const custEmail = ord.email || ord.customer_email || (Array.isArray(ord.items) && ord.items[0]?.customer_email) || null;
            let contactInfo = '';
            if (custTg) contactInfo += `✈️ <b>Telegram អតិថិជន:</b> @${String(custTg).replace(/^@/, '')}\n`;
            if (custEmail) contactInfo += `✉️ <b>Gmail / Email:</b> <code>${custEmail}</code>\n`;
            return contactInfo;
          })() +
          `📍 <b>អាសយដ្ឋានដឹក:</b> ${ord.delivery_address || ord.address || 'N/A'}\n` +
          (() => {
            const gMap = ord.google_map_url || (Array.isArray(ord.items) && ord.items[0]?.google_map_url) || null;
            const hPhoto = ord.location_photo_url || (Array.isArray(ord.items) && ord.items[0]?.location_photo_url) || null;
            let extra = '';
            if (gMap) extra += `🗺️ <b>Google Maps:</b> <a href="${gMap}">ចុចមើលទីតាំងលើផែនទី Google Maps ↗</a>\n`;
            if (hPhoto) extra += `🏠 <b>រូបថតទីតាំង / ផ្ទះទទួល:</b> <a href="${hPhoto}">ចុចមើលរូបភាពទីតាំង ↗</a>\n`;
            return extra;
          })() +
          (ord.payment_slip_url ? `🧾 <b>បង្កាន់ដៃបង់ប្រាក់ KHQR:</b> <a href="${ord.payment_slip_url}">ចុចមើលរូបភាព Slip ↗</a>\n` : '') +
          `💳 <b>វិធីទូទាត់:</b> <b>${ord.payment_method || 'Bakong KHQR / Cash'}</b>\n` +
          `━━━━━━━━━━━━━━━━━━\n` +
          `📦 <b>បញ្ជីទំនិញ (${orderItems.length} មុខ):</b>\n` +
          `${itemsList || 'គ្មានបញ្ជីទំនិញ'}\n` +
          `━━━━━━━━━━━━━━━━━━\n` +
          (subtotalNum > 0 ? `💵 <b>ទំនិញសរុប (Subtotal):</b> $${subtotalNum.toFixed(2)}\n` : '') +
          (ord.coupon_code ? `🎟️ <b>កូដបញ្ចុះតម្លៃ (${ord.coupon_code}):</b> -$${Number(ord.discount || 0).toFixed(2)}\n` : '') +
          (taxAmount > 0 ? `🏛️ <b>${taxLabel}:</b> +$${taxAmount.toFixed(2)}\n` : '') +
          `🚚 <b>ថ្លៃដឹកជញ្ជូន:</b> ${deliveryFee > 0 ? `+$${deliveryFee.toFixed(2)}` : '<b>ឥតគិតថ្លៃ (FREE)</b>'}\n` +
          `💰 <b>ទឹកប្រាក់សរុប (Grand Total):</b> <b>$${totalNum.toFixed(2)}</b> (≈ ${totalRiel.toLocaleString()} ៛)\n` +
          `✅ <b>ស្ថានភាព:</b> <b>${ord.payment_method?.includes('KHQR') || ord.payment_slip_url ? 'PAID / PENDING CONFIRMATION' : 'CASH ON DELIVERY (COD)'}</b>\n\n` +
          `⏰ <b>ពេលវេលា:</b> ${new Date().toLocaleString('km-KH')}\n` +
          `📄 <i>ឯកសារវិក្កយបត្រ PDF ផ្លូវការត្រូវបានភ្ជាប់ជូនខាងក្រោម!</i>`;

        // If running on localhost, append the link as text in HTML since Telegram rejects localhost in inline_keyboard
        if (!isValidTelegramUrl(invoiceUrl)) {
          finalMessage += `\n🔗 <b>តំណភ្ជាប់វិក្កយបត្រ:</b> <a href="${invoiceUrl}">${invoiceUrl}</a>`;
        }
      }

      // ⭐️ Send Slip Photo directly if uploaded by customer (only on new_order, not compact invoice) ⭐️
      const rawSlip = ord.payment_slip_url || body.slipUrl;
      if (!isInvoice && rawSlip && token && chat) {
        try {
          const slipCaption = `🧾 <b>បង្កាន់ដៃផ្ទេរប្រាក់ KHQR សម្រាប់កុម្ម៉ង់ #${ord.order_id || ''}</b>\n🏪 ហាង: <b>${storeName || 'SABAY LUK'}</b>\n👤 អតិថិជន: <b>${ord.customer_name || 'អតិថិជន'}</b>\n💰 ទឹកប្រាក់: <b>$${totalNum.toFixed(2)}</b> (~ ${totalRiel.toLocaleString()} ៛)`;
          if (typeof rawSlip === 'string' && rawSlip.startsWith('data:image/')) {
            const base64Data = rawSlip.replace(/^data:image\/\w+;base64,/, '');
            const buffer = Buffer.from(base64Data, 'base64');
            const mimeMatch = rawSlip.match(/^data:(image\/\w+);/);
            const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
            const ext = mimeType.split('/')[1] || 'jpg';
            const formData = new FormData();
            formData.append('chat_id', chat);
            const blob = new Blob([buffer], { type: mimeType });
            formData.append('photo', blob, `slip_${Date.now()}.${ext}`);
            formData.append('caption', slipCaption);
            formData.append('parse_mode', 'HTML');
            await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
              method: 'POST',
              body: formData
            }).catch(pErr => console.warn('Telegram sendPhoto slip error:', pErr));
          } else if (typeof rawSlip === 'string' && (rawSlip.startsWith('http://') || rawSlip.startsWith('https://'))) {
            await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chat,
                photo: rawSlip,
                caption: slipCaption,
                parse_mode: 'HTML'
              })
            }).catch(pErr => console.warn('Telegram sendPhoto slip error:', pErr));
          }
        } catch (slipErr) {
          console.warn('Slip photo send error:', slipErr);
        }
      }

      // ⭐️ Send Carbon Copy (CC) to Platform Super Admin Bot if tenant has custom bot ⭐️
      if (!isFallbackToCentralBot && (token !== DEFAULT_PLATFORM_BOT_TOKEN || chat !== DEFAULT_PLATFORM_CHAT_ID)) {
        try {
          const adminCopyText = `🔔 <b>[Sabay Luk Platform] មានការកុម្ម៉ង់ទិញថ្មីនៅហាង៖ ${storeName || storeSlug}</b>\n` +
            `━━━━━━━━━━━━━━━━━━\n` +
            `🧾 លេខវិក្កយបត្រ: #${ord.order_id || 'N/A'}\n` +
            `👤 អតិថិជន: <b>${ord.customer_name || 'អតិថិជន'}</b> (📞 <code>${ord.phone || 'N/A'}</code>)\n` +
            `💰 ទឹកប្រាក់: <b>$${totalNum.toFixed(2)}</b> (~ ${totalRiel.toLocaleString()} ៛) - ${ord.payment_method || 'Cash'}\n` +
            `⏰ ពេលវេលា: ${new Date().toLocaleString('km-KH')}`;
          await fetch(`https://api.telegram.org/bot${DEFAULT_PLATFORM_BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: DEFAULT_PLATFORM_CHAT_ID,
              text: adminCopyText,
              parse_mode: 'HTML'
            })
          }).catch(ccErr => console.warn('Admin CC order alert error:', ccErr));
        } catch (_) {}
      }

      // ⭐️ Generate and send the actual PDF Document directly to Telegram ⭐️
      try {
        const pdfBuffer = await generateInvoicePdf(ord, {
          storeName: storeName || 'SABAY LUK SHOES STORE',
          phone: body.storePhone || '096 720 5522',
          address: body.storeAddress || 'Street 271, Phnom Penh, Cambodia',
          telegram: (() => {
            const tg = (body.storeTelegram || 'sabay_luk').replace(/^@/, '').trim();
            return tg.toLowerCase() === 'sabayluk' ? 'sabay_luk' : tg;
          })(),
          vatTin: body.vatTin || 'K001-902345678',
          exchangeRate
        });

        const formData = new FormData();
        formData.append('chat_id', chat);
        const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
        formData.append('document', blob, `Invoice_${ord.order_id || 'SabayLuk'}.pdf`);
        formData.append('caption', isInvoice ? finalMessage : compactInvoiceCaption);
        formData.append('parse_mode', 'HTML');
        if (isInvoice && sanitizedDocKeyboard.length > 0) {
          formData.append('reply_markup', JSON.stringify({ inline_keyboard: sanitizedDocKeyboard }));
        }

        // Send PDF document via Telegram sendDocument API
        const docRes = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
          method: 'POST',
          body: formData
        }).catch(err => {
          console.warn('Telegram sendDocument error:', err);
          return null;
        });

        if (isInvoice && docRes) {
          const docData = await docRes.json().catch(() => null);
          if (docData?.ok) {
            return NextResponse.json({
              success: true,
              message: 'បានផ្ញើវិក្កយបត្រ PDF ទៅ Telegram ជោគជ័យ!',
              resolvedChatId: /^-?\d+$/.test(String(chat || '').trim()) ? String(chat).trim() : null,
              data: docData
            });
          } else {
            console.warn('Telegram compact sendDocument not ok, falling back to sendMessage:', docData);
          }
        }
      } catch (pdfErr) {
        console.warn('PDF generation in Telegram route skipped:', pdfErr);
      }

    } else if (action === 'stock_change' && body.stockData) {
      const { type, productName, sku, category, variantInfo, qtyChange, previousQty, newQty, reason } = body.stockData;
      const isStockIn = type === 'IN';
      const actionTitle = isStockIn 
        ? '📥 <b>ការកត់ត្រា៖ បញ្ចូលស្តុកទំនិញថ្មី (STOCK IN)!</b>' 
        : '📤 <b>ការកត់ត្រា៖ កាត់ស្តុកទំនិញចេញ (STOCK OUT / DEDUCT)!</b>';
      const deltaSign = isStockIn ? `+${Math.abs(qtyChange)}` : `-${Math.abs(qtyChange)}`;
      const deltaBadge = isStockIn ? '🟢 <b>នាំចូលថែម:</b>' : '🔴 <b>កាត់ចេញ:</b>';

      finalMessage = `${actionTitle}\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> ${storeName || 'SABAY LUK'}\n` +
        `📦 <b>ទំនិញ:</b> <b>${productName || 'ទំនិញ'}</b>\n` +
        (sku ? `🏷️ <b>SKU:</b> <code>${sku}</code> | ` : '') + (category ? `ប្រភេទ: <b>${category}</b>\n` : '\n') +
        (variantInfo ? `🔢 <b>ពត៌មានលម្អិត:</b> ${variantInfo}\n` : '') +
        `${deltaBadge} <b>${deltaSign} មុខ/គូ</b>\n` +
        `📊 <b>ស្តុកជាក់ស្តែងថ្មី:</b> <b>${newQty}</b> (ពីមុន: ${previousQty})\n` +
        `📝 <b>មូលហេតុ/ចំណាំ:</b> <i>${reason || (isStockIn ? 'នាំចូលស្តុកបន្ថែម' : 'កាត់ស្តុកចេញ')}</i>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `⏰ <b>ពេលវេលា:</b> ${new Date().toLocaleString('km-KH')}\n` +
        `⚡ <i>ព័ត៌មានស្តុកត្រូវបានធ្វើបច្ចុប្បន្នភាពក្នុងប្រព័ន្ធរួចរាល់!</i>`;
    } else if (action === 'low_stock' && Array.isArray(items) && items.length > 0) {
      const itemsList = items.map((item, idx) => {
        const stock = item.stock_qty ?? item.stock ?? 0;
        const alertThreshold = item.low_stock_alert ?? 5;
        const statusEmoji = stock <= 0 ? '🔴 <b>[អស់ពីស្តុក]</b>' : '⚠️ <b>[ជិតអស់ស្តុក]</b>';
        const price = parseFloat(item.price || 0).toFixed(2);
        return `${idx + 1}. ${statusEmoji} <b>${item.name || 'ទំនិញ'}</b>\n` +
               `   • SKU: <code>${item.sku || 'N/A'}</code> | ប្រភេទ: ${item.category || 'ទូទៅ'}\n` +
               `   • ស្តុកនៅសល់: <b>${stock}</b> (កម្រិតប្រកាស: ${alertThreshold})\n` +
               `   • តម្លៃលក់: $${price}`;
      }).join('\n\n');

      finalMessage = `🚨 <b>ការជូនដំណឹង៖ ទំនិញជិតអស់ស្តុក (Low Stock Alert)!</b>\n` +
        `🏪 <b>ហាង:</b> ${storeName || 'SABAY LUK'}\n` +
        `📅 <b>កាលបរិច្ឆេទ:</b> ${new Date().toLocaleString('km-KH')}\n` +
        `📊 <b>សរុបទំនិញត្រូវបំពេញ:</b> ${items.length} មុខ\n\n` +
        `───────────────\n` +
        `${itemsList}\n` +
        `───────────────\n\n` +
        `💡 <i>សូមរៀបចំកុម្ម៉ង់ទំនិញចូលបន្ថែម ដើម្បីកុំឱ្យខកខានការលក់!</i>`;
    } else if (action === 'z_report' && body.zReport) {
      const z = body.zReport;
      const isMatch = Math.abs(z.cashDiff || 0) < 0.01;
      const diffSign = z.cashDiff > 0 ? `+${z.cashDiff.toFixed(2)} (លើស)` : `${z.cashDiff.toFixed(2)} (ខ្វះ)`;
      const diffBadge = isMatch ? '✅ ស្មើគ្នាត្រឹមត្រូវ (Perfect Match)' : `⚠️ ${diffSign}`;
      const rate = z.exchangeRate || 4100;

      finalMessage = `📊 <b>របាយការណ៍បិទបញ្ជីវេនលក់ប្រចាំថ្ងៃ (DAILY Z-REPORT)</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> <b>${storeName || 'SABAY LUK'}</b>\n` +
        `📅 <b>កាលបរិច្ឆេទ:</b> ${z.todayStr || new Date().toISOString().slice(0, 10)}\n` +
        `⏰ <b>ម៉ោងបិទបញ្ជី:</b> ${z.closedAtTime || new Date().toLocaleTimeString('km-KH')}\n` +
        `👤 <b>បេឡាករ / អ្នកបិទវេន:</b> <b>${z.closedBy || 'បេឡាករ'}</b>\n` +
        `🧾 <b>សរុបវិក្កយបត្រលក់:</b> <b>${z.orderCount || 0} កុម្ម៉ង់</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `💵 <b>សាច់ប្រាក់ដុល្លារ ($):</b> <b>$${Number(z.systemCashSalesUSD || z.systemCashSales || 0).toFixed(2)}</b>\n` +
        `🇰🇭 <b>សាច់ប្រាក់រៀល (៛):</b> <b>${Number(z.systemCashSalesKHR || Math.round((z.systemCashSales || 0) * rate)).toLocaleString()} ៛</b>\n` +
        `📱 <b>ស្កេន ABA KHQR ($/៛):</b> <b>$${Number(z.systemKhqrSales || 0).toFixed(2)}</b> (≈ ${Math.round((z.systemKhqrSales || 0) * rate).toLocaleString()} ៛)\n` +
        `💰 <b>ចំណូលលក់សរុបប្រចាំវេន:</b> <b>$${Number(z.systemTotalSales || 0).toFixed(2)}</b> (≈ ${Math.round((z.systemTotalSales || 0) * rate).toLocaleString()} ៛)\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🪙 <b>លុយអាប់ដើមវេន:</b> $${Number(z.startingCash || 0).toFixed(2)}\n` +
        `📥 <b>លុយត្រូវមានក្នុងកេស (ប្រព័ន្ធ):</b> $${Number(z.expectedDrawerCash || 0).toFixed(2)}\n` +
        `🔍 <b>លុយរាប់ជាក់ស្តែងក្នុងថត:</b>\n` +
        `   • សាច់ប្រាក់ USD: $${Number(z.actualCashUSD || 0).toFixed(2)}\n` +
        `   • សាច់ប្រាក់ KHR: ${Number(z.actualCashKHR || 0).toLocaleString()} ៛\n` +
        `   • សរុបរួម (USD): <b>$${Number(z.actualCashTotalUSD || z.actualCash || 0).toFixed(2)}</b>\n` +
        `⚖️ <b>ស្ថានភាពផ្ទៀងផ្ទាត់:</b> <b>${diffBadge}</b>\n` +
        (z.notes ? `📝 <b>កំណត់ហេតុបិទវេន:</b> <i>${z.notes}</i>\n` : '') +
        `━━━━━━━━━━━━━━━━━━\n` +
        `⚡ <i>របាយការណ៍បិទបញ្ជីត្រូវបានកត់ត្រាចូលប្រព័ន្ធដោយជោគជ័យ!</i>`;
    } else if (action === 'debt_reminder') {
      const cust = body.customer || {};
      const custName = escapeHtml(cust.name || 'អតិថិជន');
      const custPhone = escapeHtml(cust.phone || '');
      const custTg = escapeHtml((cust.telegram || '').replace(/^@/, ''));
      const debtAmount = Number(cust.debtBalance || cust.debt_balance || body.debtBalance || 0).toFixed(2);
      const dueDate = cust.debtDueDate || cust.dueDate || body.dueDate || '';

      finalMessage = body.message ? body.message : (
        `⚠️ <b>សាររំលឹកពីការទូទាត់បំណុល (DEBT REMINDER NOTICE)</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> <b>${escapeHtml(storeName || 'SABAY LUK')}</b>\n` +
        `👤 <b>អតិថិជន:</b> <b>${custName}</b>\n` +
        (custPhone ? `📞 <b>លេខទូរស័ព្ទ:</b> <code>${custPhone}</code>\n` : '') +
        (custTg ? `✈️ <b>Telegram:</b> @${custTg}\n` : '') +
        `💰 <b>ទឹកប្រាក់ជំពាក់សរុប:</b> <b>$${debtAmount}</b>\n` +
        (dueDate ? `📅 <b>កាលបរិច្ឆេទកំណត់សង:</b> <b>${escapeHtml(dueDate)}</b>\n` : '') +
        `━━━━━━━━━━━━━━━━━━\n` +
        `<i>សូមលោក/លោកស្រីមេត្តាជួយទូទាត់បំណុលតាមការកំណត់។ សូមអរគុណ! 🙏✨</i>`
      );
    } else if (action === 'expense' && body.expense) {
      const exp = body.expense;
      const rate = exp.exchangeRate || 4100;
      const amountUSD = Number(exp.amount || 0).toFixed(2);
      const amountKHR = Math.round(Number(exp.amount || 0) * rate).toLocaleString();

      finalMessage = `💸 <b>កត់ត្រាចំណាយប្រតិបត្តិការថ្មី (STORE EXPENSE)</b>\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `🏪 <b>ហាង:</b> <b>${escapeHtml(storeName || 'SABAY LUK')}</b>\n` +
        `📝 <b>បរិយាយ:</b> <b>${escapeHtml(exp.title || 'ចំណាយប្រតិបត្តិការ')}</b>\n` +
        `📁 <b>ប្រភេទចំណាយ:</b> <b>${escapeHtml(exp.categoryLabel || exp.category || 'ទូទៅ')}</b>\n` +
        `💵 <b>ទឹកប្រាក់ ($):</b> <b>$${amountUSD}</b> (≈ ${amountKHR} ៛)\n` +
        `💳 <b>វិធីទូទាត់:</b> ${escapeHtml(exp.paymentMethod || 'Cash')}\n` +
        `👤 <b>អ្នកទទួល / ក្រុមហ៊ុន:</b> <b>${escapeHtml(exp.recipient || '-')}</b>\n` +
        `📅 <b>កាលបរិច្ឆេទ:</b> ${escapeHtml(exp.date || new Date().toISOString().slice(0, 10))}\n` +
        (exp.note ? `📌 <b>ចំណាំ:</b> <i>${escapeHtml(exp.note)}</i>\n` : '') +
        `━━━━━━━━━━━━━━━━━━\n` +
        `⚡ <i>បានកត់ត្រាចូលក្នុងរបាយការណ៍ហិរញ្ញវត្ថុដោយជោគជ័យ!</i>`;
    }

    if (!finalMessage) {
      return NextResponse.json({ success: false, message: 'មិនមានអត្ថបទសារសម្រាប់ផ្ញើទេ' }, { status: 400 });
    }

    if (!token || (!chat && !body.targetChatId && !body.targetChat)) {
      return NextResponse.json({
        success: true,
        message: 'Telegram Bot Token / Chat ID មិនទាន់កំណត់ក្នុង Setting (Simulated)',
        simulated: true,
        previewText: finalMessage
      });
    }

    let targetChat = body.targetChatId || body.targetChat || chat;
    let resolvedChatId = null;
    let botUsername = null;

    // ⭐️ ប្រសិនបើ targetChat ជា Username (ឧ. snaurbangarbs ឬ @snaurbangarbs)
    // Telegram Bot API តម្រូវឱ្យប្រើ numeric chat_id។ ប្រសិនបើភ្ញៀវបានចុច /start ក្នុង Bot
    // ប្រព័ន្ធនឹងទាញយក chat_id របស់ភ្ញៀវពី getUpdates របស់ Bot ដោយស្វ័យប្រវត្តិ!
    const isNumericChat = /^-?\d+$/.test(String(targetChat || '').trim());
    if (token && targetChat && !isNumericChat) {
      const cleanUser = String(targetChat).replace(/^@/, '').toLowerCase().trim();
      try {
        const meRes = await fetch(`https://api.telegram.org/bot${token}/getMe`);
        const meData = await meRes.json();
        if (meData?.ok && meData.result?.username) {
          botUsername = meData.result.username;
        }

        const updRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`);
        const updData = await updRes.json();
        if (updData?.ok && Array.isArray(updData.result)) {
          for (let i = updData.result.length - 1; i >= 0; i--) {
            const u = updData.result[i];
            const fromUser = u.message?.from || u.callback_query?.from;
            const chatObj = u.message?.chat;
            if (fromUser?.username && fromUser.username.toLowerCase() === cleanUser) {
              resolvedChatId = String(fromUser.id);
              break;
            }
            if (chatObj?.username && chatObj.username.toLowerCase() === cleanUser) {
              resolvedChatId = String(chatObj.id);
              break;
            }
          }
        }
      } catch (lookupErr) {
        console.warn('Telegram username lookup error:', lookupErr);
      }

      if (resolvedChatId) {
        targetChat = resolvedChatId;
      } else {
        // រកមិនទាន់ឃើញការចុច Start ពី username នេះ
        return NextResponse.json({
          success: false,
          notStarted: true,
          botUsername: botUsername || 'mario_order_alert_bot',
          cleanUsername: cleanUser,
          message: `⚠️ រកមិនទាន់ឃើញការចុច Start ពីគណនី @${cleanUser} ក្នុង Bot @${botUsername || 'ហាង'} នៅឡើយទេ។ សូមឱ្យអតិថិជនចុច Start លើ Bot ជាមុនសិន។`
        }, { status: 400 });
      }
    }

    const payload = {
      chat_id: targetChat,
      text: finalMessage,
      parse_mode: 'HTML'
    };

    if (Array.isArray(inlineKeyboard) && inlineKeyboard.length > 0) {
      // Filter out any buttons with invalid, empty, or localhost URLs to avoid Telegram API 400 rejection
      const sanitizedKeyboard = inlineKeyboard
        .map(row => (Array.isArray(row) ? row.filter(btn => btn?.url && isValidTelegramUrl(btn.url)) : []))
        .filter(row => row.length > 0);

      if (sanitizedKeyboard.length > 0) {
        payload.reply_markup = { inline_keyboard: sanitizedKeyboard };
      }
    }

    // ⭐️ ប្រសិនបើមាន Slip URL (ជាប្រភេទ Base64 Data URL ឬ Online URL) ព្យាយាមផ្ញើជារូបភាព sendPhoto ដោយផ្ទាល់
    if (body.slipUrl && typeof body.slipUrl === 'string' && token && chat) {
      try {
        const captionText = finalMessage.length <= 1024 ? finalMessage : (finalMessage.slice(0, 1020) + '...');
        
        if (body.slipUrl.startsWith('data:image/')) {
          // Base64 Data URL -> send via multipart FormData
          const base64Data = body.slipUrl.replace(/^data:image\/\w+;base64,/, '');
          const buffer = Buffer.from(base64Data, 'base64');
          const mimeMatch = body.slipUrl.match(/^data:(image\/\w+);/);
          const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
          const ext = mimeType.split('/')[1] || 'jpg';
          const formData = new FormData();
          formData.append('chat_id', chat);
          const blob = new Blob([buffer], { type: mimeType });
          formData.append('photo', blob, `slip_${Date.now()}.${ext}`);
          formData.append('caption', captionText);
          formData.append('parse_mode', 'HTML');
          if (payload.reply_markup) {
            formData.append('reply_markup', JSON.stringify(payload.reply_markup));
          }

          const photoRes = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: 'POST',
            body: formData
          });
          const photoData = await photoRes.json();
          if (photoData && photoData.ok) {
            return NextResponse.json({
              success: true,
              message: 'បានផ្ញើរូបភាព Slip និងសារជូនដំណឹងទៅ Telegram ជោគជ័យ!',
              data: photoData
            });
          } else {
            console.warn('Telegram sendPhoto base64 response not ok:', photoData);
          }
        } else if (body.slipUrl.startsWith('http://') || body.slipUrl.startsWith('https://')) {
          const photoPayload = {
            chat_id: chat,
            photo: body.slipUrl,
            caption: captionText,
            parse_mode: 'HTML'
          };
          if (payload.reply_markup) {
            photoPayload.reply_markup = payload.reply_markup;
          }

          const photoRes = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(photoPayload)
          });
          const photoData = await photoRes.json();
          if (photoData && photoData.ok) {
            return NextResponse.json({
              success: true,
              message: 'បានផ្ញើរូបភាព Slip និងសារជូនដំណឹងទៅ Telegram ជោគជ័យ!',
              data: photoData
            });
          }
        }
      } catch (photoErr) {
        console.warn('Telegram sendPhoto fallback to sendMessage:', photoErr);
      }
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!data.ok) {
      const desc = data.description || 'ការផ្ញើសារតាម Telegram បរាជ័យ';
      const isUnauthorized = desc.toLowerCase().includes('unauthorized') || res.status === 401;
      const targetLabel = isFallbackToCentralBot
        ? `${storeName || storeSlug || storeId} (ប្រើ Central Bot @sabayluk_alert_bot)`
        : (storeName || storeSlug || storeId);
      return NextResponse.json({
        success: false,
        message: isUnauthorized
          ? `Unauthorized — Bot Token របស់ហាង "${targetLabel}" ត្រូវបាន Revoke ឬមិនត្រឹមត្រូវ! សូមបើក @BotFather (/mybots -> API Token) យក Token ថ្មី មកបិទភ្ជាប់ហើយចុច "រក្សាទុក Telegram Bot" ក្នុង API & Bot ជាមុនសិន។`
          : desc
      }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: 'បានផ្ញើវិក្កយបត្រ និងសារជូនដំណឹងទៅ Telegram ជោគជ័យ!',
      resolvedChatId: resolvedChatId || (isNumericChat ? targetChat : null),
      botUsername: botUsername || undefined,
      data
    });
  } catch (err) {
    console.error('Telegram notification error:', err.message, err.cause || '');
    return NextResponse.json({ success: false, message: err.message, cause: String(err.cause || '') }, { status: 500 });
  }
}
