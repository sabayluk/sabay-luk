import { NextResponse } from 'next/server';
import { getVerifiedSessionFromRequest } from '../../../../lib/serverAuth';
import { checkRateLimit, rateLimitResponse } from '../../../../lib/rateLimit';

export const dynamic = 'force-dynamic';

async function tgApi(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return res.json().catch(() => ({ ok: false, description: 'Invalid response' }));
}

export async function POST(request) {
  try {
    const session = getVerifiedSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ online: false, error: 'Unauthorized', groups: [] }, { status: 401 });
    }
    const rl = checkRateLimit(request, { key: 'tg_bot_status', limit: 20, windowMs: 60_000 });
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

    const body = await request.json().catch(() => ({}));
    const customToken = String(body?.botToken || '').trim();
    const centralToken = String(process.env.TELEGRAM_BOT_TOKEN || process.env.NEXT_PUBLIC_TELEGRAM_BOT_TOKEN || '').trim();
    const token = customToken || centralToken;

    if (!token) {
      return NextResponse.json({
        online: false,
        usingCustomToken: Boolean(customToken),
        error: 'មិនទាន់មាន Telegram Bot Token ទេ',
        groups: [],
      });
    }

    const me = await tgApi(token, 'getMe', {});
    if (!me?.ok || !me?.result) {
      return NextResponse.json({
        online: false,
        usingCustomToken: Boolean(customToken),
        error: me?.description || 'Bot Token មិនត្រឹមត្រូវ ឬ Bot មិនដំណើរការ',
        groups: [],
      });
    }

    const rawGroups = String(body?.allowedGroupIds || '')
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith('-'))
      .slice(0, 6);

    const sendTestMessage = Boolean(body?.sendTestMessage);
    const storeName = String(body?.storeName || 'ហាងរបស់យើង').trim();
    const groups = [];

    for (const gid of rawGroups) {
      const chatRes = await tgApi(token, 'getChat', { chat_id: gid });
      let sentTest = false;
      let sendError = '';
      if (sendTestMessage && chatRes?.ok) {
        const msgRes = await tgApi(token, 'sendMessage', {
          chat_id: gid,
          text: `🤖 តេស្តការភ្ជាប់ Bot (@${me.result.username}) សម្រាប់ហាង "${storeName}" ជោគជ័យ ១០០%! ✅`,
        });
        sentTest = Boolean(msgRes?.ok);
        if (!msgRes?.ok) sendError = msgRes?.description || 'ផ្ញើសារមិនបាន';
      }
      groups.push({
        id: gid,
        ok: Boolean(chatRes?.ok),
        title: chatRes?.result?.title || gid,
        error: chatRes?.ok ? '' : chatRes?.description || 'រកមិនឃើញ Group ឬ Bot មិនទាន់ចូល Group',
        sentTest,
        sendError,
      });
    }

    return NextResponse.json({
      online: true,
      usingCustomToken: Boolean(customToken),
      botUsername: me.result.username ? `@${me.result.username}` : '',
      botFirstName: me.result.first_name || 'Bot',
      groups,
    });
  } catch (err) {
    return NextResponse.json(
      { online: false, error: err?.message || 'Status check failed', groups: [] },
      { status: 500 }
    );
  }
}
