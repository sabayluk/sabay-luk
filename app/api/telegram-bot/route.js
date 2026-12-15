import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const STORE_ID = process.env.STORE_ID || 'store_default_sabayluk';

// Warm-instance caches (persisted across warm Vercel invocations)
let cachedProducts = [];
let lastProductFetch = 0;
const imageBase64Cache = new Map();
const lastPhotoByChat = new Map();

function getClients() {
  const token = (process.env.TELEGRAM_BOT_TOKEN || process.env.NEXT_PUBLIC_TELEGRAM_BOT_TOKEN || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const ai = geminiKey ? new GoogleGenAI({ apiKey: geminiKey }) : null;
  const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
  return { token, ai, supabase };
}

function loadStorePolicy() {
  try {
    const policyPath = path.join(process.cwd(), 'telegram-bot', 'store-policy.txt');
    if (fs.existsSync(policyPath)) {
      return fs.readFileSync(policyPath, 'utf8').trim();
    }
  } catch {
    // Ignore if not bundled
  }
  return '';
}

async function tgCall(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({ ok: false }));
}

async function getFileBase64(token, fileId) {
  const info = await tgCall(token, 'getFile', { file_id: fileId });
  if (!info?.ok || !info?.result?.file_path) return null;
  const fileUrl = `https://api.telegram.org/file/bot${token}/${info.result.file_path}`;
  const res = await fetch(fileUrl);
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.toString('base64');
}

async function urlToBase64(url) {
  if (!url) return null;
  if (imageBase64Cache.has(url)) return imageBase64Cache.get(url);
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const b64 = buf.toString('base64');
    imageBase64Cache.set(url, b64);
    return b64;
  } catch {
    return null;
  }
}

function isLikelyQuestionOrGreeting(text = '') {
  if (!text) return false;
  return /[?？]|jeny|ជេនី|អូន|សួរ|តម្លៃ|ប៉ុន្មាន|ស្តុក|ម៉ូត|ទំនិញ|កុម្ម៉ង់|ដឹក|ផ្ញើ|មានអត់|នៅអត់|ជួយ|សួស្តី|ជំរាបសួរ|របាយការណ៍|សរុប|លក់|ចំណូល|ប្រចាំថ្ងៃ|ប្រចាំខែ|ថ្ងៃនេះ|ខែនេះ|\b(hi|hello|hey|price|stock|how much|order|report|summary|sales|today|month)\b/i.test(
    text
  );
}

function toPhnomPenhDateKey(isoOrDate) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

async function fetchStoreProducts(supabase) {
  if (!supabase) return [];
  const now = Date.now();
  if (cachedProducts.length > 0 && now - lastProductFetch < 5 * 60 * 1000) {
    return cachedProducts;
  }

  try {
    let { data, error } = await supabase
      .from('products')
      .select('id, name, sku, price, wholesale_price, stock_qty, size, color, image_url')
      .eq('store_id', STORE_ID)
      .eq('is_active', true)
      .limit(200);

    if (error || !data || data.length === 0) {
      const fallback = await supabase
        .from('products')
        .select('id, name, sku, price, wholesale_price, stock_qty, size, color, image_url')
        .limit(200);
      data = fallback.data || [];
    }

    await Promise.all(
      data.map(async (p) => {
        if (p.image_url) {
          p._base64 = await urlToBase64(p.image_url);
        }
      })
    );

    cachedProducts = data;
    lastProductFetch = now;
    return data;
  } catch {
    return cachedProducts;
  }
}

