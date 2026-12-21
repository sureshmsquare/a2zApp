import { formatRupees } from './billingHelpers';

export const REPORT_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'insights', label: 'Insights' },
  { key: 'products', label: 'Products' },
  { key: 'tax', label: 'Tax' },
];

export const REPORT_PRESETS = [
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
];

export const COMPARE_GRANULARITIES = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
];

export const TAX_EXPORT_OPTIONS = [
  {
    type: 'B2CS',
    title: 'GSTR-1 B2CS',
    subtitle: 'Unregistered consumer sales grouped by state & rate (net of B2CS notes)',
  },
  {
    type: 'B2B',
    title: 'GSTR-1 B2B',
    subtitle: 'Invoices to buyers with valid GSTIN',
  },
  {
    type: 'HSN',
    title: 'GSTR-1 HSN',
    subtitle: 'Table 12 B2B & B2C HSN summary with UQC & tax breakup',
  },
  {
    type: 'DOCS',
    title: 'GSTR-1 DOCS',
    subtitle: 'Deduplicated invoice serial series, gaps & cancellations',
  },
  {
    type: 'CDN',
    title: 'GSTR-1 CDN',
    subtitle: 'Issued credit/debit notes (registered buyers); cancellations never auto-create notes',
  },
  {
    type: 'TAX_SUMMARY',
    title: 'Tax summary',
    subtitle: 'Internal rate-wise tax summary (retained even if GST sections are paused)',
    internalOnly: true,
  },
];

export const CATEGORY_COLORS = [
  '#ed7922', // Orange (primary)
  '#1e293b', // Dark Slate/Navy
  '#2563eb', // Blue
  '#7c3aed', // Violet
  '#068d83', // Teal
  '#d97706', // Amber
  '#64748b', // Neutral Slate
];

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const HEATMAP_BLOCKS = [
  { key: '0-3', startHour: 0, hours: [0, 1, 2, 3], shortLabel: '12a–4a', fullLabel: '12 AM – 4 AM' },
  { key: '4-7', startHour: 4, hours: [4, 5, 6, 7], shortLabel: '4a–8a', fullLabel: '4 AM – 8 AM' },
  { key: '8-11', startHour: 8, hours: [8, 9, 10, 11], shortLabel: '8a–12p', fullLabel: '8 AM – 12 PM' },
  { key: '12-15', startHour: 12, hours: [12, 13, 14, 15], shortLabel: '12p–4p', fullLabel: '12 PM – 4 PM' },
  { key: '16-19', startHour: 16, hours: [16, 17, 18, 19], shortLabel: '4p–8p', fullLabel: '4 PM – 8 PM' },
  { key: '20-23', startHour: 20, hours: [20, 21, 22, 23], shortLabel: '8p–12a', fullLabel: '8 PM – 12 AM' },
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Strict finite number check. Never coerces null, undefined, empty strings, or booleans to 0.
 */
export function toFiniteNumberOrNull(val) {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

/**
 * Converts a finite rupee amount to integer paise, returning null when missing or invalid.
 */
export function toPaiseOrNull(rupees) {
  const num = toFiniteNumberOrNull(rupees);
  return num === null ? null : Math.round(num * 100);
}

/**
 * Prefers exact integer paise fields from the backend when present; falls back
 * strictly to finite rupee-to-paise conversion (never coerces missing values to 0).
 */
export function resolvePaise(paiseValue, rupeesValue) {
  const p = toFiniteNumberOrNull(paiseValue);
  if (p !== null) return p;
  return toPaiseOrNull(rupeesValue);
}

/**
 * Exact BigInt half-away-from-zero division: round(num / den).
 */
export function roundRatioHalfAwayFromZero(num, den) {
  if (typeof num !== 'bigint' || typeof den !== 'bigint' || den <= 0n) return null;
  const abs = num < 0n ? -num : num;
  const rounded = (abs * 2n + den) / (2n * den);
  const signed = num < 0n ? -rounded : rounded;
  const out = Number(signed);
  return Number.isSafeInteger(out) ? out : null;
}

/**
 * Exact 1-decimal half-away-from-zero percentage from BigInt numerator & positive denominator.
 */
export function ratioPercent1dp(num, den) {
  if (typeof num !== 'bigint' || typeof den !== 'bigint' || den <= 0n) return null;
  const tenths = roundRatioHalfAwayFromZero(1000n * num, den);
  if (tenths === null) return null;
  return tenths === 0 ? 0 : tenths / 10;
}

function parseDecimalToBigInt(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value === 0) return { scaled: 0n, scale: 0 };
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(String(value));
  if (!match) return null;
  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2];
  const fracPart = match[3] || '';
  const exp = match[4] ? Number(match[4]) : 0;
  const digits = intPart + fracPart;
  const shift = exp - fracPart.length;
  if (shift >= 0) {
    return { scaled: sign * BigInt(digits) * (10n ** BigInt(shift)), scale: 0 };
  }
  return { scaled: sign * BigInt(digits), scale: -shift };
}

