import { apiRequest } from './apiClient';

export async function loginRequest(identifier, password) {
  return apiRequest('/auth/login', {
    method: 'POST',
    data: {
      identifier: String(identifier || '').trim(),
      password,
    },
  });
}

export async function meRequest() {
  return apiRequest('/auth/me', {
    method: 'GET',
  });
}

export async function refreshRequest() {
  return apiRequest('/auth/refresh', {
    method: 'POST',
  });
}

export async function logoutRequest() {
  return apiRequest('/auth/logout', {
    method: 'POST',
  });
}

