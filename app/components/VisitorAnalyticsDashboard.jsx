'use client';
import { useState, useEffect, useCallback } from 'react';
import { ANALYTICS_MIGRATION_SQL } from '../../lib/visitorAnalytics';

const SOURCE_STYLE_MAP = {
  'Telegram Mini App': { icon: '✈️', bg: 'bg-sky-50 border-sky-200 text-sky-800', bar: 'bg-sky-500' },
  Telegram: { icon: '✈️', bg: 'bg-sky-50 border-sky-200 text-sky-700', bar: 'bg-sky-500' },
  Facebook: { icon: '📘', bg: 'bg-blue-50 border-blue-200 text-blue-700', bar: 'bg-blue-600' },
  TikTok: { icon: '🎵', bg: 'bg-slate-900 border-slate-700 text-white', bar: 'bg-slate-900' },
  Instagram: { icon: '📸', bg: 'bg-pink-50 border-pink-200 text-pink-700', bar: 'bg-pink-500' },
  Google: { icon: '🔍', bg: 'bg-amber-50 border-amber-200 text-amber-800', bar: 'bg-amber-500' },
  YouTube: { icon: '▶️', bg: 'bg-red-50 border-red-200 text-red-700', bar: 'bg-red-600' },
  LINE: { icon: '💬', bg: 'bg-emerald-50 border-emerald-200 text-emerald-700', bar: 'bg-emerald-500' },
  Zalo: { icon: '💙', bg: 'bg-blue-50 border-blue-200 text-blue-700', bar: 'bg-blue-500' },
  Direct: { icon: '🔗', bg: 'bg-emerald-50 border-emerald-200 text-emerald-800', bar: 'bg-emerald-600' }
};

