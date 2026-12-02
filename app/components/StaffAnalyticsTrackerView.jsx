'use client';
import { useState, useMemo } from 'react';

const ACTION_META = {
  POS_SALE: { label: 'លក់ POS', icon: '💻', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  ORDER_STATUS: { label: 'ស្ថានភាព Order', icon: '🚚', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  STOCK_UPDATE: { label: 'ចលនាស្តុក', icon: '📦', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  PRODUCT_SAVE: { label: 'ទំនិញថ្មី/កែប្រែ', icon: '🏷️', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  PRODUCT_DELETE: { label: 'លុបទំនិញ', icon: '🗑️', badge: 'bg-rose-100 text-rose-800 border-rose-300' },
  BULK_DELETE: { label: 'លុបទិន្នន័យរួម', icon: '🧹', badge: 'bg-rose-100 text-rose-800 border-rose-300' },
  EXPENSE_LOG: { label: 'កត់ចំណាយ', icon: '💸', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  REFUND: { label: 'បង្វិលប្រាក់ Refund', icon: '🔄', badge: 'bg-rose-100 text-rose-800 border-rose-300' },
  SHIFT_OPEN: { label: 'បើកវេន Shift', icon: '🟢', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  SHIFT_CLOSE: { label: 'បិទវេន Shift', icon: '🔴', badge: 'bg-slate-100 text-slate-700 border-slate-300' },
  PAYROLL: { label: 'បើកប្រាក់ខែ', icon: '💵', badge: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
};

export default function StaffAnalyticsTrackerView({
  activeSubTab = 'analytics',
  activeStore,
  currentStaff,
  staffList = [],
  orders = [],
  products = [],
  stockMovements = [],
  expenses = [],
  staffActivityLogs = [],
  staffShifts = [],
  hasCostPermission = false,
  onStartShift,
  onCloseShift,
  onRecordPayrollExpense,
  onUpdateStaffPayroll
}) {
  const [period, setPeriod] = useState('month'); // 'today' | 'week' | 'month' | 'all'
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [globalCommissionRate, setGlobalCommissionRate] = useState(2);

  // Shift form states
  const [shiftStaffId, setShiftStaffId] = useState('');
  const [openingCashInput, setOpeningCashInput] = useState('50');
  const [openingNoteInput, setOpeningNoteInput] = useState('');
  const [closingShiftId, setClosingShiftId] = useState(null);
  const [closingCashInput, setClosingCashInput] = useState('');
  const [closingNoteInput, setClosingNoteInput] = useState('');

  // Audit filter states
  const [auditStaffFilter, setAuditStaffFilter] = useState('ALL');
  const [auditTypeFilter, setAuditTypeFilter] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  // Payroll adjustment states per staff id: { [staffId]: { bonus: string, deduction: string } }
  const [payrollAdj, setPayrollAdj] = useState({});
  const [editingPayrollId, setEditingPayrollId] = useState(null);
  const [editBaseSalary, setEditBaseSalary] = useState('');
  const [editCommRate, setEditCommRate] = useState('');

  const isInPeriod = (dateStr) => {
    if (period === 'all') return true;
    if (!dateStr) return false;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return false;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === 'today') return d >= startOfToday;
    if (period === 'week') {
      const weekAgo = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
      return d >= weekAgo;
    }
    if (period === 'month') {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      return d >= startOfMonth;
    }
    return true;
  };

  const periodLabel = period === 'today' ? 'ថ្ងៃនេះ' : period === 'week' ? '៧ ថ្ងៃចុងក្រោយ' : period === 'month' ? 'ខែនេះ' : 'ទាំងអស់';

  // Helper to resolve clean order items & net total
  const getRealItems = (order) => {
    if (!order || !Array.isArray(order.items)) return [];
    return order.items.filter(
      it => it && !it.is_tax_meta && !it.is_delivery_meta && !it.is_pos_meta && !it.is_credit_settled_meta
    );
  };

  const getOrderGross = (o) => parseFloat(o?.total_amount != null ? o.total_amount : o?.total) || 0;
  const getOrderRefund = (o) => parseFloat(o?.refunded_amount || o?.refund_details?.refunded_amount || 0) || 0;
  const getOrderNet = (o) => (o?.status === 'Refunded' || o?.status === 'Cancelled') ? 0 : Math.max(0, getOrderGross(o) - getOrderRefund(o));

  const getOrderCost = (o) => {
    if (o?.status === 'Refunded' || o?.status === 'Cancelled') return 0;
    const items = getRealItems(o);
    return items.reduce((sum, it) => {
      const prod = (products || []).find(p => String(p.id) === String(it.id) || (it.sku && p.sku === it.sku));
      const cost = parseFloat(it.cost_price ?? it.cost ?? prod?.cost_price ?? prod?.cost ?? 0) || 0;
      const qty = parseInt(it.qty || it.quantity || 1) || 1;
      return sum + cost * qty;
    }, 0);
  };

  // Match an order or log to a staff record reliably
  const resolveStaffForOrder = (o) => {
    const posMeta = Array.isArray(o.items) ? o.items.find(it => it && it.is_pos_meta) : null;
    const cashierId = o.cashier_id || posMeta?.cashier_id;
    const cashierName = o.cashier_name || o.cashier || posMeta?.cashier_name;

    if (cashierId) {
      const byId = staffList.find(s => s.id === cashierId);
      if (byId) return byId;
    }
    if (cashierName) {
      const byName = staffList.find(s => s.name === cashierName || s.username === cashierName);
      if (byName) return byName;
      return { id: `EXT_${cashierName}`, name: cashierName, role: 'CASHIER', roleLabel: 'អ្នកលក់ POS', avatar: '👤', color: 'from-slate-500 to-slate-600' };
    }
    if ((o.order_type || '').toUpperCase() === 'ONLINE') {
      return { id: 'ONLINE_STORE', name: 'Website Online 🌐', role: 'ONLINE', roleLabel: 'កុម្ម៉ង់អនឡាញ', avatar: '🌐', color: 'from-emerald-500 to-teal-600' };
    }
    return staffList[0] || { id: 'ADMIN_DEFAULT', name: activeStore?.owner_name || 'Admin / POS', role: 'ADMIN', roleLabel: 'ម្ចាស់ហាង', avatar: '👑', color: 'from-amber-500 to-orange-600' };
  };

  // Combined period orders
  const periodOrders = useMemo(() => (orders || []).filter(o => isInPeriod(o.created_at)), [orders, period]);
  const periodLogs = useMemo(() => (staffActivityLogs || []).filter(l => isInPeriod(l.created_at)), [staffActivityLogs, period]);
  const periodShifts = useMemo(() => (staffShifts || []).filter(sh => isInPeriod(sh.start_time || sh.created_at)), [staffShifts, period]);

  // Build comprehensive per-staff performance metrics
  const staffMetrics = useMemo(() => {
    const map = {};
    const ensureEntry = (s) => {
      if (!s || !s.id) return null;
      if (!map[s.id]) {
        map[s.id] = {
          id: s.id,
          name: s.name || 'Staff',
          username: s.username || '',
          phone: s.phone || '',
          role: s.role || 'STAFF',
          roleLabel: s.roleLabel || 'បុគ្គលិក',
          avatar: s.avatar || '👤',
          color: s.color || 'from-blue-500 to-indigo-600',
          active: s.active !== false,
          baseSalary: parseFloat(s.base_salary ?? s.baseSalary ?? 0) || 0,
          customCommissionRate: s.commission_rate != null ? parseFloat(s.commission_rate) : null,
          ordersCount: 0,
          refundedOrCancelledCount: 0,
          itemsSold: 0,
          revenue: 0,
          profit: 0,
          cashRevenue: 0,
          khqrRevenue: 0,
          creditRevenue: 0,
          stockActions: 0,
          orderStatusActions: 0,
          expenseActions: 0,
          refundActions: 0,
          shiftsCount: 0,
          hoursWorked: 0,
          lastActiveAt: null,
          isOnShift: false
        };
      }
      return map[s.id];
    };

    (staffList || []).forEach(s => ensureEntry(s));

    // 1. Aggregate orders
    periodOrders.forEach(o => {
      const owner = resolveStaffForOrder(o);
      if (!owner || owner.id === 'ONLINE_STORE') return; // focus staff analytics on team members
      const rec = ensureEntry(owner);
      if (!rec) return;

      if (o.status === 'Cancelled' || o.status === 'Refunded') {
        rec.refundedOrCancelledCount += 1;
      } else {
        rec.ordersCount += 1;
        if (getOrderRefund(o) > 0) rec.refundedOrCancelledCount += 1;
        const net = getOrderNet(o);
        const cost = getOrderCost(o);
        rec.revenue += net;
        rec.profit += Math.max(0, net - cost);

        const pm = (o.payment_method || o.payment || '').toUpperCase();
        if (pm.includes('KHQR') || pm.includes('ABA') || pm.includes('BAKONG') || pm.includes('ACLEDA')) {
          rec.khqrRevenue += net;
        } else if (pm.includes('CREDIT') || pm.includes('ជំពាក់')) {
          rec.creditRevenue += net;
        } else {
          rec.cashRevenue += net;
        }

        getRealItems(o).forEach(it => {
          rec.itemsSold += parseInt(it.qty || it.quantity || 1) || 1;
        });
      }

      if (!rec.lastActiveAt || new Date(o.created_at) > new Date(rec.lastActiveAt)) {
        rec.lastActiveAt = o.created_at;
      }
    });

    // 2. Aggregate non-POS work logs
    periodLogs.forEach(log => {
      const matched = staffList.find(s => s.id === log.staff_id || s.name === log.staff_name);
      const rec = matched ? ensureEntry(matched) : null;
      if (!rec) return;

      if (log.action_type === 'STOCK_UPDATE' || log.action_type === 'PRODUCT_SAVE') rec.stockActions += 1;
      else if (log.action_type === 'ORDER_STATUS') rec.orderStatusActions += 1;
      else if (log.action_type === 'EXPENSE_LOG') rec.expenseActions += 1;
      else if (log.action_type === 'REFUND') rec.refundActions += 1;

      if (!rec.lastActiveAt || new Date(log.created_at) > new Date(rec.lastActiveAt)) {
        rec.lastActiveAt = log.created_at;
      }
    });

    // 3. Aggregate shifts & hours worked
    (staffShifts || []).forEach(sh => {
      const matched = staffList.find(s => s.id === sh.staff_id || s.name === sh.staff_name);
      const rec = matched ? ensureEntry(matched) : null;
      if (!rec) return;
      if (sh.status === 'OPEN') rec.isOnShift = true;
    });

    periodShifts.forEach(sh => {
      const matched = staffList.find(s => s.id === sh.staff_id || s.name === sh.staff_name);
      const rec = matched ? ensureEntry(matched) : null;
      if (!rec) return;
      rec.shiftsCount += 1;
      const startMs = new Date(sh.start_time).getTime();
      const endMs = sh.end_time ? new Date(sh.end_time).getTime() : Date.now();
      if (!isNaN(startMs) && !isNaN(endMs) && endMs > startMs) {
        rec.hoursWorked += (endMs - startMs) / (1000 * 60 * 60);
      }
    });

    const list = Object.values(map).map(m => {
      const totalOps = m.ordersCount + m.stockActions + m.orderStatusActions + m.expenseActions;
      const aov = m.ordersCount > 0 ? m.revenue / m.ordersCount : 0;
      const rawScore = Math.min(
        100,
        Math.round(
          m.ordersCount * 5 +
          m.stockActions * 3 +
          m.orderStatusActions * 3 +
          m.expenseActions * 2 +
          m.hoursWorked * 1.5 +
          Math.min(40, m.revenue / 25)
        )
      );
      const kpiScore = totalOps > 0 || m.hoursWorked > 0 ? Math.max(15, rawScore) : 0;
      return { ...m, totalOps, aov, kpiScore };
    });

    return list.sort((a, b) => b.revenue - a.revenue || b.totalOps - a.totalOps);
  }, [staffList, periodOrders, periodLogs, periodShifts, staffShifts, products]);

  const filteredMetrics = useMemo(() => {
    if (roleFilter === 'ALL') return staffMetrics;
    return staffMetrics.filter(s => s.role === roleFilter);
  }, [staffMetrics, roleFilter]);

  const teamTotals = useMemo(() => {
    return staffMetrics.reduce(
      (acc, s) => {
        acc.revenue += s.revenue;
        acc.profit += s.profit;
        acc.orders += s.ordersCount;
        acc.items += s.itemsSold;
        acc.refunds += s.refundedOrCancelledCount;
        acc.ops += s.totalOps;
        acc.hours += s.hoursWorked;
        return acc;
      },
      { revenue: 0, profit: 0, orders: 0, items: 0, refunds: 0, ops: 0, hours: 0 }
    );
  }, [staffMetrics]);

  const championStaff = staffMetrics[0] || null;
  const maxStaffRev = Math.max(1, ...staffMetrics.map(s => s.revenue));

  // Open shifts list
  const openShifts = useMemo(() => (staffShifts || []).filter(s => s.status === 'OPEN'), [staffShifts]);
  const myOpenShift = useMemo(
    () => openShifts.find(s => s.staff_id === currentStaff?.id) || null,
    [openShifts, currentStaff?.id]
  );

  // Compute live metrics for any open shift (cash sales, khqr sales, orders since shift start)
  const computeShiftLiveNumbers = (shift) => {
    if (!shift) return { cashSales: 0, khqrSales: 0, totalSales: 0, ordersCount: 0, cashExpenses: 0, expectedCash: 0 };
    const startTs = new Date(shift.start_time).getTime();
    const endTs = shift.end_time ? new Date(shift.end_time).getTime() : Date.now();
    let cashSales = 0;
    let khqrSales = 0;
    let ordersCount = 0;

    (orders || []).forEach(o => {
      const oTs = new Date(o.created_at).getTime();
      if (isNaN(oTs) || oTs < startTs || oTs > endTs) return;
      if (o.status === 'Cancelled' || o.status === 'Refunded') return;
      const owner = resolveStaffForOrder(o);
      if (owner && owner.id !== shift.staff_id && shift.staff_role !== 'ADMIN') return;
      const net = getOrderNet(o);
      ordersCount += 1;
      const pm = (o.payment_method || o.payment || '').toUpperCase();
      if (pm.includes('KHQR') || pm.includes('ABA') || pm.includes('BAKONG')) khqrSales += net;
      else if (!pm.includes('CREDIT') && !pm.includes('ជំពាក់')) cashSales += net;
    });

    let cashExpenses = 0;
    (expenses || []).forEach(ex => {
      const exTs = new Date(ex.created_at || ex.date).getTime();
      if (isNaN(exTs) || exTs < startTs || exTs > endTs) return;
      const pm = (ex.paymentMethod || ex.payment_method || '').toUpperCase();
      if (pm.includes('CASH') || pm.includes('POS') || pm.includes('សាច់ប្រាក់') || pm === '') {
        cashExpenses += parseFloat(ex.amount || 0) || 0;
      }
    });

    const opening = parseFloat(shift.opening_cash) || 0;
    const expectedCash = Number((opening + cashSales - cashExpenses).toFixed(2));
    return {
      cashSales: Number(cashSales.toFixed(2)),
      khqrSales: Number(khqrSales.toFixed(2)),
      totalSales: Number((cashSales + khqrSales).toFixed(2)),
      ordersCount,
      cashExpenses: Number(cashExpenses.toFixed(2)),
      expectedCash
    };
  };

  // Unified Audit Timeline (real logs + historical orders/expenses fallback)
  const unifiedAuditFeed = useMemo(() => {
    const items = [...(staffActivityLogs || [])];
    const loggedOrderIds = new Set(items.filter(i => i.target_id).map(i => String(i.target_id)));

    (orders || []).slice(0, 120).forEach(o => {
      const oid = String(o.order_id || o.id || '');
      if (!oid || loggedOrderIds.has(oid)) return;
      const owner = resolveStaffForOrder(o);
      if (!owner || owner.id === 'ONLINE_STORE') return;
      items.push({
        id: `SYN_ORD_${oid}`,
        staff_id: owner.id,
        staff_name: owner.name,
        staff_role: owner.role,
        staff_avatar: owner.avatar,
        action_type: 'POS_SALE',
        title: `ចេញវិក្កយបត្រលក់ #${oid}`,
        details: `${o.customer || 'អតិថិជនទូទៅ'} • ${o.payment_method || o.payment || 'Cash'}`,
        amount: getOrderNet(o),
        target_id: oid,
        created_at: o.created_at
      });
    });

    return items
      .filter(it => {
        if (auditStaffFilter !== 'ALL' && it.staff_id !== auditStaffFilter && it.staff_name !== auditStaffFilter) return false;
        if (auditTypeFilter !== 'ALL' && it.action_type !== auditTypeFilter) return false;
        if (auditSearch.trim()) {
          const q = auditSearch.toLowerCase();
          return (
            (it.title || '').toLowerCase().includes(q) ||
            (it.details || '').toLowerCase().includes(q) ||
            (it.staff_name || '').toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .slice(0, 150);
  }, [staffActivityLogs, orders, auditStaffFilter, auditTypeFilter, auditSearch]);

  const exportPerformanceCSV = () => {
    const headers = [
      'Rank', 'Staff Name', 'Role', 'Orders', 'Items Sold', 'Revenue ($)',
      hasCostPermission ? 'Profit ($)' : 'Profit (Hidden)', 'Cash ($)', 'KHQR ($)',
      'Stock Actions', 'Order Actions', 'Hours Worked', 'KPI Score'
    ];
    const rows = staffMetrics.map((s, idx) => [
      idx + 1,
      `"${(s.name || '').replace(/"/g, '""')}"`,
      s.role,
      s.ordersCount,
      s.itemsSold,
      s.revenue.toFixed(2),
      hasCostPermission ? s.profit.toFixed(2) : 'Hidden',
      s.cashRevenue.toFixed(2),
      s.khqrRevenue.toFixed(2),
      s.stockActions,
      s.orderStatusActions,
      s.hoursWorked.toFixed(1),
      s.kpiScore
    ]);
    const csv = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const a = document.createElement('a');
    a.href = encodeURI(csv);
    a.download = `Staff_Performance_${period}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // ==================== TAB 1: PERFORMANCE ANALYTICS ====================
  if (activeSubTab === 'analytics') {
    const teamAov = teamTotals.orders > 0 ? teamTotals.revenue / teamTotals.orders : 0;
    const totalAttempts = teamTotals.orders + teamTotals.refunds;
    const refundRate = totalAttempts > 0 ? ((teamTotals.refunds / totalAttempts) * 100).toFixed(1) : '0.0';

    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        {/* Filter & Export Toolbar */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-black text-slate-500 mr-1">📅 រយៈពេល:</span>
            {[
              { id: 'today', label: 'ថ្ងៃនេះ' },
              { id: 'week', label: '៧ ថ្ងៃ' },
              { id: 'month', label: 'ខែនេះ' },
              { id: 'all', label: 'ទាំងអស់' }
            ].map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  period === p.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                }`}
              >
                {p.label}
              </button>
            ))}

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="ml-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none cursor-pointer"
            >
              <option value="ALL">តួនាទីទាំងអស់</option>
              <option value="ADMIN">👑 ម្ចាស់ហាង</option>
              <option value="CASHIER">💻 អ្នកគិតលុយ</option>
              <option value="STOCK">🗄️ អ្នកកាន់ស្តុក</option>
              <option value="MANAGER">💼 អ្នកគ្រប់គ្រង</option>
            </select>
          </div>

          <button
            type="button"
            onClick={exportPerformanceCSV}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition cursor-pointer flex items-center gap-1.5 shadow-xs self-start lg:self-auto"
          >
            <span>📥</span>
            <span>Export របាយការណ៍បុគ្គលិក (.CSV)</span>
          </button>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-gradient-to-br from-amber-500 to-orange-600 text-white p-5 rounded-3xl shadow-lg shadow-orange-500/20 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-100 block">
                  🏆 បុគ្គលិកឆ្នើម ({periodLabel})
                </span>
                <h4 className="text-lg font-black mt-1 truncate">{championStaff?.name || 'មិនទាន់មានទិន្នន័យ'}</h4>
                <span className="text-[11px] font-bold text-amber-100 block truncate">
                  {championStaff?.roleLabel || '—'}
                </span>
              </div>
              <span className="w-11 h-11 rounded-2xl bg-white/20 flex items-center justify-center text-2xl shrink-0">
                {championStaff?.avatar || '👑'}
              </span>
            </div>
            <div className="mt-4 pt-3 border-t border-white/25 flex items-end justify-between">
              <div>
                <span className="text-[10px] text-amber-100 block font-bold">ចំណូលលក់បាន</span>
                <span className="text-2xl font-black font-mono">${(championStaff?.revenue || 0).toFixed(2)}</span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white text-orange-700 text-[10px] font-black">
                KPI {championStaff?.kpiScore || 0}/100
              </span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-black text-slate-400 uppercase block">💰 ចំណូលក្រុមការងារសរុប</span>
              <p className="text-2xl sm:text-3xl font-black text-slate-900 font-mono mt-1">
                ${teamTotals.revenue.toFixed(2)}
              </p>
              <span className="text-[11px] font-bold text-emerald-600 block mt-1">
                {hasCostPermission
                  ? `ចំណេញដុល: +$${teamTotals.profit.toFixed(2)}`
                  : '🔒 ចំណេញ/ថ្លៃដើមត្រូវបានលាក់'}
              </span>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-bold text-slate-500 flex justify-between">
              <span>វិក្កយបត្រ: <b>{teamTotals.orders}</b></span>
              <span>ទំនិញលក់: <b>{teamTotals.items}</b></span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-black text-slate-400 uppercase block">⚡ សកម្មភាពការងារសរុប (Tasks)</span>
              <p className="text-2xl sm:text-3xl font-black text-indigo-600 font-mono mt-1">
                {teamTotals.ops.toLocaleString()} <span className="text-sm font-bold">ដង</span>
              </p>
              <span className="text-[11px] font-bold text-slate-500 block mt-1">
                រួមទាំង POS, កែស្ថានភាព Order, ស្តុក និងចំណាយ
              </span>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-bold text-slate-500 flex justify-between">
              <span>វេន Shift សរុប: <b>{periodShifts.length}</b></span>
              <span>ម៉ោងធ្វើការ: <b>{teamTotals.hours.toFixed(1)}h</b></span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-black text-slate-400 uppercase block">📈 មធ្យមភាគ ១ វិក្កយបត្រ (AOV)</span>
              <p className="text-2xl sm:text-3xl font-black text-blue-600 font-mono mt-1">
                ${teamAov.toFixed(2)}
              </p>
              <span className="text-[11px] font-bold text-slate-500 block mt-1">
                កំពុងប្រចាំការ (On Shift): <b className="text-emerald-600">{openShifts.length} នាក់</b>
              </span>
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-bold text-slate-500 flex justify-between">
              <span>Refund / បោះបង់: <b className={Number(refundRate) > 10 ? 'text-rose-600' : 'text-slate-800'}>{teamTotals.refunds} ({refundRate}%)</b></span>
            </div>
          </div>
        </div>

        {/* Visual Bar Comparison */}
        <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-black text-sm text-slate-900">📊 ក្រាហ្វប្រៀបធៀបស្នាដៃលក់ & ការងារតាមបុគ្គលិក</h4>
              <p className="text-xs text-slate-400">បង្ហាញពីចំណែកចំណូល និងសន្ទុះការងាររបស់បុគ្គលិកម្នាក់ៗ ({periodLabel})</p>
            </div>
          </div>
          <div className="space-y-3">
            {filteredMetrics.map(s => {
              const pct = Math.max(2, Math.round((s.revenue / maxStaffRev) * 100));
              const revShare = teamTotals.revenue > 0 ? Math.round((s.revenue / teamTotals.revenue) * 100) : 0;
              return (
                <div key={s.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span>{s.avatar}</span>
                      <span className="font-black text-slate-800 truncate">{s.name}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {s.role}
                      </span>
                      {s.isOnShift && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 animate-pulse">
                          🟢 On Shift
                        </span>
                      )}
                    </div>
                    <div className="font-mono font-black text-slate-800 shrink-0">
                      ${s.revenue.toFixed(2)} <span className="text-[10px] text-slate-400">({revShare}%) • {s.totalOps} Tasks</span>
                    </div>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${s.color || 'from-blue-500 to-indigo-600'} transition-all duration-500`}
                      style={{ width: `${s.revenue > 0 ? pct : Math.min(35, s.kpiScore)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Full Performance Matrix Table */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h4 className="font-black text-sm text-slate-900">🏅 តារាងវិភាគលម្អិតស្នាដៃបុគ្គលិកគ្រប់តួនាទី (Full KPI Matrix)</h4>
              <p className="text-xs text-slate-400">តាមដានទាំងអ្នកលក់ POS, អ្នកដឹក/រៀប Order, និងអ្នកកាន់ស្តុក</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] text-slate-500 font-black uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-center">Rank</th>
                  <th className="px-4 py-3">បុគ្គលិក</th>
                  <th className="px-4 py-3 text-center">វិក្កយបត្រ POS</th>
                  <th className="px-4 py-3 text-center">ទំនិញលក់</th>
                  <th className="px-4 py-3 text-right">ចំណូលលក់ ($)</th>
                  <th className="px-4 py-3 text-center">Cash / KHQR</th>
                  <th className="px-4 py-3 text-center">ស្តុក & Order Tasks</th>
                  <th className="px-4 py-3 text-center">Refund/Cancel</th>
                  <th className="px-4 py-3 text-center">ម៉ោង Shift</th>
                  <th className="px-4 py-3 text-center">ពិន្ទុ KPI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredMetrics.map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3.5 text-center font-black">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <span className={`w-9 h-9 rounded-xl bg-gradient-to-br ${s.color} text-white flex items-center justify-center text-base shrink-0`}>
                          {s.avatar}
                        </span>
                        <div>
                          <div className="font-black text-slate-900 flex items-center gap-1.5">
                            <span>{s.name}</span>
                            {s.isOnShift && <span className="w-2 h-2 rounded-full bg-emerald-500" title="កំពុងធ្វើការ" />}
                          </div>
                          <span className="text-[10px] text-slate-400">{s.roleLabel}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono font-bold text-slate-800">
                      {s.ordersCount} <span className="text-[10px] text-slate-400">(AOV ${s.aov.toFixed(1)})</span>
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono font-bold text-slate-700">{s.itemsSold}</td>
                    <td className="px-4 py-3.5 text-right font-mono font-black text-emerald-700">
                      ${s.revenue.toFixed(2)}
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono text-[11px]">
                      <span className="text-emerald-700 font-bold">💵 ${s.cashRevenue.toFixed(0)}</span>
                      <span className="text-slate-300 mx-1">/</span>
                      <span className="text-blue-600 font-bold">📱 ${s.khqrRevenue.toFixed(0)}</span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <div className="flex items-center justify-center gap-1 text-[10px] font-bold">
                        <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200" title="កែស្តុក/ទំនិញ">
                          📦 {s.stockActions}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200" title="ប្ដូរស្ថានភាព Order">
                          🚚 {s.orderStatusActions}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200" title="កត់ចំណាយ">
                          💸 {s.expenseActions}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        s.refundedOrCancelledCount > 0 ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-500'
                      }`}>
                        {s.refundedOrCancelledCount} ដង
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono font-bold text-slate-700">
                      {s.hoursWorked.toFixed(1)}h <span className="text-[10px] text-slate-400">({s.shiftsCount})</span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className={`px-2.5 py-1 rounded-xl font-black text-[11px] font-mono ${
                        s.kpiScore >= 70 ? 'bg-emerald-100 text-emerald-800' :
                        s.kpiScore >= 35 ? 'bg-amber-100 text-amber-800' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        ⭐ {s.kpiScore}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ==================== TAB 2: SHIFTS & CASH DRAWER CONTROL ====================
  if (activeSubTab === 'shifts') {
    const selectedTargetStaff = staffList.find(s => s.id === (shiftStaffId || currentStaff?.id)) || currentStaff || staffList[0];
    const targetOpenShift = openShifts.find(s => s.staff_id === selectedTargetStaff?.id) || null;
    const liveInfo = computeShiftLiveNumbers(targetOpenShift || myOpenShift);

    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        {/* Live Shift Control Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Open / Active Shift Card */}
          <div className="lg:col-span-5 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white p-6 rounded-3xl border border-slate-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-xl">
                  ⏱️
                </span>
                <div>
                  <h4 className="font-black text-sm text-white">គ្រប់គ្រងវេនការងារ & ថតលុយ (Shift Control)</h4>
                  <p className="text-[11px] text-slate-400">បើក/បិទវេន និងផ្ទៀងផ្ទាត់សាច់ប្រាក់ក្នុងថត POS</p>
                </div>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                openShifts.length > 0 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
              }`}>
                {openShifts.length} វេនកំពុងបើក
              </span>
            </div>

            {currentStaff?.role === 'ADMIN' && (
              <div>
                <label className="text-[10px] font-black uppercase text-slate-400 block mb-1">
                  ជ្រើសរើសបុគ្គលិកសម្រាប់បើក/បិទវេន:
                </label>
                <select
                  value={shiftStaffId || currentStaff?.id || ''}
                  onChange={(e) => setShiftStaffId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
                >
                  {staffList.filter(s => s.active !== false).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.avatar} {s.name} ({s.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetOpenShift ? (
              <div className="bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-emerald-400 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    <span>🟢 កំពុងប្រចាំវេន: {targetOpenShift.staff_name}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    ចាប់ផ្ដើម: {new Date(targetOpenShift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center font-mono">
                  <div className="bg-slate-950 p-2 rounded-xl border border-slate-800">
                    <span className="text-[9px] text-slate-400 font-sans block">ប្រាក់ដើមថត</span>
                    <b className="text-sm text-amber-300">${Number(targetOpenShift.opening_cash || 0).toFixed(2)}</b>
                  </div>
                  <div className="bg-slate-950 p-2 rounded-xl border border-slate-800">
                    <span className="text-[9px] text-slate-400 font-sans block">លក់ Cash</span>
                    <b className="text-sm text-emerald-400">+${liveInfo.cashSales.toFixed(2)}</b>
                  </div>
                  <div className="bg-slate-950 p-2 rounded-xl border border-slate-800">
                    <span className="text-[9px] text-slate-400 font-sans block">លុយត្រូវមាន</span>
                    <b className="text-sm text-white">${liveInfo.expectedCash.toFixed(2)}</b>
                  </div>
                </div>

                {closingShiftId === targetOpenShift.id ? (
                  <div className="space-y-2.5 pt-2 border-t border-slate-800">
                    <div>
                      <label className="text-[11px] font-bold text-amber-300 block mb-1">
                        💵 រាប់លុយសាច់ប្រាក់ជាក់ស្តែងក្នុងថត ($ USD) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={closingCashInput}
                        onChange={(e) => setClosingCashInput(e.target.value)}
                        placeholder={liveInfo.expectedCash.toFixed(2)}
                        className="w-full bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-xl px-3 py-2 text-sm font-mono font-black text-white outline-none"
                      />
                    </div>
                    {closingCashInput !== '' && (() => {
                      const diff = Number((parseFloat(closingCashInput || 0) - liveInfo.expectedCash).toFixed(2));
                      return (
                        <div className={`p-2 rounded-xl text-xs font-black text-center ${
                          diff === 0 ? 'bg-emerald-500/20 text-emerald-300' :
                          diff > 0 ? 'bg-blue-500/20 text-blue-300' :
                          'bg-rose-500/20 text-rose-300'
                        }`}>
                          {diff === 0 ? '✓ លុយក្នុងថតត្រូវគ្នា 100% ($0.00)' : diff > 0 ? `លើសលុយ +$${diff.toFixed(2)}` : `⚠️ ខ្វះលុយ -$${Math.abs(diff).toFixed(2)}`}
                        </div>
                      );
                    })()}
                    <input
                      type="text"
                      value={closingNoteInput}
                      onChange={(e) => setClosingNoteInput(e.target.value)}
                      placeholder="កំណត់ត្រាបិទវេន (ឧ. ប្រគល់លុយទៅម្ចាស់ហាង...)"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setClosingShiftId(null)}
                        className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                      >
                        បោះបង់
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (closingCashInput === '') return alert('សូមបញ្ចូលចំនួនសាច់ប្រាក់ដែលរាប់ឃើញ!');
                          onCloseShift?.(targetOpenShift.id, parseFloat(closingCashInput) || 0, closingNoteInput, liveInfo);
                          setClosingShiftId(null);
                          setClosingCashInput('');
                          setClosingNoteInput('');
                        }}
                        className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer"
                      >
                        ✓ បញ្ជាក់បិទវេន
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setClosingShiftId(targetOpenShift.id);
                      setClosingCashInput(liveInfo.expectedCash.toFixed(2));
                      setClosingNoteInput('');
                    }}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-700 hover:to-orange-700 text-white text-xs font-black shadow-md transition cursor-pointer"
                  >
                    🔴 បិទវេន & ផ្ទៀងផ្ទាត់សាច់ប្រាក់ (Close Shift)
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-3">
                <p className="text-xs text-slate-300 font-bold">
                  បុគ្គលិក <b className="text-amber-300">{selectedTargetStaff?.name}</b> មិនទាន់បើកវេនការងារទេ។
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">ប្រាក់អាប់ដើមថត ($ Float)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={openingCashInput}
                      onChange={(e) => setOpeningCashInput(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono font-black text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 block mb-1">សម្គាល់វេន (ព្រឹក/ល្ងាច)</label>
                    <input
                      type="text"
                      value={openingNoteInput}
                      onChange={(e) => setOpeningNoteInput(e.target.value)}
                      placeholder="ឧ. វេនព្រឹក 8:00-17:00"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onStartShift?.(selectedTargetStaff, parseFloat(openingCashInput) || 0, openingNoteInput);
                    setOpeningNoteInput('');
                  }}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-black shadow-md transition cursor-pointer"
                >
                  🟢 ចាប់ផ្ដើមវេនការងារ (Clock In & Open Drawer)
                </button>
              </div>
            )}
          </div>

          {/* Open Shifts & Summary Right Column */}
          <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
              <span>🟢</span>
              <span>បុគ្គលិកកំពុងប្រចាំការពេលនេះ ({openShifts.length})</span>
            </h4>
            {openShifts.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs space-y-1 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <span className="text-3xl block">⏱️</span>
                <p className="font-bold text-slate-600">មិនទាន់មានវេនណាមួយកំពុងបើកនៅឡើយទេ</p>
                <p>ចុច &quot;ចាប់ផ្ដើមវេនការងារ&quot; ខាងឆ្វេងដើម្បីកត់ត្រាម៉ោងចូលធ្វើការ និងប្រាក់ដើមថត POS</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {openShifts.map(sh => {
                  const live = computeShiftLiveNumbers(sh);
                  const hrs = ((Date.now() - new Date(sh.start_time).getTime()) / (1000 * 60 * 60)).toFixed(1);
                  return (
                    <div key={sh.id} className="p-4 rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">{sh.staff_avatar || '👤'}</span>
                          <div>
                            <p className="font-black text-xs text-slate-900">{sh.staff_name}</p>
                            <p className="text-[10px] text-slate-500">ចាប់ផ្ដើម: {new Date(sh.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({hrs}h)</p>
                          </div>
                        </div>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">OPEN</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px] bg-white p-2 rounded-xl border border-emerald-100">
                        <div>
                          <span className="text-[9px] text-slate-400 font-sans block">Float</span>
                          <b>${Number(sh.opening_cash || 0).toFixed(2)}</b>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 font-sans block">Cash Sales</span>
                          <b className="text-emerald-700">+${live.cashSales.toFixed(2)}</b>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 font-sans block">Orders</span>
                          <b>{live.ordersCount}</b>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Shift History Table */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h4 className="font-black text-sm text-slate-900">📜 ប្រវត្តិវេនការងារ & ផ្ទៀងផ្ទាត់ថតលុយ (Shift & Drawer History)</h4>
          </div>
          {staffShifts.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              មិនទាន់មានប្រវត្តិបើក/បិទវេនការងារនៅឡើយទេ
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">បុគ្គលិក</th>
                    <th className="px-4 py-3">ម៉ោងចូល - ចេញ</th>
                    <th className="px-4 py-3 text-center">រយៈពេល</th>
                    <th className="px-4 py-3 text-right">ដើមថត</th>
                    <th className="px-4 py-3 text-right">លក់ Cash / KHQR</th>
                    <th className="px-4 py-3 text-right">ត្រូវមាន</th>
                    <th className="px-4 py-3 text-right">រាប់ជាក់ស្តែង</th>
                    <th className="px-4 py-3 text-center">លើស / ខ្វះ</th>
                    <th className="px-4 py-3">សម្គាល់</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {staffShifts.map(sh => {
                    const endTs = sh.end_time ? new Date(sh.end_time).getTime() : Date.now();
                    const hrs = ((endTs - new Date(sh.start_time).getTime()) / (1000 * 60 * 60)).toFixed(1);
                    const variance = Number(sh.variance || 0);
                    return (
                      <tr key={sh.id} className="hover:bg-slate-50 transition">
                        <td className="px-4 py-3 font-black text-slate-900 whitespace-nowrap">
                          {sh.staff_avatar || '👤'} {sh.staff_name}
                        </td>
                        <td className="px-4 py-3 text-[11px] font-mono text-slate-600 whitespace-nowrap">
                          {new Date(sh.start_time).toLocaleDateString('en-GB')} {new Date(sh.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {' ➔ '}
                          {sh.end_time ? new Date(sh.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'កំពុងបើក'}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold">{hrs}h</td>
                        <td className="px-4 py-3 text-right font-mono">${Number(sh.opening_cash || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono text-[11px]">
                          <span className="text-emerald-700">${Number(sh.cash_sales || 0).toFixed(2)}</span>
                          {' / '}
                          <span className="text-blue-600">${Number(sh.khqr_sales || 0).toFixed(2)}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold">${Number(sh.expected_cash || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono font-black text-slate-900">
                          {sh.status === 'OPEN' ? '—' : `$${Number(sh.actual_cash || 0).toFixed(2)}`}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {sh.status === 'OPEN' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700">🟢 OPEN</span>
                          ) : variance === 0 ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">✓ $0.00</span>
                          ) : (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              variance > 0 ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}>
                              {variance > 0 ? `+$${variance.toFixed(2)}` : `-$${Math.abs(variance).toFixed(2)}`}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-500 max-w-[180px] truncate">{sh.notes || '—'}</td>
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

  // ==================== TAB 3: WORK AUDIT LOG TIMELINE ====================
  if (activeSubTab === 'audit') {
    return (
      <div className="space-y-5 animate-in fade-in duration-200">
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="font-black text-sm text-slate-900">📋 កំណត់ត្រាសកម្មភាពការងារបុគ្គលិក (Real-Time Work Audit Log)</h4>
              <p className="text-xs text-slate-400">តាមដានរាល់សកម្មភាព៖ ចេញវិក្កយបត្រ POS, កែស្ថានភាព Order, កែស្តុក, កត់ចំណាយ និងបើក/បិទវេន</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={auditStaffFilter}
                onChange={(e) => setAuditStaffFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
              >
                <option value="ALL">បុគ្គលិកទាំងអស់</option>
                {staffList.map(s => (
                  <option key={s.id} value={s.id}>{s.avatar} {s.name}</option>
                ))}
              </select>
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="🔍 ស្វែងរកសកម្មភាព..."
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none w-44"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: 'ទាំងអស់' },
              { id: 'POS_SALE', label: '💻 លក់ POS' },
              { id: 'ORDER_STATUS', label: '🚚 ស្ថានភាព Order' },
              { id: 'STOCK_UPDATE', label: '📦 ចលនាស្តុក' },
              { id: 'PRODUCT_SAVE', label: '🏷️ ទំនិញ' },
              { id: 'PRODUCT_DELETE', label: '🗑️ លុបទំនិញ' },
              { id: 'REFUND', label: '🔄 Refund' },
              { id: 'EXPENSE_LOG', label: '💸 ចំណាយ' },
              { id: 'SHIFT_OPEN', label: '🟢 បើកវេន' },
              { id: 'SHIFT_CLOSE', label: '🔴 បិទវេន' }
            ].map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAuditTypeFilter(t.id)}
                className={`px-3 py-1 rounded-xl text-[11px] font-black transition cursor-pointer ${
                  auditTypeFilter === t.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
          {unifiedAuditFeed.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              មិនទាន់មានកំណត់ត្រាសកម្មភាពដែលត្រូវនឹងការស្វែងរកនេះទេ
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {unifiedAuditFeed.map(item => {
                const meta = ACTION_META[item.action_type] || { label: item.action_type, icon: '📌', badge: 'bg-slate-100 text-slate-700 border-slate-200' };
                return (
                  <div key={item.id} className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-2xl bg-slate-100 flex items-center justify-center text-base shrink-0">
                        {item.staff_avatar || meta.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-xs text-slate-900">{item.staff_name || 'Staff'}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${meta.badge}`}>
                            {meta.icon} {meta.label}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {item.created_at ? new Date(item.created_at).toLocaleString('en-GB', { hour12: false }) : ''}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-800 mt-0.5">{item.title}</p>
                        {item.details && <p className="text-[11px] text-slate-500 mt-0.5">{item.details}</p>}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2 self-end sm:self-center">
                      {item.qty != null && item.qty !== 0 && (
                        <span className="px-2.5 py-1 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 font-mono text-[11px] font-black">
                          {item.qty > 0 ? `+${item.qty}` : item.qty} ឯកតា
                        </span>
                      )}
                      {item.amount != null && Number(item.amount) > 0 && (
                        <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-xs font-black">
                          ${Number(item.amount).toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== TAB 4: PAYROLL & COMMISSION TRACKER ====================
  const payrollRows = staffMetrics.map(s => {
    const rate = s.customCommissionRate != null ? s.customCommissionRate : globalCommissionRate;
    const commission = Number(((s.revenue * rate) / 100).toFixed(2));
    const adj = payrollAdj[s.id] || { bonus: '', deduction: '' };
    const bonus = parseFloat(adj.bonus) || 0;
    const deduction = parseFloat(adj.deduction) || 0;
    const netPay = Math.max(0, Number((s.baseSalary + commission + bonus - deduction).toFixed(2)));
    return { ...s, rate, commission, bonus, deduction, netPay };
  });

  const totalPayrollCost = payrollRows.reduce((sum, r) => sum + r.netPay, 0);

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-purple-950 text-white p-5 sm:p-6 rounded-3xl border border-indigo-500/30 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
            💵 Payroll & Commission Engine ({periodLabel})
          </span>
          <h4 className="text-lg sm:text-xl font-black mt-0.5">
            តារាងគណនាប្រាក់បៀវត្សរ៍ + ប្រាក់រង្វាន់ Commission បុគ្គលិក
          </h4>
          <p className="text-xs text-slate-300 mt-1">
            សរុបត្រូវបើកជូនក្រុមការងារ: <b className="text-emerald-400 font-mono text-base">${totalPayrollCost.toFixed(2)}</b>{' '}
            <span className="text-slate-400">(≈ ៛{Math.round(totalPayrollCost * 4100).toLocaleString()})</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
          >
            <option value="month">📅 ខែនេះ</option>
            <option value="week">📅 ៧ ថ្ងៃ</option>
            <option value="today">📅 ថ្ងៃនេះ</option>
            <option value="all">📅 ទាំងអស់</option>
          </select>
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs">
            <span className="text-slate-400 font-bold">Default Comm:</span>
            <input
              type="number"
              min="0"
              max="50"
              step="0.5"
              value={globalCommissionRate}
              onChange={(e) => setGlobalCommissionRate(Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-12 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-0.5 text-center font-mono font-black text-amber-300 outline-none"
            />
            <span className="text-amber-300 font-black">%</span>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">បុគ្គលិក</th>
                <th className="px-4 py-3 text-right">ប្រាក់ខែគោល ($)</th>
                <th className="px-4 py-3 text-center">អត្រា Comm (%)</th>
                <th className="px-4 py-3 text-right">លក់បាន ($)</th>
                <th className="px-4 py-3 text-right">Commission ($)</th>
                <th className="px-4 py-3 text-center">Bonus (+)</th>
                <th className="px-4 py-3 text-center">កាត់ប្រាក់ (-)</th>
                <th className="px-4 py-3 text-right">ប្រាក់ត្រូវបើកសរុប</th>
                <th className="px-4 py-3 text-right">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {payrollRows.map(r => {
                const isEditing = editingPayrollId === r.id;
                const adj = payrollAdj[r.id] || { bonus: '', deduction: '' };
                return (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span>{r.avatar}</span>
                        <div>
                          <p className="font-black text-slate-900">{r.name}</p>
                          <p className="text-[10px] text-slate-400">{r.roleLabel}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={editBaseSalary}
                          onChange={(e) => setEditBaseSalary(e.target.value)}
                          className="w-20 border border-blue-400 rounded-lg px-2 py-1 text-right font-mono font-black outline-none"
                        />
                      ) : (
                        `$${r.baseSalary.toFixed(2)}`
                      )}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-bold">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="0.5"
                          value={editCommRate}
                          onChange={(e) => setEditCommRate(e.target.value)}
                          className="w-16 border border-blue-400 rounded-lg px-2 py-1 text-center font-mono font-black outline-none"
                        />
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                          {r.rate}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">${r.revenue.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-purple-700">+${r.commission.toFixed(2)}</td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={adj.bonus}
                        onChange={(e) => setPayrollAdj(prev => ({ ...prev, [r.id]: { ...(prev[r.id] || {}), bonus: e.target.value } }))}
                        className="w-16 bg-emerald-50/50 border border-emerald-200 rounded-lg px-2 py-1 text-center font-mono font-bold text-emerald-700 outline-none"
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={adj.deduction}
                        onChange={(e) => setPayrollAdj(prev => ({ ...prev, [r.id]: { ...(prev[r.id] || {}), deduction: e.target.value } }))}
                        className="w-16 bg-rose-50/50 border border-rose-200 rounded-lg px-2 py-1 text-center font-mono font-bold text-rose-700 outline-none"
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-black text-emerald-700 text-sm">
                      ${r.netPay.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      {isEditing ? (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateStaffPayroll?.(r.id, parseFloat(editBaseSalary) || 0, editCommRate === '' ? null : parseFloat(editCommRate));
                            setEditingPayrollId(null);
                          }}
                          className="px-2.5 py-1 rounded-xl bg-blue-600 text-white font-black text-[10px] cursor-pointer"
                        >
                          💾 រក្សាទុក
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPayrollId(r.id);
                            setEditBaseSalary(String(r.baseSalary || 0));
                            setEditCommRate(r.customCommissionRate != null ? String(r.customCommissionRate) : '');
                          }}
                          className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px] cursor-pointer"
                        >
                          ⚙️ កំណត់ប្រាក់ខែ
                        </button>
                      )}
                      {r.netPay > 0 && (
                        <button
                          type="button"
                          onClick={() => onRecordPayrollExpense?.(r, r.netPay, periodLabel)}
                          className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] cursor-pointer"
                        >
                          💸 កត់ចំណាយប្រាក់ខែ
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
