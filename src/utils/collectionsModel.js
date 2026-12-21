export const COLLECTION_PAYMENT_MODES = [
  { value: 'CASH', label: 'Cash', icon: 'cash-outline' },
  { value: 'UPI', label: 'UPI', icon: 'qr-code-outline' },
  { value: 'CARD', label: 'Card', icon: 'card-outline' },
  { value: 'OTHER', label: 'Other', icon: 'ellipsis-horizontal-circle-outline' },
];

export const VALID_COLLECTION_MODES = COLLECTION_PAYMENT_MODES.map((m) => m.value);

export function canAccessCollections(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  return role === 'admin' || role === 'salesman' || role === 'collections';
}

export function canExportCollections(user) {
  return String(user?.role || '').trim().toLowerCase() === 'admin';
}

export function canFetchCustomerCreditDetails(user) {
  if (!user) return false;
  const role = String(user.role || '').trim().toLowerCase();
  if (role === 'admin') return true;
  if (!['salesman', 'collections'].includes(role)) return false;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.length > 0) return perms.includes('customers');
  return true;
}

/**
 * Formats integer paise in Indian currency grouping (e.g. "₹1,23,456.78").
 * Preserves 0 cleanly as "₹0.00". Never converts or displays invalid numbers as amounts.
 */
export function formatPaise(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num)) return '₹0.00';
  const safe = Math.round(num);
  const absStr = String(Math.abs(safe)).padStart(3, '0');
  let integer = absStr.slice(0, -2);
  if (integer.length > 3) {
    integer =
      integer.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + integer.slice(-3);
  }
  return `${safe < 0 ? '−' : ''}₹${integer}.${absStr.slice(-2)}`;
}

/**
 * Converts a fixed/typed rupee string or number to non-negative integer paise.
 * Accepts at most 2 decimal places; rejects negative numbers, >2 decimals, or invalid text.
 */
export function parseRupeesToPaise(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'boolean') return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  const paise = Math.round(num * 100);
  return Number.isSafeInteger(paise) ? paise : null;
}

export function paiseToInputText(paise) {
  const safe = Math.max(0, Math.round(Number(paise) || 0));
  return (safe / 100).toFixed(2);
}

export function formatShortDate(dateValue, timeZone = 'Asia/Kolkata') {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: timeZone || 'Asia/Kolkata',
    }).format(d);
  } catch {
    return d.toLocaleDateString('en-IN');
  }
}

export function formatDateTime(dateValue, timeZone = 'Asia/Kolkata') {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: timeZone || 'Asia/Kolkata',
    }).format(d);
  } catch {
    return d.toLocaleString('en-IN');
  }
}

function toIntPaise(paiseVal, rupeeFallback = 0) {
  if (Number.isSafeInteger(paiseVal)) return Math.max(0, paiseVal);
  if (typeof paiseVal === 'number' && Number.isFinite(paiseVal)) {
    return Math.max(0, Math.round(paiseVal));
  }
  if (typeof rupeeFallback === 'number' && Number.isFinite(rupeeFallback)) {
    return Math.max(0, Math.round(rupeeFallback * 100));
  }
  return 0;
}

export function normalizeCollectionCustomer(dto = {}) {
  const customerId = String(dto?.customerId || dto?.id || dto?._id || '').trim();
  const totalOutstandingPaise = toIntPaise(dto?.totalOutstandingPaise, dto?.totalOutstanding);
  const totalOverduePaise = toIntPaise(dto?.totalOverduePaise, dto?.totalOverdue);
  const oldestOverdueDays = Math.max(0, Math.round(Number(dto?.oldestOverdueDays) || 0));
  const invoiceCount = Math.max(0, Math.round(Number(dto?.invoiceCount) || 0));

  return {
    customerId,
    name: String(dto?.name || 'Customer').trim(),
    mobile: String(dto?.mobile || '').trim(),
    customerCode: String(dto?.customerCode || dto?.code || '').trim(),
    totalOutstandingPaise,
    totalOverduePaise,
    oldestOverdueDays,
    invoiceCount,
  };
}

