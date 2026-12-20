const INDIAN_DECIMAL_FORMAT_OPTIONS = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
};

/**
 * Formats a Rupee amount using backend-calculated values in en-IN grouping.
 * Never calculates totals from line items on the client.
 */
export function formatRupees(val, prefix = '₹') {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return `${prefix}0.00`;
  }
  const num = Number(val);
  const absFormatted = Math.abs(num).toLocaleString('en-IN', INDIAN_DECIMAL_FORMAT_OPTIONS);
  return num < 0 ? `-${prefix}${absFormatted}` : `${prefix}${absFormatted}`;
}

/**
 * Formats quantity without trailing zeros, up to 3 decimal places.
 */
export function formatQuantity(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) {
    return '0';
  }
  return Number(Number(val).toFixed(3)).toString();
}

export function formatRelativeTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function formatTimeString(date = new Date()) {
  const valid = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return valid.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Returns true if the draft has no entered items, customer, walk-in details,
 * discount request, or credit override request.
 */
export function isDraftEmpty(draft) {
  if (!draft) return false;
  const hasLines = Array.isArray(draft.lines) && draft.lines.length > 0;
  const hasCustomer = Boolean(
    draft.customerId || draft.customer?.id || draft.customer?._id || draft.customer?.name
  );
  const walkInName = draft.walkIn?.name || draft.walkInName || '';
  const walkInMobile = draft.walkIn?.mobile || '';
  const hasWalkIn = Boolean(String(walkInName).trim() || String(walkInMobile).trim());
  const hasDiscount = Boolean(
    (draft.discountStatus && draft.discountStatus !== 'none') ||
      draft.discountRequestId ||
      draft.discountApprovedPaise
  );
  const hasCreditOverride = Boolean(
    (draft.creditOverrideStatus && draft.creditOverrideStatus !== 'none') ||
      draft.creditOverrideRequestId
  );
  return !hasLines && !hasCustomer && !hasWalkIn && !hasDiscount && !hasCreditOverride;
}

/**
 * Reads the backend-calculated grand total from either a detailed draft
 * or a draft list summary item. Never recomputes line math locally.
 */
export function getDraftTotalAmount(draft) {
  if (!draft) return 0;
  if (draft.totals?.total !== undefined && draft.totals?.total !== null) {
    return Number(draft.totals.total) || 0;
  }
  if (draft.total !== undefined && draft.total !== null) {
    return Number(draft.total) || 0;
  }
  if (draft.totalPaise !== undefined && draft.totalPaise !== null) {
    return (Number(draft.totalPaise) || 0) / 100;
  }
  return 0;
}

export function getDraftLineCount(draft) {
  if (!draft) return 0;
  if (draft.itemsCount !== undefined && draft.itemsCount !== null) return Number(draft.itemsCount) || 0;
  if (draft.lineCount !== undefined && draft.lineCount !== null) return Number(draft.lineCount) || 0;
  if (draft.summary?.lineCount !== undefined && draft.summary?.lineCount !== null) {
    return Number(draft.summary.lineCount) || 0;
  }
  return Array.isArray(draft.lines) ? draft.lines.length : 0;
}

export function getDraftCustomerLabel(draft) {
  if (!draft) return 'Walk-in';
  if (draft.customer?.name) return draft.customer.name;
  const walkInName = String(draft.walkIn?.name || '').trim();
  if (walkInName) return `Walk-in (${walkInName})`;
  return 'Walk-in';
}

export function canAccessBilling(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'salesman') return false;
  if (Array.isArray(user.permissions) && user.permissions.length > 0) {
    return user.permissions.includes('billing');
  }
  return true;
}

export function canViewFinancialDetails(user) {
  return user?.role === 'admin';
}

export function canManageCustomers(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'salesman') return false;
  if (Array.isArray(user.permissions) && user.permissions.length > 0) {
    return user.permissions.includes('customers');
  }
  return true;
}

export function canAccessSalesPrint(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'salesman') return false;
  if (Array.isArray(user.permissions) && user.permissions.length > 0) {
    return user.permissions.includes('sales');
  }
  return true;
}

