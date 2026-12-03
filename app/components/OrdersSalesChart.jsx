'use client';
import { useState, useMemo } from 'react';

function getOrderRevenueVal(order) {
  const raw = parseFloat(order?.total_amount ?? order?.total ?? 0);
  return Number.isFinite(raw) ? raw : 0;
}

function getOrderItemsQty(order) {
  if (Array.isArray(order?.items) && order.items.length > 0) {
    const valid = order.items.filter(
      it => it && !it.is_tax_meta && !it.is_delivery_meta && !it.is_pos_meta && !it.is_credit_settled_meta
    );
    if (valid.length > 0) {
      return valid.reduce((sum, it) => sum + (parseInt(it.qty || 1, 10) || 1), 0);
    }
  }
  const fallback = parseInt(order?.items_count || 1, 10);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 1;
}

function formatDmy(yyyyMmDd) {
  if (!yyyyMmDd || yyyyMmDd.length !== 10) return yyyyMmDd || '';
  return `${yyyyMmDd.slice(8, 10)}/${yyyyMmDd.slice(5, 7)}/${yyyyMmDd.slice(0, 4)}`;
}

function getOrderDateIso(order) {
  const ts = order?.created_at || order?.date;
  if (!ts) return '';
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return String(ts).slice(0, 10);
    // Shift to Cambodia UTC+7 so daily buckets match shop hours
    const kh = new Date(d.getTime() + 7 * 60 * 60 * 1000);
    return kh.toISOString().slice(0, 10);
  } catch {
    return String(ts).slice(0, 10);
  }
}

function getOrderHourKh(order) {
  const ts = order?.created_at || order?.date;
  if (!ts) return 12;
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return 12;
    const kh = new Date(d.getTime() + 7 * 60 * 60 * 1000);
    return kh.getUTCHours();
  } catch {
    return 12;
  }
}

function buildSmoothAreaPath(points, baseY) {
  if (!points || points.length === 0) return { linePath: '', areaPath: '' };
  if (points.length === 1) {
    const p = points[0];
    return {
      linePath: `M ${p.x} ${p.y}`,
      areaPath: `M ${p.x} ${baseY} L ${p.x} ${p.y} L ${p.x} ${baseY} Z`
    };
  }
  let linePath = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(2);
    linePath += ` C ${midX} ${p0.y.toFixed(2)}, ${midX} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${baseY.toFixed(2)} L ${points[0].x.toFixed(2)} ${baseY.toFixed(2)} Z`;
  return { linePath, areaPath };
}