const EVENT_BADGE_MAP = {
  page_view: { icon: '👁️', label: 'ចូលមើលហាង', color: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  product_view: { icon: '🛍️', label: 'មើលទំនិញ', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  add_to_cart: { icon: '🛒', label: 'ដាក់កន្ត្រក', color: 'bg-orange-50 text-orange-800 border-orange-200' },
  buy_now: { icon: '⚡', label: 'ទិញភ្លាម', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  checkout_start: { icon: '💳', label: 'ចាប់ផ្តើមទូទាត់', color: 'bg-violet-50 text-violet-800 border-violet-200' },
  order_complete: { icon: '✅', label: 'កុម្ម៉ង់ជោគជ័យ', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  category_click: { icon: '🏷️', label: 'ចុចប្រភេទទំនិញ', color: 'bg-slate-100 text-slate-800 border-slate-200' },
  search: { icon: '🔍', label: 'ស្វែងរក', color: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
  share_click: { icon: '📤', label: 'ចែករំលែក', color: 'bg-pink-50 text-pink-800 border-pink-200' },
  telegram_click: { icon: '✈️', label: 'ចុច Telegram', color: 'bg-sky-50 text-sky-800 border-sky-200' },
  banner_click: { icon: '🖼️', label: 'ចុច Banner', color: 'bg-purple-50 text-purple-800 border-purple-200' }
};

export default function VisitorAnalyticsDashboard({ activeStore, onRelogin }) {
  const storeId = activeStore?.id || 'store_default_sabayluk';
  const [range, setRange] = useState('7d'); // 'today' | '7d' | '30d' | 'all'
  const [specificDate, setSpecificDate] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const fetchAnalytics = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setErrorMsg('');
    try {
      const qs = new URLSearchParams({
        storeId,
        range: specificDate ? 'custom' : range,
        ...(specificDate ? { date: specificDate } : {})
      });
      const res = await fetch(`/api/analytics?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data?.authRequired) {
        setAuthRequired(true);
        setLoading(false);
        return;
      }
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.message || 'មិនអាចទាញយកទិន្នន័យអ្នកចូលមើលបានទេ');
        setLoading(false);
        return;
      }
      setAuthRequired(false);
      setAnalytics(data);
    } catch (err) {
      setErrorMsg(err?.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }, [storeId, range, specificDate]);

  useEffect(() => {
    fetchAnalytics(false);
  }, [fetchAnalytics]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchAnalytics(true);
    }, 60000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchAnalytics]);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(ANALYTICS_MIGRATION_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 3000);
    } catch (_) {}
  };

  const summary = analytics?.summary || {
    uniqueVisitorsToday: 0,
    totalViewsToday: 0,
    uniqueVisitorsRange: 0,
    totalViewsRange: 0,
    totalClicksRange: 0,
    productViewsRange: 0,
    addToCartRange: 0,
    checkoutStartRange: 0,
    ordersCompletedRange: 0,
    conversionRate: 0
  };

  const dailySeries = analytics?.dailySeries || [];
  const hourlySeries = analytics?.hourlySeries || [];
  const maxDailyVisitors = Math.max(...dailySeries.map(d => Math.max(d.uniqueVisitors, d.pageViews)), 1);
  const maxHourlyViews = Math.max(...hourlySeries.map(h => Math.max(h.uniqueVisitors, h.views + h.clicks)), 1);

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white rounded-3xl p-5 sm:p-7 shadow-xl border border-slate-700/60">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 bg-cyan-500/20 border border-cyan-400/30 text-cyan-200 px-3 py-1 rounded-full text-[11px] font-black mb-2.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>LIVE STOREFRONT VISITOR ANALYTICS • {activeStore?.name || 'SABAY LUK'}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2.5">
              <span>👁️</span>
              <span>វិភាគអ្នកចូលមើលមុខហាង &amp; អាកប្បកិរិយាភ្ញៀវ (Full Option)</span>
            </h2>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed max-w-2xl">
              តាមដានចំនួនមនុស្សចូលមើលហាងប្រចាំថ្ងៃ ទំនិញដែលភ្ញៀវចុចមើលច្រើនបំផុត សកម្មភាពចុច ប្រទេស/ជនជាតិ និងប្រភពចរាចរណ៍ (Telegram, Facebook, TikTok, Google...) ដាច់ដោយឡែកសម្រាប់តែហាងនេះ ១០០%!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'today', label: 'ថ្ងៃនេះ' },
              { id: '7d', label: '៧ ថ្ងៃ' },
              { id: '30d', label: '៣០ ថ្ងៃ' },
              { id: 'all', label: 'ទាំងអស់' }
            ].map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => { setSpecificDate(''); setRange(opt.id); }}
                className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  !specificDate && range === opt.id
                    ? 'bg-orange-500 text-white shadow-md'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200 border border-white/15'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <input
              type="date"
              value={specificDate}
              onChange={(e) => setSpecificDate(e.target.value)}
              title="ជ្រើសរើសថ្ងៃជាក់លាក់"
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 border border-white/20 text-white outline-none focus:border-orange-400"
            />

            <button
              type="button"
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-3 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                autoRefresh
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : 'bg-white/5 border-white/15 text-slate-300'
              }`}
            >
              {autoRefresh ? '🟢 Live (15s)' : '⏸️ Pause'}
            </button>

            <button
              type="button"
              onClick={() => fetchAnalytics(false)}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-white text-slate-900 hover:bg-orange-50 transition cursor-pointer shadow-sm"
            >
              🔄 Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Auth Warning */}
      {authRequired && (
        <div className="p-5 rounded-3xl bg-amber-50 border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="font-black text-amber-950 text-sm">🔒 ត្រូវការ Session Cookie សុវត្ថិភាពដើម្បីមើលស្ថិតិហាង</h4>
            <p className="text-xs text-amber-800 mt-1">
              សូម Log out រួច Login ឡើងវិញម្ដង ដើម្បីទទួលបានសិទ្ធិមើលទិន្នន័យអ្នកចូលមើលមុខហាងរបស់ «{activeStore?.name}»។
            </p>
          </div>
          {onRelogin && (
            <button
              type="button"
              onClick={onRelogin}
              className="bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 rounded-xl font-black text-xs cursor-pointer shrink-0"
            >
              🔐 Login ឡើងវិញឥឡូវ
            </button>
          )}
        </div>
      )}

      {/* Migration Notice */}
      {analytics?.needsMigration && (
        <div className="p-5 rounded-3xl bg-amber-50 border-2 border-amber-300 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-black text-amber-950 text-sm flex items-center gap-2">
                <span>⚡</span>
                <span>ទិន្នន័យកំពុងរក្សាបណ្ដោះអាសន្ន — សូម Run SQL បង្កើតតារាង `store_visitor_events` ក្នុង Supabase ដើម្បីរក្សាទុកអចិន្ត្រៃយ៍!</span>
              </h4>
              <p className="text-xs text-amber-800 mt-1">
                ចុចប៊ូតុង Copy SQL ខាងស្ដាំ រួចយកទៅ Paste &amp; Run ក្នុង Supabase SQL Editor តែ ១ ដងគត់។
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-xl font-black text-xs shrink-0 cursor-pointer"
            >
              {copiedSql ? '✅ បាន Copy SQL រួច!' : '📋 Copy SQL Migration'}
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
          ❌ {errorMsg}
        </div>
      )}

      {/* 6 KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-black text-slate-500">👤 ភ្ញៀវថ្ងៃនេះ (នាក់)</p>
          <p className="text-2xl sm:text-3xl font-black text-cyan-600 mt-1 font-mono">{summary.uniqueVisitorsToday.toLocaleString()}</p>
          <p className="text-[11px] text-slate-400 font-bold mt-1">ចូលមើល {summary.totalViewsToday.toLocaleString()} ដង</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-black text-slate-500">🌐 ភ្ញៀវសរុប ({specificDate || range.toUpperCase()})</p>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1 font-mono">{summary.uniqueVisitorsRange.toLocaleString()}</p>
          <p className="text-[11px] text-slate-400 font-bold mt-1">Page Views: {summary.totalViewsRange.toLocaleString()}</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-black text-slate-500">🛍️ ចុចមើលទំនិញ</p>
          <p className="text-2xl sm:text-3xl font-black text-indigo-600 mt-1 font-mono">{summary.productViewsRange.toLocaleString()}</p>
          <p className="text-[11px] text-slate-400 font-bold mt-1">ដងបើកមើលទំនិញលម្អិត</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-black text-slate-500">🖱️ សកម្មភាពចុចសរុប</p>
          <p className="text-2xl sm:text-3xl font-black text-orange-600 mt-1 font-mono">{summary.totalClicksRange.toLocaleString()}</p>
          <p className="text-[11px] text-slate-400 font-bold mt-1">ទំនិញ, ប្រភេទ, ស្វែងរក, Share</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-black text-slate-500">🛒 ដាក់កន្ត្រក / ទិញភ្លាម</p>
          <p className="text-2xl sm:text-3xl font-black text-emerald-600 mt-1 font-mono">{summary.addToCartRange.toLocaleString()}</p>
          <p className="text-[11px] text-slate-400 font-bold mt-1">ចាប់ផ្តើម Checkout: {summary.checkoutStartRange.toLocaleString()}</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-black text-slate-500">🎯 អត្រាទិញ (Conversion)</p>
          <p className="text-2xl sm:text-3xl font-black text-violet-600 mt-1 font-mono">{summary.conversionRate}%</p>
          <p className="text-[11px] text-slate-400 font-bold mt-1">បញ្ជាទិញជោគជ័យ: {summary.ordersCompletedRange.toLocaleString()}</p>
        </div>
      </div>

      {/* Charts Row: Daily Visitors + Hourly Peak Today */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Daily Traffic Chart */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-black text-sm text-slate-900">📈 ចំនួនអ្នកចូលមើលហាងប្រចាំថ្ងៃ (Daily Visitors)</h3>
              <p className="text-[11px] text-slate-500">ពណ៌ខៀវ = ចំនួនមនុស្ស (នាក់) • ពណ៌ទឹកក្រូច = ចំនួនដងមើល (Views)</p>
            </div>
          </div>
          {loading && !analytics ? (
            <div className="h-48 flex items-center justify-center text-xs text-slate-400 font-bold">កំពុងផ្ទុកក្រាហ្វិក...</div>
          ) : (
            <div className="h-52 flex items-end gap-1.5 sm:gap-2.5 pt-6 pb-1 px-1 border-b border-slate-200 overflow-x-auto">
              {dailySeries.map((d) => {
                const visitorPct = Math.max((d.uniqueVisitors / maxDailyVisitors) * 100, d.uniqueVisitors > 0 ? 8 : 2);
                const viewPct = Math.max((d.pageViews / maxDailyVisitors) * 100, d.pageViews > 0 ? 8 : 2);
                return (
                  <div key={d.date} className="flex-1 min-w-[28px] flex flex-col items-center gap-1 group">
                    <div className="w-full h-36 flex items-end justify-center gap-1 relative">
                      <div
                        style={{ height: `${visitorPct}%` }}
                        title={`${d.date}: ${d.uniqueVisitors} នាក់`}
                        className="w-2.5 sm:w-3.5 bg-cyan-500 hover:bg-cyan-600 rounded-t-md transition-all relative"
                      >
                        {d.uniqueVisitors > 0 && (
                          <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[9px] font-black text-cyan-700">
                            {d.uniqueVisitors}
                          </span>
                        )}
                      </div>
                      <div
                        style={{ height: `${viewPct}%` }}
                        title={`${d.date}: ${d.pageViews} views`}
                        className="w-2.5 sm:w-3.5 bg-orange-400 hover:bg-orange-500 rounded-t-md transition-all opacity-80"
                      />
                    </div>
                    <span className="text-[9px] font-bold text-slate-500 whitespace-nowrap">{d.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Hourly Traffic Today */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-black text-sm text-slate-900">⏰ ម៉ោងដែលភ្ញៀវចូលមើលច្រើនថ្ងៃនេះ (Hourly Peak - កម្ពុជា)</h3>
              <p className="text-[11px] text-slate-500">ជួយបងដឹងថាភ្ញៀវច្រើនបើកមើលហាងនៅម៉ោងណាខ្លះ (00:00 – 23:00)</p>
            </div>
          </div>
          <div className="h-52 flex items-end gap-1 pt-6 pb-1 px-1 border-b border-slate-200 overflow-x-auto">
            {hourlySeries.map((h) => {
              const totalActivity = h.views + h.clicks;
              const hPct = Math.max((totalActivity / maxHourlyViews) * 100, totalActivity > 0 ? 10 : 2);
              return (
                <div key={h.hour} className="flex-1 min-w-[14px] flex flex-col items-center gap-1">
                  <div className="w-full h-36 flex items-end justify-center">
                    <div
                      style={{ height: `${hPct}%` }}
                      title={`${h.label}: ${h.uniqueVisitors} នាក់ (${h.views} views, ${h.clicks} clicks)`}
                      className={`w-full max-w-[14px] rounded-t-sm transition-all ${
                        totalActivity > 0 ? 'bg-indigo-500 hover:bg-indigo-600' : 'bg-slate-100'
                      }`}
                    />
                  </div>
                  <span className="text-[8px] font-bold text-slate-400">{h.hour % 3 === 0 ? `${h.hour}h` : ''}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Nationality / Country + Traffic Sources + Devices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 1. Countries / Nationality */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <h3 className="font-black text-sm text-slate-900 flex items-center gap-2 mb-1">
            <span>🌍</span>
            <span>ជនជាតិ / ប្រទេសអ្នកចូលមើល</span>
          </h3>
          <p className="text-[11px] text-slate-500 mb-4">កំណត់អត្តសញ្ញាណតាម GeoIP Server &amp; ភាសា Browser</p>

          {(analytics?.topCountries || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center font-bold">មិនទាន់មានទិន្នន័យភ្ញៀវនៅឡើយទេ</p>
          ) : (
            <div className="space-y-3">
              {(analytics?.topCountries || []).map((c) => (
                <div key={c.countryCode} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-800 truncate">{c.nationalityLabel || c.countryName}</span>
                    <span className="text-slate-900 font-black font-mono shrink-0 ml-2">
                      {c.visitors} នាក់ ({c.percentage}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-cyan-500 to-blue-600 rounded-full" style={{ width: `${Math.max(c.percentage, 4)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Traffic Sources */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <h3 className="font-black text-sm text-slate-900 flex items-center gap-2 mb-1">
            <span>📡</span>
            <span>មកតាមប្រព័ន្ធណាខ្លះ (Traffic Sources)</span>
          </h3>
          <p className="text-[11px] text-slate-500 mb-4">ដឹងច្បាស់ថាភ្ញៀវចុចចូលពី Telegram, Facebook, TikTok, Google ឬ Direct</p>

          {(analytics?.topSources || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center font-bold">មិនទាន់មានទិន្នន័យប្រភពចូលនៅឡើយទេ</p>
          ) : (
            <div className="space-y-3">
              {(analytics?.topSources || []).map((s) => {
                const st = SOURCE_STYLE_MAP[s.source] || { icon: '🌐', bg: 'bg-slate-50 border-slate-200 text-slate-700', bar: 'bg-slate-600' };
                return (
                  <div key={s.source} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-black ${st.bg}`}>
                        <span>{st.icon}</span>
                        <span>{s.source}</span>
                      </span>
                      <span className="text-slate-900 font-black font-mono">
                        {s.visitors} នាក់ ({s.percentage}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${st.bar} rounded-full`} style={{ width: `${Math.max(s.percentage, 4)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Devices / OS / Browsers */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
          <div>
            <h3 className="font-black text-sm text-slate-900 flex items-center gap-2 mb-1">
              <span>📱</span>
              <span>ឧបករណ៍ &amp; កម្មវិធីបើក (Devices &amp; Apps)</span>
            </h3>
            <p className="text-[11px] text-slate-500 mb-3">ទូរស័ព្ទ iPhone / Android ឬកុំព្យូទ័រ</p>
            <div className="flex flex-wrap gap-2">
              {(analytics?.topDevices || []).map(d => (
                <div key={d.name} className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-black text-slate-800">
                  {d.name === 'Mobile' ? '📱' : d.name === 'Tablet' ? '📲' : '💻'} {d.name}: <span className="text-orange-600">{d.visitors}</span> ({d.percentage}%)
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] font-black text-slate-500 mb-2">ប្រព័ន្ធប្រតិបត្តិការ (OS)</p>
            <div className="flex flex-wrap gap-1.5">
              {(analytics?.topOS || []).map(o => (
                <span key={o.name} className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-100">
                  {o.name}: {o.visitors} ({o.percentage}%)
                </span>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] font-black text-slate-500 mb-2">កម្មវិធីបើក (Browser / App WebView)</p>
            <div className="flex flex-wrap gap-1.5">
              {(analytics?.topBrowsers || []).map(b => (
                <span key={b.name} className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-100">
                  {b.name}: {b.visitors} ({b.percentage}%)
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Top Viewed Products + Clicks & Search Keywords */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Top Viewed Products */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
          <h3 className="font-black text-sm text-slate-900 flex items-center gap-2 mb-1">
            <span>🛍️</span>
            <span>ទំនិញដែលភ្ញៀវចុចមើលច្រើនបំផុត (Top Viewed Products)</span>
          </h3>
          <p className="text-[11px] text-slate-500 mb-4">បង្ហាញទំនិញដែលភ្ញៀវចាប់អារម្មណ៍ចុចបើកមើល និងបន្ថែមចូលកន្ត្រក</p>

          {(analytics?.topProducts || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center font-bold">មិនទាន់មានទិន្នន័យភ្ញៀវចុចមើលទំនិញនៅឡើយទេ</p>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {(analytics?.topProducts || []).map((p, idx) => (
                <div key={p.productId || idx} className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-slate-50 hover:bg-orange-50/40 border border-slate-200/70 transition">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-slate-900 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    {p.productImage ? (
                      <img src={p.productImage} alt={p.productName} className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white" />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-slate-200 flex items-center justify-center text-lg shrink-0">📦</div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-900 truncate">{p.productName}</p>
                      <p className="text-[11px] font-bold text-orange-600 font-mono">${Number(p.productPrice || 0).toFixed(2)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-right">
                    <div className="px-2.5 py-1 rounded-xl bg-indigo-50 border border-indigo-100">
                      <p className="text-[10px] font-bold text-indigo-700">មើល</p>
                      <p className="text-xs font-black text-indigo-900 font-mono">{p.views} ដង</p>
                    </div>
                    <div className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-100">
                      <p className="text-[10px] font-bold text-emerald-700">កន្ត្រក</p>
                      <p className="text-xs font-black text-emerald-900 font-mono">{p.addToCarts + p.buyNows}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Click Actions + Search Queries */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-5">
          <div>
            <h3 className="font-black text-sm text-slate-900 flex items-center gap-2 mb-1">
              <span>🖱️</span>
              <span>កន្លែងដែលភ្ញៀវចុចច្រើនបំផុត (Top Click Actions)</span>
            </h3>
            <p className="text-[11px] text-slate-500 mb-3">ដឹងរាល់ប៊ូតុង ប្រភេទទំនិញ Banner ឬ Share ដែលភ្ញៀវចុច</p>

            {(analytics?.topClicks || []).length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center font-bold">មិនទាន់មានសកម្មភាពចុចនៅឡើយទេ</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {(analytics?.topClicks || []).map((c, idx) => {
                  const badge = EVENT_BADGE_MAP[c.eventType] || { icon: '👆', label: c.eventType, color: 'bg-slate-100 text-slate-800 border-slate-200' };
                  return (
                    <div key={`${c.eventType}-${idx}`} className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg border shrink-0 ${badge.color}`}>
                          {badge.icon} {badge.label}
                        </span>
                        <span className="text-xs font-bold text-slate-800 truncate">{c.label}</span>
                      </div>
                      <span className="text-xs font-black text-slate-900 font-mono shrink-0">
                        {c.count} ដង ({c.uniqueVisitors} នាក់)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100">
            <h4 className="font-black text-xs text-slate-900 flex items-center gap-1.5 mb-2.5">
              <span>🔍</span>
              <span>ពាក្យដែលភ្ញៀវវាយស្វែងរកក្នុងហាង (Top Search Keywords)</span>
            </h4>
            {(analytics?.topSearches || []).length === 0 ? (
              <p className="text-[11px] text-slate-400 font-bold">មិនទាន់មានការស្វែងរកនៅឡើយទេ</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(analytics?.topSearches || []).map(s => (
                  <span key={s.query} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-black text-amber-900">
                    <span>“{s.query}”</span>
                    <span className="bg-amber-200/80 text-amber-950 px-1.5 py-0.2 rounded-full text-[10px]">{s.count}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Real-time Visitor Activity Feed */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
              <span>⚡</span>
              <span>សកម្មភាពភ្ញៀវចូលមើលថ្មីៗ (Live Visitor Activity Feed)</span>
            </h3>
            <p className="text-[11px] text-slate-500">បង្ហាញ ៥០ សកម្មភាពចុងក្រោយ — ភ្ញៀវជាតិអ្វី មកពីណា ចុចមើលអ្វីខ្លះ</p>
          </div>
        </div>

        {(analytics?.recentActivity || []).length === 0 ? (
          <p className="text-xs text-slate-400 py-10 text-center font-bold">មិនទាន់មានសកម្មភាពភ្ញៀវចូលមើលមុខហាងនៅឡើយទេ</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase">
                  <th className="py-2.5 px-3">ម៉ោង</th>
                  <th className="py-2.5 px-3">ភ្ញៀវ</th>
                  <th className="py-2.5 px-3">ជនជាតិ / ប្រទេស</th>
                  <th className="py-2.5 px-3">មកតាមប្រព័ន្ធ</th>
                  <th className="py-2.5 px-3">ឧបករណ៍</th>
                  <th className="py-2.5 px-3">សកម្មភាព / ចុចអ្វី</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(analytics?.recentActivity || []).map((ev, i) => {
                  const badge = EVENT_BADGE_MAP[ev.eventType] || { icon: '👆', label: ev.eventType, color: 'bg-slate-100 text-slate-700 border-slate-200' };
                  const srcSt = SOURCE_STYLE_MAP[ev.trafficSource] || { icon: '🌐', bg: 'bg-slate-50 border-slate-200 text-slate-700' };
                  const timeStr = ev.createdAt ? new Date(ev.createdAt).toLocaleString('km-KH', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
                  return (
                    <tr key={ev.id || i} className="hover:bg-slate-50/80 transition">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">{timeStr}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] font-black text-slate-700 whitespace-nowrap">#{ev.visitorShort}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
                        {ev.nationalityLabel}{ev.city ? ` • ${ev.city}` : ''}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black ${srcSt.bg}`}>
                          <span>{srcSt.icon}</span>
                          <span>{ev.trafficSource}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 font-bold whitespace-nowrap">
                        {ev.deviceType} ({ev.osName} • {ev.browserName})
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border shrink-0 ${badge.color}`}>
                            {badge.icon} {badge.label}
                          </span>
                          <span className="font-bold text-slate-800 truncate max-w-[260px]">{ev.clickLabel}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