export function classifyBillingError(err, fallbackMessage = 'Operation failed') {
  const code = String(err?.data?.code || '').trim();
  const validationErrors = Array.isArray(err?.data?.errors) ? err.data.errors : [];
  const firstValidationMsg = validationErrors[0]?.msg || '';
  const message =
    err?.message ||
    err?.data?.message ||
    firstValidationMsg ||
    fallbackMessage;

  const isCanceled = Boolean(err?.isCanceled || err?.code === 'ERR_CANCELED');
  const isConflict = err?.status === 409;
  const isVersionMismatch =
    isConflict &&
    (code === 'DRAFT_VERSION_MISMATCH' || code.includes('VERSION_MISMATCH'));
  const isApprovalInvalidated =
    isConflict &&
    (code === 'APPROVAL_INVALIDATED' || code.includes('APPROVAL_INVALIDATED'));
  const isStaleDraft =
    isConflict &&
    (code === 'STALE_DRAFT' || (!isVersionMismatch && !isApprovalInvalidated));
  const isForbidden = err?.status === 403;

  return {
    code,
    message,
    validationErrors,
    isCanceled,
    isConflict,
    isVersionMismatch,
    isApprovalInvalidated,
    isStaleDraft,
    isForbidden,
  };
}

export const MAX_PARSE_TEXT_CHARS = 5000;
export const MAX_BILL_QUANTITY = 999999.999;

export function roundQuantityMilli(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 1000) / 1000;
}

export function sanitizeDecimalInput(raw) {
  const str = String(raw ?? '').replace(/[^0-9.]/g, '');
  if (!str) return '';
  const dotIdx = str.indexOf('.');
  if (dotIdx === -1) return str;
  const intPart = str.slice(0, dotIdx);
  const decPart = str.slice(dotIdx + 1).replace(/\./g, '').slice(0, 3);
  return `${intPart}.${decPart}`;
}

export function parseDecimalQuantity(raw) {
  const clean = String(raw ?? '').trim();
  if (!clean) return { valid: false, value: null, error: 'Quantity is required' };
  const num = Number(clean);
  if (!Number.isFinite(num) || num <= 0) {
    return { valid: false, value: null, error: 'Quantity must be greater than 0' };
  }
  if (num > MAX_BILL_QUANTITY) {
    return { valid: false, value: null, error: `Quantity cannot exceed ${MAX_BILL_QUANTITY}` };
  }
  if (clean.includes('.') && clean.split('.')[1].length > 3) {
    return { valid: false, value: null, error: 'Maximum 3 decimal places allowed' };
  }
  return { valid: true, value: Math.round(num * 1000) / 1000, error: null };
}

export function isValidIndianMobile(mobile) {
  if (!mobile) return false;
  const digits = String(mobile).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return /^[6-9]\d{9}$/.test(digits.slice(2));
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return /^[6-9]\d{9}$/.test(digits.slice(1));
  }
  return /^[6-9]\d{9}$/.test(digits);
}

export function isValidGSTIN(gstin) {
  if (!gstin) return true;
  const clean = String(gstin).trim().toUpperCase();
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(clean);
}

export const MAX_BILLING_UPLOAD_BYTES = 5 * 1024 * 1024;
export const TARGET_OPTIMIZED_IMAGE_BYTES = Math.floor(4.5 * 1024 * 1024);
export const ALLOWED_UPLOAD_EXTENSIONS = /\.(jpg|jpeg|png|pdf|docx)$/i;
export const ALLOWED_IMAGE_EXTENSIONS = /\.(jpg|jpeg|png)$/i;
export const CONVERTIBLE_IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|heic|heif|webp)$/i;
export const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/pdf',
  'application/x-pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const MIME_TO_DEFAULT_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
  'application/x-pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

