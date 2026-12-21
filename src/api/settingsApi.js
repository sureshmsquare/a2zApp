import { apiRequest } from './apiClient';

function requireId(id, label = 'ID') {
  const clean = id !== undefined && id !== null ? String(id).trim() : '';
  if (!clean) {
    throw new Error(`${label} is required.`);
  }
  return clean;
}

/**
 * Store & Staff Settings API client for React Native.
 * Strictly mirrors RetailA2Z_BE /api/settings/* contracts using shared apiClient.
 */
export const settingsApi = {
  async getCompanySettings(options = {}) {
    return apiRequest('/settings/company', {
      ...options,
      method: 'GET',
    });
  },

  async updateCompanySettings(data = {}, options = {}) {
    return apiRequest('/settings/company', {
      ...options,
      method: 'PUT',
      data,
    });
  },

  async updatePreferences(data = {}, options = {}) {
    return apiRequest('/settings/preferences', {
      ...options,
      method: 'PUT',
      data,
    });
  },

  async getReceiptSettings(options = {}) {
    return apiRequest('/settings/receipt', {
      ...options,
      method: 'GET',
    });
  },

  async updateReceiptSettings(data = {}, options = {}) {
    return apiRequest('/settings/receipt', {
      ...options,
      method: 'PUT',
      data,
    });
  },

  async getStaff(options = {}) {
    return apiRequest('/settings/staff', {
      ...options,
      method: 'GET',
    });
  },

  async createStaff(data = {}, options = {}) {
    return apiRequest('/settings/staff', {
      ...options,
      method: 'POST',
      data,
    });
  },

  async updateStaff(id, data = {}, options = {}) {
    const cleanId = requireId(id, 'Staff ID');
    return apiRequest(`/settings/staff/${encodeURIComponent(cleanId)}`, {
      ...options,
      method: 'PUT',
      data,
    });
  },

  async toggleStaffStatus(id, isActive, options = {}) {
    const cleanId = requireId(id, 'Staff ID');
    return apiRequest(`/settings/staff/${encodeURIComponent(cleanId)}/status`, {
      ...options,
      method: 'PATCH',
      data: { isActive: Boolean(isActive) },
    });
  },
};

export default settingsApi;

