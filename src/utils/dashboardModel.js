function toIntPaise(paiseValue, rupeeFallback = null) {
  if (Number.isSafeInteger(paiseValue)) return paiseValue;
  if (typeof paiseValue === 'number' && Number.isFinite(paiseValue)) {
    return Math.round(paiseValue);
  }
  if (typeof rupeeFallback === 'number' && Number.isFinite(rupeeFallback)) {
    return Math.round(rupeeFallback * 100);
  }
  return null;
}

function toNonNegInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

/**
 * Formats integer paise matching RetailA2Z_FE KpiCardsRow & DashboardMetrics ("₹1,23,456.78").
 */
export function formatInrFromPaise(paise) {
  if (!Number.isSafeInteger(paise)) return '—';
  const digits = String(Math.abs(paise)).padStart(3, '0');
  const whole = digits.slice(0, -2);
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${paise < 0 ? '−' : ''}₹${head ? `${head},` : ''}${whole.slice(-3)}.${digits.slice(-2)}`;
}

export function getDashboardAccessScope(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  if (role === 'admin') {
    return {
      mode: 'admin',
      canFetch: true,
      showCollections: true,
      showOutstanding: true,
      showOverdue: true,
    };
  }
  if (role === 'salesman' || role === 'collections') {
    return {
      mode: 'overview',
      canFetch: true,
      showCollections: true,
      showOutstanding: false,
      showOverdue: false,
    };
  }
  return {
    mode: 'none',
    canFetch: false,
    showCollections: false,
    showOutstanding: false,
    showOverdue: false,
  };
}

/**
 * Normalizes backend /dashboard/summary (admin) or /overview/summary (salesman/collections)
 * into DashboardScreen + DashboardMetrics props, verifying store consistency.
 */
export function normalizeDashboardMetrics(payload, { mode = 'admin', expectedStoreId = null } = {}) {
  if (!payload || payload.success === false) {
    throw new Error(payload?.message || 'Unable to load dashboard summary.');
  }

  const returnedStoreId = payload.storeId ? String(payload.storeId) : null;
  if (expectedStoreId && returnedStoreId && String(expectedStoreId) !== returnedStoreId) {
    const staleErr = new Error('Store changed while loading dashboard summary.');
    staleErr.isStaleStore = true;
    throw staleErr;
  }

  const k = payload.kpis || {};

  if (mode === 'overview') {
    return {
      storeId: returnedStoreId || (expectedStoreId ? String(expectedStoreId) : null),
      date: payload.todayDate || null,
      timezone: payload.timezone || 'Asia/Kolkata',
      salesPaise: toIntPaise(k.todaySalesPaise, k.todaySales),
      billsCount: toNonNegInt(k.todayBillsCount),
      collectionsPaise: toIntPaise(k.todayCollectionsPaise, k.todayCollections),
      outstandingPaise: null,
      unpaidInvoiceCount: null,
      overduePaise: null,
      overdueCustomerCount: toNonNegInt(k.creditCustomersCount),
      showCollections: true,
      showOutstanding: false,
      showOverdue: false,
    };
  }

  return {
    storeId: returnedStoreId || (expectedStoreId ? String(expectedStoreId) : null),
    date: payload.date || payload.todayDate || null,
    timezone: payload.timezone || 'Asia/Kolkata',
    salesPaise: toIntPaise(k.salesPaise, k.sales),
    billsCount: toNonNegInt(k.billsCount),
    collectionsPaise: toIntPaise(k.collectionsPaise, k.collections),
    outstandingPaise: toIntPaise(k.totalOutstandingPaise, k.totalOutstanding),
    unpaidInvoiceCount: toNonNegInt(k.openInvoicesCount),
    overduePaise: toIntPaise(k.overdueAmountPaise, k.overdueAmount),
    overdueCustomerCount: toNonNegInt(k.overdueCustomersCount),
    showCollections: true,
    showOutstanding: true,
    showOverdue: true,
  };
}

