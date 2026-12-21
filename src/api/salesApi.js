import { apiDownloadBinary, apiRequest } from './apiClient';

export const EXCEL_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function requireNonEmpty(value, label) {
  const clean = value !== undefined && value !== null ? String(value).trim() : '';
  if (!clean) {
    throw new Error(`${label} is required.`);
  }
  return clean;
}

export function buildInvoiceListParams(params = {}, { includePagination = true } = {}) {
  const query = {};
  if (includePagination) {
    if (params.page !== undefined && params.page !== null) query.page = params.page;
    if (params.limit !== undefined && params.limit !== null) query.limit = params.limit;
  }
  if (params.search && String(params.search).trim()) {
    query.search = String(params.search).trim();
  }
  if (params.settlementStatus && params.settlementStatus !== 'all') {
    query.settlementStatus = params.settlementStatus;
  }
  if (params.billType && params.billType !== 'all') {
    query.billType = params.billType;
  }
  if (params.period && params.period !== 'all') {
    query.period = params.period;
  }
  if (params.fromDate && String(params.fromDate).trim()) {
    query.fromDate = String(params.fromDate).trim();
  }
  if (params.toDate && String(params.toDate).trim()) {
    query.toDate = String(params.toDate).trim();
  }
  if (params.customerId && String(params.customerId).trim()) {
    query.customerId = String(params.customerId).trim();
  }
  return query;
}

export const salesApi = {
  async listInvoices(params = {}, options = {}) {
    return apiRequest('/sales/invoices', {
      ...options,
      method: 'GET',
      params: buildInvoiceListParams(params, { includePagination: true }),
    });
  },

  async exportInvoicesExcel(params = {}, options = {}) {
    return apiDownloadBinary('/sales/invoices/export', {
      ...options,
      params: buildInvoiceListParams(params, { includePagination: false }),
      fallbackFilename: 'retaila2z-sales-invoices.xlsx',
      defaultMimeType: EXCEL_MIME_TYPE,
    });
  },

  async getInvoiceById(invoiceId, options = {}) {
    const cleanId = requireNonEmpty(invoiceId, 'Invoice ID');
    return apiRequest(`/sales/invoices/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'GET',
    });
  },

  async getInvoicePrintData(invoiceId, options = {}) {
    const cleanId = requireNonEmpty(invoiceId, 'Invoice ID');
    return apiRequest(`/sales/invoices/${encodeURIComponent(cleanId)}/print`, {
      ...options,
      method: 'GET',
    });
  },

  async postDraftInvoice(draftId, paymentDetails = {}, options = {}) {
    const cleanId = requireNonEmpty(draftId, 'Draft ID');
    return apiRequest(`/sales/invoices/post-draft/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'POST',
      data: paymentDetails,
    });
  },
};

export default salesApi;