export default function OrdersSalesChart({
  orders = [],
  orderItemsSummary = [],
  totalRevenue = 0,
  periodLabel = 'គ្រប់ពេលវេលា',
  datePeriod = 'all',
  exchangeRate = 4100
}) {
  const [chartType, setChartType] = useState('area'); // 'area' | 'bar'
  const [metric, setMetric] = useState('revenue'); // 'revenue' | 'orders'
  const [hoverIdx, setHoverIdx] = useState(null);
  const [collapsed, setCollapsed] = useState(false);

  const isHourly = datePeriod === 'today' || datePeriod === 'yesterday';

  const analytics = useMemo(() => {
    const validOrders = (orders || []).filter(o => o && o.status !== 'Cancelled' && o.status !== 'Refunded');
    let posRevenue = 0;
    let posCount = 0;
    let onlineRevenue = 0;
    let onlineCount = 0;
    const payMap = new Map();

    const bucketsMap = new Map();

    if (isHourly) {
      for (let h = 0; h < 24; h++) {
        bucketsMap.set(h, {
          key: String(h),
          label: `${String(h).padStart(2, '0')}:00`,
          shortLabel: h % 3 === 0 ? `${h}h` : '',
          revenue: 0,
          orders: 0,
          itemsQty: 0
        });
      }
    }

    validOrders.forEach((ord) => {
      const amt = getOrderRevenueVal(ord);
      const qty = getOrderItemsQty(ord);

      // Channel split (POS vs Online)
      const ch = String(ord.order_type || ord.channel || ord.source || '').toLowerCase();
      const idStr = String(ord.order_id || ord.id || '').toUpperCase();
      const isPos = ch.includes('pos') || idStr.startsWith('POS') || idStr.startsWith('ORD-');
      if (isPos && !idStr.startsWith('ONL-')) {
        posRevenue += amt;
        posCount += 1;
      } else {
        onlineRevenue += amt;
        onlineCount += 1;
      }

      // Payment method mix
      const rawPay = String(ord.payment_method || ord.payment || 'Cash').trim();
      let payGroup = 'Cash';
      if (/khqr|aba|qr/i.test(rawPay)) payGroup = 'ABA / KHQR';
      else if (/cod|cash on delivery/i.test(rawPay)) payGroup = 'COD';
      else if (/credit|ជំពាក់/i.test(rawPay)) payGroup = 'Credit (ជំពាក់)';
      else if (/bank|transfer|acleda|wing/i.test(rawPay)) payGroup = 'Bank Transfer';
      else if (/cash|សាច់ប្រាក់/i.test(rawPay)) payGroup = 'Cash (សាច់ប្រាក់)';
      else payGroup = rawPay.slice(0, 18);

      const prevPay = payMap.get(payGroup) || { name: payGroup, revenue: 0, count: 0 };
      prevPay.revenue += amt;
      prevPay.count += 1;
      payMap.set(payGroup, prevPay);

      // Time bucket
      if (isHourly) {
        const h = getOrderHourKh(ord);
        const b = bucketsMap.get(h);
        if (b) {
          b.revenue += amt;
          b.orders += 1;
          b.itemsQty += qty;
        }
      } else {
        const dKey = getOrderDateIso(ord) || 'Unknown';
        if (!bucketsMap.has(dKey)) {
          const dmy = formatDmy(dKey);
          bucketsMap.set(dKey, {
            key: dKey,
            label: dmy,
            shortLabel: dmy,
            revenue: 0,
            orders: 0,
            itemsQty: 0
          });
        }
        const b = bucketsMap.get(dKey);
        b.revenue += amt;
        b.orders += 1;
        b.itemsQty += qty;
      }
    });

    let series = [];
    if (isHourly) {
      series = Array.from(bucketsMap.values());
    } else {
      series = Array.from(bucketsMap.values())
        .filter(b => b.key !== 'Unknown')
        .sort((a, b) => a.key.localeCompare(b.key))
        .slice(-20);
      // If only 1 day exists in filtered data, prepend a 0 baseline day for clean area curve display
      if (series.length === 1) {
        const onlyDate = series[0].key;
        let prevStr = onlyDate;
        try {
          const prevD = new Date(`${onlyDate}T12:00:00Z`);
          prevD.setUTCDate(prevD.getUTCDate() - 1);
          prevStr = prevD.toISOString().slice(0, 10);
        } catch {}
        const prevDmy = formatDmy(prevStr);
        series = [
          {
            key: prevStr,
            label: prevDmy,
            shortLabel: prevDmy,
            revenue: 0,
            orders: 0,
            itemsQty: 0
          },
          series[0]
        ];
      }
    }

    const activeRev = validOrders.reduce((s, o) => s + getOrderRevenueVal(o), 0);
    const totalItemsQty = validOrders.reduce((s, o) => s + getOrderItemsQty(o), 0);
    const aov = validOrders.length > 0 ? activeRev / validOrders.length : 0;
    const peakBucket = series.reduce((best, cur) => (cur.revenue > (best?.revenue ?? -1) ? cur : best), null);
    const peakItemsBucket = series.reduce((best, cur) => (cur.itemsQty > (best?.itemsQty ?? -1) ? cur : best), null);
    const totalChannelRev = Math.max(posRevenue + onlineRevenue, 0.01);
    const posPct = Math.round((posRevenue / totalChannelRev) * 100);
    const onlinePct = posRevenue + onlineRevenue > 0 ? 100 - posPct : 0;

    const paymentBreakdown = Array.from(payMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 4);

    return {
      series,
      validCount: validOrders.length,
      activeRev,
      totalItemsQty,
      aov,
      peakBucket,
      peakItemsBucket,
      posRevenue,
      posCount,
      onlineRevenue,
      onlineCount,
      posPct,
      onlinePct,
      paymentBreakdown,
      topItem: orderItemsSummary?.[0] || null
    };
  }, [orders, orderItemsSummary, isHourly]);

  const svgW = 680;
  const svgH = 220;
  const padL = 46;
  const padR = 28;
  const padT = 18;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const baseY = padT + plotH;

  const series = analytics.series;
  const maxVal = Math.max(
    ...series.map(d => (metric === 'revenue' ? d.revenue : d.itemsQty)),
    metric === 'revenue' ? 10 : 1
  );
  // Nice rounded top tick
  const niceMax = metric === 'revenue'
    ? Math.ceil(maxVal / (maxVal > 100 ? 50 : 10)) * (maxVal > 100 ? 50 : 10)
    : Math.max(Math.ceil(maxVal * 1.15), 2);

  const points = series.map((d, idx) => {
    const val = metric === 'revenue' ? d.revenue : d.itemsQty;
    const x = series.length <= 1 ? padL + plotW / 2 : padL + (idx / (series.length - 1)) * plotW;
    const y = baseY - (val / niceMax) * plotH;
    return { ...d, val, x, y, idx };
  });

  const { linePath, areaPath } = buildSmoothAreaPath(points, baseY);
  const activePoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;
  const labelStride = series.length > 8 ? Math.ceil(series.length / 8) : 1;

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200/90 shadow-xs overflow-hidden">
      {/* Compact Enterprise Chart Header */}
      <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-gradient-to-r from-slate-50 via-white to-indigo-50/40">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center text-sm shadow-xs shrink-0">
            📈
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black text-gray-900">
                ក្រាហ្វិកវិភាគការលក់ (Sales Intelligence Chart)
              </h3>
              <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {periodLabel}
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-gray-500 font-medium">
              និន្នាការចំណូល {isHourly ? 'តាមម៉ោង (00h–23h)' : 'ប្រចាំថ្ងៃ'} • ប្រៀបធៀប POS ទល់ Online • វិធីទូទាត់
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Metric Switcher */}
          <div className="inline-flex bg-gray-100 p-0.5 rounded-xl border border-gray-200/80">
            <button
              type="button"
              onClick={() => setMetric('revenue')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                metric === 'revenue' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              💵 ចំណូល ($)
            </button>
            <button
              type="button"
              onClick={() => setMetric('items')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                metric === 'items' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              📦 ទំនិញ
            </button>
          </div>

          {/* Chart Style Switcher */}
          <div className="inline-flex bg-gray-100 p-0.5 rounded-xl border border-gray-200/80">
            <button
              type="button"
              onClick={() => setChartType('area')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                chartType === 'area' ? 'bg-slate-900 text-white shadow-2xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              〰️ Area
            </button>
            <button
              type="button"
              onClick={() => setChartType('bar')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                chartType === 'bar' ? 'bg-slate-900 text-white shadow-2xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              📊 Bar
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCollapsed(prev => !prev)}
            className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-white hover:bg-gray-100 text-gray-600 border border-gray-200 cursor-pointer"
          >
            {collapsed ? '▼ បង្ហាញ' : '▲ បង្រួម'}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3.5 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* LEFT: Main Interactive Area / Bar Chart (8 cols) */}
          <div className="lg:col-span-8 flex flex-col justify-between bg-slate-50/60 rounded-2xl border border-slate-200/70 p-3 sm:p-4 relative">
            {/* Hover / Current Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
              <div className="flex items-center gap-3 text-xs">
                {activePoint ? (
                  <div className="inline-flex items-center gap-2 bg-slate-900 text-white px-3 py-1 rounded-xl shadow-xs animate-in fade-in duration-100">
                    <span className="text-[11px] font-bold text-slate-300">📅 {activePoint.label}</span>
                    {metric === 'revenue' ? (
                      <>
                        <span className="font-mono font-black text-emerald-400">
                          ${activePoint.revenue.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-slate-300 font-bold">
                          ({activePoint.itemsQty} ទំនិញ • {activePoint.orders} វិក្កយបត្រ)
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-mono font-black text-amber-300">
                          {activePoint.itemsQty} ចំនួន
                        </span>
                        <span className="text-[10px] text-slate-300 font-bold">
                          (${activePoint.revenue.toFixed(2)} • {activePoint.orders} វិក្កយបត្រ)
                        </span>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    {metric === 'revenue' ? (
                      <>
                        <span className="text-[11px] font-bold text-gray-500">ចំណូលសកម្មសរុប:</span>
                        <span className="text-sm sm:text-base font-black text-indigo-700 font-mono">
                          ${(analytics.activeRev || totalRevenue || 0).toFixed(2)}
                        </span>
                        <span className="text-[11px] text-gray-400 font-mono hidden sm:inline">
                          (~ {Math.round((analytics.activeRev || 0) * exchangeRate).toLocaleString()} ៛)
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] font-bold text-gray-500">ទំនិញលក់បានសរុប:</span>
                        <span className="text-sm sm:text-base font-black text-indigo-700 font-mono">
                          {analytics.totalItemsQty} ចំនួន
                        </span>
                        <span className="text-[11px] text-gray-400 font-bold hidden sm:inline">
                          ({analytics.validCount} វិក្កយបត្រ)
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              {metric === 'revenue' && analytics.peakBucket && analytics.peakBucket.revenue > 0 && (
                <span className="text-[10px] font-black px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                  🔥 លក់ដាច់បំផុត៖ {analytics.peakBucket.label} (${analytics.peakBucket.revenue.toFixed(2)})
                </span>
              )}
              {metric === 'items' && analytics.peakItemsBucket && analytics.peakItemsBucket.itemsQty > 0 && (
                <span className="text-[10px] font-black px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                  📦 លក់ដាច់បំផុត៖ {analytics.peakItemsBucket.label} ({analytics.peakItemsBucket.itemsQty} ចំនួន)
                </span>
              )}
            </div>

            {series.length === 0 ? (
              <div className="h-52 flex flex-col items-center justify-center text-gray-400 text-xs font-bold gap-1">
                <span className="text-2xl">📊</span>
                <span>មិនទាន់មានទិន្នន័យលក់សម្រាប់គូរក្រាហ្វិកក្នុងចន្លោះពេលនេះទេ</span>
              </div>
            ) : (
              <div className="w-full overflow-hidden">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-48 sm:h-56 select-none overflow-visible"
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <defs>
                    <linearGradient id="sabaySalesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.35" />
                      <stop offset="70%" stopColor="#6366f1" stopOpacity="0.08" />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="sabaySalesBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4f46e5" />
                      <stop offset="100%" stopColor="#06b6d4" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Gridlines & Y-Axis Ticks */}
                  {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
                    const y = baseY - t * plotH;
                    const val = niceMax * t;
                    const label = metric === 'revenue'
                      ? (val >= 1000 ? `$${(val / 1000).toFixed(1)}k` : `$${Math.round(val)}`)
                      : `${Math.round(val)}`;
                    return (
                      <g key={i}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={svgW - padR}
                          y2={y}
                          stroke="#e2e8f0"
                          strokeWidth="1"
                          strokeDasharray={t === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={padL - 6}
                          y={y + 3}
                          textAnchor="end"
                          fontSize="9.5"
                          fontWeight="700"
                          fill="#94a3b8"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Area Chart Mode */}
                  {chartType === 'area' && (
                    <>
                      <path d={areaPath} fill="url(#sabaySalesAreaGrad)" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#4f46e5"
                        strokeWidth="2.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {activePoint && (
                        <line
                          x1={activePoint.x}
                          y1={padT}
                          x2={activePoint.x}
                          y2={baseY}
                          stroke="#6366f1"
                          strokeWidth="1.2"
                          strokeDasharray="3 3"
                        />
                      )}
                      {points.map((p) => {
                        const isHov = hoverIdx === p.idx;
                        return (
                          <g key={p.key}>
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={isHov ? 5.5 : 3}
                              fill={isHov ? '#f97316' : '#ffffff'}
                              stroke={isHov ? '#ffffff' : '#4f46e5'}
                              strokeWidth={isHov ? 2.5 : 2}
                            />
                          </g>
                        );
                      })}
                    </>
                  )}

                  {/* Bar Chart Mode */}
                  {chartType === 'bar' && points.map((p) => {
                    const slotW = plotW / Math.max(points.length, 1);
                    const barW = Math.min(Math.max(slotW * 0.56, 8), 34);
                    const barH = Math.max(baseY - p.y, p.val > 0 ? 4 : 1);
                    const isHov = hoverIdx === p.idx;
                    return (
                      <rect
                        key={p.key}
                        x={p.x - barW / 2}
                        y={baseY - barH}
                        width={barW}
                        height={barH}
                        rx="5"
                        fill={isHov ? '#f97316' : 'url(#sabaySalesBarGrad)'}
                        opacity={p.val > 0 ? 0.92 : 0.25}
                      />
                    );
                  })}

                  {/* X-Axis Labels */}
                  {points.map((p, idx) => {
                    if (isHourly && !p.shortLabel) return null;
                    if (!isHourly && idx % labelStride !== 0 && idx !== points.length - 1) return null;
                    return (
                      <text
                        key={`lbl-${p.key}`}
                        x={p.x}
                        y={svgH - 8}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="700"
                        fill={hoverIdx === p.idx ? '#1e293b' : '#64748b'}
                      >
                        {p.shortLabel || p.label}
                      </text>
                    );
                  })}

                  {/* Invisible Hit Columns for Smooth Hover */}
                  {points.map((p) => {
                    const hitW = plotW / Math.max(points.length, 1);
                    return (
                      <rect
                        key={`hit-${p.key}`}
                        x={p.x - hitW / 2}
                        y={padT}
                        width={hitW}
                        height={plotH}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoverIdx(p.idx)}
                        onClick={() => setHoverIdx(p.idx)}
                      />
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          {/* RIGHT: Executive Breakdown Insights (4 cols) */}
          <div className="lg:col-span-4 flex flex-col justify-between gap-3">
            {/* 1. POS vs Online Sales Split */}
            <div className="bg-slate-50/70 rounded-2xl border border-slate-200/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-gray-800">🏪 ប្រភពលក់ (POS vs Online)</span>
                <span className="text-[10px] font-bold text-gray-400">{analytics.validCount} វិក្កយបត្រ</span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-gray-200 overflow-hidden flex">
                {analytics.posPct > 0 && (
                  <div className="bg-indigo-600 h-full transition-all" style={{ width: `${analytics.posPct}%` }} />
                )}
                {analytics.onlinePct > 0 && (
                  <div className="bg-orange-500 h-full transition-all" style={{ width: `${analytics.onlinePct}%` }} />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-white rounded-xl p-2 border border-indigo-100">
                  <span className="text-indigo-700 font-black block">💻 POS ({analytics.posPct}%)</span>
                  <span className="font-mono font-black text-gray-900">${analytics.posRevenue.toFixed(2)}</span>
                  <span className="text-[10px] text-gray-400 ml-1">({analytics.posCount})</span>
                </div>
                <div className="bg-white rounded-xl p-2 border border-orange-100">
                  <span className="text-orange-600 font-black block">🌐 Online ({analytics.onlinePct}%)</span>
                  <span className="font-mono font-black text-gray-900">${analytics.onlineRevenue.toFixed(2)}</span>
                  <span className="text-[10px] text-gray-400 ml-1">({analytics.onlineCount})</span>
                </div>
              </div>
            </div>

            {/* 2. Payment Mix + Smart Executive Metrics */}
            <div className="bg-slate-50/70 rounded-2xl border border-slate-200/70 p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black text-gray-800">💳 វិធីទូទាត់ពេញនិយម</span>
                  <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    មធ្យម/វិក្កយបត្រ: ${analytics.aov.toFixed(2)}
                  </span>
                </div>

                {analytics.paymentBreakdown.length === 0 ? (
                  <p className="text-[11px] text-gray-400 font-bold">មិនទាន់មានទិន្នន័យទូទាត់ទេ</p>
                ) : (
                  <div className="space-y-1.5">
                    {analytics.paymentBreakdown.map((pm) => {
                      const pct = analytics.activeRev > 0 ? Math.round((pm.revenue / analytics.activeRev) * 100) : 0;
                      return (
                        <div key={pm.name} className="space-y-0.5">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-gray-700 truncate">{pm.name} ({pm.count})</span>
                            <span className="font-mono font-black text-gray-900">${pm.revenue.toFixed(2)} ({pct}%)</span>
                          </div>
                          <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-blue-600 to-cyan-500 rounded-full" style={{ width: `${Math.max(pct, 4)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {analytics.topItem && (
                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-gray-500 font-bold shrink-0">🏆 លក់ដាច់ #1:</span>
                  <span className="font-black text-gray-900 truncate">
                    {analytics.topItem.name} <span className="text-orange-600 font-mono">(x{analytics.topItem.qty})</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
