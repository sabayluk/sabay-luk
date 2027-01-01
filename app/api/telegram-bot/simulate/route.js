import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { getVerifiedSessionFromRequest } from '../../../../lib/serverAuth';
import { checkRateLimit, rateLimitResponse } from '../../../../lib/rateLimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(request) {
  try {
    const session = getVerifiedSessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const rl = checkRateLimit(request, { key: 'tg_bot_simulate', limit: 15, windowMs: 60_000 });
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

    const body = await request.json().catch(() => ({}));
    const storeId = String(body?.storeId || 'store_default_sabayluk').trim();
    const message = String(body?.message || '').trim().slice(0, 600);
    const cfg = body?.config && typeof body.config === 'object' ? body.config : {};

    if (!message) {
      return NextResponse.json({ ok: false, error: 'សូមវាយសារសំណួរ ឬ Order ដើម្បីតេស្ត' }, { status: 400 });
    }

    const geminiKey = String(cfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
    if (!geminiKey) {
      return NextResponse.json({ ok: false, error: 'មិនទាន់មាន Gemini API Key ទេ' }, { status: 400 });
    }

    const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const supabaseKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
    ).trim();

    let catalogText = '(មិនទាន់មានទំនិញក្នុងហាងនេះ)';
    if (supabaseUrl && supabaseKey) {
      try {
        const sb = createClient(supabaseUrl, supabaseKey);
        const { data: prods } = await sb
          .from('products')
          .select('id, name, sku, price, wholesale_price, stock_qty, size')
          .eq('store_id', storeId)
          .limit(60);
        if (Array.isArray(prods) && prods.length > 0) {
          catalogText = prods
            .map(
              (p) =>
                `- SKU: ${p.sku || 'N/A'} | ${p.name} | តម្លៃរាយ: $${p.price ?? 0} | តម្លៃបោះដុំ: $${p.wholesale_price ?? p.price ?? 0} | Size: ${p.size || 'N/A'} | ស្តុក: ${p.stock_qty ?? 'N/A'}`
            )
            .join('\n');
        }
      } catch (_) {}
    }

    const botName = cfg.botName || 'Jeny';
    const ownerName = cfg.ownerName || 'ម្ចាស់ហាង';
    const examples = Array.isArray(cfg.trainingExamples)
      ? cfg.trainingExamples
          .filter((e) => e?.input && e?.output)
          .map((e) => `- "${e.input}" => "${e.output}"`)
          .join('\n')
      : '';
    const learnedNotes = Array.isArray(cfg.learnedNotes)
      ? cfg.learnedNotes.filter(Boolean).slice(0, 60).map((n) => `- ${n}`).join('\n')
      : '';

    const prompt = `អ្នកគឺជាជំនួយការ AI ឈ្មោះ "${botName}" ប្រចាំហាង (ម្ចាស់ហាងឈ្មោះ "${ownerName}")។
ហាមប្រើពាក្យ "ខ្ញុំ" — ហៅខ្លួនឯងថា "អូន" និងហៅអតិថិជនថា "បង" ជាភាសាខ្មែរនិយាយធម្មជាតិ។
${cfg.prioritizeWholesale ? 'អាទិភាពប្រាប់តម្លៃបោះដុំមុនពេលម៉ូយសួរតម្លៃ។' : ''}

គោលការណ៍ហាង៖
${cfg.storePolicy || '(មិនទាន់មានគោលការណ៍)'}

${learnedNotes ? `ចំណេះដឹងដែលបានបង្រៀន៖\n${learnedNotes}\n` : ''}
${examples ? `ឧទាហរណ៍បង្វឹក៖\n${examples}\n` : ''}
បញ្ជីទំនិញពិតរបស់ហាងនេះ៖
${catalogText}

សូមសាកល្បងឆ្លើយតបសាររបស់អតិថិជនខាងក្រោមជា JSON តែប៉ុណ្ណោះ (កុំដាក់ markdown \`\`\`json)៖
{
  "detected_type": "order" | "question" | "edit_order" | "cancel_order",
  "reply_khmer": "ចម្លើយជាភាសាខ្មែរធម្មជាតិរបស់ ${botName} (បើជា Order សូមបង្ហាញការកត់ត្រាសាកល្បង + ព័ត៌មានដែលទាញបាន)"
}

សារតេស្តពីអ្នកគ្រប់គ្រង៖ "${message}"`;

    const ai = new GoogleGenAI({ apiKey: geminiKey });
    let resp = null;
    let lastErr = null;
    for (const modelName of ['gemini-3.5-flash-lite', 'gemini-3.5-flash']) {
      try {
        resp = await Promise.race([
          ai.models.generateContent({ model: modelName, contents: [{ text: prompt }] }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 8000)),
        ]);
        if (resp?.text) break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!resp?.text) {
      const errMsg = String(lastErr?.message || '');
      const friendlyErr = /429|RESOURCE_EXHAUSTED|quota/i.test(errMsg)
        ? 'Gemini API Key អស់ Quota (429) — សូមពិនិត្យ Billing លើ Google AI Studio!'
        : /TIMEOUT/i.test(errMsg)
        ? 'AI ឆ្លើយតបយឺតពេក — សូមចុចតេស្តម្ដងទៀត!'
        : errMsg || 'មិនអាចភ្ជាប់ទៅ Gemini AI បានទេ!';
      return NextResponse.json({ ok: false, error: friendlyErr }, { status: 502 });
    }

    const raw = String(resp?.text || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { detected_type: 'question', reply_khmer: raw || 'សូមអភ័យទោស មិនអាចតេស្តបានទេ!' };
    }

    return NextResponse.json({
      ok: true,
      detectedType: parsed.detected_type || 'question',
      reply: parsed.reply_khmer || raw,
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: err?.message || 'Simulate error' }, { status: 500 });
  }
}
