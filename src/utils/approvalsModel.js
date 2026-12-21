export const types = {
  discount: 'Bill Discounts',
  credit: 'Credit Overrides',
};

export const filters = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  all: 'All requests',
};

export const allStatuses = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

export const labels = {
  approve: 'Approve',
  reject: 'Reject',
};

export const RULE_TRIGGER_META = {
  credit_limit_exceeded: {
    label: 'Credit Limit',
    bg: '#FEF3C7',
    fg: '#B45309',
  },
  overdue_present: {
    label: 'Overdue Balance',
    bg: '#FEE2E2',
    fg: '#B91C1C',
  },
  hard_block: {
    label: 'Policy Block',
    bg: '#F3E8FF',
    fg: '#7E22CE',
  },
};

export const visibility = (allowedTypes) =>
  Object.keys(types).filter((type) => Array.isArray(allowedTypes) && allowedTypes.includes(type));

export function canAccessApprovals(user) {
  return String(user?.role || '').trim().toLowerCase() === 'admin';
}

export function getAllowedApprovalTypes(user) {
  if (!canAccessApprovals(user)) return [];
  return ['discount', 'credit'];
}

export function money(paise) {
  if (!Number.isSafeInteger(paise)) return '—';
  const num = String(Math.abs(paise)).padStart(3, '0');
  let integer = num.slice(0, -2);
  if (integer.length > 3) {
    integer =
      integer.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + integer.slice(-3);
  }
  return (paise < 0 ? '−' : '') + '₹' + integer + '.' + num.slice(-2);
}

export function paiseToInputText(paise) {
  if (!Number.isSafeInteger(paise) || paise < 0) return '';
  return (paise / 100).toFixed(2);
}

export function parseRupeesToPaise(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  const paise = Math.round(num * 100);
  return Number.isSafeInteger(paise) ? paise : null;
}

export function computePercentFromPaise(amountPaise, eligibleValuePaise) {
  if (
    !Number.isSafeInteger(amountPaise) ||
    amountPaise <= 0 ||
    !Number.isSafeInteger(eligibleValuePaise) ||
    eligibleValuePaise <= 0
  ) {
    return 0;
  }
  return Math.round((amountPaise / eligibleValuePaise) * 10000) / 100;
}

export function computePaiseFromPercent(percent, eligibleValuePaise) {
  const pct = Number(percent);
  if (!Number.isFinite(pct) || pct <= 0 || !Number.isSafeInteger(eligibleValuePaise) || eligibleValuePaise <= 0) {
    return 0;
  }
  return Math.round((eligibleValuePaise * pct) / 100);
}

export function formatApprovalTimestamp(iso, timeZone = 'Asia/Kolkata') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: timeZone || 'Asia/Kolkata',
    }).format(date);
  } catch {
    return date.toLocaleString('en-IN');
  }
}

function toSafePaise(paiseValue, rupeeValue) {
  if (Number.isSafeInteger(paiseValue)) return paiseValue;
  if (typeof rupeeValue === 'number' && Number.isFinite(rupeeValue)) {
    const rounded = Math.round(rupeeValue * 100);
    if (Number.isSafeInteger(rounded)) return rounded;
  }
  return null;
}

function formatBillTypeLabel(billType) {
  const clean = String(billType || '').trim().toLowerCase();
  if (clean === 'credit') return 'Credit';
  if (clean === 'cash') return 'Cash';
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : '';
}

function normalizeStatusValue(status) {
  const clean = String(status || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(allStatuses, clean)) {
    return clean;
  }
  return 'pending';
}