const EXT_TO_DEFAULT_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 KB';
  if (num >= 1024 * 1024) {
    return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(num / 1024))} KB`;
}

export function isImageUploadAsset(asset) {
  if (!asset) return false;
  const rawName = String(asset.fileName || asset.name || '').trim().toLowerCase();
  const rawMime = String(asset.mimeType || asset.type || '').trim().toLowerCase();
  const uriPath = String(asset.uri || '').split('?')[0].toLowerCase();

  if (rawMime === 'image' || rawMime.startsWith('image/')) return true;
  if (CONVERTIBLE_IMAGE_EXTENSIONS.test(rawName)) return true;
  if (!rawName && CONVERTIBLE_IMAGE_EXTENSIONS.test(uriPath)) return true;
  return false;
}

export function buildOptimizedJpegName(rawName) {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) {
    return `bill-photo-${Date.now()}.jpg`;
  }
  const cleanFileName = trimmed.split(/[\\/]/).pop() || '';
  const dotIdx = cleanFileName.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? cleanFileName.slice(0, dotIdx) : cleanFileName;
  const safeStem =
    rawStem.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'bill-photo';
  return `${safeStem}.jpg`;
}

export function validateBillingUploadAsset(asset, { skipMaxSizeCheck = false } = {}) {
  if (!asset || !asset.uri) {
    return { valid: false, error: 'Please choose a valid file or photo.' };
  }

  const rawName = String(asset.fileName || asset.name || '').trim();
  const rawMime = String(asset.mimeType || asset.type || '').trim().toLowerCase();
  const uriPath = String(asset.uri || '').split('?')[0];
  const uriExtMatch = uriPath.match(ALLOWED_UPLOAD_EXTENSIONS);
  const nameExtMatch = rawName.match(ALLOWED_UPLOAD_EXTENSIONS);

  let resolvedExt = nameExtMatch?.[0]?.toLowerCase() || uriExtMatch?.[0]?.toLowerCase() || '';
  if (!resolvedExt && MIME_TO_DEFAULT_EXT[rawMime]) {
    resolvedExt = MIME_TO_DEFAULT_EXT[rawMime];
  }

  const normalizedName = rawName
    ? rawName.includes('.')
      ? rawName
      : `${rawName}${resolvedExt}`
    : `bill-upload-${Date.now()}${resolvedExt}`;

  const isExtAllowed = ALLOWED_UPLOAD_EXTENSIONS.test(normalizedName);
  const resolvedMime =
    rawMime && rawMime !== 'image'
      ? rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime
      : EXT_TO_DEFAULT_MIME[resolvedExt] || '';
  const isMimeAllowed = resolvedMime ? ALLOWED_UPLOAD_MIMES.has(resolvedMime) : isExtAllowed;

  if (!isExtAllowed || !isMimeAllowed) {
    return {
      valid: false,
      error: 'Unsupported format. Please select a JPG, JPEG, PNG, PDF, or DOCX file.',
    };
  }

  const sizeBytes = Number(asset.fileSize ?? asset.size ?? 0);
  if (
    !skipMaxSizeCheck &&
    Number.isFinite(sizeBytes) &&
    sizeBytes > MAX_BILLING_UPLOAD_BYTES
  ) {
    return {
      valid: false,
      error: 'File exceeds the 5 MB upload limit. Please select a smaller file.',
    };
  }

  const isImage =
    resolvedMime.startsWith('image/') || ALLOWED_IMAGE_EXTENSIONS.test(normalizedName);

  return {
    valid: true,
    isImage,
    sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : 0,
    file: {
      uri: asset.uri,
      name: normalizedName,
      type: resolvedMime || 'application/octet-stream',
    },
  };
}

export function validateDiscountRequestInput({
  discountType = 'amount',
  discountValue,
  reason = '',
  totalAmount = 0,
}) {
  const trimmedReason = String(reason || '').trim();
  if (trimmedReason.length < 3) {
    return { valid: false, error: 'Reason must be at least 3 characters long.' };
  }
  if (trimmedReason.length > 500) {
    return { valid: false, error: 'Reason cannot exceed 500 characters.' };
  }

  const numValue = Number(discountValue);
  if (!Number.isFinite(numValue) || numValue <= 0) {
    return { valid: false, error: 'Enter a discount value greater than 0.' };
  }

  const eligibleTotal = Math.max(0, Number(totalAmount) || 0);
  if (discountType === 'percent') {
    if (numValue < 0.01 || numValue > 100) {
      return {
        valid: false,
        error: 'Discount percentage must be between 0.01% and 100%.',
      };
    }
    const calculatedDiscount = Math.round((eligibleTotal * numValue) / 100);
    return {
      valid: true,
      calculatedDiscount,
      previewNewTotal: Math.max(0, eligibleTotal - calculatedDiscount),
      payload: {
        reason: trimmedReason,
        requestedPercent: Math.round(numValue * 100) / 100,
      },
    };
  }

  if (numValue > eligibleTotal) {
    return {
      valid: false,
      error: `Discount amount cannot exceed bill total of ${formatRupees(eligibleTotal)}.`,
    };
  }

  const calculatedDiscount = Math.min(eligibleTotal, Math.round(numValue * 100) / 100);
  return {
    valid: true,
    calculatedDiscount,
    previewNewTotal: Math.max(0, eligibleTotal - calculatedDiscount),
    payload: {
      reason: trimmedReason,
      requestedAmount: Math.round(numValue * 100) / 100,
    },
  };
}

export function validateCreditOverrideReason(reason = '') {
  const trimmed = String(reason || '').trim();
  if (trimmed.length < 3) {
    return { valid: false, error: 'Reason must be at least 3 characters long.' };
  }
  if (trimmed.length > 500) {
    return { valid: false, error: 'Reason cannot exceed 500 characters.' };
  }
  return { valid: true, reason: trimmed };
}

export const CASH_QUICK_DENOMINATIONS = [100, 200, 500, 1000, 2000];

export function getStorePaymentOptions(paymentModes = {}) {
  const cashEnabled = paymentModes.cash !== false;
  const upiEnabled = paymentModes.upi !== false;
  const cardEnabled = paymentModes.card !== false;
  const creditEnabled = paymentModes.credit !== false;

  const singleModes = [
    cashEnabled ? { id: 'CASH', label: 'Cash', key: 'cash' } : null,
    upiEnabled ? { id: 'UPI', label: 'UPI / QR', key: 'upi' } : null,
    cardEnabled ? { id: 'CARD', label: 'Card', key: 'card' } : null,
  ].filter(Boolean);

  const cashModes =
    singleModes.length >= 2
      ? [...singleModes, { id: 'SPLIT', label: 'Split', key: 'split' }]
      : singleModes;

  return {
    singleModes,
    cashModes,
    allowCreditMode: creditEnabled,
    defaultCashMode: singleModes[0]?.id || 'CASH',
  };
}

export function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildInvoicePrintHtml({
  invoice,
  store = {},
  receiptSettings = {},
  authorisedSignature = null,
}) {
  if (!invoice) return '';

  const layout = receiptSettings?.billLayout === 'A4' ? 'A4' : '80mm';
  const isThermal = layout === '80mm';
  const signatoryName = String(receiptSettings?.signatoryName || '').trim();
  const terms = String(receiptSettings?.terms || '').trim();
  const signatureSrc = authorisedSignature || store?.authorisedSignature || null;

  const customerName =
    invoice.customer?.name || invoice.walkIn?.name || 'Walk-in Customer';
  const customerMobile = invoice.customer?.mobile || invoice.walkIn?.mobile || '';
  const postedDate = new Date(
    invoice.postingDate || invoice.createdAt || Date.now()
  ).toLocaleString('en-IN');

  const hasRateColumn = (invoice.lines || []).some((l) => l.rate !== undefined);
  const hasAmountColumn = (invoice.lines || []).some((l) => l.amount !== undefined);

  const linesHtml = (invoice.lines || [])
    .map((line) => {
      const qtyText = `${formatQuantity(line.quantity)} ${escapeHtml(
        line.unitLabel || line.unitType || 'PCS'
      )}`;
      const ratePart =
        hasRateColumn && line.rate !== undefined
          ? ` × ${escapeHtml(formatRupees(line.rate))}`
          : '';
      const amtText =
        hasAmountColumn && line.amount !== undefined
          ? escapeHtml(formatRupees(line.amount))
          : '';

      if (isThermal) {
        return `
          <div class="line">
            <div class="line-name">${escapeHtml(line.itemName || line.productCode)}</div>
            <div class="line-meta">
              <span>${qtyText}${ratePart}</span>
              <span class="bold">${amtText}</span>
            </div>
          </div>`;
      }

      return `
        <tr>
          <td>
            <div class="bold">${escapeHtml(line.itemName || line.productCode)}</div>
            ${line.specText ? `<div class="muted">${escapeHtml(line.specText)}</div>` : ''}
          </td>
          <td class="right">${qtyText}</td>
          ${hasRateColumn ? `<td class="right">${line.rate !== undefined ? escapeHtml(formatRupees(line.rate)) : ''}</td>` : ''}
          ${hasAmountColumn ? `<td class="right bold">${amtText}</td>` : ''}
        </tr>`;
    })
    .join('');

  const taxBreakup = Array.isArray(invoice.totals?.taxBreakup)
    ? invoice.totals.taxBreakup
    : [];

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
  .row { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
  .store-title { font-size: ${isThermal ? '14px' : '18px'}; font-weight: 800; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { padding: 6px 4px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
  th { font-size: 10.5px; text-transform: uppercase; color: #475569; border-bottom: 1.5px solid #94a3b8; }
  .line { margin: 5px 0; }
  .line-name { font-weight: 700; }
  .line-meta { display: flex; justify-content: space-between; font-size: 10.5px; color: #334155; }
  .grand { font-size: ${isThermal ? '13px' : '15px'}; font-weight: 800; margin-top: 4px; }
  .sig-wrap { margin-top: 14px; display: flex; justify-content: flex-end; }
  .sig-box { min-width: 140px; text-align: center; }
  .sig-img { max-height: 52px; max-width: 140px; object-fit: contain; display: block; margin: 0 auto 4px; }
  .sig-line { border-top: 1px solid #64748b; padding-top: 3px; font-size: 10px; color: #475569; text-transform: uppercase; }
  .terms { white-space: pre-line; font-size: 10px; color: #475569; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="center">
      <div class="store-title">${escapeHtml(store.name || 'RetailA2Z Store')}</div>
      ${store.legalName && store.legalName !== store.name ? `<div class="muted">${escapeHtml(store.legalName)}</div>` : ''}
      ${store.address ? `<div class="muted">${escapeHtml(store.address)}</div>` : ''}
      ${store.gstin ? `<div class="muted bold">GSTIN: ${escapeHtml(store.gstin)}</div>` : ''}
      ${
        store.phone || store.email
          ? `<div class="muted">${store.phone ? `Ph: ${escapeHtml(store.phone)}` : ''}${store.phone && store.email ? ' • ' : ''}${escapeHtml(store.email || '')}</div>`
          : ''
      }
    </div>

    <div class="divider"></div>
    <div class="row"><span>Inv: <strong class="bold">${escapeHtml(invoice.invoiceNumber)}</strong></span><span>${escapeHtml(postedDate)}</span></div>
    <div class="row"><span>Customer: ${escapeHtml(customerName)}</span><span>${escapeHtml(customerMobile)}</span></div>
    <div class="row muted"><span>Type: ${escapeHtml(String(invoice.billType || 'cash').toUpperCase())}</span><span>Cashier: ${escapeHtml(invoice.createdBy?.name || 'Staff')}</span></div>
    <div class="divider"></div>

    ${
      isThermal
        ? linesHtml
        : `<table>
            <thead>
              <tr>
                <th>Item</th>
                <th class="right">Qty</th>
                ${hasRateColumn ? '<th class="right">Rate</th>' : ''}
                ${hasAmountColumn ? '<th class="right">Amount</th>' : ''}
              </tr>
            </thead>
            <tbody>${linesHtml}</tbody>
          </table>`
    }

    <div class="divider"></div>
    ${invoice.totals?.subtotal !== undefined ? `<div class="row"><span>Subtotal</span><span>${escapeHtml(formatRupees(invoice.totals.subtotal))}</span></div>` : ''}
    ${invoice.totals?.discount !== undefined && Number(invoice.totals.discount) > 0 ? `<div class="row"><span>Discount</span><span>-${escapeHtml(formatRupees(invoice.totals.discount))}</span></div>` : ''}
    ${taxBreakup.map((tb) => `<div class="row muted"><span>GST ${escapeHtml(tb.ratePercent)}%</span><span>${escapeHtml(formatRupees(tb.tax))}</span></div>`).join('')}
    ${invoice.totals?.roundOff !== undefined && Number(invoice.totals.roundOff) !== 0 ? `<div class="row"><span>Round off</span><span>${escapeHtml(formatRupees(invoice.totals.roundOff))}</span></div>` : ''}
    <div class="row grand"><span>GRAND TOTAL</span><span>${escapeHtml(formatRupees(invoice.totals?.total))}</span></div>

    <div class="divider"></div>
    <div class="row"><span>Mode</span><span class="bold">${escapeHtml(invoice.payment?.mode || 'CASH')}</span></div>
    ${Number(invoice.payment?.paidAmount || 0) > 0 ? `<div class="row"><span>Paid</span><span>${escapeHtml(formatRupees(invoice.payment.paidAmount))}</span></div>` : ''}
    ${Number(invoice.payment?.changeReturned || 0) > 0 ? `<div class="row"><span>Change</span><span>${escapeHtml(formatRupees(invoice.payment.changeReturned))}</span></div>` : ''}
    ${Number(invoice.payment?.balanceAmount || 0) > 0 ? `<div class="row"><span>Balance Due</span><span class="bold">${escapeHtml(formatRupees(invoice.payment.balanceAmount))}</span></div>` : ''}

    ${
      signatureSrc || signatoryName
        ? `<div class="sig-wrap"><div class="sig-box">${signatureSrc ? `<img class="sig-img" src="${escapeHtml(signatureSrc)}" />` : ''}${signatoryName ? `<div class="bold">${escapeHtml(signatoryName)}</div>` : ''}<div class="sig-line">Authorised Signatory</div></div></div>`
        : ''
    }

    ${
      terms
        ? `<div class="divider"></div><div class="bold" style="font-size:10px;text-transform:uppercase;">Terms &amp; Conditions</div><div class="terms">${escapeHtml(terms)}</div>`
        : ''
    }

    <div class="center muted" style="margin-top:10px;">Thank you for your business!</div>
  </div>
</body>
</html>`;
}

