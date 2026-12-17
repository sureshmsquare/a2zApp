import Constants from 'expo-constants';

export const PRODUCTION_API_BASE_URL = 'https://api.retaila2z.com/api';

function isDevRuntime() {
  return typeof __DEV__ !== 'undefined' ? Boolean(__DEV__) : process.env.NODE_ENV !== 'production';
}

export function isAllowedDevHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '10.0.2.2' ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host) ||
      host.endsWith('.local')
    );
  } catch {
    return false;
  }
}

export function resolveApiBaseUrl(explicitEnvUrl = process.env.EXPO_PUBLIC_API_BASE_URL) {
  const extraUrl = Constants?.expoConfig?.extra?.apiBaseUrl;
  const candidate = String(explicitEnvUrl || extraUrl || PRODUCTION_API_BASE_URL)
    .trim()
    .replace(/\/+$/, '');

  if (candidate.startsWith('https://')) {
    return candidate;
  }

  if (isDevRuntime() && isAllowedDevHttpUrl(candidate)) {
    return candidate;
  }

  // Release builds always enforce HTTPS production URL rather than leaking over plaintext HTTP
  return PRODUCTION_API_BASE_URL;
}

export const API_BASE_URL = resolveApiBaseUrl();

