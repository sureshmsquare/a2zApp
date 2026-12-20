import { apiRequest } from './apiClient';

function requireNonEmpty(value, label) {
  const clean = value !== undefined && value !== null ? String(value).trim() : '';
  if (!clean) {
    throw new Error(`${label} is required.`);
  }
  return clean;
}

export const itemApi = {
  async scanItem(code, options = {}) {
    const cleanCode = requireNonEmpty(code, 'Barcode or product code');
    return apiRequest(`/items/scan/${encodeURIComponent(cleanCode)}`, {
      ...options,
      method: 'GET',
    });
  },

  async searchItems(params = {}, options = {}) {
    const query = {};
    const qValue = params.q !== undefined ? params.q : params.search;
    if (qValue && String(qValue).trim()) {
      query.q = String(qValue).trim();
    }
    if (params.limit !== undefined && params.limit !== null) {
      query.limit = params.limit;
    }
    return apiRequest('/items/search', {
      ...options,
      method: 'GET',
      params: query,
    });
  },

  async getItemById(id, options = {}) {
    const cleanId = requireNonEmpty(id, 'Item ID');
    return apiRequest(`/items/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'GET',
    });
  },
};

export default itemApi;

