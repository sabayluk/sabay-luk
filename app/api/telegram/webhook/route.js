import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI } from '@google/genai';
import { timingSafeEqualStr } from '../../../../lib/serverAuth';

export const maxDuration = 30;

const DEFAULT_STORE_ID = 'store_default_sabayluk';
const DEFAULT_BANK_GROUP_IDS = ['-1004406718968', '-1002259080843', '-1005896092746'];

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';

const usedSlipsCache = new Set();
const bankAlertsCache = []; // { storeId, amount, reference, dateKey }

function toPhnomPenhDateKey(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

async function tgCall(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4000),
  });
  return res.json().catch(() => ({}));
}

async function getTelegramFileBase64(token, fileId) {
  const info = await tgCall(token, 'getFile', { file_id: fileId });
  const filePath = info?.result?.file_path;
  if (!filePath) return null;
  const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
  if (!fileRes.ok) return null;
  const buf = Buffer.from(await fileRes.arrayBuffer());
  return buf.toString('base64');
}

async function isGroupAdmin(token, chatId, msg) {
  const chatType = msg.chat?.type;
  if (chatType !== 'group' && chatType !== 'supergroup') return false;
  if (msg.from?.username === 'GroupAnonymousBot' || msg.sender_chat?.id === chatId) return true;
  const userId = msg.from?.id;
  if (!userId) return false;
  try {
    const res = await tgCall(token, 'getChatMember', { chat_id: chatId, user_id: userId });
    const status = res?.result?.status;
    return status === 'creator' || status === 'administrator';
  } catch {
    return false;
  }
}

function hasAdminCommandSignal(text, msg) {
  const trimmed = String(text || '').trim();
  if (/^[!/]/.test(trimmed)) return true;
  if (/\bjeny\b|ជេនី/i.test(trimmed)) return true;
  if (msg.reply_to_message?.from?.is_bot) return true;
  return false;
}

async function getStoreConfig(storeId) {
  let cfg = {
    botName: 'Jeny',
    greetingReply: 'ចាសបង! អូនឈ្មោះ Jeny ជាជំនួយការប្រចាំហាង តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?',
    prioritizeWholesale: false,
    bankNotifyGroupId: '',
  };
  if (supabase) {
    const { data } = await supabase.from('stores').select('settings').eq('id', storeId).maybeSingle();
    if (data?.settings?.jeny_bot_config) {
      cfg = { ...cfg, ...data.settings.jeny_bot_config };
    }
  }
  return cfg;
}

async function getProducts(storeId) {
  if (!supabase) return [];
  const [{ data }, { data: variantRows }] = await Promise.all([
    supabase
      .from('products')
      .select('id, sku, name, price, wholesale_price, stock_qty, size, image_url')
      .eq('store_id', storeId)
      .limit(100),
    supabase
      .from('product_variants')
      .select('product_id, size, color, stock_qty')
      .eq('store_id', storeId)
      .limit(1000),
  ]);
  const variantsByProd = new Map();
  for (const v of variantRows || []) {
    const arr = variantsByProd.get(v.product_id) || [];
    arr.push(v);
    variantsByProd.set(v.product_id, arr);
  }
  return (Array.isArray(data) ? data : []).map((p) => ({
    ...p,
    variants: variantsByProd.get(p.id) || [],
  }));
}

