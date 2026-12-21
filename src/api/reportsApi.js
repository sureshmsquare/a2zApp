import { apiDownloadBinary, apiRequest } from './apiClient';

export const CSV_MIME_TYPE = 'text/csv';

export function buildReportsSummaryParams(params = {}) {
  const query = {};
  if (params.startDate && String(params.startDate).trim()) {
    query.startDate = String(params.startDate).trim();
  }
  if (params.endDate && String(params.endDate).trim()) {
    query.endDate = String(params.endDate).trim();
  }
  if (params.range && String(params.range).trim()) {
    query.range = String(params.range).trim();
  }
  if (params.limit !== undefined && params.limit !== null) {
    query.limit = Number(params.limit);
  }
  return query;
}

export function getTaxExportFallbackFilename(type, month, section = null) {
  const cleanType = String(type || '').trim().toUpperCase();
  const cleanMonth = String(month || '').trim();
  const cleanSection = section ? String(section).trim().toUpperCase() : null;
  if (cleanType === 'TAX_SUMMARY') {
    return `retaila2z-tax-summary-${cleanMonth}.csv`;
  }
  if (cleanType === 'HSN' && cleanSection) {
    return `retaila2z-gstr1-hsn-${cleanSection.toLowerCase()}-${cleanMonth}.csv`;
  }
  return `retaila2z-gstr1-${cleanType.toLowerCase()}-${cleanMonth}.csv`;
}

export const reportsApi = {
  async getSummary(params = {}, options = {}) {
    return apiRequest('/reports/summary', {
      ...options,
      method: 'GET',
      params: buildReportsSummaryParams(params),
    });
  },

  async getTaxStatus({ month } = {}, options = {}) {
    const cleanMonth = String(month || '').trim();
    if (cleanMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(cleanMonth)) {
      throw new Error('Tax status month must be in YYYY-MM format.');
    }
    return apiRequest('/reports/tax-status', {
      ...options,
      method: 'GET',
      params: cleanMonth ? { month: cleanMonth } : {},
    });
  },

  async downloadTaxExport({ type, month, section = null }, options = {}) {
    const cleanType = String(type || '').trim().toUpperCase();
    const cleanMonth = String(month || '').trim();
    const cleanSection = section ? String(section).trim().toUpperCase() : null;
    if (!cleanType) {
      throw new Error('Tax export type is required.');
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(cleanMonth)) {
      throw new Error('Tax export month must be in YYYY-MM format.');
    }
    if (cleanSection && !['B2B', 'B2C'].includes(cleanSection)) {
      throw new Error('Tax export section must be B2B or B2C.');
    }

    const params = { type: cleanType, month: cleanMonth };
    if (cleanSection) {
      params.section = cleanSection;
    }

    return apiDownloadBinary('/reports/tax-export', {
      ...options,
      params,
      fallbackFilename: getTaxExportFallbackFilename(cleanType, cleanMonth, cleanSection),
      defaultMimeType: CSV_MIME_TYPE,
      timeout: options.timeout ?? 30000,
    });
  },
};

export default reportsApi;

