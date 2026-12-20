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

