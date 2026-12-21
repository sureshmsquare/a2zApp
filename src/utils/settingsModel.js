import { validateSignatureDataUrl } from './settingsPng';

export const SETTINGS_SECTIONS = [
  'company',
  'tax',
  'billing',
  'receipt',
  'notifications',
  'staff',
  'person',
];

export const CURRENCY_OPTIONS = [
  { value: 'INR', label: 'INR - Indian Rupee' },
  { value: 'USD', label: 'USD - US Dollar' },
  { value: 'EUR', label: 'EUR - Euro' },
  { value: 'GBP', label: 'GBP - British Pound' },
  { value: 'AED', label: 'AED - UAE Dirham' },
];

export const RECEIPT_LAYOUT_OPTIONS = [
  {
    value: '80mm',
    label: '80mm Thermal Roll',
    hint: 'Compact receipt layout for thermal POS printers',
  },
  {
    value: 'A4',
    label: 'A4 Standard',
    hint: 'Full-page tax invoice layout for standard printers and PDFs',
  },
];

export const MODULE_PERMISSION_OPTIONS = [
  { id: 'billing', label: 'Billing / AI Billing' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'sales', label: 'Sales & Invoices' },
  { id: 'customers', label: 'Customers' },
  { id: 'reports', label: 'Reports' },
  { id: 'settings', label: 'Settings' },
];

export const VALID_PERMISSION_IDS = MODULE_PERMISSION_OPTIONS.map((opt) => opt.id);

export const ROLE_OPTIONS = [
  {
    id: 'admin',
    label: 'Admin',
    defaultPermissions: [...VALID_PERMISSION_IDS],
    permissions: MODULE_PERMISSION_OPTIONS,
  },
  {
    id: 'salesman',
    label: 'Salesman',
    defaultPermissions: ['billing', 'customers'],
    permissions: MODULE_PERMISSION_OPTIONS,
  },
  {
    id: 'collections',
    label: 'Collections',
    defaultPermissions: ['customers'],
    permissions: MODULE_PERMISSION_OPTIONS,
  },
];

export const ROLE_LABEL_MAP = {
  admin: 'Admin',
  salesman: 'Salesman',
  collections: 'Collections',
};

export const PAYMENT_MODE_LABELS = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  credit: 'Credit',
};

export const SETTINGS_GROUPS = [
  {
    title: 'Store',
    items: [
      { key: 'company', label: 'Company profile', iconName: 'business-outline' },
      { key: 'staff', label: 'Staff & permissions', iconName: 'people-outline' },
    ],
  },
  {
    title: 'Billing & tax',
    items: [
      { key: 'tax', label: 'Tax settings', iconName: 'pricetag-outline' },
      { key: 'billing', label: 'Billing settings', iconName: 'calculator-outline' },
    ],
  },
  {
    title: 'Receipts & alerts',
    items: [
      { key: 'receipt', label: 'Receipt & signature', iconName: 'receipt-outline' },
      { key: 'notifications', label: 'Notifications', iconName: 'notifications-outline' },
    ],
  },
];

const CURRENCY_SET = new Set(CURRENCY_OPTIONS.map((opt) => opt.value));
const ROLE_SET = new Set(ROLE_OPTIONS.map((role) => role.id));
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PIN_REGEX = /^\d{6}$/;
const PHONE_REGEX = /^[+]?[\d\s\-().]{7,20}$/;