export function roundDecimalPercent1dp(pct) {
  const parsed = parseDecimalToBigInt(pct);
  if (!parsed) return null;
  const den = 10n ** BigInt(parsed.scale);
  const tenths = roundRatioHalfAwayFromZero(parsed.scaled * 10n, den);
  if (tenths === null) return null;
  return tenths === 0 ? 0 : tenths / 10;
}

export function growthPercentExact(current, previous) {
  if (![current, previous].every((v) => typeof v === 'number' && Number.isFinite(v))) {
    return null;
  }
  if (previous <= 0) return null;
  if (Number.isSafeInteger(current) && Number.isSafeInteger(previous)) {
    return ratioPercent1dp(BigInt(current) - BigInt(previous), BigInt(previous));
  }
  const cp = parseDecimalToBigInt(current);
  const pp = parseDecimalToBigInt(previous);
  if (!cp || !pp) return null;
  const maxScale = Math.max(cp.scale, pp.scale);
  const cScaled = cp.scaled * (10n ** BigInt(maxScale - cp.scale));
  const pScaled = pp.scaled * (10n ** BigInt(maxScale - pp.scale));
  if (pScaled <= 0n) return null;
  return ratioPercent1dp(cScaled - pScaled, pScaled);
}

export function averageBillGrowthPercentExact(currBilledPaise, currBills, prevBilledPaise, prevBills) {
  if (
    ![currBilledPaise, currBills, prevBilledPaise, prevBills].every(Number.isSafeInteger) ||
    currBills <= 0 ||
    prevBills <= 0 ||
    prevBilledPaise <= 0
  ) {
    return null;
  }
  const num = BigInt(currBilledPaise) * BigInt(prevBills);
  const base = BigInt(prevBilledPaise) * BigInt(currBills);
  return ratioPercent1dp(num - base, base);
}

export function formatMarginOrDash(val) {
  const rounded = roundDecimalPercent1dp(val);
  if (rounded === null) return '—';
  return `${rounded.toFixed(1)}%`;
}

/**
 * Computes unrounded average bill in paise from period revenue (paise) and bill count.
 * Zero or missing bills means no average (null).
 */
export function computeAverageBillPaise(revenuePaise, billCount) {
  if (!Number.isFinite(revenuePaise) || !Number.isFinite(billCount) || billCount <= 0) {
    return null;
  }
  return revenuePaise / billCount;
}

/**
 * Shared metric comparison helper overriding misleading zero-base 100% fallbacks.
 * Returns raw unrounded percent (only when previous > 0) and exact same-unit difference.
 */
export function compareMetric(current, previous) {
  if (![current, previous].every(Number.isFinite)) {
    return { percent: null, difference: null };
  }
  const difference = current - previous;
  return {
    percent: previous > 0 ? (difference / previous) * 100 : null,
    difference,
  };
}

export function formatInr(val) {
  const num = toFiniteNumberOrNull(val);
  if (num === null) return '—';
  return num < 0
    ? `-${formatRupees(Math.abs(num), '₹')}`
    : formatRupees(num, '₹');
}

