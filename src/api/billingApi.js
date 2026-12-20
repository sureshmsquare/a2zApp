import { apiRequest, isFormDataPayload } from './apiClient';

export const FILE_EXTRACT_TIMEOUT_MS = 60000;

function requireParam(value, label) {
  const clean = value !== undefined && value !== null ? String(value).trim() : '';
  if (!clean) {
    throw new Error(`${label} is required.`);
  }
  return clean;
}

function buildDraftListParams(params = {}) {
  const query = {};
  if (params.page !== undefined && params.page !== null) query.page = params.page;
  if (params.limit !== undefined && params.limit !== null) query.limit = params.limit;
  if (params.search && String(params.search).trim()) {
    query.search = String(params.search).trim();
  }
  if (params.billType && params.billType !== 'all') {
    query.billType = params.billType;
  }
  if (params.status && params.status !== 'all') {
    query.status = params.status;
  }
  if (params.ownerId && params.ownerId !== 'all') {
    query.ownerId = params.ownerId;
  }
  return query;
}

function buildApprovalListParams(params = {}) {
  const query = {};
  if (params.page !== undefined && params.page !== null) query.page = params.page;
  if (params.limit !== undefined && params.limit !== null) query.limit = params.limit;
  if (params.status && params.status !== 'all') {
    query.status = params.status;
  }
  return query;
}

function buildExtractFormData(fileOrFormData, expectedVersion) {
  if (isFormDataPayload(fileOrFormData)) {
    return fileOrFormData;
  }
  if (!fileOrFormData) {
    throw new Error('File payload is required for extraction.');
  }
  const formData = new FormData();
  formData.append('file', fileOrFormData);
  if (expectedVersion !== undefined && expectedVersion !== null) {
    formData.append('expectedVersion', String(expectedVersion));
  }
  return formData;
}

/**
 * Billing API client for React Native (store-scoped via apiClient interceptors).
 */
