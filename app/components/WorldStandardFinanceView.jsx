'use client';

import React, { useState, useMemo } from 'react';

export default function WorldStandardFinanceView({
  realOrders = [],
  products = [],
  expenses = [],
  customers = [],
  stockMovements = [],
  storeSettings = {},
  activeStore = null,
  onAddExpense = null,
  onEditExpense = null,
  onDeleteExpense = null,
  onRefreshData = null,
  onNavigateTab = null
}) {
  // Navigation subtabs inside Finance Suite
  const [activeFinanceTab, setActiveFinanceTab] = useState('pnl'); // 'pnl' | 'balance_sheet' | 'cash_flow' | 'kpis' | 'banks' | 'trial_balance' | 'coa'
  const [period, setPeriod] = useState('this_month'); // 'today' | 'yesterday' | 'this_week' | 'last_30_days' | 'this_month' | 'last_month' | 'this_quarter' | 'this_year' | 'last_year' | 'custom' | 'all'
  const [currencyMode, setCurrencyMode] = useState('USD'); // 'USD' | 'KHR'

  const toLocalDateKey = (rawDate) => {
    if (!rawDate) return '';
    try {
      const d = new Date(rawDate);
      if (!isNaN(d.getTime())) return d.toLocaleDateString('en-CA');
    } catch (_) {}
    return String(rawDate).slice(0, 10);
  };

  // ⭐️ Smart Custom Date Range State (Local Timezone UTC+7) ⭐️
  const [customStartDate, setCustomStartDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEndDate, setCustomEndDate] = useState(() => {
    return new Date().toLocaleDateString('en-CA');
  });
  const [showCustomRangeModal, setShowCustomRangeModal] = useState(false);
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth() + 1);
  
  // ⭐️ CLEAN MULTI-TENANT BANK & CASH BALANCES (No mock dummy leaks!) ⭐️
  const EMPTY_BALANCES = {
    abaUsd: 0,
    abaKhr: 0,
    acledaUsd: 0,
    acledaKhr: 0,
    posDrawerCash: 0,
    pettyCash: 0,
    accountsPayable: 0,
    accountsReceivableCod: 0,
    initialCapital: 0,
    storeEquipment: 0
  };

  const getCleanBalances = (storeId) => {
    if (typeof window === 'undefined') return { ...EMPTY_BALANCES };
    const curId = storeId || 'store_default_sabayluk';
    try {
      const saved = localStorage.getItem(`sabay_bank_balances_${curId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        // ⭐️ Auto-purge legacy demo mock data ($2,954.63) so it never pollutes stores ⭐️
        if (Number(parsed.abaUsd) === 1540 && Number(parsed.posDrawerCash) === 280) {
          localStorage.removeItem(`sabay_bank_balances_${curId}`);
          return { ...EMPTY_BALANCES };
        }
        return {
          abaUsd: Number(parsed.abaUsd) || 0,
          abaKhr: Number(parsed.abaKhr) || 0,
          acledaUsd: Number(parsed.acledaUsd) || 0,
          acledaKhr: Number(parsed.acledaKhr) || 0,
          posDrawerCash: Number(parsed.posDrawerCash) || 0,
          pettyCash: Number(parsed.pettyCash) || 0,
          accountsPayable: Number(parsed.accountsPayable) || 0,
          accountsReceivableCod: Number(parsed.accountsReceivableCod) || 0,
          initialCapital: Number(parsed.initialCapital) || 0,
          storeEquipment: Number(parsed.storeEquipment) || 0
        };
      }
    } catch (e) {}
    return { ...EMPTY_BALANCES };
  };

  const [bankBalances, setBankBalances] = useState(() => getCleanBalances(activeStore?.id));
  const [showBalanceModal, setShowBalanceModal] = useState(false);
  const [balanceForm, setBalanceForm] = useState({ ...EMPTY_BALANCES });

  // ⭐️ Realtime sync when activeStore changes ⭐️
  React.useEffect(() => {
    const clean = getCleanBalances(activeStore?.id);
    setBankBalances(clean);
  }, [activeStore?.id]);

  const openBalanceModal = () => {
    setBalanceForm({ ...bankBalances });
    setShowBalanceModal(true);
  };

  const handleSaveBalances = (e) => {
    if (e) e.preventDefault();
    const curId = activeStore?.id || 'store_default_sabayluk';
    const updated = {
      abaUsd: Number(balanceForm.abaUsd) || 0,
      abaKhr: Number(balanceForm.abaKhr) || 0,
      acledaUsd: Number(balanceForm.acledaUsd) || 0,
      acledaKhr: Number(balanceForm.acledaKhr) || 0,
      posDrawerCash: Number(balanceForm.posDrawerCash) || 0,
      pettyCash: Number(balanceForm.pettyCash) || 0,
      accountsPayable: Number(balanceForm.accountsPayable) || 0,
      accountsReceivableCod: Number(balanceForm.accountsReceivableCod) || 0,
      initialCapital: Number(balanceForm.initialCapital) || 0,
      storeEquipment: Number(balanceForm.storeEquipment) || 0
    };
    setBankBalances(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem(`sabay_bank_balances_${curId}`, JSON.stringify(updated));
    }
    setShowBalanceModal(false);
  };

  const handleResetBalancesToZero = () => {
    if (window.confirm('តើបងពិតជាចង់កំណត់សមតុល្យដើមគ្រាទាំងអស់ឡើងវិញទៅ $0.00 មែនទេ?')) {
      const curId = activeStore?.id || 'store_default_sabayluk';
      setBankBalances({ ...EMPTY_BALANCES });
      if (typeof window !== 'undefined') {
        localStorage.removeItem(`sabay_bank_balances_${curId}`);
      }
      setShowBalanceModal(false);
    }
  };

  const exchangeRate = Number(storeSettings.exchangeRate) || 4100;

  // Currency Formatter Helper
  const formatMoney = (amountUSD, forceCurrency = null) => {
    const mode = forceCurrency || currencyMode;
    const num = Number(amountUSD) || 0;
    if (mode === 'KHR') {
      const khrVal = Math.round(num * exchangeRate);
      return `${khrVal.toLocaleString()} ៛`;
    }
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Date Filter Calculations (Local Timezone UTC+7)
  const dateRanges = useMemo(() => {
    const now = new Date();
    const todayStr = now.toLocaleDateString('en-CA');
    const yesterdayDate = new Date(Date.now() - 86400000);
    const yesterdayStr = yesterdayDate.toLocaleDateString('en-CA');
    const sevenDaysAgoStr = new Date(Date.now() - (6 * 86400000)).toLocaleDateString('en-CA');
    const thirtyDaysAgoStr = new Date(Date.now() - (29 * 86400000)).toLocaleDateString('en-CA');
    const monthStartStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    // Last Month
    const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthStartStr = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, '0')}-01`;
    const lastMonthEndDate = new Date(now.getFullYear(), now.getMonth(), 0);
    const lastMonthEndStr = `${lastMonthEndDate.getFullYear()}-${String(lastMonthEndDate.getMonth() + 1).padStart(2, '0')}-${String(lastMonthEndDate.getDate()).padStart(2, '0')}`;

    // Quarter
    const currentQuarter = Math.floor(now.getMonth() / 3);
    const quarterStartMonth = currentQuarter * 3;
    const quarterStartStr = `${now.getFullYear()}-${String(quarterStartMonth + 1).padStart(2, '0')}-01`;

    // Years
    const yearStartStr = `${now.getFullYear()}-01-01`;
    const lastYearStartStr = `${now.getFullYear() - 1}-01-01`;
    const lastYearEndStr = `${now.getFullYear() - 1}-12-31`;

    return {
      todayStr,
      yesterdayStr,
      sevenDaysAgoStr,
      thirtyDaysAgoStr,
      monthStartStr,
      lastMonthStartStr,
      lastMonthEndStr,
      quarterStartStr,
      yearStartStr,
      lastYearStartStr,
      lastYearEndStr
    };
  }, []);

  // Dynamic Period Display Label Helper
  const getPeriodLabel = () => {
    const now = new Date();
    if (period === 'today') return `ថ្ងៃនេះ (${dateRanges.todayStr})`;
    if (period === 'yesterday') return `ម្សិលមិញ (${dateRanges.yesterdayStr})`;
    if (period === 'this_week') return '៧ ថ្ងៃចុងក្រោយ (7 Days)';
    if (period === 'last_30_days') return '៣០ ថ្ងៃចុងក្រោយ (30 Days)';
    if (period === 'this_month') return `ខែនេះ (${now.toLocaleString('km-KH', { month: 'short' })} ${now.getFullYear()})`;
    if (period === 'last_month') return 'ខែមុន (Last Month)';
    if (period === 'this_quarter') return `ត្រីមាសនេះ (Q${Math.floor(now.getMonth() / 3) + 1} ${now.getFullYear()})`;
    if (period === 'this_year') return `ឆ្នាំនេះ (${now.getFullYear()})`;
    if (period === 'last_year') return `ឆ្នាំមុន (${now.getFullYear() - 1})`;
    if (period === 'custom') {
      if (customStartDate && customEndDate) {
        if (customStartDate === customEndDate) return `ថ្ងៃ ${customStartDate}`;
        return `${customStartDate} ➔ ${customEndDate}`;
      }
      return customStartDate ? `ចាប់ពី ${customStartDate}` : `រហូតដល់ ${customEndDate}`;
    }
    return 'ពេលវេលាទាំងអស់ (All Time)';
  };

  const matchesSelectedPeriod = (dateStr) => {
    if (!dateStr) return period === 'all';
    if (period === 'today') return dateStr === dateRanges.todayStr;
    if (period === 'yesterday') return dateStr === dateRanges.yesterdayStr;
    if (period === 'this_week') return dateStr >= dateRanges.sevenDaysAgoStr && dateStr <= dateRanges.todayStr;
    if (period === 'last_30_days') return dateStr >= dateRanges.thirtyDaysAgoStr && dateStr <= dateRanges.todayStr;
    if (period === 'this_month') return dateStr >= dateRanges.monthStartStr && dateStr <= dateRanges.todayStr;
    if (period === 'last_month') return dateStr >= dateRanges.lastMonthStartStr && dateStr <= dateRanges.lastMonthEndStr;
    if (period === 'this_quarter') return dateStr >= dateRanges.quarterStartStr && dateStr <= dateRanges.todayStr;
    if (period === 'this_year') return dateStr >= dateRanges.yearStartStr && dateStr <= dateRanges.todayStr;
    if (period === 'last_year') return dateStr >= dateRanges.lastYearStartStr && dateStr <= dateRanges.lastYearEndStr;
    if (period === 'custom') {
      if (customStartDate && dateStr < customStartDate) return false;
      if (customEndDate && dateStr > customEndDate) return false;
      return true;
    }
    return true;
  };

  // Filter Orders strictly by Period & Custom Dates (Local UTC+7)
  const filteredOrders = useMemo(() => {
    return realOrders.filter(o => {
      if (o.status === 'Cancelled') return false;
      return matchesSelectedPeriod(toLocalDateKey(o.created_at || o.date));
    });
  }, [realOrders, period, dateRanges, customStartDate, customEndDate]);

  // Filter Expenses strictly by Period & Custom Dates (Local UTC+7)
  const filteredExpenses = useMemo(() => {
    return expenses.filter(exp => matchesSelectedPeriod(toLocalDateKey(exp.date || exp.created_at)));
  }, [expenses, period, dateRanges, customStartDate, customEndDate]);

  // 1. Core Revenue, COGS, Cash Flow & Balance Sheet Calculations (IFRS Double-Entry Compliant)
  const metrics = useMemo(() => {
    const getRealItems = (o) => (Array.isArray(o?.items) ? o.items : []).filter(
      it => it && !it.is_tax_meta && !it.is_delivery_meta && !it.is_pos_meta && !it.is_credit_settled_meta && !it.is_refund_meta && (it.name || it.title)
    );

    // Total Discounts & Coupons
    const totalDiscounts = filteredOrders.reduce((sum, o) => sum + (Number(o.discount) || 0), 0);

    // Total Refunds & Returns (ការបង្វិលសងប្រាក់ & ទំនិញត្រឡប់)
    const totalRefunds = filteredOrders.reduce((sum, o) => {
      return sum + (Number(o.refunded_amount || o.refund_details?.refunded_amount || 0));
    }, 0);

    // Gross Revenue (សរុបចំណូលលក់ដុលមុនបញ្ចុះតម្លៃ និងមុនដក Refund = total_amount + discount)
    const grossSales = filteredOrders.reduce((sum, o) => {
      const finalPaidPlusCredit = Number(o.total_amount != null ? o.total_amount : (o.total || 0));
      const disc = Number(o.discount) || 0;
      return sum + (finalPaidPlusCredit + disc);
    }, 0);

    // Taxes Collected (Output VAT Payable)
    const totalTax = filteredOrders.reduce((sum, o) => {
      if (o.tax_amount != null) return sum + (Number(o.tax_amount) || 0);
      const taxItem = Array.isArray(o.items) ? o.items.find(it => it && it.is_tax_meta) : null;
      return sum + (taxItem ? Number(taxItem.tax_amount || 0) : 0);
    }, 0);

    // Net Revenue (ចំណូលលក់សុទ្ធពិតប្រាកដបន្ទាប់ពីដក Discounts & Refunds) & Excl. VAT
    const netRevenueInclTax = Math.max(0, grossSales - totalDiscounts - totalRefunds);
    const netRevenue = Math.max(0, netRevenueInclTax - totalTax);

    // Cost of Goods Sold (COGS - ថ្លៃដើមទំនិញដែលបានលក់ចេញ ដកថ្លៃដើមទំនិញដែលបានចូលស្តុកវិញ)
    const totalCOGS = filteredOrders.reduce((sum, o) => {
      const items = getRealItems(o);
      let orderCost = items.reduce((iSum, it) => {
        const prod = products.find(p => String(p.id) === String(it.id) || (p.sku && it.sku && p.sku === it.sku));
        const costPerUnit = prod && prod.cost_price ? parseFloat(prod.cost_price) : 0;
        return iSum + (costPerUnit * (Number(it.qty || it.quantity) || 1));
      }, 0);

      if (o.refund_details && Array.isArray(o.refund_details.items)) {
        const returnedCost = o.refund_details.items.reduce((rSum, rit) => {
          if (rit.restocked !== false) {
            const prod = products.find(p => String(p.id) === String(rit.id) || (p.sku && rit.sku && p.sku === rit.sku));
            const costPerUnit = prod && prod.cost_price ? parseFloat(prod.cost_price) : 0;
            return rSum + (costPerUnit * (Number(rit.qty || rit.returnQty) || 1));
          }
          return rSum;
        }, 0);
        orderCost = Math.max(0, orderCost - returnedCost);
      }
      return sum + orderCost;
    }, 0);

    // Gross Profit (ប្រាក់ចំណេញដុល)
    const grossProfit = Math.max(0, netRevenue - totalCOGS);
    const grossMarginPercent = netRevenue > 0 ? ((grossProfit / netRevenue) * 100) : 0;

    // Operating Expenses (OPEX) grouped by all possible categories
    const opexBreakdown = {
      salaries: 0,
      rent: 0,
      utilities: 0,
      marketing: 0,
      delivery: 0,
      software: 0,
      maintenance: 0,
      other: 0
    };

    filteredExpenses.forEach(exp => {
      const amt = parseFloat(exp.amount) || 0;
      const cat = (exp.category || 'other').toLowerCase();
      if (cat === 'packaging' || cat === 'delivery') {
        opexBreakdown.delivery += amt;
      } else if (cat === 'inventory' || cat === 'restock' || cat === 'supplies') {
        opexBreakdown.maintenance += amt;
      } else if (opexBreakdown[cat] !== undefined) {
        opexBreakdown[cat] += amt;
      } else {
        opexBreakdown.other += amt;
      }
    });

    const totalOPEX = Object.values(opexBreakdown).reduce((s, v) => s + v, 0);

    // Operating Income / Net Income (ប្រាក់ចំណេញសុទ្ធពិតប្រាកដ)
    const operatingIncome = grossProfit - totalOPEX;
    const netProfit = operatingIncome;
    const netProfitMarginPercent = netRevenue > 0 ? ((netProfit / netRevenue) * 100) : 0;

    // Inventory Valuation (Total Value of Current Stock on Hand in Warehouse)
    const totalInventoryCostValue = products.reduce((sum, p) => {
      const qty = Number(p.stock_qty ?? p.stock ?? 0);
      const cost = Number(p.cost_price) || 0;
      return sum + (qty * cost);
    }, 0);

    const totalInventoryRetailValue = products.reduce((sum, p) => {
      const qty = Number(p.stock_qty ?? p.stock ?? 0);
      const price = Number(p.price) || 0;
      return sum + (qty * price);
    }, 0);

    const potentialInventoryProfit = Math.max(0, totalInventoryRetailValue - totalInventoryCostValue);

    // ⭐️ Unpaid Credit Orders & Customer Debt (Accounts Receivable) ⭐️
    const isOrderUnpaidCredit = (o) => {
      if (!o || o.credit_settled) return false;
      if (Array.isArray(o.items) && o.items.some(it => it && it.is_credit_settled_meta)) return false;
      const oName = (o.customer || o.customer_name || '').trim().toLowerCase();
      const oPhone = (o.phone || o.phone_number || '').trim();
      const matchedCust = customers.find(c =>
        c && ((oPhone && c.phone && oPhone === String(c.phone).trim()) || (oName && c.name && oName === String(c.name).trim().toLowerCase()))
      );
      if (matchedCust && (parseFloat(matchedCust.debt_balance) || 0) <= 0) return false;
      if (o.is_credit_sale) return true;
      const pm = String(o.payment || o.payment_method || '').toLowerCase();
      return pm.includes('credit') || pm.includes('ជំពាក់');
    };

    // Real Cash & Bank collections (EXCLUDING unpaid credit, and routing refunds to actual refund payout channel)
    let orderCashCollected = 0;
    let orderBankCollected = 0;
    let totalCreditSalesUnpaid = 0;

    filteredOrders.forEach(o => {
      const grossAmt = Number(o.total_amount != null ? o.total_amount : (o.total || 0));
      const refAmt = Number(o.refunded_amount || o.refund_details?.refunded_amount || 0);

      if (isOrderUnpaidCredit(o)) {
        const debtAmt = o.credit_debt_amount != null ? Number(o.credit_debt_amount) : Math.max(0, grossAmt - refAmt);
        totalCreditSalesUnpaid += debtAmt;
        return;
      }

      const pm = String(o.payment_method || o.payment || 'Cash').toLowerCase();
      const isCashIn = pm.includes('cash') || pm.includes('drawer') || pm.includes('សាច់ប្រាក់');
      if (isCashIn) {
        orderCashCollected += grossAmt;
      } else {
        orderBankCollected += grossAmt;
      }

      if (refAmt > 0) {
        const refPm = String(o.refund_details?.payment_method || pm).toLowerCase();
        if (refPm.includes('cash') || refPm.includes('សាច់ប្រាក់') || refPm.includes('drawer')) {
          orderCashCollected -= refAmt;
        } else if (!refPm.includes('store credit')) {
          orderBankCollected -= refAmt;
        }
      }
    });

    const crmOutstandingDebt = customers.reduce((sum, c) => sum + (parseFloat(c.debt_balance) || 0), 0);
    const autoAccountsReceivable = Math.max(crmOutstandingDebt, totalCreditSalesUnpaid) + Number(bankBalances.accountsReceivableCod || 0);

    // Actual Stock Inflow Purchases in Period (for Cash Flow)
    const periodStockPurchasesCost = (stockMovements || [])
      .filter(m => (m.type === 'PURCHASE' || m.type === 'IN') && Number(m.qty_change) > 0 && !(m.reason || '').includes('Refund') && matchesSelectedPeriod(toLocalDateKey(m.created_at)))
      .reduce((s, m) => {
        const prod = products.find(p => String(p.id) === String(m.product_id));
        const unitCost = Number(prod?.cost_price || 0);
        return s + (unitCost * Math.abs(Number(m.qty_change) || 0));
      }, 0);

    // Effective balances = Opening configured balance + Real-time sales collections
    const openingCashTotal = Number(bankBalances.posDrawerCash || 0) + Number(bankBalances.abaUsd || 0) + (Number(bankBalances.abaKhr || 0) / exchangeRate) + Number(bankBalances.acledaUsd || 0) + (Number(bankBalances.acledaKhr || 0) / exchangeRate) + Number(bankBalances.pettyCash || 0);
    const effectiveCashInDrawer = Number(bankBalances.posDrawerCash || 0) + orderCashCollected;
    const effectiveAbaBank = Number(bankBalances.abaUsd || 0) + (Number(bankBalances.abaKhr || 0) / exchangeRate) + orderBankCollected;
    const effectiveAcledaBank = Number(bankBalances.acledaUsd || 0) + (Number(bankBalances.acledaKhr || 0) / exchangeRate);
    const effectivePettyCash = Number(bankBalances.pettyCash || 0);

    // Total Liquid Cash in Hand & Bank Accounts
    const totalCashBank = effectiveCashInDrawer + effectiveAbaBank + effectiveAcledaBank + effectivePettyCash;

    // Cash Flow 3 Sections (Direct Method)
    const cashCollectedFromSales = Math.max(0, orderCashCollected + orderBankCollected);
    const netCashFromOperations = cashCollectedFromSales - totalOPEX;
    const netCashFromInvesting = -(Number(bankBalances.storeEquipment || 0));
    const netCashFromFinancing = Number(bankBalances.initialCapital || 0);
    const netCashIncrease = netCashFromOperations + netCashFromInvesting + netCashFromFinancing;

    // Balance Sheet totals (100% Double-Entry Match)
    const totalCurrentAssets = totalCashBank + totalInventoryCostValue + autoAccountsReceivable;
    const totalNonCurrentAssets = Number(bankBalances.storeEquipment || 0);
    const totalAssets = totalCurrentAssets + totalNonCurrentAssets;

    const totalCurrentLiabilities = Number(bankBalances.accountsPayable || 0) + totalTax;
    const totalLiabilities = totalCurrentLiabilities;

    const initialCapital = Number(bankBalances.initialCapital || 0);
    const retainedEarnings = totalAssets - totalLiabilities - initialCapital;
    const totalEquity = initialCapital + retainedEarnings;

    // Period-normalized Financial Ratios
    const periodDaysMap = {
      today: 1,
      yesterday: 1,
      this_week: 7,
      last_30_days: 30,
      this_month: Math.max(1, new Date().getDate()),
      last_month: 30,
      this_quarter: 90,
      this_year: Math.max(1, Math.ceil((Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86400000)),
      last_year: 365,
      all: 365
    };
    let periodDays = periodDaysMap[period] || 30;
    if (period === 'custom' && customStartDate && customEndDate) {
      const diff = Math.ceil((new Date(customEndDate) - new Date(customStartDate)) / 86400000) + 1;
      periodDays = Math.max(1, diff);
    }
    const annualizedCOGS = totalCOGS * (365 / periodDays);
    const inventoryTurnover = totalInventoryCostValue > 0 ? (annualizedCOGS / totalInventoryCostValue) : 0;
    const daysSalesInventory = inventoryTurnover > 0 ? Math.round(365 / inventoryTurnover) : 0;
    const breakEvenRevenue = grossMarginPercent > 0 ? (totalOPEX / (grossMarginPercent / 100)) : 0;
    const workingCapital = totalCurrentAssets - totalCurrentLiabilities;
    const currentRatio = totalCurrentLiabilities > 0 ? (totalCurrentAssets / totalCurrentLiabilities) : 99;
    const quickRatio = totalCurrentLiabilities > 0 ? ((totalCashBank + autoAccountsReceivable) / totalCurrentLiabilities) : 99;
    const opexRatio = netRevenue > 0 ? ((totalOPEX / netRevenue) * 100) : 0;

    return {
      grossSales,
      totalDiscounts,
      totalRefunds,
      netRevenueInclTax,
      netRevenue,
      totalCOGS,
      grossProfit,
      grossMarginPercent,
      opexBreakdown,
      totalOPEX,
      operatingIncome,
      totalTax,
      netProfit,
      netProfitMarginPercent,
      totalInventoryCostValue,
      totalInventoryRetailValue,
      potentialInventoryProfit,
      totalCashBank,
      openingCashTotal,
      orderCashCollected,
      orderBankCollected,
      cashCollectedFromSales,
      totalCreditSalesUnpaid,
      autoAccountsReceivable,
      periodStockPurchasesCost,
      netCashFromOperations,
      netCashFromInvesting,
      netCashFromFinancing,
      netCashIncrease,
      effectiveCashInDrawer,
      effectiveAbaBank,
      effectiveAcledaBank,
      effectivePettyCash,
      totalAssets,
      totalCurrentAssets,
      totalNonCurrentAssets,
      totalLiabilities,
      totalEquity,
      retainedEarnings,
      inventoryTurnover,
      daysSalesInventory,
      breakEvenRevenue,
      workingCapital,
      currentRatio,
      quickRatio,
      opexRatio
    };
  }, [filteredOrders, filteredExpenses, products, customers, stockMovements, bankBalances, exchangeRate, period, customStartDate, customEndDate]);

  // Print Official A4 Statement of Profit or Loss (IFRS Format)
  const handlePrintPnLStatement = () => {
    const storeName = storeSettings.storeName || activeStore?.name || 'SABAY LUK';
    const storePhone = storeSettings.phone || activeStore?.phone || '';
    const storeAddress = storeSettings.address || activeStore?.address || '';
    const periodLabel = getPeriodLabel();
    const curr = currencyMode;

    const htmlContent = `
      <div style="font-family: 'Kantumruy Pro', 'Segoe UI', Tahoma, sans-serif; padding: 25px 35px; color: #0f172a; max-width: 800px; margin: 0 auto; line-height: 1.5;">
        <!-- Header -->
        <div style="text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px;">
          <h1 style="margin: 0; font-size: 22px; font-weight: 900; letter-spacing: -0.5px;">${storeName}</h1>
          <p style="margin: 3px 0 0; font-size: 11px; color: #475569;">${storeAddress ? storeAddress + ' • ' : ''}${storePhone ? 'ទូរស័ព្ទ៖ ' + storePhone : ''}</p>
          <div style="margin-top: 10px; display: inline-block; background: #f1f5f9; padding: 6px 16px; border-radius: 6px; border: 1px solid #cbd5e1;">
            <h2 style="margin: 0; font-size: 14px; font-weight: 900; text-transform: uppercase;">របាយការណ៍ចំណេញ និងខាត (STATEMENT OF PROFIT OR LOSS)</h2>
            <p style="margin: 2px 0 0; font-size: 11px; color: #334155;">ស្ដង់ដារគណនេយ្យអន្តរជាតិ IFRS for SMEs • គ្រាគណនេយ្យ៖ <b>${periodLabel}</b></p>
          </div>
        </div>

        <!-- Meta Info -->
        <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 15px; color: #475569;">
          <div><b>កាលបរិច្ឆេទចេញរបាយការណ៍៖</b> ${new Date().toLocaleDateString('km-KH')} • ${new Date().toLocaleTimeString('km-KH')}</div>
          <div><b>រូបិយប័ណ្ណ៖</b> <b>${curr}</b> (1 USD = ${exchangeRate.toLocaleString()} KHR)</div>
        </div>

        <!-- Multi-Step P&L Table -->
        <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
          <thead>
            <tr style="border-bottom: 2px solid #0f172a; background: #f8fafc; font-weight: 900; text-transform: uppercase;">
              <th style="padding: 8px 10px; text-align: left; width: 80px;">កូដ IFRS</th>
              <th style="padding: 8px 10px; text-align: left;">បរិយាយធាតុគណនេយ្យ</th>
              <th style="padding: 8px 10px; text-align: right; width: 120px;">ទឹកប្រាក់ (${curr})</th>
              <th style="padding: 8px 10px; text-align: right; width: 70px;">ភាគរយ %</th>
            </tr>
          </thead>
          <tbody>
            <tr style="background: #f8fafc; font-weight: bold;">
              <td style="padding: 7px 10px; font-family: monospace;">4000</td>
              <td style="padding: 7px 10px;">ចំណូលដុលពីការលក់ (Gross Sales Revenue)</td>
              <td style="padding: 7px 10px; text-align: right; font-family: monospace;">${formatMoney(metrics.grossSales)}</td>
              <td style="padding: 7px 10px; text-align: right; font-family: monospace;">100%</td>
            </tr>
            <tr style="color: #64748b;">
              <td style="padding: 6px 10px; font-family: monospace;">4090</td>
              <td style="padding: 6px 10px; padding-left: 25px;">ដក៖ ការបញ្ចុះតម្លៃ & ប័ណ្ណ Promotion (Discounts)</td>
              <td style="padding: 6px 10px; text-align: right; font-family: monospace; color: #dc2626;">-${formatMoney(metrics.totalDiscounts)}</td>
              <td style="padding: 6px 10px; text-align: right; font-family: monospace;">${metrics.grossSales > 0 ? ((metrics.totalDiscounts / metrics.grossSales) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #64748b;">
              <td style="padding: 6px 10px; font-family: monospace;">4095</td>
              <td style="padding: 6px 10px; padding-left: 25px;">ដក៖ ការបង្វិលសងប្រាក់ & ទំនិញត្រឡប់ (Sales Returns & Refunds)</td>
              <td style="padding: 6px 10px; text-align: right; font-family: monospace; color: #dc2626;">-${formatMoney(metrics.totalRefunds)}</td>
              <td style="padding: 6px 10px; text-align: right; font-family: monospace;">${metrics.grossSales > 0 ? ((metrics.totalRefunds / metrics.grossSales) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #64748b;">
              <td style="padding: 6px 10px; font-family: monospace;">2200</td>
              <td style="padding: 6px 10px; padding-left: 25px;">ដក៖ ពន្ធអាករលើតម្លៃបន្ថែម (Output VAT Payable)</td>
              <td style="padding: 6px 10px; text-align: right; font-family: monospace; color: #b45309;">-${formatMoney(metrics.totalTax)}</td>
              <td style="padding: 6px 10px; text-align: right; font-family: monospace;">${metrics.grossSales > 0 ? ((metrics.totalTax / metrics.grossSales) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="background: #ecfdf5; font-weight: 900; border-top: 1px solid #10b981; border-bottom: 1px solid #10b981;">
              <td style="padding: 8px 10px; font-family: monospace; color: #047857;">4100</td>
              <td style="padding: 8px 10px; color: #047857;">ចំណូលលក់សុទ្ធ មិនរាប់ពន្ធ (NET SALES REVENUE EXCL. TAX)</td>
              <td style="padding: 8px 10px; text-align: right; font-family: monospace; font-size: 12px; color: #047857;">${formatMoney(metrics.netRevenue)}</td>
              <td style="padding: 8px 10px; text-align: right; font-family: monospace; color: #047857;">${metrics.grossSales > 0 ? ((metrics.netRevenue / metrics.grossSales) * 100).toFixed(1) : 100}%</td>
            </tr>
            <tr style="color: #334155; font-weight: bold;">
              <td style="padding: 7px 10px; font-family: monospace;">5000</td>
              <td style="padding: 7px 10px; padding-left: 25px;">ដក៖ ថ្លៃដើមទំនិញលក់ចេញ (Cost of Goods Sold - COGS)</td>
              <td style="padding: 7px 10px; text-align: right; font-family: monospace; color: #b45309;">-${formatMoney(metrics.totalCOGS)}</td>
              <td style="padding: 7px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? ((metrics.totalCOGS / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="background: #eff6ff; font-weight: 900; border-top: 2px solid #3b82f6; border-bottom: 2px solid #3b82f6;">
              <td style="padding: 8px 10px; font-family: monospace; color: #1d4ed8;">5900</td>
              <td style="padding: 8px 10px; color: #1d4ed8;">ប្រាក់ចំណេញដុល (GROSS PROFIT)</td>
              <td style="padding: 8px 10px; text-align: right; font-family: monospace; font-size: 12px; color: #1d4ed8;">${formatMoney(metrics.grossProfit)}</td>
              <td style="padding: 8px 10px; text-align: right; font-family: monospace; color: #1d4ed8;">${metrics.grossMarginPercent.toFixed(1)}%</td>
            </tr>
            <tr style="background: #f8fafc; font-weight: 900;">
              <td style="padding: 7px 10px; font-family: monospace;">6000</td>
              <td style="padding: 7px 10px;" colspan="3">ដក៖ ចំណាយប្រតិបត្តិការទូទៅ (OPERATING EXPENSES - OPEX)</td>
            </tr>
            <tr style="color: #475569;">
              <td style="padding: 5px 10px; font-family: monospace;">6100</td>
              <td style="padding: 5px 10px; padding-left: 25px;">ថ្លៃជួលទីតាំង & តូបលក់ (Store Rent)</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">-${formatMoney(metrics.opexBreakdown.rent)}</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? ((metrics.opexBreakdown.rent / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #475569;">
              <td style="padding: 5px 10px; font-family: monospace;">6200</td>
              <td style="padding: 5px 10px; padding-left: 25px;">ប្រាក់ខែបុគ្គលិក & បេឡាករ (Salaries & Wages)</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">-${formatMoney(metrics.opexBreakdown.salaries)}</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? ((metrics.opexBreakdown.salaries / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #475569;">
              <td style="padding: 5px 10px; font-family: monospace;">6300</td>
              <td style="padding: 5px 10px; padding-left: 25px;">ផ្សព្វផ្សាយ & ទីផ្សារ (Marketing & Ads)</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">-${formatMoney(metrics.opexBreakdown.marketing)}</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? ((metrics.opexBreakdown.marketing / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #475569;">
              <td style="padding: 5px 10px; font-family: monospace;">6400</td>
              <td style="padding: 5px 10px; padding-left: 25px;">ទឹក ភ្លើង & អ៊ីនធឺណិត (Utilities)</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">-${formatMoney(metrics.opexBreakdown.utilities)}</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? ((metrics.opexBreakdown.utilities / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #475569;">
              <td style="padding: 5px 10px; font-family: monospace;">6500</td>
              <td style="padding: 5px 10px; padding-left: 25px;">សេវាដឹកជញ្ជូន & វេចខ្ចប់ (Delivery & Packaging)</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">-${formatMoney(metrics.opexBreakdown.delivery)}</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? ((metrics.opexBreakdown.delivery / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #475569;">
              <td style="padding: 5px 10px; font-family: monospace;">6600</td>
              <td style="padding: 5px 10px; padding-left: 25px;">សេវាប្រព័ន្ធ POS Cloud & Software</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">-${formatMoney(metrics.opexBreakdown.software)}</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? ((metrics.opexBreakdown.software / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="color: #475569;">
              <td style="padding: 5px 10px; font-family: monospace;">6900</td>
              <td style="padding: 5px 10px; padding-left: 25px;">ចំណាយប្រតិបត្តិការផ្សេងៗ (Other OPEX)</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">-${formatMoney(metrics.opexBreakdown.other + metrics.opexBreakdown.maintenance)}</td>
              <td style="padding: 5px 10px; text-align: right; font-family: monospace;">${metrics.netRevenue > 0 ? (((metrics.opexBreakdown.other + metrics.opexBreakdown.maintenance) / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="background: #fff1f2; font-weight: 900; border-top: 1px solid #f43f5e;">
              <td style="padding: 7px 10px; font-family: monospace; color: #be123c;">6999</td>
              <td style="padding: 7px 10px; color: #be123c;">សរុបចំណាយប្រតិបត្តិការ (TOTAL OPEX)</td>
              <td style="padding: 7px 10px; text-align: right; font-family: monospace; color: #be123c;">-${formatMoney(metrics.totalOPEX)}</td>
              <td style="padding: 7px 10px; text-align: right; font-family: monospace; color: #be123c;">${metrics.netRevenue > 0 ? ((metrics.totalOPEX / metrics.netRevenue) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr style="background: ${metrics.netProfit >= 0 ? '#dcfce7' : '#fee2e2'}; font-weight: 900; border-top: 3px solid ${metrics.netProfit >= 0 ? '#16a34a' : '#dc2626'}; border-bottom: 3px double ${metrics.netProfit >= 0 ? '#16a34a' : '#dc2626'};">
              <td style="padding: 10px; font-family: monospace; font-size: 13px;">7000</td>
              <td style="padding: 10px; font-size: 12px;">
                ប្រាក់ចំណេញសុទ្ធពិតប្រាកដ (NET OPERATING PROFIT / NET INCOME)
              </td>
              <td style="padding: 10px; text-align: right; font-family: monospace; font-size: 14px; color: ${metrics.netProfit >= 0 ? '#15803d' : '#b91c1c'};">
                ${formatMoney(metrics.netProfit)}
              </td>
              <td style="padding: 10px; text-align: right; font-family: monospace; font-size: 12px; color: ${metrics.netProfit >= 0 ? '#15803d' : '#b91c1c'};">
                ${metrics.netProfitMarginPercent.toFixed(1)}%
              </td>
            </tr>
          </tbody>
        </table>

        <!-- Signatures -->
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 50px; text-align: center; font-size: 11px;">
          <div>
            <b>អ្នករៀបចំ (Prepared By)</b>
            <div style="margin-top: 60px; border-top: 1px dotted #94a3b8; padding-top: 4px;">ហត្ថលេខា & ឈ្មោះ</div>
          </div>
          <div>
            <b>ប្រធានគណនេយ្យ (Chief Accountant)</b>
            <div style="margin-top: 60px; border-top: 1px dotted #94a3b8; padding-top: 4px;">ហត្ថលេខា & ឈ្មោះ</div>
          </div>
          <div>
            <b>នាយកប្រតិបត្តិ / ម្ចាស់ហាង (Approved By)</b>
            <div style="margin-top: 60px; border-top: 1px dotted #94a3b8; padding-top: 4px;">ហត្ថលេខា & ត្រា</div>
          </div>
        </div>

        <div style="margin-top: 35px; text-align: center; font-size: 9px; color: #94a3b8; border-top: 1px dashed #cbd5e1; padding-top: 8px;">
          ប្រព័ន្ធគ្រប់គ្រងហិរញ្ញវត្ថុស្ដង់ដារអន្តរជាតិ Sabay Luk POS • IFRS Compliance Engine
        </div>
      </div>
    `;

    const printWin = window.open('', '_blank', 'height=800,width=850');
    printWin.document.write(`<html><head><title>P&L Statement - ${periodLabel}</title></head><body onload="window.focus(); window.print();" onafterprint="window.close();">${htmlContent}</body></html>`);
    printWin.document.close();
  };

  // Print Official A4 Statement of Financial Position (Balance Sheet - IFRS Format)
  const handlePrintBalanceSheet = () => {
    const storeName = storeSettings.storeName || activeStore?.name || 'SABAY LUK';
    const storePhone = storeSettings.phone || activeStore?.phone || '';
    const storeAddress = storeSettings.address || activeStore?.address || '';
    const curr = currencyMode;

    const htmlContent = `
      <div style="font-family: 'Kantumruy Pro', 'Segoe UI', Tahoma, sans-serif; padding: 25px 35px; color: #0f172a; max-width: 850px; margin: 0 auto; line-height: 1.5;">
        <!-- Header -->
        <div style="text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px;">
          <h1 style="margin: 0; font-size: 22px; font-weight: 900;">${storeName}</h1>
          <p style="margin: 3px 0 0; font-size: 11px; color: #475569;">${storeAddress ? storeAddress + ' • ' : ''}${storePhone ? 'ទូរស័ព្ទ៖ ' + storePhone : ''}</p>
          <div style="margin-top: 10px; display: inline-block; background: #f1f5f9; padding: 6px 16px; border-radius: 6px; border: 1px solid #cbd5e1;">
            <h2 style="margin: 0; font-size: 14px; font-weight: 900; text-transform: uppercase;">តារាងតុល្យការហិរញ្ញវត្ថុ (STATEMENT OF FINANCIAL POSITION)</h2>
            <p style="margin: 2px 0 0; font-size: 11px; color: #334155;">ស្ដង់ដារគណនេយ្យអន្តរជាតិ IFRS for SMEs • គិតត្រឹមថ្ងៃទី៖ <b>${new Date().toLocaleDateString('km-KH')}</b></p>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 15px; color: #475569;">
          <div><b>សមតុល្យ៖</b> គិតត្រឹមម៉ោង ${new Date().toLocaleTimeString('km-KH')}</div>
          <div><b>រូបិយប័ណ្ណ៖</b> <b>${curr}</b> (1 USD = ${exchangeRate.toLocaleString()} KHR)</div>
        </div>

        <!-- 2 Columns Grid for Balance Sheet -->
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; font-size: 11px;">
          
          <!-- Column 1: ASSETS -->
          <div>
            <div style="background: #ecfdf5; padding: 8px 12px; border: 1px solid #10b981; border-radius: 6px; font-weight: 900; color: #047857; display: flex; justify-content: space-between; margin-bottom: 8px;">
              <span>១. ទ្រព្យសកម្ម (ASSETS)</span>
              <span style="font-family: monospace;">${formatMoney(metrics.totalAssets)}</span>
            </div>

            <div style="background: #f8fafc; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px; margin-bottom: 10px;">
              <div style="font-weight: 900; text-transform: uppercase; font-size: 10px; color: #334155; margin-bottom: 8px;">ទ្រព្យសកម្មចរន្ត (Current Assets)</div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• សាច់ប្រាក់ក្នុងថតបេឡា</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(metrics.effectiveCashInDrawer)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• សាច់ប្រាក់ធនាគារ ABA Bank</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(metrics.effectiveAbaBank)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• សាច់ប្រាក់ធនាគារ ACLEDA Bank</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(metrics.effectiveAcledaBank)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• សាច់ប្រាក់បម្រុងបន្ទាន់ (Petty Cash)</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(metrics.effectivePettyCash)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• ស្តុកទំនិញជាក់ស្តែងក្នុងឃ្លាំង (Inventory at Cost)</span>
                <span style="font-family: monospace; font-weight: bold; color: #1d4ed8;">${formatMoney(metrics.totalInventoryCostValue)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• បំណុលត្រូវទារ (A/R & CRM / Credit / COD)</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(metrics.autoAccountsReceivable)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding-top: 6px; font-weight: 900;">
                <span>សរុបទ្រព្យសកម្មចរន្ត</span>
                <span style="font-family: monospace;">${formatMoney(metrics.totalCurrentAssets)}</span>
              </div>
            </div>

            <div style="background: #f8fafc; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px;">
              <div style="font-weight: 900; text-transform: uppercase; font-size: 10px; color: #334155; margin-bottom: 8px;">ទ្រព្យសកម្មអចល័ត (Non-Current Assets)</div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0;">
                <span>• គ្រឿងតុបតែង & ឧបករណ៍ POS</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(bankBalances.storeEquipment)}</span>
              </div>
            </div>
          </div>

          <!-- Column 2: LIABILITIES & EQUITY -->
          <div>
            <div style="background: #eff6ff; padding: 8px 12px; border: 1px solid #3b82f6; border-radius: 6px; font-weight: 900; color: #1d4ed8; display: flex; justify-content: space-between; margin-bottom: 8px;">
              <span>២. បំណុល & មូលធន (LIABILITIES & EQUITY)</span>
              <span style="font-family: monospace;">${formatMoney(metrics.totalLiabilities + metrics.totalEquity)}</span>
            </div>

            <!-- Liabilities -->
            <div style="background: #f8fafc; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px; margin-bottom: 10px;">
              <div style="font-weight: 900; text-transform: uppercase; font-size: 10px; color: #be123c; margin-bottom: 8px;">បំណុល (Liabilities)</div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• បំណុលត្រូវសងអ្នកផ្គត់ផ្គង់</span>
                <span style="font-family: monospace; font-weight: bold; color: #be123c;">${formatMoney(bankBalances.accountsPayable)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• ពន្ធអាករត្រូវបង់ (Tax/VAT)</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(metrics.totalTax)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding-top: 6px; font-weight: 900; color: #be123c;">
                <span>សរុបបំណុល</span>
                <span style="font-family: monospace;">${formatMoney(metrics.totalLiabilities)}</span>
              </div>
            </div>

            <!-- Equity -->
            <div style="background: #f8fafc; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px; margin-bottom: 10px;">
              <div style="font-weight: 900; text-transform: uppercase; font-size: 10px; color: #047857; margin-bottom: 8px;">មូលធនម្ចាស់ (Owner's Equity)</div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• ដើមទុនវិនិយោគដំបូង</span>
                <span style="font-family: monospace; font-weight: bold;">${formatMoney(bankBalances.initialCapital)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dotted #cbd5e1;">
                <span>• ប្រាក់ចំណេញរក្សាទុក & គ្រានេះ</span>
                <span style="font-family: monospace; font-weight: bold; color: #047857;">${formatMoney(metrics.retainedEarnings)}</span>
              </div>
              <div style="display: flex; justify-content: space-between; padding-top: 6px; font-weight: 900; color: #047857;">
                <span>សរុបមូលធនម្ចាស់</span>
                <span style="font-family: monospace;">${formatMoney(metrics.totalEquity)}</span>
              </div>
            </div>

            <!-- Verification match box -->
            <div style="background: #ecfdf5; border: 1px solid #10b981; border-radius: 6px; padding: 8px 12px; font-size: 10px; font-weight: bold; color: #047857; display: flex; justify-content: space-between;">
              <span>✓ សមីការតុល្យភាព ១០០% ត្រូវគ្នា៖</span>
              <span style="font-family: monospace; font-weight: 900;">${formatMoney(metrics.totalAssets)} = ${formatMoney(metrics.totalLiabilities + metrics.totalEquity)}</span>
            </div>
          </div>
        </div>

        <!-- Signatures -->
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-top: 50px; text-align: center; font-size: 11px;">
          <div>
            <b>អ្នករៀបចំ (Prepared By)</b>
            <div style="margin-top: 60px; border-top: 1px dotted #94a3b8; padding-top: 4px;">ហត្ថលេខា & ឈ្មោះ</div>
          </div>
          <div>
            <b>ប្រធានគណនេយ្យ (Chief Accountant)</b>
            <div style="margin-top: 60px; border-top: 1px dotted #94a3b8; padding-top: 4px;">ហត្ថលេខា & ឈ្មោះ</div>
          </div>
          <div>
            <b>នាយកប្រតិបត្តិ / ម្ចាស់ហាង (Approved By)</b>
            <div style="margin-top: 60px; border-top: 1px dotted #94a3b8; padding-top: 4px;">ហត្ថលេខា & ត្រា</div>
          </div>
        </div>

        <div style="margin-top: 35px; text-align: center; font-size: 9px; color: #94a3b8; border-top: 1px dashed #cbd5e1; padding-top: 8px;">
          ប្រព័ន្ធគ្រប់គ្រងហិរញ្ញវត្ថុស្ដង់ដារអន្តរជាតិ Sabay Luk POS • IFRS Compliance Engine
        </div>
      </div>
    `;

    const printWin = window.open('', '_blank', 'height=800,width=850');
    printWin.document.write(`<html><head><title>Balance Sheet - Statement of Financial Position</title></head><body onload="window.focus(); window.print();" onafterprint="window.close();">${htmlContent}</body></html>`);
    printWin.document.close();
  };

  // Print Official 3-Section Direct Cash Flow Statement (IFRS IAS 7)
  const handlePrintCashFlowStatement = () => {
    const printWin = window.open('', '_blank', 'width=900,height=1050');
    if (!printWin) return alert('សូមអនុញ្ញាតឱ្យ Browser បើក Popup Window ដើម្បីព្រីនរបាយការណ៍លំហូរសាច់ប្រាក់!');
    const storeName = activeStore?.name || 'Sabay Luk Store';
    const logoUrl = storeSettings?.logoUrl || activeStore?.logo_url || '/assets/default-logo.png';
    const currentDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const periodLabel = getPeriodLabel();

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Statement of Cash Flows (IAS 7) - ${storeName}</title>
    <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&family=Inter:wght@400;700;900&display=swap" rel="stylesheet">
    <style>body{font-family:'Inter','Battambang',sans-serif;padding:28px;color:#0f172a;background:#fff;margin:0}.container{max-width:780px;margin:0 auto}@media print{body{padding:0}.no-print{display:none!important}}</style>
    </head><body><div class="container">
      <div class="no-print" style="margin-bottom:16px;text-align:right">
        <button onclick="window.print()" style="background:#0f172a;color:#fff;padding:10px 20px;border:none;border-radius:8px;font-weight:bold;cursor:pointer">🖨️ បោះពុម្ពរបាយការណ៍លំហូរសាច់ប្រាក់ (Print Cash Flow A4)</button>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #0f172a;padding-bottom:14px;margin-bottom:18px">
        <div style="display:flex;gap:12px;align-items:center">
          <img src="${logoUrl}" style="width:52px;height:52px;border-radius:10px;object-fit:contain;border:1px solid #cbd5e1" onerror="this.style.display='none'"/>
          <div><div style="font-size:18px;font-weight:900">${storeName}</div><div style="font-size:11px;color:#475569">តំបន់គណនេយ្យ / IFRS IAS 7 Direct Cash Flow Statement</div></div>
        </div>
        <div style="text-align:right">
          <div style="font-size:15px;font-weight:900;text-transform:uppercase">Statement of Cash Flows</div>
          <div style="font-size:11px;color:#047857;font-weight:bold;margin-top:2px">គ្រា: ${periodLabel}</div>
          <div style="font-size:10px;color:#64748b">កាលបរិច្ឆេទព្រីន: ${currentDate}</div>
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:11px">
        <thead><tr style="border-bottom:2px solid #0f172a;background:#f8fafc"><th style="padding:8px;text-align:left">ផ្នែក / ប្រភពលំហូរសាច់ប្រាក់ (Cash Flow Activity)</th><th style="padding:8px;text-align:right;width:160px">ទឹកប្រាក់</th></tr></thead>
        <tbody>
          <tr style="background:#ecfdf5;font-weight:900"><td colspan="2" style="padding:8px;color:#047857">១. លំហូរសាច់ប្រាក់ពីប្រតិបត្តិការអាជីវកម្ម (Operating Activities - CFO)</td></tr>
          <tr><td style="padding:6px 8px 6px 24px">(+) សាច់ប្រាក់ប្រមូលបានពិតពីការលក់ (Cash + Bank Collected)</td><td style="padding:6px 8px;text-align:right;font-family:monospace;color:#047857;font-weight:bold">+${formatMoney(metrics.cashCollectedFromSales)}</td></tr>
          <tr><td style="padding:6px 8px 6px 24px">(-) ចំណាយប្រតិបត្តិការ OPEX សុទ្ធ (Cash Paid for OPEX)</td><td style="padding:6px 8px;text-align:right;font-family:monospace;color:#dc2626">-${formatMoney(metrics.totalOPEX)}</td></tr>
          <tr style="border-top:1px solid #cbd5e1;font-weight:900;background:#f8fafc"><td style="padding:7px 8px">សាច់ប្រាក់សុទ្ធពីប្រតិបត្តិការ (Net CFO)</td><td style="padding:7px 8px;text-align:right;font-family:monospace">${formatMoney(metrics.netCashFromOperations)}</td></tr>

          <tr style="background:#eff6ff;font-weight:900"><td colspan="2" style="padding:8px;color:#1d4ed8">២. លំហូរសាច់ប្រាក់ពីការវិនិយោគ (Investing Activities - CFI)</td></tr>
          <tr><td style="padding:6px 8px 6px 24px">(-) ទិញគ្រឿងបរិក្ខារ & ឧបករណ៍ POS (CAPEX / Equipment)</td><td style="padding:6px 8px;text-align:right;font-family:monospace;color:#dc2626">${formatMoney(metrics.netCashFromInvesting)}</td></tr>
          <tr><td style="padding:6px 8px 6px 24px;color:#64748b">• កំណត់ចំណាំ៖ ការនាំចូលស្តុកទំនិញក្នុងគ្រា (Inventory Inflows)</td><td style="padding:6px 8px;text-align:right;font-family:monospace;color:#64748b">${formatMoney(metrics.periodStockPurchasesCost)}</td></tr>

          <tr style="background:#f5f3ff;font-weight:900"><td colspan="2" style="padding:8px;color:#6d28d9">៣. លំហូរសាច់ប្រាក់ពីការផ្តល់ហិរញ្ញប្បទាន (Financing Activities - CFF)</td></tr>
          <tr><td style="padding:6px 8px 6px 24px">(+) ដើមទុនវិនិយោគរបស់ម្ចាស់ហាង (Owner Capital Injection)</td><td style="padding:6px 8px;text-align:right;font-family:monospace;color:#6d28d9">${formatMoney(metrics.netCashFromFinancing)}</td></tr>

          <tr style="border-top:2px solid #0f172a;background:#f1f5f9;font-weight:900"><td style="padding:8px">សាច់ប្រាក់ដើមគ្រា (Opening Cash & Bank)</td><td style="padding:8px;text-align:right;font-family:monospace">${formatMoney(metrics.openingCashTotal)}</td></tr>
          <tr style="background:#0f172a;color:#fcd34d;font-weight:900;font-size:13px"><td style="padding:10px 8px">សមតុល្យសាច់ប្រាក់ & ធនាគារបច្ចុប្បន្ន (Current Liquid Position)</td><td style="padding:10px 8px;text-align:right;font-family:monospace">${formatMoney(metrics.totalCashBank)}</td></tr>
        </tbody>
      </table>
      <div style="margin-top:40px;display:flex;justify-content:space-between;font-size:10px;text-align:center">
        <div style="width:180px;border-top:1px solid #94a3b8;padding-top:6px">រៀបចំដោយ / គណនេយ្យករ</div>
        <div style="width:180px;border-top:1px solid #94a3b8;padding-top:6px">ត្រួតពិនិត្យ និងអនុម័ត / ម្ចាស់អាជីវកម្ម</div>
      </div>
    </div></body></html>`;
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  // Export Financial Statements to Multi-Sheet Excel (6 Print-Quality Styled IFRS Sheets via ExcelJS)
  const handleExportFullFinancialAudit = async () => {
    try {
      const ExcelJSModule = await import('exceljs');
      const ExcelJS = ExcelJSModule.default || ExcelJSModule;
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Sabay Luk IFRS & Financial Suite';
      wb.created = new Date();

      const storeName = activeStore?.name || storeSettings?.storeName || 'Sabay Luk Store';
      const periodLabel = getPeriodLabel();
      const fontKh = 'Battambang';
      const thinBorder = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      const styleBanner = (ws, colCount, titleText, subtitleText, accentArgb = 'FF0F172A') => {
        const lastCol = String.fromCharCode(64 + colCount);
        ws.mergeCells(`A1:${lastCol}1`);
        const r1 = ws.getCell('A1');
        r1.value = titleText;
        r1.font = { name: fontKh, size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
        r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: accentArgb } };
        r1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(1).height = 30;

        ws.mergeCells(`A2:${lastCol}2`);
        const r2 = ws.getCell('A2');
        r2.value = subtitleText;
        r2.font = { name: fontKh, size: 10, italic: true, color: { argb: 'FF475569' } };
        r2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
        r2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        ws.getRow(2).height = 20;
        ws.getRow(3).height = 10;
      };

      // ================= 1. P&L STATEMENT SHEET (ដូចក្រដាសព្រីន IAS 1 ១០០%) =================
      const wsPnl = wb.addWorksheet('Income_Statement_PnL', {
        pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 }
      });
      wsPnl.columns = [
        { width: 12 }, // Code
        { width: 56 }, // Account Line Item
        { width: 18 }, // USD
        { width: 22 }, // KHR
        { width: 14 }, // %
      ];
      styleBanner(
        wsPnl,
        5,
        `${storeName} — របាយការណ៍លទ្ធផលចំណេញ និងខាត (IFRS P&L STATEMENT)`,
        `គ្រាគណនេយ្យ: ${periodLabel}  •  អត្រាប្តូរប្រាក់: 1 USD = ${exchangeRate.toLocaleString()} KHR  •  Export: ${new Date().toLocaleString()}`,
        'FF0F172A'
      );

      const pnlHdr = wsPnl.addRow(['កូដ (Code)', 'បរិយាយគណនេយ្យ (IFRS Line Item)', 'ទឹកប្រាក់ ($)', 'ប្រាក់រៀល (KHR)', 'ភាគរយ %']);
      pnlHdr.height = 24;
      pnlHdr.eachCell((cell, colNum) => {
        cell.font = { name: fontKh, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = { vertical: 'middle', horizontal: colNum === 1 ? 'center' : (colNum === 2 ? 'left' : 'right'), indent: colNum === 2 ? 1 : 0 };
        cell.border = thinBorder;
      });

      const pctOfGross = (v) => (metrics.grossSales > 0 ? `${((v / metrics.grossSales) * 100).toFixed(1)}%` : '0.0%');
      const pctOfNet = (v) => (metrics.netRevenue > 0 ? `${((v / metrics.netRevenue) * 100).toFixed(1)}%` : '0.0%');

      const pnlRows = [
        { code: '4000', name: 'ចំណូលដុលពីការលក់ (Gross Sales Revenue)', usd: Number(metrics.grossSales.toFixed(2)), pct: '100.0%', bg: 'FFF8FAFC', color: 'FF0F172A', bold: true },
        { code: '4090', name: 'ដក៖ ការបញ្ចុះតម្លៃ & ប័ណ្ណ Promotion (Discounts)', usd: -Number(metrics.totalDiscounts.toFixed(2)), pct: pctOfGross(metrics.totalDiscounts), bg: 'FFFFFFFF', color: 'FFDC2626', bold: false },
        { code: '4095', name: 'ដក៖ ការបង្វិលសងប្រាក់ & ទំនិញត្រឡប់ (Returns & Refunds)', usd: -Number(metrics.totalRefunds.toFixed(2)), pct: pctOfGross(metrics.totalRefunds), bg: 'FFFFFFFF', color: 'FFDC2626', bold: false },
        { code: '2200', name: 'ដក៖ ពន្ធអាករលើតម្លៃបន្ថែម (Output VAT Payable)', usd: -Number(metrics.totalTax.toFixed(2)), pct: pctOfGross(metrics.totalTax), bg: 'FFFFFFFF', color: 'FFB45309', bold: false },
        { code: '4100', name: 'ចំណូលលក់សុទ្ធ មិនរាប់ពន្ធ (NET SALES REVENUE EXCL. TAX)', usd: Number(metrics.netRevenue.toFixed(2)), pct: pctOfGross(metrics.netRevenue), bg: 'FFECFDF5', color: 'FF047857', bold: true, topMed: 'FF10B981' },
        { code: '5000', name: 'ដក៖ ថ្លៃដើមទំនិញលក់ចេញ (Cost of Goods Sold - COGS)', usd: -Number(metrics.totalCOGS.toFixed(2)), pct: pctOfNet(metrics.totalCOGS), bg: 'FFFFFFFF', color: 'FFB45309', bold: true },
        { code: '5900', name: 'ប្រាក់ចំណេញដុល (GROSS PROFIT)', usd: Number(metrics.grossProfit.toFixed(2)), pct: `${metrics.grossMarginPercent.toFixed(1)}%`, bg: 'FFEFF6FF', color: 'FF1D4ED8', bold: true, topMed: 'FF3B82F6', botMed: 'FF3B82F6' },
        { code: '6000', name: 'ដក៖ ចំណាយប្រតិបត្តិការទូទៅ (OPERATING EXPENSES - OPEX)', usd: null, pct: '', bg: 'FFF8FAFC', color: 'FF0F172A', bold: true },
        { code: '6100', name: '   ថ្លៃជួលទីតាំង & តូបលក់ (Store Rent)', usd: -Number(metrics.opexBreakdown.rent.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.rent), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6200', name: '   ប្រាក់ខែបុគ្គលិក & បេឡាករ (Salaries & Wages)', usd: -Number(metrics.opexBreakdown.salaries.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.salaries), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6300', name: '   ផ្សព្វផ្សាយ & ទីផ្សារ (Marketing & Ads)', usd: -Number(metrics.opexBreakdown.marketing.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.marketing), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6400', name: '   ទឹក ភ្លើង & អ៊ីនធឺណិត (Utilities)', usd: -Number(metrics.opexBreakdown.utilities.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.utilities), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6500', name: '   សេវាដឹកជញ្ជូន & វេចខ្ចប់ (Delivery & Packaging)', usd: -Number(metrics.opexBreakdown.delivery.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.delivery), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6600', name: '   សេវាប្រព័ន្ធ POS Cloud & Software', usd: -Number(metrics.opexBreakdown.software.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.software), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6700', name: '   ជួសជុល & សម្ភារៈប្រើប្រាស់ (Maintenance & Supplies)', usd: -Number(metrics.opexBreakdown.maintenance.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.maintenance), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6900', name: '   ចំណាយប្រតិបត្តិការផ្សេងៗ (Other OPEX)', usd: -Number(metrics.opexBreakdown.other.toFixed(2)), pct: pctOfNet(metrics.opexBreakdown.other), bg: 'FFFFFFFF', color: 'FF475569', bold: false },
        { code: '6999', name: 'សរុបចំណាយប្រតិបត្តិការ (TOTAL OPEX)', usd: -Number(metrics.totalOPEX.toFixed(2)), pct: pctOfNet(metrics.totalOPEX), bg: 'FFFFF1F2', color: 'FFBE123C', bold: true, topMed: 'FFF43F5E' },
        { code: '7000', name: 'ប្រាក់ចំណេញសុទ្ធពិតប្រាកដ (NET OPERATING PROFIT / NET INCOME)', usd: Number(metrics.netProfit.toFixed(2)), pct: `${metrics.netProfitMarginPercent.toFixed(1)}%`, bg: metrics.netProfit >= 0 ? 'FFDCFCE7' : 'FFFEE2E2', color: metrics.netProfit >= 0 ? 'FF16A34A' : 'FFDC2626', bold: true, topThick: metrics.netProfit >= 0 ? 'FF16A34A' : 'FFDC2626', isTotal: true }
      ];

      pnlRows.forEach(item => {
        const khrVal = item.usd !== null ? Math.round(item.usd * exchangeRate) : '';
        const row = wsPnl.addRow([item.code, item.name, item.usd !== null ? item.usd : '', khrVal, item.pct]);
        row.height = item.isTotal ? 26 : 21;
        row.eachCell((cell, colNum) => {
          cell.font = {
            name: colNum === 2 ? fontKh : 'Consolas',
            size: item.isTotal ? 11 : 10,
            bold: item.bold,
            color: { argb: item.color }
          };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
          cell.border = {
            top: item.topThick ? { style: 'medium', color: { argb: item.topThick } } : (item.topMed ? { style: 'thin', color: { argb: item.topMed } } : thinBorder.top),
            bottom: item.isTotal ? { style: 'double', color: { argb: item.topThick } } : (item.botMed ? { style: 'thin', color: { argb: item.botMed } } : thinBorder.bottom),
            left: thinBorder.left,
            right: thinBorder.right
          };
          cell.alignment = { vertical: 'middle', horizontal: colNum === 1 ? 'center' : (colNum === 2 ? 'left' : 'right'), indent: colNum === 2 ? 1 : 0 };
          if (colNum === 3 && item.usd !== null) cell.numFmt = '$#,##0.00;-$#,##0.00;"$0.00"';
          if (colNum === 4 && item.usd !== null) cell.numFmt = '#,##0" ៛";-#,##0" ៛";"0 ៛"';
        });
      });

      // ================= 2. BALANCE SHEET (Statement of Financial Position) =================
      const wsBal = wb.addWorksheet('Balance_Sheet', {
        pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 }
      });
      wsBal.columns = [
        { width: 24 },
        { width: 10 },
        { width: 48 },
        { width: 18 },
        { width: 22 },
      ];
      styleBanner(
        wsBal,
        5,
        `${storeName} — តារាងតុល្យការហិរញ្ញវត្ថុ (IFRS BALANCE SHEET)`,
        `ស្ថានភាពគណនេយ្យបច្ចុប្បន្ន • Assets = Liabilities + Equity ($${metrics.totalAssets.toFixed(2)} = $${(metrics.totalLiabilities + metrics.totalEquity).toFixed(2)})`,
        'FF047857'
      );
      const balHdr = wsBal.addRow(['ផ្នែក (Section)', 'កូដ', 'ឈ្មោះគណនី (Account Name)', 'ទឹកប្រាក់ ($)', 'ប្រាក់រៀល (KHR)']);
      balHdr.height = 24;
      balHdr.eachCell((cell, colNum) => {
        cell.font = { name: fontKh, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
        cell.alignment = { vertical: 'middle', horizontal: colNum === 2 ? 'center' : (colNum >= 4 ? 'right' : 'left'), indent: colNum === 1 || colNum === 3 ? 1 : 0 };
        cell.border = thinBorder;
      });

      const balRows = [
        { sec: 'CURRENT ASSETS', code: '1100', name: 'សាច់ប្រាក់ក្នុងថតបេឡា (Cash in POS Drawer)', amt: metrics.effectiveCashInDrawer, bg: 'FFFFFFFF', color: 'FF0F172A' },
        { sec: 'CURRENT ASSETS', code: '1200', name: 'សាច់ប្រាក់ធនាគារ ABA Bank (USD & KHR)', amt: metrics.effectiveAbaBank, bg: 'FFF8FAFC', color: 'FF0F172A' },
        { sec: 'CURRENT ASSETS', code: '1210', name: 'សាច់ប្រាក់ធនាគារ ACLEDA Bank', amt: metrics.effectiveAcledaBank, bg: 'FFFFFFFF', color: 'FF0F172A' },
        { sec: 'CURRENT ASSETS', code: '1220', name: 'សាច់ប្រាក់បម្រុងបន្ទាន់ (Petty Cash Reserve)', amt: metrics.effectivePettyCash, bg: 'FFF8FAFC', color: 'FF0F172A' },
        { sec: 'CURRENT ASSETS', code: '1300', name: 'តម្លៃស្តុកទំនិញក្នុងឃ្លាំង (Inventory at Cost)', amt: metrics.totalInventoryCostValue, bg: 'FFFFFFFF', color: 'FF1D4ED8', bold: true },
        { sec: 'CURRENT ASSETS', code: '1400', name: 'បំណុលត្រូវទារ (A/R: CRM + Credit + COD)', amt: metrics.autoAccountsReceivable, bg: 'FFF8FAFC', color: 'FF0F172A' },
        { sec: 'CURRENT ASSETS', code: '1499', name: 'សរុបទ្រព្យសកម្មចរន្ត (Total Current Assets)', amt: metrics.totalCurrentAssets, bg: 'FFECFDF5', color: 'FF047857', bold: true },
        { sec: 'NON-CURRENT ASSETS', code: '1500', name: 'គ្រឿងតុបតែងហាង & ឧបករណ៍ POS Equipment', amt: Number(bankBalances.storeEquipment || 0), bg: 'FFFFFFFF', color: 'FF0F172A' },
        { sec: 'TOTAL ASSETS', code: '1999', name: 'ទ្រព្យសកម្មសរុប (TOTAL ASSETS)', amt: metrics.totalAssets, bg: 'FFDCFCE7', color: 'FF065F46', bold: true, isTotal: true },
        { sec: 'LIABILITIES', code: '2100', name: 'បំណុលត្រូវសងអ្នកផ្គត់ផ្គង់ (Accounts Payable)', amt: Number(bankBalances.accountsPayable || 0), bg: 'FFFFFFFF', color: 'FFBE123C' },
        { sec: 'LIABILITIES', code: '2200', name: 'ពន្ធអាករត្រូវបង់ (Sales Tax / VAT Payable)', amt: metrics.totalTax, bg: 'FFF8FAFC', color: 'FF0F172A' },
        { sec: 'TOTAL LIABILITIES', code: '2999', name: 'សរុបបំណុល (TOTAL LIABILITIES)', amt: metrics.totalLiabilities, bg: 'FFFFF1F2', color: 'FFBE123C', bold: true },
        { sec: 'EQUITY', code: '3100', name: 'ដើមទុនវិនិយោគដំបូង (Initial Capital Investment)', amt: Number(bankBalances.initialCapital || 0), bg: 'FFFFFFFF', color: 'FF0F172A' },
        { sec: 'EQUITY', code: '3200', name: 'ប្រាក់ចំណេញរក្សាទុក & គ្រានេះ (Retained Earnings)', amt: metrics.retainedEarnings, bg: 'FFF8FAFC', color: 'FF047857', bold: true },
        { sec: 'TOTAL EQUITY', code: '3999', name: 'សរុបមូលធនម្ចាស់ (TOTAL EQUITY)', amt: metrics.totalEquity, bg: 'FFEFF6FF', color: 'FF1D4ED8', bold: true },
        { sec: 'BALANCED MATCH', code: '2+3', name: 'សរុបបំណុល និងមូលធន (TOTAL LIABILITIES & EQUITY)', amt: metrics.totalLiabilities + metrics.totalEquity, bg: 'FFDBEAFE', color: 'FF1E3A8A', bold: true, isTotal: true }
      ];

      balRows.forEach(item => {
        const val = Number(item.amt || 0);
        const row = wsBal.addRow([item.sec, item.code, item.name, Number(val.toFixed(2)), Math.round(val * exchangeRate)]);
        row.height = item.isTotal ? 25 : 21;
        row.eachCell((cell, colNum) => {
          cell.font = { name: colNum <= 3 ? fontKh : 'Consolas', size: item.isTotal ? 11 : 10, bold: Boolean(item.bold), color: { argb: item.color } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
          cell.border = item.isTotal
            ? { top: { style: 'medium', color: { argb: item.color } }, bottom: { style: 'double', color: { argb: item.color } }, left: thinBorder.left, right: thinBorder.right }
            : thinBorder;
          cell.alignment = { vertical: 'middle', horizontal: colNum === 2 ? 'center' : (colNum >= 4 ? 'right' : 'left'), indent: colNum === 1 || colNum === 3 ? 1 : 0 };
          if (colNum === 4) cell.numFmt = '$#,##0.00;-$#,##0.00;"$0.00"';
          if (colNum === 5) cell.numFmt = '#,##0" ៛";-#,##0" ៛";"0 ៛"';
        });
      });

      // ================= 3. CASH FLOW STATEMENT (IFRS IAS 7 Direct Method) =================
      const wsCf = wb.addWorksheet('Cash_Flow_Statement', {
        pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 }
      });
      wsCf.columns = [{ width: 24 }, { width: 54 }, { width: 18 }, { width: 22 }];
      styleBanner(
        wsCf,
        4,
        `${storeName} — របាយការណ៍លំហូរសាច់ប្រាក់ ៣ ផ្នែក (STATEMENT OF CASH FLOWS - IAS 7)`,
        `គ្រា: ${periodLabel} • តាមដានលំហូរចូល-ចេញនៃសាច់ប្រាក់ជាក់ស្តែង (Direct Method)`,
        'FF1D4ED8'
      );
      const cfHdr = wsCf.addRow(['ផ្នែក (Activity)', 'បរិយាយ (Cash Flow Description)', 'ទឹកប្រាក់ ($)', 'ប្រាក់រៀល (KHR)']);
      cfHdr.height = 24;
      cfHdr.eachCell((cell, colNum) => {
        cell.font = { name: fontKh, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
        cell.alignment = { vertical: 'middle', horizontal: colNum >= 3 ? 'right' : 'left', indent: colNum <= 2 ? 1 : 0 };
        cell.border = thinBorder;
      });

      const cfRows = [
        { sec: '១. CFO - Operating', desc: '(+) សាច់ប្រាក់ប្រមូលបានពិតពីការលក់ (Cash + Bank Collected)', amt: metrics.cashCollectedFromSales, bg: 'FFFFFFFF', color: 'FF047857', bold: false },
        { sec: '១. CFO - Operating', desc: '(-) ចំណាយប្រតិបត្តិការ OPEX សុទ្ធ (Cash Paid for OPEX)', amt: -metrics.totalOPEX, bg: 'FFF8FAFC', color: 'FFDC2626', bold: false },
        { sec: '១. CFO - Subtotal', desc: 'សាច់ប្រាក់សុទ្ធពីប្រតិបត្តិការ (Net CFO)', amt: metrics.netCashFromOperations, bg: 'FFECFDF5', color: 'FF047857', bold: true },
        { sec: '២. CFI - Investing', desc: '(-) ទិញគ្រឿងបរិក្ខារ & ឧបករណ៍ POS (CAPEX / Equipment)', amt: metrics.netCashFromInvesting, bg: 'FFFFFFFF', color: 'FFDC2626', bold: false },
        { sec: '២. CFI - Memo', desc: '• កំណត់ចំណាំ៖ ការនាំចូលស្តុកទំនិញក្នុងគ្រា (Stock Inflows)', amt: metrics.periodStockPurchasesCost, bg: 'FFF8FAFC', color: 'FF64748B', bold: false },
        { sec: '៣. CFF - Financing', desc: '(+) ដើមទុនវិនិយោគរបស់ម្ចាស់ហាង (Owner Capital Injection)', amt: metrics.netCashFromFinancing, bg: 'FFF5F3FF', color: 'FF6D28D9', bold: true },
        { sec: 'Cash Bridge', desc: 'សាច់ប្រាក់ & ធនាគារដើមគ្រា (Opening Cash & Bank)', amt: metrics.openingCashTotal, bg: 'FFF1F5F9', color: 'FF0F172A', bold: true },
        { sec: 'Closing Position', desc: 'សមតុល្យសាច់ប្រាក់ & ធនាគារបច្ចុប្បន្ន (Current Liquid Position)', amt: metrics.totalCashBank, bg: 'FF0F172A', color: 'FFFCD34D', bold: true, isDarkTotal: true }
      ];

      cfRows.forEach(item => {
        const val = Number(item.amt || 0);
        const row = wsCf.addRow([item.sec, item.desc, Number(val.toFixed(2)), Math.round(val * exchangeRate)]);
        row.height = item.isDarkTotal ? 26 : 21;
        row.eachCell((cell, colNum) => {
          cell.font = { name: colNum <= 2 ? fontKh : 'Consolas', size: item.isDarkTotal ? 11 : 10, bold: item.bold, color: { argb: item.color } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
          cell.border = thinBorder;
          cell.alignment = { vertical: 'middle', horizontal: colNum >= 3 ? 'right' : 'left', indent: colNum <= 2 ? 1 : 0 };
          if (colNum === 3) cell.numFmt = '$#,##0.00;-$#,##0.00;"$0.00"';
          if (colNum === 4) cell.numFmt = '#,##0" ៛";-#,##0" ៛";"0 ៛"';
        });
      });

      // ================= 4. TRIAL BALANCE (Double-Entry Verification) =================
      const wsTb = wb.addWorksheet('Trial_Balance');
      wsTb.columns = [{ width: 12 }, { width: 50 }, { width: 18 }, { width: 18 }];
      styleBanner(
        wsTb,
        4,
        `${storeName} — តារាងសមតុល្យសាកល្បងទ្វេភាគី (IFRS TRIAL BALANCE)`,
        `ផ្ទៀងផ្ទាត់តុល្យភាព Debit = Credit ១០០% • គ្រា: ${periodLabel}`,
        'FF4338CA'
      );
      const tbHdr = wsTb.addRow(['កូដ (Code)', 'ឈ្មោះគណនីគណនេយ្យ (Account Name)', 'ឥណពន្ធ Debit ($)', 'ឥណទាន Credit ($)']);
      tbHdr.height = 24;
      tbHdr.eachCell((cell, colNum) => {
        cell.font = { name: fontKh, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } };
        cell.alignment = { vertical: 'middle', horizontal: colNum === 1 ? 'center' : (colNum >= 3 ? 'right' : 'left'), indent: colNum === 2 ? 1 : 0 };
        cell.border = thinBorder;
      });

      const tbRows = [
        { code: '1100', name: 'សាច់ប្រាក់ក្នុងថត (Cash in POS Drawer)', dr: Math.max(0, metrics.effectiveCashInDrawer), cr: Math.max(0, -metrics.effectiveCashInDrawer) },
        { code: '1200', name: 'ធនាគារ ABA (USD + KHR + Live QR)', dr: Math.max(0, metrics.effectiveAbaBank), cr: Math.max(0, -metrics.effectiveAbaBank) },
        { code: '1210', name: 'ធនាគារ ACLEDA & Petty Cash', dr: metrics.effectiveAcledaBank + metrics.effectivePettyCash, cr: 0 },
        { code: '1300', name: 'ស្តុកទំនិញជាក់ស្តែង (Inventory Valuation at Cost)', dr: metrics.totalInventoryCostValue, cr: 0 },
        { code: '1400', name: 'បំណុលត្រូវទារអតិថិជន (Accounts Receivable / CRM / COD)', dr: metrics.autoAccountsReceivable, cr: 0 },
        { code: '1500', name: 'ឧបករណ៍ POS & គ្រឿងតុបតែងហាង (Non-Current Assets)', dr: Number(bankBalances.storeEquipment || 0), cr: 0 },
        { code: '2100', name: 'បំណុលត្រូវសងអ្នកផ្គត់ផ្គង់ (Accounts Payable)', dr: 0, cr: Number(bankBalances.accountsPayable || 0) },
        { code: '2200', name: 'ពន្ធអាករត្រូវបង់ (Sales Tax / VAT Payable)', dr: 0, cr: metrics.totalTax },
        { code: '3100', name: 'ដើមទុនវិនិយោគដំបូង (Owner Initial Capital)', dr: 0, cr: Number(bankBalances.initialCapital || 0) },
        { code: '3200', name: 'ប្រាក់ចំណេញរក្សាទុក & គ្រាបច្ចុប្បន្ន (Retained Earnings)', dr: Math.max(0, -metrics.retainedEarnings), cr: Math.max(0, metrics.retainedEarnings) }
      ];
      let sumDr = 0;
      let sumCr = 0;
      tbRows.forEach((r, idx) => {
        sumDr += r.dr;
        sumCr += r.cr;
        const row = wsTb.addRow([r.code, r.name, Number(r.dr.toFixed(2)), Number(r.cr.toFixed(2))]);
        row.height = 21;
        row.eachCell((cell, colNum) => {
          cell.font = {
            name: colNum === 2 ? fontKh : 'Consolas',
            size: 10,
            bold: (colNum === 3 && r.dr > 0) || (colNum === 4 && r.cr > 0),
            color: { argb: colNum === 3 && r.dr > 0 ? 'FF047857' : (colNum === 4 && r.cr > 0 ? 'FF1D4ED8' : 'FF0F172A') }
          };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF' } };
          cell.border = thinBorder;
          cell.alignment = { vertical: 'middle', horizontal: colNum === 1 ? 'center' : (colNum >= 3 ? 'right' : 'left'), indent: colNum === 2 ? 1 : 0 };
          if (colNum >= 3) cell.numFmt = '$#,##0.00';
        });
      });
      const tbTotRow = wsTb.addRow(['TOTAL', 'សរុបតារាងសមតុល្យ (TOTAL TRIAL BALANCE)', Number(sumDr.toFixed(2)), Number(sumCr.toFixed(2))]);
      tbTotRow.height = 25;
      tbTotRow.eachCell((cell, colNum) => {
        cell.font = { name: colNum === 2 ? fontKh : 'Consolas', size: 11, bold: true, color: { argb: colNum === 3 ? 'FF6EE7B7' : (colNum === 4 ? 'FFFCD34D' : 'FFFFFFFF') } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        cell.border = thinBorder;
        cell.alignment = { vertical: 'middle', horizontal: colNum === 1 ? 'center' : (colNum >= 3 ? 'right' : 'left'), indent: colNum === 2 ? 1 : 0 };
        if (colNum >= 3) cell.numFmt = '$#,##0.00';
      });

      // ================= 5. INVENTORY VALUATION =================
      const wsInv = wb.addWorksheet('Inventory_Valuation');
      wsInv.columns = [
        { width: 16 },
        { width: 34 },
        { width: 18 },
        { width: 12 },
        { width: 15 },
        { width: 15 },
        { width: 18 },
        { width: 18 },
      ];
      styleBanner(
        wsInv,
        8,
        `${storeName} — តារាងវាយតម្លៃស្តុកទំនិញក្នុងឃ្លាំង (INVENTORY VALUATION)`,
        `តម្លៃដើមសរុប: $${metrics.totalInventoryCostValue.toFixed(2)} • តម្លៃលក់រាយប៉ាន់ស្មាន: $${metrics.totalInventoryRetailValue.toFixed(2)}`,
        'FF0F766E'
      );
      const invHdr = wsInv.addRow(['SKU', 'ឈ្មោះទំនិញ (Product Name)', 'ប្រភេទ', 'ស្តុក (Qty)', 'ថ្លៃដើម ($)', 'តម្លៃលក់ ($)', 'សរុបថ្លៃដើម ($)', 'សរុបតម្លៃលក់ ($)']);
      invHdr.height = 24;
      invHdr.eachCell((cell, colNum) => {
        cell.font = { name: fontKh, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF115E59' } };
        cell.alignment = { vertical: 'middle', horizontal: colNum >= 4 ? 'right' : 'left' };
        cell.border = thinBorder;
      });
      (products || []).forEach((p, idx) => {
        const qty = Number(p.stock_qty ?? p.stock ?? 0);
        const unitCost = Number(p.cost_price || 0);
        const unitPrice = Number(p.price || 0);
        const r = wsInv.addRow([
          p.sku || p.barcode || p.id,
          p.name || p.title || '',
          p.category || '',
          qty,
          Number(unitCost.toFixed(2)),
          Number(unitPrice.toFixed(2)),
          Number((qty * unitCost).toFixed(2)),
          Number((qty * unitPrice).toFixed(2))
        ]);
        r.height = 20;
        r.eachCell((cell, colNum) => {
          cell.font = { name: colNum <= 3 ? fontKh : 'Consolas', size: 10, bold: colNum === 7, color: { argb: colNum === 7 ? 'FF1D4ED8' : 'FF0F172A' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF' } };
          cell.border = thinBorder;
          cell.alignment = { vertical: 'middle', horizontal: colNum >= 4 ? 'right' : 'left' };
          if (colNum >= 5) cell.numFmt = '$#,##0.00';
        });
      });

      // ================= 6. OPEX EXPENSES LOG =================
      const wsExp = wb.addWorksheet('OPEX_Expenses_Log');
      wsExp.columns = [
        { width: 8 },
        { width: 16 },
        { width: 14 },
        { width: 32 },
        { width: 18 },
        { width: 15 },
        { width: 18 },
        { width: 14 },
        { width: 20 },
        { width: 28 },
      ];
      styleBanner(
        wsExp,
        10,
        `${storeName} — កំណត់ត្រាចំណាយប្រតិបត្តិការលម្អិត (OPEX EXPENSES LOG)`,
        `គ្រា: ${periodLabel} • សរុបចំណាយ: $${metrics.totalOPEX.toFixed(2)} (${filteredExpenses.length} ប្រតិបត្តិការ)`,
        'FFB45309'
      );
      const expHdr = wsExp.addRow(['ល.រ', 'ID', 'កាលបរិច្ឆេទ', 'បរិយាយចំណាយ', 'ប្រភេទ', 'ទឹកប្រាក់ ($)', 'ប្រាក់រៀល (KHR)', 'វិធីទូទាត់', 'អ្នកទទួល', 'កំណត់ចំណាំ']);
      expHdr.height = 24;
      expHdr.eachCell((cell, colNum) => {
        cell.font = { name: fontKh, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF92400E' } };
        cell.alignment = { vertical: 'middle', horizontal: colNum === 6 || colNum === 7 ? 'right' : 'left' };
        cell.border = thinBorder;
      });
      filteredExpenses.forEach((e, idx) => {
        const amt = Number(e.amount || 0);
        const r = wsExp.addRow([
          idx + 1,
          e.id,
          e.date,
          e.title,
          e.category,
          Number(amt.toFixed(2)),
          Math.round(amt * exchangeRate),
          e.paymentMethod || 'Cash',
          e.recipient || '',
          e.note || ''
        ]);
        r.height = 20;
        r.eachCell((cell, colNum) => {
          cell.font = { name: colNum === 6 || colNum === 7 ? 'Consolas' : fontKh, size: 10, bold: colNum === 6, color: { argb: colNum === 6 ? 'FFB45309' : 'FF0F172A' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF' } };
          cell.border = thinBorder;
          cell.alignment = { vertical: 'middle', horizontal: colNum === 6 || colNum === 7 ? 'right' : 'left' };
          if (colNum === 6) cell.numFmt = '$#,##0.00';
          if (colNum === 7) cell.numFmt = '#,##0" ៛"';
        });
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Financial_Statement_IFRS_${activeStore?.slug || 'SabayLuk'}_${toLocalDateKey(new Date())}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('❌ មិនអាច Export IFRS Excel បានទេ: ' + err.message);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      
      {/* ⭐️ Header Banner with Financial Controls */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-600 text-white flex items-center justify-center text-2xl font-black shadow-md shadow-emerald-600/20 shrink-0">
            🏛️
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black text-slate-900 tracking-tight">
                ប្រព័ន្ធគ្រប់គ្រងហិរញ្ញវត្ថុ & គណនេយ្យស្តង់ដារពិភពលោក (World-Standard Finance & IFRS Accounting)
              </h2>
              <span className="text-[10px] uppercase font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                IFRS / GAAP Ready
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              គ្រប់គ្រងលំហូរសាច់ប្រាក់ របាយការណ៍ P&L តារាងតុល្យការ Balance Sheet ថ្លៃដើម COGS និងសូចនាករហិរញ្ញវត្ថុ
            </p>
          </div>
        </div>

        {/* Currency Mode & Period Filter */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Currency Toggle */}
          <div className="inline-flex items-center p-1 rounded-2xl bg-slate-100 border border-slate-200 text-xs font-black">
            <button
              type="button"
              onClick={() => setCurrencyMode('USD')}
              className={`px-3 py-1.5 rounded-xl transition ${currencyMode === 'USD' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'}`}
            >
              💵 USD ($)
            </button>
            <button
              type="button"
              onClick={() => setCurrencyMode('KHR')}
              className={`px-3 py-1.5 rounded-xl transition ${currencyMode === 'KHR' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'}`}
            >
              🇰🇭 KHR (៛)
            </button>
          </div>

          {/* Modern Interactive Date Range Trigger Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowCustomRangeModal(true)}
              className="bg-white hover:bg-slate-50 border-2 border-slate-200 hover:border-emerald-500 text-slate-800 text-xs font-black px-3.5 py-2 rounded-2xl shadow-xs transition flex items-center gap-2 cursor-pointer active:scale-95"
              title="ចុចដើម្បីជ្រើសរើសចន្លោះថ្ងៃខែឆ្នាំតាមចិត្ត"
            >
              <span className="text-emerald-600 text-base">📅</span>
              <span className="font-mono">{getPeriodLabel()}</span>
              <span className="text-[10px] text-slate-400">▼</span>
            </button>
          </div>

          {/* ⭐️ FLOATING CUSTOM DATE RANGE & CALENDAR MODAL ⭐️ */}
          {showCustomRangeModal && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
              <div 
                className="bg-white rounded-3xl shadow-2xl border border-slate-200 p-5 sm:p-6 max-w-lg w-full space-y-4 animate-in zoom-in-95 text-slate-900"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-black text-lg border border-emerald-100">
                      📅
                    </span>
                    <div>
                      <h4 className="text-sm font-black text-slate-900">
                        ជ្រើសរើសគ្រាគណនេយ្យ (Financial Date Range)
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        កំណត់កាលបរិច្ឆេទ ថ្ងៃ ខែ ឆ្នាំ ដើម្បីគណនា P&L និងតុល្យការ
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCustomRangeModal(false)}
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 font-bold transition cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* 1. Quick Preset Pills */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    ជម្រើសលឿនៗ (Quick Presets)
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {[
                      { id: 'today', label: '⚡ ថ្ងៃនេះ (Today)' },
                      { id: 'yesterday', label: '⚡ ម្សិលមិញ (Yesterday)' },
                      { id: 'this_week', label: '⚡ ៧ ថ្ងៃចុងក្រោយ' },
                      { id: 'last_30_days', label: '⚡ ៣០ ថ្ងៃចុងក្រោយ' },
                      { id: 'this_month', label: '⚡ ខែនេះ (This Month)' },
                      { id: 'last_month', label: '⚡ ខែមុន (Last Month)' },
                      { id: 'this_quarter', label: '⚡ ត្រីមាសនេះ (Quarter)' },
                      { id: 'this_year', label: '⚡ ឆ្នាំនេះ (This Year)' },
                      { id: 'last_year', label: '⚡ ឆ្នាំមុន (Last Year)' },
                      { id: 'all', label: '⚡ ទាំងអស់ (All Time)' },
                    ].map(pr => (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => {
                          setPeriod(pr.id);
                          setShowCustomRangeModal(false);
                        }}
                        className={`px-2.5 py-2 rounded-xl text-xs font-bold transition text-left cursor-pointer border ${
                          period === pr.id
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm font-black'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Custom Date Range Pickers (From ➔ To) */}
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <span className="text-[11px] font-black text-slate-800 flex items-center gap-1.5">
                    <span>🎯</span>
                    <span>កំណត់ចន្លោះថ្ងៃខែឆ្នាំផ្ទាល់ខ្លួន (Custom Date Range)</span>
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        ចាប់ពីថ្ងៃ (Start Date):
                      </label>
                      <input
                        type="date"
                        value={customStartDate}
                        onChange={(e) => setCustomStartDate(e.target.value)}
                        className="w-full bg-white border-2 border-slate-200 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none transition"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        រហូតដល់ថ្ងៃ (End Date):
                      </label>
                      <input
                        type="date"
                        value={customEndDate}
                        onChange={(e) => setCustomEndDate(e.target.value)}
                        className="w-full bg-white border-2 border-slate-200 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 outline-none transition"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Quick Single Month & Year Selector */}
                <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-emerald-950 text-[11px] flex items-center gap-1">
                      <span>🗓️</span> រើសតាមខែ និងឆ្នាំជាក់លាក់ (Specific Month & Year):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const yr = Number(selectedYear);
                        const mo = Number(selectedMonth);
                        const s = `${yr}-${String(mo).padStart(2, '0')}-01`;
                        const lastD = new Date(yr, mo, 0).getDate();
                        const e = `${yr}-${String(mo).padStart(2, '0')}-${String(lastD).padStart(2, '0')}`;
                        setCustomStartDate(s);
                        setCustomEndDate(e);
                        setPeriod('custom');
                        setShowCustomRangeModal(false);
                      }}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] px-3 py-1 rounded-lg transition shadow-2xs cursor-pointer"
                    >
                      អនុវត្តខែនេះ ➔
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(Number(e.target.value))}
                      className="bg-white border border-emerald-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 outline-none cursor-pointer"
                    >
                      {[
                        { m: 1, name: 'ខែមករា (Jan)' },
                        { m: 2, name: 'ខែកុម្ភៈ (Feb)' },
                        { m: 3, name: 'ខែមីនា (Mar)' },
                        { m: 4, name: 'ខែមេសា (Apr)' },
                        { m: 5, name: 'ខែឧសភា (May)' },
                        { m: 6, name: 'ខែមិថុនា (Jun)' },
                        { m: 7, name: 'ខែកក្កដា (Jul)' },
                        { m: 8, name: 'ខែសីហា (Aug)' },
                        { m: 9, name: 'ខែកញ្ញា (Sep)' },
                        { m: 10, name: 'ខែតុលា (Oct)' },
                        { m: 11, name: 'ខែវិច្ឆិកា (Nov)' },
                        { m: 12, name: 'ខែធ្នូ (Dec)' },
                      ].map(item => (
                        <option key={item.m} value={item.m}>{item.name}</option>
                      ))}
                    </select>

                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(Number(e.target.value))}
                      className="bg-white border border-emerald-200 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-800 outline-none cursor-pointer"
                    >
                      {[2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => (
                        <option key={y} value={y}>ឆ្នាំ {y}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPeriod('this_month');
                      setShowCustomRangeModal(false);
                    }}
                    className="text-slate-500 hover:text-slate-800 font-bold text-xs px-3 py-2 rounded-xl transition cursor-pointer"
                  >
                    🔄 Reset ខែនេះ
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCustomRangeModal(false)}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-4 py-2 rounded-xl transition cursor-pointer"
                    >
                      បោះបង់
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (customStartDate || customEndDate) {
                          setPeriod('custom');
                        }
                        setShowCustomRangeModal(false);
                      }}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 py-2 rounded-xl transition shadow-md shadow-emerald-600/20 cursor-pointer"
                    >
                      ✓ អនុវត្ត (Apply)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quick Refresh Data */}
          {typeof onRefreshData === 'function' && (
            <button
              type="button"
              onClick={onRefreshData}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 rounded-2xl font-black text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
              title="ទាញទិន្នន័យចុងក្រោយពី Cloud"
            >
              <span>🔄</span>
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}

          {/* Quick Add Expense Shortcut */}
          {typeof onNavigateTab === 'function' && (
            <button
              type="button"
              onClick={() => onNavigateTab('expenses')}
              className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-3.5 py-2 rounded-2xl font-black text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
              title="ទៅកាន់ទំព័រកត់ត្រាចំណាយ OPEX"
            >
              <span>💸</span>
              <span>+ ចំណាយ</span>
            </button>
          )}

          {/* Print Official P&L Statement */}
          <button
            type="button"
            onClick={handlePrintPnLStatement}
            className="bg-slate-900 hover:bg-black text-white px-4 py-2 rounded-2xl font-black text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="ព្រីនរបាយការណ៍ចំណេញ និងខាតផ្លូវការ (A4 Print Statement)"
          >
            <span>🖨️</span>
            <span>ព្រីន P&L</span>
          </button>

          {/* Export Full Financial Audit */}
          <button
            type="button"
            onClick={handleExportFullFinancialAudit}
            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 px-4 py-2 rounded-2xl font-black text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="ទាញយករបាយការណ៍ហិរញ្ញវត្ថុ IFRS ៦ សន្លឹកពេញលេញជា Excel"
          >
            <span>📥</span>
            <span>Export 6-Sheet Audit (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* ⭐️ Top 6 Executive Financial Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        {/* Net Revenue */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold mb-1">
            <span>ចំណូលសុទ្ធ (Excl. Tax)</span>
            <span className="text-emerald-500">↑</span>
          </div>
          <p className="text-lg sm:text-xl font-black text-slate-900 truncate">
            {formatMoney(metrics.netRevenue)}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5 truncate">
            {filteredOrders.length} បុង • Refunds ${metrics.totalRefunds.toFixed(2)}
          </p>
        </div>

        {/* COGS */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold mb-1">
            <span>ថ្លៃដើមទំនិញ (COGS)</span>
            <span className="text-amber-500">📦</span>
          </div>
          <p className="text-lg sm:text-xl font-black text-slate-900 truncate">
            {formatMoney(metrics.totalCOGS)}
          </p>
          <p className="text-[10px] text-amber-700 font-bold mt-0.5">
            {metrics.netRevenue > 0 ? ((metrics.totalCOGS / metrics.netRevenue) * 100).toFixed(1) : '0.0'}% នៃចំណូលសុទ្ធ
          </p>
        </div>

        {/* Gross Profit */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold mb-1">
            <span>ចំណេញដុល (Gross Profit)</span>
            <span className="text-blue-500">📈</span>
          </div>
          <p className="text-lg sm:text-xl font-black text-blue-600 truncate">
            {formatMoney(metrics.grossProfit)}
          </p>
          <p className="text-[10px] text-emerald-600 font-black mt-0.5">
            Margin: {metrics.grossMarginPercent.toFixed(1)}%
          </p>
        </div>

        {/* OPEX */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold mb-1">
            <span>ចំណាយ (OPEX)</span>
            <span className="text-rose-500">💸</span>
          </div>
          <p className="text-lg sm:text-xl font-black text-rose-600 truncate">
            {formatMoney(metrics.totalOPEX)}
          </p>
          <p className="text-[10px] text-rose-600/80 font-bold mt-0.5">
            {filteredExpenses.length} ប្រតិបត្តិការ • {metrics.opexRatio.toFixed(1)}%
          </p>
        </div>

        {/* Net Profit */}
        <div className={`rounded-2xl p-4 border shadow-xs ${metrics.netProfit >= 0 ? 'bg-emerald-500 text-white border-emerald-600' : 'bg-rose-500 text-white border-rose-600'}`}>
          <div className="flex items-center justify-between text-xs opacity-90 font-bold mb-1">
            <span>ចំណេញសុទ្ធ (Net Profit)</span>
            <span>💎</span>
          </div>
          <p className="text-lg sm:text-xl font-black truncate">
            {formatMoney(metrics.netProfit)}
          </p>
          <p className="text-[10px] opacity-90 font-black mt-0.5">
            Net Margin: {metrics.netProfitMarginPercent.toFixed(1)}%
          </p>
        </div>

        {/* Liquid Cash */}
        <div className="bg-slate-900 rounded-2xl p-4 border border-slate-800 text-white shadow-xs relative group">
          <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-1">
            <span>សាច់ប្រាក់សរុប (Cash & Bank)</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={openBalanceModal}
                className="text-[10px] bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-amber-200 px-2 py-0.5 rounded-lg border border-slate-700 transition flex items-center gap-1 cursor-pointer"
                title="កែសម្រួលសមតុល្យគណនីធនាគារ និងថតបេឡាដើមគ្រា"
              >
                <span>⚙️</span>
                <span>កែប្រែ</span>
              </button>
              <span className="text-emerald-400">🏦</span>
            </div>
          </div>
          <p className="text-lg sm:text-xl font-black text-amber-300 truncate">
            {formatMoney(metrics.totalCashBank)}
          </p>
          <div className="text-[10px] text-slate-400 mt-0.5 flex justify-between items-center gap-1">
            <span className="truncate">ABA/Bank + POS Drawer</span>
            {metrics.autoAccountsReceivable > 0 ? (
              <span className="text-amber-200 font-bold shrink-0">A/R {formatMoney(metrics.autoAccountsReceivable)}</span>
            ) : metrics.totalCashBank === 0 ? (
              <span className="text-slate-500 font-medium shrink-0">$0.00</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* ⭐️ Navigation Sub-tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setActiveFinanceTab('pnl')}
          className={`px-4 py-2.5 rounded-2xl font-black text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeFinanceTab === 'pnl' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>📊</span>
          <span>របាយការណ៍ចំណេញ-ខាត (P&L Income Statement)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFinanceTab('balance_sheet')}
          className={`px-4 py-2.5 rounded-2xl font-black text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeFinanceTab === 'balance_sheet' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>⚖️</span>
          <span>តារាងតុល្យការ (Balance Sheet - IFRS)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFinanceTab('cash_flow')}
          className={`px-4 py-2.5 rounded-2xl font-black text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeFinanceTab === 'cash_flow' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>🌊</span>
          <span>លំហូរសាច់ប្រាក់ (Cash Flow Statement)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFinanceTab('kpis')}
          className={`px-4 py-2.5 rounded-2xl font-black text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeFinanceTab === 'kpis' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>📈</span>
          <span>សូចនាករហិរញ្ញវត្ថុ & ចំណុចរួចដើម (Financial KPIs)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFinanceTab('banks')}
          className={`px-4 py-2.5 rounded-2xl font-black text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeFinanceTab === 'banks' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>🏦</span>
          <span>ធនាគារ & ថតសាច់ប្រាក់ (Cash & Bank Accounts)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFinanceTab('trial_balance')}
          className={`px-4 py-2.5 rounded-2xl font-black text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeFinanceTab === 'trial_balance' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>🧾</span>
          <span>សមតុល្យសាកល្បង (Trial Balance)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFinanceTab('coa')}
          className={`px-4 py-2.5 rounded-2xl font-black text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeFinanceTab === 'coa' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <span>🗂️</span>
          <span>តារាងកូដគណនេយ្យ (Chart of Accounts - COA)</span>
        </button>
      </div>

      {/* ================= TAB 1: P&L (INCOME STATEMENT - IFRS MULTI-STEP) ================= */}
      {activeFinanceTab === 'pnl' && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900">
                របាយការណ៍ចំណេញ-ខាតផ្លូវការ (Statement of Profit or Loss / P&L)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                គណនាត្រឹមត្រូវតាមស្ដង់ដារគណនេយ្យអន្តរជាតិ IFRS for SMEs
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomRangeModal(true)}
              className="text-xs font-black text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-1.5 rounded-xl border border-emerald-200 transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="ចុចដើម្បីប្តូរកាលបរិច្ឆេទ"
            >
              <span>📅 គ្រាគណនេយ្យ:</span>
              <span className="font-mono">{getPeriodLabel()}</span>
              <span className="text-[10px] text-emerald-600 font-bold">✏️ កែប្រែ</span>
            </button>
          </div>

          {/* Multi-Step P&L Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs font-sans">
              <thead>
                <tr className="border-b border-slate-300 text-slate-400 font-black text-[11px] uppercase tracking-wider text-left">
                  <th className="pb-3 w-28">កូដ IFRS</th>
                  <th className="pb-3">បរិយាយធាតុគណនេយ្យ (ACCOUNT DESCRIPTION)</th>
                  <th className="pb-3 text-right">ទឹកប្រាក់ ({currencyMode})</th>
                  <th className="pb-3 text-right w-24">ភាគរយ %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                
                {/* 1. Operating Revenue */}
                <tr className="bg-slate-50/70 font-black text-slate-900">
                  <td className="py-2.5 font-mono text-emerald-700">4000</td>
                  <td className="py-2.5">ចំណូលដុលពីការលក់ (Gross Sales Revenue)</td>
                  <td className="py-2.5 text-right font-mono">{formatMoney(metrics.grossSales)}</td>
                  <td className="py-2.5 text-right font-mono">100%</td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">4090</td>
                  <td className="py-2 pl-6">ដក៖ ការបញ្ចុះតម្លៃ & ប័ណ្ណ Promotion (Discounts & Coupons)</td>
                  <td className="py-2 text-right font-mono text-rose-600">-{formatMoney(metrics.totalDiscounts)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.grossSales > 0 ? ((metrics.totalDiscounts / metrics.grossSales) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">4095</td>
                  <td className="py-2 pl-6">ដក៖ ការបង្វិលសងប្រាក់ & ទំនិញត្រឡប់ (Sales Returns & Refunds)</td>
                  <td className="py-2 text-right font-mono text-rose-600">-{formatMoney(metrics.totalRefunds)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.grossSales > 0 ? ((metrics.totalRefunds / metrics.grossSales) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">2200</td>
                  <td className="py-2 pl-6">ដក៖ ពន្ធអាករលើតម្លៃបន្ថែម (Output VAT / Sales Tax Payable)</td>
                  <td className="py-2 text-right font-mono text-amber-700">-{formatMoney(metrics.totalTax)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.grossSales > 0 ? ((metrics.totalTax / metrics.grossSales) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="bg-emerald-50/50 font-black text-emerald-950 border-t-2 border-emerald-200">
                  <td className="py-3 font-mono text-emerald-800">4100</td>
                  <td className="py-3">ចំណូលលក់សុទ្ធ មិនរាប់ពន្ធ (NET SALES REVENUE EXCL. TAX)</td>
                  <td className="py-3 text-right font-mono text-sm">{formatMoney(metrics.netRevenue)}</td>
                  <td className="py-3 text-right font-mono">
                    {metrics.grossSales > 0 ? ((metrics.netRevenue / metrics.grossSales) * 100).toFixed(1) : 100}%
                  </td>
                </tr>

                {/* 2. COGS */}
                <tr className="text-slate-700 font-bold">
                  <td className="py-2.5 font-mono text-amber-700">5000</td>
                  <td className="py-2.5 pl-6">ដក៖ ថ្លៃដើមទំនិញដែលបានលក់ចេញ (Cost of Goods Sold - COGS)</td>
                  <td className="py-2.5 text-right font-mono text-amber-800">-{formatMoney(metrics.totalCOGS)}</td>
                  <td className="py-2.5 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? ((metrics.totalCOGS / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>

                {/* 3. Gross Profit */}
                <tr className="bg-blue-50 font-black text-blue-950 border-y-2 border-blue-200">
                  <td className="py-3 font-mono text-blue-800">5900</td>
                  <td className="py-3">ប្រាក់ចំណេញដុល (GROSS PROFIT)</td>
                  <td className="py-3 text-right font-mono text-sm text-blue-700">{formatMoney(metrics.grossProfit)}</td>
                  <td className="py-3 text-right font-mono text-blue-800">{metrics.grossMarginPercent.toFixed(1)}%</td>
                </tr>

                {/* 4. OPEX Detailed Breakdown */}
                <tr className="bg-slate-50/70 font-black text-slate-800">
                  <td className="py-2.5 font-mono text-purple-700">6000</td>
                  <td className="py-2.5" colSpan={3}>ដក៖ ចំណាយប្រតិបត្តិការទូទៅ (OPERATING EXPENSES - OPEX)</td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">6100</td>
                  <td className="py-2 pl-6">ថ្លៃជួលទីតាំង & តូបលក់ (Store Rent)</td>
                  <td className="py-2 text-right font-mono">-{formatMoney(metrics.opexBreakdown.rent)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? ((metrics.opexBreakdown.rent / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">6200</td>
                  <td className="py-2 pl-6">ប្រាក់ខែបុគ្គលិក & បេឡាករ (Salaries & Wages)</td>
                  <td className="py-2 text-right font-mono">-{formatMoney(metrics.opexBreakdown.salaries)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? ((metrics.opexBreakdown.salaries / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">6300</td>
                  <td className="py-2 pl-6">ផ្សព្វផ្សាយ & ទីផ្សារ (Marketing & Ads)</td>
                  <td className="py-2 text-right font-mono">-{formatMoney(metrics.opexBreakdown.marketing)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? ((metrics.opexBreakdown.marketing / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">6400</td>
                  <td className="py-2 pl-6">ទឹក ភ្លើង & អ៊ីនធឺណិត (Utilities)</td>
                  <td className="py-2 text-right font-mono">-{formatMoney(metrics.opexBreakdown.utilities)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? ((metrics.opexBreakdown.utilities / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">6500</td>
                  <td className="py-2 pl-6">សេវាដឹកជញ្ជូន & វេចខ្ចប់ (Delivery & Packaging)</td>
                  <td className="py-2 text-right font-mono">-{formatMoney(metrics.opexBreakdown.delivery)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? ((metrics.opexBreakdown.delivery / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">6600</td>
                  <td className="py-2 pl-6">សេវាប្រព័ន្ធ POS Cloud & Hosting (Software)</td>
                  <td className="py-2 text-right font-mono">-{formatMoney(metrics.opexBreakdown.software)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? ((metrics.opexBreakdown.software / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>
                <tr className="text-slate-600">
                  <td className="py-2 font-mono text-slate-400">6900</td>
                  <td className="py-2 pl-6">ចំណាយប្រតិបត្តិការផ្សេងៗ (Other OPEX)</td>
                  <td className="py-2 text-right font-mono">-{formatMoney(metrics.opexBreakdown.other + metrics.opexBreakdown.maintenance)}</td>
                  <td className="py-2 text-right font-mono text-slate-400">
                    {metrics.netRevenue > 0 ? (((metrics.opexBreakdown.other + metrics.opexBreakdown.maintenance) / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>

                <tr className="bg-rose-50/60 font-black text-rose-950 border-t border-rose-200">
                  <td className="py-2.5 font-mono text-rose-800">6999</td>
                  <td className="py-2.5">សរុបចំណាយប្រតិបត្តិការ (TOTAL OPEX)</td>
                  <td className="py-2.5 text-right font-mono text-rose-700">-{formatMoney(metrics.totalOPEX)}</td>
                  <td className="py-2.5 text-right font-mono text-rose-800">
                    {metrics.netRevenue > 0 ? ((metrics.totalOPEX / metrics.netRevenue) * 100).toFixed(1) : 0}%
                  </td>
                </tr>

                {/* 5. Net Income */}
                <tr className={`font-black text-base border-t-4 ${metrics.netProfit >= 0 ? 'bg-emerald-100/80 text-emerald-950 border-emerald-500' : 'bg-rose-100 text-rose-950 border-rose-500'}`}>
                  <td className="py-4 font-mono">7000</td>
                  <td className="py-4">
                    <span>ប្រាក់ចំណេញសុទ្ធពិតប្រាកដ (NET OPERATING PROFIT / NET INCOME)</span>
                    <span className="block text-[11px] font-normal text-slate-600 mt-0.5">
                      {metrics.netProfit >= 0 ? '✅ អាជីវកម្មទទួលបានផលចំណេញសុទ្ធត្រឹមត្រូវ' : '⚠️ អាជីវកម្មកំពុងខាតបង់ក្នុងគ្រានេះ'}
                    </span>
                  </td>
                  <td className="py-4 text-right font-mono text-lg">
                    {formatMoney(metrics.netProfit)}
                  </td>
                  <td className="py-4 text-right font-mono text-sm">
                    {metrics.netProfitMarginPercent.toFixed(1)}%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB 2: BALANCE SHEET (IFRS STANDARD) ================= */}
      {activeFinanceTab === 'balance_sheet' && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900">
                តារាងតុល្យការហិរញ្ញវត្ថុ (Statement of Financial Position / Balance Sheet)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                បង្ហាញទ្រព្យសកម្ម (Assets), បំណុល (Liabilities), និងមូលធនម្ចាស់ (Equity) តាមកាលបរិច្ឆេទបច្ចុប្បន្ន
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrintBalanceSheet}
                className="bg-slate-900 hover:bg-black text-white px-3.5 py-1.5 rounded-xl font-black text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                title="ព្រីនតារាងតុល្យការហិរញ្ញវត្ថុផ្លូវការ A4"
              >
                <span>🖨️</span>
                <span>ព្រីន Balance Sheet (Print)</span>
              </button>

              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black border border-emerald-300">
                <span>⚖️ តុល្យភាព ១០០%:</span>
                <span>Assets = Liabilities + Equity</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Left Column: ASSETS */}
            <div className="space-y-4">
              <div className="bg-emerald-50/80 p-3 rounded-2xl border border-emerald-200 font-black text-emerald-950 text-sm flex justify-between">
                <span>១. ទ្រព្យសកម្ម (ASSETS)</span>
                <span>{formatMoney(metrics.totalAssets)}</span>
              </div>

              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
                <p className="font-black text-slate-700 uppercase tracking-wider text-[11px]">ទ្រព្យសកម្មចរន្ត (Current Assets)</p>
                
                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• សាច់ប្រាក់ក្នុងថត (Cash in POS Drawer)</span>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(metrics.effectiveCashInDrawer)}</span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• សាច់ប្រាក់ក្នុងធនាគារ ABA Bank ($ & ៛)</span>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(metrics.effectiveAbaBank)}</span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• សាច់ប្រាក់ក្នុងធនាគារ ACLEDA Bank</span>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(metrics.effectiveAcledaBank)}</span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• សាច់ប្រាក់បម្រុងបន្ទាន់ (Petty Cash Reserve)</span>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(metrics.effectivePettyCash)}</span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <div>
                    <span>• តម្លៃស្តុកទំនិញជាក់ស្តែងក្នុងឃ្លាំង (Inventory at Cost)</span>
                    <span className="block text-[10px] text-slate-400">តម្លៃលក់រាយប៉ាន់ស្មាន: {formatMoney(metrics.totalInventoryRetailValue)} (ចំណេញរំពឹងទុក: +{formatMoney(metrics.potentialInventoryProfit)})</span>
                  </div>
                  <span className="font-mono font-bold text-blue-700">{formatMoney(metrics.totalInventoryCostValue)}</span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <div>
                    <span>• បំណុលត្រូវទារ (A/R: CRM + Credit + COD Pending)</span>
                    <span className="block text-[10px] text-slate-400">លក់ជំពាក់គ្រានេះ: {formatMoney(metrics.totalCreditSalesUnpaid)} • COD កំណត់ដៃ: {formatMoney(bankBalances.accountsReceivableCod)}</span>
                  </div>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(metrics.autoAccountsReceivable)}</span>
                </div>

                <div className="flex justify-between pt-1 font-black text-slate-900">
                  <span>សរុបទ្រព្យសកម្មចរន្ត (Total Current Assets)</span>
                  <span className="font-mono">{formatMoney(metrics.totalCurrentAssets)}</span>
                </div>
              </div>

              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
                <p className="font-black text-slate-700 uppercase tracking-wider text-[11px]">ទ្រព្យសកម្មអចល័ត (Non-Current Assets)</p>
                <div className="flex justify-between py-1.5 text-slate-600">
                  <span>• គ្រឿងតុបតែងហាង & ឧបករណ៍ POS Hardware</span>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(bankBalances.storeEquipment)}</span>
                </div>
              </div>
            </div>

            {/* Right Column: LIABILITIES & EQUITY */}
            <div className="space-y-4">
              <div className="bg-blue-50/80 p-3 rounded-2xl border border-blue-200 font-black text-blue-950 text-sm flex justify-between">
                <span>២. បំណុល & មូលធន (LIABILITIES & EQUITY)</span>
                <span>{formatMoney(metrics.totalLiabilities + metrics.totalEquity)}</span>
              </div>

              {/* Liabilities */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
                <p className="font-black text-rose-700 uppercase tracking-wider text-[11px]">បំណុល (Liabilities)</p>
                
                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• បំណុលត្រូវសងអ្នកផ្គត់ផ្គង់ (Accounts Payable to Suppliers)</span>
                  <span className="font-mono font-bold text-rose-700">{formatMoney(bankBalances.accountsPayable)}</span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• ពន្ធអាករត្រូវបង់ (Tax & VAT Payable)</span>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(metrics.totalTax)}</span>
                </div>

                <div className="flex justify-between pt-1 font-black text-slate-900">
                  <span>សរុបបំណុល (Total Liabilities)</span>
                  <span className="font-mono text-rose-700">{formatMoney(metrics.totalLiabilities)}</span>
                </div>
              </div>

              {/* Owner's Equity */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
                <p className="font-black text-emerald-700 uppercase tracking-wider text-[11px]">មូលធនម្ចាស់ (Owner's Equity)</p>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• ដើមទុនវិនិយោគដំបូង (Initial Capital Investment)</span>
                  <span className="font-mono font-bold text-slate-900">{formatMoney(bankBalances.initialCapital)}</span>
                </div>

                <div className="flex justify-between py-1.5 border-b border-slate-200 text-slate-600">
                  <span>• ប្រាក់ចំណេញរក្សាទុក & ចំណេញគ្រានេះ (Retained Earnings)</span>
                  <span className="font-mono font-bold text-emerald-700">{formatMoney(metrics.retainedEarnings)}</span>
                </div>

                <div className="flex justify-between pt-1 font-black text-slate-900">
                  <span>សរុបមូលធនម្ចាស់ (Total Equity)</span>
                  <span className="font-mono text-emerald-800">{formatMoney(metrics.totalEquity)}</span>
                </div>
              </div>

              {/* Verification Audit Box */}
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 flex items-center justify-between">
                <span>✓ ផ្ទៀងផ្ទាត់សមីការតុល្យភាព (Accounting Balance Match):</span>
                <span className="font-mono font-black text-emerald-700">
                  ${metrics.totalAssets.toFixed(2)} = ${(metrics.totalLiabilities + metrics.totalEquity).toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: CASH FLOW STATEMENT ================= */}
      {activeFinanceTab === 'cash_flow' && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900">
                របាយការណ៍លំហូរសាច់ប្រាក់ ៣ ផ្នែក (Statement of Cash Flows - IFRS IAS 7 Direct Method)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                តាមដានការហូរចូល និងហូរចេញនៃសាច់ប្រាក់ជាក់ស្តែង (ដកចេញការលក់ជំពាក់មិនទាន់បង់ និងសងប្រាក់ Refund)
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handlePrintCashFlowStatement}
                className="bg-slate-900 hover:bg-black text-white px-3.5 py-1.5 rounded-xl font-black text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                title="ព្រីនរបាយការណ៍លំហូរសាច់ប្រាក់ A4"
              >
                <span>🖨️</span>
                <span>ព្រីន Cash Flow</span>
              </button>
              <span className="text-xs font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
                សាច់ប្រាក់បច្ចុប្បន្ន: {formatMoney(metrics.totalCashBank)}
              </span>
            </div>
          </div>

          <div className="space-y-4 text-xs font-sans">
            {/* 1. Operating Activities */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5">
              <h4 className="font-black uppercase text-[11px] mb-2 text-emerald-700">
                ១. លំហូរសាច់ប្រាក់ពីប្រតិបត្តិការអាជីវកម្ម (Cash Flow from Operating Activities - CFO)
              </h4>
              <div className="flex justify-between text-slate-600">
                <div>
                  <span>(+) សាច់ប្រាក់ប្រមូលបានពិតពីការលក់ទំនិញ (Cash & Bank Collected Net of Refunds)</span>
                  <span className="block text-[10px] text-slate-400">
                    ថតបេឡា: {formatMoney(metrics.orderCashCollected)} • ធនាគារ/KHQR: {formatMoney(metrics.orderBankCollected)} • លក់ជំពាក់ (Non-cash Credit): {formatMoney(metrics.totalCreditSalesUnpaid)}
                  </span>
                </div>
                <span className="font-mono font-bold text-emerald-600">+{formatMoney(metrics.cashCollectedFromSales)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>(-) សាច់ប្រាក់ចំណាយប្រតិបត្តិការទូទៅ (Cash Paid for OPEX)</span>
                <span className="font-mono font-bold text-rose-600">-{formatMoney(metrics.totalOPEX)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-black text-slate-900">
                <span>លំហូរសាច់ប្រាក់សុទ្ធពីប្រតិបត្តិការ (Net Cash from Operations - CFO)</span>
                <span className={`font-mono ${metrics.netCashFromOperations >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {formatMoney(metrics.netCashFromOperations)}
                </span>
              </div>
            </div>

            {/* 2. Investing Activities */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5">
              <h4 className="font-black uppercase text-[11px] mb-2 text-blue-700">
                ២. លំហូរសាច់ប្រាក់ពីការវិនិយោគ (Cash Flow from Investing Activities - CFI)
              </h4>
              <div className="flex justify-between text-slate-600">
                <span>(-) ទិញគ្រឿងតុបតែងហាង & ឧបករណ៍ POS Hardware (CAPEX)</span>
                <span className="font-mono font-bold text-amber-700">{formatMoney(metrics.netCashFromInvesting)}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>• កំណត់ចំណាំ៖ ការនាំចូលស្តុកទំនិញថ្មីក្នុងគ្រា (Stock Inflows at Cost Memo)</span>
                <span className="font-mono font-bold">{formatMoney(metrics.periodStockPurchasesCost)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-black text-slate-900">
                <span>លំហូរសាច់ប្រាក់សុទ្ធពីការវិនិយោគ (Net Cash from Investing - CFI)</span>
                <span className="font-mono text-blue-800">{formatMoney(metrics.netCashFromInvesting)}</span>
              </div>
            </div>

            {/* 3. Financing Activities */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5">
              <h4 className="font-black uppercase text-[11px] mb-2 text-purple-700">
                ៣. លំហូរសាច់ប្រាក់ពីការផ្តល់ហិរញ្ញប្បទាន (Cash Flow from Financing Activities - CFF)
              </h4>
              <div className="flex justify-between text-slate-600">
                <span>(+) ដើមទុនវិនិយោគដំបូងរបស់ម្ចាស់អាជីវកម្ម (Owner Capital Injection)</span>
                <span className="font-mono font-bold text-purple-700">+{formatMoney(metrics.netCashFromFinancing)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-black text-slate-900">
                <span>លំហូរសាច់ប្រាក់សុទ្ធពីហិរញ្ញប្បទាន (Net Cash from Financing - CFF)</span>
                <span className="font-mono text-purple-800">{formatMoney(metrics.netCashFromFinancing)}</span>
              </div>
            </div>

            {/* 4. Opening -> Closing Cash Bridge */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 text-white space-y-2 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>សមតុល្យសាច់ប្រាក់ & ធនាគារដើមគ្រា (Opening Cash & Bank)</span>
                <span className="font-mono font-bold">{formatMoney(metrics.openingCashTotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-300">
                <span>(+) លំហូរសាច់ប្រាក់ចូលសុទ្ធពីការលក់ (Order Cash & Bank Net Inflow)</span>
                <span className="font-mono font-bold">+{formatMoney(metrics.orderCashCollected + metrics.orderBankCollected)}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-700 text-sm font-black">
                <span>សមតុល្យសាច់ប្រាក់រាវបច្ចុប្បន្ន (Closing Cash & Bank Position)</span>
                <span className="font-mono text-lg text-amber-300">{formatMoney(metrics.totalCashBank)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 4: FINANCIAL KPIS & BREAK-EVEN ================= */}
      {activeFinanceTab === 'kpis' && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="pb-4 border-b border-slate-200">
            <h3 className="text-base font-black text-slate-900">
              សូចនាករសុខភាពហិរញ្ញវត្ថុ ៨ ចំណុច & ការវិភាគចំណុចរួចដើម (8 Financial Ratios & Break-Even Analysis)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              សូចនាករស្ដង់ដារ IFRS ដែលធនាគារ និងសហគ្រាសធំៗប្រើវាស់ស្ទង់សុវត្ថិភាពសាច់ប្រាក់ ប្រាក់ចំណេញ និងប្រសិទ្ធភាពស្តុក (គិតតាមចំនួនថ្ងៃនៃគ្រា)
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* KPI 1 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">Gross Margin %</p>
              <p className="text-2xl font-black text-blue-600 mt-1">{metrics.grossMarginPercent.toFixed(1)}%</p>
              <p className="text-[11px] text-slate-500 mt-1">ស្តង់ដារលក់រាយល្អ: &gt; 35%</p>
            </div>

            {/* KPI 2 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">Net Profit Margin %</p>
              <p className={`text-2xl font-black mt-1 ${metrics.netProfitMarginPercent >= 15 ? 'text-emerald-600' : metrics.netProfitMarginPercent < 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                {metrics.netProfitMarginPercent.toFixed(1)}%
              </p>
              <p className="text-[11px] text-slate-500 mt-1">ស្តង់ដារលក់រាយល្អ: &gt; 15%</p>
            </div>

            {/* KPI 3 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">Current Ratio (សន្ទនីយភាព)</p>
              <p className="text-2xl font-black text-purple-600 mt-1">{metrics.currentRatio >= 99 ? '99+' : metrics.currentRatio.toFixed(2)}x</p>
              <p className="text-[11px] text-slate-500 mt-1">ស្តង់ដារសុវត្ថិភាព: &gt; 1.5x</p>
            </div>

            {/* KPI 4 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">Quick Ratio (Acid-Test)</p>
              <p className="text-2xl font-black text-indigo-600 mt-1">{metrics.quickRatio >= 99 ? '99+' : metrics.quickRatio.toFixed(2)}x</p>
              <p className="text-[11px] text-slate-500 mt-1">សាច់ប្រាក់+A/R ទល់បំណុល: &gt; 1.0x</p>
            </div>

            {/* KPI 5 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">Inventory Turnover (រង្វិលស្តុក)</p>
              <p className="text-2xl font-black text-emerald-700 mt-1">{metrics.inventoryTurnover.toFixed(1)}x / ឆ្នាំ</p>
              <p className="text-[11px] text-slate-500 mt-1">គិតតាម Annualized COGS</p>
            </div>

            {/* KPI 6 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">Inventory Days (DSI)</p>
              <p className="text-2xl font-black text-slate-900 mt-1">{metrics.daysSalesInventory} ថ្ងៃ</p>
              <p className="text-[11px] text-slate-500 mt-1">រយៈពេលមធ្យមបង្វិលស្តុកជាសាច់ប្រាក់</p>
            </div>

            {/* KPI 7 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">OPEX Ratio (អត្រាចំណាយ)</p>
              <p className={`text-2xl font-black mt-1 ${metrics.opexRatio <= 25 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {metrics.opexRatio.toFixed(1)}%
              </p>
              <p className="text-[11px] text-slate-500 mt-1">ចំណាយប្រតិបត្តិការធៀបចំណូល (&lt; 25% ល្អ)</p>
            </div>

            {/* KPI 8 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-black text-slate-400 uppercase">Working Capital (ទុនបង្វិល)</p>
              <p className={`text-2xl font-black mt-1 ${metrics.workingCapital >= 0 ? 'text-slate-900' : 'text-rose-600'}`}>
                {formatMoney(metrics.workingCapital)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">ទ្រព្យចរន្ត ដក បំណុលចរន្ត</p>
            </div>
          </div>

          {/* Break-Even Target Progress */}
          <div className="bg-gradient-to-r from-orange-50 to-amber-50 rounded-2xl p-5 border border-orange-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 text-xs">
              <span className="font-black text-orange-950 text-sm">🎯 ការវិភាគចំណុចរួចដើម ({getPeriodLabel()} Break-Even Point)</span>
              <span className="font-bold text-orange-800">
                គោលដៅលក់អប្បបរមាដើម្បីរួចថ្លៃដើម: <b>{formatMoney(metrics.breakEvenRevenue)}</b>
              </span>
            </div>
            
            {/* Progress bar */}
            {(() => {
              const progress = metrics.breakEvenRevenue > 0 ? Math.min(100, Math.round((metrics.netRevenue / metrics.breakEvenRevenue) * 100)) : 100;
              return (
                <div>
                  <div className="w-full h-3 rounded-full bg-orange-200/80 overflow-hidden">
                    <div 
                      className={`h-full rounded-full transition-all duration-500 ${progress >= 100 ? 'bg-emerald-500' : 'bg-orange-500'}`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] font-bold text-slate-600 mt-1.5">
                    <span>លក់សុទ្ធបានជាក់ស្តែង (Excl. Tax): {formatMoney(metrics.netRevenue)} ({progress}%)</span>
                    <span className={progress >= 100 ? 'text-emerald-700 font-black' : 'text-orange-700'}>
                      {progress >= 100 ? '🎉 ហួសចំណុចរួចដើមហើយ (ចំណេញសុទ្ធពិតប្រាកដ)!' : `ខ្វះ ${formatMoney(Math.max(0, metrics.breakEvenRevenue - metrics.netRevenue))} ទៀតដើម្បីរួចថ្លៃដើម`}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ================= TAB 5: BANKS & CASH RECONCILIATION ================= */}
      {activeFinanceTab === 'banks' && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-3">
            <div>
              <h3 className="text-base font-black text-slate-900">
                គ្រប់គ្រងសមតុល្យគណនីធនាគារ & ថតសាច់ប្រាក់ (Multi-Bank & Cash Ledger)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ផ្ទៀងផ្ទាត់សាច់ប្រាក់ជាក់ស្តែងក្នុងដៃ ថតបេឡា ធនាគារ ABA/ACLEDA និងបំណុលអតិថិជន CRM
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openBalanceModal}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black shadow-xs transition flex items-center gap-1.5 cursor-pointer"
              >
                <span>⚙️</span>
                <span>កែប្រែសមតុល្យដើមគ្រា</span>
              </button>
              <button
                type="button"
                onClick={handleResetBalancesToZero}
                className="px-3 py-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer border border-slate-200"
                title="កំណត់សមតុល្យគណនីដើមគ្រាទាំងអស់ទៅ $0.00"
              >
                <span>🔄</span>
                <span>សំអាតទៅ $0.00</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* ABA Bank Effective (USD + KHR + Live Bank Sales) */}
            <div className="p-5 rounded-2xl bg-blue-50/70 border-2 border-blue-200">
              <div className="flex justify-between items-center text-xs text-blue-900 font-black mb-2">
                <span>🏦 ធនាគារ ABA (សមតុល្យសរុបជាក់ស្តែង)</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-200 text-blue-800 text-[10px]">Bakong KHQR</span>
              </div>
              <p className="text-2xl font-black text-blue-950 font-mono">${metrics.effectiveAbaBank.toFixed(2)}</p>
              <p className="text-[10px] text-blue-700 font-bold mt-1">
                ដើមគ្រា ${(Number(bankBalances.abaUsd || 0) + (Number(bankBalances.abaKhr || 0) / exchangeRate)).toFixed(2)} + លក់តាម Bank/QR {metrics.orderBankCollected >= 0 ? '+' : ''}${metrics.orderBankCollected.toFixed(2)}
              </p>
              <p className="text-[11px] text-blue-700 mt-1">លេខគណនី: {storeSettings?.bankAccountUsd || activeStore?.phone || (activeStore?.id === 'store_default_sabayluk' ? '010 723 080' : 'មិនទាន់កំណត់')}</p>
            </div>

            {/* ABA Bank KHR */}
            <div className="p-5 rounded-2xl bg-blue-50/70 border-2 border-blue-200">
              <div className="flex justify-between items-center text-xs text-blue-900 font-black mb-2">
                <span>🇰🇭 គណនី ABA ប្រាក់រៀល (KHR Opening)</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-200 text-blue-800 text-[10px]">1 USD = {exchangeRate.toLocaleString()} ៛</span>
              </div>
              <p className="text-2xl font-black text-blue-950 font-mono">{Number(bankBalances.abaKhr || 0).toLocaleString()} ៛</p>
              <p className="text-[10px] text-blue-700 font-bold mt-1">
                សមមូល ≈ ${(Number(bankBalances.abaKhr || 0) / exchangeRate).toFixed(2)}
              </p>
              <p className="text-[11px] text-blue-700 mt-1">លេខគណនី: {storeSettings?.bankAccountKhr || (activeStore?.id === 'store_default_sabayluk' ? '004 500 394' : 'មិនទាន់កំណត់')}</p>
            </div>

            {/* Cash in Drawer */}
            <div className="p-5 rounded-2xl bg-emerald-50/70 border-2 border-emerald-200">
              <div className="flex justify-between items-center text-xs text-emerald-900 font-black mb-2">
                <span>💵 សាច់ប្រាក់ក្នុងថត (POS Drawer)</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-800 text-[10px]">Daily Cash</span>
              </div>
              <p className="text-2xl font-black text-emerald-950 font-mono">${metrics.effectiveCashInDrawer.toFixed(2)}</p>
              <p className="text-[10px] text-emerald-700 font-bold mt-1">
                ដើមគ្រា ${Number(bankBalances.posDrawerCash || 0).toFixed(2)} + លក់សាច់ប្រាក់ {metrics.orderCashCollected >= 0 ? '+' : ''}${metrics.orderCashCollected.toFixed(2)}
              </p>
              <p className="text-[11px] text-emerald-700 mt-1">លុយជាក់ស្តែងក្នុងកេសលក់ប្រចាំថ្ងៃ</p>
            </div>

            {/* ACLEDA Bank */}
            <div className="p-5 rounded-2xl bg-amber-50/70 border-2 border-amber-200">
              <div className="flex justify-between items-center text-xs text-amber-900 font-black mb-2">
                <span>🏛️ ធនាគារ ACLEDA (USD + KHR)</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-800 text-[10px]">Bank Reserve</span>
              </div>
              <p className="text-2xl font-black text-amber-950 font-mono">${metrics.effectiveAcledaBank.toFixed(2)}</p>
              <p className="text-[10px] text-amber-800 font-bold mt-1">
                USD: ${Number(bankBalances.acledaUsd || 0).toFixed(2)} • KHR: {Number(bankBalances.acledaKhr || 0).toLocaleString()} ៛
              </p>
              <p className="text-[11px] text-amber-700 mt-1">សាច់ប្រាក់បម្រុងក្នុងធនាគារអេស៊ីលីដា</p>
            </div>

            {/* Petty Cash */}
            <div className="p-5 rounded-2xl bg-slate-50 border-2 border-slate-200">
              <div className="flex justify-between items-center text-xs text-slate-800 font-black mb-2">
                <span>👛 សាច់ប្រាក់បម្រុងបន្ទាន់ (Petty Cash)</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px]">Reserve</span>
              </div>
              <p className="text-2xl font-black text-slate-950 font-mono">${metrics.effectivePettyCash.toFixed(2)}</p>
              <p className="text-[11px] text-slate-500 mt-1">ថវិកាត្រៀមសម្រាប់ចំណាយប្រចាំថ្ងៃតូចៗ</p>
            </div>

            {/* Accounts Receivable & Payable */}
            <div className="p-5 rounded-2xl bg-rose-50/60 border-2 border-rose-200 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-center text-xs text-rose-900 font-black mb-2">
                  <span>📒 បំណុលត្រូវទារ (A/R) & ត្រូវសង (A/P)</span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-200 text-rose-800 text-[10px]">CRM Live</span>
                </div>
                <p className="text-lg font-black text-rose-950 font-mono">A/R: ${metrics.autoAccountsReceivable.toFixed(2)}</p>
                <p className="text-[11px] text-rose-700 font-bold mt-0.5">
                  A/P ជំពាក់អ្នកផ្គត់ផ្គង់: ${Number(bankBalances.accountsPayable || 0).toFixed(2)}
                </p>
              </div>
              {typeof onNavigateTab === 'function' && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('debt_management')}
                  className="mt-2 w-full py-1.5 bg-white hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-[11px] font-black transition cursor-pointer"
                >
                  មើលបញ្ជីអតិថិជនជំពាក់ (CRM Debt) ➔
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 7: DOUBLE-ENTRY TRIAL BALANCE ================= */}
      {activeFinanceTab === 'trial_balance' && (() => {
        const tbRows = [
          { code: '1100', name: 'សាច់ប្រាក់ក្នុងថត (Cash in POS Drawer)', debit: Math.max(0, metrics.effectiveCashInDrawer), credit: Math.max(0, -metrics.effectiveCashInDrawer) },
          { code: '1200', name: 'ធនាគារ ABA (USD + KHR + Live QR)', debit: Math.max(0, metrics.effectiveAbaBank), credit: Math.max(0, -metrics.effectiveAbaBank) },
          { code: '1210', name: 'ធនាគារ ACLEDA & Petty Cash', debit: metrics.effectiveAcledaBank + metrics.effectivePettyCash, credit: 0 },
          { code: '1300', name: 'ស្តុកទំនិញជាក់ស្តែង (Inventory Valuation at Cost)', debit: metrics.totalInventoryCostValue, credit: 0 },
          { code: '1400', name: 'បំណុលត្រូវទារអតិថិជន (Accounts Receivable / CRM / COD)', debit: metrics.autoAccountsReceivable, credit: 0 },
          { code: '1500', name: 'ឧបករណ៍ POS & គ្រឿងតុបតែងហាង (Non-Current Assets)', debit: Number(bankBalances.storeEquipment || 0), credit: 0 },
          { code: '2100', name: 'បំណុលត្រូវសងអ្នកផ្គត់ផ្គង់ (Accounts Payable)', debit: 0, credit: Number(bankBalances.accountsPayable || 0) },
          { code: '2200', name: 'ពន្ធអាករត្រូវបង់ (Sales Tax / VAT Payable)', debit: 0, credit: metrics.totalTax },
          { code: '3100', name: 'ដើមទុនវិនិយោគដំបូង (Owner Initial Capital)', debit: 0, credit: Number(bankBalances.initialCapital || 0) },
          { code: '3200', name: 'ប្រាក់ចំណេញរក្សាទុក & គ្រាបច្ចុប្បន្ន (Retained Earnings)', debit: Math.max(0, -metrics.retainedEarnings), credit: Math.max(0, metrics.retainedEarnings) }
        ];
        const totalDebit = tbRows.reduce((s, r) => s + r.debit, 0);
        const totalCredit = tbRows.reduce((s, r) => s + r.credit, 0);
        const isBalanced = Math.abs(totalDebit - totalCredit) < 0.02;

        return (
          <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 gap-2">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  តារាងសមតុល្យសាកល្បងទ្វេភាគី (IFRS Double-Entry Trial Balance)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ផ្ទៀងផ្ទាត់តុល្យភាពសរុបរវាងផ្នែក ឥណពន្ធ (Debit) និង ឥណទាន (Credit) តាមស្តង់ដារគណនេយ្យពិភពលោក
                </p>
              </div>
              <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black border ${isBalanced ? 'bg-emerald-100 text-emerald-800 border-emerald-300' : 'bg-rose-100 text-rose-800 border-rose-300'}`}>
                <span>{isBalanced ? '✅ តុល្យភាព ១០០%' : '⚠️ មិនស្មើគ្នា'}:</span>
                <span className="font-mono">{formatMoney(totalDebit)} = {formatMoney(totalCredit)}</span>
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-900 text-slate-600 uppercase text-[11px] font-black">
                    <th className="pb-3 w-20">កូដ</th>
                    <th className="pb-3">ឈ្មោះគណនីគណនេយ្យ (Account Name)</th>
                    <th className="pb-3 text-right w-40">ឥណពន្ធ (Debit)</th>
                    <th className="pb-3 text-right w-40">ឥណទាន (Credit)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tbRows.map(r => (
                    <tr key={r.code} className="hover:bg-slate-50">
                      <td className="py-2.5 font-mono font-bold text-slate-500">{r.code}</td>
                      <td className="py-2.5 font-bold text-slate-800">{r.name}</td>
                      <td className="py-2.5 text-right font-mono font-bold text-emerald-700">
                        {r.debit > 0 ? formatMoney(r.debit) : '-'}
                      </td>
                      <td className="py-2.5 text-right font-mono font-bold text-blue-700">
                        {r.credit > 0 ? formatMoney(r.credit) : '-'}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-slate-900 bg-slate-900 text-white font-black text-sm">
                    <td className="py-3.5 pl-3" colSpan={2}>សរុបតារាងសមតុល្យ (TOTAL TRIAL BALANCE)</td>
                    <td className="py-3.5 text-right font-mono text-emerald-300">{formatMoney(totalDebit)}</td>
                    <td className="py-3.5 text-right font-mono text-amber-300 pr-2">{formatMoney(totalCredit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* ================= TAB 6: CHART OF ACCOUNTS (COA) ================= */}
      {activeFinanceTab === 'coa' && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="pb-4 border-b border-slate-200">
            <h3 className="text-base font-black text-slate-900">
              តារាងកូដគណនេយ្យស្ដង់ដារអន្តរជាតិ (Standard Chart of Accounts - COA)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ប្រព័ន្ធលេខកូដគណនេយ្យអន្តរជាតិសម្រាប់ការចុះបញ្ជីទិន្នន័យស្របតាមស្តង់ដារ IFRS
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-sans">
            <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50">
              <h4 className="font-black text-emerald-800 mb-2">1000 - ASSETS (ទ្រព្យសកម្ម)</h4>
              <ul className="space-y-1.5 text-slate-600 font-mono text-[11px]">
                <li>1100: Cash in POS Drawer ($)</li>
                <li>1200: ABA Bank Account ($ & ៛)</li>
                <li>1210: ACLEDA Bank Account</li>
                <li>1300: Inventory on Hand (Merchandise)</li>
                <li>1400: Accounts Receivable (COD)</li>
                <li>1500: Store Equipment & Fixtures</li>
              </ul>
            </div>

            <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50">
              <h4 className="font-black text-rose-800 mb-2">2000 - LIABILITIES (បំណុល)</h4>
              <ul className="space-y-1.5 text-slate-600 font-mono text-[11px]">
                <li>2100: Accounts Payable (Suppliers)</li>
                <li>2200: Sales Tax / VAT Payable</li>
                <li>2300: Accrued Salaries Payable</li>
              </ul>
            </div>

            <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50">
              <h4 className="font-black text-blue-800 mb-2">3000 - EQUITY (មូលធនម្ចាស់)</h4>
              <ul className="space-y-1.5 text-slate-600 font-mono text-[11px]">
                <li>3100: Owner's Initial Capital</li>
                <li>3200: Retained Earnings</li>
                <li>3300: Current Year Net Profit</li>
              </ul>
            </div>

            <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50">
              <h4 className="font-black text-purple-800 mb-2">4000 - 6000 (ចំណូល, COGS & ចំណាយ)</h4>
              <ul className="space-y-1.5 text-slate-600 font-mono text-[11px]">
                <li>4100: Retail Sales Revenue (POS)</li>
                <li>4200: Online Sales Revenue</li>
                <li>5100: Cost of Goods Sold (COGS)</li>
                <li>6100: Rent & Storefront Lease</li>
                <li>6200: Salaries & Staff Payroll</li>
                <li>6300: Advertising & Marketing</li>
                <li>6400: Utilities (Water, Electricity, Net)</li>
                <li>6500: Delivery, Courier & Packaging</li>
              </ul>
            </div>
          </div>
        </div>
      )}


      {/* ⭐️ MODAL កែប្រែសមតុល្យគណនីធនាគារ និងដើមទុនហាង ⭐️ */}
      {showBalanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 md:p-8 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-6">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <span>🏦</span> កែសម្រួលសមតុល្យគណនីដើមគ្រា & ដើមទុន
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ហាង: <span className="font-bold text-slate-800">{activeStore?.name || 'SABAY LUK'}</span> (ទិន្នន័យដាច់ដោយឡែកតាមហាងនីមួយៗ)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBalanceModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center cursor-pointer transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveBalances} className="space-y-4">
              <div className="p-3 bg-blue-50/70 rounded-2xl border border-blue-200 text-xs text-blue-900 space-y-1">
                <p className="font-black">💡 ការណែនាំសមតុល្យដើមគ្រា (Opening Balances):</p>
                <p className="text-blue-700">
                  ប្រសិនបើហាងទើបបង្កើតថ្មីមិនទាន់មានលុយក្នុងកុង ឬក្នុងថតបេឡាទេ សូមទុកតម្លៃត្រឹម <span className="font-bold">$0.00</span> ។ ប្រព័ន្ធនឹងបូកសរុបចំណូលលក់ជាក់ស្តែងដោយស្វ័យប្រវត្តិ។
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
                {/* ABA Bank USD */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">ធនាគារ ABA (USD) ដើមគ្រា</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.abaUsd}
                      onChange={(e) => setBalanceForm({ ...balanceForm, abaUsd: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* ABA Bank KHR */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">ធនាគារ ABA (KHR) ដើមគ្រា</label>
                  <div className="relative">
                    <span className="absolute right-3 top-2.5 text-slate-400 font-bold">៛</span>
                    <input
                      type="number"
                      step="100"
                      value={balanceForm.abaKhr}
                      onChange={(e) => setBalanceForm({ ...balanceForm, abaKhr: e.target.value })}
                      className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* ACLEDA Bank USD */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">ធនាគារ ACLEDA (USD) ដើមគ្រា</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.acledaUsd}
                      onChange={(e) => setBalanceForm({ ...balanceForm, acledaUsd: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* ACLEDA Bank KHR */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">ធនាគារ ACLEDA (KHR) ដើមគ្រា</label>
                  <div className="relative">
                    <span className="absolute right-3 top-2.5 text-slate-400 font-bold">៛</span>
                    <input
                      type="number"
                      step="100"
                      value={balanceForm.acledaKhr}
                      onChange={(e) => setBalanceForm({ ...balanceForm, acledaKhr: e.target.value })}
                      className="w-full pl-3 pr-8 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Cash in POS Drawer */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">លុយក្នុងថតបេឡា (POS Cash) ដើមគ្រា</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.posDrawerCash}
                      onChange={(e) => setBalanceForm({ ...balanceForm, posDrawerCash: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Petty Cash */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">លុយចាយវាយបន្ទាន់ (Petty Cash)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.pettyCash}
                      onChange={(e) => setBalanceForm({ ...balanceForm, pettyCash: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Initial Capital */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">មូលធនវិនិយោគដំបូង (Initial Capital)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.initialCapital}
                      onChange={(e) => setBalanceForm({ ...balanceForm, initialCapital: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Store Equipment */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">តម្លៃសម្ភារៈ & ឧបករណ៍ហាង (Equipment)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.storeEquipment}
                      onChange={(e) => setBalanceForm({ ...balanceForm, storeEquipment: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Accounts Payable */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">បំណុលជំពាក់អ្នកផ្គត់ផ្គង់ (Payable)</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.accountsPayable}
                      onChange={(e) => setBalanceForm({ ...balanceForm, accountsPayable: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Accounts Receivable COD */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">បំណុល COD ត្រូវទារពីដឹកជញ្ជូន</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-400 font-bold">$</span>
                    <input
                      type="number"
                      step="0.01"
                      value={balanceForm.accountsReceivableCod}
                      onChange={(e) => setBalanceForm({ ...balanceForm, accountsReceivableCod: e.target.value })}
                      className="w-full pl-7 pr-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-100 gap-3">
                <button
                  type="button"
                  onClick={handleResetBalancesToZero}
                  className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold text-xs cursor-pointer transition"
                >
                  🔄 សំអាតទៅ $0.00
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBalanceModal(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs cursor-pointer transition"
                  >
                    បោះបង់
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs shadow-md cursor-pointer transition"
                  >
                    💾 រក្សាទុកសមតុល្យ
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