export function formatInrFromPaise(paise) {
  const num = toFiniteNumberOrNull(paise);
  if (num === null) return '—';
  return formatInr(num / 100);
}

export function formatSignedInrFromPaise(paise) {
  const num = toFiniteNumberOrNull(paise);
  if (num === null) return null;
  if (num === 0) return '₹0.00';
  return `${num > 0 ? '+' : '-'}${formatInr(Math.abs(num) / 100)}`;
}

export function formatSignedCount(diff) {
  const num = toFiniteNumberOrNull(diff);
  if (num === null) return null;
  const absText = Math.abs(num).toLocaleString('en-IN');
  if (num > 0) return `+${absText}`;
  if (num < 0) return `-${absText}`;
  return '0';
}

export function formatBillCount(val) {
  const num = toFiniteNumberOrNull(val);
  if (num === null || num < 0) return '—';
  return num.toLocaleString('en-IN');
}

/**
 * Formats a metric comparison using compareMetric() on same-unit finite values.
 * - Missing / invalid / loading / restricted -> neutral '—' (no arrow, no green tone).
 * - Confirmed 0 -> 0 -> neutral '—' percentage with 'No change' detail text.
 * - Non-positive baseline (0 or negative) -> neutral '—' percentage with signed diff shown separately.
 * - Positive baseline -> rounded to 1 decimal only for display; values > 100% allowed.
 */
export function buildMetricComparison(
  current,
  previous,
  { unit = 'money', unavailable = false, exactPercent = undefined } = {}
) {
  if (unavailable || ![current, previous].every(Number.isFinite)) {
    return {
      percent: null,
      difference: null,
      sign: 'unavailable',
      percentText: '—',
      arrowLabel: '—',
      detailText: null,
    };
  }

  const { percent, difference } = compareMetric(current, previous);

  if (percent === null) {
    if (previous === 0 && current === 0) {
      return {
        percent: null,
        difference: 0,
        sign: 'flat',
        percentText: '—',
        arrowLabel: '—',
        detailText: 'No change',
      };
    }

    const detailText =
      unit === 'count'
        ? `${formatSignedCount(difference)} ${Math.abs(difference) === 1 ? 'bill' : 'bills'}`
        : formatSignedInrFromPaise(difference);

    return {
      percent: null,
      difference,
      sign: 'unavailable',
      percentText: '—',
      arrowLabel: '—',
      detailText,
    };
  }

  const pct1dp =
    exactPercent !== undefined
      ? exactPercent
      : growthPercentExact(current, previous);
  const absText = pct1dp !== null ? Math.abs(pct1dp).toFixed(1) : Math.abs(percent).toFixed(1);
  if (difference > 0) {
    return {
      percent,
      percentRounded: pct1dp,
      difference,
      sign: 'up',
      percentText: `+${absText}%`,
      arrowLabel: `▲ ${absText}%`,
      detailText: null,
    };
  }
  if (difference < 0) {
    return {
      percent,
      percentRounded: pct1dp,
      difference,
      sign: 'down',
      percentText: `-${absText}%`,
      arrowLabel: `▼ ${absText}%`,
      detailText: null,
    };
  }
  return {
    percent: 0,
    percentRounded: 0,
    difference: 0,
    sign: 'flat',
    percentText: '0.0%',
    arrowLabel: '0.0%',
    detailText: null,
  };
}

export function formatShortDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  return `${day} ${SHORT_MONTHS[monthIdx] || parts[1]}`;
}

export function formatRangeDisplay(rangeState = {}, loadedRange = {}) {
  const start = loadedRange?.startDate || rangeState?.startDate;
  const end = loadedRange?.endDate || rangeState?.endDate;
  if (start && end) {
    if (start === end) return formatShortDate(start);
    return `${formatShortDate(start)} – ${formatShortDate(end)}`;
  }
  const preset = rangeState?.preset || loadedRange?.preset || '30d';
  if (preset === '7d') return 'Last 7 days';
  if (preset === '90d') return 'Last 90 days';
  return 'Last 30 days';
}

