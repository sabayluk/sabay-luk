// 📊 Shared Storefront Visitor Analytics Helpers (Client & Server Safe)

const COUNTRY_META = {
  KH: { flag: '🇰🇭', name: 'កម្ពុជា (Cambodia)', nationality: 'ជនជាតិខ្មែរ / Cambodia' },
  TH: { flag: '🇹🇭', name: 'ថៃ (Thailand)', nationality: 'ជនជាតិថៃ / Thai' },
  VN: { flag: '🇻🇳', name: 'វៀតណាម (Vietnam)', nationality: 'ជនជាតិវៀតណាម / Vietnamese' },
  LA: { flag: '🇱🇦', name: 'ឡាវ (Laos)', nationality: 'ជនជាតិឡាវ / Lao' },
  CN: { flag: '🇨🇳', name: 'ចិន (China)', nationality: 'ជនជាតិចិន / Chinese' },
  TW: { flag: '🇹🇼', name: 'តៃវ៉ាន់ (Taiwan)', nationality: 'តៃវ៉ាន់ / Taiwanese' },
  HK: { flag: '🇭🇰', name: 'ហុងកុង (Hong Kong)', nationality: 'ហុងកុង / Hong Kong' },
  JP: { flag: '🇯🇵', name: 'ជប៉ុន (Japan)', nationality: 'ជនជាតិជប៉ុន / Japanese' },
  KR: { flag: '🇰🇷', name: 'កូរ៉េខាងត្បូង (South Korea)', nationality: 'ជនជាតិកូរ៉េ / Korean' },
  US: { flag: '🇺🇸', name: 'សហរដ្ឋអាមេរិក (USA)', nationality: 'អាមេរិក / American' },
  GB: { flag: '🇬🇧', name: 'អង់គ្លេស (UK)', nationality: 'អង់គ្លេស / British' },
  AU: { flag: '🇦🇺', name: 'អូស្ត្រាលី (Australia)', nationality: 'អូស្ត្រាលី / Australian' },
  CA: { flag: '🇨🇦', name: 'កាណាដា (Canada)', nationality: 'កាណាដា / Canadian' },
  FR: { flag: '🇫🇷', name: 'បារាំង (France)', nationality: 'បារាំង / French' },
  DE: { flag: '🇩🇪', name: 'អាល្លឺម៉ង់ (Germany)', nationality: 'អាល្លឺម៉ង់ / German' },
  SG: { flag: '🇸🇬', name: 'សិង្ហបុរី (Singapore)', nationality: 'សិង្ហបុរី / Singaporean' },
  MY: { flag: '🇲🇾', name: 'ម៉ាឡេស៊ី (Malaysia)', nationality: 'ម៉ាឡេស៊ី / Malaysian' },
  ID: { flag: '🇮🇩', name: 'ឥណ្ឌូនេស៊ី (Indonesia)', nationality: 'ឥណ្ឌូនេស៊ី / Indonesian' },
  PH: { flag: '🇵🇭', name: 'ហ្វីលីពីន (Philippines)', nationality: 'ហ្វីលីពីន / Filipino' },
  IN: { flag: '🇮🇳', name: 'ឥណ្ឌា (India)', nationality: 'ឥណ្ឌា / Indian' },
  MM: { flag: '🇲🇲', name: 'មីយ៉ាន់ម៉ា (Myanmar)', nationality: 'មីយ៉ាន់ម៉ា / Burmese' },
  RU: { flag: '🇷🇺', name: 'រុស្ស៊ី (Russia)', nationality: 'រុស្ស៊ី / Russian' },
  NZ: { flag: '🇳🇿', name: 'នូវែលសេឡង់ (New Zealand)', nationality: 'នូវែលសេឡង់ / Kiwi' }
};

