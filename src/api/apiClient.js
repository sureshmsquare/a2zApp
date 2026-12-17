import { create as createAxios } from 'axios';
import { API_BASE_URL } from '../utils/env';
import {
  clearAuthSession,
  getAccessToken,
  getActiveStoreId,
} from '../utils/authStorage';

const unauthorizedListeners = new Set();
let isEmittingUnauthorized = false;

export function subscribeUnauthorized(listener) {
  if (typeof listener !== 'function') {
    return () => {};
  }
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function emitUnauthorizedEvent(reason = 'session_expired') {
  unauthorizedListeners.forEach((listener) => {
    try {
      listener(reason);
    } catch {
      // Keep notifying remaining listeners
    }
  });
}

function setHeader(headers, key, value) {
  if (!headers) return;
  if (typeof headers.set === 'function') {
    headers.set(key, value);
  } else {
    headers[key] = value;
  }
}

export function normalizeApiError(error) {
  if (error?.response) {
    const data = error.response.data;
    const message =
      data?.message ||
      (Array.isArray(data?.errors) ? data.errors[0]?.msg : null) ||
      (typeof data === 'string' && data.trim() ? data : null) ||
      error.message ||
      'Request failed';

    const wrapped = new Error(message);
    wrapped.status = error.response.status;
    wrapped.data = data;
    return wrapped;
  }

  if (error?.code === 'ECONNABORTED') {
    return new Error('Request timed out. Please check your connection and try again.');
  }

  if (error?.request) {
    return new Error('Unable to connect to the server. Please check your internet connection.');
  }

  return error instanceof Error ? error : new Error('An unexpected error occurred.');
}

export const api = createAxios({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

api.interceptors.request.use(
  async (config) => {
    config.headers = config.headers || {};

    const token = await getAccessToken();
    if (token) {
      setHeader(config.headers, 'Authorization', `Bearer ${token}`);
    }

    const storeId = await getActiveStoreId();
    if (storeId) {
      setHeader(config.headers, 'x-store-id', String(storeId));
    }

    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || '');

    // Do not treat invalid login credentials or logout cleanup as an unexpected 401 logout event
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/logout')) {
      if (!isEmittingUnauthorized) {
        isEmittingUnauthorized = true;
        try {
          await clearAuthSession({ clearBiometricPref: false });
          emitUnauthorizedEvent('unauthorized');
        } finally {
          isEmittingUnauthorized = false;
        }
      }
    }

    return Promise.reject(normalizeApiError(error));
  }
);

export async function apiRequest(endpoint, options = {}) {
  const response = await api({
    url: endpoint,
    method: options.method || 'GET',
    data: options.data,
    params: options.params,
    headers: options.headers,
  });
  return response.data;
}

export default api;
