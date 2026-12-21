import { apiRequest } from './apiClient';

function requireId(id, label = 'Request ID') {
  const clean = id !== undefined && id !== null ? String(id).trim() : '';
  if (!clean) {
    throw new Error(`${label} is required.`);
  }
  return clean;
}

/**
 * Store-scoped Approvals API client for React Native.
 * Reuses authenticated apiRequest (JWT + x-store-id header).
 */
export const approvalsApi = {
  async getPendingCounts(options = {}) {
    return apiRequest('/approvals/pending-counts', {
      ...options,
      method: 'GET',
    });
  },

  async listDiscounts(params = {}, options = {}) {
    return apiRequest('/approvals/discounts', {
      ...options,
      method: 'GET',
      params,
    });
  },

  async getDiscountById(id, options = {}) {
    const cleanId = encodeURIComponent(requireId(id, 'Discount approval ID'));
    return apiRequest(`/approvals/discounts/${cleanId}`, {
      ...options,
      method: 'GET',
    });
  },

  async decideDiscount(id, data = {}, options = {}) {
    const cleanId = encodeURIComponent(requireId(id, 'Discount approval ID'));
    return apiRequest(`/approvals/discounts/${cleanId}/decide`, {
      ...options,
      method: 'POST',
      data,
    });
  },

  async listCreditOverrides(params = {}, options = {}) {
    return apiRequest('/approvals/credit-overrides', {
      ...options,
      method: 'GET',
      params,
    });
  },

  async getCreditOverrideById(id, options = {}) {
    const cleanId = encodeURIComponent(requireId(id, 'Credit override ID'));
    return apiRequest(`/approvals/credit-overrides/${cleanId}`, {
      ...options,
      method: 'GET',
    });
  },

  async decideCreditOverride(id, data = {}, options = {}) {
    const cleanId = encodeURIComponent(requireId(id, 'Credit override ID'));
    return apiRequest(`/approvals/credit-overrides/${cleanId}/decide`, {
      ...options,
      method: 'POST',
      data,
    });
  },
};

export default approvalsApi;