export function formatRangeButtonLabel(rangeState = {}) {
  if (rangeState?.preset === 'custom' && rangeState?.startDate && rangeState?.endDate) {
    return `${formatShortDate(rangeState.startDate)}–${formatShortDate(rangeState.endDate)}`;
  }
  if (rangeState?.preset === '7d') return '7d';
  if (rangeState?.preset === '90d') return '90d';
  return '30d';
}

export function isValidIsoDateString(raw) {
  const val = String(raw || '').trim();
  if (!ISO_DATE_RE.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() + 1 === m &&
    utc.getUTCDate() === d
  );
}

export function validateCustomDateRange(startDate, endDate, maxDays = 366) {
  const cleanStart = String(startDate || '').trim();
  const cleanEnd = String(endDate || '').trim();
  if (!cleanStart || !cleanEnd) {
    return { valid: false, error: 'Select both From and To dates.' };
  }
  if (!isValidIsoDateString(cleanStart) || !isValidIsoDateString(cleanEnd)) {
    return { valid: false, error: 'Use valid calendar dates in YYYY-MM-DD format.' };
  }
  if (cleanStart > cleanEnd) {
    return { valid: false, error: 'From date must be on or before To date.' };
  }
  const [sy, sm, sd] = cleanStart.split('-').map(Number);
  const [ey, em, ed] = cleanEnd.split('-').map(Number);
  const diffDays =
    Math.round(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (24 * 60 * 60 * 1000)
    ) + 1;
  if (diffDays > maxDays) {
    return { valid: false, error: `Date range cannot exceed ${maxDays} days.` };
  }
  return { valid: true, startDate: cleanStart, endDate: cleanEnd, days: diffDays };
}

export function getStoreTodayIso(timezone = 'Asia/Kolkata') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function getStoreCurrentYearMonth(timezone = 'Asia/Kolkata') {
  return getStoreTodayIso(timezone).slice(0, 7);
}

export function isValidYearMonth(ym) {
  return YEAR_MONTH_RE.test(String(ym || '').trim());
}

export function formatMonthDisplay(ym) {
  const clean = String(ym || '').trim();
  if (!YEAR_MONTH_RE.test(clean)) return clean;
  const [y, m] = clean.split('-').map(Number);
  const monthName = FULL_MONTHS[m - 1] || clean;
  return `${monthName}, ${y}`;
}

export function shiftYearMonth(ym, deltaMonths) {
  const clean = isValidYearMonth(ym) ? ym : getStoreCurrentYearMonth();
  const [y, m] = clean.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + Number(deltaMonths || 0), 1));
  const nextY = d.getUTCFullYear();
  const nextM = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${nextY}-${nextM}`;
}

export function formatDeltaPct(pct) {
  const safe = toFiniteNumberOrNull(pct);
  if (safe === null) {
    return { sign: 'unavailable', label: '—', arrowLabel: '—' };
  }
  const abs = Math.abs(safe).toFixed(1);
  if (safe > 0) return { sign: 'up', label: `+${abs}%`, arrowLabel: `▲ ${abs}%` };
  if (safe < 0) return { sign: 'down', label: `-${abs}%`, arrowLabel: `▼ ${abs}%` };
  return { sign: 'flat', label: '0.0%', arrowLabel: '0.0%' };
}

/**
 * Selects up to 4 cleanly spaced X-axis tick indices while preserving
 * all data observations in the SVG curve itself.
 */
export function pickVisibleDateTicks(revenueByDay = []) {
  const len = Array.isArray(revenueByDay) ? revenueByDay.length : 0;
  if (len === 0) return [];
  if (len <= 4) {
    return revenueByDay.map((d, idx) => ({
      index: idx,
      date: d.date,
      label: formatShortDate(d.date),
    }));
  }

  const indices = [
    0,
    Math.round((len - 1) / 3),
    Math.round(((len - 1) * 2) / 3),
    len - 1,
  ];
  const unique = [];
  for (const idx of indices) {
    if (!unique.includes(idx)) unique.push(idx);
  }
  return unique.map((idx) => ({
    index: idx,
    date: revenueByDay[idx].date,
    label: formatShortDate(revenueByDay[idx].date),
  }));
}

export function formatHourLabel(hour) {
  const h = Number(hour) || 0;
  const h12 = h % 12 || 12;
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${String(h12).padStart(2, '0')}:00 ${suffix}`;
}

