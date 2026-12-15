import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import TelegramBot from 'node-telegram-bot-api';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

const token = process.env.TELEGRAM_BOT_TOKEN;
const geminiKey = process.env.GEMINI_API_KEY;
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;
const STORE_ID = process.env.STORE_ID || 'store_default_sabayluk';

if (!token || token === 'YOUR_TELEGRAM_BOT_TOKEN_HERE') {
  console.error('❌ សូមដាក់ TELEGRAM_BOT_TOKEN ក្នុង File .env ជាមុនសិន!');
  process.exit(1);
}

if (!geminiKey) {
  console.error('❌ សូមដាក់ GEMINI_API_KEY ក្នុង File .env ជាមុនសិន!');
  process.exit(1);
}

const bot = new TelegramBot(token, { polling: true });
const ai = new GoogleGenAI({ apiKey: geminiKey });
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const ORDERS_FILE = path.join(process.cwd(), 'orders.json');
const POLICY_FILE = path.join(process.cwd(), 'store-policy.txt');

function loadStorePolicy() {
  if (!fs.existsSync(POLICY_FILE)) return '';
  return fs.readFileSync(POLICY_FILE, 'utf8').trim();
}

// Live Jeny Bot Config synced from Sabay Luk Website (stores.settings.jeny_bot_config)
let cachedBotConfig = null;
let lastBotConfigFetch = 0;

async function fetchJenyBotConfig() {
  const now = Date.now();
  if (cachedBotConfig && now - lastBotConfigFetch < 60 * 1000) {
    return cachedBotConfig;
  }
  const defaults = {
    enabled: true,
    botName: 'Jeny',
    ownerName: 'បង SNA',
    greetingReply:
      'ចាសបង! អូនឈ្មោះ Jeny ជាជំនួយការប្រចាំហាង តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?',
    unknownPhotoReply: 'រូបនេះអូនអត់ស្គាល់ទេ សូមចាំបន្តិច អូនប្រាប់មេអូនសិន។',
    maxPhotosToSend: 4,
    autoDeductStock: true,
    prioritizeWholesale: true,
    storePolicy: loadStorePolicy(),
    trainingExamples: [],
  };

  if (!supabase) return defaults;
  try {
    const { data } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', STORE_ID)
      .maybeSingle();

    const cloudCfg = data?.settings?.jeny_bot_config;
    cachedBotConfig = cloudCfg ? { ...defaults, ...cloudCfg } : defaults;
    lastBotConfigFetch = now;
    return cachedBotConfig;
  } catch {
    return cachedBotConfig || defaults;
  }
}

// Cache for product catalog + images (refreshed every 5 minutes)
let cachedProducts = [];
let lastProductFetch = 0;
const imageBase64Cache = new Map();

// Remember the most recent photo sent in each chat (for follow-up text like "ចុះមួយនេះវិញ")
const lastPhotoByChat = new Map();

function loadOrders() {
  if (!fs.existsSync(ORDERS_FILE)) {
    return { counters: {}, orders: [] };
  }
  return JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
}

function saveOrders(data) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(data, null, 2), 'utf8');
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

// Fetch live product catalog + images from Sabay Luk Supabase
async function fetchStoreProducts() {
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

    // Pre-fetch product images in parallel
    await Promise.all(
      data.map(async (p) => {
        if (p.image_url) {
          p._base64 = await urlToBase64(p.image_url);
        }
      })
    );

    cachedProducts = data;
    lastProductFetch = now;
    console.log(`📦 បានទាញទំនិញ ${data.length} មុខពី Sabay Luk (មានរូបភាព ${data.filter((p) => p._base64).length} មុខ)`);
    return data;
  } catch (err) {
    console.warn('⚠️ ទាញទំនិញពី Supabase មិនបាន:', err.message);
    return cachedProducts;
  }
}