export function normalizeCollectionsSummary(summaryDto = null, list = []) {
  if (summaryDto && typeof summaryDto === 'object') {
    return {
      totalOutstandingPaise: toIntPaise(summaryDto.totalOutstandingPaise),
      totalOverduePaise: toIntPaise(summaryDto.totalOverduePaise),
      customersWithOverdueCount: Math.max(
        0,
        Math.round(Number(summaryDto.customersWithOverdueCount) || 0)
      ),
      totalCustomersCount: Math.max(
        0,
        Math.round(Number(summaryDto.totalCustomersCount ?? list.length) || 0)
      ),
    };
  }
  return {
    totalOutstandingPaise: list.reduce((sum, c) => sum + (c.totalOutstandingPaise || 0), 0),
    totalOverduePaise: list.reduce((sum, c) => sum + (c.totalOverduePaise || 0), 0),
    customersWithOverdueCount: list.filter((c) => (c.totalOverduePaise || 0) > 0).length,
    totalCustomersCount: list.length,
  };
}

export function normalizeOpenInvoice(dto = {}) {
  const invoiceId = String(dto?.invoiceId || dto?._id || dto?.id || '').trim();
  const billAmountPaise = toIntPaise(dto?.billAmountPaise);
  const paidAmountPaise = toIntPaise(dto?.paidAmountPaise);
  const balanceDuePaise = toIntPaise(dto?.balanceDuePaise);
  const overdueDays = Math.max(0, Math.round(Number(dto?.overdueDays) || 0));
  const settlementStatus = String(dto?.settlementStatus || 'unpaid').trim().toLowerCase();

  return {
    invoiceId,
    invoiceNumber: String(dto?.invoiceNumber || '—').trim(),
    postingDate: dto?.postingDate || null,
    dueDate: dto?.dueDate || null,
    billAmountPaise,
    paidAmountPaise,
    balanceDuePaise,
    overdueDays,
    settlementStatus,
  };
}

export function normalizeCreditProfileFromCustomer(dto = {}, fallbackOutstandingPaise = 0) {
  if (!dto || (!dto._id && !dto.id && !dto.customerId)) return null;
  const creditEnabled = Boolean(dto.creditEnabled);
  const creditRestricted = Boolean(dto.creditRestricted);
  const creditLimitPaise =
    creditEnabled && dto.creditLimitPaise !== null && dto.creditLimitPaise !== undefined
      ? Math.max(0, Math.round(Number(dto.creditLimitPaise) || 0))
      : creditEnabled && dto.creditLimit !== undefined && dto.creditLimit !== null
        ? Math.max(0, Math.round(Number(dto.creditLimit) * 100))
        : 0;
  const creditDays = Math.max(0, Math.round(Number(dto.creditDays) || 0));
  const outstandingPaise =
    dto.outstandingPaise !== undefined
      ? toIntPaise(dto.outstandingPaise)
      : Math.max(0, fallbackOutstandingPaise);
  const availableCreditPaise = creditEnabled
    ? Math.max(0, creditLimitPaise - outstandingPaise)
    : 0;

  return {
    creditEnabled,
    creditRestricted,
    creditLimitPaise,
    creditDays,
    outstandingPaise,
    availableCreditPaise,
    overLimitPaise:
      creditEnabled && outstandingPaise > creditLimitPaise
        ? outstandingPaise - creditLimitPaise
        : 0,
  };
}

/**
 * Sorts invoices oldest dueDate first (null dueDates last), then oldest postingDate first,
 * matching backend collectionsService.js ordering.
 */
export function sortOpenInvoicesOldestFirst(invoices = []) {
  return [...invoices].sort((a, b) => {
    const aDue = a?.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
    const bDue = b?.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
    const safeADue = Number.isNaN(aDue) ? Number.MAX_SAFE_INTEGER : aDue;
    const safeBDue = Number.isNaN(bDue) ? Number.MAX_SAFE_INTEGER : bDue;
    if (safeADue !== safeBDue) return safeADue - safeBDue;

    const aPost = a?.postingDate ? new Date(a.postingDate).getTime() : 0;
    const bPost = b?.postingDate ? new Date(b.postingDate).getTime() : 0;
    const safeAPost = Number.isNaN(aPost) ? 0 : aPost;
    const safeBPost = Number.isNaN(bPost) ? 0 : bPost;
    if (safeAPost !== safeBPost) return safeAPost - safeBPost;

    return String(a?.invoiceNumber || '').localeCompare(String(b?.invoiceNumber || ''));
  });
}