async function buildSalesSummary(supabase, chatTitle) {
  const todayKey = toPhnomPenhDateKey(new Date());
  const monthKey = todayKey.slice(0, 7);

  let supaOrders = [];
  let supaOk = false;
  if (supabase) {
    try {
      const monthStartIso = new Date(`${monthKey}-01T00:00:00+07:00`).toISOString();
      let { data, error } = await supabase
        .from('orders')
        .select('id, order_id, customer_name, total_amount, status, order_type, payment_method, items, created_at, store_id')
        .eq('store_id', STORE_ID)
        .gte('created_at', monthStartIso)
        .order('created_at', { ascending: false })
        .limit(500);

      if (error) {
        const fallback = await supabase
          .from('orders')
          .select('id, order_id, customer_name, total_amount, status, order_type, payment_method, items, created_at')
          .gte('created_at', monthStartIso)
          .order('created_at', { ascending: false })
          .limit(500);
        data = fallback.data;
        error = fallback.error;
      }

      if (!error && Array.isArray(data)) {
        supaOrders = data.filter((o) => String(o.status || '').toLowerCase() !== 'cancelled');
        supaOk = true;
      }
    } catch {
      // Ignore
    }
  }

  const monthOrders = supaOrders
    .map((o) => ({
      orderId: o.order_id || `supa-${o.id}`,
      amount: Number(o.total_amount) || 0,
      status: o.status || 'Pending',
      source: o.order_type || o.payment_method || 'web',
      dateKey: toPhnomPenhDateKey(o.created_at),
      customer: o.customer_name || '',
    }))
    .filter((o) => o.dateKey && o.dateKey.startsWith(monthKey));

  const todayOrders = monthOrders.filter((o) => o.dateKey === todayKey);
  const groupTodayOrders = todayOrders.filter((o) =>
    String(o.customer || '').toLowerCase().includes(String(chatTitle || '').toLowerCase())
  );
  const groupMonthOrders = monthOrders.filter((o) =>
    String(o.customer || '').toLowerCase().includes(String(chatTitle || '').toLowerCase())
  );

  const sumAmount = (arr) => arr.reduce((s, o) => s + (Number(o.amount) || 0), 0);

  const bySourceToday = {};
  for (const o of todayOrders) {
    const src = String(o.source || 'other').toLowerCase();
    if (!bySourceToday[src]) bySourceToday[src] = { count: 0, total: 0 };
    bySourceToday[src].count += 1;
    bySourceToday[src].total += o.amount;
  }
  const sourceLinesToday = Object.entries(bySourceToday)
    .map(([src, v]) => `  • ${src}: ${v.count} កុម្ម៉ង់ ($${v.total.toFixed(2)})`)
    .join('\n');

  return [
    `📅 កាលបរិច្ឆេទថ្ងៃនេះ (ម៉ោងកម្ពុជា): ${todayKey} | ខែនេះ: ${monthKey}`,
    `💬 ទិន្នន័យក្នុងគ្រុប Telegram នេះ ("${chatTitle}"):`,
    `  - ថ្ងៃនេះ (${todayKey}): ${groupTodayOrders.length} កុម្ម៉ង់ | សរុប $${sumAmount(groupTodayOrders).toFixed(2)}`,
    `  - ប្រចាំខែនេះ (${monthKey}): ${groupMonthOrders.length} កុម្ម៉ង់ | សរុប $${sumAmount(groupMonthOrders).toFixed(2)}`,
    `🏪 ទិន្នន័យសរុបហាងទាំងមូល (${supaOk ? 'Supabase' : 'Unavailable'}):`,
    `  - ថ្ងៃនេះ (${todayKey}): ${todayOrders.length} កុម្ម៉ង់ | ចំណូលសរុប $${sumAmount(todayOrders).toFixed(2)}`,
    sourceLinesToday ? `  - បំបែកតាមប្រភពថ្ងៃនេះ:\n${sourceLinesToday}` : '',
    `  - ប្រចាំខែនេះ (${monthKey}): ${monthOrders.length} កុម្ម៉ង់ | ចំណូលសរុប $${sumAmount(monthOrders).toFixed(2)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function saveOrderToSupabase(supabase, orderPayload) {
  if (!supabase) return { ok: false, reason: 'No Supabase client' };
  const payload = { ...orderPayload };

  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await supabase
      .from('orders')
      .insert([payload])
      .select('id, order_id')
      .maybeSingle();

    if (!error) return { ok: true, data };

    const match = error.message?.match(/Could not find the '([^']+)' column/);
    if (match && match[1]) {
      delete payload[match[1]];
      continue;
    }
    return { ok: false, reason: error.message };
  }
  return { ok: false, reason: 'Exceeded column fallback retries' };
}

async function analyzeWithGemini(ai, text, photoBase64 = null, products = [], voiceData = null, salesSummary = '') {
  const contents = [];

  if (photoBase64 && products.length > 0) {
    contents.push({
      text: 'ខាងក្រោមនេះជារូបភាពគំរូ និងព័ត៌មានទំនិញពិតនៅលើវេបសាយ Sabay Luk សម្រាប់ប្រៀបធៀប៖',
    });

    for (const p of products) {
      const label = `SKU: ${p.sku || 'N/A'} | ឈ្មោះ: ${p.name} | តម្លៃរាយ: $${p.price ?? 0} | តម្លៃបោះដុំ: $${p.wholesale_price ?? p.price ?? 0} | Size: ${p.size || 'N/A'} | ស្តុក: ${p.stock_qty ?? 'N/A'}`;
      contents.push({ text: label });
      if (p._base64) {
        contents.push({
          inlineData: { mimeType: 'image/jpeg', data: p._base64 },
        });
      }
    }
  }

  const catalogText = products
    .map(
      (p) =>
        `- SKU: ${p.sku || 'N/A'} | ${p.name} | តម្លៃរាយ: $${p.price ?? 0} | តម្លៃបោះដុំ: $${p.wholesale_price ?? p.price ?? 0} | Size: ${p.size || 'N/A'} | ស្តុក: ${p.stock_qty ?? 'N/A'}`
    )
    .join('\n');

  const storePolicy = loadStorePolicy();

  const prompt = `
អ្នកគឺជាជំនួយការ AI ឈ្មោះ "Jeny" (ជាមនុស្សស្រី និយាយសុភាពរួសរាយ ប្រើពាក្យ "ចាស") ប្រចាំហាងក្នុង Telegram Group។
**ច្បាប់សព្វនាមសំខាន់បំផុត៖ ហាមប្រើពាក្យ "ខ្ញុំ" ដាច់ខាត! រាល់ពេល Jeny និយាយជាមួយគេ ត្រូវហៅខ្លួនឯងថា "អូន" ជានិច្ច ហើយហៅអតិថិជនថា "បង"។**
ម្ចាស់ហាង (មេរបស់អូន) ឈ្មោះ **"បង SNA"**។ បើមានអ្នកណាសួរថាមេរបស់អូនឈ្មោះអី ត្រូវឆ្លើយថា **"មេអូនឈ្មោះ បង SNA"**។
បើមានអ្នកណាសួរថាអូនឈ្មោះអី ឬសួរសុខទុក្ខ ត្រូវឆ្លើយថា៖ **"ចាសបង! អូនឈ្មោះ Jeny ជាជំនួយការប្រចាំហាង តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?"**

គោលការណ៍ និងព័ត៌មានហាង (សៀវភៅគោលការណ៍ហាង)៖
${storePolicy || '(មិនទាន់មានគោលការណ៍)'}

បញ្ជីទំនិញពិតនៅលើវេបសាយ៖
${catalogText || '(មិនទាន់មានបញ្ជីទំនិញ)'}

ទិន្នន័យការលក់ និងការកុម្ម៉ង់ជាក់ស្ដែង (ប្រចាំថ្ងៃ និងប្រចាំខែ)៖
${salesSummary || '(មិនទាន់មានទិន្នន័យ)'}

ច្បាប់សំខាន់បំផុត៖
- បើមានគេសួររករបាយការណ៍លក់ប្រចាំថ្ងៃ ប្រចាំខែ ចំនួនកុម្ម៉ង់ក្នុងគ្រុបនេះ ឬសរុបចំណូល/ការលក់៖ អូន **អាចមើល និងបូកសរុបបានដោយផ្ទាល់** ដោយប្រើ "ទិន្នន័យការលក់ និងការកុម្ម៉ង់ជាក់ស្ដែង" ខាងលើ! សូមសរសេររបាយការណ៍ឱ្យច្បាស់លាស់ (ដាក់ចំនួនកុម្ម៉ង់ និងទឹកប្រាក់សរុបទាំងក្នុងគ្រុបនេះ និងសរុបហាងទាំងមូលបើមាន) ហើយហាមស្មានតួលេខខុសពីទិន្នន័យពិត។
- សរសេរជាភាសាខ្មែរសុទ្ធ (ហាមប្រើអក្សរភាសាផ្សេង ដូចជាវៀតណាម)។
- ពេលម៉ូយផ្ញើរូបទំនិញមក សូមប្រៀបធៀបរូបទំនិញរបស់ម៉ូយជាមួយរូបភាពគំរូខាងលើ។
- **ហាមស្មាន SKU ផ្ដេសផ្ដាស!** បើរូបភាពមិនត្រូវនឹងម៉ូតណាមួយក្នុងបញ្ជី ឬអូនមិនស្គាល់រូបនោះទេ៖
  - បើមានព័ត៌មានកុម្ម៉ង់ (លេខទូរស័ព្ទ, Size, ទីតាំង) ត្រូវតែកំណត់ type ជា "order" ដដែល (ដោយដាក់ sku និង product_name ជា null)។
  - **សំខាន់៖** លុះត្រាតែសារនេះ **មានរូបភាពភ្ជាប់មកជាមួយ** ហើយអូនអត់ស្គាល់រូបនោះ ទើបឆ្លើយក្នុង reply_khmer ថា៖ **"រូបនេះអូនអត់ស្គាល់ទេ សូមចាំបន្តិច អូនប្រាប់មេអូនសិន។"**។
  - **បើជាសារអក្សរសុទ្ធ (គ្មានរូបភាព)** ហាមនិយាយថា "រូបនេះអូនអត់ស្គាល់ទេ" ដាច់ខាត! ត្រូវឆ្លើយតបតាមសំណួរអក្សររបស់គេដោយផ្ទាល់។

សូមវិភាគសារ និងរូបភាពរបស់ម៉ូយខាងក្រោម ហើយឆ្លើយជា JSON តែប៉ុណ្ណោះ (កុំដាក់ markdown \`\`\`json)។

ប្រភេទ (type)៖
1. "order" : ពេលម៉ូយទម្លាក់ការកុម្ម៉ង់ (មានលេខទូរស័ព្ទ, Size, ឬទីតាំង) — ទោះស្គាល់ឬមិនស្គាល់ម៉ូតក្នុងវេបសាយក៏ដោយ!
2. "payment" : ពេលម៉ូយទម្លាក់រូបវិក្កយបត្រវេរលុយ (ABA, ACLEDA, Wing, KHQR...)
3. "question" : ពេលម៉ូយសួរសំណួរអំពីទំនិញ តម្លៃ ស្តុក ការដឹកជញ្ជូន ផ្ញើរូបសួររកម៉ូត ឬសួរ/និយាយជាមួយ Jeny (ឧ. "Hi", "សួស្តី", "នៅអត់", "មានអត់", "ប៉ុន្មាន", "មេឈ្មោះអី", ឬសារដែលមានសញ្ញាសួរ ?) — **សំខាន់៖ កុំឱ្យ Jeny នៅស្ងាត់ពេលមានគេសួរ! បើមិនប្រាកដថាជាការជជែកគ្នាឯងទេ សូមជ្រើស "question" ហើយឆ្លើយតបដោយសុភាពជានិច្ច។**
4. "ignore" : លុះត្រាតែជាសារជជែកគ្នាឯងច្បាស់លាស់ដែលមិនពាក់ព័ន្ធនឹងហាង/Jeny ឬជា Sticker/លេខរៀងទទេៗ

ទម្រង់ JSON៖
{
  "type": "order" | "payment" | "question" | "ignore",
  "sku": "កូដ SKU ដែលត្រូវនឹងរូបភាព ឬ null",
  "product_name": "ឈ្មោះទំនិញ ឬ null",
  "matched_price": 0,
  "phone": "លេខទូរស័ព្ទ ឬ null",
  "size": "ទំហំ ឬ null",
  "location": "ទីតាំង/ខេត្ត ឬ null",
  "amount": "ចំនួនទឹកប្រាក់បើជា payment ឬ null",
  "reference": "លេខ Ref បើជា payment ឬ null",
  "missing_info": ["បញ្ជីព័ត៌មានដែលខ្វះ"],
  "send_product_skus": ["បញ្ជី SKU (យ៉ាងច្រើន 4) បើម៉ូយសុំមើលរូបភាពទំនិញ ឬសួរថាមានម៉ូតអីខ្លះ"],
  "reply_khmer": "សារឆ្លើយតបខ្លីៗជាភាសាខ្មែរសម្រាប់ប្រាប់ម៉ូយ"
}

សារ/Caption របស់ម៉ូយ៖ "${text || ''}"
`;

  contents.push({ text: prompt });
  if (photoBase64) {
    contents.push({ text: 'នេះជារូបភាពដែលម៉ូយទើបផ្ញើមក៖' });
    contents.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: photoBase64,
      },
    });
  }
  if (voiceData) {
    contents.push({ text: 'នេះជាសារសំឡេង (Voice) ដែលម៉ូយទើបផ្ញើមក សូមស្ដាប់ និងយល់អត្ថន័យជាភាសាខ្មែរ៖' });
    contents.push({
      inlineData: {
        mimeType: voiceData.mimeType,
        data: voiceData.base64,
      },
    });
  }

  let response;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents,
      });
      break;
    } catch (err) {
      const msg = err?.message || '';
      if (attempt < 3 && (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429'))) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
        continue;
      }
      throw err;
    }
  }

  const rawText = (response?.text || '').trim();
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  const raw = (jsonMatch ? jsonMatch[0] : rawText).replace(/^```json\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(raw);
}

export async function GET() {
  return NextResponse.json({ ok: true, bot: 'Jeny', mode: 'vercel-webhook' });
}

export async function POST(request) {
  const { token, ai, supabase } = getClients();
  if (!token || !ai) {
    return NextResponse.json({ ok: false, error: 'Missing TELEGRAM_BOT_TOKEN or GEMINI_API_KEY' }, { status: 500 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  const msg = update?.message;
  if (!msg) return NextResponse.json({ ok: true });
  if (msg.from?.is_bot && msg.from?.username !== 'GroupAnonymousBot') {
    return NextResponse.json({ ok: true });
  }

  const chatId = msg.chat.id;
  const chatTitle = msg.chat.title || 'Private Chat';
  const text = msg.caption || msg.text || '';
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const hasVoice = Boolean(msg.voice || msg.audio);

  if (!text && !hasPhoto && !hasVoice) {
    return NextResponse.json({ ok: true });
  }

  const shouldSignalImmediately = hasPhoto || hasVoice || isLikelyQuestionOrGreeting(text);
  if (shouldSignalImmediately) {
    tgCall(token, 'setMessageReaction', {
      chat_id: chatId,
      message_id: msg.message_id,
      reaction: [{ type: 'emoji', emoji: '👀' }],
    }).catch(() => {});
  }
  tgCall(token, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});

  try {
    let photoBase64 = null;
    let voiceData = null;

    if (hasPhoto) {
      const largestPhoto = msg.photo[msg.photo.length - 1];
      photoBase64 = await getFileBase64(token, largestPhoto.file_id);
      if (photoBase64) {
        lastPhotoByChat.set(chatId, { base64: photoBase64, time: Date.now() });
      }
    } else if (text) {
      const isAskingAboutPhoto = /មួយនេះ|រូបនេះ|នេះវិញ|this one|photo/i.test(text);
      if (msg.reply_to_message?.photo?.length) {
        const repliedPhoto = msg.reply_to_message.photo[msg.reply_to_message.photo.length - 1];
        photoBase64 = await getFileBase64(token, repliedPhoto.file_id);
      } else if (isAskingAboutPhoto) {
        const recent = lastPhotoByChat.get(chatId);
        if (recent && Date.now() - recent.time < 2 * 60 * 1000) {
          photoBase64 = recent.base64;
        }
      }
    }

    if (hasVoice) {
      const voiceObj = msg.voice || msg.audio;
      const voiceBase64 = await getFileBase64(token, voiceObj.file_id);
      if (voiceBase64) {
        voiceData = {
          base64: voiceBase64,
          mimeType: voiceObj.mime_type || 'audio/ogg',
        };
      }
      if (msg.reply_to_message?.photo?.length && !photoBase64) {
        const repliedPhoto = msg.reply_to_message.photo[msg.reply_to_message.photo.length - 1];
        photoBase64 = await getFileBase64(token, repliedPhoto.file_id);
      }
    }

    const [products, salesSummary] = await Promise.all([
      fetchStoreProducts(supabase),
      buildSalesSummary(supabase, chatTitle),
    ]);
    const result = await analyzeWithGemini(ai, text, photoBase64, products, voiceData, salesSummary);

    if (result.type === 'ignore') {
      return NextResponse.json({ ok: true });
    }

    if (result.type === 'order') {
      const orderId = `TG-${Math.abs(chatId)}-${Date.now().toString().slice(-6)}`;
      const price = Number(result.matched_price) || 0;
      const productName = result.sku
        ? `${result.product_name || 'ទំនិញ'} (${result.sku})`
        : result.product_name || 'ទំនិញពី Telegram';

      const supaRes = await saveOrderToSupabase(supabase, {
        order_id: orderId,
        store_id: STORE_ID,
        customer_name: `${chatTitle} (${msg.from?.first_name || 'Customer'})`,
        phone: result.phone || '',
        phone_number: result.phone || '',
        address: result.location || '',
        delivery_address: result.location || '',
        total_amount: price,
        subtotal: price,
        discount: 0,
        payment_method: 'TELEGRAM_GROUP',
        status: 'Pending',
        order_type: 'telegram',
        items: [
          {
            name: productName,
            sku: result.sku || '',
            size: result.size || '',
            qty: 1,
            price,
          },
        ],
        created_at: new Date().toISOString(),
      });

      let reply = `✅ ទទួលបានការកុម្ម៉ង់ **${orderId}**\n`;
      if (result.sku || result.product_name) reply += `📦 ម៉ូត៖ ${productName}\n`;
      if (result.phone) reply += `📞 លេខទូរស័ព្ទ៖ ${result.phone}\n`;
      if (result.size) reply += `👟 Size៖ ${result.size}\n`;
      if (result.location) reply += `📍 ទីតាំង៖ ${result.location}\n`;
      if (supaRes.ok) reply += `🌐 បានបញ្ជូនចូលប្រពន្ធ័រួចរាល់!\n`;
      if (result.missing_info && result.missing_info.length > 0) {
        reply += `\n⚠️ ខ្វះព័ត៌មាន៖ ${result.missing_info.join(', ')}`;
      }

      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: reply,
        reply_to_message_id: msg.message_id,
        parse_mode: 'Markdown',
      });
    } else if (result.type === 'payment') {
      let reply = `💳 ទទួលបានវិក្កយបត្របង់ប្រាក់!\n`;
      if (result.amount) reply += `💰 ចំនួន៖ ${result.amount}\n`;
      if (result.reference) reply += `🔖 Ref៖ ${result.reference}\n`;

      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: reply,
        reply_to_message_id: msg.message_id,
      });
    } else if (result.type === 'question') {
      const replyText =
        (result.reply_khmer || '').trim() ||
        'ចាសបង! អូននៅទីនេះជួយបងជានិច្ច តើបងចង់សួរព័ត៌មានអំពីទំនិញណាមួយដែរទេបង? 😊';
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: replyText,
        reply_to_message_id: msg.message_id,
      });

      if (Array.isArray(result.send_product_skus) && result.send_product_skus.length > 0) {
        const skusToSend = result.send_product_skus.slice(0, 4);
        for (const sku of skusToSend) {
          const prod = products.find((p) => p.sku && p.sku.toLowerCase() === String(sku).toLowerCase());
          if (prod && prod.image_url) {
            const cap = `📦 ${prod.name} (${prod.sku})\n💵 តម្លៃ៖ $${prod.price ?? 0}${prod.size ? `\n👟 Size៖ ${prod.size}` : ''}`;
            await tgCall(token, 'sendPhoto', {
              chat_id: chatId,
              photo: prod.image_url,
              caption: cap,
            });
          }
        }
      }
    }
  } catch (err) {
    console.error('❌ Webhook error:', err?.message || err);
    if (shouldSignalImmediately) {
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: 'ចាសបង! ប្រព័ន្ធអូនកំពុងមមាញឹកបន្តិច សូមបងរង់ចាំបន្តិច ឬផ្ញើសារម្ដងទៀតណា៎បង 🙏',
        reply_to_message_id: msg.message_id,
      }).catch(() => {});
    }
  }

  return NextResponse.json({ ok: true });
}
