import { apiRequest } from './apiClient';

function requireNonEmpty(value, label) {
  const clean = value !== undefined && value !== null ? String(value).trim() : '';
  if (!clean) {
    throw new Error(`${label} is required.`);
  }
  return clean;
}

function buildInvoiceListParams(params = {}) {
  const query = {};
  if (params.page !== undefined && params.page !== null) query.page = params.page;
  if (params.limit !== undefined && params.limit !== null) query.limit = params.limit;
  if (params.search && String(params.search).trim()) {
    query.search = String(params.search).trim();
  }
  if (params.billType && params.billType !== 'all') query.billType = params.billType;
  if (params.paymentStatus && params.paymentStatus !== 'all') {
    query.paymentStatus = params.paymentStatus;
  }
  if (params.from) query.from = params.from;
  if (params.to) query.to = params.to;
  return query;
}

export const salesApi = {
  async getInvoicePrintData(invoiceId, options = {}) {
    const cleanId = requireNonEmpty(invoiceId, 'Invoice ID');
    return apiRequest(`/sales/invoices/${encodeURIComponent(cleanId)}/print`, {
      ...options,
      method: 'GET',
    });
  },

  async getInvoiceById(invoiceId, options = {}) {
    const cleanId = requireNonEmpty(invoiceId, 'Invoice ID');
    return apiRequest(`/sales/invoices/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'GET',
    });
  },

  async listInvoices(params = {}, options = {}) {
    return apiRequest('/sales/invoices', {
      ...options,
      method: 'GET',
      params: buildInvoiceListParams(params),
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

