import { apiRequest } from './apiClient';

/**
 * Dashboard & Overview summary APIs for RetailA2Z mobile.
 * Admin uses /dashboard/summary (identical to RetailA2Z_FE DashboardPage);
 * Salesman/Collections use role-scoped /overview/summary cleanly without 403s.
 */
export const dashboardApi = {
  async getSummary(params = {}, options = {}) {
    const query = {};
    if (params.date) {
      query.date = String(params.date).trim();
    }
    return apiRequest('/dashboard/summary', {
      ...options,
      method: 'GET',
      params: Object.keys(query).length > 0 ? query : undefined,
    });
  },

  async getOverviewSummary(options = {}) {
    return apiRequest('/overview/summary', {
      ...options,
      method: 'GET',
    });
  },
};

export default dashboardApi;

