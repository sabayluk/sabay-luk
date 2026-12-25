'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { supabase } from '../../../supabase';

function ShippingQr({ value }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(String(value || 'SABAY-LUK'), {
      width: 140,
      margin: 1,
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value]);

  if (!src) return <div className="w-20 h-20 border border-gray-300 rounded" />;
  return <img src={src} alt="Order QR" className="w-20 h-20 object-contain" />;
}

function parseItems(items) {
  if (Array.isArray(items)) return items;
  if (typeof items === 'string') {
    try {
      const parsed = JSON.parse(items);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function ShippingPrintCenterPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [dateFilter, setDateFilter] = useState('today'); // 'today' | 'all'
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'telegram'
  const [statusFilter, setStatusFilter] = useState('active'); // 'active' | 'all'
  const [search, setSearch] = useState('');
  const [paperSize, setPaperSize] = useState('100x150'); // '100x150' | '80mm' | 'a4'
  const [senderPhone, setSenderPhone] = useState('012 345 678');

  async function fetchOrders() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_id, customer_name, phone, phone_number, address, delivery_address, status, order_type, payment_method, total_amount, shipping_fee, items, note, store_id, created_at')
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        setOrders(data);
        // Auto-select today's pending/telegram orders on first load
        const todayStr = new Date().toISOString().slice(0, 10);
        const initialSelected = new Set(
          data
            .filter(
              (o) =>
                (o.created_at || '').slice(0, 10) === todayStr &&
                o.status !== 'Delivered' &&
                o.status !== 'Cancelled'
            )
            .map((o) => o.id)
        );
        setSelectedIds(initialSelected);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchOrders();
  }, []);

  const filteredOrders = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const q = search.trim().toLowerCase();

    return orders.filter((o) => {
      if (dateFilter === 'today' && (o.created_at || '').slice(0, 10) !== todayStr) {
        return false;
      }
      if (sourceFilter === 'telegram' && o.order_type !== 'telegram' && o.payment_method !== 'TELEGRAM_GROUP') {
        return false;
      }
      if (statusFilter === 'active' && (o.status === 'Delivered' || o.status === 'Cancelled')) {
        return false;
      }
      if (q) {
        const hay = [
          o.order_id,
          o.customer_name,
          o.phone,
          o.phone_number,
          o.address,
          o.delivery_address,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, dateFilter, sourceFilter, statusFilter, search]);

  const selectedOrders = useMemo(
    () => filteredOrders.filter((o) => selectedIds.has(o.id)),
    [filteredOrders, selectedIds]
  );

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllFiltered() {
    setSelectedIds(new Set(filteredOrders.map((o) => o.id)));
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  async function markSelectedAsShipping() {
    if (selectedOrders.length === 0) return;
    const ids = selectedOrders.map((o) => o.id);
    await supabase.from('orders').update({ status: 'Shipping' }).in('id', ids);
    fetchOrders();
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 print:bg-white">
      <style jsx global>{`
        @media print {
          @page {
            margin: 6mm;
          }
          body {
            background: #ffffff !important;
          }
          .label-page-break {
            page-break-after: always;
            break-after: page;
          }
        }
      `}</style>

      {/* Top Controls (Hidden when printing) */}
      <div className="print:hidden sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/dashboard"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-sm font-medium"
            >
              ← ត្រឡប់ Dashboard
            </Link>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                📦 មជ្ឈមណ្ឌលព្រីនប័ណ្ណដឹកជញ្ជូន (Shipping Print Center)
              </h1>
              <p className="text-xs text-slate-500">
                ជ្រើសរើសការកុម្ម៉ង់ពី Telegram / Website ដើម្បីព្រីនបិទលើប្រអប់ដឹកជញ្ជូន
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchOrders}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium"
            >
              🔄 ទាញទិន្នន័យថ្មី
            </button>
            <button
              onClick={markSelectedAsShipping}
              disabled={selectedOrders.length === 0}
              className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-sm font-semibold"
            >
              🚚 ប្ដូរទៅ &quot;កំពុងដឹក&quot; ({selectedOrders.length})
            </button>
            <button
              onClick={() => window.print()}
              disabled={selectedOrders.length === 0}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-sm font-bold shadow"
            >
              🖨️ Print ប័ណ្ណដឹកជញ្ជូន ({selectedOrders.length})
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="max-w-7xl mx-auto px-4 pb-3 flex flex-wrap items-center gap-2 text-sm">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 ស្វែងរក លេខទូរស័ព្ទ, ឈ្មោះម៉ូយ, ទីតាំង..."
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white w-64"
          />

          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="today">📅 ថ្ងៃនេះ (Today)</option>
            <option value="all">📅 ទាំងអស់ (All Time)</option>
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="all">🌐 គ្រប់ប្រភព (Telegram + Web)</option>
            <option value="telegram">✈️ តែពី Telegram Group</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="active">⏳ មិនទាន់ដឹករួច (Pending/Shipping)</option>
            <option value="all">📋 គ្រប់ស្ថានភាព</option>
          </select>

          <select
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-medium"
          >
            <option value="100x150">🏷️ ស្ទីគ័រ 100x150mm (១ សន្លឹក/ទំព័រ)</option>
            <option value="80mm">🧾 ក្រដាស 80mm (Thermal)</option>
            <option value="a4">📄 ក្រដាស A4 (៤ ប័ណ្ណ/ទំព័រ)</option>
          </select>

          <input
            type="text"
            value={senderPhone}
            onChange={(e) => setSenderPhone(e.target.value)}
            placeholder="លេខទូរស័ព្ទហាង"
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white w-36"
            title="លេខទូរស័ព្ទអ្នកផ្ញើ (ហាង)"
          />

          <div className="ml-auto flex gap-2">
            <button
              onClick={selectAllFiltered}
              className="px-2.5 py-1 rounded bg-slate-200 hover:bg-slate-300 text-xs font-semibold"
            >
              រើសទាំងអស់ ({filteredOrders.length})
            </button>
            <button
              onClick={clearSelection}
              className="px-2.5 py-1 rounded bg-slate-200 hover:bg-slate-300 text-xs font-semibold"
            >
              ដកចេញទាំងអស់
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto p-4 print:p-0 print:max-w-none">
        {loading ? (
          <div className="text-center py-16 text-slate-500">⏳ កំពុងទាញទិន្នន័យការកុម្ម៉ង់...</div>
        ) : filteredOrders.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-xl border border-slate-200 text-slate-500">
            មិនមានការកុម្ម៉ង់សម្រាប់បង្ហាញទេបង! សាកប្ដូរ Filter ទៅ &quot;ទាំងអស់&quot; មើល។
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 print:block">
            {/* Left Selection List (Hidden when printing) */}
            <div className="lg:col-span-5 print:hidden space-y-2 max-h-[78vh] overflow-y-auto pr-1">
              {filteredOrders.map((o) => {
                const items = parseItems(o.items);
                const checked = selectedIds.has(o.id);
                const phone = o.phone || o.phone_number || 'N/A';
                const addr = o.address || o.delivery_address || 'មិនទាន់មានទីតាំង';

                return (
                  <label
                    key={o.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                      checked
                        ? 'bg-blue-50 border-blue-500 shadow-sm'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(o.id)}
                      className="mt-1 h-4 w-4 accent-blue-600"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm truncate">
                          {o.customer_name || 'អតិថិជន'}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {o.status || 'Pending'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        📞 {phone} • 📍 {addr}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 truncate">
                        {items.map((it, idx) => (
                          <span key={idx} className="mr-2">
                            📦 {it.name} {it.size ? `(Size ${it.size})` : ''} x{it.qty || 1}
                          </span>
                        ))}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            {/* Right Print Preview Area */}
            <div className="lg:col-span-7 print:w-full">
              {selectedOrders.length === 0 ? (
                <div className="print:hidden bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center text-slate-400">
                  សូមធីកជ្រើសរើសការកុម្ម៉ង់នៅខាងឆ្វេង ដើម្បីមើលគំរូ និង Print បិទប្រអប់
                </div>
              ) : (
                <div
                  className={
                    paperSize === 'a4'
                      ? 'grid grid-cols-1 sm:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3'
                      : 'flex flex-col items-center gap-4 print:block'
                  }
                >
                  {selectedOrders.map((o, idx) => {
                    const items = parseItems(o.items);
                    const phone = o.phone || o.phone_number || 'N/A';
                    const addr = o.address || o.delivery_address || 'មិនទាន់មានទីតាំង';
                    const isPaid =
                      o.status === 'Paid' ||
                      o.status === 'Delivered' ||
                      o.payment_method === 'ABA_PAY';
                    const total = Number(o.total_amount || 0);
                    const orderCode = o.order_id || `#${o.id}`;
                    const dateStr = o.created_at
                      ? new Date(o.created_at).toLocaleString('km-KH', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';

                    const widthClass =
                      paperSize === '80mm'
                        ? 'w-[80mm]'
                        : paperSize === '100x150'
                        ? 'w-[100mm] min-h-[140mm]'
                        : 'w-full';

                    const breakClass =
                      paperSize !== 'a4' && idx < selectedOrders.length - 1
                        ? 'label-page-break'
                        : '';

                    return (
                      <div
                        key={o.id}
                        className={`bg-white border-2 border-black rounded-lg p-3 flex flex-col justify-between text-black ${widthClass} ${breakClass}`}
                      >
                        {/* Label Header */}
                        <div>
                          <div className="flex items-center justify-between border-b-2 border-black pb-2">
                            <div>
                              <div className="text-base font-black tracking-wide uppercase">
                                SABAY LUK DELIVERY
                              </div>
                              <div className="text-[11px] font-semibold">
                                អ្នកផ្ញើ៖ ហាង Sabay Luk ({senderPhone})
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-xs font-bold bg-black text-white px-2 py-0.5 rounded">
                                {o.order_type === 'telegram' ? 'TELEGRAM' : 'WEB / POS'}
                              </div>
                              <div className="text-[10px] mt-0.5">{dateStr}</div>
                            </div>
                          </div>

                          {/* Receiver Info (Prominent for Driver) */}
                          <div className="border-b-2 border-black py-2.5">
                            <div className="text-[11px] font-bold uppercase text-gray-700">
                              ព័ត៌មានអ្នកទទួល (RECEIVER)
                            </div>
                            <div className="text-sm font-bold mt-0.5">
                              👤 {o.customer_name || 'អតិថិជន'}
                            </div>
                            <div className="text-xl font-black tracking-wide mt-0.5">
                              📞 {phone}
                            </div>
                            <div className="text-base font-bold leading-snug mt-1 bg-gray-100 p-1.5 rounded border border-gray-300">
                              📍 {addr}
                            </div>
                          </div>

                          {/* Items List */}
                          <div className="py-2 border-b border-dashed border-black">
                            <div className="text-[11px] font-bold uppercase text-gray-700 mb-1">
                              ទំនិញក្នុងប្រអប់ (ITEMS)
                            </div>
                            {items.length > 0 ? (
                              <ul className="space-y-1 text-xs">
                                {items.map((it, i) => (
                                  <li key={i} className="flex justify-between font-semibold">
                                    <span>
                                      • {it.name || 'ទំនិញ'}
                                      {it.sku ? ` [${it.sku}]` : ''}
                                      {it.size ? ` — Size ${it.size}` : ''}
                                    </span>
                                    <span>x{it.qty || 1}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <div className="text-xs font-semibold">• ទំនិញតាមការកុម្ម៉ង់</div>
                            )}
                          </div>
                        </div>

                        {/* Payment & QR Footer */}
                        <div className="pt-2 flex items-center justify-between gap-2">
                          <div className="flex-1">
                            <div
                              className={`inline-block px-2 py-1 rounded border-2 border-black text-xs font-black ${
                                isPaid ? 'bg-white' : 'bg-black text-white'
                              }`}
                            >
                              {isPaid
                                ? '✅ បង់ប្រាក់រួច (PAID)'
                                : total > 0
                                ? `💵 ប្រមូលលុយ COD: $${total.toFixed(2)}`
                                : '💵 ប្រមូលលុយ / ពិនិត្យវិក្កយបត្រ'}
                            </div>
                            <div className="text-[10px] font-mono mt-1 break-all">
                              ID: {orderCode}
                            </div>
                            <div className="text-[10px] mt-1 font-medium">
                              ហត្ថលេខាអ្នកទទួល៖ _________________
                            </div>
                          </div>
                          <div className="shrink-0">
                            <ShippingQr value={orderCode} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
