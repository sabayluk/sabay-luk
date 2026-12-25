import { NextResponse } from 'next/server';
import { supabaseServerAdmin } from '../../../lib/supabaseServer';
import { getVerifiedSessionFromRequest, timingSafeEqualStr } from '../../../lib/serverAuth';
import { checkRateLimit, rateLimitResponse } from '../../../lib/rateLimit';
import {
  inferCountryCode,
  resolveCountryDetails,
  classifyTrafficSource,
  classifyDeviceInfo
} from '../../../lib/visitorAnalytics';

// In-memory ring buffer fallback per store when SQL table is not yet created
// Memory-capped: max 30 stores, max 300 events per store (prevents unbounded RAM growth)
const MAX_BUFFER_STORES = 30;
const MAX_BUFFER_EVENTS_PER_STORE = 300;
const globalStoreBuffer = globalThis.__sabayAnalyticsMemoryBuffer || (globalThis.__sabayAnalyticsMemoryBuffer = new Map());

function pushToMemoryBuffer(storeId, row) {
  if (!globalStoreBuffer.has(storeId) && globalStoreBuffer.size >= MAX_BUFFER_STORES) {
    const oldestKey = globalStoreBuffer.keys().next().value;
    if (oldestKey !== undefined) globalStoreBuffer.delete(oldestKey);
  }
  const list = globalStoreBuffer.get(storeId) || [];
  list.unshift({ ...row, id: Date.now() + Math.random() });
  if (list.length > MAX_BUFFER_EVENTS_PER_STORE) list.length = MAX_BUFFER_EVENTS_PER_STORE;
  globalStoreBuffer.set(storeId, list);
}

function isAuthorizedForStoreAnalytics(request, targetStoreId) {
  const adminSecretHeader = (request.headers.get('x-admin-secret') || '').trim();
  const envAdminSecret = (process.env.ADMIN_SECRET || '').trim();
  if (envAdminSecret && adminSecretHeader && timingSafeEqualStr(adminSecretHeader, envAdminSecret)) {
    return { ok: true };
  }
  const session = getVerifiedSessionFromRequest(request);
  if (!session) {
    return { ok: false, status: 401, message: '🔒 សូមចូលគណនី Admin ជាមុនសិន (Authentication Required)' };
  }
  if (session.isMaster || !targetStoreId || session.storeId === targetStoreId) {
    return { ok: true };
  }
  return { ok: false, status: 403, message: '⛔ អ្នកមិនមានសិទ្ធិមើលស្ថិតិអ្នកចូលមើលរបស់ហាងផ្សេងទេ!' };
}

/**
 * 📊 POST /api/analytics
 * កត់ត្រាសកម្មភាពអ្នកចូលមើលមុខហាង (Storefront Visitor Tracking)
 */
