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

export const DEFAULT_API_TIMEOUT_MS = 15000;

function setHeader(headers, key, value) {
  if (!headers) return;
  if (typeof headers.set === 'function') {
    headers.set(key, value);
  } else {
    headers[key] = value;
  }
}

function getHeader(headers, key) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') {
    return headers.get(key);
  }
  const lower = String(key).toLowerCase();
  const matchedKey = Object.keys(headers).find((k) => k.toLowerCase() === lower);
  return matchedKey ? headers[matchedKey] : undefined;
}

function deleteHeader(headers, key) {
  if (!headers) return;
  if (typeof headers.setContentType === 'function' && String(key).toLowerCase() === 'content-type') {
    headers.setContentType(false);
  }
  if (typeof headers.delete === 'function') {
    headers.delete(key);
    headers.delete(String(key).toLowerCase());
  }
  const lower = String(key).toLowerCase();
  for (const existingKey of Object.keys(headers)) {
    if (existingKey.toLowerCase() === lower) {
      delete headers[existingKey];
    }
  }
}

export function isFormDataPayload(data) {
  if (!data || typeof data !== 'object') return false;
  if (typeof FormData !== 'undefined' && data instanceof FormData) return true;
  if (typeof data.append === 'function' && typeof data.getParts === 'function') return true;
  if (typeof data.append === 'function' && Array.isArray(data._parts)) return true;
  return Object.prototype.toString.call(data) === '[object FormData]';
}

export function normalizeApiError(error) {
  if (error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError') {
    const wrapped = new Error('Request canceled');
    wrapped.code = 'ERR_CANCELED';
    wrapped.isCanceled = true;
    return wrapped;
  }

  if (error?.response) {
    let data = error.response.data;
    if (
      data &&
      typeof ArrayBuffer !== 'undefined' &&
      (data instanceof ArrayBuffer || ArrayBuffer.isView(data))
    ) {
      try {
        const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer);
        const decodedText =
          typeof TextDecoder !== 'undefined'
            ? new TextDecoder('utf-8').decode(bytes)
            : String.fromCharCode(...bytes);
        data = JSON.parse(decodedText);
      } catch {
        // Ignore binary payloads that are not JSON errors
      }
    }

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
    const wrapped = new Error('Request timed out. Please check your connection and try again.');
    wrapped.code = 'ECONNABORTED';
    return wrapped;
  }

  if (error?.request) {
    return new Error('Unable to connect to the server. Please check your internet connection.');
  }

  return error instanceof Error ? error : new Error('An unexpected error occurred.');
}

export const api = createAxios({
  baseURL: API_BASE_URL,
  timeout: DEFAULT_API_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

api.interceptors.request.use(
  async (config) => {
    config.headers = config.headers || {};

    const token = await getAccessToken();
    if (token && !getHeader(config.headers, 'Authorization')) {
      setHeader(config.headers, 'Authorization', `Bearer ${token}`);
    }

    if (!getHeader(config.headers, 'x-store-id')) {
      const storeId = await getActiveStoreId();
      if (storeId) {
        setHeader(config.headers, 'x-store-id', String(storeId));
      }
    }

    if (isFormDataPayload(config.data)) {
      const currentCt = getHeader(config.headers, 'Content-Type');
      if (!currentCt || !String(currentCt).toLowerCase().includes('boundary=')) {
        // Clear static application/json or bare multipart header so Axios/RN sets the exact boundary
        deleteHeader(config.headers, 'Content-Type');
      }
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
  let payload = options.data;
  if (payload === undefined && options.body !== undefined) {
    if (typeof options.body === 'string') {
      try {
        payload = JSON.parse(options.body);
      } catch {
        payload = options.body;
      }
    } else {
      payload = options.body;
    }
  }

  const requestConfig = {
    url: endpoint,
    method: options.method || 'GET',
    data: payload,
    params: options.params,
    headers: options.headers,
  };

  if (typeof options.timeout === 'number' && Number.isFinite(options.timeout) && options.timeout > 0) {
    requestConfig.timeout = options.timeout;
  }

  if (options.signal) {
    requestConfig.signal = options.signal;
  }

  const response = await api(requestConfig);
  return response.data;
}

export function extractDownloadFilename(headers = {}, fallbackFilename = 'download') {
  const disposition =
    getHeader(headers, 'content-disposition') ||
    getHeader(headers, 'Content-Disposition') ||
    '';
  const match = /filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/i.exec(String(disposition));
  const candidate = match?.[1]?.trim();
  if (!candidate) return fallbackFilename;
  try {
    return decodeURIComponent(candidate).replace(/[\\/:*?"<>|]/g, '-');
  } catch {
    return candidate.replace(/[\\/:*?"<>|]/g, '-');
  }
}

export async function apiDownloadBinary(endpoint, options = {}) {
  const requestConfig = {
    url: endpoint,
    method: 'GET',
    params: options.params,
    headers: options.headers,
    responseType: 'arraybuffer',
    timeout:
      typeof options.timeout === 'number' && Number.isFinite(options.timeout) && options.timeout > 0
        ? options.timeout
        : 30000,
  };

  if (options.signal) {
    requestConfig.signal = options.signal;
  }

  const response = await api(requestConfig);
  const bytes =
    response.data instanceof Uint8Array
      ? response.data
      : response.data instanceof ArrayBuffer
        ? new Uint8Array(response.data)
        : new Uint8Array(response.data || []);

  return {
    bytes,
    filename: extractDownloadFilename(
      response.headers,
      options.fallbackFilename || 'download'
    ),
    contentType:
      getHeader(response.headers, 'content-type') ||
      options.defaultMimeType ||
      'application/octet-stream',
  };
}

export default api;