export function formatCompactHourLabel(hour) {
  const h = Number(hour) || 0;
  const h12 = h % 12 || 12;
  const suffix = h >= 12 ? 'p' : 'a';
  return `${h12}${suffix}`;
}

/**
 * Groups backend 7x24 heatmap entries into 7 weekdays x six 4-hour blocks,
 * preserving every bill count and underlying 4 hourly counts per block.
 */
export function buildGroupedHeatmap(heatmapData = []) {
  const hourLookup = new Map();
  let totalBills = 0;

  for (const cell of Array.isArray(heatmapData) ? heatmapData : []) {
    const dayIdx = Number(cell?.dayOfWeek);
    const hr = Number(cell?.hour);
    const count = Math.max(0, Number(cell?.billCount || 0));
    if (
      Number.isInteger(dayIdx) &&
      dayIdx >= 0 &&
      dayIdx < 7 &&
      Number.isInteger(hr) &&
      hr >= 0 &&
      hr < 24
    ) {
      hourLookup.set(`${dayIdx}-${hr}`, count);
      totalBills += count;
    }
  }

  let maxBlockCount = 0;
  let busiestBlock = null;
  let tiedBusiestCount = 0;

  const rows = WEEKDAY_LABELS.map((dayLabel, dayOfWeek) => {
    const blocks = HEATMAP_BLOCKS.map((blockDef, blockIndex) => {
      const hourly = blockDef.hours.map((hour) => ({
        hour,
        label: formatHourLabel(hour),
        compactLabel: formatCompactHourLabel(hour),
        billCount: hourLookup.get(`${dayOfWeek}-${hour}`) || 0,
      }));
      const count = hourly.reduce((sum, item) => sum + item.billCount, 0);

      const cell = {
        id: `${dayOfWeek}-${blockIndex}`,
        dayOfWeek,
        dayLabel,
        blockIndex,
        key: blockDef.key,
        shortLabel: blockDef.shortLabel,
        fullLabel: blockDef.fullLabel,
        count,
        hourly,
      };

      if (count > maxBlockCount) {
        maxBlockCount = count;
        busiestBlock = cell;
        tiedBusiestCount = 1;
      } else if (count > 0 && count === maxBlockCount) {
        tiedBusiestCount += 1;
      }

      return cell;
    });

    return {
      dayOfWeek,
      dayLabel,
      blocks,
    };
  });

  return {
    rows,
    maxBlockCount,
    totalBills,
    busiestBlock,
    tiedBusiestCount,
  };
}

export function getHeatmapOpacity(count, maxCount) {
  if (!count || count <= 0 || !maxCount || maxCount <= 0) return 0;
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 0.2;
  if (ratio <= 0.5) return 0.42;
  if (ratio <= 0.75) return 0.7;
  return 1;
}

/**
 * Resolves Day / Week / Month comparison metrics in raw paise / bill count units
 * using compareMetric() directly (never trusting backend zero-base 100% pctChange
 * fallbacks and never coercing missing values to 0).
 */
