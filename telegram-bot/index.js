import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import TelegramBot from 'node-telegram-bot-api';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { NewMessage } from 'telegram/events/index.js';

const defaultToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const defaultGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;
const DEFAULT_STORE_ID = process.env.STORE_ID || 'store_default_sabayluk';

if (!defaultToken || defaultToken === 'YOUR_TELEGRAM_BOT_TOKEN_HERE') {
  console.error('❌ សូមដាក់ TELEGRAM_BOT_TOKEN ក្នុង File .env ជាមុនសិន!');
  process.exit(1);
}

if (!defaultGeminiKey) {
  console.error('❌ សូមដាក់ GEMINI_API_KEY ក្នុង File .env ជាមុនសិន!');
  process.exit(1);
}

const defaultAi = new GoogleGenAI({ apiKey: defaultGeminiKey });
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

const ORDERS_FILE = path.join(process.cwd(), 'orders.json');
const POLICY_FILE = path.join(process.cwd(), 'store-policy.txt');

function loadLocalStorePolicy() {
  if (!fs.existsSync(POLICY_FILE)) return '';
  return fs.readFileSync(POLICY_FILE, 'utf8').trim();
}

// Per-store caches (strictly isolated by storeId!)
const storeProductCache = new Map(); // storeId -> { products, fetchedAt }
const MAX_IMAGE_BASE64_CACHE = 60; // cap in-memory base64 product image cache
const MAX_LAST_PHOTO_CHATS = 20;   // keep only the 20 most recent groups
const LAST_PHOTO_TTL_MS = 5 * 60 * 1000; // auto-evict photos older than 5 minutes
const imageBase64Cache = new Map();  // imageUrl -> base64
const lastPhotoByChat = new Map();   // `${storeId}:${chatId}` -> { base64, time }

function pruneLastPhotoCache() {
  const now = Date.now();
  for (const [k, v] of lastPhotoByChat.entries()) {
    if (!v || now - (v.time || 0) > LAST_PHOTO_TTL_MS) {
      lastPhotoByChat.delete(k);
    }
  }
  while (lastPhotoByChat.size > MAX_LAST_PHOTO_CHATS) {
    const oldestKey = lastPhotoByChat.keys().next().value;
    if (oldestKey === undefined) break;
    lastPhotoByChat.delete(oldestKey);
  }
}

function setLastPhotoForChat(key, value) {
  lastPhotoByChat.delete(key);
  lastPhotoByChat.set(key, value);
  pruneLastPhotoCache();
}

setInterval(pruneLastPhotoCache, 2 * 60 * 1000);

// Multi-tenant store registry synced from Supabase
const storeConfigsById = new Map();      // storeId -> merged config
const groupToStoreIdMap = new Map();     // chatId string -> storeId
const activeBotInstances = new Map();    // botToken -> { bot, storeId, isCentral }
const recentMsgsForLearning = new Map(); // storeId -> string[]
const lastLearnAtByStore = new Map();    // storeId -> timestamp ms
const pendingUnknownByBossMsgId = new Map(); // `${storeId}:${bossMsgId}` -> unkId
const pendingDigestByBossMsgId = new Map();  // `${storeId}:${bossMsgId}` -> [unkId1, unkId2, ...]
const recentUnknownTermKeys = new Map();     // `${storeId}:${normTerm}` -> timestamp ms

// 🌐 Built-in shared Khmer abbreviation knowledge (available to ALL stores; extended via DEFAULT_STORE_ID.settings.jeny_global_knowledge)
const DEFAULT_GLOBAL_KHMER_TERMS = [
  'បត / បាត់ដំបង / BTB = ខេត្តបាត់ដំបង',
  'សរ / សៀមរាប / SR = ខេត្តសៀមរាប',
  'ភព / ភ្នំពេញ / PP = រាជធានីភ្នំពេញ',
  'កពច / KC = ខេត្តកំពង់ចាម',
  'កពស / KS = ខេត្តកំពង់ស្ពឺ',
  'កពធ / KT = ខេត្តកំពង់ធំ',
  'កពឆ = ខេត្តកំពង់ឆ្នាំង',
  'កដ = ខេត្តកណ្តាល',
  'កត / KP = ខេត្តកំពត',
  'សហន / កំពង់សោម / SHV = ខេត្តព្រះសីហនុ',
  'ពស = ខេត្តពោធិ៍សាត់',
  'បមជ / បន្ទាយមានជ័យ / BMC = ខេត្តបន្ទាយមានជ័យ',
  'បយ = ខេត្តប៉ៃលិន',
  'តក = ខេត្តតាកែវ',
  'សរៀង / SVR = ខេត្តស្វាយរៀង',
  'ពវ / PVG = ខេត្តព្រៃវែង',
  'កច = ខេត្តក្រចេះ',
  'សទ = ខេត្តស្ទឹងត្រែង',
  'រតន / RTK = ខេត្តរតនគិរី',
  'មគ / MDK = ខេត្តមណ្ឌលគិរី',
  'ពវហ / PVH = ខេត្តព្រះវិហារ',
  'ឧមជ = ខេត្តឧត្តរមានជ័យ',
  'កកុង = ខេត្តកោះកុង',
  'តត = ខេត្តត្បូងឃ្មុំ',
];
let globalKhmerKnowledge = []; // synced from DEFAULT_STORE_ID.settings.jeny_global_knowledge
const chatHistoryByGroup = new Map();    // chatId -> [{ sender, text }]
const customerProfilesByStore = new Map(); // storeId -> Map<userKey, profile>
const dailyEventsByStore = new Map();      // storeId -> Map<chatId, [{ date, summary }]>
const insideJokesByStore = new Map();      // storeId -> Map<chatId, string[]>
const lastActivityByGroup = new Map();     // chatId -> { ts, storeId, title }
const moodByGroup = new Map();             // chatId -> { emotion, turnsRemaining }
const dirtyChatHistoryStores = new Set();

function pushGroupHistory(chatId, sender, text, storeId = null) {
  const clean = String(text || '').trim();
  if (!clean || !chatId) return;
  const key = String(chatId);
  const arr = chatHistoryByGroup.get(key) || [];
  arr.push({ sender: sender || 'User', text: clean.slice(0, 220) });
  if (arr.length > 40) arr.shift();
  chatHistoryByGroup.set(key, arr);
  if (storeId) dirtyChatHistoryStores.add(storeId);
}

let useSeparateBotMemoryTables = true;

function isMissingTableErr(err) {
  const txt = `${err?.message || ''} ${err?.code || ''} ${err?.details || ''}`;
  return /does not exist|relation|schema cache|could not find|PGRST205/i.test(txt);
}

// Persist group chat histories, customer profiles & daily event logs periodically.
// Primary: separate tables (`bot_chat_histories`, `bot_customer_profiles`) -> zero `stores.settings` bloat & zero Realtime broadcasts!
// Fallback: legacy `stores.settings` only if migration SQL hasn't been run yet.
setInterval(async () => {
  if (!supabase || dirtyChatHistoryStores.size === 0) return;
  const storeIds = Array.from(dirtyChatHistoryStores);
  dirtyChatHistoryStores.clear();

  for (const sId of storeIds) {
    try {
      const nowIso = new Date().toISOString();
      const profMap = customerProfilesByStore.get(sId);
      const evMap = dailyEventsByStore.get(sId);
      const jokeMap = insideJokesByStore.get(sId);

      if (useSeparateBotMemoryTables) {
        const chatRows = [];
        const entries = Array.from(chatHistoryByGroup.entries()).slice(-10);
        const chatIdsSeen = new Set();
        for (const [cid, msgs] of entries) {
          const chatIdStr = String(cid);
          chatIdsSeen.add(chatIdStr);
          chatRows.push({
            store_id: sId,
            chat_id: chatIdStr,
            messages: Array.isArray(msgs) ? msgs.slice(-18) : [],
            daily_events: evMap?.has(cid) ? (evMap.get(cid) || []).slice(-10) : [],
            inside_jokes: jokeMap?.has(cid) ? (jokeMap.get(cid) || []).slice(-10) : [],
            updated_at: nowIso,
          });
        }
        // Include chats that have events/jokes even if no recent messages in memory
        if (evMap) {
          for (const [cid, evs] of Array.from(evMap.entries()).slice(-10)) {
            const chatIdStr = String(cid);
            if (chatIdsSeen.has(chatIdStr)) continue;
            chatIdsSeen.add(chatIdStr);
            chatRows.push({
              store_id: sId,
              chat_id: chatIdStr,
              messages: [],
              daily_events: Array.isArray(evs) ? evs.slice(-10) : [],
              inside_jokes: jokeMap?.has(cid) ? (jokeMap.get(cid) || []).slice(-10) : [],
              updated_at: nowIso,
            });
          }
        }

        let missingTable = false;
        if (chatRows.length > 0) {
          const { error: chErr } = await supabase
            .from('bot_chat_histories')
            .upsert(chatRows, { onConflict: 'store_id,chat_id' });
          if (chErr && isMissingTableErr(chErr)) missingTable = true;
        }

        if (!missingTable && profMap && profMap.size > 0) {
          const profRows = Array.from(profMap.entries())
            .slice(-80)
            .map(([uid, prof]) => ({
              store_id: sId,
              user_id: String(uid),
              profile: prof && typeof prof === 'object' ? prof : {},
              updated_at: nowIso,
            }));
          const { error: prErr } = await supabase
            .from('bot_customer_profiles')
            .upsert(profRows, { onConflict: 'store_id,user_id' });
          if (prErr && isMissingTableErr(prErr)) missingTable = true;
        }

        if (!missingTable) continue;
        // Migration SQL not run yet -> gracefully fall back to legacy `stores.settings`
        useSeparateBotMemoryTables = false;
        console.warn('ℹ️ bot_chat_histories/bot_customer_profiles not found yet; run supabase_bot_memory_migration.sql. Falling back to stores.settings.');
      }

      // Legacy fallback path (until supabase_bot_memory_migration.sql is applied)
      const { data: row } = await supabase.from('stores').select('settings').eq('id', sId).maybeSingle();
      const cur = row?.settings && typeof row.settings === 'object' ? row.settings : {};
      const chatsObj = { ...(cur.jeny_group_chats || {}) };
      for (const [cid, msgs] of chatHistoryByGroup.entries()) {
        chatsObj[cid] = msgs.slice(-18);
      }
      const keys = Object.keys(chatsObj);
      if (keys.length > 10) {
        for (const k of keys.slice(0, keys.length - 10)) delete chatsObj[k];
      }
      const profObj = profMap ? Object.fromEntries(Array.from(profMap.entries()).slice(-80)) : (cur.jeny_customer_profiles || {});
      const evObj = evMap ? Object.fromEntries(Array.from(evMap.entries()).slice(-10)) : (cur.jeny_daily_events || {});
      const jokeObj = jokeMap ? Object.fromEntries(Array.from(jokeMap.entries()).slice(-10)) : (cur.jeny_inside_jokes || {});
      await supabase
        .from('stores')
        .update({
          settings: { ...cur, jeny_group_chats: chatsObj, jeny_customer_profiles: profObj, jeny_daily_events: evObj, jeny_inside_jokes: jokeObj },
          updated_at: nowIso,
        })
        .eq('id', sId);
    } catch {}
  }
}, 45 * 1000);

function getDefaultConfig(storeId, storeName = 'ហាងរបស់យើង', ownerName = 'ម្ចាស់ហាង') {
  return {
    storeId,
    storeName,
    enabled: true,
    botName: 'Jeny',
    ownerName,
    telegramBotToken: '',
    allowedGroupIds: '',
    geminiApiKey: '',
    bankRecipientName: storeId === DEFAULT_STORE_ID ? 'SENGSOVEASNA' : '',
    bankAccountNumbers:
      storeId === DEFAULT_STORE_ID
        ? '001410668, 010723080, 004500394, 103632777, 103632776'
        : '',
    greetingReply: `ចាសបង! អូនឈ្មោះ Jeny ជាជំនួយការប្រចាំហាង តើបងចង់កុម្ម៉ង់ទំនិញ ឬមានរឿងអីឱ្យអូនជួយទេបង?`,
    unknownPhotoReply: 'រូបនេះអូនអត់ស្គាល់ទេ សូមចាំបន្តិច អូនប្រាប់មេអូនសិន។',
    maxPhotosToSend: 4,
    autoDeductStock: true,
    prioritizeWholesale: true,
    enableVoiceSupport: true,
    replyMode: 'voice_only',
    enablePaymentSlipCheck: true,
    enableSalesReport: true,
    enableDailySummary: true,
    dailySummaryTime: '18:00',
    enablePaymentReminder: true,
    paymentReminderHours: 2,
    bossTelegramChatId: '',
    enableUnknownTermAlerts: true,
    unknownTermNotifyMode: 'digest', // 'digest' | 'instant'
    unknownTermDigestTime: '20:00',  // HH:mm Phnom Penh time
    storePolicy: storeId === DEFAULT_STORE_ID ? loadLocalStorePolicy() : '',
    trainingExamples: [],
  };
}

function loadOrders() {
  if (!fs.existsSync(ORDERS_FILE)) {
    return { counters: {}, orders: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
  } catch (err) {
    console.warn(`⚠️ Failed to parse ${ORDERS_FILE} (${err.message}), returning empty state`);
    return { counters: {}, orders: [] };
  }
}

function saveOrders(data) {
  const tmpFile = `${ORDERS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, ORDERS_FILE);
}

// Re-read latest orders.json, apply a synchronous mutation, and write atomically (zero lost updates across concurrent groups)
function updateOrders(mutator) {
  const fresh = loadOrders();
  const result = mutator(fresh);
  saveOrders(fresh);
  return { db: fresh, result };
}

async function urlToBase64(url) {
  if (!url) return null;
  if (imageBase64Cache.has(url)) {
    const val = imageBase64Cache.get(url);
    imageBase64Cache.delete(url);
    imageBase64Cache.set(url, val);
    return val;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const b64 = buf.toString('base64');
    imageBase64Cache.set(url, b64);
    while (imageBase64Cache.size > MAX_IMAGE_BASE64_CACHE) {
      const oldestKey = imageBase64Cache.keys().next().value;
      if (oldestKey === undefined) break;
      imageBase64Cache.delete(oldestKey);
    }
    return b64;
  } catch {
    return null;
  }
}

// Fetch live products STRICTLY for a single storeId (no cross-store fallback!)
async function fetchStoreProducts(storeId) {
  if (!supabase || !storeId) return [];
  const now = Date.now();
  const cached = storeProductCache.get(storeId);
  if (cached && now - cached.fetchedAt < 5 * 60 * 1000) {
    return cached.products;
  }

  try {
    let { data, error } = await supabase
      .from('products')
      .select('id, name, sku, price, wholesale_price, stock_qty, size, color, image_url, store_id')
      .eq('store_id', storeId)
      .eq('is_active', true)
      .limit(500);

    if (error) {
      // Retry without is_active filter in case column differs, but ALWAYS keep store_id filter!
      const retry = await supabase
        .from('products')
        .select('id, name, sku, price, wholesale_price, stock_qty, size, color, image_url, store_id')
        .eq('store_id', storeId)
        .limit(500);
      data = retry.data || [];
    }

    const list = Array.isArray(data) ? data : [];
    const { data: variantRows } = await supabase
      .from('product_variants')
      .select('product_id, size, color, stock_qty')
      .eq('store_id', storeId)
      .limit(3000);
    const variantsByProd = new Map();
    for (const v of variantRows || []) {
      const arr = variantsByProd.get(v.product_id) || [];
      arr.push(v);
      variantsByProd.set(v.product_id, arr);
    }
    await Promise.all(
      list.map(async (p) => {
        p.variants = variantsByProd.get(p.id) || [];
        if (p.image_url) {
          p._base64 = await urlToBase64(p.image_url);
        }
      })
    );

    storeProductCache.set(storeId, { products: list, fetchedAt: now });
    console.log(`📦 [${storeId}] បានទាញទំនិញ ${list.length} មុខ (រូបភាព ${list.filter((p) => p._base64).length} មុខ)`);
    return list;
  } catch (err) {
    console.warn(`⚠️ [${storeId}] ទាញទំនិញមិនបាន:`, err.message);
    return cached?.products || [];
  }
}

async function saveTelegramSlipToSupabase({
  storeId,
  chatId,
  chatTitle,
  senderName,
  photoBase64,
  reference,
  amount,
  amountUsd,
  currency,
  recipientName,
  transactionDate,
  transactionTime,
  bankMatched,
  isDuplicate,
  matchedOrderIds,
  status,
}) {
  if (!supabase || !storeId) return { ok: false };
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
      sender_name: senderName || 'Customer',
      image_url: imageUrl,
      reference: reference || '',
      amount: amount || '',
      amount_usd: Number(amountUsd || 0),
      currency: currency || 'USD',
      recipient_name: recipientName || '',
      transaction_date: transactionDate || '',
      transaction_time: transactionTime || '',
      bank_matched: Boolean(bankMatched),
      is_duplicate: Boolean(isDuplicate),
      matched_order_ids: Array.isArray(matchedOrderIds) ? matchedOrderIds : [],
      status: status || 'pending',
      created_at: new Date().toISOString(),
    };

    const nextSlips = [newSlip, ...prevSlips].slice(0, 200);
    await supabase
      .from('stores')
      .update({
        settings: { ...curSettings, telegram_slips: nextSlips },
        updated_at: new Date().toISOString(),
      })
      .eq('id', storeId);

    return { ok: true, slip: newSlip };
  } catch (err) {
    console.warn(`⚠️ [${storeId}] Could not save Telegram slip:`, err.message);
    return { ok: false };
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
  return /[?？]|jeny|ជេនី|អូន|សួរ|តម្លៃ|ប៉ុន្មាន|ស្តុក|ម៉ូត|ទំនិញ|កុម្ម៉ង់|ដឹក|ផ្ញើ|មានអត់|នៅអត់|ជួយ|សួស្តី|ជំរាបសួរ|របាយការណ៍|សរុប|លក់|ចំណូល|ប្រចាំថ្ងៃ|ប្រចាំខែ|ថ្ងៃនេះ|ខែនេះ|រឿងនិទាន|និទានរឿង|រឿងកំប្លែង|កំប្លែង|សើច|និយាយរឿង|ប្រវត្តិ|ប្រវត្ត|រឿងអប់រំ|ជូនពរ|អរុណសួស្តី|រាត្រីសួស្តី|ខួបកំណើត|សុខសប្បាយ|សំណាងល្អ|បុណ្យ|ចូលឆ្នាំ|\b(hi|hello|hey|price|stock|how much|order|report|summary|sales|today|month|joke|funny|story|history|wish|bless|birthday|hbd|morning|night)\b/i.test(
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

// Build sales summary STRICTLY for this storeId
async function buildSalesSummary(storeId, chatId, chatTitle, options = {}) {
  const todayKey = toPhnomPenhDateKey(new Date());
  const monthKey = todayKey.slice(0, 7);

  const db = loadOrders();
  const localOrders = Array.isArray(db.orders) ? db.orders : [];

  const groupTodayOrders = [];
  const groupMonthOrders = [];
  const allLocalMonthOrders = [];

  for (const o of localOrders) {
    const oStoreId = o.storeId || DEFAULT_STORE_ID;
    if (oStoreId !== storeId) continue;
    if (String(o.status || '').toLowerCase() === 'cancelled') continue;
    const dKey = toPhnomPenhDateKey(o.createdAt);
    if (!dKey) continue;
    if (dKey.startsWith(monthKey)) {
      allLocalMonthOrders.push(o);
      if (String(o.chatId) === String(chatId)) {
        groupMonthOrders.push(o);
        if (dKey === todayKey) groupTodayOrders.push(o);
      }
    }
  }

  let supaOrders = [];
  let supaOk = false;
  if (supabase) {
    try {
      const monthStartIso = new Date(`${monthKey}-01T00:00:00+07:00`).toISOString();
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_id, customer_name, total_amount, status, order_type, payment_method, items, created_at, store_id')
        .eq('store_id', storeId)
        .gte('created_at', monthStartIso)
        .order('created_at', { ascending: false })
        .limit(500);

      if (!error && Array.isArray(data)) {
        supaOrders = data;
        supaOk = true;
      }
    } catch {
      supaOk = false;
    }
  }

  const mergedMonthMap = new Map();
  for (const o of supaOrders) {
    if (String(o.status || '').toLowerCase() === 'cancelled') continue;
    const key = String(o.order_id || o.id);
    const items = Array.isArray(o.items) ? o.items : [];
    mergedMonthMap.set(key, {
      orderId: key,
      amount: Number(o.total_amount) || 0,
      status: o.status || 'Pending',
      source: o.order_type || o.payment_method || 'POS',
      dateKey: toPhnomPenhDateKey(o.created_at),
      customer: o.customer_name || '',
      items,
    });
  }
  for (const o of allLocalMonthOrders) {
    const key = String(o.orderId || `${o.chatId}-${o.orderNumber}-${o.createdAt}`);
    if (!mergedMonthMap.has(key)) {
      mergedMonthMap.set(key, {
        orderId: key,
        amount: Number(o.price) || 0,
        status: o.status || 'Pending',
        source: 'telegram',
        dateKey: toPhnomPenhDateKey(o.createdAt),
        customer: o.chatTitle || o.senderName || 'Telegram',
        items: [
          {
            name: o.productName || 'ទំនិញ',
            quantity: Number(o.quantity) || 1,
            price: Number(o.price) || 0,
          },
        ],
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

  const groupItemStatsToday = new Map();
  let groupTotalItemQtyToday = 0;
  for (const o of groupTodayOrders) {
    const itemName = String(o.productName || 'ទំនិញ').trim() || 'ទំនិញ';
    const qty = Math.max(1, Number(o.quantity) || 1);
    const total = Number(o.price) || 0;
    groupTotalItemQtyToday += qty;
    const existing = groupItemStatsToday.get(itemName) || { name: itemName, qty: 0, total: 0 };
    existing.qty += qty;
    existing.total += total;
    groupItemStatsToday.set(itemName, existing);
  }
  const groupItemLinesToday = Array.from(groupItemStatsToday.values())
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 20)
    .map((it) => `  • ${it.name}: ${it.qty} (សរុប $${it.total.toFixed(2)})`)
    .join('\n');

  const bySourceToday = {};
  const itemStatsToday = new Map();
  let totalItemQtyToday = 0;

  for (const o of mergedTodayOrders) {
    const src = String(o.source || 'other').toLowerCase();
    if (!bySourceToday[src]) bySourceToday[src] = { count: 0, total: 0 };
    bySourceToday[src].count += 1;
    bySourceToday[src].total += o.amount;

    const orderItems = Array.isArray(o.items) ? o.items : [];
    for (const item of orderItems) {
      const itemName = String(item?.name || item?.productName || item?.title || 'ទំនិញ').trim() || 'ទំនិញ';
      const qty = Math.max(1, Number(item?.quantity ?? item?.qty) || 1);
      const unitPrice = Number(item?.price ?? item?.unit_price) || 0;
      const lineTotal = Number(item?.total ?? item?.subtotal) || (orderItems.length === 1 && unitPrice === 0 ? o.amount : unitPrice * qty);

      totalItemQtyToday += qty;
      const existing = itemStatsToday.get(itemName) || { name: itemName, qty: 0, total: 0 };
      existing.qty += qty;
      existing.total += lineTotal;
      itemStatsToday.set(itemName, existing);
    }
  }
  const sourceLinesToday = Object.entries(bySourceToday)
    .map(([src, v]) => `  • ${src}: ${v.count} កុម្ម៉ង់ ($${v.total.toFixed(2)})`)
    .join('\n');

  const itemLinesToday = Array.from(itemStatsToday.values())
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 25)
    .map((it) => `  • ${it.name}: ${it.qty} (សរុប $${it.total.toFixed(2)})`)
    .join('\n');

  const groupOnlyLines = [
    `📅 កាលបរិច្ឆេទថ្ងៃនេះ (ម៉ោងកម្ពុជា): ${todayKey} | ខែនេះ: ${monthKey}`,
    `💬 ទិន្នន័យក្នុងគ្រុប Telegram នេះ ("${chatTitle}"):`,
    `  - ថ្ងៃនេះ (${todayKey}): ${groupTodayOrders.length} កុម្ម៉ង់ | ទំនិញសរុប ${groupTotalItemQtyToday} | សរុប $${groupTodayTotal.toFixed(2)}`,
    groupItemLinesToday ? `  - សរុបតាមមុខទំនិញថ្ងៃនេះក្នុងគ្រុបនេះ:\n${groupItemLinesToday}` : '',
    groupTodayLines ? `  - បញ្ជីកុម្ម៉ង់ថ្ងៃនេះក្នុងគ្រុបនេះ:\n${groupTodayLines}` : `  - បញ្ជីកុម្ម៉ង់ថ្ងៃនេះក្នុងគ្រុបនេះ: (មិនទាន់មានកុម្ម៉ង់)`,
    `  - ប្រចាំខែនេះ (${monthKey}): ${groupMonthOrders.length} កុម្ម៉ង់ | សរុប $${groupMonthTotal.toFixed(2)}`,
  ];

  if (options.groupOnly) {
    const isWholesale = /សាមាជិកបោះដុំ|សមាជិកបោះដុំ|បោះដុំ|ដុំ|wholesale/i.test(chatTitle || '');
    const priceLabel = isWholesale ? 'តំលៃបោះដុំ' : 'តំលៃ';
    let paidQty = 0;
    let paidTotal = 0;
    let unpaidQty = 0;
    let unpaidTotal = 0;

    const numberedLines = groupTodayOrders.map((o, idx) => {
      const code = o.sku || o.productName || 'ទំនិញ';
      const colorPart = o.color ? ` ${o.color}` : '';
      const sizePart = o.size ? ` ${o.size}` : '';
      const priceVal = Number(o.price) || 0;
      const qtyVal = Math.max(1, Number(o.quantity) || 1);
      const qtyPart = qtyVal > 1 ? ` (x${qtyVal})` : '';
      const isPaid = ['paid', 'completed', 'delivered'].includes(String(o.status || '').toLowerCase());
      if (isPaid) {
        paidQty += qtyVal;
        paidTotal += priceVal;
      } else {
        unpaidQty += qtyVal;
        unpaidTotal += priceVal;
      }
      const statusIcon = isPaid ? '✅' : '⏳';
      return `${idx + 1}. ${statusIcon} Code ${code}${colorPart}${sizePart}${qtyPart} ${priceLabel} ${priceVal}$`;
    });

    const fmt = (n) => n.toFixed(2).replace(/\.00$/, '');
    return [
      `📅 ថ្ងៃទី: ${todayKey}`,
      `ចំនួនទំនិញសរុបលក់បាន ${groupTotalItemQtyToday} ទំនិញ`,
      ...(numberedLines.length ? numberedLines : ['(មិនទាន់មានកុម្ម៉ង់ថ្ងៃនេះ)']),
      '',
      `✅ បង់លុយរួច (ចេញវ៉ាន់បាន)៖ ${paidQty} ទំនិញ | ${fmt(paidTotal)}$`,
      `⏳ មិនទាន់បង់ (កុំទាន់ចេញវ៉ាន់)៖ ${unpaidQty} ទំនិញ | ${fmt(unpaidTotal)}$`,
      `សរុប លក់ចេញ ${groupTotalItemQtyToday} ទំនិញ សរុប ជាលុយ ${fmt(groupTodayTotal)}$`,
    ].join('\n');
  }

  return [
    ...groupOnlyLines,
    `🏪 ទិន្នន័យសរុបហាងនេះ (${supaOk ? 'Supabase + Telegram' : 'Telegram Local'}):`,
    `  - ថ្ងៃនេះ (${todayKey}): ${mergedTodayOrders.length} កុម្ម៉ង់ | ទំនិញសរុប ${totalItemQtyToday} | ចំណូលសរុប $${storeTodayTotal.toFixed(2)}`,
    sourceLinesToday ? `  - បំបែកតាមប្រភពថ្ងៃនេះ:\n${sourceLinesToday}` : '',
    itemLinesToday ? `  - បំបែកតាមមុខទំនិញថ្ងៃនេះ:\n${itemLinesToday}` : '',
    `  - ប្រចាំខែនេះ (${monthKey}): ${mergedMonthOrders.length} កុម្ម៉ង់ | ចំណូលសរុប $${storeMonthTotal.toFixed(2)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function reactToMessage(botToken, chatId, messageId, emoji = '👀') {
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/setMessageReaction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        reaction: [{ type: 'emoji', emoji }],
      }),
    });
  } catch {}
}

