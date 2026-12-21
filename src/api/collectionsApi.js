import { apiDownloadBinary, apiRequest } from './apiClient';
import { EXCEL_MIME_TYPE } from './salesApi';

function requireId(value, label = 'ID') {
  const clean = value !== undefined && value !== null ? String(value).trim() : '';
  if (!clean) {
    throw new Error(`${label} is required.`);
  }
  return clean;
}

export function buildCollectionsQueryParams(params = {}, { includePagination = true } = {}) {
  const query = {};
  if (includePagination) {
    if (params.page !== undefined && params.page !== null) query.page = params.page;
    if (params.limit !== undefined && params.limit !== null) query.limit = params.limit;
  }
  if (params.search && String(params.search).trim()) {
    query.search = String(params.search).trim();
  }
  if (params.overdueOnly) {
    query.overdueOnly = 'true';
  }
  return query;
}

/**
 * Credit & Collections API client mirroring RetailA2Z_BE /api/collections/*.
 * Strictly reuses shared apiRequest & apiDownloadBinary (JWT + x-store-id header).
 */
export const collectionsApi = {
  async getCustomers(params = {}, options = {}) {
    return apiRequest('/collections/customers', {
      ...options,
      method: 'GET',
      params: buildCollectionsQueryParams(params, { includePagination: true }),
    });
  },

  async exportCustomersExcel(params = {}, options = {}) {
    return apiDownloadBinary('/collections/customers/export', {
      ...options,
      params: buildCollectionsQueryParams(params, { includePagination: false }),
      fallbackFilename: 'retaila2z-collections.xlsx',
      defaultMimeType: EXCEL_MIME_TYPE,
    });
  },

  async getCustomerInvoices(customerId, options = {}) {
    const cleanId = encodeURIComponent(requireId(customerId, 'Customer ID'));
    return apiRequest(`/collections/customers/${cleanId}/invoices`, {
      ...options,
      method: 'GET',
    });
  },

  async recordReceipt(payload = {}, options = {}) {
    return apiRequest('/collections/receipts', {
      ...options,
      method: 'POST',
      data: payload,
    });
  },
};

export default collectionsApi;