function collapseSpaces(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizePermissionsList(permissions) {
  if (!Array.isArray(permissions)) return [];
  const validSet = new Set(VALID_PERMISSION_IDS);
  const deduped = [];
  for (const perm of permissions) {
    const clean = String(perm || '').trim().toLowerCase();
    if (validSet.has(clean) && !deduped.includes(clean)) {
      deduped.push(clean);
    }
  }
  return deduped;
}

export function defaultPermissionsForRole(roleId) {
  const found = ROLE_OPTIONS.find((role) => role.id === roleId);
  return found ? [...found.defaultPermissions] : [];
}

export function normalizeCompany(raw = {}) {
  const currencyCandidate = String(raw?.currency || 'INR').trim().toUpperCase();
  return {
    shopName: String(raw?.shopName ?? ''),
    legalName: String(raw?.legalName ?? ''),
    address1: String(raw?.address1 ?? ''),
    address2: String(raw?.address2 ?? ''),
    pin: raw?.pin === undefined || raw?.pin === null ? '' : String(raw.pin),
    city: String(raw?.city ?? ''),
    state: String(raw?.state ?? ''),
    phone: String(raw?.phone ?? ''),
    email: String(raw?.email ?? ''),
    currency: CURRENCY_SET.has(currencyCandidate) ? currencyCandidate : 'INR',
  };
}

export function normalizeTax(raw = {}) {
  const rawRate = raw?.gstRate;
  let gstRate;
  if (rawRate === undefined || rawRate === null) {
    gstRate = 18;
  } else if (rawRate === '') {
    gstRate = '';
  } else {
    const trimmed = String(rawRate).trim();
    if (trimmed === '') {
      gstRate = '';
    } else {
      const parsed = Number(trimmed);
      gstRate = Number.isFinite(parsed) ? parsed : String(rawRate);
    }
  }

  return {
    gstRate,
    taxInclusive:
      raw?.taxInclusive === undefined || raw?.taxInclusive === null
        ? true
        : Boolean(raw.taxInclusive),
  };
}

export function normalizeBilling(raw = {}) {
  const rawThreshold = raw?.lowStockAlert;
  let lowStockAlert;
  if (rawThreshold === undefined || rawThreshold === null) {
    lowStockAlert = 5;
  } else if (rawThreshold === '') {
    lowStockAlert = '';
  } else {
    const trimmed = String(rawThreshold).trim();
    if (trimmed === '') {
      lowStockAlert = '';
    } else {
      const parsed = Number(trimmed);
      lowStockAlert = Number.isFinite(parsed) ? parsed : String(rawThreshold);
    }
  }

  const rawModes = raw?.modes || {};
  return {
    lowStockAlert,
    allowNegativeStock: Boolean(raw?.allowNegativeStock),
    modes: {
      cash: rawModes.cash === undefined || rawModes.cash === null ? true : Boolean(rawModes.cash),
      upi: rawModes.upi === undefined || rawModes.upi === null ? true : Boolean(rawModes.upi),
      card: rawModes.card === undefined || rawModes.card === null ? true : Boolean(rawModes.card),
      credit:
        rawModes.credit === undefined || rawModes.credit === null ? true : Boolean(rawModes.credit),
    },
  };
}

export function normalizeReceipt(raw = {}) {
  const checkedSig = validateSignatureDataUrl(raw?.signatureDataUrl ?? null);
  return {
    layout: raw?.layout === 'A4' ? 'A4' : '80mm',
    signatory: String(raw?.signatory ?? ''),
    terms: String(raw?.terms ?? ''),
    signatureDataUrl: checkedSig.valid ? checkedSig.value : null,
  };
}

export function normalizeNotifications(raw = {}) {
  return {
    creditLimitAlerts:
      raw?.creditLimitAlerts === undefined || raw?.creditLimitAlerts === null
        ? true
        : Boolean(raw.creditLimitAlerts),
    overdueAlerts:
      raw?.overdueAlerts === undefined || raw?.overdueAlerts === null
        ? true
        : Boolean(raw.overdueAlerts),
  };
}

export function normalizeStaffMember(member = {}, currentUser = null) {
  const role = ROLE_SET.has(member?.role) ? member.role : 'salesman';
  const id = member?.id ? String(member.id) : '';
  const selfId = currentUser?.id ? String(currentUser.id) : '';
  return {
    id,
    name: String(member?.name ?? ''),
    email: String(member?.email ?? ''),
    role,
    active: member?.isActive !== undefined ? Boolean(member.isActive) : Boolean(member?.active ?? true),
    permissions: normalizePermissionsList(member?.permissions),
    isSelf: Boolean(member?.isSelf || (id && selfId && id === selfId)),
  };
}

export function mapApiStoreToSettingsSnapshot(storeDto = {}, staffDtos = [], currentUser = null) {
  const company = normalizeCompany({
    shopName: storeDto?.name ?? '',
    legalName: storeDto?.legalName ?? '',
    address1: storeDto?.address?.line1 ?? '',
    address2: storeDto?.address?.line2 ?? '',
    pin: storeDto?.address?.pincode ?? '',
    city: storeDto?.address?.city ?? '',
    state: storeDto?.address?.state ?? '',
    phone: storeDto?.phone ?? '',
    email: storeDto?.email ?? '',
    currency: storeDto?.currency ?? 'INR',
  });

  const tax = normalizeTax({
    gstRate:
      storeDto?.taxSettings?.defaultTaxRate !== undefined &&
      storeDto?.taxSettings?.defaultTaxRate !== null
        ? storeDto.taxSettings.defaultTaxRate
        : 18,
    taxInclusive: storeDto?.taxSettings?.isTaxInclusive,
  });

  const billing = normalizeBilling({
    lowStockAlert:
      storeDto?.lowStockAlert !== undefined && storeDto?.lowStockAlert !== null
        ? storeDto.lowStockAlert
        : 5,
    allowNegativeStock: storeDto?.allowNegativeStock,
    modes: storeDto?.paymentModes,
  });

  const receipt = normalizeReceipt({
    layout: storeDto?.receiptSettings?.billLayout,
    signatory: storeDto?.receiptSettings?.signatoryName,
    terms: storeDto?.receiptSettings?.terms,
    signatureDataUrl: storeDto?.authorisedSignature ?? null,
  });

  const notifications = normalizeNotifications({
    creditLimitAlerts: storeDto?.notifications?.creditAlerts,
    overdueAlerts: storeDto?.notifications?.overdueAlerts,
  });

  const staff = Array.isArray(staffDtos)
    ? staffDtos.map((item) => normalizeStaffMember(item, currentUser))
    : [];

  return {
    storeId: storeDto?.id ? String(storeDto.id) : null,
    storeCode: storeDto?.storeCode ? String(storeDto.storeCode) : '',
    gstin: storeDto?.gstin ? String(storeDto.gstin) : '',
    updatedAt: storeDto?.updatedAt || null,
    company,
    tax,
    billing,
    receipt,
    notifications,
    staff,
    options: {
      currencies: CURRENCY_OPTIONS,
      receiptLayouts: RECEIPT_LAYOUT_OPTIONS,
      roles: ROLE_OPTIONS,
      permissions: MODULE_PERMISSION_OPTIONS,
    },
  };
}

export function mergeStoreDtoIntoSnapshot(prevSnapshot, storeDto = {}, currentUser = null) {
  const mapped = mapApiStoreToSettingsSnapshot(storeDto, [], currentUser);
  return {
    ...prevSnapshot,
    storeId: mapped.storeId || prevSnapshot?.storeId || null,
    storeCode: mapped.storeCode || prevSnapshot?.storeCode || '',
    gstin: mapped.gstin || prevSnapshot?.gstin || '',
    updatedAt: mapped.updatedAt || prevSnapshot?.updatedAt || null,
    company: mapped.company,
    tax: mapped.tax,
    billing: mapped.billing,
    receipt: mapped.receipt,
    notifications: mapped.notifications,
    staff: Array.isArray(prevSnapshot?.staff) ? prevSnapshot.staff : [],
    options: mapped.options,
  };
}

export function buildStorePreferencePatchFromDto(dto = {}) {
  if (!dto || typeof dto !== 'object') return null;
  const patch = {};
  if (dto.name !== undefined) patch.name = dto.name;
  if (dto.legalName !== undefined) patch.legalName = dto.legalName;
  if (dto.address !== undefined) patch.address = dto.address;
  if (dto.phone !== undefined) patch.phone = dto.phone;
  if (dto.email !== undefined) patch.email = dto.email;
  if (dto.currency !== undefined) patch.currency = dto.currency;
  if (dto.lowStockAlert !== undefined) patch.lowStockAlert = dto.lowStockAlert;
  if (dto.allowNegativeStock !== undefined) {
    patch.allowNegativeStock = Boolean(dto.allowNegativeStock);
  }
  if (dto.taxSettings) {
    patch.taxSettings = {
      defaultTaxRate: dto.taxSettings.defaultTaxRate ?? 18,
      isTaxInclusive: dto.taxSettings.isTaxInclusive ?? true,
    };
  }
  if (dto.paymentModes) {
    patch.paymentModes = {
      cash: dto.paymentModes.cash ?? true,
      upi: dto.paymentModes.upi ?? true,
      card: dto.paymentModes.card ?? true,
      credit: dto.paymentModes.credit ?? true,
    };
  }
  if (dto.notifications) {
    patch.notifications = {
      creditAlerts: dto.notifications.creditAlerts ?? true,
      overdueAlerts: dto.notifications.overdueAlerts ?? true,
    };
  }
  if (dto.receiptSettings) patch.receiptSettings = dto.receiptSettings;
  if (dto.authorisedSignature !== undefined) patch.authorisedSignature = dto.authorisedSignature;
  if (dto.updatedAt !== undefined) patch.updatedAt = dto.updatedAt;
  return patch;
}

export function cloneSettingsSnapshot(snapshot) {
  if (!snapshot) return null;
  return {
    ...snapshot,
    company: { ...snapshot.company },
    tax: { ...snapshot.tax },
    billing: {
      ...snapshot.billing,
      modes: { ...snapshot.billing.modes },
    },
    receipt: { ...snapshot.receipt },
    notifications: { ...snapshot.notifications },
    staff: (snapshot.staff || []).map((m) => ({
      ...m,
      permissions: [...(m.permissions || [])],
    })),
  };
}

export function validateCompany(company = {}) {
  const errors = {};
  const shopName = collapseSpaces(company.shopName);
  const legalName = collapseSpaces(company.legalName);
  const address1 = collapseSpaces(company.address1);
  const address2 = collapseSpaces(company.address2);
  const pin = collapseSpaces(company.pin);
  const city = collapseSpaces(company.city);
  const state = collapseSpaces(company.state);
  const phone = collapseSpaces(company.phone);
  const email = collapseSpaces(company.email);
  const currency = String(company.currency || '').trim().toUpperCase();

  if (!shopName) errors.shopName = 'Shop Name is required.';
  else if (shopName.length > 120) errors.shopName = 'Shop Name must not exceed 120 characters.';

  if (legalName.length > 150) errors.legalName = 'Legal Name must not exceed 150 characters.';

  if (!address1) errors.address1 = 'Address Line 1 is required.';
  else if (address1.length > 200) {
    errors.address1 = 'Address Line 1 must not exceed 200 characters.';
  }

  if (address2.length > 200) errors.address2 = 'Address Line 2 must not exceed 200 characters.';

  if (pin && !PIN_REGEX.test(pin)) {
    errors.pin = 'PIN code must be a 6-digit number.';
  }

  if (city.length > 100) errors.city = 'City must not exceed 100 characters.';
  if (state.length > 100) errors.state = 'State must not exceed 100 characters.';

  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (!PHONE_REGEX.test(phone) || digits.length < 10 || digits.length > 15) {
      errors.phone = 'Enter a valid phone number (10–15 digits).';
    }
  }

  if (email && !EMAIL_REGEX.test(email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!CURRENCY_SET.has(currency)) {
    errors.currency = 'Select a supported currency.';
  }

  return errors;
}

export function validateTax(tax = {}) {
  const errors = {};
  const raw = tax?.gstRate;
  const text = raw === undefined || raw === null ? '' : String(raw).trim();
  const num = text === '' ? Number.NaN : Number(text);
  if (text === '' || !Number.isFinite(num) || num < 0 || num > 100) {
    errors.gstRate = 'Default tax rate must be a number between 0 and 100.';
  }
  return errors;
}

export function validateBilling(billing = {}) {
  const errors = {};
  const raw = billing?.lowStockAlert;
  const text = raw === undefined || raw === null ? '' : String(raw).trim();
  const num = text === '' ? Number.NaN : Number(text);
  if (text === '' || !Number.isInteger(num) || num < 0) {
    errors.lowStockAlert = 'Low stock alert must be a whole number (0 or greater).';
  }
  return errors;
}

export function validateReceiptStyle(receipt = {}) {
  const errors = {};
  if (receipt?.layout && receipt.layout !== '80mm' && receipt.layout !== 'A4') {
    errors.layout = 'Bill layout must be 80mm or A4.';
  }
  const signatory = collapseSpaces(receipt?.signatory);
  if (signatory.length > 120) {
    errors.signatory = 'Signatory name must not exceed 120 characters.';
  }
  const terms = String(receipt?.terms ?? '');
  if (terms.length > 2000) {
    errors.terms = 'Terms & conditions must not exceed 2000 characters.';
  }
  return errors;
}

export function validateNotifications() {
  return {};
}

export function validateStaffDraft(draft = {}, { isEdit = false } = {}) {
  const errors = {};
  const name = collapseSpaces(draft.name);
  const email = collapseSpaces(draft.email).toLowerCase();
  const password = String(draft.password ?? '');
  const role = String(draft.role || '').trim();

  if (!name) errors.name = 'Staff name is required.';
  else if (name.length > 100) errors.name = 'Name must not exceed 100 characters.';

  if (!isEdit) {
    if (!email) errors.email = 'Email address is required.';
    else if (!EMAIL_REGEX.test(email)) errors.email = 'Enter a valid email address.';

    if (!password) errors.password = 'Password is required.';
    else if (password.length < 8) errors.password = 'Password must be at least 8 characters long.';
  }

  if (!ROLE_SET.has(role)) {
    errors.role = 'Role must be Admin, Salesman, or Collections.';
  }

  return errors;
}

export function validateSection(section, data, context = {}) {
  switch (section) {
    case 'company':
      return validateCompany(data);
    case 'tax':
      return validateTax(data);
    case 'billing':
      return validateBilling(data);
    case 'receipt':
      return validateReceiptStyle(data);
    case 'notifications':
      return validateNotifications(data);
    case 'person':
      return validateStaffDraft(data, context);
    default:
      return {};
  }
}

export function buildCompanyPayload(company = {}) {
  return {
    name: collapseSpaces(company.shopName),
    legalName: collapseSpaces(company.legalName),
    address: {
      line1: collapseSpaces(company.address1),
      line2: collapseSpaces(company.address2),
      pincode: collapseSpaces(company.pin),
      city: collapseSpaces(company.city),
      state: collapseSpaces(company.state),
    },
    phone: collapseSpaces(company.phone),
    email: collapseSpaces(company.email),
    currency: String(company.currency || 'INR').trim().toUpperCase(),
  };
}

export function buildTaxPreferencesPayload(tax = {}) {
  return {
    taxSettings: {
      defaultTaxRate: Number(String(tax.gstRate).trim()),
      isTaxInclusive: Boolean(tax.taxInclusive),
    },
  };
}

export function buildBillingPreferencesPayload(billing = {}) {
  return {
    lowStockAlert: Number.parseInt(String(billing.lowStockAlert).trim(), 10),
    allowNegativeStock: Boolean(billing.allowNegativeStock),
    paymentModes: {
      cash: Boolean(billing?.modes?.cash),
      upi: Boolean(billing?.modes?.upi),
      card: Boolean(billing?.modes?.card),
      credit: Boolean(billing?.modes?.credit),
    },
  };
}

export function buildNotificationsPreferencesPayload(notifications = {}) {
  return {
    notifications: {
      creditAlerts: Boolean(notifications.creditLimitAlerts),
      overdueAlerts: Boolean(notifications.overdueAlerts),
    },
  };
}

export function buildReceiptStylePayload(receipt = {}) {
  return {
    receiptSettings: {
      billLayout: receipt?.layout === 'A4' ? 'A4' : '80mm',
      signatoryName: collapseSpaces(receipt?.signatory),
      terms: String(receipt?.terms ?? '').trim(),
    },
  };
}

export function buildSignaturePayload(signatureDataUrl) {
  return {
    authorisedSignature: signatureDataUrl || null,
  };
}

export function buildCreateStaffPayload(draft = {}) {
  return {
    name: collapseSpaces(draft.name),
    email: collapseSpaces(draft.email).toLowerCase(),
    password: String(draft.password ?? ''),
    role: String(draft.role || 'salesman').trim(),
    permissions: normalizePermissionsList(draft.permissions),
  };
}

export function buildUpdateStaffPayload(draft = {}) {
  return {
    name: collapseSpaces(draft.name),
    role: String(draft.role || 'salesman').trim(),
    permissions: normalizePermissionsList(draft.permissions),
  };
}

export function isSectionDirty(section, saved, draft) {
  if (!saved || !draft) return false;
  switch (section) {
    case 'company': {
      const a = normalizeCompany(saved.company);
      const b = normalizeCompany(draft.company);
      return (
        collapseSpaces(a.shopName) !== collapseSpaces(b.shopName) ||
        collapseSpaces(a.legalName) !== collapseSpaces(b.legalName) ||
        collapseSpaces(a.address1) !== collapseSpaces(b.address1) ||
        collapseSpaces(a.address2) !== collapseSpaces(b.address2) ||
        collapseSpaces(a.pin) !== collapseSpaces(b.pin) ||
        collapseSpaces(a.city) !== collapseSpaces(b.city) ||
        collapseSpaces(a.state) !== collapseSpaces(b.state) ||
        collapseSpaces(a.phone) !== collapseSpaces(b.phone) ||
        collapseSpaces(a.email) !== collapseSpaces(b.email) ||
        a.currency !== b.currency
      );
    }
    case 'tax': {
      const a = normalizeTax(saved.tax);
      const b = normalizeTax(draft.tax);
      return String(a.gstRate) !== String(b.gstRate) || a.taxInclusive !== b.taxInclusive;
    }
    case 'billing': {
      const a = normalizeBilling(saved.billing);
      const b = normalizeBilling(draft.billing);
      return (
        String(a.lowStockAlert) !== String(b.lowStockAlert) ||
        a.allowNegativeStock !== b.allowNegativeStock ||
        a.modes.cash !== b.modes.cash ||
        a.modes.upi !== b.modes.upi ||
        a.modes.card !== b.modes.card ||
        a.modes.credit !== b.modes.credit
      );
    }
    case 'receipt': {
      const a = normalizeReceipt(saved.receipt);
      const b = normalizeReceipt(draft.receipt);
      return (
        a.layout !== b.layout ||
        collapseSpaces(a.signatory) !== collapseSpaces(b.signatory) ||
        String(a.terms ?? '') !== String(b.terms ?? '')
      );
    }
    case 'notifications': {
      const a = normalizeNotifications(saved.notifications);
      const b = normalizeNotifications(draft.notifications);
      return (
        a.creditLimitAlerts !== b.creditLimitAlerts || a.overdueAlerts !== b.overdueAlerts
      );
    }
    default:
      return false;
  }
}

export function isStaffDraftDirty(initialMember, draftMember) {
  if (!draftMember) return false;
  if (!initialMember) {
    return Boolean(
      collapseSpaces(draftMember.name) ||
        collapseSpaces(draftMember.email) ||
        String(draftMember.password || '')
    );
  }
  const initPerms = normalizePermissionsList(initialMember.permissions).slice().sort();
  const nextPerms = normalizePermissionsList(draftMember.permissions).slice().sort();
  return (
    collapseSpaces(initialMember.name) !== collapseSpaces(draftMember.name) ||
    initialMember.role !== draftMember.role ||
    initPerms.join(',') !== nextPerms.join(',')
  );
}

export function summarizeSettings(snapshot = {}) {
  const company = snapshot.company || {};
  const tax = normalizeTax(snapshot.tax);
  const billing = normalizeBilling(snapshot.billing);
  const receipt = normalizeReceipt(snapshot.receipt);
  const notifications = normalizeNotifications(snapshot.notifications);
  const staff = Array.isArray(snapshot.staff) ? snapshot.staff : [];

  const companyLineParts = [collapseSpaces(company.shopName), collapseSpaces(company.city)].filter(
    Boolean
  );
  const companySummary =
    companyLineParts.length > 0
      ? companyLineParts.join(' · ')
      : 'Store profile, address & currency';

  const taxSummary = `${tax.gstRate === '' ? 18 : tax.gstRate}% GST · ${
    tax.taxInclusive ? 'Inclusive' : 'Exclusive'
  }`;

  const enabledModes = Object.entries(billing.modes)
    .filter(([, enabled]) => Boolean(enabled))
    .map(([key]) => PAYMENT_MODE_LABELS[key]);
  const modesSummary =
    enabledModes.length > 0 ? enabledModes.join(', ') : 'No payment modes enabled';
  const thresholdLabel = billing.lowStockAlert === '' ? 0 : billing.lowStockAlert;
  const billingSummary = `Low stock ≤ ${thresholdLabel} · ${modesSummary}`;

  const receiptSummary = `${receipt.layout} · ${
    receipt.signatureDataUrl ? 'Signature saved' : 'No signature'
  }`;

  const activeAlerts = [];
  if (notifications.creditLimitAlerts) activeAlerts.push('Credit limits');
  if (notifications.overdueAlerts) activeAlerts.push('Overdue bills');
  const notificationsSummary =
    activeAlerts.length === 2
      ? 'Credit limit & overdue alerts on'
      : activeAlerts.length === 1
        ? `${activeAlerts[0]} alert on`
        : 'All alerts turned off';

  const activeStaff = staff.filter((m) => m.active).length;
  const staffSummary =
    staff.length === 0
      ? 'No staff members configured'
      : `${activeStaff} active · ${staff.length} ${staff.length === 1 ? 'member' : 'members'}`;

  return {
    company: companySummary,
    tax: taxSummary,
    billing: billingSummary,
    receipt: receiptSummary,
    notifications: notificationsSummary,
    staff: staffSummary,
  };
}