function formatPercentLabel(pct) {
  if (typeof pct !== 'number' || !Number.isFinite(pct) || pct <= 0) return '';
  const rounded = Math.round(pct * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

function normalizeLines(lines) {
  if (!Array.isArray(lines)) return [];
  return lines.map((line, index) => {
    const ratePaise = toSafePaise(line?.rateSnapshotPaise, line?.rate);
    const amountPaise = toSafePaise(line?.amountPaise, line?.amount);
    return {
      key: String(line?.lineId || line?.itemId || index),
      lineId: line?.lineId ? String(line.lineId) : null,
      itemId: line?.itemId ? String(line.itemId) : null,
      productCode: String(line?.productCode || ''),
      itemName: String(line?.itemName || 'Item'),
      specText: String(line?.specText || ''),
      quantity: Number(line?.quantity) || 0,
      unitLabel: String(line?.unitLabel || 'PCS'),
      ratePaise,
      amountPaise,
      taxRatePercent: Number(line?.taxRatePercent) || 0,
    };
  });
}

function buildPendingActions({ canDecide, type, eligibleValuePaise }) {
  if (!canDecide) {
    return {
      approve: { allowed: false, note: 'none' },
      reject: { allowed: false, note: 'none' },
    };
  }
  if (type === 'discount') {
    return {
      approve: {
        allowed: true,
        requiresAmountForm: true,
        eligibleValuePaise,
        note: 'optional',
        maxLength: 500,
        label: 'Approval note',
        confirmation: 'Adjust approved discount if needed before applying to this draft.',
      },
      reject: {
        allowed: true,
        note: 'required',
        minLength: 3,
        maxLength: 500,
        label: 'Rejection reason',
        confirmation: 'Rejecting clears the requested discount from this draft.',
      },
    };
  }
  return {
    approve: {
      allowed: true,
      note: 'optional',
      maxLength: 500,
      label: 'Approval note',
      confirmation: 'Approving allows billing to post this credit bill for the customer.',
    },
    reject: {
      allowed: true,
      note: 'required',
      minLength: 3,
      maxLength: 500,
      label: 'Rejection reason',
      confirmation: 'Rejecting blocks credit override approval on this draft.',
    },
  };
}

export function normalizeDiscountRow(dto, storeId, { timeZone = 'Asia/Kolkata', fallbackStaff = '', canDecide = true } = {}) {
  const id = String(dto?.id || dto?._id || '').trim();
  const status = normalizeStatusValue(dto?.status);
  const draftObj = dto?.draft || dto?.draftSummary || {};
  const draftNumber = String(draftObj?.draftNumber || '').trim();
  const draftId = draftObj?.id ? String(draftObj.id) : null;
  const billTypeRaw = String(draftObj?.billType || 'cash').trim().toLowerCase();

  const billPaise = toSafePaise(draftObj?.totalPaise, draftObj?.total ?? dto?.billTotalAtRequest);
  const requestedAmountPaise = toSafePaise(dto?.requestedAmountPaise, dto?.requestedAmount);
  const approvedAmountPaise =
    dto?.approvedAmountPaise != null || dto?.approvedAmount != null
      ? toSafePaise(dto?.approvedAmountPaise, dto?.approvedAmount)
      : null;
  const eligibleValuePaise = toSafePaise(dto?.eligibleValuePaise, dto?.eligibleValue);

  const requestedPercent =
    typeof dto?.requestedPercent === 'number' && Number.isFinite(dto.requestedPercent)
      ? dto.requestedPercent
      : computePercentFromPaise(requestedAmountPaise, eligibleValuePaise);
  const approvedPercent =
    typeof dto?.approvedPercent === 'number' && Number.isFinite(dto.approvedPercent)
      ? dto.approvedPercent
      : null;

  const isApprovedWithValue = status === 'approved' && Number.isSafeInteger(approvedAmountPaise);
  const displayPaise = isApprovedWithValue ? approvedAmountPaise : requestedAmountPaise;
  const displayPercent = isApprovedWithValue && approvedPercent != null ? approvedPercent : requestedPercent;

  const staffName = String(
    dto?.requestedBy?.name || draftObj?.owner || fallbackStaff || ''
  ).trim();
  const customerName = String(draftObj?.customer || '').trim();
  const customerMobile = String(draftObj?.customerMobile || '').trim();

  const facts = [];
  if (customerMobile) {
    facts.push({ label: 'Customer mobile', value: customerMobile });
  }
  facts.push({
    label: 'Eligible bill value',
    value: money(eligibleValuePaise),
  });
  facts.push({
    label: 'Requested discount',
    value:
      `${money(requestedAmountPaise)}` +
      (requestedPercent > 0 ? ` (${formatPercentLabel(requestedPercent)})` : ''),
  });
  if (isApprovedWithValue) {
    facts.push({
      label: 'Approved discount',
      value:
        `${money(approvedAmountPaise)}` +
        (approvedPercent > 0 ? ` (${formatPercentLabel(approvedPercent)})` : ''),
    });
  }
  facts.push({
    label: 'Current bill total',
    value: money(billPaise),
  });
  if (draftObj?.lineCount != null) {
    facts.push({ label: 'Items count', value: String(draftObj.lineCount) });
  }

  return {
    storeId: String(storeId || ''),
    id,
    type: 'discount',
    status,
    draftId,
    draft: draftNumber,
    version: draftObj?.version != null ? draftObj.version : null,
    billType: formatBillTypeLabel(billTypeRaw),
    billTypeRaw,
    customer: customerName || 'Walk-in Customer',
    customerMobile,
    customerCode: '',
    staff: staffName || 'Staff',
    when: formatApprovalTimestamp(dto?.requestedAt, timeZone),
    requestedAt: dto?.requestedAt || null,
    billPaise,
    requestedPaise: displayPaise,
    requestedAmountPaise,
    requestedPercent,
    approvedAmountPaise,
    approvedPercent,
    eligibleValuePaise,
    requestLabel: isApprovedWithValue ? 'Discount approved' : 'Discount requested',
    rateText: formatPercentLabel(displayPercent),
    reason: String(dto?.reason || '').trim(),
    ruleTriggered: null,
    invoiceContext: null,
    customerCreditDays: null,
    lines: normalizeLines(dto?.draft?.lines),
    lineCount: Array.isArray(dto?.draft?.lines)
      ? dto.draft.lines.length
      : Number.isFinite(draftObj?.lineCount)
        ? draftObj.lineCount
        : null,
    facts,
    decision:
      dto?.decidedAt || dto?.decidedBy || dto?.decisionReason
        ? {
            staff: dto?.decidedBy?.name ? String(dto.decidedBy.name) : '',
            role: dto?.decidedBy?.role ? String(dto.decidedBy.role) : '',
            when: formatApprovalTimestamp(dto?.decidedAt, timeZone),
            note: String(dto?.decisionReason || '').trim(),
          }
        : null,
    actions:
      status === 'pending'
        ? buildPendingActions({ canDecide, type: 'discount', eligibleValuePaise })
        : {
            approve: { allowed: false, note: 'none' },
            reject: { allowed: false, note: 'none' },
          },
    readOnlyMessage:
      status === 'pending' && !canDecide
        ? 'Administrator access is required to decide approval requests.'
        : '',
  };
}

export function normalizeCreditRow(dto, storeId, { timeZone = 'Asia/Kolkata', fallbackStaff = '', canDecide = true } = {}) {
  const id = String(dto?.id || dto?._id || '').trim();
  const status = normalizeStatusValue(dto?.status);
  const draftObj = dto?.draft || dto?.draftSummary || {};
  const custObj = dto?.customer || {};
  const ctx = dto?.invoiceContext || {};

  const draftNumber = String(draftObj?.draftNumber || '').trim();
  const draftId = draftObj?.id ? String(draftObj.id) : null;
  const billTypeRaw = String(draftObj?.billType || 'credit').trim().toLowerCase();

  const currentOutstandingPaise = toSafePaise(ctx?.currentOutstandingPaise, ctx?.currentOutstanding) ?? 0;
  const creditLimitPaise = toSafePaise(ctx?.creditLimitPaise, ctx?.creditLimit) ?? 0;
  const overduePaise = toSafePaise(ctx?.overduePaise, ctx?.overdue) ?? 0;
  const oldestOverdueDays = Number(ctx?.oldestOverdueDays) || 0;
  const proposedSalePaise =
    toSafePaise(ctx?.proposedSalePaise, ctx?.proposedSale) ??
    toSafePaise(draftObj?.totalPaise, draftObj?.total) ??
    0;
  const projectedExposurePaise =
    toSafePaise(ctx?.projectedExposurePaise, ctx?.projectedExposure) ??
    currentOutstandingPaise + proposedSalePaise;
  const billPaise = toSafePaise(draftObj?.totalPaise, draftObj?.total) ?? proposedSalePaise;
  const overLimitPaise =
    creditLimitPaise >= 0 && projectedExposurePaise > creditLimitPaise
      ? projectedExposurePaise - creditLimitPaise
      : 0;
  const exposurePercent =
    creditLimitPaise > 0
      ? Math.round((projectedExposurePaise / creditLimitPaise) * 100)
      : projectedExposurePaise > 0
        ? 100
        : 0;

  const staffName = String(
    dto?.requestedBy?.name || draftObj?.owner || fallbackStaff || ''
  ).trim();
  const customerName = String(custObj?.name || '').trim() || 'Customer';
  const customerCode = String(custObj?.code || '').trim();
  const customerMobile = String(custObj?.mobile || '').trim();
  const ruleTriggered = String(dto?.ruleTriggered || '').trim() || null;
  const ruleMeta = RULE_TRIGGER_META[ruleTriggered] || null;

  const facts = [];
  if (customerCode) facts.push({ label: 'Customer code', value: customerCode });
  if (customerMobile) facts.push({ label: 'Customer mobile', value: customerMobile });
  if (custObj?.creditDays > 0) {
    facts.push({ label: 'Credit terms', value: `${custObj.creditDays} days` });
  }
  facts.push({ label: 'Proposed bill amount', value: money(proposedSalePaise) });
  facts.push({ label: 'Current outstanding', value: money(currentOutstandingPaise) });
  facts.push({ label: 'Credit limit', value: money(creditLimitPaise) });
  if (overduePaise > 0) {
    facts.push({
      label: 'Overdue balance',
      value: `${money(overduePaise)}${oldestOverdueDays > 0 ? ` (${oldestOverdueDays}d oldest)` : ''}`,
    });
  }
  if (overLimitPaise > 0) {
    facts.push({ label: 'Exceeds credit limit by', value: money(overLimitPaise) });
  }

  return {
    storeId: String(storeId || ''),
    id,
    type: 'credit',
    status,
    draftId,
    draft: draftNumber,
    version: draftObj?.version != null ? draftObj.version : null,
    billType: formatBillTypeLabel(billTypeRaw),
    billTypeRaw,
    customer: customerName,
    customerMobile,
    customerCode,
    staff: staffName || 'Staff',
    when: formatApprovalTimestamp(dto?.requestedAt, timeZone),
    requestedAt: dto?.requestedAt || null,
    billPaise,
    requestedPaise: projectedExposurePaise,
    requestLabel: 'Projected exposure',
    rateText:
      overLimitPaise > 0
        ? `Limit ${money(creditLimitPaise)}`
        : ruleMeta?.label || '',
    reason: String(dto?.reason || '').trim(),
    ruleTriggered,
    ruleLabel: ruleMeta?.label || '',
    invoiceContext: {
      currentOutstandingPaise,
      creditLimitPaise,
      overduePaise,
      oldestOverdueDays,
      proposedSalePaise,
      projectedExposurePaise,
      overLimitPaise,
      exposurePercent,
    },
    customerCreditDays: Number(custObj?.creditDays) || 0,
    lines: normalizeLines(dto?.draft?.lines),
    lineCount: Array.isArray(dto?.draft?.lines) ? dto.draft.lines.length : null,
    facts,
    decision:
      dto?.decidedAt || dto?.decidedBy || dto?.decisionReason
        ? {
            staff: dto?.decidedBy?.name ? String(dto.decidedBy.name) : '',
            role: dto?.decidedBy?.role ? String(dto.decidedBy.role) : '',
            when: formatApprovalTimestamp(dto?.decidedAt, timeZone),
            note: String(dto?.decisionReason || '').trim(),
          }
        : null,
    actions:
      status === 'pending'
        ? buildPendingActions({ canDecide, type: 'credit', eligibleValuePaise: null })
        : {
            approve: { allowed: false, note: 'none' },
            reject: { allowed: false, note: 'none' },
          },
    readOnlyMessage:
      status === 'pending' && !canDecide
        ? 'Administrator access is required to decide approval requests.'
        : '',
  };
}

export function normalizePendingCounts(payload = {}) {
  const pendingDiscounts = Math.max(0, Number(payload?.pendingDiscounts) || 0);
  const pendingCreditOverrides = Math.max(0, Number(payload?.pendingCreditOverrides) || 0);
  const pendingTotal =
    payload?.pendingTotal != null
      ? Math.max(0, Number(payload.pendingTotal) || 0)
      : payload?.pendingCount != null
        ? Math.max(0, Number(payload.pendingCount) || 0)
        : pendingDiscounts + pendingCreditOverrides;
  return {
    pendingDiscounts,
    pendingCreditOverrides,
    pendingTotal,
  };
}

export const nameFor = (r) => r?.customer || 'Customer unavailable';

export const formatAmount = (r) =>
  r?.requestLabel || (r?.type === 'discount' ? 'Discount requested' : 'Projected exposure');

export const pageCount = (total, size) => Math.max(1, Math.ceil(total / Math.max(1, size)));

export const defaults = (type, size = 15) => ({
  type,
  status: 'pending',
  search: '',
  page: 1,
  size,
});

export function updateQuery(q, patch) {
  if (patch.type && patch.type !== q.type) {
    return defaults(patch.type, q.size);
  }
  return { ...q, ...patch, page: patch.page ?? 1 };
}

export function checkRequest(row, ctx) {
  if (
    !ctx?.storeId ||
    !Object.prototype.hasOwnProperty.call(types, ctx.type) ||
    !row ||
    typeof row.id !== 'string' ||
    !row.id.trim() ||
    row.storeId !== ctx.storeId ||
    row.type !== ctx.type ||
    (ctx.id != null && ctx.id !== row.id)
  ) {
    throw new Error('Mismatched request');
  }
  return row;
}

export function checkPage(res, q) {
  if (
    !res ||
    res.storeId !== q.storeId ||
    res.type !== q.type ||
    !Array.isArray(res.rows) ||
    !Number.isSafeInteger(res.total) ||
    res.total < 0 ||
    res.rows.length > q.size ||
    res.rows.length > res.total
  ) {
    throw new Error('Invalid result');
  }
  const seen = new Set();
  for (const r of res.rows) {
    checkRequest(r, q);
    if (seen.has(r.id)) {
      throw new Error('Duplicate list item');
    }
    if (q.status !== 'all' && r.status !== q.status) {
      throw new Error('Unexpected list item status');
    }
    seen.add(r.id);
  }
  return res;
}

export function allowed(row, action) {
  return (
    Object.prototype.hasOwnProperty.call(labels, action) &&
    row?.status === 'pending' &&
    row.actions?.[action]?.allowed === true
  );
}

export function noteError(row, action, text) {
  const policy = row?.actions?.[action];
  const trimmed = String(text ?? '').trim();
  if (policy?.note === 'required' && !trimmed) {
    return 'Enter a reason to continue.';
  }
  if (
    policy?.note === 'required' &&
    Number.isSafeInteger(policy?.minLength) &&
    trimmed.length < policy.minLength
  ) {
    return `Enter at least ${policy.minLength} characters.`;
  }
  if (trimmed.length > 0 && Number.isSafeInteger(policy?.minLength) && trimmed.length < policy.minLength) {
    return `Enter at least ${policy.minLength} characters.`;
  }
  if (Number.isSafeInteger(policy?.maxLength) && trimmed.length > policy.maxLength) {
    return `Use up to ${policy.maxLength} characters.`;
  }
  return '';
}

export function validateDiscountApproval(row, { approvedAmountPaise, approvedPercent, note = '' } = {}) {
  if (!row || row.type !== 'discount' || row.status !== 'pending') {
    return 'This discount request is no longer pending.';
  }
  if (!Number.isSafeInteger(approvedAmountPaise) || approvedAmountPaise <= 0) {
    return 'Enter a valid approved discount amount greater than ₹0.00.';
  }
  if (
    Number.isSafeInteger(row.eligibleValuePaise) &&
    row.eligibleValuePaise > 0 &&
    approvedAmountPaise > row.eligibleValuePaise
  ) {
    return `Approved amount cannot exceed eligible bill value (${money(row.eligibleValuePaise)}).`;
  }
  if (approvedPercent !== undefined && approvedPercent !== null && approvedPercent !== '') {
    const pct = Number(approvedPercent);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      return 'Approved percentage must be between 0.01% and 100%.';
    }
  }
  const noteMsg = noteError(row, 'approve', note);
  if (noteMsg) return noteMsg;
  return '';
}

export function command(row, action, options = '') {
  const isLegacyString = typeof options === 'string';
  const note = isLegacyString ? options : options?.note ?? '';
  const approvedAmountPaise = isLegacyString ? undefined : options?.approvedAmountPaise;
  const approvedPercent = isLegacyString ? undefined : options?.approvedPercent;
  const discountEditMode = isLegacyString ? 'amount' : options?.discountEditMode || 'amount';

  if (!allowed(row, action)) {
    throw new Error('Decision unavailable');
  }

  if (row.type === 'discount' && action === 'approve') {
    const issue = validateDiscountApproval(row, {
      approvedAmountPaise,
      approvedPercent,
      note,
    });
    if (issue) throw new Error(issue);
  } else {
    const issue = noteError(row, action, note);
    if (issue) throw new Error(issue);
  }

  const req = {
    storeId: row.storeId,
    id: row.id,
    type: row.type,
    action,
    decision: action === 'approve' ? 'approved' : 'rejected',
  };
  if (row.version != null) {
    req.version = row.version;
  }
  const trimmedNote = String(note ?? '').trim();
  if (['optional', 'required'].includes(row.actions?.[action]?.note) && trimmedNote) {
    req.decisionReason = trimmedNote;
  }

  if (row.type === 'discount' && action === 'approve') {
    if (discountEditMode === 'percent' && Number.isFinite(Number(approvedPercent))) {
      req.approvedPercent = Math.round(Number(approvedPercent) * 100) / 100;
    } else {
      req.approvedAmountPaise = approvedAmountPaise;
    }
  }

  return req;
}

export function matchesReview(a, b, action) {
  const keys = [
    'storeId',
    'id',
    'type',
    'status',
    'draft',
    'customer',
    'staff',
    'billType',
    'billPaise',
    'requestedPaise',
    'eligibleValuePaise',
    'requestLabel',
    'rateText',
    'when',
    'facts',
    'reason',
    'version',
    'ruleTriggered',
    'invoiceContext',
    'lines',
  ];
  return (
    allowed(a, action) &&
    allowed(b, action) &&
    keys.every((k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null)) &&
    JSON.stringify(a.actions?.[action] ?? null) === JSON.stringify(b.actions?.[action] ?? null)
  );
}

export async function submitDecision({
  service,
  row,
  action,
  note = '',
  approvedAmountPaise,
  approvedPercent,
  discountEditMode = 'amount',
  active = () => true,
}) {
  const req = command(row, action, {
    note,
    approvedAmountPaise,
    approvedPercent,
    discountEditMode,
  });

  const current = await service.detail({
    storeId: req.storeId,
    id: req.id,
    type: req.type,
  });
  if (!active()) return null;
  checkRequest(current, req);
  if (!matchesReview(row, current, action)) {
    return { changed: current };
  }

  // Single atomic decide call without automatic retry.
  const result = checkRequest(await service.decide(req), req);
  const expectedStatus = action === 'approve' ? 'approved' : 'rejected';
  if (result.status !== expectedStatus) {
    throw new Error('Check decision status');
  }
  return { result };
}