export function resolveComparisonSource(report = {}, granularity = 'month') {
  const kpis = report?.kpis || {};
  const fallbackPrev = kpis.previous || {};
  const granularData = report?.comparisonData?.periods?.[granularity];
  const raw = granularData || report?.comparisonData || null;
  const range = report?.range || {};

  const billedCurrPaise = raw
    ? resolvePaise(
        raw.totalBilled?.currentPaise ?? raw.revenue?.currentPaise,
        raw.totalBilled?.currentValue ?? raw.revenue?.currentValue
      )
    : resolvePaise(kpis.totalBilledPaise, kpis.totalBilled ?? kpis.totalRevenue);
  const billedPrevPaise = raw
    ? resolvePaise(
        raw.totalBilled?.previousPaise ?? raw.revenue?.previousPaise,
        raw.totalBilled?.previousValue ?? raw.revenue?.previousValue
      )
    : resolvePaise(
        fallbackPrev.totalBilledPaise,
        fallbackPrev.totalBilled ?? fallbackPrev.totalRevenue
      );

  const netCurrPaise = raw
    ? resolvePaise(raw.netSales?.currentPaise, raw.netSales?.currentValue)
    : resolvePaise(kpis.netSalesPaise, kpis.netSales);
  const netPrevPaise = raw
    ? resolvePaise(raw.netSales?.previousPaise, raw.netSales?.previousValue)
    : resolvePaise(fallbackPrev.netSalesPaise, fallbackPrev.netSales);

  const profitCurrPaise = raw
    ? resolvePaise(raw.grossProfit?.currentPaise, raw.grossProfit?.currentValue)
    : resolvePaise(kpis.grossProfitPaise, kpis.grossProfit);
  const profitPrevPaise = raw
    ? resolvePaise(raw.grossProfit?.previousPaise, raw.grossProfit?.previousValue)
    : resolvePaise(fallbackPrev.grossProfitPaise, fallbackPrev.grossProfit);

  const billsCurrRaw = raw
    ? toFiniteNumberOrNull(raw.bills?.currentValue)
    : toFiniteNumberOrNull(kpis.totalBills);
  const billsPrevRaw = raw
    ? toFiniteNumberOrNull(raw.bills?.previousValue)
    : toFiniteNumberOrNull(fallbackPrev.totalBills);

  const billsCurr = billsCurrRaw !== null && billsCurrRaw >= 0 ? billsCurrRaw : null;
  const billsPrev = billsPrevRaw !== null && billsPrevRaw >= 0 ? billsPrevRaw : null;

  const avgCurrPaise = computeAverageBillPaise(billedCurrPaise, billsCurr);
  const avgPrevPaise = computeAverageBillPaise(billedPrevPaise, billsPrev);

  return {
    label:
      raw?.label ||
      raw?.previousPeriodLabel ||
      (range.previousStartDate && range.previousEndDate
        ? `${range.previousStartDate} → ${range.previousEndDate}`
        : 'Previous period'),
    currentStartDate: raw?.currentStartDate || range.startDate || '',
    currentEndDate: raw?.currentEndDate || range.endDate || '',
    previousStartDate: raw?.previousStartDate || range.previousStartDate || '',
    previousEndDate: raw?.previousEndDate || range.previousEndDate || '',
    totalBilled: {
      currentPaise: billedCurrPaise,
      previousPaise: billedPrevPaise,
      comparison: buildMetricComparison(billedCurrPaise, billedPrevPaise, { unit: 'money' }),
    },
    revenue: {
      currentPaise: billedCurrPaise,
      previousPaise: billedPrevPaise,
      comparison: buildMetricComparison(billedCurrPaise, billedPrevPaise, { unit: 'money' }),
    },
    netSales: {
      currentPaise: netCurrPaise,
      previousPaise: netPrevPaise,
      comparison: buildMetricComparison(netCurrPaise, netPrevPaise, { unit: 'money' }),
    },
    grossProfit: {
      currentPaise: profitCurrPaise,
      previousPaise: profitPrevPaise,
      comparison: buildMetricComparison(profitCurrPaise, profitPrevPaise, { unit: 'money' }),
    },
    bills: {
      currentCount: billsCurr,
      previousCount: billsPrev,
      comparison: buildMetricComparison(billsCurr, billsPrev, { unit: 'count' }),
    },
    averageBill: {
      currentPaise: avgCurrPaise,
      previousPaise: avgPrevPaise,
      comparison: buildMetricComparison(avgCurrPaise, avgPrevPaise, {
        unit: 'money',
        exactPercent: averageBillGrowthPercentExact(
          billedCurrPaise,
          billsCurr,
          billedPrevPaise,
          billsPrev
        ),
      }),
    },
  };
}