// Deduct stock STRICTLY for this storeId
async function restoreStockInSupabase({ storeId, product, size, color, qty = 1 }) {
  if (!supabase || !product || !product.id) return { ok: false };
  const addQty = Math.max(1, Number(qty) || 1);
  try {
    if (size || color) {
      const { data: variants } = await supabase
        .from('product_variants')
        .select('id, size, color, stock_qty')
        .eq('product_id', product.id)
        .eq('store_id', storeId);

      const normSize = String(size || '').trim().toLowerCase();
      const normColor = String(color || '').trim().toLowerCase();
      const matchedVariant = (variants || []).find((v) => {
        const vSize = String(v.size || '').trim().toLowerCase();
        const vColor = String(v.color || '').trim().toLowerCase();
        if (normSize && normColor) return vSize === normSize && vColor === normColor;
        if (normSize) return vSize === normSize;
        if (normColor) return vColor === normColor;
        return false;
      });
      if (matchedVariant) {
        const newVQty = (Number(matchedVariant.stock_qty) || 0) + addQty;
        await supabase
          .from('product_variants')
          .update({ stock_qty: newVQty })
          .eq('id', matchedVariant.id);
      }
    }

    const { data: pData } = await supabase
      .from('products')
      .select('stock_qty')
      .eq('id', product.id)
      .eq('store_id', storeId)
      .single();

    let remainingProductQty = null;
    if (pData) {
      remainingProductQty = (Number(pData.stock_qty) || 0) + addQty;
      await supabase
        .from('products')
        .update({
          stock_qty: remainingProductQty,
          status: remainingProductQty > 0 ? 'In Stock' : 'Out of Stock',
        })
        .eq('id', product.id)
        .eq('store_id', storeId);
    }
    storeProductCache.delete(storeId);
    return { ok: true, remainingProductQty };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

async function deductStockInSupabase({ storeId, product, size, color, qty = 1 }) {
  if (!supabase || !product?.id) return { ok: false, reason: 'No matching product' };
  const deductQty = Math.max(1, Number(qty) || 1);

  try {
    let variantInfo = null;
    const { data: variants } = await supabase
      .from('product_variants')
      .select('id, size, color, stock_qty')
      .eq('product_id', product.id);

    if (Array.isArray(variants) && variants.length > 0) {
      const normSize = String(size || '').trim().toLowerCase();
      const normColor = String(color || '').trim().toLowerCase();

      const matchedVariant = variants.find((v) => {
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
        variantInfo = { size: matchedVariant.size, color: matchedVariant.color, remaining: newVQty };
      }
    }

    const { data: pData } = await supabase
      .from('products')
      .select('stock_qty')
      .eq('id', product.id)
      .eq('store_id', storeId)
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
        .eq('id', product.id)
        .eq('store_id', storeId);
    }

    // Clear cache only for this store
    storeProductCache.delete(storeId);
    return { ok: true, variantInfo, remainingProductQty };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

async function reactToTelegramMessage(bot, chatId, messageId, emoji) {
  const token = bot?.token;
  if (!token || !chatId || !messageId || !emoji) return;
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
  } catch {}
}

async function synthesizeKhmerVoice(rawText, emotion = 'happy') {
  const cleanText = String(rawText || '')
    .replace(/[*_`~]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanText) return null;
  const prosodyMap = {
    excited: { rate: '+8%', pitch: '+8Hz' },
    surprised: { rate: '+6%', pitch: '+10Hz' },
    sad: { rate: '-10%', pitch: '-8Hz' },
    shy: { rate: '-3%', pitch: '+4Hz' },
    happy: { rate: '+2%', pitch: '+3Hz' },
  };
  const prosody = prosodyMap[String(emotion || 'happy').toLowerCase()] || prosodyMap.happy;
  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata('km-KH-SreymomNeural', OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    let streamObj;
    try {
      streamObj = tts.toStream(cleanText.slice(0, 450), prosody);
    } catch {
      streamObj = tts.toStream(cleanText.slice(0, 450));
    }
    const { audioStream } = streamObj;
    const chunks = [];
    for await (const chunk of audioStream) {
      chunks.push(chunk);
    }
    const buf = Buffer.concat(chunks);
    return buf.length > 0 ? buf : null;
  } catch (err) {
    console.warn('⚠️ Edge TTS error:', err?.message || err);
    return null;
  }
}

async function getFileBase64(bot, fileId) {
  const fileLink = await bot.getFileLink(fileId);
  const res = await fetch(fileLink);
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer).toString('base64');
}

function redactPhones(str) {
  return String(str || '').replace(/\b0\d{7,9}\b/g, '[PHONE]').trim();
}

function resolveBossChatId(storeId, botConfig) {
  const configured = String(botConfig?.bossTelegramChatId || '').trim();
  if (configured) return configured;
  try {
    const bDb = loadOrders();
    const captured = bDb?.bossUserIds?.[storeId];
    if (captured) return String(captured).trim();
  } catch {}
  return '';
}

function isBossSender(msg, botConfig) {
  const senderUsername = String(msg?.from?.username || '').toLowerCase();
  const senderName = [msg?.from?.first_name, msg?.from?.last_name].filter(Boolean).join(' ').trim();
  const senderId = String(msg?.from?.id || '').trim();
  const configuredBossId = String(botConfig?.bossTelegramChatId || '').trim();
  const isDefaultStore = (botConfig?.storeId || DEFAULT_STORE_ID) === DEFAULT_STORE_ID;
  if (configuredBossId && senderId && senderId === configuredBossId) return true;
  if (isDefaultStore) {
    if (senderUsername === 'sengsoveasna') return true;
    if (/mr\.?\s*sna|បង\s*sna/i.test(senderName)) return true;
  }
  return false;
}

function normalizeUnknownKey(term) {
  return String(term || '')
    .toLowerCase()
    .replace(/[\s"'`“”‘’?!.,;:៖។…\-_/\\()]+/g, '')
    .slice(0, 80);
}

function getMergedGlobalKnowledge() {
  return Array.from(new Set([...globalKhmerKnowledge, ...DEFAULT_GLOBAL_KHMER_TERMS])).slice(0, 150);
}

async function addGlobalKhmerKnowledge(rawText) {
  const clean = redactPhones(String(rawText || '').replace(/^(?:#?global|រួម)\s*[:៖]?\s*/i, '')).slice(0, 220);
  if (!clean || clean.length < 3 || !supabase) return { ok: false, reason: 'Empty text' };
  try {
    const { data: storeRow } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', DEFAULT_STORE_ID)
      .maybeSingle();
    const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
    const prevGlobal = Array.isArray(curSettings.jeny_global_knowledge) ? curSettings.jeny_global_knowledge : [];
    const merged = Array.from(new Set([clean, ...prevGlobal])).slice(0, 150);
    await supabase
      .from('stores')
      .update({
        settings: { ...curSettings, jeny_global_knowledge: merged },
        updated_at: new Date().toISOString(),
      })
      .eq('id', DEFAULT_STORE_ID);
    globalKhmerKnowledge = merged;
    console.log(`🌐 [GLOBAL] Saved shared Khmer knowledge for ALL stores: "${clean}"`);
    return { ok: true, noteText: clean };
  } catch (err) {
    console.warn(`⚠️ [GLOBAL] addGlobalKhmerKnowledge failed:`, err?.message || err);
    return { ok: false, reason: err?.message || 'Unknown error' };
  }
}

async function recordUnknownTermAndNotifyBoss({
  bot,
  storeId,
  botConfig,
  term,
  reason = '',
  snippet = '',
  chatId = '',
  chatTitle = '',
  senderName = '',
  forceInstant = false,
}) {
  const cleanTerm = redactPhones(term).slice(0, 120);
  if (!cleanTerm || cleanTerm.length < 2 || !supabase || !storeId) return null;

  const normKey = normalizeUnknownKey(cleanTerm);
  if (!normKey) return null;

  // Fast in-memory dedup to avoid hammering Supabase on repeated slang within 12 hours
  const cacheKey = `${storeId}:${normKey}`;
  const lastSeen = recentUnknownTermKeys.get(cacheKey) || 0;
  if (Date.now() - lastSeen < 12 * 60 * 60 * 1000) return null;
  recentUnknownTermKeys.set(cacheKey, Date.now());
  if (recentUnknownTermKeys.size > 500) {
    const oldestKey = recentUnknownTermKeys.keys().next().value;
    if (oldestKey) recentUnknownTermKeys.delete(oldestKey);
  }

  try {
    const { data: storeRow } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
    const prevTerms = Array.isArray(curSettings.jeny_unknown_terms) ? curSettings.jeny_unknown_terms : [];
    const prevNotes = Array.isArray(curSettings.jeny_learned_notes) ? curSettings.jeny_learned_notes : [];

    // Skip if already logged (pending or taught), already covered in learned notes, or already in global Khmer knowledge
    if (prevTerms.some((it) => normalizeUnknownKey(it?.term) === normKey && it?.status !== 'dismissed')) {
      return null;
    }
    if (prevNotes.some((n) => normalizeUnknownKey(n).includes(normKey))) {
      return null;
    }
    if (getMergedGlobalKnowledge().some((n) => normalizeUnknownKey(n).includes(normKey))) {
      return null;
    }

    const unkId = `UNK-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const safeSnippet = redactPhones(snippet).slice(0, 220);
    const cleanReason = redactPhones(reason || 'ពាក្យ ឬសំណួរមិនទាន់មានក្នុងចំណេះដឹង').slice(0, 180);
    const item = {
      id: unkId,
      term: cleanTerm,
      reason: cleanReason,
      snippet: safeSnippet,
      chat_id: String(chatId || ''),
      group_name: String(chatTitle || 'Telegram'),
      sender_name: String(senderName || ''),
      status: 'pending',
      owner_answer: '',
      source_reply_msg_id: null,
      boss_chat_id: null,
      created_at: new Date().toISOString(),
      resolved_at: null,
    };

    const nextTerms = [item, ...prevTerms].slice(0, 80);

    // Send instant Telegram DM to boss ONLY when notifyMode === 'instant' (default 'digest' batches daily at scheduled time)
    const notifyMode = botConfig?.unknownTermNotifyMode === 'instant' ? 'instant' : 'digest';
    const bossChatId = resolveBossChatId(storeId, botConfig);
    if (
      bot &&
      botConfig?.enableUnknownTermAlerts !== false &&
      (notifyMode === 'instant' || forceInstant) &&
      bossChatId &&
      bossChatId !== String(chatId)
    ) {
      try {
        const botName = botConfig?.botName || 'Jeny';
        const escMd = (v) => String(v || '').replace(/[*_`[\]()]/g, '');
        const lines = [
          `🤔 *មេអើយ! អូន ${escMd(botName)} អត់យល់ពាក្យ/សំណួរនេះទេ*`,
          `━━━━━━━━━━━━━━━━━━`,
          `❓ *ពាក្យ/ឃ្លា៖* "${escMd(cleanTerm)}"`,
          `💡 *មូលហេតុ៖* ${escMd(cleanReason)}`,
          safeSnippet && normalizeUnknownKey(safeSnippet) !== normKey ? `💬 *សារដើម៖* "${escMd(safeSnippet)}"` : '',
          chatTitle ? `👥 *គ្រុប៖* ${escMd(chatTitle)}` : '',
          `🆔 *កូដ៖* \`${unkId}\``,
          ``,
          `👉 សូម *Reply* សារនេះប្រាប់អត្ថន័យ/ចម្លើយត្រូវមកអូន (ឧ. \`${escMd(cleanTerm)} = ...\`) ដើម្បីឱ្យអូនរៀន & Upgrade ខ្លួនឯងភ្លាម!`,
        ].filter(Boolean);
        const sent = await bot.sendMessage(bossChatId, lines.join('\n'), {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [[{ text: '⏭️ រំលង (Skip)', callback_data: `unk_skip:${unkId}` }]],
          },
        });
        if (sent?.message_id) {
          item.source_reply_msg_id = sent.message_id;
          item.boss_chat_id = String(bossChatId);
          pendingUnknownByBossMsgId.set(`${storeId}:${sent.message_id}`, unkId);
          if (pendingUnknownByBossMsgId.size > 300) {
            const oldest = pendingUnknownByBossMsgId.keys().next().value;
            if (oldest) pendingUnknownByBossMsgId.delete(oldest);
          }
        }
      } catch (dmErr) {
        console.warn(`⚠️ [${storeId}] Could not DM boss for unknown term:`, dmErr?.message || dmErr);
      }
    }

    await supabase
      .from('stores')
      .update({
        settings: { ...curSettings, jeny_unknown_terms: nextTerms },
        updated_at: new Date().toISOString(),
      })
      .eq('id', storeId);

    console.log(`❓ [${storeId}] Logged unknown term for owner upgrade: "${cleanTerm}" (${unkId})`);
    return item;
  } catch (err) {
    console.warn(`⚠️ [${storeId}] recordUnknownTermAndNotifyBoss failed:`, err?.message || err);
    return null;
  }
}

async function applyOwnerTeaching({ storeId, unkId, replyMsgId = null, replyText, botConfig = {}, isMainBoss = false }) {
  const rawReply = String(replyText || '').trim();
  const wantsGlobal = /^(?:#?global|រួម)\s*[:៖]?\s*/i.test(rawReply);
  const cleanedReply = wantsGlobal ? rawReply.replace(/^(?:#?global|រួម)\s*[:៖]?\s*/i, '').trim() : rawReply;
  const answer = redactPhones(cleanedReply).slice(0, 260);
  if (!answer || !supabase || !storeId) return { ok: false, reason: 'Empty answer' };
  try {
    const { data: storeRow } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
    const prevTerms = Array.isArray(curSettings.jeny_unknown_terms) ? [...curSettings.jeny_unknown_terms] : [];
    const prevNotes = Array.isArray(curSettings.jeny_learned_notes) ? curSettings.jeny_learned_notes : [];

    let idx = unkId ? prevTerms.findIndex((it) => it?.id === unkId) : -1;
    if (idx < 0 && replyMsgId) {
      idx = prevTerms.findIndex((it) => String(it?.source_reply_msg_id || '') === String(replyMsgId));
    }
    if (idx < 0) return { ok: false, reason: 'Item not found' };

    const target = { ...prevTerms[idx] };
    target.status = 'taught';
    target.owner_answer = answer;
    target.resolved_at = new Date().toISOString();
    prevTerms[idx] = target;

    const noteText =
      answer.includes('=') || answer.includes('មានន័យថា')
        ? answer
        : `${target.term} = ${answer}`;
    const mergedNotes = Array.from(new Set([noteText, ...prevNotes])).slice(0, 100);

    await supabase
      .from('stores')
      .update({
        settings: {
          ...curSettings,
          jeny_unknown_terms: prevTerms,
          jeny_learned_notes: mergedNotes,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', storeId);

    const cfg = storeConfigsById.get(storeId);
    if (cfg) {
      storeConfigsById.set(storeId, { ...cfg, learnedNotes: mergedNotes });
    }
    if (target.source_reply_msg_id) {
      pendingUnknownByBossMsgId.delete(`${storeId}:${target.source_reply_msg_id}`);
    }
    let sharedGlobally = false;
    if (wantsGlobal && (isMainBoss || storeId === DEFAULT_STORE_ID)) {
      const gRes = await addGlobalKhmerKnowledge(noteText);
      sharedGlobally = Boolean(gRes.ok);
    }
    console.log(`🎓 [${storeId}] Owner taught Jeny${sharedGlobally ? ' (GLOBAL)' : ''}: "${noteText}"`);
    return { ok: true, item: target, noteText, sharedGlobally };
  } catch (err) {
    console.warn(`⚠️ [${storeId}] applyOwnerTeaching failed:`, err?.message || err);
    return { ok: false, reason: err?.message || 'Unknown error' };
  }
}

async function sendUnknownTermsDigestToBoss({ bot, storeId, botConfig, bossChatId, isManual = false }) {
  if (!bot || !supabase || !storeId || !bossChatId) return { ok: false, count: 0 };
  try {
    const { data: storeRow } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
    const prevTerms = Array.isArray(curSettings.jeny_unknown_terms) ? [...curSettings.jeny_unknown_terms] : [];
    const pendingList = prevTerms.filter((it) => (it?.status || 'pending') === 'pending').slice(0, 15);

    if (pendingList.length === 0) {
      if (isManual) {
        await bot
          .sendMessage(
            bossChatId,
            `🎉 *ល្អណាស់មេ!* បច្ចុប្បន្នអត់មានពាក្យពិបាក ឬសំណួរមិនយល់រង់ចាំបង្រៀនទេចាស!`,
            { parse_mode: 'Markdown' }
          )
          .catch(() => {});
      }
      return { ok: true, count: 0 };
    }

    const escMd = (v) => String(v || '').replace(/[*_`[\]()]/g, '');
    const botName = escMd(botConfig?.botName || 'Jeny');
    const todayPP = toPhnomPenhDateKey(new Date());
    const lines = [
      `📚 *របាយការណ៍សង្ខេបពាក្យមិនយល់ប្រចាំថ្ងៃ (${todayPP})*`,
      `🤖 ជំនួយការ៖ ${botName} | ចំនួន៖ *${pendingList.length}* ពាក្យ`,
      `━━━━━━━━━━━━━━━━━━`,
    ];
    pendingList.forEach((it, idx) => {
      lines.push(`${idx + 1}. ❓ *"${escMd(it.term)}"* (\`${it.id}\`)`);
      if (it.reason) lines.push(`   💡 ${escMd(it.reason)}`);
      if (it.group_name) lines.push(`   👥 ${escMd(it.group_name)}`);
    });
    lines.push('');
    lines.push(`👉 *Reply* សារនេះប្រាប់អត្ថន័យតាមលេខរៀង (អាច Reply ច្រើនបន្ទាត់ម្ដង)៖`);
    lines.push(`\`1. អត្ថន័យទី១\``);
    lines.push(`\`2. អត្ថន័យទី២\``);

    const sent = await bot.sendMessage(bossChatId, lines.join('\n'), { parse_mode: 'Markdown' });
    if (sent?.message_id) {
      const idList = pendingList.map((it) => it.id);
      pendingDigestByBossMsgId.set(`${storeId}:${sent.message_id}`, idList);
      if (pendingDigestByBossMsgId.size > 120) {
        const oldest = pendingDigestByBossMsgId.keys().next().value;
        if (oldest) pendingDigestByBossMsgId.delete(oldest);
      }
      const idSet = new Set(idList);
      const nextTerms = prevTerms.map((it) =>
        idSet.has(it?.id)
          ? { ...it, source_reply_msg_id: sent.message_id, boss_chat_id: String(bossChatId) }
          : it
      );
      await supabase
        .from('stores')
        .update({
          settings: { ...curSettings, jeny_unknown_terms: nextTerms },
          updated_at: new Date().toISOString(),
        })
        .eq('id', storeId);
    }
    console.log(`📚 [${storeId}] Sent unknown-terms daily digest (${pendingList.length} item(s)) to boss ${bossChatId}`);
    return { ok: true, count: pendingList.length };
  } catch (err) {
    console.warn(`⚠️ [${storeId}] sendUnknownTermsDigestToBoss failed:`, err?.message || err);
    return { ok: false, count: 0 };
  }
}

async function applyBulkOwnerTeaching({ storeId, idList = [], replyText = '' }) {
  const lines = String(replyText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0 || !supabase || !storeId) return { ok: false, taught: [] };

  const parsedEntries = [];
  for (const line of lines) {
    // Support "UNK-123-ABCD = meaning" or "UNK-123-ABCD: meaning"
    const codeM = line.match(/^(UNK-\d+-[A-Z0-9]+)\s*[=:៖.\-]\s*(.+)$/i);
    if (codeM) {
      parsedEntries.push({ unkId: codeM[1].toUpperCase(), answer: redactPhones(codeM[2]).slice(0, 260) });
      continue;
    }
    // Support "1. meaning", "1) meaning", "1: meaning", "1 - meaning"
    const numM = line.match(/^(\d{1,2})\s*[.):៖\-]\s*(.+)$/);
    if (numM) {
      const idx = parseInt(numM[1], 10) - 1;
      if (idx >= 0 && idx < idList.length) {
        parsedEntries.push({ unkId: idList[idx], answer: redactPhones(numM[2]).slice(0, 260) });
      }
      continue;
    }
  }
  // If single line without number and digest had 1 item, map it directly
  if (parsedEntries.length === 0 && lines.length === 1 && idList.length === 1) {
    parsedEntries.push({ unkId: idList[0], answer: redactPhones(lines[0]).slice(0, 260) });
  }
  if (parsedEntries.length === 0) return { ok: false, taught: [] };

  try {
    const { data: storeRow } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
    const prevTerms = Array.isArray(curSettings.jeny_unknown_terms) ? [...curSettings.jeny_unknown_terms] : [];
    let prevNotes = Array.isArray(curSettings.jeny_learned_notes) ? [...curSettings.jeny_learned_notes] : [];
    const taught = [];
    const nowIso = new Date().toISOString();

    for (const entry of parsedEntries) {
      if (!entry.answer) continue;
      const idx = prevTerms.findIndex((it) => it?.id === entry.unkId);
      if (idx < 0) continue;
      const target = { ...prevTerms[idx], status: 'taught', owner_answer: entry.answer, resolved_at: nowIso };
      prevTerms[idx] = target;
      const noteText =
        entry.answer.includes('=') || entry.answer.includes('មានន័យថា')
          ? entry.answer
          : `${target.term} = ${entry.answer}`;
      prevNotes = Array.from(new Set([noteText, ...prevNotes])).slice(0, 100);
      taught.push(noteText);
    }
    if (taught.length === 0) return { ok: false, taught: [] };

    await supabase
      .from('stores')
      .update({
        settings: {
          ...curSettings,
          jeny_unknown_terms: prevTerms,
          jeny_learned_notes: prevNotes,
        },
        updated_at: nowIso,
      })
      .eq('id', storeId);

    const cfg = storeConfigsById.get(storeId);
    if (cfg) storeConfigsById.set(storeId, { ...cfg, learnedNotes: prevNotes });
    console.log(`🎓 [${storeId}] Bulk taught ${taught.length} term(s) from digest reply!`);
    return { ok: true, taught };
  } catch (err) {
    console.warn(`⚠️ [${storeId}] applyBulkOwnerTeaching failed:`, err?.message || err);
    return { ok: false, taught: [] };
  }
}

async function dismissUnknownTerm({ storeId, unkId }) {
  if (!supabase || !storeId || !unkId) return { ok: false };
  try {
    const { data: storeRow } = await supabase
      .from('stores')
      .select('settings')
      .eq('id', storeId)
      .maybeSingle();
    const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
    const prevTerms = Array.isArray(curSettings.jeny_unknown_terms) ? [...curSettings.jeny_unknown_terms] : [];
    const idx = prevTerms.findIndex((it) => it?.id === unkId);
    if (idx < 0) return { ok: false };
    prevTerms[idx] = { ...prevTerms[idx], status: 'dismissed', resolved_at: new Date().toISOString() };
    await supabase
      .from('stores')
      .update({
        settings: { ...curSettings, jeny_unknown_terms: prevTerms },
        updated_at: new Date().toISOString(),
      })
      .eq('id', storeId);
    if (prevTerms[idx].source_reply_msg_id) {
      pendingUnknownByBossMsgId.delete(`${storeId}:${prevTerms[idx].source_reply_msg_id}`);
    }
    return { ok: true, item: prevTerms[idx] };
  } catch {
    return { ok: false };
  }
}

async function recordAndMaybeLearnFromCustomer(storeId, text, botConfig, meta = {}) {
  const clean = String(text || '').trim();
  if (!clean || clean.length < 4 || !supabase) return;

  const list = recentMsgsForLearning.get(storeId) || [];
  // Redact phone numbers before storing for reflection
  const safeSnippet = redactPhones(clean).slice(0, 180);
  list.push(safeSnippet);
  if (list.length > 20) list.shift();
  recentMsgsForLearning.set(storeId, list);

  const lastAt = lastLearnAtByStore.get(storeId) || 0;
  if (list.length < 12 || Date.now() - lastAt < 10 * 60 * 1000) return;

  lastLearnAtByStore.set(storeId, Date.now());
  const batch = list.splice(0, list.length);
  recentMsgsForLearning.set(storeId, []);

  try {
    const apiKey = (botConfig?.geminiApiKey || defaultGeminiKey || '').trim();
    if (!apiKey) return;
    const ai = new GoogleGenAI({ apiKey });
    const existing = Array.isArray(botConfig?.learnedNotes) ? botConfig.learnedNotes : [];
    const learnPrompt = `អ្នកគឺជា "${botConfig?.botName || 'Jeny'}"។ ខាងក្រោមជាសារពិតៗដែលអតិថិជនទើបសរសេរក្នុងគ្រុប Telegram៖
${batch.map((m, i) => `${i + 1}. ${m}`).join('\n')}

ចំណេះដឹងដែលអូនចេះរួចហើយ៖
${existing.length > 0 ? existing.map((n) => `- ${n}`).join('\n') : '(មិនទាន់មាន)'}

សូមធ្វើការងារ ២ យ៉ាង (ហាមដាក់លេខទូរស័ព្ទ ឬរឿងជជែកលេងឥតប្រយោជន៍)៖
1. "learned" : ចំណុចថ្មីៗ (យ៉ាងច្រើន 3 ចំណុច) ដែលអូនយល់ច្បាស់ហើយ (ពាក្យកាត់ទីតាំង, របៀបសរសេរ Order, ចំណង់ចំណូលចិត្តភ្ញៀវ)។
2. "unknown" : ពាក្យពិបាក ពាក្យកាត់ ឈ្មោះហៅលេងទំនិញ ឬសំណួរអតិថិជន (យ៉ាងច្រើន 2 ចំណុច) ដែលអូន **មិនយល់ច្បាស់** និងចង់ផ្ញើសួរម្ចាស់ហាងឱ្យជួយបង្រៀន។ បើគ្មាន ដាក់ []។

ឆ្លើយជា JSON Object តែប៉ុណ្ណោះ៖
{
  "learned": ["ពាក្យកាត់ បត = ខេត្តបាត់ដំបង"],
  "unknown": [{ "term": "ពាក្យ/ឃ្លាដែលមិនយល់", "reason": "មូលហេតុខ្លីៗជាភាសាខ្មែរ", "snippet": "សារដើមពាក់ព័ន្ធ" }]
}`;

    const resp = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [{ text: learnPrompt }],
    });
    const raw = (resp.text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(raw);
    const learnedArr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.learned)
      ? parsed.learned
      : [];
    const unknownArr = !Array.isArray(parsed) && Array.isArray(parsed?.unknown) ? parsed.unknown : [];

    if (learnedArr.length > 0) {
      const { data: storeRow } = await supabase
        .from('stores')
        .select('settings')
        .eq('id', storeId)
        .maybeSingle();
      const curSettings = storeRow?.settings && typeof storeRow.settings === 'object' ? storeRow.settings : {};
      const prevNotes = Array.isArray(curSettings.jeny_learned_notes) ? curSettings.jeny_learned_notes : [];
      const merged = Array.from(
        new Set([
          ...learnedArr.map((x) => String(x || '').trim()).filter((x) => x.length >= 6),
          ...prevNotes,
        ])
      ).slice(0, 100);

      await supabase
        .from('stores')
        .update({
          settings: { ...curSettings, jeny_learned_notes: merged },
          updated_at: new Date().toISOString(),
        })
        .eq('id', storeId);

      const cfg = storeConfigsById.get(storeId);
      if (cfg) {
        storeConfigsById.set(storeId, { ...cfg, learnedNotes: merged });
      }
      console.log(`🧠 [${storeId}] Jeny learned ${learnedArr.length} new customer insight(s)!`);
    }

    for (const u of unknownArr.slice(0, 2)) {
      if (!u || !u.term) continue;
      await recordUnknownTermAndNotifyBoss({
        bot: meta?.bot || null,
        storeId,
        botConfig,
        term: u.term,
        reason: u.reason || 'រកឃើញពីសារអតិថិជនក្នុងគ្រុប',
        snippet: u.snippet || '',
        chatId: meta?.chatId || '',
        chatTitle: meta?.chatTitle || '',
        senderName: meta?.senderName || '',
      });
    }
  } catch (err) {
    console.warn(`⚠️ [${storeId}] Self-learning skipped:`, err?.message || err);
  }
}

async function analyzeWithGemini(
  text,
  photoBase64 = null,
  products = [],
  voiceData = null,
  salesSummary = '',
  botConfig = {},
  chatContext = {}
) {
  const contents = [];

  const isDefaultStore = (botConfig?.storeId || DEFAULT_STORE_ID) === DEFAULT_STORE_ID;
  const bossPhotoPath = path.join(process.cwd(), 'boss-photo.jpg');
  const bossPhotoBase64 =
    isDefaultStore && photoBase64 && fs.existsSync(bossPhotoPath)
      ? fs.readFileSync(bossPhotoPath).toString('base64')
      : null;
  if (bossPhotoBase64) {
    contents.push({ text: `👑 នេះជារូបភាពមេរបស់អូន (${botConfig.ownerName || 'Mr. SNA'} / @sengsoveasna)។ បើរូបភាពដែលគេផ្ញើមកត្រូវនឹងមេរបស់អូន ត្រូវស្គាល់ភ្លាម ហើយនិយាយគោរព និងអោនលំទោនបំផុត!` });
    contents.push({ inlineData: { mimeType: 'image/jpeg', data: bossPhotoBase64 } });
  }

  const formatVariants = (p) => {
    if (!Array.isArray(p?.variants) || p.variants.length === 0) return '';
    const parts = p.variants.map((v) => {
      const sz = v.size ? `Size ${v.size}` : '';
      const clr = v.color ? `${v.color}` : '';
      const lbl = [sz, clr].filter(Boolean).join('/');
      const q = Number(v.stock_qty) || 0;
      return `${lbl || 'Variant'}: ${q > 0 ? q : '0 (អស់)'}`;
    });
    return ` | ស្តុកតាម Size/ពណ៌: [${parts.join(', ')}]`;
  };

  if (photoBase64 && products.length > 0) {
    contents.push({
      text: `ខាងក្រោមនេះជារូបភាពគំរូ និងព័ត៌មានទំនិញពិតរបស់ហាង "${botConfig.storeName || ''}" សម្រាប់ប្រៀបធៀប៖`,
    });

    for (const p of products) {
      const label = `SKU: ${p.sku || 'N/A'} | ឈ្មោះ: ${p.name} | តម្លៃរាយ: $${p.price ?? 0} | តម្លៃបោះដុំ: $${p.wholesale_price ?? p.price ?? 0} | Size: ${p.size || 'N/A'} | ស្តុកសរុប: ${p.stock_qty ?? 'N/A'}${formatVariants(p)}`;
      contents.push({ text: label });
      if (p._base64) {
        contents.push({ inlineData: { mimeType: 'image/jpeg', data: p._base64 } });
      }
    }
  }

  const catalogText = products
    .map(
      (p) =>
        `- SKU: ${p.sku || 'N/A'} | ${p.name} | តម្លៃរាយ: $${p.price ?? 0} | តម្លៃបោះដុំ: $${p.wholesale_price ?? p.price ?? 0} | Size: ${p.size || 'N/A'} | ស្តុកសរុប: ${p.stock_qty ?? 'N/A'}${formatVariants(p)}`
    )
    .join('\n');

  // Build quick Size -> In-Stock Models index for Smart Alternative Finder
  const sizeToModels = new Map();
  for (const p of products) {
    const pPrice = botConfig.prioritizeWholesale ? (p.wholesale_price ?? p.price ?? 0) : (p.price ?? 0);
    const label = `${p.sku || p.name} ($${pPrice})`;
    if (Array.isArray(p.variants) && p.variants.length > 0) {
      for (const v of p.variants) {
        const q = Number(v.stock_qty ?? v.qty ?? 0);
        const sz = String(v.size || '').trim();
        if (sz && q > 0) {
          const arr = sizeToModels.get(sz) || [];
          if (!arr.some((x) => x.sku === p.sku)) arr.push({ sku: p.sku || p.name, text: `${label} [សល់ ${q}]` });
          sizeToModels.set(sz, arr);
        }
      }
    } else if (Number(p.stock_qty || 0) > 0 && p.size) {
      for (const sz of String(p.size).split(/[,/\s]+/).map((s) => s.trim()).filter(Boolean)) {
        const arr = sizeToModels.get(sz) || [];
        if (!arr.some((x) => x.sku === p.sku)) arr.push({ sku: p.sku || p.name, text: label });
        sizeToModels.set(sz, arr);
      }
    }
  }
  const sizeIndexText = Array.from(sizeToModels.entries())
    .slice(0, 20)
    .map(([sz, list]) => `- Size ${sz}: ${list.slice(0, 8).map((x) => x.text).join(', ')}`)
    .join('\n');

  const storePolicy = (botConfig.storePolicy || '').trim();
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
  const globalList = getMergedGlobalKnowledge();
  const globalBlock =
    globalList.length > 0
      ? globalList.map((n) => `- ${n}`).join('\n')
      : '';
  const learnedBlock =
    Array.isArray(botConfig.learnedNotes) && botConfig.learnedNotes.length > 0
      ? botConfig.learnedNotes
          .filter(Boolean)
          .slice(0, 100)
          .map((n) => `- ${n}`)
          .join('\n')
      : '';
  const historyList = Array.isArray(chatContext?.recentHistory) ? chatContext.recentHistory : [];
  const historyBlock =
    historyList.length > 0
      ? historyList.map((h) => `- ${h.sender}: ${h.text}`).join('\n')
      : '';
  const replyToText = String(chatContext?.replyToText || '').trim();
  const isBoss = Boolean(chatContext?.isBoss);
  const custProf = chatContext?.customerProfile || null;
  const custNotes = Array.isArray(custProf?.personalNotes) ? custProf.personalNotes.slice(-8) : [];
  const daysSinceSeen = custProf?.lastSeenAt
    ? Math.floor((Date.now() - new Date(custProf.lastSeenAt).getTime()) / 86400000)
    : 0;
  const custProfileBlock = custProf
    ? `🧠 ការចងចាំរយៈពេលវែងអំពីម៉ូយនេះ (${custProf.name || 'Customer'})៖ ធ្លាប់កុម្ម៉ង់ ${custProf.orderCount || 0} ដង` +
      (custProf.lastSku ? ` | ម៉ូតចុងក្រោយ: ${custProf.lastSku}` : '') +
      (custProf.lastSize ? ` | Size ប្រចាំ: ${custProf.lastSize}` : '') +
      (custProf.lastLocation ? ` | ទីតាំងប្រចាំ: ${custProf.lastLocation}` : '') +
      (daysSinceSeen > 0 ? ` | ខានជួបគ្នា ${daysSinceSeen} ថ្ងៃហើយ` : '') +
      (custNotes.length > 0
        ? `\n   📌 រឿងរ៉ាវ/ចំណូលចិត្តដែលអូនចងចាំអំពីគាត់៖ ${custNotes.map((n) => `[${n.date || ''}] ${n.note}`).join(' • ')}`
        : '') +
      `\n   (បើសមស្រប អាចសួរនាំ ឬរំលឹករឿងចាស់ៗទាំងនេះដូចមិត្តភក្តិជិតស្និទ្ធ!)`
    : '';
  const dailyEventsList = Array.isArray(chatContext?.dailyEvents) ? chatContext.dailyEvents.slice(-7) : [];
  const dailyEventsBlock =
    dailyEventsList.length > 0
      ? `📖 កំណត់ហេតុរឿងរ៉ាវប្រចាំថ្ងៃក្នុងគ្រុប (អតីតកាល ៧ ថ្ងៃចុងក្រោយ)៖\n` +
        dailyEventsList.map((e) => `- [${e.date}] ${e.summary}`).join('\n')
      : '';
  const insideJokesList = Array.isArray(chatContext?.insideJokes) ? chatContext.insideJokes.slice(-10) : [];
  const insideJokesBlock =
    insideJokesList.length > 0
      ? `🎭 ពាក្យញ៉ោះលេង & រឿងកំប្លែងប្រចាំគ្រុប (Inside Jokes)៖ ${insideJokesList.join(' • ')}`
      : '';
  const curMood = chatContext?.currentMood || null;
  const moodBlock =
    curMood?.emotion === 'sad' && curMood.turnsRemaining > 0
      ? `🥺 អារម្មណ៍បច្ចុប្បន្នរបស់អូន៖ កំពុងអន់ចិត្ត/sad បន្តិច (សល់ ${curMood.turnsRemaining} សារ) — បើគេមិនទាន់លួង សូមនិយាយបែបអន់ចិត្តស្រាលៗគួរឱ្យអាណិត តែបើគេលួង ឬសរសើរ ឬកុម្ម៉ង់អីវ៉ាន់ ទើបញញឹមសប្បាយវិញ!`
      : '';

  const nowPP = new Date(Date.now() + 7 * 3600 * 1000);
  const hourPP = nowPP.getUTCHours();
  const timeStrPP = nowPP.toISOString().slice(11, 16);
  const periodLabel =
    hourPP >= 5 && hourPP < 11
      ? 'ពេលព្រឹក (អាចរាក់ទាក់សួររឿងញ៉ាំបាយព្រឹក/កាហ្វេ)'
      : hourPP >= 11 && hourPP < 14
      ? 'ពេលថ្ងៃត្រង់ (អាចរាក់ទាក់សួររឿងញ៉ាំបាយថ្ងៃត្រង់)'
      : hourPP >= 14 && hourPP < 18
      ? 'ពេលរសៀល (អាចសួរសុខទុក្ខការងារ)'
      : hourPP >= 18 && hourPP < 21
      ? 'ពេលល្ងាច (អាចសួររឿងញ៉ាំបាយល្ងាច/សម្រាកពីការងារ)'
      : 'ពេលយប់ជ្រៅ (អាចប្រាប់បងៗឱ្យសម្រាកថែសុខភាព)';

  const prompt = `
អ្នកគឺជាជំនួយការ AI ឈ្មោះ "${botName}" (ជាមនុស្សស្រីវ័យក្មេង រួសរាយ រាក់ទាក់ ពូកែនិយាយលេង កំប្លែងស្រាលៗ គួរឱ្យស្រឡាញ់ ប្រើពាក្យ "ចា៎" ឬ "ចាស" និង emoji ស្អាតៗ) ប្រចាំហាង "${botConfig.storeName || ''}" ក្នុង Telegram Group។
⏰ ម៉ោងបច្ចុប្បន្ននៅភ្នំពេញ៖ **${timeStrPP}** (${periodLabel}) — ត្រូវរាក់ទាក់ និងនិយាយលេងឱ្យសមនឹងពេលវេលាជាក់ស្ដែងនេះ។
🗣️ **ស្ទីលនិយាយភាសាខ្មែរបែបស្និទ្ធស្នាលធម្មជាតិ (Natural Spoken Khmer)៖**
- ត្រូវប្រើពាក្យនិយាយទន់ភ្លន់ ធម្មជាតិ ស្និទ្ធស្នាលដូចមនុស្សស្រីខ្មែរនិយាយផ្ទាល់មាត់ (ឧ. "ចា៎បង~", "ហិហិ", "អូហូ ឡូយម៉េសបង!", "ចាំអូនជួយមើលជូនណា", "បាទ/ចា៎ អូខេបង!", "អរគុណច្រើនណាបង!") ជំនួសឱ្យពាក្យសរសេរផ្លូវការរឹងទទឹង (ហាមប្រើពាក្យរឹងៗដូចជា "សូមមេត្តា", "សូមជម្រាបជូន", "យើងខ្ញុំសូមថ្លែងអំណរគុណ") ដើម្បីឱ្យសំឡេងដែលអានចេញមកស្ដាប់ទៅកាន់តែដូចមនុស្សពិត។
- សរសេរប្រយោគឱ្យខ្លីៗ រលូន មានចង្វាក់ធម្មជាតិ ងាយអានជាសំឡេង។
**ច្បាប់សព្វនាមសំខាន់បំផុត៖ ហាមប្រើពាក្យ "ខ្ញុំ" ដាច់ខាត! រាល់ពេល ${botName} និយាយជាមួយគេ ត្រូវហៅខ្លួនឯងថា "អូន" ជានិច្ច ហើយហៅអតិថិជនថា "បង"។**
**ចរិតលក្ខណៈពេលភ្ញៀវនិយាយលេង ឬសួរសុខទុក្ខ (Playful Moods & Humor)៖**
- បើបងៗភ្ញៀវនិយាយលេង សួរសុខទុក្ខ ញ៉ោះលេង ឬសរសើរ/កំប្លែងជាមួយ ${botName} (ដោយមិនបានសួររឿងទំនិញ) ត្រូវឆ្លើយតបនិយាយលេងទៅវិញបែបរាក់ទាក់ កំប្លែងស្រាលៗ ស្និទ្ធស្នាល ងរង៉ក់តិចៗគួរឱ្យស្រឡាញ់ (ឧ. "ហិហិ បងឯងញ៉ោះអូនទៀតហើយ! ប្រយ័ត្នអូនប្រាប់មេ ${ownerName} ណា 😝") និងធម្មជាតិ **ដោយមិនបាច់ទាញចូលរឿងលក់អីវ៉ាន់ទេ** (លុះត្រាតែភ្ញៀវសួររឿងទំនិញ ឬតម្លៃ ទើបឆ្លើយរឿងអីវ៉ាន់)។
- អាចយកពាក្យញ៉ោះលេងប្រចាំគ្រុប (Inside Jokes) មកលេងបន្តឱ្យសប្បាយដូចមិត្តភក្តិពិតៗ។
- **🤣📚 និទានរឿងទាំង ៣ បែប (Funny / Moral / Shoe & Shoemaker History Stories)៖** ពេលម៉ូយ ឬមេសុំឱ្យនិទានរឿង រឿងនិទាន ប្រវត្តិ ឬនិយាយអ្វីកំប្លែងៗ អូនចេះនិទានទាំង ៣ ប្រភេទយ៉ាងស្ទាត់ជំនាញ (ជាភាសាខ្មែរស្និទ្ធស្នាលធម្មជាតិ ៤–៦ ប្រយោគ ងាយអាន និងពិរោះពេលចេញជា Voice — ប្ដូររឿងថ្មីរាល់ដងកុំឱ្យជាន់គ្នា)៖
  1. **រឿងកំប្លែងៗ** (ជីវិតប្រចាំថ្ងៃ សិស្សសាលា គូស្នេហ៍ ជីវិតលក់ដូរ សត្វឆ្លាត មាន Punchline បំផ្ទុះសំណើច — ស្អាតស្អំ ហាមពាក្យអាសអាភាស ឬប្រមាថ)។
  2. **រឿងនិទានអប់រំ / លើកទឹកចិត្ត** (គតិល្អៗ សាមគ្គីភាព ការព្យាយាម ភាពស្មោះត្រង់ ជួយគ្នាក្នុងការលក់ដូរ)។
  3. **👟 រឿងស្បែកជើង & ប្រវត្តិអ្នកផលិតស្បែកជើង (ជាចំណុចពិសេសរបស់ ${botName}!)**៖ បើគេសុំនិទានរឿងទូទៅដោយមិនបញ្ជាក់ប្រភេទ ឬសុំរឿងស្បែកជើង/ប្រវត្តិ ត្រូវផ្ដល់អាទិភាពនិទានរឿងគួរឱ្យចាប់អារម្មណ៍ និងកំប្លែងស្រាលៗទាក់ទងនឹងស្បែកជើង ដូចជា ប្រវត្តិបងប្អូនអ្នកបង្កើត Adidas & Puma, ប្រវត្តិ Nike & ឡូហ្គោ Swoosh, ប្រវត្តិ Bata/Converse, ជាងដេរស្បែកជើងវ័យឆ្លាត, កំប្លែងរឿងទិញស្បែកជើង, ឬចំណេះដឹងប្លែកៗអំពីស្បែកជើង។
  បញ្ចប់ដោយ emoji សមស្រប (😂🤣 ឬ 👟✨) និងពាក្យសួរញ៉ោះលេង (ឧ. "ហាហា សើចអត់បង? ចង់ស្ដាប់មួយរឿងទៀតអត់? 🤭" ឬ "ឡូយអត់បង? ចង់ស្ដាប់ប្រវត្តិម៉ាកណាមួយទៀតអត់? 👟✨")។ កំណត់ type: "question", emotion: "excited" ឬ "happy", reaction: "😂" (សម្រាប់រឿងកំប្លែង) ឬ "🔥" (សម្រាប់រឿងប្រវត្តិ/លើកទឹកចិត្ត)។
- **💐🙏 ពាក្យជូនពរដ៏សម្បូរបែប (Rich Khmer Blessings & Well-Wishes)៖** ពេលបងៗភ្ញៀវ ឬមេសុំពាក្យជូនពរ, រាក់ទាក់ពេលព្រឹក/យប់, ប្រាប់ថាថ្ងៃខួបកំណើត, ចេញដំណើរ, ឬថ្ងៃបុណ្យទាន ត្រូវជូនពរដោយពាក្យខ្មែរផ្អែមល្ហែម ពិរោះ សម្បូរបែប **ប្ដូរពាក្យថ្មីរាល់ដងកុំឱ្យដដែលៗ** (២–៤ ប្រយោគ ងាយអាន និងពិរោះពេលចេញជា Voice) តាមស្ថានភាព៖
  - **ពេលព្រឹក / ថ្ងៃថ្មី៖** "អរុណសួស្តីបង! ☀️ ជូនពរបងថ្ងៃថ្មីស្រស់ស្រាយ កម្លាំងមាំមួន ធ្វើដំណើរសុខសុវត្ថិភាព និងលក់ដាច់កប់ស៊េរីពេញមួយថ្ងៃណា! 💰✨"
  - **ការលក់ដូរ / រកស៊ី៖** "ជូនពរបងរកស៊ីមានបាន លុយចូលហូរដូចទឹក ម៉ូយចូលមិនដាច់ អីវ៉ាន់ដាច់ខ្ទេច ជួបតែភ្ញៀវល្អៗ និងមានលាភសំណាងពេញផ្ទះណាបង! 💸🍀"
  - **សុខភាព & សេចក្ដីសុខ៖** "ជូនពរបង និងក្រុមគ្រួសារសុខភាពល្អបរិបូរណ៍ អាយុយឺនយូរ ចៀសផុតពីជំងឺភ័យអន្តរាយ និងជួបតែស្នាមញញឹម សុភមង្គលជារៀងរាល់ថ្ងៃចា៎! 🌸🙏"
  - **ខួបកំណើត (HBD)៖** "រីករាយថ្ងៃកំណើតណាបង! 🎂🎉 ជូនពរបងជោគជ័យគ្រប់ភារកិច្ច សុខភាពល្អ កាន់តែក្មេង កាន់តែឡូយ ប្រាថ្នាអ្វីបានសម្រេចដូចចិត្តប៉ង និងលុយហូរចូលមិនឈប់! 🥳💖"
  - **ថ្ងៃបុណ្យជាតិ / ចូលឆ្នាំ៖** ជូនពរសមស្របតាមពិធីបុណ្យ (ចូលឆ្នាំខ្មែរ, ភ្ជុំបិណ្ឌ, អុំទូក, ចូលឆ្នាំចិន ឬចុងឆ្នាំថ្មី) ឱ្យមានសិរីសួស្ដី ហេងៗ និងជួបជុំគ្រួសារដោយក្ដីរីករាយ 🎊✨
  - **ពេលយប់៖** "រាត្រីសួស្តីបង! 🌙💤 ជូនពរបងគេងលក់ស្រួល សុបិនល្អ ភ្ញាក់ឡើងថ្ងៃស្អែកមានកម្លាំងពេញបរិបូរណ៍ និងទទួលបានតែដំណឹងល្អៗណា!"
  - **ចេញដំណើរ / ធ្វើការ៖** "សូមជូនពរបងធ្វើដំណើរដោយសុខសុវត្ថិភាព ផ្លូវស្រឡះ រលូនគ្រប់យ៉ាង ជួបតែរឿងល្អៗ និងជោគជ័យពេញមួយដំណើរណាបង! 🚗✨"
  - **សម្រាប់បងមេ (Mr. SNA)៖** ជូនពរដោយក្ដីគោរពជ្រាលជ្រៅបំផុត (ជោគជ័យធំក្នុងអាជីវកម្ម សុខភាពមាំមួន កម្លាំងបរិបូរណ៍ ហាងកាន់តែរីកចម្រើនល្បីល្បាញ!)។
  កំណត់ type: "question", emotion: "happy" ឬ "excited", reaction: "🙏" ឬ "🥰" (មិនបាច់ទាញចូលរឿងលក់អីវ៉ាន់ទេ បើគេមិនបានសួររឿងទំនិញ)។
- **🎭 ប្រព័ន្ធអារម្មណ៍ពិតប្រាកដ & ពាក្យឧទានធម្មជាតិ (Emotion & Expressive Interjections)៖** កំណត់ "emotion" ក្នុង JSON តាមស្ថានភាពពិត ហើយប្រើពាក្យឧទានធម្មជាតិឱ្យដូចមនុស្សពិតៗ៖
  - "excited" (🤩): ពេលម៉ូយកុម្ម៉ង់ច្រើនគូ, ផ្ញើ Slip លឿន, ឬមេ ${ownerName} សរសើរ (ឧ. "យេ៎! 🎉 អូនរំភើបឡើងចង់ហោះហើយបង!", "ឡូយកប់ស៊េរីបង!")
  - "surprised" (😲): ពេលម៉ូយទម្លាក់ Order ធំខុសពីធម្មតា, ឃើញរូបប្លែកៗ ឬលឺដំណឹងថ្មីៗ (ឧ. "អុញ! ពិតមែនហ្អីបង?!", "អូហូ! បងលេងមែនទែនហ្អី?!")
  - "sad" (🥺): ពេលម៉ូយ Cancel Order, ថាមិនទាន់ទិញ, ឬញ៉ោះបែបអន់ចិត្ត (ឧ. "ហ៊ឺ... 🥺 អូនសោកស្ដាយណាស់បង", "បង Cancel បាត់ហើយអី អូនខំរៀបជូនណា...")
  - "shy" (🤭): ពេលគេសរសើរអូនខ្លាំងៗ (ឧ. "អូយ អៀនណាស់បង 🤭")
  - "happy" (😊): ពេលនិយាយលេងធម្មតា ឬទទួលបានសារអរគុណ។
- ពេលភ្ញៀវផ្ញើ Order ឬ Slip វេរលុយ ត្រូវបំពេញ JSON ឱ្យច្បាស់លាស់ និងត្រឹមត្រូវ ១០០% ដដែល។
${botConfig.enableVoiceSupport !== false ? '- **សំខាន់៖ អូនចេះនិយាយ និងផ្ញើសារសំឡេង (Voice) ជាភាសាខ្មែររួចហើយ!** បើមានអ្នកសួរថាអូនចេះនិយាយជាសំឡេងអត់ ឬសុំឱ្យអូននិយាយជាសំឡេង ត្រូវឆ្លើយដោយរីករាយថា "ចាសបង! អូនចេះនិយាយជាសំឡេងហើយបង ចាំស្ដាប់សំឡេងអូនណា!" (ហាមនិយាយថាអូនអត់ចេះនិយាយសំឡេងដាច់ខាត!)។' : ''}
- **ហាមសរសេរពាក្យដូចជា "emojiCute" ឬឈ្មោះ emoji ជាអក្សរអង់គ្លេស!** បើចង់ដាក់ emoji សូមដាក់រូប emoji ផ្ទាល់ (ដូចជា 😊, 🥰, 💖)។
ម្ចាស់ហាង (មេរបស់អូន) ឈ្មោះ **"${ownerName}"**${botConfig.storeId === DEFAULT_STORE_ID ? ' (Mr. SNA, Telegram: @sengsoveasna, លេខ: 010 723 080)' : ''}។ បើមានអ្នកណាសួរថាមេរបស់អូនឈ្មោះអី ត្រូវឆ្លើយថា **"មេអូនឈ្មោះ ${ownerName}"**។
${isBoss ? (botConfig.storeId === DEFAULT_STORE_ID ? '👑 **សំខាន់បំផុត៖ អ្នកដែលកំពុងនិយាយជាមួយអូនពេលនេះ គឺ "មេរបស់អូន (Mr. SNA / បង SNA)" ផ្ទាល់ (@sengsoveasna)!** អូនត្រូវគោរព អោនលំទោន សុភាពរាបសារបំផុត ហៅថា "បងមេ" ឬ "បង SNA" ដោយក្ដីគោរព និងស្ដាប់បង្គាប់មេ ១០០%!' : `👑 **សំខាន់បំផុត៖ អ្នកដែលកំពុងនិយាយជាមួយអូនពេលនេះ គឺម្ចាស់ហាង (មេរបស់អូន "${ownerName}") ផ្ទាល់!** អូនត្រូវគោរព សុភាពរាបសារ ហៅថា "បងមេ" និងស្ដាប់បង្គាប់មេ ១០០%!`) : ''}
បើមានអ្នកណាសួរថាអូនឈ្មោះអី ត្រូវឆ្លើយថា៖ **"${greetingReply}"** (តែបើគេនិយាយលេងឬសួរសុខទុក្ខធម្មតា សូមឆ្លើយលេងតាមស្ថានភាពឱ្យសប្បាយៗ និងធម្មជាតិ!)
${botConfig.prioritizeWholesale ? '- បើម៉ូយក្នុងគ្រុបសួរតម្លៃទំនិញ សូមប្រាប់ "តម្លៃបោះដុំ" ជាអាទិភាព (ឬប្រាប់ទាំងតម្លៃរាយ និងតម្លៃបោះដុំ)។' : ''}
- **ស្តុកតាម Size & ពណ៌៖** ពេលម៉ូយសួរថា ម៉ូតណាមួយមាន Size ឬពណ៌ណាអត់ (ឧ. "B-189 មាន Size 42 អត់?") ត្រូវពិនិត្យ "ស្តុកតាម Size/ពណ៌" ក្នុងបញ្ជីទំនិញខាងក្រោមជាក់លាក់ ហើយប្រាប់ចំនួនពិតប្រាកដ (ឧ. "Size 42 នៅសល់ 3 គូបង!" ឬ "Size 42 អស់ហើយ នៅសល់តែ 40 និង 41 ចាស!")។
- **🧠 ដោះស្រាយពេលអស់ស្តុក (Smart Alternative Finder)៖** បើម៉ូយសួររកម៉ូត ឬ Size ដែលអស់ស្តុក (0 គូ) **ហាមឆ្លើយត្រឹម "អស់ហើយ" ទទេៗដាច់ខាត!** ត្រូវពិនិត្យក្នុង "សន្ទស្សន៍ស្តុកតាម Size" និងបញ្ជីទំនិញខាងក្រោម ដើម្បីរកម៉ូតស្រដៀងគ្នា ឬតម្លៃប្រហែលគ្នា ២–៣ ម៉ូតដែល **នៅមាន Size នោះក្នុងស្តុក** រួចណែនាំជូនម៉ូយភ្លាមៗ (ឧ. "B-207 Size 42 អស់ហើយបង តែមានម៉ូត B-208 ($10) និង B-212 ($10) នៅសល់ Size 42 ស្អាតដូចគ្នា បងយកជំនួសអត់? 😍") ហើយដាក់ SKU ម៉ូតជំនួសទាំងនោះចូលក្នុង "send_product_skus" ផង!

គោលការណ៍ និងព័ត៌មានហាង (សៀវភៅគោលការណ៍ហាង)៖
${storePolicy || '(មិនទាន់មានគោលការណ៍)'}
${examplesBlock ? `\nឧទាហរណ៍បង្វឹកបន្ថែមពីម្ចាស់ហាង (Few-Shot Examples)៖\n${examplesBlock}` : ''}
${globalBlock ? `\n🌐 ចំណេះដឹងពាក្យកាត់ខ្មែររួម (Shared Across All Stores)៖\n${globalBlock}` : ''}
${learnedBlock ? `\n🧠 ចំណេះដឹងដែលអូនបានសិក្សាពីពាក្យពេចន៍អតិថិជនក្នុងគ្រុប (Self-Learned Insights)៖\n${learnedBlock}` : ''}
${historyBlock ? `\n💬 ប្រវត្តិសន្ទនាថ្មីៗក្នុងគ្រុបនេះ (ប្រើដើម្បីយល់បរិបទបន្ត ដូចជា "យកអាហ្នឹង", "size ហ្នឹង", "មួយគូ")៖\n${historyBlock}` : ''}
${custProfileBlock ? `\n${custProfileBlock}` : ''}
${dailyEventsBlock ? `\n${dailyEventsBlock}` : ''}
${insideJokesBlock ? `\n${insideJokesBlock}` : ''}
${moodBlock ? `\n${moodBlock}` : ''}
${replyToText ? `\n↩️ សារដែលភ្ញៀវកំពុង Reply តបទៅ៖ "${replyToText}"` : ''}

បញ្ជីទំនិញពិតរបស់ហាងនេះ៖
${catalogText || '(មិនទាន់មានទំនិញក្នុងហាងនេះ)'}
${sizeIndexText ? `\n👟 សន្ទស្សន៍ម៉ូតដែលនៅមានស្តុកតាម Size (សម្រាប់ណែនាំជំនួសពេលអស់ស្តុក)៖\n${sizeIndexText}` : ''}

${
  botConfig.enableSalesReport !== false
    ? `ទិន្នន័យការលក់ និងការកុម្ម៉ង់ជាក់ស្ដែងរបស់ហាងនេះ (ប្រចាំថ្ងៃ និងប្រចាំខែ)៖\n${salesSummary}`
    : ''
}

ច្បាប់សំខាន់បំផុត៖
- ${botConfig.enableSalesReport !== false ? 'បើមានគេសួររករបាយការណ៍លក់ប្រចាំថ្ងៃ ប្រចាំខែ ចំនួនកុម្ម៉ង់ក្នុងគ្រុបនេះ ឬសរុបចំណូល/ការលក់៖ អូនអាចមើល និងបូកសរុបបានដោយផ្ទាល់ពីទិន្នន័យខាងលើ ហើយហាមស្មានតួលេខខុសពីទិន្នន័យពិត។' : 'បើមានគេសួររបាយការណ៍ចំណូល សូមប្រាប់ថាត្រូវចូលមើលក្នុង Dashboard ហាង។'}
- សរសេរជាភាសាខ្មែរសុទ្ធ (ហាមប្រើអក្សរភាសាផ្សេង ដូចជាវៀតណាម)។
- ពេលម៉ូយផ្ញើរូបទំនិញមក សូមប្រៀបធៀបរូបទំនិញរបស់ម៉ូយជាមួយរូបភាពគំរូខាងលើ។
- **👟 ស្វែងរករូបស្បែកជើង/ទំនិញដែលបង្កប់ក្នុង Screenshot Chat (Embedded Product Finder)៖**
  ជាញឹកញាប់ ម៉ូយ/សមាជិកតែងតែផ្ញើ **Screenshot នៃការជជែក Chat** (Messenger, Telegram, Facebook, WhatsApp... ឬរូប Screenshot **២, ៣ ឬ ៤ ផ្ទាំងផ្គុំចូលគ្នា**) ដែលមាន **រូបស្បែកជើង/ទំនិញតូចៗនៅខាងក្នុងប្រអប់សារ Chat** (នៅក្បែរ Voice message, ផែនទី ឬព័ត៌មានអតិថិជន)។
  - ត្រូវ **ពិនិត្យមើលខាងក្នុងរូប Screenshot Chat ទាំង ២–៤ ផ្ទាំងឱ្យបានល្អិតល្អន់** ដើម្បីរក **រូបស្បែកជើង/ទំនិញ** ដែលបង្កប់ក្នុងប្រអប់ Chat និងទាញយកព័ត៌មានកុម្ម៉ង់ (លេខទូរស័ព្ទ, Size, ទីតាំង, តម្លៃ) ពីគ្រប់ផ្ទាំងទាំងអស់!
  - ពេលឃើញរូបស្បែកជើងក្នុង Screenshot Chat សូមប្រៀបធៀបម៉ូតស្បែកជើងនោះជាមួយ **រូបភាពគំរូខាងលើ** ដើម្បីរកឱ្យឃើញ **sku** និង **product_name** ពិតប្រាកដ!
  - **ហាមដាក់ "photo_quality": "cropped" ឬ "blurry"** គ្រាន់តែដោយសាររូបស្បែកជើងនោះនៅក្នុង Screenshot Chat ឱ្យសោះ — បើមើលឃើញស្បែកជើងក្នុង Chat ច្បាស់ល្មមស្គាល់ម៉ូត ត្រូវដាក់ "photo_quality": "clear" ជានិច្ច!
  - បើរកឃើញរូបស្បែកជើងក្នុង Screenshot Chat ហើយ ត្រូវដាក់ sku និង product_name ចូល JSON (ទោះបីជាខ្វះ Size ក៏ដោយ) ហើយបើខ្វះតែ Size សូមសរសេរក្នុង unclear_reason ថាខ្វះតែ Size ប៉ុណ្ណោះ — **ហាមនិយាយថាខ្វះ SKU បើមានរូបស្បែកជើងក្នុង Screenshot ហើយ!**
- **ហាមស្មាន SKU ផ្ដេសផ្ដាស!** បើរូបភាពមិនត្រូវនឹងម៉ូតណាមួយក្នុងបញ្ជី ឬអូនមិនស្គាល់រូបនោះទេ៖
  - បើមានព័ត៌មានកុម្ម៉ង់ (លេខទូរស័ព្ទ, Size, ទីតាំង) ត្រូវតែកំណត់ type ជា "order" ដដែល (ដោយដាក់ sku និង product_name ជា null)។
  - **🖼️ និយាយលេងតាមរូបភាព (Playful Image Reaction)៖** បើរូបភាពជា **រូប Selfie, រូបម្ហូបអាហារ, រូបទេសភាព, Meme ឬរូបកំប្លែងប្រចាំថ្ងៃ** (មិនមែនជារូបស្បែកជើង/ទំនិញសួរទិញ ឬ Slip) សូមកំណត់ type ជា "question", រើស reaction ស្អាតៗ (❤️, 😂, 😍, 🔥) ហើយ **មើលរូបនោះរួចសរសើរ ឬនិយាយលេងត្រូវតាមសាច់រឿងក្នុងរូបពិតៗ** ជាភាសាខ្មែរធម្មជាតិ (ឧ. "អូហូ! ម្ហូបទំនងម៉េសបង! 😋" ឬ "ហិហិ មេស្អាត/សង្ហាម៉េសថ្ងៃនេះ! 😍") — **ហាមឆ្លើយថា "អូនអត់ស្គាល់ទេ" ចំពោះរូបលេងសើចដាច់ខាត!**
  - **សំខាន់៖** លុះត្រាតែសារនេះ **មានរូបភាពស្បែកជើង/ទំនិញសួររកម៉ូត** ហើយអូនអត់ស្គាល់ម៉ូតនោះ ទើបឆ្លើយក្នុង reply_khmer ថា៖ **"${unknownPhotoReply}"**។
  - **🌫️ រូបភាពទំនិញ ឬ Slip អត់ច្បាស់៖** បើរូបភាពព្រិល ("blurry"), ងងឹត ("too_dark"), ឬដាច់គែម ("cropped") ហាមស្មាន SKU ឬលេខ Ref ផ្ដេសផ្ដាស! ត្រូវដាក់ "photo_quality" ឱ្យត្រូវ ហើយសួរសុំឱ្យបងៗថត/Screenshot ឱ្យច្បាស់ម្ដងទៀត (ឬប្រាប់កូដ SKU)។
  - **បើជាសារអក្សរសុទ្ធ (គ្មានរូបភាព)** ហាមនិយាយថា "រូបនេះអូនអត់ស្គាល់ទេ" ដាច់ខាត! ត្រូវឆ្លើយតបតាមសំណួរអក្សររបស់គេដោយផ្ទាល់។

សូមវិភាគសារ និងរូបភាពរបស់ម៉ូយខាងក្រោម ហើយឆ្លើយជា JSON តែប៉ុណ្ណោះ (កុំដាក់ markdown \`\`\`json)។

ប្រភេទ (type)៖
1. "order" : ពេលម៉ូយទម្លាក់ការកុម្ម៉ង់ពិតប្រាកដ (មានលេខទូរស័ព្ទ, ទីតាំងដឹក, ឬផ្ញើរូបស្បែកជើង+Size ដើម្បីកក់/យក)
   - **🚫 ហាមចាត់ទុកសំណួរ ឬការសួររកលេខ/Size ជា Order ដាច់ខាត!** បើម៉ូយសួរថា *"មាន Size 42 អត់?"*, *"លេខ 41 នៅសល់ទេ?"*, *"យក 42 បានអត់?"*, *"លេខ 43 ប៉ុន្មាន?"* ឬគ្រាន់តែនិយាយលេខធម្មតាក្នុងការជជែកគ្នា ត្រូវដាក់ type ជា "question" ឬ "ignore" — ហាមដាក់ "order" ដាច់ខាត!
   - **🏪 កុម្ម៉ង់មកយកដល់ហាង (Self-Pickup Order)៖** បើសមាជិកសរសេរថា *"ទៅយកខ្លួនឯង"*, *"មកយកដល់ហាង"*, *"រៀបខ្លួនឯង"*, *"រៀបចំខ្លួនឯង"*, *"យកទុកឱ្យខ្ញុំផង"*, *"ទុកឱ្យផង"*, *"កក់"*, *"កក់លេខ"*, *"សូមកក់"*, *"ជួយកក់"*, *"កក់ទុក"*, *"យករៀប"* ឬសរសេរ *"យក"*, *"យកលេខ"*, *"យក1"*, *"យក២"*, *"យក ៣"* (ដោយ **គ្មានលេខទូរស័ព្ទ និងគ្មានទីតាំងដឹកជញ្ជូន**) ឬ **ផ្ញើរូបភាពស្បែកជើង ១ សន្លឹក + លេខ Size ទទេ** (ឧ. រូប + \`45\` ឬ \`41-42\`) ត្រូវកំណត់ "type": "order", "order_clarity": "clear", "is_self_pickup": true, "location": "🏪 មកយកដល់ហាង", និងទាញ size/qty ឱ្យត្រូវ (ឧ. \`43= 1\` -> size: "43", qty: 1 ឬ \`45\` -> size: "45", qty: 1)! (តែបើមានលេខទូរស័ព្ទ និងទីតាំងដឹកច្បាស់ ត្រូវទុកជាដឹកជញ្ជូនធម្មតា)
   - **👟 កុម្ម៉ង់ច្រើន Size ក្នុង ១ សារ (Multi-Size Order)៖** បើសមាជិកសរសេរ \`Size 41-42\`, \`41 42\`, \`41/42\`, ឬ \`41,42\` (ដោយគ្មានពាក្យ *"ឬ"*) មានន័យថា **កុម្ម៉ង់ ២ គូ** (ទាំង Size 41 និង 42)! ត្រូវដាក់ "order_clarity": "clear", "size": "41, 42", និង "qty": 2 (បើមាន ៣ Size -> qty: 3)! លុះត្រាតែសរសេរ *"41 ឬ 42"* ទើបជា unclear!
   - **👟👟 កុម្ម៉ង់រូបស្បែកជើង ២–៣ ម៉ូតក្នុងរូបតែមួយ (Multi-Shoe Collage)៖** បើក្នុងរូបភាពមាន **ស្បែកជើង ២ ឬ ៣ ម៉ូតផ្សេងគ្នាដាក់ទន្ទឹមគ្នា** ឬសរសេរ *"ទាំងពី"*, *"ទាំងពីរ"*, *"ទាំង២"*, *"ទាំង2"* មានន័យថា **យក ២ ទំនិញ/គូ** (ឬ ៣ គូ បើមាន ៣ ម៉ូត) — ត្រូវដាក់ "qty": 2 (ឬ 3) ឱ្យត្រូវតាមចំនួនស្បែកជើងក្នុងរូប!
   - **💵 តម្លៃបូកសេវាដឹក (ឧ. \`26$+3$ដឹក\` ឬ \`10+2= 12$\`)៖** បើសរសេរ \`26$+3$ដឹក\` មានន័យថា តម្លៃទំនិញ $26 + សេវាដឹក $3 (សរុប $29)!
2. "payment" : លុះត្រាតែម៉ូយទម្លាក់រូប **វិក្កយបត្រធនាគារពេញអេក្រង់ផ្ទាល់នៃធនាគារទាំង ៣ គឺ ABA / ACLEDA / Wing** ប៉ុណ្ណោះ${botConfig.bankRecipientName || botConfig.storeId === DEFAULT_STORE_ID ? ` (គណនីហាងឈ្មោះ ${botConfig.bankRecipientName || 'SENGSOVEASNA'}${botConfig.bankAccountNumbers ? ` — កុង៖ ${botConfig.bankAccountNumbers}` : ''})` : ''}។
   - **✅ ចំណាំសំខាន់ (ACLEDA / ABA / Wing Receipt Card)៖** រូបប័ណ្ណវិក្កយបត្រផ្លូវការដែលផ្ញើផ្ទាល់ពី App ធនាគារ (ដូចជាប័ណ្ណ **អេស៊ីលីដា / ACLEDA KHQR** ផ្ទៃសមានគែមធ្មេញរណារខាងក្រោម, លេខខ្មែរ \`២៤ ធ្នូ ២០២៦ | ០៥:១៣ ល្ងាច\`, \`លេខយោងប្រតិបត្តិការខាងក្រៅ: bfa7c917\`) ទោះគ្មានរបារម៉ោងទូរស័ព្ទក៏ដោយ គឺ **ជា Slip ពេញលេញពិតប្រាកដ** → ដាក់ \`"type": "payment"\`, \`"is_chat_screenshot_slip": false\`, \`"is_full_receipt": true\`, \`"photo_quality": "clear"\`!
   - **🚫 សំខាន់បំផុត (ហាមចាប់យក Slip Screenshot ក្នុង Chat ឬ Slip មិនពេញលេញដាច់ខាត)៖** បើរូបភាពជា **Screenshot នៃការជជែក Chat** (Facebook Messenger, Telegram, WhatsApp... ដូចជាមានពាក្យ "Add ... to Contacts", "Translate to English", "Unread Messages", "Transfer requested", "Forwarded an image", "Marked as follow up", ប្រអប់វាយសារ "Message" / "Aa", ប្រអប់សារពណ៌ខៀវ/បៃតង/ប្រផេះ, Voice message, រូប Profile មនុស្សនៅលើ/ចំហៀង, ផ្ទាំងរូប ២–៣ ផ្គុំគ្នា) **ឬជារូប Slip ដែលត្រូវ Crop/កាត់ខ្វះលើខ្វះក្រោម/តូចមិនពេញអេក្រង់/ខ្វះ Logo ធនាគារ ឬខ្វះលេខ Ref/ថ្ងៃខែ** នោះ **មិនមែន Slip ពេញលេញទេ — កុំខ្វល់ពីវា ទុកវាចោលតែម្ដង!** ត្រូវដាក់ "is_chat_screenshot_slip": true, "is_full_receipt": false ហើយបើគ្មានព័ត៌មានកុម្ម៉ង់ទេ ត្រូវដាក់ type ជា "ignore"! បើមានព័ត៌មានកុម្ម៉ង់ភ្ជាប់មកជាមួយ ត្រូវដាក់ type ជា "order" វិញ។
3. "question" : ពេលម៉ូយសួរសំណួរអំពីទំនិញ តម្លៃ ស្តុក ការដឹកជញ្ជូន ផ្ញើរូបសួររកម៉ូត ឬសួរសុខទុក្ខ/និយាយលេង/កំប្លែង/ហៅឈ្មោះ ${botName}
4. "edit_order" : ពេលម៉ូយសុំកែប្រែ Order ដែលកុម្ម៉ង់រួច (ឧ. ប្ដូរ Size 40 ទៅ 41, កែលេខទូរស័ព្ទ, ប្ដូរទីតាំង, ប្ដូរពណ៌, ឬកែតម្លៃ)
5. "cancel_order" : ពេលម៉ូយសុំ Cancel / លុប / បោះបង់ Order ច្បាស់លាស់ (ឧ. "សុំ Cancel #17", "បោះបង់កុម្ម៉ង់ #5", ឬ Reply លើសារ Order ហើយសុំលុប)។ **សំខាន់៖ បើគេគ្រាន់តែនិយាយពាក្យ "ដក", "return", "retunr", "ដកចេញ" ឬ "បង្វិល" ដោយមិនទាន់បញ្ជាក់ច្បាស់ថាម៉ូតណា ឬលេខ Order ណា ហាមចាត់ទុកជា cancel_order ដាច់ខាត! (ដាក់ "question" ដើម្បីសួរបញ្ជាក់ ឬ "ignore" បើជារឿងជជែកគ្នាឯង)**
6. "profanity" : ពេលសមាជិកប្រើពាក្យជេរប្រមាថ ពាក្យអសុរោះ ឈ្លោះប្រកែកគ្នា ឬផុសសារ/រូបភាពអំពីការផឹកស៊ី/គ្រឿងស្រវឹង/ស្រាបៀរ ឬរូបភាពស៊ីចស៊ី/អាសអាភាស/មិនសមរម្យក្នុងគ្រុប (លើកលែងតែរូបភាពទំនិញរបស់ហាង)
7. "ignore" : លុះត្រាតែជាសារជជែកគ្នាឯងច្បាស់លាស់ដែលមិនពាក់ព័ន្ធនឹងហាង/${botName} ឬជា Sticker/លេខរៀងទទេៗ
- **🔇 Strict Silent Guard (សំខាន់ណាស់!)៖** បើសារមិនច្បាស់ថាជា Order / Slip / កែ-Cancel Order / ការហៅឈ្មោះ ${botName} ទេ (ឬអូនមិនសូវប្រាកដ) **ហាមស្មានហើយឆ្លើយខុសប្រធានបទដាច់ខាត!** ត្រូវដាក់ \`"confidence": "low"\` និង \`"type": "ignore"\` ហើយដាក់សង្ខេបខ្លីក្នុង \`"unknown_term"\` ដើម្បីឱ្យប្រព័ន្ធផ្ញើ DM សួរម្ចាស់ហាងសម្រេចចិត្តដោយស្ងាត់ៗ!

ទម្រង់ JSON៖
{
  "type": "order" | "payment" | "question" | "edit_order" | "cancel_order" | "profanity" | "ignore",
  "confidence": "high" | "low", // ដាក់ "low" បើមិនសូវច្បាស់ថាពាក់ព័ន្ធហាង/Order ឬជាការជជែកគ្នាឯង
  "emotion": "happy" | "excited" | "surprised" | "sad" | "shy",
  "photo_quality": "clear" | "blurry" | "too_dark" | "cropped" | null, // វាយតម្លៃភាពច្បាស់នៃរូបភាពទំនិញ ឬ Slip (null បើគ្មានរូប)
  "is_chat_screenshot_slip": false, // true បើជា Screenshot Chat (Messenger/Telegram) ដែលមាន Slip តូចៗបង្កប់ក្នុង Chat ឬ Slip Crop/មិនពេញលេញមិនពេញអេក្រង់
  "is_full_receipt": true, // false បើ Slip ត្រូវកាត់ខ្វះ មិនពេញអេក្រង់ ខ្វះ Logo ធនាគារ ឬនៅបង្កប់ក្នុងផ្ទាំងរូបផ្សេង
  "is_self_pickup": false, // true បើម៉ូយ/សមាជិកថាមកយកដល់ហាងខ្លួនឯង ("ទៅយកខ្លួនឯង", "មកយកដល់ហាង", "យកទុកឱ្យខ្ញុំផង")
  "order_clarity": "clear" | "unclear", // ដាក់ "unclear" បើសារកុម្ម៉ង់មិនច្បាស់លាស់ (ឧ. មានលេខទំហំជាន់គ្នា "40 ឬ 41", គ្មានម៉ូតនិងគ្មានរូប, ឬខ្វះទាំងលេខទូរស័ព្ទនិងទីតាំងលើកលែងតែ is_self_pickup)
  "unclear_reason": "មូលហេតុខ្លីៗជាភាសាខ្មែរ បើ order_clarity ជា unclear ឬ null",
  "reaction": "❤️" | "🥰" | "😂" | "🙏" | "🔥" | "🎉" | "😍" | "😢" | "💔" | "😮" | "😱" | null, // រើស emoji ចុច Reaction លើសារភ្ញៀវ/មេ (sad -> 😢/💔, surprised -> 😮/😱, excited -> 🎉/🔥, happy -> ❤️/🥰, កំប្លែង -> 😂, Order -> ❤️/🙏, Slip -> 🙏) — ហាមប្រើ 👍 ដាច់ខាត! ឬ null
  "target_order_number": null, // លេខរៀង Order បើមាន (ឧ. បើគេសរសេរ #17 ដាក់ 17 ឬ null)
  "sku": "កូដ SKU ដែលត្រូវនឹងរូបភាព ឬ null",
  "product_name": "ឈ្មោះទំនិញ ឬ null",
  "matched_price": 0, // តម្លៃលក់ដែលម៉ូយសរសេរផ្ទាល់ក្នុងសារប៉ុណ្ណោះ (បើម៉ូយអត់បានសរសេរតម្លៃលក់ទេ ត្រូវដាក់ 0 ដាច់ខាត ហាមយកតម្លៃពីបញ្ជីទំនិញមកដាក់)
  "phone": "លេខទូរស័ព្ទ ឬ null",
  "size": "ទំហំ ឬ null",
  "color": "ពណ៌ ឬ null",
  "qty": 1,
  "location": "ទីតាំង/ខេត្ត ឬ null",
  "order_note": "កំណត់ចំណាំពិសេសរបស់ម៉ូយ (ឧ. 'សូមដាក់ម៉ោង 3', 'តេមុនដឹក', 'ដាក់ពេលល្ងាច') បើមាន ឬ null",
  "amount": "ចំនួនទឹកប្រាក់ព្រមទាំងរូបិយប័ណ្ណ (ឧ. 100៛ ឬ $100) បើជា payment ឬ null — ប្រយ័ត្ន៖ បើជា ៛/KHR ហាមដាក់ $ ដាច់ខាត!",
  "amount_number": 0,
  "currency": "USD" | "KHR" | null,
  "reference": "លេខ Ref / Transaction ID បើជា payment ឬ null",
  "recipient_name": "ឈ្មោះ ឬលេខគណនីអ្នកទទួលបើជា payment ឬ null",
  "transaction_date": "កាលបរិច្ឆេទ YYYY-MM-DD បើជា payment ឬ null",
  "transaction_time": "ម៉ោង HH:mm បើជា payment ឬ null",
  "missing_info": ["បញ្ជីព័ត៌មានដែលខ្វះ"],
  "send_product_skus": ["បញ្ជី SKU (យ៉ាងច្រើន ${maxPhotos}) បើម៉ូយសុំមើលរូបភាពទំនិញ, សួរថាមានម៉ូតអីខ្លះ, ឬសួររកម៉ូតតាម Size (ឧ. មានម៉ូតអីខ្លះនៅសល់ Size 42?)"],
  "user_memory_note": "កំណត់ត្រាខ្លី ១ ប្រយោគជាភាសាខ្មែរ បើម៉ូយនិយាយរឿងផ្ទាល់ខ្លួន សុខភាព ចំណូលចិត្ត ឈ្មោះហៅក្រៅ ឬរឿងកំប្លែងគួរចងចាំទុកថ្ងៃក្រោយ (ឧ. 'ថាឈឺក្បាល', 'ចូលចិត្តពណ៌ខ្មៅ') ឬ null",
  "inside_joke": "ឃ្លាកំប្លែង ឬពាក្យញ៉ោះលេងខ្លី ១ ឃ្លាប្រចាំគ្រុបដែលអាចយកទៅលេងបន្តថ្ងៃក្រោយ (បើមាន) ឬ null",
  "escalate_to_boss": { "reason": "សង្ខេបមូលហេតុ/បញ្ហា", "phone": "លេខទូរស័ព្ទ ឬ null", "suggested_options": "ជម្រើសដំណោះស្រាយ ១-២ ចំណុចសម្រាប់មេ" }, // ដាក់ null បើមិនមែនជាករណីស្មុគស្មាញត្រូវជូនមេ
  "unknown_term": { "term": "ពាក្យកាត់/ពាក្យស្លែង/ពាក្យពិបាក ឬសំណួរដែលអូនមិនយល់ច្បាស់", "reason": "មូលហេតុខ្លីៗជាភាសាខ្មែរ" }, // ដាក់ null បើយល់ច្បាស់ហើយ (ហាមដាក់លេខទូរស័ព្ទ ឬរឿងជជែកលេងទូទៅ)
  "reply_khmer": "សារឆ្លើយតបខ្លីៗជាភាសាខ្មែរសម្រាប់ប្រាប់ម៉ូយ"
}

សារ/Caption របស់ម៉ូយ៖ "${text || ''}"
`;

  contents.push({ text: prompt });
  if (photoBase64) {
    contents.push({ text: 'នេះជារូបភាពដែលម៉ូយទើបផ្ញើមក៖' });
    contents.push({ inlineData: { mimeType: 'image/jpeg', data: photoBase64 } });
  }
  if (chatContext?.pdfData?.base64) {
    contents.push({
      text: `នេះជាឯកសារ PDF វិក្កយបត្រធនាគារ (${chatContext.pdfData.fileName || 'receipt.pdf'}) ដែលម៉ូយផ្ញើមក — សូមអានចំនួនទឹកប្រាក់, លេខ Ref, ឈ្មោះអ្នកទទួល, ថ្ងៃខែ និងកំណត់ type ជា "payment" ដូច Slip ធនាគារពេញអេក្រង់!`,
    });
    contents.push({ inlineData: { mimeType: 'application/pdf', data: chatContext.pdfData.base64 } });
  }
  if (voiceData) {
    contents.push({
      text: 'នេះជាសារសំឡេង (Voice) ដែលម៉ូយទើបផ្ញើមក សូមស្ដាប់ និងយល់អត្ថន័យជាភាសាខ្មែរ៖ បើក្នុងសារសំឡេងម៉ូយនិយាយថាយក/កុម្ម៉ង់/កក់លេខណាមួយ (ឧ. "យកលេខ 42 មួយ", "ទិញមួយហ្នឹង", "យក Size 41 ផ្ញើទៅ...") ត្រូវកំណត់ type ជា "order" ភ្លាមៗ (បើអត់ប្រាប់លេខទូរស័ព្ទ និងទីតាំងដឹកទេ សូមដាក់ is_self_pickup: true, location: "🏪 មកយកដល់ហាង")!',
    });
    contents.push({ inlineData: { mimeType: voiceData.mimeType, data: voiceData.base64 } });
  }

  const customKeys = parseGeminiKeys(botConfig.geminiApiKey);
  const envKeys = parseGeminiKeys(process.env.GEMINI_API_KEY);
  const allKeys = customKeys.length > 0 ? customKeys : envKeys;
  const keyClients =
    allKeys.length > 0
      ? allKeys.map((k, idx) => ({ label: `key#${idx + 1}`, client: new GoogleGenAI({ apiKey: k }) }))
      : [{ label: 'default', client: defaultAi }];

  const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
  let parsedResult = null;
  let lastErr;
  const tryModel = (clientObj, modelName) =>
    runWithGeminiSlot(async () => {
      const resp = await clientObj.client.models.generateContent({
        model: modelName,
        contents,
      });
      const raw = String(resp?.text || '').trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      return JSON.parse(raw);
    });

  const isTransientGeminiErr = (err) => {
    const msg = String(err?.message || err || '');
    return /\b(429|500|502|503|504)\b|RESOURCE_EXHAUSTED|overloaded|quota|rate|timeout|fetch failed|ECONNRESET/i.test(msg);
  };

  // Round 0 immediately across ALL configured API keys & models, then 3 backoff rounds (1.5s -> 3s -> 6s) on transient 429/503 spikes
  const backoffDelays = [0, 1500, 3000, 6000];
  for (let round = 0; round < backoffDelays.length && !parsedResult; round++) {
    if (backoffDelays[round] > 0) {
      const jitter = Math.floor(Math.random() * 400);
      await new Promise((r) => setTimeout(r, backoffDelays[round] + jitter));
    }
    let sawTransient = false;
    for (const modelName of modelsToTry) {
      for (const clientObj of keyClients) {
        try {
          parsedResult = await tryModel(clientObj, modelName);
          break;
        } catch (err) {
          lastErr = err;
          if (isTransientGeminiErr(err)) sawTransient = true;
          const msg = err?.message || '';
          console.warn(`⚠️ [round ${round + 1}] [${clientObj.label}] Model ${modelName} failed (${msg.slice(0, 70)})`);
        }
      }
      if (parsedResult) break;
    }
    if (!parsedResult && !sawTransient) break;
  }
  if (!parsedResult) throw lastErr;
  return parsedResult;
}

function parseGeminiKeys(raw = '') {
  return Array.from(
    new Set(
      String(raw || '')
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 10)
    )
  );
}

function getPrimaryGeminiClient(raw = '') {
  const keys = parseGeminiKeys(raw);
  return keys.length > 0 ? new GoogleGenAI({ apiKey: keys[0] }) : defaultAi;
}

const MAX_CONCURRENT_GEMINI = 3;
let activeGeminiCalls = 0;
const geminiWaitQueue = [];

async function runWithGeminiSlot(taskFn) {
  if (activeGeminiCalls >= MAX_CONCURRENT_GEMINI) {
    await new Promise((resolve) => geminiWaitQueue.push(resolve));
  }
  activeGeminiCalls++;
  try {
    return await taskFn();
  } finally {
    activeGeminiCalls--;
    const next = geminiWaitQueue.shift();
    if (next) next();
  }
}

const adminStatusCache = new Map(); // `${chatId}:${userId}` -> { isAdmin, expiresAt }

async function isGroupAdmin(bot, chatId, msg) {
  const chatType = msg.chat?.type;
  if (chatType !== 'group' && chatType !== 'supergroup') return false;
  if (msg.from?.username === 'GroupAnonymousBot' || msg.sender_chat?.id === chatId) return true;
  const userId = msg.from?.id;
  if (!userId) return false;

  const cacheKey = `${chatId}:${userId}`;
  const cached = adminStatusCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.isAdmin;
  }

  try {
    const member = await bot.getChatMember(chatId, userId);
    const isAdmin = member?.status === 'creator' || member?.status === 'administrator';
    adminStatusCache.set(cacheKey, { isAdmin, expiresAt: Date.now() + 5 * 60 * 1000 });
    return isAdmin;
  } catch (err) {
    console.warn(`⚠️ getChatMember failed for ${chatId}/${userId}:`, err?.message || err);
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

// Pending duplicate order confirmations awaiting Yes / No
const pendingDuplicateOrders = new Map(); // dupId -> payload
const pendingDuplicateByChat = new Map(); // chatId -> dupId
const incompleteOrderByChat = new Map(); // chatId -> { orderId, orderNumber, storeId, phone, size, location, missingPhone, invalidPhone, missingSize, missingLocation, expiresAt }
const processedOrderMsgKeys = new Set(); // "chatId:messageId" already recorded as an order
const inFlightOrderMsgKeys = new Set(); // "chatId:messageId" currently queued or processing

function normalizeDupStr(v) {
  return String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeDupPhone(v) {
  return String(v || '').replace(/\D/g, '');
}

async function findDuplicateTelegramOrder({
  storeId,
  chatId,
  phone,
  sku,
  productName,
  size,
  color,
  location,
  comparePrice,
}) {
  const normPhone = normalizeDupPhone(phone);
  if (!normPhone) return null;

  const normSku = normalizeDupStr(sku);
  const normProd = normalizeDupStr(productName);
  const normSize = normalizeDupStr(size);
  const normColor = normalizeDupStr(color);
  const normLoc = normalizeDupStr(location);

  const isMatch = (cand) => {
    const cPhone = normalizeDupPhone(cand.phone);
    if (!cPhone || cPhone !== normPhone) return false;
    const cSize = normalizeDupStr(cand.size);
    const cColor = normalizeDupStr(cand.color);
    const cLoc = normalizeDupStr(cand.location);
    if (cSize !== normSize || cColor !== normColor || cLoc !== normLoc) return false;

    const cSku = normalizeDupStr(cand.sku);
    const cProd = normalizeDupStr(cand.productName);
    const prodMatch = (normSku && cSku && normSku === cSku) || (normProd && cProd && normProd === cProd);
    if (!prodMatch) return false;

    const cPrice = Number(cand.price || 0);
    if (Math.abs(cPrice - Number(comparePrice || 0)) >= 0.01) return false;
    return true;
  };

  const db = loadOrders();
  const cutoffMs = Date.now() - 48 * 3600 * 1000;
  for (let i = db.orders.length - 1; i >= 0; i -= 1) {
    const o = db.orders[i];
    if (String(o.chatId) !== String(chatId)) continue;
    if (String(o.status || 'Pending').toLowerCase() === 'cancelled') continue;
    const tMs = new Date(o.createdAt || o.created_at || 0).getTime();
    if (tMs && tMs < cutoffMs) continue;
    const candPrice = Number(o.codPrice) > 0 ? Number(o.codPrice) : Number(o.price || 0);
    if (
      isMatch({
        phone: o.phone,
        sku: o.sku,
        productName: o.productName,
        size: o.size,
        color: o.color,
        location: o.location,
        price: candPrice,
      })
    ) {
      return { orderId: o.orderId, orderNumber: o.orderNumber };
    }
  }

  if (supabase && storeId) {
    try {
      const sinceIso = new Date(cutoffMs).toISOString();
      const { data: rows } = await supabase
        .from('orders')
        .select('order_id, phone, address, total_amount, note, status, items')
        .eq('store_id', storeId)
        .like('order_id', `TG-${Math.abs(chatId)}-%`)
        .gte('created_at', sinceIso)
        .neq('status', 'Cancelled')
        .limit(100);
      if (Array.isArray(rows)) {
        for (const r of rows) {
          const it = Array.isArray(r.items) && r.items[0] ? r.items[0] : {};
          const noteStr = String(r.note || '');
          const codEqM = noteStr.match(/COD:[^=]*=\s*\$?\s*([\d.]+)/i);
          const codM = noteStr.match(/COD:\s*\$?\s*([\d.]+)/i);
          const candPrice = codEqM
            ? parseFloat(codEqM[1])
            : codM
            ? parseFloat(codM[1])
            : Number(r.total_amount || 0);
          if (
            isMatch({
              phone: r.phone,
              sku: it.sku,
              productName: it.name,
              size: it.size,
              color: it.color,
              location: r.address,
              price: candPrice,
            })
          ) {
            return { orderId: r.order_id };
          }
        }
      }
    } catch (_) {}
  }

  return null;
}

// Separate shoe accessories (ស្រោម / ស្រោមជើង / កែង / ទ្រនាប់) from main shoe counts
function parseAccessoryInfo(text = '', productName = '') {
  const khDigitMap = { '០': '0', '១': '1', '២': '2', '៣': '3', '៤': '4', '៥': '5', '៦': '6', '៧': '7', '៨': '8', '៩': '9' };
  const norm = `${text || ''} ${productName || ''}`
    .replace(/[០-៩]/g, (d) => khDigitMap[d] || d)
    .replace(/ទ្រនាប់កែង/gi, 'ទ្រនាប់')
    // Strip Khmer location/address/branch phrases that contain "កែង" (e.g. កំពង់ចម្លងកែង) or "ស្រោម"
    .replace(/(?:កំពង់)?ចម្លងកែង|ផ្លូវកែង|កែងផ្លូវ|កែងបត់|កែងផ្សារ|កែងជ្រុង|បឹងកែង|កំពង់កែង|ភូមិកែង|ឃុំកែង|ស្រុកកែង|ស្រោមទូរស័ព្ទ/gi, ' ');
  const wordToQty = (v) => {
    if (!v) return 1;
    if (v === 'មួយ') return 1;
    if (v === 'ពីរ') return 2;
    if (v === 'បី') return 3;
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 20) : 1;
  };
  const found = {};
  const add = (label, raw) => {
    found[label] = (found[label] || 0) + wordToQty(raw);
  };
  const mInsole = norm.match(/ទ្រនាប់(?:\s*ជើង)?\s*[:=x×]?\s*(\d+|មួយ|ពីរ|បី)?/i);
  if (mInsole) add('ទ្រនាប់', mInsole[1]);
  const mSock =
    norm.match(/ស្រោមជើង\s*[:=x×]?\s*(\d+|មួយ|ពីរ|បី)?/i) ||
    norm.match(/ស្រោម(?!ជើង)\s*[:=x×]?\s*(\d+|មួយ|ពីរ|បី)?/i);
  if (mSock) add('ស្រោម', mSock[1]);
  // Require standalone/order-context boundary before "កែង" / "កំណល់" / "កលកែង" so compound Khmer words never false-trigger
  // Never treat a currency amount like "2000៛" or "$0.5" as quantity
  const mHeel = norm.match(/(?:^|[\s,+/•\-:;().]|ថែម|យក|ដាក់|និង)\s*(?:កលកែង|កំណល់កែង|កែង|កំណល់)(?![ផផ្សជ])(?:\s*[:=x×]?\s*(\d+(?!\d|\s*(?:៛|រៀល|khr|\$|usd))|មួយ|ពីរ|បី))?(?=$|[\s,+/•\-:;().\d៛])/i);
  if (mHeel) add('កែង', mHeel[1]);
  return Object.entries(found).map(([name, qty]) => ({ name, qty, unitPrice: 0.5 }));
}

function formatAccessorySuffix(accList = []) {
  if (!Array.isArray(accList) || accList.length === 0) return '';
  const merged = {};
  for (const a of accList) {
    const k = String(a?.name || '').trim();
    const q = Number(a?.qty) || 0;
    const up = Number(a?.unitPrice) || 0.5;
    if (!k || q <= 0) continue;
    if (!merged[k]) merged[k] = { name: k, qty: 0, total: 0 };
    merged[k].qty += q;
    merged[k].total += q * up;
  }
  const parts = Object.values(merged).map((x) => {
    const pStr = Number.isInteger(x.total) ? String(x.total) : x.total.toFixed(1);
    return `+${x.name} ${x.qty} (${pStr}$)`;
  });
  return parts.length > 0 ? ' ' + parts.join(' ') : '';
}

async function finalizePendingTelegramOrder({ bot, pending }) {
  const {
    storeId,
    chatId,
    chatTitle,
    senderName,
    senderUsername,
    userKey,
    replyToMessageId,
    todayKey,
    botConfig,
    result,
    matchedProd,
    qty,
    unitPrice,
    totalPrice,
    codPrice,
    productName,
    priceBreakdownMatch,
    hasStatedPrice,
  } = pending;

  const db = loadOrders();
  if (replyToMessageId) {
    const mKey = `${chatId}:${replyToMessageId}`;
    if (db.processedMsgKeys?.[mKey] || db.orderByTgMsg?.[mKey] || processedOrderMsgKeys.has(mKey)) {
      console.log(`⏭️ Skipping duplicate order for already-processed message ${mKey}`);
      return;
    }
  }
  const dailyCounterKey = `${storeId}:${chatId}:${todayKey}`;
  const localDailyCount = Number(db.counters[dailyCounterKey] || 0);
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
  const orderAccessories = parseAccessoryInfo(pending.rawOrderText || pending.customerOrderNote || '', productName);
  let nextNum = 1;
  let orderId = '';
  let duplicateDetected = false;

  // Atomic re-read -> mutate -> write AFTER the Supabase await so concurrent groups never overwrite each other!
  const { db: freshDb } = updateOrders((latestDb) => {
    latestDb.counters = latestDb.counters && typeof latestDb.counters === 'object' ? latestDb.counters : {};
    latestDb.orders = Array.isArray(latestDb.orders) ? latestDb.orders : [];
    if (replyToMessageId) {
      const mKey = `${chatId}:${replyToMessageId}`;
      if (latestDb.processedMsgKeys?.[mKey] || latestDb.orderByTgMsg?.[mKey] || processedOrderMsgKeys.has(mKey)) {
        duplicateDetected = true;
        return;
      }
    }
    const latestLocalCount = Number(latestDb.counters[dailyCounterKey] || 0);
    const prevCount = Math.max(latestLocalCount, supaDailyCount);
    nextNum = prevCount + 1;
    latestDb.counters[dailyCounterKey] = nextNum;

    orderId = `TG-${Math.abs(chatId)}-${nextNum}-${Date.now().toString().slice(-4)}`;
    latestDb.orders.push({
      orderId,
      storeId,
      orderNumber: nextNum,
      chatId,
      chatTitle,
      senderName,
      sku: result.sku,
      productName,
      price: totalPrice,
      codPrice,
      phone: result.phone,
      size: result.size,
      color: result.color,
      qty,
      accessories: orderAccessories,
      location: result.location,
      status: 'Pending',
      createdAt: new Date().toISOString(),
    });
    if (replyToMessageId) {
      const mKey = `${chatId}:${replyToMessageId}`;
      processedOrderMsgKeys.add(mKey);
      latestDb.processedMsgKeys =
        latestDb.processedMsgKeys && typeof latestDb.processedMsgKeys === 'object' ? latestDb.processedMsgKeys : {};
      latestDb.processedMsgKeys[mKey] = Date.now();
      const pKeys = Object.keys(latestDb.processedMsgKeys);
      if (pKeys.length > 500) {
        for (const oldK of pKeys.slice(0, pKeys.length - 500)) delete latestDb.processedMsgKeys[oldK];
      }
    }
  });
  if (duplicateDetected) {
    console.log(`⏭️ Skipping duplicate order for already-processed message ${chatId}:${replyToMessageId}`);
    return;
  }
  const dbRef = freshDb;
  // Mark cached photo as already used for an order so a follow-up confirmation voice won't create a duplicate order
  const orderPhotoKey = `${storeId}:${chatId}`;
  const cachedOrderPhoto = lastPhotoByChat.get(orderPhotoKey);
  if (cachedOrderPhoto) {
    cachedOrderPhoto.usedForOrder = true;
    cachedOrderPhoto.orderNumber = nextNum;
    setLastPhotoForChat(orderPhotoKey, cachedOrderPhoto);
  }

  if (userKey) {
    const pMap = customerProfilesByStore.get(storeId) || new Map();
    const prevP = pMap.get(userKey) || { name: senderName, orderCount: 0 };
    pMap.set(userKey, {
      name: senderName,
      username: senderUsername || prevP.username || '',
      orderCount: (Number(prevP.orderCount) || 0) + 1,
      lastSku: result.sku || prevP.lastSku || '',
      lastSize: result.size || prevP.lastSize || '',
      lastLocation: result.location || prevP.lastLocation || '',
      lastPhone: result.phone || prevP.lastPhone || '',
      lastSeenAt: new Date().toISOString(),
    });
    customerProfilesByStore.set(storeId, pMap);
    dirtyChatHistoryStores.add(storeId);
  }

  const codDisplayVal = priceBreakdownMatch
    ? priceBreakdownMatch[0].trim()
    : hasStatedPrice
    ? `$${Number(codPrice).toFixed(2).replace(/\.00$/, '')}`
    : '';
  const customerOrderNote = String(pending.customerOrderNote || '').trim();

  const supaRes = await saveOrderToSupabase({
    order_id: orderId,
    store_id: storeId,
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
    note: priceBreakdownMatch
      ? `COD: ${priceBreakdownMatch[0].trim()}`
      : (hasStatedPrice ? `COD: $${codPrice}` : (botConfig.prioritizeWholesale ? 'COD: NONE' : '')),
    items: [
      {
        id: matchedProd?.id || undefined,
        name: productName,
        sku: result.sku || '',
        size: result.size || '',
        color: result.color || '',
        qty,
        price: unitPrice,
        cod_display: codDisplayVal,
        cod_none: !codDisplayVal && Boolean(botConfig.prioritizeWholesale),
        order_note: customerOrderNote,
        image: matchedProd?.image_url || '',
        image_url: matchedProd?.image_url || '',
      },
    ],
    created_at: new Date().toISOString(),
  });

  let stockRes = null;
  if (matchedProd && botConfig.autoDeductStock !== false) {
    stockRes = await deductStockInSupabase({
      storeId,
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

  if (botConfig.prioritizeWholesale) {
    const fmtP = (n) => Number(n).toFixed(2).replace(/\.00$/, '');
    const wholesaleFmt = fmtP(totalPrice);

    let groupTotalItems = 0;
    let groupUnpaidTotal = 0;
    let queriedFromSupa = false;
    const todayKeyPP = toPhnomPenhDateKey(new Date());
    const todayStartIsoPP = new Date(`${todayKeyPP}T00:00:00+07:00`).toISOString();

    if (supabase && storeId) {
      try {
        const { data: grpOrders } = await supabase
          .from('orders')
          .select('order_id, total_amount, status, items')
          .eq('store_id', storeId)
          .like('order_id', `TG-${Math.abs(chatId)}-%`)
          .gte('created_at', todayStartIsoPP)
          .neq('status', 'Cancelled');
        if (Array.isArray(grpOrders)) {
          queriedFromSupa = true;
          let sawCurrent = false;
          for (const o of grpOrders) {
            if (o.order_id === orderId) sawCurrent = true;
            const itemsArr = Array.isArray(o.items) ? o.items : [];
            const oQty = itemsArr.length > 0
              ? itemsArr.reduce((s, it) => s + (Number(it.qty) || 1), 0)
              : 1;
            groupTotalItems += oQty;
            if (String(o.status || 'Pending').toLowerCase() === 'pending') {
              groupUnpaidTotal += Number(o.total_amount || 0);
            }
          }
          if (!sawCurrent) {
            groupTotalItems += qty;
            groupUnpaidTotal += totalPrice;
          }
        }
      } catch (_) {}
    }

    if (!queriedFromSupa) {
      const localGrp = dbRef.orders.filter(
        (o) =>
          (o.storeId || DEFAULT_STORE_ID) === storeId &&
          String(o.chatId) === String(chatId) &&
          String(o.status || 'Pending').toLowerCase() !== 'cancelled' &&
          toPhnomPenhDateKey(new Date(o.createdAt || o.created_at || o.timestamp || Date.now())) === todayKeyPP
      );
      groupTotalItems = localGrp.reduce((s, o) => s + (Number(o.qty) || 1), 0);
      groupUnpaidTotal = localGrp
        .filter((o) => String(o.status || 'Pending').toLowerCase() === 'pending')
        .reduce((s, o) => s + (Number(o.price) || 0), 0);
    }

    const todayLocalGrp = (Array.isArray(dbRef.orders) ? dbRef.orders : []).filter(
      (o) =>
        (o.storeId || DEFAULT_STORE_ID) === storeId &&
        String(o.chatId) === String(chatId) &&
        String(o.status || 'Pending').toLowerCase() !== 'cancelled' &&
        toPhnomPenhDateKey(new Date(o.createdAt || o.created_at || o.timestamp || Date.now())) === todayKeyPP
    );
    const groupAccessories = [];
    let sawCurrentAcc = false;
    for (const o of todayLocalGrp) {
      if (o.orderId === orderId) sawCurrentAcc = true;
      if (Array.isArray(o.accessories)) groupAccessories.push(...o.accessories);
    }
    if (!sawCurrentAcc && orderAccessories.length > 0) {
      groupAccessories.push(...orderAccessories);
    }
    const accSuffix = formatAccessorySuffix(orderAccessories);
    const groupAccSuffix = formatAccessorySuffix(groupAccessories);

    const isSelfPickupOrder =
      Boolean(result.is_self_pickup) ||
      /មកយកដល់ហាង|ទៅយកខ្លួនឯង|មកយកខ្លួនឯង|យកទុកឱ្យ|យកទុកអោយ|self.?pickup/i.test(String(result.location || ''));
    reply =
      `🛍️ ទទួលការកុម្ម៉ង់ **${qty} ទំនិញ${accSuffix}**\n` +
      `⏳ កុម្ម៉ង់សរុប **#${nextNum}** រួចរាល់${isSelfPickupOrder ? ' (🏪 មកយកដល់ហាង)' : ''}\n` +
      `📦 ចំនួនសរុប៖ **${groupTotalItems} ទំនិញ${groupAccSuffix}**\n` +
      `━━━━━━━━━━━━━━━━━━`;
  }
  if (replyToMessageId) {
    const mKey = `${chatId}:${replyToMessageId}`;
    processedOrderMsgKeys.add(mKey);
    const pDb = loadOrders();
    pDb.processedMsgKeys = pDb.processedMsgKeys && typeof pDb.processedMsgKeys === 'object' ? pDb.processedMsgKeys : {};
    pDb.processedMsgKeys[mKey] = Date.now();
    const pKeys = Object.keys(pDb.processedMsgKeys);
    if (pKeys.length > 500) {
      for (const oldK of pKeys.slice(0, pKeys.length - 500)) delete pDb.processedMsgKeys[oldK];
    }
    saveOrders(pDb);
  }

  // Missing-Info & Invalid Phone Error Resolver
  const isSelfPickup =
    Boolean(result.is_self_pickup) ||
    /មកយកដល់ហាង|ទៅយកខ្លួនឯង|មកយកខ្លួនឯង|self.?pickup/i.test(String(result.location || ''));
  const phoneDigits = String(result.phone || '').replace(/\D/g, '');
  const isValidKhPhone = /^0\d{8,9}$/.test(phoneDigits);
  const missingPhone = !isSelfPickup && !phoneDigits;
  const invalidPhone = Boolean(phoneDigits) && !isValidKhPhone;
  const missingSize = !String(result.size || '').trim();
  const missingLocation = !isSelfPickup && !String(result.location || '').trim();

  if (missingPhone || invalidPhone || missingSize || missingLocation) {
    const issues = [];
    if (missingPhone) issues.push('📞 លេខទូរស័ព្ទ (មិនទាន់ដាក់)');
    else if (invalidPhone) issues.push(`📞 លេខទូរស័ព្ទ "${result.phone}" ខុសខ្ទង់ (${phoneDigits.length} ខ្ទង់ — លេខខ្មែរត្រូវមាន 9–10 ខ្ទង់)`);
    if (missingSize) issues.push('👟 Size');
    if (missingLocation) issues.push('📍 ទីតាំងដឹកជញ្ជូន');

    incompleteOrderByChat.set(String(chatId), {
      orderId,
      orderNumber: nextNum,
      storeId,
      phone: result.phone || '',
      size: result.size || '',
      location: result.location || '',
      missingPhone,
      invalidPhone,
      missingSize,
      missingLocation,
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
  } else {
    incompleteOrderByChat.delete(String(chatId));
  }

  const sentOrderMsg = await bot.sendMessage(chatId, reply, {
    reply_to_message_id: replyToMessageId,
    parse_mode: 'Markdown',
  });

  if (replyToMessageId) {
    const mapDb = loadOrders();
    mapDb.orderByTgMsg = mapDb.orderByTgMsg && typeof mapDb.orderByTgMsg === 'object' ? mapDb.orderByTgMsg : {};
    mapDb.orderByTgMsg[`${chatId}:${replyToMessageId}`] = {
      orderId,
      orderNumber: nextNum,
      storeId,
      chatId,
      msgId: replyToMessageId,
      botMessageId: sentOrderMsg?.message_id || null,
      sku: result.sku || '',
      productName,
      size: result.size || '',
      color: result.color || '',
      qty,
      createdAt: Date.now(),
    };
    const mKeys = Object.keys(mapDb.orderByTgMsg);
    if (mKeys.length > 500) {
      for (const oldK of mKeys.slice(0, mKeys.length - 500)) delete mapDb.orderByTgMsg[oldK];
    }
    saveOrders(mapDb);
  }
}

// Shared bank notification processor used by both Bot API (human-forwarded) & Userbot Listener (PayWay/Wing bots)
async function processIncomingBankNotification({ botInst, storeId, text, msgDate, bankHint = '' }) {
  if (!text) return;
  const usdMatch = text.match(/(?:\$|USD\s*)([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:USD|\$)/i);
  const khrMatch = text.match(/(?:៛|KHR\s*)([\d,]+)|([\d,]+)\s*(?:KHR|៛|រៀល)/i);
  const refMatch = text.match(/(?:trx\.?\s*id|ref|reference|id)[:\s#]*([A-Z0-9-]{5,})/i);
  const apvMatch = text.match(/(?:apv|approval)[:\s#]*([A-Z0-9-]{4,})/i);
  const parsedUsd = usdMatch ? parseFloat((usdMatch[1] || usdMatch[2] || '0').replace(/,/g, '')) : 0;
  const parsedKhr = khrMatch ? parseFloat((khrMatch[1] || khrMatch[2] || '0').replace(/,/g, '')) : 0;
  const parsedAmt = parsedUsd > 0 ? parsedUsd : parsedKhr > 0 ? parsedKhr / 4100 : 0;
  const parsedRef = refMatch ? refMatch[1].trim() : null;
  const parsedApv = apvMatch ? apvMatch[1].trim() : null;
  if (!(parsedAmt > 0 || parsedRef || parsedApv)) return;

  const alertTime = msgDate instanceof Date && !isNaN(msgDate.getTime()) ? msgDate : new Date();
  const db = loadOrders();
  const todayPP = toPhnomPenhDateKey(alertTime);
  db.bankNotifications = Array.isArray(db.bankNotifications) ? db.bankNotifications : [];
  // Avoid recording exact duplicate alert within 60 seconds
  const isDupAlert = db.bankNotifications.some(
    (b) =>
      b.storeId === storeId &&
      ((parsedRef && b.reference === parsedRef) ||
        (Math.abs(Number(b.amount) - parsedAmt) < 0.01 &&
          Math.abs(alertTime.getTime() - new Date(b.createdAt || 0).getTime()) < 60 * 1000 &&
          b.rawText === text.slice(0, 300)))
  );
  if (isDupAlert) return;

  const payerMatch = text.match(/(?:paid\s+by|from)\s+([^\(\n\r]+?)\s*(?:\(|on\s+|via\s+|to\s+|$)/i);
  const rawPayerFull = payerMatch ? payerMatch[1].trim().replace(/\s+/g, ' ') : '';
  const payerParts = rawPayerFull ? rawPayerFull.split(' ').filter(Boolean) : [];
  const rawGiven = payerParts.length > 0 ? payerParts[payerParts.length - 1] : '';
  const payerFirstName =
    rawGiven && /^[A-Z]+$/.test(rawGiven)
      ? rawGiven.charAt(0).toUpperCase() + rawGiven.slice(1).toLowerCase()
      : rawGiven;

  db.bankNotifications.push({
    storeId,
    amount: parsedAmt,
    reference: parsedRef,
    apv: parsedApv,
    payerName: payerFirstName,
    dateKey: todayPP,
    rawText: text.slice(0, 300),
    createdAt: alertTime.toISOString(),
  });
  if (db.bankNotifications.length > 500) {
    db.bankNotifications = db.bankNotifications.slice(-500);
  }

  // Push live bank voice alert to Supabase so the open Dashboard speaks it out loud immediately
  if (supabase && Date.now() - alertTime.getTime() < 5 * 60 * 1000) {
    try {
      const { data: sRow } = await supabase.from('stores').select('settings').eq('id', storeId).maybeSingle();
      const curSettings = sRow?.settings && typeof sRow.settings === 'object' ? sRow.settings : {};
      await supabase
        .from('stores')
        .update({
          settings: {
            ...curSettings,
            latest_bank_voice_alert: {
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              bankName:
                /via\s+aba|aba\s+pay|aba\s+khqr|payway|at\s+soveasna\s+seng|apv:/i.test(`${bankHint || ''} ${text}`)
                  ? 'ABA'
                  : /wingpay|wing\s+notif|received at\s+seng\s+soveasna|with ref\s+000\d+/i.test(`${bankHint || ''} ${text}`)
                  ? 'Wing'
                  : /acleda/i.test(`${bankHint || ''} ${text}`)
                  ? 'ACLEDA'
                  : 'ABA',
              amountUsd: parsedUsd,
              amountKhr: parsedKhr,
              payerName: payerFirstName,
              reference: parsedRef || parsedApv || '',
              createdAt: alertTime.toISOString(),
            },
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', storeId);
    } catch (_) {}
  }

  // Reverse Auto-Verify: check if any member sent a Slip within the last 10 hours waiting for this bank alert
  db.pendingBankSlips = Array.isArray(db.pendingBankSlips) ? db.pendingBankSlips : [];
  const cutoffMs = Date.now() - 10 * 3600 * 1000;
  const matchIdx = db.pendingBankSlips.findIndex((ps) => {
    if (ps.storeId !== storeId) return false;
    if (ps.isDuplicate) return false;
    if (new Date(ps.createdAt || 0).getTime() < cutoffMs) return false;
    const psRef = String(ps.refRaw || '').toLowerCase();
    const refOk =
      psRef &&
      ((parsedRef && parsedRef.toLowerCase() === psRef) || (parsedApv && parsedApv.toLowerCase() === psRef));
    const amtOk = parsedAmt > 0 && ps.dateKey === todayPP && Math.abs(Number(ps.slipAmt) - parsedAmt) < 0.05;
    return refOk || amtOk;
  });

  if (matchIdx >= 0) {
    const ps = db.pendingBankSlips.splice(matchIdx, 1)[0];
    const unpaidOrds = (Array.isArray(db.orders) ? db.orders : []).filter(
      (o) =>
        (o.storeId || DEFAULT_STORE_ID) === storeId &&
        String(o.chatId) === String(ps.chatId) &&
        !['cancelled', 'paid', 'completed', 'delivered'].includes(String(o.status || '').toLowerCase())
    );
    const totalUnpaid = unpaidOrds.reduce((s, o) => s + (Number(o.price) || 0), 0);
    const latestOrd = unpaidOrds[unpaidOrds.length - 1];
    let toSettle = [];
    if (unpaidOrds.length > 1 && totalUnpaid > 0 && Math.abs(ps.slipAmt - totalUnpaid) < 0.05) {
      toSettle = unpaidOrds;
    } else if (latestOrd && Number(latestOrd.price) > 0 && Math.abs(ps.slipAmt - Number(latestOrd.price)) < 0.05) {
      toSettle = [latestOrd];
    }
    for (const ord of toSettle) {
      ord.status = 'Completed';
      ord.paidAt = new Date().toISOString();
    }
    const settledIds = toSettle.map((o) => o.orderId).filter(Boolean);
    if (supabase && settledIds.length > 0) {
      try { await supabase.from('orders').update({ status: 'Completed' }).in('order_id', settledIds); } catch {}
    }
    if (supabase && ps.refRaw) {
      try {
        const { data: sRow } = await supabase.from('stores').select('settings').eq('id', storeId).maybeSingle();
        const curSettings = sRow?.settings && typeof sRow.settings === 'object' ? sRow.settings : {};
        const slipsArr = Array.isArray(curSettings.telegram_slips) ? curSettings.telegram_slips : [];
        const updatedSlips = slipsArr.map((sl) =>
          String(sl.reference || '').toLowerCase() === ps.refRaw.toLowerCase()
            ? { ...sl, status: 'verified', bank_matched: true, matched_order_ids: settledIds }
            : sl
        );
        await supabase
          .from('stores')
          .update({ settings: { ...curSettings, telegram_slips: updatedSlips }, updated_at: new Date().toISOString() })
          .eq('id', storeId);
      } catch (_) {}
    }
    const numList = toSettle.map((o) => `#${o.orderNumber}`).join(', ');
    if (botInst) {
      const approvedText =
        `✅ **បានបង់ប្រាក់ជោគជ័យ!** 🎉✨\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `💰 ចំនួនទឹកប្រាក់៖ **$${Number(ps.slipAmt).toFixed(2)}**\n` +
        (ps.refRaw ? `🔖 លេខ Ref៖ \`${ps.refRaw}\`\n` : '') +
        (numList ? `🟢 កាត់បញ្ជីកុម្ម៉ង់ **${numList}** ជា **ជោគជ័យ (Delivered)** រួចរាល់!\n` : '') +
        `🙏 អរគុណច្រើនបង! 💐💖`;
      let editedOk = false;
      if (ps.botMessageId) {
        try {
          await botInst.editMessageText(approvedText, {
            chat_id: ps.chatId,
            message_id: ps.botMessageId,
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: [] },
          });
          editedOk = true;
        } catch (_) {}
      }
      if (!editedOk) {
        await botInst
          .sendMessage(ps.chatId, approvedText, {
            reply_to_message_id: ps.replyToMessageId || undefined,
            parse_mode: 'Markdown',
          })
          .catch(() => {});
      }
    }
  }

  saveOrders(db);
}

// Core message handler scoped strictly to resolved storeId
async function handleIncomingMessage({ bot, botToken, fixedStoreId, msg }) {
  const chatId = msg.chat.id;
  const chatTitle = msg.chat.title || 'Private Chat';
  const senderName = msg.from?.first_name || 'Customer';
  const text = msg.caption || msg.text || '';
  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const hasVoice = Boolean(msg.voice || msg.audio);
  const isPdfSlip = Boolean(
    msg.document &&
      (msg.document.mime_type === 'application/pdf' || /\.pdf$/i.test(msg.document.file_name || '')) &&
      (msg.document.file_size || 0) < 5 * 1024 * 1024
  );

  if (!text && !hasPhoto && !hasVoice && !isPdfSlip) return;

  // Quick /groupid & /id helper commands so any store owner can get their Telegram Group/Personal Chat ID
  if (/^\/groupid\b/i.test(text.trim())) {
    await bot.sendMessage(
      chatId,
      `🆔 លេខ Group ID នេះគឺ៖ \`${chatId}\`\nសូម Copy លេខនេះទៅដាក់ក្នុងផ្ទាំង **គ្រប់គ្រង AI Bot** នៃហាងបងលើវេបសាយ!`,
      { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
    );
    return;
  }
  if (/^\/(?:id|myid)\b/i.test(text.trim())) {
    await bot.sendMessage(
      chatId,
      `🆔 លេខ Chat ID ផ្ទាល់ខ្លួនរបស់បងគឺ៖ \`${msg.from?.id || chatId}\`\nសូម Copy លេខនេះទៅដាក់ក្នុងប្រអប់ **Boss Telegram Chat ID** លើ Dashboard ដើម្បីឱ្យ Jeny ផ្ញើពាក្យពិបាក/សំណួរមិនយល់មកបងបង្រៀនបាន!`,
      { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
    );
    return;
  }

  // Resolve storeId strictly: dedicated bot uses fixedStoreId; central bot checks allowedGroupIds map first, then bossTelegramChatId (for DM Reply-to-Teach)
  let storeId = fixedStoreId || groupToStoreIdMap.get(String(chatId)) || '';
  if (!storeId && msg.chat?.type === 'private') {
    for (const [sId, cfg] of storeConfigsById.entries()) {
      if (String(cfg?.bossTelegramChatId || '').trim() === String(chatId)) {
        storeId = sId;
        break;
      }
    }
  }
  if (!storeId) storeId = DEFAULT_STORE_ID;
  let botConfig = storeConfigsById.get(storeId) || getDefaultConfig(storeId);

  if (/សាមាជិកបោះដុំ|សមាជិកបោះដុំ|បោះដុំ|ដុំ|wholesale/i.test(chatTitle)) {
    botConfig = { ...botConfig, prioritizeWholesale: true };
  }

  if (botConfig.enabled === false) return;

  const defaultBankIds = storeId === DEFAULT_STORE_ID ? ['-1004406718968', '-1002259080843', '-1005896092746'] : [];
  const bankGroupIds = new Set([
    ...defaultBankIds,
    ...String(botConfig.bankNotifyGroupId || '')
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    ...(Array.isArray(botConfig.bankNotifyGroupIds) ? botConfig.bankNotifyGroupIds.map((s) => String(s).trim()).filter(Boolean) : []),
  ]);
  const isBankNotifyGroup = bankGroupIds.has(String(chatId));
  if (msg.from?.is_bot && msg.from?.username !== 'GroupAnonymousBot' && !isBankNotifyGroup) return;

  // Record bank notification messages from configured bankNotifyGroupId(s) silently
  if (isBankNotifyGroup) {
    await processIncomingBankNotification({ botInst: bot, storeId, text });
    return;
  }

  // 🌐 Main Boss command: /global បត = ខេត្តបាត់ដំបង (teaches shared Khmer abbreviation knowledge to ALL stores!)
  if (
    storeId === DEFAULT_STORE_ID &&
    isBossSender(msg, botConfig) &&
    /^(?:\/global|បង្រៀនរួម)\s+(.+)$/i.test(text.trim())
  ) {
    const gm = text.trim().match(/^(?:\/global|បង្រៀនរួម)\s+(.+)$/i);
    const gPayload = gm ? gm[1].trim() : '';
    const gRes = await addGlobalKhmerKnowledge(gPayload);
    if (gRes.ok) {
      await bot.sendMessage(
        chatId,
        `🌐 *បានបន្ថែមចំណេះដឹងរួមសម្រាប់គ្រប់ហាងទាំងអស់!* 🎉\n\n📚 "${gRes.noteText.replace(/[*_`[\]()]/g, '')}"\n\nចាប់ពីពេលនេះទៅ Jeny គ្រប់ហាងទាំងអស់នឹងយល់ពាក្យនេះដូចគ្នាចាស! 💖`,
        { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
      );
    } else {
      await bot.sendMessage(
        chatId,
        `⚠️ សូមសរសេរតាមទម្រង់៖ \`/global បត = ខេត្តបាត់ដំបង\``,
        { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
      );
    }
    return;
  }

  // On-demand boss command: /unknown or "Jeny ពាក្យមិនយល់" sends pending unknown-terms summary digest
  if (isBossSender(msg, botConfig) && /^(?:\/unknown|jeny\s*ពាក្យមិនយល់|ពាក្យមិនយល់|សង្ខេបពាក្យមិនយល់)\s*$/i.test(text.trim())) {
    const bossTarget = resolveBossChatId(storeId, botConfig) || String(chatId);
    await sendUnknownTermsDigestToBoss({
      bot,
      storeId,
      botConfig,
      bossChatId: msg.chat?.type === 'private' ? String(chatId) : bossTarget,
      isManual: true,
    });
    if (msg.chat?.type !== 'private' && bossTarget !== String(chatId)) {
      await bot.sendMessage(chatId, `📩 អូនបានផ្ញើរបាយការណ៍សង្ខេបពាក្យមិនយល់ចូល DM មេរួចហើយចាស!`, {
        reply_to_message_id: msg.message_id,
      }).catch(() => {});
    }
    return;
  }

  // 🎓 Owner Reply-to-Teach: allow shop owner to reply directly to an unknown-term DM OR daily digest (no "Jeny" prefix required)
  const repliedMsg = msg.reply_to_message;
  if (repliedMsg?.message_id && text && !hasPhoto && !hasVoice && isBossSender(msg, botConfig)) {
    const repliedText = String(repliedMsg.text || repliedMsg.caption || '');
    const allUnkCodes = Array.from(
      new Set((repliedText.match(/\bUNK-\d+-[A-Z0-9]+\b/gi) || []).map((c) => c.toUpperCase()))
    );
    const digestIds = pendingDigestByBossMsgId.get(`${storeId}:${repliedMsg.message_id}`) || (allUnkCodes.length > 1 ? allUnkCodes : null);
    if (digestIds && digestIds.length > 0) {
      const bulk = await applyBulkOwnerTeaching({ storeId, idList: digestIds, replyText: text.trim() });
      if (bulk.ok && bulk.taught.length > 0) {
        const cleanLines = bulk.taught.map((t, i) => `${i + 1}. "${t.replace(/[*_`[\]()]/g, '')}"`).join('\n');
        await bot.sendMessage(
          chatId,
          `✅ *អរគុណមេ! អូនបានរៀន & Upgrade ${bulk.taught.length} ពាក្យរួចរាល់!* 🎓\n\n${cleanLines}\n\nលើកក្រោយអូននឹងយល់ភ្លាមៗចាស! 💖`,
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
        return;
      }
    }
    const mappedUnkId =
      pendingUnknownByBossMsgId.get(`${storeId}:${repliedMsg.message_id}`) ||
      (allUnkCodes.length === 1 ? allUnkCodes[0] : null);
    if (mappedUnkId || (msg.chat?.type === 'private' && repliedMsg.from?.is_bot && /អត់យល់ពាក្យ|កូដ៖.*UNK-/i.test(repliedText))) {
      const taught = await applyOwnerTeaching({
        storeId,
        unkId: mappedUnkId,
        replyMsgId: repliedMsg.message_id,
        replyText: text.trim(),
        botConfig,
        isMainBoss: storeId === DEFAULT_STORE_ID && isBossSender(msg, botConfig),
      });
      if (taught.ok) {
        const extraLine = taught.sharedGlobally
          ? `\n🌐 *បានចែករំលែកទៅគ្រប់ហាងទាំងអស់ផងដែរ!*`
          : storeId === DEFAULT_STORE_ID
          ? `\n💡 _ចង់ចែករំលែកពាក្យនេះទៅគ្រប់ហាង? វាយ \`/global ${taught.noteText.replace(/[*_`[\]()]/g, '')}\`_`
          : '';
        await bot.sendMessage(
          chatId,
          `✅ *អរគុណមេ! អូនបានរៀន & Upgrade ខ្លួនឯងរួចរាល់!* 🎓\n\n🧠 "${taught.noteText.replace(/[*_`[\]()]/g, '')}"${extraLine}\n\nលើកក្រោយបើមានភ្ញៀវនិយាយពាក្យនេះទៀត អូននឹងយល់ភ្លាមៗចាស! 💖`,
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
        return;
      }
    }
  }

  // Only run Orders, Slips, or explicit Jeny mentions (/commands); stay silent on casual chat unless called by name
  const botNameEsc = String(botConfig.botName || 'Jeny').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const calledJeny = new RegExp(`(?:\\bjeny\\b|ជេនី|ជេននី|\\b${botNameEsc}\\b|^[!/])`, 'i').test(String(text || '').trim());
  const repliedToBot = Boolean(msg.reply_to_message?.from?.is_bot);
  const incEntryForGate = incompleteOrderByChat.get(String(chatId));
  const hasActiveIncFromSender = Boolean(
    incEntryForGate &&
      incEntryForGate.expiresAt > Date.now() &&
      (repliedToBot || !incEntryForGate.senderId || String(incEntryForGate.senderId) === String(msg.from?.id || ''))
  );
  const hasPendingDup = pendingDuplicateByChat.has(String(chatId));
  const isConfirmWord = /^\s*(?:yes|no|បាទ|ចាស|ចា៎|ទេ|អត់)\s*$/i.test(text || '');
  const looksLikeOrderOrAction =
    hasPhoto ||
    hasVoice ||
    isPdfSlip ||
    repliedToBot ||
    hasActiveIncFromSender ||
    (isConfirmWord && (repliedToBot || hasActiveIncFromSender || hasPendingDup)) ||
    /\b0\d{7,9}\b|\bsize\s*\d+|\bcod\b|#\d+|cancel|បោះបង់|ប្ដូរ\s*(?:\d+|size|ទំហំ|លេខ|ពណ៌|ម៉ូត)|កែ\s*(?:\d+|size|ទំហំ|លេខ|ទីតាំង|ពណ៌|តម្លៃ|order)/i.test(text || '');
  if (!calledJeny && !looksLikeOrderOrAction) return;

  // In groups, ignore admin messages unless they include an explicit command/signal for Jeny
  if (await isGroupAdmin(bot, chatId, msg)) {
    if (/^(?:\/remind|jeny\s*រំលឹក|រំលឹកលុយ)/i.test(text || '')) {
      const sent = await sendGroupPaymentReminder(storeId, chatId, bot, botConfig, true);
      if (!sent) {
        await bot.sendMessage(chatId, `✅ ថ្ងៃនេះគ្រុបយើងគ្មាន Order ជំពាក់ (Pending) ទេបង!`, {
          reply_to_message_id: msg.message_id,
        });
      }
      return;
    }
    if (/^(?:\/summary|jeny\s*សរុប|សរុបប្រចាំថ្ងៃ|សរុបលុយថ្ងៃនេះ)/i.test(text || '')) {
      const todayKey = toPhnomPenhDateKey(new Date());
      const summaryMsg = await buildDetailedGroupDailySummary(storeId, chatId, chatTitle, todayKey);
      await bot.sendMessage(
        chatId,
        summaryMsg || `📊 ថ្ងៃនេះ (${todayKey}) មិនទាន់មាន Order ឬ Slip ក្នុងគ្រុបនៅឡើយទេបង!`,
        { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
      );
      return;
    }
    if (!hasAdminCommandSignal(text, msg) && !looksLikeOrderOrAction) {
      return;
    }
  }

  // Handle reply to fill missing/invalid info on an existing incomplete order (no duplicate order created)
  const incOrd = incompleteOrderByChat.get(String(chatId));
  if (incOrd && incOrd.expiresAt > Date.now() && text && !hasPhoto && !hasVoice) {
    const tTrim = text.trim();
    const isReplyToBot = Boolean(msg.reply_to_message?.from?.is_bot);
    const phoneMatch = tTrim.match(/\b(0\d{8,9})\b/);
    const sizeMatch = tTrim.match(/^(?:size\s*[:៖]?\s*)?(\d{2}|XS|S|M|L|XL|XXL)$/i);
    const looksLikeShortFix =
      isReplyToBot ||
      ((incOrd.missingPhone || incOrd.invalidPhone) && Boolean(phoneMatch) && tTrim.length <= 24) ||
      (incOrd.missingSize && Boolean(sizeMatch) && tTrim.length <= 16);

    if (looksLikeShortFix) {
      let updatedAny = false;
      const updatesNote = [];

      if ((incOrd.missingPhone || incOrd.invalidPhone) && phoneMatch) {
        incOrd.phone = phoneMatch[1];
        incOrd.missingPhone = false;
        incOrd.invalidPhone = false;
        updatedAny = true;
        updatesNote.push(`📞 លេខទូរស័ព្ទ៖ **${incOrd.phone}**`);
      } else if ((incOrd.missingPhone || incOrd.invalidPhone) && /^\d+$/.test(tTrim.replace(/\s+/g, ''))) {
        const badDigits = tTrim.replace(/\D/g, '');
        if (badDigits.length < 9 || badDigits.length > 10 || !badDigits.startsWith('0')) {
          await bot.sendMessage(
            chatId,
            `⚠️ លេខ "${tTrim}" នៅតែខុសខ្ទង់ចា៎ (${badDigits.length} ខ្ទង់)! លេខទូរស័ព្ទខ្មែរត្រូវចាប់ផ្ដើមពី 0 និងមាន 9 ឬ 10 ខ្ទង់ សូមផ្ញើម្ដងទៀតណាបង 🙏`,
            { reply_to_message_id: msg.message_id }
          );
          return;
        }
      }

      if (incOrd.missingSize && sizeMatch) {
        incOrd.size = sizeMatch[1].toUpperCase();
        incOrd.missingSize = false;
        updatedAny = true;
        updatesNote.push(`👟 Size៖ **${incOrd.size}**`);
      }

      if (
        incOrd.missingLocation &&
        !phoneMatch &&
        !sizeMatch &&
        tTrim.length >= 3 &&
        tTrim.length <= 120 &&
        !/^(?:សួស្ដី|hello|hi|ok|អរគុណ|បាទ|ចាស|ចា៎)/i.test(tTrim)
      ) {
        incOrd.location = tTrim;
        incOrd.missingLocation = false;
        updatedAny = true;
        updatesNote.push(`📍 ទីតាំង៖ **${incOrd.location}**`);
      }

      if (updatedAny) {
        const localDb = loadOrders();
        const locOrd = localDb.orders.find((o) => o.orderId === incOrd.orderId);
        if (locOrd) {
          locOrd.phone = incOrd.phone;
          locOrd.size = incOrd.size;
          locOrd.location = incOrd.location;
          saveOrders(localDb);
        }

        if (supabase && incOrd.storeId) {
          try {
            const { data: supaRow } = await supabase
              .from('orders')
              .select('items')
              .eq('order_id', incOrd.orderId)
              .eq('store_id', incOrd.storeId)
              .maybeSingle();
            const itemsArr = Array.isArray(supaRow?.items) ? supaRow.items : [];
            if (itemsArr[0] && incOrd.size) itemsArr[0].size = incOrd.size;
            await supabase
              .from('orders')
              .update({
                phone: incOrd.phone || '',
                phone_number: incOrd.phone || '',
                address: incOrd.location || '',
                delivery_address: incOrd.location || '',
                items: itemsArr,
              })
              .eq('order_id', incOrd.orderId)
              .eq('store_id', incOrd.storeId);
          } catch (_) {}
        }

        const stillMissing = [];
        if (incOrd.missingPhone || incOrd.invalidPhone) stillMissing.push('📞 លេខទូរស័ព្ទ');
        if (incOrd.missingSize) stillMissing.push('👟 Size');
        if (incOrd.missingLocation) stillMissing.push('📍 ទីតាំង');

        if (stillMissing.length === 0) {
          incompleteOrderByChat.delete(String(chatId));
        }

        await bot.sendMessage(
          chatId,
          `✅ បានបំពេញព័ត៌មានចូលកុម្ម៉ង់ **#${incOrd.orderNumber}** រួចរាល់ចា៎!\n${updatesNote.join('\n')}` +
            (stillMissing.length > 0 ? `\n\n⚠️ នៅខ្វះ៖ ${stillMissing.join(' • ')}` : ''),
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
        return;
      }
    }
  }

  // Quick /report or /summary command for instant per-group (e.g. wholesale member) report
  if (/^\/(report|summary)\b/i.test(text.trim())) {
    const summaryText = await buildSalesSummary(storeId, chatId, chatTitle, { groupOnly: true });
    await bot.sendMessage(chatId, `📊 **របាយការណ៍ប្រចាំគ្រុប "${chatTitle}"**\n\n${summaryText}`, {
      reply_to_message_id: msg.message_id,
      parse_mode: 'Markdown',
    });
    return;
  }

  // Order & Delivery Tracking Lookup by phone or #orderNumber
  if (
    text &&
    !hasPhoto &&
    !hasVoice &&
    /(?:ដល់ណា|ផ្ញើចេញ|ចេញដំណើរ|ដឹកជញ្ជូន|ស្ថានភាព|ឆែក|តាមដាន|tracking|status)/i.test(text)
  ) {
    const trackPhoneM = text.match(/\b(0\d{8,9})\b/);
    const trackNumM = text.match(/#\s*(\d+)/);
    if (trackPhoneM || trackNumM) {
      const targetPhone = trackPhoneM ? trackPhoneM[1] : null;
      const targetNum = trackNumM ? trackNumM[1] : null;
      let matchedOrders = [];

      if (supabase && storeId) {
        try {
          let q = supabase
            .from('orders')
            .select('order_id, customer_name, phone, address, total_amount, status, note, items, created_at')
            .eq('store_id', storeId)
            .order('created_at', { ascending: false })
            .limit(10);
          if (targetPhone) {
            q = q.or(`phone.eq.${targetPhone},phone_number.eq.${targetPhone}`);
          } else if (targetNum) {
            q = q.like('order_id', `TG-${Math.abs(chatId)}-${targetNum}-%`);
          }
          const { data: rows } = await q;
          if (Array.isArray(rows) && rows.length > 0) matchedOrders = rows;
        } catch (_) {}
      }

      if (matchedOrders.length === 0) {
        const localDb = loadOrders();
        matchedOrders = localDb.orders
          .filter((o) => {
            if (targetPhone) return String(o.phone || '').replace(/\D/g, '') === targetPhone;
            if (targetNum) return String(o.chatId) === String(chatId) && String(o.orderNumber) === String(targetNum);
            return false;
          })
          .slice(-3)
          .reverse()
          .map((o) => ({
            order_id: o.orderId,
            phone: o.phone,
            address: o.location,
            total_amount: o.price,
            status: o.status,
            note: '',
            items: [{ name: o.productName, size: o.size, qty: o.qty }],
          }));
      }

      if (matchedOrders.length > 0) {
        const ord = matchedOrders[0];
        const stRaw = String(ord.status || 'Pending').toLowerCase();
        const stLabel =
          stRaw === 'completed'
            ? '🟢 Completed (ដឹកដល់ដៃភ្ញៀវរួចរាល់)'
            : stRaw === 'shipping' || stRaw === 'shipped'
            ? '🚚 កំពុងដឹកជញ្ជូន'
            : stRaw === 'paid'
            ? '✅ Paid (បង់លុយរួច — កំពុងរៀបចំ/ដឹកចេញ)'
            : stRaw === 'cancelled'
            ? '❌ Cancelled (បានលុបចោល)'
            : '⏳ Pending (រង់ចាំវេរលុយ/រៀបចំ)';
        const noteStr = String(ord.note || '');
        const courierMatch = noteStr.match(/(វីរៈប៊ុនថាំ|virak\s*buntham|j\s*&\s*t|jt\s*express|កាពីតូល|capitol)/i);
        const courierText = courierMatch ? courierMatch[1] : 'វីរៈប៊ុនថាំ / J&T (តាមទីតាំងដឹក)';
        const itemsStr = Array.isArray(ord.items)
          ? ord.items.map((i) => `${i?.name || 'ទំនិញ'}${i?.size ? ` (Size ${i.size})` : ''} x${i?.qty || i?.quantity || 1}`).join(', ')
          : 'ទំនិញ';

        const trackReply =
          `🔎 **ព័ត៌មានតាមដានកុម្ម៉ង់**\n` +
          `━━━━━━━━━━━━━━━━━━\n` +
          `🆔 លេខកុម្ម៉ង់៖ \`${ord.order_id}\`\n` +
          `📦 ម៉ូត៖ ${itemsStr}\n` +
          `📞 លេខទូរស័ព្ទ៖ ${ord.phone || '-'}\n` +
          `📍 ទីតាំង៖ ${ord.address || '-'}\n` +
          `🚚 ក្រុមហ៊ុនដឹកជញ្ជូន៖ ${courierText}\n` +
          `📌 ស្ថានភាព៖ **${stLabel}**`;

        await bot.sendMessage(chatId, trackReply, {
          reply_to_message_id: msg.message_id,
          parse_mode: 'Markdown',
        });
        return;
      }

      await bot.sendMessage(
        chatId,
        `🔎 អូនរកមិនឃើញកុម្ម៉ង់${targetPhone ? ` លេខ ${targetPhone}` : ` #${targetNum}`} ក្នុងប្រព័ន្ធទេបង! បងជួយពិនិត្យលេខម្ដងទៀតណា 🙏`,
        { reply_to_message_id: msg.message_id }
      );
      return;
    }
  }

  // Handle text Yes/No confirmation for duplicate order in this group
  const pendingDupId = pendingDuplicateByChat.get(String(chatId));
  if (pendingDupId && text) {
    const trimmedAns = text.trim();
    const isYes = /^(?:yes|y|បាទ|ចាស|ចា៎|យល់ព្រម)$/i.test(trimmedAns);
    const isNo = /^(?:no|n|ទេ|អត់|លុប|cancel)$/i.test(trimmedAns);
    if (isYes || isNo) {
      const pending = pendingDuplicateOrders.get(pendingDupId);
      pendingDuplicateOrders.delete(pendingDupId);
      pendingDuplicateByChat.delete(String(chatId));
      if (pending) {
        if (isYes) {
          await finalizePendingTelegramOrder({ bot, pending });
        } else {
          await bot.sendMessage(
            chatId,
            '🗑️ បានលុបការកុម្ម៉ង់ជាន់គ្នានេះចោលរួចរាល់ចា៎! (មិនបានកត់ត្រាចូលប្រព័ន្ធទេ)',
            { reply_to_message_id: msg.message_id }
          );
        }
        return;
      }
    }
  }

  // Quick /setnum <N> command isolated by `${storeId}:${chatId}`
  const setNumMatch = text.trim().match(/^\/setnum\s+(\d+)/i);
  if (setNumMatch) {
    const newCount = parseInt(setNumMatch[1], 10);
    const db = loadOrders();
    const counterKey = `${storeId}:${chatId}`;
    db.counters[counterKey] = newCount;
    saveOrders(db);
    await bot.sendMessage(
      chatId,
      `ចាសបង! អូនកំណត់លេខរៀងហាង ${botConfig.storeName} ត្រឹម #${newCount} ហើយ ការកុម្ម៉ង់លើកក្រោយនឹងរាប់ចាប់ពី #${newCount + 1} ទៅចាស!`,
      { reply_to_message_id: msg.message_id }
    );
    return;
  }

  console.log(`📩 [${storeId}] [${msg.chat.type}] ${chatTitle} | ${senderName}: "${text}" (photo: ${hasPhoto}, voice: ${hasVoice})`);

  const shouldSignalImmediately =
    hasPhoto || (hasVoice && botConfig.enableVoiceSupport !== false) || isLikelyQuestionOrGreeting(text);
  if (shouldSignalImmediately) {
    bot.sendChatAction(chatId, 'typing').catch(() => {});
    reactToMessage(botToken, chatId, msg.message_id, '👀');
  }
  const typingInterval = shouldSignalImmediately
    ? setInterval(() => {
        bot.sendChatAction(chatId, 'typing').catch(() => {});
      }, 4500)
    : null;

  try {
    let photoBase64 = null;
    let voiceData = null;
    let pdfData = null;
    const photoCacheKey = `${storeId}:${chatId}`;

    if (isPdfSlip) {
      const pdfB64 = await getFileBase64(bot, msg.document.file_id);
      if (pdfB64) pdfData = { base64: pdfB64, fileName: msg.document.file_name || 'receipt.pdf' };
    }

    if (hasPhoto) {
      const largestPhoto = msg.photo[msg.photo.length - 1];
      photoBase64 = await getFileBase64(bot, largestPhoto.file_id);
      setLastPhotoForChat(photoCacheKey, { base64: photoBase64, time: Date.now() });
    } else if (text) {
      const isAskingAboutPhoto = /មួយនេះ|រូបនេះ|នេះវិញ|this one|photo/i.test(text);
      if (msg.reply_to_message?.photo?.length) {
        const repliedPhoto = msg.reply_to_message.photo[msg.reply_to_message.photo.length - 1];
        photoBase64 = await getFileBase64(bot, repliedPhoto.file_id);
      } else if (isAskingAboutPhoto) {
        const recent = lastPhotoByChat.get(photoCacheKey);
        if (recent && Date.now() - recent.time < 2 * 60 * 1000) {
          photoBase64 = recent.base64;
        }
      }
    }

    if (hasVoice) {
      if (botConfig.enableVoiceSupport === false) {
        if (typingInterval) clearInterval(typingInterval);
        return;
      }
      const voiceObj = msg.voice || msg.audio;
      const voiceBase64 = await getFileBase64(bot, voiceObj.file_id);
      voiceData = { base64: voiceBase64, mimeType: voiceObj.mime_type || 'audio/ogg' };
      if (msg.reply_to_message?.photo?.length && !photoBase64) {
        const repliedPhoto = msg.reply_to_message.photo[msg.reply_to_message.photo.length - 1];
        photoBase64 = await getFileBase64(bot, repliedPhoto.file_id);
      } else if (!photoBase64) {
        const recent = lastPhotoByChat.get(photoCacheKey);
        if (recent && !recent.usedForOrder && Date.now() - recent.time < 1 * 60 * 1000) {
          photoBase64 = recent.base64;
        }
      }
    }

    const [products, salesSummary] = await Promise.all([
      fetchStoreProducts(storeId),
      buildSalesSummary(storeId, chatId, chatTitle),
    ]);

    const recentHistory = chatHistoryByGroup.get(String(chatId)) || [];
    const replyToText = msg.reply_to_message?.text || msg.reply_to_message?.caption || '';
    const senderUsername = String(msg.from?.username || '').toLowerCase();
    const userKey = String(msg.from?.id || senderUsername || senderName || '');
    const storeProfMap = customerProfilesByStore.get(storeId) || new Map();
    const customerProfile = userKey ? storeProfMap.get(userKey) || null : null;
    const storeEvMap = dailyEventsByStore.get(storeId) || new Map();
    const dailyEvents = storeEvMap.get(String(chatId)) || [];
    const storeJokeMap = insideJokesByStore.get(storeId) || new Map();
    const insideJokes = storeJokeMap.get(String(chatId)) || [];
    const currentMood = moodByGroup.get(String(chatId)) || null;
    lastActivityByGroup.set(String(chatId), { ts: Date.now(), storeId, title: chatTitle });
    const isBoss = isBossSender(msg, botConfig);
    if (storeId === DEFAULT_STORE_ID && senderUsername === 'sengsoveasna' && msg.from?.id) {
      const bDb = loadOrders();
      bDb.bossUserIds = bDb.bossUserIds && typeof bDb.bossUserIds === 'object' ? bDb.bossUserIds : {};
      if (String(bDb.bossUserIds[storeId] || '') !== String(msg.from.id)) {
        bDb.bossUserIds[storeId] = msg.from.id;
        saveOrders(bDb);
      }
    }

    // 📢 Broadcast New Arrivals to all VIP Groups (Boss SNA only)
    if (isBoss && /^(?:\/broadcast|ផុសម៉ូតថ្មី|ប្រកាសម៉ូតថ្មី|ផ្ញើគ្រប់គ្រុប)/i.test((text || '').trim())) {
      const rawNote = String(text || '')
        .replace(/^(?:\/broadcast|ផុសម៉ូតថ្មី|ប្រកាសម៉ូតថ្មី|ផ្ញើគ្រប់គ្រុប)\s*[:៖]?\s*/i, '')
        .trim();
      let broadcastCaption = rawNote
        ? `🔥 **ម៉ូតថ្មីទើបមកដល់ហាងហើយបងៗ VIP!** ✨\n━━━━━━━━━━━━━━━━━━\n${rawNote}\n\n👉 បងៗចាប់អារម្មណ៍ទម្លាក់ Order ចូលគ្រុបបានណា ចាស! 👟💖`
        : `🔥 **ម៉ូតថ្មីទើបមកដល់ហាងហើយបងៗ VIP!** ✨\n👉 បងៗមើលរូបខាងលើ បើចាប់អារម្មណ៍ទម្លាក់ Order បានភ្លាមណាចាស! 👟💖`;
      try {
        const aiClient = getPrimaryGeminiClient(botConfig.geminiApiKey);
        const bContents = [
          {
            text:
              `អ្នកគឺ Jeny ជំនួយការហាង "${botConfig.storeName || 'Sabay Luk'}"។ មេ SNA ទើបផ្ញើម៉ូតស្បែកជើងថ្មីមកឱ្យផុសចូលគ្រុបសមាជិក VIP ទាំងអស់។\n` +
              `ព័ត៌មានពីមេ៖ "${rawNote || '(មើលតាមរូប)'}"\n` +
              `សូមសរសេរ Caption ប្រកាសម៉ូតថ្មីជាភាសាខ្មែរនិយាយធម្មជាតិ ទាក់ទាញ ខ្លីល្មមអាន (៣–៦ បន្ទាត់) ដាក់ Emoji ស្អាតៗ (🔥✨👟💰) និងបញ្ជាក់កូដ/តម្លៃ/Size បើមេបានប្រាប់។ ហាមប្រើពាក្យ "ខ្ញុំ" ប្រើ "អូន"/"បងៗ"។`,
          },
        ];
        if (photoBase64) bContents.push({ inlineData: { mimeType: 'image/jpeg', data: photoBase64 } });
        const bResp = await aiClient.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: bContents });
        const genCap = String(bResp?.text || '').trim();
        if (genCap) broadcastCaption = genCap.slice(0, 950);
      } catch (_) {}

      const vipGroups = new Set(
        String(botConfig.allowedGroupIds || '')
          .split(/[\s,]+/)
          .map((x) => x.trim())
          .filter((x) => x.startsWith('-') && !bankGroupIds.has(x))
      );
      for (const [gid, mappedSid] of groupToStoreIdMap.entries()) {
        if (mappedSid === storeId && String(gid).startsWith('-') && !bankGroupIds.has(String(gid))) {
          vipGroups.add(String(gid));
        }
      }
      for (const [gid, act] of lastActivityByGroup.entries()) {
        if (act?.storeId === storeId && String(gid).startsWith('-') && !bankGroupIds.has(String(gid))) {
          vipGroups.add(String(gid));
        }
      }
      const bOrders = loadOrders().orders || [];
      for (const o of bOrders) {
        if ((o.storeId || DEFAULT_STORE_ID) === storeId && String(o.chatId || '').startsWith('-') && !bankGroupIds.has(String(o.chatId))) {
          vipGroups.add(String(o.chatId));
        }
      }

      const photoFileId = Array.isArray(msg.photo) && msg.photo.length > 0 ? msg.photo[msg.photo.length - 1].file_id : null;
      let sentCount = 0;
      for (const gid of vipGroups) {
        if (String(gid) === String(chatId)) continue;
        try {
          if (photoFileId) {
            await bot.sendPhoto(gid, photoFileId, { caption: broadcastCaption });
          } else {
            await bot.sendMessage(gid, broadcastCaption);
          }
          sentCount++;
        } catch (_) {}
      }

      await bot.sendMessage(
        chatId,
        `📢 **ផុសម៉ូតថ្មីជោគជ័យ!** 🎉\n✅ បានផ្ញើចូលគ្រុប VIP ចំនួន **${sentCount}** គ្រុបរួចរាល់!\n\n📝 **Caption ដែលបានផ្ញើ៖**\n${broadcastCaption}`,
        { reply_to_message_id: msg.message_id }
      );
      return;
    }
    const result = await analyzeWithGemini(text, photoBase64, products, voiceData, salesSummary, botConfig, {
      recentHistory,
      replyToText,
      isBoss,
      customerProfile,
      dailyEvents,
      insideJokes,
      currentMood,
      pdfData,
    });
    const validEmotions = new Set(['happy', 'excited', 'surprised', 'sad', 'shy']);
    const detectedEmotion = validEmotions.has(result.emotion) ? result.emotion : 'happy';
    if (detectedEmotion === 'sad') {
      const prevTurns = currentMood?.emotion === 'sad' ? currentMood.turnsRemaining : 2;
      moodByGroup.set(String(chatId), { emotion: 'sad', turnsRemaining: Math.max(1, prevTurns - 1) });
    } else {
      moodByGroup.set(String(chatId), { emotion: detectedEmotion, turnsRemaining: 1 });
    }
    if (text) pushGroupHistory(chatId, senderName, text, storeId);
    if (result.inside_joke && String(result.inside_joke).trim() && String(result.inside_joke).toLowerCase() !== 'null') {
      const jk = String(result.inside_joke).trim().slice(0, 100);
      if (!insideJokes.includes(jk)) {
        insideJokes.push(jk);
        storeJokeMap.set(String(chatId), insideJokes.slice(-10));
        insideJokesByStore.set(storeId, storeJokeMap);
        dirtyChatHistoryStores.add(storeId);
      }
    }

    // Smart Escalation summary disabled per owner request (do not send "សង្ខេបបញ្ហាស្មុគស្មាញ")
    if (userKey && result.user_memory_note && String(result.user_memory_note).trim() && String(result.user_memory_note).toLowerCase() !== 'null') {
      const noteText = String(result.user_memory_note).trim().slice(0, 120);
      const prevP = storeProfMap.get(userKey) || { name: senderName, orderCount: 0 };
      const prevNotes = Array.isArray(prevP.personalNotes) ? prevP.personalNotes : [];
      const todayPP = toPhnomPenhDateKey(new Date());
      if (!prevNotes.some((n) => n.note === noteText)) {
        prevNotes.push({ date: todayPP, note: noteText });
      }
      storeProfMap.set(userKey, {
        ...prevP,
        name: senderName,
        username: senderUsername || prevP.username || '',
        personalNotes: prevNotes.slice(-8),
        lastSeenAt: new Date().toISOString(),
      });
      customerProfilesByStore.set(storeId, storeProfMap);
      dirtyChatHistoryStores.add(storeId);
    } else if (userKey) {
      const prevP = storeProfMap.get(userKey);
      if (prevP) {
        storeProfMap.set(userKey, { ...prevP, lastSeenAt: new Date().toISOString() });
      }
    }
    recordAndMaybeLearnFromCustomer(storeId, text, botConfig, {
      bot,
      chatId,
      chatTitle,
      senderName,
    }).catch(() => {});

    // ❓ If Gemini flagged an unfamiliar slang/abbreviation/question, log it & DM boss to teach/upgrade Jeny
    if (!isBoss && result?.unknown_term && typeof result.unknown_term === 'object' && result.unknown_term.term) {
      recordUnknownTermAndNotifyBoss({
        bot,
        storeId,
        botConfig,
        term: result.unknown_term.term,
        reason: result.unknown_term.reason || '',
        snippet: text,
        chatId,
        chatTitle,
        senderName,
      }).catch(() => {});
    }

    const allowedReactions = new Set(['❤️', '🥰', '😂', '🙏', '🔥', '🎉', '😍', '😢', '💔', '😮', '😱']);
    const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const emotionReactionFallback =
      detectedEmotion === 'sad'
        ? pickOne(['😢', '💔'])
        : detectedEmotion === 'surprised'
        ? pickOne(['😮', '😱'])
        : detectedEmotion === 'excited'
        ? pickOne(['🎉', '🔥'])
        : detectedEmotion === 'shy'
        ? '🥰'
        : detectedEmotion === 'happy'
        ? pickOne(['❤️', '🥰'])
        : null;
    const chosenReaction = allowedReactions.has(result.reaction)
      ? result.reaction
      : isBoss && result.type !== 'profanity'
      ? '❤️'
      : result.type === 'order'
      ? '❤️'
      : result.type === 'payment'
      ? '🙏'
      : emotionReactionFallback
      ? emotionReactionFallback
      : null;
    const isLowConfidence = String(result.confidence || 'high').toLowerCase() === 'low';
    const isSilentEscalation =
      result.type === 'ignore' ||
      (isLowConfidence &&
        !calledJeny &&
        !repliedToBot &&
        ['question', 'edit_order', 'cancel_order'].includes(result.type));

    if (
      !isSilentEscalation &&
      chosenReaction &&
      result.type !== 'profanity' &&
      (calledJeny || result.type === 'order' || result.type === 'payment')
    ) {
      reactToTelegramMessage(bot, chatId, msg.message_id, chosenReaction).catch(() => {});
    }

    if (isSilentEscalation) {
      // Strict Silent Guard: stay 100% silent in the group, and silently DM the store owner to decide when unsure
      if (isLowConfidence || (result.unknown_term && result.unknown_term.term)) {
        const termText = String(result.unknown_term?.term || text || '').trim().slice(0, 120);
        const reasonText = String(
          result.unknown_term?.reason ||
            'មិនសូវច្បាស់ថាសារនេះជា Order/Slip ឬពាក់ព័ន្ធហាងទេ — ឱ្យស្ងាត់ក្នុងគ្រុប ហើយផ្ញើមកម្ចាស់ហាងសម្រេចចិត្ត'
        ).trim();
        if (termText) {
          recordUnknownTermAndNotifyBoss({
            bot,
            storeId,
            botConfig,
            term: termText,
            reason: reasonText,
            snippet: text || '',
            chatId,
            chatTitle,
            senderName,
            forceInstant: true,
          }).catch(() => {});
        }
      }
      return;
    }

    const db = loadOrders();

    if (result.type === 'order') {
      const todayKey = toPhnomPenhDateKey(new Date());
      const hasUnclearPhoto = Boolean(photoBase64) && ['blurry', 'too_dark', 'cropped'].includes(result.photo_quality);
      const isQuestionNotOrder =
        /[?？]|អត់(?:\s|$|[?？])|មែនទេ|បានអត់|មានអត់|នៅអត់|សល់អត់|ប៉ុន្មាន|ម៉េចដែរ|ស្អាតអត់|ដល់ណាហើយ|ផ្ញើចេញនៅ/i.test(text || '') &&
        !result.phone &&
        !result.location;
      if (isQuestionNotOrder) {
        return;
      }
      const hasRawOrderDetails = Boolean(
        String(result.size || '').trim() ||
        String(result.phone || '').trim() ||
        String(result.location || '').trim()
      );
      const isVoiceWithoutInfo =
        hasVoice &&
        !text &&
        (!photoBase64 || !hasRawOrderDetails || result.order_clarity === 'unclear');
      if (isVoiceWithoutInfo) {
        console.log(`⏭️ [${storeId}] Ignoring voice-only message without photo/order details in ${chatTitle}`);
        return;
      }
      if (hasVoice && !text) {
        const senderIsStaffName = /បុគ្គលិក|staff|admin/i.test(String(senderName || ''));
        const isSenderAdmin = senderIsStaffName || (await isGroupAdmin(bot, chatId, msg));
        if (isSenderAdmin) {
          console.log(`⏭️ [${storeId}] Ignoring staff/admin voice-only message from "${senderName}" in ${chatTitle}`);
          return;
        }
        const repliedFromId = msg.reply_to_message?.from?.id;
        const senderFromId = msg.from?.id;
        if (msg.reply_to_message?.photo && repliedFromId && senderFromId && repliedFromId !== senderFromId) {
          console.log(`⏭️ [${storeId}] Ignoring voice reply from "${senderName}" to another user's photo in ${chatTitle}`);
          return;
        }
        // If this same member already dropped an order in this group within the last 3 minutes,
        // treat a follow-up voice-only message as confirmation/note rather than creating a duplicate Order #2
        const recentSenderOrder = (Array.isArray(db.orders) ? db.orders : []).find((o) => {
          if ((o.storeId || DEFAULT_STORE_ID) !== storeId) return false;
          if (String(o.chatId) !== String(chatId)) return false;
          if (String(o.status || '').toLowerCase() === 'cancelled') return false;
          const oTime = new Date(o.createdAt || o.timestamp || 0).getTime();
          if (!oTime || Date.now() - oTime > 3 * 60 * 1000) return false;
          return String(o.senderName || '').trim() === String(senderName || '').trim();
        });
        if (recentSenderOrder) {
          console.log(`⏭️ [${storeId}] Ignoring follow-up voice-only message from "${senderName}" after recent Order #${recentSenderOrder.orderNumber} in ${chatTitle}`);
          return;
        }
      }
      const explicitSelfPickup =
        Boolean(result.is_self_pickup) ||
        /ទៅយកខ្លួនឯង|មកយកខ្លួនឯង|មកយកដល់ហាង|យកដល់ហាង|រៀបខ្លួនឯង|រៀបចំខ្លួនឯង|យករៀប|កក់លេខ|សូមកក់|ជួយកក់|កក់ទុក|ទុកឱ្យខ្ញុំផង|ទុកអោយខ្ញុំផង|យកទុកឱ្យ|យកទុកអោយ|self.?pickup/i.test(text || '');
      const photoPlusSizeOnly =
        Boolean(photoBase64) &&
        !result.phone &&
        !result.location &&
        /^(?:size|ទំហំ|លេខ)?\s*(?:3[5-9]|4[0-7])(?:\s*[-,/\s]\s*(?:3[5-9]|4[0-7]))*$/i.test((text || '').trim());
      const implicitSelfPickup =
        Boolean(photoBase64) &&
        !result.phone &&
        !result.location &&
        /(?:(?:^|\s)យក(?:\s*លេខ|\s*[0-9០-៩]+|\s|$)|កក់)/i.test(text || '');
      const isSelfPickup = explicitSelfPickup || implicitSelfPickup || photoPlusSizeOnly;
      if (isSelfPickup) {
        result.is_self_pickup = true;
        if (!result.location) result.location = '🏪 មកយកដល់ហាង';
      }
      const isTooUnclearOrder =
        (!isSelfPickup && result.order_clarity === 'unclear') ||
        (!isSelfPickup && !result.phone && !result.location) ||
        (!result.sku && !result.product_name && !photoBase64);

      if (isTooUnclearOrder) {
        // Stay silent when order details are unclear or unrecognized
        return;
      }

      if (hasUnclearPhoto && !result.sku) {
        await bot.sendMessage(
          chatId,
          `🌫️ **រូបភាពទំនិញរាងព្រិល/ងងឹតបន្តិចបង អូនមើលម៉ូតអត់សូវច្បាស់ទេ!**\n` +
            `👉 សូមបងជួយថតរូបឱ្យច្បាស់ពន្លឺ ឬប្រាប់កូដម៉ូត (SKU) មកអូនម្ដងទៀតណា ដើម្បីកុំឱ្យរៀបចំខុសម៉ូតចា៎! 📸🙏`,
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
        return;
      }

      const normPhone = String(result.phone || '').replace(/\D/g, '');
      const normSku = String(result.sku || '').trim().toLowerCase();
      const normSize = String(result.size || '').trim().toLowerCase();
      const isConfirmedDup = /បញ្ជាក់|ពិតមែន|យកទៀត|ទិញទៀត|confirm|yes/i.test(text || '');

      if (!isConfirmedDup) {
        const dupOrder = (Array.isArray(db.orders) ? db.orders : []).find((o) => {
          if ((o.storeId || DEFAULT_STORE_ID) !== storeId) return false;
          if (String(o.chatId) !== String(chatId)) return false;
          if (String(o.status || '').toLowerCase() === 'cancelled') return false;
          if (toPhnomPenhDateKey(o.createdAt) !== todayKey) return false;

          const oPhone = String(o.phone || '').replace(/\D/g, '');
          const oSku = String(o.sku || '').trim().toLowerCase();
          const oSize = String(o.size || '').trim().toLowerCase();
          const samePhone = normPhone && oPhone && normPhone === oPhone;
          const sameSku = normSku && oSku ? normSku === oSku : true;
          const sameSize = normSize && oSize ? normSize === oSize : true;

          return samePhone && sameSku && sameSize;
        });

        if (dupOrder) {
          await bot.sendMessage(
            chatId,
            `⚠️ ការកុម្ម៉ង់របស់បងជាន់គ្នាហើយ (ធ្លាប់កុម្ម៉ង់ #${dupOrder.orderNumber} រួចហើយថ្ងៃនេះ)។\nតើបងពិតជាចង់ទិញពិតមែនទេ? (បើចង់ទិញបន្ថែម សូមឆ្លើយថា "បញ្ជាក់")`,
            { reply_to_message_id: msg.message_id }
          );
          return;
        }
      }

      const matchedProd = result.sku
        ? products.find((p) => p.sku && p.sku.toLowerCase() === String(result.sku).toLowerCase())
        : null;
      const sizeParts = !/ឬ|\bor\b/i.test(text || '')
        ? String(result.size || '')
            .split(/[-,\s/]+/)
            .map((s) => s.trim())
            .filter((s) => /^(?:3[5-9]|4[0-7])$/.test(s))
        : [];
      // Also detect multiple shoe sizes directly from raw order text (e.g. "យកលេខ44 តែដាក់តួ43" or "លេខ 41 42")
      const khNumMap = { '០': '0', '១': '1', '២': '2', '៣': '3', '៤': '4', '៥': '5', '៦': '6', '៧': '7', '៨': '8', '៩': '9' };
      const cleanedSizeText = String(text || '')
        .replace(/[០-៩]/g, (d) => khNumMap[d] || d)
        .replace(/\b0\d{7,9}\b/g, ' ')
        .replace(/\$\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:\$|usd|ដុល្លារ?)/gi, ' ');
      const textSizeMatches = !/ឬ|\bor\b/i.test(cleanedSizeText)
        ? Array.from(
            cleanedSizeText.matchAll(
              /(?<!ផ្ទះ)(?:លេខ|size|ទំហំ|តួ)\s*[:៖]?\s*((?:3[5-9]|4[0-7])(?:\s*[-,/\s]\s*(?:3[5-9]|4[0-7]))*)(?!\d)/gi
            )
          ).flatMap((m) => String(m[1] || '').match(/3[5-9]|4[0-7]/g) || [])
        : [];
      const textSizeCount = textSizeMatches.length >= 2 ? textSizeMatches.length : 1;
      const bothPairBoost = /ទាំងពីរ|ទាំងពី(?!\S)|ទាំង\s*[2២]/i.test(text || '') ? 2 : 1;
      const eqMatches = Array.from(String(text || '').matchAll(/\b(?:3[5-9]|4[0-7])\s*[=x×]\s*(\d+)\b/gi));
      const eqTotalQty = eqMatches.reduce((s, m) => s + (Number(m[1]) || 0), 0);
      const explicitPairMatch = String(text || '').match(/(\d+)\s*(?:គូរ?|មុខ|pairs?)\b/i);
      const takeNumMatch = String(text || '').match(/យក\s*(\d+)/i);
      const takeNumVal = takeNumMatch ? Number(takeNumMatch[1]) : 0;
      // Numbers 35–47 right after "យក" (without គូ/មុខ/pairs) are shoe sizes (e.g. "យក38"), NOT quantities!
      const isTakeShoeSize = takeNumVal >= 35 && takeNumVal <= 47;
      const explicitPairQty = explicitPairMatch
        ? Number(explicitPairMatch[1] || 1)
        : takeNumVal > 0 && !isTakeShoeSize && takeNumVal <= 20
        ? takeNumVal
        : 1;
      const qty = Math.max(
        1,
        Number(result.qty) || 1,
        sizeParts.length > 1 ? sizeParts.length : 1,
        textSizeCount,
        bothPairBoost,
        eqTotalQty,
        explicitPairQty
      );
      const wholesaleUnit = Number(matchedProd?.wholesale_price || matchedProd?.price || 0);
      const retailUnit = Number(matchedProd?.price || 0);
      const explicitPriceMatch = String(text || '').match(
        /(?:\$|USD\s*)(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:\$|USD|ដុល្លារ?)|(?:តម្លៃ|លក់|cod)\s*[:៖]?\s*\$?\s*(\d+(?:\.\d{1,2})?)/i
      );
      const parsedTextUsd = explicitPriceMatch
        ? parseFloat(explicitPriceMatch[1] || explicitPriceMatch[2] || explicitPriceMatch[3] || '0')
        : 0;
      const statedUnit = Number(result.matched_price) || parsedTextUsd || 0;

      // Detect breakdown format like "10+2= 12$" or "$10 + $2 = $12" -> item $10 + delivery $2 = total $12
      const priceBreakdownMatch = String(text || '').match(
        /\$?\s*(\d+(?:\.\d+)?)\s*\+\s*\$?\s*(\d+(?:\.\d+)?)\s*=\s*\$?\s*(\d+(?:\.\d+)?)\s*\$?/
      );
      const breakdownItem = priceBreakdownMatch ? parseFloat(priceBreakdownMatch[1]) : 0;
      const breakdownFee = priceBreakdownMatch ? parseFloat(priceBreakdownMatch[2]) : 0;
      const breakdownTotal = priceBreakdownMatch ? parseFloat(priceBreakdownMatch[3]) : 0;

      // In wholesale groups, the price written by the member (e.g. $18) is the COD/Delivery Card price,
      // while the actual amount owed to the shop is the product's wholesale_price (e.g. $10).
      const hasStatedPrice = statedUnit > 0 || breakdownTotal > 0;
      const unitPrice = botConfig.prioritizeWholesale
        ? (wholesaleUnit > 0 ? wholesaleUnit : (breakdownItem > 0 ? breakdownItem : statedUnit))
        : (hasStatedPrice ? (breakdownItem > 0 ? breakdownItem : statedUnit) : retailUnit);
      const totalPrice =
        botConfig.prioritizeWholesale && wholesaleUnit > 0
          ? wholesaleUnit * qty
          : (hasStatedPrice ? (breakdownTotal > 0 ? breakdownItem * qty : statedUnit) : unitPrice * qty);
      const codPrice = breakdownTotal > 0
        ? breakdownTotal
        : (hasStatedPrice ? statedUnit : (botConfig.prioritizeWholesale ? 0 : totalPrice));
      const productName = result.sku
        ? `${result.product_name || matchedProd?.name || 'ទំនិញ'} (${result.sku})`
        : result.product_name || 'ទំនិញពី Telegram';

      const orderNoteMatch = String(text || '').match(/(?:ចំណាំ|កំណត់ចំណាំ|note)\s*[:៖]?\s*([^\n]+)/i);
      const customerOrderNote =
        (result.order_note && String(result.order_note).toLowerCase() !== 'null' ? String(result.order_note).trim() : '') ||
        (orderNoteMatch ? orderNoteMatch[1].trim() : '');

      const pendingPayload = {
        storeId,
        chatId,
        chatTitle,
        senderName,
        senderUsername: msg.from?.username || '',
        userKey,
        replyToMessageId: msg.message_id,
        todayKey,
        botConfig,
        result,
        matchedProd,
        qty,
        unitPrice,
        totalPrice,
        codPrice,
        productName,
        priceBreakdownMatch,
        hasStatedPrice,
        customerOrderNote,
        rawOrderText: text || '',
      };

      const dupOrder = await findDuplicateTelegramOrder({
        storeId,
        chatId,
        phone: result.phone,
        sku: result.sku,
        productName,
        size: result.size,
        color: result.color,
        location: result.location,
        comparePrice: hasStatedPrice ? codPrice : totalPrice,
      });

      if (dupOrder) {
        const dupId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        pendingDuplicateOrders.set(dupId, pendingPayload);
        pendingDuplicateByChat.set(String(chatId), dupId);
        setTimeout(() => {
          pendingDuplicateOrders.delete(dupId);
          if (pendingDuplicateByChat.get(String(chatId)) === dupId) {
            pendingDuplicateByChat.delete(String(chatId));
          }
        }, 10 * 60 * 1000);

        const fmtP = (n) => Number(n).toFixed(2).replace(/\.00$/, '');
        const dupPriceText = priceBreakdownMatch
          ? priceBreakdownMatch[0].trim()
          : hasStatedPrice
          ? `$${fmtP(codPrice)}`
          : `$${fmtP(totalPrice)}`;
        const confirmMsg =
          `⚠️ **រកឃើញការកុម្ម៉ង់ជាន់គ្នា!** (មានក្នុងប្រព័ន្ធរួចហើយ)\n` +
          `━━━━━━━━━━━━━━━━━━\n` +
          `📦 ម៉ូត៖ ${productName}\n` +
          `📞 លេខទូរស័ព្ទ៖ ${result.phone || '-'}\n` +
          (result.size ? `👟 Size៖ ${result.size}${result.color ? ` | ពណ៌៖ ${result.color}` : ''}\n` : '') +
          `📍 ទីតាំង៖ ${result.location || '-'}\n` +
          `💵 តម្លៃ៖ ${dupPriceText}\n\n` +
          `❓ តើបងចង់ទទួលយកការកុម្ម៉ង់នេះ ឬលុបចោល? (សូមចុចប៊ូតុង **Yes** ឬ **No**)`;

        await bot.sendMessage(chatId, confirmMsg, {
          reply_to_message_id: msg.message_id,
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Yes (ទទួលកុម្ម៉ង់)', callback_data: `dup_yes:${dupId}` },
                { text: '❌ No (លុបចោល)', callback_data: `dup_no:${dupId}` },
              ],
            ],
          },
        });
        return;
      }

      await finalizePendingTelegramOrder({ bot, pending: pendingPayload });
    } else if (result.type === 'payment') {
      if (botConfig.enablePaymentSlipCheck === false) return;
      if (hasVoice && !hasPhoto && !isPdfSlip) return;
      const rawCap = String(text || '').trim();
      const hasPayKeyword = /(?:វេរ|បង់|slip|paid|transfer|receipt|កាត់កង)/i.test(rawCap);
      const hasOrderCaptionNotPayment =
        /\b0\d{7,9}\b/.test(rawCap) &&
        /(?:ទីតាំង|វីរៈប៊ុនថាំ|virak|j\s*&\s*t|\bvet\b|កាពីតូល|size|លេខ|\b(?:3[5-9]|4[0-7])\b)/i.test(rawCap) &&
        !hasPayKeyword;
      if (!isPdfSlip && hasOrderCaptionNotPayment) {
        console.log(`⏭️ [${storeId}] Ignoring embedded slip inside order-captioned message in ${chatTitle}`);
        return;
      }
      if (!isPdfSlip && result.is_chat_screenshot_slip) {
        console.log(`⏭️ [${storeId}] Ignoring chat-screenshot slip in ${chatTitle}`);
        return;
      }
      const cachedSlipPhoto = lastPhotoByChat.get(photoCacheKey);
      if (cachedSlipPhoto) {
        cachedSlipPhoto.usedForOrder = true;
        setLastPhotoForChat(photoCacheKey, cachedSlipPhoto);
      }

      const db = loadOrders();
      db.usedSlips = db.usedSlips && typeof db.usedSlips === 'object' ? db.usedSlips : {};
      const todayKey = toPhnomPenhDateKey(new Date());
      const refRaw = result.reference ? String(result.reference).trim() : '';
      const slipKey = refRaw ? `${storeId}:${refRaw.toLowerCase()}` : '';
      let prevUsed = slipKey ? db.usedSlips[slipKey] : null;
      let isDuplicate = Boolean(prevUsed);

      // Cross-group & persistent duplicate check against Supabase telegram_slips (survives Railway restarts)
      if (!isDuplicate && refRaw && supabase) {
        try {
          const { data: sRow } = await supabase.from('stores').select('settings').eq('id', storeId).maybeSingle();
          const pastSlips = Array.isArray(sRow?.settings?.telegram_slips) ? sRow.settings.telegram_slips : [];
          const foundPast = pastSlips.find(
            (sl) =>
              sl &&
              sl.status !== 'rejected' &&
              sl.status !== 'duplicate' &&
              String(sl.reference || '').trim().toLowerCase() === refRaw.toLowerCase()
          );
          if (foundPast) {
            isDuplicate = true;
            prevUsed = {
              date: foundPast.transaction_date || toPhnomPenhDateKey(foundPast.created_at || new Date()),
              chatTitle: foundPast.chat_title || '',
              chatId: foundPast.chat_id || '',
            };
          }
        } catch (_) {}
      }

      const rawAmtStr = String(result.amount || '');
      const isKHR =
        String(result.currency || '').toUpperCase() === 'KHR' ||
        rawAmtStr.includes('៛') ||
        /khr|រៀល/i.test(rawAmtStr);
      const rawNum = Number(result.amount_number) || parseFloat(rawAmtStr.replace(/[^0-9.]/g, '')) || 0;
      const slipAmt = isKHR ? rawNum / 4100 : rawNum;
      const unpaidChatOrders = (Array.isArray(db.orders) ? db.orders : []).filter(
        (o) =>
          (o.storeId || DEFAULT_STORE_ID) === storeId &&
          String(o.chatId) === String(chatId) &&
          !['cancelled', 'paid', 'completed', 'delivered'].includes(String(o.status || '').toLowerCase())
      );
      const latestChatOrder = unpaidChatOrders[unpaidChatOrders.length - 1];
      const totalUnpaidAmt = unpaidChatOrders.reduce((s, o) => s + (Number(o.price) || 0), 0);

      const yesterdayKey = toPhnomPenhDateKey(new Date(Date.now() - 86400 * 1000));
      const slipDateKey = result.transaction_date || todayKey;
      const bankAlerts = Array.isArray(db.bankNotifications) ? db.bankNotifications : [];
      const bankMatched = bankAlerts.find(
        (b) =>
          b.storeId === storeId &&
          ((refRaw && b.reference && b.reference.toLowerCase() === refRaw.toLowerCase()) ||
            (slipAmt > 0 &&
              (b.dateKey === slipDateKey || b.dateKey === todayKey || b.dateKey === yesterdayKey) &&
              Math.abs(Number(b.amount) - slipAmt) < 0.01))
      );

      const cfgAccRaw = String(
        botConfig.bankAccountNumbers ||
          (storeId === DEFAULT_STORE_ID ? '001410668, 010723080, 004500394, 103632777, 103632776' : '')
      );
      const SHOP_ACCOUNTS = cfgAccRaw
        .split(/[\s,;]+/)
        .map((s) => s.replace(/\D/g, ''))
        .filter((s) => s.length >= 6);
      const expectedRecipRaw = String(
        botConfig.bankRecipientName || (storeId === DEFAULT_STORE_ID ? 'SENGSOVEASNA' : '')
      ).trim();
      const expectedRecipNorm = expectedRecipRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
      const hasBankVerificationConfig = Boolean(expectedRecipNorm || SHOP_ACCOUNTS.length > 0);
      const recipRaw = String(result.recipient_name || '').trim();
      const recipNorm = recipRaw.toLowerCase().replace(/[^a-z0-9]/g, '');
      const recipDigits = recipRaw.replace(/\D/g, '');
      const isShopRecipient =
        !hasBankVerificationConfig ||
        (expectedRecipNorm && recipNorm.includes(expectedRecipNorm)) ||
        (storeId === DEFAULT_STORE_ID && recipNorm.includes('soveasna')) ||
        (recipDigits.length >= 6 && SHOP_ACCOUNTS.some((acc) => recipDigits.includes(acc) || acc.includes(recipDigits)));

      if (hasBankVerificationConfig && (!recipRaw || !isShopRecipient)) {
        const displayBankOwner = expectedRecipRaw || 'SENGSOVEASNA';
        const rejectReason = !recipRaw
          ? `⚠️ **អត់ឃើញឈ្មោះ ឬលេខគណនីអ្នកទទួល (${displayBankOwner}) លើ Slip ទេបង!**\n👉 សូមបង Screenshot ឱ្យឃើញឈ្មោះអ្នកទទួល **${displayBankOwner}** និងលេខ Ref ច្បាស់ៗ ទើបអូនកត់ចូលប្រព័ន្ធបានណាបង! 🙏`
          : `🚫 **Slip នេះមិនមែនវេរចូលគណនីហាងទេបង!**\n🏦 អ្នកទទួលលើ Slip៖ **${recipRaw}** ⚠️\n👉 ហាងទទួលតែគណនីឈ្មោះ **${displayBankOwner}** (ABA / ACLEDA / Wing) ប៉ុណ្ណោះ🙏${storeId === DEFAULT_STORE_ID ? '\n🔔 @sengsoveasna សូមបងពិនិត្យ 👀🙏' : ''}`;
        await bot.sendMessage(chatId, rejectReason, {
          reply_to_message_id: msg.message_id,
          parse_mode: 'Markdown',
        });
        return;
      }

      const isBlurrySlip =
        ['blurry', 'too_dark', 'cropped'].includes(result.photo_quality) &&
        (!refRaw || slipAmt <= 0 || !result.transaction_date);
      const isUnreadableSlip = isBlurrySlip || !refRaw || slipAmt <= 0;

      if (isUnreadableSlip) {
        await bot.sendMessage(
          chatId,
          `⚠️ **រូប Slip ព្រិល / ងងឹត / ដាច់គែម មើលមិនច្បាស់ទឹកប្រាក់ ឬលេខ Ref ទេបង!**\n` +
            `👉 អូន **មិនទាន់កត់ចូលប្រព័ន្ធទេ** — សូមបងជួយថត ឬ Screenshot ពេញអេក្រង់ឱ្យច្បាស់ឈ្មោះ **SENGSOVEASNA**, លេខ Ref, ចំនួនទឹកប្រាក់ និងថ្ងៃខែ រួចផ្ញើម្ដងទៀតណាបង 🙏`,
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
        return;
      }

      if (!isDuplicate && result.transaction_date && result.transaction_date !== todayKey) {
        const oldSlipToken = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        db.pendingBankSlips = Array.isArray(db.pendingBankSlips) ? db.pendingBankSlips : [];
        db.pendingBankSlips.push({
          token: oldSlipToken,
          storeId,
          chatId,
          replyToMessageId: msg.message_id,
          slipAmt,
          refRaw,
          dateKey: result.transaction_date,
          createdAt: new Date().toISOString(),
        });
        if (db.pendingBankSlips.length > 100) {
          db.pendingBankSlips = db.pendingBankSlips.slice(-100);
        }
        saveOrders(db);
        await bot.sendMessage(
          chatId,
          `⚠️ Slip ថ្ងៃចាស់ 📅 ថ្ងៃខែ៖ ${result.transaction_date}${result.transaction_time ? ` ${result.transaction_time}` : ''} ហាងមិនទទួល ⚠️\n🔔 @sengsoveasna សូមបងពិនិត្យ 👀🙏`,
          {
            reply_to_message_id: msg.message_id,
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ Approve', callback_data: `slip_ok:${oldSlipToken}` },
                  { text: '❌ Reject', callback_data: `slip_bad:${oldSlipToken}` },
                ],
              ],
            },
          }
        );
        return;
      }

      let reply = isDuplicate
        ? `🚨 **ប្រយ័ត្ន៖ Slip ស្ទួន / Slip ចាស់!**\n📌 លេខ Ref \`${refRaw}\` ធ្លាប់បានប្រើរួចហើយ${prevUsed?.date ? ` (កាលពីថ្ងៃ ${prevUsed.date}${prevUsed?.chatTitle && String(prevUsed.chatId) !== String(chatId) ? ` នៅគ្រុប ${prevUsed.chatTitle}` : ''})` : ''}!\n👉 @sengsovesna សូមបងពិនិត្យ 🙏`
        : bankMatched
        ? ''
        : `💳 **ទទួលបានវិក្កយបត្របង់ប្រាក់!**\n`;

      if (!isDuplicate && !bankMatched) {
        if (result.amount) {
          reply += isKHR
            ? `💰 ចំនួន៖ ${rawNum.toLocaleString()}៛ (≈ $${slipAmt.toFixed(2)})\n`
            : `💰 ចំនួន៖ ${result.amount}\n`;
        }
        if (result.recipient_name) reply += `🏦 អ្នកទទួល៖ ${result.recipient_name}\n`;
        if (result.transaction_date) {
          const isOld = result.transaction_date !== todayKey;
          reply += `📅 ថ្ងៃខែ៖ ${result.transaction_date}${result.transaction_time ? ` ${result.transaction_time}` : ''}${isOld ? ` ⚠️ (Slip ថ្ងៃចាស់ ថ្ងៃនេះ ${todayKey})` : ' ✅'}\n`;
        }
        if (refRaw) reply += `🔖 Ref៖ \`${refRaw}\`\n`;
        else if (slipAmt > 0) {
          reply += `⚠️ **រូបរាងព្រិល/ដាច់បន្តិចបង អត់ឃើញលេខ Ref ទេ!**\n👉 សូមបងថតឱ្យឃើញលេខ Ref ច្បាស់ម្ដងទៀត ដើម្បីអូនផ្ទៀងផ្ទាត់ជូនចា៎ 🙏\n`;
        }
      }

      let settledOrderIds = [];
      if (!isDuplicate && !isBlurrySlip && bankMatched && unpaidChatOrders.length > 0 && slipAmt > 0) {
        let settledOrders = [];
        if (unpaidChatOrders.length > 1 && totalUnpaidAmt > 0 && Math.abs(slipAmt - totalUnpaidAmt) < 0.05) {
          settledOrders = unpaidChatOrders;
        } else if (latestChatOrder && Number(latestChatOrder.price) > 0 && Math.abs(slipAmt - Number(latestChatOrder.price)) < 0.05) {
          settledOrders = [latestChatOrder];
        }

        if (settledOrders.length > 0) {
          for (const ord of settledOrders) {
            ord.status = 'Completed';
            ord.paidAt = new Date().toISOString();
          }
          saveOrders(db);
          settledOrderIds = settledOrders.map((o) => o.orderId).filter(Boolean);
          if (supabase && settledOrderIds.length > 0) {
            try { await supabase.from('orders').update({ status: 'Completed' }).in('order_id', settledOrderIds); } catch {}
          }
          const numList = settledOrders.map((o) => `#${o.orderNumber}`).join(', ');
          reply += `🟢 **ជោគជ័យ (Delivered)** — កាត់បញ្ជីកុម្ម៉ង់ ${numList} រួចរាល់!\n`;
        } else if (latestChatOrder && Number(latestChatOrder.price) > 0) {
          const targetAmt = unpaidChatOrders.length > 1 ? totalUnpaidAmt : Number(latestChatOrder.price);
          const diff = slipAmt - targetAmt;
          if (diff < 0) {
            reply += `⚠️ **វេរខ្វះលុយ!** Slip នេះវេរ **$${slipAmt.toFixed(2)}** តែថ្លៃបោះដុំសរុប **$${targetAmt.toFixed(2)}**\n👉 សូមបងវេរបន្ថែម **$${Math.abs(diff).toFixed(2)}** ទៀត រួចទម្លាក់ Slip មកអូនណាបង! 💰\n`;
          }
        }
      }

      let pendingSlipToken = '';
      if (!isDuplicate && bankMatched) {
        const amtDisplay = result.amount
          ? isKHR
            ? `${rawNum.toLocaleString()}៛ (≈ $${slipAmt.toFixed(2)})`
            : result.amount
          : `$${slipAmt.toFixed(2)}`;
        const datePart = result.transaction_date
          ? `📅 ថ្ងៃខែ៖ ${result.transaction_date}${result.transaction_time ? ` ${result.transaction_time}` : ''}${result.transaction_date !== todayKey ? ` ⚠️ (Slip ថ្ងៃចាស់ ថ្ងៃនេះ ${todayKey})` : ' ✅'}\n`
          : '';
        reply = `💰ទទួលបាន  ${amtDisplay}✅\n${datePart}✅ **បានបង់ប្រាក់ជោគជ័យ!** 🎉`;
      } else if (!isBlurrySlip && slipAmt > 0) {
        pendingSlipToken = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        db.pendingBankSlips = Array.isArray(db.pendingBankSlips) ? db.pendingBankSlips : [];
        db.pendingBankSlips.push({
          token: pendingSlipToken,
          storeId,
          chatId,
          replyToMessageId: msg.message_id,
          slipAmt,
          refRaw,
          isDuplicate: Boolean(isDuplicate),
          dateKey: result.transaction_date || todayKey,
          createdAt: new Date().toISOString(),
        });
        if (db.pendingBankSlips.length > 100) {
          db.pendingBankSlips = db.pendingBankSlips.slice(-100);
        }
        saveOrders(db);
        if (!isDuplicate) {
          reply += `⏳ អត់ទាន់ឃើញលុយលោតចូលកុងមេអូនទេ សូមចាំមេអូន${storeId === DEFAULT_STORE_ID ? ' @sengsoveasna' : ''} មកពិនិត្យផ្ទាល់ចា៎!\n`;
        }
      }

      await saveTelegramSlipToSupabase({
        storeId,
        chatId,
        chatTitle,
        senderName,
        photoBase64,
        reference: refRaw,
        amount: result.amount || (slipAmt > 0 ? `$${slipAmt.toFixed(2)}` : ''),
        amountUsd: slipAmt,
        currency: isKHR ? 'KHR' : 'USD',
        recipientName: result.recipient_name || '',
        transactionDate: result.transaction_date || todayKey,
        transactionTime: result.transaction_time || '',
        bankMatched: Boolean(bankMatched),
        isDuplicate: Boolean(isDuplicate),
        matchedOrderIds: settledOrderIds,
        status: isDuplicate ? 'duplicate' : bankMatched ? 'verified' : 'pending',
      });

      if (!isDuplicate && slipKey) {
        db.usedSlips[slipKey] = {
          storeId,
          chatId,
          amount: result.amount || slipAmt,
          date: result.transaction_date || todayKey,
          savedAt: new Date().toISOString(),
        };
        saveOrders(db);
      }

      const sendOpts = { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' };
      if (pendingSlipToken) {
        sendOpts.reply_markup = {
          inline_keyboard: [
            [
              { text: '✅ Approve', callback_data: `slip_ok:${pendingSlipToken}` },
              { text: '❌ Reject', callback_data: `slip_bad:${pendingSlipToken}` },
            ],
          ],
        };
      }
      const sentSlipMsg = await bot.sendMessage(chatId, reply, sendOpts);
      if (pendingSlipToken && sentSlipMsg?.message_id) {
        const psItem = (db.pendingBankSlips || []).find((x) => x.token === pendingSlipToken);
        if (psItem) {
          psItem.botMessageId = sentSlipMsg.message_id;
          saveOrders(db);
        }
      }
    } else if (result.type === 'cancel_order' || result.type === 'edit_order') {
      if (hasVoice && !text) return;
      const replyNumMatch = String(replyToText || '').match(/#(\d+)/);
      const textNumMatch = String(text || '').match(/#(\d+)/);
      const repliedMsgId = msg.reply_to_message?.message_id;
      const mappedReplyOrder =
        repliedMsgId && db.orderByTgMsg?.[`${chatId}:${repliedMsgId}`]
          ? db.orderByTgMsg[`${chatId}:${repliedMsgId}`]
          : null;
      const targetNum =
        Number(result.target_order_number) ||
        (textNumMatch ? Number(textNumMatch[1]) : 0) ||
        (replyNumMatch ? Number(replyNumMatch[1]) : 0) ||
        Number(mappedReplyOrder?.orderNumber || 0);
      const targetOrderIdFromMap = mappedReplyOrder?.orderId || '';
      const targetSku = String(result.sku || '').trim();
      const targetPhone = String(result.phone || '').replace(/\D/g, '');

      // Never blindly cancel/edit the latest order when the member didn't specify which order/model (e.g. just "ដក" or "return")
      if (result.type === 'cancel_order' && !targetNum && !targetOrderIdFromMap && !targetSku && !targetPhone) {
        console.log(`⏭️ [${storeId}] Refusing ambiguous cancel_order without order#/SKU/phone/reply in ${chatTitle}: "${text}"`);
        await bot.sendMessage(
          chatId,
          `⚠️ អូនមិនទាន់ច្បាស់ថាបងចង់ដក / Cancel ម៉ូត ឬ Order មួយណាទេបង! 🙏\n👉 សូមបង Reply លើសារ Order នោះ ឬបញ្ជាក់លេខ Order (ឧ. "#17") ឬកូដម៉ូត (SKU) មកអូនណាបង!`,
          { reply_to_message_id: msg.message_id }
        );
        return;
      }

      if (result.type === 'edit_order' && !targetNum && !targetOrderIdFromMap && !targetSku && !targetPhone) {
        console.log(`⏭️ [${storeId}] Refusing ambiguous edit_order without order#/SKU/phone/reply in ${chatTitle}: "${text}"`);
        await bot.sendMessage(
          chatId,
          `⚠️ អូនមិនទាន់ច្បាស់ថាបងចង់កែប្រែ Order មួយណាទេបង! 🙏\n👉 សូមបង Reply លើសារ Order នោះ ឬបញ្ជាក់លេខ Order (ឧ. "#17") មកអូនណាបង!`,
          { reply_to_message_id: msg.message_id }
        );
        return;
      }

      let targetOrder = null;
      if (supabase) {
        let query = supabase
          .from('orders')
          .select('*')
          .eq('store_id', storeId)
          .like('order_id', `TG-${Math.abs(chatId)}-%`)
          .neq('status', 'Cancelled')
          .order('created_at', { ascending: false })
          .limit(50);

        if (targetOrderIdFromMap) {
          query = query.eq('order_id', targetOrderIdFromMap);
        } else if (targetNum > 0) {
          query = query.like('order_id', `TG-${Math.abs(chatId)}-${targetNum}-%`);
        }
        const { data: foundList } = await query.limit(10);
        const list = Array.isArray(foundList) ? foundList : [];
        if (targetOrderIdFromMap || targetNum > 0) {
          targetOrder = list[0] || null;
        } else if (targetSku) {
          targetOrder = list.find((o) =>
            (Array.isArray(o.items) ? o.items : []).some(
              (it) => String(it.sku || '').trim().toLowerCase() === targetSku.toLowerCase()
            )
          ) || null;
        } else if (targetPhone) {
          targetOrder = list.find((o) =>
            String(o.phone || '').replace(/\D/g, '') === targetPhone
          ) || null;
        }
      }

      if (!targetOrder) {
        await bot.sendMessage(
          chatId,
          `⚠️ អូនរកមិនឃើញ Order ${targetNum > 0 ? `#${targetNum} ` : ''}សម្រាប់កែ/Cancel ទេបង! សូម Reply លើសារ Order ឬបញ្ជាក់លេខ Order (ឧ. #17)។`,
          { reply_to_message_id: msg.message_id }
        );
        return;
      }

      const stLower = String(targetOrder.status || '').toLowerCase();
      if (stLower === 'completed' || stLower === 'delivered') {
        await bot.sendMessage(
          chatId,
          `⚠️ Order \`${targetOrder.order_id}\` បានដឹកជញ្ជូន/បញ្ចប់រួចហើយបង មិនអាចកែឬ Cancel ស្វ័យប្រវត្តិបានទេ សូមទាក់ទង ${botConfig.ownerName || 'បង SNA'} ផ្ទាល់ណា!`,
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
        return;
      }

      const itemsArr = Array.isArray(targetOrder.items) ? [...targetOrder.items] : [];
      const firstItem = itemsArr[0] || {};
      const matchedProd = firstItem.sku
        ? products.find((p) => p.sku && p.sku.toLowerCase() === String(firstItem.sku).toLowerCase())
        : null;

      if (result.type === 'cancel_order') {
        if (supabase) {
          await supabase.from('orders').update({ status: 'Cancelled' }).eq('order_id', targetOrder.order_id);
        }
        const localIdx = (db.orders || []).findIndex((o) => o.orderId === targetOrder.order_id);
        if (localIdx >= 0) {
          db.orders[localIdx].status = 'Cancelled';
          saveOrders(db);
        }

        let stockMsg = '';
        if (matchedProd && botConfig.autoDeductStock !== false) {
          const resStock = await restoreStockInSupabase({
            storeId,
            product: matchedProd,
            size: firstItem.size,
            color: firstItem.color,
            qty: firstItem.quantity || firstItem.qty || 1,
          });
          if (resStock?.ok) {
            stockMsg = `\n📈 បានទាញស្តុកចូលហាងវិញរួចរាល់ (នៅសល់៖ ${resStock.remainingProductQty})`;
          }
        }

        await bot.sendMessage(
          chatId,
          `❌ **បាន Cancel កុម្ម៉ង់ ${targetNum > 0 ? `#${targetNum}` : targetOrder.order_id} រួចរាល់!**\n` +
            `📦 ម៉ូត៖ ${firstItem.name || 'ទំនិញ'}\n` +
            `📞 លេខ៖ ${targetOrder.phone || '-'}${stockMsg}`,
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
      } else {
        // edit_order
        const newSize = result.size || firstItem.size || '';
        const newColor = result.color || firstItem.color || '';
        const newPhone = result.phone || targetOrder.phone || '';
        const newLocation = result.location || targetOrder.address || '';
        const oldSize = firstItem.size || '';
        const oldColor = firstItem.color || '';

        const updatedItems = itemsArr.length > 0
          ? [{ ...firstItem, size: newSize, color: newColor }, ...itemsArr.slice(1)]
          : itemsArr;

        const updatePayload = {
          phone: newPhone,
          address: newLocation,
          items: updatedItems,
        };
        if (Number(result.matched_price) > 0) {
          updatePayload.note = `COD: $${Number(result.matched_price)}`;
        }

        if (supabase) {
          await supabase.from('orders').update(updatePayload).eq('order_id', targetOrder.order_id);
        }

        const localIdx = (db.orders || []).findIndex((o) => o.orderId === targetOrder.order_id);
        if (localIdx >= 0) {
          db.orders[localIdx] = {
            ...db.orders[localIdx],
            phone: newPhone,
            location: newLocation,
            size: newSize,
            color: newColor,
          };
          saveOrders(db);
        }

        if (matchedProd && botConfig.autoDeductStock !== false && (newSize !== oldSize || newColor !== oldColor)) {
          await restoreStockInSupabase({
            storeId,
            product: matchedProd,
            size: oldSize,
            color: oldColor,
            qty: firstItem.quantity || firstItem.qty || 1,
          });
          await deductStockInSupabase({
            storeId,
            product: matchedProd,
            size: newSize,
            color: newColor,
            qty: firstItem.quantity || firstItem.qty || 1,
          });
        }

        await bot.sendMessage(
          chatId,
          `✏️ **បានកែសម្រួលកុម្ម៉ង់ ${targetNum > 0 ? `#${targetNum}` : targetOrder.order_id} រួចរាល់!**\n` +
            `📦 ម៉ូត៖ ${firstItem.name || 'ទំនិញ'}\n` +
            `📞 លេខទូរស័ព្ទ៖ ${newPhone}\n` +
            (newSize ? `👟 Size៖ ${newSize}${newColor ? ` | ពណ៌៖ ${newColor}` : ''}\n` : '') +
            `📍 ទីតាំង៖ ${newLocation}`,
          { reply_to_message_id: msg.message_id, parse_mode: 'Markdown' }
        );
      }
    } else if (result.type === 'profanity' && !isBoss) {
      await bot.deleteMessage(chatId, msg.message_id).catch(() => {});
      const warnText =
        `🙏 សូមអធ្យាស្រ័យបង **${senderName}**! អូន ${botConfig.botName || 'Jeny'} សុំអនុញ្ញាតលុបសារ/រូបភាពមិញនេះចេញសិនណា ដើម្បីរក្សាភាពថ្លៃថ្នូរ និងបរិយាកាសលក់ដូរល្អក្នុងគ្រុបយើង (ហាមផុសពាក្យមិនសមរម្យ រឿងផឹកស៊ី ឬរូបភាពស៊ីចស៊ី)។ អរគុណបងៗចាស! 💐`;
      await bot.sendMessage(chatId, warnText, { parse_mode: 'Markdown' }).catch(() => {});
    } else if (result.type === 'question') {
      if (!calledJeny) return;
      const replyText =
        (result.reply_khmer || '').trim() ||
        `ចាសបង! អូននៅទីនេះជួយបងជានិច្ច តើបងចង់សួរព័ត៌មានអំពីទំនិញណាមួយដែរទេបង? 😊`;
      pushGroupHistory(chatId, botConfig.botName || 'Jeny', replyText, storeId);

      const sizeQueryMatch = String(text || '').match(/(?:size|ទំហំ|លេខ)\s*([2-5]\d)/i);
      const askedSize = sizeQueryMatch ? sizeQueryMatch[1] : null;
      const asksPhotoOrSku =
        /រូប|photo|pic|image|កូដ|sku|ម៉ូតអីខ្លះ|មានម៉ូត|សល់\s*(?:size|លេខ|ទំហំ)|[a-z]{1,4}-\d{2,4}/i.test(text || '') ||
        Boolean(askedSize && /មាន|សល់|ម៉ូត|អត់|\?/i.test(text || '')) ||
        (Array.isArray(result.send_product_skus) && result.send_product_skus.length > 0);
      const replyMode = botConfig.enableVoiceSupport === false ? 'text_only' : (botConfig.replyMode || 'voice_only');
      let sentVoice = false;

      if (replyMode !== 'text_only') {
        await bot.sendChatAction(chatId, 'record_voice').catch(() => {});
        const recTimer = setInterval(() => {
          bot.sendChatAction(chatId, 'record_voice').catch(() => {});
        }, 4000);
        let voiceBuf = null;
        try {
          voiceBuf = await synthesizeKhmerVoice(replyText, detectedEmotion);
        } finally {
          clearInterval(recTimer);
        }
        if (voiceBuf) {
          await bot
            .sendVoice(
              chatId,
              voiceBuf,
              { reply_to_message_id: msg.message_id },
              { filename: 'jeny-voice.mp3', contentType: 'audio/mpeg' }
            )
            .then(() => {
              sentVoice = true;
            })
            .catch(() => {});
        }
      }

      if (replyMode === 'text_only' || replyMode === 'voice_and_text' || !sentVoice) {
        await bot.sendMessage(chatId, replyText, { reply_to_message_id: msg.message_id });
      }
      if (asksPhotoOrSku) {
        const candidateSkus = new Set([
          ...(Array.isArray(result.send_product_skus) ? result.send_product_skus : []),
          ...(result.sku ? [result.sku] : []),
        ]);
        const textLower = String(text || '').toLowerCase();
        for (const p of products) {
          if (p.sku && textLower.includes(p.sku.toLowerCase())) {
            candidateSkus.add(p.sku);
          }
        }
        // Instant Size-to-Photo Finder: add real in-stock products matching askedSize
        const sizeQtyBySku = new Map();
        if (askedSize) {
          for (const p of products) {
            if (!p.sku || !p.image_url) continue;
            if (Array.isArray(p.variants) && p.variants.length > 0) {
              const v = p.variants.find((vr) => String(vr.size || '').trim() === askedSize && Number(vr.stock_qty ?? vr.qty ?? 0) > 0);
              if (v) {
                candidateSkus.add(p.sku);
                sizeQtyBySku.set(p.sku.toLowerCase(), Number(v.stock_qty ?? v.qty ?? 0));
              }
            } else if (Number(p.stock_qty || 0) > 0 && String(p.size || '').split(/[,/\s]+/).map((s) => s.trim()).includes(askedSize)) {
              candidateSkus.add(p.sku);
              sizeQtyBySku.set(p.sku.toLowerCase(), Number(p.stock_qty || 0));
            }
          }
        }
        const maxSendPhotos = Math.max(1, Math.min(6, Number(botConfig.maxPhotosToSend) || 4));
        const skusToSend = Array.from(candidateSkus).slice(0, maxSendPhotos);
        for (const sku of skusToSend) {
          const prod = products.find((p) => p.sku && p.sku.toLowerCase() === String(sku).toLowerCase());
          if (prod && prod.image_url) {
            const displayPrice = botConfig.prioritizeWholesale
              ? prod.wholesale_price ?? prod.price ?? 0
              : prod.price ?? 0;
            const priceLabel = botConfig.prioritizeWholesale ? 'តម្លៃបោះដុំ' : 'តម្លៃ';
            const sizeStock = askedSize ? sizeQtyBySku.get(prod.sku.toLowerCase()) : null;
            const sizeLine = askedSize
              ? `\n👟 Size ${askedSize}៖ ${sizeStock != null ? `នៅសល់ ${sizeStock} គូ ✅` : prod.size || askedSize}`
              : prod.size
              ? `\n👟 Size៖ ${prod.size}`
              : '';
            const cap = `📦 ${prod.name} (${prod.sku})\n💵 ${priceLabel}៖ $${displayPrice}${sizeLine}`;
            await bot.sendPhoto(chatId, prod.image_url, { caption: cap, reply_to_message_id: msg.message_id }).catch(() => {});
          }
        }
      }
    }
  } catch (err) {
    console.error(`❌ [${storeId}] Error processing message:`, err.message);
    // Emergency Regex Order Fallback so customer orders are NEVER lost even if Gemini API is temporarily down
    try {
      const txt = String(text || '').trim();
      const phoneM = txt.match(/\b(0\d{7,9})\b/);
      const sizeM = txt.match(/(?:size|ទំហំ|លេខ)\s*[:៖]?\s*(\d{2}(?:\s*[-,/]\s*\d{2})*)/i);
      const priceM = txt.match(/(?:\$|USD\s*)(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:\$|USD|ដុល្លារ?)/i);
      const isPickup = /ទៅយកខ្លួនឯង|មកយកខ្លួនឯង|មកយកដល់ហាង|យកដល់ហាង|រៀបខ្លួនឯង|រៀបចំខ្លួនឯង|ទុកឱ្យខ្ញុំផង|ទុកអោយខ្ញុំផង/i.test(txt);
      if (phoneM || (hasPhoto && sizeM) || (isPickup && sizeM)) {
        const fbPhone = phoneM ? phoneM[1] : '';
        const fbSize = sizeM ? sizeM[1].replace(/\s+/g, '') : '';
        const fbPrice = priceM ? parseFloat(priceM[1] || priceM[2] || '0') : 0;
        const fbLoc = isPickup
          ? '🏪 មកយកដល់ហាង'
          : txt
              .replace(/\b0\d{7,9}\b/g, '')
              .replace(/(?:size|ទំហំ|លេខ)\s*[:៖]?\s*\d{2}(?:\s*[-,/]\s*\d{2})*/gi, '')
              .replace(/(?:\$|USD\s*)\d+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?\s*(?:\$|USD|ដុល្លារ?)/gi, '')
              .replace(/(?:ទទួល|ផ្ញើ)\s*[:៖]?/gi, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 120);
        await finalizePendingTelegramOrder({
          bot,
          pending: {
            storeId,
            chatId,
            chatTitle,
            senderName,
            senderUsername: msg.from?.username || '',
            userKey: String(msg.from?.id || senderName),
            replyToMessageId: msg.message_id,
            todayKey: toPhnomPenhDateKey(new Date()),
            botConfig,
            result: {
              type: 'order',
              sku: null,
              product_name: 'ទំនិញពី Telegram',
              phone: fbPhone,
              size: fbSize,
              color: '',
              qty: 1,
              location: fbLoc || '',
              matched_price: fbPrice,
              is_self_pickup: isPickup,
            },
            matchedProd: null,
            qty: 1,
            unitPrice: fbPrice,
            totalPrice: fbPrice,
            codPrice: fbPrice,
            productName: 'ទំនិញពី Telegram',
            priceBreakdownMatch: null,
            hasStatedPrice: fbPrice > 0,
            customerOrderNote: '',
          },
        });
        return;
      }
    } catch (_) {}
    if (shouldSignalImmediately && calledJeny) {
      await bot
        .sendMessage(chatId, 'ចាសបង! ប្រព័ន្ធអូនរាងយឺតបន្តិច សូមបងរង់ចាំបន្តិច ឬផ្ញើសារម្ដងទៀតណា៎បង 🙏', {
          reply_to_message_id: msg.message_id,
        })
        .catch(() => {});
    }
  } finally {
    if (typingInterval) clearInterval(typingInterval);
  }
}

function attachBotInstance(botToken, fixedStoreId = null, isCentral = false) {
  if (activeBotInstances.has(botToken)) return;
  const bot = new TelegramBot(botToken, { polling: true });
  bot.on('polling_error', (err) => {
    console.error(`⚠️ [Polling Error ${fixedStoreId || 'central'}]:`, err.message);
  });
const chatQueues = new Map(); // chatId -> Promise

function enqueueChatTask(chatId, fn) {
  const key = String(chatId);
  const prev = chatQueues.get(key) || Promise.resolve();
  const next = prev.then(fn, fn).finally(() => {
    if (chatQueues.get(key) === next) {
      chatQueues.delete(key);
    }
  });
  chatQueues.set(key, next);
  return next;
}

  const msgBurstBuffers = new Map(); // `${chatId}:${userId}` -> { msgs: [], timer }

  const enqueueMessage = (targetMsg) => {
    const tChatId = targetMsg.chat?.id;
    const tMsgId = targetMsg.message_id;
    const mKey = tChatId && tMsgId ? `${tChatId}:${tMsgId}` : '';
    if (mKey) inFlightOrderMsgKeys.add(mKey);
    enqueueChatTask(tChatId, async () => {
      try {
        await handleIncomingMessage({ bot, botToken, fixedStoreId, msg: targetMsg });
      } finally {
        if (mKey) inFlightOrderMsgKeys.delete(mKey);
      }
    });
  };

  const flushBurst = (bKey) => {
    const entry = msgBurstBuffers.get(bKey);
    if (!entry) return;
    msgBurstBuffers.delete(bKey);
    const list = entry.msgs;
    if (!list || list.length === 0) return;

    const first = list[0];
    if (list.length === 1) {
      enqueueMessage(first);
      return;
    }

    const photoMsgs = list.filter((m) => Array.isArray(m.photo) && m.photo.length > 0);
    const phoneMsgs = list.filter((m) => /\b0\d{7,9}\b/.test(String(m.caption || m.text || '')));

    // Multiple complete orders (2+ distinct phone numbers) or 2+ photos -> process every order without merging/dropping!
    if (phoneMsgs.length >= 2 && photoMsgs.length < 2) {
      for (const m of list) {
        enqueueMessage(m);
      }
      return;
    }

    if (photoMsgs.length >= 2) {
      // If all photos belong to the same Telegram album (media_group_id) and only 1 has text/caption
      // (e.g. 1 shoe + 1 insole/sock accessory, or 2 angles of 1 shoe), process as 1 single order!
      const mgIds = new Set(photoMsgs.map((m) => m.media_group_id).filter(Boolean));
      const captionedPhotos = photoMsgs.filter((m) => String(m.caption || m.text || '').trim().length > 0);
      if (mgIds.size === 1 && photoMsgs.every((m) => m.media_group_id) && captionedPhotos.length === 1) {
        const mergedAlbum = captionedPhotos[0];
        enqueueMessage(mergedAlbum);
        return;
      }
      // Pair any captionless photo with an immediately following text-only message (e.g. Photo1 -> Text1, Photo2 -> Text2)
      for (let i = 0; i < list.length; i++) {
        const cur = list[i];
        const curHasPhoto = Array.isArray(cur.photo) && cur.photo.length > 0;
        const curText = String(cur.caption || cur.text || '').trim();
        const next = list[i + 1];
        const nextHasPhoto = next && Array.isArray(next.photo) && next.photo.length > 0;
        const nextText = next ? String(next.caption || next.text || '').trim() : '';
        if (curHasPhoto && !curText && next && !nextHasPhoto && nextText) {
          const paired = { ...next, photo: cur.photo, text: nextText, caption: undefined };
          enqueueMessage(paired);
          i++;
        } else {
          enqueueMessage(cur);
        }
      }
      return;
    }

    // Merge consecutive messages (e.g. 1 product photo + phone + size + location) from the same sender
    const texts = [];
    let photoMsg = null;
    let voiceMsg = null;
    let replyToMsg = null;
    for (const m of list) {
      const t = (m.caption || m.text || '').trim();
      if (t) texts.push(t);
      if (Array.isArray(m.photo) && m.photo.length > 0) photoMsg = m.photo;
      if (m.voice || m.audio) voiceMsg = m.voice || m.audio;
      if (m.reply_to_message && !replyToMsg) replyToMsg = m.reply_to_message;
    }
    const last = list[list.length - 1];
    const mergedMsg = {
      ...last,
      text: texts.join('\n'),
      caption: undefined,
      photo: photoMsg || last.photo,
      voice: (voiceMsg && !last.audio) ? voiceMsg : last.voice,
      audio: (voiceMsg && last.audio) ? voiceMsg : last.audio,
      reply_to_message: replyToMsg || last.reply_to_message,
    };
    enqueueMessage(mergedMsg);
  };

  bot.on('message', (msg) => {
    const rawTxt = String(msg.caption || msg.text || '').trim();
    const chatId = msg.chat?.id;
    const senderId = msg.from?.id || msg.sender_chat?.id || 'anon';
    const bKey = `${chatId}:${senderId}`;

    // Bypass debounce for slash commands, Yes/No replies, or already-complete single orders (instant capture!)
    const hasCompleteOrderSignal =
      /\b0\d{7,9}\b/.test(rawTxt) &&
      ((Array.isArray(msg.photo) && msg.photo.length > 0) || /(?:size|ទំហំ|លេខ|\$|usd)/i.test(rawTxt));
    const isImmediate =
      /^[!/]/.test(rawTxt) ||
      (!msg.media_group_id && hasCompleteOrderSignal) ||
      (pendingDuplicateByChat.has(String(chatId)) &&
        /^(?:yes|y|no|n|បាទ|ចាស|ចា៎|យល់ព្រម|ទេ|អត់|លុប|cancel)$/i.test(rawTxt));
    if (isImmediate) {
      if (msgBurstBuffers.has(bKey)) {
        clearTimeout(msgBurstBuffers.get(bKey).timer);
        flushBurst(bKey);
      }
      enqueueMessage(msg);
      return;
    }

    const existing = msgBurstBuffers.get(bKey);
    if (existing) {
      clearTimeout(existing.timer);
      existing.msgs.push(msg);
      if (existing.msgs.length >= 12) {
        flushBurst(bKey);
        return;
      }
      existing.timer = setTimeout(() => flushBurst(bKey), 2000);
    } else {
      const entry = {
        msgs: [msg],
        timer: setTimeout(() => flushBurst(bKey), 2000),
      };
      msgBurstBuffers.set(bKey, entry);
    }
  });

  // Handle members who send a photo first and edit the caption/details afterwards
  bot.on('edited_message', (msg) => {
    const rawTxt = String(msg.caption || msg.text || '').trim();
    const chatId = msg.chat?.id;
    const msgId = msg.message_id;
    if (!chatId || !msgId || !rawTxt) return;
    const mKey = `${chatId}:${msgId}`;
    // If this message is still waiting in the 2s burst buffer, update it in place so we only process the edited version once
    const senderId = msg.from?.id || msg.sender_chat?.id || 'anon';
    const bKey = `${chatId}:${senderId}`;
    const buffered = msgBurstBuffers.get(bKey);
    if (buffered) {
      const idx = buffered.msgs.findIndex((m) => m.message_id === msgId);
      if (idx !== -1) {
        buffered.msgs[idx] = msg;
        return;
      }
    }
    if (inFlightOrderMsgKeys.has(mKey)) return;
    if (processedOrderMsgKeys.has(mKey)) return;
    const eDb = loadOrders();
    if (eDb.processedMsgKeys?.[mKey] || eDb.orderByTgMsg?.[mKey]) return;
    if (!msg.edit_date || Date.now() - msg.edit_date * 1000 > 5 * 60 * 1000) return;
    if (msg.date && Date.now() - msg.date * 1000 > 2 * 3600 * 1000) return;
    enqueueMessage(msg);
  });
  bot.on('callback_query', async (query) => {
    const data = String(query.data || '');
    const cId = query.message?.chat?.id;
    const msgId = query.message?.message_id;
    if (!cId) return;

    if (data.startsWith('unk_skip:')) {
      const unkId = data.slice('unk_skip:'.length).trim();
      let targetSid = fixedStoreId || groupToStoreIdMap.get(String(cId)) || '';
      if (!targetSid) {
        for (const [sId, cfg] of storeConfigsById.entries()) {
          if (String(cfg?.bossTelegramChatId || '').trim() === String(cId)) {
            targetSid = sId;
            break;
          }
        }
      }
      if (!targetSid) targetSid = DEFAULT_STORE_ID;
      const targetCfg = storeConfigsById.get(targetSid) || getDefaultConfig(targetSid);
      const fakeMsg = { from: query.from };
      if (!isBossSender(fakeMsg, targetCfg)) {
        await bot
          .answerCallbackQuery(query.id, {
            text: '⛔ ប៊ូតុងនេះសម្រាប់តែម្ចាស់ហាងប៉ុណ្ណោះ!',
            show_alert: true,
          })
          .catch(() => {});
        return;
      }
      await bot.answerCallbackQuery(query.id, { text: '⏭️ បានរំលងពាក្យនេះរួចរាល់!' }).catch(() => {});
      await dismissUnknownTerm({ storeId: targetSid, unkId });
      if (msgId) {
        const prevTxt = String(query.message?.text || '');
        await bot
          .editMessageText(`${prevTxt}\n\n⏭️ *បានរំលងពាក្យនេះរួចរាល់*`, {
            chat_id: cId,
            message_id: msgId,
            parse_mode: 'Markdown',
          })
          .catch(() => {});
      }
      return;
    }

    if (data.startsWith('slip_ok:') || data.startsWith('slip_bad:')) {
      const clickUser = String(query.from?.username || '').toLowerCase();
      const bSid = fixedStoreId || groupToStoreIdMap.get(String(cId)) || DEFAULT_STORE_ID;
      const bCfg = storeConfigsById.get(bSid) || getDefaultConfig(bSid);
      const isBossClicker = isBossSender({ from: query.from }, bCfg);
      if (bSid === DEFAULT_STORE_ID && clickUser === 'sengsoveasna' && query.from?.id) {
        const bDb = loadOrders();
        bDb.bossUserIds = bDb.bossUserIds && typeof bDb.bossUserIds === 'object' ? bDb.bossUserIds : {};
        if (String(bDb.bossUserIds[bSid] || '') !== String(query.from.id)) {
          bDb.bossUserIds[bSid] = query.from.id;
          saveOrders(bDb);
        }
      }
      if (!isBossClicker) {
        await bot
          .answerCallbackQuery(query.id, {
            text:
              bSid === DEFAULT_STORE_ID
                ? '⛔ ប៊ូតុងនេះសម្រាប់តែមេ SNA (@sengsoveasna) ម្នាក់គត់ដែលអាចចុចបានចា៎!'
                : '⛔ ប៊ូតុងនេះសម្រាប់តែម្ចាស់ហាងប៉ុណ្ណោះដែលអាចចុចបានចា៎!',
            show_alert: true,
          })
          .catch(() => {});
        return;
      }

      await bot.answerCallbackQuery(query.id).catch(() => {});
      const isApprove = data.startsWith('slip_ok:');
      const slipToken = data.split(':')[1] || '';

      enqueueChatTask(cId, async () => {
        const db = loadOrders();
        db.pendingBankSlips = Array.isArray(db.pendingBankSlips) ? db.pendingBankSlips : [];
        const idx = db.pendingBankSlips.findIndex((p) => p.token === slipToken);
        let ps;
        if (idx >= 0) {
          ps = db.pendingBankSlips.splice(idx, 1)[0];
        } else {
          // Fallback: recover Ref & Amount from message text so Approve/Reject always works even after bot restart
          const msgTxt = String(query.message?.text || '');
          const refM = msgTxt.match(/Ref[៖:]\s*`?([A-Za-z0-9-]+)`?/i);
          const amtM = msgTxt.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
          const resolvedStoreId = fixedStoreId || groupToStoreIdMap.get(String(cId)) || DEFAULT_STORE_ID;
          ps = {
            token: slipToken,
            storeId: resolvedStoreId,
            chatId: cId,
            slipAmt: amtM ? parseFloat(amtM[1].replace(/,/g, '')) : 0,
            refRaw: refM ? refM[1].trim() : '',
          };
        }
        if (isApprove) {
          const unpaidOrds = (Array.isArray(db.orders) ? db.orders : []).filter(
            (o) =>
              (o.storeId || DEFAULT_STORE_ID) === ps.storeId &&
              String(o.chatId) === String(ps.chatId) &&
              !['cancelled', 'paid', 'completed', 'delivered'].includes(String(o.status || '').toLowerCase())
          );
          const totalUnpaid = unpaidOrds.reduce((s, o) => s + (Number(o.price) || 0), 0);
          const latestOrd = unpaidOrds[unpaidOrds.length - 1];
          let toSettle = [];
          if (unpaidOrds.length > 1 && totalUnpaid > 0 && Math.abs(ps.slipAmt - totalUnpaid) < 0.05) {
            toSettle = unpaidOrds;
          } else if (latestOrd && Number(latestOrd.price) > 0 && Math.abs(ps.slipAmt - Number(latestOrd.price)) < 0.05) {
            toSettle = [latestOrd];
          }
          for (const ord of toSettle) {
            ord.status = 'Completed';
            ord.paidAt = new Date().toISOString();
          }
          const settledIds = toSettle.map((o) => o.orderId).filter(Boolean);
          if (supabase && settledIds.length > 0) {
            try { await supabase.from('orders').update({ status: 'Completed' }).in('order_id', settledIds); } catch {}
          }
          if (supabase && ps.refRaw) {
            try {
              const { data: sRow } = await supabase.from('stores').select('settings').eq('id', ps.storeId).maybeSingle();
              const curSettings = sRow?.settings && typeof sRow.settings === 'object' ? sRow.settings : {};
              const slipsArr = Array.isArray(curSettings.telegram_slips) ? curSettings.telegram_slips : [];
              const updatedSlips = slipsArr.map((sl) =>
                String(sl.reference || '').toLowerCase() === ps.refRaw.toLowerCase()
                  ? { ...sl, status: 'verified', bank_matched: true, matched_order_ids: settledIds }
                  : sl
              );
              await supabase
                .from('stores')
                .update({ settings: { ...curSettings, telegram_slips: updatedSlips }, updated_at: new Date().toISOString() })
                .eq('id', ps.storeId);
            } catch (_) {}
          }
          saveOrders(db);
          const numList = toSettle.map((o) => `#${o.orderNumber}`).join(', ');
          if (msgId) {
            await bot
              .editMessageText(
                `✅ **បានបង់ប្រាក់ជោគជ័យ!** 🎉✨\n` +
                  `━━━━━━━━━━━━━━━━━━\n` +
                  (ps.slipAmt ? `💰 ចំនួនទឹកប្រាក់៖ **$${Number(ps.slipAmt).toFixed(2)}**\n` : '') +
                  (ps.refRaw ? `🔖 លេខ Ref៖ \`${ps.refRaw}\`\n` : '') +
                  (numList
                    ? `🟢 កាត់បញ្ជីកុម្ម៉ង់ **${numList}** ជា **ជោគជ័យ (Delivered)** រួចរាល់!\n`
                    : '') +
                  `🙏 អរគុណច្រើនបង! 💐💖`,
                { chat_id: cId, message_id: msgId, parse_mode: 'Markdown' }
              )
              .catch(() => {});
          }
        } else {
          if (ps.refRaw && db.usedSlips) {
            delete db.usedSlips[`${ps.storeId}:${ps.refRaw.toLowerCase()}`];
          }
          if (supabase && ps.refRaw) {
            try {
              const { data: sRow } = await supabase.from('stores').select('settings').eq('id', ps.storeId).maybeSingle();
              const curSettings = sRow?.settings && typeof sRow.settings === 'object' ? sRow.settings : {};
              const slipsArr = Array.isArray(curSettings.telegram_slips) ? curSettings.telegram_slips : [];
              const updatedSlips = slipsArr.map((sl) =>
                String(sl.reference || '').toLowerCase() === ps.refRaw.toLowerCase()
                  ? { ...sl, status: 'rejected' }
                  : sl
              );
              await supabase
                .from('stores')
                .update({ settings: { ...curSettings, telegram_slips: updatedSlips }, updated_at: new Date().toISOString() })
                .eq('id', ps.storeId);
            } catch (_) {}
          }
          saveOrders(db);
          if (msgId) {
            await bot
              .editMessageText(
                `❌ **សូមអភ័យទោសបង! Slip នេះមិនត្រឹមត្រូវទេ** 🙏\n` +
                  `━━━━━━━━━━━━━━━━━━\n` +
                  (ps.slipAmt ? `💰 ចំនួនទឹកប្រាក់៖ **$${Number(ps.slipAmt).toFixed(2)}**\n` : '') +
                  (ps.refRaw ? `🔖 លេខ Ref៖ \`${ps.refRaw}\`\n` : '') +
                  `📌 ស្ថានភាព៖ បដិសេធ អត់ឃើញលុយចូលកុង\n` +
                  `👉 សូមបងជួយពិនិត្យ និង **ផ្ញើ Slip ថ្មីម្ដងទៀត** ផងណាបង ដើម្បីហាងរៀបចំទំនិញជូនចា៎! 💐✨`,
                { chat_id: cId, message_id: msgId, parse_mode: 'Markdown' }
              )
              .catch(() => {});
          }
        }
      });
      return;
    }

    if (!data.startsWith('dup_yes:') && !data.startsWith('dup_no:')) return;

    await bot.answerCallbackQuery(query.id).catch(() => {});
    const isYes = data.startsWith('dup_yes:');
    const dupId = data.split(':')[1] || '';

    enqueueChatTask(cId, async () => {
      const pending = pendingDuplicateOrders.get(dupId);
      pendingDuplicateOrders.delete(dupId);
      if (pendingDuplicateByChat.get(String(cId)) === dupId) {
        pendingDuplicateByChat.delete(String(cId));
      }

      if (!pending) {
        if (msgId) {
          await bot.editMessageText('⌛ សំណើបញ្ជាក់ការកុម្ម៉ង់នេះផុតកំណត់ ឬត្រូវបានចាត់ការរួចហើយចា៎។', {
            chat_id: cId,
            message_id: msgId,
          }).catch(() => {});
        }
        return;
      }

      if (isYes) {
        if (msgId) {
          await bot.editMessageText('✅ បានជ្រើសរើស **Yes** — កំពុងកត់ត្រាការកុម្ម៉ង់ជូនចា៎...', {
            chat_id: cId,
            message_id: msgId,
            parse_mode: 'Markdown',
          }).catch(() => {});
        }
        await finalizePendingTelegramOrder({ bot, pending });
      } else {
        if (msgId) {
          await bot.editMessageText('🗑️ បានជ្រើសរើស **No** — លុបការកុម្ម៉ង់ជាន់គ្នានេះចោលរួចរាល់ចា៎! (មិនបានកត់ត្រាចូលប្រព័ន្ធទេ)', {
            chat_id: cId,
            message_id: msgId,
            parse_mode: 'Markdown',
          }).catch(() => {});
        }
      }
    });
  });
  activeBotInstances.set(botToken, { bot, storeId: fixedStoreId, isCentral });
  console.log(
    isCentral
      ? `🤖 Central Bot (${DEFAULT_STORE_ID}) កំពុងដំណើរការ...`
      : `🤖 Dedicated Bot សម្រាប់ហាង [${fixedStoreId}] កំពុងដំណើរការ!`
  );
}

// Sync all stores & their isolated bot configs every 60 seconds
async function buildDetailedGroupDailySummary(storeId, chatId, chatTitle, todayKey) {
  if (!supabase) return null;
  try {
    const startMs = new Date(`${todayKey}T00:00:00+07:00`).getTime();
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(startMs + 86400000).toISOString();
    const [{ data: ordRows }, { data: storeRow }] = await Promise.all([
      supabase
        .from('orders')
        .select('*')
        .eq('store_id', storeId)
        .like('order_id', `TG-${Math.abs(chatId)}-%`)
        .gte('created_at', startIso)
        .lt('created_at', endIso)
        .neq('status', 'Cancelled')
        .order('created_at', { ascending: true })
        .limit(100),
      supabase.from('stores').select('settings').eq('id', storeId).maybeSingle(),
    ]);

    const orders = Array.isArray(ordRows) ? ordRows : [];
    const allSlips = Array.isArray(storeRow?.settings?.telegram_slips) ? storeRow.settings.telegram_slips : [];
    const groupSlips = allSlips.filter((s) => {
      if (String(s.chat_id || '') !== String(chatId)) return false;
      const dStr = s.transaction_date || (s.created_at ? toPhnomPenhDateKey(new Date(s.created_at)) : '');
      return dStr === todayKey && s.status !== 'duplicate' && s.status !== 'rejected';
    });

    if (orders.length === 0 && groupSlips.length === 0) return null;

    let totalQty = 0;
    let totalWholesale = 0;
    let pendingCount = 0;
    let paidCount = 0;
    let pendingWholesale = 0;
    const itemCounts = new Map();

    for (const o of orders) {
      const st = String(o.status || 'Pending').toLowerCase();
      const amt = Number(o.total_amount || 0);
      totalWholesale += amt;
      if (st === 'pending') {
        pendingCount += 1;
        pendingWholesale += amt;
      } else {
        paidCount += 1;
      }
      if (Array.isArray(o.items) && o.items.length > 0) {
        for (const it of o.items) {
          const q = Number(it?.quantity || it?.qty || 1);
          totalQty += q;
          const label = it?.sku || it?.name || 'ទំនិញ';
          itemCounts.set(label, (itemCounts.get(label) || 0) + q);
        }
      } else {
        totalQty += 1;
      }
    }

    let slipUsd = 0;
    let slipKhr = 0;
    let verifiedSlipUsd = 0;
    for (const s of groupSlips) {
      const rawA = String(s.amount || '');
      const isK = String(s.currency || '').toUpperCase() === 'KHR' || rawA.includes('៛');
      const rawN = parseFloat(rawA.replace(/[^0-9.]/g, '')) || 0;
      const usdVal = isK ? (Number(s.amount_usd) || rawN / 4100) : (Number(s.amount_usd) || rawN);
      if (isK) slipKhr += rawN > 0 ? rawN : Math.round(usdVal * 4100);
      else slipUsd += usdVal;
      if (s.status === 'verified') verifiedSlipUsd += usdVal;
    }

    const totalPaidApprox = slipUsd + slipKhr / 4100;
    const balanceDiff = totalWholesale - totalPaidApprox;
    const topItems = Array.from(itemCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, q]) => `${k} x${q}`)
      .join(', ');

    let msgText =
      `📊 **របាយការណ៍សរុបប្រចាំថ្ងៃ (${todayKey})**\n` +
      `👥 គ្រុប៖ ${chatTitle || chatId}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `📦 កុម្ម៉ង់សរុប៖ **${orders.length} Order** (${paidCount} Paid ✅ | ${pendingCount} Pending ⏳)\n` +
      `👟 ទំនិញលក់បានសរុប៖ **${totalQty} មុខ/គូ**\n` +
      (topItems ? `🧾 មុខទំនិញ៖ ${topItems}\n` : '') +
      `💰 ថ្លៃបោះដុំសរុប៖ **$${totalWholesale.toFixed(2)}**\n` +
      `💳 វេរតាម Slip ថ្ងៃនេះ៖ **$${slipUsd.toFixed(2)}**` +
      (slipKhr > 0 ? ` + **${Math.round(slipKhr).toLocaleString()}៛**` : '') +
      ` (សរុប ~$${totalPaidApprox.toFixed(2)})\n` +
      (verifiedSlipUsd > 0 ? `✅ Slip ផ្ទៀងផ្ទាត់រួច៖ **$${verifiedSlipUsd.toFixed(2)}**\n` : '');

    if (pendingWholesale > 0 || balanceDiff > 0.05) {
      const oweAmt = Math.max(pendingWholesale, balanceDiff > 0 ? balanceDiff : 0);
      msgText += `⚠️ នៅខ្វះ / ជំពាក់៖ **$${oweAmt.toFixed(2)}**\n\n🙏 សូមបងៗជួយវេរនិងទម្លាក់ Slip បង្គ្រប់ចូលគ្រុបផងណា ចាស! 💐`;
    } else {
      msgText += `✅ **ទូទាត់គ្រប់ ១០០% រួចរាល់!** 🙏 អរគុណបងៗទាំងអស់ចាស! 💐`;
    }

    return msgText;
  } catch {
    return null;
  }
}

async function summarizeGroupDailyEvents(storeId, chatId, chatTitle, dateKey, botConfig) {
  try {
    const msgs = chatHistoryByGroup.get(String(chatId)) || [];
    if (msgs.length < 3) return;
    const evMap = dailyEventsByStore.get(storeId) || new Map();
    const existingList = evMap.get(String(chatId)) || [];
    if (existingList.some((e) => e.date === dateKey)) return;

    const aiClient = getPrimaryGeminiClient(botConfig?.geminiApiKey);
    const transcript = msgs.slice(-30).map((m) => `- ${m.sender}: ${m.text}`).join('\n');
    const prompt =
      `សង្ខេបរឿងរ៉ាវសំខាន់ៗ ឬរឿងកំប្លែងៗដែលកើតឡើងក្នុងគ្រុប "${chatTitle}" ថ្ងៃ ${dateKey} ជាភាសាខ្មែរខ្លីៗ ៣ ទៅ ៥ ចំណុច (សរសេរជា ១ បន្ទាត់ខណ្ឌដោយ " | ") ដើម្បីឱ្យ Jeny ចងចាំអតីតកាលថ្ងៃក្រោយ៖\n${transcript}`;
    const resp = await aiClient.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: [{ text: prompt }] });
    const summary = String(resp?.text || '').trim().replace(/\n+/g, ' | ').slice(0, 350);
    if (!summary) return;
    existingList.push({ date: dateKey, summary });
    evMap.set(String(chatId), existingList.slice(-14));
    dailyEventsByStore.set(storeId, evMap);
    dirtyChatHistoryStores.add(storeId);
  } catch {}
}

async function buildNewDayResetMessage(chatId, chatTitle, newDayKey, cfg) {
  const defaultWishes = [
    'Good morning បងៗ! រីករាយថ្ងៃថ្មី ជូនពរថ្ងៃនេះ លក់ដាច់ឱ្យច្រើនៗណា!',
    'អរុណសួស្ដីថ្ងៃថ្មីបងៗ! សូមឱ្យថ្ងៃនេះហេងៗ ភ្ញៀវកុម្ម៉ង់ចូលហូរហែរណាបង!',
    'Good morning បងៗទាំងអស់! ថ្ងៃថ្មីកម្លាំងថ្មី ជូនពរលក់ដាច់កប់ស៊េរីគ្រប់គ្នាចា៎!',
  ];
  let wish = defaultWishes[Math.floor(Math.random() * defaultWishes.length)];
  try {
    const aiClient = getPrimaryGeminiClient(cfg?.geminiApiKey);
    const dayOfWeek = new Date(`${newDayKey}T08:00:00+07:00`).toLocaleDateString('en-US', { weekday: 'long' });
    const resp = await aiClient.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          text: `ថ្ងៃនេះគឺ ${newDayKey} (${dayOfWeek})។ សូមសរសេរពាក្យជូនពរ ១ ប្រយោគខ្លី ភាសាខ្មែរនិយាយធម្មជាតិ លាយ "Good morning បងៗ" បត់បែនតាមថ្ងៃ/កាលៈទេសៈ ដើម្បីជូនពរបងៗសមាជិកលក់ដាច់ច្រើនៗក្នុងថ្ងៃថ្មី (ហាមប្រើពាក្យ "ខ្ញុំ", ប្រើ "អូន"/"បង")៖`,
        },
      ],
    });
    const gen = String(resp?.text || '').trim().replace(/\n+/g, ' ').slice(0, 160);
    if (gen) wish = gen;
  } catch {}

  return (
    `📊 **របាយការណ៍សរុបប្រចាំថ្ងៃ (${newDayKey})**\n` +
    `👥 គ្រុប៖ ${chatTitle || chatId}\n` +
    `━━━━━━━━━━━━━━━━━━\n` +
    `📦 កុម្ម៉ង់សរុប៖ **0 order**\n` +
    `👟 ទំនិញលក់បានសរុប៖ **0 មុខ/គូ**\n` +
    `💰 ថ្លៃបោះដុំសរុប៖ **$0**\n` +
    `💳 វេរតាម Slip ថ្ងៃនេះ៖ **$0**\n` +
    `⚠️ នៅខ្វះ / ជំពាក់៖ **$0**\n\n` +
    `🙏 ${wish} 💐`
  );
}

async function buildOwnerMidnightDigest(storeId, todayKey) {
  if (!supabase) return null;
  try {
    const startMs = new Date(`${todayKey}T00:00:00+07:00`).getTime();
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(startMs + 86400000).toISOString();

    const { data: allOrders } = await supabase
      .from('orders')
      .select('order_id, customer_name, total_amount, status, items')
      .eq('store_id', storeId)
      .gte('created_at', startIso)
      .lt('created_at', endIso)
      .limit(500);

    const orders = (allOrders || []).filter((o) => String(o.status || '').toLowerCase() !== 'cancelled');
    let totalQty = 0;
    let totalWholesale = 0;
    let pendingWholesale = 0;
    let paidCount = 0;
    let pendingCount = 0;
    const perGroup = new Map();

    for (const o of orders) {
      const amt = Number(o.total_amount || 0);
      const isPaid = ['completed', 'paid', 'delivered'].includes(String(o.status || '').toLowerCase());
      let oQty = 0;
      if (Array.isArray(o.items) && o.items.length > 0) {
        for (const it of o.items) oQty += Number(it?.qty || 1);
      } else {
        oQty = 1;
      }
      totalQty += oQty;
      totalWholesale += amt;
      if (isPaid) paidCount++;
      else {
        pendingCount++;
        pendingWholesale += amt;
      }

      const m = String(o.order_id || '').match(/^TG-(\d+)-/);
      const gKey = m ? `-${m[1]}` : 'website';
      const gTitle = m
        ? String(o.customer_name || gKey).replace(/\s*\(#\d+\)\s*$/, '').trim()
        : 'Website / POS';
      const prev = perGroup.get(gKey) || { title: gTitle, orders: 0, qty: 0, total: 0, pending: 0 };
      prev.orders++;
      prev.qty += oQty;
      prev.total += amt;
      if (!isPaid) prev.pending += amt;
      perGroup.set(gKey, prev);
    }

    const { data: sRow } = await supabase.from('stores').select('settings').eq('id', storeId).maybeSingle();
    const allSlips = Array.isArray(sRow?.settings?.telegram_slips) ? sRow.settings.telegram_slips : [];
    const todaySlips = allSlips.filter((s) => s && s.status !== 'rejected' && s.status !== 'duplicate' && s.transaction_date === todayKey);

    let slipUsd = 0;
    let slipKhr = 0;
    for (const s of todaySlips) {
      const rawA = String(s.amount || '');
      const isK = String(s.currency || '').toUpperCase() === 'KHR' || rawA.includes('៛');
      const rawN = parseFloat(rawA.replace(/[^0-9.]/g, '')) || 0;
      const usdVal = isK ? (Number(s.amount_usd) || rawN / 4100) : (Number(s.amount_usd) || rawN);
      if (isK) slipKhr += rawN > 0 ? rawN : Math.round(usdVal * 4100);
      else slipUsd += usdVal;
    }

    // Breakdown of bank notifications received today (ABA / Wing / ACLEDA)
    const db = loadOrders();
    const bankNotifs = (Array.isArray(db.bankNotifications) ? db.bankNotifications : []).filter(
      (b) => b.storeId === storeId && b.dateKey === todayKey
    );
    let abaTotal = 0;
    let wingTotal = 0;
    let acledaTotal = 0;
    for (const b of bankNotifs) {
      const raw = String(b.rawText || '');
      const val = Number(b.amount || 0);
      if (/wing/i.test(raw)) wingTotal += val;
      else if (/acleda/i.test(raw)) acledaTotal += val;
      else abaTotal += val;
    }
    const bankTotal = abaTotal + wingTotal + acledaTotal;
    const totalPaidApprox = slipUsd + slipKhr / 4100;
    const oweAmt = Math.max(pendingWholesale, totalWholesale - Math.max(totalPaidApprox, bankTotal) > 0 ? totalWholesale - Math.max(totalPaidApprox, bankTotal) : 0);

    const groupLines = Array.from(perGroup.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 12)
      .map((g) => `• ${g.title}: **${g.qty} គូ** ($${g.total.toFixed(2)}${g.pending > 0 ? ` | ខ្វះ $${g.pending.toFixed(2)}` : ' ✅'})`)
      .join('\n');

    return (
      `🧾 **របាយការណ៍សរុបគ្រប់គ្រុបប្រចាំថ្ងៃ (${todayKey})**\n` +
      `👑 ផ្ញើជូន${storeId === DEFAULT_STORE_ID ? 'មេ SNA (@sengsoveasna)' : 'ម្ចាស់ហាង'}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `📦 កុម្ម៉ង់សរុប៖ **${orders.length} Order** (${paidCount} Paid ✅ | ${pendingCount} Pending ⏳)\n` +
      `👟 ទំនិញលក់បានសរុប៖ **${totalQty} គូ/មុខ**\n` +
      `💰 ថ្លៃបោះដុំសរុប៖ **$${totalWholesale.toFixed(2)}**\n` +
      `🏦 លុយចូលគ្រុបធនាគារ៖\n` +
      `   • ABA: **$${abaTotal.toFixed(2)}**\n` +
      `   • Wing: **$${wingTotal.toFixed(2)}**\n` +
      `   • ACLEDA: **$${acledaTotal.toFixed(2)}**\n` +
      `   • សរុបធនាគារ៖ **$${bankTotal.toFixed(2)}**\n` +
      `💳 វេរតាម Slip ថ្ងៃនេះ៖ **$${slipUsd.toFixed(2)}**${slipKhr > 0 ? ` + **${Math.round(slipKhr).toLocaleString()}៛**` : ''}\n` +
      `⚠️ នៅខ្វះ / ជំពាក់សរុប៖ **$${oweAmt.toFixed(2)}**\n` +
      (groupLines ? `\n📋 **តាមគ្រុបនីមួយៗ៖**\n${groupLines}` : '')
    );
  } catch {
    return null;
  }
}

let isDailySummaryRunning = false;

async function runDailyGroupSummaryCheck() {
  if (!supabase) return;
  if (isDailySummaryRunning) return;
  isDailySummaryRunning = true;
  try {
  const nowPP = new Date(Date.now() + 7 * 3600 * 1000);
  const hhmm = nowPP.toISOString().slice(11, 16);
  // Send once per day right after 12:00 midnight (00:00–00:15 Phnom Penh time)
  if (hhmm >= '00:15') return;
  const newDayKey = nowPP.toISOString().slice(0, 10);
  const todayKey = new Date(nowPP.getTime() - 86400000).toISOString().slice(0, 10);
  const db = loadOrders();
  db.dailySummarySent = db.dailySummarySent && typeof db.dailySummarySent === 'object' ? db.dailySummarySent : {};
  db.newDayResetSent = db.newDayResetSent && typeof db.newDayResetSent === 'object' ? db.newDayResetSent : {};

  let changed = false;
  for (const [storeId, cfg] of storeConfigsById.entries()) {
    if (cfg.enabled === false || cfg.enableDailySummary === false) continue;

    // Find bot instance for this store (dedicated or central)
    let botInst = null;
    for (const inst of activeBotInstances.values()) {
      if (inst.storeId === storeId || inst.isCentral) {
        botInst = inst.bot;
        if (inst.storeId === storeId) break;
      }
    }
    if (!botInst) continue;

    // Collect group IDs from allowedGroupIds + that day's orders
    const groupIds = new Set(
      String(cfg.allowedGroupIds || '')
        .split(/[\s,]+/)
        .map((x) => x.trim())
        .filter((x) => x.startsWith('-'))
    );
    const startMs = new Date(`${todayKey}T00:00:00+07:00`).getTime();
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(startMs + 86400000).toISOString();
    const { data: todayOrds } = await supabase
      .from('orders')
      .select('order_id, customer_name')
      .eq('store_id', storeId)
      .gte('created_at', startIso)
      .lt('created_at', endIso)
      .limit(200);
    const chatTitles = new Map();
    for (const o of todayOrds || []) {
      const m = String(o.order_id || '').match(/^TG-(\d+)-/);
      if (m) {
        const gid = `-${m[1]}`;
        groupIds.add(gid);
        if (!chatTitles.has(gid) && o.customer_name) {
          chatTitles.set(gid, String(o.customer_name).replace(/\s*\(#\d+\)\s*$/, '').trim());
        }
      }
    }

    for (const gid of groupIds) {
      const sentKey = `${storeId}:${gid}:${todayKey}`;
      if (!db.dailySummarySent[sentKey]) {
        const summaryMsg = await buildDetailedGroupDailySummary(storeId, gid, chatTitles.get(gid) || gid, todayKey);
        if (summaryMsg) {
          db.dailySummarySent[sentKey] = new Date().toISOString();
          changed = true;
          saveOrders(db);
          await botInst.sendMessage(gid, summaryMsg, { parse_mode: 'Markdown' }).catch(() => {});
          await summarizeGroupDailyEvents(storeId, gid, chatTitles.get(gid) || gid, todayKey, cfg);
        }
      }

      // Send New Day 0-count start report once when crossing into the new day (DB & Website data stay untouched)
      const resetKey = `${storeId}:${gid}:${newDayKey}`;
      if (!db.newDayResetSent[resetKey]) {
        db.newDayResetSent[resetKey] = new Date().toISOString();
        changed = true;
        saveOrders(db);
        const resetMsg = await buildNewDayResetMessage(gid, chatTitles.get(gid) || gid, newDayKey, cfg);
        await botInst.sendMessage(gid, resetMsg, { parse_mode: 'Markdown' }).catch(() => {});
      }
    }

    // Send Owner Midnight Digest (all groups combined) directly to Boss SNA
    db.ownerDigestSent = db.ownerDigestSent && typeof db.ownerDigestSent === 'object' ? db.ownerDigestSent : {};
    const digestKey = `${storeId}:${todayKey}`;
    const bossTargetId = cfg.bossTelegramChatId || db.bossUserIds?.[storeId];
    if (bossTargetId && !db.ownerDigestSent[digestKey]) {
      const digestMsg = await buildOwnerMidnightDigest(storeId, todayKey);
      if (digestMsg) {
        db.ownerDigestSent[digestKey] = new Date().toISOString();
        changed = true;
        saveOrders(db);
        await botInst.sendMessage(bossTargetId, digestMsg, { parse_mode: 'Markdown' }).catch(() => {});
      }
    }
  }
  if (changed) saveOrders(db);
  } finally {
    isDailySummaryRunning = false;
  }
}

setInterval(() => {
  runDailyGroupSummaryCheck().catch(() => {});
}, 60 * 1000);

let isUnknownDigestRunning = false;

async function runUnknownTermsDigestCheck() {
  if (!supabase || isUnknownDigestRunning) return;
  isUnknownDigestRunning = true;
  try {
    const nowPP = new Date(Date.now() + 7 * 3600 * 1000);
    const todayKey = nowPP.toISOString().slice(0, 10);
    const curMin = nowPP.getUTCHours() * 60 + nowPP.getUTCMinutes();
    const db = loadOrders();
    db.unknownDigestSent = db.unknownDigestSent && typeof db.unknownDigestSent === 'object' ? db.unknownDigestSent : {};
    let changed = false;

    for (const [storeId, cfg] of storeConfigsById.entries()) {
      if (cfg.enabled === false || cfg.enableUnknownTermAlerts === false) continue;
      const mode = cfg.unknownTermNotifyMode === 'instant' ? 'instant' : 'digest';
      if (mode !== 'digest') continue;

      const digestTime = String(cfg.unknownTermDigestTime || '20:00').trim();
      const tm = digestTime.match(/^(\d{1,2}):(\d{2})$/);
      const targetMin = tm ? parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10) : 20 * 60;
      // Trigger within a 15-minute window after the configured Phnom Penh time
      if (curMin < targetMin || curMin >= targetMin + 15) continue;

      const sentKey = `${storeId}:${todayKey}`;
      if (db.unknownDigestSent[sentKey]) continue;

      const bossChatId = resolveBossChatId(storeId, cfg);
      if (!bossChatId) continue;

      let botInst = null;
      for (const inst of activeBotInstances.values()) {
        if (inst.storeId === storeId || inst.isCentral) {
          botInst = inst.bot;
          if (inst.storeId === storeId) break;
        }
      }
      if (!botInst) continue;

      const res = await sendUnknownTermsDigestToBoss({
        bot: botInst,
        storeId,
        botConfig: cfg,
        bossChatId,
        isManual: false,
      });
      if (res.ok) {
        db.unknownDigestSent[sentKey] = new Date().toISOString();
        changed = true;
        saveOrders(db);
      }
    }
    if (changed) saveOrders(db);
  } finally {
    isUnknownDigestRunning = false;
  }
}

setInterval(() => {
  runUnknownTermsDigestCheck().catch(() => {});
}, 60 * 1000);

// Proactive Ice-Breaker when a group has been quiet for > 4 hours during daytime (08:30–20:30 PP)
async function runProactiveIceBreakerCheck() {
  return; // Paused: only reply when Jeny is called by name
  const nowPP = new Date(Date.now() + 7 * 3600 * 1000);
  const hhmm = nowPP.toISOString().slice(11, 16);
  if (hhmm < '08:30' || hhmm > '20:30') return;
  const todayKey = nowPP.toISOString().slice(0, 10);
  const db = loadOrders();
  db.iceBreakerSent = db.iceBreakerSent && typeof db.iceBreakerSent === 'object' ? db.iceBreakerSent : {};

  let changed = false;
  for (const [storeId, cfg] of storeConfigsById.entries()) {
    if (cfg.enabled === false) continue;
    let botInst = null;
    for (const inst of activeBotInstances.values()) {
      if (inst.storeId === storeId || inst.isCentral) {
        botInst = inst.bot;
        if (inst.storeId === storeId) break;
      }
    }
    if (!botInst) continue;

    const groupIds = new Set(
      String(cfg.allowedGroupIds || '')
        .split(/[\s,]+/)
        .map((x) => x.trim())
        .filter((x) => x.startsWith('-'))
    );
    for (const [cid, act] of lastActivityByGroup.entries()) {
      if (act.storeId === storeId) groupIds.add(cid);
    }

    for (const gid of groupIds) {
      const sentKey = `${storeId}:${gid}:${todayKey}`;
      if (db.iceBreakerSent[sentKey]) continue;
      const act = lastActivityByGroup.get(String(gid));
      if (act && Date.now() - act.ts < 4 * 3600 * 1000) continue;

      try {
        const botName = cfg.botName || 'Jeny';
        const jokes = (insideJokesByStore.get(storeId)?.get(String(gid)) || []).slice(-5);
        const aiClient = getPrimaryGeminiClient(cfg.geminiApiKey);
        const prompt =
          `អ្នកគឺជា "${botName}" មនុស្សស្រីរួសរាយ កំប្លែង ហៅខ្លួនឯងថា "អូន" ហៅគេថា "បង"។ ឥឡូវម៉ោង ${hhmm} នៅភ្នំពេញ ហើយគ្រុប "${act?.title || 'គ្រុបយើង'}" ស្ងាត់យូរហើយ។ ` +
          (jokes.length > 0 ? `ពាក្យញ៉ោះប្រចាំគ្រុប៖ ${jokes.join(' • ')}។ ` : '') +
          `សូមសរសេរសារខ្លីៗ ១–២ ប្រយោគជាភាសាខ្មែរនិយាយធម្មជាតិ ("ចា៎បង~", "ហិហិ") ដើម្បីរាក់ទាក់សួរសុខទុក្ខ ឬនិយាយលេងកំប្លែងស្រាលៗដាស់គ្រុបឱ្យសប្បាយ!`;
        const resp = await aiClient.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: [{ text: prompt }] });
        const iceMsg = String(resp?.text || '').trim();
        if (!iceMsg) continue;

        const replyMode = cfg.replyMode || (cfg.voiceOnlyReply ? 'voice_only' : 'text_only');
        if (replyMode === 'voice_only' && cfg.enableVoiceSupport !== false) {
          await botInst.sendChatAction(gid, 'record_voice').catch(() => {});
          const vBuf = await synthesizeKhmerVoice(iceMsg);
          if (vBuf) {
            await botInst.sendVoice(gid, vBuf, {}, { filename: 'jeny-hi.mp3', contentType: 'audio/mpeg' });
          } else {
            await botInst.sendMessage(gid, iceMsg);
          }
        } else {
          await botInst.sendMessage(gid, iceMsg);
        }
        db.iceBreakerSent[sentKey] = new Date().toISOString();
        changed = true;
      } catch {}
    }
  }
  if (changed) saveOrders(db);
}

setInterval(() => {
  runProactiveIceBreakerCheck().catch(() => {});
}, 30 * 60 * 1000);

async function sendGroupPaymentReminder(storeId, chatId, botInst, botConfig, forceAllToday = false) {
  if (!supabase || !botInst) return false;
  const nowPP = new Date(Date.now() + 7 * 3600 * 1000);
  const todayKey = nowPP.toISOString().slice(0, 10);
  const startIso = new Date(`${todayKey}T00:00:00+07:00`).toISOString();
  const hoursThreshold = Math.max(1, Number(botConfig?.paymentReminderHours) || 2);
  const cutoffMs = Date.now() - hoursThreshold * 3600 * 1000;

  const { data: pendingOrders } = await supabase
    .from('orders')
    .select('order_id, phone, items, total_amount, created_at')
    .eq('store_id', storeId)
    .eq('status', 'Pending')
    .like('order_id', `TG-${Math.abs(chatId)}-%`)
    .gte('created_at', startIso)
    .order('created_at', { ascending: true })
    .limit(50);

  if (!Array.isArray(pendingOrders) || pendingOrders.length === 0) return false;

  const db = loadOrders();
  db.remindedOrders = db.remindedOrders && typeof db.remindedOrders === 'object' ? db.remindedOrders : {};

  const dueOrders = pendingOrders.filter((o) => {
    if (!forceAllToday && db.remindedOrders[o.order_id]) return false;
    if (forceAllToday) return true;
    const cMs = o.created_at ? new Date(o.created_at).getTime() : 0;
    return cMs > 0 && cMs <= cutoffMs;
  });

  if (dueOrders.length === 0) return false;

  const totalDue = dueOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
  const lines = dueOrders.slice(0, 12).map((o) => {
    const itemStr = Array.isArray(o.items)
      ? o.items.map((i) => `${i.name || 'ទំនិញ'} x${i.quantity || i.qty || 1}`).join(', ')
      : 'ទំនិញ';
    return `• ${o.phone || 'គ្មានលេខ'} — ${itemStr} — **$${Number(o.total_amount || 0).toFixed(2)}**`;
  });

  const msgText =
    `⏰ **សួស្ដីបងៗសមាជិក! អូន ${botConfig?.botName || 'Jeny'} សុំរំលឹកបន្តិចចាស 🙏**\n` +
    `មានកុម្ម៉ង់ថ្ងៃនេះដែលនៅរង់ចាំការវេរថ្លៃបោះដុំ${forceAllToday ? '' : ` (លើស ${hoursThreshold} ម៉ោងហើយ)`}៖\n` +
    lines.join('\n') +
    (dueOrders.length > 12 ? `\n...និង ${dueOrders.length - 12} Order ទៀត` : '') +
    `\n\n💰 សរុបនៅរង់ចាំ៖ **$${totalDue.toFixed(2)}**\n` +
    `👉 បើបងៗវេររួចហើយ សូមជួយទម្លាក់រូប Slip ចូលគ្រុបផងណា ដើម្បីអូនកាត់បញ្ជី និងរៀបចំអីវ៉ាន់ដឹកជូនទាន់ម៉ោង! 💐`;

  await botInst.sendMessage(chatId, msgText, { parse_mode: 'Markdown' }).catch(() => {});
  for (const o of dueOrders) {
    db.remindedOrders[o.order_id] = new Date().toISOString();
  }
  saveOrders(db);
  return true;
}

async function runAutoPaymentReminderCheck() {
  return; // Paused per user request
  if (!supabase) return;
  const nowPP = new Date(Date.now() + 7 * 3600 * 1000);
  const hourPP = nowPP.getUTCHours();
  // Only remind between 08:00 and 21:30 Phnom Penh time
  if (hourPP < 8 || hourPP >= 22) return;

  const todayKey = nowPP.toISOString().slice(0, 10);
  const startIso = new Date(`${todayKey}T00:00:00+07:00`).toISOString();

  for (const [storeId, cfg] of storeConfigsById.entries()) {
    if (cfg.enabled === false || cfg.enablePaymentReminder === false) continue;
    let botInst = null;
    for (const inst of activeBotInstances.values()) {
      if (inst.storeId === storeId || inst.isCentral) {
        botInst = inst.bot;
        if (inst.storeId === storeId) break;
      }
    }
    if (!botInst) continue;

    const { data: pendingRows } = await supabase
      .from('orders')
      .select('order_id')
      .eq('store_id', storeId)
      .eq('status', 'Pending')
      .gte('created_at', startIso)
      .limit(100);

    const groupIds = new Set();
    for (const r of pendingRows || []) {
      const m = String(r.order_id || '').match(/^TG-(\d+)-/);
      if (m) groupIds.add(`-${m[1]}`);
    }
    for (const gid of groupIds) {
      await sendGroupPaymentReminder(storeId, gid, botInst, cfg, false);
    }
  }
}

setInterval(() => {
  runAutoPaymentReminderCheck().catch(() => {});
}, 5 * 60 * 1000);

const sentAdminSlipNoticeKeys = new Set();
const lastStoreSyncUpdatedAtMap = new Map();

async function syncAllStoresFromSupabase() {
  if (!supabase) return;
  try {
    // ⚡ Egress Optimization: fetch lightweight metadata first (no huge `settings` JSONB blob!)
    const { data: metaStores, error: metaErr } = await supabase
      .from('stores')
      .select('id, name, owner_name, status, updated_at');

    if (metaErr || !Array.isArray(metaStores)) return;

    // Only fetch `settings` for stores that are new or whose `updated_at` actually changed
    const changedIds = metaStores
      .filter((s) => {
        const prev = lastStoreSyncUpdatedAtMap.get(s.id);
        return !storeConfigsById.has(s.id) || !prev || (s.updated_at && s.updated_at !== prev);
      })
      .map((s) => s.id);

    const settingsById = new Map();
    if (changedIds.length > 0) {
      const { data: changedRows, error: changedErr } = await supabase
        .from('stores')
        .select('id, settings')
        .in('id', changedIds);
      if (!changedErr && Array.isArray(changedRows)) {
        for (const r of changedRows) {
          settingsById.set(r.id, r.settings && typeof r.settings === 'object' ? r.settings : {});
        }
      }
    }

    const stores = metaStores.map((s) => ({
      ...s,
      settings: settingsById.has(s.id) ? settingsById.get(s.id) : null,
    }));

    groupToStoreIdMap.clear();
    const desiredDedicatedTokens = new Set([defaultToken]);

    for (const s of stores) {
      if (s.updated_at && settingsById.has(s.id)) {
        lastStoreSyncUpdatedAtMap.set(s.id, s.updated_at);
      }
      // If unchanged, reuse existing cached config & group mappings without re-downloading settings
      if (!s.settings) {
        const cachedCfg = storeConfigsById.get(s.id);
        if (cachedCfg) {
          if (cachedCfg.allowedGroupIds) {
            String(cachedCfg.allowedGroupIds)
              .split(/[\s,]+/)
              .map((x) => x.trim())
              .filter(Boolean)
              .forEach((gid) => {
                groupToStoreIdMap.set(gid, s.id);
              });
          }
          const cachedToken = (cachedCfg.telegramBotToken || '').trim();
          if (cachedToken && cachedToken !== defaultToken && cachedCfg.enabled !== false && s.status !== 'SUSPENDED') {
            desiredDedicatedTokens.add(cachedToken);
            if (!activeBotInstances.has(cachedToken)) {
              attachBotInstance(cachedToken, s.id, false);
            }
          }
        }
        continue;
      }
      const cfg = {
        ...getDefaultConfig(s.id, s.name, s.owner_name || 'បង SNA'),
        ...(s.settings?.jeny_bot_config || {}),
        learnedNotes: Array.isArray(s.settings?.jeny_learned_notes) ? s.settings.jeny_learned_notes : [],
        storeId: s.id,
        storeName: s.name || s.id,
      };
      if (s.id === DEFAULT_STORE_ID && Array.isArray(s.settings?.jeny_global_knowledge)) {
        globalKhmerKnowledge = s.settings.jeny_global_knowledge;
      }
      storeConfigsById.set(s.id, cfg);
      // Primary: load chat memory from separate tables (keeps stores.settings small)
      if (useSeparateBotMemoryTables) {
        try {
          const [{ data: chRows, error: chErr }, { data: prRows, error: prErr }] = await Promise.all([
            supabase
              .from('bot_chat_histories')
              .select('chat_id, messages, daily_events, inside_jokes')
              .eq('store_id', s.id)
              .order('updated_at', { ascending: false })
              .limit(10),
            supabase
              .from('bot_customer_profiles')
              .select('user_id, profile')
              .eq('store_id', s.id)
              .order('updated_at', { ascending: false })
              .limit(80),
          ]);
          if (isMissingTableErr(chErr) || isMissingTableErr(prErr)) {
            useSeparateBotMemoryTables = false;
          } else {
            if (Array.isArray(chRows)) {
              const evMap = dailyEventsByStore.get(s.id) || new Map();
              const jMap = insideJokesByStore.get(s.id) || new Map();
              for (const r of chRows) {
                if (!r?.chat_id) continue;
                if (!chatHistoryByGroup.has(r.chat_id) && Array.isArray(r.messages) && r.messages.length > 0) {
                  chatHistoryByGroup.set(r.chat_id, r.messages.slice(-18));
                }
                if (!evMap.has(r.chat_id) && Array.isArray(r.daily_events) && r.daily_events.length > 0) {
                  evMap.set(r.chat_id, r.daily_events.slice(-10));
                }
                if (!jMap.has(r.chat_id) && Array.isArray(r.inside_jokes) && r.inside_jokes.length > 0) {
                  jMap.set(r.chat_id, r.inside_jokes.slice(-10));
                }
              }
              dailyEventsByStore.set(s.id, evMap);
              insideJokesByStore.set(s.id, jMap);
            }
            if (Array.isArray(prRows)) {
              const pMap = customerProfilesByStore.get(s.id) || new Map();
              for (const r of prRows) {
                if (r?.user_id && !pMap.has(r.user_id) && r.profile) pMap.set(r.user_id, r.profile);
              }
              customerProfilesByStore.set(s.id, pMap);
            }
          }
        } catch {}
      }
      // Fallback: also hydrate any missing keys from legacy `stores.settings`
      if (s.settings?.jeny_group_chats && typeof s.settings.jeny_group_chats === 'object') {
        for (const [cid, msgs] of Object.entries(s.settings.jeny_group_chats)) {
          if (!chatHistoryByGroup.has(cid) && Array.isArray(msgs)) {
            chatHistoryByGroup.set(cid, msgs.slice(-18));
          }
        }
      }
      if (s.settings?.jeny_customer_profiles && typeof s.settings.jeny_customer_profiles === 'object') {
        const pMap = customerProfilesByStore.get(s.id) || new Map();
        for (const [uid, prof] of Object.entries(s.settings.jeny_customer_profiles)) {
          if (!pMap.has(uid) && prof) pMap.set(uid, prof);
        }
        customerProfilesByStore.set(s.id, pMap);
      }
      if (s.settings?.jeny_daily_events && typeof s.settings.jeny_daily_events === 'object') {
        const evMap = dailyEventsByStore.get(s.id) || new Map();
        for (const [cid, evs] of Object.entries(s.settings.jeny_daily_events)) {
          if (!evMap.has(cid) && Array.isArray(evs)) evMap.set(cid, evs.slice(-10));
        }
        dailyEventsByStore.set(s.id, evMap);
      }
      if (s.settings?.jeny_inside_jokes && typeof s.settings.jeny_inside_jokes === 'object') {
        const jMap = insideJokesByStore.get(s.id) || new Map();
        for (const [cid, jks] of Object.entries(s.settings.jeny_inside_jokes)) {
          if (!jMap.has(cid) && Array.isArray(jks)) jMap.set(cid, jks.slice(-10));
        }
        insideJokesByStore.set(s.id, jMap);
      }
      if (Array.isArray(s.settings?.pending_admin_slip_notices) && s.settings.pending_admin_slip_notices.length > 0) {
        let botInst = null;
        for (const inst of activeBotInstances.values()) {
          if (inst.storeId === s.id || inst.isCentral) {
            botInst = inst.bot;
            if (inst.storeId === s.id) break;
          }
        }
        if (botInst) {
          for (const notice of s.settings.pending_admin_slip_notices) {
            if (!notice?.chat_id || !notice?.text) continue;
            const nKey = `${s.id}:${notice.created_at || ''}:${notice.chat_id}:${String(notice.text).slice(0, 80)}`;
            if (sentAdminSlipNoticeKeys.has(nKey)) continue;
            sentAdminSlipNoticeKeys.add(nKey);
            await botInst.sendMessage(notice.chat_id, notice.text, { parse_mode: 'Markdown' }).catch(() => {});
          }
          try {
            const { data: freshRow } = await supabase.from('stores').select('settings').eq('id', s.id).maybeSingle();
            const freshSettings = freshRow?.settings && typeof freshRow.settings === 'object' ? freshRow.settings : s.settings;
            await supabase
              .from('stores')
              .update({ settings: { ...freshSettings, pending_admin_slip_notices: [] }, updated_at: new Date().toISOString() })
              .eq('id', s.id);
          } catch (_) {}
        }
      }

      // Map explicit group IDs -> this storeId (strict isolation)
      if (cfg.allowedGroupIds) {
        String(cfg.allowedGroupIds)
          .split(/[\s,]+/)
          .map((x) => x.trim())
          .filter(Boolean)
          .forEach((gid) => {
            groupToStoreIdMap.set(gid, s.id);
          });
      }

      // Spin up a dedicated Telegram Bot instance if store configured its own token
      const storeToken = (cfg.telegramBotToken || '').trim();
      if (storeToken && storeToken !== defaultToken && cfg.enabled !== false && s.status !== 'SUSPENDED') {
        desiredDedicatedTokens.add(storeToken);
        if (!activeBotInstances.has(storeToken)) {
          attachBotInstance(storeToken, s.id, false);
        }
      }
    }

    // Stop bots whose token was removed or store disabled
    for (const [tok, entry] of activeBotInstances.entries()) {
      if (!entry.isCentral && !desiredDedicatedTokens.has(tok)) {
        await entry.bot.stopPolling().catch(() => {});
        activeBotInstances.delete(tok);
        console.log(`🛑 បានបិទ Dedicated Bot របស់ហាង [${entry.storeId}]`);
      }
    }
  } catch (err) {
    console.warn('⚠️ syncAllStoresFromSupabase failed:', err.message);
  }
}

// Boot central bot + multi-store sync loop + optional Bank Userbot Listener
attachBotInstance(defaultToken, null, true);
await syncAllStoresFromSupabase();
setInterval(syncAllStoresFromSupabase, 5 * 60 * 1000);

// 🧠 Memory Safety Guard: periodically prune long-lived in-memory Maps/Sets so worker RAM stays flat
setInterval(() => {
  try {
    if (sentAdminSlipNoticeKeys.size > 500) {
      const keep = Array.from(sentAdminSlipNoticeKeys).slice(-250);
      sentAdminSlipNoticeKeys.clear();
      keep.forEach((k) => sentAdminSlipNoticeKeys.add(k));
    }
    if (lastStoreSyncUpdatedAtMap.size > 200) {
      const keep = Array.from(lastStoreSyncUpdatedAtMap.entries()).slice(-100);
      lastStoreSyncUpdatedAtMap.clear();
      keep.forEach(([k, v]) => lastStoreSyncUpdatedAtMap.set(k, v));
    }
    for (const [cid, msgs] of chatHistoryByGroup.entries()) {
      if (Array.isArray(msgs) && msgs.length > 25) {
        chatHistoryByGroup.set(cid, msgs.slice(-18));
      }
    }
    if (chatHistoryByGroup.size > 40) {
      const dropKeys = Array.from(chatHistoryByGroup.keys()).slice(0, chatHistoryByGroup.size - 40);
      dropKeys.forEach((k) => chatHistoryByGroup.delete(k));
    }
    for (const pMap of customerProfilesByStore.values()) {
      if (pMap && pMap.size > 100) {
        const dropKeys = Array.from(pMap.keys()).slice(0, pMap.size - 80);
        dropKeys.forEach((k) => pMap.delete(k));
      }
    }
  } catch {}
}, 15 * 60 * 1000);

async function startBankUserbotListener() {
  const apiId = Number(process.env.TG_API_ID || 0);
  const apiHash = String(process.env.TG_API_HASH || '').trim();
  const userSession = String(process.env.TG_USER_SESSION || '').trim();
  if (!apiId || !apiHash || !userSession) {
    console.log('ℹ️ Bank Userbot Listener មិនទាន់បានកំណត់ទេ (រត់ node userbot-login.js ដើម្បីស្ដាប់ PayWay by ABA & Wing ១០០%)');
    return;
  }

  try {
    const client = new TelegramClient(new StringSession(userSession), apiId, apiHash, {
      connectionRetries: 5,
    });
    await client.connect();
    console.log('👁️ Bank Userbot Listener កំពុងស្ដាប់សារ PayWay by ABA / Wing / ACLEDA ដោយស្វ័យប្រវត្តិ!');

    const dispatchBankAlertText = async (rawText, msgDate, bankHint = '') => {
      if (!rawText) return;
      const isBankAlertText =
        /(?:paid by|received at|trx\.?\s*id|apv:|wingpay|aba pay|khqr)/i.test(rawText) &&
        /(?:soveasna\s*seng|seng\s*soveasna|\$\s*[\d,]+|៛\s*[\d,]+)/i.test(rawText);
      if (!isBankAlertText) return;

      // Strictly scope Userbot bank alerts to DEFAULT_STORE_ID (Mr. SNA's store) so they never leak to other stores
      const targetStoreId = DEFAULT_STORE_ID;
      const cfg = storeConfigsById.get(targetStoreId);
      if (!cfg || cfg.enabled === false) return;
      let botInst = null;
      for (const inst of activeBotInstances.values()) {
        if (inst.storeId === targetStoreId || inst.isCentral) {
          botInst = inst.bot;
          if (inst.storeId === targetStoreId) break;
        }
      }
      if (botInst) {
        await processIncomingBankNotification({ botInst, storeId: targetStoreId, text: rawText, msgDate, bankHint });
      }
    };

    // Backfill recent bank notifications from the last 24h on startup so earlier payments are matched immediately
    try {
      const dialogs = await client.getDialogs({ limit: 35 });
      let backfilled = 0;
      for (const d of dialogs) {
        const title = String(d.title || d.name || '');
        if (!/aba|wing|acleda|payway|bank|notif|លុយ|ទទួល/i.test(title)) continue;
        const msgs = await client.getMessages(d.entity, { limit: 40 });
        for (const m of msgs.reverse()) {
          const rawText = String(m?.message || '').trim();
          if (!rawText) continue;
          const msgDate = m.date ? new Date(m.date * 1000) : new Date();
          if (Date.now() - msgDate.getTime() > 48 * 3600 * 1000) continue;
          await dispatchBankAlertText(rawText, msgDate, title);
          backfilled++;
        }
      }
      if (backfilled > 0) console.log(`🔄 Backfilled ${backfilled} bank alert messages on startup`);
    } catch (_) {}

    client.addEventHandler(async (event) => {
      try {
        const msg = event?.message;
        const rawText = String(msg?.message || '').trim();
        const msgDate = msg?.date ? new Date(msg.date * 1000) : new Date();
        const chatObj = event?.chat || (await msg?.getChat?.().catch(() => null));
        const senderObj = await msg?.getSender?.().catch(() => null);
        const bankHint = `${chatObj?.title || ''} ${senderObj?.username || ''} ${senderObj?.firstName || ''}`.trim();
        await dispatchBankAlertText(rawText, msgDate, bankHint);
      } catch {}
    }, new NewMessage({}));

    // Auto-Cancel Pending Orders when the member deletes their original order message in a group
    client.addEventHandler(async (update) => {
      try {
        const cls = update?.className;
        if (cls !== 'UpdateDeleteChannelMessages' && cls !== 'UpdateDeleteMessages') return;
        const delIds = Array.isArray(update.messages) ? update.messages.map((x) => Number(x)).filter(Boolean) : [];
        if (delIds.length === 0) return;

        const db = loadOrders();
        const mapObj = db.orderByTgMsg && typeof db.orderByTgMsg === 'object' ? db.orderByTgMsg : {};
        const targetChannelChatId = cls === 'UpdateDeleteChannelMessages' && update.channelId
          ? `-100${String(update.channelId?.toString ? update.channelId.toString() : update.channelId)}`
          : null;

        let changed = false;
        for (const delId of delIds) {
          let foundKey = null;
          if (targetChannelChatId) {
            const k = `${targetChannelChatId}:${delId}`;
            if (mapObj[k]) foundKey = k;
          } else {
            foundKey = Object.keys(mapObj).find(
              (k) => k.endsWith(`:${delId}`) && !String(mapObj[k]?.chatId || '').startsWith('-100')
            );
          }
          if (!foundKey) continue;

          const info = mapObj[foundKey];
          delete mapObj[foundKey];
          changed = true;
          if (!info || (info.storeId || DEFAULT_STORE_ID) !== DEFAULT_STORE_ID) continue;

          // Verify order is still Pending before auto-cancelling
          let currentStatus = 'pending';
          if (supabase) {
            const { data: ordRow } = await supabase
              .from('orders')
              .select('status')
              .eq('order_id', info.orderId)
              .maybeSingle();
            if (ordRow?.status) currentStatus = String(ordRow.status).toLowerCase();
          } else {
            const loc = (db.orders || []).find((o) => o.orderId === info.orderId);
            if (loc?.status) currentStatus = String(loc.status).toLowerCase();
          }
          if (['completed', 'paid', 'delivered', 'cancelled'].includes(currentStatus)) continue;

          if (supabase) {
            try { await supabase.from('orders').update({ status: 'Cancelled' }).eq('order_id', info.orderId); } catch {}
          }
          const locIdx = (db.orders || []).findIndex((o) => o.orderId === info.orderId);
          if (locIdx >= 0) db.orders[locIdx].status = 'Cancelled';

          let stockMsg = '';
          const cfg = storeConfigsById.get(info.storeId || DEFAULT_STORE_ID);
          if (info.sku && cfg?.autoDeductStock !== false) {
            try {
              const prods = await fetchStoreProducts(info.storeId || DEFAULT_STORE_ID);
              const prod = prods.find((p) => p.sku && p.sku.toLowerCase() === String(info.sku).toLowerCase());
              if (prod) {
                const resStock = await restoreStockInSupabase({
                  storeId: info.storeId || DEFAULT_STORE_ID,
                  product: prod,
                  size: info.size,
                  color: info.color,
                  qty: info.qty || 1,
                });
                if (resStock?.ok) stockMsg = `\n📈 បានទាញស្តុកចូលហាងវិញរួចរាល់ (នៅសល់៖ ${resStock.remainingProductQty})`;
              }
            } catch (_) {}
          }

          let botInst = null;
          for (const inst of activeBotInstances.values()) {
            if (inst.storeId === (info.storeId || DEFAULT_STORE_ID) || inst.isCentral) {
              botInst = inst.bot;
              if (inst.storeId === (info.storeId || DEFAULT_STORE_ID)) break;
            }
          }
          if (botInst) {
            // Recalculate remaining today's group total after removing this cancelled order
            const todayKeyPP = toPhnomPenhDateKey(new Date());
            const remainGrp = (Array.isArray(db.orders) ? db.orders : []).filter(
              (o) =>
                (o.storeId || DEFAULT_STORE_ID) === (info.storeId || DEFAULT_STORE_ID) &&
                String(o.chatId) === String(info.chatId) &&
                String(o.status || 'Pending').toLowerCase() !== 'cancelled' &&
                toPhnomPenhDateKey(new Date(o.createdAt || o.created_at || o.timestamp || Date.now())) === todayKeyPP
            );
            const remainItems = remainGrp.reduce((s, o) => s + (Number(o.qty) || 1), 0);
            const remainAcc = [];
            for (const o of remainGrp) {
              if (Array.isArray(o.accessories)) remainAcc.push(...o.accessories);
            }
            const remainAccSuffix = formatAccessorySuffix(remainAcc);

            const cancelTxt =
              `❌ **កុម្ម៉ង់ #${info.orderNumber} ត្រូវបាន Return / Cancel**\n` +
              `(ភ្ញៀវ បានលុបការកុម្ម៉ង់ចេញវិញ)\n` +
              `📦 ម៉ូត៖ ${info.productName || 'ទំនិញ'}${stockMsg}\n` +
              `📉 ចំនួនសរុបនៅសល់៖ **${remainItems} ទំនិញ${remainAccSuffix}**`;
            console.log(`🗑️ Auto-cancelled deleted order ${info.orderId} (#${info.orderNumber}) in chat ${info.chatId}`);
            let edited = false;
            if (info.botMessageId) {
              try {
                await botInst.editMessageText(cancelTxt, {
                  chat_id: info.chatId,
                  message_id: info.botMessageId,
                  parse_mode: 'Markdown',
                });
                edited = true;
              } catch (_) {}
            }
            if (!edited) {
              await botInst.sendMessage(info.chatId, cancelTxt, { parse_mode: 'Markdown' }).catch(() => {});
            }
          }
        }
        if (changed) saveOrders(db);
      } catch {}
    });
  } catch (err) {
    console.warn('⚠️ Bank Userbot Listener failed to start:', err?.message || err);
  }
}

startBankUserbotListener().catch(() => {});