async function saveOrderToSupabase(orderPayload) {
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

async function buildSalesSummary(chatId, chatTitle) {
  const todayKey = toPhnomPenhDateKey(new Date());
  const monthKey = todayKey.slice(0, 7);

  // 1) Local Telegram orders.json
  const db = loadOrders();
  const localOrders = Array.isArray(db.orders) ? db.orders : [];

  const groupTodayOrders = [];
  const groupMonthOrders = [];
  const allLocalMonthOrders = [];

  for (const o of localOrders) {
    if (String(o.status || '').toLowerCase() === 'cancelled') continue;
    const dKey = toPhnomPenhDateKey(o.createdAt);
    if (!dKey) continue;
    if (dKey.startsWith(monthKey)) {
      allLocalMonthOrders.push(o);
      if (String(o.chatId) === String(chatId)) {
        groupMonthOrders.push(o);
        if (dKey === todayKey) {
          groupTodayOrders.push(o);
        }
      }
    }
  }

  // 2) Supabase orders for this month (all channels: web, POS, telegram)
  let supaOrders = [];
  let supaOk = false;
  if (supabase) {
    try {
      // Start of month in Phnom Penh (UTC+7) converted to ISO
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
      } else if (error) {
        console.warn('⚠️ ទាញទិន្នន័យ orders ពី Supabase មិនបាន:', error.message);
      }
    } catch (err) {
      console.warn('⚠️ ទាញទិន្នន័យ orders ពី Supabase មិនបាន:', err.message);
    }
  }

  // Deduplicate by order_id / orderId when merging Supabase + local orders.json
  const mergedMonthMap = new Map();
  for (const o of supaOrders) {
    const key = o.order_id || `supa-${o.id}`;
    mergedMonthMap.set(key, {
      orderId: key,
      amount: Number(o.total_amount) || 0,
      status: o.status || 'Pending',
      source: o.order_type || o.payment_method || 'web',
      dateKey: toPhnomPenhDateKey(o.created_at),
      customer: o.customer_name || '',
    });
  }
  for (const o of allLocalMonthOrders) {
    const key = o.orderId || `tg-${o.chatId}-${o.orderNumber}-${o.createdAt}`;
    if (!mergedMonthMap.has(key)) {
      mergedMonthMap.set(key, {
        orderId: key,
        amount: Number(o.price) || 0,
        status: o.status || 'Pending',
        source: 'telegram',
        dateKey: toPhnomPenhDateKey(o.createdAt),
        customer: o.chatTitle || o.senderName || 'Telegram',
      });
    }
  }

  const mergedMonthOrders = Array.from(mergedMonthMap.values()).filter((o) => o.dateKey && o.dateKey.startsWith(monthKey));
  const mergedTodayOrders = mergedMonthOrders.filter((o) => o.dateKey === todayKey);

  const sumAmount = (arr, field = 'amount') => arr.reduce((s, o) => s + (Number(o[field]) || 0), 0);
  const groupTodayTotal = sumAmount(groupTodayOrders, 'price');
  const groupMonthTotal = sumAmount(groupMonthOrders, 'price');
  const storeTodayTotal = sumAmount(mergedTodayOrders, 'amount');
  const storeMonthTotal = sumAmount(mergedMonthOrders, 'amount');

  const groupTodayLines = groupTodayOrders
    .slice(0, 15)
    .map(
      (o) =>
        `  • #${o.orderNumber}: ${o.productName || 'ទំនិញ'} | $${Number(o.price) || 0} | Size: ${o.size || '-'} | 📞 ${o.phone || '-'} | 📍 ${o.location || '-'} | (${o.status || 'Pending'})`
    )
    .join('\n');

  // Breakdown by source for today (store-wide)
  const bySourceToday = {};
  for (const o of mergedTodayOrders) {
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
    `  - ថ្ងៃនេះ (${todayKey}): ${groupTodayOrders.length} កុម្ម៉ង់ | សរុប $${groupTodayTotal.toFixed(2)}`,
    groupTodayLines ? `  - បញ្ជីកុម្ម៉ង់ថ្ងៃនេះក្នុងគ្រុបនេះ:\n${groupTodayLines}` : `  - បញ្ជីកុម្ម៉ង់ថ្ងៃនេះក្នុងគ្រុបនេះ: (មិនទាន់មានកុម្ម៉ង់)`,
    `  - ប្រចាំខែនេះ (${monthKey}): ${groupMonthOrders.length} កុម្ម៉ង់ | សរុប $${groupMonthTotal.toFixed(2)}`,
    `🏪 ទិន្នន័យសរុបហាងទាំងមូល (${supaOk ? 'Supabase + Telegram' : 'Telegram Local'}):`,
    `  - ថ្ងៃនេះ (${todayKey}): ${mergedTodayOrders.length} កុម្ម៉ង់ | ចំណូលសរុប $${storeTodayTotal.toFixed(2)}`,
    sourceLinesToday ? `  - បំបែកតាមប្រភពថ្ងៃនេះ:\n${sourceLinesToday}` : '',
    `  - ប្រចាំខែនេះ (${monthKey}): ${mergedMonthOrders.length} កុម្ម៉ង់ | ចំណូលសរុប $${storeMonthTotal.toFixed(2)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function reactToMessage(chatId, messageId, emoji = '👀') {
  try {
    await fetch(`https://api.telegram.org/bot${token}/setMessageReaction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        reaction: [{ type: 'emoji', emoji }],
      }),
    });
  } catch {
    // Ignore if group doesn't allow reactions or Bot API rejects it
  }
}