export async function POST(request) {
  try {
    const rl = checkRateLimit(request, { key: 'analytics_post', limit: 120, windowMs: 60_000 });
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

    const body = await request.json().catch(() => ({}));
    const storeId = String(body.storeId || 'store_default_sabayluk').trim().slice(0, 100);
    const visitorId = String(body.visitorId || '').trim().slice(0, 80);
    const sessionId = String(body.sessionId || visitorId || 'sess').trim().slice(0, 80);
    if (!storeId || !visitorId) {
      return NextResponse.json({ success: false, message: 'Missing storeId or visitorId' }, { status: 400 });
    }

    const userAgent = request.headers.get('user-agent') || '';
    // Skip automated monitoring/bot crawlers so visitor count stays accurate
    if (/bot|crawl|spider|slurp|headlesschrome|lighthouse|pingdom/i.test(userAgent) && !body.allowTest) {
      return NextResponse.json({ success: true, ignoredBot: true });
    }

    const headerCountry =
      request.headers.get('x-vercel-ip-country') ||
      request.headers.get('cf-ipcountry') ||
      request.headers.get('x-country-code') ||
      '';
    const cityHeader = request.headers.get('x-vercel-ip-city') || '';
    let decodedCity = '';
    try {
      decodedCity = cityHeader ? decodeURIComponent(cityHeader).slice(0, 80) : '';
    } catch (_) {
      decodedCity = String(cityHeader).slice(0, 80);
    }

    const acceptLang = request.headers.get('accept-language') || '';
    const language = String(body.language || acceptLang.split(',')[0] || 'km').trim().slice(0, 20);
    const countryCode = inferCountryCode({
      headerCountry,
      language,
      timezone: body.timezone
    });
    const { countryName, nationalityLabel } = resolveCountryDetails(countryCode, language);

    const trafficSource = classifyTrafficSource({
      utmSource: body.utmSource,
      referrerUrl: body.referrerUrl,
      userAgent,
      isTelegramMiniApp: Boolean(body.isTelegramMiniApp),
      tgStartParam: body.tgStartParam
    });

    const { deviceType, osName, browserName } = classifyDeviceInfo(userAgent, Boolean(body.isTelegramMiniApp));

    const allowedEvents = new Set([
      'page_view',
      'product_view',
      'category_click',
      'search',
      'add_to_cart',
      'buy_now',
      'checkout_start',
      'order_complete',
      'share_click',
      'telegram_click',
      'banner_click'
    ]);
    const eventType = allowedEvents.has(body.eventType) ? body.eventType : 'page_view';

    const row = {
      store_id: storeId,
      store_slug: String(body.storeSlug || '').trim().slice(0, 80),
      visitor_id: visitorId,
      session_id: sessionId,
      event_type: eventType,
      product_id: String(body.productId || '').trim().slice(0, 80),
      product_name: String(body.productName || '').trim().slice(0, 140),
      product_image: String(body.productImage || '').trim().slice(0, 300),
      product_price: Number(body.productPrice || 0) || 0,
      category_name: String(body.categoryName || '').trim().slice(0, 80),
      search_query: String(body.searchQuery || '').trim().slice(0, 100),
      click_label: String(body.clickLabel || '').trim().slice(0, 140),
      traffic_source: trafficSource,
      referrer_url: String(body.referrerUrl || '').trim().slice(0, 250),
      utm_source: String(body.utmSource || '').trim().slice(0, 80),
      utm_medium: String(body.utmMedium || '').trim().slice(0, 80),
      utm_campaign: String(body.utmCampaign || '').trim().slice(0, 80),
      country_code: countryCode,
      country_name: countryName,
      city: decodedCity,
      language,
      nationality_label: nationalityLabel,
      device_type: deviceType,
      os_name: osName,
      browser_name: browserName,
      page_path: String(body.pagePath || '/').trim().slice(0, 200),
      created_at: new Date().toISOString()
    };

    const { error } = await supabaseServerAdmin
      .from('store_visitor_events')
      .insert([row]);

    if (error) {
      pushToMemoryBuffer(storeId, row);
      return NextResponse.json({
        success: true,
        buffered: true,
        needsMigration: /does not exist|relation|schema cache|could not find|PGRST205/i.test(`${error.message || ''} ${error.code || ''}`)
      });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

/**
 * 📊 GET /api/analytics?storeId=...&range=today|7d|30d|all&date=YYYY-MM-DD
 * ទាញយករបាយការណ៍វិភាគអ្នកចូលមើលហាង (Strictly isolated per store + Authenticated Admin!)
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const storeId = (searchParams.get('storeId') || 'store_default_sabayluk').trim();
    const range = (searchParams.get('range') || '7d').trim();
    const specificDate = (searchParams.get('date') || '').trim();

    const authCheck = isAuthorizedForStoreAnalytics(request, storeId);
    if (!authCheck.ok) {
      return NextResponse.json({ success: false, authRequired: true, message: authCheck.message }, { status: authCheck.status });
    }

    // Use Cambodia timezone (+07:00) boundaries for daily stats accuracy
    const now = new Date();
    const khOffsetMs = 7 * 60 * 60 * 1000;
    const khNow = new Date(now.getTime() + khOffsetMs);
    const todayStr = khNow.toISOString().slice(0, 10);

    let sinceIso = null;
    let untilIso = null;
    let chartDays = 7;

    if (specificDate && /^\d{4}-\d{2}-\d{2}$/.test(specificDate)) {
      sinceIso = new Date(`${specificDate}T00:00:00+07:00`).toISOString();
      untilIso = new Date(`${specificDate}T23:59:59.999+07:00`).toISOString();
      chartDays = 1;
    } else if (range === 'today') {
      sinceIso = new Date(`${todayStr}T00:00:00+07:00`).toISOString();
      chartDays = 1;
    } else if (range === '7d') {
      const start = new Date(khNow.getTime() - 6 * 24 * 60 * 60 * 1000);
      sinceIso = new Date(`${start.toISOString().slice(0, 10)}T00:00:00+07:00`).toISOString();
      chartDays = 7;
    } else if (range === '30d') {
      const start = new Date(khNow.getTime() - 29 * 24 * 60 * 60 * 1000);
      sinceIso = new Date(`${start.toISOString().slice(0, 10)}T00:00:00+07:00`).toISOString();
      chartDays = 30;
    } else {
      chartDays = 30;
    }

    let query = supabaseServerAdmin
      .from('store_visitor_events')
      .select('id, visitor_id, event_type, product_id, product_name, product_image, product_price, category_name, search_query, click_label, country_code, country_name, nationality_label, city, traffic_source, device_type, os_name, browser_name, created_at')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(2000);

    if (sinceIso) query = query.gte('created_at', sinceIso);
    if (untilIso) query = query.lte('created_at', untilIso);

    const { data, error } = await query;

    let needsMigration = false;
    let events = [];
    if (error) {
      needsMigration = /does not exist|relation|schema cache|could not find|PGRST205/i.test(`${error.message || ''} ${error.code || ''}`);
      const memEvents = globalStoreBuffer.get(storeId) || [];
      events = memEvents.filter(ev => {
        if (sinceIso && ev.created_at < sinceIso) return false;
        if (untilIso && ev.created_at > untilIso) return false;
        return true;
      });
    } else {
      events = Array.isArray(data) ? data : [];
    }

    // Aggregate Metrics
    const todayStartIso = new Date(`${todayStr}T00:00:00+07:00`).toISOString();
    const todayUniqueVisitors = new Set();
    let todayViews = 0;

    const rangeUniqueVisitors = new Set();
    let totalViewsRange = 0;
    let totalClicksRange = 0;
    let productViewsRange = 0;
    let addToCartRange = 0;
    let checkoutStartRange = 0;
    let ordersCompletedRange = 0;

    const dailyMap = new Map();
    const hourlyArr = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      visitorsSet: new Set(),
      views: 0,
      clicks: 0
    }));

    const productMap = new Map();
    const clickActionMap = new Map();
    const searchMap = new Map();
    const countryMap = new Map();
    const sourceMap = new Map();
    const deviceMap = new Map();
    const osMap = new Map();
    const browserMap = new Map();

    const CLICK_EVENT_TYPES = new Set([
      'product_view',
      'category_click',
      'search',
      'add_to_cart',
      'buy_now',
      'checkout_start',
      'share_click',
      'telegram_click',
      'banner_click'
    ]);

    for (const ev of events) {
      const evIso = ev.created_at || new Date().toISOString();
      const evKhDate = new Date(new Date(evIso).getTime() + khOffsetMs);
      const evDayStr = evKhDate.toISOString().slice(0, 10);
      const evHour = evKhDate.getUTCHours();

      rangeUniqueVisitors.add(ev.visitor_id);

      if (evIso >= todayStartIso) {
        todayUniqueVisitors.add(ev.visitor_id);
        if (ev.event_type === 'page_view') todayViews += 1;
        if (hourlyArr[evHour]) {
          hourlyArr[evHour].visitorsSet.add(ev.visitor_id);
          if (ev.event_type === 'page_view') hourlyArr[evHour].views += 1;
          else hourlyArr[evHour].clicks += 1;
        }
      }

      if (ev.event_type === 'page_view') totalViewsRange += 1;
      if (CLICK_EVENT_TYPES.has(ev.event_type)) totalClicksRange += 1;
      if (ev.event_type === 'product_view') productViewsRange += 1;
      if (ev.event_type === 'add_to_cart' || ev.event_type === 'buy_now') addToCartRange += 1;
      if (ev.event_type === 'checkout_start') checkoutStartRange += 1;
      if (ev.event_type === 'order_complete') ordersCompletedRange += 1;

      // Daily series bucket
      if (!dailyMap.has(evDayStr)) {
        dailyMap.set(evDayStr, {
          date: evDayStr,
          visitorsSet: new Set(),
          pageViews: 0,
          productViews: 0,
          clicks: 0
        });
      }
      const dBucket = dailyMap.get(evDayStr);
      dBucket.visitorsSet.add(ev.visitor_id);
      if (ev.event_type === 'page_view') dBucket.pageViews += 1;
      if (ev.event_type === 'product_view') dBucket.productViews += 1;
      if (CLICK_EVENT_TYPES.has(ev.event_type)) dBucket.clicks += 1;

      // Top Products (viewed / carted)
      if (ev.product_id || ev.product_name) {
        const pKey = ev.product_id || ev.product_name;
        if (!productMap.has(pKey)) {
          productMap.set(pKey, {
            productId: ev.product_id || pKey,
            productName: ev.product_name || 'ទំនិញ',
            productImage: ev.product_image || '',
            productPrice: Number(ev.product_price || 0) || 0,
            views: 0,
            addToCarts: 0,
            buyNows: 0,
            uniqueViewers: new Set()
          });
        }
        const pBucket = productMap.get(pKey);
        if (!pBucket.productImage && ev.product_image) pBucket.productImage = ev.product_image;
        if (ev.event_type === 'product_view') {
          pBucket.views += 1;
          pBucket.uniqueViewers.add(ev.visitor_id);
        } else if (ev.event_type === 'add_to_cart') {
          pBucket.addToCarts += 1;
        } else if (ev.event_type === 'buy_now') {
          pBucket.buyNows += 1;
        }
      }

      // Click Actions breakdown
      if (ev.event_type !== 'page_view') {
        const cKey = `${ev.event_type}:${ev.click_label || ev.category_name || ev.product_name || ev.event_type}`;
        if (!clickActionMap.has(cKey)) {
          clickActionMap.set(cKey, {
            eventType: ev.event_type,
            label: ev.click_label || ev.category_name || ev.product_name || ev.event_type,
            count: 0,
            visitorsSet: new Set()
          });
        }
        const cB = clickActionMap.get(cKey);
        cB.count += 1;
        cB.visitorsSet.add(ev.visitor_id);
      }

      // Search Queries
      if (ev.event_type === 'search' && ev.search_query) {
        const sq = ev.search_query.trim().toLowerCase();
        searchMap.set(sq, (searchMap.get(sq) || 0) + 1);
      }

      // Country / Nationality (count unique visitors + total events)
      const cCode = ev.country_code || 'KH';
      if (!countryMap.has(cCode)) {
        countryMap.set(cCode, {
          countryCode: cCode,
          countryName: ev.country_name || cCode,
          nationalityLabel: ev.nationality_label || ev.country_name || cCode,
          visitorsSet: new Set(),
          events: 0
        });
      }
      countryMap.get(cCode).visitorsSet.add(ev.visitor_id);
      countryMap.get(cCode).events += 1;

      // Traffic Source (Facebook, Telegram, TikTok, Google, Direct...)
      const src = ev.traffic_source || 'Direct';
      if (!sourceMap.has(src)) {
        sourceMap.set(src, { source: src, visitorsSet: new Set(), events: 0 });
      }
      sourceMap.get(src).visitorsSet.add(ev.visitor_id);
      sourceMap.get(src).events += 1;

      // Device / OS / Browser
      const dev = ev.device_type || 'Mobile';
      if (!deviceMap.has(dev)) deviceMap.set(dev, new Set());
      deviceMap.get(dev).add(ev.visitor_id);

      const os = ev.os_name || 'Other';
      if (!osMap.has(os)) osMap.set(os, new Set());
      osMap.get(os).add(ev.visitor_id);

      const br = ev.browser_name || 'Browser';
      if (!browserMap.has(br)) browserMap.set(br, new Set());
      browserMap.get(br).add(ev.visitor_id);
    }

    // Build continuous daily chart timeline
    const dailySeries = [];
    const anchorDate = specificDate ? new Date(`${specificDate}T12:00:00Z`) : new Date(khNow.toISOString().slice(0, 10) + 'T12:00:00Z');
    for (let i = chartDays - 1; i >= 0; i--) {
      const d = new Date(anchorDate.getTime() - i * 24 * 60 * 60 * 1000);
      const dStr = d.toISOString().slice(0, 10);
      const bucket = dailyMap.get(dStr);
      dailySeries.push({
        date: dStr,
        label: dStr.slice(5), // MM-DD
        uniqueVisitors: bucket ? bucket.visitorsSet.size : 0,
        pageViews: bucket ? bucket.pageViews : 0,
        productViews: bucket ? bucket.productViews : 0,
        clicks: bucket ? bucket.clicks : 0
      });
    }

    const totalUniqueCount = Math.max(rangeUniqueVisitors.size, 1);

    const topCountries = Array.from(countryMap.values())
      .map(c => ({
        countryCode: c.countryCode,
        countryName: c.countryName,
        nationalityLabel: c.nationalityLabel,
        visitors: c.visitorsSet.size,
        events: c.events,
        percentage: Math.round((c.visitorsSet.size / totalUniqueCount) * 100)
      }))
      .sort((a, b) => b.visitors - a.visitors);

    const topSources = Array.from(sourceMap.values())
      .map(s => ({
        source: s.source,
        visitors: s.visitorsSet.size,
        events: s.events,
        percentage: Math.round((s.visitorsSet.size / totalUniqueCount) * 100)
      }))
      .sort((a, b) => b.visitors - a.visitors);

    const topProducts = Array.from(productMap.values())
      .map(p => ({
        productId: p.productId,
        productName: p.productName,
        productImage: p.productImage,
        productPrice: p.productPrice,
        views: p.views,
        uniqueViewers: p.uniqueViewers.size,
        addToCarts: p.addToCarts,
        buyNows: p.buyNows
      }))
      .sort((a, b) => (b.views + b.addToCarts * 2) - (a.views + a.addToCarts * 2))
      .slice(0, 20);

    const topClicks = Array.from(clickActionMap.values())
      .map(c => ({
        eventType: c.eventType,
        label: c.label,
        count: c.count,
        uniqueVisitors: c.visitorsSet.size
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);

    const topSearches = Array.from(searchMap.entries())
      .map(([queryText, count]) => ({ query: queryText, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    const topDevices = Array.from(deviceMap.entries())
      .map(([device, set]) => ({
        name: device,
        visitors: set.size,
        percentage: Math.round((set.size / totalUniqueCount) * 100)
      }))
      .sort((a, b) => b.visitors - a.visitors);

    const topOS = Array.from(osMap.entries())
      .map(([os, set]) => ({
        name: os,
        visitors: set.size,
        percentage: Math.round((set.size / totalUniqueCount) * 100)
      }))
      .sort((a, b) => b.visitors - a.visitors);

    const topBrowsers = Array.from(browserMap.entries())
      .map(([browser, set]) => ({
        name: browser,
        visitors: set.size,
        percentage: Math.round((set.size / totalUniqueCount) * 100)
      }))
      .sort((a, b) => b.visitors - a.visitors);

    const recentActivity = events.slice(0, 50).map(ev => ({
      id: ev.id,
      visitorShort: String(ev.visitor_id || '').slice(0, 8),
      eventType: ev.event_type,
      clickLabel: ev.click_label || ev.product_name || ev.category_name || ev.search_query || ev.event_type,
      productName: ev.product_name || '',
      productImage: ev.product_image || '',
      searchQuery: ev.search_query || '',
      countryCode: ev.country_code || 'KH',
      countryName: ev.country_name || '🇰🇭 កម្ពុជា',
      nationalityLabel: ev.nationality_label || '🇰🇭 ជនជាតិខ្មែរ',
      city: ev.city || '',
      trafficSource: ev.traffic_source || 'Direct',
      deviceType: ev.device_type || 'Mobile',
      osName: ev.os_name || '',
      browserName: ev.browser_name || '',
      createdAt: ev.created_at
    }));

    return NextResponse.json({
      success: true,
      storeId,
      needsMigration,
      todayDate: todayStr,
      summary: {
        uniqueVisitorsToday: todayUniqueVisitors.size,
        totalViewsToday: todayViews,
        uniqueVisitorsRange: rangeUniqueVisitors.size,
        totalViewsRange,
        totalClicksRange,
        productViewsRange,
        addToCartRange,
        checkoutStartRange,
        ordersCompletedRange,
        conversionRate: rangeUniqueVisitors.size > 0
          ? Number((((ordersCompletedRange || checkoutStartRange) / rangeUniqueVisitors.size) * 100).toFixed(1))
          : 0
      },
      dailySeries,
      hourlySeries: hourlyArr.map(h => ({
        hour: h.hour,
        label: h.label,
        uniqueVisitors: h.visitorsSet.size,
        views: h.views,
        clicks: h.clicks
      })),
      topProducts,
      topClicks,
      topSearches,
      topCountries,
      topSources,
      topDevices,
      topOS,
      topBrowsers,
      recentActivity
    });
  } catch (err) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