async function buildGroupReport(storeId, chatId, chatTitle) {
  const todayKey = toPhnomPenhDateKey(new Date());
  if (!supabase) return `📅 ថ្ងៃទី: ${todayKey}\n(មិនទាន់ភ្ជាប់ Supabase)`;

  const startIso = new Date(`${todayKey}T00:00:00+07:00`).toISOString();
  const { data } = await supabase
    .from('orders')
    .select('order_id, customer_name, total_amount, status, items, created_at')
    .eq('store_id', storeId)
    .gte('created_at', startIso)
    .order('created_at', { ascending: true })
    .limit(200);

  const groupOrders = (data || []).filter(
    (o) =>
      String(o.status || '').toLowerCase() !== 'cancelled' &&
      String(o.customer_name || '').includes(chatTitle)
  );

  const isWholesale = /សាមាជិកបោះដុំ|សមាជិកបោះដុំ|បោះដុំ|ដុំ|wholesale/i.test(chatTitle || '');
  const priceLabel = isWholesale ? 'តំលៃបោះដុំ' : 'តំលៃ';
  let paidQty = 0;
  let paidTotal = 0;
  let unpaidQty = 0;
  let unpaidTotal = 0;
  let totalQty = 0;
  let grandTotal = 0;

  const lines = groupOrders.map((o, idx) => {
    const firstItem = Array.isArray(o.items) && o.items[0] ? o.items[0] : {};
    const code = firstItem.sku || firstItem.name || 'ទំនិញ';
    const qtyVal = Math.max(1, Number(firstItem.quantity) || 1);
    const priceVal = Number(o.total_amount) || 0;
    const isPaid = ['paid', 'completed', 'delivered'].includes(String(o.status || '').toLowerCase());
    totalQty += qtyVal;
    grandTotal += priceVal;
    if (isPaid) {
      paidQty += qtyVal;
      paidTotal += priceVal;
    } else {
      unpaidQty += qtyVal;
      unpaidTotal += priceVal;
    }
    return `${idx + 1}. ${isPaid ? '✅' : '⏳'} Code ${code}${qtyVal > 1 ? ` (x${qtyVal})` : ''} ${priceLabel} ${priceVal}$`;
  });

  const fmt = (n) => n.toFixed(2).replace(/\.00$/, '');
  return [
    `📅 ថ្ងៃទី: ${todayKey}`,
    `ចំនួនទំនិញសរុបលក់បាន ${totalQty} ទំនិញ`,
    ...(lines.length ? lines : ['(មិនទាន់មានកុម្ម៉ង់ថ្ងៃនេះ)']),
    '',
    `✅ បង់លុយរួច (ចេញវ៉ាន់បាន)៖ ${paidQty} ទំនិញ | ${fmt(paidTotal)}$`,
    `⏳ មិនទាន់បង់ (កុំទាន់ចេញវ៉ាន់)៖ ${unpaidQty} ទំនិញ | ${fmt(unpaidTotal)}$`,
    `សរុប លក់ចេញ ${totalQty} ទំនិញ សរុប ជាលុយ ${fmt(grandTotal)}$`,
  ].join('\n');
}

async function fetchImageBase64(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1800) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.toString('base64');
  } catch {
    return null;
  }
}