export function inferCountryCode({ headerCountry, language, timezone }) {
  const cleanHeader = String(headerCountry || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(cleanHeader) && cleanHeader !== 'XX' && cleanHeader !== 'T1') {
    return cleanHeader;
  }

  const tz = String(timezone || '').toLowerCase();
  if (tz.includes('phnom_penh')) return 'KH';
  if (tz.includes('bangkok')) return 'TH';
  if (tz.includes('ho_chi_minh') || tz.includes('saigon')) return 'VN';
  if (tz.includes('vientiane')) return 'LA';
  if (tz.includes('singapore')) return 'SG';
  if (tz.includes('kuala_lumpur')) return 'MY';
  if (tz.includes('shanghai') || tz.includes('beijing')) return 'CN';
  if (tz.includes('tokyo')) return 'JP';
  if (tz.includes('seoul')) return 'KR';

  const lang = String(language || '').toLowerCase();
  if (lang.startsWith('km')) return 'KH';
  if (lang.startsWith('th')) return 'TH';
  if (lang.startsWith('vi')) return 'VN';
  if (lang.startsWith('lo')) return 'LA';
  if (lang.startsWith('zh-tw')) return 'TW';
  if (lang.startsWith('zh-hk')) return 'HK';
  if (lang.startsWith('zh')) return 'CN';
  if (lang.startsWith('ja')) return 'JP';
  if (lang.startsWith('ko')) return 'KR';
  if (lang.startsWith('fr')) return 'FR';
  if (lang.startsWith('de')) return 'DE';
  if (lang.startsWith('ms')) return 'MY';
  if (lang.startsWith('id')) return 'ID';
  if (lang.startsWith('ru')) return 'RU';
  if (lang.startsWith('en-gb')) return 'GB';
  if (lang.startsWith('en-au')) return 'AU';
  if (lang.startsWith('en-ca')) return 'CA';
  if (lang.startsWith('en-us')) return 'US';
  return 'KH';
}

export function resolveCountryDetails(countryCode, language = 'km') {
  const code = String(countryCode || 'KH').trim().toUpperCase();
  const known = COUNTRY_META[code];
  if (known) {
    return {
      countryCode: code,
      countryName: `${known.flag} ${known.name}`,
      nationalityLabel: `${known.flag} ${known.nationality}`
    };
  }
  let regionName = code;
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'region' });
    regionName = dn.of(code) || code;
  } catch (_) {}
  const langTag = String(language || '').split('-')[0].toUpperCase();
  return {
    countryCode: code,
    countryName: `🌐 ${regionName} (${code})`,
    nationalityLabel: `🌐 ${regionName}${langTag ? ` (${langTag})` : ''}`
  };
}

export function classifyTrafficSource({ utmSource, referrerUrl, userAgent, isTelegramMiniApp, tgStartParam }) {
  const utm = String(utmSource || '').trim().toLowerCase();
  const ref = String(referrerUrl || '').trim().toLowerCase();
  const ua = String(userAgent || '').toLowerCase();

  if (isTelegramMiniApp || tgStartParam || utm.includes('telegram') || utm === 'tg' || ref.includes('t.me') || ref.includes('telegram.') || ua.includes('telegram')) {
    return isTelegramMiniApp || tgStartParam ? 'Telegram Mini App' : 'Telegram';
  }
  if (utm.includes('facebook') || utm === 'fb' || ref.includes('facebook.com') || ref.includes('fb.com') || ref.includes('fbsbx.') || ua.includes('fban') || ua.includes('fbav') || ua.includes('fb_iab')) {
    return 'Facebook';
  }
  if (utm.includes('tiktok') || utm === 'tt' || ref.includes('tiktok.com') || ua.includes('tiktok') || ua.includes('bytedancewebview') || ua.includes('musical_ly')) {
    return 'TikTok';
  }
  if (utm.includes('instagram') || utm === 'ig' || ref.includes('instagram.com') || ua.includes('instagram')) {
    return 'Instagram';
  }
  if (utm.includes('google') || ref.includes('google.')) {
    return 'Google';
  }
  if (utm.includes('youtube') || utm === 'yt' || ref.includes('youtube.com') || ref.includes('youtu.be')) {
    return 'YouTube';
  }
  if (utm.includes('line') || ref.includes('line.me') || ua.includes('line/')) {
    return 'LINE';
  }
  if (utm.includes('zalo') || ref.includes('zalo.me') || ua.includes('zalo')) {
    return 'Zalo';
  }
  if (utm) {
    return utm.charAt(0).toUpperCase() + utm.slice(1, 30);
  }
  if (ref && !ref.includes('sabayluk') && !ref.includes('localhost') && !ref.includes('127.0.0.1')) {
    try {
      const host = new URL(referrerUrl).hostname.replace(/^www\./, '');
      return host || 'Other Web';
    } catch (_) {
      return 'Other Web';
    }
  }
  return 'Direct';
}

