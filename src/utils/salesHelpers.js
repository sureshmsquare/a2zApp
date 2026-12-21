const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const SALES_STATUS_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'part_paid', label: 'Part Paid' },
  { id: 'settled', label: 'Settled' },
];

export const SALES_BILL_TYPE_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'cash', label: 'Cash' },
  { id: 'credit', label: 'Credit' },
];

export const SALES_PERIOD_OPTIONS = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
];

export const SALES_PAGE_SIZE_OPTIONS = [10, 20, 50];

export const INITIAL_SALES_FILTERS = {
  search: '',
  settlementStatus: 'all',
  billType: 'all',
  period: 'all',
  fromDate: '',
  toDate: '',
};

const SETTLEMENT_STATUS_META = {
  unpaid: {
    label: 'Unpaid',
    bg: '#fef2f2',
    border: '#fecaca',
    text: '#dc2626',
  },
  part_paid: {
    label: 'Part Paid',
    bg: '#fffbeb',
    border: '#fde68a',
    text: '#b45309',
  },
  settled: {
    label: 'Settled',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    text: '#16a34a',
  },
};

const PAYMENT_MODE_LABELS = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  SPLIT: 'Split',
  CREDIT: 'Credit',
};

export function formatInvoiceDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS[d.getMonth()];
  const year = d.getFullYear();
  const hours24 = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = String(hours24 % 12 || 12).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours12}:${minutes} ${ampm}`;
}

export function formatInvoiceDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function getInvoiceCustomerDisplay(invoice) {
  if (invoice?.customer?.name) {
    return {
      name: invoice.customer.name,
      mobile: invoice.customer.mobile || '',
      code: invoice.customer.customerCode || '',
      businessName: invoice.customer.businessName || '',
      locality: invoice.customer.locality || '',
      gstNumber: invoice.customer.gstNumber || '',
      isWalkIn: false,
    };
  }

  const rawWalkInName = invoice?.walkIn?.name ? String(invoice.walkIn.name).trim() : '';
  const isDefaultWalkIn =
    !rawWalkInName ||
    rawWalkInName.toLowerCase() === 'walk-in customer' ||
    rawWalkInName.toLowerCase() === 'walk-in';

  return {
    name: isDefaultWalkIn ? 'Walk-in' : rawWalkInName,
    mobile: invoice?.walkIn?.mobile || '',
    code: '',
    businessName: '',
    locality: '',
    gstNumber: '',
    isWalkIn: true,
  };
}

export function getSettlementStatusMeta(status) {
  return (
    SETTLEMENT_STATUS_META[status] || {
      label: status || 'Unknown',
      bg: '#f1f5f9',
      border: '#cbd5e1',
      text: '#475569',
    }
  );
}

export function getBillTypeMeta(billType) {
  const isCredit = billType === 'credit';
  return isCredit
    ? {
        label: 'Credit',
        bg: '#eff6ff',
        border: '#bfdbfe',
        text: '#1d4ed8',
      }
    : {
        label: 'Cash',
        bg: '#ecfdf5',
        border: '#a7f3d0',
        text: '#047857',
      };
}

export function formatPaymentMode(mode, billType = 'cash') {
  const raw = mode || (billType === 'credit' ? 'CREDIT' : 'CASH');
  const upper = String(raw).toUpperCase();
  return PAYMENT_MODE_LABELS[upper] || upper;
}

export function isValidIsoDateInput(raw) {
  const value = String(raw || '').trim();
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === value;
}

export function countActiveSalesFilters(filters = {}) {
  let count = 0;
  if (filters.settlementStatus && filters.settlementStatus !== 'all') count += 1;
  if (filters.billType && filters.billType !== 'all') count += 1;
  if (filters.period && filters.period !== 'all') count += 1;
  if (filters.fromDate && String(filters.fromDate).trim()) count += 1;
  if (filters.toDate && String(filters.toDate).trim()) count += 1;
  return count;
}

export function hasAnySalesFilter(filters = {}) {
  return (
    Boolean(String(filters.search || '').trim()) ||
    countActiveSalesFilters(filters) > 0
  );
}

/**
 * Computes summary numbers directly from backend-returned invoices on the loaded page
 * plus server pagination.total (never recalculates tax/rates client-side).
 */
export function computeLoadedSalesSummary(invoices = [], totalMatched = 0) {
  const list = Array.isArray(invoices) ? invoices : [];
  let loadedBilledTotal = 0;
  let loadedPaidTotal = 0;
  let loadedBalanceDue = 0;
  let unsettledCount = 0;
  let overdueCount = 0;

  for (const inv of list) {
    loadedBilledTotal += Number(inv?.totals?.total || 0);
    loadedPaidTotal += Number(inv?.payment?.paidAmount || 0);
    const due = Number(inv?.payment?.balanceAmount || 0);
    loadedBalanceDue += due;
    if (inv?.settlementStatus === 'unpaid' || inv?.settlementStatus === 'part_paid' || due > 0) {
      unsettledCount += 1;
    }
    if (inv?.isOverdue) {
      overdueCount += 1;
    }
  }

  return {
    totalMatched: Math.max(0, Number(totalMatched) || 0),
    loadedCount: list.length,
    loadedBilledTotal: Math.round(loadedBilledTotal * 100) / 100,
    loadedPaidTotal: Math.round(loadedPaidTotal * 100) / 100,
    loadedBalanceDue: Math.round(loadedBalanceDue * 100) / 100,
    unsettledCount,
    overdueCount,
  };
}

/**
 * Enforces identical role-based pricing visibility guards as Web InvoiceDetailDrawer.jsx.
 * Even if an admin payload arrives unexpectedly in a salesman session, financial breakdowns stay hidden.
 */
export function getAuthorizedInvoiceVisibility(invoice, userRole = 'salesman') {
  const isSalesman = userRole !== 'admin';
  const lines = Array.isArray(invoice?.lines) ? invoice.lines : [];
  const totals = invoice?.totals || {};
  const payment = invoice?.payment || {};

  const showLineRate =
    !isSalesman && lines.some((l) => l.rate !== undefined && l.rate !== null);
  const showLineAmount =
    !isSalesman && lines.some((l) => l.amount !== undefined && l.amount !== null);
  const showSubtotal =
    !isSalesman && totals.subtotal !== undefined && totals.subtotal !== null;
  const showDiscount =
    !isSalesman &&
    totals.discount !== undefined &&
    totals.discount !== null &&
    Number(totals.discount) > 0;
  const taxBreakup = !isSalesman && Array.isArray(totals.taxBreakup) ? totals.taxBreakup : [];
  const totalTax = isSalesman
    ? 0
    : taxBreakup.length > 0
      ? taxBreakup.reduce((sum, tb) => sum + Number(tb.tax || 0), 0)
      : lines.reduce((sum, l) => sum + Number(l.tax || 0), 0);
  const showTax =
    !isSalesman && (showSubtotal || taxBreakup.length > 0 || totalTax > 0);
  const showRoundOff =
    !isSalesman &&
    totals.roundOff !== undefined &&
    totals.roundOff !== null &&
    Number(totals.roundOff) !== 0;

  const paidAmount = Number(payment.paidAmount ?? 0);
  const counterAmountReceived =
    !isSalesman && payment.amountReceived !== undefined && payment.amountReceived !== null
      ? Number(payment.amountReceived)
      : paidAmount;
  const changeReturned = !isSalesman ? Number(payment.changeReturned || 0) : 0;
  const showTenderedAmount = changeReturned > 0 && counterAmountReceived > paidAmount;

  return {
    isAdmin: !isSalesman,
    isSalesman,
    showLineRate,
    showLineAmount,
    showSubtotal,
    showDiscount,
    taxBreakup,
    totalTax,
    showTax,
    showRoundOff,
    paidAmount,
    counterAmountReceived,
    changeReturned,
    showTenderedAmount,
    balanceAmount: Number(payment.balanceAmount || 0),
  };
}