/**
 * Distributes totalAmountPaise sequentially oldest-first using strict integer paise arithmetic.
 */
export function distributeOldestFirstPaise(invoices = [], totalAmountPaise = 0) {
  const orderedInvoices = sortOpenInvoicesOldestFirst(invoices);
  let remainingPaise = Math.max(0, Math.round(Number(totalAmountPaise) || 0));
  const allocationsMap = {};
  let totalAllocatedPaise = 0;

  for (const inv of orderedInvoices) {
    const balanceDuePaise = Math.max(0, Math.round(Number(inv?.balanceDuePaise) || 0));
    const allocated = Math.min(balanceDuePaise, remainingPaise);
    allocationsMap[inv.invoiceId] = allocated;
    remainingPaise -= allocated;
    totalAllocatedPaise += allocated;
  }

  return {
    orderedInvoices,
    allocationsMap,
    totalAllocatedPaise,
    unallocatedPaise: remainingPaise,
  };
}

/**
 * Validates receipt amount, payment mode, reference/notes lengths, and per-invoice integer allocations.
 * Enforces backend overpayment & allocation-sum invariants strictly.
 */
export function validateCollectionPayment({
  amountInput,
  mode,
  selectedInvoices = [],
  allocationInputs = {},
  reference = '',
  notes = '',
} = {}) {
  const orderedInvoices = sortOpenInvoicesOldestFirst(selectedInvoices);
  const selectedTotalPaise = orderedInvoices.reduce(
    (sum, inv) => sum + Math.max(0, Math.round(Number(inv.balanceDuePaise) || 0)),
    0
  );

  const amountPaise = parseRupeesToPaise(amountInput);
  const normalizedMode = String(mode || '').trim().toUpperCase();
  const trimmedRef = String(reference || '').trim();
  const trimmedNotes = String(notes || '').trim();

  const parsedAllocations = orderedInvoices.map((inv) => {
    const rawVal = allocationInputs[inv.invoiceId] ?? '0';
    const allocPaise = parseRupeesToPaise(rawVal);
    const balanceDuePaise = Math.max(0, Math.round(Number(inv.balanceDuePaise) || 0));
    const safePaise = allocPaise === null ? 0 : allocPaise;
    return {
      invoice: inv,
      invoiceId: inv.invoiceId,
      invoiceNumber: inv.invoiceNumber,
      balanceDuePaise,
      allocatedAmountPaise: safePaise,
      remainingAfterPaise: Math.max(0, balanceDuePaise - safePaise),
      isInvalidInput: allocPaise === null,
      isOverAllocated: safePaise > balanceDuePaise,
    };
  });

  const totalAllocatedPaise = parsedAllocations.reduce(
    (sum, row) => sum + row.allocatedAmountPaise,
    0
  );

  let error = null;
  if (orderedInvoices.length === 0 || selectedTotalPaise <= 0) {
    error = 'Select at least one open invoice with a balance due.';
  } else if (!VALID_COLLECTION_MODES.includes(normalizedMode)) {
    error = 'Select a valid payment mode (Cash, UPI, Card, or Other).';
  } else if (trimmedRef.length > 100) {
    error = 'Reference cannot exceed 100 characters.';
  } else if (trimmedNotes.length > 500) {
    error = 'Notes cannot exceed 500 characters.';
  } else if (amountPaise === null || amountPaise <= 0) {
    error = 'Enter a valid payment amount greater than ₹0.00 (max 2 decimal places).';
  } else if (amountPaise > selectedTotalPaise) {
    error = `Amount cannot exceed selected invoices balance (${formatPaise(selectedTotalPaise)}). Overpayments and advance credits are not supported.`;
  } else {
    const invalidRow = parsedAllocations.find((a) => a.isInvalidInput);
    const overRow = parsedAllocations.find((a) => a.isOverAllocated);
    if (invalidRow) {
      error = `Enter a valid allocation amount for ${invalidRow.invoiceNumber} (max 2 decimal places).`;
    } else if (overRow) {
      error = `Allocation for ${overRow.invoiceNumber} cannot exceed balance due (${formatPaise(overRow.balanceDuePaise)}).`;
    } else if (totalAllocatedPaise !== amountPaise) {
      error = `Total allocated (${formatPaise(totalAllocatedPaise)}) must equal amount received (${formatPaise(amountPaise)}).`;
    } else if (!parsedAllocations.some((a) => a.allocatedAmountPaise > 0)) {
      error = 'At least one invoice must receive a positive allocation.';
    }
  }

  return {
    valid: !error,
    error,
    amountPaise,
    selectedTotalPaise,
    totalAllocatedPaise,
    differencePaise: (amountPaise || 0) - totalAllocatedPaise,
    parsedAllocations,
    payloadAllocations: parsedAllocations
      .filter((a) => a.allocatedAmountPaise > 0)
      .map((a) => ({
        invoiceId: a.invoiceId,
        allocatedAmountPaise: a.allocatedAmountPaise,
      })),
  };
}