export function classifyDeviceInfo(userAgent = '', isTelegramMiniApp = false) {
  const ua = String(userAgent || '').toLowerCase();
  let deviceType = 'Desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(ua)) {
    deviceType = 'Tablet';
  } else if (/mobile|iphone|ipod|android|blackberry|iemobile|kindle|opera mini/i.test(ua)) {
    deviceType = 'Mobile';
  }

  let osName = 'Unknown OS';
  if (/iphone|ipad|ipod/i.test(ua)) osName = 'iOS';
  else if (/android/i.test(ua)) osName = 'Android';
  else if (/windows/i.test(ua)) osName = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) osName = 'macOS';
  else if (/linux/i.test(ua)) osName = 'Linux';

  let browserName = 'Web Browser';
  if (isTelegramMiniApp || ua.includes('telegram')) browserName = 'Telegram WebView';
  else if (ua.includes('fban') || ua.includes('fbav') || ua.includes('fb_iab')) browserName = 'Facebook Browser';
  else if (ua.includes('tiktok') || ua.includes('bytedancewebview')) browserName = 'TikTok Browser';
  else if (ua.includes('instagram')) browserName = 'Instagram Browser';
  else if (ua.includes('edg/')) browserName = 'Edge';
  else if (ua.includes('chrome/') && !ua.includes('edg/')) browserName = 'Chrome';
  else if (ua.includes('safari/') && !ua.includes('chrome/')) browserName = 'Safari';
  else if (ua.includes('firefox/')) browserName = 'Firefox';

  return { deviceType, osName, browserName };
}

export const ANALYTICS_MIGRATION_SQL = `CREATE TABLE IF NOT EXISTS public.store_visitor_events (
  id BIGSERIAL PRIMARY KEY,
  store_id TEXT NOT NULL,
  store_slug TEXT DEFAULT '',
  visitor_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'page_view',
  product_id TEXT DEFAULT '',
  product_name TEXT DEFAULT '',
  product_image TEXT DEFAULT '',
  product_price NUMERIC DEFAULT 0,
  category_name TEXT DEFAULT '',
  search_query TEXT DEFAULT '',
  click_label TEXT DEFAULT '',
  traffic_source TEXT DEFAULT 'Direct',
  referrer_url TEXT DEFAULT '',
  utm_source TEXT DEFAULT '',
  utm_medium TEXT DEFAULT '',
  utm_campaign TEXT DEFAULT '',
  country_code TEXT DEFAULT 'KH',
  country_name TEXT DEFAULT 'កម្ពុជា (Cambodia)',
  city TEXT DEFAULT '',
  language TEXT DEFAULT 'km',
  nationality_label TEXT DEFAULT '🇰🇭 កម្ពុជា (ខ្មែរ)',
  device_type TEXT DEFAULT 'Mobile',
  os_name TEXT DEFAULT '',
  browser_name TEXT DEFAULT '',
  page_path TEXT DEFAULT '/',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_store_visitor_events_store_time ON public.store_visitor_events (store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_store_visitor_events_store_type_time ON public.store_visitor_events (store_id, event_type, created_at DESC);
ALTER TABLE public.store_visitor_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public track storefront events" ON public.store_visitor_events;
DROP POLICY IF EXISTS "Public read store events" ON public.store_visitor_events;
CREATE POLICY "Public track storefront events" ON public.store_visitor_events FOR INSERT WITH CHECK (true);
CREATE POLICY "Public read store events" ON public.store_visitor_events FOR SELECT USING (true);`;