async function analyzeWithGemini(text, photoBase64, products, botConfig) {
  if (!GEMINI_API_KEY) return { type: 'ignore' };
  const aiClient = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

  const productLines = products
    .slice(0, 50)
    .map((p) => {
      const vStr = Array.isArray(p.variants) && p.variants.length > 0
        ? ` | ស្តុកតាម Size/ពណ៌: [${p.variants.map((v) => `${v.size ? `Size ${v.size}` : ''}${v.color ? `/${v.color}` : ''}: ${Number(v.stock_qty) || 0}`).join(', ')}]`
        : '';
      return `- SKU: ${p.sku} | ${p.name} | តម្លៃរាយ: $${p.price || 0} | តម្លៃដុំ: $${p.wholesale_price || p.price || 0} | ស្តុកសរុប: ${p.stock_qty ?? 'N/A'}${vStr}`;
    })
    .join('\n');

  const nowPP = new Date(Date.now() + 7 * 3600 * 1000);
  const hourPP = nowPP.getUTCHours();
  const timeStrPP = nowPP.toISOString().slice(11, 16);
  const periodLabel =
    hourPP >= 5 && hourPP < 11
      ? 'ពេលព្រឹក'
      : hourPP >= 11 && hourPP < 14
      ? 'ពេលថ្ងៃត្រង់'
      : hourPP >= 14 && hourPP < 18
      ? 'ពេលរសៀល'
      : hourPP >= 18 && hourPP < 21
      ? 'ពេលល្ងាច'
      : 'ពេលយប់ជ្រៅ';

  const prompt = `អ្នកគឺជា "${botConfig.botName || 'Jeny'}" ជំនួយការហាង (ជាមនុស្សស្រីរួសរាយ រាក់ទាក់ ពូកែនិយាយលេង កំប្លែងស្រាលៗ គួរឱ្យស្រឡាញ់ ហៅខ្លួនឯងថា "អូន" និងហៅភ្ញៀវថា "បង" ជានិច្ច ហាមប្រើពាក្យ "ខ្ញុំ")។
⏰ ម៉ោងបច្ចុប្បន្ននៅភ្នំពេញ៖ ${timeStrPP} (${periodLabel}) — ត្រូវរាក់ទាក់តាមពេលវេលានេះ។
🗣️ ស្ទីលនិយាយភាសាខ្មែរបែបស្និទ្ធស្នាលធម្មជាតិ (Natural Spoken Khmer)៖ ត្រូវប្រើពាក្យនិយាយទន់ភ្លន់ ស្និទ្ធស្នាលដូចមនុស្សស្រីខ្មែរនិយាយផ្ទាល់មាត់ (ឧ. "ចា៎បង~", "ហិហិ", "អូហូ ឡូយម៉េសបង!", "ចាំអូនជួយមើលជូនណា") ជំនួសឱ្យពាក្យសរសេរផ្លូវការរឹងទទឹង (ហាម "សូមមេត្តា", "សូមជម្រាបជូន")។
មេរបស់អូនឈ្មោះ "${botConfig.ownerName || 'បង SNA'}" (Mr. SNA, @sengsoveasna) — បើមានអ្នកណាសួរថាមេរបស់អូនឈ្មោះអី ត្រូវឆ្លើយថា "មេអូនឈ្មោះ ${botConfig.ownerName || 'បង SNA'}"។ ពេលឃើញមេ (@sengsoveasna / Mr. SNA) ត្រូវគោរព និងអោនលំទោនបំផុត!
បញ្ជីទំនិញពិតរបស់ហាង៖
${productLines || '(គ្មាន)'}

ច្បាប់សំខាន់៖
- ពេលម៉ូយផ្ញើរូបទំនិញមក សូមប្រៀបធៀបរូបទំនិញរបស់ម៉ូយជាមួយរូបភាពគំរូខាងក្រោមដើម្បីរក SKU។
- បើមានព័ត៌មានកុម្ម៉ង់ (លេខទូរស័ព្ទ, Size, ទីតាំង, តម្លៃ) ត្រូវកំណត់ "type": "order" (ទោះអត់ស្គាល់ SKU ក៏ដោយ ដាក់ sku: null)។
- បើជា Slip វេរលុយ (ABA, ACLEDA, Wing, KHQR...) ត្រូវកំណត់ "type": "payment"។
- បើជាសំណួរ សួរសុខទុក្ខ ឬនិយាយលេង/កំប្លែងជាមួយ "${botConfig.botName || 'Jeny'}" ត្រូវកំណត់ "type": "question" ហើយឆ្លើយតបក្នុង reply_khmer បែបរាក់ទាក់ កំប្លែងស្រាលៗ ស្និទ្ធស្នាល និងធម្មជាតិ (បើភ្ញៀវអត់និយាយរឿងទំនិញទេ និយាយលេងទៅវិញធម្មតា មិនបាច់ទាញចូលរឿងអីវ៉ាន់ទេ)។
- បើសមាជិកប្រើពាក្យជេរប្រមាថ ពាក្យអសុរោះ ឈ្លោះប្រកែកគ្នា ឬផុសសារ/រូបភាពអំពីការផឹកស៊ី/គ្រឿងស្រវឹង/ស្រាបៀរ ឬរូបភាពស៊ីចស៊ី/អាសអាភាស/មិនសមរម្យក្នុងគ្រុប (លើកលែងរូបភាពទំនិញរបស់ហាង) ត្រូវកំណត់ "type": "profanity"។

ឆ្លើយតបជា JSON សុទ្ធ៖
{
  "type": "order" | "payment" | "question" | "profanity" | "ignore",
  "sku": "SKU ឬ null",
  "product_name": "ឈ្មោះទំនិញ ឬ null",
  "matched_price": 0, // តម្លៃលក់ដែលម៉ូយសរសេរផ្ទាល់ក្នុងសារប៉ុណ្ណោះ (បើម៉ូយអត់បានសរសេរតម្លៃលក់ទេ ត្រូវដាក់ 0 ដាច់ខាត ហាមយកតម្លៃពីបញ្ជីទំនិញមកដាក់)
  "phone": "លេខទូរស័ព្ទ ឬ null",
  "size": "ទំហំ ឬ null",
  "color": "ពណ៌ ឬ null",
  "qty": 1,
  "location": "ទីតាំង ឬ null",
  "amount": "ចំនួនលុយព្រមទាំងរូបិយប័ណ្ណ (ឧ. 100៛ ឬ $100) ឬ null — ប្រយ័ត្ន៖ បើជា ៛/KHR ហាមដាក់ $ ដាច់ខាត!",
  "amount_number": 0,
  "currency": "USD" | "KHR" | null,
  "reference": "លេខ Ref / Transaction ID ឬ null",
  "recipient_name": "ឈ្មោះអ្នកទទួល ឬ null",
  "transaction_date": "YYYY-MM-DD ឬ null",
  "transaction_time": "HH:mm ឬ null",
  "reply_khmer": "សារឆ្លើយតបជាភាសាខ្មែរ"
}
សារ៖ "${text || ''}"`;

  const contents = [];
  if (photoBase64) {
    const refProds = products.filter((p) => p.image_url).slice(0, 6);
    const refImgs = await Promise.all(refProds.map((p) => fetchImageBase64(p.image_url)));
    refProds.forEach((p, idx) => {
      if (refImgs[idx]) {
        contents.push({ text: `រូបគំរូ SKU: ${p.sku} (${p.name})` });
        contents.push({ inlineData: { mimeType: 'image/jpeg', data: refImgs[idx] } });
      }
    });
    contents.push({ text: 'រូបភាពដែលម៉ូយផ្ញើមក៖' });
    contents.push({ inlineData: { mimeType: 'image/jpeg', data: photoBase64 } });
  }
  contents.push({ text: prompt });

  const callWithTimeout = (model, ms) =>
    Promise.race([
      aiClient.models.generateContent({ model, contents }),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`${model} timeout`)), ms)),
    ]);

  try {
    const response = await callWithTimeout('gemini-3.5-flash', 5500);
    const raw = (response.text || '{}').trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    return JSON.parse(raw);
  } catch (e) {
    console.warn('Gemini 3.5-flash error/timeout:', e?.message || e);
    try {
      const response = await callWithTimeout('gemini-3.5-flash-lite', 2500);
      const raw = (response.text || '{}').trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      return JSON.parse(raw);
    } catch (e2) {
      console.warn('Gemini fallback error:', e2?.message || e2);
    }
  }

  if (photoBase64 || /order|កុម្ម៉ង់|ទិញ|តម្លៃ|ប៉ុន្មាន|សួរ|ជួយ|\?|\b0\d{8,9}\b/i.test(text || '')) {
    return {
      type: 'question',
      reply_khmer: `ចាសបង! អូនទទួលបានសារ/រូបភាពរបស់បងហើយ តើបងចង់កុម្ម៉ង់ម៉ូតណាដែរ? (សូមផ្ញើកូដទំនិញ លេខទូរស័ព្ទ និងទីតាំងមកអូនណា៎បង 😊)`,
    };
  }
  return { type: 'ignore' };
}