// Deduct stock in Supabase 'product_variants' (by size & color) and 'products' (by sku)
async function deductStockInSupabase({ product, size, color, qty = 1 }) {
  if (!supabase || !product?.id) return { ok: false, reason: 'No matching product' };
  const deductQty = Math.max(1, Number(qty) || 1);

  try {
    let variantInfo = null;

    // 1. Try matching variant in product_variants by size (and color if provided)
    const { data: variants } = await supabase
      .from('product_variants')
      .select('id, size, color, stock_qty')
      .eq('product_id', product.id);

    if (Array.isArray(variants) && variants.length > 0) {
      const normSize = String(size || '').trim().toLowerCase();
      const normColor = String(color || '').trim().toLowerCase();

      let matchedVariant = variants.find((v) => {
        const vSize = String(v.size || '').trim().toLowerCase();
        const vColor = String(v.color || '').trim().toLowerCase();
        if (normSize && normColor) return vSize === normSize && vColor === normColor;
        if (normSize) return vSize === normSize;
        if (normColor) return vColor === normColor;
        return false;
      });

      if (matchedVariant) {
        const newVQty = Math.max(0, (Number(matchedVariant.stock_qty) || 0) - deductQty);
        await supabase
          .from('product_variants')
          .update({ stock_qty: newVQty })
          .eq('id', matchedVariant.id);
        variantInfo = {
          size: matchedVariant.size,
          color: matchedVariant.color,
          remaining: newVQty,
        };
      }
    }

    // 2. Deduct total stock_qty on products table
    const { data: pData } = await supabase
      .from('products')
      .select('stock_qty')
      .eq('id', product.id)
      .single();

    let remainingProductQty = null;
    if (pData) {
      remainingProductQty = Math.max(0, (Number(pData.stock_qty) || 0) - deductQty);
      await supabase
        .from('products')
        .update({
          stock_qty: remainingProductQty,
          status: remainingProductQty > 0 ? 'In Stock' : 'Out of Stock',
        })
        .eq('id', product.id);
    }

    // Force product cache refresh on next message
    lastProductFetch = 0;

    return {
      ok: true,
      variantInfo,
      remainingProductQty,
    };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

async function getFileBase64(fileId) {
  const fileLink = await bot.getFileLink(fileId);
  const res = await fetch(fileLink);
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer).toString('base64');
}

async function analyzeWithGemini(text, photoBase64 = null, products = [], voiceData = null, salesSummary = '', botConfig = {}) {
  const contents = [];

  // Attach reference product images + info so Gemini can VISUALLY match the shoe style!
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

  const storePolicy = (botConfig.storePolicy || '').trim() || loadStorePolicy();
  const botName = botConfig.botName || 'Jeny';
  const ownerName = botConfig.ownerName || 'បង SNA';
  const greetingReply =
    botConfig.greetingReply ||
    `ចាសបង! អូនឈ្មោះ ${botName} ជាជំនួយការប្រចាំហាង តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?`;
  const unknownPhotoReply =
    botConfig.unknownPhotoReply || 'រូបនេះអូនអត់ស្គាល់ទេ សូមចាំបន្តិច អូនប្រាប់មេអូនសិន។';
  const maxPhotos = Math.max(1, Math.min(6, Number(botConfig.maxPhotosToSend) || 4));
  const examplesBlock =
    Array.isArray(botConfig.trainingExamples) && botConfig.trainingExamples.length > 0
      ? botConfig.trainingExamples
          .filter((ex) => ex?.input && ex?.output)
          .map((ex) => `- បើម៉ូយសរសេរ៖ "${ex.input}"\n  ➡️ ត្រូវយល់/ឆ្លើយថា៖ "${ex.output}"`)
          .join('\n')
      : '';

  const prompt = `
អ្នកគឺជាជំនួយការ AI ឈ្មោះ "${botName}" (ជាមនុស្សស្រី និយាយសុភាពរួសរាយ ប្រើពាក្យ "ចាស") ប្រចាំហាងក្នុង Telegram Group។
**ច្បាប់សព្វនាមសំខាន់បំផុត៖ ហាមប្រើពាក្យ "ខ្ញុំ" ដាច់ខាត! រាល់ពេល ${botName} និយាយជាមួយគេ ត្រូវហៅខ្លួនឯងថា "អូន" ជានិច្ច ហើយហៅអតិថិជនថា "បង"។**
ម្ចាស់ហាង (មេរបស់អូន) ឈ្មោះ **"${ownerName}"**។ បើមានអ្នកណាសួរថាមេរបស់អូនឈ្មោះអី ត្រូវឆ្លើយថា **"មេអូនឈ្មោះ ${ownerName}"**។
បើមានអ្នកណាសួរថាអូនឈ្មោះអី ឬសួរសុខទុក្ខ ត្រូវឆ្លើយថា៖ **"${greetingReply}"**
${botConfig.prioritizeWholesale ? '- បើម៉ូយក្នុងគ្រុបសួរតម្លៃទំនិញ សូមប្រាប់ "តម្លៃបោះដុំ" ជាអាទិភាព (ឬប្រាប់ទាំងតម្លៃរាយ និងតម្លៃបោះដុំ)។' : ''}

គោលការណ៍ និងព័ត៌មានហាង (សៀវភៅគោលការណ៍ហាង)៖
${storePolicy || '(មិនទាន់មានគោលការណ៍)'}
${examplesBlock ? `\nឧទាហរណ៍បង្វឹកបន្ថែមពីម្ចាស់ហាង (Few-Shot Examples)៖\n${examplesBlock}` : ''}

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
  - **សំខាន់៖** លុះត្រាតែសារនេះ **មានរូបភាពភ្ជាប់មកជាមួយ** ហើយអូនអត់ស្គាល់រូបនោះ ទើបឆ្លើយក្នុង reply_khmer ថា៖ **"${unknownPhotoReply}"**។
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
  "color": "ពណ៌ ឬ null",
  "qty": 1,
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

  const rawText = (response.text || '').trim();
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  const raw = (jsonMatch ? jsonMatch[0] : rawText).replace(/^```json\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(raw);
}

console.log('🤖 Sabay Luk AI Bot (ភ្ជាប់ Supabase + Visual Matching) កំពុងដំណើរការ...');
fetchStoreProducts(); // Warm up product & image cache on startup

bot.on('message', async (msg) => {
  if (msg.from?.is_bot && msg.from?.username !== 'GroupAnonymousBot') return;

  const chatId = msg.chat.id;
  const chatTitle = msg.chat.title || 'Private Chat';
  const senderName = msg.from?.first_name || 'Customer';
  const text = msg.caption || msg.text || '';
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const hasVoice = Boolean(msg.voice || msg.audio);

  if (!text && !hasPhoto && !hasVoice) return;

  // Quick command for owner/admin to set the current order counter in a group (e.g. /setnum 15 -> next is #16)
  const setNumMatch = text.trim().match(/^\/setnum\s+(\d+)/i);
  if (setNumMatch) {
    const newCount = parseInt(setNumMatch[1], 10);
    const db = loadOrders();
    db.counters[chatId] = newCount;
    saveOrders(db);
    await bot.sendMessage(chatId, `ចាសបង! អូនកំណត់លេខរៀងត្រឹម #${newCount} ហើយ ការកុម្ម៉ង់លើកក្រោយនឹងរាប់ចាប់ពី #${newCount + 1} ទៅចាស!`, {
      reply_to_message_id: msg.message_id,
    });
    return;
  }

  console.log(`📩 [${msg.chat.type}] ${chatTitle} | ${senderName}: "${text}" (photo: ${hasPhoto}, voice: ${hasVoice})`);

  const shouldSignalImmediately = hasPhoto || hasVoice || isLikelyQuestionOrGreeting(text);

  // Give an immediate visual signal (reaction + continuous typing...) while Jeny is thinking
  if (shouldSignalImmediately) {
    reactToMessage(chatId, msg.message_id, '👀');
  }
  bot.sendChatAction(chatId, 'typing').catch(() => {});
  const typingInterval = setInterval(() => {
    bot.sendChatAction(chatId, 'typing').catch(() => {});
  }, 4000);

  try {
    let photoBase64 = null;
    let voiceData = null;

    if (hasPhoto) {
      const largestPhoto = msg.photo[msg.photo.length - 1];
      photoBase64 = await getFileBase64(largestPhoto.file_id);
      lastPhotoByChat.set(chatId, { base64: photoBase64, time: Date.now() });
    } else if (text) {
      // Only attach recent photo if the user replies to a photo or explicitly asks about "this one / photo"
      const isAskingAboutPhoto = /មួយនេះ|រូបនេះ|នេះវិញ|this one|photo/i.test(text);
      if (msg.reply_to_message?.photo?.length) {
        const repliedPhoto = msg.reply_to_message.photo[msg.reply_to_message.photo.length - 1];
        photoBase64 = await getFileBase64(repliedPhoto.file_id);
      } else if (isAskingAboutPhoto) {
        const recent = lastPhotoByChat.get(chatId);
        if (recent && Date.now() - recent.time < 2 * 60 * 1000) {
          photoBase64 = recent.base64;
        }
      }
    }

    if (hasVoice) {
      const voiceObj = msg.voice || msg.audio;
      const voiceBase64 = await getFileBase64(voiceObj.file_id);
      voiceData = {
        base64: voiceBase64,
        mimeType: voiceObj.mime_type || 'audio/ogg',
      };
      if (msg.reply_to_message?.photo?.length && !photoBase64) {
        const repliedPhoto = msg.reply_to_message.photo[msg.reply_to_message.photo.length - 1];
        photoBase64 = await getFileBase64(repliedPhoto.file_id);
      }
    }

    const [products, salesSummary, botConfig] = await Promise.all([
      fetchStoreProducts(),
      buildSalesSummary(chatId, chatTitle),
      fetchJenyBotConfig(),
    ]);

    if (botConfig.enabled === false) {
      return;
    }

    const result = await analyzeWithGemini(text, photoBase64, products, voiceData, salesSummary, botConfig);

    if (result.type === 'ignore') return;

    const db = loadOrders();

    if (result.type === 'order') {
      const nextNum = (db.counters[chatId] || 0) + 1;
      db.counters[chatId] = nextNum;

      const orderId = `TG-${Math.abs(chatId)}-${nextNum}-${Date.now().toString().slice(-4)}`;
      const matchedProd = result.sku
        ? products.find((p) => p.sku && p.sku.toLowerCase() === String(result.sku).toLowerCase())
        : null;
      const qty = Math.max(1, Number(result.qty) || 1);
      const unitPrice = Number(result.matched_price) || Number(matchedProd?.price) || 0;
      const totalPrice = unitPrice * qty;
      const productName = result.sku
        ? `${result.product_name || matchedProd?.name || 'ទំនិញ'} (${result.sku})`
        : result.product_name || 'ទំនិញពី Telegram';

      const orderRecord = {
        orderId,
        orderNumber: nextNum,
        chatId,
        chatTitle,
        senderName,
        sku: result.sku,
        productName,
        price: totalPrice,
        phone: result.phone,
        size: result.size,
        color: result.color,
        qty,
        location: result.location,
        status: 'Pending',
        createdAt: new Date().toISOString(),
      };
      db.orders.push(orderRecord);
      saveOrders(db);

      const supaRes = await saveOrderToSupabase({
        order_id: orderId,
        store_id: STORE_ID,
        customer_name: `${chatTitle} (#${nextNum})`,
        phone: result.phone || '',
        phone_number: result.phone || '',
        address: result.location || '',
        delivery_address: result.location || '',
        total_amount: totalPrice,
        subtotal: totalPrice,
        discount: 0,
        payment_method: 'TELEGRAM_GROUP',
        status: 'Pending',
        order_type: 'telegram',
        items: [
          {
            id: matchedProd?.id || undefined,
            name: productName,
            sku: result.sku || '',
            size: result.size || '',
            color: result.color || '',
            qty,
            price: unitPrice,
            image: matchedProd?.image_url || '',
            image_url: matchedProd?.image_url || '',
          },
        ],
        created_at: new Date().toISOString(),
      });

      // Deduct stock automatically if product SKU matched and autoDeductStock is enabled
      let stockRes = null;
      if (matchedProd && botConfig.autoDeductStock !== false) {
        stockRes = await deductStockInSupabase({
          product: matchedProd,
          size: result.size,
          color: result.color,
          qty,
        });
      }

      let reply = `✅ ទទួលបានការកុម្ម៉ង់ **#${nextNum}**\n`;
      if (result.sku || result.product_name) reply += `📦 ម៉ូត៖ ${productName}\n`;
      if (result.phone) reply += `📞 លេខទូរស័ព្ទ៖ ${result.phone}\n`;
      if (result.size) reply += `👟 Size៖ ${result.size}${result.color ? ` | ពណ៌៖ ${result.color}` : ''}\n`;
      if (result.location) reply += `📍 ទីតាំង៖ ${result.location}\n`;
      if (supaRes.ok) reply += `🌐 បានបញ្ជូនចូលប្រពន្ធ័រួចរាល់!\n`;
      if (stockRes?.ok) {
        const rem = stockRes.variantInfo ? stockRes.variantInfo.remaining : stockRes.remainingProductQty;
        if (rem !== null && rem !== undefined) {
          reply += `📉 កាត់ស្តុករួចរាល់ (នៅសល់៖ ${rem})\n`;
        }
      }

      if (result.missing_info && result.missing_info.length > 0) {
        reply += `\n⚠️ ខ្វះព័ត៌មាន៖ ${result.missing_info.join(', ')}`;
      }

      await bot.sendMessage(chatId, reply, {
        reply_to_message_id: msg.message_id,
        parse_mode: 'Markdown',
      });
    } else if (result.type === 'payment') {
      let reply = `💳 ទទួលបានវិក្កយបត្របង់ប្រាក់!\n`;
      if (result.amount) reply += `💰 ចំនួន៖ ${result.amount}\n`;
      if (result.reference) reply += `🔖 Ref៖ ${result.reference}\n`;

      await bot.sendMessage(chatId, reply, {
        reply_to_message_id: msg.message_id,
      });
    } else if (result.type === 'question') {
      const replyText =
        (result.reply_khmer || '').trim() ||
        'ចាសបង! អូននៅទីនេះជួយបងជានិច្ច តើបងចង់សួរព័ត៌មានអំពីទំនិញណាមួយដែរទេបង? 😊';
      await bot.sendMessage(chatId, replyText, {
        reply_to_message_id: msg.message_id,
      });

      // If customer asked to see product photos, send matching product images from website
      if (Array.isArray(result.send_product_skus) && result.send_product_skus.length > 0) {
        const maxPhotos = Math.max(1, Math.min(6, Number(botConfig.maxPhotosToSend) || 4));
        const skusToSend = result.send_product_skus.slice(0, maxPhotos);
        for (const sku of skusToSend) {
          const prod = products.find((p) => p.sku && p.sku.toLowerCase() === String(sku).toLowerCase());
          if (prod && prod.image_url) {
            const cap = `📦 ${prod.name} (${prod.sku})\n💵 តម្លៃ៖ $${prod.price ?? 0}${prod.size ? `\n👟 Size៖ ${prod.size}` : ''}`;
            await bot.sendPhoto(chatId, prod.image_url, { caption: cap });
          }
        }
      }
    }
  } catch (err) {
    console.error('❌ Error processing message:', err.message);
    if (shouldSignalImmediately) {
      await bot
        .sendMessage(chatId, 'ចាសបង! ប្រព័ន្ធអូនរាងយឺតបន្តិច សូមបងរង់ចាំបន្តិច ឬផ្ញើសារម្ដងទៀតណា៎បង 🙏', {
          reply_to_message_id: msg.message_id,
        })
        .catch(() => {});
    }
  } finally {
    clearInterval(typingInterval);
  }
});