function getOrCreateClientVisitorId() {
  if (typeof window === 'undefined') return 'server';
  try {
    let vid = localStorage.getItem('sabay_visitor_uid');
    if (!vid) {
      vid = `V-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
      localStorage.setItem('sabay_visitor_uid', vid);
    }
    return vid;
  } catch (_) {
    return `V-${Date.now().toString(36)}`;
  }
}

function getOrCreateClientSessionId() {
  if (typeof window === 'undefined') return 'sess';
  try {
    let sid = sessionStorage.getItem('sabay_visit_sid');
    if (!sid) {
      sid = `S-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('sabay_visit_sid', sid);
    }
    return sid;
  } catch (_) {
    return `S-${Date.now().toString(36)}`;
  }
}

export function trackStorefrontEvent(payload = {}) {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    const tgWebApp = window.Telegram?.WebApp;
    const isTelegramMiniApp = Boolean(tgWebApp?.initData || tgWebApp?.initDataUnsafe?.user);
    const tgStartParam = tgWebApp?.initDataUnsafe?.start_param || '';

    // Persist first-touch UTM / referrer in sessionStorage so deeper clicks keep attribution!
    let savedAttribution = {};
    try {
      const rawAttr = sessionStorage.getItem('sabay_visit_attribution');
      if (rawAttr) savedAttribution = JSON.parse(rawAttr) || {};
      if (!rawAttr || params.get('utm_source') || document.referrer) {
        const nextAttr = {
          utmSource: params.get('utm_source') || savedAttribution.utmSource || '',
          utmMedium: params.get('utm_medium') || savedAttribution.utmMedium || '',
          utmCampaign: params.get('utm_campaign') || savedAttribution.utmCampaign || '',
          referrerUrl: document.referrer || savedAttribution.referrerUrl || ''
        };
        savedAttribution = nextAttr;
        sessionStorage.setItem('sabay_visit_attribution', JSON.stringify(nextAttr));
      }
    } catch (_) {}

    let timezone = '';
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (_) {}

    const body = JSON.stringify({
      storeId: payload.storeId || 'store_default_sabayluk',
      storeSlug: payload.storeSlug || '',
      visitorId: getOrCreateClientVisitorId(),
      sessionId: getOrCreateClientSessionId(),
      eventType: payload.eventType || 'page_view',
      productId: payload.productId ? String(payload.productId) : '',
      productName: payload.productName ? String(payload.productName).slice(0, 140) : '',
      productImage: payload.productImage ? String(payload.productImage).slice(0, 300) : '',
      productPrice: Number(payload.productPrice || 0) || 0,
      categoryName: payload.categoryName ? String(payload.categoryName).slice(0, 80) : '',
      searchQuery: payload.searchQuery ? String(payload.searchQuery).slice(0, 100) : '',
      clickLabel: payload.clickLabel ? String(payload.clickLabel).slice(0, 140) : '',
      referrerUrl: savedAttribution.referrerUrl || document.referrer || '',
      utmSource: savedAttribution.utmSource || params.get('utm_source') || '',
      utmMedium: savedAttribution.utmMedium || params.get('utm_medium') || '',
      utmCampaign: savedAttribution.utmCampaign || params.get('utm_campaign') || '',
      language: navigator.language || 'km',
      timezone,
      isTelegramMiniApp,
      tgStartParam: tgStartParam ? String(tgStartParam).slice(0, 80) : '',
      pagePath: `${window.location.pathname}${window.location.search}`.slice(0, 200)
    });

    if (navigator.sendBeacon && (payload.eventType === 'order_complete' || payload.useBeacon)) {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/analytics', blob);
    } else {
      fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true
      }).catch(() => {});
    }
  } catch (_) {}
}