export async function GET() {
  return NextResponse.json({ ok: true, service: 'Jeny Telegram Webhook (Vercel 24/7)' });
}

export async function POST(request) {
  try {
    const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
    if (webhookSecret) {
      const incomingSecret = (request.headers.get('x-telegram-bot-api-secret-token') || '').trim();
      if (!incomingSecret || !timingSafeEqualStr(incomingSecret, webhookSecret)) {
        return NextResponse.json({ ok: false, error: 'Unauthorized webhook request' }, { status: 401 });
      }
    }

    const update = await request.json();
    const msg = update?.message;
    if (!msg || !BOT_TOKEN) return NextResponse.json({ ok: true });

    const chatId = msg.chat.id;
    const chatTitle = msg.chat.title || 'Private Chat';
    const text = msg.caption || msg.text || '';
    const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
    if (!text && !hasPhoto) return NextResponse.json({ ok: true });

    if (/^\/groupid\b/i.test(text.trim())) {
      await tgCall(BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: `🆔 លេខ Group ID នេះគឺ៖ \`${chatId}\``,
        reply_to_message_id: msg.message_id,
        parse_mode: 'Markdown',
      });
      return NextResponse.json({ ok: true });
    }

    const storeId = DEFAULT_STORE_ID;
    let botConfig = await getStoreConfig(storeId);
    if (/សាមាជិកបោះដុំ|សមាជិកបោះដុំ|បោះដុំ|ដុំ|wholesale/i.test(chatTitle)) {
      botConfig = { ...botConfig, prioritizeWholesale: true };
    }

    const bankGroupIds = new Set([
      ...DEFAULT_BANK_GROUP_IDS,
      ...String(botConfig.bankNotifyGroupId || '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean),
    ]);
    const isBankNotifyGroup = bankGroupIds.has(String(chatId));

    if (msg.from?.is_bot && msg.from?.username !== 'GroupAnonymousBot' && !isBankNotifyGroup) {
      return NextResponse.json({ ok: true });
    }

    if (isBankNotifyGroup) {
      const usdMatch = text.match(/(?:\$|USD\s*)([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:USD|\$)/i);
      const khrMatch = text.match(/(?:៛|KHR\s*)([\d,]+)|([\d,]+)\s*(?:KHR|៛|រៀល)/i);
      const refMatch = text.match(/(?:trx\.?\s*id|ref|reference|id)[:\s#]*([A-Z0-9-]{5,})/i);
      const parsedUsd = usdMatch ? parseFloat((usdMatch[1] || usdMatch[2] || '0').replace(/,/g, '')) : 0;
      const parsedKhr = khrMatch ? parseFloat((khrMatch[1] || khrMatch[2] || '0').replace(/,/g, '')) : 0;
      const parsedAmt = parsedUsd > 0 ? parsedUsd : parsedKhr > 0 ? parsedKhr / 4100 : 0;
      const parsedRef = refMatch ? refMatch[1].trim() : null;
      if (parsedAmt > 0 || parsedRef) {
        bankAlertsCache.push({ storeId, amount: parsedAmt, reference: parsedRef, dateKey: toPhnomPenhDateKey(new Date()) });
        if (bankAlertsCache.length > 200) bankAlertsCache.shift();
      }
      return NextResponse.json({ ok: true });
    }

    // Only run Orders, Slips, or explicit Jeny mentions (/commands); stay silent on casual chat unless called by name
    const botNameEsc = String(botConfig.botName || 'Jeny').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const calledJeny = new RegExp(`(?:\\bjeny\\b|ជេនី|ជេននី|\\b${botNameEsc}\\b|^[!/])`, 'i').test(String(text || '').trim());
    const looksLikeOrderOrAction =
      hasPhoto ||
      /\b0\d{7,9}\b|\bsize\s*\d+|\bcod\b|#\d+|cancel|បោះបង់|ប្ដូរ|កែ/i.test(text || '');
    if (!calledJeny && !looksLikeOrderOrAction) return NextResponse.json({ ok: true });

    if (await isGroupAdmin(BOT_TOKEN, chatId, msg)) {
      if (!hasAdminCommandSignal(text, msg) && !looksLikeOrderOrAction) return NextResponse.json({ ok: true });
    }

    if (/^\/(report|summary)\b/i.test(text.trim())) {
      const reportText = await buildGroupReport(storeId, chatId, chatTitle);
      await tgCall(BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: `📊 **របាយការណ៍ប្រចាំគ្រុប "${chatTitle}"**\n\n${reportText}`,
        reply_to_message_id: msg.message_id,
        parse_mode: 'Markdown',
      });
      return NextResponse.json({ ok: true });
    }

    if (!hasPhoto && /^(hi|hello|hey|សួស្តី|ជំរាបសួរ)[!?. ]*$/i.test(text.trim())) {
      await tgCall(BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: botConfig.greetingReply,
        reply_to_message_id: msg.message_id,
      });
      return NextResponse.json({ ok: true });
    }

    const [products, photoBase64] = await Promise.all([
      getProducts(storeId),
      hasPhoto ? getTelegramFileBase64(BOT_TOKEN, msg.photo[msg.photo.length - 1].file_id) : Promise.resolve(null),
    ]);
    const result = await analyzeWithGemini(text, photoBase64, products, botConfig);

    if (result.type === 'order') {
      const todayKey = toPhnomPenhDateKey(new Date());
      const normPhone = String(result.phone || '').replace(/\D/g, '');
      const isConfirmedDup = /បញ្ជាក់|ពិតមែន|យកទៀត|ទិញទៀត|confirm|yes/i.test(text || '');
      if (!isConfirmedDup && supabase && normPhone) {
        const startIso = new Date(`${todayKey}T00:00:00+07:00`).toISOString();
        const { data: todayOrders } = await supabase
          .from('orders')
          .select('order_id, phone, status')
          .eq('store_id', storeId)
          .gte('created_at', startIso)
          .neq('status', 'Cancelled')
          .limit(100);
        const dup = (todayOrders || []).find((o) => String(o.phone || '').replace(/\D/g, '') === normPhone);
        if (dup) {
          await tgCall(BOT_TOKEN, 'sendMessage', {
            chat_id: chatId,
            text: `⚠️ ការកុម្ម៉ង់របស់បងជាន់គ្នាហើយ (លេខទូរស័ព្ទនេះបានកុម្ម៉ង់រួចហើយថ្ងៃនេះ)។\nតើបងពិតជាចង់ទិញពិតមែនទេ? (បើចង់ទិញបន្ថែម សូមឆ្លើយថា "បញ្ជាក់")`,
            reply_to_message_id: msg.message_id,
          });
          return NextResponse.json({ ok: true });
        }
      }

      const matchedProd = result.sku ? products.find((p) => p.sku?.toLowerCase() === String(result.sku).toLowerCase()) : null;
      const qty = Math.max(1, Number(result.qty) || 1);
      const wholesaleUnit = Number(matchedProd?.wholesale_price || matchedProd?.price || 0);
      const explicitPriceMatch = String(text || '').match(
        /(?:\$|USD\s*)(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:\$|USD|ដុល្លារ?)|(?:តម្លៃ|លក់|cod)\s*[:៖]?\s*\$?\s*(\d+(?:\.\d{1,2})?)/i
      );
      const parsedTextUsd = explicitPriceMatch
        ? parseFloat(explicitPriceMatch[1] || explicitPriceMatch[2] || explicitPriceMatch[3] || '0')
        : 0;
      const statedUnit = Number(result.matched_price) || parsedTextUsd || 0;
      const hasStatedPrice = statedUnit > 0;
      const unitPrice = botConfig.prioritizeWholesale
        ? (wholesaleUnit > 0 ? wholesaleUnit : statedUnit)
        : (hasStatedPrice ? statedUnit : Number(matchedProd?.price || 0));
      const totalPrice = unitPrice * qty;
      const codPrice = hasStatedPrice ? statedUnit * qty : (botConfig.prioritizeWholesale ? 0 : totalPrice);
      let supaDailyCount = 0;
      if (supabase) {
        try {
          const startIso = new Date(`${todayKey}T00:00:00+07:00`).toISOString();
          const { count } = await supabase
            .from('orders')
            .select('id', { count: 'exact', head: true })
            .eq('store_id', storeId)
            .like('order_id', `TG-${Math.abs(chatId)}-%`)
            .gte('created_at', startIso);
          supaDailyCount = Number(count || 0);
        } catch {}
      }
      const nextNum = supaDailyCount + 1;
      const orderId = `TG-${Math.abs(chatId)}-${nextNum}-${Date.now().toString().slice(-4)}`;

      if (supabase) {
        await supabase.from('orders').insert([{
          order_id: orderId,
          store_id: storeId,
          customer_name: `${chatTitle} (#${nextNum})`,
          phone: result.phone || '',
          address: result.location || '',
          total_amount: totalPrice,
          payment_method: 'TELEGRAM_GROUP',
          status: 'Pending',
          order_type: 'telegram',
          note: hasStatedPrice ? `COD: $${codPrice}` : (botConfig.prioritizeWholesale ? 'COD: NONE' : ''),
          items: [{ id: matchedProd?.id, sku: result.sku, name: result.product_name || matchedProd?.name || 'ទំនិញ', quantity: qty, price: unitPrice }],
          created_at: new Date().toISOString(),
        }]);
      }

      const codFmt = codPrice.toFixed(2).replace(/\.00$/, '');
      const wholesaleFmt = totalPrice.toFixed(2).replace(/\.00$/, '');
      const reply = botConfig.prioritizeWholesale
        ? `⏳ កត់ត្រាកុម្ម៉ង់ **#${nextNum}** រួចរាល់${hasStatedPrice ? ` (តម្លៃលើកញ្ចប់ **$${codFmt}**)` : ''}។\n💰 សូមបងវេរថ្លៃបោះដុំ **$${wholesaleFmt}** មកជាមុន ដើម្បីហាងរៀបចំទំនិញជូនចាស!`
        : `✅ ទទួលបានការកុម្ម៉ង់ **#${nextNum}** រួចរាល់! សរុប **$${wholesaleFmt}**`;

      await tgCall(BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: reply,
        reply_to_message_id: msg.message_id,
        parse_mode: 'Markdown',
      });
    } else if (result.type === 'payment') {
      const todayKey = toPhnomPenhDateKey(new Date());
      const refRaw = result.reference ? String(result.reference).trim() : '';
      const isDuplicate = Boolean(refRaw && usedSlipsCache.has(`${storeId}:${refRaw.toLowerCase()}`));
      if (refRaw && !isDuplicate) usedSlipsCache.add(`${storeId}:${refRaw.toLowerCase()}`);

      const rawAmtStr = String(result.amount || '');
      const isKHR = String(result.currency || '').toUpperCase() === 'KHR' || rawAmtStr.includes('៛') || /khr|រៀល/i.test(rawAmtStr);
      const rawNum = Number(result.amount_number) || parseFloat(rawAmtStr.replace(/[^0-9.]/g, '')) || 0;
      const slipAmt = isKHR ? rawNum / 4100 : rawNum;

      const bankMatched = bankAlertsCache.find(
        (b) => (refRaw && b.reference?.toLowerCase() === refRaw.toLowerCase()) || (slipAmt > 0 && b.dateKey === todayKey && Math.abs(b.amount - slipAmt) < 0.01)
      );

      let reply = isDuplicate ? `🚨 **ប្រយ័ត្ន៖ Slip ស្ទួន!**\n` : `💳 **ទទួលបានវិក្កយបត្របង់ប្រាក់!**\n`;
      if (result.amount) reply += isKHR ? `💰 ចំនួន៖ ${rawNum.toLocaleString()}៛ (≈ $${slipAmt.toFixed(2)})\n` : `💰 ចំនួន៖ ${result.amount}\n`;
      if (result.recipient_name) reply += `🏦 អ្នកទទួល៖ ${result.recipient_name}\n`;
      if (refRaw) reply += `🔖 Ref៖ \`${refRaw}\`\n`;
      if (bankMatched) reply += `✅ **ផ្ទៀងផ្ទាត់៖** ឃើញលុយចូលក្នុងគ្រុបធនាគាររួចហើយ!\n`;

      let matchedOrderIds = [];
      if (!isDuplicate && supabase && slipAmt > 0) {
        const { data: unpaid } = await supabase
          .from('orders')
          .select('order_id, total_amount')
          .eq('store_id', storeId)
          .eq('status', 'Pending')
          .ilike('customer_name', `%${chatTitle}%`)
          .order('created_at', { ascending: false })
          .limit(10);
        const matchOne = (unpaid || []).find((o) => Math.abs(Number(o.total_amount) - slipAmt) < 0.05);
        if (matchOne) {
          matchedOrderIds = [matchOne.order_id];
          await supabase.from('orders').update({ status: 'Paid' }).eq('order_id', matchOne.order_id);
          reply += `✅ **បង់រួច (ត្រៀមរៀបចំវ៉ាន់)** — Approve លើ Website រួចរាល់!\n`;
        }
      }

      if (supabase) {
        try {
          let imageUrl = '';
          if (photoBase64) {
            const filePath = `telegram-slips/${storeId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
            const imgBuf = Buffer.from(photoBase64, 'base64');
            const { error: upErr } = await supabase.storage
              .from('products')
              .upload(filePath, imgBuf, { contentType: 'image/jpeg', upsert: false });
            if (!upErr) {
              const { data: pub } = supabase.storage.from('products').getPublicUrl(filePath);
              imageUrl = pub?.publicUrl || '';
            }
          }
          const { data: storeRow } = await supabase
            .from('stores')
            .select('settings')
            .eq('id', storeId)
            .maybeSingle();
          const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
          const prevSlips = Array.isArray(curSettings.telegram_slips) ? curSettings.telegram_slips : [];
          const newSlip = {
            id: `SLIP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            store_id: storeId,
            chat_id: String(chatId || ''),
            group_name: chatTitle || 'Telegram Group',
            sender_name: msg.from?.first_name || 'Customer',
            image_url: imageUrl,
            reference: refRaw || '',
            amount: result.amount || (slipAmt > 0 ? `$${slipAmt.toFixed(2)}` : ''),
            amount_usd: Number(slipAmt.toFixed(2)),
            currency: isKHR ? 'KHR' : 'USD',
            recipient_name: result.recipient_name || '',
            transaction_date: result.transaction_date || todayKey,
            transaction_time: result.transaction_time || '',
            bank_matched: Boolean(bankMatched),
            is_duplicate: Boolean(isDuplicate),
            matched_order_ids: matchedOrderIds,
            status: isDuplicate ? 'duplicate' : matchedOrderIds.length > 0 || bankMatched ? 'verified' : 'pending',
            created_at: new Date().toISOString(),
          };
          const nextSlips = [newSlip, ...prevSlips].slice(0, 200);
          await supabase
            .from('stores')
            .update({ settings: { ...curSettings, telegram_slips: nextSlips }, updated_at: new Date().toISOString() })
            .eq('id', storeId);
        } catch {}
      }

      await tgCall(BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: reply,
        reply_to_message_id: msg.message_id,
        parse_mode: 'Markdown',
      });
    } else if (result.type === 'profanity') {
      await tgCall(BOT_TOKEN, 'deleteMessage', {
        chat_id: chatId,
        message_id: msg.message_id,
      }).catch(() => {});
      const senderName = msg.from?.first_name || 'បង';
      await tgCall(BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: `🙏 សូមអធ្យាស្រ័យបង **${senderName}**! អូន ${botConfig.botName || 'Jeny'} សុំអនុញ្ញាតលុបសារ/រូបភាពមិញនេះចេញសិនណា ដើម្បីរក្សាភាពថ្លៃថ្នូរ និងបរិយាកាសលក់ដូរល្អក្នុងគ្រុបយើង (ហាមផុសពាក្យមិនសមរម្យ រឿងផឹកស៊ី ឬរូបភាពស៊ីចស៊ី)។ អរគុណបងៗចាស! 💐`,
        parse_mode: 'Markdown',
      });
    } else if (result.type === 'question') {
      await tgCall(BOT_TOKEN, 'sendMessage', {
        chat_id: chatId,
        text: result.reply_khmer || botConfig.greetingReply,
        reply_to_message_id: msg.message_id,
      });

      const asksPhotoOrSku = /រូប|photo|pic|image|កូដ|sku|[a-z]{1,4}-\d{2,4}/i.test(text || '');
      if (asksPhotoOrSku) {
        const candidateSkus = new Set([
          ...(result.sku ? [result.sku] : []),
        ]);
        const textLower = String(text || '').toLowerCase();
        for (const p of products) {
          if (p.sku && textLower.includes(p.sku.toLowerCase())) candidateSkus.add(p.sku);
        }
        for (const sku of Array.from(candidateSkus).slice(0, 2)) {
          const prod = products.find((p) => p.sku && p.sku.toLowerCase() === String(sku).toLowerCase());
          if (prod && prod.image_url) {
            const displayPrice = botConfig.prioritizeWholesale
              ? prod.wholesale_price ?? prod.price ?? 0
              : prod.price ?? 0;
            const cap = `📦 ${prod.name} (${prod.sku})\n💵 តម្លៃ៖ $${displayPrice}${prod.size ? `\n👟 Size៖ ${prod.size}` : ''}`;
            await tgCall(BOT_TOKEN, 'sendPhoto', {
              chat_id: chatId,
              photo: prod.image_url,
              caption: cap,
              reply_to_message_id: msg.message_id,
            });
          }
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return NextResponse.json({ ok: true });
  }
}