export function classifyCollectionsError(err, fallback = 'Request failed. Please try again.') {
  const status = err?.response?.status ?? err?.status ?? null;
  const data = err?.response?.data || err?.data || {};
  const code = data?.code || err?.code || null;
  const rawMessage =
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof err?.message === 'string' && err.message.trim()) ||
    '';

  const isCanceled = Boolean(
    err?.isCanceled || err?.name === 'AbortError' || err?.name === 'CanceledError' || code === 'ERR_CANCELED'
  );
  const isUnauthorized = status === 401;
  const isForbidden = status === 403;
  const isNetworkUncertain = !isCanceled && !status;

  let userMessage = rawMessage || fallback;
  if (isUnauthorized) {
    userMessage = 'Your session expired. Sign in again to continue.';
  } else if (isForbidden) {
    userMessage = rawMessage || 'You do not have permission for this Credit & Collections action.';
  } else if (status === 404) {
    userMessage = rawMessage || 'Customer or invoice could not be found in the active store.';
  } else if (isNetworkUncertain) {
    userMessage = 'Network connection was interrupted. Refresh balances before trying again.';
  }

  const normalized = new Error(userMessage);
  normalized.status = status;
  normalized.code = code;
  normalized.isCanceled = isCanceled;
  normalized.isUnauthorized = isUnauthorized;
  normalized.isForbidden = isForbidden;
  normalized.isNetworkUncertain = isNetworkUncertain;
  normalized.userMessage = userMessage;
  return normalized;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates clean HTML for printing/sharing a confirmed collection receipt PDF
 * strictly from server receipt data and active store details.
 */