export const billingApi = {
  async createDraft(data = {}, options = {}) {
    return apiRequest('/billing/drafts', {
      ...options,
      method: 'POST',
      data,
    });
  },

  async getDrafts(params = {}, options = {}) {
    return apiRequest('/billing/drafts', {
      ...options,
      method: 'GET',
      params: buildDraftListParams(params),
    });
  },

  async getDraftById(id, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'GET',
    });
  },

  async updateDraft(id, data = {}, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'PATCH',
      data,
    });
  },

  async discardDraft(id, expectedVersion, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const data =
      expectedVersion !== undefined && expectedVersion !== null
        ? { expectedVersion }
        : {};
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'DELETE',
      data,
    });
  },

  async parseLines(id, text, expectedVersion, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const payload = { text };
    if (expectedVersion !== undefined && expectedVersion !== null) {
      payload.expectedVersion = expectedVersion;
    }
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/lines/parse`, {
      ...options,
      method: 'POST',
      data: payload,
    });
  },

  async extractFromFile(id, fileOrFormData, expectedVersion, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const formData = buildExtractFormData(fileOrFormData, expectedVersion);
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/extract-from-file`, {
      ...options,
      method: 'POST',
      data: formData,
      timeout: options.timeout ?? FILE_EXTRACT_TIMEOUT_MS,
    });
  },

  async addLine(id, data = {}, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/lines`, {
      ...options,
      method: 'POST',
      data,
    });
  },

  async updateLine(id, lineId, data = {}, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const cleanLineId = requireParam(lineId, 'Line ID');
    return apiRequest(
      `/billing/drafts/${encodeURIComponent(cleanId)}/lines/${encodeURIComponent(cleanLineId)}`,
      {
        ...options,
        method: 'PATCH',
        data,
      }
    );
  },

  async deleteLine(id, lineId, expectedVersion, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const cleanLineId = requireParam(lineId, 'Line ID');
    const data =
      expectedVersion !== undefined && expectedVersion !== null
        ? { expectedVersion }
        : {};
    return apiRequest(
      `/billing/drafts/${encodeURIComponent(cleanId)}/lines/${encodeURIComponent(cleanLineId)}`,
      {
        ...options,
        method: 'DELETE',
        data,
      }
    );
  },

  async refreshPrices(id, expectedVersion, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const data =
      expectedVersion !== undefined && expectedVersion !== null
        ? { expectedVersion }
        : {};
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/refresh-prices`, {
      ...options,
      method: 'POST',
      data,
    });
  },

  async searchItems(q = '', limit = 10, options = {}) {
    return apiRequest('/billing/items/search', {
      ...options,
      method: 'GET',
      params: {
        q: String(q || '').trim(),
        limit,
      },
    });
  },

  async getCustomerCredit(customerId, options = {}) {
    const cleanCustomerId = requireParam(customerId, 'Customer ID');
    return apiRequest(`/billing/customers/${encodeURIComponent(cleanCustomerId)}/credit`, {
      ...options,
      method: 'GET',
    });
  },

  async requestDiscount(id, payload = {}, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/discount/request`, {
      ...options,
      method: 'POST',
      data: payload,
    });
  },

  async cancelDiscount(id, expectedVersion, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const data =
      expectedVersion !== undefined && expectedVersion !== null
        ? { expectedVersion }
        : {};
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/discount/cancel`, {
      ...options,
      method: 'POST',
      data,
    });
  },

  async requestCreditOverride(id, payload = {}, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/credit-override/request`, {
      ...options,
      method: 'POST',
      data: payload,
    });
  },

  async cancelCreditOverride(id, expectedVersion, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    const data =
      expectedVersion !== undefined && expectedVersion !== null
        ? { expectedVersion }
        : {};
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/credit-override/cancel`, {
      ...options,
      method: 'POST',
      data,
    });
  },

  async postDraftBill(id, paymentDetails = {}, options = {}) {
    const cleanId = requireParam(id, 'Draft ID');
    return apiRequest(`/billing/drafts/${encodeURIComponent(cleanId)}/post`, {
      ...options,
      method: 'POST',
      data: paymentDetails,
    });
  },

  async getInvoicePrintData(invoiceId, options = {}) {
    const cleanInvoiceId = requireParam(invoiceId, 'Invoice ID');
    return apiRequest(`/sales/invoices/${encodeURIComponent(cleanInvoiceId)}/print`, {
      ...options,
      method: 'GET',
    });
  },

  async getPendingCounts(options = {}) {
    return apiRequest('/approvals/pending-counts', {
      ...options,
      method: 'GET',
    });
  },

  async getPendingDiscountCount(options = {}) {
    return apiRequest('/approvals/discounts/pending-count', {
      ...options,
      method: 'GET',
    });
  },

  async listDiscountApprovals(params = {}, options = {}) {
    return apiRequest('/approvals/discounts', {
      ...options,
      method: 'GET',
      params: buildApprovalListParams(params),
    });
  },

  async getDiscountApproval(id, options = {}) {
    const cleanId = requireParam(id, 'Discount approval ID');
    return apiRequest(`/approvals/discounts/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'GET',
    });
  },

  async decideDiscount(id, payload = {}, options = {}) {
    const cleanId = requireParam(id, 'Discount approval ID');
    return apiRequest(`/approvals/discounts/${encodeURIComponent(cleanId)}/decide`, {
      ...options,
      method: 'POST',
      data: payload,
    });
  },

  async listCreditOverrides(params = {}, options = {}) {
    return apiRequest('/approvals/credit-overrides', {
      ...options,
      method: 'GET',
      params: buildApprovalListParams(params),
    });
  },

  async getCreditOverride(id, options = {}) {
    const cleanId = requireParam(id, 'Credit override ID');
    return apiRequest(`/approvals/credit-overrides/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'GET',
    });
  },

  async decideCreditOverride(id, payload = {}, options = {}) {
    const cleanId = requireParam(id, 'Credit override ID');
    return apiRequest(`/approvals/credit-overrides/${encodeURIComponent(cleanId)}/decide`, {
      ...options,
      method: 'POST',
      data: payload,
    });
  },
};

export default billingApi;

