import { apiRequest } from './apiClient';

function requireCustomerId(id) {
  const clean = id !== undefined && id !== null ? String(id).trim() : '';
  if (!clean) {
    throw new Error('Customer ID is required.');
  }
  return clean;
}

function buildCustomerQueryParams(params = {}) {
  const query = {};
  if (params.page !== undefined && params.page !== null) query.page = params.page;
  if (params.limit !== undefined && params.limit !== null) query.limit = params.limit;
  if (params.search && String(params.search).trim()) {
    query.search = String(params.search).trim();
  }
  if (params.credit_enabled !== undefined && params.credit_enabled !== 'all') {
    query.credit_enabled = params.credit_enabled;
  }
  if (params.is_active !== undefined && params.is_active !== 'all') {
    query.is_active = params.is_active;
  }
  if (params.overdue_only) {
    query.overdue_only = 'true';
  }
  if (params.sortBy) query.sortBy = params.sortBy;
  if (params.sortOrder) query.sortOrder = params.sortOrder;
  return query;
}

export const customerApi = {
  async getCustomers(params = {}, options = {}) {
    return apiRequest('/customers', {
      ...options,
      method: 'GET',
      params: buildCustomerQueryParams(params),
    });
  },

  async lookupCustomers(mobile, options = {}) {
    const clean = String(mobile || '').trim();
    if (!clean) {
      return { success: true, data: [] };
    }
    return apiRequest('/customers/lookup', {
      ...options,
      method: 'GET',
      params: { mobile: clean },
    });
  },

  async getCustomerById(id, options = {}) {
    const cleanId = requireCustomerId(id);
    return apiRequest(`/customers/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'GET',
    });
  },

  async createCustomer(data = {}, options = {}) {
    return apiRequest('/customers', {
      ...options,
      method: 'POST',
      data,
    });
  },

  async updateCustomer(id, data = {}, options = {}) {
    const cleanId = requireCustomerId(id);
    return apiRequest(`/customers/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'PUT',
      data,
    });
  },
};

export default customerApi;