export function buildCollectionReceiptHtml({
  receipt,
  customer,
  store,
  updatedInvoices = [],
  remainingOutstandingPaise = null,
}) {
  if (!receipt) return '';
  const isThermal = store?.receiptSettings?.billLayout !== 'A4';
  const amountPaise = toIntPaise(receipt.amountPaise, receipt.amount);
  const allocations = Array.isArray(receipt.allocations) ? receipt.allocations : [];
  const updatedMap = new Map(
    (Array.isArray(updatedInvoices) ? updatedInvoices : []).map((u) => [String(u.invoiceId), u])
  );

  const allocRowsHtml = allocations
    .map((a) => {
      const allocPaise = toIntPaise(a.allocatedAmountPaise, a.allocatedAmount);
      const upd = updatedMap.get(String(a.invoiceId));
      const balLabel =
        upd && Number.isSafeInteger(upd.balanceDuePaise)
          ? formatPaise(upd.balanceDuePaise)
          : '—';
      const statusLabel = upd?.settlementStatus ? String(upd.settlementStatus).replace('_', ' ') : '';
      return `<tr>
        <td><div class="bold">${escapeHtml(a.invoiceNumber || 'Invoice')}</div>${statusLabel ? `<div class="muted">${escapeHtml(statusLabel.toUpperCase())}</div>` : ''}</td>
        <td class="right bold">${escapeHtml(formatPaise(allocPaise))}</td>
        <td class="right">${escapeHtml(balLabel)}</td>
      </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  @page { size: ${isThermal ? '80mm auto' : 'A4'}; margin: ${isThermal ? '4mm' : '12mm'}; }
  body {
    margin: 0;
    padding: ${isThermal ? '8px' : '18px'};
    color: #0f172a;
    background: #ffffff;
    font-family: ${isThermal ? 'monospace' : 'Helvetica, Arial, sans-serif'};
    font-size: ${isThermal ? '11px' : '12px'};
    line-height: 1.45;
  }
  .sheet { max-width: ${isThermal ? '76mm' : '186mm'}; margin: 0 auto; }
  .center { text-align: center; }
  .right { text-align: right; }
  .bold { font-weight: 700; }
  .muted { color: #64748b; font-size: 10px; }
  .divider { border-top: 1px dashed #cbd5e1; margin: 8px 0; }
  .row { display: flex; justify-content: space-between; gap: 8px; margin: 3px 0; }
  .title { font-size: ${isThermal ? '14px' : '18px'}; font-weight: 800; text-transform: uppercase; }
  .badge { display: inline-block; margin-top: 4px; padding: 2px 8px; border-radius: 999px; background: #e1f6ed; color: #077358; font-weight: 700; font-size: 10px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { padding: 6px 4px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
  th { font-size: 10px; text-transform: uppercase; color: #475569; border-bottom: 1.5px solid #94a3b8; }
  .grand { font-size: ${isThermal ? '13px' : '15px'}; font-weight: 800; margin-top: 4px; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="center">
      <div class="title">${escapeHtml(store?.name || 'RetailA2Z Store')}</div>
      ${store?.legalName && store.legalName !== store.name ? `<div class="muted">${escapeHtml(store.legalName)}</div>` : ''}
      ${store?.gstin ? `<div class="muted bold">GSTIN: ${escapeHtml(store.gstin)}</div>` : ''}
      <div class="badge">PAYMENT RECEIPT</div>
    </div>

    <div class="divider"></div>
    <div class="row"><span>Receipt #: <strong>${escapeHtml(receipt.receiptNumber)}</strong></span><span>${escapeHtml(formatDateTime(receipt.receiptDate, store?.timezone))}</span></div>
    <div class="row"><span>Customer: <strong>${escapeHtml(customer?.name || 'Customer')}</strong></span><span>${escapeHtml(customer?.mobile || '')}</span></div>
    <div class="row muted"><span>Mode: <strong>${escapeHtml(receipt.mode || 'CASH')}</strong></span><span>Collected by: ${escapeHtml(receipt.collectedBy?.name || 'Staff')}</span></div>
    ${receipt.reference ? `<div class="row muted"><span>Reference</span><span>${escapeHtml(receipt.reference)}</span></div>` : ''}

    <div class="divider"></div>
    <table>
      <thead>
        <tr>
          <th>Invoice</th>
          <th class="right">Paid Now</th>
          <th class="right">Balance Left</th>
        </tr>
      </thead>
      <tbody>${allocRowsHtml}</tbody>
    </table>

    <div class="divider"></div>
    <div class="row grand"><span>TOTAL RECEIVED</span><span>${escapeHtml(formatPaise(amountPaise))}</span></div>
    ${remainingOutstandingPaise !== null ? `<div class="row"><span>Remaining Outstanding</span><strong>${escapeHtml(formatPaise(remainingOutstandingPaise))}</strong></div>` : ''}
    ${receipt.notes ? `<div class="divider"></div><div class="muted"><strong>Notes:</strong> ${escapeHtml(receipt.notes)}</div>` : ''}
    <div class="center muted" style="margin-top:12px;">Thank you for your payment!</div>
  </div>
</body>
</html>`;
}

